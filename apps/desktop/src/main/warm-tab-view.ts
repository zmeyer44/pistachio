/**
 * `warm-tab-view` (./perf-flags.ts; OFF by default — it keeps one more
 * renderer process alive, ~17 MB of footprint): the next fresh tab's
 * renderer, started before the tab is asked for.
 *
 * A page in a new tab, or on another site, waits for a renderer process of
 * its own. Chromium launches it as the navigation starts; on an M4 it is
 * ready to commit ~50 ms later (spawn ~2 ms, ~35 ms more before
 * RendererMain, ~6 ms of Blink and V8 setup, ~4 ms to make the frame and
 * commit — a content trace of bare Electron 43.4.1). A response that comes
 * sooner waits for it: a cache hit, a server on this machine, a connection
 * opened ahead (`preconnect-typed`). Chrome hides the wait with a spare
 * renderer (SpareRendererForSitePerProcess). Electron turns that feature off
 * — a spare would be launched before Electron knows which WebContents, so
 * which webPreferences, sandbox and preload, it serves — and
 * `--enable-features` cannot turn it back on (in base::FeatureList a
 * disabled feature wins over an enabled one). Measured: no spare is ever
 * made, with the switch on the command line or appended before `ready`.
 *
 * A view of our own has no such problem: it is made with a tab's exact
 * webPreferences, in that tab's Profile's session, and loads about:blank,
 * which leaves its SiteInstance without a site — so its next navigation, to
 * any site, commits in that same, already running process. The next fresh
 * tab of that Profile with a web address (a link opened in a new tab, a page
 * chosen to open in one, a link from another app) is made on it instead of
 * on a new view (BrowserController #createManagedTab); the about:blank entry
 * the view started with leaves its history at the tab's first commit. A tab
 * whose page is restored, woken, or a file never takes it, nor does the home
 * page (its own site: the process would be spent on a page nobody sees).
 *
 * Only one is kept, for the Profile last used, and only once a tab of that
 * Profile is live (its session prepared — proxy rules in place — before any
 * view of ours exists in it, as #createManagedTab does for its own views).
 * It is made after a quiet moment, so its launch never competes with the
 * load that just used the last one.
 *
 * It does nothing a site can see: about:blank makes no request, and the
 * process is the one the tab would have had, launched with the same command
 * line (sandboxed, context-isolated, no Node, the tab preload and its
 * switches). Site isolation still decides: a page that needs a process of
 * its own (cross-origin isolated, a different browsing-instance policy)
 * gets one, as it would in a fresh view.
 *
 * Measured (M4, screen locked, solo turns, 14 tabs a page, the page served
 * from this machine): a new tab's command → commit 72 → 19 ms and →
 * domInteractive 79 → 25 ms (a light page), 67 → 19 and 80 → 35 ms (an
 * article). Navigations within a tab are unchanged. A tab on the warm
 * renderer weighs what a fresh one does once its page is in.
 */

import { WebContentsView, type WebContents, type WebPreferences } from "electron";

/** How long nothing must have asked for a warm view before one is made. */
export const WARM_TAB_QUIET_MS = 2_000;

/** The address a warm view waits on: it gives its SiteInstance no site. */
const WARM_URL = "about:blank";

/** The preferences a tab's view is made with, as a key: two views share a process's command line only if equal. */
export function warmTabKey(preferences: WebPreferences): string {
  const sorted = Object.fromEntries(Object.entries(preferences).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return JSON.stringify(sorted);
}

/**
 * A view's history once its first page has committed: the about:blank entry
 * a warm view started with goes, so the tab cannot go Back to a blank page.
 * Only ever an about:blank at the first index that is not the page shown. A
 * first load that commits nothing (a failure with no error page, a download,
 * a 204) leaves it for the next commit — the tab's own error page, Shields'
 * HTTP fallback; once the first entry is anything else, nothing is left to do.
 */
export function dropWarmEntry(contents: WebContents): void {
  const stop = (): void => {
    contents.removeListener("did-navigate", settle);
    contents.removeListener("did-fail-load", failed);
  };
  const settle = (): void => {
    if (contents.isDestroyed()) return;
    const history = contents.navigationHistory;
    if (history.length() === 0 || history.getEntryAtIndex(0)?.url !== WARM_URL) return stop();
    if (history.getActiveIndex() === 0) return;
    history.removeEntryAtIndex(0);
    stop();
  };
  // (A failed load commits an error page: its entry is the page shown, and the blank one goes as well.)
  const failed = (_event: unknown, _code: number, _description: string, _url: string, isMainFrame: boolean): void => {
    if (isMainFrame) settle();
  };
  // Before the tab's own listeners (wired after the view is made): they read a history without the blank entry.
  contents.prependListener("did-navigate", settle);
  contents.on("did-fail-load", failed);
}

interface Slot {
  key: string;
  view: WebContentsView;
  /** Its about:blank committed: its process is up. */
  ready: boolean;
}

export class WarmTabView {
  #slot: Slot | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #wanted: WebPreferences | null = null;
  #closed = false;
  readonly #quietMs: number;

  constructor(quietMs = WARM_TAB_QUIET_MS) {
    this.#quietMs = quietMs;
  }

  /**
   * The warm view, if there is one for exactly these preferences and its
   * process is up: out of the slot, its history to be cleaned at its first
   * commit. Null otherwise (the caller makes its own view).
   */
  take(preferences: WebPreferences): WebContentsView | null {
    const slot = this.#slot;
    if (slot === null || slot.key !== warmTabKey(preferences)) return null;
    const contents = slot.view.webContents;
    if (!slot.ready || contents.isDestroyed() || contents.isCrashed() || contents.getURL() !== WARM_URL) return null;
    this.#slot = null;
    dropWarmEntry(contents);
    return slot.view;
  }

  /** One warm view for these preferences after a quiet moment; one for others goes. */
  prepare(preferences: WebPreferences): void {
    if (this.#closed) return;
    this.#wanted = preferences;
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#make();
    }, this.#quietMs);
    this.#timer.unref?.();
  }

  /** No warm view, and none to come until asked again. */
  drop(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    this.#wanted = null;
    const slot = this.#slot;
    this.#slot = null;
    if (slot !== null && !slot.view.webContents.isDestroyed()) slot.view.webContents.close();
  }

  dispose(): void {
    this.drop();
    this.#closed = true;
  }

  #make(): void {
    const preferences = this.#wanted;
    if (this.#closed || preferences === null) return;
    const key = warmTabKey(preferences);
    if (this.#slot?.key === key && !this.#slot.view.webContents.isDestroyed()) return;
    this.drop();
    this.#wanted = preferences;
    const view = new WebContentsView({ webPreferences: preferences });
    const slot: Slot = { key, view, ready: false };
    this.#slot = slot;
    const contents = view.webContents;
    // Its renderer gone (killed, crashed): nothing to keep.
    contents.once("render-process-gone", () => {
      if (this.#slot === slot) this.drop();
    });
    contents.loadURL(WARM_URL).then(
      () => {
        slot.ready = true;
      },
      () => {
        if (this.#slot === slot) this.drop();
      },
    );
  }
}
