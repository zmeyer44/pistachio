/**
 * Two things main once waited on, or left behind, for good — what only the
 * real app has (a page view with no document, a session that outlives its
 * window):
 *
 * - A page still waiting on its server has no document, and Electron never
 *   answers a capturePage asked of one. The address bar shows once the pages
 *   beneath it are pictured, so ⌘L over such a tab did nothing (until
 *   2026-12-22; page-picture.ts, whose bounds are page-picture.test.ts's).
 * - On macOS the app outlives its window. The next window's controller meets
 *   the same persisted sessions, which still carried the last one's
 *   listeners: a download in the second window was cancelled by the first's,
 *   as no tab's (until 2026-12-22; BrowserController's #lasting).
 */
import { mkdir, readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname } from "node:path";
import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import type { PistachioApi } from "@pistachio/shell-contracts/ipc";
import { launchApp } from "./app";
import { shellReady } from "./windows";

test.describe.serial("what outlasts a slow page and a closed window", { tag: ["@address", "@startup"] }, () => {
  test.describe.configure({ timeout: 60_000 });
  let server: Server;
  let origin: string;
  let app: ElectronApplication;
  let shell: Page;

  /** The page views showing `url`. */
  const viewsAt = (url: string): Promise<number> =>
    app.evaluate(({ webContents }, address) => webContents.getAllWebContents().filter((contents) => !contents.isDestroyed() && contents.getURL() === address).length, url);

  test.beforeAll(async () => {
    server = createServer((request, response) => {
      const path = request.url ?? "/";
      // Never answered: the tab on it waits, with no document.
      if (path === "/waiting") return;
      if (path.startsWith("/file")) {
        response.writeHead(200, { "content-type": "application/zip", "content-disposition": 'attachment; filename="outlasting.zip"' }).end("the file");
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<!doctype html><title>Site</title><body><h1>Site</h1></body>");
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    ({ app } = await launchApp({ name: "outlasting", settings: { layout: { sidebar: "pinned" }, general: { consoleOpenOnLaunch: false } } }));
    shell = await shellReady(app);
  });

  test.afterAll(async () => {
    await app?.close();
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  });

  test("the address bar comes up over a page still waiting on its server", async () => {
    // (Not awaited: a tab is made once its load ends, and this one's does not.)
    await shell.evaluate((url) => void (window as unknown as { pistachio: PistachioApi }).pistachio.createTab(url), `${origin}/waiting`);
    // The tab's view is up, with no document in it.
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0]!.contentView.children.some((child) => "webContents" in child && (child as Electron.WebContentsView).getVisible() && (child as Electron.WebContentsView).webContents.isLoading() && (child as Electron.WebContentsView).webContents.getURL() === ""),
        ),
      )
      .toBe(true);

    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.send("pistachio:shell-command", { type: "openUrlBar" }));
    await expect(shell.getByTestId("url-bar-veil")).toHaveAttribute("data-ready", "");
    await expect(shell.getByTestId("address-input")).toBeFocused();
    await shell.keyboard.press("Escape");
    await expect(shell.getByTestId("url-bar-veil")).toHaveCount(0);
  });

  test("a download goes on in a window opened after the first was closed", async () => {
    const site = `${origin}/`;
    const savePath = test.info().outputPath("outlasting.zip");
    await mkdir(dirname(savePath), { recursive: true });
    /** A file asked for by a page of the window: how it ended, and how many were listening on its session for it. */
    const downloadIn = async (page: Page): Promise<{ state: string | null; listening: number }> => {
      await page.evaluate((url) => (window as unknown as { pistachio: PistachioApi }).pistachio.createTab(url), site);
      await expect.poll(() => viewsAt(site)).toBeGreaterThan(0);
      const before = await page.evaluate(async () => (await (window as unknown as { pistachio: PistachioApi }).pistachio.getDownloads()).length);
      const listening = await app.evaluate(({ webContents }, { url, savePath: path }) => {
        const contents = webContents.getAllWebContents().find((candidate) => !candidate.isDestroyed() && candidate.getURL() === url)!;
        const count = contents.session.listenerCount("will-download");
        // (Where it is saved, in place of the dialog that asks.)
        contents.session.once("will-download", (_event, item) => item.setSavePath(path));
        contents.downloadURL(`${url}file?${String(Date.now())}`);
        return count;
      }, { url: site, savePath });
      const ended = () =>
        page.evaluate(async (count) => {
          const downloads = await (window as unknown as { pistachio: PistachioApi }).pistachio.getDownloads();
          return downloads.length > count ? (downloads.map(({ state }) => state).find((state) => state !== "progress") ?? null) : null;
        }, before);
      await expect.poll(ended).not.toBeNull();
      return { state: await ended(), listening };
    };
    const first = await downloadIn(shell);
    expect(first.state).toBe("completed");

    // The window closes; the app, as on macOS, stays. (The pages go with it.)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(0);
    await expect.poll(() => viewsAt(site)).toBe(0);
    // Its Dock icon clicked: a window again, a new controller over the same sessions.
    await app.evaluate(({ app: electron }) => void electron.emit("activate"));
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
    shell = await shellReady(app);

    // As many listening on the session for what it downloads as before — not one more for each window there has
    // been, the earlier ones cancelling what is no tab of theirs.
    expect(await downloadIn(shell)).toEqual(first);
    expect(await readFile(savePath, "utf8")).toBe("the file");
  });
});
