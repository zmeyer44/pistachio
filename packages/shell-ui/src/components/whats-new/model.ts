import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { compareVersions } from "@pistachio/shell-contracts/whats-new";
import { useAppStore } from "../../store";
import { WHATS_NEW } from "../../whats-new/releases";
import type { WhatsNewEntry, WhatsNewFeature, WhatsNewRelease } from "../../whats-new/types";

/**
 * Everything the "What's new" page (WhatsNew.tsx) shows and does, apart from
 * how it looks: the features of the releases it was raised on, one at a
 * time.
 */

/** A feature on the page, with the release it arrived in. */
export interface ShownFeature extends WhatsNewFeature {
  version: string;
  /** `id` alone is unique only within a release. */
  key: string;
}

export interface WhatsNewModel {
  /** Null until the releases' chunks are in: the page draws nothing before then. */
  features: readonly ShownFeature[] | null;
  index: number;
  /** Which way the last move went, for the slide: "none" on the first feature shown. */
  direction: "none" | "forward" | "back";
  next(): void;
  back(): void;
  go(index: number): void;
  close(): void;
  /** Focused when the page opens: the dialog, never a button (see below). */
  dialogRef: RefObject<HTMLDivElement | null>;
  /** False for the page's first moments (see below). */
  armed: boolean;
}

/**
 * The page arrives on its own, often as the person reaches for the tab they
 * came back to. Until this has passed its buttons take no pointer, so that
 * click cannot land on "Done" and lose the news unread.
 */
const ARM_MS = 450;

/** How many features one showing holds at most, however many releases went by. */
export const WHATS_NEW_MAX_FEATURES = 8;

/**
 * The features of these releases, newest release first, in each release's
 * own order. Versions with no entry are passed by.
 */
export async function loadFeatures(versions: readonly string[], entries: readonly WhatsNewEntry[] = WHATS_NEW): Promise<ShownFeature[]> {
  const wanted = entries.filter((entry) => versions.includes(entry.version)).sort((a, b) => compareVersions(b.version, a.version));
  const releases: WhatsNewRelease[] = await Promise.all(wanted.map((entry) => entry.load()));
  return releases
    .flatMap((release) => release.features.map((feature) => ({ ...feature, version: release.version, key: `${release.version}:${feature.id}` })))
    .slice(0, WHATS_NEW_MAX_FEATURES);
}

export function useWhatsNew(): WhatsNewModel {
  const versions = useAppStore((s) => s.whatsNewShowing);
  const closeWhatsNew = useAppStore((s) => s.closeWhatsNew);
  const whatsNewShown = useAppStore((s) => s.whatsNewShown);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [features, setFeatures] = useState<readonly ShownFeature[] | null>(null);
  const [place, setPlace] = useState<{ index: number; direction: WhatsNewModel["direction"] }>({ index: 0, direction: "none" });
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    let live = true;
    void loadFeatures(versions)
      .then((loaded) => {
        if (!live) return;
        // Nothing to tell after all: the page goes down, and the news stays owed (to the next launch: closeWhatsNew).
        if (loaded.length === 0) closeWhatsNew();
        else setFeatures(loaded);
      })
      .catch((error: unknown) => {
        console.error("[whats-new] could not load:", error instanceof Error ? error.message : error);
        if (live) closeWhatsNew();
      });
    return () => {
      live = false;
    };
  }, [versions, closeWhatsNew]);

  // A picture not yet decoded would leave its stage empty for the first frames of its feature.
  useEffect(() => {
    for (const feature of features ?? []) {
      if (feature.art.kind !== "image") continue;
      for (const src of [feature.art.src, feature.art.dark]) if (src !== null) new Image().src = src;
    }
  }, [features]);

  // Focus goes to the dialog, not its default button: it opens by itself,
  // and a Return meant for the page must not page through it. Tab reaches
  // the buttons. Armed once it is drawn, not before.
  const shown = features !== null;
  useEffect(() => {
    if (!shown) return;
    // Told from here, not from its closing: there is more than one way out of it, and not all of them ask.
    whatsNewShown();
    dialogRef.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setArmed(true), ARM_MS);
    return () => clearTimeout(timer);
  }, [shown, whatsNewShown]);

  const count = features?.length ?? 0;
  const go = useCallback(
    (index: number) =>
      setPlace((current) => {
        const to = Math.max(0, Math.min(count - 1, index));
        return to === current.index ? current : { index: to, direction: to > current.index ? "forward" : "back" };
      }),
    [count],
  );
  const close = useCallback(() => closeWhatsNew(), [closeWhatsNew]);
  const index = Math.min(place.index, Math.max(0, count - 1));
  const next = useCallback(() => (index >= count - 1 ? close() : go(index + 1)), [index, count, close, go]);
  const back = useCallback(() => go(index - 1), [index, go]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") close();
      else if (event.key === "ArrowRight") go(index + 1);
      else if (event.key === "ArrowLeft") go(index - 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [index, go, close]);

  return { features, index, direction: place.direction, next, back, go, close, dialogRef, armed };
}
