// (Types only: a runtime import here would make the media module one both preloads share, and Rollup would split it
// into a chunk the sandboxed tab preload cannot require.)
import type { MediaControl } from "./media.js";

/**
 * The desk: an experimental view of ONE tab group in which every tab is a
 * free window — dragged, thrown, resized and stacked inside the page area —
 * instead of a pane that fills it. The layout, the motion and the variants
 * all live in the shell (@pistachio/shell-ui components/desk); what main
 * needs to know is only what it must do on the NATIVE side:
 *
 * - which tab views are desk windows, so a modifier + press on one of their
 *   PAGES is taken from the page and handed to the shell as the start of a
 *   window move (a page is its own WebContentsView; the shell never sees a
 *   pointer that lands on it),
 * - that the panes it is given are STACKED (BrowserLayout.stacked): the
 *   views are listed bottom to top, and overlapping live pages must paint
 *   in that order,
 * - stills of those pages, for the moments a window is drawn by the shell
 *   (in flight, behind another window, in the inventory).
 * - which pages are MASKED (DeskMask): cut down to a region the person
 *   chose, which main shows alone and scaled like a picture while the page
 *   goes on laying out at its old size.
 * - which pages are ZOOMED (DeskZoomedPage): a MINIMIZED window's, shown as
 *   if the page were zoomed out, so a small window still shows the page as
 *   it lays out on a desk-sized one — and a window growing back from
 *   minimized, held at its new size until it lands there. Any window taking
 *   less than the whole desk is zoomed out too, the further the less of it
 *   it takes (the desk's Page zoom, Fit).
 *
 * Pure on purpose — no Electron, no DOM — so vitest pins it under node.
 */

/**
 * The grab key: what, held, turns a press on a desk page into a window move. Shift and Option together (`shift-alt`,
 * the default), or Option or Command alone. (Until 2026-11-24 the default was Shift alone, `shift`: it took every
 * Shift-click from a page, and Shift held for anything else — a selection being extended — grabbed the window.)
 */
export type DeskGrabModifier = "shift-alt" | "alt" | "meta";

export const DESK_GRAB_MODIFIERS: readonly DeskGrabModifier[] = ["shift-alt", "alt", "meta"];

export function isDeskGrabModifier(value: unknown): value is DeskGrabModifier {
  return value === "shift-alt" || value === "alt" || value === "meta";
}

/** Whether the keys held down are the desk's grab key: each key of it (Shift and Option are both wanted, neither alone), whatever else is held. */
export function holdsDeskGrab(keys: { shift: boolean; alt: boolean; meta: boolean }, grab: DeskGrabModifier | null): boolean {
  switch (grab) {
    case "shift-alt":
      return keys.shift && keys.alt;
    case "alt":
      return keys.alt;
    case "meta":
      return keys.meta;
    default:
      return false;
  }
}

/** A box in the window's content coordinates. */
export interface DeskBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A desk window's mask: the region of its page the person chose to keep,
 * in the page's own box as it stood when masked (the window's content px),
 * and that box's size. Main keeps the page laying out at that size — no
 * responsive reflow — and shows only the region, scaled to the window
 * (Chromium's viewport override, re-aimed as the page scrolls so the region
 * stays the same part of the page's box). The override does not map input,
 * so main does: a mouse event on a masked view is re-sent at the page's own
 * point under the pointer, and the page is used as it always is.
 */
export interface DeskMask {
  x: number;
  y: number;
  width: number;
  height: number;
  pageWidth: number;
  pageHeight: number;
}

/** The smallest region worth keeping, each way. */
export const MIN_DESK_MASK = 16;
/** A page box larger than this is not one a window has. */
const MAX_DESK_PAGE = 16_384;

export function isDeskMask(value: unknown): value is DeskMask {
  if (typeof value !== "object" || value === null) return false;
  const mask = value as Record<string, unknown>;
  if (!(["x", "y", "width", "height", "pageWidth", "pageHeight"] as const).every((key) => typeof mask[key] === "number" && Number.isFinite(mask[key])))
    return false;
  const { x, y, width, height, pageWidth, pageHeight } = mask as unknown as DeskMask;
  return (
    pageWidth >= MIN_DESK_MASK &&
    pageHeight >= MIN_DESK_MASK &&
    pageWidth <= MAX_DESK_PAGE &&
    pageHeight <= MAX_DESK_PAGE &&
    width >= MIN_DESK_MASK &&
    height >= MIN_DESK_MASK &&
    x >= 0 &&
    y >= 0 &&
    x + width <= pageWidth + 0.5 &&
    y + height <= pageHeight + 0.5
  );
}

/** Names a mask, so a still can say which one it shows (PaneStill.mask). */
export function deskMaskKey(mask: DeskMask): string {
  return [mask.x, mask.y, mask.width, mask.height, mask.pageWidth, mask.pageHeight].map((value) => Math.round(value)).join(",");
}

/** A masked desk page, and the size its window shows the region at (the view's box, when it is live). */
export interface DeskMaskedPage {
  tabId: string;
  mask: DeskMask;
  width: number;
  height: number;
}

function isDeskMaskedPage(value: unknown): value is DeskMaskedPage {
  if (typeof value !== "object" || value === null) return false;
  const page = value as Record<string, unknown>;
  return (
    typeof page["tabId"] === "string" &&
    page["tabId"].length > 0 &&
    page["tabId"].length <= 128 &&
    isDeskMask(page["mask"]) &&
    (["width", "height"] as const).every((key) => typeof page[key] === "number" && Number.isFinite(page[key]) && page[key] >= 1 && page[key] <= MAX_DESK_PAGE)
  );
}

/**
 * A MINIMIZED desk window shows its page as if the page were zoomed to
 * this: laid out at its page box over this, and drawn scaled down into
 * it. A small window would otherwise show a responsive page's narrowest
 * layout (its navbar, and little else).
 */
export const DESK_MINI_ZOOM = 0.5;

/**
 * A desk page shown at a zoom: its window's page box (`width` × `height`,
 * the view's size at rest — all of it, though the view may be cut short
 * where a minimized window peeks from the desk's foot), and the zoom it is
 * shown at. Main lays the page out at the box over the zoom and draws it
 * scaled into the view (Chromium's device emulation, which maps input
 * itself), whatever the view's own size: a view cut short shows the top of
 * the page, and the page never learns of it. A window smaller than the desk
 * shows its page at a zoom below 1 too, for its share of the desk (the
 * shell's pageZoom, between 0.5 and 1). A zoom of 1 holds a page
 * growing back from minimized at the size it is growing to, so it lays
 * out once, there, not at every size between; its emulation comes off
 * once the page is no longer listed.
 */
export interface DeskZoomedPage {
  tabId: string;
  width: number;
  height: number;
  zoom: number;
}

function isDeskZoomedPage(value: unknown): value is DeskZoomedPage {
  if (typeof value !== "object" || value === null) return false;
  const page = value as Record<string, unknown>;
  return (
    typeof page["tabId"] === "string" &&
    page["tabId"].length > 0 &&
    page["tabId"].length <= 128 &&
    (["width", "height"] as const).every((key) => typeof page[key] === "number" && Number.isFinite(page[key]) && page[key] >= 1 && page[key] <= MAX_DESK_PAGE) &&
    typeof page["zoom"] === "number" &&
    Number.isFinite(page["zoom"]) &&
    page["zoom"] >= 0.25 &&
    page["zoom"] <= 1
  );
}

/**
 * How far down a desk page the pointer brings out a drawer that has to push
 * its window down to come out (the shell's Drawer frame, docs/desk.md): the
 * top of the page, as the pointer at the top of the main window's pane
 * brings out its toolbar.
 */
export const DESK_DRAWER_TRIGGER = 10;

/**
 * How far down its page the pointer keeps such a drawer out once it is out.
 * The drawer pushed the page down: what was at the page's top — a site's
 * header, its buttons — is the pointer's to reach without the drawer going
 * back in and the page jumping up from under it.
 */
export const DESK_DRAWER_KEEP = 120;

/**
 * Main → shell: the pointer came onto a desk page (`over`), or went off it,
 * or moved into or out of the page's top band (`top`, DESK_DRAWER_TRIGGER)
 * or the band a drawer out stays out for (`near`, DESK_DRAWER_KEEP). Over a
 * live page the shell hears no pointer of its own: a minimized window
 * peeking from the desk's foot rises into view while the pointer is on it,
 * and a window's drawer comes out.
 */
export interface DeskHover {
  tabId: string;
  over: boolean;
  top: boolean;
  near: boolean;
}

export function isDeskHover(value: unknown): value is DeskHover {
  if (typeof value !== "object" || value === null) return false;
  const hover = value as Record<string, unknown>;
  return (
    typeof hover["tabId"] === "string" &&
    hover["tabId"].length > 0 &&
    typeof hover["over"] === "boolean" &&
    typeof hover["top"] === "boolean" &&
    typeof hover["near"] === "boolean"
  );
}

/** Shell → main: the desk that is up, or null when none is. */
export interface DeskState {
  /** The tabs shown as desk windows right now. */
  tabIds: string[];
  /**
   * The windows the shell wants WOKEN now, a subset of `tabIds`: the window
   * in use and every window neither covered nor minimized (a cascade of
   * eight wants two). Main wakes those — the one in use first, the rest one
   * at a time as each paints — and leaves the others asleep as placeholders
   * until they are raised or uncovered (docs/spaces.md §2, "Waking"). Absent
   * means every window, as before 2026-10-09.
   */
  live?: string[];
  /**
   * The space (tab group) whose windows these are (docs/spaces.md §2): main
   * owns which space is current, and while the desk passes from one to
   * another this says which one a report is about. Absent from a shell
   * that does not say.
   */
  groupId?: string;
  /** The key (or keys, held together) that grabs a window from inside its page, or null for none. */
  grab: DeskGrabModifier | null;
  /**
   * Where the dock stands, while it has stepped aside for the window in use
   * (a window may lie behind the dock, and a live page would paint over
   * it); null or absent while it stands. The window in use is live there,
   * so a pointer coming to the dock's place is over its page, which the
   * shell never hears: main tells it (DeskPageInput "dock").
   *
   * @deprecated The dock is the sidebar now and never steps aside: the
   * engine always reports null, and main no longer reads it nor sends
   * DeskPageInput "dock" (since 2026-10-09). Still accepted, so an older
   * shell's report is not refused.
   */
  dock?: DeskBox | null;
  /**
   * A tab's icon in the dock is under the pointer: ⇧⌫ closes that tab,
   * wherever the keyboard is (isDockCloseKey). Main takes the key from the
   * view it was struck in and tells the shell (DeskPageInput "close"),
   * which knows the tab. Absent or false while no tab's icon is.
   */
  dockHover?: boolean;
  /**
   * The desk just laid itself out (docs/desk-layout.md): for a few seconds
   * ⌃Z puts it back, wherever the keyboard is (isDeskUndoKey) — main takes
   * the key from a page or a utility view and tells the shell (DeskPageInput
   * "undo"); the shell's own document hears it itself, and leaves a
   * terminal's alone. Absent or false the rest of the time, when ⌃Z is the
   * page's.
   */
  undoKey?: boolean;
  /**
   * A layout is looked at with the pointer in the space view (since
   * 2026-10-14): Tab moves its windows round its places, ⇧Tab back
   * (isDeskCycleKey), wherever the keyboard is — main takes the key from a
   * page or a utility view and tells the shell (DeskPageInput "cycle",
   * "cycleBack"); the shell's own document hears it itself. Absent or false
   * the rest of the time, when Tab is the page's.
   */
  cycleKey?: boolean;
  /** The desk's masked pages (DeskMask); absent or empty when none is. */
  masks?: DeskMaskedPage[];
  /**
   * The desk's zoomed pages (DeskZoomedPage): its minimized windows', any growing back from minimized, those held at
   * the box they grow to, and those zoomed out for their window's share of the desk; absent or empty when none is.
   */
  zoomed?: DeskZoomedPage[];
}

export const MAX_DESK_WINDOWS = 24;

/**
 * A space's (tab group's) id, as @pistachio/shell-contracts/tab-groups
 * `isTabGroupId` takes one — said again here, not imported: this module
 * imports types only (the note at its top), so what the shell's preload
 * takes from it drags no sibling module into the preload bundles.
 */
const GROUP_ID = /^[a-z0-9][a-z0-9-]{0,127}$/i;

export function isDeskState(value: unknown): value is DeskState {
  if (typeof value !== "object" || value === null) return false;
  const state = value as Record<string, unknown>;
  const tabIds = state["tabIds"];
  const live = state["live"];
  const groupId = state["groupId"];
  return (
    Array.isArray(tabIds) &&
    tabIds.length <= MAX_DESK_WINDOWS &&
    tabIds.every((tabId) => typeof tabId === "string" && tabId.length > 0 && tabId.length <= 128) &&
    (live === undefined ||
      (Array.isArray(live) && live.length <= MAX_DESK_WINDOWS && live.every((tabId) => typeof tabId === "string" && tabIds.includes(tabId)))) &&
    (groupId === undefined || (typeof groupId === "string" && GROUP_ID.test(groupId))) &&
    (state["grab"] === null || isDeskGrabModifier(state["grab"])) &&
    (state["dock"] === undefined || state["dock"] === null || isDeskBox(state["dock"])) &&
    (state["dockHover"] === undefined || typeof state["dockHover"] === "boolean") &&
    (state["undoKey"] === undefined || typeof state["undoKey"] === "boolean") &&
    (state["cycleKey"] === undefined || typeof state["cycleKey"] === "boolean") &&
    (state["masks"] === undefined ||
      (Array.isArray(state["masks"]) && state["masks"].length <= MAX_DESK_WINDOWS && state["masks"].every(isDeskMaskedPage))) &&
    (state["zoomed"] === undefined ||
      (Array.isArray(state["zoomed"]) && state["zoomed"].length <= MAX_DESK_WINDOWS && state["zoomed"].every(isDeskZoomedPage)))
  );
}

function isDeskBox(value: unknown): value is DeskBox {
  if (typeof value !== "object" || value === null) return false;
  const box = value as Record<string, unknown>;
  return (["x", "y", "width", "height"] as const).every((key) => typeof box[key] === "number" && Number.isFinite(box[key])) && (box["width"] as number) >= 0 && (box["height"] as number) >= 0;
}

/** A point in the window's content coordinates is in the box. */
export function inDeskBox(box: DeskBox, x: number, y: number): boolean {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
}

/**
 * Main → shell: the modifier was held as a desk page was pressed. The page
 * never saw the press; the shell now runs the move, and every later pointer
 * sample of the same press arrives on the drag-sample channel
 * (@pistachio/shell-contracts/chrome, "drag capture") until an "up".
 * Coordinates are the window's content box, as every drag sample's are.
 */
export interface DeskGrab {
  tabId: string;
  x: number;
  y: number;
}

export function isDeskGrab(value: unknown): value is DeskGrab {
  if (typeof value !== "object" || value === null) return false;
  const grab = value as Record<string, unknown>;
  return (
    typeof grab["tabId"] === "string" &&
    typeof grab["x"] === "number" &&
    Number.isFinite(grab["x"]) &&
    typeof grab["y"] === "number" &&
    Number.isFinite(grab["y"])
  );
}

/**
 * Main → shell: a desk page took a press, or Escape was struck in any of
 * the window's views, while a desk is up. A page is a native view and the
 * shell never hears its input, so what the shell draws over the desk (the
 * Feel menu) is told here to close, as it closes on a press anywhere else.
 * "dock": the pointer, over a desk page, came to where the dock stands
 * aside (DeskState.dock) — told once as it comes, and it brings the dock back.
 * "close": ⇧⌫ was struck in any of the window's views with a tab's icon in
 * the dock under the pointer (DeskState.dockHover): the shell closes that tab.
 * "undo": ⌃Z was struck in any of the window's views a moment after the desk
 * laid itself out (DeskState.undoKey): the shell puts the layout back.
 * "cycle", "cycleBack": Tab, ⇧Tab, was struck in any of the window's views
 * with a layout looked at with the pointer (DeskState.cycleKey): the shell
 * moves its windows round its places, forward or back.
 * "fileDrag": files from outside the app were dragged over a desk page
 * (docs/desk-documents.md §1): the shell puts up the desk's drop targets,
 * and the page gives way to its still, so the drag comes to the shell.
 */
export type DeskPageInput = "press" | "escape" | "dock" | "close" | "fileDrag" | "undo" | "cycle" | "cycleBack";

export function isDeskPageInput(value: unknown): value is DeskPageInput {
  return (
    value === "press" ||
    value === "escape" ||
    value === "dock" ||
    value === "close" ||
    value === "fileDrag" ||
    value === "undo" ||
    value === "cycle" ||
    value === "cycleBack"
  );
}

/**
 * The desk's Bar's nub drawn over the live pages under it (docs/desk.md,
 * "The foot"): the "notch" chrome view, a utility view stacked above the tab
 * views (main/chrome-view.ts), since a live page paints over everything the
 * shell draws. The shell says where (the window's own coordinates: the box
 * in the desk's trailing foot corner the nub may fill, swelled — and, its
 * menu out, the box its droplets fan out in) and what it shows, while a live
 * page is under it; null otherwise, when the nub is a hole in what the shell
 * draws instead.
 */
export interface DeskNotchFrame {
  /** The view's box: the desk's trailing foot corner is its own bottom-right corner. */
  bounds: { x: number; y: number; width: number; height: number };
  /** What the nub is for ("Ask about Research") and the key that opens it. */
  label: string;
  shortcut: string | null;
  /** The group's colour (TabGroupColor), for the mark's tone. */
  color: string;
  /** The nub at rest and swelled under the pointer (lib/desk/geometry's NotchShape), and the desk's corner radius. */
  idle: DeskNubShape;
  swell: DeskNubShape;
  corner: number;
  /**
   * How swelled it is (0 at rest, 1 swelled): on its way from `from` to
   * `to` since `at` (wall-clock ms) over `ms` — read off the clock on both
   * sides, so the view and the shell's own nub swell as one.
   */
  swelling: { from: number; to: number; at: number; ms: number };
  /**
   * How far the nub is tucked into the corner (0 out, 1 gone; ⌥Space, the
   * `toggleNub` shortcut): on its way from `from` to `to` since `at`
   * (wall-clock ms) over `ms`, read off the clock as the swell is. Once it is
   * in, the shell takes the view away, so the page under it is the page's
   * again. None: out.
   */
  tuck?: { from: number; to: number; at: number; ms: number };
  /** The agent is at work, and the answer floats on the desk: the nub says so. */
  acting: boolean;
  floating: boolean;
  /**
   * The box the shell's ground is painted over (its `.chrome-container`, in
   * the window's coordinates): the view lays the same ground under itself,
   * the theme's gradient sized to this box and its grain tiled from its
   * corner, so the nub reads as the ground it rises out of.
   */
  ground: { x: number; y: number; width: number; height: number };
  /**
   * How far the nub is drawn out along the foot (px) for the extensions'
   * live pills, which lie in it (docs/extensions.md §5, `ui.setStatus`): on
   * its way from `from` to `to` since `at` (wall-clock ms) over `ms`, read
   * off the clock as the swell is. The view's box holds the wider of the two.
   */
  lane: { from: number; to: number; at: number; ms: number };
  /** The pills in the lane, first rightmost (as the shell lays them), and their row's width as the shell measured it (px). */
  pills: DeskNotchPill[];
  pillsWidth: number;
  /**
   * The nub's own box in the view: its side (px), the view's bottom-right
   * corner its own. The view is that tall at least — taller while the pill's
   * buttons stand above the nub (`buttons`), and wider by the lane.
   */
  nub: number;
  /**
   * The pill's buttons above the nub while the pill is out (DeskNub's
   * NubPillClose and NubPillSide): drawn over a live page, as the nub is,
   * where the shell's own would be painted over. Each is up or not. They are
   * drawn in a view of their own (`column`), not in the nub's.
   */
  buttons: { close: boolean; side: boolean };
  /**
   * The box the pill's buttons stand in above the nub (the window's
   * coordinates), while they are up and through their way back in; none
   * otherwise. A view of their own, of one size, shown and hidden — not
   * the nub's view made taller: a view's page is drawn again for a new box
   * a frame or two after main lays the box, and until then its last
   * picture stays pinned to the box's top-left corner, so a view grown
   * upward shows what it held that much too high (the nub, a second time,
   * above itself) and one made shorter shows the wrong part of itself.
   * Until 2026-11-19 the nub's view grew by these as the pill came out.
   */
  column?: { x: number; y: number; width: number; height: number } | null;
  /**
   * The box the nub's menu is drawn in (the window's coordinates: the nub's
   * own box, its droplets' fan, the desk's corner its bottom-right corner),
   * while the menu is out and through its way back in; none otherwise. A
   * view of its own over the nub's, of one size, shown and hidden — for
   * `column`'s reason: until 2026-11-19 the nub's view grew to this box as
   * the menu came out, and showed the nub up and left of the corner, and
   * nothing in the corner, until its page was drawn again. It is the same
   * page as the nub's view, given this box as its `bounds`.
   */
  fan?: { x: number; y: number; width: number; height: number } | null;
  /**
   * The nub is the menu's view's to draw (`fan`), and the nub's own view
   * draws none of it: from a moment after the menu's view comes up — until
   * then both draw the nub, at rest in the corner, so it is there in every
   * frame — until the menu is back in the nub, a moment before the menu's
   * view goes. Both drawing it while it is out would lay its shadow twice
   * where their boxes overlap.
   */
  fanDraws?: boolean;
  /**
   * The nub's menu (DeskNub: the nub let go of the corner, a button of its
   * own, and its three droplets): out or in since `at` (wall-clock ms). Over
   * a live page the view draws it, as it draws the nub, so the page under it
   * stays live and its own (2026-11-17: until then the menu was a cover, and
   * the page under it a picture a press carried off). The view moves it on
   * its own clock from the word it is given: one older than the menu's own
   * motion is where the menu already is, drawn there at once.
   */
  menu: { open: boolean; at: number };
  /**
   * The Bar's pill on its way out of the nub, where it is drawn by a view
   * of its own beside this one (the prompt's view, DESK_BAR_VIEW_FRAME): the
   * view draws its own side of that — the droplet the pill came out of gone
   * from the fan (it is the pill now), and the goo's bridge from the nub to
   * the pill's end until it lets go — read off the clock from `at`
   * (wall-clock ms), as the menu is. None while no pill is on its way out.
   */
  pill?: DeskNotchPillWay | null;
  /**
   * The window's content size (DIP) this frame was laid out for — performance
   * switch `resize-main-geometry` (BrowserLayout.for). The nub's views lie in
   * the desk's trailing foot corner, so as the window changes size main moves
   * them (`bounds`, `column`, `fan`) with that corner, and the ground with the
   * window, before the shell's next word.
   */
  for?: { width: number; height: number };
}

/** A box in the desk's trailing foot corner's coordinates: the corner is (0, 0), up and left negative. */
export interface DeskCornerBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The pill's way out of the nub (the shell's nub-motion's PillWay): when it
 * left, the box it left from, the box it rests in, and the droplet it came
 * out of (0 the prompt's, 1 the microphone's), or none: out of the nub itself.
 */
export interface DeskNotchPillWay {
  at: number;
  from: DeskCornerBox;
  home: DeskCornerBox;
  drop: number | null;
}

function isDeskCornerBox(value: unknown): value is DeskCornerBox {
  if (typeof value !== "object" || value === null) return false;
  const { x, y, w, h } = value as Partial<DeskCornerBox>;
  const within = (n: unknown, low: number): boolean => typeof n === "number" && Number.isFinite(n) && n >= low && n <= 16384;
  return within(x, -16384) && within(y, -16384) && within(w, 0) && within(h, 0);
}

export function isDeskNotchPillWay(value: unknown): value is DeskNotchPillWay {
  if (typeof value !== "object" || value === null) return false;
  const way = value as Partial<DeskNotchPillWay>;
  return (
    typeof way.at === "number" &&
    Number.isFinite(way.at) &&
    isDeskCornerBox(way.from) &&
    isDeskCornerBox(way.home) &&
    (way.drop === null || (typeof way.drop === "number" && Number.isInteger(way.drop) && way.drop >= 0 && way.drop <= 2))
  );
}

/**
 * What lies in the nub's lane, as the notch view draws it: an extension's live pill (`ui.setStatus`: its mark, its
 * text, its actions) — or, with `row`, one row of its band (docs/primitives.md §4.5), drawn as a chip: `text` is
 * the row's, `actions` its buttons. An extension's rows follow one another, and are drawn together under its mark.
 */
export interface DeskNotchPill {
  /** The extension's id. */
  id: string;
  name: string;
  iconUrl: string | null;
  text: string;
  actions: { id: string; title: string }[];
  row?: DeskNotchRow;
}

/** A band's row in the lane: what a chip has beyond a pill's text and buttons, and what a press on it names. */
export interface DeskNotchRow {
  /** Its place among the extension's rows: with the extension's id, the chip's key. */
  index: number;
  /** The space the band was set for; null for every space. */
  scope: string | null;
  /** The row's id — it can be pressed — or null. */
  id: string | null;
  mark: { glyph: string | null; tone: string } | null;
  detail: string;
  value: string;
}

/** At most this many pills, and actions on one, travel to the notch view (the shell lays no more in the lane). */
export const DESK_NOTCH_PILLS_MAX = 8;
export const DESK_NOTCH_PILL_ACTIONS_MAX = 8;

function isDeskNotchPill(value: unknown): value is DeskNotchPill {
  if (typeof value !== "object" || value === null) return false;
  const pill = value as Partial<DeskNotchPill>;
  const text = (s: unknown, max: number): boolean => typeof s === "string" && s.length <= max;
  return (
    text(pill.id, 128) &&
    text(pill.name, 200) &&
    (pill.iconUrl === null || text(pill.iconUrl, 2048)) &&
    text(pill.text, 400) &&
    Array.isArray(pill.actions) &&
    pill.actions.length <= DESK_NOTCH_PILL_ACTIONS_MAX &&
    pill.actions.every((action: unknown) => typeof action === "object" && action !== null && text((action as { id?: unknown }).id, 64) && text((action as { title?: unknown }).title, 64)) &&
    (pill.row === undefined || isDeskNotchRow(pill.row))
  );
}

function isDeskNotchRow(value: unknown): value is DeskNotchRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Partial<DeskNotchRow>;
  const text = (s: unknown, max: number): boolean => typeof s === "string" && s.length <= max;
  const mark = row.mark as { glyph?: unknown; tone?: unknown } | null | undefined;
  return (
    typeof row.index === "number" &&
    Number.isInteger(row.index) &&
    row.index >= 0 &&
    row.index < 64 &&
    (row.scope === null || text(row.scope, 128)) &&
    (row.id === null || text(row.id, 64)) &&
    (mark === null || (typeof mark === "object" && mark !== undefined && (mark.glyph === null || text(mark.glyph, 16)) && text(mark.tone, 16))) &&
    text(row.detail, 200) &&
    text(row.value, 64)
  );
}

/**
 * The desk's prompt over a live page (docs/desk.md, "The foot"): a view of the shell's own that main lays over the
 * pages, so the prompt lies on a page as the nub does and no window gives way to it. The shell opens it — a child
 * window of this name, which main makes a view of the window's rather than a window — draws into it itself, and says
 * where it lies.
 */
export const DESK_BAR_VIEW_FRAME = "pistachio-desk-prompt";

/** Where the prompt's view lies, in the window's content box; `focus`: the keyboard goes to it now. */
export interface DeskBarViewPlace {
  bounds: { x: number; y: number; width: number; height: number };
  focus?: boolean;
}

export function isDeskBarViewPlace(value: unknown): value is DeskBarViewPlace {
  if (typeof value !== "object" || value === null) return false;
  const { bounds, focus } = value as Partial<DeskBarViewPlace>;
  const finite = (n: unknown): boolean => typeof n === "number" && Number.isFinite(n);
  return (
    typeof bounds === "object" &&
    bounds !== null &&
    finite(bounds.x) &&
    finite(bounds.y) &&
    finite(bounds.width) &&
    finite(bounds.height) &&
    bounds.width > 0 &&
    bounds.height > 0 &&
    bounds.width <= 4096 &&
    bounds.height <= 2048 &&
    (focus === undefined || typeof focus === "boolean")
  );
}

export interface DeskNubShape {
  radius: number;
  sink: number;
  fillet: number;
}

export function isDeskNotchFrame(value: unknown): value is DeskNotchFrame {
  if (typeof value !== "object" || value === null) return false;
  const frame = value as Partial<DeskNotchFrame>;
  /** A box of a view beside the nub's (`column`, `fan`): none, or a small one. */
  const aside = (box: unknown): boolean => {
    if (box === undefined || box === null) return true;
    if (typeof box !== "object") return false;
    const { x, y, width, height } = box as Partial<{ x: number; y: number; width: number; height: number }>;
    return [x, y, width, height].every((n) => typeof n === "number" && Number.isFinite(n)) && (width as number) > 0 && (height as number) > 0 && (width as number) <= 512 && (height as number) <= 512;
  };
  const bounds = frame.bounds;
  const ground = frame.ground;
  const swelling = frame.swelling;
  const lane = frame.lane;
  const finite = (n: unknown): boolean => typeof n === "number" && Number.isFinite(n);
  const width = (n: unknown): boolean => finite(n) && (n as number) >= 0 && (n as number) <= 2048;
  const shape = (nub: unknown): boolean => {
    if (typeof nub !== "object" || nub === null) return false;
    const { radius, sink, fillet } = nub as Partial<DeskNubShape>;
    return [radius, sink, fillet].every((n) => finite(n) && (n as number) >= 0 && (n as number) <= 256);
  };
  return (
    typeof ground === "object" &&
    ground !== null &&
    finite(ground.x) &&
    finite(ground.y) &&
    finite(ground.width) &&
    finite(ground.height) &&
    ground.width > 0 &&
    ground.height > 0 &&
    ground.width <= 16384 &&
    ground.height <= 16384 &&
    typeof bounds === "object" &&
    bounds !== null &&
    finite(bounds.x) &&
    finite(bounds.y) &&
    finite(bounds.width) &&
    finite(bounds.height) &&
    bounds.width > 0 &&
    bounds.height > 0 &&
    // (Wide while the nub is drawn out along the foot for the extensions' pills; never tall.)
    bounds.width <= 2048 &&
    bounds.height <= 512 &&
    typeof frame.label === "string" &&
    frame.label.length <= 400 &&
    (frame.shortcut === null || (typeof frame.shortcut === "string" && frame.shortcut.length <= 40)) &&
    typeof frame.color === "string" &&
    frame.color.length <= 40 &&
    shape(frame.idle) &&
    shape(frame.swell) &&
    finite(frame.corner) &&
    typeof swelling === "object" &&
    swelling !== null &&
    finite(swelling.from) &&
    finite(swelling.to) &&
    finite(swelling.at) &&
    finite(swelling.ms) &&
    swelling.ms >= 0 &&
    (frame.tuck === undefined ||
      (typeof frame.tuck === "object" &&
        frame.tuck !== null &&
        finite(frame.tuck.from) &&
        finite(frame.tuck.to) &&
        finite(frame.tuck.at) &&
        finite(frame.tuck.ms) &&
        frame.tuck.ms >= 0)) &&
    typeof frame.acting === "boolean" &&
    typeof frame.floating === "boolean" &&
    typeof lane === "object" &&
    lane !== null &&
    width(lane.from) &&
    width(lane.to) &&
    finite(lane.at) &&
    finite(lane.ms) &&
    lane.ms >= 0 &&
    Array.isArray(frame.pills) &&
    frame.pills.length <= DESK_NOTCH_PILLS_MAX &&
    frame.pills.every(isDeskNotchPill) &&
    width(frame.pillsWidth) &&
    finite(frame.nub) &&
    (frame.nub as number) >= 1 &&
    (frame.nub as number) <= 512 &&
    typeof frame.buttons === "object" &&
    frame.buttons !== null &&
    typeof frame.buttons.close === "boolean" &&
    typeof frame.buttons.side === "boolean" &&
    typeof frame.menu === "object" &&
    frame.menu !== null &&
    typeof frame.menu.open === "boolean" &&
    finite(frame.menu.at) &&
    (frame.pill === undefined || frame.pill === null || isDeskNotchPillWay(frame.pill)) &&
    aside(frame.column) &&
    aside(frame.fan) &&
    (frame.fanDraws === undefined || typeof frame.fanDraws === "boolean")
  );
}

/**
 * The desk's parked windows drawn over the live pages under them (docs/desk.md,
 * "The foot"): the "shelf" chrome view, as the notch's, since a live page
 * paints over the windows' frames, which are the shell's. The shell says where
 * (the window's coordinates, cut off at the desk's foot) and each window's
 * face while a live page is under them; null otherwise.
 */
export interface DeskShelfFrame {
  bounds: { x: number; y: number; width: number; height: number };
  /** The windows, left to right (each over the one before): x from the view's left, their whole height (the view cuts them off). */
  windows: DeskShelfWindow[];
  /** Where a window's page sits in it: its frame's insets (the shell's chrome variant). */
  insets: { top: number; left: number; right: number };
  /** The room left around the windows (not below: the desk's foot cuts them off), for their outlines. */
  pad: number;
}

export interface DeskShelfWindow {
  tabId: string;
  x: number;
  width: number;
  height: number;
  title: string;
  host: string;
  faviconUrl: string | null;
  /** A picture of its page as it is shown (zoomed out), or null. */
  still: string | null;
}

/** The pointer onto one of the shelf view's windows, or off it: the window's, as if on its frame. */
export interface DeskShelfInput {
  tabId: string;
  over: boolean;
}

const MAX_SHELF_STILL = 4_000_000;

export function isDeskShelfFrame(value: unknown): value is DeskShelfFrame {
  if (typeof value !== "object" || value === null) return false;
  const frame = value as Partial<DeskShelfFrame>;
  const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
  const bounds = frame.bounds;
  const insets = frame.insets;
  return (
    typeof bounds === "object" &&
    bounds !== null &&
    finite(bounds.x) &&
    finite(bounds.y) &&
    finite(bounds.width) &&
    finite(bounds.height) &&
    bounds.width > 0 &&
    bounds.height > 0 &&
    bounds.width <= 8192 &&
    bounds.height <= 2048 &&
    typeof insets === "object" &&
    insets !== null &&
    finite(insets.top) &&
    finite(insets.left) &&
    finite(insets.right) &&
    finite(frame.pad) &&
    Array.isArray(frame.windows) &&
    frame.windows.length <= 24 &&
    frame.windows.every(
      (window: Partial<DeskShelfWindow>) =>
        typeof window === "object" &&
        window !== null &&
        typeof window.tabId === "string" &&
        window.tabId.length <= 200 &&
        finite(window.x) &&
        finite(window.width) &&
        finite(window.height) &&
        typeof window.title === "string" &&
        window.title.length <= 2000 &&
        typeof window.host === "string" &&
        window.host.length <= 500 &&
        (window.faviconUrl === null || (typeof window.faviconUrl === "string" && window.faviconUrl.length <= 100_000)) &&
        (window.still === null || (typeof window.still === "string" && window.still.length <= MAX_SHELF_STILL && window.still.startsWith("data:image/"))),
    )
  );
}

export function isDeskShelfInput(value: unknown): value is DeskShelfInput {
  if (typeof value !== "object" || value === null) return false;
  const input = value as Partial<DeskShelfInput>;
  return typeof input.tabId === "string" && input.tabId.length <= 200 && typeof input.over === "boolean";
}

/**
 * The desk's floating player on the rail (docs/desk.md, "Now playing"): the
 * "pip" chrome view, over the tab's own view, which main shows there
 * presenting its video (the media preview). A video is a native view the
 * shell cannot draw over, so this view draws the player's controls over the
 * picture while the pointer is on it, as a browser's picture in picture
 * does. The shell says where it stands (the window's coordinates) and what
 * is playing; null while it is not up.
 */
export interface DeskPipFrame {
  bounds: { x: number; y: number; width: number; height: number };
  media: DeskPipMedia;
}

/** What the floating player's controls need of what is playing (@pistachio/shell-contracts/media's BrowserMediaInfo). */
export interface DeskPipMedia {
  tabId: string;
  title: string;
  playing: boolean;
  muted: boolean;
  /** Its player's own volume, 0 to 1, its mute aside (BrowserMediaInfo.volume). */
  volume: number;
  position: number;
  duration: number | null;
  /** Wall-clock time of `position`, for the playhead to move between reports. */
  updatedAt: number;
  playbackRate: number;
  seekable: boolean;
  canPrevious: boolean;
  canNext: boolean;
}

/** An edge or corner of the floating player, by the compass: a press on it resizes the player. */
export type DeskPipEdge = "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";

const DESK_PIP_EDGES: readonly string[] = ["n", "s", "e", "w", "nw", "ne", "sw", "se"];

/**
 * How far the pip view stands out from the picture all round: its edges and
 * corners straddle the picture's border, mostly outside it, as a desk
 * window's do. The ring is clear, but a view takes the pointer over its whole
 * box, so it works over anything (a desk page included).
 */
export const DESK_PIP_OUTSET = 6;

/** The pip view's box for the player's picture at `bounds` (the window's coordinates). */
export function deskPipSlot(bounds: DeskPipFrame["bounds"]): DeskPipFrame["bounds"] {
  return {
    x: bounds.x - DESK_PIP_OUTSET,
    y: bounds.y - DESK_PIP_OUTSET,
    width: bounds.width + DESK_PIP_OUTSET * 2,
    height: bounds.height + DESK_PIP_OUTSET * 2,
  };
}

/**
 * From the floating player's view: a control for what is playing, or a press
 * at a point of the window — on the picture (a move, should it travel), or on
 * one of its edges (a resize).
 */
export type DeskPipInput = { type: "control"; control: MediaControl } | { type: "grab"; x: number; y: number; edge?: DeskPipEdge };

export function isDeskPipFrame(value: unknown): value is DeskPipFrame {
  if (typeof value !== "object" || value === null) return false;
  const frame = value as Partial<DeskPipFrame>;
  const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
  const bounds = frame.bounds;
  const media = frame.media;
  return (
    typeof bounds === "object" &&
    bounds !== null &&
    finite(bounds.x) &&
    finite(bounds.y) &&
    finite(bounds.width) &&
    finite(bounds.height) &&
    bounds.width > 0 &&
    bounds.height > 0 &&
    bounds.width <= 4096 &&
    bounds.height <= 4096 &&
    typeof media === "object" &&
    media !== null &&
    typeof media.tabId === "string" &&
    media.tabId.length <= 200 &&
    typeof media.title === "string" &&
    media.title.length <= 2000 &&
    typeof media.playing === "boolean" &&
    typeof media.muted === "boolean" &&
    finite(media.volume) &&
    media.volume >= 0 &&
    media.volume <= 1 &&
    finite(media.position) &&
    (media.duration === null || finite(media.duration)) &&
    finite(media.updatedAt) &&
    finite(media.playbackRate) &&
    typeof media.seekable === "boolean" &&
    typeof media.canPrevious === "boolean" &&
    typeof media.canNext === "boolean"
  );
}

/** The input's shape; a control's own is main's to check (media's isMediaControl), as for every control of the stack's. */
export function isDeskPipInput(value: unknown): value is DeskPipInput {
  if (typeof value !== "object" || value === null) return false;
  const input = value as Record<string, unknown>;
  const control = input["control"];
  if (input["type"] === "control") return typeof control === "object" && control !== null && typeof (control as Record<string, unknown>)["type"] === "string";
  return (
    input["type"] === "grab" &&
    typeof input["x"] === "number" &&
    Number.isFinite(input["x"]) &&
    typeof input["y"] === "number" &&
    Number.isFinite(input["y"]) &&
    (input["edge"] === undefined || (typeof input["edge"] === "string" && DESK_PIP_EDGES.includes(input["edge"])))
  );
}

/**
 * The pointer onto the notch view's nub and off it, and a press on it: the
 * Bar's, as if on the Bar itself. Or a press on an action of an extension's
 * pill in the nub's lane (`status`): the shell's to send on as the pill's own.
 * Or, the pill's buttons above the nub drawn by the view (DeskNotchFrame's
 * `buttons`): one pressed (`bar`), and the pointer onto one or off them
 * (`hover`), for the shell's own tooltip beside it. Or, the nub's menu drawn
 * by the view (DeskNotchFrame's `menu`): a droplet pressed (`menu`), the
 * pointer onto one (`hover`, as for the buttons), and a press in the view's
 * box beside them (`away`) — a press elsewhere, which puts the menu away as
 * one on the page does.
 */
export type DeskNotchInput =
  | "enter"
  | "leave"
  | "press"
  | "away"
  | { menu: DeskNotchDroplet }
  | { status: { id: string; action: string } }
  /** A band's chip in the lane was pressed (`button` null), one of its buttons, or — `remove` — its ×. */
  | { row: DeskNotchRowPress }
  | { bar: "close" | "side" }
  | { hover: DeskNotchButton | null };

export interface DeskNotchRowPress {
  /** The extension's id. */
  id: string;
  scope: string | null;
  row: string | null;
  button: string | null;
  remove: boolean;
}

/** The nub's droplets (DeskNub's ITEMS, round the fan from the foot up): the prompt, the microphone, past chats. */
export type DeskNotchDroplet = "prompt" | "mic" | "chats";

export const DESK_NOTCH_DROPLETS: readonly DeskNotchDroplet[] = ["prompt", "mic", "chats"];

/** What of the Bar's the view draws that the pointer may rest on, for the shell's tooltip beside it: one of the pill's buttons, or one of the menu's droplets. */
export type DeskNotchButton = "close" | "side" | DeskNotchDroplet;

const DESK_NOTCH_BUTTONS: readonly string[] = ["close", "side", ...DESK_NOTCH_DROPLETS];
/** What a press may name (`bar`): the pill's buttons alone — a droplet pressed is `menu`. */
const DESK_NOTCH_BAR: readonly string[] = ["close", "side"];

export function isDeskNotchInput(value: unknown): value is DeskNotchInput {
  if (value === "enter" || value === "leave" || value === "press" || value === "away") return true;
  if (typeof value !== "object" || value === null) return false;
  if ("menu" in value) return Object.keys(value).length === 1 && typeof value.menu === "string" && (DESK_NOTCH_DROPLETS as readonly string[]).includes(value.menu);
  if ("bar" in value) return Object.keys(value).length === 1 && typeof value.bar === "string" && DESK_NOTCH_BAR.includes(value.bar);
  if ("hover" in value) return Object.keys(value).length === 1 && (value.hover === null || (typeof value.hover === "string" && DESK_NOTCH_BUTTONS.includes(value.hover)));
  if ("row" in value) {
    const press = value.row as Partial<DeskNotchRowPress> | null;
    const named = (s: unknown, max: number): boolean => s === null || (typeof s === "string" && s.length > 0 && s.length <= max);
    return (
      Object.keys(value).length === 1 &&
      typeof press === "object" &&
      press !== null &&
      typeof press.id === "string" &&
      press.id.length > 0 &&
      press.id.length <= 128 &&
      named(press.scope, 128) &&
      named(press.row, 64) &&
      named(press.button, 64) &&
      typeof press.remove === "boolean"
    );
  }
  const status = (value as { status?: unknown }).status;
  if (typeof status !== "object" || status === null) return false;
  const { id, action } = status as { id?: unknown; action?: unknown };
  return typeof id === "string" && id.length > 0 && id.length <= 128 && typeof action === "string" && action.length > 0 && action.length <= 64;
}

/** A key event, as Electron's `before-input-event` has it. */
export interface DeskKeyInput {
  type: string;
  key: string;
  shift: boolean;
  control: boolean;
  alt: boolean;
  meta: boolean;
}

/** ⇧⌫ going down, no other modifier with it: with a tab's icon in the dock under the pointer, it closes that tab (DeskState.dockHover). */
export function isDockCloseKey(input: DeskKeyInput): boolean {
  return input.type === "keyDown" && input.key === "Backspace" && input.shift && !input.control && !input.alt && !input.meta;
}

/** ⌃Z going down, no other modifier with it: a moment after the desk laid itself out, it puts the layout back (DeskState.undoKey). */
export function isDeskUndoKey(input: DeskKeyInput): boolean {
  return input.type === "keyDown" && input.key.toLowerCase() === "z" && input.control && !input.shift && !input.alt && !input.meta;
}

/** Tab going down, or ⇧Tab, no other modifier: with a layout looked at with the pointer, its windows go round its places (DeskState.cycleKey). */
export function isDeskCycleKey(input: DeskKeyInput): boolean {
  return input.type === "keyDown" && input.key === "Tab" && !input.control && !input.alt && !input.meta;
}

/** Whether an input event's modifier list holds the desk's grab key (holdsDeskGrab), whatever Electron calls ⌘. */
export function holdsDeskModifier(modifiers: readonly string[] | undefined, grab: DeskGrabModifier | null): boolean {
  if (grab === null || modifiers === undefined) return false;
  const names = modifiers.map((modifier) => modifier.toLowerCase());
  const held = (...keys: string[]): boolean => names.some((name) => keys.includes(name));
  return holdsDeskGrab({ shift: held("shift"), alt: held("alt"), meta: held("meta", "command", "cmd") }, grab);
}

/** A still request: at most this many device px wide, whatever the page's box. */
export const MAX_DESK_STILL_WIDTH = 2_400;
