/**
 * The address bar names its active row's destination to main as it changes,
 * so main can open that connection before ↵ (NativeSurfaceApi.warmAddress;
 * desktop main/navigation-warmup.ts). Chrome's omnibox does the same with
 * its default match. Only a row whose ↵ LOADS an address counts — a typed
 * address, the search engine for a query, a visited site, the clipboard's
 * address, a kept page — never an open tab ↵ would switch to, an action, or
 * a question for the assistant. A stream surface has no native half and
 * warms nothing.
 */

import { useEffect, useMemo, useRef } from "react";
import { nativeApi } from "../api";
import { useAppStore } from "../store";

/** How long the active row must hold before it is named: keystrokes in a burst name only where they stop. */
const WARM_AFTER_MS = 80;

interface WarmableEntry {
  kind: string;
  url?: string;
  item?: { kind: string };
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * The address ↵ on this row would load, or null when ↵ does something else.
 * A typed address counts only once its host is one the person has visited:
 * "youtube.co" on the way to "youtube.com" is somebody else's server, and
 * nothing is opened to it. The clipboard's address likewise: its row stands
 * in the list because something was copied, not because anyone means to go
 * there, and a host never visited hears nothing of it until ↵.
 */
export function warmableUrl(entry: WarmableEntry | undefined, knownHosts: ReadonlySet<string>): string | null {
  if (entry === undefined || typeof entry.url !== "string") return null;
  switch (entry.kind) {
    case "suggestion":
      if (entry.item?.kind === "navigate") return knownHosts.has(hostOf(entry.url) ?? "") ? entry.url : null;
      return entry.item?.kind === "search" || entry.item?.kind === "recent" ? entry.url : null;
    case "paste":
      return knownHosts.has(hostOf(entry.url) ?? "") ? entry.url : null;
    case "history":
    case "recent":
    case "shelf":
      return entry.url;
    default:
      return null;
  }
}

/** A row whose address the person typed or has visited — not a search, a clipboard's guess, or a kept page's owner. */
export function likelyAddress(entry: WarmableEntry | undefined): boolean {
  if (entry === undefined) return false;
  if (entry.kind === "suggestion") return entry.item?.kind === "navigate" || entry.item?.kind === "recent";
  return entry.kind === "history" || entry.kind === "recent";
}

function originOf(url: string | null): string | null {
  if (url === null || !/^https?:\/\//i.test(url)) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function useAddressWarmup(tabId: string | null, entry: WarmableEntry | undefined): void {
  const recents = useAppStore((s) => s.recents);
  const knownHosts = useMemo(() => new Set(recents.flatMap((site) => hostOf(site.url) ?? [])), [recents]);
  const url = warmableUrl(entry, knownHosts);
  const likely = url !== null && likelyAddress(entry);
  // Keyed by ORIGIN: typing a path over a host already named keeps its connection warm without naming it again, and a
  // burst of keystrokes in the path does not hold the warm-up back until the typing stops.
  const origin = originOf(url);
  const latest = useRef(url);
  latest.current = url;
  useEffect(() => {
    if (origin === null) return;
    const timer = setTimeout(() => {
      const current = latest.current;
      if (current !== null && originOf(current) === origin) nativeApi()?.warmAddress(tabId, current, false);
    }, WARM_AFTER_MS);
    return () => clearTimeout(timer);
  }, [tabId, origin]);
  // A typed or visited address, held: main may load it out of sight (its own switch, and its own wait for the address
  // to hold still).
  useEffect(() => {
    if (!likely || url === null || originOf(url) === null) return;
    let told = false;
    const timer = setTimeout(() => {
      told = true;
      nativeApi()?.warmAddress(tabId, url, true);
    }, WARM_AFTER_MS);
    return () => {
      clearTimeout(timer);
      // Main waits a moment more before it loads anything: told the row has moved on (or the bar has closed), it does
      // not start on an address nobody is looking at any longer. (An empty address: nothing held.)
      if (told) nativeApi()?.warmAddress(tabId, "", true);
    };
  }, [tabId, url, likely]);
}
