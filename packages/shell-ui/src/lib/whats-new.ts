import { whatsNewLatest, whatsNewOwed, type WhatsNewState } from "@pistachio/shell-contracts/whats-new";
import type { Overlay } from "../store";
import { WHATS_NEW } from "../whats-new/releases";

/**
 * When the "What's new" page (components/whats-new) goes up on its own: once,
 * on the first run after an update, about the releases since the one last
 * seen.
 *
 * Main says whether the news is owed (`WhatsNewState`); the shell has the
 * news itself, and picks the moment as the update dialog does
 * (lib/update-prompt.ts): never over something the person opened, the
 * first-run wizard or a Glance, and then as soon as the screen is free.
 */
export function whatsNewWaiting(screen: {
  whatsNew: WhatsNewState | null;
  overlay: Overlay;
  onboardingOpen: boolean;
  glanceOpen: boolean;
}): boolean {
  return (
    screen.whatsNew !== null &&
    screen.whatsNew.due &&
    screen.overlay === "none" &&
    !screen.onboardingOpen &&
    !screen.glanceOpen &&
    owedVersions(screen.whatsNew).length > 0
  );
}

/** The versions whose news is owed, newest first: what the page shows when it goes up on its own. */
export function owedVersions(whatsNew: WhatsNewState): string[] {
  return whatsNewOwed(WHATS_NEW, whatsNew).map((entry) => entry.version);
}

/** The version "What's new" shows when asked for (Settings → About), or null when this build has none to show. */
export function latestVersion(whatsNew: WhatsNewState | null): string | null {
  return whatsNew === null ? null : (whatsNewLatest(WHATS_NEW, whatsNew.version)?.version ?? null);
}
