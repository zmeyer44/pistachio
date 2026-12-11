import { createServer, type IncomingHttpHeaders } from "node:http";
import { expect, test, type ElectronApplication } from "@playwright/test";
import type { PistachioApi } from "@pistachio/shell-contracts/ipc";
import { launchApp } from "./app";
import { shellReady } from "./windows";

/**
 * `warm-tab-view` (main/warm-tab-view.ts, a performance switch, off unless
 * PISTACHIO_PERF names it): a fresh web tab is made on a renderer already
 * running for its Profile. The tab must be the one a fresh view would have
 * made — same process command line (so the same preload and protections), no
 * blank page to go Back to — and the next warm renderer comes after a quiet
 * moment.
 */

/** The warm renderer: a page on about:blank in no window, in the tabs' session (pid 0: none yet). */
function warmPid(app: ElectronApplication, tabUrl: string): Promise<number> {
  return app.evaluate(({ BrowserWindow, webContents }, tabUrl) => {
    const tab = webContents.getAllWebContents().find((contents) => contents.getURL() === tabUrl);
    if (tab === undefined) return -1;
    const warm = webContents
      .getAllWebContents()
      .find((contents) => !contents.isDestroyed() && contents.getURL() === "about:blank" && contents.session === tab.session && BrowserWindow.fromWebContents(contents) === null);
    return warm === undefined ? 0 : warm.getOSProcessId();
  }, tabUrl);
}

interface PageFacts {
  pid: number;
  processCreated: number;
  entries: string[];
  canGoBack: boolean;
  protections: string;
}

function pageFacts(app: ElectronApplication, url: string): Promise<PageFacts | null> {
  return app.evaluate(async ({ app: electronApp, webContents }, url) => {
    const contents = webContents.getAllWebContents().find((candidate) => candidate.getURL() === url);
    if (contents === undefined || contents.isLoading()) return null;
    const pid = contents.getOSProcessId();
    const history = contents.navigationHistory;
    // What the tab preload's protections did to the page's world (shields-page.ts): the same in any tab of a site.
    const protections = (await contents.executeJavaScript(
      `JSON.stringify([navigator.hardwareConcurrency, typeof navigator.globalPrivacyControl, String(Object.getOwnPropertyDescriptor(Navigator.prototype, "hardwareConcurrency")?.get)])`,
    )) as string;
    return {
      pid,
      processCreated: electronApp.getAppMetrics().find((metric) => metric.pid === pid)?.creationTime ?? 0,
      entries: history.getAllEntries().map((entry) => entry.url),
      canGoBack: history.canGoBack(),
      protections,
    };
  }, url);
}

test("a fresh web tab starts on the warm renderer, as a fresh view's page would", { tag: ["@tabs"] }, async () => {
  const seen: Array<{ path: string; headers: IncomingHttpHeaders }> = [];
  const server = createServer((request, response) => {
    seen.push({ path: request.url ?? "", headers: request.headers });
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(`<!doctype html><title>${request.url ?? ""}</title><p>page ${request.url ?? ""}</p>`);
  });
  await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", () => resolveListen()));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("the test server has no port");
  const first = `http://127.0.0.1:${address.port}/first`;
  const warmPage = `http://localhost:${address.port}/warm`;
  const freshPage = `http://localhost:${address.port}/fresh`;
  const { app } = await launchApp({ name: "warm-tab-view", env: { PISTACHIO_PERF: "+warm-tab-view" } });
  try {
    const shell = await shellReady(app);
    await shell.evaluate(async (url) => {
      const api = (window as unknown as { pistachio: PistachioApi }).pistachio;
      const snapshot = await api.getSnapshot();
      if (snapshot.activeTabId === null) throw new Error("no active tab");
      await api.navigate(snapshot.activeTabId, url);
    }, first);
    await expect.poll(() => pageFacts(app, first), { timeout: 15_000 }).not.toBeNull();

    // The warm renderer comes after a quiet moment.
    await expect.poll(() => warmPid(app, first), { timeout: 15_000 }).toBeGreaterThan(0);
    const warm = await warmPid(app, first);

    const opened = Date.now();
    await shell.evaluate((url) => (window as unknown as { pistachio: PistachioApi }).pistachio.createTab(url), warmPage);
    await expect.poll(() => pageFacts(app, warmPage), { timeout: 15_000 }).not.toBeNull();
    const onWarm = (await pageFacts(app, warmPage))!;
    // Its page is in the warm renderer — running before the tab was asked for — and has no blank page behind it.
    expect(onWarm.pid).toBe(warm);
    expect(onWarm.processCreated).toBeLessThan(opened);
    expect(onWarm.entries).toEqual([warmPage]);
    expect(onWarm.canGoBack).toBe(false);
    const listed = await shell.evaluate(async (url) => {
      const snapshot = await (window as unknown as { pistachio: PistachioApi }).pistachio.getSnapshot();
      const tab = snapshot.tabs.find((candidate) => candidate.url === url);
      return tab === undefined ? null : { canGoBack: tab.canGoBack, loading: tab.loading };
    }, warmPage);
    expect(listed).toEqual({ canGoBack: false, loading: false });

    // A tab made at once after, before the next warm renderer is up, gets a view of its own — and the same page world.
    await shell.evaluate((url) => (window as unknown as { pistachio: PistachioApi }).pistachio.createTab(url), freshPage);
    await expect.poll(() => pageFacts(app, freshPage), { timeout: 15_000 }).not.toBeNull();
    const fresh = (await pageFacts(app, freshPage))!;
    expect(fresh.pid).not.toBe(warm);
    expect(fresh.processCreated).toBeGreaterThanOrEqual(opened - 1);
    expect(onWarm.protections).toBe(fresh.protections);
    // The session's own rules reached both requests alike (Shields' GPC header).
    const header = (path: string): string | undefined => seen.find((request) => request.path === path)?.headers["sec-gpc"] as string | undefined;
    expect(header("/warm")).toBe(header("/fresh"));

    // And the next warm renderer is made, a new one.
    await expect.poll(() => warmPid(app, first), { timeout: 15_000 }).toBeGreaterThan(0);
    expect(await warmPid(app, first)).not.toBe(warm);
  } finally {
    await app.close();
    server.close();
  }
});
