/**
 * What a release has to say for itself on the "What's new" page
 * (components/whats-new): a few features, each with its words and something
 * to look at. All of it is in the build, written with the release, which is
 * why it can be a picture or a component that draws the thing itself.
 *
 * To add a release: a folder under ./releases named by its version, whose
 * index exports a `WhatsNewRelease`, and a line in ./releases.ts
 * (docs/releasing.md).
 */
import type { ComponentType, ReactNode } from "react";

/** What a feature shows on the page's stage, a 26:15 box (520 × 300 at its widest). */
export type WhatsNewArt =
  | {
      kind: "image";
      src: string;
      /** The same picture for a dark window; without one, `src` serves both. */
      dark: string | null;
      /** What the picture shows, for someone who cannot see it. */
      alt: string;
      /** `cover` fills the stage and may crop; `contain` shows all of it on the stage's ground. */
      fit: "cover" | "contain";
    }
  | {
      kind: "scene";
      /** Fills the stage. Mounted when its feature comes up and unmounted when it goes, so its motion starts from the top. */
      Scene: ComponentType;
    };

/** A picture in the build: `new URL("./shot.png", import.meta.url).href`, which every bundler the shell is built with understands. */
export function picture(src: string, alt: string, options: { dark?: string; fit?: "cover" | "contain" } = {}): WhatsNewArt {
  return { kind: "image", src, dark: options.dark ?? null, alt, fit: options.fit ?? "cover" };
}

/** A component that draws the feature: live, in the window's own colours. */
export function scene(Scene: ComponentType): WhatsNewArt {
  return { kind: "scene", Scene };
}

export interface WhatsNewFeature {
  /** Unique within its release: the page's key for it, and a spec's handle. */
  id: string;
  /** A few words, as a heading. */
  title: string;
  /** A sentence or two. Three lines at most at the page's width, or the card grows under it. */
  body: ReactNode;
  art: WhatsNewArt;
}

export interface WhatsNewRelease {
  /** The build these features arrived in: the same string as its entry in ./releases.ts. */
  version: string;
  /** In the order they are told. Four or five is plenty: the page is one feature at a time. */
  features: readonly WhatsNewFeature[];
}

/** A release in the list: its version at once, the rest when it is shown (a chunk of its own). */
export interface WhatsNewEntry {
  version: string;
  load(): Promise<WhatsNewRelease>;
}
