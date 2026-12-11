/**
 * The shortcut sheet (@pistachio/shell-contracts/shortcut-sheet; components/ShortcutSheet.tsx): ⌥ held on its own for
 * a second, in whichever view has the keyboard — here a live page, whose keys only main hears — brings up every key
 * the window answers, as the person has them, over the page; letting go puts it away. Another key or a press during
 * the hold is no hold. A key struck over the sheet puts it away and goes on to the page (⌥Space still tucks the nub);
 * Escape and a press only put it away.
 *
 * Keys are sent as the OS would deliver them: to the page's view while it has the keyboard, then to the shell's, which
 * main gives the keyboard to as the sheet comes up (where ⌥'s release is heard).
 */

import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import type { WebContentsView } from "electron";
import type { PistachioApi } from "@pistachio/shell-contracts/ipc";
import { createGroup, INVOICES, launchDesk, openTabs, selectSpace, selectTab, settled } from "./desk-harness";
import { captureShell, pageAt } from "./pages-harness";

type Key = { type: "keyDown" | "keyUp"; keyCode: string; modifiers?: ("alt" | "shift" | "meta" | "control")[] };

/** Keys sent to the page at `url` ("shell": the shell's own view), one after another; main's clock when the first went. */
function keysTo(app: ElectronApplication, target: string, keys: Key[]): Promise<number> {
  return app.evaluate(({ BrowserWindow, webContents }, { target, keys }) => {
    const contents =
      target === "shell"
        ? BrowserWindow.getAllWindows()[0]!.webContents
        : webContents.getAllWebContents().find((candidate) => candidate.getURL() === target);
    if (contents === undefined) throw new Error(`no view at ${target}`);
    const at = Date.now();
    for (const key of keys) contents.sendInputEvent({ ...key, modifiers: key.modifiers ?? [] });
    return at;
  }, { target, keys });
}

/** A press sent to the page at `url` ("shell": the shell's view), at a point of it. */
function pressIn(app: ElectronApplication, target: string, at: { x: number; y: number }): Promise<void> {
  return app.evaluate(async ({ BrowserWindow, webContents }, { target, at }) => {
    const contents =
      target === "shell"
        ? BrowserWindow.getAllWindows()[0]!.webContents
        : webContents.getAllWebContents().find((candidate) => candidate.getURL() === target);
    if (contents === undefined) throw new Error(`no view at ${target}`);
    contents.sendInputEvent({ type: "mouseMove", ...at });
    contents.sendInputEvent({ type: "mouseDown", button: "left", clickCount: 1, ...at });
    await new Promise((done) => setTimeout(done, 30));
    contents.sendInputEvent({ type: "mouseUp", button: "left", clickCount: 1, ...at });
  }, { target, at });
}

/** Whether the page at `url`'s own view is on screen (a shell overlay hides it under its still). */
function pageViewShown(app: ElectronApplication, url: string): Promise<boolean> {
  return app.evaluate(({ BrowserWindow }, address) => {
    const window = BrowserWindow.getAllWindows()[0]!;
    return window.contentView.children.some(
      (child) => "webContents" in child && (child as WebContentsView).webContents.getURL() === address && child.getVisible(),
    );
  }, url);
}

const OPTION_DOWN: Key = { type: "keyDown", keyCode: "Alt", modifiers: ["alt"] };
const OPTION_UP: Key = { type: "keyUp", keyCode: "Alt" };

/** When the sheet was last put up in the shell (Date.now()), or null since `armSheetWatch`. */
const sheetSeen = (shell: Page): Promise<number | null> => shell.evaluate(() => (window as unknown as { __sheetSeen: number | null }).__sheetSeen);

/** Note, in the shell, the moment the sheet is put up; forget any before. */
function armSheetWatch(shell: Page): Promise<void> {
  return shell.evaluate(() => {
    const state = window as unknown as { __sheetSeen: number | null; __sheetWatch?: MutationObserver };
    state.__sheetSeen = null;
    if (state.__sheetWatch !== undefined) return;
    state.__sheetWatch = new MutationObserver(() => {
      if (state.__sheetSeen === null && document.querySelector('[data-testid="shortcut-sheet-veil"]') !== null) state.__sheetSeen = Date.now();
    });
    state.__sheetWatch.observe(document.body, { childList: true, subtree: true });
  });
}

test.describe.serial("the shortcut sheet: ⌥ held alone", { tag: ["@settings"] }, () => {
  let app: ElectronApplication;
  let shell: Page;
  let page: Page;
  const sheet = (): ReturnType<Page["locator"]> => shell.locator('[data-testid="shortcut-sheet-veil"][data-ready]');
  /** The keys the page heard, as `key+alt` when ⌥ was down. */
  const pageKeys = (): Promise<string[]> => page.evaluate(() => (window as unknown as { __keys: string[] }).__keys);

  test.beforeAll(async () => {
    ({ app, shell } = await launchDesk({ name: "shortcut-sheet" }));
    const [invoice] = (await openTabs(shell, [INVOICES])) as [string];
    await createGroup(shell, "sheet", [invoice], "Northstar", "green");
    await selectTab(shell, invoice);
    await selectSpace(shell, "sheet");
    await settled(shell, app);
    await expect.poll(() => pageViewShown(app, INVOICES)).toBe(true);
    page = await pageAt(app, INVOICES);
    await page.evaluate(() => {
      const state = window as unknown as { __keys: string[] };
      state.__keys = [];
      document.addEventListener("keydown", (event) => state.__keys.push(`${event.key}${event.altKey ? "+alt" : ""}`), true);
    });
    // A key of the person's own, to be listed as theirs.
    await shell.evaluate(() => (window as unknown as { pistachio: PistachioApi }).pistachio.updateSettings({ shortcuts: { openNotes: "Mod+Alt+O" } }));
    await expect.poll(() => shell.evaluate(() => (window as unknown as { pistachio: PistachioApi }).pistachio.getSettings().then((s) => s.shortcuts.openNotes))).toBe("Mod+Alt+O");
  });

  test.afterAll(async () => {
    await app?.close();
  });

  test("comes up a second into the hold, over the page, listing the person's keys; letting go of ⌥ puts it away", async () => {
    await armSheetWatch(shell);
    const sent = await keysTo(app, INVOICES, [OPTION_DOWN]);
    // (The time itself is what is tested: not up at half the hold.)
    await shell.waitForTimeout(500);
    expect(await sheetSeen(shell), "not before the second is up").toBeNull();
    await expect(sheet()).toBeVisible({ timeout: 3_000 });
    const seen = (await sheetSeen(shell)) ?? 0;
    expect(seen - sent, "about a second into the hold").toBeGreaterThanOrEqual(990);
    expect(seen - sent).toBeLessThan(2_500);
    // Over the page: its live view is down under the shell's still of it.
    expect(await pageViewShown(app, INVOICES)).toBe(false);

    const row = (action: string) => shell.locator(`[data-testid="shortcut-sheet-row"][data-action="${action}"]`);
    await expect(row("newTab")).toContainText("New tab");
    await expect(row("newTab")).toContainText("⌘T");
    await expect(row("toggleNub")).toContainText("⌥Space");
    await expect(row("openNotes"), "the person's own key").toContainText("⌘⌥O");
    await expect(row("goToSpaces")).toContainText("Go to space 1–8");
    await expect(row("switchTabs")).toContainText("⌥⌘");
    await expect(shell.getByTestId("shortcut-sheet-group").first()).toContainText("Tabs");
    // (For a person reviewing the change: the sheet over the desk, its entrance run out.)
    await captureShell(app, "shortcut-sheet.png", 400);

    // Still held, it stays.
    await keysTo(app, "shell", [{ ...OPTION_DOWN }]);
    await expect(sheet()).toBeVisible();
    // Let go — in the shell, which has had the keyboard since the sheet came up.
    await keysTo(app, "shell", [OPTION_UP]);
    await expect(shell.getByTestId("shortcut-sheet-veil")).toHaveCount(0);
    await expect.poll(() => pageViewShown(app, INVOICES)).toBe(true);
  });

  test("another key, or a press, before the second is up is no hold", async () => {
    await armSheetWatch(shell);
    await keysTo(app, INVOICES, [OPTION_DOWN]);
    await shell.waitForTimeout(300);
    await keysTo(app, INVOICES, [
      { type: "keyDown", keyCode: "b", modifiers: ["alt"] },
      { type: "keyUp", keyCode: "b", modifiers: ["alt"] },
    ]);
    // (Past where the hold would have run out.)
    await shell.waitForTimeout(1_200);
    expect(await sheetSeen(shell), "a key struck with ⌥").toBeNull();
    await keysTo(app, INVOICES, [OPTION_UP]);

    await keysTo(app, INVOICES, [OPTION_DOWN]);
    await shell.waitForTimeout(300);
    await pressIn(app, INVOICES, { x: 200, y: 200 });
    await shell.waitForTimeout(1_200);
    expect(await sheetSeen(shell), "an Option-click").toBeNull();
    await keysTo(app, INVOICES, [OPTION_UP]);
  });

  test("Escape and a press only put it away: the page under it hears neither", async () => {
    await keysTo(app, INVOICES, [OPTION_DOWN]);
    await expect(sheet()).toBeVisible({ timeout: 3_000 });
    const before = (await pageKeys()).length;
    await keysTo(app, "shell", [{ type: "keyDown", keyCode: "Escape", modifiers: ["alt"] }]);
    await expect(shell.getByTestId("shortcut-sheet-veil")).toHaveCount(0);
    await keysTo(app, "shell", [{ type: "keyUp", keyCode: "Escape", modifiers: ["alt"] }, OPTION_UP]);
    await expect.poll(() => pageViewShown(app, INVOICES)).toBe(true);
    expect((await pageKeys()).slice(before).filter((key) => key.startsWith("Escape"))).toEqual([]);

    await keysTo(app, INVOICES, [OPTION_DOWN]);
    await expect(sheet()).toBeVisible({ timeout: 3_000 });
    await pressIn(app, "shell", { x: 700, y: 450 });
    await expect(shell.getByTestId("shortcut-sheet-veil")).toHaveCount(0);
    await keysTo(app, "shell", [OPTION_UP]);
    await expect.poll(() => pageViewShown(app, INVOICES)).toBe(true);
  });

  test("a key struck over it puts it away and goes on to the page — ⌥Space still tucks the nub", async () => {
    // A key that is no binding of the app's: the page hears it, sent on to it with the keyboard.
    await keysTo(app, INVOICES, [OPTION_DOWN]);
    await expect(sheet()).toBeVisible({ timeout: 3_000 });
    const before = (await pageKeys()).length;
    await keysTo(app, "shell", [{ type: "keyDown", keyCode: "b", modifiers: ["alt"] }]);
    await expect(shell.getByTestId("shortcut-sheet-veil")).toHaveCount(0);
    await expect.poll(async () => (await pageKeys()).slice(before), "the page heard ⌥B, sent on to it").toEqual(["b+alt"]);
    await keysTo(app, INVOICES, [{ type: "keyUp", keyCode: "b", modifiers: ["alt"] }, OPTION_UP]);

    // One of the app's: it does what it does (main takes it from the page, as it does any binding struck there).
    const face = shell.getByTestId("desk-nub");
    await expect(face).not.toHaveAttribute("data-tucked", "");
    await keysTo(app, INVOICES, [OPTION_DOWN]);
    await expect(sheet()).toBeVisible({ timeout: 3_000 });
    await keysTo(app, "shell", [{ type: "keyDown", keyCode: "Space", modifiers: ["alt"] }]);
    await expect(shell.getByTestId("shortcut-sheet-veil")).toHaveCount(0);
    await expect(face).toHaveAttribute("data-tucked", "");
    // (The rest of the keystroke lands in the page, which has the keyboard back.)
    await keysTo(app, INVOICES, [{ type: "keyUp", keyCode: "Space", modifiers: ["alt"] }, OPTION_UP]);
    // And back out.
    await keysTo(app, INVOICES, [
      { type: "keyDown", keyCode: "Space", modifiers: ["alt"] },
      { type: "keyUp", keyCode: "Space", modifiers: ["alt"] },
    ]);
    await expect(face).not.toHaveAttribute("data-tucked", "");
  });
});
