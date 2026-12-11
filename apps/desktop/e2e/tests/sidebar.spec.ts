import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { shellReady } from "./windows";
import type { PistachioApi } from "@pistachio/shell-contracts/ipc";
import type { SidebarState } from "@pistachio/shell-contracts/sidebar";
import { launchApp } from "./app";
import { openTabs } from "./desk-harness";
import { captureShell as captureWindowFrame, nextFrames, settled, snapshot } from "./chrome-harness";

/**
 * Let the column's glides land — a row mid-slide is not where a pointer
 * aims — then capture it, when captures are asked for. The shelf lives in
 * the chrome, so the shell capture shows the whole sidebar.
 */
async function atRest(app: ElectronApplication, shell: Page, filename: string): Promise<void> {
  await settled(shell.getByTestId("sidebar-chrome"));
  await captureWindowFrame(app, "sidebar", filename);
}

async function storedShelf(userData: string): Promise<SidebarState | null> {
  try {
    const raw = JSON.parse(await readFile(join(userData, "sidebar.json"), "utf8")) as Record<string, unknown>;
    const spaces = raw["spaces"];
    if (typeof spaces === "object" && spaces !== null) return (spaces as Record<string, SidebarState>)["work"] ?? null;
    return raw as unknown as SidebarState;
  } catch {
    return null;
  }
}

/** Right-click a row and pick a menu item by name. */
async function pick(shell: Page, target: ReturnType<Page["locator"]>, item: string | RegExp): Promise<void> {
  await target.click({ button: "right" });
  const menu = shell.getByTestId("context-menu");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem", { name: item }).click();
  await expect(menu).toHaveCount(0);
}

// One window with the organization's preset link: pins, folders and
// favorites, then a folder's colour and emoji, then selecting several rows.
test.describe.serial("the sidebar shelf", { tag: ["@sidebar"] }, () => {
  test.describe.configure({ timeout: 60_000 });
  let app: ElectronApplication;
  let userData: string;
  let shell: Page;

  test.beforeAll(async () => {
    // Start in the sidebar layout with one preset link, as a managed install would.
    ({ app, userData } = await launchApp({
      settings: {
        layout: { sidebar: "pinned" },
        workspace: { presetLinks: [{ title: "Invoice portal", url: "pistachio://demo/invoices" }] },
      },
      name: "sidebar",
    }));
    shell = await shellReady(app);
  });

  test.afterAll(async () => {
    await app?.close();
  });

  test("the sidebar keeps favorites, pins, and folders, and the organization's links lead the grid", async () => {
    const sidebar = shell.getByTestId("sidebar-chrome");
    await expect(sidebar).toBeVisible();

    // The column, top to bottom: address, the grid with the organization's
    // tile, the space header, an empty pinned section, "New tab", the tab.
    await expect(sidebar.getByTestId("sidebar-address")).toBeVisible();
    const preset = sidebar.getByTestId("preset-tile");
    await expect(preset).toHaveCount(1);
    await expect(preset).toHaveAttribute("aria-label", "Invoice portal");
    await expect(preset).not.toHaveAttribute("data-live");
    await expect(sidebar.getByTestId("sidebar-menu-button")).toHaveAttribute("aria-label", "Profile: Operations");
    await expect(sidebar.getByTestId("pinned-tab")).toHaveCount(0);
    await expect(sidebar.getByTestId("new-tab-button")).toBeVisible();

    // The section headers fold their rows away and bring them back.
    const liveHeader = sidebar.getByTestId("section-header-live");
    await expect(liveHeader).toHaveAttribute("aria-expanded", "true");
    const liveBody = sidebar.locator("#sidebar-section-live").locator("..");
    await liveHeader.click();
    await expect(liveHeader).toHaveAttribute("aria-expanded", "false");
    await expect(liveBody).toHaveAttribute("aria-hidden", "true");
    await expect.poll(async () => (await liveBody.boundingBox())?.height ?? -1).toBe(0);
    await liveHeader.click();
    await expect(liveHeader).toHaveAttribute("aria-expanded", "true");
    await expect(liveBody).toHaveAttribute("aria-hidden", "false");
    await expect.poll(async () => (await liveBody.boundingBox())?.height ?? 0).toBeGreaterThan(20);
    // The day's tabs (a page's tab, its space current, is drawn under the grid: not among them).
    const dayTabs = sidebar.getByRole("tablist", { name: "Open tabs" }).getByTestId("human-tab");
    await expect(dayTabs).toHaveCount(1);
    await atRest(app, shell, "01-shelf.png");

    // A preset opens as its own tab, bound to the tile: the tile lights up, and
    // its page's space is the desk's — the lit tile its only mark, no row of
    // its own under the grid, nor among the day's. Clicking it again shows
    // that tab, not another.
    await preset.click();
    await expect(preset).toHaveAttribute("data-live", "");
    await expect(preset).toHaveAttribute("aria-pressed", "true");
    await expect(dayTabs).toHaveCount(1);
    await expect(sidebar.getByTestId("human-tab")).toHaveCount(1);
    const tabCount = (): Promise<number> =>
      shell.evaluate(async () => (await (window as unknown as { pistachio: { getSnapshot(): Promise<{ tabs: unknown[] }> } }).pistachio.getSnapshot()).tabs.length);
    const opened = await tabCount();
    await preset.click();
    await expect(preset).toHaveAttribute("aria-pressed", "true");
    expect(await tabCount()).toBe(opened);
    await expect(sidebar.getByTestId("human-tab")).toHaveCount(1);
    // Closing the page keeps the tile. (⌘W is main's before-input-event,
    // which a synthetic key press never reaches; the menu is the same close.)
    await pick(shell, preset, "Close tab");
    await expect(preset).not.toHaveAttribute("data-live");
    await expect(preset).toHaveCount(1);
    // And it cannot be removed — the organization put it there.
    await preset.click({ button: "right" });
    const presetMenu = shell.getByTestId("context-menu");
    await expect(presetMenu).toContainText("Provided by your organization");
    await expect(presetMenu.getByRole("menuitem", { name: /Remove/ })).toHaveCount(0);
    await shell.keyboard.press("Escape");
    await expect(presetMenu).toHaveCount(0);

    // PIN. The day's tab moves above the divider as a pin — still live, still
    // the active card — and the day's list empties.
    const dayTab = sidebar.getByTestId("human-tab").first();
    await pick(shell, dayTab, "Pin tab");
    const pin = sidebar.getByTestId("pinned-tab");
    await expect(pin).toHaveCount(1);
    await expect(pin).toHaveAttribute("data-live", "");
    await expect(pin).toHaveAttribute("aria-selected", "true");
    await expect(sidebar.getByTestId("sidebar-tab-list").getByTestId("human-tab")).toHaveCount(0);
    await atRest(app, shell, "02-pinned.png");

    // Closing its page from the menu leaves the pin, dimmed, and a click
    // brings it back. (The row's own × closes the page AND drops the pin,
    // since 2026-11-25: the group's last test.)
    await pick(shell, pin, "Close tab");
    // Its page was the Profile's last tab: main stands a fresh empty space up, current, and the double sidebar's card
    // shows it — Pinned is Home's (docs/double-sidebar.md). Home chosen on the rail, with no Home tab left, opens one.
    await expect(shell.getByTestId("space-view")).toHaveCount(1);
    await expect(pin).toHaveCount(0);
    const beforeHome = new Set((await snapshot(shell)).tabs.map((tab) => tab.id));
    await shell.getByTestId("rail-home").click();
    await expect(pin).toHaveCount(1);
    await expect(pin).not.toHaveAttribute("data-live");
    await pin.click();
    await expect(pin).toHaveAttribute("data-live", "");
    // (Home's new tab closed again: the pin's page the Profile's only tab, as it was.)
    const homeTab = (await snapshot(shell)).tabs.find((tab) => !beforeHome.has(tab.id) && tab.anchorId === null);
    if (homeTab !== undefined) await shell.evaluate((tabId) => (window as unknown as { pistachio: PistachioApi }).pistachio.closeTab(tabId), homeTab.id);
    await expect.poll(async () => (await snapshot(shell)).tabs.length).toBe(1);

    // Unpin is a separate hover action: it removes the kept entry while its
    // open page returns to the day's tabs. Pin it again for the folder flow.
    await pin.hover();
    await pin.getByRole("button", { name: /^Unpin / }).click();
    await expect(pin).toHaveCount(0);
    const returnedTab = sidebar.getByTestId("human-tab").first();
    await expect(returnedTab).toHaveCount(1);
    await pick(shell, returnedTab, "Pin tab");
    await expect(pin).toHaveCount(1);
    await expect(pin).toHaveAttribute("data-live", "");

    // FOLDER. Created from the space header, named in place, then the pin
    // is moved in from its menu; the folder collapses and expands.
    await sidebar.getByTestId("new-tab-button").hover();
    await sidebar.getByTestId("new-folder-button").click();
    const nameInput = sidebar.getByTestId("folder-name-input");
    await expect(nameInput).toBeFocused();
    await nameInput.fill("Finance");
    await nameInput.press("Enter");
    const folder = sidebar.getByTestId("pinned-folder");
    await expect(folder).toHaveCount(1);
    await expect(folder).toHaveAttribute("aria-label", "Folder: Finance");
    await pick(shell, pin, "Move to “Finance”");
    await expect(pin).toHaveAttribute("data-folder-id", /.+/);
    await expect(pin).toHaveCSS("margin-left", "18px");
    await atRest(app, shell, "03-folder.png");
    await folder.click();
    await expect(folder).toHaveAttribute("aria-expanded", "false");
    await expect(pin).toHaveCount(0);
    await folder.click();
    await expect(folder).toHaveAttribute("aria-expanded", "true");
    await expect(pin).toHaveCount(1);

    // Folder-only deletion keeps its pins by promoting them to the top level.
    await pick(shell, folder, /^Delete folder$/);
    await expect(folder).toHaveCount(0);
    await expect(pin).toHaveCount(1);
    await expect(pin).toHaveAttribute("data-folder-id", "");

    // Recreate the folder so the destructive variant can be exercised after
    // the rest of the pin/favorite flow.
    await sidebar.getByTestId("new-tab-button").hover();
    await sidebar.getByTestId("new-folder-button").click();
    await expect(nameInput).toBeFocused();
    await nameInput.fill("Finance");
    await nameInput.press("Enter");
    await pick(shell, pin, "Move to “Finance”");
    await expect(pin).toHaveAttribute("data-folder-id", /.+/);

    // FAVORITE. The pin becomes a tile beside the organization's, and its
    // page follows: the tile is live, the pin is gone.
    await pick(shell, pin, "Add to favorites");
    const favorite = sidebar.getByTestId("favorite-tile");
    await expect(favorite).toHaveCount(1);
    await expect(favorite).toHaveAttribute("data-live", "");
    await expect(sidebar.getByTestId("pinned-tab")).toHaveCount(0);
    await atRest(app, shell, "04-favorite.png");

    // The shelf is on disk, and the folder survived the pin leaving it.
    await expect
      .poll(async () => {
        const shelf = await storedShelf(userData);
        return shelf === null ? null : { favorites: shelf.favorites.length, folders: shelf.entries.filter((e) => e.kind === "folder").map((e) => (e.kind === "folder" ? e.name : "")) };
      })
      .toEqual({ favorites: 1, folders: ["Finance"] });

    // Removing the favorite frees its page back into the day's tabs — the
    // only one there: closing the pin's page as the last tab left an empty
    // space, main making no tab of its own (docs/spaces.md §1).
    await pick(shell, favorite, "Remove from favorites");
    await expect(sidebar.getByTestId("favorite-tile")).toHaveCount(0);
    await expect(sidebar.getByTestId("sidebar-tab-list").getByTestId("human-tab")).toHaveCount(1);

    // Pin one open page, put it in the folder, then delete both folder and
    // contents. The pin disappears while its page returns to Live tabs.
    await shell.keyboard.press("Meta+d");
    await expect(sidebar.getByTestId("pinned-tab")).toHaveCount(1);
    await pick(shell, sidebar.getByTestId("pinned-tab"), "Move to “Finance”");
    await pick(shell, folder, "Delete folder and pins");
    await expect(sidebar.getByTestId("pinned-folder")).toHaveCount(0);
    await expect(sidebar.getByTestId("pinned-tab")).toHaveCount(0);
    await expect(sidebar.getByTestId("sidebar-tab-list").getByTestId("human-tab")).toHaveCount(1);
  });

  test("a folder takes a colour and an emoji from its menu, and keeps them on disk", async () => {
    const sidebar = shell.getByTestId("sidebar-chrome");
    // The new-folder control shows on the "New tab" row's hover.
    await sidebar.getByTestId("new-tab-button").hover();
    await sidebar.getByTestId("new-folder-button").click();
    const nameInput = sidebar.getByTestId("folder-name-input");
    await nameInput.fill("Travel");
    await nameInput.press("Enter");
    const folder = sidebar.locator('[data-testid="pinned-folder"][aria-label="Folder: Travel"]');
    const mark = folder.getByTestId("folder-mark");
    const menu = shell.getByTestId("context-menu");
    const stored = async () => (await storedShelf(userData))?.entries.find((entry) => entry.kind === "folder" && entry.name === "Travel");
    // A new folder is the plain icon in the chrome's own ink.
    await expect(mark).not.toHaveAttribute("data-group-color");
    await expect(mark.locator("svg")).toHaveCount(1);

    // A colour, from the same swatches a tab group has — after "none", which is where it starts.
    await folder.click({ button: "right" });
    await expect(menu.getByTestId("group-color-none")).toHaveAttribute("aria-checked", "true");
    await atRest(app, shell, "07-folder-style-menu.png");
    await menu.getByTestId("group-color-purple").click();
    await expect(menu).toHaveCount(0);
    await expect(mark).toHaveAttribute("data-group-color", "purple");
    await atRest(app, shell, "08-folder-colour.png");

    // An emoji from the grid replaces the icon; the colour stays, behind it.
    await folder.click({ button: "right" });
    await expect(menu.getByTestId("group-color-purple")).toHaveAttribute("aria-checked", "true");
    await menu.getByTestId("menu-emoji-choice").filter({ hasText: "✈️" }).click();
    await expect(menu).toHaveCount(0);
    await expect(mark).toHaveText("✈️");
    await expect(mark.locator("svg")).toHaveCount(0);
    await expect(mark).toHaveAttribute("data-group-color", "purple");

    // Any other emoji, typed: words do nothing, an emoji is taken at once.
    await folder.click({ button: "right" });
    const field = menu.getByTestId("menu-emoji-input");
    await field.fill("beach");
    await expect(menu).toBeVisible();
    await field.fill("🏝️");
    await expect(menu).toHaveCount(0);
    await expect(mark).toHaveText("🏝️");
    await atRest(app, shell, "09-folder-emoji.png");
    await expect.poll(stored).toMatchObject({ name: "Travel", color: "purple", emoji: "🏝️" });

    // The custom one shows in the field next time; the first cell puts the icon back, "none" the ink.
    await folder.click({ button: "right" });
    await expect(field).toHaveValue("🏝️");
    await menu.getByTestId("menu-emoji-reset").click();
    await expect(mark.locator("svg")).toHaveCount(1);
    await folder.click({ button: "right" });
    await menu.getByTestId("group-color-none").click();
    await expect(mark).not.toHaveAttribute("data-group-color");
    await expect.poll(stored).toMatchObject({ color: null, emoji: null });
  });

  test("tabs support range and additive selection with bulk context-menu actions", async () => {
    const sidebar = shell.getByTestId("sidebar-chrome");
    const liveTabs = sidebar.locator('#sidebar-section-live [data-testid="human-tab"]');
    // Three day tabs: the shelf flow above leaves some open; open the rest.
    const missing = Math.max(0, 3 - (await liveTabs.count()));
    await shell.evaluate(async (count) => {
      const api = (window as unknown as { pistachio: PistachioApi }).pistachio;
      // (Each a Home tab of its own — a loose one, Today's: a new tab in front would join the space in use.)
      for (let index = 0; index < count; index += 1) await api.createTab(`pistachio://demo/invoices?selection=${String(index)}`, { group: "loose" });
    }, missing);
    await expect(liveTabs).toHaveCount(3);

    // A plain click establishes the anchor. Shift selects the visible range;
    // Command toggles one member out without activating it.
    await liveTabs.first().click();
    await liveTabs.last().click({ modifiers: ["Shift"] });
    await expect(sidebar.locator("#sidebar-section-live [data-multi-selected]")).toHaveCount(3);
    await liveTabs.nth(1).click({ modifiers: ["Meta"] });
    await expect(sidebar.locator("#sidebar-section-live [data-multi-selected]")).toHaveCount(2);
    await atRest(app, shell, "05-multi-selected.png");

    await liveTabs.first().click({ button: "right" });
    let menu = shell.getByTestId("context-menu");
    await expect(menu).toContainText("2 tabs selected");
    await expect(menu.getByRole("menuitem", { name: "Pin selected tabs" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Close selected tabs" })).toBeVisible();
    await atRest(app, shell, "06-multi-select-menu.png");
    await menu.getByRole("menuitem", { name: "New folder with selected tabs" }).click();

    const pins = sidebar.getByTestId("pinned-tab");
    await expect(pins).toHaveCount(2);
    await expect(liveTabs).toHaveCount(1);
    const folderName = sidebar.getByTestId("folder-name-input");
    await expect(folderName).toBeFocused();
    await folderName.fill("Selected tabs");
    await folderName.press("Enter");

    // The same range model spans pinned rows. Their bulk menu exposes Unpin,
    // which removes the pins while returning both pages to Live tabs.
    await pins.first().click();
    await pins.last().click({ modifiers: ["Shift"] });
    await expect(sidebar.locator('[data-testid="pinned-tab"][data-multi-selected]')).toHaveCount(2);
    await pins.first().click({ button: "right" });
    menu = shell.getByTestId("context-menu");
    await menu.getByRole("menuitem", { name: "Unpin selected tabs" }).click();
    await expect(pins).toHaveCount(0);
    await expect(liveTabs).toHaveCount(3);

    // Individual additive selection works after the rows change identity,
    // and Close applies only to the selected open tabs.
    await liveTabs.first().click({ modifiers: ["Meta"] });
    await liveTabs.last().click({ modifiers: ["Meta"] });
    await expect(sidebar.locator("#sidebar-section-live [data-multi-selected]")).toHaveCount(2);
    await liveTabs.first().click({ button: "right" });
    menu = shell.getByTestId("context-menu");
    await menu.getByRole("menuitem", { name: "Close selected tabs" }).click();
    await expect(liveTabs).toHaveCount(1);
  });

  test("a pin's × closes its page and drops the pin with it", async () => {
    const sidebar = shell.getByTestId("sidebar-chrome");
    const liveTabs = sidebar.locator('#sidebar-section-live [data-testid="human-tab"]');
    const pin = sidebar.getByTestId("pinned-tab");
    await expect(pin).toHaveCount(0);
    // A second day tab beside the one the selection flow left — a Home tab of its own, the tab in use — pinned.
    await expect(liveTabs).toHaveCount(1);
    const kept = (await snapshot(shell)).tabs.map((tab) => tab.id);
    expect(kept).toHaveLength(1);
    await shell.evaluate(() => (window as unknown as { pistachio: PistachioApi }).pistachio.createTab("pistachio://demo/invoices?pin=close", { group: "loose" }));
    await expect(liveTabs).toHaveCount(2);
    await pick(shell, sidebar.locator('#sidebar-section-live [data-testid="human-tab"][aria-selected="true"]'), "Pin tab");
    await expect(pin).toHaveCount(1);
    await expect(pin).toHaveAttribute("data-live", "");
    await expect(pin).toHaveAttribute("aria-selected", "true");
    await expect(liveTabs).toHaveCount(1);
    const pinsOnDisk = async (): Promise<number | null> => (await storedShelf(userData))?.entries.filter((entry) => entry.kind === "pin").length ?? null;
    await expect.poll(pinsOnDisk).toBe(1);
    // (Its page is the tab bound to it, one of two.)
    expect((await snapshot(shell)).tabs.filter((tab) => tab.anchorId !== null)).toHaveLength(1);
    expect((await snapshot(shell)).tabs).toHaveLength(2);

    // The × on its row's hover, the direct control: the row goes, and so does its page — not back among the day's
    // tabs, as Unpin beside it leaves it, nor kept dimmed, as the × left it until 2026-11-25.
    await pin.hover();
    const close = pin.getByRole("button", { name: /^Close and unpin / });
    await expect(close).toBeVisible();
    await atRest(app, shell, "07-pin-close.png");
    await close.click();
    await expect(pin).toHaveCount(0);
    await expect(liveTabs).toHaveCount(1);
    await expect.poll(async () => (await snapshot(shell)).tabs.map((tab) => tab.id)).toEqual(kept);
    // And the pin is off the shelf on disk: nothing to come back dimmed at the next launch.
    await expect.poll(pinsOnDisk).toBe(0);
  });
});

/**
 * Press on `from`, travel to a point, release — a real pointer drag through
 * the shell page. Rows FLIP-slide for 280ms after any relayout and hit-testing
 * follows the transform, so the press waits for the column to settle first —
 * or it would land on the row still sliding across the one it aims at.
 */
async function drag(shell: Page, from: ReturnType<Page["locator"]>, to: { x: number; y: number }, whileHeld?: () => Promise<void>): Promise<void> {
  await settled(shell.getByTestId("sidebar-chrome"));
  const box = await from.boundingBox();
  if (box === null) throw new Error("drag source has no box");
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await shell.mouse.move(startX, startY);
  await shell.mouse.down();
  // Past the 5px threshold first, then to the target in steps so every row
  // on the way sees a move.
  await shell.mouse.move(startX, startY + 8, { steps: 2 });
  await shell.mouse.move(to.x, to.y, { steps: 12 });
  // The drop target follows the last move on the next frame.
  await nextFrames(shell);
  await whileHeld?.();
  await shell.mouse.up();
}

// Its own window: the drags start from an empty favorites grid, which the
// shelf's preset link above would fill.
test("rows and tiles drag between the day's tabs, the pinned tree, its folders, and the favorites grid", { tag: ["@sidebar"] }, async () => {
  const { app } = await launchApp({ settings: { layout: { sidebar: "pinned" } }, name: "sidebar-drag" });
  try {
    const shell = await shellReady(app);
    const sidebar = shell.getByTestId("sidebar-chrome");
    await expect(sidebar).toBeVisible();
    const list = sidebar.getByTestId("sidebar-tab-list");
    const dayTab = list.getByTestId("human-tab").first();
    await expect(dayTab).toBeVisible();
    // With nothing kept and no drag in flight, the grid takes no room.
    await expect(sidebar.getByTestId("favorites-grid")).toHaveCount(0);

    // A day tab dragged above the "New tab" row becomes a pin.
    const divider = await sidebar.getByTestId("new-tab-button").boundingBox();
    if (divider === null) throw new Error("no new tab row");
    await drag(shell, dayTab, { x: divider.x + 40, y: divider.y + 4 });
    const pin = sidebar.getByTestId("pinned-tab");
    await expect(pin).toHaveCount(1);
    await expect(pin).toHaveAttribute("data-live", "");
    await expect(list.getByTestId("human-tab")).toHaveCount(0);

    // A pin dropped on a folder's header goes inside it. (New folder shows on the "New tab" row's hover. The pin's page
    // alone is Home's, its desk up — and Home draws no Context row under it, 2026-10-21.)
    await expect(sidebar.getByTestId("pinned-section").getByTestId("desk-stack")).toHaveCount(0);
    await settled(sidebar);
    await sidebar.getByTestId("new-tab-button").hover();
    await sidebar.getByTestId("new-folder-button").click();
    const nameInput = sidebar.getByTestId("folder-name-input");
    await nameInput.fill("Ops");
    await nameInput.press("Enter");
    const folder = sidebar.getByTestId("pinned-folder");
    await expect(folder).toHaveAttribute("aria-label", "Folder: Ops");
    const folderBox = await folder.boundingBox();
    if (folderBox === null) throw new Error("no folder box");
    await drag(shell, pin, { x: folderBox.x + folderBox.width / 2, y: folderBox.y + folderBox.height / 2 });
    await expect(pin).toHaveAttribute("data-folder-id", /.+/);
    await expect(pin).toHaveCSS("margin-left", "18px");

    // A pin dragged onto the grid — which, empty, appears over the address
    // row to receive it rather than pushing the list — becomes a favorite.
    const address = await sidebar.getByTestId("sidebar-address").boundingBox();
    if (address === null) throw new Error("no address row");
    await drag(shell, pin, { x: address.x + 40, y: address.y + address.height / 2 });
    const favorite = sidebar.getByTestId("favorite-tile");
    await expect(favorite).toHaveCount(1);
    await expect(favorite).toHaveAttribute("data-live", "");
    await expect(sidebar.getByTestId("pinned-tab")).toHaveCount(0);
    await atRest(app, shell, "05-dragged.png");

    // A favorite dragged below the "New tab" row brings its page down: a day
    // tab again, and the favorite stays, closed (its menu's Remove removes it).
    const newTab = await sidebar.getByTestId("new-tab-button").boundingBox();
    if (newTab === null) throw new Error("no new tab row");
    await drag(shell, favorite, { x: newTab.x + 40, y: newTab.y + newTab.height + 20 });
    await expect(list.getByTestId("human-tab")).toHaveCount(1);
    await expect(sidebar.getByTestId("favorite-tile")).toHaveCount(1);
    await expect(sidebar.getByTestId("favorite-tile")).not.toHaveAttribute("data-live", /.*/);
    // The folder is still there for the next page.
    await expect(folder).toHaveCount(1);
  } finally {
    await app.close();
  }
});

// Its own window: four day tabs, the last two of them an open group.
test("a row dragged below the last tab lands last, without scrolling the list away, and never in a space that ends the day's row", { tag: ["@sidebar"] }, async () => {
  const { app } = await launchApp({ settings: { layout: { sidebar: "pinned" } }, name: "sidebar-drag-end" });
  try {
    const shell = await shellReady(app);
    const list = shell.getByTestId("sidebar-tab-list");
    const rows = list.locator("[data-tab-id]");
    // Three more day tabs, each a loose one (opened in the background: a new tab in front would join the current space).
    await openTabs(shell, ["pistachio://demo/invoices?row=1", "pistachio://demo/invoices?row=2", "pistachio://demo/invoices?row=3"]);
    await expect(rows).toHaveCount(4);
    const order = (): Promise<string[]> => rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-tab-id") ?? ""));

    // Held at the very bottom of the column, far below the last tab: the
    // list has nothing to scroll, so it stays put while the row waits there.
    const column = await list.boundingBox();
    if (column === null) throw new Error("no tab list");
    const [first] = await order();
    await drag(shell, rows.first(), { x: column.x + column.width / 2, y: column.y + column.height - 6 }, async () => {
      for (const dx of [3, -3, 3, -3, 3, -3]) {
        await shell.mouse.move(column.x + column.width / 2 + dx, column.y + column.height - 6);
        await nextFrames(shell);
      }
      expect(await list.evaluate((el) => el.scrollTop)).toBe(0);
    });
    await expect.poll(async () => (await order()).at(-1)).toBe(first);

    // The last two tabs grouped: the group ends the day's row — on the desktop a tile on the rail, its tabs not
    // Today's (docs/double-sidebar.md), the first tab in use so Home stays shown. A row dropped well below Today's last
    // lands last in Today, just after the row it was let go under (the space keeping its place after that, as the
    // person saw it), and never in the space. (Until 2026-10-13 the group's rows ended the one list, and the row landed
    // after them.)
    const [kept] = await order();
    await shell.evaluate((tabId) => (window as unknown as { pistachio: PistachioApi }).pistachio.selectTab(tabId), kept!);
    const grouped = (await order()).slice(-2);
    await shell.evaluate(
      async ({ tabIds }) => {
        const pistachio = (window as unknown as { pistachio: PistachioApi }).pistachio;
        await pistachio.tabGroupCommand({ type: "create", id: "end-group", tabIds, title: "End", color: "blue" });
      },
      { tabIds: grouped },
    );
    await expect(shell.locator('[data-testid="rail-space"][data-group-id="end-group"]')).toHaveCount(1);
    await expect(rows).toHaveCount(2);
    const lastBox = await rows.last().boundingBox();
    if (lastBox === null) throw new Error("no last tab");
    const [moved] = await order();
    const dayOrder = async (): Promise<string[]> => (await snapshot(shell)).tabs.filter((tab) => tab.anchorId === null).map((tab) => tab.id);
    await drag(shell, rows.first(), { x: lastBox.x + lastBox.width / 2, y: lastBox.y + lastBox.height + 60 });
    await expect.poll(async () => (await order()).at(-1)).toBe(moved);
    const [under] = await order();
    expect((await dayOrder()).indexOf(moved!)).toBe((await dayOrder()).indexOf(under!) + 1);
    expect((await snapshot(shell)).tabGroups.find((group) => group.id === "end-group")?.tabIds).toEqual(grouped);
  } finally {
    await app.close();
  }
});
