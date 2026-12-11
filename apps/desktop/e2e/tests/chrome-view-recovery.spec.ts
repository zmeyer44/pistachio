/**
 * The chrome views' renderer dies (main/chrome-view.ts). Since 2026-12-09 (perfFlag "overlay-shared-process") the views
 * over the pages — the drag layer, the find bar, the bookmark card, the notices, the nub's three views, the shelf and
 * the floating player — share ONE renderer: their pages are opened in the drag layer's. That renderer going took all
 * nine for as long as the app ran: the nub's view stood over the desk's corner dead, a notice or the find bar came up
 * as an empty box, typing went nowhere. Now main brings the pages back, in one renderer again — each view out of the
 * window while its page comes back, since a page reloaded after a crash takes the keyboard (Chromium focuses it), and
 * nine would take it in turn from the page that had it — and tells each what it shows; the keyboard goes back to the
 * view that had it. A renderer that keeps dying is let go after a few tries, and the log says so.
 */

import { expect, test, type ElectronApplication } from "@playwright/test";
import type { WebContentsView } from "electron";
import type { PistachioApi } from "@pistachio/shell-contracts/ipc";
import { createGroup, INVOICES, launchDesk, openTabs, selectSpace, selectTab, settled } from "./desk-harness";

const VIEWS = ["drag", "find", "bookmark", "notice", "notch", "notch-buttons", "notch-fan", "shelf", "pip"] as const;

interface ViewState {
  id: string;
  inWindow: boolean;
  visible: boolean;
  crashed: boolean | null;
  loading: boolean | null;
  pid: number | null;
}

/** The nine views as main has them: in the window or not, on screen, their renderer. */
function views(app: ElectronApplication): Promise<ViewState[]> {
  return app.evaluate(({ BrowserWindow, webContents }, ids) => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window === undefined) throw new Error("Pistachio window is unavailable");
    const children = window.contentView.children.filter((child) => "webContents" in child) as WebContentsView[];
    return ids.map((id) => {
      const contents = webContents.getAllWebContents().find((candidate) => !candidate.isDestroyed() && candidate.getURL().endsWith(`#${id}`));
      const view = children.find((child) => contents !== undefined && child.webContents === contents);
      return {
        id,
        inWindow: view !== undefined,
        visible: view?.getVisible() ?? false,
        crashed: contents?.isCrashed() ?? null,
        loading: contents?.isLoading() ?? null,
        pid: contents?.getOSProcessId() ?? null,
      };
    });
  }, [...VIEWS]);
}

/** All nine in the window with their pages up, in one renderer: its pid (null until then). */
async function oneRenderer(app: ElectronApplication): Promise<number | null> {
  const now = await views(app);
  const pids = new Set(now.map((view) => view.pid));
  const up = now.every((view) => view.inWindow && view.crashed === false && view.loading === false);
  const [pid] = [...pids];
  return up && pids.size === 1 && pid !== undefined && pid !== null && pid > 0 ? pid : null;
}

/** JS in a chrome view's page, run from main; null while it has no live one. */
function inView<T>(app: ElectronApplication, id: string, source: string): Promise<T | null> {
  return app.evaluate(async ({ webContents }, { id, source }) => {
    const contents = webContents.getAllWebContents().find((candidate) => !candidate.isDestroyed() && candidate.getURL().endsWith(`#${id}`));
    if (contents === undefined || contents.isCrashed() || contents.isLoading()) return null;
    return (await contents.executeJavaScript(source)) as never;
  }, { id, source }) as Promise<T | null>;
}

/** The drag layer's renderer — every view's — killed, as a crash or the OS would. */
function crashOverlays(app: ElectronApplication): Promise<void> {
  return app.evaluate(({ webContents }) => {
    const log = (globalThis as { __focusLog?: string[] }).__focusLog;
    log?.push("crash");
    webContents.getAllWebContents().find((contents) => contents.getURL().endsWith("#drag"))!.forcefullyCrashRenderer();
  });
}

/**
 * Who takes and loses the keyboard from now on, as main hears it: the page's and each view's contents' `focus` and
 * `blur` (which fire on a locked screen too, where isFocused is false for everything).
 */
function watchKeyboard(app: ElectronApplication, url: string): Promise<void> {
  return app.evaluate(({ webContents }, address) => {
    const log: string[] = [];
    (globalThis as { __focusLog?: string[] }).__focusLog = log;
    const named: Array<[string, Electron.WebContents | undefined]> = [
      ["page", webContents.getAllWebContents().find((contents) => contents.getURL() === address)],
      ...["drag", "find", "bookmark", "notice", "notch", "notch-buttons", "notch-fan", "shelf", "pip"].map((id): [string, Electron.WebContents | undefined] => [id, webContents.getAllWebContents().find((contents) => contents.getURL().endsWith(`#${id}`))]),
    ];
    for (const [name, contents] of named) {
      if (contents === undefined) throw new Error(`no ${name} contents`);
      contents.on("focus", () => log.push(`${name} focus`));
      contents.on("blur", () => log.push(`${name} blur`));
    }
  }, url);
}

/** What the keyboard log holds since the last crash. */
async function keyboardSinceCrash(app: ElectronApplication): Promise<string[]> {
  const log = await app.evaluate(() => [...((globalThis as { __focusLog?: string[] }).__focusLog ?? [])]);
  return log.slice(log.lastIndexOf("crash") + 1);
}

/**
 * Which of the views took the keyboard since the last crash and still have it, and whether the page heard anything.
 * (A page reloaded after a crash is focused by Chromium as its renderer comes up: out of the window, each view hears
 * that, and hears it go as it is put back — measured 2026-12-09 — while the page keeps the keyboard throughout.)
 */
async function keyboardNow(app: ElectronApplication): Promise<{ views: string[]; page: string[] }> {
  const last = new Map<string, string>();
  const page: string[] = [];
  for (const line of await keyboardSinceCrash(app)) {
    const [name, event] = line.split(" ") as [string, string];
    if (name === "page") page.push(event);
    else last.set(name, event);
  }
  return { views: [...last].filter(([, event]) => event === "focus").map(([name]) => name), page };
}

/** Words typed into the find bar's page as keys reach it (main's sendInputEvent: the path a real key takes). */
function typeInFind(app: ElectronApplication, text: string): Promise<void> {
  return app.evaluate(async ({ webContents }, words) => {
    const contents = webContents.getAllWebContents().find((candidate) => candidate.getURL().endsWith("#find"))!;
    for (const key of words) {
      contents.sendInputEvent({ type: "keyDown", keyCode: key });
      contents.sendInputEvent({ type: "char", keyCode: key });
      contents.sendInputEvent({ type: "keyUp", keyCode: key });
      await new Promise((done) => setTimeout(done, 15));
    }
  }, text);
}

const NUB_DRAWN = "!!document.querySelector('[data-testid=\"desk-nub\"]')";
const FIND_FIELD = "(() => { const input = document.querySelector('input'); return input === null ? null : { value: input.value, focused: document.activeElement === input }; })()";

test("the chrome views' renderer dies: all nine come back in one renderer without taking the keyboard — the nub on the desk, a notice, ⌘F's bar typed in — the keyboard goes back to the find bar that had it, and a renderer that keeps dying is let go", { tag: ["@desk", "@notices", "@pages"] }, async () => {
  test.setTimeout(90_000);
  const { app, shell } = await launchDesk({ name: "chrome-view-recovery" });
  const mainLog: string[] = [];
  app.on("console", (message) => mainLog.push(message.text()));
  try {
    const [invoice] = (await openTabs(shell, [INVOICES])) as [string];
    await createGroup(shell, "recovery", [invoice], "Northstar", "green");
    await selectTab(shell, invoice);
    await selectSpace(shell, "recovery");
    await settled(shell, app);

    // The nine views up, in one renderer; the page fills the desk, so the nub over it is the notch view's.
    await expect.poll(() => oneRenderer(app), { timeout: 15_000 }).not.toBeNull();
    const first = (await oneRenderer(app))!;
    await expect.poll(async () => (await views(app)).find((view) => view.id === "notch")?.visible).toBe(true);
    expect(await inView(app, "notch", NUB_DRAWN)).toBe(true);

    // The page has the keyboard as the renderer dies.
    await watchKeyboard(app, INVOICES);
    await app.evaluate(({ webContents }, url) => webContents.getAllWebContents().find((contents) => contents.getURL() === url)!.focus(), INVOICES);
    await expect.poll(() => app.evaluate(() => (globalThis as { __focusLog?: string[] }).__focusLog?.includes("page focus") ?? false)).toBe(true);
    await crashOverlays(app);

    // All nine come back, in one new renderer (the memory the shared renderer saves is kept), and put back in the window.
    await expect.poll(() => oneRenderer(app), { timeout: 15_000, message: "the nine views come back in one renderer" }).not.toBeNull();
    const second = (await oneRenderer(app))!;
    expect(second).not.toBe(first);
    // None took the keyboard from the page on the way: the page heard nothing, and no view has it.
    await expect.poll(() => keyboardNow(app)).toEqual({ views: [], page: [] });
    // The nub is on the desk again: its view over the page, drawing it.
    await expect.poll(async () => (await views(app)).find((view) => view.id === "notch")?.visible).toBe(true);
    await expect.poll(() => inView(app, "notch", NUB_DRAWN)).toBe(true);

    // A notice shows.
    await shell.keyboard.press("Meta+Shift+C");
    await expect
      .poll(() => inView<string>(app, "notice", "[...document.querySelectorAll('[data-testid=\"notice-card\"]')].map((card) => card.textContent).join('|')"))
      .toContain("URL copied");
    expect((await views(app)).find((view) => view.id === "notice")?.visible).toBe(true);

    // ⌘F's bar opens over the page and takes typing: the words reach its field and main's find.
    await shell.keyboard.press("Meta+f");
    await expect.poll(async () => (await views(app)).find((view) => view.id === "find")?.visible).toBe(true);
    await expect.poll(() => inView<{ focused: boolean }>(app, "find", FIND_FIELD).then((field) => field?.focused ?? false)).toBe(true);
    await expect.poll(() => keyboardNow(app)).toEqual({ views: ["find"], page: ["blur"] });
    await typeInFind(app, "Northstar");
    await expect.poll(() => inView<{ value: string }>(app, "find", FIND_FIELD).then((field) => field?.value ?? null)).toBe("Northstar");
    const findState = () => shell.evaluate(() => (window as unknown as { pistachio: PistachioApi }).pistachio.getFindState());
    await expect.poll(async () => (await findState()).query).toBe("Northstar");

    // The renderer dies again with the find bar typed in: it comes back open, its words in its field, with the keyboard
    // it had — and the page never had it meanwhile.
    await crashOverlays(app);
    await expect.poll(() => oneRenderer(app), { timeout: 15_000 }).not.toBeNull();
    await expect.poll(async () => (await views(app)).find((view) => view.id === "find")?.visible).toBe(true);
    await expect.poll(() => inView<{ value: string; focused: boolean }>(app, "find", FIND_FIELD)).toEqual({ value: "Northstar", focused: true });
    await expect.poll(() => keyboardNow(app)).toEqual({ views: ["find"], page: [] });
    expect((await findState()).open).toBe(true);

    // A renderer that keeps dying is let go: brought back three times within the minute, the fourth death is the last,
    // and the log says so.
    await crashOverlays(app);
    await expect.poll(() => oneRenderer(app), { timeout: 15_000 }).not.toBeNull();
    await crashOverlays(app);
    await expect.poll(() => mainLog.some((line) => line.includes("not brought back again")), { timeout: 5_000 }).toBe(true);
    await new Promise((done) => setTimeout(done, 1_500));
    expect((await views(app)).every((view) => view.crashed === true)).toBe(true);
  } finally {
    await app.close();
  }
});
