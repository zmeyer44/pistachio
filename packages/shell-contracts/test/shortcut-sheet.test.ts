import { describe, expect, it } from "vitest";
import { optionAlone, sheetPassedKeystroke, ShortcutSheetGesture, type SheetKey } from "../src/shortcut-sheet.js";

const NONE = { control: false, meta: false, alt: false, shift: false };

function key(type: "keyDown" | "keyUp", name: string, flags: Partial<SheetKey & { code: string }> = {}): SheetKey & { code?: string } {
  return { type, key: name, ...NONE, ...flags };
}

const optionDown = key("keyDown", "Alt", { alt: true });
const optionUp = key("keyUp", "Alt");

/** A gesture with ⌥ held and the hold run out: the sheet is up. */
function opened(): ShortcutSheetGesture {
  const gesture = new ShortcutSheetGesture();
  gesture.key(optionDown);
  expect(gesture.holdElapsed()).toBe(true);
  return gesture;
}

describe("the shortcut sheet's ⌥ hold", () => {
  it("arms on ⌥ alone and opens when the hold runs out", () => {
    const gesture = new ShortcutSheetGesture();
    expect(gesture.key(optionDown)).toEqual({ closed: false, passOn: false });
    expect(gesture.armed).toBe(true);
    // ⌥ repeating is still the same hold.
    gesture.key({ ...optionDown, isAutoRepeat: true });
    expect(gesture.armed).toBe(true);
    expect(gesture.holdElapsed()).toBe(true);
    expect(gesture.open).toBe(true);
  });

  it("never arms on ⌥ pressed with another modifier, or on another modifier", () => {
    for (const input of [
      key("keyDown", "Alt", { alt: true, meta: true }),
      key("keyDown", "Alt", { alt: true, shift: true }),
      key("keyDown", "Alt", { alt: true, control: true }),
      key("keyDown", "Shift", { shift: true }),
      key("keyDown", "Meta", { meta: true }),
    ]) {
      const gesture = new ShortcutSheetGesture();
      gesture.key(input);
      expect(gesture.armed).toBe(false);
      expect(gesture.holdElapsed()).toBe(false);
    }
  });

  it("is no hold once another key, ⌥'s release, or the pointer comes before the time is up", () => {
    const interruptions: ((gesture: ShortcutSheetGesture) => void)[] = [
      (gesture) => gesture.key(key("keyDown", "∫", { alt: true, code: "KeyB" })),
      (gesture) => gesture.key(key("keyDown", "Meta", { alt: true, meta: true })),
      (gesture) => gesture.key(key("keyDown", "Shift", { alt: true, shift: true })),
      (gesture) => gesture.key(optionUp),
      // A key held from before ⌥ went down, let go during the hold.
      (gesture) => gesture.key(key("keyUp", "a", { alt: true })),
      (gesture) => gesture.disarm(),
    ];
    for (const interrupt of interruptions) {
      const gesture = new ShortcutSheetGesture();
      gesture.key(optionDown);
      interrupt(gesture);
      expect(gesture.armed).toBe(false);
      expect(gesture.holdElapsed()).toBe(false);
      expect(gesture.open).toBe(false);
    }
  });

  it("closes on ⌥'s release — by its keyUp, or by the flags of whatever key comes next — and passes nothing on", () => {
    expect(opened().key(optionUp)).toEqual({ closed: true, passOn: false });
    // The release went unheard: a later key without ⌥ says so.
    const gesture = opened();
    expect(gesture.key(key("keyDown", "a"))).toEqual({ closed: true, passOn: true });
    expect(gesture.open).toBe(false);
  });

  it("closes on any other key, which goes on — but Escape only closes", () => {
    expect(opened().key(key("keyDown", " ", { alt: true }))).toEqual({ closed: true, passOn: true });
    expect(opened().key(key("keyDown", "Meta", { alt: true, meta: true }))).toEqual({ closed: true, passOn: true });
    expect(opened().key(key("keyDown", "Escape", { alt: true }))).toEqual({ closed: true, passOn: false });
    // ⌥ still held, repeating, is nothing.
    const gesture = opened();
    expect(gesture.key({ ...optionDown, isAutoRepeat: true })).toEqual({ closed: false, passOn: false });
    expect(gesture.open).toBe(true);
  });

  it("a press disarms a hold, never an open sheet (the caller puts that away); reset says whether it was open", () => {
    const gesture = opened();
    gesture.disarm();
    expect(gesture.open).toBe(true);
    expect(gesture.reset()).toBe(true);
    expect(gesture.reset()).toBe(false);
    // Idle again: the next ⌥ arms afresh.
    gesture.key(optionDown);
    expect(gesture.armed).toBe(true);
  });

  it("reads ⌥ alone from a set of flags", () => {
    expect(optionAlone({ ...NONE, alt: true })).toBe(true);
    expect(optionAlone({ ...NONE, alt: true, shift: true })).toBe(false);
    expect(optionAlone(NONE)).toBe(false);
  });
});

describe("a key struck over the sheet, sent on to the page", () => {
  it("is named by its physical key with ⌥ alone, typing nothing — ⌥Space reaches the page as ⌥Space", () => {
    expect(sheetPassedKeystroke({ ...key("keyDown", " ", { alt: true }), code: "Space" })).toEqual({
      keyCode: "Space",
      modifiers: ["alt"],
      char: false,
      edit: null,
    });
    expect(sheetPassedKeystroke({ ...key("keyDown", "¬", { alt: true }), code: "KeyL" })).toEqual({
      keyCode: "l",
      modifiers: ["alt"],
      char: false,
      edit: null,
    });
    expect(sheetPassedKeystroke({ ...key("keyDown", "⁄", { alt: true, shift: true }), code: "Digit1" })?.keyCode).toBe("1");
    expect(sheetPassedKeystroke({ ...key("keyDown", "⁄", { alt: true, shift: true }), code: "Digit1" })?.modifiers).toEqual(["shift", "alt"]);
  });

  it("is the switcher's keystroke for anything else: an arrow, a ⌘ key", () => {
    expect(sheetPassedKeystroke({ ...key("keyDown", "ArrowLeft", { alt: true }), code: "ArrowLeft" })).toMatchObject({
      keyCode: "Left",
      modifiers: ["alt"],
    });
    expect(sheetPassedKeystroke({ ...key("keyDown", "†", { alt: true, meta: true }), code: "KeyT" })).toMatchObject({
      keyCode: "t",
      modifiers: ["alt", "meta"],
    });
  });
});
