import { describe, expect, it } from "vitest";
import { DEFAULT_SHORTCUTS, SHORTCUT_DEFINITIONS, shortcutLabel } from "@pistachio/shell-contracts/shortcuts";
import { shortcutSheetGroups, type SheetSource } from "../src/lib/shortcut-sheet";

const DESKTOP: SheetSource = { shortcuts: DEFAULT_SHORTCUTS, surface: "native", platform: "darwin", grab: "shift-alt", doubleShift: true };

function rowsOf(source: SheetSource) {
  return shortcutSheetGroups(source).flatMap((group) => group.rows.map((row) => ({ group: group.title, ...row })));
}

describe("the shortcut sheet's rows", () => {
  it("lists every action the desktop offers that has a key, in Settings' groups and order, with the held keys last", () => {
    const groups = shortcutSheetGroups(DESKTOP);
    expect(groups.map((group) => group.title)).toEqual(["Tabs", "Spaces", "Page", "Window", "Agent", "Gestures"]);
    const rows = rowsOf(DESKTOP);
    const listed = new Set(rows.map((row) => row.id));
    for (const definition of SHORTCUT_DEFINITIONS) {
      if (definition.id.startsWith("goToSpace")) continue;
      const offered = definition.surfaces === undefined || definition.surfaces.includes("native");
      expect(listed.has(definition.id), definition.id).toBe(offered && DEFAULT_SHORTCUTS[definition.id] !== null);
    }
    expect(rows.find((row) => row.id === "toggleNub")).toMatchObject({ group: "Agent", label: "Hide or show the nub", keys: { kind: "keys", label: "⌥Space" } });
    expect(rows.find((row) => row.id === "newTab")?.keys).toEqual({ kind: "keys", label: "⌘T" });
  });

  it("shows the person's own keys, and leaves out an action they took the key from", () => {
    const rows = rowsOf({ ...DESKTOP, shortcuts: { ...DEFAULT_SHORTCUTS, newTab: "Mod+K", openNotes: "Mod+Alt+O", reload: null } });
    expect(rows.find((row) => row.id === "newTab")?.keys).toEqual({ kind: "keys", label: "⌘K" });
    expect(rows.find((row) => row.id === "openNotes")?.keys).toEqual({ kind: "keys", label: shortcutLabel("Mod+Alt+O", "darwin") });
    expect(rows.some((row) => row.id === "reload")).toBe(false);
  });

  it("folds the spaces' keys into one row while they run on, and lists them one by one when they do not", () => {
    const folded = shortcutSheetGroups(DESKTOP).find((group) => group.title === "Spaces")?.rows;
    expect(folded).toEqual([
      { id: "goToHome", label: "Go to Home", keys: { kind: "keys", label: "⌘1" } },
      { id: "goToSpaces", label: "Go to space 1–8", keys: { kind: "range", from: "⌘2", to: "⌘9" } },
    ]);
    const broken = shortcutSheetGroups({ ...DESKTOP, shortcuts: { ...DEFAULT_SHORTCUTS, goToSpace3: "Mod+Alt+4" } }).find(
      (group) => group.title === "Spaces",
    )?.rows;
    expect(broken?.map((row) => row.id)).toEqual(["goToHome", ...Array.from({ length: 8 }, (_, index) => `goToSpace${index + 1}`)]);
    const missing = shortcutSheetGroups({ ...DESKTOP, shortcuts: { ...DEFAULT_SHORTCUTS, goToSpace8: null } }).find((group) => group.title === "Spaces")?.rows;
    expect(missing?.map((row) => row.id)).toEqual(["goToHome", ...Array.from({ length: 7 }, (_, index) => `goToSpace${index + 1}`)]);
  });

  it("lists the held keys as this window has them: the switcher's hold, the desk's grab key, the double Shift", () => {
    expect(shortcutSheetGroups(DESKTOP).at(-1)).toEqual({
      title: "Gestures",
      rows: [
        { id: "switchTabs", label: "Switch tabs", keys: { kind: "hold", label: "⌥⌘" } },
        { id: "grabWindow", label: "Move a window", keys: { kind: "hold", label: "⌥⇧", then: "drag" } },
        { id: "doubleShift", label: "Bookmark this page", keys: { kind: "twice", label: "⇧" } },
      ],
    });
    const plain = rowsOf({ ...DESKTOP, grab: "off", doubleShift: false }).filter((row) => row.group === "Gestures");
    expect(plain.map((row) => row.id)).toEqual(["switchTabs"]);
    expect(rowsOf({ ...DESKTOP, grab: "meta" }).find((row) => row.id === "grabWindow")?.keys).toEqual({ kind: "hold", label: "⌘", then: "drag" });
  });

  it("lists only the web's own on the web: no desk, no held keys", () => {
    const rows = rowsOf({ ...DESKTOP, surface: "stream", grab: null });
    expect(rows.some((row) => row.group === "Gestures" || row.group === "Spaces")).toBe(false);
    expect(rows.find((row) => row.id === "toggleSplit")?.keys).toEqual({ kind: "keys", label: "⌘\\" });
    expect(rows.some((row) => row.id === "toggleNub")).toBe(false);
  });
});
