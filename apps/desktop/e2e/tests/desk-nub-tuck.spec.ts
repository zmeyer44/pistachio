/**
 * The Bar's nub tucked into the desk's corner (⌥Space, the `toggleNub`
 * shortcut; docs/desk-agent.md §1): over a live page the nub is main's notch
 * view, a view of its own whose whole box takes the pointer — so the page's
 * own corner could not be reached under it. Tucked, the nub shrinks into the
 * corner (the view drawing its way there, on the shell's clock), the view
 * goes, and the corner is the page's: a press there is the page's. The same
 * key brings it back. What the nub opens still comes out of it while it is
 * tucked (⌘I): the nub comes out of the corner with the pill, and goes back
 * in once the pill does.
 */

import { expect, test, type ElectronApplication } from "@playwright/test";
import type { WebContentsView } from "electron";
import { createGroup, INVOICES, launchDesk, openTabs, selectSpace, selectTab, settled } from "./desk-harness";
import { pageAt } from "./pages-harness";
import { liveViews } from "./windows";

type Bounds = { x: number; y: number; width: number; height: number };

/** The nub's own view over a live page (main's "notch" chrome view, by its hash) on screen: its box in the window, or null. */
function notchBounds(app: ElectronApplication): Promise<Bounds | null> {
  return app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    const view = window?.contentView.children.find(
      (child) => "webContents" in child && (child as WebContentsView).webContents.getURL().endsWith("#notch") && child.getVisible(),
    ) as WebContentsView | undefined;
    return view === undefined ? null : view.getBounds();
  });
}

/** What the nub's view says of its own page, read there (null while it has none). */
function inNotch<T>(app: ElectronApplication, script: string): Promise<T | null> {
  return app.evaluate(async ({ webContents }, source) => {
    const contents = webContents.getAllWebContents().find((candidate) => candidate.getURL().endsWith("#notch"));
    if (contents === undefined) return null;
    return (await contents.executeJavaScript(source)) as never;
  }, script) as Promise<T | null>;
}

/** The page of the view on top at a point of the window's content box, as the OS would hand it a press: its address. */
function topAt(app: ElectronApplication, at: { x: number; y: number }): Promise<string> {
  return app.evaluate(({ BrowserWindow }, point) => {
    const window = BrowserWindow.getAllWindows()[0]!;
    const views = window.contentView.children;
    for (let i = views.length - 1; i >= 0; i--) {
      const view = views[i]!;
      if (!("webContents" in view) || !view.getVisible()) continue;
      const bounds = view.getBounds();
      if (point.x < bounds.x || point.y < bounds.y || point.x >= bounds.x + bounds.width || point.y >= bounds.y + bounds.height) continue;
      return (view as WebContentsView).webContents.getURL();
    }
    return window.webContents.getURL();
  }, at);
}

/** A press at a point of the window's content box, landed on the view on top there. */
function pressAt(app: ElectronApplication, at: { x: number; y: number }): Promise<void> {
  return app.evaluate(async ({ BrowserWindow }, point) => {
    const window = BrowserWindow.getAllWindows()[0]!;
    let target = window.webContents;
    let local = point;
    const views = window.contentView.children;
    for (let i = views.length - 1; i >= 0; i--) {
      const view = views[i]!;
      if (!("webContents" in view) || !view.getVisible()) continue;
      const bounds = view.getBounds();
      if (point.x < bounds.x || point.y < bounds.y || point.x >= bounds.x + bounds.width || point.y >= bounds.y + bounds.height) continue;
      target = (view as WebContentsView).webContents;
      local = { x: point.x - bounds.x, y: point.y - bounds.y };
      break;
    }
    const x = Math.round(local.x);
    const y = Math.round(local.y);
    target.sendInputEvent({ type: "mouseMove", x, y });
    await new Promise((done) => setTimeout(done, 20));
    target.sendInputEvent({ type: "mouseDown", button: "left", clickCount: 1, x, y });
    await new Promise((done) => setTimeout(done, 30));
    target.sendInputEvent({ type: "mouseUp", button: "left", clickCount: 1, x, y });
    await new Promise((done) => setTimeout(done, 60));
  }, at);
}

/** ⌥Space struck in the page showing `url`, as a real key reaches it: main's before-input-event takes it from the page. */
function optionSpaceIn(app: ElectronApplication, url: string): Promise<void> {
  return app.evaluate(({ webContents }, address) => {
    const contents = webContents.getAllWebContents().find((candidate) => candidate.getURL() === address);
    if (contents === undefined) throw new Error(`no page at ${address}`);
    contents.sendInputEvent({ type: "keyDown", keyCode: "Space", modifiers: ["alt"] });
    contents.sendInputEvent({ type: "keyUp", keyCode: "Space", modifiers: ["alt"] });
  }, url);
}

/** The scale the nub's face is drawn at in the notch view now (1 at rest), or null while the view draws none. */
const VIEW_FACE_SCALE = `(() => {
  const face = document.querySelector('.desk-notch-view-nub [data-testid="desk-nub"]');
  if (!face) return null;
  const m = /scale\\(([-0-9.]+)\\)/.exec(face.style.transform);
  return m ? Number(m[1]) : 1;
})()`;

test("⌥Space tucks the nub into the corner — its view goes and the page's corner takes a press — and brings it back; ⌘I brings it out with the pill", { tag: ["@desk"] }, async () => {
  test.setTimeout(90_000);
  const { app, shell } = await launchDesk({ name: "nub-tuck" });
  try {
    const [invoice] = (await openTabs(shell, [INVOICES])) as [string];
    await createGroup(shell, "nub-tuck", [invoice], "Northstar", "green");
    await selectTab(shell, invoice);
    await selectSpace(shell, "nub-tuck");
    await settled(shell, app);
    const face = shell.getByTestId("desk-nub");
    const page = await pageAt(app, INVOICES);
    await page.evaluate(() => {
      const state = window as unknown as { __presses: Array<{ x: number; y: number }> };
      state.__presses = [];
      document.addEventListener("mousedown", (event) => state.__presses.push({ x: event.clientX, y: event.clientY }), true);
    });
    const presses = (): Promise<number> => page.evaluate(() => (window as unknown as { __presses: unknown[] }).__presses.length);

    // The page fills the desk, live, so the nub over it is the notch view — on top in the desk's corner, where the page
    // reaches too: a press there would be the view's.
    // (Up once its page has drawn the nub, a moment after the page under it is: main's notchDrawn.)
    await expect.poll(() => notchBounds(app)).not.toBeNull();
    const idle = await notchBounds(app);
    expect(idle).not.toBeNull();
    const corner = { x: idle!.x + idle!.width - 18, y: idle!.y + idle!.height - 18 };
    const live = (await liveViews(app)).find((view) => view.url === INVOICES);
    expect(live).toBeDefined();
    expect(corner.x).toBeLessThan(live!.bounds.x + live!.bounds.width);
    expect(corner.y).toBeLessThan(live!.bounds.y + live!.bounds.height);
    expect(await topAt(app, corner)).toMatch(/#notch$/);

    // ⌥Space in the page, slowed eightfold so its way can be read: the nub shrinks into the corner — in the notch view
    // too, on the shell's word of its way — and once it is in, the view goes and there is no hole in the desk's corner.
    await shell.evaluate(() => document.documentElement.style.setProperty("--desk-nub-time-scale", "8"));
    await optionSpaceIn(app, INVOICES);
    await expect(face).toHaveAttribute("data-tucked", "");
    let seen: number | null = null;
    await expect
      .poll(
        async () => {
          const scale = await inNotch<number | null>(app, VIEW_FACE_SCALE);
          if (scale !== null && scale > 0.1 && scale < 0.9) seen = scale;
          return seen !== null;
        },
        { intervals: [60], timeout: 3_000, message: "the notch view draws the nub on its way into the corner" },
      )
      .toBe(true);
    await expect.poll(() => notchBounds(app), { timeout: 6_000 }).toBeNull();
    await expect.poll(() => shell.locator(".desk-stage").evaluate((el) => (el as HTMLElement).style.getPropertyValue("--desk-notch-clip"))).toBe("");
    await shell.evaluate(() => document.documentElement.style.removeProperty("--desk-nub-time-scale"));

    // The corner is the page's: on top there, and a press there reaches it.
    expect(await topAt(app, corner)).toBe(INVOICES);
    const before = await presses();
    await pressAt(app, corner);
    await expect.poll(presses).toBe(before + 1);
    // (And nothing of the nub's was opened by it.)
    await expect(shell.locator('[data-testid="desk-nub-menu"][data-open]')).toHaveCount(0);

    // ⌥Space again (from the shell this time, as the keyboard has it there): the view is back over the page, its nub
    // grown out of the corner to its size, and the shell's face takes the pointer again.
    await shell.keyboard.press("Alt+Space");
    await expect(face).not.toHaveAttribute("data-tucked", "");
    await expect.poll(() => notchBounds(app)).toEqual(idle);
    await expect.poll(() => inNotch<number | null>(app, VIEW_FACE_SCALE)).toBe(1);
    await expect.poll(() => shell.locator(".desk-stage").evaluate((el) => (el as HTMLElement).style.getPropertyValue("--desk-notch-clip"))).not.toBe("");
    expect(await topAt(app, corner)).toMatch(/#notch$/);

    // Tucked again, ⌘I still asks: the nub comes out of the corner with the pill, and once the pill (empty) goes back
    // in, so does the nub.
    await optionSpaceIn(app, INVOICES);
    await expect.poll(() => notchBounds(app)).toBeNull();
    await shell.keyboard.press("Meta+i");
    await expect(shell.getByTestId("desk-bar")).not.toHaveAttribute("data-compact", "");
    await expect(face).not.toHaveAttribute("data-tucked", "");
    await shell.getByTestId("desk-bar-input").press("Escape");
    await expect(shell.getByTestId("desk-bar")).toHaveAttribute("data-compact", "");
    await expect(face).toHaveAttribute("data-tucked", "");
    await settled(shell, app);
    await expect.poll(() => notchBounds(app)).toBeNull();
    expect(await topAt(app, corner)).toBe(INVOICES);
  } finally {
    await app.close();
  }
});
