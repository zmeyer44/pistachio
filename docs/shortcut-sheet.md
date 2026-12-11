# The shortcut sheet

Hold ⌥ on its own for a second, anywhere in the window, and every key the window answers comes up over it; let go and it is gone. Built 2026-12-08 at the person's request: "a handy short-cut cheat sheet modal that appears after the user holds the option key (and no other keys) for 1s. It should disappear once the option key is released."

## 1. What a person does

- **Hold ⌥, nothing else, for a second** (`SHORTCUT_SHEET_HOLD_MS`). This works from a page, the sidebar, the desk, or the nub's prompt. The sheet comes up over everything: the pages go under their stills, as they do under the address modal, and the sidebar's floating video steps down.
- **It lists the keys as the person has them.** This is Settings → Shortcuts read-only: every action the desktop offers that has a key, in Settings' groups (Tabs, Spaces, Page, Window, Agent). A key the person changed shows as theirs, and an action with no key is left out.
  - The spaces' keys fold into one row, *Go to space 1–8* ⌘2 – ⌘9, while they run on. Otherwise each is listed.
  - Last, *Gestures*: the keys no binding holds.
    - *Switch tabs*: hold ⌥⌘.
    - *Move a window*: hold the desk's grab key and drag.
    - *Bookmark this page*: ⇧ ⇧, while that is on.
- **Let go of ⌥ and it is gone.** The keyboard goes back to where it was: the page, the find bar, the bookmark card, or the nub's prompt.
- **Any other key also puts it away, and goes on** to the page that had the keyboard. ⌥Space still tucks the nub, ⌥⌘T still tiles, and ⌥← still moves a word.
  - Escape only puts it away.
  - A press anywhere only puts it away.
- **Not a hold:**
  - ⌥ with another modifier.
  - Another key or a press of the pointer before the second is up: an Option-click, ⌥ held while typing.
  - A pointer that travelled more than `SHORTCUT_SHEET_DRIFT` (12 px) over the second, such as ⌥ held in a design tool while measuring.
- **It does not come up:**
  - Over another overlay: the address modal, Settings, a page over the content hole, the tab switcher, a Glance, a dialog.
  - During a drag or a screenshot's area.
  - While the desk's grab key is ⌥ alone (Settings → Desk). Held, ⌥ is then about to take a window.

## 2. How it works

**Main reads the hold** from every view's keys, in `relayChromeInput` in `apps/desktop/src/main/index.ts`. Those are the shell's, the utility views', the prompt view's and every page's. The tab switcher's hold is read the same way.

**The gesture** is `ShortcutSheetGesture` in `packages/shell-contracts/src/shortcut-sheet.ts`, which is pure and unit-tested:

- ⌥ alone arms it.
- Main's timer calls `holdElapsed`.
- Releases are read from ⌥'s keyUp and from the flags of any later key, since a view can drop key-ups (`double-shift.ts`).

**At the end of the hold, main checks** the pointer's drift and the overlays it knows of. Off the spec seam, it also asks the OS (`native/os-keys`) whether ⌥ is still down alone. Then it does three things:

1. It remembers the view ⌥ was pressed in, which is the view that had the keyboard. This is read from the key, not from `isFocused()`, which is false for every view while the Mac is locked.
2. It gives the shell the keyboard, so that ⌥'s release is heard in a view whose keys main never consumed.
3. It says `onShortcutSheet(true)`.

While the sheet is up, main asks the OS every 150 ms whether ⌥ is still down. A release no view heard still puts the sheet away.

**When the sheet closes**, main gives the keyboard back with `giveKeyboardBackTo`, which the screenshot selector shares. That function also covers the nub's prompt view now, which it did not before. A key struck over the sheet is kept from the shell and struck into the page in front as the sheet comes down (`focusPageAfterOverlay`, the tab switcher's mechanism).

- The key is named by its physical key (`sheetPassedKeystroke`). With ⌥ down, macOS composes a character: ⌥Space is a no-break space, ⌥L is "¬". Bindings with ⌥ are matched by the physical key too.
- Nothing is typed with it.

**The shell draws it** in `components/ShortcutSheet.tsx`, with the rows from `lib/shortcut-sheet.ts`.

- It is the `"shortcut-sheet"` overlay, which is veiled, so the native utility views go under it.
- It uses the address modal's material (`.palette-surface`), scrim and entrance, and Settings' key caps (`Kbd`).
- It refuses itself while anything else holds the overlay slot.
- It also closes on its own when a key or a pointer that really moved says ⌥ is up.

## 3. Files

- `packages/shell-contracts/src/shortcut-sheet.ts`: the gesture, the timings, and the keystroke sent on.
- `packages/shell-contracts/src/ipc.ts`: `NativeSurfaceApi.onShortcutSheet` and the `pistachio:shortcut-sheet` channel.
- `apps/desktop/src/main/index.ts`: the relay, the timer, the OS watch, and the keyboard taken and given back.
- `apps/desktop/src/preload/index.ts`: the bridge.
- `packages/shell-ui/src/components/ShortcutSheet.tsx` and `packages/shell-ui/src/lib/shortcut-sheet.ts`: the sheet and its rows.
- Tests:
  - `packages/shell-contracts/test/shortcut-sheet.test.ts`
  - `packages/shell-ui/test/shortcut-sheet.test.ts`
  - `apps/desktop/e2e/tests/shortcut-sheet.spec.ts` (`@settings`)

## 4. Not done / open questions

- **No setting to turn it off or change the hold.** The tab switcher has one (Settings → Tabs). If ⌥ held alone turns out to be common in some site the person uses, that is the next thing to add.
- **Not on the web's shell.** The hold is read by main, and a browser tab has no main.
- **Gestures are partial.** The rows cover the switcher's ⌥⌘ only, not ⌃Tab, and not the desk's ⌃Z undo of a layout.
