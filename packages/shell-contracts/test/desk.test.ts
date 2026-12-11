import { describe, expect, it } from "vitest";
import { DESK_BAR_VIEW_FRAME, DESK_PIP_OUTSET, deskMaskKey, deskPipSlot, holdsDeskGrab, holdsDeskModifier, inDeskBox, isDeskBarViewPlace, isDeskCycleKey, isDeskGrab, isDeskMask, isDeskNotchFrame, isDeskNotchInput, isDeskPageInput, isDeskPipInput, isDeskState, isDockCloseKey, MAX_DESK_WINDOWS } from "../src/desk.js";
import { isDragCursor, isDragSample } from "../src/chrome.js";

describe("the desk's contract", () => {
  it("takes the notch view's frame only with the box the shell's ground is painted over", () => {
    const frame = {
      bounds: { x: 1385, y: 845, width: 47, height: 47 },
      label: "Ask about Research",
      shortcut: "⌘I",
      color: "blue",
      idle: { radius: 18, sink: 14, fillet: 9 },
      swell: { radius: 21, sink: 17, fillet: 9 },
      corner: 12,
      swelling: { from: 0, to: 1, at: 1_760_000_000_000, ms: 350 },
      acting: false,
      floating: false,
      ground: { x: 0, y: 0, width: 1440, height: 900 },
      lane: { from: 0, to: 0, at: 0, ms: 0 },
      pills: [],
      pillsWidth: 0,
      nub: 47,
      buttons: { close: false, side: false },
      menu: { open: false, at: 0 },
    };
    expect(isDeskNotchFrame(frame)).toBe(true);
    expect(isDeskNotchFrame({ ...frame, ground: undefined })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, ground: { x: 0, y: 0, width: 0, height: 900 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, ground: { x: Number.NaN, y: 0, width: 1440, height: 900 } })).toBe(false);
    // The nub's shapes and how swelled it is, whole.
    expect(isDeskNotchFrame({ ...frame, swell: { radius: 21, sink: 17 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, swelling: { from: 0, to: 1, at: Number.NaN, ms: 350 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, acting: undefined })).toBe(false);
    // Tucked into the corner (⌥Space): a way on the clock as the swell's, or none (out, as before it existed).
    expect(isDeskNotchFrame({ ...frame, tuck: { from: 0, to: 1, at: 1_760_000_000_000, ms: 340 } })).toBe(true);
    expect(isDeskNotchFrame({ ...frame, tuck: { from: 0, to: 1, at: Number.NaN, ms: 340 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, tuck: { from: 0, to: 1, at: 0, ms: -1 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, tuck: null })).toBe(false);
  });

  it("takes the nub drawn out along the foot with the extensions' pills in it, within bounds", () => {
    const pill = { id: "com.pistachio.recorder", name: "Recorder", iconUrl: "pistachio-ext://com.pistachio.recorder/icon.svg", text: "● 0:42 · Record me", actions: [{ id: "stop", title: "■" }] };
    const frame = {
      bounds: { x: 1100, y: 845, width: 332, height: 52 },
      label: "Ask about Research",
      shortcut: null,
      color: "blue",
      idle: { radius: 18, sink: 20, fillet: 11 },
      swell: { radius: 22, sink: 27, fillet: 6 },
      corner: 12,
      swelling: { from: 0, to: 0, at: 0, ms: 0 },
      acting: false,
      floating: false,
      ground: { x: 0, y: 0, width: 1440, height: 900 },
      lane: { from: 0, to: 287, at: 1_760_000_000_000, ms: 300 },
      pills: [pill],
      pillsWidth: 280,
      nub: 52,
      buttons: { close: false, side: false },
      menu: { open: false, at: 0 },
    };
    expect(isDeskNotchFrame(frame)).toBe(true);
    // (A box wider than the bare nub's, never taller.)
    expect(isDeskNotchFrame({ ...frame, bounds: { ...frame.bounds, width: 2049 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, lane: undefined })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, lane: { from: -1, to: 0, at: 0, ms: 0 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, pills: [{ ...pill, actions: [{ id: "stop" }] }] })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, pills: Array.from({ length: 9 }, () => pill) })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, pillsWidth: Number.NaN })).toBe(false);
    // A press on a pill's action, from the view, is the extension's and the action's names.
    expect(isDeskNotchInput({ status: { id: pill.id, action: "stop" } })).toBe(true);
    expect(isDeskNotchInput({ status: { id: pill.id } })).toBe(false);
    // A band's row in the lane (docs/primitives.md §4.5): a chip with the row's own parts, and what a press on it names.
    const row = { index: 0, scope: null, id: "game:1", mark: { glyph: "🏈", tone: "green" }, detail: "3rd quarter", value: "4:12" };
    expect(isDeskNotchFrame({ ...frame, pills: [{ ...pill, row }] })).toBe(true);
    expect(isDeskNotchFrame({ ...frame, pills: [{ ...pill, row: { ...row, scope: "football", id: null, mark: null } }] })).toBe(true);
    for (const bad of [{ index: -1 }, { index: 1.5 }, { scope: 7 }, { id: "x".repeat(65) }, { mark: { glyph: "x".repeat(17), tone: "green" } }, { mark: { glyph: null } }, { detail: null }, { value: "x".repeat(65) }]) {
      expect(isDeskNotchFrame({ ...frame, pills: [{ ...pill, row: { ...row, ...bad } }] }), JSON.stringify(bad)).toBe(false);
    }
    const press = { id: pill.id, scope: null, row: "game:1", button: null, remove: false };
    expect(isDeskNotchInput({ row: press })).toBe(true);
    expect(isDeskNotchInput({ row: { ...press, scope: "football", row: null, button: "open" } })).toBe(true);
    expect(isDeskNotchInput({ row: { ...press, remove: true } })).toBe(true);
    for (const bad of [{ id: "" }, { scope: "" }, { row: 7 }, { button: "x".repeat(65) }, { remove: undefined }]) expect(isDeskNotchInput({ row: { ...press, ...bad } }), JSON.stringify(bad)).toBe(false);
    expect(isDeskNotchInput({ row: press, status: { id: pill.id, action: "stop" } })).toBe(false);
    expect(isDeskNotchInput({ row: null })).toBe(false);
    expect(isDeskNotchInput("press")).toBe(true);
    expect(isDeskNotchInput("hover")).toBe(false);
  });

  it("takes the pill's buttons above the nub, which the view draws over a live page, and a press or the pointer on one", () => {
    const frame = {
      bounds: { x: 1380, y: 761, width: 52, height: 139 },
      label: "Ask about Research",
      shortcut: null,
      color: "blue",
      idle: { radius: 18, sink: 20, fillet: 11 },
      swell: { radius: 22, sink: 27, fillet: 6 },
      corner: 12,
      swelling: { from: 0, to: 0, at: 0, ms: 0 },
      acting: false,
      floating: false,
      ground: { x: 0, y: 0, width: 1440, height: 900 },
      lane: { from: 0, to: 0, at: 0, ms: 0 },
      pills: [],
      pillsWidth: 0,
      nub: 52,
      buttons: { close: true, side: true },
      menu: { open: false, at: 0 },
    };
    expect(isDeskNotchFrame(frame)).toBe(true);
    // (The view is as tall as the nub's box at least, and taller only over the buttons: never without a nub's box.)
    expect(isDeskNotchFrame({ ...frame, nub: 0 })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, nub: undefined })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, buttons: { close: true } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, buttons: null })).toBe(false);
    expect(isDeskNotchInput({ bar: "close" })).toBe(true);
    expect(isDeskNotchInput({ bar: "side" })).toBe(true);
    expect(isDeskNotchInput({ bar: "dock" })).toBe(false);
    expect(isDeskNotchInput({ hover: "close" })).toBe(true);
    expect(isDeskNotchInput({ hover: null })).toBe(true);
    expect(isDeskNotchInput({ hover: "nub" })).toBe(false);
    expect(isDeskNotchInput({ bar: "close", hover: null })).toBe(false);
  });

  it("takes the nub's menu, which the view draws over a live page, a droplet pressed, the pointer on one, and a press beside them", () => {
    const frame = {
      bounds: { x: 1300, y: 768, width: 132, height: 132 },
      label: "Ask about Research",
      shortcut: null,
      color: "blue",
      idle: { radius: 18, sink: 20, fillet: 11 },
      swell: { radius: 22, sink: 27, fillet: 6 },
      corner: 12,
      swelling: { from: 0, to: 1, at: 1_760_000_000_000, ms: 350 },
      acting: false,
      floating: false,
      ground: { x: 0, y: 0, width: 1440, height: 900 },
      lane: { from: 0, to: 0, at: 0, ms: 0 },
      pills: [],
      pillsWidth: 0,
      nub: 52,
      buttons: { close: false, side: false },
      menu: { open: true, at: 1_760_000_000_000 },
    };
    expect(isDeskNotchFrame(frame)).toBe(true);
    // Out or in, and since when: the view draws a word older than the menu's motion where the menu already is.
    expect(isDeskNotchFrame({ ...frame, menu: undefined })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, menu: null })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, menu: { open: "yes", at: 0 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, menu: { open: true, at: Number.NaN } })).toBe(false);
    // The pill on its way out of the nub, drawn by the prompt's view beside this one: the view draws its own side of
    // it (the droplet it came out of gone, the bridge to its end). None, or left out, is no pill on its way.
    const way = { at: 1_760_000_000_000, from: { x: -118, y: -48, w: 40, h: 40 }, home: { x: -534, y: -60, w: 480, h: 52 }, drop: 0 };
    expect(isDeskNotchFrame({ ...frame, pill: way })).toBe(true);
    expect(isDeskNotchFrame({ ...frame, pill: { ...way, drop: null } })).toBe(true);
    expect(isDeskNotchFrame({ ...frame, pill: null })).toBe(true);
    expect(isDeskNotchFrame({ ...frame, pill: { ...way, drop: 3 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, pill: { ...way, at: Number.NaN } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, pill: { ...way, home: { x: 0, y: 0, w: -1, h: 52 } } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, pill: { ...way, from: null } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, pill: "out" })).toBe(false);
    // The pill's buttons above the nub stand in a box of their own (a view of one size, beside the nub's).
    expect(isDeskNotchFrame({ ...frame, column: { x: 1380, y: 755, width: 52, height: 85 } })).toBe(true);
    expect(isDeskNotchFrame({ ...frame, column: null })).toBe(true);
    expect(isDeskNotchFrame({ ...frame, column: { x: 1380, y: 755, width: 0, height: 85 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, column: { x: 1380, y: 755, width: 52, height: 4096 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, column: { x: Number.NaN, y: 755, width: 52, height: 85 } })).toBe(false);
    // And the menu is drawn in a view of its own over the nub's: its box.
    expect(isDeskNotchFrame({ ...frame, fan: { x: 1300, y: 760, width: 132, height: 132 } })).toBe(true);
    expect(isDeskNotchFrame({ ...frame, fan: null })).toBe(true);
    expect(isDeskNotchFrame({ ...frame, fan: { x: 1300, y: 760, width: 132, height: 0 } })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, fan: "out" })).toBe(false);
    expect(isDeskNotchFrame({ ...frame, fan: { x: 1300, y: 760, width: 132, height: 132 }, fanDraws: true })).toBe(true);
    expect(isDeskNotchFrame({ ...frame, fanDraws: "yes" })).toBe(false);
    // A droplet pressed in the view is the Bar's, as if the shell's own were.
    for (const droplet of ["prompt", "mic", "chats"]) expect(isDeskNotchInput({ menu: droplet }), droplet).toBe(true);
    expect(isDeskNotchInput({ menu: "close" })).toBe(false);
    expect(isDeskNotchInput({ menu: "prompt", hover: null })).toBe(false);
    // The pointer on one, for the shell's tooltip beside it — but a press names a droplet as the menu's, never as a button of the pill's.
    expect(isDeskNotchInput({ hover: "mic" })).toBe(true);
    expect(isDeskNotchInput({ bar: "mic" })).toBe(false);
    // A press in the view's box beside the droplets is a press elsewhere.
    expect(isDeskNotchInput("away")).toBe(true);
  });

  it("accepts a desk state and refuses anything else", () => {
    expect(isDeskState({ tabIds: ["a", "b"], grab: "shift-alt" })).toBe(true);
    expect(isDeskState({ tabIds: ["a", "b"], grab: "alt" })).toBe(true);
    expect(isDeskState({ tabIds: [], grab: null })).toBe(true);
    expect(isDeskState({ tabIds: ["a"], grab: "ctrl" })).toBe(false);
    // (Shift alone was a grab key, and the default, until 2026-11-24.)
    expect(isDeskState({ tabIds: ["a"], grab: "shift" })).toBe(false);
    expect(isDeskState({ tabIds: [1], grab: null })).toBe(false);
    expect(isDeskState({ tabIds: Array.from({ length: MAX_DESK_WINDOWS + 1 }, (_, i) => `t${i}`), grab: null })).toBe(false);
    expect(isDeskState(null)).toBe(false);
  });

  it("takes the windows to wake only from among its own, and the space they are of only as an id", () => {
    expect(isDeskState({ tabIds: ["a", "b", "c"], grab: null, live: ["a", "c"] })).toBe(true);
    expect(isDeskState({ tabIds: ["a"], grab: null, live: [] })).toBe(true);
    // A stranger's tab is no window of this desk's to wake.
    expect(isDeskState({ tabIds: ["a"], grab: null, live: ["a", "z"] })).toBe(false);
    expect(isDeskState({ tabIds: ["a"], grab: null, live: [1] })).toBe(false);
    expect(isDeskState({ tabIds: ["a"], grab: null, live: "a" })).toBe(false);
    expect(isDeskState({ tabIds: ["a"], grab: null, live: Array.from({ length: MAX_DESK_WINDOWS + 1 }, () => "a") })).toBe(false);
    expect(isDeskState({ tabIds: ["a"], grab: null, groupId: "g-1" })).toBe(true);
    expect(isDeskState({ tabIds: [], grab: null, groupId: "g-1", live: [] })).toBe(true);
    expect(isDeskState({ tabIds: ["a"], grab: null, groupId: "" })).toBe(false);
    expect(isDeskState({ tabIds: ["a"], grab: null, groupId: "tab:a" })).toBe(false);
    expect(isDeskState({ tabIds: ["a"], grab: null, groupId: 7 })).toBe(false);
  });

  it("takes where the dock stands aside only as a finite box, or none", () => {
    const dock = { x: 0, y: 300, width: 68, height: 400 };
    expect(isDeskState({ tabIds: ["a"], grab: null, dock })).toBe(true);
    expect(isDeskState({ tabIds: ["a"], grab: null, dock: null })).toBe(true);
    expect(isDeskState({ tabIds: ["a"], grab: null, dock: { ...dock, width: Number.POSITIVE_INFINITY } })).toBe(false);
    expect(isDeskState({ tabIds: ["a"], grab: null, dock: { ...dock, height: -1 } })).toBe(false);
    expect(isDeskState({ tabIds: ["a"], grab: null, dock: "left" })).toBe(false);
    expect(inDeskBox(dock, 0, 300)).toBe(true);
    expect(inDeskBox(dock, 67.5, 699)).toBe(true);
    expect(inDeskBox(dock, 68, 500)).toBe(false);
    expect(inDeskBox(dock, 30, 700)).toBe(false);
  });

  it("takes a mask only as a region inside its page, and the pages masked with the size they show at", () => {
    const mask = { x: 300, y: 200, width: 400, height: 300, pageWidth: 1200, pageHeight: 800 };
    expect(isDeskMask(mask)).toBe(true);
    expect(isDeskMask({ ...mask, x: 900 })).toBe(false);
    expect(isDeskMask({ ...mask, width: 4 })).toBe(false);
    expect(isDeskMask({ ...mask, pageHeight: Number.NaN })).toBe(false);
    expect(isDeskMask({ ...mask, y: -1 })).toBe(false);
    expect(deskMaskKey({ ...mask, x: 300.4 })).toBe("300,200,400,300,1200,800");
    expect(isDeskState({ tabIds: ["a"], grab: null, masks: [{ tabId: "a", mask, width: 800, height: 600 }] })).toBe(true);
    expect(isDeskState({ tabIds: ["a"], grab: null, masks: [{ tabId: "a", mask, width: 0, height: 600 }] })).toBe(false);
    expect(isDeskState({ tabIds: ["a"], grab: null, masks: [{ tabId: "a", mask: { ...mask, width: 0 }, width: 8, height: 6 }] })).toBe(false);
  });

  it("accepts a grab only with a finite point", () => {
    expect(isDeskGrab({ tabId: "a", x: 10, y: 20 })).toBe(true);
    expect(isDeskGrab({ tabId: "a", x: Number.NaN, y: 20 })).toBe(false);
    expect(isDeskGrab({ x: 1, y: 2 })).toBe(false);
  });

  it("takes whether a tab's icon in the dock is under the pointer only as a boolean, or its absence", () => {
    expect(isDeskState({ tabIds: ["a"], grab: null, dockHover: true })).toBe(true);
    expect(isDeskState({ tabIds: ["a"], grab: null, dockHover: false })).toBe(true);
    expect(isDeskState({ tabIds: ["a"], grab: null, dockHover: "a" })).toBe(false);
  });

  it("closes a hovered dock icon's tab on ⇧⌫ going down, and on no other key", () => {
    const key = { type: "keyDown", key: "Backspace", shift: true, control: false, alt: false, meta: false };
    expect(isDockCloseKey(key)).toBe(true);
    expect(isDockCloseKey({ ...key, type: "keyUp" })).toBe(false);
    expect(isDockCloseKey({ ...key, shift: false })).toBe(false);
    expect(isDockCloseKey({ ...key, meta: true })).toBe(false);
    expect(isDockCloseKey({ ...key, alt: true })).toBe(false);
    expect(isDockCloseKey({ ...key, control: true })).toBe(false);
    expect(isDockCloseKey({ ...key, key: "Delete" })).toBe(false);
  });

  it("takes Tab and ⇧Tab, and nothing with another modifier, to turn a looked-at layout's windows round (DeskState.cycleKey)", () => {
    const key = { type: "keyDown" as const, key: "Tab", shift: false, control: false, alt: false, meta: false };
    expect(isDeskCycleKey(key)).toBe(true);
    expect(isDeskCycleKey({ ...key, shift: true })).toBe(true);
    expect(isDeskCycleKey({ ...key, type: "keyUp" })).toBe(false);
    expect(isDeskCycleKey({ ...key, control: true })).toBe(false);
    expect(isDeskCycleKey({ ...key, meta: true })).toBe(false);
    expect(isDeskCycleKey({ ...key, key: "Enter" })).toBe(false);
    expect(isDeskState({ tabIds: [], grab: null, cycleKey: true })).toBe(true);
    expect(isDeskState({ tabIds: [], grab: null, cycleKey: "yes" })).toBe(false);
  });

  it("relays a desk page's press, Escape, the pointer coming to the dock, ⇧⌫ on a dock icon, or Tab on a layout looked at, and nothing else", () => {
    expect(isDeskPageInput("press")).toBe(true);
    expect(isDeskPageInput("escape")).toBe(true);
    expect(isDeskPageInput("dock")).toBe(true);
    expect(isDeskPageInput("close")).toBe(true);
    expect(isDeskPageInput("cycle")).toBe(true);
    expect(isDeskPageInput("cycleBack")).toBe(true);
    expect(isDeskPageInput("keyDown")).toBe(false);
    expect(isDeskPageInput(null)).toBe(false);
  });

  it("takes Shift and Option together for the grab key, and neither alone", () => {
    const keys = (held: Partial<{ shift: boolean; alt: boolean; meta: boolean }>) => ({ shift: false, alt: false, meta: false, ...held });
    expect(holdsDeskGrab(keys({ shift: true, alt: true }), "shift-alt")).toBe(true);
    expect(holdsDeskGrab(keys({ shift: true }), "shift-alt")).toBe(false);
    expect(holdsDeskGrab(keys({ alt: true }), "shift-alt")).toBe(false);
    expect(holdsDeskGrab(keys({ shift: true, meta: true }), "shift-alt")).toBe(false);
    // (Whatever else is held with it.)
    expect(holdsDeskGrab(keys({ shift: true, alt: true, meta: true }), "shift-alt")).toBe(true);
    // The keys that grab alone, and none at all.
    expect(holdsDeskGrab(keys({ alt: true }), "alt")).toBe(true);
    expect(holdsDeskGrab(keys({ shift: true }), "alt")).toBe(false);
    expect(holdsDeskGrab(keys({ meta: true }), "meta")).toBe(true);
    expect(holdsDeskGrab(keys({ shift: true, alt: true }), "meta")).toBe(false);
    expect(holdsDeskGrab(keys({ shift: true, alt: true, meta: true }), null)).toBe(false);
  });

  it("reads the grab key from an input event's modifiers, whatever Electron calls ⌘", () => {
    expect(holdsDeskModifier(["shift", "alt", "leftbuttondown"], "shift-alt")).toBe(true);
    expect(holdsDeskModifier(["Shift", "Alt"], "shift-alt")).toBe(true);
    expect(holdsDeskModifier(["shift", "leftbuttondown"], "shift-alt")).toBe(false);
    expect(holdsDeskModifier(["alt", "leftbuttondown"], "shift-alt")).toBe(false);
    expect(holdsDeskModifier(["leftbuttondown"], "shift-alt")).toBe(false);
    expect(holdsDeskModifier(["cmd"], "meta")).toBe(true);
    expect(holdsDeskModifier(["command"], "meta")).toBe(true);
    expect(holdsDeskModifier(["alt"], "alt")).toBe(true);
    expect(holdsDeskModifier(["shift", "alt"], null)).toBe(false);
    expect(holdsDeskModifier(undefined, "shift-alt")).toBe(false);
  });

  it("takes a drag sample's Shift reading (the desk's snap key) only as a boolean, and its absence", () => {
    expect(isDragSample({ x: 1, y: 2, phase: "move" })).toBe(true);
    expect(isDragSample({ x: 1, y: 2, phase: "move", shift: true })).toBe(true);
    expect(isDragSample({ x: 1, y: 2, phase: "up", shift: false })).toBe(true);
    expect(isDragSample({ x: 1, y: 2, phase: "move", shift: "yes" })).toBe(false);
  });

  it("takes a press from the floating player's view on its picture or one of its edges, and its view stands out from the picture all round", () => {
    expect(isDeskPipInput({ type: "grab", x: 1, y: 2 })).toBe(true);
    expect(isDeskPipInput({ type: "grab", x: 1, y: 2, edge: "se" })).toBe(true);
    expect(isDeskPipInput({ type: "grab", x: 1, y: 2, edge: "middle" })).toBe(false);
    expect(isDeskPipInput({ type: "grab", x: 1, y: 2, edge: 3 })).toBe(false);
    expect(isDeskPipInput({ type: "grab", x: Number.NaN, y: 2 })).toBe(false);
    expect(deskPipSlot({ x: 100, y: 50, width: 320, height: 180 })).toEqual({
      x: 100 - DESK_PIP_OUTSET,
      y: 50 - DESK_PIP_OUTSET,
      width: 320 + DESK_PIP_OUTSET * 2,
      height: 180 + DESK_PIP_OUTSET * 2,
    });
  });

  it("lets the drag layer hold the resize cursors a window's corners need", () => {
    for (const cursor of ["nwse-resize", "nesw-resize", "ew-resize", "ns-resize", "grabbing", "col-resize"]) expect(isDragCursor(cursor)).toBe(true);
    expect(isDragCursor("pointer")).toBe(false);
  });
});

describe("the desk's prompt view, as the shell places it", () => {
  it("takes a box in the window, with or without the keyboard", () => {
    expect(isDeskBarViewPlace({ bounds: { x: 900, y: 820, width: 512, height: 78 } })).toBe(true);
    expect(isDeskBarViewPlace({ bounds: { x: 900, y: 820, width: 512, height: 78 }, focus: true })).toBe(true);
    // (A box that begins left of the window, or above it, is main's to clip.)
    expect(isDeskBarViewPlace({ bounds: { x: -8, y: -4, width: 512, height: 78 } })).toBe(true);
  });

  it("refuses what is no box: nothing, an empty one, one past any window, a number that is not one", () => {
    expect(isDeskBarViewPlace(null)).toBe(false);
    expect(isDeskBarViewPlace({})).toBe(false);
    expect(isDeskBarViewPlace({ bounds: { x: 0, y: 0, width: 0, height: 78 } })).toBe(false);
    expect(isDeskBarViewPlace({ bounds: { x: 0, y: 0, width: 512, height: 0 } })).toBe(false);
    expect(isDeskBarViewPlace({ bounds: { x: 0, y: 0, width: 5000, height: 78 } })).toBe(false);
    expect(isDeskBarViewPlace({ bounds: { x: Number.NaN, y: 0, width: 512, height: 78 } })).toBe(false);
    expect(isDeskBarViewPlace({ bounds: { x: 0, y: 0, width: 512, height: 78 }, focus: "yes" })).toBe(false);
  });

  it("is opened under one name, which main alone makes a view of", () => {
    expect(DESK_BAR_VIEW_FRAME).toBe("pistachio-desk-prompt");
  });
});
