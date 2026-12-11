/**
 * Switches for performance work (docs/performance.md), so one build can be
 * measured with a change on and off.
 *
 * `perfFlag("lean-requests", true)` is true unless PISTACHIO_PERF turns it
 * off. PISTACHIO_PERF is a comma-separated list read once at startup:
 * `none` turns every switch off, `all` every one on, `+name` / `-name` (or a
 * bare `name`, meaning on) set one, later entries winning over earlier ones:
 *
 *   PISTACHIO_PERF=none            the app as it was before the work
 *   PISTACHIO_PERF=none,+bfcache   only that one change
 *   PISTACHIO_PERF=-bfcache        everything at its default but that one
 *
 * A switch's default lives at its call site (every call for one name passes
 * the same default); nothing is registered here, so two changes never meet
 * in this file. Main only: a preload learns its switches from main.
 */

let base: boolean | null = null;
const named = new Map<string, boolean>();

function read(spec: string): void {
  base = null;
  named.clear();
  for (const raw of spec.split(",")) {
    const entry = raw.trim();
    if (entry === "") continue;
    if (entry === "none" || entry === "all") {
      base = entry === "all";
      named.clear();
      continue;
    }
    const off = entry.startsWith("-");
    named.set(off || entry.startsWith("+") ? entry.slice(1) : entry, !off);
  }
}
read(process.env["PISTACHIO_PERF"] ?? "");

/**
 * A benchmark may change the switches while the app runs, so its arms
 * interleave in one launch: with PISTACHIO_PERF_LIVE=1 (never outside a
 * benchmark), `globalThis.__pistachioPerfLive(spec)` reads them afresh from
 * a PISTACHIO_PERF-style spec. A switch read once at startup does not hear
 * it; one read where it is used does, and so does the shell (perfFlagState).
 */
const live = process.env["PISTACHIO_PERF_LIVE"] === "1";
if (live) (globalThis as { __pistachioPerfLive?: (spec: string) => void }).__pistachioPerfLive = read;

const asked = new Set<string>();

/** Whether the named performance change is on: PISTACHIO_PERF's word for it, else `fallback`. */
export function perfFlag(name: string, fallback: boolean): boolean {
  asked.add(name);
  return named.get(name) ?? base ?? fallback;
}

/** Every switch asked about so far, with its answer's source left out: for a probe's log line. */
export function perfFlagsAsked(): string[] {
  return [...asked].sort();
}

/**
 * The switches as the shell's preload is handed them (it cannot read the
 * environment): the base and every named one, and whether they may change
 * while the app runs (then it asks again at every read).
 */
export function perfFlagState(): { base: boolean | null; named: Record<string, boolean>; live: boolean } {
  return { base, named: Object.fromEntries(named), live };
}
