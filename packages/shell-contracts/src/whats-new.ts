/**
 * What's new: the page that goes up once after an update, about the release
 * the person has just restarted into.
 *
 * What it says is in the build (packages/shell-ui/src/whats-new): pictures
 * and components, written with the release. Main keeps only which build's
 * news the person has seen (main/whats-new-service.ts), and says whether
 * this run owes them some; the shell picks the releases out of its own list
 * and raises the page when the screen is free.
 */

/** What main knows about the news, as the shell reads it. */
export interface WhatsNewState {
  /** The running build. */
  version: string;
  /**
   * The build whose news the person last saw, or that they first installed.
   * Null on an install older than the record: it has run before, and nobody
   * knows on which build.
   */
  seen: string | null;
  /** This run is newer than what they have seen: its news is owed, once. */
  due: boolean;
}

/** Main's record, on disk. */
export interface WhatsNewRecord {
  seen: string;
}

/**
 * Two versions in order, as a sort wants it: below zero when `a` is the
 * older. The numbers before any `-` or `+` are compared one by one, a missing
 * one as zero; a pre-release is older than its release, and otherwise the two
 * are told apart as text. Lenient on purpose: a version it cannot read is
 * zero, never a throw, since one of the two comes off disk.
 */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [parts(a), parts(b)];
  for (let index = 0; index < Math.max(left.numbers.length, right.numbers.length); index += 1) {
    const difference = (left.numbers[index] ?? 0) - (right.numbers[index] ?? 0);
    if (difference !== 0) return difference;
  }
  if (left.pre === right.pre) return 0;
  if (left.pre === "") return 1;
  if (right.pre === "") return -1;
  return left.pre < right.pre ? -1 : 1;
}

function parts(version: string): { numbers: number[]; pre: string } {
  const [core = "", pre = ""] = version.trim().replace(/^v/i, "").split("+", 1)[0]!.split(/-(.*)/s, 2);
  return {
    numbers: core.split(".").map((part) => {
      const value = Number.parseInt(part, 10);
      return Number.isFinite(value) && value >= 0 ? value : 0;
    }),
    pre,
  };
}

/** A record read back from disk, or null when it is not one. */
export function parseWhatsNewRecord(value: unknown): WhatsNewRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const { seen } = value as Record<string, unknown>;
  return typeof seen === "string" && seen.trim() !== "" && seen.length <= 64 ? { seen } : null;
}

/**
 * Where a launch stands, and what to write down about it (`write`, or null to
 * leave the record be).
 *
 * - A first launch (`ranBefore` false, no record) owes nothing: there is no
 *   "new" to someone who has just arrived. The build is written down as seen.
 * - An install with no record that HAS run before came from a build older
 *   than the record. It is owed this build's news, and what it saw is unknown.
 * - Otherwise the news is owed when the build is newer than the one seen. A
 *   build older than it (a downgrade) owes nothing, and the record stands: a
 *   return to the newer build has nothing new to tell.
 */
export function whatsNewAtLaunch(
  record: WhatsNewRecord | null,
  version: string,
  ranBefore: boolean,
): { state: WhatsNewState; write: WhatsNewRecord | null } {
  if (record === null) {
    return ranBefore
      ? { state: { version, seen: null, due: true }, write: null }
      : { state: { version, seen: version, due: false }, write: { seen: version } };
  }
  return { state: { version, seen: record.seen, due: compareVersions(record.seen, version) < 0 }, write: null };
}

/** The same launch once the person has been through the news. */
export function whatsNewSeen(state: WhatsNewState): { state: WhatsNewState; write: WhatsNewRecord | null } {
  // Seen on a newer build already (a downgrade, looked at from Settings): that stays the mark.
  if (state.seen !== null && compareVersions(state.seen, state.version) >= 0) return { state: { ...state, due: false }, write: null };
  return { state: { version: state.version, seen: state.version, due: false }, write: { seen: state.version } };
}

/** How many releases' news one showing holds at most: someone months behind is told the latest, not everything. */
export const WHATS_NEW_MAX_RELEASES = 3;

/**
 * The releases whose news is owed, newest first, out of every release that
 * has some: those after the build last seen, up to the running one. With
 * nothing known of what was seen, the newest alone. Never one from a build
 * newer than the one running, whose features are not here yet.
 */
export function whatsNewOwed<T extends { version: string }>(releases: readonly T[], state: Pick<WhatsNewState, "version" | "seen">): T[] {
  const here = releasesUpTo(releases, state.version);
  const seen = state.seen;
  if (seen === null) return here.slice(0, 1);
  return here.filter((release) => compareVersions(release.version, seen) > 0).slice(0, WHATS_NEW_MAX_RELEASES);
}

/** The newest release with news that this build has: what "What's new" shows when asked for. */
export function whatsNewLatest<T extends { version: string }>(releases: readonly T[], version: string): T | null {
  return releasesUpTo(releases, version)[0] ?? null;
}

function releasesUpTo<T extends { version: string }>(releases: readonly T[], version: string): T[] {
  return releases.filter((release) => compareVersions(release.version, version) <= 0).sort((a, b) => compareVersions(b.version, a.version));
}
