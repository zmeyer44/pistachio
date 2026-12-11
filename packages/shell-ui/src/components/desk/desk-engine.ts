/**
 * The desk's engine: every window's box, its motion, and which of them may
 * show a live page — run imperatively, a frame at a time, outside React.
 *
 * A desk window is two things drawn by two processes. Its FRAME (title
 * bar, shadow, resize edges) is the shell's DOM; its PAGE is the tab's
 * native view, which main places over the hole the frame leaves. A native
 * view paints over everything the shell draws, so two rules keep the
 * picture honest:
 *
 * - a window with anything stacked over it is DRAWN — the shell paints its
 *   still where the page would be, and the stacking is the DOM's, always
 *   right. Only uncovered windows go live (geometry.uncoveredWindows).
 * - a window in motion that the shell wants to transform (lifted, tilted,
 *   flying into the inventory) is drawn too: a native view cannot scale or
 *   rotate. The "live" variant keeps a carried window's page instead, flat.
 * - a MASKED window (DeskMask) is a picture of part of its page: main shows
 *   the region alone, scaled, while the page keeps laying out at its old
 *   size. It has a handle for a frame, keeps its shape when resized (drawn
 *   meanwhile, its still stretched like the picture it is), and is used as
 *   any page is: main maps the pointer on it to the page's own point. Its
 *   still shows the region, or, taken before it was masked, the whole page,
 *   cropped to the region. Its mask can be EDITED (editMask): the window is
 *   drawn, the whole page shown around the region at its scale, and the
 *   region's edges dragged; main shows the whole page meanwhile through the
 *   same override (the page's box never changes, so the page never knows).
 * - the desk's dock is the SIDEBAR's column beside it (docs/desk.md), not
 *   part of the desk: a tab's window comes out of its row there and goes
 *   back into it (the host finds the rows: DeskHost.homeOf), a row dragged
 *   out over the desk is its window in hand (pullFromSidebar). Its leading
 *   edge is the desk's like the others: a window carried there lights the
 *   left half as the right edge lights the right. Carried on, over the
 *   column itself (2026-10-14, lib/desk/dock-drop.ts), a tab's window
 *   becomes what it would be dropped as — over the card, one of its rows;
 *   over the rail, a space's tile — and let go there, its tab goes to that
 *   space, a new space of its own or Home, or the window is put away into
 *   its row (#dropOnDock).
 * - the desk can pass to ANOTHER GROUP in place (switchGroup): this group's
 *   windows go into its row in the sidebar — each once it has a still to
 *   fly as — while the other group's come out of that group's row, to
 *   where they were left (or, never on a desk, its tab used last alone, in
 *   the middle). Since 2026-10-09 the desk is always up (docs/spaces.md):
 *   it STARTS COLD (start) — every window placed where it was left at once,
 *   nothing lifting off a pane — and is never left; which group it shows is
 *   main's (the current space), and it passes as main says.
 * - not every window's page need be awake: the desk tells main which it
 *   wants LIVE (DeskState.live) — the window in use and every window nothing
 *   covers — and the rest stay asleep, placeholders, until they are raised
 *   or uncovered.
 * - a window need not be a tab's (lib/desk/windows.ts): a DOCUMENT, one of
 *   the group's context files open in its viewer, is the shell's own DOM
 *   through and through. It is always drawn — it never has a native page —
 *   so it covers the pages under it like any drawn window, and moves,
 *   lifts and tilts as it is. Its home is the group's Stack (its context
 *   row in the sidebar), not a row of its own: it is put away into it and
 *   comes out of it.
 *   Main is never told of it; the pane the desk leaves as is always a tab's.
 * - a window can be MINIMIZED: small (the least a window may be), its page
 *   shown as if zoomed out (DESK_MINI_ZOOM — main's zoom, or for a page
 *   the shell draws, a CSS scale), and PARKED in the shelf at the desk's
 *   foot, each peeking up a quarter of its height beside the one before, the next
 *   to the right overlapping it by half. They lie over the windows there,
 *   which keep their whole pages: over a live page the shelf is drawn by
 *   main's shelf view, above the page (shelfOver), as the Bar's nub is by
 *   its notch view (notchOver).
 *   The pointer on a parked window raises it into full view (hoverMini);
 *   dragged away it is a minimized window like any other, and let go at
 *   the desk's foot it parks again. Expand gives it back the box it had.
 *
 * A still has to exist before a live page may be taken down for it, and it
 * must be recent enough to pass for the page: each window records when it
 * began wanting one, and only a still captured after that (and painted)
 * stands in. Until then the page stays up; the views are stacked in the
 * windows' order (BrowserLayout.stacked), so even then the pages overlap
 * the right way round and only a frame can be briefly hidden.
 *
 * Nothing here changes per frame in React: positions are written straight
 * to the elements, the layout straight to main. React hears only of
 * structural changes (a window added, raised, drawn or live) via subscribe.
 */

import type { DragCursor } from "@pistachio/shell-contracts/chrome";
import {
  DESK_DRAWER_KEEP,
  DESK_MINI_ZOOM,
  deskMaskKey,
  MAX_DESK_STILL_WIDTH,
  MAX_DESK_WINDOWS,
  MIN_DESK_MASK,
  type DeskGrab as NativeDeskGrab,
  type DeskMask,
  type DeskMaskedPage,
  type DeskState,
  type DeskZoomedPage,
} from "@pistachio/shell-contracts/desk";
import { followRound, type ViewFollow } from "@pistachio/shell-contracts/ipc";
import { nativeApi } from "../../api";
import { startPaneDrag } from "../../lib/pane-drag";
import { shellPerf } from "../../lib/perf";
import {
  carrySize,
  cellZone,
  centeredRect,
  clampRect,
  containsPoint,
  DESK_GAP,
  denormalizeRect,
  edgeZone,
  freeSpot,
  magnetize,
  magnetizeEdges,
  MIN_WINDOW_H,
  MIN_WINDOW_W,
  normalizeRect,
  pageZoom,
  placeNewWindow,
  rectsOverlap,
  resizedKeepingAspect,
  resizedRect,
  rubberBandRect,
  rescaleRect,
  sameRect,
  seamsAt,
  seamTravel,
  alongSeam,
  thirdsCell,
  thirdsZone,
  tileRect,
  tileRects,
  uncoveredWindows,
  letGoSize,
  nubOutline,
  nubLaneBox,
  roundedRectPath,
  windowSize,
  type CornerRadii,
  type Edges,
  type Guide,
  type MinSize,
  type NotchShape,
  type Placement,
  type Point,
  type Rect,
  type Seam,
  type ThirdsCell,
  type TileZone,
} from "../../lib/desk/geometry";
import { dockOverAt, dockShapeRect, sameDockDrop, type DockDrop, type DockItem, type DockOver, type DockShape, type DockTargets } from "../../lib/desk/dock-drop";
import { cycledLayout, holdsLayout, isLaidOutAs, layoutNow, layoutOf, layoutRects, type DeskLayoutKind, type LaidOutAs } from "../../lib/desk/layouts";
import { changesLayout } from "../../lib/desk/smart-layout";
import {
  BOUNCE_RESTITUTION,
  clamp,
  CARD_RESIZE_MS,
  DURATION_FAST_MS,
  DURATION_MICRO_MS,
  DURATION_QUICK_MS,
  DURATION_STAGGER_MS,
  EASE_SMOOTH_OUT,
  STAGGER_TOTAL_MS,
  GLIDE_STOP_SPEED,
  glideDecay,
  glideReach,
  glideTauFor,
  SPRING_PRESETS,
  springAtRest,
  stepSpring,
  VelocityTracker,
  type SpringConfig,
} from "../../lib/desk/motion";
import { PAGE_ZOOM_STRENGTH, type DeskVariants, type SavedDeskWindow } from "../../lib/desk/store";
import {
  entranceMotion,
  exitMotion,
  isPosedExit,
  poseAt,
  REST_POSE,
  returnMotion,
  staggerOrder,
  type Pose,
  type PosedExit,
  type SwitchMotion,
} from "../../lib/desk/space-switch";
import type { SpaceArrival, SpaceSwitchExit } from "@pistachio/shell-contracts/settings";
import type { DeskArrangePlan, DeskPercentBox } from "@pistachio/shell-contracts/desk-agent";
import { boxRect, deskZoneRect, percentBox } from "../../lib/desk/agent";
import { isTabWindow, windowKind, type DeskWindowKind } from "../../lib/desk/windows";

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Where the page sits inside a window: it is the whole of it, its drawer
 * lying behind its top edge. (Until 2026-10-12 this was each frame's —
 * Title bar, Tab, Bare, Drawer — the Feel's Frame.)
 */
export const WINDOW_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * The Drawer, every window's frame: at rest a window is its page and nothing else. Its
 * controls are on a strip this tall behind its top edge, which slides up
 * out of it — or, with less room than that above the window, as far as
 * there is, the window sliding down the rest, as the main window's page
 * slides down for its pane toolbar.
 */
export const DRAWER_H = 34;
/** The drawer comes out as a hover lift does, and goes back in as a close, quicker (transitions.dev's motion tokens, by usage). */
const DRAWER_OUT_MS = DURATION_FAST_MS;
const DRAWER_IN_MS = DURATION_QUICK_MS;
/** It goes back in this long after the pointer has gone: from the page onto the drawer is two processes' word, a moment apart. */
const DRAWER_LINGER_MS = 120;
/** A window let go by its drawer keeps it out this long for the pointer still on it, which the shell hears again only once it moves. */
const DRAWER_DROP_GRACE_MS = 400;
/** A drawer waits at most this long for the live pages it is to slide over to give way to their stills. */
const DRAWER_CLEAR_WAIT_MS = 400;
/** A page its drawer pushed past the desk's foot stays held at its own size this long once the window is back up, until its view is whole again. */
const DRAWER_HOLD_MS = 120;

/**
 * Where the pointer is on a window, for its drawer: the shell's word (on any of it, on its drawer or top strip, its
 * menu up) and main's (on its live page, in the page's top band, or near enough its top to keep a drawer out).
 */
interface DrawerHover {
  window: boolean;
  strip: boolean;
  menu: boolean;
  page: boolean;
  top: boolean;
  near: boolean;
}

const NO_HOVER: DrawerHover = { window: false, strip: false, menu: false, page: false, top: false, near: false };

/** A masked window's frame is a handle riding above its region: nothing beside or below it. */
export const MASK_INSETS: Insets = { top: 18, right: 0, bottom: 0, left: 0 };
/** How far below a masked window's top edge its card begins: the handle rides above it. */
export const MASK_CARD_TOP = MASK_INSETS.top;
/** A masked window's least size: its region's shorter side no less than a mask may be. */
const MASK_MIN: MinSize = { w: MIN_DESK_MASK, h: MIN_DESK_MASK + MASK_INSETS.top };
/** Masked, the rest of the window fades from around its region in this long. */
const MASK_FADE_MS = 260;
/** Editing a mask: its bar (Cancel, Done) stands this far above the page shown around the region. */
export const MASK_EDIT_BAR = { w: 236, h: 34 };
const MASK_EDIT_BAR_GAP = 8;

/** A minimized window's size: the least a window may be (its page shown zoomed out, DESK_MINI_ZOOM). */
export const MINI_SIZE = { w: MIN_WINDOW_W, h: MIN_WINDOW_H };
/** Parked at the desk's foot, a minimized window peeks up this share of its height (its title bar and a strip of its page); the next one along overlaps it by this share of its width. */
const MINI_PEEK = 0.25;
const MINI_OVERLAP = 0.5;
/**
 * The shelf stands this far in from the desk's sides: clear of the well's
 * rounded corners (`.desk-stage`'s radius), so a window peeking from its foot,
 * cut off square there, never pokes out past the corner's curve.
 */
export const SHELF_INSET = 18;
/** How far a window's own clip reaches around it, so its shadow is kept (up to the desk's edges, and where the Bar's nub is a hole through it). */
const CLIP_MARGIN = 120;
/** How far a window's clip reaches past its top, leading and trailing sides: its shadow, as far as the desk's edge. */
interface ClipReach {
  top: number;
  left: number;
  right: number;
}

/** A parked window down in the shelf, where it stands in the stage (DeskView.shelf). */
export interface DeskShelfSpot {
  tabId: string;
  rect: Rect;
}

/**
 * A raised parked window the pointer has left goes back down after this
 * long: an intent gate (transitions.dev's micro duration), so the pointer
 * crossing between its frame and its live page is not leaving.
 */
const MINI_LOWER_MS = DURATION_MICRO_MS;
/**
 * The shelf's own motions are timed, on the smooth ease-out, never past
 * their place, whatever the Feel's spring (transitions.dev's motion
 * tokens, by usage): rising into view is a hover lift in, quick and direct;
 * going back down is a close, quicker still; moving along the shelf as it
 * closes up is a position change.
 */
const SHELF_RISE_MS = DURATION_FAST_MS;
const SHELF_LOWER_MS = DURATION_QUICK_MS;
const SHELF_MOVE_MS = DURATION_FAST_MS;

/**
 * Eased, the Feel's fourth Spring: the windows' motions are timed eases on
 * transitions.dev's motion tokens, all on the smooth ease-out, matched by
 * what each motion does (its transitions-polish skill: usage, never the
 * nearest number), instead of springs:
 * - a window come to rest elsewhere at its own size (let go, stuck to an
 *   edge, the end of a throw) is a position change, `--duration-fast`;
 * - one whose size changes (filled, tiled, arranged, let go of the desk,
 *   unmasked, expanded) is the card resize transition, its 300ms;
 * - one out of the dock, growing from its icon, is a dropdown opening from
 *   its trigger, `--duration-fast`; into the dock or another group's icon,
 *   a dropdown closing into it — quicker than it opened
 *   (`--duration-quick`), as every close is;
 * - the windows of an arrangement, or of a desk coming out, set off a
 *   stagger apart, the whole run under its total;
 * - nothing overshoots: a throw that meets an edge comes to rest against it
 *   rather than rebounding, and a window in hand lifts and settles
 *   critically damped (it follows the pointer, so it keeps a spring).
 */
const EASED_MOVE_MS = DURATION_FAST_MS;
const EASED_RESIZE_MS = CARD_RESIZE_MS;
const EASED_OPEN_MS = DURATION_FAST_MS;
const EASED_CLOSE_MS = DURATION_QUICK_MS;
/** Closed from its frame, a window draws in to this scale as it fades: a modal's close (transitions.dev's `--scale-large`). */
const CLOSE_SCALE = 0.96;
/** Eased: what still follows the pointer (a window letting go of the desk in hand, flying to the hand, its lift and tilt) settles critically damped. */
const EASED_SPRING: SpringConfig = { response: 0.25, damping: 1 };

/** Passing to another group: a live window waits at most this long for the still it flies home as. */
const SWITCH_STILL_WAIT_MS = 400;
/** A rider waits this long for its cue (the windows it goes with dismissed, or cued in) before it sets out by itself. */
const RIDER_WAIT_MS = SWITCH_STILL_WAIT_MS + 200;

/** A Glance taken in (receiveGlance): where it landed waits this long for its tab to join the group. */
const GLANCE_LANDING_MS = 3_000;
/**
 * A space of tabs made one of windows by its Windows control, never laid out as windows before (docs/space-tabs.md):
 * the tab in use and the space's tabs used most lately beside it come out, tiled, this many at most.
 */
const SPREAD_WINDOWS = 4;

/**
 * The desk's dock is the sidebar's column beside it (docs/desk.md): a tab's
 * window comes out of its row there, and goes back into it. A row's icon is
 * this big — a window coming out grows from it.
 */
const ROW_ICON = 16;
/** How long a sidebar row bounces on taking a window back. */
const RECEIVE_MS = 560;
/** A window taken from the sidebar while out on the desk flies to the hand on this. */
const CATCH_SPRING: SpringConfig = { response: 0.3, damping: 0.86 };

/** A lifted window's scale, and its tilt per px/s of swing. */
const LIFT_SCALE = 1.035;
/** Reduced motion: every settle is quick and still, whatever spring is chosen. */
const REDUCED_SPRING: SpringConfig = { response: 0.14, damping: 1 };
const TILT_PER_SPEED = 1 / 280;
const MAX_TILT = 6;
const LIFT_SPRING: SpringConfig = { response: 0.32, damping: 0.62 };
/** A press that travels less than this is a click. */
const CLICK_SLOP = 4;
const DOUBLE_CLICK_MS = 380;
/** A still taken this long before a window began wanting one still passes for its page. */
const STILL_GRACE_MS = 200;
/** Never ask for the same tab's still more often than this. */
const STILL_RETRY_MS = 450;
/** A covered window's still is refreshed this often, so what shows behind is not stale. */
const COVERED_REFRESH_MS = 3_000;
const THUMB_REFRESH_MS = 8_000;
const THUMB_WIDTH = 360;
const LIVE_OVERSHOOT = 6;
/**
 * A page held at one layout while its window is resized (Win.hold) is laid out again only as its window grows past
 * it, and then this much larger than the window is (px, each way it grew), so the next stretch of growth is cut by the
 * view too: a drag outward lays the page out every this many px, never every frame.
 */
const HOLD_GROW_STEP = 160;
/** A window growing toward the edge of the layout its page is held at is laid out again this far (px) before it gets there: the page has its frame ready by then. */
const HOLD_GROW_LEAD = 48;
/**
 * The desk itself resized (the sidebar changing mode, the window resized): its pages are held until it has held still
 * this long — three frames. (At 120ms the page took its final size 175ms after a sidebar slide's did, measured.)
 */
const STAGE_HOLD_MS = 48;
/** With `desk-resize-reflow`: a held page is laid out again at its window's size at most this often while the change goes on. */
const HOLD_REFLOW_MS = 200;
/** Snap mode: how far past a line between two cells the pointer must go before the other tile is aimed at. */
const SNAP_HYSTERESIS = 16;

export interface DeskWindowView {
  tabId: string;
  z: number;
  focused: boolean;
  /** The shell paints this window's page (its still, a placeholder or a shell page); no live view is over it. */
  drawn: boolean;
  still: string | null;
  /** The page box `still` pictures, in CSS px: it is drawn no larger than that (a window grown while drawn shows it at its own size, never blown up). */
  stillSize: { w: number; h: number } | null;
  /** In hand: above everything on the desk, the inventory included. */
  carried: boolean;
  lifted: boolean;
  /** In hand with a tile lit for it (an edge zone, or Shift's snap): let go, and it goes there. */
  aiming: boolean;
  /** On its way into the inventory ("away") or out of it ("in"). */
  flight: "in" | "away" | null;
  /** Closed from its frame: it fades where it stands rather than on its way somewhere. */
  closing: boolean;
  /** The frame is showing. (False, until 2026-10-09, while a window was the whole surface lifting off a pane or going back into it.) */
  framed: boolean;
  maximized: boolean;
  /** Minimized: parked in the shelf at the desk's foot, or out on the desk ("free"); null for a window at its own size. */
  mini: "parked" | "free" | null;
  /** A parked window raised into full view: the pointer is on it. */
  raised: boolean;
  /** Masked: only this region of its page shows (DeskMask). */
  mask: DeskMask | null;
  /** What `still` is a picture of: the whole page box, the mask's region, or nothing it can stand for now. */
  stillShows: "page" | "region" | "none";
  /**
   * Growing back from this mask to its whole page (unmask): its still is
   * drawn at the page's place (the window's `--reveal-*` properties, which
   * the engine moves each frame), whichever of the two it shows.
   */
  unmasking: DeskMask | null;
  /** Its page is frozen for a region to be chosen from it (startMask). */
  selecting: boolean;
  /**
   * Its mask is being edited (editMask): where its whole page is shown
   * around the region, and the editor's bar, from the window's corner;
   * `shown` once no live page is left under them, so they can be seen.
   */
  editing: { page: Rect; bar: Rect; shown: boolean } | null;
  /**
   * Masked a moment ago (or its mask edited): where the page it was cut from
   * stood, from its own corner — fading out. `framed`: that is a whole
   * window, its page inside its frame; otherwise the page box alone.
   */
  maskFade: (Rect & { framed: boolean }) | null;
  /** A tooltip under its frame's buttons can be seen: no live page is left under its cover (windowTipCover). */
  tipShown: boolean;
  /**
   * Carried over the sidebar's column, it is drawn as what it would be
   * dropped as there (lib/desk/dock-drop.ts): one of the card's rows, or a
   * rail tile in `color` (a space's; null, the rail's own neutral) — and
   * stays so on its way into it once let go. Null: a window.
   */
  dock: DeskWindowDock | null;
  /**
   * Its page is wanted awake (DeskState.live): it is in use, or nothing
   * covers it, or the pointer is on it. A window not wanted whose tab is
   * asleep stays asleep, its placeholder saying nothing of waking.
   */
  live: boolean;
}

/** The shape a window carried over the column takes (DeskWindowView.dock). */
export interface DeskWindowDock {
  shape: DockShape;
  color: string | null;
}

/** What a window carried over the column would be dropped on (DeskView.dockDrop): what it does, and the item lit for it. */
export interface DeskDockDrop {
  kind: DockDrop["kind"];
  item: DockItem;
  groupId: string | null;
}

/** The cover of the band under a window's frame buttons, where their tooltips appear (DeskWindow). */
export function windowTipCover(tabId: string): string {
  return `tip:${tabId}`;
}

/**
 * Main made another space current (DeskSurface): whether the desk takes it
 * on in place (DeskEngine.regroup) rather than passing to it (switchGroup).
 * Only when the tab in use (`chosen`, the new space's) has its window out
 * here and STAYING — the tab stayed while its space changed under it (a
 * loose tab put in a group) — and the space has no arrangement of its own
 * to come back to (`saved`). A window of it on its way into a row — its tab
 * moved to that space from its menu, the space it was in left empty; or a
 * space passed from and back to before it was open, so never saved — is
 * the passing's to turn round (#laidOut → #takeBack). Until 2026-10-09 any
 * window of the tab counted, and regroup let one on its way flew on into
 * the row: the desk empty, its tab in use invisible.
 */
export function takesOnInPlace(engine: Pick<DeskEngine, "isStaying">, chosen: string | null, saved: boolean): boolean {
  return chosen !== null && !saved && engine.isStaying(chosen);
}

/** A window of a space's desk drawn small (sketchSpace): its box in the stage, the latest picture of its page, and whether it is the one in use. */
export interface DeskSketchWindow {
  tabId: string;
  rect: Rect;
  still: string | null;
  focused: boolean;
}

/** A space's desk drawn small (sketchSpace): the stage's size, and its windows out on it, bottom to top. */
export interface DeskSketch {
  width: number;
  height: number;
  windows: DeskSketchWindow[];
}

export interface DeskView {
  windows: readonly DeskWindowView[];
  /** Covers (setCover) no live page paints over any more: what the shell draws there can be seen. */
  clearCovers: ReadonlySet<string>;
  /** A stacked cover (stackCover) a window has come in front of, and its place among the windows (as a window's `z`). */
  coverZ: ReadonlyMap<string, number>;
  /** A cover lies over the rail's floating player (setFloat): its picture is to come down while it does. */
  floatCovered: boolean;
  /** Room kept at the desk's trailing side for the chat in its place (setReserve), px; 0 for none. A Glance keeps clear of it. */
  reserve: number;
  /** Room kept at the desk's foot for the pill while it is out (setBand), px; 0 for none. */
  band: number;
  /**
   * A live page is under the Bar's idle nub, in the desk's trailing foot
   * corner: the nub is drawn over it by a view of main's (the "notch" chrome
   * view), as nothing the shell draws can be (DeskBar says where). So is a
   * page that has given way only to what that view lies over (setCover's
   * `underNotch`: the nub's own tooltip) — the view stays over its still.
   */
  notchOver: boolean;
  /**
   * A live page is under the parked windows down in the shelf: where each
   * stands (in the stage, left to right), for main's shelf view to draw them
   * over the page (DeskSurface says where, and what they show); null while
   * the shelf is the shell's own to draw.
   */
  shelf: readonly DeskShelfSpot[] | null;
  /** Shift is held over a window in hand: every release lands in the tile the pointer is over. */
  snapping: boolean;
  gesture: "move" | "resize" | "spawn" | null;
  /**
   * A window in hand over the sidebar's column, and what a release there
   * would do (lib/desk/dock-drop.ts): the rail item or the card it would go
   * into, which the sidebar lights (lib/desk/chrome.ts's dockDrop). Null
   * over the desk, or over nothing that takes it.
   */
  dockDrop: DeskDockDrop | null;
  /** Coming out (passing to another group: switchGroup), or open. (The "leaving" phase went with leaving the desk, 2026-10-09.) */
  phase: "entering" | "open";
  /**
   * The named layout the desk is in (lib/desk/layouts.ts, layoutNow), read
   * off where its windows are GOING — so it is the new one as soon as a
   * layout is chosen — or null, the windows set down by hand. Of the
   * windows a layout lays out (`layoutCount`). The layout the desk was laid
   * out in holds while they stand where it put them, the desk resized or
   * not (#laidAs).
   */
  layout: DeskLayoutKind | null;
  /** How many windows a layout lays out: those out on the desk at their own size (masked and minimized ones stay put). */
  layoutCount: number;
  /** A layout being looked at (previewLayout): where each window would go, drawn as ghosts once the `layout-preview` cover is clear. */
  preview: DeskLayoutPreview | null;
}

/** The cover over the whole stage while a layout is previewed (previewLayout): its ghosts are drawn once no live page is under it. */
export const LAYOUT_PREVIEW_COVER = "layout-preview";

/** How many spaces' named layouts the desk remembers (#laidAs): the ones it passed from longest ago go first. */
const MAX_LAID_LAYOUTS = 64;

/** Where each window would go for a layout looked at in the space view (previewLayout), in the stage's coordinates. */
export interface DeskLayoutPreview {
  kind: DeskLayoutKind;
  ghosts: ReadonlyArray<{ id: string; rect: Rect }>;
}

/** The desk as the agent reads it (agentLayout): the windows out, bottom to top (documents among them), and the group's tabs in the dock. */
export interface DeskAgentLayout {
  windows: Array<{ tabId: string; kind: DeskWindowKind; box: DeskPercentBox; focused: boolean; masked: boolean; minimized: boolean }>;
  docked: string[];
}

/**
 * A window came out onto the desk, or left it, by the person's hand (or the
 * browser's choice of a tab): what the desk's smart layout hears
 * (onLayoutMoment, docs/desk-layout.md). Not the desk's own arranging, the
 * agent's, a group passing, or the desk coming up or going.
 */
export type DeskLayoutMoment =
  | {
      trigger: "opened";
      id: string;
      /** How it was placed (placeNewWindow): a hole, half a window's place, a free spot, or the desk's first. */
      how: Placement["kind"];
      /** The windows that may be laid out (layoutView), where they stood before it came out. */
      before: Map<string, Rect>;
    }
  | { trigger: "closed"; gone: Array<{ id: string; rect: Rect; how: "closed" | "collapsed" }> };

/** The desk as its smart layout reads it (layoutView). */
export interface DeskLayoutView {
  /** Where windows are laid out: the desk, above its foot band. */
  bounds: Rect;
  /** The windows that may be laid out, bottom to top, each where it is going (not masked, minimized, or leaving). */
  windows: Map<string, Rect>;
  /** The rest still on the desk (masked, minimized but out), which stay where they are. */
  others: Rect[];
  inUse: string | null;
  /** The layout as a string: two views with the same stamp have every window in the same place. */
  stamp: string;
}

/** Where every window was (layoutSnapshot), bottom to top: what Undo layout puts back. */
export interface DeskLayoutSnapshot {
  windows: Array<{
    tabId: string;
    rect: Rect;
    mini: Minimized | null;
    /** A picture of part of a page (its mask): it keeps its size and shape wherever it is put back. */
    mask?: DeskMask | null;
    /** Its boxes with no room kept for the chat's place (#unreserved), as taken: its own, a picture's size in px, and a minimized window's box to grow back to. */
    own?: Rect;
    ownSize?: Size;
    miniOwn?: Rect;
    /**
     * The box it lets go of the desk to (a filled window's: toggleMaximize), and that box with no room kept — put back
     * with it, so a window filled before a layout un-fills to where it was after ⌃Z (2026-10-13; it was lost).
     */
    restore?: Rect | null;
    restoreOwn?: Rect;
  }>;
  /**
   * The named layout the desk was in, as it was laid out (#laidAs), when the
   * windows still stood where it put them: put back with them, so ⌃Z after
   * another layout gives the desk its layout back, resized since or not.
   */
  laidAs?: LaidOutAs;
  /**
   * The desk the boxes are of (#usable then), and how much room was kept for
   * the chat's place in it: put back on a desk of another size, or with other
   * room kept, the boxes are carried over in proportion (2026-10-10: Undo
   * layout with the chat at the side put the windows back under it).
   */
  desk?: { usable: Rect; reserve: number };
}

/**
 * One window of the desk as a live share reports it (docs/live-share.md §6.4,
 * lib/live/desk-report.ts): its frame and its page in the stage, whole pixels
 * — the page rounded inward, and only as far down as the window is shown, so
 * a picture cut at it takes in nothing beside it.
 */
export interface DeskLiveWindow {
  id: string;
  frame: Rect;
  page: Rect;
  focused: boolean;
  minimized: boolean;
  masked: boolean;
  /** Drawn grown, turned or posed (carried lifted, the desk passing): its page is not where its box says. */
  transformed: boolean;
}

/** The cover the rail's floating player is to a live share (DeskLiveGeometry.covers): its box, while it floats. */
export const FLOAT_COVER = "float";

/** The desk as it stands, for a live share: the space its windows are of, the stage's box in the window, and the windows staying on it, bottom to top. */
export interface DeskLiveGeometry {
  groupId: string | null;
  stage: Rect;
  windows: DeskLiveWindow[];
  /**
   * What the shell draws over the desk now, each where its owner says, in
   * the stage's coordinates: every cover (setCover — a card, the Bar's menus
   * and answer, a tooltip's band, a drop) and the rail's floating player
   * (FLOAT_COVER). Which of them lie over which window is the live share's
   * to judge (lib/live/desk-report.ts).
   */
  covers: Array<{ key: string; rect: Rect }>;
  /** Windows of another space are on the stage, coming or going (the desk passing): nothing on it is this space's alone. */
  passing: boolean;
}

/** A size in pixels. */
type Size = { w: number; h: number };
/** Room kept for the shell's own on the desk: at its trailing side for the chat's place (setReserve), at its foot for the pill (setBand), px. */
type DeskRoom = { reserve: number; band: number };

/**
 * Something of the shell's that stands on the desk as its space's own — the chat's card (DeskBar) — and so goes and
 * comes with the space's windows when the desk passes: dismissed with them, on their exit (DeskEngine.sendOff), or
 * coming in with the chosen space's, on their entrance (bringIn). The engine only says how it is drawn on top of
 * where it stands; the thing itself is its owner's.
 */
export interface DeskRider {
  /** Its box on the stage, where it stands. */
  rect: Rect;
  /** How it is drawn this frame, on top of where it stands — or null, the motion over: as it is, nothing left on it. */
  pose(drawn: RiderPose | null): void;
  /** Its motion has run out (an exit's: it is gone). */
  done?(): void;
}

/** A rider's pose as styles: a transform about `origin` (px from its own corner), an opacity, a blur in px. */
export interface RiderPose {
  transform: string;
  origin: Point;
  opacity: number;
  blur: number;
}

/**
 * A rider on its way: waiting for the passing it goes with (`motion` null), for its cue — its space's windows
 * dismissed, `groupId`, or the chosen space's cued in — (`start` null), or under way.
 */
interface Riding {
  rider: DeskRider;
  way: "out" | "in";
  groupId: string | null;
  motion: SwitchMotion | null;
  start: number | null;
  delay: number;
  /** The pose it sets out from, when not its motion's first: the one the card going had got to, its space chosen again. */
  from: Pose | null;
  /** When it was handed over: one whose cue never comes sets out all the same (RIDER_WAIT_MS). */
  since: number;
}

/** A saved window laid out for the desk coming up: its box, picture and minimized state, and its boxes with no room kept (SavedDeskWindow's `own`). */
type LaidOut = { tabId: string; rect: Rect; mask: DeskMask | null; mini: Minimized | null; own?: Rect; miniOwn?: Rect; fresh?: true };

/** A minimized window's state: the box it grows back to, and whether it is parked in the shelf at the desk's foot. */
export interface Minimized {
  restore: Rect;
  parked: boolean;
}

export interface DeskHost {
  variants(): DeskVariants;
  /** How the desk's windows go, and the chosen space's come, when the desk passes to another space (Settings → General). */
  spaceSwitch(): { exit: SpaceSwitchExit; arrival: SpaceArrival };
  /**
   * The chosen tab's or space's windows come in live, at rest, the moment the desk passes or a tab of tabs is chosen
   * (perf switch `switch-live-arrival`): their pages are on screen in the first layout main hears, while the windows
   * going still go as Switching spaces says, under them. Absent or false, they come as Arriving windows says.
   */
  liveArrival?(): boolean;
  /** A native page can be on screen for this tab right now: awake, not shell-drawn. */
  hasLivePage(tabId: string): boolean;
  /** Make this tab the active one (it wakes if it sleeps). Called for every window raised; a document's is the host's to ignore. */
  select(tabId: string): void;
  /** A window of the shell's own (a document) was chosen: its content takes the keyboard. */
  focusWindow?(id: string): void;
  /** Close this tab (its window closed from its frame). */
  close(tabId: string): void;
  /** Edit this tab's address: the address palette, over the desk (a click on a window's title). */
  editAddress(tabId: string): void;
  /**
   * A window the person took off the whole desk — moved and let go, resized, let go of it with ⤢, masked — and left
   * short of it (#brokeAway): the host makes a Home tab's space one of its own (docs/double-sidebar.md §1, "Breaking
   * away"). Any other space's, nothing.
   */
  brokeAway?(tabId: string): void;
  /**
   * The desk's space, showing its tabs one at a time (DeskEngine.setTabbed: docs/space-tabs.md), is one of windows from
   * now on: the person took its window off the whole desk, or brought a second one out beside it. The engine is one
   * already; the host tells main (TabGroupCommand `setWindows`), whose snapshot then agrees.
   */
  windowed?(groupId: string): void;
  save(windows: SavedDeskWindow[], reserve: number): void;
  /**
   * A tab of the group sent to another group (its row's menu): the tab goes
   * into that group. Were it the tab in use, `next` (a window left on the
   * desk, or null for none) takes over first, so the desk is never left on a
   * tab not its own.
   *
   * It may answer whether the tab left (false: main kept it — no room for
   * another space, a Stack the target cannot take): its window, sent on its
   * way already, then comes back (#sendTab). So may toHome and toNewSpace.
   */
  moveTabToGroup(tabId: string, groupId: string, next: string | null): void | Promise<boolean>;
  /**
   * A tab's window let go on Home on the rail (#dropOnDock): the tab leaves
   * the group, a Home tab of its own (main's removeTab). `next` as for
   * moveTabToGroup.
   */
  toHome?(tabId: string, next: string | null): void | Promise<boolean>;
  /**
   * A tab's window let go on New space on the rail: a new space of that tab
   * alone (main's create), not chosen — the desk stays where it is. `next` as
   * for moveTabToGroup.
   */
  toNewSpace?(tabId: string, next: string | null): void | Promise<boolean>;
  /**
   * The sidebar's column as a window carried over it reads it (lib/desk/
   * dock-drop.ts): the rail's items and the card, in the window's
   * coordinates — or null where it takes nothing (hidden, or none). Read once
   * a carry first reaches it.
   */
  dockTargets?(): DockTargets | null;
  /** The rail item (a space's tile: `groupId`'s) or card a window went into: it gives a little bounce as it takes it. */
  dockItem?(item: DockItem, groupId: string | null): HTMLElement | null;
  /**
   * The tab is Home's already, wherever its window stands: a favorite's or pin's page (its entry is in Home). Home on
   * the rail is then its own tile — its window let go there collapses, as on its own space's (2026-10-14).
   */
  homeOwns?(tabId: string): boolean;
  /**
   * The sidebar's column beside the desk — its dock — in the window's
   * coordinates, or null where there is none. Hidden (docs/spaces.md §3),
   * its slot: the strip at the window's left edge.
   */
  sidebar(): Rect | null;
  /**
   * The column is away: hidden, and not out over the desk (or going). Its
   * rows keep their boxes, translated off the window's left edge, so a
   * window going home goes into the window's edge at its row's height, and
   * one coming out comes from there (#iconOf); the column is never brought
   * out for a flight (it lies above the desk, and the window would pass
   * under it).
   */
  sidebarAway(): boolean;
  /**
   * Where a window lives in the sidebar, which it comes out of and goes back
   * into: a tab's row (its group folded away, the group's), another group's
   * row, or — a document's — the group's Stack. Null where there is none.
   * (While the column is away, only the row's height is the engine's to use.)
   */
  homeOf(kind: "tab" | "group" | "file", id: string): HTMLElement | null;
}

interface Still {
  src: string;
  /** When it was asked for — the moment it is a picture of. */
  at: number;
  /** The mask it shows the region of (deskMaskKey), or null: the whole page. */
  mask: string | null;
  /** The page box it pictures, in CSS px (PaneStill's width and height), or null where main did not say. */
  size: { w: number; h: number } | null;
}

interface Win {
  tabId: string;
  rect: Rect;
  vel: Rect;
  target: Rect | null;
  /** Seconds before the spring to `target` starts (a staggered arrangement). */
  delay: number;
  coasting: boolean;
  restore: Rect | null;
  scale: number;
  scaleV: number;
  tilt: number;
  tiltV: number;
  lift: { scale: number; tilt: number };
  origin: Point;
  el: HTMLElement | null;
  written: string;
  /** The latest still, shown as soon as React has it. */
  still: Still | null;
  /** When the newest still known to be ON SCREEN was asked for; a newer one arriving does not lower it. */
  paintedAt: number;
  wantStillSince: number | null;
  flight: "in" | "away" | null;
  onArrive: (() => void) | null;
  framed: boolean;
  drawn: boolean;
  /** Masked (DeskMask): a picture of part of its page. */
  mask: DeskMask | null;
  /** Minimized: small, its page zoomed out; parked in the shelf, or out on the desk. */
  mini: Minimized | null;
  /**
   * Shrinking into minimized ("in") or growing back from it ("out"): drawn
   * until it lands. Its page is zoomed out from the start of the one, and,
   * through the other, held at the size it grows to (DeskZoomedPage zoom 1),
   * so it never lays out at a size between.
   */
  miniMotion: "in" | "out" | null;
  /** A timed move to `target` (the shelf's: #layShelf), eased on --ease-smooth-out; the spring takes over if its target changes some other way. */
  tween: { from: Rect; to: Rect; start: number; ms: number; scale?: { from: number; to: number } } | null;
  /**
   * Settling into a larger box than it had (filled, tiled, an edge zone, an
   * arrangement, expanded): `to` is that box, `from` where it set out. Its
   * page is laid out at `to` from the start (DeskZoomedPage at zoom 1) and it
   * grows there live, revealing the page — never its still, a picture of the
   * smaller window stretched to the larger, nor laid out anew once there.
   * It goes no further than `to` on the way (#step), so the page never shows
   * past what it is laid out at. Drawn meanwhile (something lies over it),
   * it shows a still taken `since` it set out, of the page laid out at `to`;
   * and drawn when it gets there, it keeps its page held at `to` until it is
   * live there (#latchGrowth).
   */
  growTo: { from: Rect; to: Rect; since: number } | null;
  /** Settling into a smaller box (#shrinking): the box, read as it sets out and kept until it gets there. It shrinks live. */
  shrinkTo: Rect | null;
  /**
   * Its page held at one layout while the window changes size (the perf switch `desk-resize-hold`): `box` is the
   * window box the page is laid out for and `zoom` the zoom it is drawn at, both as they were when the change began
   * (DeskZoomedPage). The view follows the window and cuts the page; nothing is laid out again until the change ends
   * (`reason`: the edge or gutter let go, the window landed in its smaller box, the desk held still), and then once,
   * at the window's own size. Growing past it, it is laid out again a step larger (HOLD_GROW_STEP), never per frame.
   */
  hold: { box: Rect; zoom: number; reason: "gesture" | "shrink" | "stage"; since: number; seen: { w: number; h: number } } | null;
  /** The window box its page was last laid out for, as main was told it (#reportDesk), and the zoom it is drawn at: where a hold starts from. */
  laid: { box: Rect; zoom: number } | null;
  /** Growing back from a mask to its whole page (unmask): see Unmasking. */
  unmasking: Unmasking | null;
  /** Its element carries the `--reveal-*` properties (#write). */
  revealed: boolean;
  /**
   * Flying into its own icon in the dock (#sendAway with nowhere else to
   * go) — the one flight that can be turned back (#recall). Not into
   * another group.
   */
  homeward: boolean;
  /** Closed from its frame (×): drawing in where it stands and fading, quicker than a flight's fade. */
  closing: boolean;
  /**
   * Drawn as what it would be dropped as over the sidebar's column (a row of
   * the card, a rail tile: DeskWindowView.dock) — in hand there, and on its
   * way into it once let go. Null: a window.
   */
  dock: DeskWindowDock | null;
  /**
   * Flying into a space's row (#departFor: its space passed from, or its tab
   * moved to that space): the box it left and that space — where it turns
   * back to should its tab be the desk's own space's after all (regroup).
   */
  passedFrom: { rect: Rect; groupId: string } | null;
  /**
   * A timed pose on its still where it stands (lib/desk/space-switch.ts):
   * going as the desk passes from its space, coming in at its place as the
   * desk passes to it ("matched"), or turned back from going. `start` is
   * null while an entrance waits for the exit it follows to set out
   * (#cueEntrances); `from`, the pose it sets out from (else its motion's
   * first). Its box does not move for it.
   */
  pose: { motion: SwitchMotion; start: number | null; delay: number; from: Pose | null } | null;
  /** The pose as of this frame (#step), which #write draws; null when there is none. */
  posed: Pose | null;
  /**
   * Its drawer (the Drawer frame): how far out it is (`t`, 0 in, 1 out), the
   * timed ease taking it to `target`, when it was last wanted out (it
   * lingers a moment after), since when it has waited for the pages under it
   * to give way, until when its page stays held at its own size once it is
   * back in from pushing the window past the desk's foot, what main said
   * of the pointer when the shell's word was that it had gone (#askCursor),
   * and whether it is free of the windows above it (`free`: taken in hand
   * with the drawer out, until the drawer is next in; #drawerRoom).
   */
  drawer: {
    t: number;
    target: 0 | 1;
    from: number;
    start: number;
    ms: number;
    wantedAt: number;
    waitingSince: number | null;
    holdUntil: number;
    cursor: "asking" | "gone" | null;
    free: boolean;
  };
}

/**
 * A window growing back from its mask to its whole page. It is drawn all
 * the way: the page's picture is revealed around the region as the window
 * grows, the region staying where it was, never scaled to the window's box
 * (the window's `--reveal-*` properties, #revealBox). Its page is never
 * given any of the sizes between: main keeps it laid out at its own box
 * until its view is shown there, once the window has landed.
 */
interface Unmasking {
  mask: DeskMask;
  /** The region's box as it was shown, in the stage, and the scale it was shown at. */
  from: Rect;
  scale: number;
  /** Where the whole page lands, in the stage (its own size). */
  to: Rect;
}

interface Gesture {
  /**
   * "move" a window on the desk; "resize" one; "spawn" a window just come out
   * of the sidebar in hand (pullFromSidebar: drawn throughout).
   */
  kind: "move" | "resize" | "spawn";
  /** The window's tab. */
  tabId: string;
  startedAt: number;
  start: Point;
  pointer: Point;
  startRect: Rect;
  /** Where the pointer holds the window, as fractions of its size — kept as a pulled-out window grows. */
  grab: Point;
  /**
   * Held by its drawer (or a masked window's handle): the pointer's distance
   * below the window's top edge, kept whatever the window's size, so a
   * window that shrinks in hand stays held by its frame. Null: `grab.y` holds.
   */
  pinTop: number | null;
  edges: Edges | null;
  /**
   * A resize by the top of a window its drawer pushed down (no room above
   * it): how far down, as the press began. Its top edge is its drawer's
   * (DeskWindow's ResizeEdges), where the window is shown, not its own box.
   */
  drawerPush?: number;
  /** A resize from a gutter other windows meet the window across: the seams it moves, split-view style. */
  joint: Joint | null;
  tracker: VelocityTracker;
  /** The tile lit for the window in hand: an edge zone pushed into, or the snap tile under the pointer. */
  zone: TileZone | null;
  /** The zone is snap mode's (Shift held), and `cell` the cell of the desk in thirds it was read from. */
  snapping: boolean;
  cell: ThirdsCell | null;
  /** A window flying to the hand (taken by its row in the sidebar): how far it still is from where the hand holds it. */
  lag: { x: number; y: number; vx: number; vy: number } | null;
  /** A window spanning the desk (letGoSize): the size it lets go to once the pointer travels. */
  unfill: { w: number; h: number } | null;
  /** The size a moved window is growing or shrinking to in hand (it let go of the desk), or null for its own. */
  size: { w: number; h: number } | null;
  /**
   * Over the sidebar's column: the drop a release would make there (lib/desk/
   * dock-drop.ts), or null. Never while Shift snaps: the desk's tile has the
   * window then.
   */
  dock: DockDrop | null;
  /** Over the column, the shape it takes there (a row over the card, a tile over the rail, between its items too), or null. */
  over: DockShape | null;
  /** The column's targets, read once the pointer first reaches it (undefined until then; null, nothing there takes a window). */
  targets?: DockTargets | null;
  /**
   * The window drawn as what it would be dropped as (`dock`), or growing back
   * from that to the window in hand (`back`), its box on a spring of its own
   * (`vel`) — and the size it is in hand (`own`), which it grows back to at
   * the point the pointer holds it by. Null while it is the window in hand.
   */
  morph: { vel: Rect; own: Size; back: boolean } | null;
  end: (() => void) | null;
}

/**
 * The seams a resize holds (seamsAt): its gutter on each axis (null where
 * the edge in hand is the window's alone), and where every window on them
 * stood at the press.
 */
interface Joint {
  x: Seam | null;
  y: Seam | null;
  start: Map<string, Rect>;
}

const ZERO_RECT: Rect = { x: 0, y: 0, w: 0, h: 0 };

/** A pointer press, as the shell's handlers hand it on (Shift, when known, is the snap key). */
interface PressEvent {
  clientX: number;
  clientY: number;
  button: number;
  shiftKey?: boolean;
}

export class DeskEngine {
  readonly #host: DeskHost;
  readonly #wins = new Map<string, Win>();
  /** Bottom to top. */
  #order: string[] = [];
  #focused: string | null = null;
  /**
   * The window in use, put out of use by a press on the desk's own surface:
   * its tab stays the browser's tab in use, but the person has left it — it
   * looks it (no focus ring, its title dimmed, its drawer in) until it is
   * pressed, chosen or given the keyboard again. Only while it is `#focused`.
   */
  #blurred: string | null = null;
  #stage: HTMLElement | null = null;
  #stageBox = { left: 0, top: 0, width: 0, height: 0 };
  /** The desk's corner radius, a window's (`.desk-stage`'s --desk-window-radius), read as it is measured. */
  #corner = 0;
  #zoneEl: HTMLElement | null = null;
  /** What the shell draws over the desk (setCover): a card beside the sidebar, the Bar — in the stage's coordinates. */
  readonly #covers = new Map<string, Rect>();
  /** The covers main's notch view lies over (setCover's `underNotch`), and the windows given way only to them (#checkNotch). */
  readonly #notchCovers = new Set<string>();
  readonly #underNotchView = new Set<string>();
  /** Covers that are windows of the shell's (stackCover), each with the windows brought in front of it since it was last in front of them all. */
  readonly #stacked = new Map<string, Set<string>>();
  #clearCovers: ReadonlySet<string> = new Set();
  /** The rail's floating player over the desk (setFloat), and whether its picture is live. */
  #float: { rect: Rect; live: boolean } | null = null;
  #floatCovered = false;
  #notchOver = false;
  #shelf: readonly DeskShelfSpot[] | null = null;
  #shelfKey = "";
  #guideEls: HTMLElement[] = [];
  readonly #thumbs = new Map<string, Still>();
  #gesture: Gesture | null = null;
  #phase: DeskView["phase"] = "entering";
  #raf = 0;
  #last = 0;
  #view: DeskView;
  readonly #listeners = new Set<() => void>();
  /** The smart layout's ear (onLayoutMoment). */
  readonly #momentListeners = new Set<(moment: DeskLayoutMoment) => void>();
  /** Null until the first layout goes out: an empty one (every window drawn) must still clear the panes main had up. */
  #sentLayout: string | null = null;
  /**
   * Pages held at one layout while their windows are resized (Win.hold), each way of being resized its own switch, read
   * once: an edge or gutter dragged; a window settling into a smaller box (Restore after Fill, the chat's room, an
   * arrangement); the desk itself resized (the sidebar changing mode, the window resized).
   */
  readonly #holdFor = {
    gesture: shellPerf("desk-resize-hold", false),
    shrink: shellPerf("desk-resize-hold-shrink", false),
    stage: shellPerf("desk-resize-hold-stage", false),
  };
  /** And laid out again now and then while the change goes on (HOLD_REFLOW_MS), so a long drag still reflows: the switch. */
  readonly #holdReflow = shellPerf("desk-resize-reflow", false);
  /**
   * Main places a live window's page itself as the OS window changes size, before this engine's next layout reaches it
   * (BrowserLayout.for / ViewFollow): the switch, read once. And the window's content size (innerWidth, innerHeight) the
   * stage was last measured at — what the boxes in #report were laid out for.
   */
  readonly #followMain = shellPerf("resize-main-geometry", false);
  #stageFor = { width: 0, height: 0 };
  /** The desk's own resize holds its pages until then (performance.now()), and a frame comes then to let them go. */
  #stageHeldUntil = 0;
  #stageHoldTimer = 0;
  #sentDesk = "";
  readonly #captureQueue = new Set<string>();
  readonly #inflight = new Set<string>();
  readonly #requestedAt = new Map<string, number>();
  #thumbTimer = 0;
  #coveredTimer = 0;
  #retryTimer = 0;
  #pendingFocus: string | null = null;
  /**
   * A Glance over the desk taken in as a window (receiveGlance): its tab, the
   * box its window is to be, and when. The window is made there, its page
   * live where the preview landed, once the tab joins the group (add).
   */
  #incoming: { tabId: string; rect: Rect; at: number } | null = null;
  #lastClick: { tabId: string; at: number } | null = null;
  /** Started (start): only then is main told of the desk at all — the stage measured before it reports nothing. */
  #started = false;
  #destroyed = false;
  /** The sidebar's column, in the stage (left of it), or null where there is none. */
  #side: Rect | null = null;
  #dirtyView = false;
  /** Shift is down — the snap key — as the latest key event or pointer sample said. */
  #shift = false;
  /** A tab's row in the sidebar is under the pointer: main takes ⇧⌫ for it (setDockHover). */
  #dockHover = false;
  /** The desk just laid itself out: main takes ⌃Z for it (setUndoKey). */
  #undoKey = false;
  /** The named layout being looked at in the space view (previewLayout): its ghosts are drawn under the LAYOUT_PREVIEW_COVER. */
  #previewKind: DeskLayoutKind | null = null;
  /** How many times Tab has moved the looked-at layout's windows round its places (cycledLayout); 0 as each layout is first looked at. */
  #previewTurn = 0;
  /** The layout is looked at with the pointer: main takes Tab for it (DeskState.cycleKey). */
  #cycleKey = false;
  /** Who hears a named layout laid out (onLaidOut): the smart layout's runner, which offers ⌃Z for it. */
  readonly #laidOutListeners = new Set<(undo: DeskLayoutSnapshot) => void>();
  /** Who hears every render (onRendered): a live share's report of the desk, which reads liveGeometry then. */
  readonly #renderedListeners = new Set<() => void>();
  /**
   * The named layout each space's desk was last laid out in, by space (a
   * desk of no space under ""): its kind, the desk then, and the box it gave
   * each window. The desk is in it while its windows stand in those boxes,
   * carried over to the desk as it is now (layoutNow, holdsLayout) — so a
   * cascade, or a tiled desk, is still one after ⌘S, a window resize or the
   * chat's room, which geometry alone stopped reading (2026-10-13). Nothing
   * clears it by hand: a window moved, resized, opened or closed no longer
   * stands where it said, and the desk reads by geometry alone; a space
   * passed from and back, its windows where they were, is in it again.
   */
  readonly #laidAs = new Map<string, LaidOutAs>();
  /** The window whose page is frozen for its mask to be chosen (startMask). */
  #selecting: string | null = null;
  /** A window masked a moment ago, and the window it was cut from, fading until `until`. */
  #maskFade: { tabId: string; from: Rect; until: number; framed: boolean } | null = null;
  /** The masked window whose mask is being edited (editMask). */
  #editing: string | null = null;
  /** The group's tabs (start, syncTabs, switchGroup): the dock's, whose pictures are kept fresh. */
  #groupTabIds: readonly string[] = [];
  /**
   * The desk's space shows its tabs as a browser does (docs/space-tabs.md; every space's way since 2026-11-02 until it
   * is made one of windows): the tab in use alone, filling the desk, and another chosen takes its place as the desk
   * passing to another space would (#swapTo) — so going from tab to tab is going from Home tab to Home tab. A second
   * window brought out, or the one taken off the whole desk, makes it a space of windows (#toWindows). Never Home's
   * (each Home tab is a space of its own, the whole desk already). Its arrangement is not saved meanwhile: the space's
   * last one as windows stays, for its Windows control to bring back (#spread).
   */
  #tabbed = false;
  /**
   * A space made one of windows by the person while the desk was still passing to it (setTabbed, not yet open — a
   * tile's Show as windows, the desk then passing there): spread out once the desk is open (#tick). A passing, or the
   * space made one of tabs again, calls it off.
   */
  #pendingSpread: { saved: readonly SavedDeskWindow[]; reserve: number; recent: readonly string[] } | null = null;
  /** The group whose windows these are (start, switchGroup, regroup), as main is told (DeskState.groupId); null where the host did not say. */
  #groupId: string | null = null;
  /**
   * The windows whose pages are wanted awake (DeskState.live, #liveWindows):
   * kept from one render to the next, so a change is a change of the view.
   */
  #live: ReadonlySet<string> = new Set();
  /**
   * The windows of a group the desk has passed from (switchGroup), each
   * waiting for a still to go as: the group, when it began waiting, and how
   * it goes — into the group's row ("tile", as a tab moved to another
   * group always does), or dismissed where it stands with the rest of its
   * group once every one has its still (the Settings' Switching spaces).
   * Let go over the sidebar's column (#dropOnDock), a window goes into the
   * very item it was let go on (`into`, in the stage; the group's row when
   * absent), the box it was taken from being the one it would turn back to
   * (`from`), and that item bounces as it takes it (`bounce`; the group's
   * row when absent). `groupId` "" is none: Home, or a space still to be.
   */
  readonly #departing = new Map<string, { groupId: string; since: number; exit: SpaceSwitchExit; into?: Rect; from?: Rect; bounce?: HTMLElement | null }>();
  /** The chosen space's windows waiting to come in at their places ("matched") until the exit before them sets out. */
  #awaitingCue: { tabIds: string[]; handoff: number } | null = null;
  /** How many windows are still flying into each group's row: it bounces as the last lands. */
  readonly #folding = new Map<string, number>();
  /** The Bar's nub, idle (setNotch): the box it may fill, in the desk's trailing foot corner. */
  #notch: { w: number; h: number } | null = null;
  /** The Bar's nub as it is drawn now (setNotchShape): a hole through the well and the windows under it. */
  #notchShape: NotchShape | null = null;
  /** How far it is drawn out along the foot for the extensions' pills (setNotchShape's `lane`), px. */
  #notchLane = 0;
  #wellHoled = false;
  /** Room kept at the desk's trailing side for the answer in the chat's place (setReserve): the windows keep out of it. */
  #reserve = 0;
  /** Room kept at the desk's foot for the Bar's pill while it is out (setBand): the windows keep out of it the same way. */
  #band = 0;
  /**
   * The desk is about to pass (leaving): the room as the space being left had it, held from the Bar's word that the
   * desk is passing until the passing itself (switchGroup; regroup, the windows staying). The room the Bar asks for
   * meanwhile is the NEXT space's — its chat's place, or none — and no window of the space being left gives way to
   * it or takes it up: they go as they stand, and the chosen space's land in the room theirs. (Until 2026-11-19 the
   * room was given at once, a commit before the passing: a page beside the chat grew to the whole desk on its way
   * out, relaid out live, and one leaving for a tab with the chat at its side was squeezed — and hidden so, its
   * page at the wrong width the next time it came.) Null: no passing on its way.
   */
  #handover: DeskRoom | null = null;
  /** What goes and comes with the windows of a passing (sendOff, bringIn): the chat's card. */
  readonly #riders = new Set<Riding>();
  /**
   * While room is kept: each window's box as it was with none — fractions of
   * the whole desk — and the box the room last gave it. The room going, a
   * window goes back to its own box exactly, so long as nothing else moved
   * it meanwhile (2026-10-10: a window squeezed to its least width by the
   * room, and scaled back up from that, came back wider than it was).
   */
  readonly #unreserved = new Map<string, { base: Rect; set: Rect; size?: Size; restore: { base: Rect; set: Rect } | null; mini: { base: Rect; set: Rect } | null }>();
  /**
   * The windows of the shell's own this desk may show (the group's
   * documents: setShellWindows), or null until the host knows — windows
   * saved with the desk then come out, and go if they turn out not to be.
   */
  #shellIds: readonly string[] | null = null;
  /** The minimized windows parked in the shelf at the desk's foot, left to right. */
  #parked: string[] = [];
  /** The parked window raised into full view, for the pointer on it. */
  #raised: string | null = null;
  /** Where the pointer is said to be on a minimized window: its frame (the shell's own pointer), or its live page (main's word). */
  #miniHover: { tabId: string; frame: boolean; page: boolean; shelf: boolean } | null = null;
  #lowerTimer = 0;
  /** Where the pointer is on each window, for its drawer (hoverWindow, hoverPage). */
  readonly #drawerHover = new Map<string, DrawerHover>();

  constructor(host: DeskHost) {
    this.#host = host;
    this.#view = {
      windows: [],
      clearCovers: this.#clearCovers,
      coverZ: new Map(),
      floatCovered: this.#floatCovered,
      reserve: this.#reserve,
      band: this.#band,
      notchOver: this.#notchOver,
      shelf: this.#shelf,
      snapping: false,
      gesture: null,
      dockDrop: null,
      phase: "entering",
      layout: null,
      layoutCount: 0,
      preview: null,
    };
  }

  // ── React's side ────────────────────────────────────────────────────────

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getView = (): DeskView => this.#view;

  /** Windows coming out or leaving by the person's hand (DeskLayoutMoment), for the desk's smart layout. */
  onLayoutMoment(listener: (moment: DeskLayoutMoment) => void): () => void {
    this.#momentListeners.add(listener);
    return () => this.#momentListeners.delete(listener);
  }

  #moment(moment: DeskLayoutMoment): void {
    if (this.#phase !== "open") return;
    for (const listener of [...this.#momentListeners]) listener(moment);
  }

  /** A window the smart layout may move: out on the desk at its own size and shape, staying. */
  #laidOutByDesk(id: string): boolean {
    const win = this.#wins.get(id);
    return win !== undefined && win.flight !== "away" && win.mask === null && win.mini === null && !this.#departing.has(id);
  }

  /** The desk as the smart layout reads it: where each window is going, and what may be moved. */
  layoutView(): DeskLayoutView {
    const windows = new Map<string, Rect>();
    const others: Rect[] = [];
    for (const id of this.#order) {
      const win = this.#wins.get(id)!;
      const rect = { ...(win.target ?? win.rect) };
      if (this.#laidOutByDesk(id)) windows.set(id, rect);
      else if (win.flight !== "away" && win.mini?.parked !== true && !this.#departing.has(id)) others.push(rect);
    }
    const stamp = [...windows].map(([id, rect]) => `${id}:${Math.round(rect.x)},${Math.round(rect.y)},${Math.round(rect.w)},${Math.round(rect.h)}`).join("|");
    return { bounds: this.#usable(), windows, others, inUse: this.#focused, stamp };
  }

  /**
   * Windows sent to where the smart layout put them (docs/desk-layout.md),
   * each on the desk's own motion, a beat apart. Returns where every window
   * was going before, for Undo (restoreLayout) — or null, changing nothing,
   * when the desk is not open or a window is in hand.
   */
  applyLayout(layout: ReadonlyMap<string, Rect>): DeskLayoutSnapshot | null {
    if (this.#phase !== "open" || this.#gesture !== null) return null;
    this.#dropPreview();
    const undo = this.layoutSnapshot();
    const moving = [...layout].filter(([id]) => this.#laidOutByDesk(id));
    moving.forEach(([id, rect], index) => {
      const win = this.#wins.get(id)!;
      win.target = { ...rect };
      win.restore = null;
      win.coasting = false;
      // (A window still coming out turns toward its new place in the air.)
      win.delay = win.flight !== null ? 0 : this.#beat(index, moving.length, 0, 0.035);
    });
    // (The smart layout's tile, or main and side, is that named layout: remembered as one, resized or not.)
    this.#rememberLayout(null);
    this.#save();
    this.#emit();
    this.#render();
    this.#kick();
    return undo;
  }

  // ── Named layouts (docs/double-sidebar.md §1 "Layouts") ────────────────

  /** A named layout laid out (layOut): where every window was going before, for ⌃Z (the smart layout's runner offers it). */
  onLaidOut(listener: (undo: DeskLayoutSnapshot) => void): () => void {
    this.#laidOutListeners.add(listener);
    return () => this.#laidOutListeners.delete(listener);
  }

  /**
   * The windows laid out as `kind` (lib/desk/layouts.ts): the space view's
   * layouts, the More card's Tile and Cascade, ⌘⌥T and ⌘⌥C. The windows a
   * layout lays out are Tile's as ever — out on the desk at their own size
   * (#arrangeable): masked and minimized ones stay where they are — and
   * they go on the desk's own motion, a beat apart, as an arrangement
   * always has; a window in hand is let go first. A cascade stacks them as
   * it steps them, the window in use in front. For five seconds after, ⌃Z
   * puts them back (onLaidOut → the smart layout's runner), with no notice:
   * the windows moving is what was asked for.
   *
   * Whether anything moved: not while the desk is not open, nor with no
   * windows, nor when the layout is not one for so many (Fill for two,
   * Main and side without room for its column), nor when the windows are
   * laid out so already — Tile on a tiled desk leaves every window where it
   * is, rather than swapping the window in use into the first tile.
   */
  layOut(kind: DeskLayoutKind): boolean {
    // (Looked at and turned with Tab, its windows go to the places the ghosts showed.)
    const undo = this.#layOut(kind, kind === this.#previewKind ? this.#previewTurn : 0);
    if (undo === null) return false;
    for (const listener of [...this.#laidOutListeners]) listener(undo);
    return true;
  }

  /** layOut without offering ⌃Z (the agent's arrangement keeps its own Undo layout: arrangeFor). */
  #layOut(kind: DeskLayoutKind, turn = 0): DeskLayoutSnapshot | null {
    if (this.#phase !== "open") return null;
    this.#cancelGesture();
    this.#dropPreview();
    const windows = this.#layoutWindows();
    const usable = this.#usable();
    // In it already — its places, or where it put them on a desk since resized (#laidAs) — nothing moves. (Its windows
    // turned round its places, they move — unless each is in its turned place already.)
    const laid = this.#laidAs.get(this.#laidKey());
    const holding = turn === 0 && laid !== undefined && laid.kind === kind && holdsLayout(laid, windows, usable);
    const turned = turn === 0 ? null : this.#turnedLayout(kind, windows, usable, turn);
    const already = windows.size > 0 && (turn === 0 ? holding || isLaidOutAs(kind, [...windows.values()], usable) : turned !== null && !changesLayout(windows, turned));
    const layout = windows.size === 0 || already ? null : (turned ?? layoutRects(kind, windows, usable, this.#focused));
    if (layout === null) {
      // (In its places by hand, or by another layout's: it is this one from now on, resized or not.)
      if (already && !holding) this.#rememberLayout(kind);
      this.#render();
      this.#kick();
      return null;
    }
    const undo = this.layoutSnapshot();
    [...layout].forEach(([id, rect], index) => {
      const win = this.#wins.get(id)!;
      win.target = { ...rect };
      win.restore = null;
      win.coasting = false;
      // (A window still coming out turns toward its new place in the air.)
      win.delay = win.flight !== null ? 0 : this.#beat(index, layout.size, 0, 0.035);
    });
    // A cascade reads back to front: its windows stacked in its order, over any it left where they were.
    if (kind === "cascade") {
      this.#order = [...this.#order.filter((id) => !layout.has(id)), ...layout.keys()];
      this.#stackShelf();
    }
    this.#rememberLayout(kind);
    this.#save();
    this.#emit();
    this.#render();
    this.#kick();
    return undo;
  }

  /**
   * A layout looked at in the space view (its segment hovered or focused):
   * where each window would go is in the view (`preview`), for the surface
   * to draw as ghosts over the windows — under a cover spanning the stage
   * (LAYOUT_PREVIEW_COVER), so the live pages give way to their stills
   * first and nothing is drawn over a live page. Null takes it away, and
   * so do a window taken in hand, the desk passing to another space, and
   * any layout applied.
   */
  previewLayout(kind: DeskLayoutKind | null, options: { cycle?: boolean } = {}): void {
    const next = kind !== null && this.#phase === "open" && this.#gesture === null ? kind : null;
    const cycle = next !== null && options.cycle === true;
    if (next === this.#previewKind && cycle === this.#cycleKey) return;
    if (next !== this.#previewKind) this.#previewTurn = 0;
    this.#previewKind = next;
    this.#cycleKey = cycle;
    this.#coverPreview();
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  /**
   * Tab (or ⇧Tab: `step` -1) on the layout looked at (since 2026-10-14): its
   * windows go round its places once more, as the ghosts show — a click
   * then lays them out so. The layout the desk is in, looked at, shows
   * nothing until its windows are turned. Whether there was a layout to turn.
   */
  cycleLayout(step: 1 | -1): boolean {
    if (this.#previewKind === null) return false;
    this.#previewTurn += step;
    this.#coverPreview();
    this.#dirtyView = true;
    this.#render();
    this.#kick();
    return true;
  }

  /** The preview's cover: the whole stage while it draws ghosts — never for the layout the desk is in, unturned, which draws none. */
  #coverPreview(): void {
    if (this.#previewKind !== null && this.#previewDraws(this.#previewKind)) this.#covers.set(LAYOUT_PREVIEW_COVER, this.#stageRect());
    else this.#covers.delete(LAYOUT_PREVIEW_COVER);
  }

  /** Whether the layout looked at moves anything: its windows turned round its places, or not yet in it. */
  #previewDraws(kind: DeskLayoutKind): boolean {
    const windows = this.#layoutWindows();
    if (windows.size === 0) return false;
    const usable = this.#usable();
    if (this.#previewTurn !== 0) {
      const turned = this.#turnedLayout(kind, windows, usable, this.#previewTurn);
      return turned !== null && changesLayout(windows, turned);
    }
    const laid = this.#laidAs.get(this.#laidKey());
    const holding = laid !== undefined && laid.kind === kind && holdsLayout(laid, windows, usable);
    return !holding && !isLaidOutAs(kind, [...windows.values()], usable);
  }

  /**
   * The layout's places with its windows turned round them (cycledLayout), from the order it gives them unturned — or,
   * the desk in that layout already, the places they hold now, so the first turn moves each window on from where it is.
   */
  #turnedLayout(kind: DeskLayoutKind, windows: ReadonlyMap<string, Rect>, usable: Rect, turn: number): Map<string, Rect> | null {
    const inIt = isLaidOutAs(kind, [...windows.values()], usable);
    const base = inIt ? new Map(windows) : layoutRects(kind, windows, usable, this.#focused);
    return base === null ? null : cycledLayout(base, turn);
  }

  /** The preview gone (a layout applied, a window in hand, the desk passing): its cover and its turn with it. The view says so with the next emit. */
  #dropPreview(): void {
    if (this.#previewKind === null) return;
    this.#previewKind = null;
    this.#previewTurn = 0;
    this.#cycleKey = false;
    this.#covers.delete(LAYOUT_PREVIEW_COVER);
    this.#dirtyView = true;
  }

  /** The whole stage, in its own coordinates. */
  #stageRect(): Rect {
    return { x: 0, y: 0, w: this.#stageBox.width, h: this.#stageBox.height };
  }

  /** The windows a named layout lays out (#arrangeable), bottom to top, each where it is going. */
  #layoutWindows(): Map<string, Rect> {
    const ids = new Set(this.#arrangeable(this.#groupTabIds));
    const windows = new Map<string, Rect>();
    for (const id of this.#order) {
      if (!ids.has(id)) continue;
      const win = this.#wins.get(id)!;
      windows.set(id, { ...(win.target ?? win.rect) });
    }
    return windows;
  }

  /** The space #laidAs keeps the desk's named layout under. */
  #laidKey(): string {
    return this.#groupId ?? "";
  }

  /**
   * The desk's space is in a named layout as its windows now stand (#laidAs):
   * `kind`, as it was just laid out, or — none said (the smart layout's
   * move) — the one their boxes read as; with none, the space's is
   * forgotten.
   */
  #rememberLayout(kind: DeskLayoutKind | null): void {
    const key = this.#laidKey();
    const usable = this.#usable();
    const windows = this.#layoutWindows();
    const laid = kind ?? layoutOf([...windows.values()], usable);
    this.#laidAs.delete(key);
    if (laid === null || windows.size === 0) return;
    this.#laidAs.set(key, { kind: laid, desk: usable, boxes: windows });
    if (this.#laidAs.size <= MAX_LAID_LAYOUTS) return;
    const oldest = this.#laidAs.keys().next();
    if (oldest.done !== true) this.#laidAs.delete(oldest.value);
  }

  /** The named layout the desk's space was laid out in, while its windows still stand where it put them; else null. */
  #laidNow(): LaidOutAs | null {
    const laid = this.#laidAs.get(this.#laidKey());
    return laid !== undefined && holdsLayout(laid, this.#layoutWindows(), this.#usable()) ? laid : null;
  }

  attachStage(el: HTMLElement | null): void {
    this.#stage = el;
    if (el !== null) this.measure();
  }

  attachZone(el: HTMLElement | null): void {
    this.#zoneEl = el;
  }

  attachGuides(el: HTMLElement | null): void {
    this.#guideEls = el === null ? [] : [...el.children].filter((child): child is HTMLElement => child instanceof HTMLElement);
  }

  attachWindow(tabId: string, el: HTMLElement | null): void {
    const win = this.#wins.get(tabId);
    if (win === undefined) return;
    win.el = el;
    win.written = "";
    if (el !== null) this.#write(win);
  }

  /**
   * The shell windows this desk may show (the group's documents), or null
   * while the host does not know yet. One out whose document has gone
   * (taken out of the context) goes too.
   */
  setShellWindows(ids: readonly string[] | null): void {
    this.#shellIds = ids;
    if (ids === null) return;
    let changed = false;
    for (const [id, win] of [...this.#wins]) {
      if (isTabWindow(id) || ids.includes(id) || this.#departing.has(id) || win.flight === "away") continue;
      if (this.#gesture?.tabId === id) this.#cancelGesture();
      this.#remove(id);
      changed = true;
    }
    if (changed) {
      this.#save();
      this.#emit();
    }
    this.#render();
  }

  /**
   * The desk is about to pass to another space, and what the shell drew over this one's windows goes first (the
   * Bar's answer and pill: the chat is its space's, DeskBar). A window uncovered so, on its way out, must not be
   * handed the keyboard it was waiting for (#pendingFocus, #focusPending): main would make its tab the one in use
   * again, over the tab just chosen in the space the desk is passing to. The pass names who takes the keyboard next
   * (switchGroup).
   */
  leaving(): void {
    this.#pendingFocus = null;
    // The room is the space left's until the passing (#handover). (Said again before it — a render run twice — the
    // room first held stands.)
    if (this.#handover !== null || this.#destroyed) return;
    this.#handover = { reserve: this.#reserve, band: this.#band };
    // No passing came of it by the end of this commit: the room asked for meanwhile is given as it always was.
    queueMicrotask(() => this.#settleHandover());
  }

  /**
   * The room held for a passing (#handover) with no passing to take it — the windows stayed (regroup), or nothing
   * came of the Bar's word: every window is given the room kept now, gliding, as setReserve and setBand give it; and
   * what was to go or come with the passing's windows (#riders) does so by itself.
   */
  #settleHandover(): void {
    const from = this.#handover;
    if (from === null) return;
    this.#handover = null;
    if (this.#destroyed) return;
    this.#cueRiders(performance.now(), null);
    const to = { reserve: this.#reserve, band: this.#band };
    if (from.reserve === to.reserve && from.band === to.band) return;
    if (this.#stageBox.width > 0) {
      this.#reroom([...this.#wins.values()], from, to, false);
      this.#layShelf();
      if (from.reserve !== to.reserve) this.#save();
    }
    if (to.reserve === 0 && to.band === 0) this.#unreserved.clear();
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  /**
   * Something of the shell's that was the space's own on the desk — the chat's card, as a still copy of itself —
   * goes with that space's windows as the desk passes: where it stands until they are dismissed, then on their exit
   * (lib/desk/space-switch.ts), about the same anchor, and `done` once it is gone. Handed over between the Bar's
   * word that the desk is passing (leaving) and the passing; with no passing on its way, or windows that fly into
   * their tile rather than being dismissed, it fades where it stands.
   */
  sendOff(rider: DeskRider): void {
    if (this.#destroyed) {
      rider.done?.();
      return;
    }
    this.#riders.add({ rider, way: "out", groupId: null, motion: null, start: null, delay: 0, from: null, since: performance.now() });
    if (this.#handover === null) this.#cueRiders(performance.now(), null);
    this.#kick();
  }

  /**
   * Something of the shell's that is the chosen space's own on the desk — its chat's card — comes with that space's
   * windows: unseen until they are cued in, then on their entrance, and as it is from there. Returns its letting go
   * (the thing went meanwhile). With no passing on its way, it fades in where it stands.
   */
  bringIn(rider: DeskRider): () => void {
    if (this.#destroyed) return () => undefined;
    const riding: Riding = { rider, way: "in", groupId: null, motion: null, start: null, delay: 0, from: null, since: performance.now() };
    this.#riders.add(riding);
    // (Unseen from this very frame: what is under it has not gone yet.)
    rider.pose({ transform: "", origin: { x: rider.rect.w / 2, y: rider.rect.h / 2 }, opacity: 0, blur: 0 });
    if (this.#handover === null) this.#cueRiders(performance.now(), null);
    this.#kick();
    return () => {
      if (!this.#riders.delete(riding)) return;
      rider.pose(null);
    };
  }

  /**
   * The passing's riders take its motions (`passing`), or — no passing — a plain fade, at once. A card going waits
   * for its space's windows to be dismissed (`following`: some are waiting for their stills) and one coming for the
   * chosen space's to be cued in, its handoff after; with nothing to wait for, each sets out now. The desk passing
   * back `to` a space whose card is still on its way out — chosen again before it was gone, as its windows turn
   * round from the pose they had got to (#turnBack) — that card is gone at once, and the one coming, the same card
   * to the eye, carries on from where it had got to, back to rest.
   */
  #cueRiders(now: number, passing: { from: string; to: string; exit: SwitchMotion | null; entrance: SwitchMotion | null; following: boolean } | null): void {
    const reduced = reducedMotion();
    let back: Pose | null = null;
    // (Only with a card coming to take over from it: with none, the one going goes on as it was.)
    const taken = [...this.#riders].some((riding) => riding.way === "in" && riding.motion === null);
    for (const riding of [...this.#riders]) {
      if (passing === null || !taken || riding.way !== "out" || riding.motion === null || riding.groupId !== passing.to) continue;
      back = riding.start === null ? REST_POSE : poseAt(riding.motion, Math.min(1, Math.max(0, (now - riding.start - riding.delay) / Math.max(1, riding.motion.ms))), riding.from);
      this.#riders.delete(riding);
      riding.rider.done?.();
    }
    for (const riding of this.#riders) {
      if (riding.motion !== null) {
        // One of a passing before this one, never cued: the windows it waited for turned back, or went another way.
        if (riding.start === null) riding.start = now;
        continue;
      }
      if (riding.way === "out") {
        riding.motion = passing?.exit ?? plainFade("out", reduced);
        riding.groupId = passing?.from ?? null;
        riding.start = passing !== null && passing.exit !== null && passing.following ? null : now;
        continue;
      }
      if (back !== null) {
        riding.motion = returnMotion("own");
        riding.from = back;
        riding.start = now;
        riding.delay = 0;
        // (Drawn so at once: the copy it takes over from is gone in this same commit, and no frame has neither.)
        riding.rider.pose(this.#riderPose(riding.rider.rect, riding.motion, back));
        continue;
      }
      riding.motion = passing?.entrance ?? plainFade("in", reduced);
      const waits = passing !== null && passing.following;
      riding.start = waits ? null : now;
      riding.delay = waits ? riding.motion.handoff : 0;
    }
    this.#kick();
  }

  /** A space's windows are dismissed (#dismiss): what goes with them goes now, and what comes after them is cued. */
  #ridersFollow(groupId: string, now: number): void {
    for (const riding of this.#riders) {
      if (riding.motion === null || riding.start !== null) continue;
      if (riding.way === "in" || riding.groupId === groupId) riding.start = now;
    }
  }

  /** Each rider's pose this frame. True while any is under way. */
  #stepRiders(now: number): boolean {
    let active = false;
    for (const riding of [...this.#riders]) {
      // (Its cue never came: it sets out all the same, rather than standing there — or staying unseen — for good.)
      if (riding.start === null && now - riding.since >= RIDER_WAIT_MS) {
        riding.motion ??= plainFade(riding.way, reducedMotion());
        riding.start = now;
        riding.delay = 0;
      }
      const motion = riding.motion;
      if (motion === null || riding.start === null) {
        active = true;
        continue;
      }
      const t = motion.ms <= 0 ? 1 : (now - riding.start - riding.delay) / motion.ms;
      if (t < 1) {
        riding.rider.pose(this.#riderPose(riding.rider.rect, motion, poseAt(motion, Math.max(0, t), riding.from)));
        active = true;
        continue;
      }
      this.#riders.delete(riding);
      // (Gone, an exit leaves it as its last frame had it — unseen — for its owner to take away; come, nothing is left on it.)
      if (riding.way === "in") riding.rider.pose(null);
      riding.rider.done?.();
    }
    return active;
  }

  /** A rider's pose as it is drawn: what #write does to a window's still, less the box (the rider stands where its owner put it). */
  #riderPose(rect: Rect, motion: SwitchMotion, posed: Pose): RiderPose {
    const { width, height } = this.#stageBox;
    const anchor = motion.anchor;
    const origin = anchor === "own" ? { x: rect.w / 2, y: rect.h / 2 } : { x: width / 2 - rect.x, y: anchor === "desk" ? height / 2 - rect.y : anchor === "foot" ? height - rect.y : -rect.y };
    const dx = (width / 2 - (rect.x + rect.w / 2)) * posed.toward;
    const dy = (height / 2 - (rect.y + rect.h / 2)) * posed.toward + posed.drop;
    const tilt = Math.abs(posed.tilt) < 0.001 ? "" : ` perspective(1200px) rotateX(${posed.tilt.toFixed(3)}deg)`;
    return { transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)${tilt} scale(${posed.scale.toFixed(4)})`, origin, opacity: posed.opacity, blur: posed.blur };
  }

  /**
   * Something the shell draws over the desk — a card beside the sidebar, the
   * Bar's answer — or null to take it away. A live page is a native view and would
   * paint over it, so the windows under it give way to their stills; the
   * view's `clearCovers` says once none is left there, and it can be shown.
   * `underNotch`: main's notch view lies over it (the nub's own tooltip,
   * beside the nub): a page given way only to it is still under the view
   * (`notchOver`), which stays.
   */
  setCover(key: string, rect: Rect | null, options: { underNotch?: boolean } = {}): void {
    const before = this.#covers.get(key);
    const underNotch = rect !== null && options.underNotch === true;
    if (rect === null) {
      if (before === undefined) return;
      this.#covers.delete(key);
      this.#notchCovers.delete(key);
    } else {
      if (before !== undefined && sameRect(before, rect, 0.5) && this.#notchCovers.has(key) === underNotch) return;
      this.#covers.set(key, { ...rect });
      if (underNotch) this.#notchCovers.add(key);
      else this.#notchCovers.delete(key);
    }
    this.#render();
    this.#kick();
  }

  /**
   * Room kept at the desk's trailing side (px from its trailing edge) for
   * something of the shell's that is a part of the desk while it is there —
   * the answer in the chat's place, the desk's whole height. The windows
   * give way to it: the desk they are laid out on is narrower by it
   * (#usable), the arrangement kept in proportion in what is left, as when
   * the desk itself is resized, each window gliding to its place; and they
   * come back as it goes. 0: none.
   */
  setReserve(right: number): void {
    const next = Math.max(0, Math.round(right));
    if (next === this.#reserve) return;
    const prev = this.#reserve;
    this.#reserve = next;
    // (The desk about to pass, the room is the next space's: given by the passing, to the windows that come — #handover.)
    if (this.#handover === null) {
      if (this.#stageBox.width > 0) {
        this.#reroom([...this.#wins.values()], { reserve: prev, band: this.#band }, { reserve: next, band: this.#band }, false);
        this.#layShelf();
        // (Saved as the room leaves it, each window's own box with it: a relaunch with the chat in its place comes back so.)
        this.#save();
      }
      if (next === 0 && this.#band === 0) this.#unreserved.clear();
    }
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  /**
   * Room kept at the desk's foot (px up from its foot) for the Bar's pill
   * while it is out, the desk's whole width: the windows give way to it as
   * they do to the chat's place (setReserve) — the desk they are laid out on
   * is shorter by it, the arrangement kept in proportion, each window
   * gliding to its place, and they come back as it goes — rather than
   * freezing into their stills under it, dead to the pointer (until
   * 2026-11-05 the pill was a cover like the menu, and a page that reached
   * the foot was its still, unclickable, for as long as the pill was out).
   * The pill lies on the ground the band leaves, over no page. Never saved:
   * the pill is in when the desk comes up again. 0: none.
   */
  setBand(height: number): void {
    const next = Math.max(0, Math.round(height));
    if (next === this.#band) return;
    const prev = this.#band;
    this.#band = next;
    // (The desk about to pass: as setReserve.)
    if (this.#handover === null) {
      if (this.#stageBox.width > 0) {
        this.#reroom([...this.#wins.values()], { reserve: this.#reserve, band: prev }, { reserve: this.#reserve, band: next }, false);
        this.#layShelf();
      }
      if (next === 0 && this.#reserve === 0) this.#unreserved.clear();
    }
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  /**
   * The windows' boxes with `from` room kept for the chat's place (px at the
   * trailing side) and the pill's band (px at the foot), as they are with
   * `to` kept instead; `still`, set as their boxes rather than as where they
   * are going (the desk coming up). Each window's box with no room kept is
   * remembered (#unreserved), so the room gone gives it back exactly.
   */
  #reroom(wins: readonly Win[], from: DeskRoom, to: DeskRoom, still: boolean): void {
    const before = this.#usableWith(from.reserve, from.band);
    const after = this.#usableWith(to.reserve, to.band);
    const reach = after;
    const whole = this.#usableWith(0, 0);
    // A box with no room kept, as fractions of the whole desk: remembered from when the room was first kept, while
    // nothing else has moved it since (the box the room gave it is the box it has) — else read off where it stands,
    // as if the desk were whole. And the box the room gives it now (windows a gutter apart stay a gutter apart: a
    // split stays one).
    const roomed = (box: Rect, kept: { base: Rect; set: Rect } | null): { base: Rect; set: Rect } => {
      const base = kept !== null && sameRect(box, kept.set) ? kept.base : normalizeRect(rescaleRect(box, before, whole), whole);
      return { base, set: clampRect(rescaleRect(denormalizeRect(base, whole), whole, after), reach) };
    };
    // A picture — or a minimized window — keeps its size, whatever the desk's (2026-10-10: it came back scaled with
    // the desk, resized while the room was kept); only where it is follows the desk. A picture too wide for what is
    // left is shrunk whole, its shape kept, and has its size back once the room goes (`size`).
    const pictured = (box: Rect, kept: { base: Rect; set: Rect; size?: Size } | null, min: MinSize, mask: boolean): { base: Rect; set: Rect; size: Size } => {
      const known = kept !== null && sameRect(box, kept.set);
      const base = known ? kept.base : normalizeRect({ ...box, ...denormalizeRect(normalizeRect(box, before), whole), w: box.w, h: box.h }, whole);
      const size = known && kept.size !== undefined ? kept.size : { w: box.w, h: box.h };
      const moved = denormalizeRect(base, after);
      const placed = { x: moved.x, y: moved.y, w: size.w, h: size.h };
      return { base, set: mask ? this.#fitMask(placed, reach) : clampRect(placed, reach, min), size };
    };
    for (const win of wins) {
      // (One in hand is the hand's, and one flying off the desk goes where it goes.)
      if (this.#gesture?.tabId === win.tabId || win.flight === "away") continue;
      const from_ = win.target ?? win.rect;
      const kept = this.#unreserved.get(win.tabId);
      // A parked window is the shelf's to place: only the box it grows back to follows the room (2026-10-10: it kept
      // its old box, and grew back over the windows that had given way).
      let own: { base: Rect; set: Rect; size?: Size };
      if (win.mini?.parked === true) own = kept ?? { base: normalizeRect(from_, whole), set: from_ };
      else {
        own = win.mask !== null || win.mini !== null ? pictured(from_, kept ?? null, this.#minSize(win), win.mask !== null) : roomed(from_, kept ?? null);
        if (still) {
          win.rect = own.set;
          win.target = null;
        } else win.target = own.set;
        win.coasting = false;
      }
      // The box it lets go of the desk to (a filled window's), and the one a minimized window grows back to, kept
      // the same way (2026-10-10: scaled with the room, they came back from their least width scaled up).
      const restore = win.restore === null ? null : roomed(win.restore, kept?.restore ?? null);
      if (restore !== null) win.restore = restore.set;
      const mini = win.mini === null ? null : roomed(win.mini.restore, kept?.mini ?? null);
      if (mini !== null && win.mini !== null) win.mini.restore = mini.set;
      if (to.reserve === 0 && to.band === 0) this.#unreserved.delete(win.tabId);
      else this.#unreserved.set(win.tabId, { base: own.base, set: own.set, ...(own.size === undefined ? {} : { size: own.size }), restore, mini });
    }
  }

  /**
   * A cover that is a window of the shell's — the Bar's answer, floating —
   * or no longer one: the desk's windows stack with it. A window brought up
   * (#raise) comes in front of it, its page live again where the cover would
   * have made it a still; raiseCover puts it back in front of them all. No
   * longer stacked, it is over every window again, as a cover is.
   */
  stackCover(key: string, on: boolean): void {
    if (on === this.#stacked.has(key)) return;
    if (on) this.#stacked.set(key, new Set());
    else this.#stacked.delete(key);
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  /** A stacked cover back in front of every window: the person reached for it. */
  raiseCover(key: string): void {
    const front = this.#stacked.get(key);
    if (front === undefined || front.size === 0) return;
    front.clear();
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  /** The stack with the stacked covers among the windows, each under those brought in front of it (stackCover). */
  #withStacked(order: readonly string[], covers: ReadonlyMap<string, Rect>): string[] {
    let stack = [...order];
    for (const [key, front] of this.#stacked) {
      if (!covers.has(key)) continue;
      const id = `\u0000cover:${key}`;
      stack = [...stack.filter((other) => !front.has(other)), id, ...stack.filter((other) => front.has(other))];
    }
    return stack;
  }

  /**
   * The rail's floating player (docs/desk.md, "Now playing"), in the desk's
   * coordinates, or null, and whether its picture is live there. Its picture
   * is a page of main's over the desk's windows, so a cover over it is clear
   * only once it has come down — which it does while the view's
   * `floatCovered` says a cover lies over it.
   */
  setFloat(rect: Rect | null, live = false): void {
    const before = this.#float;
    if (rect === null) {
      if (before === null) return;
      this.#float = null;
    } else {
      if (before !== null && before.live === live && sameRect(before.rect, rect, 0.5)) return;
      this.#float = { rect: { ...rect }, live };
    }
    this.#render();
    this.#kick();
  }

  /**
   * A tab's icon in the dock is under the pointer, or no longer: while one
   * is, ⇧⌫ closes its tab wherever the keyboard is — main takes the key
   * (DeskState.dockHover), and the dock closes the tab it is told of.
   */
  setDockHover(hovered: boolean): void {
    if (hovered === this.#dockHover) return;
    this.#dockHover = hovered;
    this.#render();
    this.#kick();
  }

  /**
   * The smart layout just moved the windows, or its moment to take that
   * back is over: while it lasts, ⌃Z puts the layout back wherever the
   * keyboard is — main takes the key (DeskState.undoKey), and the desk's
   * arranger is told of it (smart-arrange.ts).
   */
  setUndoKey(armed: boolean): void {
    if (armed === this.#undoKey) return;
    this.#undoKey = armed;
    this.#render();
    this.#kick();
  }

  // ── Masks ──────────────────────────────────────────────────────────────

  /**
   * Choose part of a window's page to keep: the page freezes (its still),
   * and a drag over it picks the region (applyMask). Only a live web page
   * can be masked — the shell draws its own pages, and a sleeping one has
   * nothing to show. Again, or Escape, and it is called off (cancelMask).
   */
  startMask(tabId: string): void {
    const win = this.#wins.get(tabId);
    if (win === undefined || win.mask !== null || win.flight !== null || this.#phase !== "open" || !this.#host.hasLivePage(tabId)) return;
    if (this.#gesture !== null) this.#cancelGesture();
    this.#raise(tabId);
    this.#selecting = tabId;
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  cancelMask(): void {
    if (this.#selecting === null) return;
    this.#selecting = null;
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  /**
   * The region chosen, in the page's box (its px, from its top-left): the
   * window becomes that region, where it is, at its own size — the rest of
   * the window fades from around it — and main shows the region alone from
   * then on, the page laying out at the box it had.
   */
  applyMask(tabId: string, region: Rect): void {
    const win = this.#wins.get(tabId);
    if (this.#selecting !== tabId || win === undefined || win.mask !== null) return;
    const insets = this.#insets(win);
    // Its page zoomed (pageZoom), it is laid out larger than the window shows it: the mask is of the page's own px,
    // and the region kept at the scale it was chosen at, so neither the page nor what is kept of it changes.
    const zoom = this.#zoomedPage(win, performance.now())?.zoom ?? 1;
    const pageW = Math.round((win.rect.w - insets.left - insets.right) / zoom);
    const pageH = Math.round((win.rect.h - insets.top - insets.bottom) / zoom);
    if (pageW < MIN_DESK_MASK || pageH < MIN_DESK_MASK) {
      this.cancelMask();
      return;
    }
    this.#selecting = null;
    const x = Math.round(clamp(region.x / zoom, 0, pageW - MIN_DESK_MASK));
    const y = Math.round(clamp(region.y / zoom, 0, pageH - MIN_DESK_MASK));
    const width = Math.round(clamp(region.w / zoom, MIN_DESK_MASK, pageW - x));
    const height = Math.round(clamp(region.h / zoom, MIN_DESK_MASK, pageH - y));
    this.#maskWindow(win, { x, y, width, height, pageWidth: pageW, pageHeight: pageH }, null, zoom);
    // In use as it was: its page takes the keyboard once it is live again.
    this.#pendingFocus = tabId;
    this.#render();
    this.#kick();
    // (A part of a page is no browser's tab.)
    this.#toWindows();
    this.#host.brokeAway?.(tabId);
  }

  /**
   * The window becomes its mask's region, where the region lies on its page
   * now, at the scale the page is shown at (its own, unless it was zoomed:
   * `scale`) — the rest of the window fades from around it — and then,
   * given `then`, goes there (a mask put back, to where it was left).
   */
  #maskWindow(win: Win, mask: DeskMask, then: Rect | null, scale = 1): void {
    const insets = this.#insets(win);
    const from = { ...win.rect };
    const pageX = win.rect.x + insets.left;
    const pageY = win.rect.y + insets.top;
    win.mask = mask;
    win.rect = {
      x: pageX + mask.x * scale - MASK_INSETS.left,
      y: pageY + mask.y * scale - MASK_INSETS.top,
      w: mask.width * scale + MASK_INSETS.left + MASK_INSETS.right,
      h: mask.height * scale + MASK_INSETS.top + MASK_INSETS.bottom,
    };
    win.target = then !== null && !sameRect(then, win.rect, 1) ? { ...then } : null;
    win.restore = null;
    win.coasting = false;
    win.delay = 0;
    win.written = "";
    this.#maskFade = { tabId: win.tabId, from, until: performance.now() + MASK_FADE_MS, framed: true };
    this.#dirtyView = true;
    this.#save();
  }

  /** The whole page back: the window grows back around its region, at its own scale, the region staying where it is. */
  unmask(tabId: string): void {
    const win = this.#wins.get(tabId);
    if (win === undefined || win.mask === null || win.flight !== null || this.#phase !== "open") return;
    if (this.#gesture?.tabId === tabId) this.#cancelGesture();
    if (this.#editing === tabId) this.#editing = null;
    const target = this.#unmaskedRect(win);
    const mask = win.mask;
    const insets = WINDOW_INSETS;
    const from = {
      x: win.rect.x + MASK_INSETS.left,
      y: win.rect.y + MASK_INSETS.top,
      w: Math.max(1, win.rect.w - MASK_INSETS.left - MASK_INSETS.right),
      h: Math.max(1, win.rect.h - MASK_INSETS.top - MASK_INSETS.bottom),
    };
    win.unmasking = {
      mask,
      from,
      scale: from.w / Math.max(1, mask.width),
      to: { x: target.x + insets.left, y: target.y + insets.top, w: mask.pageWidth, h: mask.pageHeight },
    };
    win.target = target;
    win.mask = null;
    win.coasting = false;
    win.delay = 0;
    this.#raise(tabId);
    this.#pendingFocus = tabId;
    this.#dirtyView = true;
    this.#save();
    this.#render();
    this.#kick();
  }

  /**
   * Edit a masked window's region: the window is drawn, its whole page
   * shown around the region at the region's scale (the rest dimmed), and
   * the region's edges and corners can be dragged, or the region moved
   * (DeskWindow's MaskEditor). Main shows the whole page meanwhile — the
   * same override, aimed at all of the page's box — so a still of it can
   * be taken. Done (commitMaskEdit) or called off (cancelMaskEdit).
   */
  editMask(tabId: string): void {
    const win = this.#wins.get(tabId);
    if (win === undefined || win.mask === null || win.flight !== null || this.#phase !== "open" || !this.#host.hasLivePage(tabId)) return;
    if (this.#gesture !== null) this.#cancelGesture();
    this.#raise(tabId);
    this.#editing = tabId;
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  cancelMaskEdit(): void {
    const tabId = this.#editing;
    if (tabId === null) return;
    this.#editing = null;
    this.#pendingFocus = tabId;
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  /**
   * The edited region, in the page's box: the window becomes it, where it
   * lies on the page shown, at the same scale — the rest of the page fading
   * from around it, as when it was first masked.
   */
  commitMaskEdit(tabId: string, region: Rect): void {
    const win = this.#wins.get(tabId);
    if (this.#editing !== tabId || win === undefined || win.mask === null) return;
    const mask = win.mask;
    const page = this.#editPage(win);
    const scale = page.w / mask.pageWidth;
    this.#editing = null;
    const x = Math.round(clamp(region.x, 0, mask.pageWidth - MIN_DESK_MASK));
    const y = Math.round(clamp(region.y, 0, mask.pageHeight - MIN_DESK_MASK));
    const next: DeskMask = {
      x,
      y,
      width: Math.round(clamp(region.w, MIN_DESK_MASK, mask.pageWidth - x)),
      height: Math.round(clamp(region.h, MIN_DESK_MASK, mask.pageHeight - y)),
      pageWidth: mask.pageWidth,
      pageHeight: mask.pageHeight,
    };
    if (deskMaskKey(next) !== deskMaskKey(mask)) {
      win.mask = next;
      win.rect = {
        x: page.x + next.x * scale - MASK_INSETS.left,
        y: page.y + next.y * scale - MASK_INSETS.top,
        w: next.width * scale + MASK_INSETS.left + MASK_INSETS.right,
        h: next.height * scale + MASK_INSETS.top + MASK_INSETS.bottom,
      };
      // Where the region lies may be off the desk: the window keeps its size, and comes back onto it.
      const reach = this.#reach();
      const onDesk = {
        ...win.rect,
        x: clamp(win.rect.x, reach.x, Math.max(reach.x, reach.x + reach.w - win.rect.w)),
        y: clamp(win.rect.y, reach.y, Math.max(reach.y, reach.y + reach.h - win.rect.h)),
      };
      win.target = sameRect(onDesk, win.rect, 0.5) ? null : onDesk;
      win.restore = null;
      win.coasting = false;
      win.delay = 0;
      win.written = "";
      this.#maskFade = { tabId, from: page, until: performance.now() + MASK_FADE_MS, framed: false };
      this.#save();
    }
    this.#pendingFocus = tabId;
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  /** Editing a mask: where the whole page is shown, in the stage — around the region, where it is, at its scale. */
  #editPage(win: Win): Rect {
    const mask = win.mask!;
    const scale = Math.max(0.01, (win.rect.w - MASK_INSETS.left - MASK_INSETS.right) / mask.width);
    return {
      x: win.rect.x + MASK_INSETS.left - mask.x * scale,
      y: win.rect.y + MASK_INSETS.top - mask.y * scale,
      w: mask.pageWidth * scale,
      h: mask.pageHeight * scale,
    };
  }

  /** The mask editor's bar: above the page shown, centred on what of it is on the desk — or inside its top, with no room above. */
  #editBar(page: Rect): Rect {
    const reach = this.#reach();
    const left = Math.max(page.x, reach.x);
    const right = Math.min(page.x + page.w, reach.x + reach.w);
    const x = clamp((left + right) / 2 - MASK_EDIT_BAR.w / 2, reach.x + MASK_EDIT_BAR_GAP, reach.x + reach.w - MASK_EDIT_BAR.w - MASK_EDIT_BAR_GAP);
    const above = page.y - MASK_EDIT_BAR_GAP - MASK_EDIT_BAR.h;
    const y = above >= reach.y + MASK_EDIT_BAR_GAP ? above : Math.max(page.y, reach.y) + MASK_EDIT_BAR_GAP;
    return { x, y, ...MASK_EDIT_BAR };
  }

  /** The stage moved or changed size: re-read it, and keep the arrangement in proportion. */
  measure(): void {
    const stage = this.#stage;
    if (stage === null) return;
    const box = stage.getBoundingClientRect();
    const before = this.#usable();
    const resized = this.#stageBox.width > 0 && (box.width !== this.#stageBox.width || box.height !== this.#stageBox.height);
    this.#stageBox = { left: box.left, top: box.top, width: box.width, height: box.height };
    this.#stageFor = { width: window.innerWidth, height: window.innerHeight };
    this.#corner = cornerRadiusOf(stage);
    this.#writeWell();
    this.#measureSide();
    // (In any phase since 2026-10-09: the desk starts cold as the browser comes up, and the sidebar may settle its width
    // after — whole, a rail — while windows are already out.)
    if (resized) {
      const after = this.#usable();
      const reach = this.#reach();
      for (const win of this.#wins.values()) {
        // (One flying off the desk goes where it goes.)
        if (this.#gesture?.tabId === win.tabId || win.flight === "away") continue;
        // (Coming in at its place — a matched entrance, only posed — it stands at its box: rescaled below as one at rest.)
        if (win.flight === "in" && !(win.target === null && win.pose !== null)) {
          // Coming out — a passing, a tab out of its row — it lands in the desk as it is now: ⌘S or a window resize
          // during the flight would have it land at its box in the old stage, past the new one's edge (2026-10-09;
          // until then a window in flight kept its target). Where it is on its way is the spring's.
          const target = win.target;
          const parked = win.mini?.parked === true ? this.#parked.indexOf(win.tabId) : -1;
          if (target !== null && parked >= 0) win.target = this.#shelfRect(parked, this.#parked.length, this.#raised === win.tabId);
          else if (target !== null && (win.mask !== null || win.mini !== null)) {
            // (A picture, or a minimized window, keeps its size, as one at rest does.)
            const moved = denormalizeRect(normalizeRect(target, before), after);
            win.target = clampRect({ ...target, x: moved.x, y: moved.y }, reach, this.#minSize(win));
          } else if (target !== null) win.target = clampRect(rescaleRect(target, before, after), reach);
          const wasRestore = win.restore;
          const wasMini = win.mini?.restore ?? null;
          if (win.mini !== null && win.mini.parked !== true) win.mini.restore = clampRect(denormalizeRect(normalizeRect(win.mini.restore, before), after), reach);
          if (win.restore !== null) win.restore = clampRect(rescaleRect(win.restore, before, after), reach);
          // (Room kept while the desk resized: the boxes the room gave it are now these — 2026-10-10, as for one at rest.)
          const kept = this.#unreserved.get(win.tabId);
          if (kept !== undefined) {
            if (target !== null && win.target !== null && sameRect(target, kept.set)) kept.set = win.target;
            if (kept.restore !== null && wasRestore !== null && win.restore !== null && sameRect(wasRestore, kept.restore.set)) kept.restore.set = win.restore;
            if (kept.mini !== null && wasMini !== null && win.mini !== null && sameRect(wasMini, kept.mini.set)) kept.mini.set = win.mini.restore;
          }
          continue;
        }
        // (A parked window is the shelf's to place.)
        if (win.mini?.parked === true) continue;
        if (win.mask !== null || win.mini !== null) {
          // A picture — or a minimized window — keeps its size; only where it is follows the desk.
          const kept = this.#unreserved.get(win.tabId);
          const was = win.rect;
          const moved = denormalizeRect(normalizeRect(win.rect, before), after);
          win.rect = clampRect({ ...win.rect, x: moved.x, y: moved.y }, reach, this.#minSize(win));
          if (kept !== undefined && sameRect(was, kept.set)) kept.set = win.rect;
          if (win.mini !== null) {
            const wasRestore = win.mini.restore;
            win.mini.restore = clampRect(denormalizeRect(normalizeRect(win.mini.restore, before), after), reach);
            if (kept !== undefined && kept.mini !== null && sameRect(wasRestore, kept.mini.set)) kept.mini.set = win.mini.restore;
          }
          continue;
        }
        // (Windows a gutter apart stay a gutter apart: a split stays one.)
        const was = win.target ?? win.rect;
        const wasRestore = win.restore;
        // Its page laid out as it was until the desk holds still (Win.hold): a sidebar's slide, a window being resized.
        this.#holdPage(win, "stage");
        win.rect = clampRect(rescaleRect(win.rect, before, after), reach);
        if (win.target !== null) win.target = clampRect(rescaleRect(win.target, before, after), reach);
        if (win.restore !== null) win.restore = clampRect(rescaleRect(win.restore, before, after), reach);
        // (Room kept while the desk resized: the box the room gave it is now this one; its own box, fractions, holds.)
        const kept = this.#unreserved.get(win.tabId);
        if (kept !== undefined && sameRect(was, kept.set)) kept.set = win.target ?? win.rect;
        if (kept !== undefined && kept.restore !== null && wasRestore !== null && win.restore !== null && sameRect(wasRestore, kept.restore.set)) kept.restore.set = win.restore;
      }
      this.#layShelf();
      if (this.#holdFor.stage) {
        this.#stageHeldUntil = performance.now() + STAGE_HOLD_MS;
        window.clearTimeout(this.#stageHoldTimer);
        this.#stageHoldTimer = window.setTimeout(() => this.#kick(), STAGE_HOLD_MS + 4);
      }
    }
    this.#render();
  }

  /** The sidebar's column beside the desk, in the stage (left of it). */
  #measureSide(): void {
    const client = this.#host.sidebar();
    const { left, top } = this.#stageBox;
    this.#side = client === null || client.w < 1 ? null : { x: client.x - left, y: client.y - top, w: client.w, h: client.h };
  }

  /** Anything the host knows changed — a tab woke, the overlay rose, a variant was switched. */
  refresh(): void {
    this.#render();
    this.#kick();
  }

  /**
   * Shift went down or up — the snap key. Held while a window is in hand,
   * the desk is in snap mode: the tile under the pointer lights, and a
   * release lands the window in it. A window in hand re-aims at once,
   * without waiting for the pointer to move.
   */
  setShift(held: boolean): void {
    if (held === this.#shift) return;
    this.#shift = held;
    const gesture = this.#gesture;
    if (gesture === null || gesture.kind === "resize") return;
    const win = this.#wins.get(gesture.tabId);
    if (win === undefined) return;
    this.#placeCarried(win, gesture);
    this.#render();
    this.#kick();
  }

  destroy(): void {
    this.#destroyed = true;
    const gesture = this.#gesture;
    this.#gesture = null;
    gesture?.end?.();
    if (this.#raf !== 0) cancelAnimationFrame(this.#raf);
    window.clearInterval(this.#thumbTimer);
    window.clearInterval(this.#coveredTimer);
    window.clearTimeout(this.#retryTimer);
    window.clearTimeout(this.#lowerTimer);
    nativeApi()?.setDesk(null);
    this.#listeners.clear();
    this.#renderedListeners.clear();
    this.#handover = null;
    this.#riders.clear();
  }

  // ── Starting, and passing ──────────────────────────────────────────────

  /**
   * The desk comes up COLD (since 2026-10-09: the shell's boot, a reload, a
   * Profile switch — docs/spaces.md §2): there is no pane under it to lift
   * off, so every saved window is placed where it was left at once —
   * masked ones masked, minimized ones parked or out as they were — with
   * the window of the tab in use (`entryTabId`) on top, and nothing flies
   * out of the sidebar. A group never on a desk comes up as that tab alone
   * (filling the desk when it is the group's one tab: #laidOut); one with no
   * tabs, as nothing — the empty desk. The desk is open at once: a stage
   * that changes size from here on rescales the windows (measure).
   *
   * (Until 2026-10-09 the desk opened over the pane surface: the tab in
   * view lifted off as the whole surface, held until its still could stand
   * in, a masked one landing whole and masked again once painted, and the
   * others flew out of their rows a beat apart.)
   */
  start(
    saved: readonly SavedDeskWindow[],
    entryTabId: string | null,
    groupTabIds: readonly string[],
    shellIds: readonly string[] | null = null,
    groupId: string | null = null,
    /** How much room was kept for the chat's place when the desk was saved (SavedDesk.reserve): its boxes are read against that much. */
    reserve = 0,
    /** The space shows its tabs one at a time (#tabbed): the tab in use comes up alone, filling the desk. */
    tabbed = false,
  ): void {
    this.#shellIds = shellIds;
    this.#groupId = groupId;
    this.#started = true;
    this.#tabbed = tabbed;
    // The window in use goes on top.
    const { windows, entry } = this.#laidOut(saved, groupTabIds, entryTabId, this.#shellIds, false, reserve, tabbed);
    this.#parked = windows.filter((window) => window.mini?.parked === true).map((window) => window.tabId);
    for (const window of windows) {
      const win = this.#newWin(window.tabId, window.rect);
      // It comes back masked — main shows only the region from the first report, and its stills are of it — or
      // minimized: small, zoomed out, and parked where it was, or out on the desk.
      win.mask = window.mask;
      win.mini = window.mini;
      this.#keepOwn(win, window, reserve);
      this.#wins.set(window.tabId, win);
      this.#order.push(window.tabId);
    }
    // Saved with other room kept for the chat's place than is kept now (none, or another width — the chat closed or
    // resized since): each saved window's box as the room now leaves it (2026-10-10: read against the room kept now, a
    // desk saved with none came back squeezed twice over).
    if (reserve !== this.#reserve) this.#reroom(windows.filter((window) => window.fresh !== true).map((window) => this.#wins.get(window.tabId)!), { reserve, band: this.#band }, { reserve: this.#reserve, band: this.#band }, true);
    this.#stackShelf();
    this.#focused = entry;
    this.#phase = "open";
    this.#groupTabIds = groupTabIds;
    this.#thumbTimer = window.setInterval(() => this.#requestThumbs(this.#groupTabIds.filter((tabId) => !this.#wins.has(tabId))), THUMB_REFRESH_MS);
    this.#coveredTimer = window.setInterval(() => this.#refreshCovered(), COVERED_REFRESH_MS);
    this.#emit();
    this.#render();
    // After the first render has told main of the masks: a masked page's picture is then of its region.
    this.#requestThumbs(groupTabIds);
    this.#kick();
  }

  /**
   * The desk passes to another of the Space's groups, in place. The group
   * left is saved as it was left (the host still saves under its id), and
   * its windows go as the Settings' Switching spaces says: dismissed where
   * they stand, together once every one has a still to go as (#dismiss), or
   * — "tile", as every switch did until 2026-10-14 — each flying into its
   * icon in the dock once its still is up (#departFor). The other group's
   * windows come to where they were last left — or, never on a desk, its tab
   * used last comes out alone, in the middle — with the exit's own entrance
   * once it sets out ("matched": #comingIn, #cueEntrances), or out of the
   * icon chosen (chooseGroup); and that tab is chosen, and takes the keyboard.
   */
  switchGroup(next: {
    /** The group the desk passes from: its windows go into its icon. */
    from: string;
    groupId: string;
    tabIds: readonly string[];
    /** Its documents (setShellWindows), or null while they are not known. */
    shellIds?: readonly string[] | null;
    saved: readonly SavedDeskWindow[];
    /** How much room was kept for the chat's place when `saved` was (SavedDesk.reserve). */
    reserve?: number;
    entry: string | null;
    /**
     * The person chose `entry`, the tab, not the space (a row of another
     * space, the tab switcher, the palette: DeskSurface, revealFor): its
     * window comes out whole — minimized, it grows back — and takes the
     * keyboard, as a row chosen in the space it is in does (add → expand).
     * Absent or false, a space chosen (its header, a cold start's): the
     * entry too comes back as it was left (#laidOut).
     */
    reveal?: boolean;
    /** It shows its tabs one at a time (#tabbed): its tab in use comes alone, filling the desk. */
    tabbed?: boolean;
  }): void {
    this.#cancelGesture();
    this.#dropPreview();
    this.#selecting = null;
    this.#editing = null;
    // (Saved as the space left had it — not at all, one of tabs — before the desk is the next one's: in the room it
    // had, should the Bar have asked for the next space's already — #handover.)
    const left = this.#handover;
    this.#handover = null;
    if (left === null) this.#save();
    else {
      const next_ = { reserve: this.#reserve, band: this.#band };
      this.#reserve = left.reserve;
      this.#band = left.band;
      this.#save();
      this.#reserve = next_.reserve;
      this.#band = next_.band;
    }
    this.#tabbed = next.tabbed === true;
    this.#pendingSpread = null;
    const now = performance.now();
    const { exit, arrival } = this.#host.spaceSwitch();
    const live = this.#host.liveArrival?.() === true;
    for (const tabId of this.#order) {
      const win = this.#wins.get(tabId)!;
      if (win.flight === "away" || this.#departing.has(tabId)) continue;
      win.coasting = false;
      this.#departing.set(tabId, { groupId: next.from, since: now, exit });
    }
    // (The windows of a switch before this one still waiting to come in are on their way out now.)
    this.#awaitingCue = null;
    const entrance = !live && isPosedExit(exit) && arrival === "matched" ? entranceMotion(exit, reducedMotion()) : null;
    if (this.#pendingFocus !== null && this.#departing.has(this.#pendingFocus)) this.#pendingFocus = null;
    // The shelf is the next group's: this one's parked windows wait where they are to fly home.
    this.#parked = [];
    this.#raised = null;
    this.#miniHover = null;
    this.#groupTabIds = next.tabIds;
    this.#shellIds = next.shellIds ?? null;
    this.#groupId = next.groupId;
    // Out of the group's row in the sidebar, where it stands now.
    const from = this.#groupRect(next.groupId) ?? this.#sideMiddle();
    // The window in use on top. (A window of this group may still be on its
    // way home, the desk passed from it a moment ago: it is taken back where
    // it was left, not made anew.)
    const reserve = next.reserve ?? 0;
    const { windows, entry } = this.#laidOut(next.saved, next.tabIds, next.entry, this.#shellIds, next.reveal === true, reserve, this.#tabbed);
    const coming: Win[] = [];
    windows.forEach((window, index) => {
      const homing = this.#wins.get(window.tabId);
      if (homing !== undefined) {
        this.#takeBack(homing, window.rect);
        homing.mini = window.mini;
        this.#keepOwn(homing, window, reserve);
        if (window.mini?.parked === true) this.#parked.push(window.tabId);
        return;
      }
      // (Live: at its place from the first frame, its page shown at once — no still to come in as.)
      const win = live ? this.#newWin(window.tabId, window.rect) : entrance === null ? this.#flyingIn(window.tabId, window.rect, from) : this.#comingIn(window.tabId, window.rect, entrance);
      win.mask = window.mask;
      win.mini = window.mini;
      this.#keepOwn(win, window, reserve);
      if (window.mini?.parked === true) this.#parked.push(window.tabId);
      if (entrance === null && !live) win.delay = this.#beat(index, windows.length, 0.03, 0.035);
      this.#wins.set(window.tabId, win);
      this.#order.push(window.tabId);
      coming.push(win);
    });
    // What goes and comes with the windows (the chat's card): out with this space's as they are dismissed, in with
    // the chosen one's as they are cued — before those are (#awaitEntrance cues at once with nothing to follow).
    const following = [...this.#departing.values()].some((departing) => isPosedExit(departing.exit));
    this.#cueRiders(now, { from: next.from, to: next.groupId, exit: isPosedExit(exit) ? exitMotion(exit, reducedMotion()) : null, entrance, following });
    if (entrance !== null && coming.length > 0) this.#awaitEntrance(coming, entry, entrance, now);
    // (Saved with other room kept for the chat's place than is kept now: where each lands is where the room now leaves
    // it. One coming in at its place stands there from its first frame — until 2026-11-19 it came in at the box the
    // old room gave it and glided to this one as it arrived; one flying in, or turned round, is on its way there.)
    if (reserve !== this.#reserve) {
      const roomed = windows.filter((window) => window.fresh !== true).map((window) => this.#wins.get(window.tabId)!);
      const landing = (win: Win): boolean => entrance !== null && coming.includes(win);
      const room: [DeskRoom, DeskRoom] = [{ reserve, band: this.#band }, { reserve: this.#reserve, band: this.#band }];
      this.#reroom(roomed.filter(landing), room[0], room[1], true);
      this.#reroom(roomed.filter((win) => !landing(win)), room[0], room[1], false);
    }
    // (The room changed under the passing, the shelf is laid out in it: #handover.)
    if (left !== null && (left.reserve !== this.#reserve || left.band !== this.#band)) {
      this.#layShelf();
      if (this.#reserve === 0 && this.#band === 0) for (const tabId of [...this.#unreserved.keys()]) if (!windows.some((window) => window.tabId === tabId)) this.#unreserved.delete(tabId);
    }
    this.#stackShelf();
    // Nothing is flying into its icon now: it is the desk's group again, with no icon in the dock.
    this.#folding.delete(next.groupId);
    this.#focused = entry;
    // (Parked, it is in use but no page to type into, as when the one window out is minimized: the keyboard stays the shell's.)
    this.#pendingFocus = windows.some((window) => window.tabId === entry && window.mini?.parked === true) ? null : entry;
    this.#phase = "entering";
    if (entry !== null) this.#host.select(entry);
    this.#dirtyView = true;
    this.#render();
    // After the render has told main of the masks (as start does).
    this.#requestThumbs(next.tabIds.filter((tabId) => this.#wins.has(tabId)));
    // A window whose still never comes flies all the same once the wait is up.
    this.#renderIn(SWITCH_STILL_WAIT_MS + 20);
    this.#kick();
  }

  /**
   * The desk's own changed under its windows, without passing: the tab in
   * use stayed, and its space changed under it — a loose tab's space is its
   * new group's now (the tab put in a group), or a page's space let go of
   * its entry. The windows of the desk's tabs stay where they are; any
   * other goes home into its row.
   *
   * One of the desk's tabs whose window was on its way into a row — its
   * tab moved out a moment ago, or its space passed from — turns round, to
   * where it left, under the window in use (#turnBack). Until 2026-10-09 it
   * flew on into the row and was gone, its tab the desk's all the same.
   */
  regroup(tabIds: readonly string[], shellIds: readonly string[] | null, groupId: string | null = this.#groupId, tabbed: boolean = this.#tabbed): void {
    // (The windows stay: the room the Bar asked for as the space changed is theirs to give way to — #handover.)
    this.#settleHandover();
    this.#dropPreview();
    this.#groupTabIds = tabIds;
    this.#shellIds = shellIds;
    this.#groupId = groupId;
    this.#tabbed = tabbed;
    let turned = false;
    for (const id of [...this.#order]) {
      const win = this.#wins.get(id)!;
      if (this.#isMember(id)) {
        if (this.#turnBack(win)) turned = true;
        continue;
      }
      if (win.flight === "away" || this.#departing.has(id)) continue;
      if (this.#gesture?.tabId === id) this.#cancelGesture();
      this.#sendAway(win, true);
    }
    // (#takeBack puts a window it turns round on top: the window in use goes back over it.)
    const focused = this.#focused;
    if (turned && focused !== null && this.#wins.has(focused)) {
      this.#order = [...this.#order.filter((id) => id !== focused), focused];
      this.#stackShelf();
      this.#dirtyView = true;
    }
    // A space of tabs taken on in place (a Home tab put in one: Tidy's, a drop): its tab in use alone, filling the desk.
    if (tabbed) this.#gather(focused);
    this.#save();
    this.#emit();
    this.#render();
    this.#kick();
  }

  /** The desk's space shows its tabs one at a time (#tabbed; docs/space-tabs.md), as far as the engine knows. */
  tabbed(): boolean {
    return this.#tabbed;
  }

  /**
   * The desk's space made one of tabs, or of windows (docs/space-tabs.md: main's TabGroupInfo.windows, the snapshot
   * saying so; DeskSurface). Of tabs: its arrangement is kept as it stands (saved, for Windows to bring back), its
   * other windows go home into their rows, and the tab in use — the window in use, else `entry` — fills the desk, out
   * of its row if it was not out. Of windows, `spread` given (the person asked: the space's Tabs/Windows control, its
   * menu): its windows come out as it last had them as windows, or — never laid out so — the tab in use and the tabs
   * used most lately beside it (`recent`, most lately first), tiled; with one tab, its window lets go of the desk. With
   * no `spread` (the desk's own doing, #toWindows, the snapshot catching up), nothing moves.
   */
  setTabbed(
    tabbed: boolean,
    options: { entry?: string | null; spread?: { saved: readonly SavedDeskWindow[]; reserve: number; recent: readonly string[] } } = {},
  ): void {
    if (tabbed === this.#tabbed || this.#destroyed) return;
    this.#dropPreview();
    this.#pendingSpread = null;
    if (tabbed) {
      // (Saved while it is still one of windows: its arrangement waits for Windows.)
      this.#save();
      this.#tabbed = true;
      const focused = this.#focused !== null && this.#groupTabIds.includes(this.#focused) && this.isStaying(this.#focused) ? this.#focused : null;
      this.#gather(focused ?? options.entry ?? null);
    } else {
      this.#tabbed = false;
      // (Still passing to it: once the desk is open — its windows have somewhere to come out beside.)
      if (options.spread !== undefined && this.#phase === "open") this.#spread(options.spread);
      else if (options.spread !== undefined) this.#pendingSpread = options.spread;
    }
    this.#dirtyView = true;
    this.#emit();
    this.#render();
    this.#kick();
  }

  /**
   * A Glance taken in (receiveGlance) waits for this tab still: its window is to be where the preview landed (add).
   */
  awaitsLanding(tabId: string): boolean {
    return this.#incoming?.tabId === tabId && performance.now() - this.#incoming.at < GLANCE_LANDING_MS;
  }

  /**
   * The window is out on the desk and STAYING there: not on its way into its
   * row or another space's (`flight` "away"), nor waiting for its still to
   * go (#departing). A window on its way out is a passing's to turn round
   * (switchGroup's #laidOut → #takeBack), never one to keep in place: the
   * desk takes on a space in place (regroup) only for a tab in use whose
   * window is staying (DeskSurface, 2026-10-09).
   */
  isStaying(id: string): boolean {
    const win = this.#wins.get(id);
    return win !== undefined && win.flight !== "away" && !this.#departing.has(id);
  }

  /**
   * A window of the desk's own space on its way into a row (regroup) turns
   * back: one still waiting for its still stays where it is (back on the
   * shelf, if it was parked there: a passing took the shelf from it), and
   * one flying turns round to the box it left (#departFor's `passedFrom`).
   * Not one going home into its own row, or closing: that was the person's.
   * True if it turned.
   */
  #turnBack(win: Win): boolean {
    if (this.#departing.has(win.tabId)) {
      this.#departing.delete(win.tabId);
      // (Still waiting to come in, it comes now.)
      this.#unpose(win);
      if (win.mini?.parked === true && !this.#parked.includes(win.tabId)) {
        this.#parked.push(win.tabId);
        this.#layShelf();
      }
      return true;
    }
    const passed = win.passedFrom;
    if (win.flight !== "away" || win.homeward || win.closing || passed === null) return false;
    // (Its arrival, which #takeBack calls off, was to count it home: the row bounces as the last of the rest lands.)
    const left = (this.#folding.get(passed.groupId) ?? 1) - 1;
    if (left > 0) this.#folding.set(passed.groupId, left);
    else this.#folding.delete(passed.groupId);
    this.#takeBack(win, clampRect(passed.rect, this.#reach(), this.#minSize(win)));
    win.written = "";
    this.#dirtyView = true;
    return true;
  }

  /** A window on its way into its group's icon, that group come back to the desk: it turns round, to where it was left, on top. */
  #takeBack(win: Win, rect: Rect): void {
    this.#departing.delete(win.tabId);
    win.passedFrom = null;
    // (Gone as a row or a tile over the column, it comes back a window.)
    this.#undock(win);
    // Dismissed where it stood, or still waiting to come in: back from the pose it has.
    this.#unpose(win);
    if (win.flight === "away") {
      win.flight = "in";
      win.onArrive = null;
      win.lift = { scale: 1, tilt: 0 };
    }
    win.target = rect;
    win.delay = 0;
    win.coasting = false;
    this.#order = [...this.#order.filter((tabId) => tabId !== win.tabId), win.tabId];
  }

  /**
   * A group's windows as they come out onto the desk (start, switchGroup):
   * each where it was left, in the desk as it is now, and the
   * tab the desk comes up on — out too, alone in the middle (filling the
   * desk when it is the desk's one tab) or in the room left beside the
   * others — on top. Past the desk's limit, the bottom ones stay in the dock.
   *
   * The entry's own window comes back as it was left too: minimized, it
   * stays minimized — parked in the shelf, or out on the desk — still the
   * tab in use. Only a choice grows it back (its row: add with focus →
   * expand). Until 2026-10-09 the entry was always laid out at its own
   * size: minimizing the one window out, whose tab main keeps in use, and
   * reloading brought it back expanded; a space left with a parked window
   * on top (passedEntry) came back with it expanded. `reveal` (a tab
   * chosen: switchGroup) brings the entry's window out whole all the same:
   * at the box it grows back to, out of the shelf.
   */
  #laidOut(
    saved: readonly SavedDeskWindow[],
    tabIds: readonly string[],
    entryTabId: string | null,
    shellIds: readonly string[] | null = this.#shellIds,
    reveal = false,
    reserve = 0,
    /** A space of tabs (#tabbed): its entry alone, filling the desk — the arrangement saved for it as windows waits. */
    tabbed = false,
  ): { windows: LaidOut[]; entry: string | null } {
    const member = (id: string): boolean => (isTabWindow(id) ? tabIds.includes(id) : shellIds === null || shellIds.includes(id));
    const kept = saved.filter((window) => member(window.tabId));
    // The desk comes up on a tab: the one in use, or the window left on top.
    const entry = entryTabId !== null && tabIds.includes(entryTabId) ? entryTabId : (kept.filter((window) => isTabWindow(window.tabId)).at(-1)?.tabId ?? null);
    if (tabbed) return { windows: entry === null ? [] : [{ tabId: entry, rect: { ...this.#usable() }, mask: null, mini: null, fresh: true }], entry };
    const parkedIds = kept.filter((window) => window.mini?.parked === true && window.mask === undefined && !(reveal && window.tabId === entry)).map((window) => window.tabId);
    // (Each saved box is of the desk short of the room kept when it was saved; the room kept now is given after — start, switchGroup.)
    const usable = this.#usableWith(reserve);
    const reach = this.#usableWith(reserve);
    const windows: LaidOut[] = kept.map((window) => {
      const own = window.own === undefined ? {} : { own: window.own };
      if (window.mask !== undefined) return { tabId: window.tabId, rect: this.#maskedRectFrom(window.rect, window.mask, reserve), mask: window.mask, mini: null, ...own };
      const rect = clampRect(denormalizeRect(window.rect, usable), reach);
      if (window.mini === undefined) return { tabId: window.tabId, rect, mask: null, mini: null, ...own };
      const restore = clampRect(denormalizeRect(window.mini.restore, usable), reach);
      if (reveal && window.tabId === entry) return { tabId: window.tabId, rect: restore, mask: null, mini: null, ...(window.mini.own === undefined ? {} : { own: window.mini.own }) };
      const parked = parkedIds.indexOf(window.tabId);
      const miniOwn = window.mini.own === undefined ? {} : { miniOwn: window.mini.own };
      return parked >= 0
        ? { tabId: window.tabId, rect: this.#shelfRect(parked, parkedIds.length, false), mask: null, mini: { restore, parked: true }, ...own, ...miniOwn }
        : { tabId: window.tabId, rect: { ...rect, w: MINI_SIZE.w, h: MINI_SIZE.h }, mask: null, mini: { restore, parked: false }, ...own, ...miniOwn };
    });
    if (entry !== null && !windows.some((window) => window.tabId === entry)) {
      // (A window with no saved box: laid out on the desk as it is now, the room kept now already clear of it.)
      const now = this.#usable();
      const out = windows.filter((window) => window.mini?.parked !== true).map((window) => rescaleRect(window.rect, usable, now));
      const rect = out.length === 0 ? (tabIds.length === 1 ? { ...now } : centeredRect(now)) : freeSpot(out, { w: now.w * 0.6, h: now.h * 0.76 }, now);
      windows.push({ tabId: entry, rect, mask: null, mini: null, fresh: true });
    }
    windows.sort((a, b) => Number(a.tabId === entry) - Number(b.tabId === entry));
    windows.splice(0, Math.max(0, windows.length - MAX_DESK_WINDOWS));
    return { windows, entry };
  }

  /**
   * A space's desk drawn small, for its tile's card on the rail
   * (RailSpaceCard): the desk in use as it stands, or another space's as it
   * would come out were the desk to pass to it now (#laidOut, as
   * switchGroup lays it out) — the stage's size, and the windows out on it
   * bottom to top, each with the latest picture of its page (null: none
   * yet). Minimized windows are left out: they are not on the desk.
   */
  sketchSpace(space: { groupId: string; tabIds: readonly string[]; saved: readonly SavedDeskWindow[]; reserve: number; entry: string | null; tabbed?: boolean }): DeskSketch {
    const still = (tabId: string): string | null => (this.#wins.get(tabId)?.still ?? this.#thumbs.get(tabId) ?? null)?.src ?? null;
    const size = { width: this.#stageBox.width, height: this.#stageBox.height };
    if (space.groupId === this.#groupId) {
      const windows = this.#order.flatMap((tabId): DeskSketchWindow[] => {
        const win = this.#wins.get(tabId);
        if (win === undefined || win.mini !== null || win.flight === "away" || this.#departing.has(tabId)) return [];
        return [{ tabId, rect: { ...(win.target ?? win.rect) }, still: still(tabId), focused: tabId === this.#focused }];
      });
      return { ...size, windows };
    }
    const { windows, entry } = this.#laidOut(space.saved, space.tabIds, space.entry, null, false, space.reserve, space.tabbed === true);
    return {
      ...size,
      windows: windows.filter((window) => window.mini === null).map((window) => ({ tabId: window.tabId, rect: window.rect, still: still(window.tabId), focused: window.tabId === entry })),
    };
  }

  /**
   * A saved window's boxes with no room kept for the chat's place (`own`),
   * remembered while the room is kept (#unreserved) as if the room had been
   * kept here, so the room gone gives them back exactly after a relaunch or
   * a passing too (2026-10-10). Saved without them, its own box is read off
   * where it stands, as setReserve reads one.
   */
  #keepOwn(win: Win, saved: { own?: Rect; miniOwn?: Rect }, reserve: number): void {
    if (reserve === 0 || (saved.own === undefined && saved.miniOwn === undefined)) return;
    const usable = this.#usableWith(reserve);
    const whole = this.#usableWith(0, 0);
    const from = win.target ?? win.rect;
    const base =
      saved.own ??
      normalizeRect(win.mask !== null || win.mini !== null ? { ...from, ...denormalizeRect(normalizeRect(from, usable), whole), w: from.w, h: from.h } : rescaleRect(from, usable, whole), whole);
    const mini = saved.miniOwn !== undefined && win.mini !== null ? { base: saved.miniOwn, set: win.mini.restore } : null;
    // (A picture's size with no room kept, in pixels: its own box's width as the desk is now, and — a mask — the height
    // its region's shape gives that width, as #maskedRectFrom reads one; on a desk of another shape, the height scaled
    // on its own would stretch the picture, 2026-10-10. A minimized window is its own size.)
    const size =
      saved.own !== undefined && win.mask !== null
        ? this.#maskSize(Math.max(MIN_DESK_MASK, saved.own.w * whole.w), win.mask)
        : saved.own !== undefined && win.mini !== null
          ? { w: from.w, h: from.h }
          : undefined;
    this.#unreserved.set(win.tabId, { base, set: from, ...(size === undefined ? {} : { size }), restore: null, mini });
  }

  /**
   * A window of the group the desk passed from, once it has its still (or has waited long enough): into its group's icon
   * — or, let go on an item of the column (#dropOnDock), into that item, the box it was taken from the one it turns back to.
   */
  #departFor(win: Win, departing: { groupId: string; into?: Rect; from?: Rect; bounce?: HTMLElement | null }): void {
    const groupId = departing.groupId;
    // (Minimized, it goes as a window, and would come back as one: at the size it grows back to.)
    win.passedFrom = { rect: { ...(departing.from ?? (win.mini !== null ? win.mini.restore : (win.target ?? win.rect))) }, groupId };
    this.#sendAway(win, false, departing.into ?? this.#groupRect(groupId) ?? this.#sideMiddle());
    this.#folding.set(groupId, (this.#folding.get(groupId) ?? 0) + 1);
    const arrive = win.onArrive;
    win.onArrive = () => {
      arrive?.();
      const left = (this.#folding.get(groupId) ?? 1) - 1;
      if (left > 0) {
        this.#folding.set(groupId, left);
        return;
      }
      this.#folding.delete(groupId);
      this.#bounce(departing.bounce ?? this.#host.homeOf("group", groupId) ?? undefined);
    };
    this.#dirtyView = true;
  }

  /**
   * The windows of a group the desk has passed from, every one with its
   * still (or the wait up): dismissed where they stand, together, a beat
   * apart in the exit's order (lib/desk/space-switch.ts) — their boxes kept,
   * only their stills posed — and gone once their poses end. The chosen
   * space's windows waiting to come in at their places are cued.
   */
  #dismiss(groupId: string, exit: PosedExit, tabIds: readonly string[], now: number): void {
    const motion = exitMotion(exit, reducedMotion());
    const going = this.#order.filter((tabId) => tabIds.includes(tabId)).map((tabId) => this.#wins.get(tabId)!);
    for (const tabId of tabIds) this.#departing.delete(tabId);
    const order = staggerOrder(
      // (Bottom to top: the one on top was the window in use.)
      going.map((win, index) => ({ id: win.tabId, rect: win.rect, inUse: index === going.length - 1 })),
      motion.order,
      { w: this.#stageBox.width, h: this.#stageBox.height },
    );
    order.forEach((tabId, index) => {
      const win = this.#wins.get(tabId)!;
      // (Minimized, it comes back as a window: at the size it grows back to.)
      win.passedFrom = { rect: { ...(win.mini !== null ? win.mini.restore : (win.target ?? win.rect)) }, groupId };
      // Lifted, or still on its way in, what is on screen is what goes: its scale folded into its box.
      if (win.scale !== 1) {
        const scale = win.scale;
        win.rect = { x: win.rect.x + win.origin.x * (1 - scale), y: win.rect.y + win.origin.y * (1 - scale), w: win.rect.w * scale, h: win.rect.h * scale };
        win.origin = { x: win.rect.w / 2, y: 16 };
      }
      win.scale = 1;
      win.scaleV = 0;
      win.tilt = 0;
      win.tiltV = 0;
      win.lift = { scale: 1, tilt: 0 };
      // Minimized, it goes as it is; the shelf closes up behind it.
      if (win.mini !== null) {
        this.#unpark(win);
        win.mini = null;
      }
      win.miniMotion = null;
      win.flight = "away";
      win.homeward = false;
      win.coasting = false;
      win.target = null;
      win.tween = null;
      win.delay = 0;
      win.vel = { ...ZERO_RECT };
      // From the pose it has, should it be one still coming in.
      win.pose = { motion, start: now, delay: index * motion.stagger, from: win.posed };
      win.posed = poseAt(motion, 0, win.posed);
      win.written = "";
      if (win.still !== null) this.#thumbs.set(win.tabId, win.still);
      if (this.#editing === win.tabId) this.#editing = null;
      if (this.#focused === win.tabId) this.#focused = null;
      win.onArrive = () => {
        this.#remove(win.tabId);
        this.#save();
        this.#emit();
      };
    });
    this.#cueEntrances(now);
    this.#ridersFollow(groupId, now);
    this.#dirtyView = true;
  }

  /**
   * A window going that a window come in live and at rest lies wholly over (switch-live-arrival: a page filling the
   * desk over the page it replaces, or the home page drawn over it): nothing of it is seen, so it does not wait for a
   * still to go as — its page comes down in the very layout that shows the one arriving.
   */
  #coveredByArrival(win: Win): boolean {
    if (this.#host.liveArrival?.() !== true) return false;
    const at = this.#order.indexOf(win.tabId);
    return this.#order.some((id, index) => {
      if (index <= at || this.#departing.has(id)) return false;
      const over = this.#wins.get(id);
      if (over === undefined || over.flight !== null || over.posed !== null || over.mini !== null || over.mask !== null) return false;
      const a = over.rect;
      const b = win.rect;
      return a.x <= b.x + 0.5 && a.y <= b.y + 0.5 && a.x + a.w >= b.x + b.w - 0.5 && a.y + a.h >= b.y + b.h - 0.5;
    });
  }

  /** A window of the space the desk passes to, coming in at its place ("matched"): drawn, posed as its entrance sets out, until its cue. */
  #comingIn(tabId: string, rect: Rect, motion: SwitchMotion): Win {
    const win = this.#newWin(tabId, rect);
    win.flight = "in";
    win.pose = { motion, start: null, delay: 0, from: null };
    win.posed = poseAt(motion, 0);
    return win;
  }

  /**
   * The chosen space's windows coming in at their places, in the entrance's
   * order: once the exit before them sets out (#dismiss), and its handoff
   * after — or at once, with nothing on its way out to follow.
   */
  #awaitEntrance(coming: readonly Win[], entry: string | null, motion: SwitchMotion, now: number): void {
    const tabIds = staggerOrder(
      coming.map((win) => ({ id: win.tabId, rect: win.rect, inUse: win.tabId === entry })),
      motion.order,
      { w: this.#stageBox.width, h: this.#stageBox.height },
    );
    this.#awaitingCue = { tabIds, handoff: motion.handoff };
    const following = [...this.#departing.values()].some((departing) => isPosedExit(departing.exit));
    if (!following) {
      this.#awaitingCue.handoff = 0;
      this.#cueEntrances(now);
    }
  }

  #cueEntrances(now: number): void {
    const cue = this.#awaitingCue;
    if (cue === null) return;
    this.#awaitingCue = null;
    cue.tabIds.forEach((tabId, index) => {
      const pose = this.#wins.get(tabId)?.pose;
      if (pose === undefined || pose === null || pose.start !== null) return;
      pose.start = now;
      pose.delay = cue.handoff + index * pose.motion.stagger;
    });
    this.#kick();
  }

  /** A window posed (going, or waiting to come in) turned back to the desk: from the pose it has, back to rest. */
  #unpose(win: Win): void {
    if (win.pose === null && win.posed === null) return;
    win.pose = { motion: returnMotion(win.pose?.motion.anchor ?? "own"), start: performance.now(), delay: 0, from: win.posed ?? REST_POSE };
    win.written = "";
  }

  // ── A space of tabs (docs/space-tabs.md) ───────────────────────────────

  /** The tab's window is out and staying on the desk, and no other window is. */
  #alone(tabId: string): boolean {
    return this.isStaying(tabId) && this.#order.every((id) => id === tabId || !this.isStaying(id));
  }

  /** Some window other than this one is out and staying on the desk. */
  #othersOut(tabId: string): boolean {
    return this.#order.some((id) => id !== tabId && this.isStaying(id));
  }

  /**
   * A space of tabs (#tabbed) is one of windows from now on: the person took its page off the whole desk (#brokeAway,
   * a mask), or brought a second window out beside it (a row let go on the desk, a document, a Glance as a tile, the
   * agent's windows). Nothing on the desk moves for it — the windows are where the person put them — and the host
   * tells main (DeskHost.windowed), whose snapshot then agrees (setTabbed, which does nothing then).
   */
  #toWindows(): void {
    if (!this.#tabbed) return;
    this.#tabbed = false;
    this.#dirtyView = true;
    if (this.#groupId !== null) this.#host.windowed?.(this.#groupId);
  }

  /**
   * In a space of tabs, another tab takes the desk (a row chosen, ⌘T, the tab switcher, a tab closed and the next in
   * use): the window there goes as a passing sends a space's windows — Settings → General's Switching spaces:
   * dismissed where it stands, or into its row — and the chosen tab's comes in filling the desk as the chosen space's
   * would ("matched": at its place; else out of its row). So going from tab to tab in a space is going from Home tab
   * to Home tab, and nothing about the space changes (no passing: its Bar, its Stack, its chat stay). The chosen tab's
   * window on its way out a moment ago turns round; one minimized or out at another size grows to fill the desk.
   * `landed`: a Glance taken in filling the desk, its window where the preview landed — the page there goes home into
   * its row, as in Home.
   */
  #swapTo(tabId: string, options: { focus: boolean; landed?: Rect }): void {
    this.#dropPreview();
    if (this.#selecting !== null && this.#selecting !== tabId) this.#selecting = null;
    if (this.#editing !== null && this.#editing !== tabId) this.#editing = null;
    const now = performance.now();
    const { exit, arrival } = this.#host.spaceSwitch();
    const live = this.#host.liveArrival?.() === true;
    const posed = isPosedExit(exit) && options.landed === undefined;
    for (const id of [...this.#order]) {
      if (id === tabId || !this.isStaying(id)) continue;
      const win = this.#wins.get(id)!;
      if (this.#gesture?.tabId === id) this.#cancelGesture();
      win.coasting = false;
      // (Gone home as a passing's windows go: dismissed together once each has a still, or into its own row.)
      if (posed) this.#departing.set(id, { groupId: this.#groupId ?? "", since: now, exit });
      else this.#sendAway(win, false);
    }
    // (A tab chosen a moment ago, still waiting to come in, is on its way out now.)
    this.#awaitingCue = null;
    const usable = this.#usable();
    const existing = this.#wins.get(tabId);
    if (existing !== undefined && existing.closing) return;
    if (existing !== undefined) {
      if (!this.isStaying(tabId)) this.#takeBack(existing, { ...usable });
      this.#fillWin(existing, usable);
      this.#order = [...this.#order.filter((id) => id !== tabId), tabId];
    } else {
      this.#makeRoom();
      const entrance = !live && options.landed === undefined && isPosedExit(exit) && arrival === "matched" ? entranceMotion(exit, reducedMotion()) : null;
      const win =
        options.landed !== undefined
          ? this.#newWin(tabId, options.landed)
          : live
            ? this.#newWin(tabId, { ...usable })
            : entrance === null
              ? this.#flyingIn(tabId, { ...usable })
              : this.#comingIn(tabId, { ...usable }, entrance);
      this.#wins.set(tabId, win);
      this.#order.push(tabId);
      if (entrance !== null) this.#awaitEntrance([win], tabId, entrance, now);
    }
    this.#stackShelf();
    this.#focused = tabId;
    this.#pendingFocus = options.focus ? tabId : null;
    this.#host.select(tabId);
    this.#dirtyView = true;
    this.#emit();
    this.#render();
    this.#requestThumbs([tabId]);
    // A window whose still never comes goes all the same once the wait is up.
    this.#renderIn(SWITCH_STILL_WAIT_MS + 20);
    this.#kick();
  }

  /**
   * A space of tabs' desk (#tabbed), made so where it stands (setTabbed, regroup): every window but the tab in use's
   * goes home into its row — gathered, not passed from — and that one fills the desk, whole (grown back from
   * minimized, its mask let go of), or comes out of its row filling it. With no tab in use, nothing stays out.
   */
  #gather(entry: string | null): void {
    const usable = this.#usable();
    const keep = entry !== null && isTabWindow(entry) && this.#groupTabIds.includes(entry) ? entry : null;
    for (const id of [...this.#order]) {
      if (id === keep || !this.isStaying(id)) continue;
      if (this.#gesture?.tabId === id) this.#cancelGesture();
      this.#sendAway(this.#wins.get(id)!, false);
    }
    if (keep === null) {
      this.#dirtyView = true;
      return;
    }
    const win = this.#wins.get(keep);
    if (win !== undefined && win.closing) return;
    if (win === undefined) {
      this.#wins.set(keep, this.#flyingIn(keep, { ...usable }));
      this.#order.push(keep);
    } else {
      if (!this.isStaying(keep)) this.#takeBack(win, { ...usable });
      this.#fillWin(win, usable);
      this.#order = [...this.#order.filter((id) => id !== keep), keep];
    }
    this.#stackShelf();
    this.#focused = keep;
    this.#pendingFocus = keep;
    this.#dirtyView = true;
  }

  /**
   * A window made to fill the desk as a space of tabs' page does: out of the shelf and whole if it was minimized, its
   * mask let go of (a part of a page is no tab), headed for the whole desk — its box kept to let go of it to (⤢), as
   * toggleMaximize keeps it.
   */
  #fillWin(win: Win, usable: Rect): void {
    if (this.#gesture?.tabId === win.tabId) this.#cancelGesture();
    if (win.mini !== null) this.#unminimize(win);
    const masked = win.mask !== null;
    if (masked) {
      win.mask = null;
      win.unmasking = null;
      win.written = "";
    }
    const current = win.target ?? win.rect;
    if (!sameRect(current, usable, 2)) {
      win.restore = masked ? null : { ...current };
      win.target = { ...usable };
    }
    win.coasting = false;
    win.delay = 0;
    this.#dirtyView = true;
  }

  /**
   * A space of tabs made one of windows by the person (setTabbed with `spread`): the arrangement it last had as
   * windows comes back — each window still its own where it was left, the window in use among them, flying out of
   * their rows a beat apart, as a passing brings a space's windows — or, with none to bring back, the tab in use and
   * the tabs used most lately beside it (SPREAD_WINDOWS at most) come out tiled, the window in use in the main place;
   * a space of one tab's window lets go of the desk, to the box it had before it filled it, or the middle.
   */
  #spread(spread: { saved: readonly SavedDeskWindow[]; reserve: number; recent: readonly string[] }): void {
    const usable = this.#usable();
    const entry = this.#focused !== null && this.isStaying(this.#focused) ? this.#focused : null;
    const { windows } = this.#laidOut(spread.saved, this.#groupTabIds, entry, this.#shellIds, true, spread.reserve);
    // (Any window of its own saved — the window in use's alone, too — is an arrangement to bring back; only the entry
    // #laidOut lays out afresh, saved nowhere, is none.)
    if (windows.some((window) => window.fresh !== true)) {
      const placed: Win[] = [];
      windows.forEach((window, index) => {
        const out = this.#wins.get(window.tabId);
        if (out !== undefined) {
          if (out.closing) return;
          if (!this.isStaying(window.tabId)) this.#takeBack(out, window.rect);
          // As it was left: masked again — the page's region, then to its box — or minimized, or at its own size.
          if (window.mini !== null) {
            this.#setMinimized(out, window.mini);
            out.target = { ...window.rect };
          } else if (out.mini !== null) this.#unminimize(out);
          if (window.mask !== null && out.mask === null) this.#maskWindow(out, window.mask, window.rect);
          else if (window.mini === null) out.target = { ...window.rect };
          out.restore = null;
          out.coasting = false;
          out.delay = 0;
          if (!window.fresh) placed.push(out);
          return;
        }
        const win = this.#flyingIn(window.tabId, window.rect);
        win.mask = window.mask;
        win.mini = window.mini;
        this.#keepOwn(win, window, spread.reserve);
        if (window.mini?.parked === true) this.#parked.push(window.tabId);
        win.delay = this.#beat(index, windows.length, 0.03, 0.035);
        this.#wins.set(window.tabId, win);
        this.#order.push(window.tabId);
        if (!window.fresh) placed.push(win);
      });
      // (Saved with other room kept for the chat's place than is kept now: where each lands is where the room now leaves it.)
      if (spread.reserve !== this.#reserve) this.#reroom(placed, { reserve: spread.reserve, band: this.#band }, { reserve: this.#reserve, band: this.#band }, false);
      if (entry !== null) this.#order = [...this.#order.filter((id) => id !== entry), entry];
      this.#stackShelf();
      this.#layShelf();
    } else if (entry !== null) {
      const recent = spread.recent.filter((id) => id !== entry && this.#groupTabIds.includes(id) && !this.isStaying(id));
      const beside = recent.slice(0, SPREAD_WINDOWS - 1);
      if (beside.length === 0) {
        // One tab: its window lets go of the desk.
        const win = this.#wins.get(entry)!;
        if (sameRect(win.target ?? win.rect, usable, 2)) {
          win.target = win.restore !== null && !sameRect(win.restore, usable, 2) ? clampRect(win.restore, this.#reach()) : centeredRect(usable);
          win.restore = null;
          win.coasting = false;
        }
      } else {
        for (const tabId of beside) this.#addQuiet(tabId);
        this.#layOut("tile");
      }
    }
    this.#save();
  }

  // ── What the rest of the browser did ───────────────────────────────────

  /** The tabs of the group now: a window whose tab left it (closed, moved out) goes. */
  syncTabs(groupTabIds: readonly string[]): void {
    this.#groupTabIds = groupTabIds;
    let changed = false;
    const gone: Array<{ id: string; rect: Rect; how: "closed" }> = [];
    for (const [tabId, win] of [...this.#wins]) {
      // (A window of a group the desk has passed from is on its way into that group's row; a document is setShellWindows'.)
      if (groupTabIds.includes(tabId) || !isTabWindow(tabId) || this.#departing.has(tabId) || win.flight === "away") continue;
      if (this.#gesture?.tabId === tabId) this.#cancelGesture();
      if (this.#laidOutByDesk(tabId)) gone.push({ id: tabId, rect: { ...(win.target ?? win.rect) }, how: "closed" });
      this.#remove(tabId);
      changed = true;
    }
    if (changed) {
      this.#save();
      this.#emit();
    }
    this.#render();
    if (gone.length > 0) this.#moment({ trigger: "closed", gone });
  }

  /** The browser's active tab changed; if it is on the desk it comes to the top, if not it comes out. */
  activeChanged(tabId: string): void {
    this.#unblur();
    // A space of tabs: the tab chosen takes the desk from the one there (unless it is out there alone already, or its
    // window is in hand — a row pulled out over the page selects its tab: a second window, not a swap, #gestureEnd).
    // (Through add: a Glance taken in filling the desk lands where its preview did.)
    if (this.#tabbed && this.#groupTabIds.includes(tabId) && !this.#alone(tabId) && this.#gesture?.tabId !== tabId) {
      this.add(tabId, { focus: true });
      return;
    }
    if (this.#wins.has(tabId)) {
      // Chosen from outside the desk (the sidebar, a shortcut), not by a raise of the desk's own.
      const chosen = this.#focused !== tabId;
      if (this.#order[this.#order.length - 1] !== tabId && this.#gesture === null) this.#raise(tabId);
      this.#focused = tabId;
      if (chosen && this.#gesture === null) {
        // A window still waiting to take the keyboard (drawn) has lost it to this one.
        if (this.#pendingFocus !== tabId) this.#pendingFocus = null;
      }
      this.#emit();
      this.#render();
      this.#kick();
      return;
    }
    this.add(tabId, { focus: true });
  }

  /** A press on the desk's own surface, between its windows: the window in use is left (#blurred). */
  pressDesk(): void {
    const focused = this.#focused;
    if (focused === null || this.#blurred === focused || this.#gesture !== null || this.#phase !== "open") return;
    this.#blurred = focused;
    // (The keyboard is not to follow a click it had been waiting on.)
    this.#pendingFocus = null;
    this.#dirtyView = true;
    this.#render();
    this.#kick();
  }

  /** A press on a live page (main's word: the shell never hears it): the person is on a window again. */
  pagePressed(): void {
    if (!this.#unblur()) return;
    this.#render();
    this.#kick();
  }

  /** The window in use is the person's again, if the desk had taken it from them. True if it had. */
  #unblur(): boolean {
    if (this.#blurred === null) return false;
    this.#blurred = null;
    this.#dirtyView = true;
    return true;
  }

  /** The window is in use and the person is on it: not left for the desk's own surface (#blurred). */
  #attended(tabId: string): boolean {
    return this.#focused === tabId && this.#blurred !== tabId;
  }

  /** Which window's tab is in use — the top one, unless one was just put away. */
  focusedTabId(): string | null {
    return this.#focused;
  }

  /**
   * The tab's window is out on the desk at its own size and in use: its row
   * pressed is then the address's, as any tab's in use is (TabList). Any
   * other press on a row of the desk's group is its window's (add).
   */
  inUse(tabId: string): boolean {
    const win = this.#wins.get(tabId);
    return win !== undefined && win.mini === null && win.flight === null && this.#focused === tabId;
  }

  windowTabIds(): string[] {
    return [...this.#order];
  }

  // ── A live share's view of the desk (docs/live-share.md §6.4) ──────────

  /** After every render — every frame while anything moves: a live share's report reads liveGeometry then. Keep it cheap. */
  onRendered(listener: () => void): () => void {
    this.#renderedListeners.add(listener);
    return () => this.#renderedListeners.delete(listener);
  }

  /**
   * The desk as it stands this frame: the space its windows are of, the
   * stage's box in the window, and the windows staying on it, bottom to top —
   * each window's frame where it is shown (its drawer may push it down) and
   * its page inside it, as main is told to place the page (#report), in the
   * stage. Not the windows leaving: another space's on their way out, one put
   * away or closing. And what the shell draws over the stage (`covers`: each
   * cover and the rail's floating player, where they are said to be) and
   * whether a passing is under way: asked after the very render that put
   * them there, so they are known before they are painted.
   */
  liveGeometry(): DeskLiveGeometry {
    const { left, top, width, height } = this.#stageBox;
    const windows: DeskLiveWindow[] = [];
    for (const id of this.#order) {
      const win = this.#wins.get(id)!;
      if (win.flight === "away" || win.closing || this.#departing.has(id)) continue;
      const shown = this.#shownRect(win);
      windows.push({
        id,
        frame: wholeRect(shown),
        page: innerRect(intersectRect(this.#pageBox(win), shown)),
        focused: id === this.#focused && this.#blurred !== id,
        minimized: win.mini !== null,
        masked: win.mask !== null,
        transformed: this.#transformed(win),
      });
    }
    const covers = [...this.#covers].map(([key, rect]) => ({ key, rect: { ...rect } }));
    if (this.#float !== null) covers.push({ key: FLOAT_COVER, rect: { ...this.#float.rect } });
    const passing = this.#departing.size > 0 || this.#phase !== "open";
    return { groupId: this.#groupId, stage: wholeRect({ x: left, y: top, w: width, h: height }), windows, covers, passing };
  }

  /**
   * A space's saved arrangement laid out on this desk as it is now, as the
   * desk would bring it out passing to it (#laidOut: its members only, masked
   * ones as pictures, minimized ones parked), the window left on top in use:
   * a live share's report of its space while another is in front.
   */
  savedGeometry(saved: readonly SavedDeskWindow[], tabIds: readonly string[], shellIds: readonly string[] | null, reserve = 0, tabbed = false, entryTabId: string | null = null): DeskLiveWindow[] {
    const { windows, entry } = this.#laidOut(saved, tabIds, entryTabId, shellIds, false, reserve, tabbed);
    return windows.map((window) => {
      const insets = window.mask !== null ? MASK_INSETS : WINDOW_INSETS;
      const page = { x: window.rect.x + insets.left, y: window.rect.y + insets.top, w: window.rect.w - insets.left - insets.right, h: window.rect.h - insets.top - insets.bottom };
      return {
        id: window.tabId,
        frame: wholeRect(window.rect),
        page: wholeRect(page),
        focused: window.tabId === entry,
        minimized: window.mini !== null,
        masked: window.mask !== null,
        transformed: false,
      };
    });
  }

  // ── Commands ───────────────────────────────────────────────────────────

  /** Bring a tab out of the inventory — or, if its window is out, to the top. */
  add(tabId: string, options: { focus?: boolean; rect?: Rect } = {}): void {
    // A space of tabs (#tabbed): the tab takes the desk from the one there, filling it — unless it is put somewhere
    // short of that beside another window (a row let go on the desk: addAt), which makes the space one of windows.
    // (A document is no tab: a window of its own, wherever it comes out — a space of windows, as a file makes a Home tab.)
    if (this.#tabbed) {
      const member = isTabWindow(tabId) && this.#groupTabIds.includes(tabId);
      const fills = options.rect === undefined || sameRect(options.rect, this.#usable(), 2);
      if (!isTabWindow(tabId) || (!fills && this.#othersOut(tabId))) this.#toWindows();
      else if (member && !this.#alone(tabId) && this.#gesture?.tabId !== tabId) {
        const incoming = this.#incoming?.tabId === tabId && performance.now() - this.#incoming.at < GLANCE_LANDING_MS ? this.#incoming : null;
        if (this.#incoming?.tabId === tabId) this.#incoming = null;
        this.#swapTo(tabId, { focus: options.focus !== false, ...(incoming === null || options.rect !== undefined ? {} : { landed: incoming.rect }) });
        return;
      }
    }
    // Chosen from the dock (or the sidebar, a shortcut) while minimized: it grows back, and is in use.
    if (options.focus === true && this.#wins.get(tabId)?.mini != null && this.#wins.get(tabId)!.flight === null) {
      this.expand(tabId);
      return;
    }
    if (this.#wins.has(tabId)) {
      this.#raise(tabId);
      if (options.focus === true) {
        this.#pendingFocus = tabId;
      }
      this.#emit();
      this.#render();
      this.#kick();
      return;
    }
    this.#makeRoom();
    // A Glance taken in (receiveGlance): its window is where the preview landed, its page live there already — no
    // flight out of its row, and no layout moment (the person chose where it goes).
    const incoming = this.#incoming?.tabId === tabId ? this.#incoming : null;
    if (incoming !== null) this.#incoming = null;
    if (incoming !== null && options.rect === undefined && performance.now() - incoming.at < GLANCE_LANDING_MS) {
      this.#wins.set(tabId, this.#newWin(tabId, incoming.rect));
      this.#order.push(tabId);
      this.#focused = tabId;
      if (options.focus !== false) this.#pendingFocus = tabId;
      this.#host.select(tabId);
      this.#save();
      this.#emit();
      this.#render();
      this.#kick();
      return;
    }
    const before = this.layoutView().windows;
    const usable = this.#usable();
    // (The shelf's windows are at the desk's foot, below where windows go.)
    const staying = this.#staying().filter((id) => this.#wins.get(id)!.mini?.parked !== true);
    const rects = staying.map((id) => this.#wins.get(id)!.target ?? this.#wins.get(id)!.rect);
    // A masked window is a picture, and a minimized one small: neither is cut in two for a new one.
    const inUse = this.#focused === null || this.#wins.get(this.#focused)?.mask != null || this.#wins.get(this.#focused)?.mini != null ? -1 : staying.indexOf(this.#focused);
    // Where it goes is read from the desk as it is (placeNewWindow): a tiled
    // desk's hole, or half of the window in use, or a free spot.
    // A desk of one tab (a loose tab's, a page's own, a group of one) is that page: alone, it fills the desk.
    const placed: Placement =
      options.rect !== undefined
        ? { rect: options.rect, split: null, kind: "free" }
        : rects.length === 0 && this.#groupTabIds.length === 1
          ? { rect: { ...usable }, split: null, kind: "first" }
          : placeNewWindow(rects, usable, inUse < 0 ? null : inUse);
    if (placed.split !== null) {
      const giving = this.#wins.get(staying[placed.split.index]!)!;
      giving.target = placed.split.rect;
      giving.restore = null;
      giving.coasting = false;
      giving.delay = 0;
    }
    const target = placed.rect;
    const win = this.#flyingIn(tabId, target);
    this.#wins.set(tabId, win);
    this.#order.push(tabId);
    this.#focused = tabId;
    if (options.focus !== false) this.#pendingFocus = tabId;
    this.#host.select(tabId);
    this.#emit();
    this.#render();
    this.#kick();
    // (A window put where it was asked to be is placed already.)
    if (options.rect === undefined && this.#laidOutByDesk(tabId)) this.#moment({ trigger: "opened", id: tabId, how: placed.kind, before });
  }

  /**
   * A tab's row let go over the desk (chrome/shelf-drag.tsx; a tab that was
   * not the group's has just joined it): its window comes out there, at the
   * size windows come out at, its title bar under the pointer near its
   * leading end — as it would have been carried — flying out of the row.
   */
  addAt(tabId: string, client: Point): void {
    if (this.#phase !== "open") return;
    if (this.#wins.has(tabId)) {
      this.add(tabId, { focus: true });
      return;
    }
    const usable = this.#usable();
    const at = this.#toStage(client);
    const size = windowSize(usable);
    const rect = clampRect({ x: at.x - clamp(at.x - usable.x, 28, size.w / 2), y: at.y, w: size.w, h: size.h }, usable);
    this.add(tabId, { focus: true, rect });
  }

  /**
   * A shell window brought out where something was let go (a file dropped
   * on the desk): centred on the point, at `share` of the desk (no wider
   * than its most), growing out of the point, in use. One already out comes
   * to the top instead.
   */
  openAt(id: string, client: Point, share: { w: number; h: number; maxW: number }): void {
    if (this.#phase !== "open") return;
    // (A document's window — a file let go on the desk — is no tab: a space of tabs is one of windows from now on, as a
    // Home tab given a file is, so the window is kept where it was put, the desk saved as it stands.)
    this.#toWindows();
    if (this.#wins.has(id) && this.#wins.get(id)!.flight !== "away") {
      this.add(id, { focus: true });
      return;
    }
    const usable = this.#usable();
    const at = this.#toStage(client);
    const w = Math.min(usable.w, Math.max(MIN_WINDOW_W, Math.min(share.maxW, usable.w * share.w)));
    const h = Math.min(usable.h, Math.max(MIN_WINDOW_H, usable.h * share.h));
    const rect = clampRect({ x: at.x - w / 2, y: at.y - h / 2, w, h }, usable);
    const returning = this.#wins.get(id);
    if (returning !== undefined) {
      // On its way into the Stack a moment ago: it turns back, to here.
      this.#recall(returning);
      returning.target = rect;
      returning.restore = null;
      returning.coasting = false;
      returning.delay = 0;
      this.#raise(id);
    } else {
      this.#makeRoom();
      this.#wins.set(id, this.#flyingIn(id, rect, { x: at.x - 24, y: at.y - 24, w: 48, h: 48 }));
      this.#order.push(id);
    }
    this.#focused = id;
    this.#pendingFocus = id;
    this.#host.select(id);
    this.#emit();
    this.#render();
    this.#kick();
  }

  /** Into the inventory: the window flies to its thumbnail and is gone. The tab stays open. */
  putAway(tabId: string): void {
    const win = this.#wins.get(tabId);
    if (win === undefined || win.flight === "away") return;
    if (this.#selecting === tabId) this.#selecting = null;
    if (this.#gesture?.tabId === tabId) this.#cancelGesture();
    const gone = this.#laidOutByDesk(tabId) ? { id: tabId, rect: { ...(win.target ?? win.rect) }, how: "collapsed" as const } : null;
    this.#sendAway(win, true);
    this.#emit();
    this.#kick();
    if (gone !== null) this.#moment({ trigger: "closed", gone: [gone] });
  }

  /**
   * Closed from its frame (×): the window draws in a little where it
   * stands and fades, as a window closing does, and once it is gone its tab
   * is closed (Reopen closed tab brings it back). A document's window only
   * closes: the file stays in the Stack (the host's close).
   */
  closeWindow(tabId: string): void {
    const win = this.#wins.get(tabId);
    if (win === undefined || win.flight === "away") return;
    if (this.#selecting === tabId) this.#selecting = null;
    if (this.#gesture?.tabId === tabId) this.#cancelGesture();
    const gone = this.#laidOutByDesk(tabId) ? { id: tabId, rect: { ...(win.target ?? win.rect) }, how: "closed" as const } : null;
    const r = win.rect;
    const inset = (1 - CLOSE_SCALE) / 2;
    this.#sendAway(win, true, { x: r.x + r.w * inset, y: r.y + r.h * inset, w: r.w * CLOSE_SCALE, h: r.h * CLOSE_SCALE });
    win.closing = true;
    const arrive = win.onArrive;
    win.onArrive = () => {
      arrive?.();
      this.#host.close(tabId);
    };
    this.#emit();
    this.#kick();
    if (gone !== null) this.#moment({ trigger: "closed", gone: [gone] });
  }

  /**
   * A tab of the group sent to another group from its row's menu in the
   * sidebar: its window flies into that group's row, as a group's windows go
   * home when the desk passes from it. With no window to fly, the group's
   * row bounces.
   */
  moveTabToGroup(tabId: string, groupId: string): void {
    if (!this.#groupTabIds.includes(tabId)) return;
    const flies = this.#wins.has(tabId);
    this.#moveToGroup(tabId, groupId);
    if (!flies) this.#bounce(this.#host.homeOf("group", groupId) ?? undefined);
    this.#emit();
    this.#render();
    this.#kick();
  }

  toggleMaximize(tabId: string): void {
    const win = this.#wins.get(tabId);
    if (win === undefined || win.flight !== null || this.#phase !== "open" || win.mask !== null) return;
    // Minimized, a double click on its frame expands it.
    if (win.mini !== null) {
      this.expand(tabId);
      return;
    }
    const usable = this.#usable();
    const current = win.target ?? win.rect;
    // (Room kept for the chat's place: its box with no room kept goes between the window and the box it lets go of the
    // desk to, as it is minimized and grows back — 2026-10-10.)
    const kept = this.#unreserved.get(tabId);
    if (sameRect(current, usable, 2)) {
      const restore = win.restore;
      win.target = restore ?? centeredRect(usable);
      win.restore = null;
      if (kept !== undefined) {
        this.#unreserved.set(
          tabId,
          kept.restore !== null && restore !== null && sameRect(restore, kept.restore.set) ? { base: kept.restore.base, set: win.target, restore: null, mini: kept.mini } : { ...kept, restore: null },
        );
      }
    } else {
      win.restore = { ...current };
      win.target = { ...usable };
      // (Filling the desk, with no room kept, it is the whole desk.)
      if (kept !== undefined) this.#unreserved.set(tabId, { base: { x: 0, y: 0, w: 1, h: 1 }, set: win.target, restore: sameRect(current, kept.set) ? { base: kept.base, set: win.restore } : null, mini: kept.mini });
    }
    win.coasting = false;
    this.#raise(tabId);
    this.#pendingFocus = tabId;
    this.#emit();
    this.#kick();
    this.#brokeAway(win);
  }

  /**
   * Minimize: the window shrinks to a minimized window's size, its page
   * zoomed out (DESK_MINI_ZOOM), and parks in the shelf at the desk's foot,
   * after the ones already there, peeking up a quarter of its height. It keeps the
   * box it had, to grow back to (expand). The window in use, it passes the
   * keyboard to the window under it. A masked window is a picture of part
   * of a page and is not minimized.
   */
  minimize(tabId: string): void {
    const win = this.#wins.get(tabId);
    if (win === undefined || win.flight !== null || win.mini !== null || win.mask !== null || this.#phase !== "open") return;
    if (this.#gesture?.tabId === tabId) this.#cancelGesture();
    if (this.#selecting === tabId) this.#selecting = null;
    if (this.#editing === tabId) this.#editing = null;
    win.miniMotion = "in";
    win.coasting = false;
    win.delay = 0;
    win.lift = { scale: 1, tilt: 0 };
    const restore = { ...(win.target ?? win.rect) };
    // Room kept for the chat's place: its box with no room kept goes with the box it grows back to (2026-10-10: it grew
    // back from the box the room left it, scaled up).
    const kept = this.#unreserved.get(tabId);
    if (kept !== undefined && sameRect(restore, kept.set)) this.#unreserved.set(tabId, { ...kept, restore: null, mini: { base: kept.base, set: restore } });
    this.#setMinimized(win, { restore, parked: true });
    win.restore = null;
    if (this.#focused === tabId) {
      const next = this.#topWindow();
      this.#focused = next;
      if (next !== null) {
        this.#pendingFocus = next;
        this.#host.select(next);
      }
    }
    this.#save();
    this.#emit();
    this.#render();
    this.#kick();
  }

  /** Expand a minimized window: it grows back to the box it had, its page at its own size again, on top and in use. */
  expand(tabId: string): void {
    const win = this.#wins.get(tabId);
    if (win === undefined || win.mini === null || win.flight !== null || this.#phase !== "open") return;
    if (this.#gesture?.tabId === tabId) this.#cancelGesture();
    const restore = win.mini.restore;
    this.#unminimize(win);
    win.target = clampRect(restore, this.#reach());
    // (And back: the box it grows back to, with no room kept, is its own box.)
    const kept = this.#unreserved.get(tabId);
    if (kept?.mini != null && sameRect(restore, kept.mini.set)) this.#unreserved.set(tabId, { base: kept.mini.base, set: win.target, restore: null, mini: null });
    win.coasting = false;
    win.delay = 0;
    this.#raise(tabId);
    this.#pendingFocus = tabId;
    this.#save();
    this.#emit();
    this.#render();
    this.#kick();
  }

  /**
   * The pointer came onto a minimized window, or left it — told by the
   * shell's own pointer on its frame (and its drawn page), by main while it
   * is on the window's live page, which the shell never hears, or by main's
   * shelf view while the window is parked over a live page. A parked window
   * rises into full view while the pointer is on it, and goes back down a
   * moment after it has left them all (MINI_LOWER_MS).
   */
  hoverMini(tabId: string, from: "frame" | "page" | "shelf", over: boolean): void {
    const hover = this.#miniHover;
    if (over) {
      if (this.#wins.get(tabId)?.mini == null) return;
      const next = hover !== null && hover.tabId === tabId ? hover : { tabId, frame: false, page: false, shelf: false };
      next[from] = true;
      this.#miniHover = next;
      window.clearTimeout(this.#lowerTimer);
      this.#lowerTimer = 0;
      this.#raiseParked(tabId);
      return;
    }
    if (hover === null || hover.tabId !== tabId) return;
    hover[from] = false;
    if (hover.frame || hover.page || hover.shelf) return;
    window.clearTimeout(this.#lowerTimer);
    this.#lowerTimer = window.setTimeout(() => {
      this.#lowerTimer = 0;
      if (this.#miniHover !== hover || hover.frame || hover.page || hover.shelf) return;
      this.#miniHover = null;
      this.#raiseParked(null);
    }, MINI_LOWER_MS);
  }

  /**
   * The OS's pointer is off the raised parked window (DeskSurface reads it
   * while one is up): whatever said the pointer was on it, it has gone. The
   * shelf view that raised it went from under the pointer as it rose, and
   * never hears the pointer leave; nor does the shell, unless the pointer
   * crossed the window's frame on its way.
   */
  leaveMini(tabId: string): void {
    for (const from of ["frame", "page", "shelf"] as const) this.hoverMini(tabId, from, false);
  }

  /**
   * The pointer on a window as the shell hears it, for its drawer (the
   * Drawer frame): on any of it ("window"), or on its drawer or the strip at
   * its top that brings out a drawer with no room above it ("strip"); or its
   * frame's menu is up ("menu"), which keeps the drawer out.
   */
  hoverWindow(tabId: string, part: "window" | "strip" | "menu", over: boolean): void {
    this.#noteDrawerHover(tabId, { [part]: over });
  }

  /** Main's word on a window's live page (DeskHover): the pointer on it, in its top band, and near its top. */
  hoverPage(tabId: string, over: boolean, top: boolean, near = top): void {
    this.hoverMini(tabId, "page", over);
    this.#noteDrawerHover(tabId, { page: over, top: over && top, near: over && near });
  }

  #noteDrawerHover(tabId: string, change: Partial<DrawerHover>): void {
    // Wanted out until now (at rest, no frame has said so lately): it lingers from here.
    const win = this.#wins.get(tabId);
    if (win !== undefined && this.#drawerWanted(win)) win.drawer.wantedAt = Math.max(win.drawer.wantedAt, performance.now());
    const hover = { ...(this.#drawerHover.get(tabId) ?? NO_HOVER), ...change };
    if (Object.values(hover).some(Boolean)) this.#drawerHover.set(tabId, hover);
    else this.#drawerHover.delete(tabId);
    this.#kick();
  }

  /** Raise this parked window into full view (the others down), or put the raised one back down (null). */
  #raiseParked(tabId: string | null): void {
    const next = tabId !== null && this.#parked.includes(tabId) ? tabId : null;
    // A window in hand is the pointer's business first.
    if (next === this.#raised || (this.#gesture !== null && next !== null)) return;
    this.#raised = next;
    this.#layShelf();
    this.#emit();
    this.#render();
    this.#kick();
  }

  /** Make a window minimized — parked in the shelf, or out on the desk — the shelf laid out afresh. */
  #setMinimized(win: Win, mini: Minimized): void {
    win.mini = { restore: { ...mini.restore }, parked: mini.parked };
    const at = this.#parked.indexOf(win.tabId);
    if (mini.parked && at < 0) this.#parked.push(win.tabId);
    if (!mini.parked && at >= 0) this.#parked.splice(at, 1);
    this.#layShelf();
  }

  /** A minimized window at its own size again (the caller gives it its box): out of the shelf, its page held at that box as it grows there. */
  #unminimize(win: Win): void {
    if (win.mini === null) return;
    this.#unpark(win);
    win.mini = null;
    win.miniMotion = "out";
    this.#dirtyView = true;
  }

  /** Out of the shelf, the ones after it closing up; still minimized, out on the desk. */
  #unpark(win: Win): void {
    const at = this.#parked.indexOf(win.tabId);
    if (win.mini !== null) win.mini.parked = false;
    if (at < 0) return;
    this.#parked.splice(at, 1);
    if (this.#raised === win.tabId) this.#raised = null;
    if (this.#miniHover?.tabId === win.tabId) this.#miniHover = null;
    this.#layShelf();
    this.#dirtyView = true;
  }

  /** A minimized window in hand is over the shelf's band at the desk's foot (where the parked ones peek up, and the gap above them): let go, it parks there. */
  #overShelf(win: Win, point: Point): boolean {
    return win.mini !== null && point.y >= this.#stageBox.height - Math.ceil(MINI_SIZE.h * MINI_PEEK) - DESK_GAP;
  }

  /** Where the shelf's `index`th of `count` parked windows goes: at the desk's foot, from its leading edge, peeking up — or, raised, in full view. */
  #shelfRect(index: number, count: number, raised: boolean): Rect {
    const { width, height } = this.#stageBox;
    const left = SHELF_INSET;
    const { w, h } = MINI_SIZE;
    // Each overlaps the one before by half, closer still when that would run past the desk.
    const room = Math.max(0, width - this.#reserve - left - w - SHELF_INSET);
    const step = count <= 1 ? 0 : Math.min(w * (1 - MINI_OVERLAP), room / (count - 1));
    return { x: left + index * step, y: raised ? height - h - DESK_GAP : height - h * MINI_PEEK, w, h };
  }

  /** The shelf's windows to their places (a parked window in hand goes where the hand takes it), and above the rest, left to right. */
  #layShelf(): void {
    this.#parked = this.#parked.filter((id) => this.#wins.get(id)?.mini?.parked === true);
    this.#parked.forEach((tabId, index) => {
      const win = this.#wins.get(tabId)!;
      if (this.#gesture?.tabId === tabId || win.flight !== null) return;
      const target = this.#shelfRect(index, this.#parked.length, this.#raised === tabId);
      if (sameRect(win.target ?? win.rect, target, 0.5)) return;
      win.target = target;
      win.coasting = false;
      win.delay = 0;
      // Shrinking into the shelf, it rides the Feel's spring; once there, its moves along and up and down are timed.
      if (win.miniMotion !== null) return;
      const ms = reducedMotion() ? 0 : target.y < win.rect.y - 0.5 ? SHELF_RISE_MS : target.y > win.rect.y + 0.5 ? SHELF_LOWER_MS : SHELF_MOVE_MS;
      win.tween = { from: { ...win.rect }, to: target, start: performance.now(), ms };
    });
    this.#stackShelf();
  }

  /** The stack with the shelf on top: its windows left to right, each over the one before it, the raised one over all. */
  #stackShelf(): void {
    const shelf = this.#parked.filter((id) => id !== this.#raised && this.#order.includes(id));
    if (this.#raised !== null && this.#order.includes(this.#raised)) shelf.push(this.#raised);
    const next = [...this.#order.filter((id) => !this.#parked.includes(id)), ...shelf];
    if (next.length === this.#order.length && next.every((id, index) => id === this.#order[index])) return;
    this.#order = next;
    this.#dirtyView = true;
  }

  /** The top window that is not parked in the shelf (and not flying off the desk), or null. */
  #topWindow(): string | null {
    for (let index = this.#order.length - 1; index >= 0; index -= 1) {
      const id = this.#order[index]!;
      const win = this.#wins.get(id)!;
      if (win.flight !== "away" && win.mini?.parked !== true) return id;
    }
    return null;
  }

  /**
   * Every window on the desk tiled, or fanned — the More card's Tile and
   * Cascade, ⌘⌥T and ⌘⌥C: the named layouts of those names (layOut), ⌃Z
   * putting them back for a moment after. (Until 2026-10-13 the tiles went
   * in the dock's order, and nothing put them back.)
   */
  arrange(kind: "tile" | "cascade"): boolean {
    return this.layOut(kind);
  }

  /** The windows an arrangement lays out: the tabs in the dock's order, then the documents out, bottom to top. */
  #arrangeable(groupTabIds: readonly string[]): string[] {
    // Masked windows are pictures: tiling would stretch them, so they stay where they are; minimized ones stay minimized.
    // (Nor one of a space the desk has passed from, waiting for its still to fly home.)
    const arranged = (id: string): boolean =>
      this.#wins.has(id) &&
      this.#wins.get(id)!.flight !== "away" &&
      this.#wins.get(id)!.mask === null &&
      this.#wins.get(id)!.mini === null &&
      !this.#departing.has(id);
    return [...groupTabIds.filter(arranged), ...this.#order.filter((id) => !isTabWindow(id) && arranged(id))];
  }

  /**
   * A Glance over the desk taken in as a window (GlanceOverlay's actions):
   * filling the desk, or as a tile — the hole a tiled desk has left, or
   * half of the window it was opened from, so the desk stays tiled; over
   * windows set down freely, every window tiled, it beside that one. The
   * others set off for their tiles now, as the preview flies to its own.
   * Returns where its page will be, in the stage and in the window (as main
   * will be told: #report), for the flight to land on. The window is made
   * there once its tab joins the group (add); null when there is no taking
   * it in.
   */
  receiveGlance(tabId: string, how: "fill" | "tile", ownerId: string): { stage: Rect; window: Rect } | null {
    if (this.#phase !== "open" || this.#wins.has(tabId)) return null;
    this.#cancelGesture();
    // A tile beside the page of a space of tabs is a second window: a space of windows. (Filling the desk, it is a tab
    // of it taking the desk: add → #swapTo.)
    if (how === "tile") this.#toWindows();
    const usable = this.#usable();
    const rect = how === "fill" ? { ...usable } : this.#tileForGlance(tabId, ownerId, usable);
    this.#incoming = { tabId, rect, at: performance.now() };
    if (how === "tile") {
      this.#emit();
      this.#kick();
    }
    const insets = WINDOW_INSETS;
    const page = { x: rect.x + insets.left, y: rect.y + insets.top, w: rect.w - insets.left - insets.right, h: rect.h - insets.top - insets.bottom };
    const { left, top, height } = this.#stageBox;
    const y = Math.round(top + page.y);
    return {
      stage: page,
      window: {
        x: Math.round(left + page.x),
        y,
        w: Math.max(1, Math.round(page.w)),
        h: Math.max(1, Math.min(Math.round(page.h), Math.round(top + height) - y)),
      },
    };
  }

  /** The tile a Glance's window takes (receiveGlance), the windows giving it room set off for theirs. */
  #tileForGlance(tabId: string, ownerId: string, usable: Rect): Rect {
    // (The shelf's windows are at the desk's foot, below where windows go.)
    const staying = this.#staying().filter((id) => this.#wins.get(id)!.mini?.parked !== true);
    const rects = staying.map((id) => this.#wins.get(id)!.target ?? this.#wins.get(id)!.rect);
    if (rects.length === 0) return { ...usable };
    // A masked window is a picture, and a minimized one small: neither is cut in two for it.
    const owner = this.#wins.get(ownerId);
    const from = owner === undefined || owner.mask !== null || owner.mini !== null ? -1 : staying.indexOf(ownerId);
    const placed = placeNewWindow(rects, usable, from < 0 ? null : from);
    if (placed.kind === "hole" || placed.kind === "split") {
      if (placed.split !== null) {
        const giving = this.#wins.get(staying[placed.split.index]!)!;
        giving.target = placed.split.rect;
        giving.restore = null;
        giving.coasting = false;
        giving.delay = 0;
      }
      return placed.rect;
    }
    const ids = this.#arrangeable(this.#groupTabIds);
    const at = ids.indexOf(ownerId);
    const mine = at < 0 ? ids.length : at + 1;
    ids.splice(mine, 0, tabId);
    const tiles = tileRects(ids.length, usable);
    ids.forEach((id, index) => {
      const win = this.#wins.get(id);
      if (win === undefined) return;
      win.target = tiles[index]!;
      win.restore = null;
      win.coasting = false;
      win.delay = 0;
    });
    return tiles[mine]!;
  }

  // ── The agent's hand (docs/desk-agent.md §2) ──────────────────────────

  /**
   * The Bar's nub, idle (DeskBar): the box it may fill (swelled under the
   * pointer, and drawn out along the foot while the extensions' pills lie in
   * it), in the desk's trailing foot corner, or null. The windows fill
   * the desk under it, whole: with a live page under it (the view's
   * `notchOver`), the nub is drawn over the page by main's notch view, which
   * DeskBar places.
   */
  setNotch(size: { w: number; h: number } | null): void {
    const next = size === null ? null : { w: Math.max(0, Math.round(size.w)), h: Math.max(0, Math.round(size.h)) };
    const before = this.#notch;
    if (next === null ? before === null : before !== null && before.w === next.w && before.h === next.h) return;
    this.#notch = next;
    this.#render();
    this.#kick();
  }

  /**
   * The Bar's nub as it is drawn now, as it swells and settles (DeskBar), or
   * null: it is a hole through the well and through every window under it,
   * in the desk's trailing foot corner, down to the shell's own ground (the
   * surface's, the window's glass), which nothing drawn over them could
   * match — so the nub is that ground, a droplet of it in the corner,
   * whatever the theme. (A live page under the idle nub has main's notch
   * view over it instead; what opens out of it is a cover.) `lane`: drawn
   * out that far along the foot, the extensions' pills lying in it
   * (geometry's nubOutline) — a hole as the nub is, so no window gives way.
   */
  setNotchShape(shape: NotchShape | null, lane = 0): void {
    const before = this.#notchShape;
    const nextLane = shape === null ? 0 : Math.max(0, lane);
    if (
      Math.abs(nextLane - this.#notchLane) < 0.01 &&
      (shape === null ? before === null : before !== null && (["radius", "sink", "fillet"] as const).every((key) => Math.abs(before[key] - shape[key]) < 0.01))
    )
      return;
    this.#notchShape = shape === null ? null : { ...shape };
    this.#notchLane = nextLane;
    this.#writeWell();
    for (const win of this.#wins.values()) this.#write(win);
  }

  /** The well (the stage's ::before) with the nub a hole in it. */
  #writeWell(): void {
    const stage = this.#stage;
    if (stage === null) return;
    const shape = this.#notchShape;
    if (shape === null) {
      if (this.#wellHoled) stage.style.removeProperty("--desk-notch-clip");
      this.#wellHoled = false;
      return;
    }
    this.#wellHoled = true;
    const { width, height } = this.#stageBox;
    stage.style.setProperty("--desk-notch-clip", `path(evenodd, "M -2 -2 H ${(width + 2).toFixed(1)} V ${(height + 2).toFixed(1)} H -2 Z ${nubOutline(shape, width, height, this.#corner, 0, 0, this.#notchLane)}")`);
  }

  /**
   * A window's clip with the nub a hole in it, when the nub is over it: not
   * one carried or flying (it passes over the nub), and only what the window
   * keeps of itself otherwise — its shadow as far as the desk's edges
   * (`reach`), cut off at the desk's foot (`foot`, in the window's own box).
   */
  #notchClip(win: Win, y: number, foot: number, reach: ClipReach, radii: CornerRadii): string | null {
    const shape = this.#notchShape;
    if (shape === null || win.flight !== null) return null;
    const gesture = this.#gesture;
    if (gesture !== null && gesture.tabId === win.tabId && gesture.kind !== "resize") return null;
    const { x, w } = win.rect;
    const { width: stageW, height: stageH } = this.#stageBox;
    const span = nubLaneBox(shape, this.#notchLane);
    const hole = { x: stageW - span.w, y: stageH - span.h, w: span.w, h: span.h };
    if (!rectsOverlap({ x: x - CLIP_MARGIN, y: y - CLIP_MARGIN, w: w + CLIP_MARGIN * 2, h: foot + CLIP_MARGIN }, hole)) return null;
    return `path(evenodd, "${roundedRectPath(-reach.left, -reach.top, w + reach.right, foot, radii)} ${nubOutline(shape, stageW, stageH, this.#corner, -x, -y, this.#notchLane)}")`;
  }

  /**
   * A window's clip (from its corner at x, y; its foot always the desk's)
   * rounded at those of its corners that reach the desk's own, as the desk
   * is rounded there.
   */
  #cornerRadii(x: number, y: number, w: number, reach: ClipReach): CornerRadii {
    const r = this.#corner;
    const top = y - reach.top <= 0.5;
    const left = x - reach.left <= 0.5;
    const right = x + w + reach.right >= this.#stageBox.width - 0.5;
    return { tl: top && left ? r : 0, tr: top && right ? r : 0, br: right ? r : 0, bl: left ? r : 0 };
  }

  /** The tab is one of the group's (a tab the agent just opened may not be yet). */
  hasGroupTab(tabId: string): boolean {
    return this.#groupTabIds.includes(tabId);
  }

  /** A window this desk may show: one of the group's tabs, or one of its documents (known to be one: the agent names only what is there). */
  #isMember(id: string): boolean {
    return isTabWindow(id) ? this.#groupTabIds.includes(id) : this.#shellIds !== null && this.#shellIds.includes(id);
  }

  /** The desk as the agent reads it: every window out, bottom to top, where it is going, as percents of the desk. */
  agentLayout(): DeskAgentLayout {
    const usable = this.#usable();
    const out = this.#staying();
    return {
      windows: out.map((tabId) => {
        const win = this.#wins.get(tabId)!;
        return {
          tabId,
          kind: windowKind(tabId),
          box: percentBox(win.target ?? win.rect, usable),
          focused: tabId === this.#focused,
          masked: win.mask !== null,
          minimized: win.mini !== null,
        };
      }),
      docked: this.#groupTabIds.filter((tabId) => !out.includes(tabId)),
    };
  }

  /**
   * The agent's arrangement, all at once, moving as the person's do: tabs
   * brought out of the dock, windows put away, a tile or cascade, windows
   * placed in zones or boxes. The window in use keeps the keyboard and
   * stays out; a new window comes out under it. An error says what could
   * not be done, and then nothing moved.
   */
  arrangeFor(plan: DeskArrangePlan): string | null {
    if (this.#phase !== "open") return "the desk is not open yet";
    if (this.#gesture !== null) return "the person has a window in hand; try again in a moment";
    const named = [...(plan.place ?? []).map((entry) => entry.tabId), ...(plan.putAway ?? []), ...(plan.bringOut ?? [])];
    const stranger = named.find((id) => !this.#isMember(id));
    if (stranger !== undefined) return isTabWindow(stranger) ? `tab ${stranger} is not on this desk` : `${stranger} is not one of this desk's documents`;
    if (this.#focused !== null && plan.putAway?.includes(this.#focused) === true) return "the window in use stays out: the person is using it";
    if ((plan.place ?? []).some((entry) => entry.zone === undefined && entry.box === undefined)) return "each window placed needs a zone or a box";
    const placed = new Set((plan.place ?? []).map((entry) => entry.tabId));
    if ((plan.putAway ?? []).some((tabId) => placed.has(tabId))) return "a window cannot be placed and put away at once";
    this.#dropPreview();
    for (const tabId of plan.bringOut ?? []) if (!placed.has(tabId)) this.#addQuiet(tabId);
    for (const tabId of plan.putAway ?? []) {
      const win = this.#wins.get(tabId);
      if (win !== undefined && win.flight !== "away") this.#sendAway(win, false);
    }
    // (The agent's turn keeps its own Undo layout: no ⌃Z offered for its tile or cascade.)
    if (plan.layout !== undefined) this.#layOut(plan.layout);
    const usable = this.#usable();
    const reach = this.#reach();
    (plan.place ?? []).forEach((entry, index) => {
      const rect = entry.zone !== undefined ? deskZoneRect(entry.zone, usable) : boxRect(entry.box!, usable);
      const win = this.#wins.get(entry.tabId);
      if (win === undefined) {
        this.#addQuiet(entry.tabId, rect);
        return;
      }
      // Still on its way into the dock (put away a moment ago): it turns back. On its way to be closed, or to another group, it goes on.
      if (win.flight === "away" && !this.#recall(win)) return;
      // Minimized, it grows back into its place.
      if (win.mini !== null) this.#unminimize(win);
      // A masked window is a picture: it keeps its size, in the middle of its place.
      win.target = win.mask !== null ? clampRect({ ...win.rect, x: rect.x + (rect.w - win.rect.w) / 2, y: rect.y + (rect.h - win.rect.h) / 2 }, reach, MASK_MIN) : rect;
      win.restore = null;
      win.coasting = false;
      win.delay = this.#beat(index, (plan.place ?? []).length, 0, 0.035);
    });
    this.#save();
    this.#emit();
    this.#render();
    this.#kick();
    return null;
  }

  /** A tab the agent opened in the group: out onto the desk beside the window in use, without the keyboard. */
  bringOutQuietly(tabId: string): void {
    if (this.#phase !== "open" || !this.#groupTabIds.includes(tabId) || this.#wins.has(tabId)) return;
    this.#addQuiet(tabId);
    this.#emit();
    this.#render();
    this.#kick();
  }

  /** Where every window is going now: what Undo layout puts back. */
  layoutSnapshot(): DeskLayoutSnapshot {
    const laidAs = this.#laidNow();
    return {
      windows: this.#staying().map((tabId) => {
        const win = this.#wins.get(tabId)!;
        const rect = { ...(win.target ?? win.rect) };
        // (Room kept for the chat's place: its boxes with none kept go with it, so put back and the room gone, it is its own box again — 2026-10-10.)
        const kept = this.#unreserved.get(tabId);
        const own = kept !== undefined && sameRect(rect, kept.set) ? { own: kept.base, ...(kept.size === undefined ? {} : { ownSize: kept.size }) } : {};
        const miniOwn = kept?.mini != null && win.mini !== null && sameRect(win.mini.restore, kept.mini.set) ? { miniOwn: kept.mini.base } : {};
        // (Filled, the box it lets go of the desk to: a layout drops it, and ⌃Z gives it back.)
        const restore = win.restore === null ? {} : { restore: { ...win.restore } };
        const restoreOwn = kept?.restore != null && win.restore !== null && sameRect(win.restore, kept.restore.set) ? { restoreOwn: kept.restore.base } : {};
        return { tabId, rect, mini: win.mini === null ? null : { restore: { ...win.mini.restore }, parked: win.mini.parked }, mask: win.mask, ...own, ...miniOwn, ...restore, ...restoreOwn };
      }),
      ...(laidAs === null ? {} : { laidAs }),
      desk: { usable: this.#usable(), reserve: this.#reserve },
    };
  }

  /**
   * Every window back where a snapshot had it: the ones it did not have go
   * into the dock (the window in use excepted), the ones it had come out,
   * and the stack is its order again — the window in use on top. Whether it
   * did: not while the desk is not open, or a window is in hand.
   */
  restoreLayout(snapshot: DeskLayoutSnapshot): boolean {
    if (this.#phase !== "open" || this.#gesture !== null) return false;
    this.#dropPreview();
    const wanted = snapshot.windows.filter((entry) => this.#isMember(entry.tabId));
    const keep = new Set(wanted.map((entry) => entry.tabId));
    for (const tabId of this.#staying()) {
      if (keep.has(tabId) || tabId === this.#focused) continue;
      this.#sendAway(this.#wins.get(tabId)!, false);
    }
    // The desk the boxes are of, and the desk now: another size, or other room kept for the chat's place, they are
    // carried over in proportion (a minimized window's picture keeps its size), and each box's own with no room kept
    // is remembered, so the room gone gives it back exactly.
    const then = snapshot.desk;
    const now = this.#usable();
    const reach = this.#reach();
    const whole = this.#usableWith(0, 0);
    const same = then === undefined || sameRect(then.usable, now);
    // Its box with no room kept: as taken (the snapshot's), else read off the box as if the desk were whole then.
    const ownOf = (rect: Rect, own: Rect | undefined, picture: boolean): Rect | null => {
      if (own !== undefined) return own;
      if (then === undefined) return null;
      const wholeThen = { x: then.usable.x, y: then.usable.y, w: then.usable.w + then.reserve, h: then.usable.h };
      return normalizeRect(picture ? { ...rect, ...denormalizeRect(normalizeRect(rect, then.usable), wholeThen), w: rect.w, h: rect.h } : rescaleRect(rect, then.usable, wholeThen), wholeThen);
    };
    // Carried over from the desk then to the desk now, by its box with no room kept — the room kept now given to that,
    // as setReserve gives it (2026-10-10: the box the room then had left it, squeezed to its least width, was scaled
    // up). A picture — a mask, a minimized window — keeps its size; a mask too big for the desk now is shrunk whole.
    const carried = (rect: Rect, own: Rect | undefined, picture: "mask" | "mini" | null, size: Size | undefined): Rect => {
      if (same) return { ...rect };
      const base = ownOf(rect, own, picture !== null);
      if (base === null) return { ...rect };
      if (picture === null) return clampRect(rescaleRect(denormalizeRect(base, whole), whole, now), reach);
      const moved = denormalizeRect(base, now);
      const placed = { x: moved.x, y: moved.y, w: size?.w ?? rect.w, h: size?.h ?? rect.h };
      return picture === "mask" ? this.#fitMask(placed, reach) : clampRect(placed, reach, MINI_SIZE);
    };
    for (const entry of wanted) {
      const picture = entry.mask != null ? "mask" : entry.mini !== null ? "mini" : null;
      const rect = carried(entry.rect, entry.own, picture, entry.ownSize);
      const mini = entry.mini === null ? null : { restore: carried(entry.mini.restore, entry.miniOwn, null, undefined), parked: entry.mini.parked };
      // A filled window's box to let go of the desk to, as it was (2026-10-13: until then ⌃Z after a layout lost it).
      const restore = entry.restore == null || picture !== null ? null : carried(entry.restore, entry.restoreOwn, null, undefined);
      let win = this.#wins.get(entry.tabId);
      if (win === undefined) {
        this.#addQuiet(entry.tabId, rect);
        win = this.#wins.get(entry.tabId);
        if (win === undefined) continue;
        win.restore = restore;
      } else {
        // Still on its way into the dock (put away a moment ago): it turns back, rather than being lost to it.
        // On its way to be closed, or to another group, it goes on: that was the person's doing.
        if (win.flight === "away" && !this.#recall(win)) continue;
        // Minimized or not, as it was.
        if (mini === null && win.mini !== null) this.#unminimize(win);
        else if (mini !== null) this.#setMinimized(win, mini);
        win.target = rect;
        win.restore = restore;
        win.coasting = false;
        win.delay = 0;
      }
      if (this.#reserve === 0) this.#unreserved.delete(entry.tabId);
      else {
        const base = ownOf(entry.rect, entry.own, picture !== null);
        const miniBase = entry.mini === null ? null : ownOf(entry.mini.restore, entry.miniOwn, false);
        const restoreBase = restore === null || entry.restore == null ? null : ownOf(entry.restore, entry.restoreOwn, false);
        const size = picture === null ? undefined : (entry.ownSize ?? { w: entry.rect.w, h: entry.rect.h });
        if (base !== null)
          this.#unreserved.set(entry.tabId, {
            base,
            set: win.target ?? win.rect,
            ...(size === undefined ? {} : { size }),
            restore: restoreBase === null || restore === null ? null : { base: restoreBase, set: restore },
            mini: miniBase === null || mini === null ? null : { base: miniBase, set: mini.restore },
          });
        else this.#unreserved.delete(entry.tabId);
      }
    }
    // The named layout it was in, as it was laid out: the desk is in it again, resized since or not.
    if (snapshot.laidAs === undefined) this.#laidAs.delete(this.#laidKey());
    else this.#laidAs.set(this.#laidKey(), snapshot.laidAs);
    this.#layShelf();
    const order = wanted.map((entry) => entry.tabId).filter((tabId) => this.#wins.has(tabId));
    const rest = this.#order.filter((tabId) => !order.includes(tabId));
    const stack = [...rest, ...order];
    const focused = this.#focused;
    this.#order = focused !== null && stack.includes(focused) ? [...stack.filter((tabId) => tabId !== focused), focused] : stack;
    this.#save();
    this.#emit();
    this.#render();
    this.#kick();
    return true;
  }

  /**
   * Out of the dock without taking the keyboard or the selection: into
   * `rect`, or where the desk has room (placeNewWindow, as a click in the
   * dock places one), and under the window in use in the stack.
   */
  #addQuiet(tabId: string, rect?: Rect): void {
    if (this.#phase !== "open") return;
    // Out already — unless it is on its way into the dock, when it turns back instead (#recall makes room for it).
    const returning = this.#wins.get(tabId);
    if (returning !== undefined && (returning.flight !== "away" || !returning.homeward)) return;
    if (returning === undefined) this.#makeRoom();
    // A space of tabs: beside another window, or a document's, a space of windows; alone, its tab fills the desk.
    if (this.#tabbed && (this.#othersOut(tabId) || !isTabWindow(tabId))) this.#toWindows();
    let target = this.#tabbed ? { ...this.#usable() } : rect;
    if (target === undefined) {
      const staying = this.#staying().filter((id) => this.#wins.get(id)!.mini?.parked !== true);
      const rects = staying.map((id) => this.#wins.get(id)!.target ?? this.#wins.get(id)!.rect);
      const inUse = this.#focused === null || this.#wins.get(this.#focused)?.mask != null || this.#wins.get(this.#focused)?.mini != null ? -1 : staying.indexOf(this.#focused);
      const placed = placeNewWindow(rects, this.#usable(), inUse < 0 ? null : inUse);
      if (placed.split !== null) {
        const giving = this.#wins.get(staying[placed.split.index]!)!;
        giving.target = placed.split.rect;
        giving.restore = null;
        giving.coasting = false;
        giving.delay = 0;
      }
      target = placed.rect;
    }
    if (returning !== undefined) {
      this.#recall(returning);
      returning.target = target;
      returning.restore = null;
      returning.coasting = false;
      returning.delay = 0;
      return;
    }
    this.#wins.set(tabId, this.#flyingIn(tabId, target));
    const under = this.#focused === null ? -1 : this.#order.indexOf(this.#focused);
    if (under < 0) this.#order.push(tabId);
    else this.#order.splice(under, 0, tabId);
    this.#dirtyView = true;
  }

  // ── Presses and gestures ───────────────────────────────────────────────

  /**
   * A press on a window's frame (`frame`), its title (`title`) or its drawn
   * page (`content`). The window comes to the top at once, as a window does
   * when pressed. If the pointer then travels it becomes a move; if it does
   * not, it was a click — two on the frame in quick succession maximize,
   * and one on the title opens its address to edit (the host's editAddress).
   */
  press(tabId: string, event: PressEvent, kind: "frame" | "title" | "content"): void {
    if (event.button !== 0 || this.#phase !== "open" || !this.#wins.has(tabId) || this.#gesture !== null) return;
    this.#noteShift(event.shiftKey);
    this.#raise(tabId);
    this.#unblur();
    this.#emit();
    this.#render();
    const start = { x: event.clientX, y: event.clientY };
    this.#trackPress(start, {
      onDrag: (point) => this.#beginMove(tabId, start, point),
      onClick: () => {
        // The title, clicked: its address, to edit (the palette takes the keyboard).
        if (kind === "title") {
          this.#lastClick = null;
          this.#host.editAddress(tabId);
          this.#render();
          this.#kick();
          return;
        }
        const now = performance.now();
        if (kind === "frame" && this.#lastClick?.tabId === tabId && now - this.#lastClick.at < DOUBLE_CLICK_MS) {
          this.#lastClick = null;
          this.toggleMaximize(tabId);
          return;
        }
        this.#lastClick = { tabId, at: now };
        this.#pendingFocus = tabId;
        this.#render();
        this.#kick();
      },
    });
  }

  /** To the top, and the tab in use — a press on a shell-drawn page, which keeps its pointer. */
  bringForward(tabId: string): void {
    if (this.#phase !== "open" || !this.#wins.has(tabId)) return;
    this.#raise(tabId);
    this.#emit();
    this.#render();
  }

  /** A press with the grab key, from the frame or anywhere on a drawn page: the move starts at once. */
  grab(tabId: string, client: Point, shift?: boolean): void {
    if (this.#phase !== "open" || !this.#wins.has(tabId) || this.#gesture !== null) return;
    this.#noteShift(shift);
    this.#raise(tabId);
    this.#beginMove(tabId, client, null);
  }

  /** Main took a press with the grab key from a live page (@pistachio/shell-contracts/desk). */
  grabFromPage(grab: NativeDeskGrab): void {
    this.grab(grab.tabId, { x: grab.x, y: grab.y });
  }

  /** A press on a resize edge or corner. */
  resize(tabId: string, edges: Edges, event: PressEvent): void {
    const win = this.#wins.get(tabId);
    // (A parked window is resized once it is out on the desk: half of it is below the desk's edge.)
    if (event.button !== 0 || win === undefined || this.#phase !== "open" || this.#gesture !== null || win.flight !== null || win.mini?.parked === true) return;
    this.#raise(tabId);
    this.#unblur();
    const start = this.#toStage({ x: event.clientX, y: event.clientY });
    // Its top edge and corners ride its drawer while that is out, as high above the window's own box as the drawer
    // rises out of it: the seams are found where the press is on that box, as they were before the drawer was out.
    const push = edges.top ? this.#drawerShift(win) : 0;
    const lift = edges.top ? win.drawer.t * DRAWER_H - push : 0;
    const joint = this.#jointAt(win, edges, { x: start.x, y: start.y + lift });
    // The windows on its seams are resized with it: none goes on moving as it was.
    for (const id of joint?.start.keys() ?? [tabId]) {
      const held = this.#wins.get(id)!;
      held.coasting = false;
      held.target = null;
      held.tween = null;
      held.vel = { ...ZERO_RECT };
      held.restore = null;
      // Each page laid out as it is now until the edge is let go (Win.hold): the views follow the edge, cutting them.
      this.#holdPage(held, "gesture");
    }
    this.#gesture = {
      kind: "resize",
      tabId,
      startedAt: performance.now(),
      start,
      pointer: start,
      startRect: { ...win.rect },
      grab: { x: 0, y: 0 },
      pinTop: null,
      edges,
      joint,
      drawerPush: push,
      tracker: new VelocityTracker(),
      zone: null,
      snapping: false,
      cell: null,
      lag: null,
      unfill: null,
      size: null,
      dock: null,
      over: null,
      morph: null,
      end: null,
    };
    // A masked window is drawn while it is resized (its still, stretched like the picture it is).
    this.#prewarm(tabId, win.mask !== null);
    this.#gesture.end = startPaneDrag(
      { x: event.clientX, y: event.clientY },
      { cursor: resizeCursor(edges), onMove: (point, shift) => this.#gestureMove(point, shift), onEnd: () => this.#gestureEnd() },
    );
    this.#emit();
    this.#kick();
  }

  #trackPress(start: Point, handlers: { onDrag: (point: Point) => void; onClick: () => void }): void {
    const cleanup = (): void => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
    const onMove = (event: PointerEvent): void => {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < CLICK_SLOP) return;
      cleanup();
      this.#noteShift(event.shiftKey);
      handlers.onDrag({ x: event.clientX, y: event.clientY });
    };
    const onUp = (): void => {
      cleanup();
      handlers.onClick();
    };
    const onCancel = (): void => cleanup();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  }

  #beginMove(tabId: string, start: Point, current: Point | null): void {
    const win = this.#wins.get(tabId);
    if (win === undefined || win.flight !== null) return;
    // Taken from the shelf: out on the desk, still minimized (let go at the desk's foot, it parks again).
    if (win.mini?.parked === true) {
      window.clearTimeout(this.#lowerTimer);
      this.#lowerTimer = 0;
      this.#unpark(win);
    }
    const origin = this.#toStage(start);
    win.coasting = false;
    win.target = null;
    win.tween = null;
    win.delay = 0;
    win.vel = { ...ZERO_RECT };
    const lifted = this.#host.variants().motion === "lifted";
    win.lift = { scale: lifted ? LIFT_SCALE : 1, tilt: 0 };
    // (From the window where it is shown: pushed down by its drawer, its box is a drawer's height above.)
    win.origin = { x: origin.x - win.rect.x, y: origin.y - this.#shownRect(win).y };
    const usable = this.#usable();
    const barHeight = this.#insets(win).top;
    // Held by its drawer, out above it: the pointer's place on the drawer, above the window's top edge as it is shown.
    // Carried away from the desk's top, the drawer stays where it was taken hold of; carried up against it, the drawer
    // stops there and the window under it.
    const byDrawer = win.drawer.t > 0 && win.origin.y >= -DRAWER_H * win.drawer.t && win.origin.y < 0;
    if (this.#selecting === tabId) this.#selecting = null;
    this.#gesture = {
      kind: "move",
      tabId,
      startedAt: performance.now(),
      start: origin,
      pointer: origin,
      startRect: { ...win.rect },
      grab: { x: win.origin.x / Math.max(1, win.rect.w), y: win.origin.y / Math.max(1, win.rect.h) },
      pinTop: byDrawer || (win.origin.y >= 0 && win.origin.y <= barHeight) ? win.origin.y : null,
      edges: null,
      joint: null,
      tracker: new VelocityTracker(),
      zone: null,
      snapping: false,
      cell: null,
      lag: null,
      // Spanning the desk (both ways, or its whole height or width): once it
      // is really moving, it lets go of the span, so it can be carried about.
      unfill: win.mask === null && win.mini === null ? letGoSize(win.rect, win.restore, usable) : null,
      size: null,
      dock: null,
      over: null,
      morph: null,
      end: null,
    };
    this.#gesture.tracker.push(origin.x, origin.y, performance.now());
    this.#prewarm(tabId, true);
    this.#gesture.end = startPaneDrag(start, {
      cursor: "grabbing",
      onMove: (point, shift) => this.#gestureMove(point, shift),
      onEnd: () => this.#gestureEnd(),
    });
    this.#emit();
    if (current !== null) this.#gestureMove(current);
    this.#kick();
  }

  /**
   * A tab's row in the sidebar dragged out over the desk (chrome/shelf-drag.tsx
   * hands it on here as the pointer crosses the desk's leading edge, the
   * button still down): it becomes the tab's window in hand, as an icon
   * pulled out of the Dock does (#takeInHand), and the gesture goes on from
   * here. False, and nothing happens, for a tab that is not the group's or
   * while the desk is busy.
   */
  pullFromSidebar(tabId: string, client: Point): boolean {
    if (this.#gesture !== null || this.#phase !== "open" || !this.#groupTabIds.includes(tabId)) return false;
    this.#noteShift(undefined);
    const point = this.#toStage(client);
    const gesture: Gesture = {
      kind: "spawn",
      tabId,
      startedAt: performance.now(),
      start: point,
      pointer: point,
      startRect: { x: point.x - ROW_ICON / 2, y: point.y - ROW_ICON / 2, w: ROW_ICON, h: ROW_ICON },
      grab: { x: 0.5, y: 0.5 },
      pinTop: null,
      edges: null,
      joint: null,
      tracker: new VelocityTracker(),
      zone: null,
      snapping: false,
      cell: null,
      lag: null,
      unfill: null,
      size: null,
      dock: null,
      over: null,
      morph: null,
      end: null,
    };
    this.#gesture = gesture;
    // Every live page's still, now: the window in hand, and those it will pass over, need one.
    this.#prewarm(tabId, true);
    this.#takeInHand(gesture);
    gesture.end = startPaneDrag(client, {
      cursor: "grabbing",
      onMove: (next, shift) => this.#gestureMove(next, shift),
      onEnd: () => this.#gestureEnd(),
    });
    this.#emit();
    this.#gestureMove(client);
    this.#kick();
    return true;
  }

  /**
   * A tab's row pulled out of the sidebar: it becomes the tab's window, and
   * the hand holds it by its title bar, near the bar's leading end — the
   * window reaches out across the desk from the hand, not back over the
   * sidebar. A window already out comes to the hand as it is, flying there
   * from where it was — scaled down, its shape kept, if it is too big to
   * carry (carrySize); a tab not out comes out at the size windows come out
   * at, growing out of the row's icon under the pointer. From here it is any
   * window in hand: magnets, zones, Shift's snap, a throw, or back into the dock.
   */
  #takeInHand(gesture: Gesture): void {
    const usable = this.#usable();
    const variants = this.#host.variants();
    const lift = { scale: variants.motion === "lifted" ? LIFT_SCALE : 1, tilt: 0 };
    const point = gesture.pointer;
    const masked = this.#wins.get(gesture.tabId)?.mask != null;
    const pinTop = masked ? MASK_CARD_TOP / 2 : 0;
    const holdX = (w: number): number => clamp(point.x - usable.x, 28, w / 2);
    gesture.pinTop = pinTop;
    gesture.tracker.reset();
    gesture.tracker.push(point.x, point.y, performance.now());
    // Still on its way into its row as a row or a tile (let go over the column a moment ago): taken anew, as a tab not out.
    const going = this.#wins.get(gesture.tabId);
    if (going !== undefined && going.dock !== null) this.#remove(going.tabId);
    const out = this.#wins.get(gesture.tabId);
    if (out !== undefined) {
      if (out.flight !== null) this.#land(out);
      if (out.mini?.parked === true) this.#unpark(out);
      // Its own size, or scaled to be carried, its shape kept.
      const fit = carrySize(out.rect, usable);
      const size = fit.w < out.rect.w - 0.5 ? fit : null;
      if (size !== null) out.restore = null;
      const w = size?.w ?? out.rect.w;
      const h = size?.h ?? out.rect.h;
      const hold = { x: holdX(w), y: pinTop };
      gesture.kind = "move";
      gesture.startRect = { ...out.rect };
      gesture.grab = { x: hold.x / w, y: hold.y / h };
      gesture.size = size;
      gesture.lag = { x: out.rect.x - (point.x - hold.x), y: out.rect.y - (point.y - hold.y), vx: 0, vy: 0 };
      out.coasting = false;
      out.target = null;
      out.delay = 0;
      out.vel = { ...ZERO_RECT };
      out.lift = lift;
      out.origin = { x: hold.x * (out.rect.w / w), y: hold.y };
      this.#raise(gesture.tabId);
    } else {
      this.#makeRoom();
      const size = windowSize(usable);
      const hold = { x: holdX(size.w), y: pinTop };
      const win = this.#newWin(gesture.tabId, { x: point.x - hold.x, y: point.y - hold.y, w: size.w, h: size.h });
      win.origin = hold;
      win.scale = Math.max(0.04, ROW_ICON / size.w);
      win.lift = lift;
      this.#wins.set(gesture.tabId, win);
      this.#order.push(gesture.tabId);
      this.#focused = gesture.tabId;
      gesture.kind = "spawn";
      gesture.startRect = { ...win.rect };
      gesture.grab = { x: hold.x / size.w, y: hold.y / size.h };
      this.#host.select(gesture.tabId);
    }
    this.#dirtyView = true;
  }

  /** A window in flight — into the dock, or out of it — stops flying where it is, at full size. */
  #land(win: Win): void {
    win.flight = null;
    win.onArrive = null;
    win.target = null;
    win.tween = null;
    win.written = "";
    this.#dirtyView = true;
  }

  /** Stills for every window with a live page, captured now, so none is late when the gesture needs it. */
  #prewarm(tabId: string, carried: boolean): void {
    const now = performance.now();
    for (const win of this.#wins.values()) {
      if (win.tabId === tabId && !carried) continue;
      if (win.still !== null && win.still.at >= now - STILL_GRACE_MS) continue;
      this.#queueCapture(win.tabId, true);
    }
  }

  #gestureMove(client: Point, shift?: boolean): void {
    const gesture = this.#gesture;
    if (gesture === null) return;
    const win = this.#wins.get(gesture.tabId);
    if (win === undefined) return;
    this.#noteShift(shift);
    const point = this.#toStage(client);
    gesture.pointer = point;
    gesture.tracker.push(point.x, point.y, performance.now());
    // A window spanning the desk lets go of the span once it is really on
    // the move (a grab starts at the press, before the pointer has gone anywhere).
    if (gesture.unfill !== null && Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) >= CLICK_SLOP) {
      gesture.size = gesture.unfill;
      gesture.unfill = null;
      win.restore = null;
      this.#dirtyView = true;
    }
    if (gesture.kind === "resize") this.#placeResized(win, gesture);
    else this.#placeCarried(win, gesture);
    this.#render();
    this.#kick();
  }

  /**
   * The carried window under the pointer: the lit tile (Shift's snap, or an
   * edge zone pushed into), magnets, the desk's edges. The leading edge is
   * the desk's like the others: pushed into, it lights the left half (its
   * quarters at the ends), as the right edge does the right.
   *
   * Carried on over the sidebar's column, onto something there that takes it
   * (lib/desk/dock-drop.ts: a rail tile, Home, New space, the card showing
   * the desk's own space), it is no longer placed here: it becomes what it
   * would be dropped as — a row of the card, a rail tile — on a spring of its
   * own (#stepMorph), and nothing on the desk is lit for it. Off it again, it
   * grows back into the window in hand. Not while Shift snaps: Shift says
   * the desk's tile is where it goes, and the column takes nothing then.
   */
  #placeCarried(win: Win, gesture: Gesture): void {
    const usable = this.#usable();
    const point = gesture.pointer;
    // Carried with its drawer out, the windows above it bound the drawer no more (#drawerRoom's `free`): it is placed
    // by the point it is held by, its drawer under the pointer over whatever it crosses.
    if (win.drawer.t > 0) win.drawer.free = true;
    // Snap mode: Shift held, the desk is in thirds and the tile under the pointer is lit.
    // (Not for a masked window: a tile would stretch the picture. A minimized one snaps as any
    // window does, and is a window at its own size once in the tile — but over the shelf's band
    // at the desk's foot, where it parks again when let go, no tile is lit for it.)
    const picture = win.mask !== null;
    const overShelf = this.#overShelf(win, point);
    const snapping = this.#shift && !picture && !overShelf;
    // Over the column: the shape it takes there, and what a release there would do.
    const over = snapping ? null : this.#dockOverAt(win, gesture);
    const dock = over?.drop ?? null;
    if (!sameDockDrop(dock, gesture.dock)) this.#dirtyView = true;
    gesture.dock = dock;
    gesture.over = over?.shape ?? null;
    if (over !== null) this.#morphInto(win, gesture, over);
    else if (gesture.morph !== null && !gesture.morph.back) this.#morphBack(win, gesture);
    // On something there that takes it: nothing on the desk is lit for it.
    if (gesture.morph !== null && dock !== null) {
      if (gesture.zone !== null || gesture.snapping) this.#dirtyView = true;
      gesture.zone = null;
      gesture.cell = null;
      gesture.snapping = false;
      this.#showGuides([]);
      this.#showZone(null, false);
      return;
    }
    gesture.cell = snapping ? thirdsCell(point, usable, gesture.cell, SNAP_HYSTERESIS) : null;
    const zone =
      gesture.cell !== null ? cellZone(gesture.cell) : picture || overShelf ? null : edgeZone(point, usable);
    if ((zone === null) !== (gesture.zone === null) || snapping !== gesture.snapping) this.#dirtyView = true;
    gesture.zone = zone;
    gesture.snapping = snapping;
    // A tile between the rail's items (or growing back into the window): the desk's edge is lit for where a release
    // lands it, as ever, but its box is the morph's (#stepMorph).
    if (gesture.morph !== null) {
      this.#showGuides([]);
      this.#showZone(zone === null ? null : tileRect(zone, usable), snapping);
      return;
    }
    const hold = { x: gesture.grab.x * win.rect.w, y: gesture.pinTop ?? gesture.grab.y * win.rect.h };
    // Taken by its icon, a window is still on its way to the hand.
    const lag = gesture.lag ?? { x: 0, y: 0 };
    let rect: Rect = { x: point.x - hold.x + lag.x, y: point.y - hold.y + lag.y, w: win.rect.w, h: win.rect.h };
    let guides: Guide[] = [];
    if (zone === null && gesture.kind === "move" && gesture.lag === null) {
      const stuck = magnetize(rect, this.#others(win.tabId), usable);
      rect = stuck.rect;
      guides = stuck.guides;
    }
    // A drawn window is the shell's picture and may travel anywhere (out over
    // the sidebar); a live page is a native view the shell cannot clip, so it
    // stays on the desk.
    if (!win.drawn) rect = rubberBandRect(rect, this.#reach(), LIVE_OVERSHOOT, this.#minSize(win));
    win.rect = rect;
    // It lifts and turns about the point it is held by, wherever that is as the window changes size.
    win.origin = hold;
    this.#showGuides(guides);
    this.#showZone(zone === null ? null : tileRect(zone, usable), snapping);
    if (this.#host.variants().motion === "lifted") {
      win.lift = { ...win.lift, scale: LIFT_SCALE };
    }
  }

  /**
   * What a window in hand is over in the sidebar's column (the shape it takes
   * there, and the drop a release would make), or null: the column is left
   * of the stage, and read once the pointer first comes over it (the drag
   * layer holds the pointer, so nothing there moves while it is carried).
   */
  #dockOverAt(win: Win, gesture: Gesture): DockOver | null {
    if (gesture.kind === "resize" || gesture.pointer.x >= 0) return null;
    if (gesture.targets === undefined) {
      const targets = this.#host.dockTargets?.() ?? null;
      gesture.targets = targets !== null && !targets.homeSpace && this.#host.homeOwns?.(win.tabId) === true ? { ...targets, homeSpace: true } : targets;
    }
    const { left, top } = this.#stageBox;
    return dockOverAt({ x: gesture.pointer.x + left, y: gesture.pointer.y + top }, gesture.targets, this.#groupId, isTabWindow(win.tabId) ? "tab" : "file");
  }

  /**
   * Over the column where it changes shape: drawn as what it would be dropped as there (a tile of the space it would go
   * to; between the rail's items, a neutral one), flat (no lift, no swing).
   */
  #morphInto(win: Win, gesture: Gesture, over: DockOver): void {
    const shape: DeskWindowDock = { shape: over.shape, color: over.drop?.color ?? null };
    if (win.dock === null || win.dock.shape !== shape.shape || win.dock.color !== shape.color) {
      win.dock = shape;
      this.#dirtyView = true;
    }
    if (gesture.morph === null) gesture.morph = { vel: { ...ZERO_RECT }, own: { w: win.rect.w, h: win.rect.h }, back: false };
    else gesture.morph.back = false;
    win.lift = { scale: 1, tilt: 0 };
  }

  /** Off the column's targets again: it grows back into the window in hand (#stepMorph lets go of it there). */
  #morphBack(win: Win, gesture: Gesture): void {
    gesture.morph!.back = true;
    win.dock = null;
    this.#dirtyView = true;
  }

  /**
   * Where a morphing window is headed this frame: the row or tile it would be
   * dropped as (dockShapeRect), or — growing back — the window in hand, at
   * its own size, held where the pointer took it.
   */
  #morphTarget(gesture: Gesture, morph: NonNullable<Gesture["morph"]>): Rect {
    const over = gesture.over;
    const targets = gesture.targets ?? null;
    if (!morph.back && over !== null && targets !== null) {
      const { left, top } = this.#stageBox;
      const shape = dockShapeRect(over, { x: gesture.pointer.x + left, y: gesture.pointer.y + top }, targets);
      return { ...shape, x: shape.x - left, y: shape.y - top };
    }
    return this.#handRect(gesture, gesture.size ?? morph.own);
  }

  /** The window in hand at `size`, held where the pointer took it (its drawer's place, or its share of the window). */
  #handRect(gesture: Gesture, size: Size): Rect {
    const lag = gesture.lag ?? { x: 0, y: 0 };
    return {
      x: gesture.pointer.x - gesture.grab.x * size.w + lag.x,
      y: gesture.pointer.y - (gesture.pinTop ?? gesture.grab.y * size.h) + lag.y,
      w: size.w,
      h: size.h,
    };
  }

  /**
   * A frame of a morph: the window's box on its spring toward the row or
   * tile (or back to the window in hand) — the Feel's spring, critically
   * damped when Eased; with reduced motion, there at once. Grown back, it is
   * the window in hand again, placed as any is.
   */
  #stepMorph(win: Win, gesture: Gesture, morph: NonNullable<Gesture["morph"]>, dt: number): void {
    // (Taken by its icon, it is still on its way to the hand meanwhile.)
    const lag = gesture.lag;
    if (lag !== null) {
      const spring = reducedMotion() ? REDUCED_SPRING : this.#host.variants().spring === "eased" ? EASED_SPRING : CATCH_SPRING;
      const x = stepSpring(lag.x, lag.vx, 0, spring, dt);
      const y = stepSpring(lag.y, lag.vy, 0, spring, dt);
      gesture.lag = springAtRest(x.x, x.v, 0) && springAtRest(y.x, y.v, 0) ? null : { x: x.x, y: y.x, vx: x.v, vy: y.v };
    }
    const to = this.#morphTarget(gesture, morph);
    let arrived = true;
    if (reducedMotion()) {
      win.rect = { ...to };
      morph.vel = { ...ZERO_RECT };
    } else {
      const spring = this.#spring();
      const x = stepSpring(win.rect.x, morph.vel.x, to.x, spring, dt);
      const y = stepSpring(win.rect.y, morph.vel.y, to.y, spring, dt);
      const w = stepSpring(win.rect.w, morph.vel.w, to.w, spring, dt);
      const h = stepSpring(win.rect.h, morph.vel.h, to.h, spring, dt);
      win.rect = { x: x.x, y: y.x, w: Math.max(1, w.x), h: Math.max(1, h.x) };
      morph.vel = { x: x.v, y: y.v, w: w.v, h: h.v };
      arrived = springAtRest(x.x, x.v, to.x) && springAtRest(y.x, y.v, to.y) && springAtRest(w.x, w.v, to.w) && springAtRest(h.x, h.v, to.h);
    }
    if (!morph.back || !arrived) return;
    gesture.morph = null;
    win.rect = { ...to };
    this.#dirtyView = true;
    this.#placeCarried(win, gesture);
  }

  /**
   * Let go over the sidebar's column, on something there that takes it
   * (lib/desk/dock-drop.ts). Already the row or tile it is dropped as, it
   * slips into the very item it was let go on:
   * - "space": its tab joins that space (moveTabToGroup), the window into the
   *   space's tile;
   * - "new": a space of that tab alone (toNewSpace), into New space; the desk
   *   stays on its own space;
   * - "home": a Home tab (toHome), into Home;
   * - "collapse": put away into its row in the card (a document's, the
   *   Stack's), or into the desk's own tile on the rail — as its − does.
   * The window in use leaving, another takes over as for any of those. Where
   * it was taken up from is the place it leaves (the smart layout hears of
   * it), and the box it would turn back to should its tab be the desk's
   * again (regroup, a passing back).
   */
  #dropOnDock(win: Win, gesture: Gesture, drop: DockDrop): void {
    const tabId = win.tabId;
    const left = gesture.kind === "move" && this.#laidOutByDesk(tabId) ? { ...gesture.startRect } : null;
    const own = gesture.morph === null ? null : this.#handRect(gesture, gesture.size ?? gesture.morph.own);
    const from = gesture.kind === "move" ? { ...gesture.startRect } : (own ?? { ...win.rect });
    const { left: stageX, top: stageY } = this.#stageBox;
    const item: Rect = { x: drop.box.x - stageX, y: drop.box.y - stageY, w: drop.box.w, h: drop.box.h };
    win.coasting = false;
    win.target = null;
    win.tween = null;
    win.vel = { ...ZERO_RECT };
    if (this.#pendingFocus === tabId) this.#pendingFocus = null;
    if (this.#selecting === tabId) this.#selecting = null;
    const bounce = drop.item === "card" ? null : (this.#host.dockItem?.(drop.item, drop.groupId) ?? null);
    if (drop.kind === "collapse") {
      // Into its row where the card shows it (else its icon, as − puts it), or into the tile it was let go on.
      const into = drop.item === "card" ? this.#rowBox(tabId) : item;
      this.#sendAway(win, true, into ?? undefined);
      if (into !== null) {
        win.homeward = true;
        const arrive = win.onArrive;
        win.onArrive = () => {
          arrive?.();
          if (bounce !== null) this.#bounce(bounce);
          else this.#receive(tabId);
        };
      }
    } else {
      const way = { into: item, from, bounce };
      this.#sendTab(tabId, drop.kind === "space" ? { kind: "space", groupId: drop.groupId ?? "" } : { kind: drop.kind }, way);
    }
    this.#emit();
    this.#render();
    this.#kick();
    if (left !== null) this.#moment({ trigger: "closed", gone: [{ id: tabId, rect: left, how: "collapsed" }] });
  }

  /**
   * A window's own row in the card, in the stage — the whole row, which a
   * window dropped as a row slips into: a tab's row in sight in its list, or
   * a document's Stack row. Null where the card does not show it (its home
   * is then a tile, a favorite's tile, or the column is away).
   */
  #rowBox(tabId: string): Rect | null {
    const el = this.#host.homeOf(isTabWindow(tabId) ? "tab" : "file", tabId);
    if (el === null || !el.isConnected || this.#host.sidebarAway()) return null;
    const row = typeof el.getAttribute === "function" && (el.getAttribute("role") === "tab" || el.getAttribute("data-testid") === "desk-stack");
    if (!row) return null;
    const box = el.getBoundingClientRect();
    if (box.width < 1) return null;
    return { x: box.left - this.#stageBox.left, y: box.top - this.#stageBox.top, w: box.width, h: box.height };
  }

  /** A reading of Shift from a press or a pointer sample (undefined: it did not say). */
  #noteShift(shift: boolean | undefined): void {
    if (shift !== undefined) this.#shift = shift;
  }

  #placeResized(win: Win, gesture: Gesture): void {
    const edges = gesture.edges!;
    if (win.mask !== null) {
      // A picture: it keeps its region's shape, and scales.
      const dx = gesture.pointer.x - gesture.start.x;
      const dy = gesture.pointer.y - gesture.start.y;
      win.rect = resizedKeepingAspect(gesture.startRect, edges, dx, dy, this.#reach(), MASK_INSETS.top, MIN_DESK_MASK);
      return;
    }
    const dx = gesture.pointer.x - gesture.start.x;
    const dy = gesture.pointer.y - gesture.start.y;
    const joint = gesture.joint;
    const ownX = joint === null || joint.x === null;
    const ownY = joint === null || joint.y === null;
    // An edge that is the window's alone: out to the desk's leading edge; the desk's own edges stick on the way.
    const alone: Edges = { left: edges.left && ownX, right: edges.right && ownX, top: edges.top && ownY, bottom: edges.bottom && ownY };
    // Pushed down by its drawer, the window is taken by its top where it is shown: moved, its top goes from there, and
    // the push gives way as the room above opens — else the edge in hand would stay put for the drawer's height. (Not
    // pressed and let go: then its box is as it was, filling the desk again once the drawer is in.)
    const push = alone.top && dy !== 0 ? (gesture.drawerPush ?? 0) : 0;
    const from = push > 0 ? { ...gesture.startRect, y: gesture.startRect.y + push, h: gesture.startRect.h - push } : gesture.startRect;
    const free = magnetizeEdges(resizedRect(from, alone, dx, dy, this.#reach()), alone, this.#others(win.tabId), this.#usable());
    if (joint === null) {
      win.rect = free;
      return;
    }
    // A gutter other windows meet it across moves, and they give or take what it does.
    const others = this.#othersThan(joint.start);
    const tx = joint.x === null ? 0 : seamTravel(joint.start, joint.x, dx, others);
    const ty = joint.y === null ? 0 : seamTravel(joint.start, joint.y, dy, others);
    for (const [id, start] of joint.start) {
      const held = this.#wins.get(id);
      if (held === undefined) continue;
      let rect = start;
      if (joint.x !== null) rect = alongSeam(rect, joint.x, id, tx);
      if (joint.y !== null) rect = alongSeam(rect, joint.y, id, ty);
      // (A corner with a gutter one way only: the other way, its edge is its own.)
      if (id === win.tabId) rect = joint.x === null ? { ...rect, x: free.x, w: free.w } : joint.y === null ? { ...rect, y: free.y, h: free.h } : rect;
      held.rect = rect;
    }
  }

  /**
   * The seams a press on a window's edges takes hold of (seamsAt), among the
   * windows that can be on one: tabs' and documents' windows at rest on the
   * desk at their own size — not a picture (a masked window keeps its
   * shape), a minimized one, or one flying, settling or still coming out.
   * Null: no window meets it across the gutter there.
   */
  #jointAt(win: Win, edges: Edges, at: Point): Joint | null {
    const seamless = (held: Win): boolean =>
      held.mask !== null || held.unmasking !== null || held.mini !== null || held.flight !== null || this.#departing.has(held.tabId);
    if (seamless(win)) return null;
    const rects = new Map<string, Rect>();
    for (const id of this.#order) {
      const held = this.#wins.get(id)!;
      if (seamless(held) || (held !== win && (held.target !== null || held.coasting || held.tween !== null))) continue;
      rects.set(id, { ...held.rect });
    }
    const { x, y } = seamsAt(rects, win.tabId, edges, at);
    if (x === null && y === null) return null;
    const start = new Map<string, Rect>();
    for (const seam of [x, y]) for (const id of [...(seam?.before ?? []), ...(seam?.after ?? [])]) start.set(id, rects.get(id)!);
    return { x, y, start };
  }

  /** The windows a resize's seams may stick to: every window but those on them (#others). */
  #othersThan(on: ReadonlyMap<string, Rect>): Rect[] {
    const rects: Rect[] = [];
    for (const id of this.#order) {
      const win = this.#wins.get(id)!;
      if (on.has(id) || win.flight === "away" || win.mini?.parked === true) continue;
      rects.push(win.target ?? win.rect);
    }
    return rects;
  }

  /**
   * The pointer let go. What the window does next is the variant's
   * character: coast on (glide), land in a tile (snap), or stay put (free)
   * — after what every variant honours: an armed edge zone takes a window
   * dropped there.
   */
  #gestureEnd(): void {
    const gesture = this.#gesture;
    if (gesture === null) return;
    this.#gesture = null;
    this.#showGuides([]);
    this.#showZone(null, false);
    const win = this.#wins.get(gesture.tabId);
    if (win === undefined) {
      this.#emit();
      return;
    }
    win.lift = { scale: 1, tilt: 0 };
    this.#pendingFocus = win.tabId;
    // Let go with its drawer out, the pointer most likely still on it: it stays out until the shell hears where the pointer is.
    if (win.drawer.target === 1) win.drawer.wantedAt = performance.now() + DRAWER_DROP_GRACE_MS;
    if (gesture.kind === "resize") {
      // Let go: each page laid out once, at its window's size (Win.hold).
      this.#releaseHolds("gesture");
      this.#save();
      this.#emit();
      this.#render();
      this.#kick();
      this.#brokeAway(win);
      return;
    }
    // Let go over the column, on something there that takes it: it goes there. Only the pointer's place counts: a
    // throw toward the sidebar, let go over the desk, is a throw like any other.
    if (gesture.dock !== null) {
      this.#dropOnDock(win, gesture, gesture.dock);
      return;
    }
    // Let go as a tile between the rail's items, or growing back from one: a window again. Into the lit tile (the
    // desk's leading half, as ever over the column), it grows there from where it is; with none, it is the window in
    // hand at once.
    if (gesture.morph !== null) {
      if (gesture.zone === null) win.rect = this.#handRect(gesture, gesture.size ?? gesture.morph.own);
      win.dock = null;
      this.#dirtyView = true;
    }
    const velocity = gesture.tracker.velocity(performance.now());
    const usable = this.#usable();
    const variants = this.#host.variants();
    // A window letting go of the whole desk lands at the size it was headed
    // for, around the point the pointer holds; the spring finishes the change.
    const size = gesture.size;
    const basis: Rect =
      size === null
        ? win.rect
        : {
            x: gesture.pointer.x - gesture.grab.x * size.w,
            y: gesture.pointer.y - (gesture.pinTop ?? gesture.grab.y * size.h),
            w: size.w,
            h: size.h,
          };
    // A minimized window let go at the desk's foot parks again, at the place in the shelf nearest the pointer.
    if (win.mini !== null && this.#overShelf(win, gesture.pointer)) {
      const step = MINI_SIZE.w * (1 - MINI_OVERLAP);
      const at = clamp(Math.round((gesture.pointer.x - SHELF_INSET - MINI_SIZE.w / 2) / step), 0, this.#parked.length);
      win.mini.parked = true;
      this.#parked.splice(at, 0, win.tabId);
      this.#layShelf();
      this.#save();
      this.#emit();
      this.#render();
      this.#kick();
      return;
    }
    win.vel = { x: velocity.x, y: velocity.y, w: win.vel.w, h: win.vel.h };
    const inside = sameRect(clampRect(basis, this.#reach(), this.#minSize(win)), basis, 2);
    if (gesture.zone !== null) {
      // A minimized window snapped into a tile is a window at its own size again;
      // filling the desk, it can be given back the box it had before it was minimized.
      const mini = win.mini;
      if (mini !== null) this.#unminimize(win);
      // Filling the desk again, it can be given back the size it had — which,
      // for a window that let go of the desk on the way, is no size of its own.
      if (gesture.zone === "maximize") win.restore = mini !== null ? clampRect(mini.restore, this.#reach()) : gesture.size === null ? { ...gesture.startRect } : null;
      win.target = tileRect(gesture.zone, usable);
    } else if (variants.physics === "snap" && win.mask === null) {
      // Every release lands in a tile: a minimized window, too, which is then at its own size again.
      if (win.mini !== null) this.#unminimize(win);
      const aim = { x: gesture.pointer.x + velocity.x * 0.16, y: gesture.pointer.y + velocity.y * 0.16 };
      win.target = tileRect(thirdsZone(aim, usable), usable);
    } else if (variants.physics === "glide" && Math.hypot(velocity.x, velocity.y) > 220 && inside && size === null) {
      win.coasting = true;
    } else if (variants.physics === "glide") {
      // Off the desk, or still growing: the spring carries the throw instead of the coast.
      const tau = glideTauFor(variants.deceleration);
      win.target = this.#rest(win, { ...basis, x: basis.x + glideReach(velocity.x, tau) * 0.6, y: basis.y + glideReach(velocity.y, tau) * 0.6 });
    } else {
      win.target = this.#rest(win, basis);
    }
    this.#emit();
    this.#render();
    this.#kick();
    // (A row pulled out of the sidebar is a tab brought to the desk, not one taken off it — but in a space of tabs,
    // let go beside the page there or short of the whole desk, a second window: a space of windows.)
    if (gesture.kind === "move") this.#brokeAway(win);
    else if (gesture.kind === "spawn" && this.#tabbed && (this.#othersOut(win.tabId) || !sameRect(win.target ?? win.rect, usable, 2))) this.#toWindows();
  }

  /**
   * A window the person let go of short of the whole desk (DeskHost.brokeAway): where it is headed — coasting, it has
   * left the place it filled — is not the desk's usable box.
   */
  #brokeAway(win: Win): void {
    if (win.mini !== null) return;
    const rest = win.coasting ? null : (win.target ?? win.rect);
    if (rest !== null && sameRect(rest, this.#usable(), 2)) return;
    // (A space of tabs whose page is taken off the whole desk: one of windows from now on.)
    this.#toWindows();
    this.#host.brokeAway?.(win.tabId);
  }

  #cancelGesture(): void {
    const gesture = this.#gesture;
    if (gesture === null) return;
    this.#gesture = null;
    gesture.end?.();
    // An edge in hand, taken away (a layout asked for, a window on its seam closed): the pages held for it are let go
    // here as they are when the edge is let go — nothing else would, and each would keep the layout it had.
    if (gesture.kind === "resize") this.#releaseHolds("gesture");
    this.#showGuides([]);
    this.#showZone(null, false);
    const win = this.#wins.get(gesture.tabId);
    if (win !== undefined) {
      win.lift = { scale: 1, tilt: 0 };
      // Drawn as a row or a tile over the column: the window in hand again first.
      if (gesture.morph !== null && gesture.kind !== "resize") win.rect = this.#handRect(gesture, gesture.size ?? gesture.morph.own);
      if (win.dock !== null) {
        win.dock = null;
        this.#dirtyView = true;
      }
      win.target = gesture.kind === "spawn" ? null : this.#rest(win, win.rect);
      if (gesture.kind === "spawn") this.#sendAway(win, true);
    }
  }

  // ── Another group ──────────────────────────────────────────────────────

  /**
   * A tab of the group sent to another group: the tab goes into that group.
   * A window of it out on the desk goes too, flying into that group's row
   * once it has a still to fly as, as a group's windows go home when the
   * desk passes from it (#departFor). Were it the window in use, the one
   * under it takes over — without coming up over it on its way out.
   */
  #moveToGroup(tabId: string, groupId: string): void {
    this.#sendTab(tabId, { kind: "space", groupId });
  }

  /**
   * A tab of the group sent out of it: to another space (#moveToGroup), to
   * Home or to a new space of its own (a window let go on them on the rail:
   * #dropOnDock). Its window goes as #moveToGroup's does — into the group's
   * row, or into the item it was let go on (`way.into`).
   */
  #sendTab(
    tabId: string,
    to: { kind: "space"; groupId: string } | { kind: "home" } | { kind: "new" },
    way: { into?: Rect; from?: Rect; bounce?: HTMLElement | null } = {},
  ): void {
    const win = this.#wins.get(tabId);
    const going = win !== undefined && win.flight !== "away" && !this.#departing.has(tabId);
    // (The box it would come back to, should main keep its tab: where it was taken from, or where it stands.)
    const from = going ? { ...(way.from ?? (win.mini !== null ? win.mini.restore : (win.target ?? win.rect))) } : null;
    if (going) {
      win.coasting = false;
      this.#departing.set(tabId, { groupId: to.kind === "space" ? to.groupId : "", since: performance.now(), exit: "tile", ...way });
    }
    if (this.#pendingFocus === tabId) this.#pendingFocus = null;
    let next: string | null = null;
    if (this.#focused === tabId) {
      next = this.#staying().filter((id) => id !== tabId && !this.#departing.has(id)).at(-1) ?? null;
      this.#focused = next;
      if (next !== null) {
        this.#pendingFocus = next;
        this.#host.select(next);
      }
    }
    const sent =
      to.kind === "space" ? this.#host.moveTabToGroup(tabId, to.groupId, next) : to.kind === "home" ? this.#host.toHome?.(tabId, next) : this.#host.toNewSpace?.(tabId, next);
    // Main may keep the tab — no room for another space (the Profile holds MAX_TAB_GROUPS_PER_SPACE), a Stack the target
    // cannot take: its window, sent on its way already, comes back (#stayed). (Until 2026-10-14 it went all the same,
    // and the window was gone while its tab stayed in the space's list.)
    if (sent !== undefined && from !== null) {
      void sent.then(
        (moved) => {
          if (!moved) this.#stayed(tabId, from);
        },
        () => this.#stayed(tabId, from),
      );
    }
    this.#save();
    this.#dirtyView = true;
    // A window whose still never comes flies all the same once the wait is up.
    if (win !== undefined) this.#renderIn(SWITCH_STILL_WAIT_MS + 20);
  }

  /**
   * A tab sent out of the group that main kept (#sendTab): its window comes
   * back to the box it was taken from (`from`), on top and in use — turned
   * round on its way into the item it was let go on (or still waiting for
   * its still to go), or, gone into it already, out of its row again, as a
   * window chosen comes out. Its tab no longer the group's by then (closed,
   * or moved some other way meanwhile), or its window out already, nothing.
   */
  #stayed(tabId: string, from: Rect): void {
    if (this.#destroyed || !this.#groupTabIds.includes(tabId)) return;
    const win = this.#wins.get(tabId);
    if (win === undefined) {
      this.add(tabId, { focus: true, rect: clampRect(from, this.#reach(), { w: MIN_WINDOW_W, h: MIN_WINDOW_H }) });
      this.#save();
      return;
    }
    if (this.#departing.has(tabId)) {
      // (Still where it was let go, a row or a tile over the column: it grows back into the window as it goes.)
      this.#takeBack(win, clampRect(from, this.#reach(), this.#minSize(win)));
      win.lift = { scale: 1, tilt: 0 };
    } else if (!this.#turnBack(win)) return;
    this.#raise(tabId);
    this.#pendingFocus = tabId;
    this.#save();
    this.#emit();
    this.#render();
    this.#kick();
  }

  // ── The frame loop ─────────────────────────────────────────────────────

  #kick(): void {
    if (this.#raf !== 0 || this.#destroyed) return;
    this.#last = performance.now();
    this.#raf = requestAnimationFrame(this.#tick);
  }

  #tick = (now: number): void => {
    this.#raf = 0;
    if (this.#destroyed) return;
    const dt = clamp((now - this.#last) / 1_000, 0, 1 / 30);
    this.#last = now;
    let active = this.#gesture !== null;
    for (const win of [...this.#wins.values()]) if (this.#step(win, dt, now)) active = true;
    const riding = this.#stepRiders(now);
    if (this.#phase === "entering" && !active) {
      this.#phase = "open";
      this.#dirtyView = true;
      this.#save();
      // A space made one of windows as the desk passed to it: its windows come out now (setTabbed).
      const spread = this.#pendingSpread;
      this.#pendingSpread = null;
      if (spread !== null && !this.#tabbed) {
        this.#spread(spread);
        this.#emit();
        active = true;
      }
    }
    this.#render();
    if (this.#maskFade !== null || riding) active = true;
    // (A render may have asked for the next frame itself.)
    if (active && this.#raf === 0) this.#raf = requestAnimationFrame(this.#tick);
  };

  /** One window's motion over `dt`. True while it is still moving. */
  #step(win: Win, dt: number, now: number): boolean {
    const gesture = this.#gesture?.tabId === win.tabId ? this.#gesture : null;
    let moving = false;
    // Lift and tilt ride their own spring, carried or not.
    const variants = this.#host.variants();
    let tiltTarget = win.lift.tilt;
    // (A row or a tile over the column does not swing.)
    if (gesture !== null && gesture.kind !== "resize" && gesture.morph === null && variants.motion === "lifted" && !reducedMotion()) {
      const velocity = gesture.tracker.velocity(now);
      tiltTarget = clamp((velocity.x * (0.5 - gesture.grab.y) - velocity.y * (0.5 - gesture.grab.x)) * 2 * TILT_PER_SPEED, -MAX_TILT, MAX_TILT);
    }
    // A live page cannot be scaled or turned: the lift only shows on a
    // drawn window, and grows in from flat once the still is up.
    const scaleTarget = win.drawn ? win.lift.scale : 1;
    if (!win.drawn) tiltTarget = 0;
    const eased = variants.spring === "eased";
    // Eased, a flight's scale is eased with its position (the tween, below); otherwise it rides the same spring.
    const easedFlight = eased && win.flight !== null && win.target !== null;
    const liftSpring = eased ? EASED_SPRING : LIFT_SPRING;
    const scale = easedFlight ? { x: win.scale, v: 0 } : stepSpring(win.scale, win.scaleV, scaleTarget, win.flight === null ? liftSpring : this.#spring(), dt);
    const tilt = stepSpring(win.tilt, win.tiltV, tiltTarget, liftSpring, dt);
    win.scale = scale.x;
    win.scaleV = scale.v;
    win.tilt = tilt.x;
    win.tiltV = tilt.v;
    const scaled = easedFlight || springAtRest(win.scale, win.scaleV, scaleTarget, 0.0005, 0.01);
    if (!scaled || !springAtRest(win.tilt, win.tiltV, tiltTarget, 0.05, 0.5)) moving = true;
    else {
      if (!easedFlight) win.scale = scaleTarget;
      win.tilt = tiltTarget;
      win.scaleV = 0;
      win.tiltV = 0;
    }

    // A timed pose on its still (lib/desk/space-switch.ts): going where it stands, coming in at its place, or turned
    // back. Taken in hand, it is put down at once. Done with nowhere to move to, it has arrived (gone, or live).
    if (win.pose !== null && gesture !== null) {
      win.pose = null;
      win.posed = null;
      win.written = "";
    } else if (win.pose !== null) {
      if (this.#stepPose(win, now)) moving = true;
      else if (win.target === null) {
        const arrive = win.onArrive;
        win.onArrive = null;
        if (win.flight === "in") {
          win.flight = null;
          this.#dirtyView = true;
          if (this.#phase === "open") this.#save();
        }
        arrive?.();
        return moving;
      }
    }

    if (gesture !== null) {
      // Over the column: drawn as what it would be dropped as there, or growing back from that into the window in hand.
      if (gesture.kind !== "resize" && gesture.morph !== null) {
        this.#stepMorph(win, gesture, gesture.morph, dt);
        return true;
      }
      let moved = false;
      // In hand and changing size — letting go of the whole desk — about the point the pointer holds.
      const size = gesture.kind === "move" ? gesture.size : null;
      if (size !== null && (win.rect.w !== size.w || win.rect.h !== size.h)) {
        const spring = this.#spring();
        const w = stepSpring(win.rect.w, win.vel.w, size.w, spring, dt);
        const h = stepSpring(win.rect.h, win.vel.h, size.h, spring, dt);
        const arrived = springAtRest(w.x, w.v, size.w) && springAtRest(h.x, h.v, size.h);
        win.rect = { ...win.rect, w: arrived ? size.w : w.x, h: arrived ? size.h : h.x };
        win.vel = { ...win.vel, w: arrived ? 0 : w.v, h: arrived ? 0 : h.v };
        moved = true;
      }
      // Taken by its icon: on its way to the hand.
      const lag = gesture.lag;
      if (lag !== null) {
        const spring = reducedMotion() ? REDUCED_SPRING : eased ? EASED_SPRING : CATCH_SPRING;
        const x = stepSpring(lag.x, lag.vx, 0, spring, dt);
        const y = stepSpring(lag.y, lag.vy, 0, spring, dt);
        gesture.lag = springAtRest(x.x, x.v, 0) && springAtRest(y.x, y.v, 0) ? null : { x: x.x, y: y.x, vx: x.v, vy: y.v };
        moved = true;
      }
      if (moved) this.#placeCarried(win, gesture);
      return true;
    }

    if (win.coasting) {
      this.#coast(win, dt);
      return true;
    }

    if (win.target !== null) {
      if (win.delay > 0) {
        win.delay -= dt;
        return true;
      }
      // Eased (the Feel's Spring), whatever set the target: a timed ease there, by what the motion does.
      // (Begun a frame back: this frame is its first step, not a frame standing still.)
      if (eased && (win.tween === null || !sameRect(win.tween.to, win.target, 0.01))) this.#easeTo(win, win.target, now - dt * 1_000);
      // A timed move (the shelf's, a leave's, or Eased's): eased along to its place, and arrived there once its time is up.
      const tween = win.tween;
      if (tween !== null && !sameRect(tween.to, win.target, 0.01)) win.tween = null;
      else if (tween !== null) {
        const t = tween.ms <= 0 ? 1 : clamp((now - tween.start) / tween.ms, 0, 1);
        const along = EASE_SMOOTH_OUT(t);
        win.vel = { ...ZERO_RECT };
        if (tween.scale !== undefined) {
          win.scale = t < 1 ? tween.scale.from + (tween.scale.to - tween.scale.from) * along : tween.scale.to;
          win.scaleV = 0;
        }
        if (t < 1) {
          win.rect = {
            x: tween.from.x + (tween.to.x - tween.from.x) * along,
            y: tween.from.y + (tween.to.y - tween.from.y) * along,
            w: tween.from.w + (tween.to.w - tween.from.w) * along,
            h: tween.from.h + (tween.to.h - tween.from.h) * along,
          };
          return true;
        }
        win.rect = { ...tween.to };
        win.tween = null;
      }
      const spring = this.#spring();
      const target = win.target;
      const x = stepSpring(win.rect.x, win.vel.x, target.x, spring, dt);
      const y = stepSpring(win.rect.y, win.vel.y, target.y, spring, dt);
      const w = stepSpring(win.rect.w, win.vel.w, target.w, spring, dt);
      const h = stepSpring(win.rect.h, win.vel.h, target.h, spring, dt);
      win.rect = { x: x.x, y: y.x, w: Math.max(1, w.x), h: Math.max(1, h.x) };
      win.vel = { x: x.v, y: y.v, w: w.v, h: h.v };
      // Growing, it goes no further than the box it grows to (its page is laid out at that box, and nothing past it).
      if (win.growTo !== null && sameRect(win.growTo.to, target, 0.01)) this.#keepInGrowth(win, win.growTo);
      if (
        springAtRest(win.rect.x, win.vel.x, target.x) &&
        springAtRest(win.rect.y, win.vel.y, target.y) &&
        springAtRest(win.rect.w, win.vel.w, target.w) &&
        springAtRest(win.rect.h, win.vel.h, target.h) &&
        // A flight is a picture growing or shrinking: it has arrived when its scale has too.
        (win.flight === null || !moving)
      ) {
        win.rect = { ...target };
        win.vel = { ...ZERO_RECT };
        win.target = null;
        const arrive = win.onArrive;
        win.onArrive = null;
        if (win.flight === "in") {
          win.flight = null;
          this.#dirtyView = true;
        }
        // Minimized, or grown back from it: its page is live again, at the zoom it now has.
        if (win.miniMotion !== null) {
          win.miniMotion = null;
          this.#dirtyView = true;
        }
        if (this.#phase === "open") this.#save();
        arrive?.();
        return moving;
      }
      return true;
    }
    return moving;
  }

  /** The pose this frame (#write draws it). True while it lasts, or waits for its cue; at its end it is gone. */
  #stepPose(win: Win, now: number): boolean {
    const pose = win.pose!;
    if (pose.start === null) return true;
    const t = pose.motion.ms <= 0 ? 1 : (now - pose.start - pose.delay) / pose.motion.ms;
    if (t < 1) {
      win.posed = poseAt(pose.motion, Math.max(0, t), pose.from);
      return true;
    }
    win.pose = null;
    win.posed = null;
    win.written = "";
    return false;
  }

  /**
   * A thrown window: momentum that fades until it slows enough to settle.
   * Meeting an edge ends the coast — the window rests against that edge,
   * and the spring that takes it there starts with the speed it bounced
   * off at, so it visibly rebounds and comes back to lie flush.
   */
  #coast(win: Win, dt: number): void {
    // It may coast as far as the card's edges.
    const reach = this.#reach();
    // It slows as the person set the glide to (the Feel settings' deceleration).
    const tau = glideTauFor(this.#host.variants().deceleration);
    const vx = glideDecay(win.vel.x, dt, tau);
    const vy = glideDecay(win.vel.y, dt, tau);
    let x = win.rect.x + vx * dt;
    let y = win.rect.y + vy * dt;
    const maxX = reach.x + Math.max(0, reach.w - win.rect.w);
    const maxY = reach.y + Math.max(0, reach.h - win.rect.h);
    const hitX = x < reach.x || x > maxX;
    const hitY = y < reach.y || y > maxY;
    x = clamp(x, reach.x, maxX);
    y = clamp(y, reach.y, maxY);
    win.rect = { ...win.rect, x, y };
    if (hitX || hitY) {
      win.coasting = false;
      // Where the rest of the throw was headed, pinned to the edge it met.
      const aim = { ...win.rect, x: hitX ? x : x + glideReach(vx, tau), y: hitY ? y : y + glideReach(vy, tau) };
      win.vel = { ...win.vel, x: hitX ? -vx * BOUNCE_RESTITUTION : vx, y: hitY ? -vy * BOUNCE_RESTITUTION : vy };
      win.target = this.#rest(win, aim);
      return;
    }
    win.vel = { ...win.vel, x: vx, y: vy };
    if (Math.hypot(vx, vy) < GLIDE_STOP_SPEED) {
      win.coasting = false;
      // Where it stopped, pulled onto whatever edge it came to rest beside.
      win.target = this.#rest(win, win.rect);
    }
  }

  // ── Drawing and reporting ──────────────────────────────────────────────

  #render(): void {
    if (this.#destroyed) return;
    const now = performance.now();
    // A layout looked at: a window taken in hand puts it away; while it lasts, its cover is the whole stage, as that is now.
    if (this.#previewKind !== null && this.#gesture !== null) this.#dropPreview();
    // (Only while it draws ghosts: the layout the desk is in, unturned, keeps the pages live.)
    if (this.#previewKind !== null) this.#coverPreview();
    let drawersMoving = false;
    for (const win of this.#wins.values()) if (this.#stepDrawer(win, now)) drawersMoving = true;
    // A mask being edited: its page shown around the region, and its bar,
    // are drawn over the desk, above every window — a cover (clearCovers says when it can be seen).
    const editing = this.#editing === null ? undefined : this.#wins.get(this.#editing);
    if (editing !== undefined && editing.mask !== null) {
      const page = this.#editPage(editing);
      const bar = this.#editBar(page);
      const x = Math.min(page.x, bar.x);
      const y = Math.min(page.y, bar.y);
      this.#covers.set("maskedit", { x, y, w: Math.max(page.x + page.w, bar.x + bar.w) - x, h: Math.max(page.y + page.h, bar.y + bar.h) - y });
    } else {
      if (editing === undefined && this.#editing !== null) this.#editing = null;
      this.#covers.delete("maskedit");
    }
    const frames = new Map<string, Rect>();
    for (const tabId of this.#order) frames.set(tabId, this.#shownRect(this.#wins.get(tabId)!));
    // The parked windows peeking up at the desk's foot cover no window under them: over a live page there, main's
    // shelf view draws them (shelfOver), and they are drawn (stills) meanwhile.
    const lowered = new Set(this.#loweredShelf());
    const shelfOver = this.#shelfOverLive(lowered);
    const gesture = this.#gesture;
    const zone = gesture?.zone ?? null;
    // An armed zone is drawn by the shell too; pages under it must give way to it.
    let order = zone === null ? this.#order : [...this.#order.slice(0, -1), "\u0000zone", ...this.#order.slice(-1)];
    if (zone !== null) frames.set("\u0000zone", tileRect(zone, this.#usable()));
    // So must what is drawn over the desk above every window: a card beside the sidebar, the Bar's tooltips.
    const covers = new Map(this.#covers);
    // A window just masked: the rest of it fades from around its region, over whatever it stood on.
    const fade = this.#maskFade;
    if (fade !== null && (now >= fade.until || !this.#wins.has(fade.tabId))) {
      this.#maskFade = null;
      this.#dirtyView = true;
    } else if (fade !== null) covers.set("\u0000maskfade", fade.from);
    // A stacked one stands among the windows, under those brought in front of it (stackCover).
    if (covers.size > 0) {
      order = this.#withStacked(order, covers);
      for (const [key, rect] of covers) {
        if (!this.#stacked.has(key)) order.push(`\u0000cover:${key}`);
        frames.set(`\u0000cover:${key}`, rect);
      }
    }
    // A drawer out, or about to come out, is its window's, just under it in the stack (it comes from behind it): the
    // pages under it give way, never its own, which its slot overlaps while a window it pushes down slides.
    order = order.flatMap((id) => {
      const win = this.#wins.get(id);
      if (win === undefined || !this.#drawerActive(win)) return [id];
      frames.set(`\u0000drawer:${id}`, this.#drawerSlot(win));
      return [`\u0000drawer:${id}`, id];
    });
    const uncovered = uncoveredWindows(
      order.filter((id) => !lowered.has(id)),
      frames,
    );
    // The same without the covers main's notch view lies over (the nub's tooltip): a window given way only to them is
    // still under that view, which stays over its still rather than going from under the pointer (#checkNotch).
    const notchCovers = [...covers.keys()].filter((key) => this.#notchCovers.has(key)).map((key) => `\u0000cover:${key}`);
    const notchClear = notchCovers.length === 0 ? null : uncoveredWindows(order.filter((id) => !lowered.has(id) && !notchCovers.includes(id)), frames);
    this.#underNotchView.clear();
    // (The shelf's own, against everything: it is the top of the stack, under only what the shell draws over the desk.)
    const shelfUncovered = uncoveredWindows(order, frames);
    for (const id of lowered) if (shelfUncovered.has(id)) uncovered.add(id);
    for (const win of this.#wins.values()) {
      // Back at its whole page, at rest: the window is its live page again (main gives the page back its own size then).
      if (win.unmasking !== null && win.target === null && !win.coasting) {
        win.unmasking = null;
        this.#dirtyView = true;
      }
      this.#latchGrowth(win, now);
      this.#latchShrink(win);
      this.#followHold(win, now);
      // (A parked window under main's shelf view wants its still: that view shows it.)
      const wants = !uncovered.has(win.tabId) || this.#wantsStillForMotion(win) || (shelfOver && lowered.has(win.tabId));
      if (wants) {
        // Only a still asked for from now on will do: ask at once, however recently one was.
        const began = win.wantStillSince === null;
        win.wantStillSince ??= this.#gesture?.startedAt ?? now;
        if (!this.#fresh(win)) this.#queueCapture(win.tabId, began);
      } else {
        win.wantStillSince = null;
      }
      const native = this.#host.hasLivePage(win.tabId);
      // A mask being edited is drawn at once: main shows its whole page meanwhile, into a view sized for that, never over the region's box.
      // So is a window growing back from its mask: live, its page would be shown at every size it passes through.
      // So is a window shrinking into minimized: its page is laid out at the size it ends at. (Growing back from it, it is live: growTo.)
      // So is a parked window while main's shelf view draws it over a live page (its still is what that view shows).
      // So is one drawn as a row or a tile over the column (a page is no row), in hand or on its way into it.
      const forced =
        win.flight !== null ||
        (this.#gesture?.kind === "spawn" && this.#gesture.tabId === win.tabId) ||
        win.dock !== null ||
        (this.#gesture?.tabId === win.tabId && this.#gesture.morph !== null) ||
        this.#editing === win.tabId ||
        win.unmasking !== null ||
        win.miniMotion === "in" ||
        (shelfOver && lowered.has(win.tabId));
      const drawn = !native || forced || (wants && this.#fresh(win));
      if (drawn && native && !forced && notchClear?.has(win.tabId) === true && !this.#wantsStillForMotion(win)) this.#underNotchView.add(win.tabId);
      const grow = win.growTo;
      // Drawn growing, or grown: its still is of its page laid out at the box it grows to, or one is on its way.
      if (drawn && grow !== null && (win.still?.at ?? Number.NEGATIVE_INFINITY) < grow.since) this.#queueCapture(win.tabId, false);
      // Live again in the box it grew to: its page is let go a frame from now, once main has shown it there (#latchGrowth).
      if (!drawn && grow !== null && win.target === null) this.#kick();
      if (drawn !== win.drawn) {
        win.drawn = drawn;
        this.#dirtyView = true;
        // Its page down, main hears the pointer leave it no more: the shell's own word on it stands.
        const hover = this.#drawerHover.get(win.tabId);
        if (drawn && hover !== undefined && (hover.page || hover.top || hover.near)) this.#noteDrawerHover(win.tabId, { page: false, top: false, near: false });
      }
      this.#write(win);
    }
    // Windows of a group the desk has passed from: each goes once its still stands in for it — into the group's row on
    // its own, or, dismissed where they stand, with the rest of its group once every one of them is ready.
    const dismissals = new Map<string, { groupId: string; exit: PosedExit; tabIds: string[]; ready: boolean }>();
    for (const [tabId, departing] of [...this.#departing]) {
      const win = this.#wins.get(tabId);
      const ready = win === undefined || win.drawn || now - departing.since >= SWITCH_STILL_WAIT_MS || this.#coveredByArrival(win);
      if (isPosedExit(departing.exit)) {
        const key = `${departing.groupId}\u0000${departing.exit}`;
        const group = dismissals.get(key) ?? { groupId: departing.groupId, exit: departing.exit, tabIds: [], ready: true };
        group.tabIds.push(tabId);
        group.ready &&= ready;
        dismissals.set(key, group);
        continue;
      }
      if (!ready) continue;
      this.#departing.delete(tabId);
      if (win !== undefined) this.#departFor(win, departing);
    }
    for (const group of dismissals.values()) {
      if (!group.ready) continue;
      this.#dismiss(group.groupId, group.exit, group.tabIds, now);
      // (Live arrival: dismissed, a window is drawn from now on — its page comes down in this render's layout, not the
      // next frame's, under the page come in.)
      if (this.#host.liveArrival?.() === true)
        for (const tabId of group.tabIds) {
          const win = this.#wins.get(tabId);
          if (win !== undefined && !win.drawn) {
            win.drawn = true;
            this.#dirtyView = true;
          }
        }
    }
    this.#checkCovers();
    this.#checkNotch();
    this.#checkShelf();
    this.#checkLive();
    if (this.#dirtyView) this.#emit();
    this.#report();
    this.#flushCaptures();
    this.#focusPending();
    if (drawersMoving) this.#kick();
    for (const listener of this.#renderedListeners) listener();
  }

  // ── The Drawer frame ───────────────────────────────────────────────────

  /**
   * A window's room above it on the desk: as much of its drawer as comes out
   * without moving it. The desk's top bounds it, and so does the foot of a
   * window sitting wholly above it over the strip above it, the desk's gap
   * kept from it — wherever the two stand in the stack: over this one, it
   * would lie over the drawer as it lies over the window (the window above
   * in a split one above the other, in use); under it, the drawer would
   * slide out over its foot and make a still of it for as long as it was
   * out. So the window below in such a split has no room, whichever of the
   * two is in use: its drawer pushes it down, as a drawer at the desk's top
   * edge does. A window lying over this one's top from above (a cascade)
   * bounds nothing, over it in the stack or under: the drawer comes out
   * where it is, hidden where that window hides the window itself — and a
   * press on it, which brings the window to the top, moves nothing. Nor
   * does any window bound a drawer free of them (`drawer.free`: carried out
   * with the drawer out, until the drawer is next in, or they bound it no
   * more): the drawer stays under the pointer over whatever it crosses, and
   * let go under another window nothing jumps — the drawer goes in where
   * it is, and comes out pushing the window down from then on. (Until
   * 2026-10-10 only the desk's top counted: the drawer of the window below
   * came out under the one above, hidden where that one was in use.)
   */
  #drawerRoom(win: Win): number {
    return this.#roomAbove(win, !win.drawer.free);
  }

  /** The room above a window: under the desk's top and, `bound`, under the windows wholly above it (#drawerRoom). */
  #roomAbove(win: Win, bound: boolean): number {
    let room = win.rect.y - this.#usable().y;
    if (room <= 0 || !bound) return Math.max(0, room);
    const strip: Rect = { x: win.rect.x, y: win.rect.y - DRAWER_H - DESK_GAP, w: win.rect.w, h: DRAWER_H + DESK_GAP };
    for (const id of this.#order) {
      if (id === win.tabId) continue;
      const other = this.#wins.get(id)!;
      if (other.flight !== null || other.closing || other.mini?.parked === true) continue;
      // (Its own box, not the one it is shown in: pushed down by its own drawer, its foot stays where it is.)
      const foot = other.rect.y + other.rect.h;
      if (foot > win.rect.y || !rectsOverlap(other.rect, strip)) continue;
      room = Math.min(room, win.rect.y - foot - DESK_GAP);
      if (room <= 0) return 0;
    }
    return room;
  }

  /** How far its drawer has pushed the window down now: what the drawer needs past the room above it, as far as it is out. */
  #drawerShift(win: Win): number {
    return win.drawer.t === 0 ? 0 : win.drawer.t * Math.max(0, DRAWER_H - this.#drawerRoom(win));
  }

  /**
   * The window where it is shown: its box, pushed down by its drawer — and cut
   * there at its own foot, so it reaches over nothing below it (the window
   * under it in a split one above the other, which one of the two would have
   * been the still of, as long as the drawer was out).
   */
  #shownRect(win: Win): Rect {
    const shift = this.#drawerShift(win);
    return shift === 0 ? win.rect : { ...win.rect, y: win.rect.y + shift, h: Math.max(1, win.rect.h - shift) };
  }

  /** Where its drawer stands all the way out, in the stage. */
  #drawerSlot(win: Win): Rect {
    const push = Math.max(0, DRAWER_H - this.#drawerRoom(win));
    return { x: win.rect.x, y: win.rect.y + push - DRAWER_H, w: win.rect.w, h: DRAWER_H };
  }

  /** Its drawer is out, on its way, or waiting to come out: it covers what is under it. */
  #drawerActive(win: Win): boolean {
    return win.drawer.t > 0 || win.drawer.target === 1 || win.drawer.waitingSince !== null;
  }

  /** Its drawer pushes it down (it has less room above it than the drawer needs): its page is cut short at its own foot. */
  #drawerPastFoot(win: Win): boolean {
    return this.#drawerRoom(win) < DRAWER_H;
  }

  /** Its page is held at its own size (DeskZoomedPage at zoom 1): its drawer pushes it down, its view cut short at its foot, or did a moment ago. */
  #drawerHeld(win: Win, now: number): boolean {
    if (win.mask !== null || win.mini !== null) return false;
    return ((win.drawer.t > 0 || win.drawer.target === 1) && this.#drawerPastFoot(win)) || now < win.drawer.holdUntil;
  }

  /** The window has a drawer now: the Drawer frame, on the open desk, at rest in it (not masked, flying or closing; parked, only while raised). */
  #hasDrawer(win: Win): boolean {
    if (this.#phase !== "open") return false;
    if (win.mask !== null || win.unmasking !== null || win.flight !== null || win.closing || !win.framed) return false;
    if (win.mini?.parked === true && this.#raised !== win.tabId) return false;
    return this.#editing !== win.tabId && this.#selecting !== win.tabId;
  }

  /**
   * Whether its drawer is wanted out. With room for it above the window
   * (#drawerRoom: clear of the desk's top and of the windows above it):
   * while the pointer is anywhere on the window, or it is in use. With less
   * (it would push the window down): only for the pointer at the window's
   * top — its page's top band, or the strip there — or on the drawer
   * itself; and once out, for the pointer anywhere near the page's top
   * (DESK_DRAWER_KEEP), where what the drawer pushed down now is. Its menu
   * up keeps it out, and in hand it stays as it was.
   */
  #drawerWanted(win: Win): boolean {
    if (!this.#hasDrawer(win)) return false;
    if (this.#gesture?.tabId === win.tabId) return win.drawer.target === 1;
    const hover = this.#drawerHover.get(win.tabId) ?? NO_HOVER;
    if (hover.menu) return true;
    const roomy = this.#drawerRoom(win) >= DRAWER_H;
    // (Free of the windows above it since it was carried: out over them for the pointer on it, never for being in use —
    // out for as long as the window was in use, it would leave the one above a picture, dead to the pointer.)
    if (roomy && this.#attended(win.tabId) && !win.drawer.free) return true;
    // (Anything in hand has the pointer: what it was on before says nothing now.)
    if (this.#gesture !== null) return false;
    return hover.strip || (roomy ? hover.window || hover.page : hover.top || (hover.near && win.drawer.target === 1));
  }

  /**
   * The shell's word is that the pointer has left a drawer that pushed its
   * window down: worth a look, not yet a fact, as for the main window's pane
   * toolbar. The window slid its page out from under a resting pointer, so
   * main heard the pointer leave the page, and the shell hears it on the
   * drawer only once it moves. Main reads the OS's pointer: on the drawer, or
   * near the top of the page (DESK_DRAWER_KEEP), the drawer stays out (asked
   * again a linger later); anywhere else, or unknown (Playwright), it goes
   * back in.
   */
  async #askCursor(win: Win): Promise<void> {
    let point: { x: number; y: number } | null = null;
    try {
      point = (await nativeApi()?.getCursorPoint()) ?? null;
    } catch {
      point = null;
    }
    if (this.#destroyed || win.drawer.cursor !== "asking") return;
    const slot = this.#drawerSlot(win);
    const holds = point !== null && containsPoint({ x: slot.x, y: slot.y, w: slot.w, h: DRAWER_H + DESK_DRAWER_KEEP }, this.#toStage(point));
    if (holds) win.drawer.wantedAt = performance.now();
    win.drawer.cursor = holds ? null : "gone";
    this.#kick();
  }

  /** No live page under the window in the stack is under its drawer: it can come out over them. */
  #drawerClear(win: Win): boolean {
    const slot = this.#drawerSlot(win);
    for (const id of this.#order) {
      // (The windows above it lie over its drawer as they lie over it.)
      if (id === win.tabId) return true;
      const other = this.#wins.get(id)!;
      if (!other.drawn && this.#host.hasLivePage(id) && rectsOverlap(this.#shownRect(other), slot)) return false;
    }
    return true;
  }

  /**
   * One window's drawer this frame: wanted out or not (lingering a moment
   * after it was), and eased there. Coming out over live pages, it waits
   * for them to give way to their stills (its slot covers them meanwhile).
   * True while it needs frames.
   */
  #stepDrawer(win: Win, now: number): boolean {
    const drawer = win.drawer;
    const has = this.#hasDrawer(win);
    // Free of the windows above it since it was carried: in, or where they would bound it no more (let go with room
    // above it), they bound it again — before the drawer is judged, so one in use with room stays out.
    if (drawer.free && (drawer.t === 0 || this.#roomAbove(win, true) === this.#roomAbove(win, false))) drawer.free = false;
    if (!has && drawer.t === 0 && drawer.target === 0) {
      drawer.waitingSince = null;
      return now < drawer.holdUntil;
    }
    const wanted = this.#drawerWanted(win);
    if (wanted) {
      drawer.wantedAt = Math.max(drawer.wantedAt, now);
      drawer.cursor = null;
    }
    const lingering = !wanted && has && now - drawer.wantedAt < DRAWER_LINGER_MS;
    // Out and about to go back in, a window it pushed down: where the pointer really is first (#askCursor).
    if (!wanted && !lingering && has && drawer.target === 1 && this.#gesture === null && this.#drawerRoom(win) < DRAWER_H) {
      if (drawer.cursor === null) {
        drawer.cursor = "asking";
        void this.#askCursor(win);
      }
      if (drawer.cursor === "asking") return true;
    }
    const target: 0 | 1 = wanted || lingering ? 1 : 0;
    if (target === 1 && drawer.target === 0) {
      drawer.waitingSince ??= now;
      if (!this.#drawerClear(win) && now - drawer.waitingSince < DRAWER_CLEAR_WAIT_MS) return true;
    } else drawer.waitingSince = null;
    if (target !== drawer.target) {
      drawer.target = target;
      drawer.from = drawer.t;
      drawer.start = now;
      drawer.ms = reducedMotion() ? 0 : (target === 1 ? DRAWER_OUT_MS : DRAWER_IN_MS) * Math.abs(target - drawer.t);
      drawer.waitingSince = null;
      drawer.cursor = null;
    }
    const progress = drawer.ms <= 0 ? 1 : clamp((now - drawer.start) / drawer.ms, 0, 1);
    const was = drawer.t;
    drawer.t = progress >= 1 ? drawer.target : drawer.from + (drawer.target - drawer.from) * EASE_SMOOTH_OUT(progress);
    // Back in from pushing its page past the desk's foot: the page stays held a moment, until its view is whole again.
    if (was > 0 && drawer.t === 0 && win.mask === null && this.#drawerPastFoot(win)) drawer.holdUntil = now + DRAWER_HOLD_MS;
    // (In, free of the windows above it still: a frame more, for them to bound it again and the drawer to be judged.)
    const freeing = drawer.t === 0 && drawer.free;
    return progress < 1 || lingering || now < drawer.holdUntil || freeing;
  }

  /**
   * Whether a live page is under the Bar's idle nub (the view's `notchOver`): main's notch view draws it over the page
   * then — and over its still while it has given way only to what the view lies over.
   */
  #checkNotch(): void {
    const notch = this.#notchRect();
    let over = false;
    if (notch !== null && this.#phase === "open") {
      for (const win of this.#wins.values()) {
        if ((win.drawn && !this.#underNotchView.has(win.tabId)) || !this.#host.hasLivePage(win.tabId)) continue;
        const insets = this.#insets(win);
        if (rectsOverlap(this.#pageBox(win, insets), notch)) over = true;
      }
    }
    if (over === this.#notchOver) return;
    this.#notchOver = over;
    this.#dirtyView = true;
  }

  /** A window's page in the stage: its frame less its frame's insets. */
  #pageBox(win: Win, insets: Insets = this.#insets(win)): Rect {
    const y = win.rect.y + this.#drawerShift(win);
    return { x: win.rect.x + insets.left, y: y + insets.top, w: win.rect.w - insets.left - insets.right, h: win.rect.h - insets.top - insets.bottom };
  }

  /** The parked windows down in the shelf, peeking up (not the raised one, nor one in hand or on its way), left to right. */
  #loweredShelf(): string[] {
    return this.#parked.filter((id) => {
      const win = this.#wins.get(id);
      return win !== undefined && id !== this.#raised && win.flight === null && win.miniMotion === null && this.#gesture?.tabId !== id;
    });
  }

  /** Whether a live page (not the shelf's) is under a parked window down in the shelf. */
  #shelfOverLive(lowered: ReadonlySet<string>): boolean {
    if (this.#phase !== "open" || lowered.size === 0) return false;
    const peeks = [...lowered].map((id) => this.#wins.get(id)!.rect);
    for (const win of this.#wins.values()) {
      if (lowered.has(win.tabId) || win.drawn || !this.#host.hasLivePage(win.tabId)) continue;
      const page = this.#pageBox(win);
      if (peeks.some((peek) => rectsOverlap(page, peek))) return true;
    }
    return false;
  }

  /**
   * The shelf over a live page (the view's `shelf`): where each parked window
   * down in it stands, for main's shelf view to draw them over the page, as
   * nothing the shell draws can be — or null, the shelf being the shell's.
   * Read after the windows have been drawn or not this frame.
   */
  #checkShelf(): void {
    const lowered = this.#loweredShelf();
    const over = this.#shelfOverLive(new Set(lowered));
    const next = over ? lowered.map((tabId) => ({ tabId, rect: { ...this.#wins.get(tabId)!.rect } })) : null;
    const key = next === null ? "" : next.map(({ tabId, rect }) => `${tabId}:${rect.x.toFixed(1)},${rect.y.toFixed(1)},${rect.w.toFixed(1)},${rect.h.toFixed(1)}`).join(" ");
    if (key === this.#shelfKey) return;
    this.#shelfKey = key;
    this.#shelf = next;
    this.#dirtyView = true;
    // Its windows are drawn, or live again, as it comes and goes: a frame more says so.
    this.#kick();
  }

  /** Which covers no live page is under any more (the view's `clearCovers`). */
  #checkCovers(): void {
    const clear = new Set<string>();
    let floatCovered = false;
    for (const [key, rect] of this.#covers) {
      let live = false;
      // (A live page in front of a stacked cover paints over it, as it should.)
      const front = this.#stacked.get(key);
      for (const win of this.#wins.values()) if (!win.drawn && front?.has(win.tabId) !== true && rectsOverlap(this.#shownRect(win), rect)) live = true;
      // (The floating player's picture is live over the windows until it comes down for the cover.)
      if (this.#float !== null && rectsOverlap(this.#float.rect, rect)) {
        floatCovered = true;
        if (this.#float.live) live = true;
      }
      if (!live) clear.add(key);
    }
    if (floatCovered !== this.#floatCovered) {
      this.#floatCovered = floatCovered;
      this.#dirtyView = true;
    }
    const before = this.#clearCovers;
    if (clear.size === before.size && [...clear].every((key) => before.has(key))) return;
    this.#clearCovers = clear;
    this.#dirtyView = true;
  }

  /** The windows wanted awake (#liveWindows), kept: a change is a change of the view (each window's `live`) and of main's report. */
  #checkLive(): void {
    const live = this.#liveWindows();
    const before = this.#live;
    if (live.size === before.size && [...live].every((id) => before.has(id))) return;
    this.#live = live;
    this.#dirtyView = true;
  }

  /**
   * The tabs' windows whose pages the desk wants AWAKE (DeskState.live,
   * docs/spaces.md §2 "Waking"): the window in use, and every window nothing
   * else on the desk lies over and not minimized — a tiled desk is all of
   * them, a cascade its top — and, beside those, a parked window raised into
   * view, a window in hand, and a window the pointer is on (its frame or its
   * drawer). A window coming out is judged where it is going. Not a window
   * on its way out (another group's, going home; one put away): it is
   * going. Main wakes these, the one in use first, and leaves the rest
   * asleep until they are wanted; it never puts one back to sleep. What the
   * shell draws over the desk (a card, the Bar's) is not counted: it comes
   * and goes, and a page under it is to be seen again in a moment.
   */
  #liveWindows(): Set<string> {
    const order: string[] = [];
    const frames = new Map<string, Rect>();
    for (const id of this.#order) {
      const win = this.#wins.get(id)!;
      if (win.flight === "away" || this.#departing.has(id)) continue;
      // (A parked window peeks from the desk's foot over the windows there, which keep their whole pages.)
      if (win.mini?.parked === true && this.#raised !== id) continue;
      order.push(id);
      frames.set(id, win.flight === "in" && win.target !== null ? win.target : this.#shownRect(win));
    }
    const uncovered = uncoveredWindows(order, frames);
    const live = new Set<string>();
    for (const id of order) {
      if (!isTabWindow(id)) continue;
      const win = this.#wins.get(id)!;
      const hover = this.#drawerHover.get(id);
      if (
        id === this.#focused ||
        (uncovered.has(id) && win.mini === null) ||
        this.#raised === id ||
        this.#gesture?.tabId === id ||
        hover?.window === true ||
        hover?.strip === true
      )
        live.add(id);
    }
    return live;
  }

  #spring(): SpringConfig {
    const feel = this.#host.variants().spring;
    return reducedMotion() ? REDUCED_SPRING : feel === "eased" ? EASED_SPRING : SPRING_PRESETS[feel];
  }

  /**
   * The page of a window about to change size held at the layout it has now (Win.hold), unless it is held already —
   * or is one with its own way: a picture (masked), minimized, growing (growTo holds it at the box it grows to), a
   * document, or asleep.
   */
  #holdPage(win: Win, reason: "gesture" | "shrink" | "stage"): void {
    if (!this.#holdFor[reason] || win.hold !== null) return;
    if (!isTabWindow(win.tabId) || win.mask !== null || win.unmasking !== null || win.mini !== null || win.miniMotion !== null || win.growTo !== null) return;
    if (!this.#host.hasLivePage(win.tabId)) return;
    // From the layout its page has now (it may have moved a frame since main was told), as large as the window if larger.
    const laid = win.laid;
    const box = laid === null ? { ...win.rect } : { ...win.rect, w: Math.max(win.rect.w, laid.box.w), h: Math.max(win.rect.h, laid.box.h) };
    const same = laid !== null && Math.abs(box.w - laid.box.w) < 0.5 && Math.abs(box.h - laid.box.h) < 0.5;
    win.hold = { box, zoom: same ? laid.zoom : pageZoom(box, this.#usable(), PAGE_ZOOM_STRENGTH[this.#host.variants().zoom]), reason, since: performance.now(), seen: { w: win.rect.w, h: win.rect.h } };
  }

  /** Every page held for this reason let go: laid out at its window's size now (Win.hold). */
  #releaseHolds(reason: "gesture" | "shrink" | "stage"): void {
    for (const win of this.#wins.values()) if (win.hold?.reason === reason) win.hold = null;
  }

  /**
   * A held page each frame (Win.hold): let go once what held it is over, and laid out again, a step larger, when its
   * window has grown past it — so the view never shows past the page, and a window growing lays it out every
   * HOLD_GROW_STEP px rather than every frame.
   */
  #followHold(win: Win, now: number): void {
    const hold = win.hold;
    if (hold === null) return;
    if (win.growTo !== null || win.mask !== null || win.unmasking !== null || win.mini !== null || win.miniMotion !== null || win.flight !== null) {
      win.hold = null;
      return;
    }
    if (hold.reason === "stage" && now >= this.#stageHeldUntil) {
      if (win.shrinkTo === null || !this.#holdFor.shrink) {
        win.hold = null;
        return;
      }
      hold.reason = "shrink";
    }
    const { rect } = win;
    // Growing toward the layout's edge, laid out again a little before it gets there (HOLD_GROW_LEAD).
    const wider = rect.w > hold.seen.w + 0.5 && rect.w > hold.box.w - HOLD_GROW_LEAD;
    const taller = rect.h > hold.seen.h + 0.5 && rect.h > hold.box.h - HOLD_GROW_LEAD;
    hold.seen = { w: rect.w, h: rect.h };
    // (Now and then, with the switch, at the window's own size while it goes on changing: a long drag still reflows.)
    const reflow = this.#holdReflow && now - hold.since >= HOLD_REFLOW_MS && (Math.abs(rect.w - hold.box.w) > 8 || Math.abs(rect.h - hold.box.h) > 8);
    if (!wider && !taller && !reflow) return;
    const usable = this.#usable();
    const box = {
      x: rect.x,
      y: rect.y,
      // (Never capped at the desk: a window as tall as the desk, growing with it, would be laid out every frame.)
      w: wider ? rect.w + HOLD_GROW_STEP : reflow ? rect.w : hold.box.w,
      h: taller ? rect.h + HOLD_GROW_STEP : reflow ? rect.h : hold.box.h,
    };
    hold.box = box;
    hold.zoom = pageZoom(box, usable, PAGE_ZOOM_STRENGTH[this.#host.variants().zoom]);
    hold.since = now;
  }

  #wantsStillForMotion(win: Win): boolean {
    // A window growing into a larger box (growTo), once it is let go, grows as its live page: its page is laid out at
    // that box already. (Landed, its page held there while it is drawn, it is a window at rest.)
    if (win.growTo !== null && win.target !== null && this.#gesture?.tabId !== win.tabId) return false;
    if (
      win.flight !== null ||
      win.unmasking !== null ||
      win.miniMotion === "in" ||
      this.#selecting === win.tabId ||
      this.#editing === win.tabId ||
      this.#departing.has(win.tabId)
    )
      return true;
    const gesture = this.#gesture;
    const carried = gesture?.tabId === win.tabId ? gesture : null;
    // A parked window rising into view, or going back down, stays live: its page never changes size (main holds it at its zoomed box).
    if (win.mini?.parked === true && carried === null) return false;
    // So does a window settling into a smaller box, let go: its page laid out at every size it passes through.
    if (carried === null && win.shrinkTo !== null) return false;
    if (carried?.kind === "spawn") return true;
    // Drawn as a row or a tile over the column, or growing back from one: a still, in Live too.
    if (win.dock !== null || (carried !== null && carried.morph !== null)) return true;
    // A picture being resized is its still, stretched.
    if (carried?.kind === "resize" && win.mask !== null) return true;
    if (this.#host.variants().motion === "live") return false;
    if (carried?.kind === "move") return true;
    return win.coasting || win.target !== null || win.scale !== 1 || win.tilt !== 0;
  }

  /** Whether a window settles into a smaller box (#shrinking), read as it sets out — and kept until it gets there, or is sent somewhere else. */
  #latchShrink(win: Win): void {
    const target = win.target;
    if (win.shrinkTo !== null && target !== null && sameRect(win.shrinkTo, target, 0.5)) return;
    win.shrinkTo = target !== null && this.#shrinking(win) ? { ...target } : null;
    // Shrinking, its page is held at the box it set out from, the view cutting it, and laid out once where it lands (Win.hold).
    if (win.shrinkTo !== null) this.#holdPage(win, "shrink");
    else if (win.hold?.reason === "shrink") {
      if (this.#stageHeldUntil > performance.now()) win.hold.reason = "stage";
      else win.hold = null;
    }
  }

  /**
   * Settling into a smaller box (a dimension shrinking, none growing: that is
   * growTo's), at its own size and zoom — not a masked or minimized window,
   * one in flight or thrown. It shrinks as its live page, the view resized each
   * frame and the page laid out at each size: never its still scaled down, a
   * picture dead to the pointer until it landed. (Until 2026-10-07 it was.)
   */
  #shrinking(win: Win): boolean {
    const target = win.target;
    if (target === null || win.coasting || win.flight !== null || win.mask !== null || win.mini !== null || win.miniMotion !== null || win.unmasking !== null) return false;
    if (!isTabWindow(win.tabId)) return false;
    return target.w < win.rect.w - 2 || target.h < win.rect.h - 2;
  }

  /** Eased: a timed ease from where the window is to `target`, for as long as what it does takes (EASED_*), its scale along with it in flight. */
  #easeTo(win: Win, target: Rect, now: number): void {
    const resized = Math.abs(target.w - win.rect.w) > 1 || Math.abs(target.h - win.rect.h) > 1;
    const ms = reducedMotion() ? 0 : win.flight === "in" ? EASED_OPEN_MS : win.flight === "away" ? EASED_CLOSE_MS : resized ? EASED_RESIZE_MS : EASED_MOVE_MS;
    win.tween = {
      from: { ...win.rect },
      to: { ...target },
      start: now,
      ms,
      ...(win.flight !== null ? { scale: { from: win.scale, to: win.drawn ? win.lift.scale : 1 } } : {}),
    };
    win.vel = { ...ZERO_RECT };
  }

  /**
   * A beat between the windows of an arrangement, or of a desk coming out:
   * `lead` then `each` per window — or, Eased, the stagger token per window,
   * the whole run of `count` within its total. Seconds.
   */
  #beat(index: number, count: number, lead: number, each: number): number {
    if (this.#host.variants().spring !== "eased") return lead + index * each;
    return (index * Math.min(DURATION_STAGGER_MS, STAGGER_TOTAL_MS / Math.max(1, count))) / 1000;
  }

  /**
   * Whether a window is growing into a larger box (growTo), read as it sets
   * out — and kept until it gets there (and is live there), or is sent somewhere else. Only a
   * tab's live page, at its own size and its own zoom: a masked one, a
   * minimized one and one coming off its mask have their own ways, and a
   * window in hand or in flight is a picture anyway.
   */
  #latchGrowth(win: Win, now: number): void {
    const target = win.target;
    const latched = win.growTo;
    if (latched !== null && target !== null && sameRect(latched.to, target, 0.5)) return;
    // There, but drawn (a card, a tooltip, a window over it): its page stays
    // laid out at the box it grew to until the window is live in it. Let go
    // while its view is down, the page would go back to the size it set out
    // at — a hidden view's new size never reaches its page — and the window
    // would be that, blown up to the box, in every still and when it is shown.
    if (
      latched !== null &&
      target === null &&
      win.drawn &&
      win.flight === null &&
      win.mask === null &&
      win.unmasking === null &&
      win.mini === null &&
      Math.abs(win.rect.w - latched.to.w) < 0.5 &&
      Math.abs(win.rect.h - latched.to.h) < 0.5
    )
      return;
    win.growTo = null;
    if (
      target === null ||
      win.flight !== null ||
      win.coasting ||
      win.mask !== null ||
      win.unmasking !== null ||
      win.mini !== null ||
      win.miniMotion === "in" ||
      this.#gesture?.tabId === win.tabId ||
      !isTabWindow(win.tabId) ||
      !this.#host.hasLivePage(win.tabId)
    )
      return;
    if (target.w <= win.rect.w + 2 && target.h <= win.rect.h + 2) return;
    win.growTo = { from: { ...win.rect }, to: { ...target }, since: now };
    // Drawn as it sets out, its still is of the smaller window: one of the page laid out at `to`, at once.
    if (win.drawn) this.#queueCapture(win.tabId, true);
    this.#dirtyView = true;
  }

  /** A growing window held inside where it set out from and where it is going: its springs stop at the edge they would pass. */
  #keepInGrowth(win: Win, grow: { from: Rect; to: Rect }): void {
    const { from, to } = grow;
    const left = Math.min(from.x, to.x);
    const top = Math.min(from.y, to.y);
    const right = Math.max(from.x + from.w, to.x + to.w);
    const bottom = Math.max(from.y + from.h, to.y + to.h);
    let { x, y, w, h } = win.rect;
    const vel = { ...win.vel };
    if (x < left) {
      w -= left - x;
      x = left;
      vel.x = 0;
    }
    if (y < top) {
      h -= top - y;
      y = top;
      vel.y = 0;
    }
    if (x + w > right) {
      w = right - x;
      vel.w = 0;
    }
    if (y + h > bottom) {
      h = bottom - y;
      vel.h = 0;
    }
    win.rect = { x, y, w: Math.max(1, w), h: Math.max(1, h) };
    win.vel = vel;
  }

  #fresh(win: Win): boolean {
    const shows = stillShows(win.still, win.mask ?? win.unmasking?.mask ?? null);
    // Its mask being edited, or coming off, only a still of the whole page will do.
    if ((this.#editing === win.tabId || win.unmasking !== null) && shows !== "page") return false;
    return win.wantStillSince !== null && win.paintedAt >= win.wantStillSince - STILL_GRACE_MS && shows !== "none";
  }

  /** Position one window's element, only when something about it changed. */
  #write(win: Win): void {
    const el = win.el;
    if (el === null) return;
    const { x, w, h } = win.rect;
    // (Pushed down by its drawer, the window is drawn there: its shadow, its clip and its page with it.)
    const y = win.rect.y + this.#drawerShift(win);
    // Posed (going or coming as the desk passes: lib/desk/space-switch.ts), its still is drawn so, about its anchor.
    const posed = win.posed;
    const transformed = this.#transformed(win);
    // A row or a tile over the column, or growing back from one, is over the sidebar as it is: nothing of it is cut.
    const morphed = win.dock !== null || (this.#gesture?.tabId === win.tabId && this.#gesture.morph !== null);
    const origin = posed === null ? win.origin : this.#poseOrigin(win, x, y);
    const transform =
      posed !== null
        ? this.#poseTransform(win, posed, x, y)
        : transformed
          ? `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${win.tilt.toFixed(3)}deg) scale(${win.scale.toFixed(4)})`
          : `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    const poseKey = posed === null ? "" : `${posed.opacity.toFixed(3)}:${posed.blur.toFixed(2)}`;
    const reveal = win.unmasking === null ? null : this.#revealBox(win, win.unmasking);
    const revealKey = reveal === null ? "" : `${reveal.x.toFixed(1)},${reveal.y.toFixed(1)},${reveal.w.toFixed(1)},${reveal.h.toFixed(1)}`;
    // Nothing of a window falls past the desk's foot: its shadow there would darken the surface's gutter, which the
    // Bar's nub rises out of, and the nub would stand out from the edge it is cut from. A window peeking from the
    // foot (parked) is cut off there too, its page's view with it (#report). Under the nub, the nub is a hole
    // through it (setNotchShape). Its shadow stops at the desk's other edges as well: the shell around the desk, the
    // sidebar and the gutter, lies above it. There only the shadow is cut, never the window, which a live page
    // would still paint past. (Lifted, flying or turned, it passes over the edges as it is.)
    const { width: stageW, height: stageH } = this.#stageBox;
    // (Pushed down by its drawer, it is cut at its own foot as well: it reaches over nothing below it.)
    const bottom = y > win.rect.y ? Math.min(stageH, win.rect.y + h) : stageH;
    const foot = transformed || morphed || stageH <= 0 ? null : bottom - y;
    const reach = (room: number): number => Math.min(CLIP_MARGIN, Math.max(0, room));
    const sides: ClipReach = { top: reach(y), left: reach(x), right: reach(stageW - x - w) };
    // Where the clip reaches one of the desk's corners, it is rounded as the desk is there: a window filling the desk
    // fills it to its curve, and neither its focus ring nor its shadow shows past it.
    const radii = this.#cornerRadii(x, y, w, sides);
    const round =
      radii.tl + radii.tr + radii.br + radii.bl === 0 ? "" : ` round ${radii.tl.toFixed(1)}px ${radii.tr.toFixed(1)}px ${radii.br.toFixed(1)}px ${radii.bl.toFixed(1)}px`;
    const clip =
      foot === null
        ? ""
        : (this.#notchClip(win, y, foot, sides, radii) ??
          `inset(${(-sides.top).toFixed(1)}px ${(-sides.right).toFixed(1)}px ${(h - foot).toFixed(1)}px ${(-sides.left).toFixed(1)}px${round})`);
    // Its drawer: how far out (the strip's own slide, CSS), and whether it would push the window down (the strip at its top brings it out then).
    const drawer = win.mask === null;
    const tight = drawer && this.#drawerRoom(win) < DRAWER_H;
    // (Whether it is out at all too: the last frame of its going in can round to the same thousandth as all the way in.)
    const drawerKey = drawer ? `${win.drawer.t.toFixed(3)}:${win.drawer.t > 0 ? "out" : "in"}:${tight ? "tight" : "roomy"}` : "";
    const key = `${transform}|${w.toFixed(1)}|${h.toFixed(1)}|${origin.x.toFixed(0)},${origin.y.toFixed(0)}|${revealKey}|${clip}|${drawerKey}|${poseKey}`;
    if (key === win.written) return;
    win.written = key;
    if (drawer) {
      el.style.setProperty("--drawer-t", win.drawer.t.toFixed(3));
      el.dataset["drawerRoom"] = tight ? "tight" : "roomy";
      if (win.drawer.t > 0) el.dataset["drawerOut"] = "";
      else delete el.dataset["drawerOut"];
    } else if (el.dataset["drawerRoom"] !== undefined) {
      el.style.removeProperty("--drawer-t");
      delete el.dataset["drawerRoom"];
      delete el.dataset["drawerOut"];
    }
    el.style.clipPath = clip;
    el.style.transform = transform;
    el.style.width = `${w.toFixed(1)}px`;
    el.style.height = `${h.toFixed(1)}px`;
    el.style.transformOrigin = `${origin.x.toFixed(0)}px ${origin.y.toFixed(0)}px`;
    // (Its opacity and blur are the pose's alone while it lasts: the stylesheet's own fades and transitions stand aside.)
    if (posed !== null) {
      el.dataset["switching"] = "";
      el.style.opacity = posed.opacity.toFixed(3);
      el.style.filter = posed.blur > 0.05 ? `blur(${posed.blur.toFixed(2)}px)` : "";
    } else if (el.dataset["switching"] !== undefined) {
      delete el.dataset["switching"];
      el.style.removeProperty("opacity");
      el.style.removeProperty("filter");
    }
    if (reveal !== null) {
      el.style.setProperty("--reveal-x", `${reveal.x.toFixed(1)}px`);
      el.style.setProperty("--reveal-y", `${reveal.y.toFixed(1)}px`);
      el.style.setProperty("--reveal-w", `${reveal.w.toFixed(1)}px`);
      el.style.setProperty("--reveal-h", `${reveal.h.toFixed(1)}px`);
    } else if (win.revealed) {
      for (const name of ["--reveal-x", "--reveal-y", "--reveal-w", "--reveal-h"]) el.style.removeProperty(name);
    }
    win.revealed = reveal !== null;
  }

  /** Drawn other than as its box: posed as the desk passes, or a drawn window grown or turned (carried, lifted). */
  #transformed(win: Win): boolean {
    return win.posed !== null || (win.drawn && (win.scale !== 1 || win.tilt !== 0));
  }

  /** Where a posed window's scale and tilt are about, from its own corner: its centre, or the desk's centre, foot or top. */
  #poseOrigin(win: Win, x: number, y: number): Point {
    const anchor = win.pose?.motion.anchor ?? "own";
    const { width, height } = this.#stageBox;
    if (anchor === "own") return { x: win.rect.w / 2, y: win.rect.h / 2 };
    return { x: width / 2 - x, y: anchor === "desk" ? height / 2 - y : anchor === "foot" ? height - y : -y };
  }

  /** A posed window's transform: drifted toward the desk's middle and dropped, then tipped back (in perspective) and scaled about its anchor. */
  #poseTransform(win: Win, posed: Pose, x: number, y: number): string {
    const { width, height } = this.#stageBox;
    const dx = (width / 2 - (x + win.rect.w / 2)) * posed.toward;
    const dy = (height / 2 - (y + win.rect.h / 2)) * posed.toward + posed.drop;
    const tilt = Math.abs(posed.tilt) < 0.001 ? "" : ` perspective(1200px) rotateX(${posed.tilt.toFixed(3)}deg)`;
    return `translate3d(${(x + dx).toFixed(2)}px, ${(y + dy).toFixed(2)}px, 0)${tilt} scale(${posed.scale.toFixed(4)})`;
  }

  /**
   * Where the whole page stands for a window growing back from its mask,
   * from its page area's corner: from where the region was shown (at its
   * scale), to where the page lands (at its own), as far as the window has
   * grown between the two — so the region stays put as the page is
   * revealed around it, and nothing in it is stretched to the window.
   */
  #revealBox(win: Win, unmasking: Unmasking): Rect {
    const insets = this.#insets(win);
    const page = { x: win.rect.x + insets.left, y: win.rect.y + insets.top, w: win.rect.w - insets.left - insets.right, h: win.rect.h - insets.top - insets.bottom };
    const { mask, from, scale, to } = unmasking;
    const growth = (now: number, start: number, end: number): number => (Math.abs(end - start) < 1 ? 1 : clamp((now - start) / (end - start), 0, 1));
    const t = Math.abs(to.w - from.w) >= Math.abs(to.h - from.h) ? growth(page.w, from.w, to.w) : growth(page.h, from.h, to.h);
    const start = { x: from.x - mask.x * scale, y: from.y - mask.y * scale, w: mask.pageWidth * scale, h: mask.pageHeight * scale };
    const between = (a: number, b: number): number => a + (b - a) * t;
    return {
      x: between(start.x, to.x) - page.x,
      y: between(start.y, to.y) - page.y,
      w: between(start.w, to.w),
      h: between(start.h, to.h),
    };
  }

  /** The live pages to main, bottom to top, and which views are desk windows (and masked). Nothing before the start. */
  #report(): void {
    const api = nativeApi();
    if (api === null || !this.#started) return;
    const { left, top } = this.#stageBox;
    // The desk first: a masked page's view is placed only once main has its mask.
    this.#reportDesk(api);
    const views: Array<{ tabId: string; bounds: { x: number; y: number; width: number; height: number }; follow?: ViewFollow }> = [];
    const now = performance.now();
    // (With the switch, rounded as main rounds a box it carries with the window: ViewFollow.)
    const round = this.#followMain ? followRound : Math.round;
    for (const tabId of this.#order) {
      const win = this.#wins.get(tabId)!;
      if (win.drawn) continue;
      const insets = this.#insets(win);
      const y = round(top + win.rect.y + this.#drawerShift(win) + insets.top);
      // Peeking from the desk's foot, its view is cut short at the desk's edge, and pushed down by its drawer, at its own
      // foot (or the desk's): main shows the top of its page.
      const shifted = this.#drawerShift(win) > 0;
      const foot = round(top + (shifted ? Math.min(this.#stageBox.height, win.rect.y + win.rect.h - insets.bottom) : this.#stageBox.height));
      // Growing, its view is never larger than the page it is laid out at (growTo): one dimension may be shrinking meanwhile.
      const grow = win.growTo?.to ?? null;
      const width = round(win.rect.w - insets.left - insets.right);
      const height = round(win.rect.h - insets.top - insets.bottom);
      const grown = grow === null ? height : round(grow.h - insets.top - insets.bottom);
      const bounds = {
        x: round(left + win.rect.x + insets.left),
        y,
        width: Math.max(1, grow === null ? width : Math.min(width, round(grow.w - insets.left - insets.right))),
        height: Math.max(1, Math.min(height, grown, foot - y)),
      };
      const follow = this.#followMain ? this.#follow(win, now) : null;
      views.push(follow === null ? { tabId, bounds } : { tabId, bounds, follow });
    }
    // (With the switch, the size laid out for is part of the word: a resize that moved no box still says what it is for.)
    const at = this.#followMain ? this.#stageFor : null;
    const payload =
      views.map(({ tabId, bounds, follow }) => `${tabId}:${bounds.x}:${bounds.y}:${bounds.width}:${bounds.height}${follow === undefined ? "" : "~"}`).join(" ") +
      (at === null ? "" : `@${at.width}x${at.height}`);
    if (payload !== this.#sentLayout) {
      this.#sentLayout = payload;
      api.setLayout(at === null ? { views, stacked: true } : { views, stacked: true, for: { ...at } });
    }
  }

  /**
   * How a live window's page box follows the OS window's size until this engine's next layout (ViewFollow): the box
   * #report gives it, unrounded, and how each edge moves per px the window's content grows — as measure() would carry
   * it (rescaleRect over the desk's usable box: a window filling the desk grows px for px, one beside another keeps its
   * share and the gutter between them). The desk's own insets from the window's edges (the sidebar, the gutters) are
   * taken to hold, as they do while only the window's size changes. Null — main waits for the next layout, as it did
   * before the switch — for every window that is not simply at rest: masked, minimized, zoomed (main would have to
   * zoom it afresh), growing, held, moving, in hand, flying, closing, in the dock, posed, or pushed down by its drawer;
   * and while the desk is not open.
   */
  #follow(win: Win, now: number): ViewFollow | null {
    if (
      this.#phase !== "open" ||
      this.#gesture !== null ||
      !isTabWindow(win.tabId) ||
      win.mask !== null ||
      win.mini !== null ||
      win.miniMotion !== null ||
      win.target !== null ||
      win.tween !== null ||
      win.coasting ||
      win.flight !== null ||
      win.growTo !== null ||
      win.shrinkTo !== null ||
      win.hold !== null ||
      win.unmasking !== null ||
      win.closing ||
      win.dock !== null ||
      win.pose !== null ||
      win.posed !== null ||
      this.#drawerShift(win) !== 0 ||
      this.#zoomedPage(win, now) !== null
    )
      return null;
    const { left, top } = this.#stageBox;
    const usable = this.#usable();
    const insets = this.#insets(win);
    const sx = 1 / Math.max(1, usable.w + DESK_GAP);
    const sy = 1 / Math.max(1, usable.h + DESK_GAP);
    return {
      x: left + win.rect.x + insets.left,
      y: top + win.rect.y + insets.top,
      width: win.rect.w - insets.left - insets.right,
      height: win.rect.h - insets.top - insets.bottom,
      kx: (win.rect.x - usable.x) * sx,
      ky: (win.rect.y - usable.y) * sy,
      kw: (win.rect.w + DESK_GAP) * sx,
      kh: (win.rect.h + DESK_GAP) * sy,
      // (Cut at the desk's foot as #report cuts it.)
      foot: top + this.#stageBox.height,
    };
  }

  /**
   * Which views are desk windows, which of them are wanted awake (`live`), the space they are of, the grab key,
   * whether a tab's row in the sidebar is hovered, and the masked and zoomed pages. Main never hears of a desk before
   * its engine has started (a DeskState is only ever this report), and ignores one that does not hold up.
   */
  #reportDesk(api: NonNullable<ReturnType<typeof nativeApi>>): void {
    const grab = this.#host.variants().grab;
    // (No `dock` since 2026-10-09: the dock is the sidebar's column, beside the desk, never over a page for main to watch.)
    const masks: DeskMaskedPage[] = [];
    // Passing to another group, both groups' windows are out a moment: the
    // group come to the desk first, the one leaving after (waiting for its
    // still, or on its way home), within main's limit.
    const leaving = (id: string): boolean => this.#departing.has(id) || this.#wins.get(id)?.flight === "away";
    const leavingLast = (ids: readonly string[]): string[] => [...ids.filter((id) => !leaving(id)), ...ids.filter(leaving)];
    for (const tabId of leavingLast(this.#order)) {
      const win = this.#wins.get(tabId)!;
      if (win.mask === null) continue;
      if (this.#editing === tabId) {
        // Its mask being edited: the whole page, at the scale it is shown at,
        // for its still — but no larger than a still is kept (a small region
        // enlarged would ask for a page many screens wide), its shape kept.
        const page = this.#editPage(win);
        const fit = Math.min(1, MAX_DESK_STILL_WIDTH / Math.max(page.w, page.h));
        masks.push({ tabId, mask: wholeDeskMask(win.mask), width: Math.max(1, Math.round(page.w * fit)), height: Math.max(1, Math.round(page.h * fit)) });
        continue;
      }
      const size = this.#maskShownAt(win);
      masks.push({ tabId, mask: win.mask, width: size.w, height: size.h });
    }
    // A window on its way into the inventory is drawn, with no page to grab.
    masks.splice(MAX_DESK_WINDOWS);
    // Pages zoomed (minimized, or for their window's share of the desk) or held at a box (#zoomedPage).
    const now = performance.now();
    const zoomed: DeskZoomedPage[] = [];
    for (const tabId of leavingLast(this.#order)) {
      const win = this.#wins.get(tabId)!;
      const page = this.#zoomedPage(win, now);
      if (page !== null) zoomed.push(page);
      // (What its page is laid out for now, live: where a hold of it starts — Win.hold.)
      if (!win.drawn && win.hold === null && win.mini === null && win.mask === null) win.laid = { box: { ...(win.growTo?.to ?? win.rect) }, zoom: page?.zoom ?? 1 };
    }
    zoomed.splice(MAX_DESK_WINDOWS);
    const dockHover = this.#dockHover;
    const undoKey = this.#undoKey;
    const cycleKey = this.#cycleKey;
    // Main hears of tabs' windows only: a document has no page of its own.
    const tabIds = leavingLast(this.#staying().filter(isTabWindow)).slice(0, MAX_DESK_WINDOWS);
    // The pages wanted awake (#liveWindows), among those; and the group they are of.
    const live = tabIds.filter((id) => this.#live.has(id));
    const groupId = this.#groupId;
    const desk: DeskState = {
      tabIds,
      live,
      ...(groupId === null ? {} : { groupId }),
      grab: grab === "off" ? null : grab,
      dockHover,
      undoKey,
      cycleKey,
      masks,
      zoomed,
    };
    const deskKey = `${groupId ?? ""}|${tabIds.join(" ")}|${live.join(" ")}|${desk.grab ?? ""}|${dockHover ? "hover" : ""}|${undoKey ? "undo" : ""}|${cycleKey ? "cycle" : ""}|${masks
      .map((page) => `${page.tabId}:${deskMaskKey(page.mask)}:${page.width}x${page.height}`)
      .join(" ")}|${zoomed.map((page) => `${page.tabId}:${page.width}x${page.height}@${page.zoom}`).join(" ")}`;
    if (deskKey !== this.#sentDesk) {
      this.#sentDesk = deskKey;
      api.setDesk(desk);
    }
  }

  /**
   * What main is told of a window's page (DeskZoomedPage), or null for
   * nothing: its page laid out at its box over the zoom, shown scaled down
   * into it. A minimized window's at DESK_MINI_ZOOM, and one growing back
   * from minimized held at the box it grows to; a window growing into a
   * larger box held at that box (growTo); one its drawer pushes past the
   * desk's foot held at its own. With the Feel's Page zoom anything but Off,
   * each at the zoom its box's share of the desk asks at that strength
   * (pageZoom, PAGE_ZOOM_STRENGTH), and any other
   * window whose share asks for less than 100% listed at that. Never a
   * masked window (main shows its region scaled, as a picture), nor one
   * growing back from its mask (main holds its page at its own box until it
   * is shown there), nor a document (the shell's own).
   */
  #zoomedPage(win: Win, now: number): DeskZoomedPage | null {
    if (!isTabWindow(win.tabId) || win.mask !== null || win.unmasking !== null) return null;
    const mini = win.mini !== null || win.miniMotion === "out";
    // Held while its window is resized: laid out as it was, drawn at the zoom it had (Win.hold).
    const hold = win.hold;
    if (hold !== null && !mini && win.growTo === null) {
      const insets = this.#insets(win);
      return {
        tabId: win.tabId,
        width: Math.max(1, Math.round(hold.box.w - insets.left - insets.right)),
        height: Math.max(1, Math.round(hold.box.h - insets.top - insets.bottom)),
        zoom: hold.zoom,
      };
    }
    const box = mini ? (win.target ?? win.rect) : (win.growTo?.to ?? win.rect);
    const zoom = win.mini !== null ? DESK_MINI_ZOOM : pageZoom(box, this.#usable(), PAGE_ZOOM_STRENGTH[this.#host.variants().zoom]);
    if (zoom === 1 && !mini && win.growTo === null && !this.#drawerHeld(win, now)) return null;
    const insets = this.#insets(win);
    return {
      tabId: win.tabId,
      width: Math.max(1, Math.round(box.w - insets.left - insets.right)),
      height: Math.max(1, Math.round(box.h - insets.top - insets.bottom)),
      zoom,
    };
  }

  /**
   * The zoom a window's page is shown at now (#zoomedPage; 1 when it is
   * at its own size), or null for a window with no page of main's to zoom:
   * a document, or a masked window (its region is shown as a picture).
   */
  pageZoom(tabId: string): number | null {
    const win = this.#wins.get(tabId);
    if (win === undefined || !isTabWindow(tabId) || win.mask !== null || win.unmasking !== null) return null;
    return this.#zoomedPage(win, performance.now())?.zoom ?? 1;
  }

  /** The keyboard follows a click, once the window clicked is live to take it. */
  #focusPending(): void {
    const tabId = this.#pendingFocus;
    if (tabId === null || this.#gesture !== null) return;
    const win = this.#wins.get(tabId);
    if (win === undefined) {
      this.#pendingFocus = null;
      return;
    }
    // Given the keyboard, a window is the person's again (#blurred).
    if (this.#unblur()) this.#emit();
    // A document's own content takes the keyboard, in the shell.
    if (!isTabWindow(tabId)) {
      this.#pendingFocus = null;
      this.#host.focusWindow?.(tabId);
      return;
    }
    if (!this.#host.hasLivePage(tabId)) {
      this.#pendingFocus = null;
      this.#host.select(tabId);
      return;
    }
    if (win.drawn) return;
    this.#pendingFocus = null;
    nativeApi()?.focusTab(tabId);
  }

  #emit(): void {
    this.#dirtyView = false;
    const usable = this.#usable();
    const gesture = this.#gesture;
    // A stacked cover a window has come in front of has its place among them (stackCover); those in front are a place higher.
    const zs = new Map<string, number>();
    const coverZ = new Map<string, number>();
    const stacked = [...this.#stacked].some(([key, front]) => front.size > 0 && this.#covers.has(key));
    if (stacked)
      this.#withStacked(this.#order, this.#covers).forEach((id, index) => {
        if (!id.startsWith("\u0000cover:")) zs.set(id, index);
        else if (this.#stacked.get(id.slice("\u0000cover:".length))!.size > 0) coverZ.set(id.slice("\u0000cover:".length), index);
      });
    // The named layout the desk is in, from where its windows are going; and the one looked at, if any, laid over them.
    const laid = this.#layoutWindows();
    const previewKind = this.#previewKind;
    const ghosts =
      previewKind === null || laid.size === 0 || !this.#previewDraws(previewKind)
        ? null
        : this.#previewTurn !== 0
          ? this.#turnedLayout(previewKind, laid, usable, this.#previewTurn)
          : layoutRects(previewKind, laid, usable, this.#focused);
    this.#view = {
      windows: this.#order.map((tabId, index) => {
        const win = this.#wins.get(tabId)!;
        const carried = gesture?.tabId === tabId && gesture.kind !== "resize";
        return {
          tabId,
          z: zs.get(tabId) ?? index,
          focused: this.#attended(tabId),
          drawn: win.drawn,
          still: win.still?.src ?? this.#thumbs.get(tabId)?.src ?? null,
          stillSize: (win.still ?? this.#thumbs.get(tabId))?.size ?? null,
          carried,
          lifted: carried && this.#host.variants().motion === "lifted",
          aiming: carried && gesture.zone !== null,
          flight: win.flight,
          closing: win.closing,
          framed: win.framed,
          // Letting go of the desk in hand, it is no longer the desk's size, whatever size it has reached.
          maximized: win.mask === null && win.mini === null && !(carried && gesture.size !== null) && sameRect(win.target ?? win.rect, usable, 2),
          mini: win.mini === null ? null : win.mini.parked ? "parked" : "free",
          raised: this.#raised === tabId,
          mask: win.mask,
          stillShows: stillShows(win.still ?? this.#thumbs.get(tabId) ?? null, win.mask ?? win.unmasking?.mask ?? null),
          unmasking: win.unmasking?.mask ?? null,
          selecting: this.#selecting === tabId,
          editing: this.#editing === tabId && win.mask !== null ? this.#editView(win) : null,
          maskFade:
            this.#maskFade?.tabId === tabId
              ? {
                  x: this.#maskFade.from.x - win.rect.x,
                  y: this.#maskFade.from.y - win.rect.y,
                  w: this.#maskFade.from.w,
                  h: this.#maskFade.from.h,
                  framed: this.#maskFade.framed,
                }
              : null,
          tipShown: this.#clearCovers.has(windowTipCover(tabId)),
          dock: win.dock,
          live: this.#live.has(tabId),
        };
      }),
      clearCovers: this.#clearCovers,
      coverZ,
      floatCovered: this.#floatCovered,
      reserve: this.#reserve,
      band: this.#band,
      notchOver: this.#notchOver,
      shelf: this.#shelf,
      snapping: gesture?.snapping ?? false,
      gesture: gesture?.kind ?? null,
      dockDrop: gesture?.dock == null ? null : { kind: gesture.dock.kind, item: gesture.dock.item, groupId: gesture.dock.groupId },
      phase: this.#phase,
      layout: layoutNow(laid, usable, this.#laidAs.get(this.#laidKey()) ?? null),
      layoutCount: laid.size,
      // (Nothing to draw — the layout the desk is in, unturned, or none for these windows — is no preview.)
      preview: previewKind === null || ghosts === null ? null : { kind: previewKind, ghosts: [...ghosts].map(([id, rect]) => ({ id, rect })) },
    };
    for (const listener of this.#listeners) listener();
  }

  /** The mask editor's page and bar, from the window's corner. */
  #editView(win: Win): { page: Rect; bar: Rect; shown: boolean } {
    const page = this.#editPage(win);
    const bar = this.#editBar(page);
    const from = (rect: Rect): Rect => ({ x: rect.x - win.rect.x, y: rect.y - win.rect.y, w: rect.w, h: rect.h });
    return { page: from(page), bar: from(bar), shown: this.#clearCovers.has("maskedit") };
  }

  // ── Stills ─────────────────────────────────────────────────────────────

  #queueCapture(tabId: string, force: boolean): void {
    if (this.#inflight.has(tabId) || !this.#host.hasLivePage(tabId)) return;
    const last = this.#requestedAt.get(tabId);
    const wait = force || last === undefined ? 0 : STILL_RETRY_MS - (performance.now() - last);
    if (wait > 0) {
      // Too soon to ask again — but nothing else may render by then, and a
      // window waiting on its still (a cover waiting on the window) would wait for good.
      this.#renderIn(wait);
      return;
    }
    this.#captureQueue.add(tabId);
  }

  /** Render again in `ms`, unless a render is already due by then. */
  #renderIn(ms: number): void {
    if (this.#retryTimer !== 0 || this.#destroyed) return;
    this.#retryTimer = window.setTimeout(() => {
      this.#retryTimer = 0;
      this.#render();
      this.#kick();
    }, ms + 1);
  }

  #flushCaptures(): void {
    if (this.#captureQueue.size === 0) return;
    const api = nativeApi();
    const tabIds = [...this.#captureQueue];
    this.#captureQueue.clear();
    if (api === null) return;
    const at = performance.now();
    let width = 0;
    for (const tabId of tabIds) {
      this.#inflight.add(tabId);
      this.#requestedAt.set(tabId, at);
      const win = this.#wins.get(tabId);
      const insets = win === undefined ? WINDOW_INSETS : this.#insets(win);
      // A mask being edited is shown as its whole page.
      const shown = win !== undefined && this.#editing === tabId && win.mask !== null ? this.#editPage(win).w : (win?.target?.w ?? win?.rect.w ?? 640) - insets.left - insets.right;
      width = Math.max(width, shown, 640);
    }
    const devicePixels = Math.min(MAX_DESK_STILL_WIDTH, Math.round(width * (window.devicePixelRatio || 1)));
    void api
      .captureTabStills(tabIds, devicePixels)
      .catch(() => [])
      .then(async (stills) => {
        const decoded = await Promise.all(stills.map(async (still) => ((await decodes(still.dataUrl)) ? still : null)));
        for (const tabId of tabIds) this.#inflight.delete(tabId);
        if (this.#destroyed) return;
        const landed: Array<{ win: Win; src: string }> = [];
        for (const still of decoded) {
          if (still === null) continue;
          const win = this.#wins.get(still.tabId);
          const mask = still.mask ?? null;
          if (win === undefined) {
            this.#thumbs.set(still.tabId, { src: still.dataUrl, at, mask, size: stillSize(still) });
            continue;
          }
          win.still = { src: still.dataUrl, at, mask, size: stillSize(still) };
          landed.push({ win, src: still.dataUrl });
        }
        this.#emit();
        // On screen only once React has put the new source there: two frames from now.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            for (const { win, src } of landed) if (win.still?.src === src) win.paintedAt = Math.max(win.paintedAt, at);
            this.#render();
            this.#kick();
          }),
        );
      });
  }

  #requestThumbs(tabIds: readonly string[]): void {
    const api = nativeApi();
    if (api === null || tabIds.length === 0) return;
    const at = performance.now();
    const wanted = tabIds.filter((tabId) => this.#host.hasLivePage(tabId));
    if (wanted.length === 0) return;
    void api
      .captureTabStills(wanted, Math.round(THUMB_WIDTH * Math.min(2, window.devicePixelRatio || 1)))
      .catch(() => [])
      .then((stills) => {
        if (this.#destroyed || stills.length === 0) return;
        for (const still of stills) {
          const current = this.#thumbs.get(still.tabId);
          if (current === undefined || current.at < at) this.#thumbs.set(still.tabId, { src: still.dataUrl, at, mask: still.mask ?? null, size: stillSize(still) });
        }
        this.#emit();
      });
  }

  /** Covered windows show their stills for as long as they stay covered; keep those current. */
  #refreshCovered(): void {
    if (this.#gesture !== null || this.#phase !== "open") return;
    let any = false;
    for (const win of this.#wins.values()) {
      if (!win.drawn || win.flight !== null || !this.#host.hasLivePage(win.tabId)) continue;
      this.#queueCapture(win.tabId, true);
      any = true;
    }
    if (any) this.#flushCaptures();
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  #newWin(tabId: string, rect: Rect): Win {
    return {
      tabId,
      rect: { ...rect },
      vel: { ...ZERO_RECT },
      target: null,
      delay: 0,
      coasting: false,
      restore: null,
      scale: 1,
      scaleV: 0,
      tilt: 0,
      tiltV: 0,
      lift: { scale: 1, tilt: 0 },
      origin: { x: rect.w / 2, y: 16 },
      el: null,
      written: "",
      still: null,
      paintedAt: Number.NEGATIVE_INFINITY,
      wantStillSince: null,
      flight: null,
      onArrive: null,
      framed: true,
      drawn: true,
      mask: null,
      mini: null,
      miniMotion: null,
      tween: null,
      growTo: null,
      shrinkTo: null,
      hold: null,
      laid: null,
      unmasking: null,
      revealed: false,
      homeward: false,
      closing: false,
      dock: null,
      passedFrom: null,
      pose: null,
      posed: null,
      drawer: { t: 0, target: 0, from: 0, start: 0, ms: 0, wantedAt: Number.NEGATIVE_INFINITY, waitingSince: null, holdUntil: 0, cursor: null, free: false },
    };
  }

  /** A window coming out of the inventory: at its thumbnail, scaled down to it, headed for `target` at full size. */
  #flyingIn(tabId: string, target: Rect, from?: Rect): Win {
    const thumb = from ?? this.#iconRect(tabId) ?? shrunk(target);
    const win = this.#newWin(tabId, { x: thumb.x, y: thumb.y, w: target.w, h: target.h });
    win.origin = { x: 0, y: 0 };
    win.scale = Math.max(0.05, thumb.w / Math.max(1, target.w));
    win.lift = { scale: 1, tilt: 0 };
    win.target = target;
    win.flight = "in";
    return win;
  }

  #raise(tabId: string): void {
    const index = this.#order.indexOf(tabId);
    if (index < 0) return;
    this.#focused = tabId;
    if (this.#selecting !== null && this.#selecting !== tabId) this.#selecting = null;
    if (this.#editing !== null && this.#editing !== tabId) {
      this.#editing = null;
      this.#dirtyView = true;
    }
    if (index !== this.#order.length - 1) {
      this.#order.splice(index, 1);
      this.#order.push(tabId);
      // The shelf stays over the rest: nothing else reaches the desk's foot, save the window raised from it.
      this.#stackShelf();
      this.#save();
    }
    // In front of the shell's own windows too (stackCover).
    for (const front of this.#stacked.values()) front.add(tabId);
    this.#dirtyView = true;
    this.#host.select(tabId);
  }

  /**
   * Into the inventory: the window keeps its size and SHRINKS, as a picture
   * does, onto its thumbnail — resizing it instead would crop its still and
   * rewrap its frame on the way down. The scale is re-anchored at the
   * window's corner first, keeping what is on screen where it is.
   */
  #sendAway(win: Win, focusNext: boolean, to?: Rect): void {
    const home = to ?? this.#iconRect(win.tabId) ?? this.#sideMiddle();
    const shown = win.drawn ? win.scale : 1;
    win.rect = {
      ...win.rect,
      x: win.rect.x + win.origin.x * (1 - shown),
      y: win.rect.y + win.origin.y * (1 - shown),
    };
    win.origin = { x: 0, y: 0 };
    win.scale = shown;
    win.written = "";
    win.flight = "away";
    win.coasting = false;
    win.delay = 0;
    // (Coming in at its place a moment ago, it flies as it is now.)
    win.pose = null;
    win.posed = null;
    // Minimized, it goes as it is; the shelf closes up behind it.
    if (win.mini !== null) {
      this.#unpark(win);
      win.mini = null;
    }
    win.miniMotion = null;
    win.lift = { scale: Math.max(0.05, home.w / Math.max(1, win.rect.w)), tilt: 0 };
    win.vel = { ...win.vel, w: 0, h: 0 };
    win.target = { x: home.x, y: home.y, w: win.rect.w, h: win.rect.h };
    if (this.#editing === win.tabId) this.#editing = null;
    if (win.still !== null) this.#thumbs.set(win.tabId, win.still);
    const intoIcon = to === undefined;
    win.homeward = intoIcon;
    win.onArrive = () => {
      this.#remove(win.tabId);
      if (intoIcon) this.#receive(win.tabId);
      if (focusNext && this.#focused === null) {
        const next = this.#topWindow();
        this.#focused = next;
        if (next !== null) this.#pendingFocus = next;
      }
      this.#save();
      this.#emit();
    };
    if (this.#focused === win.tabId) this.#focused = null;
  }

  /**
   * A window on its way into its icon in the dock turns back (Undo layout,
   * or the agent bringing it out again): its arrival — which would take it
   * off the desk — is called off, and it grows back to full size as a
   * window coming out does. A desk already full sends its bottom window
   * home first, as for any window coming out (#makeRoom). The caller gives
   * it its place. False, and nothing changes, for any other flight: one
   * into another group's icon was the person's doing.
   */
  #recall(win: Win): boolean {
    if (win.flight !== "away" || !win.homeward) return false;
    this.#makeRoom();
    this.#undock(win);
    win.onArrive = null;
    win.flight = "in";
    win.homeward = false;
    win.lift = { scale: 1, tilt: 0 };
    win.written = "";
    this.#dirtyView = true;
    return true;
  }

  /** A window gone as a row or a tile over the column (#dropOnDock), turned back: a window again, its page shown. */
  #undock(win: Win): void {
    if (win.dock === null) return;
    win.dock = null;
    win.written = "";
    this.#dirtyView = true;
  }

  /** The tab's row in the sidebar gives a little bounce: its window has just come back into it (a document's, the Stack's row). */
  #receive(tabId: string): void {
    this.#bounce(this.#host.homeOf(isTabWindow(tabId) ? "tab" : "file", tabId) ?? undefined);
  }

  #bounce(el: HTMLElement | undefined): void {
    if (el === undefined || el.dataset === undefined) return;
    delete el.dataset["received"];
    // Restart the bounce if one is running (a style read between the two writes).
    void el.offsetWidth;
    el.dataset["received"] = "";
    window.setTimeout(() => {
      if (el.dataset["received"] !== undefined) delete el.dataset["received"];
    }, RECEIVE_MS);
  }

  /** The windows staying on the desk, bottom to top: all but those flying into the inventory. */
  #staying(): string[] {
    return this.#order.filter((tabId) => this.#wins.get(tabId)!.flight !== "away");
  }

  /**
   * Main keeps at most MAX_DESK_WINDOWS desk windows
   * (@pistachio/shell-contracts/desk): one coming out onto a full desk
   * sends the bottom window home first.
   */
  #makeRoom(): void {
    let staying = this.#staying();
    while (staying.length >= MAX_DESK_WINDOWS) {
      const bottom = staying.find((tabId) => tabId !== this.#gesture?.tabId);
      if (bottom === undefined) return;
      this.#sendAway(this.#wins.get(bottom)!, false);
      staying = this.#staying();
    }
  }

  #remove(tabId: string): void {
    const win = this.#wins.get(tabId);
    if (win !== undefined) this.#unpark(win);
    this.#wins.delete(tabId);
    this.#order = this.#order.filter((id) => id !== tabId);
    if (this.#selecting === tabId) this.#selecting = null;
    if (this.#editing === tabId) this.#editing = null;
    if (this.#focused === tabId) this.#focused = this.#topWindow();
    this.#dirtyView = true;
  }

  /**
   * Where a released window rests: on the desk, as far as its leading edge —
   * stuck to whatever edge it is beside, the desk's own among them.
   */
  #rest(win: Win, rect: Rect): Rect {
    const reach = this.#reach();
    const min = this.#minSize(win);
    const inside = clampRect(rect, reach, min);
    return clampRect(magnetize(inside, this.#others(win.tabId), this.#usable()).rect, reach, min);
  }

  #others(tabId: string): Rect[] {
    const rects: Rect[] = [];
    for (const id of this.#order) {
      if (id === tabId) continue;
      const win = this.#wins.get(id)!;
      // (The shelf is below where windows go: nothing sticks to it.)
      if (win.flight === "away" || win.mini?.parked === true) continue;
      rects.push(win.target ?? win.rect);
    }
    return rects;
  }

  #save(): void {
    // (A space of tabs keeps the arrangement it last had as windows: its Windows control brings that back, #spread.)
    if (this.#phase !== "open" || this.#tabbed) return;
    const usable = this.#usable();
    if (usable.w <= 1 || usable.h <= 1) return;
    const whole = this.#usableWith(0, 0);
    const windows: SavedDeskWindow[] = [];
    for (const tabId of this.#order) {
      const win = this.#wins.get(tabId)!;
      // (A window on its way into another group's icon is that group's now.)
      if (win.flight === "away" || !win.framed || this.#departing.has(tabId)) continue;
      // A masked window is kept masked, where it is (or is going).
      const mask = win.mask;
      const rect = win.target ?? win.rect;
      const min = mask !== null ? MASK_MIN : undefined;
      // Room kept for the chat's place: its box with none kept goes with it, so the room gone after a relaunch gives
      // the box back exactly (2026-10-10) — while nothing else has moved it since the room was kept.
      const kept = this.#unreserved.get(tabId);
      // (A picture's size in pixels, kept through a desk resize, as a share of the desk as it is now.)
      const own =
        kept !== undefined && sameRect(rect, kept.set)
          ? { own: kept.size === undefined ? kept.base : { ...kept.base, w: kept.size.w / Math.max(1, whole.w), h: kept.size.h / Math.max(1, whole.h) } }
          : {};
      const miniOwn = kept?.mini != null && win.mini !== null && sameRect(win.mini.restore, kept.mini.set) ? { own: kept.mini.base } : {};
      // A minimized window is kept minimized, with the box it grows back to (parked, where it is is the shelf's to say).
      const mini = win.mini === null ? undefined : { restore: normalizeRect(clampRect(win.mini.restore, this.#reach()), usable), parked: win.mini.parked, ...miniOwn };
      windows.push(
        mask !== null
          ? { tabId, rect: normalizeRect(clampRect(rect, this.#reach(), min), usable), mask, ...own }
          : mini !== undefined
            ? { tabId, rect: normalizeRect(clampRect(rect, this.#reach()), usable), mini, ...own }
            : { tabId, rect: normalizeRect(clampRect(rect, this.#reach()), usable), ...own },
      );
    }
    this.#host.save(windows, this.#reserve);
  }

  /** Where a window's page sits in it: its frame's insets, or a masked window's handle. */
  #insets(win: Win): Insets {
    return win.mask !== null ? MASK_INSETS : WINDOW_INSETS;
  }

  #minSize(win: Win): MinSize {
    return win.mask !== null ? MASK_MIN : { w: MIN_WINDOW_W, h: MIN_WINDOW_H };
  }

  /**
   * A masked window's whole window: its page box as it was when masked,
   * framed, placed so the region lies where it is now (at the page's own
   * scale, whatever the picture's), and kept on the desk.
   */
  #unmaskedRect(win: Win): Rect {
    return this.#wholeFor(win.rect, win.mask!);
  }

  /** The whole window a masked window at `rect` was cut from, as #unmaskedRect. */
  #wholeFor(rect: Rect, mask: DeskMask): Rect {
    const insets = WINDOW_INSETS;
    const regionX = rect.x + MASK_INSETS.left;
    const regionY = rect.y + MASK_INSETS.top;
    return clampRect(
      {
        x: regionX - mask.x - insets.left,
        y: regionY - mask.y - insets.top,
        w: mask.pageWidth + insets.left + insets.right,
        h: mask.pageHeight + insets.top + insets.bottom,
      },
      this.#reach(),
    );
  }

  /** A masked window `w` wide: the height its region's shape gives it, its chrome's insets around. */
  #maskSize(w: number, mask: DeskMask): Size {
    return { w, h: (w - MASK_INSETS.left - MASK_INSETS.right) * (mask.height / mask.width) + MASK_INSETS.top + MASK_INSETS.bottom };
  }

  /** A masked window's box within `reach`: too big for it, shrunk as a whole, its shape kept (as #maskedRectFrom fits one). */
  #fitMask(box: Rect, reach: Rect): Rect {
    const fit = Math.min(1, reach.w / Math.max(1, box.w), reach.h / Math.max(1, box.h));
    return clampRect({ x: box.x, y: box.y, w: box.w * fit, h: (box.h - MASK_INSETS.top) * fit + MASK_INSETS.top }, reach, MASK_MIN);
  }

  /**
   * A masked window as it was saved (fractions of the desk): where it was,
   * at the width it had in proportion to the desk, and — a picture — its
   * region's shape kept, whatever the desk's shape is now.
   */
  #maskedRectFrom(saved: Rect, mask: DeskMask, reserve = this.#reserve): Rect {
    const box = denormalizeRect(saved, this.#usableWith(reserve));
    const { w, h } = this.#maskSize(Math.max(MIN_DESK_MASK, box.w), mask);
    const reach = this.#usableWith(reserve);
    // Too big for the desk now: shrunk as a whole, its shape kept.
    const fit = Math.min(1, reach.w / w, reach.h / h);
    return clampRect({ x: box.x, y: box.y, w: w * fit, h: (h - MASK_INSETS.top) * fit + MASK_INSETS.top }, reach, MASK_MIN);
  }

  /**
   * The size a masked window shows its region at, as main should size its
   * view: where it is headed, not each frame on the way — and, while it is
   * being resized (drawn, its still stretched), the size it started at.
   */
  #maskShownAt(win: Win): { w: number; h: number } {
    const gesture = this.#gesture?.tabId === win.tabId ? this.#gesture : null;
    const box =
      gesture?.kind === "resize" ? gesture.startRect : gesture?.kind === "move" && gesture.size !== null ? gesture.size : (win.target ?? win.rect);
    return {
      w: Math.max(1, Math.round(box.w - MASK_INSETS.left - MASK_INSETS.right)),
      h: Math.max(1, Math.round(box.h - MASK_INSETS.top - MASK_INSETS.bottom)),
    };
  }

  /**
   * The desk windows are laid out on: the whole of the desk's card, so a
   * window filling the desk fills the card, as a page fills its pane — the
   * Bar's notch and the parked windows lie over its foot (notchOver, shelf). Tiles,
   * filling the desk, the arrangements and where a new window comes out
   * use it. Short of the room kept at its trailing side while there is any
   * (setReserve: the answer in the chat's place).
   */
  #usable(): Rect {
    return this.#usableWith(this.#reserve);
  }

  /**
   * The desk's card short of `reserve` at its trailing side and `band` at its
   * foot (the pill's, as it stands unless said): #usable with that much room
   * kept (0 and 0: the whole card).
   */
  #usableWith(reserve: number, band = this.#band): Rect {
    const { width, height } = this.#stageBox;
    return { x: 0, y: 0, w: Math.max(1, width - reserve), h: Math.max(1, height - band) };
  }

  /**
   * Where a window may be: the same box as #usable. (They differed while the
   * desk had a dock of its own over its leading edge, which a window could
   * lie behind but no layout used.)
   */
  #reach(): Rect {
    return this.#usable();
  }

  /** The Bar's nub in the stage (setNotch): its box in the trailing foot corner, or null. */
  #notchRect(): Rect | null {
    const notch = this.#notch;
    if (notch === null || notch.w < 1 || notch.h < 1) return null;
    const { width, height } = this.#stageBox;
    return { x: width - notch.w, y: height - notch.h, w: notch.w, h: notch.h };
  }

  /**
   * Where a window lives in the sidebar, which it flies out of and back into
   * — its row's icon, in the stage (left of it): a tab's row (its group
   * folded away, the group's row), or a document's, the Stack's. Null where
   * the sidebar shows none.
   */
  #iconRect(tabId: string): Rect | null {
    const el = this.#host.homeOf(isTabWindow(tabId) ? "tab" : "file", tabId);
    return el === null ? null : this.#iconOf(el);
  }

  /** Another group's row in the sidebar: its windows come out of it, and go back into it. */
  #groupRect(groupId: string): Rect | null {
    const el = this.#host.homeOf("group", groupId);
    return el === null ? null : this.#iconOf(el);
  }

  /**
   * A row's icon, in the stage: its leading mark, which the sidebar's rows
   * draw 8px in, on their middle. With the column away (hidden: its rows are
   * translated off the window's left edge), the window's edge at the row's
   * height — the strip's middle, as #sideMiddle's.
   */
  #iconOf(el: HTMLElement): Rect | null {
    if (!el.isConnected) return null;
    const box = el.getBoundingClientRect();
    if (box.width < 1) return null;
    const size = Math.min(box.height, ROW_ICON * 1.5);
    const y = box.top - this.#stageBox.top + (box.height - size) / 2;
    if (this.#host.sidebarAway()) {
      const side = this.#side;
      return { x: side === null ? -size - DESK_GAP : side.x + side.w / 2 - size / 2, y, w: size, h: size };
    }
    return { x: box.left - this.#stageBox.left + 8 - (size - ROW_ICON) / 2, y, w: size, h: size };
  }

  /** The sidebar's middle, level with the desk's: where windows go, or come from, with no row of their own to find. */
  #sideMiddle(): Rect {
    const side = this.#side;
    const size = ROW_ICON * 1.5;
    return { x: side === null ? -size - DESK_GAP : side.x + side.w / 2 - size / 2, y: this.#stageBox.height / 2 - size / 2, w: size, h: size };
  }

  #toStage(client: Point): Point {
    return { x: client.x - this.#stageBox.left, y: client.y - this.#stageBox.top };
  }

  /** Light the tile a carried window would land in — snap mode's own look while Shift aims it. */
  #showZone(rect: Rect | null, snapping: boolean): void {
    const el = this.#zoneEl;
    if (el === null) return;
    if (rect === null) {
      if (el.dataset["on"] !== undefined) delete el.dataset["on"];
      return;
    }
    if (snapping) el.dataset["snap"] = "";
    else delete el.dataset["snap"];
    // Lit afresh, it appears where its tile is and only fades in; once lit,
    // it glides from tile to tile.
    const appearing = el.dataset["on"] === undefined;
    if (appearing) el.style.transition = "opacity 140ms ease";
    el.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`;
    el.style.width = `${rect.w}px`;
    el.style.height = `${rect.h}px`;
    if (appearing) {
      // Commit the jump before the transitions come back.
      void el.offsetWidth;
      el.style.transition = "";
    }
    el.dataset["on"] = "";
  }

  #showGuides(guides: readonly Guide[]): void {
    this.#guideEls.forEach((el, index) => {
      const guide = guides[index];
      if (guide === undefined) {
        // Out of sight and out of the page's box: a hidden line left long would make the shell scrollable.
        el.style.opacity = "0";
        el.style.width = "0px";
        el.style.height = "0px";
        return;
      }
      el.style.opacity = "1";
      if (guide.axis === "x") {
        el.style.transform = `translate3d(${guide.at - 0.5}px, ${guide.from}px, 0)`;
        el.style.width = "1px";
        el.style.height = `${guide.to - guide.from}px`;
      } else {
        el.style.transform = `translate3d(${guide.from}px, ${guide.at - 0.5}px, 0)`;
        el.style.width = `${guide.to - guide.from}px`;
        el.style.height = "1px";
      }
    });
  }
}

/** The page box a still from main pictures, in CSS px, where main said. */
function stillSize(still: { width?: number; height?: number }): { w: number; h: number } | null {
  const { width, height } = still;
  return width !== undefined && height !== undefined && width > 0 && height > 0 ? { w: width, h: height } : null;
}

/** What a still can stand for, for a window masked with `mask` (or not): its region, the whole page (cropped if masked), or nothing. */
function stillShows(still: Still | null, mask: DeskMask | null): "page" | "region" | "none" {
  if (still === null) return "none";
  if (still.mask === null) return "page";
  if (mask === null) return "none";
  if (still.mask === deskMaskKey(mask)) return "region";
  // Taken while the mask was edited: the whole page box, through the same override.
  return still.mask === deskMaskKey(wholeDeskMask(mask)) ? "page" : "none";
}

/** A mask's page box, all of it: what main shows while the mask is edited. */
function wholeDeskMask(mask: DeskMask): DeskMask {
  return { x: 0, y: 0, width: mask.pageWidth, height: mask.pageHeight, pageWidth: mask.pageWidth, pageHeight: mask.pageHeight };
}

/** An element's corner radius in px, as laid out (0 where it cannot be read). */
function cornerRadiusOf(el: HTMLElement): number {
  if (typeof getComputedStyle !== "function") return 0;
  try {
    return Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  } catch {
    return 0;
  }
}

/** A rider with no passing's motion to go by: a quick fade where it stands (reduced motion's own, lib/desk/space-switch.ts). */
function plainFade(way: "out" | "in", reduced: boolean): SwitchMotion {
  // (Any posed exit's reduced motion is the same plain fade.)
  return way === "out" ? exitMotion("bloom", true) : { ...entranceMotion("bloom", true), ms: reduced ? 150 : 180 };
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** A box in whole pixels, as main places a view (#report): what a live share reports, so a still desk reads the same each frame. */
function wholeRect(rect: Rect): Rect {
  return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.max(0, Math.round(rect.w)), h: Math.max(0, Math.round(rect.h)) };
}

/** The whole pixels wholly inside `rect`. */
function innerRect(rect: Rect): Rect {
  const x = Math.ceil(rect.x - 1e-6);
  const y = Math.ceil(rect.y - 1e-6);
  return { x, y, w: Math.max(0, Math.floor(rect.x + rect.w + 1e-6) - x), h: Math.max(0, Math.floor(rect.y + rect.h + 1e-6) - y) };
}

/** Where two boxes overlap (no size where they do not). */
function intersectRect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}

function shrunk(rect: Rect): Rect {
  return { x: rect.x + rect.w * 0.3, y: rect.y + rect.h * 0.3, w: rect.w * 0.4, h: rect.h * 0.4 };
}

function resizeCursor(edges: Edges): DragCursor {
  const horizontal = edges.left || edges.right;
  const vertical = edges.top || edges.bottom;
  if (horizontal && vertical) return (edges.left && edges.top) || (edges.right && edges.bottom) ? "nwse-resize" : "nesw-resize";
  return horizontal ? "ew-resize" : "ns-resize";
}

/** Decode off the main thread before the source is shown, so the swap to it never waits on a decode. */
async function decodes(src: string): Promise<boolean> {
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    return true;
  } catch {
    return false;
  }
}
