/**
 * What the tab preload (preload/tab.ts) is told before it runs a line: its
 * switches, on the renderer's command line (`webPreferences.additionalArguments`,
 * which a sandboxed preload reads as `process.argv`). Asking main instead
 * would be one more round trip in every frame of every page.
 *
 * Only what is fixed for the app's run goes here — a renderer keeps its
 * command line for life, and frames of every tab share renderers — so never
 * a setting the person can change while the app runs.
 *
 * PISTACHIO_TAB_PRELOAD_PROBE (measurement only, like PISTACHIO_PERF): extra
 * words for the preload — `probe` has it mark its steps on each frame's
 * performance timeline; `no-<piece>` leaves a piece out to measure what it
 * costs; `off` gives tabs no preload at all.
 */

import { perfFlag } from "./perf-flags";

export const TAB_PRELOAD_SWITCH = "--pistachio-tab-preload=";

// Heard only in a test or benchmark run (PISTACHIO_E2E): its words can leave a page's protections out.
const probe = (process.env["PISTACHIO_E2E"] === "1" ? (process.env["PISTACHIO_TAB_PRELOAD_PROBE"] ?? "") : "")
  .split(",")
  .map((word) => word.trim())
  .filter((word) => /^[a-z-]+$/.test(word));

/** Tabs get no preload at all: measurement only. */
export const tabPreloadOff = probe.includes("off");

let words: string[] | null = null;

/** The tab preload's switches, as the `additionalArguments` of every tab, Glance, and sign-in popup. */
export function tabPreloadArguments(): string[] {
  words ??= [
    ...(perfFlag("lean-dom-watch", true) ? ["lean-dom-watch"] : []),
    ...(perfFlag("shields-inherit", true) ? ["shields-inherit"] : []),
    ...probe.filter((word) => word !== "off"),
  ];
  return words.length === 0 ? [] : [`${TAB_PRELOAD_SWITCH}${words.join(",")}`];
}
