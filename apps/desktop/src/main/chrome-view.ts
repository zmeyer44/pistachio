import { join, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { BrowserWindow, WebContentsView, webContents as allWebContents, type BrowserWindowConstructorOptions, type WebContents, type WebPreferences } from "electron";
import { CHROME_VIEW_HASHES, type ChromeViewId } from "@pistachio/shell-contracts/chrome";
import type { ContentBounds } from "@pistachio/shell-contracts/ipc";
import { perfFlag } from "./perf-flags";

/**
 * The views' own entry (renderer/chrome.html), which evaluates the view's own code alone. Without it a view loads the
 * shell's page (index.html), whose script evaluates the whole shell first: 17 MB of JS heap in each of the ten views
 * (measured 2026-12-09), to draw a handful of elements.
 */
const slimEntry = perfFlag("overlay-slim-entry", true);

/**
 * The views' pages from the app's own scheme, `pistachio-app://chrome/`, rather than from file: (perfFlag
 * "overlay-code-cache", off). Chromium keeps V8's code cache only for http(s) and for a scheme registered with
 * `codeCache` (index.ts, "shell-code-cache"): from file: every view compiles its scripts from source at every launch —
 * the views sharing one renderer parsed the same chunks over again, vendor's eight times. Measured 2026-12-09: their
 * renderer's background parsing 63 → 27 ms at a first launch and → 1 ms at the next, its main thread ~4 ms less, the
 * views loaded no sooner beyond the run-to-run spread; +0.5 MB on disk. Off because that buys CPU only, and the views'
 * origin changes (their web storage starts empty). A host of their own, not the shell's: another origin than the
 * shell's, as file: was, so none of the shell's storage is theirs.
 */
export const chromePagesOnAppScheme = perfFlag("overlay-code-cache", false);

/** The origin the views' pages are served from under `chromePagesOnAppScheme` (index.ts's `pistachio-app` handler). */
export const CHROME_PAGE_ORIGIN = "pistachio-app://chrome";

/**
 * The views' V8 code-cache policy: on the app's scheme, the bundle's compiled code is kept at its first run, as the
 * shell's is (index.ts), rather than at its second.
 */
export function chromeViewCachePreferences(): Pick<Electron.WebPreferences, "v8CacheOptions"> {
  return chromePagesOnAppScheme ? { v8CacheOptions: "bypassHeatCheck" } : {};
}

/**
 * Whether the views' pages are throttled while out of sight, as any page is (perfFlag "overlay-background-throttling";
 * off, as before). Measured 2026-12-09 (Electron 43, results/codecache): a view of its own that is hidden
 * (`setVisible(false)`) is a hidden page either way; off only keeps a view ON screen drawing while the window is
 * minimized; and a guest's page (opened in its host's, "overlay-shared-process") whose view is hidden stays a visible
 * page — rAF at the display's rate, with the window minimized too — whichever this says (its contents report
 * `backgroundThrottling` true even so: the override below does not reach them). At rest nothing in the views animates,
 * and the app's CPU, GPU and wakeups were the same both ways: no gain to have, so off.
 * (Not the nub's offscreen picture, index.ts, whose host window is never shown: throttled, it would never paint.)
 */
const overlayThrottling = perfFlag("overlay-background-throttling", false);

/** The address the chrome view `id` loads: the dev server's, or the app's own (the views' own entry, or the shell's). */
export function chromePageUrl(id: ChromeViewId, rendererUrl: string | undefined, file: string): string {
  const hash = CHROME_VIEW_HASHES[id];
  if (rendererUrl !== undefined) return slimEntry ? `${rendererUrl.replace(/\/$/, "")}/chrome.html${hash}` : `${rendererUrl}${hash}`;
  if (chromePagesOnAppScheme) return `${CHROME_PAGE_ORIGIN}/${slimEntry ? "chrome.html" : "index.html"}${hash}`;
  return `${pathToFileURL(slimEntry ? join(dirname(file), "chrome.html") : file).href}${hash}`;
}

/** The renderer bundle, as the chrome view `id` loads it (the hash names it): from the dev server, or the app's own. */
export async function loadChromePage(contents: Electron.WebContents, id: ChromeViewId, rendererUrl: string | undefined, file: string): Promise<void> {
  const hash = CHROME_VIEW_HASHES[id];
  if (rendererUrl !== undefined || chromePagesOnAppScheme) await contents.loadURL(chromePageUrl(id, rendererUrl, file));
  else await contents.loadFile(slimEntry ? join(dirname(file), "chrome.html") : file, { hash: hash.slice(1) });
}

/**
 * How long the whole way to a hosted view's page may take — its host's page loaded, the host's `window.open` answered,
 * the guest's page loaded at its address — before the view is given a renderer of its own instead (it is far quicker:
 * ~30 ms once the host's page is up, measured 2026-12-09). A view that cannot be opened in its host costs memory then,
 * never its control.
 */
const ADOPTION_WAIT_MS = 10_000;

/** How long a view's page brought back after its renderer died is waited for before the view is put back regardless. */
const RECOVERY_LOAD_WAIT_MS = 10_000;

/**
 * A renderer that died this many times within RECOVERY_WINDOW_MS is not brought back again (said in the log): a page
 * that takes its renderer down as it loads would otherwise go round for ever.
 */
const RECOVERY_LIMIT = 3;
const RECOVERY_WINDOW_MS = 60_000;

/** A chrome view's own page's preferences: trusted, app-owned, and kept responsive while hidden. */
function chromeViewPreferences(preload: string): WebPreferences {
  return {
    preload,
    contextIsolation: true,
    nodeIntegration: false,
    // Same trusted, app-owned CommonJS preload as the shell (see index.ts).
    sandbox: false,
    // Utility views are hidden most of the time. Keep their interaction
    // timers responsive as soon as main shows them (unless the switch above says otherwise).
    backgroundThrottling: overlayThrottling,
    ...chromeViewCachePreferences(),
  };
}

/** The name a hosted view's page is opened by, in its host's page (`window.open`'s target). */
function guestFrameName(id: ChromeViewId): string {
  return `pistachio-chrome-${id}`;
}

export interface ChromeOverlayViewOptions {
  id: ChromeViewId;
  preload: string;
  /** Told once the view is placed, shown, hidden or raised: what lies over what may have changed (main's checkNotchCover). */
  placed?: () => void;
  /**
   * Another chrome view whose page opens this view's (perfFlag "overlay-shared-process"): a child window of that
   * page, made a view of this window as it opens (`setWindowOpenHandler`'s `createWindow`, as ./desk-bar-view.ts makes
   * the prompt's), so this view's page lives in the host's renderer rather than a renderer of its own — measured
   * 2026-12-09: a view of its own is a renderer of ~26 MB, a page in the host's ~9 MB, and opened in ~30 ms rather
   * than ~100. Until the host has opened it, the view has no contents: what is sent to it meanwhile is dropped (its
   * load's callers tell it the state once it has loaded, as they do today), and `withContents` hooks wait for it.
   */
  host?: ChromeOverlayView;
  /**
   * The view's page was opened in its host's and made a view of this window — or, not opened there in time, made a view
   * with a renderer of its own — laid on top, while it is to be shown.
   */
  adopted?: () => void;
  /**
   * The renderer of these views died and their pages are back (`render-process-gone`: the host's renderer takes every
   * view it hosts with it). Each was taken out of the window while its page came back, put back on top once it had —
   * whether it came back or not — and kept its box and whether it is shown; they are to be put back in their order and
   * told what they show. `keyboard`: the one of them that had the keyboard when the renderer died, if nothing else has
   * taken it since (it is the caller's to give back, or not).
   */
  recovered?: (views: readonly ChromeOverlayView[], keyboard: ChromeOverlayView | null) => void;
}

/**
 * A utility chrome view stacked above the live tab views. It loads the same
 * renderer bundle with a hash naming it (@pistachio/shell-contracts/chrome
 * CHROME_VIEW_HASHES): the drag layer captures pane-resize gestures and the
 * find layer hosts controls above the active page.
 *
 * A view is laid out at its slot before it is shown. It is never resized as
 * part of show/hide, because Chromium briefly stretches the last frame before
 * repainting after a visible resize.
 */
export class ChromeOverlayView {
  readonly id: ChromeViewId;
  readonly #window: BrowserWindow;
  readonly #preload: string;
  readonly #host: ChromeOverlayView | null;
  #view: WebContentsView | null = null;
  #slot: ContentBounds | null = null;
  #shown = false;
  #veiled = false;
  /** Shown, but its page has nothing to show yet (`setWaiting`). */
  #waiting = false;
  readonly #placed: () => void;
  readonly #adopted: () => void;
  readonly #recovered: (views: readonly ChromeOverlayView[], keyboard: ChromeOverlayView | null) => void;
  /** Hooks run on the contents: on those it has, and on any it is given later (`withContents`). */
  readonly #hooks: Array<(contents: WebContents) => void> = [];
  /** For a host: the views whose pages its page opens, by the name it opens each by. */
  readonly #guests = new Map<string, ChromeOverlayView>();
  /** For a host: its page has loaded (true), or failed to (false), and can open its guests' or not. */
  readonly #pageLoaded: Promise<boolean>;
  #markLoaded: (loaded: boolean) => void = () => undefined;
  /** A guest's load, once asked for — forgotten again if it failed, so a later load tries again. */
  #loading: Promise<void> | null = null;
  /** A guest's page, opened: its contents. */
  #opened: ((contents: WebContents) => void) | null = null;
  /** The address a guest's page is to be opened at (the host refuses any other). */
  #expectedUrl: string | null = null;
  /** For a guest: the try at opening its page in its host's now under way (a later one makes an earlier one stand down). */
  #attempt = 0;
  /** For a guest: its page was opened in its host's, and lives in the host's renderer (not one of its own). */
  #hosted = false;
  /** The address the view's page is at (once it has been asked to load). */
  #url: string | null = null;
  /** Its page has the keyboard (the contents' `focus` and `blur`, which say so on a locked screen too, unlike isFocused). */
  #keyboard = false;
  /** Out of the window while its page comes back after its renderer died (`raise` leaves it out meanwhile). */
  #detached = false;
  /** The window is going, and the view with it: nothing is brought back. */
  #closed = false;
  /** For a view with a renderer of its own (a host, or a view not hosted): the times that renderer died lately. */
  #deaths: number[] = [];
  /** …and whether it was given up on, said once. */
  #givenUp = false;
  /** …and bringing its views back, one pass after another. */
  #recovery: Promise<void> = Promise.resolve();
  #recoveryQueued = false;

  constructor(window: BrowserWindow, options: ChromeOverlayViewOptions) {
    this.id = options.id;
    this.#window = window;
    this.#preload = options.preload;
    this.#placed = options.placed ?? (() => undefined);
    this.#adopted = options.adopted ?? (() => undefined);
    this.#recovered = options.recovered ?? (() => undefined);
    this.#host = options.host ?? null;
    this.#pageLoaded = new Promise((resolve) => (this.#markLoaded = resolve));
    if (this.#host !== null) {
      this.#host.#guests.set(guestFrameName(this.id), this);
      return;
    }
    this.#install(new WebContentsView({ webPreferences: chromeViewPreferences(options.preload) }));
  }

  /** The view's contents: null while a hosted view's page has not been opened yet. */
  get webContents(): WebContents | null {
    return this.#view?.webContents ?? null;
  }

  /**
   * Run `hook` on the view's contents: now, or as soon as it has some (a hosted view, once its page is opened) — and
   * again on any it is given later (a hosted view not opened in its host in time is given a renderer of its own).
   */
  withContents(hook: (contents: WebContents) => void): void {
    this.#hooks.push(hook);
    const contents = this.webContents;
    if (contents !== null) hook(contents);
  }

  /** Whether `contents` is this view's. */
  owns(contents: { id: number } | null | undefined): boolean {
    const own = this.webContents;
    return own !== null && contents !== null && contents !== undefined && own.id === contents.id;
  }

  /** Say something to the view's page, if it has a live one. */
  send(channel: string, ...args: unknown[]): void {
    const contents = this.webContents;
    if (contents !== null && !contents.isDestroyed()) contents.send(channel, ...args);
  }

  /** Whether the view's page has the keyboard. */
  isFocused(): boolean {
    const contents = this.webContents;
    return contents !== null && !contents.isDestroyed() && contents.isFocused();
  }

  /** Give the view's page the keyboard, if it has a live one. */
  focus(): void {
    const contents = this.webContents;
    if (contents !== null && !contents.isDestroyed()) contents.focus();
  }

  /** Whether the view's page is gone (a hosted view's not yet opened is not gone). */
  isDestroyed(): boolean {
    const contents = this.webContents;
    return contents !== null && contents.isDestroyed();
  }

  /** An input event for the view's page, if it has a live one. */
  sendInputEvent(event: Electron.MouseInputEvent | Electron.MouseWheelInputEvent | Electron.KeyboardInputEvent): void {
    const contents = this.webContents;
    if (contents !== null && !contents.isDestroyed()) contents.sendInputEvent(event);
  }

  /** Whether the view has been requested above the page (unless veiled). */
  get shown(): boolean {
    return this.#shown;
  }

  /** Whether the view is on screen now: shown, placed, and not veiled. */
  get onScreen(): boolean {
    return this.#view?.getVisible() ?? false;
  }

  /** Whether `view` (a child view of the window) is this one's. */
  isView(view: unknown): boolean {
    return this.#view !== null && view === this.#view;
  }

  /**
   * Load the view's page. A hosted view's is opened in its host's page, or — not there in time — loaded in a renderer of
   * its own; settled either way, and never a failure (a failed load is said in the log, and tried again by the next call).
   */
  load(rendererUrl: string | undefined, file: string): Promise<void> {
    this.#url = chromePageUrl(this.id, rendererUrl, file);
    if (this.#host === null) {
      return this.#loadOwn(rendererUrl, file).then((loaded) => this.#markLoaded(loaded));
    }
    const loading = (this.#loading ??= this.#openInHost(this.#host, rendererUrl, file).then((loaded) => {
      if (!loaded && this.#loading === loading) this.#loading = null;
    }));
    return loading;
  }

  /**
   * Re-add to the window: a child added later would otherwise stack above this view. With `under` — another view of
   * the window, on screen — it goes just below that one instead, which is left where and as it is (a view re-added
   * under the pointer loses it).
   */
  raise(under?: ChromeOverlayView): void {
    const view = this.#view;
    // (Not while its page comes back after its renderer died: it is put back once it has, and raised then.)
    if (this.#window.isDestroyed() || view === null || this.#detached) return;
    const parent = this.#window.contentView;
    const children = parent.children;
    const at = under === undefined || !under.onScreen || under.#view === null ? -1 : children.indexOf(under.#view);
    if (at < 0) parent.addChildView(view);
    else {
      const own = children.indexOf(view);
      // (Below it, up to just under; above it, down to where it stands — which puts that view one higher.)
      if (own !== at - 1) parent.addChildView(view, own >= 0 && own < at ? at - 1 : at);
    }
    this.#placed();
  }


  /** The window-relative box this view occupies while shown. */
  setSlot(slot: ContentBounds | null): void {
    this.#slot = slot;
    this.#apply();
  }

  /** Show the view over the page or hide it. */
  setShown(shown: boolean): void {
    if (shown === this.#shown) return;
    this.#shown = shown;
    this.#apply();
  }

  /** The window-relative box the view covers while shown, or null if it cannot. */
  bounds(): ContentBounds | null {
    const slot = this.#slot;
    if (slot === null || slot.width < 1 || slot.height < 1) return null;
    return {
      x: Math.max(0, Math.round(slot.x)),
      y: Math.max(0, Math.round(slot.y)),
      width: Math.max(1, Math.round(slot.width)),
      height: Math.max(1, Math.round(slot.height)),
    };
  }

  /** A full-window veil is up in the shell: get out from over it. */
  setVeiled(veiled: boolean): void {
    if (veiled === this.#veiled) return;
    this.#veiled = veiled;
    this.#apply();
  }

  /**
   * Keep the view off the screen though it is shown, while its page has nothing to show yet: an empty view over a
   * page is a box that takes the presses there. Its place among the window's views is not this's to change — it is
   * raised as it would be (`stands`), so what comes up after it lies over it as it would have.
   */
  setWaiting(waiting: boolean): void {
    if (waiting === this.#waiting) return;
    this.#waiting = waiting;
    this.#apply();
  }

  /** Whether the view is, or but for its page having nothing to show yet would be, on screen. */
  get stands(): boolean {
    return this.#view !== null && this.bounds() !== null && this.#shown && !this.#veiled;
  }

  destroy(): void {
    this.#closed = true;
    this.#opened = null;
    const view = this.#view;
    if (view === null) return;
    if (!this.#window.isDestroyed()) this.#window.contentView.removeChildView(view);
    // The window closing may already have torn the contents down with it.
    if (!view.webContents.isDestroyed()) view.webContents.close();
  }

  /** The view's page, loaded in its own renderer: whether it loaded (a failure is said in the log). */
  async #loadOwn(rendererUrl: string | undefined, file: string): Promise<boolean> {
    const contents = this.#view?.webContents;
    if (contents === undefined || contents.isDestroyed()) return false;
    try {
      await loadChromePage(contents, this.id, rendererUrl, file);
      return true;
    } catch (error) {
      if (!this.#closed) console.warn(`chrome view ${this.id}: its page did not load`, error);
      return false;
    }
  }

  /**
   * A host's page opens this guest's: once the host's has loaded, by name, at the guest's own address — the whole way
   * within ADOPTION_WAIT_MS. Not opened there by then (the host's page failed or its renderer is stuck or gone, the open
   * was refused, the guest's page did not load), the view is given a renderer of its own and its page loaded there.
   * Whether the view has a page.
   */
  async #openInHost(host: ChromeOverlayView, rendererUrl: string | undefined, file: string): Promise<boolean> {
    const url = chromePageUrl(this.id, rendererUrl, file);
    const attempt = ++this.#attempt;
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<false>((resolve) => (timer = setTimeout(() => resolve(false), ADOPTION_WAIT_MS)));
    let opened = false;
    try {
      opened = await Promise.race([this.#adoptIn(host, url, attempt), late]);
    } catch (error) {
      console.warn(`chrome view ${this.id}: its page was not opened in its host's`, error);
    } finally {
      clearTimeout(timer);
    }
    if (opened) return true;
    if (this.#closed || this.#window.isDestroyed()) return false;
    console.warn(`chrome view ${this.id}: its page was not opened in its host's within ${ADOPTION_WAIT_MS} ms; it has a renderer of its own`);
    this.#ownView();
    return this.#loadOwn(rendererUrl, file);
  }

  /** The way in the host's page: whether the guest's page was opened there and loaded at its address. */
  async #adoptIn(host: ChromeOverlayView, url: string, attempt: number): Promise<boolean> {
    if (!(await host.#pageLoaded)) return false;
    const hostContents = host.webContents;
    const current = (): boolean => attempt === this.#attempt && this.#view === null && !this.#closed && !this.#window.isDestroyed();
    if (!current() || hostContents === null || hostContents.isDestroyed() || hostContents.isCrashed()) return false;
    this.#expectedUrl = url;
    const opened = new Promise<WebContents>((resolve) => (this.#opened = resolve));
    // (Answered as it is asked: `window.open` returns once main's handler has said yes — the view made — or no.)
    const answered: unknown = await hostContents.executeJavaScript(`window.open(${JSON.stringify(url)}, ${JSON.stringify(guestFrameName(this.id))}) !== null`, true);
    if (answered !== true || attempt !== this.#attempt) return false;
    const contents = await opened;
    // (Made, its page is on its way to the address: loaded once it is there and has stopped.)
    return pageSettled(contents, url);
  }

  /**
   * A renderer of the view's own, in place of the page it was to have in its host's (and of the view, if its page was
   * opened there but did not load in time): laid where it is to be, put where it belongs among the views if shown.
   */
  #ownView(): void {
    this.#attempt += 1;
    this.#opened = null;
    this.#expectedUrl = null;
    this.#hosted = false;
    const old = this.#view;
    this.#view = null;
    if (old !== null) {
      if (!this.#window.isDestroyed()) this.#window.contentView.removeChildView(old);
      if (!old.webContents.isDestroyed()) old.webContents.close();
    }
    this.#install(new WebContentsView({ webPreferences: chromeViewPreferences(this.#preload) }));
    this.#apply();
    if (this.#shown) this.#adopted();
  }

  /** The view's renderer died: its pages are brought back — by its host, if its page lives in the host's renderer. */
  #gone(reason: Electron.RenderProcessGoneDetails["reason"]): void {
    // (A renderer that exits cleanly is one let go of: the window closing, the app quitting.)
    if (this.#closed || this.#window.isDestroyed() || reason === "clean-exit") return;
    const lead = this.#hosted && this.#host !== null ? this.#host : this;
    lead.#queueRecovery();
  }

  /** One pass of bringing back, once every view of the renderer has heard it die (they hear it in the same turn). */
  #queueRecovery(): void {
    if (this.#recoveryQueued) return;
    this.#recoveryQueued = true;
    this.#recovery = this.#recovery
      .then(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
      .then(() => {
        this.#recoveryQueued = false;
        return this.#recover();
      })
      .catch((error: unknown) => console.error(`chrome view ${this.id}: its views were not brought back`, error));
  }

  /**
   * This view's renderer — and the guests' that live in it — died: every one of them whose page is gone is taken out of
   * the window, its page loaded again (in one renderer again: the guests' pages are the host's site, opened from its
   * page), and put back once it has come back, or RECOVERY_LOAD_WAIT_MS has passed; then the caller is told
   * (`recovered`). Out of the window meanwhile because Chromium focuses a page brought back after a crash as its new
   * renderer comes up: reloaded in place, the nine took the keyboard in turn from the page that had it, and kept it;
   * reloaded out of the window, each hears it has the keyboard, hears it go as it is put back, and the page that had it
   * never hears a thing (measured 2026-12-09, e2e/tests/chrome-view-recovery.spec.ts).
   */
  async #recover(): Promise<void> {
    if (this.#closed || this.#window.isDestroyed()) return;
    const views = [this, ...[...this.#guests.values()].filter((guest) => guest.#hosted)].filter((view) => {
      const contents = view.webContents;
      return contents !== null && !contents.isDestroyed() && contents.isCrashed();
    });
    if (views.length === 0) return;
    const names = views.map((view) => view.id).join(", ");
    const now = Date.now();
    this.#deaths = this.#deaths.filter((at) => now - at < RECOVERY_WINDOW_MS);
    if (this.#deaths.length >= RECOVERY_LIMIT) {
      if (!this.#givenUp)
        console.error(`chrome views ${names}: their renderer died ${this.#deaths.length + 1} times within ${RECOVERY_WINDOW_MS / 1000} s; not brought back again until the app is restarted`);
      this.#givenUp = true;
      return;
    }
    this.#deaths.push(now);
    console.warn(`chrome views ${names}: their renderer died; bringing their pages back (${this.#deaths.length} of ${RECOVERY_LIMIT} within ${RECOVERY_WINDOW_MS / 1000} s)`);
    const keyboard = views.find((view) => view.#keyboard) ?? null;
    for (const view of views) {
      view.#keyboard = false;
      view.#detached = true;
      if (view.#view !== null) this.#window.contentView.removeChildView(view.#view);
    }
    // The host's page first: its guests' come back in the renderer it brings up.
    await Promise.all(views.map((view) => view.#reloadPage()));
    if (this.#closed || this.#window.isDestroyed()) return;
    for (const view of views) {
      view.#detached = false;
      if (view.#view === null) continue;
      this.#window.contentView.addChildView(view.#view);
      view.#apply();
    }
    // (The keyboard is the one that had it's to have back only if nothing has taken it meanwhile.)
    const holder = allWebContents.getFocusedWebContents();
    const free = holder === null || views.some((view) => view.owns(holder));
    const still = views.filter((view) => view.webContents?.isCrashed() === true).map((view) => view.id);
    if (still.length > 0) console.warn(`chrome views ${still.join(", ")}: their pages did not come back`);
    this.#recovered(views, free ? keyboard : null);
  }

  /** The view's page loaded again, at its address: whether it came back (within RECOVERY_LOAD_WAIT_MS). */
  #reloadPage(): Promise<boolean> {
    const contents = this.webContents;
    const url = this.#url;
    if (contents === null || contents.isDestroyed() || url === null) return Promise.resolve(false);
    // (Reloaded where it was — a guest's page then comes back in its host's renderer, measured 2026-12-09 — or sent to
    // its address, if it never got there.)
    if (sameAddress(contents.getURL(), url)) contents.reload();
    else void contents.loadURL(url).catch(() => undefined);
    return pageSettled(contents, url, RECOVERY_LOAD_WAIT_MS);
  }

  /** The host's answer to its page's `window.open`: a guest's page, at the guest's address, is made that guest's view. */
  #opening(details: Electron.HandlerDetails): Electron.WindowOpenHandlerResponse {
    const guest = this.#guests.get(details.frameName);
    if (guest === undefined || guest.#view !== null || guest.#opened === null || guest.#expectedUrl === null || !sameAddress(details.url, guest.#expectedUrl)) return { action: "deny" };
    return {
      action: "allow",
      // (A child window takes its opener's preferences, but not its preload: named again here.)
      overrideBrowserWindowOptions: {
        webPreferences: { preload: guest.#preload, contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: overlayThrottling, ...chromeViewCachePreferences() },
      },
      createWindow: (options) => guest.#adopt(options),
    };
  }

  #adopt(windowOptions: BrowserWindowConstructorOptions): WebContents {
    // (Electron hands the child's contents — the one that holds the opener — along in `webContents`; the typings omit it.)
    const { webContents, webPreferences } = windowOptions as BrowserWindowConstructorOptions & { webContents?: WebContents };
    const view = new WebContentsView(webContents === undefined ? { webPreferences: webPreferences ?? {} } : { webContents, webPreferences: webPreferences ?? {} });
    this.#hosted = true;
    this.#install(view);
    this.#apply();
    // (Laid on top of the window's views: one already to be shown is put where it belongs among them.)
    if (this.#shown) this.#adopted();
    const opened = this.#opened;
    this.#opened = null;
    opened?.(view.webContents);
    return view.webContents;
  }

  #install(view: WebContentsView): void {
    this.#view = view;
    view.setBackgroundColor("#00000000");
    view.setVisible(false);
    // (Anything but a guest's page, opened as it asks, is refused: a view with no guests refuses everything.)
    view.webContents.setWindowOpenHandler((details) => this.#opening(details));
    // (Nowhere else: a guest's page, made blank by its host's `window.open`, goes once to its own address — and once
    // only, so it is stopped from then on as any view's is.)
    let opening = this.#expectedUrl;
    view.webContents.on("will-navigate", (event, url) => {
      if (opening !== null && sameAddress(url, opening)) {
        opening = null;
        return;
      }
      event.preventDefault();
    });
    // Its renderer dying is heard (and its pages brought back: #recover), and so is its page taking the keyboard.
    view.webContents.on("render-process-gone", (_event, details) => this.#gone(details.reason));
    // (Not while out of the window: a page coming back after a crash is told it has the keyboard, which it has not.)
    view.webContents.on("focus", () => {
      if (this.#view === view && !this.#detached) this.#keyboard = true;
    });
    view.webContents.on("blur", () => {
      if (this.#view === view) this.#keyboard = false;
    });
    this.#window.contentView.addChildView(view);
    for (const hook of this.#hooks) hook(view.webContents);
  }

  #apply(): void {
    const view = this.#view;
    if (view === null) return;
    const bounds = this.bounds();
    if (bounds !== null) view.setBounds(bounds);
    view.setVisible(bounds !== null && this.#shown && !this.#veiled && !this.#waiting);
    this.#placed();
  }
}

/**
 * `contents` at `url`, done loading: whether it got there (not destroyed, its renderer not dead) — within `wait` ms if
 * given, else for as long as it takes.
 */
function pageSettled(contents: WebContents, url: string, wait?: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const there = (): boolean => !contents.isDestroyed() && !contents.isCrashed() && !contents.isLoading() && sameAddress(contents.getURL(), url);
    if (there()) return resolve(true);
    let timer: NodeJS.Timeout | undefined;
    const done = (): void => {
      clearTimeout(timer);
      contents.off("did-stop-loading", check);
      contents.off("render-process-gone", check);
      contents.off("destroyed", check);
      resolve(there());
    };
    const check = (): void => {
      if (contents.isDestroyed() || contents.isCrashed() || there()) done();
    };
    if (wait !== undefined) timer = setTimeout(done, wait);
    contents.on("did-stop-loading", check);
    contents.on("render-process-gone", check);
    contents.on("destroyed", check);
  });
}

function sameAddress(a: string, b: string): boolean {
  try {
    return new URL(a).href === new URL(b).href;
  } catch {
    return false;
  }
}
