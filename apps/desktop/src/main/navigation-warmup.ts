/**
 * Warming the connections a navigation is about to need, before it asks
 * (perf campaign, area "navigate"). Chrome does this in code Electron does
 * not carry — the omnibox's preconnect, the loading predictor, preconnect
 * on link hover — so Pistachio had none of it: every navigation to a cold
 * origin paid DNS + TCP + TLS on its critical path, and so did every
 * third-party origin its page needed (a CDN, an API host).
 *
 * Three sources of a "likely next origin", each its own switch
 * (./perf-flags.ts):
 *
 * - `preconnect-typed`: the address bar's active row (typed URL, the search
 *   engine for a query, a history row) — the shell names it as it changes.
 * - `preconnect-hover`: a link the pointer rests on (Chromium's own
 *   `update-target-url`, the status-bubble address) for a moment, or presses.
 * - `preconnect-learned`: the origins a site's pages needed on the last
 *   visits (read from the page's own Resource Timing once it has loaded),
 *   preconnected the moment a navigation to that site starts.
 *
 * Only ever a preconnect (`session.preconnect`): no request is sent, no
 * cookie, nothing but the TCP and TLS handshakes a navigation would have
 * made a moment later. Through the page's own session, so a Profile's proxy
 * (the egress identity mode) carries it exactly as it carries the page: no
 * DNS of our own (`resolveHost` would ask the system resolver past a proxy),
 * and never a host Shields would stop or redirect a navigation away from —
 * the caller resolves the target through Shields first.
 */

import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { Session } from "electron";

/** The scheme://host[:port] a preconnect goes to, or null for anything that is not http(s). */
export function preconnectOrigin(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.hostname === "") return null;
  return parsed.origin;
}

/**
 * Whether a press on a link is one that follows it: the main button — ⌘ or ⇧
 * with it opens the same address in another tab or window — or the middle
 * one. Not the press that opens the context menu (the other button; on a Mac
 * ⌃ with the main one too): that is somebody copying an address, and a
 * connection opened for it would tell the site of a visit that never comes.
 */
export function followsLink(mouse: { button?: string; modifiers?: readonly string[] }, mac = process.platform === "darwin"): boolean {
  const button = mouse.button ?? "left";
  if (button === "middle") return true;
  if (button !== "left") return false;
  return !(mac && (mouse.modifiers ?? []).some((modifier) => modifier.toLowerCase() === "control" || modifier.toLowerCase() === "ctrl"));
}

/** A host's registrable-ish key for learning: the hostname alone (ports and schemes share what they load). */
export function siteKeyOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.host.toLowerCase();
  } catch {
    return null;
  }
}

/** What warming needs of a session: Electron's, or a test's stand-in. */
export interface PreconnectSession {
  preconnect(options: { url: string; numSockets?: number }): void;
}

/**
 * Preconnects, each origin at most once in a short while per session. A
 * repeat within the hold is only IPC: Chromium's socket pool opens no second
 * socket for a group that already has the ones asked for. The hold stays
 * short because the socket may be gone sooner than Chromium's ~10 s idle
 * limit (the server closed it, the network changed, connections were
 * closed), and a warm-up skipped then is a cold load.
 */
export class ConnectionWarmer {
  readonly #recent = new WeakMap<PreconnectSession, Map<string, number>>();
  readonly #now: () => number;
  readonly #holdMs: number;
  /** Every warm-up, newest last (bounded): for a probe and for tests. */
  readonly log: Array<{ at: number; origin: string; why: string }> = [];

  constructor(options: { now?: () => number; holdMs?: number } = {}) {
    this.#now = options.now ?? Date.now;
    this.#holdMs = options.holdMs ?? 2_000;
  }

  /** Preconnect `url`'s origin in `session` unless it was warmed there a moment ago. True when it was asked. */
  warm(session: PreconnectSession | Session, url: string, why: string, sockets = 1): boolean {
    const origin = preconnectOrigin(url);
    if (origin === null) return false;
    let recent = this.#recent.get(session);
    if (recent === undefined) {
      recent = new Map();
      this.#recent.set(session, recent);
    }
    const now = this.#now();
    const last = recent.get(origin);
    if (last !== undefined && now - last < this.#holdMs) return false;
    recent.set(origin, now);
    if (recent.size > 256) for (const [key, at] of recent) if (now - at >= this.#holdMs) recent.delete(key);
    try {
      session.preconnect({ url: origin, numSockets: sockets });
    } catch {
      return false;
    }
    this.log.push({ at: now, origin, why });
    if (this.log.length > 200) this.log.splice(0, this.log.length - 200);
    return true;
  }
}

/** One site's learned origins: how many of its recorded loads each origin was needed in. */
interface SiteOrigins {
  loads: number;
  origins: Record<string, number>;
  usedAt: number;
}

export interface LearnedOriginsSnapshot {
  version: 1;
  /** partition → site → what it loaded. */
  partitions: Record<string, Record<string, SiteOrigins>>;
}

/** How many sites a partition remembers (least recently used go first), and origins per site. */
const MAX_SITES = 300;
const MAX_ORIGINS_PER_SITE = 16;
/** Loads remembered per site: an origin's share decays as new loads come without it. */
const MAX_LOADS = 8;

/**
 * The loading predictor's memory: for each site, which other origins its
 * pages needed early (Chrome's ResourcePrefetchPredictor keeps the same per
 * host). Kept per partition — a Profile's browsing never informs another's —
 * small, and local: the caller persists `snapshot()` beside the profile and
 * hands it back to the constructor.
 */
export class LearnedOrigins {
  readonly #partitions = new Map<string, Map<string, SiteOrigins>>();
  readonly #now: () => number;
  #dirty = false;

  constructor(snapshot: unknown = null, now: () => number = Date.now) {
    this.#now = now;
    const raw = snapshot as Partial<LearnedOriginsSnapshot> | null;
    if (raw === null || typeof raw !== "object" || raw.version !== 1 || typeof raw.partitions !== "object" || raw.partitions === null) return;
    for (const [partition, sites] of Object.entries(raw.partitions)) {
      if (typeof sites !== "object" || sites === null) continue;
      const map = new Map<string, SiteOrigins>();
      for (const [site, entry] of Object.entries(sites)) {
        if (typeof entry !== "object" || entry === null || typeof entry.loads !== "number" || typeof entry.origins !== "object") continue;
        const origins: Record<string, number> = {};
        for (const [origin, hits] of Object.entries(entry.origins ?? {})) if (typeof hits === "number" && preconnectOrigin(origin) === origin) origins[origin] = hits;
        map.set(site, { loads: Math.min(MAX_LOADS, Math.max(1, entry.loads)), origins, usedAt: typeof entry.usedAt === "number" ? entry.usedAt : 0 });
      }
      this.#partitions.set(partition, map);
    }
  }

  get dirty(): boolean {
    return this.#dirty;
  }

  /** A load of `pageUrl` needed `origins` (its own origin is left out). */
  record(partition: string, pageUrl: string, origins: readonly string[]): void {
    const site = siteKeyOf(pageUrl);
    const own = preconnectOrigin(pageUrl);
    if (site === null) return;
    let sites = this.#partitions.get(partition);
    if (sites === undefined) {
      sites = new Map();
      this.#partitions.set(partition, sites);
    }
    const entry = sites.get(site) ?? { loads: 0, origins: {}, usedAt: 0 };
    sites.delete(site);
    // A window of the last MAX_LOADS loads: past it, every count shrinks in proportion.
    if (entry.loads >= MAX_LOADS) {
      for (const origin of Object.keys(entry.origins)) entry.origins[origin] = (entry.origins[origin]! * (MAX_LOADS - 1)) / MAX_LOADS;
      entry.loads = MAX_LOADS - 1;
    }
    entry.loads += 1;
    for (const origin of new Set(origins)) {
      if (origin === own || preconnectOrigin(origin) !== origin) continue;
      entry.origins[origin] = (entry.origins[origin] ?? 0) + 1;
    }
    const kept = Object.entries(entry.origins)
      .filter(([, hits]) => hits >= 0.25)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_ORIGINS_PER_SITE);
    entry.origins = Object.fromEntries(kept);
    entry.usedAt = this.#now();
    sites.set(site, entry);
    while (sites.size > MAX_SITES) sites.delete(sites.keys().next().value!);
    this.#dirty = true;
  }

  /**
   * The origins worth warming as a navigation to `url` starts: needed in at
   * least `minShare` of the site's remembered loads, most needed first.
   */
  predict(partition: string, url: string, limit = 6, minShare = 0.5): string[] {
    const site = siteKeyOf(url);
    if (site === null) return [];
    const entry = this.#partitions.get(partition)?.get(site);
    if (entry === undefined || entry.loads === 0) return [];
    return Object.entries(entry.origins)
      .filter(([, hits]) => hits / entry.loads >= minShare)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([origin]) => origin);
  }

  /** Forget a partition (its Profile was deleted) or everything (history cleared). */
  forget(partition?: string): void {
    if (partition === undefined) this.#partitions.clear();
    else this.#partitions.delete(partition);
    this.#dirty = true;
  }

  snapshot(): LearnedOriginsSnapshot {
    this.#dirty = false;
    const partitions: LearnedOriginsSnapshot["partitions"] = {};
    for (const [partition, sites] of this.#partitions) partitions[partition] = Object.fromEntries(sites);
    return { version: 1, partitions };
  }
}

/**
 * Run in the page's isolated world once it has loaded: the origins of what
 * it fetched before its load event (the critical ones — what a later load
 * will wait on), first-needed first. Resource Timing names every resource,
 * cross-origin ones too; a request Shields cancelled never makes an entry.
 */
export const RESOURCE_ORIGINS_WORLD = 991;
export const resourceOriginsScript = (): string => `(() => {
  const nav = performance.getEntriesByType("navigation")[0];
  const until = nav && nav.loadEventStart > 0 ? nav.loadEventStart : 5000;
  const seen = new Map();
  for (const entry of performance.getEntriesByType("resource")) {
    if (entry.startTime > until) continue;
    let origin;
    try { origin = new URL(entry.name).origin; } catch { continue; }
    if (!origin.startsWith("http")) continue;
    if (!seen.has(origin)) seen.set(origin, entry.startTime);
  }
  return [...seen.entries()].sort((a, b) => a[1] - b[1]).slice(0, 24).map((pair) => pair[0]);
})()`;

/**
 * The learned origins kept beside the profile (`file`), read once and
 * written at most every half minute while they change — a few kilobytes of
 * hosts, never sent anywhere. `flush` writes now (on quit).
 */
export function persistedLearnedOrigins(file: string): { store: LearnedOrigins; changed(): void; flush(): void } {
  let snapshot: unknown = null;
  try {
    snapshot = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    // None yet, or unreadable: start empty.
  }
  const store = new LearnedOrigins(snapshot);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Written whole and at once: a few kilobytes, at most twice a minute.
  const flush = (): void => {
    clearTimeout(timer);
    timer = undefined;
    if (!store.dirty) return;
    const temporary = `${file}.tmp`;
    try {
      writeFileSync(temporary, JSON.stringify(store.snapshot()));
      renameSync(temporary, file);
    } catch {
      // A later change writes again.
    }
  };
  return {
    store,
    changed() {
      if (timer !== undefined) return;
      timer = setTimeout(flush, 30_000);
      timer.unref?.();
    },
    flush,
  };
}

/**
 * Forget what `file` holds — one partition's, or all of it — in a launch
 * that is not learning (its switches off) and so never read it: what an
 * earlier launch wrote is cleared with the rest, not kept for the day the
 * switch is on again.
 */
export function forgetPersistedLearnedOrigins(file: string, partition?: string): void {
  if (!existsSync(file)) return;
  const kept = persistedLearnedOrigins(file);
  kept.store.forget(partition);
  kept.flush();
}

/* ------------------------------------------------------------------ prerender ------------------------------------------------------------------ */

/**
 * `prerender-typed` (BrowserController #startPrerender, a switch that is off): the address the bar has held for a
 * moment is loaded out of sight, and ↵ swaps that page into the tab. The rules a swap must keep, apart from the
 * controller so they can be read and tested on their own.
 */

/** Addresses that read like an action, or a file: never loaded before they are asked for. */
export const PRERENDER_REFUSED_ADDRESS = /log[-_]?out|sign[-_]?out|log[-_]?off|unsubscribe|delete|remove|cancel|confirm|checkout|purchase|payment|download|\.(zip|dmg|exe|pkg|pdf|mp4|mov|iso)(\?|$)/i;

/**
 * Whether `url` may be loaded out of sight for a tab showing `shownUrl`, whose page has been on `stackUrls` (every
 * entry of its own history, forward ones too). A web address only, one that reads like no action, and on a site that
 * is neither the tab's nor any it has been on: the swapped-in page lives in a new view, whose session storage starts
 * empty, and a site this tab has been on may keep some in the old one. `crossSite`: Shields' site rule.
 */
export function mayPrerenderAddress(url: string, shownUrl: string, stackUrls: readonly string[], crossSite: (a: string, b: string) => boolean): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  if (PRERENDER_REFUSED_ADDRESS.test(`${parsed.pathname}${parsed.search}`)) return false;
  if (!crossSite(shownUrl, url)) return false;
  return stackUrls.every((entry) => crossSite(entry, url));
}

/**
 * Whether the machine has the memory for a whole renderer nobody may look at: not under the kernel's warning (2) or
 * critical (4) pressure (tab-rest.ts readPressureLevel). Unknown counts as enough.
 */
export function prerenderAllowedAt(level: 1 | 2 | 4 | null): boolean {
  return level === null || level === 1;
}

/**
 * A page's stack as a swap keeps it: its restorable entries, the shown one kept even when it is the only one (a tab's
 * first page is a stack of one, and Back past a swapped-in page must still reach it), at most `max` of them around the
 * shown one. Null when the shown entry itself cannot be loaded again. `upToShown`: the entries after the shown one go,
 * as a navigation from it drops them (the stack a swapped-out page leaves behind).
 */
export function swapStack<T extends { url: string }>(
  entries: readonly T[],
  index: number,
  restorable: (entry: T) => boolean,
  max: number,
  upToShown = false,
): { entries: T[]; index: number } | null {
  if (index < 0 || index >= entries.length || !restorable(entries[index]!)) return null;
  const kept: T[] = [];
  let shown = -1;
  for (const [position, entry] of entries.entries()) {
    if (upToShown && position > index) break;
    if (!restorable(entry)) continue;
    if (position === index) shown = kept.length;
    kept.push(entry);
  }
  const start = Math.max(0, Math.min(kept.length - max, shown - Math.floor(max / 2)));
  return { entries: kept.slice(start, start + max), index: shown - start };
}

/** The isolated world a prerendered page's media is held in (`prerender-typed`). */
export const PRERENDER_MEDIA_WORLD = 995;

/**
 * Run in a prerendered page once its document is parsed: what starts playing while it is out of sight is paused and
 * kept (Chrome's prerendering defers playback until the page is shown), so ↵ starts it about where it began — not
 * seconds in, its start played muted to nobody. Media in its frames, or never put in the document, is not held.
 */
export const PRERENDER_MEDIA_HOLD = `(() => {
  if (globalThis.__held !== undefined) return true;
  const held = new Set();
  globalThis.__held = held;
  globalThis.__holding = true;
  const hold = (element) => {
    if (!globalThis.__holding || !(element instanceof HTMLMediaElement) || element.paused) return;
    element.pause();
    held.add(element);
  };
  document.addEventListener("play", (event) => hold(event.target), true);
  document.addEventListener("playing", (event) => hold(event.target), true);
  for (const element of document.querySelectorAll("audio, video")) hold(element);
  return true;
})()`;

/** Run as the prerendered page is shown: what PRERENDER_MEDIA_HOLD paused plays, and nothing more is held. */
export const PRERENDER_MEDIA_RELEASE = `(() => {
  globalThis.__holding = false;
  const held = globalThis.__held;
  if (held === undefined) return 0;
  let played = 0;
  for (const element of held) {
    if (!element.isConnected || !element.paused) continue;
    void element.play().catch(() => undefined);
    played += 1;
  }
  held.clear();
  return played;
})()`;
