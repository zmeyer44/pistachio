/**
 * `prerender-typed` (docs/performance.md; off by default, on here): the
 * address bar names a visited site's address, it holds, and main loads it in
 * a hidden view of the tab's Profile; ↵ makes that page the tab's page — the
 * same tab, no second load — and Back from it reaches the page the tab was
 * on. What only the real app has: the bar's row reaching main, the hidden
 * view, and the swap of views under one tab. (Which addresses may be
 * prerendered, the memory gate and the stack kept for Back are
 * navigation-warmup.test.ts's.)
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import type { PistachioApi } from "@pistachio/shell-contracts/ipc";
import { INVOICES, launchDesk, snapshot } from "./desk-harness";

let server: Server;
let origin: string;
/** Requests for each path: a prerendered page swapped in is never asked for twice. */
const asked = new Map<string, number>();

/** The live page views showing `url`: their contents ids and whether each is done loading. */
function pagesAt(app: ElectronApplication, url: string): Promise<Array<{ id: number; loading: boolean }>> {
  return app.evaluate(({ webContents }, address) => webContents.getAllWebContents().filter((contents) => !contents.isDestroyed() && contents.getURL() === address).map((contents) => ({ id: contents.id, loading: contents.isLoading() })), url);
}

test.describe.serial("a typed address prerendered and swapped in", { tag: ["@address"] }, () => {
  test.describe.configure({ timeout: 60_000 });
  let app: ElectronApplication;
  let shell: Page;

  test.beforeAll(async () => {
    server = createServer((request, response) => {
      const path = request.url ?? "/";
      asked.set(path, (asked.get(path) ?? 0) + 1);
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(`<!doctype html><html><head><title>Fixture ${path}</title></head><body><h1>Fixture ${path}</h1></body></html>`);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    ({ app, shell } = await launchDesk({ name: "prerender-typed", env: { PISTACHIO_PERF: "+prerender-typed" } }));
  });

  test.afterAll(async () => {
    await app?.close();
    await new Promise<void>((done) => server.close(() => done()));
  });

  test("↵ on a held address shows the page loaded out of sight, in the same tab, and Back returns", async () => {
    const start = await snapshot(shell);
    const tabId = start.activeTabId!;
    expect(start.tabs.find((tab) => tab.id === tabId)?.url).toBe(INVOICES);

    // The site visited once, in a tab of its own (a typed address is prerendered only on a host the person knows).
    const seen = `${origin}/seen`;
    await shell.evaluate((url) => (window as unknown as { pistachio: PistachioApi }).pistachio.createTab(url), seen);
    await expect.poll(async () => (await snapshot(shell)).tabs.find((tab) => tab.url === seen)?.loading).toBe(false);
    await shell.evaluate((id) => (window as unknown as { pistachio: PistachioApi }).pistachio.selectTab(id), tabId);
    await expect.poll(async () => (await snapshot(shell)).activeTabId).toBe(tabId);

    // Typed into the bar and held: loaded out of sight, in no listed tab.
    const next = `${origin}/next`;
    await shell.keyboard.press("Meta+L");
    const input = shell.getByTestId("address-input");
    await expect(input).toBeFocused();
    await input.fill(next);
    await expect.poll(async () => (await pagesAt(app, next)).filter((page) => !page.loading).length, { timeout: 10_000 }).toBe(1);
    const [hidden] = await pagesAt(app, next);
    expect((await snapshot(shell)).tabs.some((tab) => tab.url === next)).toBe(false);
    expect(asked.get("/next")).toBe(1);

    // ↵: that page, in this tab — not a second load.
    await shell.keyboard.press("Enter");
    await expect(shell.getByTestId("url-bar")).toHaveCount(0);
    await expect
      .poll(async () => {
        const now = await snapshot(shell);
        return { active: now.activeTabId, url: now.tabs.find((tab) => tab.id === tabId)?.url, canGoBack: now.tabs.find((tab) => tab.id === tabId)?.canGoBack };
      })
      .toEqual({ active: tabId, url: next, canGoBack: true });
    expect(await pagesAt(app, next)).toEqual([{ id: hidden!.id, loading: false }]);
    expect(await pagesAt(app, INVOICES)).toEqual([]);
    expect(asked.get("/next")).toBe(1);

    // Back reaches the page the tab was on, in the same tab.
    await shell.evaluate((id) => (window as unknown as { pistachio: PistachioApi }).pistachio.goBack(id), tabId);
    await expect
      .poll(async () => {
        const now = await snapshot(shell);
        return { active: now.activeTabId, url: now.tabs.find((tab) => tab.id === tabId)?.url };
      })
      .toEqual({ active: tabId, url: INVOICES });
    await expect.poll(async () => (await pagesAt(app, INVOICES)).length).toBe(1);
  });
});
