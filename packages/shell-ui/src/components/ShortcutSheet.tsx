import { useEffect, useMemo } from "react";
import type { ShortcutPlatform } from "@pistachio/shell-contracts/shortcuts";
import { nativeApi } from "../api";
import { cn } from "../lib/cn";
import { deskAvailable, shortcutSurface } from "../lib/desk/open";
import { useDeskStore } from "../lib/desk/store";
import { shortcutSheetGroups, type SheetKeys } from "../lib/shortcut-sheet";
import { useAppStore, type AppState } from "../store";
import { Kbd } from "./ui/kbd";

const PLATFORM: ShortcutPlatform = /Mac|iPhone|iPad/.test(navigator.platform) ? "darwin" : "other";

/** Something else has the window: the sheet does not come up over it (main asks the same of the overlays it knows). */
function sheetRefused(state: AppState): boolean {
  return (
    state.overlay !== "none" ||
    state.onboardingOpen ||
    state.screenshotSelecting ||
    state.error !== null ||
    state.glance !== null ||
    state.tabSwitcher !== null
  );
}

function closeSheet(): void {
  const state = useAppStore.getState();
  if (state.overlay === "shortcut-sheet") state.setOverlay("none");
}

/**
 * The shortcut sheet: ⌥ held on its own for a second shows every key the window answers, as the person has them —
 * Settings → Shortcuts, to be read at a glance — in the address modal's material; letting go puts it away. Main reads
 * the hold from whichever view has the keyboard and says when it begins and ends
 * (@pistachio/shell-contracts/shortcut-sheet); this draws it.
 */
export function ShortcutSheet() {
  const open = useAppStore((state) => state.overlay === "shortcut-sheet");
  const overlayReady = useAppStore((state) => state.overlayReady);
  const shortcuts = useAppStore((state) => state.settings.shortcuts);
  const doubleShift = useAppStore((state) => state.settings.bookmarks.doubleShift);
  const grab = useDeskStore((state) => state.variants.grab);

  useEffect(
    () =>
      nativeApi()?.onShortcutSheet((wanted) => {
        const state = useAppStore.getState();
        if (!wanted) closeSheet();
        else if (!sheetRefused(state)) state.setOverlay("shortcut-sheet");
      }),
    [],
  );

  // Main hears ⌥'s release; the keys' and the pointer's own flags say it too, should a release go unheard.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.key === "Escape") closeSheet();
    };
    // (Only a pointer that really moved: Chromium replays a resting one as moves when the layout under it changes — the
    // sheet coming up — and this document never heard ⌥ go down in a page's view.)
    let at: { x: number; y: number } | null = null;
    const onPointer = (event: PointerEvent) => {
      const moved = at !== null && (at.x !== event.screenX || at.y !== event.screenY);
      at = { x: event.screenX, y: event.screenY };
      if (moved && !event.altKey) closeSheet();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("pointermove", onPointer, true);
    window.addEventListener("blur", closeSheet);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("pointermove", onPointer, true);
      window.removeEventListener("blur", closeSheet);
    };
  }, [open]);

  const groups = useMemo(
    () =>
      open
        ? shortcutSheetGroups({ shortcuts, surface: shortcutSurface(), platform: PLATFORM, grab: deskAvailable() ? grab : null, doubleShift })
        : [],
    [open, shortcuts, grab, doubleShift],
  );

  if (!open) return null;

  return (
    <div
      className={cn("no-drag fixed inset-0 z-40 grid place-items-center p-6", !overlayReady && "pointer-events-none opacity-0")}
      data-testid="shortcut-sheet-veil"
      data-ready={overlayReady ? "" : undefined}
      // (Any press puts it away: it is there to be read, not used.)
      onPointerDown={closeSheet}
      onContextMenu={(event) => event.preventDefault()}
    >
      {/* The scrim is the sheet's sibling, as under the address modal: a backdrop root would leave the sheet's blur
          nothing to blur (.palette-surface). */}
      <div aria-hidden="true" className={cn("veil absolute inset-0", overlayReady && "animate-backdrop-in")} />
      <div
        role="dialog"
        aria-label="Keyboard shortcuts"
        data-testid="shortcut-sheet"
        className={cn(
          "palette-surface relative flex max-h-full w-[960px] max-w-full flex-col overflow-hidden rounded-[28px] shadow-modal",
          overlayReady && "animate-overlay-in",
        )}
      >
        <header className="flex shrink-0 items-center justify-between gap-6 px-7 pt-6 pb-4">
          <h2 className="text-[15px] font-semibold text-gray-1000">Keyboard shortcuts</h2>
          <p className="flex items-center gap-1.5 text-[12px] text-gray-700">
            Let go of <Kbd small>{PLATFORM === "darwin" ? "⌥" : "Alt"}</Kbd> to close
          </p>
        </header>
        {/* The columns are the inner box's, of its own height: in a box of fixed height they would run on sideways. */}
        <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-3">
          <div className="gap-x-10 [columns:3_240px]">
            {groups.map((group) => (
              <section key={group.title} className="mb-5 break-inside-avoid" data-testid="shortcut-sheet-group">
                <h3 className="mb-1 text-[12px] font-medium text-gray-700">{group.title}</h3>
                <ul>
                  {group.rows.map((row) => (
                    <li key={row.id} className="flex h-7 items-center justify-between gap-3" data-testid="shortcut-sheet-row" data-action={row.id}>
                      <span className="min-w-0 truncate text-[13px] text-gray-1000">{row.label}</span>
                      <RowKeys keys={row.keys} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
        <footer className="shrink-0 border-t border-alpha-200 px-7 py-3 text-[12px] text-gray-700">
          Change any of these in Settings → Shortcuts.
        </footer>
      </div>
    </div>
  );
}

function RowKeys({ keys }: { keys: SheetKeys }) {
  const word = "text-[12px] text-gray-700";
  switch (keys.kind) {
    case "keys":
      return <Kbd small>{keys.label}</Kbd>;
    case "range":
      return (
        <span className="flex shrink-0 items-center gap-1">
          <Kbd small>{keys.from}</Kbd>
          <span className={word}>–</span>
          <Kbd small>{keys.to}</Kbd>
        </span>
      );
    case "hold":
      return (
        <span className="flex shrink-0 items-center gap-1.5">
          <span className={word}>hold</span>
          <Kbd small>{keys.label}</Kbd>
          {keys.then === undefined ? null : <span className={word}>+ {keys.then}</span>}
        </span>
      );
    case "twice":
      return (
        <span className="flex shrink-0 items-center gap-1">
          <Kbd small>{keys.label}</Kbd>
          <Kbd small>{keys.label}</Kbd>
        </span>
      );
  }
}
