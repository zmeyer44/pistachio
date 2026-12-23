import type { WhatsNewEntry } from "./types";

/**
 * Every release with a "What's new" page. A release with nothing to show has
 * no entry, and its update goes by quietly.
 *
 * Only the versions are loaded with the shell; a release's words, pictures
 * and scenes are a chunk fetched when its page goes up.
 */
export const WHATS_NEW: readonly WhatsNewEntry[] = [
  { version: "0.0.60", load: () => import("./releases/0.0.60/index").then((module) => module.default) },
];
