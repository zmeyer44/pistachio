import { describe, expect, it } from "vitest";
import { compareVersions, type WhatsNewState } from "@pistachio/shell-contracts/whats-new";
import { loadFeatures, WHATS_NEW_MAX_FEATURES } from "../src/components/whats-new/model";
import { latestVersion, owedVersions, whatsNewWaiting } from "../src/lib/whats-new";
import { useAppStore } from "../src/store";
import { WHATS_NEW } from "../src/whats-new/releases";
import { scene, type WhatsNewEntry, type WhatsNewRelease } from "../src/whats-new/types";

const newest = [...WHATS_NEW].sort((a, b) => compareVersions(b.version, a.version))[0]!.version;
const owed: WhatsNewState = { version: newest, seen: null, due: true };
const free = { overlay: "none" as const, onboardingOpen: false, glanceOpen: false };

describe("the releases with a What's new page", () => {
  it("each have a version of their own, which their page agrees with", async () => {
    expect(new Set(WHATS_NEW.map((entry) => entry.version)).size).toBe(WHATS_NEW.length);
    for (const entry of WHATS_NEW) {
      expect(entry.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect((await entry.load()).version).toBe(entry.version);
    }
  });

  it("each say something that can be shown: features with their own ids, words, and a picture that is described", async () => {
    for (const entry of WHATS_NEW) {
      const { features } = await entry.load();
      expect(features.length).toBeGreaterThan(0);
      expect(features.length).toBeLessThanOrEqual(WHATS_NEW_MAX_FEATURES);
      expect(new Set(features.map((feature) => feature.id)).size).toBe(features.length);
      for (const feature of features) {
        expect(feature.title.trim()).not.toBe("");
        expect(feature.title.length).toBeLessThanOrEqual(48);
        if (typeof feature.body === "string") expect(feature.body.length).toBeLessThanOrEqual(200);
        if (feature.art.kind === "image") {
          expect(feature.art.alt.trim()).not.toBe("");
          for (const src of [feature.art.src, feature.art.dark]) if (src !== null) expect(src).toMatch(/\.(png|jpe?g|webp|avif|svg|gif)$/);
        } else expect(typeof feature.art.Scene).toBe("function");
      }
    }
  });
});

describe("when the page goes up on its own", () => {
  it("is when the news is owed and the screen is free", () => {
    expect(whatsNewWaiting({ whatsNew: owed, ...free })).toBe(true);
  });

  it("is never over something the person opened, the wizard, or a Glance", () => {
    expect(whatsNewWaiting({ whatsNew: owed, ...free, overlay: "settings" })).toBe(false);
    expect(whatsNewWaiting({ whatsNew: owed, ...free, onboardingOpen: true })).toBe(false);
    expect(whatsNewWaiting({ whatsNew: owed, ...free, glanceOpen: true })).toBe(false);
  });

  it("is not at all once told, on a stream surface, or for a build with no news since", () => {
    expect(whatsNewWaiting({ whatsNew: { ...owed, due: false }, ...free })).toBe(false);
    expect(whatsNewWaiting({ whatsNew: null, ...free })).toBe(false);
    expect(whatsNewWaiting({ whatsNew: { version: "0.0.1", seen: "0.0.0", due: true }, ...free })).toBe(false);
    expect(owedVersions({ version: newest, seen: newest, due: false })).toEqual([]);
  });

  it("can be asked for whenever this build has a page", () => {
    expect(latestVersion(owed)).toBe(newest);
    expect(latestVersion({ version: "0.0.1", seen: "0.0.1", due: false })).toBeNull();
    expect(latestVersion(null)).toBeNull();
  });
});

describe("the features one showing holds", () => {
  const Scene = () => null;
  const release = (version: string, ids: string[]): WhatsNewRelease => ({ version, features: ids.map((id) => ({ id, title: id, body: id, art: scene(Scene) })) });
  const entries: WhatsNewEntry[] = [
    { version: "1.0.0", load: async () => release("1.0.0", ["a", "b"]) },
    { version: "1.2.0", load: async () => release("1.2.0", ["a", "c"]) },
    { version: "1.1.0", load: async () => release("1.1.0", ["d"]) },
  ];

  it("are the asked releases', newest release first, each told apart by its release", async () => {
    const features = await loadFeatures(["1.0.0", "1.2.0", "9.9.9"], entries);
    expect(features.map((feature) => feature.key)).toEqual(["1.2.0:a", "1.2.0:c", "1.0.0:a", "1.0.0:b"]);
    expect(features[0]?.version).toBe("1.2.0");
  });

  it("stop at a page's worth", async () => {
    const big: WhatsNewEntry[] = [{ version: "2.0.0", load: async () => release("2.0.0", Array.from({ length: 12 }, (_, at) => `f${at}`)) }];
    expect(await loadFeatures(["2.0.0"], big)).toHaveLength(WHATS_NEW_MAX_FEATURES);
  });
});

describe("the page put down", () => {
  const waits = () => {
    const state = useAppStore.getState();
    return whatsNewWaiting({ whatsNew: state.whatsNew, overlay: state.overlay, onboardingOpen: false, glanceOpen: false });
  };

  it("is told once it has drawn, so another page brought up in its place does not bring it back", () => {
    useAppStore.setState({ whatsNew: owed, overlay: "none", whatsNewShowing: [] });
    expect(waits()).toBe(true);
    useAppStore.getState().openWhatsNew(owedVersions(owed));
    expect(useAppStore.getState()).toMatchObject({ overlay: "whats-new", whatsNewShowing: [newest] });
    useAppStore.getState().whatsNewShown();
    expect(useAppStore.getState().whatsNew).toEqual({ version: newest, seen: newest, due: false });
    // ⌘, swaps the overlay without closing the page; Settings closed, the screen is free again.
    useAppStore.setState({ overlay: "settings" });
    useAppStore.setState({ overlay: "none" });
    expect(waits()).toBe(false);
  });

  it("is not raised again in the launch when it never drew, and its news stays owed to the next", () => {
    useAppStore.setState({ whatsNew: owed, overlay: "none", whatsNewShowing: [] });
    useAppStore.getState().openWhatsNew(owedVersions(owed));
    // (Its release would not load: model.ts closes it without its having been shown.)
    useAppStore.getState().closeWhatsNew();
    expect(useAppStore.getState()).toMatchObject({ overlay: "none", whatsNewShowing: [], whatsNew: { version: newest, seen: null, due: false } });
    expect(waits()).toBe(false);
  });
});
