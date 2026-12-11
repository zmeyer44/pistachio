/**
 * The shortcut sheet: ⌥ held on its own for a second brings up every key the
 * window answers, over whatever is up; letting go puts it away. Main reads the
 * hold from whichever view has the keyboard (as it reads the tab switcher's,
 * ./tab-switcher.ts) and tells the shell, which draws the sheet
 * (components/ShortcutSheet.tsx).
 */

import { passedKeystroke, type PassedKeystroke } from "./tab-switcher.js";

/** How long ⌥ is held, with nothing else, before the sheet comes up. */
export const SHORTCUT_SHEET_HOLD_MS = 1_000;

/**
 * Farther than this (px) between the hold's start and its end and the pointer
 * was going somewhere: ⌥ was held for that (an Option-click, a design tool's
 * measuring), not to look at the keys.
 */
export const SHORTCUT_SHEET_DRIFT = 12;

/** What the gesture needs of a key event; Electron's `Input` has these fields. */
export interface SheetKey {
  type: string;
  key: string;
  control: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
  isAutoRepeat?: boolean;
}

/** ⌥ down and no other modifier. */
export function optionAlone(flags: Pick<SheetKey, "alt" | "control" | "meta" | "shift">): boolean {
  return flags.alt && !flags.control && !flags.meta && !flags.shift;
}

export interface SheetOutcome {
  /** The sheet was up and this key put it away. */
  closed: boolean;
  /**
   * The key that put it away is one to act on — anything but ⌥'s release
   * (Space with ⌥ still down, a letter, ⌘): it goes on to wherever it was going.
   */
  passOn: boolean;
}

const NOTHING: SheetOutcome = { closed: false, passOn: false };

type Phase = "idle" | "armed" | "open";

/**
 * The held-⌥ gesture. ⌥ pressed with no other modifier ARMS it; the caller's
 * timer (SHORTCUT_SHEET_HOLD_MS) then calls `holdElapsed`, which opens it if
 * nothing else came first. Any other key, ⌥'s release, or a press of the
 * pointer (`disarm`) before then leaves it idle. Once open, ⌥'s release closes
 * it, and so does any other key — that key then goes on (SheetOutcome.passOn).
 *
 * Releases are read from each event's flags as well as from ⌥'s own keyUp: a
 * view can drop key-ups (./double-shift.ts), and the next key's flags still
 * say whether ⌥ is down.
 */
export class ShortcutSheetGesture {
  #phase: Phase = "idle";

  get armed(): boolean {
    return this.#phase === "armed";
  }

  get open(): boolean {
    return this.#phase === "open";
  }

  key(input: SheetKey): SheetOutcome {
    if (input.type !== "keyDown" && input.type !== "keyUp") return NOTHING;
    const isOption = input.key === "Alt";
    switch (this.#phase) {
      case "idle":
        if (input.type === "keyDown" && isOption && input.isAutoRepeat !== true && optionAlone(input)) this.#phase = "armed";
        return NOTHING;
      case "armed":
        // (A held key repeats; ⌥ itself never counts against its own hold.)
        if (input.type === "keyDown" && isOption && optionAlone(input)) return NOTHING;
        this.#phase = "idle";
        return NOTHING;
      case "open":
        if (input.type === "keyDown" && isOption && optionAlone(input)) return NOTHING;
        this.#phase = "idle";
        // (Escape only puts the sheet away: it is no key for the page under it.)
        return { closed: true, passOn: input.type === "keyDown" && !isOption && input.key !== "Escape" };
    }
  }

  /** The hold ran its time: true when the sheet opens now. */
  holdElapsed(): boolean {
    if (this.#phase !== "armed") return false;
    this.#phase = "open";
    return true;
  }

  /** The pointer was pressed or scrolled: ⌥ held for that is not a hold for the sheet. */
  disarm(): void {
    if (this.#phase === "armed") this.#phase = "idle";
  }

  /** Back to idle whatever the phase (the window lost the keyboard, ⌥ is up as the OS has it): true if the sheet was open. */
  reset(): boolean {
    const wasOpen = this.#phase === "open";
    this.#phase = "idle";
    return wasOpen;
  }
}

/**
 * The keystroke to send on to the page for a key struck over the sheet, or null for one `sendInputEvent` has no name
 * for. ⌥ is down, so the character is the composed one (⌥Space is a no-break space, ⌥L is "¬"): the physical key names
 * it instead — as every binding with ⌥ in it is matched (shortcutFromEvent) — and nothing is typed with it, the
 * composed character being the sheet's hold's, not the person's.
 */
export function sheetPassedKeystroke(input: SheetKey & { code?: string }): PassedKeystroke | null {
  const physical = input.alt && !input.meta && !input.control ? /^(?:Key([A-Z])|Digit([0-9])|(Space))$/.exec(input.code ?? "") : null;
  if (physical === null) return passedKeystroke(input);
  const modifiers: PassedKeystroke["modifiers"] = input.shift ? ["shift", "alt"] : ["alt"];
  return { keyCode: physical[1]?.toLowerCase() ?? physical[2] ?? "Space", modifiers, char: false, edit: null };
}
