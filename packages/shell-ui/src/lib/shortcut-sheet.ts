/**
 * What the shortcut sheet lists (components/ShortcutSheet.tsx): every action this surface offers that has a key, as
 * the person has them now — Settings → Shortcuts' list, read-only — and the held keys that are no binding (the tab
 * switcher's hold, the desk's grab key, the double Shift).
 */
import {
  SHORTCUT_DEFINITIONS,
  shortcutLabel,
  shortcutOffered,
  type ShortcutActionId,
  type ShortcutDefinition,
  type ShortcutPlatform,
  type ShortcutSettings,
  type ShortcutSurface,
} from "@pistachio/shell-contracts/shortcuts";
import type { DeskGrab } from "./desk/store";

/** How a row's keys are drawn. */
export type SheetKeys =
  /** One key cap: "⌘T". */
  | { kind: "keys"; label: string }
  /** The first and last of a run: "⌘2" – "⌘9". */
  | { kind: "range"; from: string; to: string }
  /** Held down, and what is done meanwhile, if anything: "hold ⌥⌘", "hold ⌥⇧ and drag". */
  | { kind: "hold"; label: string; then?: string }
  /** Tapped twice: "⇧ ⇧". */
  | { kind: "twice"; label: string };

export interface SheetRow {
  id: string;
  label: string;
  keys: SheetKeys;
}

export interface SheetGroup {
  title: string;
  rows: SheetRow[];
}

/** Settings → Shortcuts' order; the held keys last. */
const GROUPS: readonly ShortcutDefinition["group"][] = ["Tabs", "Spaces", "Page", "Window", "Agent"];

/** The spaces under Home, in rail order: listed as one row when their keys run on (⌘2 … ⌘9). */
const SPACE_KEYS: readonly ShortcutActionId[] = [
  "goToSpace1",
  "goToSpace2",
  "goToSpace3",
  "goToSpace4",
  "goToSpace5",
  "goToSpace6",
  "goToSpace7",
  "goToSpace8",
];

export interface SheetSource {
  shortcuts: ShortcutSettings;
  surface: ShortcutSurface;
  platform: ShortcutPlatform;
  /** The desk's grab key (Settings → Desk), or null where there is no desk. */
  grab: DeskGrab | null;
  /** Tapping Shift twice bookmarks the page (Settings → Bookmarks). */
  doubleShift: boolean;
}

export function shortcutSheetGroups(source: SheetSource): SheetGroup[] {
  const { shortcuts, surface, platform } = source;
  const groups: SheetGroup[] = [];
  for (const title of GROUPS) {
    const definitions = SHORTCUT_DEFINITIONS.filter((definition) => definition.group === title && shortcutOffered(definition, surface));
    const run = title === "Spaces" ? spaceRun(shortcuts, platform) : null;
    const rows: SheetRow[] = [];
    for (const definition of definitions) {
      if (run !== null && SPACE_KEYS.includes(definition.id)) {
        if (definition.id === SPACE_KEYS[0]) rows.push(run);
        continue;
      }
      const label = shortcutLabel(shortcuts[definition.id], platform);
      if (label !== null) rows.push({ id: definition.id, label: definition.label, keys: { kind: "keys", label } });
    }
    if (rows.length > 0) groups.push({ title, rows });
  }
  const held = heldRows(source);
  if (held.length > 0) groups.push({ title: "Gestures", rows: held });
  return groups;
}

/**
 * The spaces' keys as one row, "Go to space 1–8" over ⌘2 – ⌘9, when every one is bound and they run on: the same
 * modifiers, each digit one past the last. Null otherwise — each is listed as it is.
 */
function spaceRun(shortcuts: ShortcutSettings, platform: ShortcutPlatform): SheetRow | null {
  const bindings = SPACE_KEYS.map((id) => shortcuts[id]);
  const parts = bindings.map((binding) => (binding === null ? null : /^(.*\+)?([0-9])$/.exec(binding)));
  const first = parts[0];
  if (first === null || first === undefined) return null;
  const prefix = first[1] ?? "";
  const start = Number(first[2]);
  const runs = parts.every((part, index) => part !== null && (part[1] ?? "") === prefix && Number(part[2]) === start + index);
  if (!runs) return null;
  const from = shortcutLabel(bindings[0] ?? null, platform);
  const to = shortcutLabel(bindings.at(-1) ?? null, platform);
  if (from === null || to === null) return null;
  return { id: "goToSpaces", label: `Go to space 1–${SPACE_KEYS.length}`, keys: { kind: "range", from, to } };
}

/** The keys held or tapped that no binding holds, as this window has them. */
function heldRows({ surface, platform, grab, doubleShift }: SheetSource): SheetRow[] {
  const mac = platform === "darwin";
  const rows: SheetRow[] = [];
  // (Main reads these from the native window's keys: the web's shell has none of them.)
  if (surface !== "native") return rows;
  rows.push({ id: "switchTabs", label: "Switch tabs", keys: { kind: "hold", label: mac ? "⌥⌘" : "Ctrl+Alt" } });
  const grabLabel = grab === "shift-alt" ? (mac ? "⌥⇧" : "Alt+Shift") : grab === "alt" ? (mac ? "⌥" : "Alt") : grab === "meta" ? (mac ? "⌘" : "Ctrl") : null;
  if (grabLabel !== null) rows.push({ id: "grabWindow", label: "Move a window", keys: { kind: "hold", label: grabLabel, then: "drag" } });
  if (doubleShift) rows.push({ id: "doubleShift", label: "Bookmark this page", keys: { kind: "twice", label: mac ? "⇧" : "Shift" } });
  return rows;
}
