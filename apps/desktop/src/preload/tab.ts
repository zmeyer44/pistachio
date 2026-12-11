import { capturePageResume, restorePageResume, sanitizePageResume } from "@pistachio/shell-contracts/page-resume";
import { contextBridge, ipcRenderer, webFrame } from "electron";
import type { GlanceIntentRequest, GlanceOpenRequest } from "@pistachio/shell-contracts/ipc";
import {
  MAX_PLAYBACK_RATE,
  MIN_PLAYBACK_RATE,
  defaultRateAnswer,
  defaultRateVerdict,
  watchMediaPlays,
  type DefaultRateCandidate,
  type MediaControl,
  type MediaPresentation,
  type TabMediaReport,
} from "@pistachio/shell-contracts/media";
import type { GuardedBrowserAction, TabDataPolicy, TabPasskeySupport } from "@pistachio/shell-contracts/browser-controls";
import {
  READ_ALOUD_FOLLOW_CHANNEL,
  matchSpeechWords,
  speechWords,
  timedWordAt,
  wordTimeline,
  type ReadAloudFollowMessage,
  type ReadAloudFollowScript,
  type ReadAloudFollowSync,
  type SpeechWord,
  type TimedWord,
} from "@pistachio/shell-contracts/read-aloud";
import { isAuthenticationNavigation } from "@pistachio/shell-contracts/auth-popup";
import { registrableHost } from "@pistachio/shell-contracts/browser-import";
import { hasCopyableSelection } from "@pistachio/shell-contracts/page-link";
import { watchScreenShares, type TabScreenShareReport } from "@pistachio/shell-contracts/screen-share";
import {
  installPageProtections,
  MAX_DOM_FEATURES,
  SHIELDS_COSMETICS_CHANNEL,
  SHIELDS_FRAME_CHANNEL,
  SHIELDS_STALE_CHANNEL,
  type ShieldsDomFeatures,
  type ShieldsFrameBootstrap,
} from "@pistachio/shell-contracts/shields-page";

// Keep this sandbox preload a single file. Importing the shared IPC object at
// runtime makes Rollup split it into a local chunk, while Electron's sandbox
// only permits `require("electron")` and a small set of built-ins.
const GLANCE_OPEN_CHANNEL = "pistachio:glance-open-request";
const GLANCE_INTENT_CHANNEL = "pistachio:glance-intent";
const GLANCE_DISMISS_CHANNEL = "pistachio:glance-dismiss-request";
const GLANCE_CONFIGURATION_CHANNEL = "pistachio:glance-configuration";
const MEDIA_REPORT_CHANNEL = "pistachio:media-report";
const MEDIA_COMMAND_CHANNEL = "pistachio:media-command";
const MEDIA_PRESENTATION_CHANNEL = "pistachio:media-presentation";
const MEDIA_PREVIEW_HOVER_REPORT_CHANNEL = "pistachio:media-preview-hover-report";
const DATA_POLICY_CHANNEL = "pistachio:tab-data-policy";
const POLICY_BLOCKED_CHANNEL = "pistachio:tab-policy-blocked";
const EMPTY_COPY_CHANNEL = "pistachio:tab-empty-copy";
const FILE_DRAG_CHANNEL = "pistachio:tab-file-drag";
const PAGE_DRAG_CHANNEL = "pistachio:tab-page-drag";
const PASSKEY_SUPPORT_REPORT_CHANNEL = "pistachio:tab-passkey-support-report";
const SCREEN_SHARE_REPORT_CHANNEL = "pistachio:screen-share-report";
const SCREEN_SHARE_STOP_CHANNEL = "pistachio:screen-share-stop";
const TAB_ZOOM_CHANNEL = "pistachio:tab-zoom";
const TAB_ZOOM_GET_CHANNEL = "pistachio:tab-zoom-get";

// What main told this renderer before it ran a line (main/tab-preload-switches.ts): on
// its command line, so reading it costs no round trip.
const TAB_PRELOAD_SWITCH = "--pistachio-tab-preload=";
const SWITCHES = new Set<string>((process.argv.find((arg) => arg.startsWith(TAB_PRELOAD_SWITCH)) ?? TAB_PRELOAD_SWITCH).slice(TAB_PRELOAD_SWITCH.length).split(","));

// ── Probe (measurement only: PISTACHIO_TAB_PRELOAD_PROBE=probe) ────────────
// Each step marked on the frame's own performance timeline (the page's, which
// a harness reads from the page's world), and the steady-state work counted
// and timed, dumped as a mark when the page dispatches "pistachio-probe-dump".
// `no-<piece>` words leave a piece out. Off, all of it is a no-op.
const PROBE = SWITCHES.has("probe");
const probeMark: (name: string) => void = PROBE ? (name) => void performance.mark(name) : () => undefined;
const probeSkip = (piece: string): boolean => PROBE && SWITCHES.has(`no-${piece}`);
const probeStats: Record<string, number> = {};
const probeCount = (key: string, amount = 1): void => {
  if (PROBE) probeStats[key] = (probeStats[key] ?? 0) + amount;
};
/** `work`, its calls counted and timed under `key` while probing; itself otherwise. */
function probeTimed<A extends unknown[], R>(key: string, work: (...args: A) => R): (...args: A) => R {
  if (!PROBE) return work;
  return (...args: A): R => {
    const start = performance.now();
    try {
      return work(...args);
    } finally {
      probeCount(`${key}Calls`);
      probeCount(`${key}Ms`, performance.now() - start);
    }
  };
}
if (PROBE) {
  probeMark("pp:start");
  window.addEventListener("pistachio-probe-dump", () => void performance.mark(`pp:stats:${JSON.stringify(probeStats)}`));
}

const DRAG_TOLERANCE = 4;
/** Per kind (classes, ids, links) and page: past this, a page churning its DOM is asked about no more. */
const MAX_SEEN_FEATURES = 50_000;
const GLANCE_PROTOCOLS = new Set(["http:", "https:", "pistachio:"]);

// ── Shields (docs/shields.md §5) ───────────────────────────────────────────
// First, before the page has run a line: ask main — synchronously, the one
// sync call this preload makes — what this page gets, then run its
// protections and scriptlets in the page's own world and lay its hiding CSS
// in as a user style sheet. Electron runs all three at once from here,
// ahead of the document's first script and whatever its CSP says.
function startShields(): void {
  // Web pages, and the about:, blob:, and data: frames a page makes (which a
  // fingerprinting script reaches for clean copies of the APIs).
  const web = location.protocol === "http:" || location.protocol === "https:";
  const made = location.protocol === "about:" || location.protocol === "blob:" || location.protocol === "data:";
  if (!web && !(made && window !== window.top)) return;
  let boot: ShieldsFrameBootstrap | null | undefined = made && SWITCHES.has("shields-inherit") ? inheritedShields() : undefined;
  probeMark("pp:ipc0");
  if (boot === undefined) {
    try {
      boot = ipcRenderer.sendSync(SHIELDS_FRAME_CHANNEL, location.href) as ShieldsFrameBootstrap | null;
    } catch {
      return;
    }
  }
  probeMark("pp:ipc1");
  if (boot !== null && typeof boot !== "object") return;
  // For the frames this document makes (inheritedShields) — until main says its answer would now be another (a
  // setting or an exception changed while this document stayed open): from then on they ask main themselves.
  const held = globalThis as unknown as Record<string, unknown>;
  held[SHIELDS_HELD] = boot === null ? null : { protections: boot.protections };
  if (boot === null) return;
  ipcRenderer.once(SHIELDS_STALE_CHANNEL, () => {
    held[SHIELDS_HELD] = undefined;
  });
  if (PROBE) probeMark(`pp:size:${boot.styles.length}:${boot.scripts.length}:${boot.scripts.reduce((sum, script) => sum + script.length, 0)}:${String(boot.watchDom)}`);
  const { protections } = boot;
  if ((protections.globalPrivacyControl || protections.fingerprinting !== "off") && !probeSkip("prot")) {
    try {
      contextBridge.executeInMainWorld({ func: installPageProtections, args: [protections] });
    } catch {
      // A page the protections cannot reach still loads.
    }
  }
  probeMark("pp:prot");
  for (const script of probeSkip("scriptlets") ? [] : boot.scripts) {
    try {
      // Each in a block of its own, as Ghostery's injector does: every
      // scriptlet carries its dependencies, and two that declare the same
      // class (uBO's JSONPath) would otherwise collide in the page's global
      // scope, the second failing to parse at all.
      void webFrame.executeJavaScript(`try{\n${script}\n}catch(e){}`).catch(() => undefined);
    } catch {
      // One broken scriptlet does not stop the rest.
    }
  }
  probeMark("pp:scr");
  if (boot.styles !== "" && !probeSkip("css")) webFrame.insertCSS(boot.styles, { cssOrigin: "user" });
  probeMark("pp:css");
  if (boot.watchDom && !probeSkip("domwatch")) watchDomForHiding();
}

/**
 * What this frame's preload got from main, on its own (isolated) world's
 * global: the page's world never sees it.
 */
const SHIELDS_HELD = "__pistachioShieldsHeld";

/**
 * An about:, blob:, or srcdoc frame of its parent's origin gets what main
 * would answer it without asking (`shields-inherit`): main answers such a
 * frame the protections of the page it is in and nothing else, judged by
 * the page's top frame — which the parent shares — so the parent's own
 * answer, read from the parent's isolated world, is that answer. (This
 * world's view of a same-origin window is that window's isolated world, the
 * same one Electron runs every preload in; a page's world never sees it.)
 * Undefined when the parent is of another origin (a data: frame always is),
 * or has nothing to hand down: then main is asked, as before.
 */
function inheritedShields(): ShieldsFrameBootstrap | null | undefined {
  try {
    if (window.parent === window) return undefined;
    const held = (window.parent as unknown as Record<string, unknown>)[SHIELDS_HELD] as { protections: ShieldsFrameBootstrap["protections"] } | null | undefined;
    // (A parent main left alone hands nothing down: main is asked, as before — its answer for this frame is judged by
    // the page's top frame and this frame's own address, and may be protections where the parent's was none.)
    if (held === undefined || held === null) return undefined;
    const { protections } = held;
    if (typeof protections !== "object" || protections === null || typeof protections.seed !== "number") return undefined;
    return { styles: "", scripts: [], watchDom: false, protections: { ...protections } };
  } catch {
    // Another origin's: not readable, so main is asked.
    return undefined;
  }
}

/**
 * The generic hiding rules are indexed by class, id, and link: the page's
 * own DOM says which apply. Report what it has once it is parsed, and what
 * it grows after (batched like Ghostery's DOMMonitor: 25 ms, at most 1 s),
 * each class, id, and link once.
 *
 * Lean (`lean-dom-watch`, the default): an element whose class, id, or link
 * changed is read alone — what lies under it was read when it came in, and
 * is read again only if it comes in again or changes itself. Before, every
 * such change walked the element's whole subtree, so a page toggling a class
 * on its body or app root (as YouTube's does) walked the whole document each
 * time. An added subtree inside another one added in the same batch is
 * walked once, with the outer one.
 */
function watchDomForHiding(): void {
  const lean = SWITCHES.has("lean-dom-watch");
  const seen = { classes: new Set<string>(), ids: new Set<string>(), hrefs: new Set<string>() };
  const report = probeTimed("domReport", (roots: Iterable<Element>, alone: Iterable<Element> = []): void => {
    const features: ShieldsDomFeatures = { classes: [], ids: [], hrefs: [] };
    const add = (set: Set<string>, list: string[], value: string | null): void => {
      if (value === null || value === "" || value.length > 1_000 || set.has(value) || set.size >= MAX_SEEN_FEATURES) return;
      set.add(value);
      list.push(value);
    };
    const read = (element: Element): void => {
      add(seen.ids, features.ids, element.getAttribute("id"));
      for (const name of element.classList) add(seen.classes, features.classes, name);
      add(seen.hrefs, features.hrefs, element.getAttribute("href"));
    };
    for (const root of roots) {
      if (!root.isConnected) continue;
      if (lean) {
        read(root);
        const elements = root.querySelectorAll("[id],[class],[href]");
        probeCount("domWalked", elements.length + 1);
        for (const element of elements) read(element);
        continue;
      }
      const elements = [root, ...root.querySelectorAll("[id],[class],[href]")];
      probeCount("domWalked", elements.length);
      for (const element of elements) read(element);
    }
    for (const element of alone) {
      if (!element.isConnected) continue;
      probeCount("domWalked");
      read(element);
    }
    // In batches main accepts: an element past the first batch's worth of
    // features is still asked about, not dropped.
    for (let start = 0; ; start += MAX_DOM_FEATURES) {
      const batch: ShieldsDomFeatures = {
        classes: features.classes.slice(start, start + MAX_DOM_FEATURES),
        ids: features.ids.slice(start, start + MAX_DOM_FEATURES),
        hrefs: features.hrefs.slice(start, start + MAX_DOM_FEATURES),
      };
      if (batch.classes.length + batch.ids.length + batch.hrefs.length === 0) break;
      probeCount("domAsks");
      probeCount("domFeatures", batch.classes.length + batch.ids.length + batch.hrefs.length);
      void ipcRenderer
        .invoke(SHIELDS_COSMETICS_CHANNEL, batch)
        .then((styles: unknown) => {
          if (typeof styles === "string" && styles !== "") {
            probeCount("domCssInserts");
            probeCount("domCssBytes", styles.length);
            webFrame.insertCSS(styles, { cssOrigin: "user" });
          }
        })
        .catch(() => undefined);
    }
  });
  const start = (): void => {
    report([document.documentElement]);
    const pending = new Set<Element>();
    // (Lean: elements whose own attributes changed, read alone.)
    const changed = new Set<Element>();
    let soon: ReturnType<typeof setTimeout> | null = null;
    let late: ReturnType<typeof setTimeout> | null = null;
    const flush = (): void => {
      if (soon !== null) clearTimeout(soon);
      if (late !== null) clearTimeout(late);
      soon = null;
      late = null;
      if (!lean) {
        const roots = [...pending];
        pending.clear();
        report(roots);
        return;
      }
      // A subtree inside another pending one is read with it.
      const roots: Element[] = [];
      for (const root of pending) {
        let inside = false;
        for (let up = root.parentElement; up !== null && !inside; up = up.parentElement) inside = pending.has(up);
        if (!inside) roots.push(root);
      }
      const alone = [...changed].filter((element) => !pending.has(element));
      pending.clear();
      changed.clear();
      report(roots, alone);
    };
    new MutationObserver(probeTimed("domObserver", (mutations: MutationRecord[]) => {
      for (const mutation of mutations) {
        if (mutation.type === "attributes") {
          if (mutation.target instanceof Element) (lean ? changed : pending).add(mutation.target);
          continue;
        }
        for (const node of mutation.addedNodes) if (node instanceof Element) pending.add(node);
      }
      if (pending.size + changed.size === 0) return;
      if (pending.size + changed.size > 512) {
        flush();
        return;
      }
      if (soon !== null) clearTimeout(soon);
      soon = setTimeout(flush, 25);
      late ??= setTimeout(flush, 1_000);
    })).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "id", "href"] });
  };
  if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}

if (!probeSkip("shields")) startShields();
probeMark("pp:shields");

// ── Default playback speed (Settings → General) ────────────────────────────
// Every frame, not only the top one: a video embedded from another site
// starts at the default too. Each new source an element plays is judged once,
// as it starts (`defaultRateVerdict`); main is asked for the speed only then,
// so a page that never plays anything never asks, and the answer is always
// the current setting. A speed set from the media card, or by the page after
// the start, is never overridden. Media the document's events never carry —
// outside the document, or in a shadow root — is handed over by the page
// world (`watchMediaPlays`).
const MEDIA_DEFAULT_RATE_CHANNEL = "pistachio:media-default-rate";
/** Elements whose speed the person set from the media card: the default leaves them alone from then on. */
const rateChosenOnCard = new WeakSet<HTMLMediaElement>();

function startDefaultPlaybackRate(): void {
  // An element's loads so far; a source is judged once, by its load's number.
  const loads = new WeakMap<HTMLMediaElement, number>();
  const judged = new WeakMap<HTMLMediaElement, number>();
  const candidate = (media: HTMLMediaElement): DefaultRateCandidate => ({
    duration: media.duration,
    stream: media.srcObject !== null,
    loop: media.loop,
    muted: media.muted || media.volume === 0,
    playbackRate: media.playbackRate,
  });

  function judge(media: HTMLMediaElement): void {
    const load = loads.get(media) ?? 0;
    if (judged.get(media) === load || media.paused) return;
    const verdict = rateChosenOnCard.has(media) ? "skip" : defaultRateVerdict(candidate(media));
    if (verdict === "wait") return;
    judged.set(media, load);
    if (verdict === "skip") return;
    void ipcRenderer
      .invoke(MEDIA_DEFAULT_RATE_CHANNEL)
      .then((answer: unknown) => {
        const rate = defaultRateAnswer(answer);
        // A new source since the question is judged by its own start.
        if (rate === null || rate === 1 || (loads.get(media) ?? 0) !== load) return;
        if (rateChosenOnCard.has(media) || defaultRateVerdict(candidate(media)) !== "apply") return;
        media.playbackRate = rate;
      })
      .catch(() => undefined);
  }

  const countLoad = (media: HTMLMediaElement): void => {
    loads.set(media, (loads.get(media) ?? 0) + 1);
  };

  // Media the window does not hear — played outside the document, or inside
  // a shadow root — is handed over by the page world as it is played or, in
  // a shadow root, as it loads or starts (`watchMediaPlays`), and listened to
  // on the element itself from then on.
  const observed = new WeakSet<HTMLMediaElement>();
  const observe = (media: unknown): void => {
    if (!(media instanceof HTMLMediaElement) || observed.has(media)) return;
    observed.add(media);
    media.addEventListener("loadstart", () => countLoad(media));
    media.addEventListener("playing", () => judge(media));
    media.addEventListener("durationchange", () => judge(media));
  };
  try {
    contextBridge.executeInMainWorld({ func: watchMediaPlays, args: [observe] });
  } catch {
    // A page the watcher cannot reach still has its document's media, below.
  }

  // Everything else, on its events' way down to it. An element listened to
  // on its own is not counted twice should it join the document.
  const heard = (event: Event): HTMLMediaElement | null =>
    event.target instanceof HTMLMediaElement && !observed.has(event.target) ? event.target : null;
  window.addEventListener(
    "loadstart",
    (event) => {
      const media = heard(event);
      if (media !== null) countLoad(media);
    },
    true,
  );
  const onMedia = (event: Event): void => {
    const media = heard(event);
    if (media !== null) judge(media);
  };
  window.addEventListener("playing", onMedia, true);
  window.addEventListener("durationchange", onMedia, true);
}

if (!probeSkip("rate")) startDefaultPlaybackRate();
probeMark("pp:rate");

// ── An extension watching the page's input (docs/extensions.md §5 `input`) ──
// What only the page knows of what the person does in it — the element a
// press landed on (the nearest thing one presses: a link, a button, a field,
// a role that says so; else the element itself while it is no more than 40%
// of the viewport), the field that took focus and whether it is a secret one
// (a password, a card number, a one-time code: main lets no key and no caret
// out while one has focus), the caret in an editable (10 Hz), the scroll
// (once a frame) — sent to main from every frame, in the frame's own CSS px
// with the page's zoom, and only while main says an extension watches this
// page (pistachio:extension-input-on): no listener is on the page otherwise.
// Never a key, a character or a field's value.
const EXTENSION_INPUT_CHANNEL = "pistachio:extension-input";
const EXTENSION_INPUT_ON_CHANNEL = "pistachio:extension-input-on";
const EXTENSION_INPUT_ACTIONABLE = "a, button, input, select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [contenteditable]";
const EXTENSION_INPUT_CARET_MS = 100;
const UNTYPED_INPUTS = new Set(["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image", "hidden"]);

function startExtensionInput(): void {
  let on = false;
  let caretAt = 0;
  let caretTimer = 0;
  let scrollFrame = 0;

  const send = (message: Record<string, unknown>): void => {
    try {
      ipcRenderer.send(EXTENSION_INPUT_CHANNEL, message);
    } catch {
      // A frame going away says nothing more.
    }
  };
  const zoom = (): number => {
    try {
      return webFrame.getZoomFactor();
    } catch {
      return 1;
    }
  };
  const rectOf = (element: Element): { x: number; y: number; w: number; h: number } => {
    const box = element.getBoundingClientRect();
    return { x: box.left, y: box.top, w: box.width, h: box.height };
  };
  const roleOf = (element: Element): string => {
    const role = element.getAttribute("role");
    if (role !== null && role !== "") return role;
    const tag = element.tagName.toLowerCase();
    if (tag === "a") return "link";
    if (tag === "button") return "button";
    if (tag === "select") return "combobox";
    if (tag === "textarea") return "textbox";
    if (element instanceof HTMLInputElement) {
      if (element.type === "checkbox" || element.type === "radio") return element.type;
      return UNTYPED_INPUTS.has(element.type) ? "button" : "textbox";
    }
    return element instanceof HTMLElement && element.isContentEditable ? "textbox" : tag;
  };
  /** The element an event is about, inside a shadow root too. */
  const deepTarget = (event: Event): Element | null => {
    const first = event.composedPath()[0];
    return first instanceof Element ? first : event.target instanceof Element ? event.target : null;
  };
  const secretField = (element: Element | null): boolean => {
    if (!(element instanceof HTMLInputElement)) return false;
    const autocomplete = (element.getAttribute("autocomplete") ?? "").toLowerCase();
    return element.type === "password" || autocomplete.includes("password") || autocomplete.includes("cc-") || autocomplete.includes("one-time-code");
  };
  const editable = (element: Element | null): boolean =>
    element instanceof HTMLInputElement
      ? !UNTYPED_INPUTS.has(element.type)
      : element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement || (element instanceof HTMLElement && element.isContentEditable);
  const focused = (): Element | null => {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
    return element;
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (!event.isTrusted) return;
    const target = deepTarget(event);
    let pressed: Element | null = target?.closest(EXTENSION_INPUT_ACTIONABLE) ?? null;
    if (pressed === null && target !== null) {
      const box = target.getBoundingClientRect();
      if (box.width * box.height <= 0.4 * innerWidth * innerHeight) pressed = target;
    }
    const button = event.button === 2 ? "right" : event.button === 1 ? "middle" : "left";
    send({ k: "down", x: event.clientX, y: event.clientY, button, target: pressed === null ? null : { ...rectOf(pressed), role: roleOf(pressed) }, z: zoom() });
  };
  /** Elements focused for themselves: a focused one of any other kind — a div, a span — is a host hiding a closed tree, or taken for one (the body, focused by default, is nothing focused). */
  const NATIVELY_FOCUSABLE = new Set(["A", "AREA", "AUDIO", "BUTTON", "DETAILS", "EMBED", "IFRAME", "INPUT", "OBJECT", "SELECT", "SUMMARY", "TEXTAREA", "VIDEO"]);
  /**
   * A focused host whose shadow tree is closed hides what has focus inside it — a custom element's own password
   * field, as far as anyone outside can tell — so it is kept secret. (An open tree is looked into: `focused`.)
   */
  const hidesFocus = (element: Element | null): boolean =>
    element !== null &&
    element !== document.body &&
    element !== document.documentElement &&
    !editable(element) &&
    element.shadowRoot === null &&
    (element.tagName.includes("-") || !NATIVELY_FOCUSABLE.has(element.tagName));
  /**
   * What has focus now, in words main keeps: a field (secret or not), a host hiding one, or nothing typed into.
   * Read from the document rather than the event: a move between two fields of one shadow tree reaches the window
   * as the host's events, their target the host both times.
   */
  const reportFocus = (): void => {
    const element = focused();
    if (editable(element)) send({ k: "focus", rect: rectOf(element!), secret: secretField(element), z: zoom() });
    else if (hidesFocus(element)) send({ k: "focus", rect: rectOf(element!), secret: true, z: zoom() });
    else send({ k: "focus", rect: null, secret: false, z: zoom() });
  };
  /**
   * Open shadow trees focus has entered, listened to from inside: a move between two fields of one tree fires
   * no focus event past its root (MEASURED, Electron 43: the window hears nothing of it), while the first move
   * into the tree reaches the window as the host's — where the tree is found and watched from then on.
   */
  const watchedRoots = new Set<ShadowRoot>();
  const watchRootsOf = (element: Element | null): void => {
    for (let node = element; node !== null; node = node.parentElement ?? (node.getRootNode() instanceof ShadowRoot ? (node.getRootNode() as ShadowRoot).host : null)) {
      const root = node.getRootNode();
      if (!(root instanceof ShadowRoot) || watchedRoots.has(root)) continue;
      watchedRoots.add(root);
      root.addEventListener("focusin", onFocusIn, true);
      root.addEventListener("focusout", onFocusOut, true);
    }
  };
  const onFocusIn = (): void => {
    watchRootsOf(focused());
    reportFocus();
  };
  const onFocusOut = (): void => {
    // Out of a field: said once the move is done (a focusin follows at once when it went to another field here).
    queueMicrotask(reportFocus);
  };
  const sendCaret = (): void => {
    caretTimer = 0;
    caretAt = performance.now();
    const element = focused();
    // In an editable that is not a field (a field's own box is its focus): never a secret one's.
    if (!(element instanceof HTMLElement) || !element.isContentEditable || secretField(element)) return;
    const selection = document.getSelection();
    if (selection === null || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    let box: DOMRect | undefined = range.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) box = range.getClientRects()[0];
    if (box === undefined || (box.width === 0 && box.height === 0)) return;
    send({ k: "caret", rect: { x: box.left, y: box.top, w: box.width, h: box.height }, z: zoom() });
  };
  const onSelection = (): void => {
    if (caretTimer !== 0) return;
    caretTimer = window.setTimeout(sendCaret, Math.max(0, EXTENSION_INPUT_CARET_MS - (performance.now() - caretAt)));
  };
  const onScroll = (event: Event): void => {
    if (scrollFrame !== 0) return;
    const target = event.target;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      const page = target === document || target === document.scrollingElement || !(target instanceof Element);
      send({ k: "scroll", x: page ? scrollX : (target as Element).scrollLeft, y: page ? scrollY : (target as Element).scrollTop });
    });
  };

  ipcRenderer.on(EXTENSION_INPUT_ON_CHANNEL, (_event, value: unknown) => {
    const next = value === true;
    if (next === on) return;
    on = next;
    if (on) {
      window.addEventListener("pointerdown", onPointerDown, true);
      window.addEventListener("focusin", onFocusIn, true);
      window.addEventListener("focusout", onFocusOut, true);
      window.addEventListener("scroll", onScroll, { capture: true, passive: true });
      document.addEventListener("selectionchange", onSelection);
      // Said at once: a secret field with focus as the watch begins silences the keys from the start — and the shadow
      // trees that focus sits in are watched from now, as a move within one reaches the window no more than later.
      const element = focused();
      watchRootsOf(element);
      if (editable(element) || hidesFocus(element)) reportFocus();
      return;
    }
    window.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("focusin", onFocusIn, true);
    window.removeEventListener("focusout", onFocusOut, true);
    for (const root of watchedRoots) {
      root.removeEventListener("focusin", onFocusIn, true);
      root.removeEventListener("focusout", onFocusOut, true);
    }
    watchedRoots.clear();
    window.removeEventListener("scroll", onScroll, { capture: true });
    document.removeEventListener("selectionchange", onSelection);
    window.clearTimeout(caretTimer);
    caretTimer = 0;
    if (scrollFrame !== 0) cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
  });
}

if (!probeSkip("ext")) startExtensionInput();
probeMark("pp:ext");

// Everything below is the page's own preload — Glance, media, read aloud,
// passkeys, screen sharing — and belongs to the top frame alone. Subframes
// run this file too (nodeIntegrationInSubFrames, so that Shields and the
// default playback speed above reach every frame) and stop here.
if (window === window.top && !probeSkip("page")) startPagePreload();
probeMark("pp:end");

function startPagePreload(): void {

  // The tab's zoom, set here on its own frame: Chromium keeps a zoom the page
  // sets to this tab, where one main set would be the site's, and every tab
  // of the site's with it (BrowserController #tabZoom). Asked for again by
  // each document the tab loads, as it starts.
  const zoomTo = (factor: unknown): void => {
    if (typeof factor !== "number" || !Number.isFinite(factor) || factor <= 0) return;
    if (Math.abs(webFrame.getZoomFactor() - factor) > 0.001) webFrame.setZoomFactor(factor);
  };
  ipcRenderer.on(TAB_ZOOM_CHANNEL, (_event, factor: unknown) => zoomTo(factor));
  void ipcRenderer.invoke(TAB_ZOOM_GET_CHANNEL).then(zoomTo, () => undefined);

  interface PressedLink {
    link: HTMLAnchorElement | HTMLAreaElement;
    x: number;
    y: number;
  }

  let pressed: PressedLink | null = null;
  let dataPolicy: TabDataPolicy = { copy: "allow", paste: "allow" };
  let automaticGlance = false;

  async function reportPasskeySupport(): Promise<void> {
    const localDevelopmentOrigin =
      location.protocol === "http:" &&
      (location.hostname === "localhost" ||
        location.hostname.endsWith(".localhost") ||
        location.hostname === "127.0.0.1" ||
        location.hostname === "[::1]");
    // Chromium deliberately applies a narrower origin policy to WebAuthn than
    // the generic secure-context flag (custom secure schemes are not enough).
    const webAuthnOriginAllowed = location.protocol === "https:" || localDevelopmentOrigin;
    const webAuthnAvailable =
      webAuthnOriginAllowed && isSecureContext && typeof PublicKeyCredential !== "undefined" && navigator.credentials !== undefined;
    const [platformAuthenticatorAvailable, conditionalMediationAvailable] = await Promise.all([
      webAuthnAvailable && typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function"
        ? PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false)
        : false,
      webAuthnAvailable && typeof PublicKeyCredential.isConditionalMediationAvailable === "function"
        ? PublicKeyCredential.isConditionalMediationAvailable().catch(() => false)
        : false,
    ]);
    const report: TabPasskeySupport = {
      webAuthnAvailable,
      platformAuthenticatorAvailable,
      conditionalMediationAvailable,
    };
    ipcRenderer.send(PASSKEY_SUPPORT_REPORT_CHANNEL, report);
  }

  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", () => void reportPasskeySupport(), { once: true });
  } else {
    void reportPasskeySupport();
  }

  ipcRenderer.on(DATA_POLICY_CHANNEL, (_event, policy: TabDataPolicy) => {
    if ((policy.copy === "allow" || policy.copy === "block") && (policy.paste === "allow" || policy.paste === "block")) {
      dataPolicy = policy;
    }
  });

  ipcRenderer.on(GLANCE_CONFIGURATION_CHANNEL, (_event, configuration: unknown) => {
    automaticGlance =
      typeof configuration === "object" &&
      configuration !== null &&
      (configuration as Record<string, unknown>)["automatic"] === true;
  });

  function enforceDataEvent(event: ClipboardEvent, action: "copy" | "paste"): void {
    if (dataPolicy[action] !== "block") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    ipcRenderer.send(POLICY_BLOCKED_CHANNEL, action satisfies GuardedBrowserAction);
  }

  window.addEventListener("copy", (event) => enforceDataEvent(event, "copy"), true);
  window.addEventListener("cut", (event) => enforceDataEvent(event, "copy"), true);
  window.addEventListener("paste", (event) => enforceDataEvent(event, "paste"), true);

  // A copy that leaves nothing behind — nothing selected, and no handler of the
  // page's own (a canvas editor's, a code editor's copy-line) called
  // preventDefault to write its own data — is reported once dispatch is over.
  // Main copies the page's address instead when the copy came from ⌘C.
  window.addEventListener(
    "copy",
    (event) => {
      if (hasCopyableSelection(document)) return;
      setTimeout(() => {
        if (!event.defaultPrevented) ipcRenderer.send(EMPTY_COPY_CHANNEL);
      }, 0);
    },
    true,
  );

  // Files dragged in from outside the page (Finder, another window) over a
  // desk window: main tells the desk, which puts up its drop targets while
  // the page gives way to its still, so the drag comes to the shell
  // (docs/desk-documents.md §1). A drag the page began itself (an image of
  // its own, say) is the page's; so is anything a script dispatched.
  let fileDragReportedAt = 0;
  let dragStartedHere = false;
  // Main hears of every drag the page begins and of its end (main/page-health.ts): a page
  // drops all input until it is told its drag ended, and when the pointer reaches it
  // again with no end heard, main ends the drag itself. Reported before the page's own
  // handlers run (the drag may begin the moment they are done), and taken back if one
  // of them cancelled it.
  window.addEventListener("dragstart", (event) => {
    dragStartedHere = true;
    if (!event.isTrusted) return;
    ipcRenderer.send(PAGE_DRAG_CHANNEL, { dragging: true, x: event.clientX, y: event.clientY });
    setTimeout(() => {
      if (event.defaultPrevented) ipcRenderer.send(PAGE_DRAG_CHANNEL, { dragging: false });
    }, 0);
  }, true);
  window.addEventListener("dragend", (event) => {
    dragStartedHere = false;
    if (event.isTrusted) ipcRenderer.send(PAGE_DRAG_CHANNEL, { dragging: false });
  }, true);
  window.addEventListener(
    "dragenter",
    (event) => {
      if (!event.isTrusted || dragStartedHere || event.dataTransfer === null || !event.dataTransfer.types.includes("Files")) return;
      const now = Date.now();
      if (now - fileDragReportedAt < 400) return;
      fileDragReportedAt = now;
      ipcRenderer.send(FILE_DRAG_CHANNEL);
    },
    true,
  );

  function linkInPath(event: Event): HTMLAnchorElement | HTMLAreaElement | null {
    for (const target of event.composedPath()) {
      if (target instanceof HTMLAnchorElement || target instanceof HTMLAreaElement) return target;
    }
    return null;
  }

  function sourceElement(event: MouseEvent, link: HTMLAnchorElement | HTMLAreaElement): Element {
    for (const target of event.composedPath()) {
      if (target instanceof Element && link.contains(target)) {
        const rect = target.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) return target;
      }
    }
    return link;
  }

  function glanceUrl(link: HTMLAnchorElement | HTMLAreaElement): string | null {
    if (link instanceof HTMLAnchorElement && link.hasAttribute("download")) return null;
    try {
      const url = new URL(link.href, document.baseURI);
      return GLANCE_PROTOCOLS.has(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  }

  function opensNewTab(link: HTMLAnchorElement | HTMLAreaElement): boolean {
    const explicit = link.target.trim();
    const target = explicit === "" ? document.querySelector("base[target]")?.getAttribute("target")?.trim() ?? "" : explicit;
    return target.toLowerCase() === "_blank";
  }

  /**
   * A link to another site: a different registrable domain from the page's, not
   * just another path or subdomain. On a kept page (pin, favorite) such a link
   * is treated like `target="_blank"` — the kept page stays where it is and
   * the other site opens as a Glance.
   */
  function leavesSite(url: string): boolean {
    try {
      const target = new URL(url);
      const here = location.hostname;
      if (target.hostname === "" || here === "") return false;
      return registrableHost(target.hostname.toLowerCase()) !== registrableHost(here.toLowerCase());
    } catch {
      return false;
    }
  }

  /**
   * The box a Glance grows out of when there is no anchor to measure: the
   * innermost painted element under the pointer, or the click point itself.
   */
  function intentSource(event: MouseEvent): GlanceIntentRequest["source"] {
    for (const target of event.composedPath()) {
      if (!(target instanceof Element)) continue;
      const rect = target.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.max(1, Math.round(rect.width)),
          height: Math.max(1, Math.round(rect.height)),
        };
      }
    }
    return { x: Math.round(event.clientX), y: Math.round(event.clientY), width: 1, height: 1 };
  }

  function sourceBounds(event: MouseEvent, link: HTMLAnchorElement | HTMLAreaElement): GlanceOpenRequest["source"] {
    const rect = sourceElement(event, link).getBoundingClientRect();
    return {
      x: Math.round(rect.width > 0 ? rect.x : event.clientX),
      y: Math.round(rect.height > 0 ? rect.y : event.clientY),
      width: Math.max(1, Math.round(rect.width)),
      height: Math.max(1, Math.round(rect.height)),
    };
  }

  // Capture before site scripts. Main tells this isolated preload whether its
  // owner is pinned/favorited, but validates that state again before accepting
  // an automatic Glance request.
  window.addEventListener(
    "mousedown",
    (event) => {
      const link = linkInPath(event);
      pressed = event.button === 0 && link !== null ? { link, x: event.clientX, y: event.clientY } : null;
    },
    true,
  );

  // ── Media stack ────────────────────────────────────────────────────────────
  // The page can shape its DOM and metadata, but it never receives Electron's
  // API. This isolated preload observes playback and sends only a bounded data
  // report for main to validate and associate with event.sender's real tab.

  const PREVIOUS_SELECTOR = [
    "button[aria-label*='previous' i]",
    "button[title*='previous' i]",
    "[role='button'][aria-label*='previous' i]",
    "[data-testid*='skip-back' i]",
    ".ytp-prev-button",
  ].join(",");
  const NEXT_SELECTOR = [
    "button[aria-label*='next' i]",
    "button[title*='next' i]",
    "[role='button'][aria-label*='next' i]",
    "[data-testid*='skip-forward' i]",
    ".ytp-next-button",
  ].join(",");

  const engagedMedia = new Set<HTMLMediaElement>();
  const activity = new WeakMap<HTMLMediaElement, number>();
  let activityClock = 0;
  let reportTimer: number | null = null;
  let pollTimer: number | null = null;
  let lastReportAt = 0;
  /**
   * The last report main received, keyed without `position` (see
   * `reportKey`), plus its position and send time. `undefined` means nothing
   * has been sent for this document yet, so the first report — even "no
   * media" — always goes out; `null` means main was last told there is none.
   */
  let lastSent: { key: string; position: number; at: number } | null | undefined;
  /** Track-control lookups cost several document-wide attribute scans; keep them briefly. */
  let controlsCache: { at: number; canPrevious: boolean; canNext: boolean } | null = null;
  const CONTROLS_CACHE_MS = 2_000;
  /** Below this, a report that differs only in position rides the 1 s poll instead. */
  const POSITION_ONLY_RESEND_MS = 950;
  let sidebarVideoEnabled = false;
  let sidebarVideoTarget: HTMLVideoElement | null = null;
  let sidebarVideoHovered = false;
  /**
   * The sidebar card's shape, as its height over the viewport's width. Main
   * keeps the page's own viewport while the card shows it (the view is scaled,
   * not resized), so the card covers only a band across the top of that
   * viewport: this is the band the video has to fill, and `null` means the
   * card is presenting no video of this page.
   */
  let sidebarVideoBand: number | null = null;
  /** The band the standing presentation was built for, so a reshaped card rebuilds it. */
  let sidebarVideoPresentedBand: number | null = null;

  const MINI_VIDEO_ROOT = "data-pistachio-mini-video";
  const MINI_VIDEO_TARGET = "data-pistachio-mini-video-target";
  const MINI_VIDEO_ANCESTOR = "data-pistachio-mini-video-ancestor";
  const MINI_VIDEO_STYLE_ID = "pistachio-mini-video-style";

  function reportSidebarVideoHover(hovered: boolean): void {
    const next = sidebarVideoEnabled && hovered;
    if (sidebarVideoHovered === next) return;
    sidebarVideoHovered = next;
    ipcRenderer.send(MEDIA_PREVIEW_HOVER_REPORT_CHANNEL, next);
  }

  function mediaFromEvent(event: Event): HTMLMediaElement | null {
    for (const target of event.composedPath()) {
      if (target instanceof HTMLMediaElement) return target;
    }
    return null;
  }

  function allMedia(): HTMLMediaElement[] {
    const found = new Set(document.querySelectorAll<HTMLMediaElement>("audio,video"));
    for (const media of engagedMedia) {
      if (media.isConnected) found.add(media);
      else engagedMedia.delete(media);
    }
    return [...found];
  }

  /**
   * The one element the tab reports. Playing beats paused, and among playing
   * elements one with its sound on beats a muted one: a call page plays its
   * remote audio beside muted camera tiles, a podcast page beside a looping
   * muted hero video. Every playing element fires `timeupdate` several times a
   * second, so without that rank the recency tie-break hands the pick back and
   * forth between them — and the sidebar card, which shows the audio but not a
   * muted video, would blink in and out every few seconds.
   *
   * The ranks are compared in order, not summed: `activity` is a counter that
   * only grows, and over a long call it would outweigh any fixed bonus.
   */
  function mediaRank(media: HTMLMediaElement): number[] {
    const rect = media.getBoundingClientRect();
    const visible = rect.width > 0 && rect.height > 0;
    const playing = !media.paused && !media.ended;
    return [
      playing && !media.muted && media.volume > 0 ? 1 : 0,
      playing ? 1 : 0,
      document.pictureInPictureElement === media ? 1 : 0,
      activity.get(media) ?? 0,
      visible ? Math.min(rect.width * rect.height, 100_000) : 0,
    ];
  }

  function outranks(rank: readonly number[], other: readonly number[]): boolean {
    for (let index = 0; index < rank.length; index += 1) {
      if (rank[index] !== other[index]) return rank[index]! > other[index]!;
    }
    return false;
  }

  function primaryMedia(): HTMLMediaElement | null {
    const candidates = allMedia().filter((media) => engagedMedia.has(media) || !media.paused || media.currentTime > 0);
    let selected: HTMLMediaElement | null = null;
    let selectedRank: number[] = [];
    for (const media of candidates) {
      const rank = mediaRank(media);
      if (selected === null || outranks(rank, selectedRank)) {
        selected = media;
        selectedRank = rank;
      }
    }
    return selected;
  }

  /**
   * Turn the page's own selected video into the sidebar picture. The exact
   * element stays in its document and keeps its MediaSession, buffered data,
   * captions, and controls; only a temporary isolated stylesheet presents it
   * as the whole WebContentsView. Removing the attributes restores the page
   * without cloning or replacing the media node.
   */
  function presentSidebarVideo(media: HTMLMediaElement | null): void {
    const next = sidebarVideoEnabled && media instanceof HTMLVideoElement ? media : null;
    const band = next === null ? null : sidebarVideoBand;
    if (next === sidebarVideoTarget && band === sidebarVideoPresentedBand && next?.isConnected === true) return;
    // Nothing presented and nothing to present — the ordinary case on every
    // page, reached once a second per playing video and on every mutation.
    // The root attribute is the sweep's own trace, so testing it keeps this a
    // fast path without giving up the cleanup: if presentation was somehow
    // left standing, the teardown below still runs and takes it down.
    const presented = document.documentElement?.hasAttribute(MINI_VIDEO_ROOT) === true;
    if (next === null && sidebarVideoTarget === null && !presented) return;

    sidebarVideoTarget?.removeAttribute(MINI_VIDEO_TARGET);
    for (const ancestor of document.querySelectorAll(`[${MINI_VIDEO_ANCESTOR}]`)) {
      ancestor.removeAttribute(MINI_VIDEO_ANCESTOR);
    }
    document.documentElement?.removeAttribute(MINI_VIDEO_ROOT);
    document.getElementById(MINI_VIDEO_STYLE_ID)?.remove();
    sidebarVideoTarget = null;
    sidebarVideoPresentedBand = null;

    if (next === null || band === null || document.documentElement === null) return;
    const style = document.createElement("style");
    style.id = MINI_VIDEO_STYLE_ID;
    style.textContent = `
    html[${MINI_VIDEO_ROOT}], html[${MINI_VIDEO_ROOT}] body {
      margin: 0 !important;
      overflow: hidden !important;
      background: #000 !important;
    }
    html[${MINI_VIDEO_ROOT}] body * { visibility: hidden !important; }
    html[${MINI_VIDEO_ROOT}] [${MINI_VIDEO_ANCESTOR}],
    html[${MINI_VIDEO_ROOT}] video[${MINI_VIDEO_TARGET}] {
      visibility: visible !important;
    }
    /* Any of these on an ancestor makes it the containing block of the
       video's position: fixed, pinning the picture to that box instead of
       the viewport. YouTube's miniplayer sets will-change: transform. */
    html[${MINI_VIDEO_ROOT}] [${MINI_VIDEO_ANCESTOR}] {
      overflow: visible !important;
      clip: auto !important;
      clip-path: none !important;
      contain: none !important;
      container-type: normal !important;
      content-visibility: visible !important;
      filter: none !important;
      backdrop-filter: none !important;
      mask: none !important;
      opacity: 1 !important;
      transform: none !important;
      translate: none !important;
      rotate: none !important;
      scale: none !important;
      perspective: none !important;
      will-change: auto !important;
    }
    html[${MINI_VIDEO_ROOT}] video[${MINI_VIDEO_TARGET}] {
      position: fixed !important;
      inset: 0 auto auto 0 !important;
      z-index: 2147483647 !important;
      display: block !important;
      width: 100vw !important;
      min-width: 0 !important;
      max-width: none !important;
      height: ${(band * 100).toFixed(4)}vw !important;
      min-height: 0 !important;
      max-height: none !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      border-radius: 0 !important;
      background: #000 !important;
      object-fit: contain !important;
      opacity: 1 !important;
      transform: none !important;
    }
  `;
    document.documentElement.append(style);
    document.documentElement.setAttribute(MINI_VIDEO_ROOT, "");
    next.setAttribute(MINI_VIDEO_TARGET, "");
    for (let ancestor = next.parentElement; ancestor !== null; ancestor = ancestor.parentElement) {
      ancestor.setAttribute(MINI_VIDEO_ANCESTOR, "");
    }
    sidebarVideoTarget = next;
    sidebarVideoPresentedBand = band;
  }

  function enabledControl(selector: string): HTMLElement | null {
    const control = document.querySelector<HTMLElement>(selector);
    if (control === null || control.getAttribute("aria-disabled") === "true") return null;
    if (control instanceof HTMLButtonElement && control.disabled) return null;
    return control;
  }

  /**
   * Whether previous/next controls are enabled, rescanned at most every couple
   * of seconds: `timeupdate` alone would otherwise walk the whole document
   * with ten substring selectors four times a second. A mutation that touches
   * media drops the cache (see `observeMediaTree`).
   */
  function trackControls(): { canPrevious: boolean; canNext: boolean } {
    const now = performance.now();
    if (controlsCache === null || now - controlsCache.at >= CONTROLS_CACHE_MS) {
      controlsCache = {
        at: now,
        canPrevious: enabledControl(PREVIOUS_SELECTOR) !== null,
        canNext: enabledControl(NEXT_SELECTOR) !== null,
      };
    }
    return controlsCache;
  }

  function absoluteUrl(raw: string | undefined): string | null {
    if (raw === undefined || raw === "") return null;
    try {
      return new URL(raw, document.baseURI).href;
    } catch {
      return null;
    }
  }

  function reportFor(media: HTMLMediaElement): TabMediaReport {
    const metadata = navigator.mediaSession?.metadata ?? null;
    const artwork = metadata?.artwork === undefined ? [] : [...metadata.artwork];
    const duration = Number.isFinite(media.duration) && media.duration >= 0 ? media.duration : null;
    const video = media instanceof HTMLVideoElement;
    const canPictureInPicture = video && document.pictureInPictureEnabled && !media.disablePictureInPicture;
    const controls = trackControls();
    return {
      title: metadata?.title?.trim() || document.title.trim() || "Media",
      artist: metadata?.artist?.trim() ?? "",
      album: metadata?.album?.trim() ?? "",
      artworkUrl: absoluteUrl(artwork.at(-1)?.src),
      kind: duration === null ? "live" : video ? "video" : "audio",
      hasVideo: video,
      playing: !media.paused && !media.ended,
      elementMuted: media.muted || media.volume === 0,
      volume: Number.isFinite(media.volume) ? Math.min(1, Math.max(0, media.volume)) : 1,
      position: Number.isFinite(media.currentTime) ? Math.max(0, media.currentTime) : 0,
      duration,
      playbackRate: Number.isFinite(media.playbackRate) && media.playbackRate > 0 ? media.playbackRate : 1,
      seekable: duration !== null && (media.seekable.length > 0 || media.readyState >= HTMLMediaElement.HAVE_METADATA),
      canPrevious: controls.canPrevious,
      canNext: controls.canNext,
      canPictureInPicture,
      canSetRate: duration !== null && media.srcObject === null,
      presenting: document.pictureInPictureElement === media || document.fullscreenElement === media || document.fullscreenElement?.contains(media) === true,
      stream: media.srcObject instanceof MediaStream,
    };
  }

  function syncPoll(media: HTMLMediaElement | null): void {
    const shouldPoll = media !== null && !media.paused && !media.ended;
    if (shouldPoll && pollTimer === null) {
      pollTimer = window.setInterval(() => scheduleMediaReport(true), 1_000);
    } else if (!shouldPoll && pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  /** Every field of a report except `position`, which main projects from its own clock. */
  function reportKey(report: TabMediaReport): string {
    const rest: Partial<TabMediaReport> = { ...report };
    delete rest.position;
    return JSON.stringify(rest);
  }

  const sendMediaReport = probeTimed("mediaReport", (): void => {
    reportTimer = null;
    const now = performance.now();
    lastReportAt = now;
    const media = primaryMedia();
    presentSidebarVideo(media);
    syncPoll(media);
    if (media === null) {
      // Main already knows there is nothing here; the common page never plays.
      if (lastSent === null) return;
      lastSent = null;
      ipcRenderer.send(MEDIA_REPORT_CHANNEL, null);
      return;
    }
    const report = reportFor(media);
    const key = reportKey(report);
    if (lastSent !== null && lastSent !== undefined && lastSent.key === key) {
      // Nothing but the clock moved. Paused, a moved clock is a seek and must
      // go out; playing, main projects the position from the last report and
      // the 1 s poll corrects any drift, so the 250 ms `timeupdate` cadence
      // adds nothing.
      if (lastSent.position === report.position) return;
      if (report.playing && now - lastSent.at < POSITION_ONLY_RESEND_MS) return;
    }
    lastSent = { key, position: report.position, at: now };
    ipcRenderer.send(MEDIA_REPORT_CHANNEL, report);
  });

  function scheduleMediaReport(immediate = false): void {
    if (reportTimer !== null) window.clearTimeout(reportTimer);
    const sinceLast = performance.now() - lastReportAt;
    const delay = immediate ? 0 : Math.max(0, 250 - sinceLast);
    reportTimer = window.setTimeout(sendMediaReport, delay);
  }

  const mediaEvents = [
    "play",
    "playing",
    "pause",
    "ended",
    "timeupdate",
    "durationchange",
    "loadedmetadata",
    "volumechange",
    "emptied",
    "ratechange",
    "enterpictureinpicture",
    "leavepictureinpicture",
    "fullscreenchange",
  ] as const;

  for (const name of mediaEvents) {
    window.addEventListener(
      name,
      (event) => {
        const media = mediaFromEvent(event);
        if (media !== null) {
          if (name === "play" || name === "playing" || name === "timeupdate") engagedMedia.add(media);
          activity.set(media, ++activityClock);
        }
        scheduleMediaReport(name !== "timeupdate");
      },
      true,
    );
  }

  function isOrContainsMedia(node: Node): boolean {
    return (
      node instanceof HTMLMediaElement ||
      (node instanceof Element && node.querySelector("audio,video") !== null)
    );
  }

  function touchesMedia(records: MutationRecord[]): boolean {
    for (const record of records) {
      for (const node of record.addedNodes) if (isOrContainsMedia(node)) return true;
      for (const node of record.removedNodes) if (isOrContainsMedia(node)) return true;
    }
    return false;
  }

  function observeMediaTree(): void {
    // Every page mutates constantly; only a mutation that adds or removes media
    // can change the answer on a page without any. Once media is engaged or
    // reported, any mutation may have moved its controls or the element itself,
    // so the controls cache is dropped and a report scheduled — the cache only
    // ever spares the `timeupdate` reports between mutations. Paused media has
    // no poll, so a control appearing or being enabled is caught here or not
    // at all: the enablement attributes are observed alongside the tree.
    new MutationObserver(probeTimed("mediaObserver", (records: MutationRecord[]) => {
      const mediaKnown = engagedMedia.size > 0 || (lastSent !== null && lastSent !== undefined);
      if (!mediaKnown && !touchesMedia(records)) return;
      controlsCache = null;
      scheduleMediaReport();
    })).observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["disabled", "aria-disabled"],
    });
    scheduleMediaReport(true);
  }

  if (probeSkip("media")) {
    // Measurement only.
  } else if (document.documentElement === null) {
    window.addEventListener("DOMContentLoaded", observeMediaTree, { once: true });
  } else {
    observeMediaTree();
  }

  async function runMediaCommand(control: MediaControl): Promise<void> {
    const media = primaryMedia();
    if (media === null) return;
    if (control.type === "playPause") {
      if (media.paused || media.ended) await media.play();
      else media.pause();
    } else if (control.type === "pause") {
      media.pause();
    } else if (control.type === "seek" && Number.isFinite(control.position)) {
      const upper = Number.isFinite(media.duration) ? media.duration : control.position;
      media.currentTime = Math.min(upper, Math.max(0, control.position));
    } else if (control.type === "previous") {
      enabledControl(PREVIOUS_SELECTOR)?.click();
    } else if (control.type === "next") {
      enabledControl(NEXT_SELECTOR)?.click();
    } else if (control.type === "setRate" && Number.isFinite(control.rate)) {
      const rate = Math.min(MAX_PLAYBACK_RATE, Math.max(MIN_PLAYBACK_RATE, control.rate));
      rateChosenOnCard.add(media);
      // Both, so a site that resets to the default on the next track keeps the choice.
      media.defaultPlaybackRate = rate;
      media.playbackRate = rate;
    } else if (control.type === "setVolume" && Number.isFinite(control.volume)) {
      // Its own volume, whatever the system's or another page's; turned up, it is heard again if it was muted.
      const volume = Math.min(1, Math.max(0, control.volume));
      const restore = control.restore;
      if (volume === 0 && restore !== undefined && Number.isFinite(restore) && restore > 0) {
        // All the way down: muted, as its own mute would be, at the level Unmute brings back.
        media.volume = Math.min(1, restore);
        media.muted = true;
      } else {
        media.volume = volume;
        if (volume > 0 && media.muted) media.muted = false;
      }
    } else if (control.type === "mute") {
      media.muted = !media.muted;
    } else if (control.type === "dismiss") {
      media.pause();
    }
    scheduleMediaReport(true);
  }

  ipcRenderer.on(MEDIA_COMMAND_CHANNEL, (_event, control: MediaControl) => {
    void runMediaCommand(control).catch(() => scheduleMediaReport(true));
  });

  ipcRenderer.on(MEDIA_PRESENTATION_CHANNEL, (_event, presentation: unknown) => {
    const aspect =
      typeof presentation === "object" && presentation !== null
        ? (presentation as Partial<MediaPresentation>).aspect
        : undefined;
    sidebarVideoBand =
      typeof aspect === "number" && Number.isFinite(aspect) && aspect > 0 && aspect <= 100 ? aspect : null;
    sidebarVideoEnabled = sidebarVideoBand !== null;
    if (!sidebarVideoEnabled) reportSidebarVideoHover(false);
    syncSidebarVideoHoverListeners();
    presentSidebarVideo(primaryMedia());
    scheduleMediaReport(true);
  });

  // How loud this page's media is, for the desk's rail (docs/desk.md, "Now
  // playing"): measured only while main asks, from a capture of the primary
  // element. A capture leaves the element playing to the speakers as it was
  // (an element source would take its sound over); a protected or
  // cross-origin stream cannot be captured, and its level is unknown (null).
  const MEDIA_METER_CHANNEL = "pistachio:media-meter";
  const MEDIA_LEVEL_REPORT_CHANNEL = "pistachio:media-level-report";
  const METER_INTERVAL_MS = 50;

  interface MediaMeter {
    media: HTMLMediaElement;
    stream: MediaStream;
    source: MediaStreamAudioSourceNode;
    analyser: AnalyserNode;
    samples: Float32Array<ArrayBuffer>;
  }

  let meterContext: AudioContext | null = null;
  let meter: MediaMeter | null = null;
  let meterTimer = 0;
  /** What was last sent; undefined before anything has been. */
  let meterSent: number | null | undefined;

  function closeMeter(): void {
    if (meter === null) return;
    meter.source.disconnect();
    for (const track of meter.stream.getTracks()) track.stop();
    meter = null;
  }

  function openMeter(media: HTMLMediaElement): MediaMeter | null {
    try {
      const capture = (media as HTMLMediaElement & { captureStream?: () => MediaStream }).captureStream;
      if (capture === undefined) return null;
      const stream = capture.call(media);
      if (stream.getAudioTracks().length === 0) {
        for (const track of stream.getTracks()) track.stop();
        return null;
      }
      meterContext ??= new AudioContext();
      if (meterContext.state === "suspended") void meterContext.resume().catch(() => undefined);
      const source = meterContext.createMediaStreamSource(stream);
      const analyser = meterContext.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      return { media, stream, source, analyser, samples: new Float32Array(analyser.fftSize) };
    } catch {
      return null;
    }
  }

  function sampleMeter(): void {
    const media = primaryMedia();
    if (meter !== null && meter.media !== media) closeMeter();
    const sounding = media !== null && !media.paused && !media.ended && !media.muted && media.volume > 0;
    if (meter === null && sounding) meter = openMeter(media);
    let level: number | null = 0;
    if (sounding) {
      if (meter === null) level = null;
      else {
        meter.analyser.getFloatTimeDomainData(meter.samples);
        let sum = 0;
        for (const sample of meter.samples) sum += sample * sample;
        // Loudness as it is heard, roughly: the root of the RMS lifts the quiet passages.
        level = Math.min(1, Math.sqrt(Math.sqrt(sum / meter.samples.length)) * 1.6);
      }
    }
    // Rounded, and only when it moves: main relays every one to the rail.
    const rounded = level === null ? null : Math.round(level * 40) / 40;
    if (rounded === meterSent) return;
    meterSent = rounded;
    ipcRenderer.send(MEDIA_LEVEL_REPORT_CHANNEL, rounded);
  }

  ipcRenderer.on(MEDIA_METER_CHANNEL, (_event, on: unknown) => {
    window.clearInterval(meterTimer);
    meterTimer = 0;
    if (on === true) {
      meterSent = undefined;
      meterTimer = window.setInterval(sampleMeter, METER_INTERVAL_MS);
      return;
    }
    closeMeter();
    if (meterContext?.state === "running") void meterContext.suspend().catch(() => undefined);
  });

  // The sidebar video is a native WebContentsView above the shell, so its
  // pointer never reaches the React card underneath. Relay only its boundary
  // state; main validates that this sender owns the current media preview.
  // The capture-phase listeners exist only for that card, so they are on the
  // window only while this page is presented in it.
  const onSidebarVideoPointerOver = (): void => reportSidebarVideoHover(true);
  const onSidebarVideoPointerOut = (event: PointerEvent): void => {
    if (event.relatedTarget === null) reportSidebarVideoHover(false);
  };
  let sidebarVideoHoverListening = false;

  function syncSidebarVideoHoverListeners(): void {
    if (sidebarVideoHoverListening === sidebarVideoEnabled) return;
    sidebarVideoHoverListening = sidebarVideoEnabled;
    if (sidebarVideoEnabled) {
      window.addEventListener("pointerover", onSidebarVideoPointerOver, true);
      window.addEventListener("pointerout", onSidebarVideoPointerOut, true);
    } else {
      window.removeEventListener("pointerover", onSidebarVideoPointerOver, true);
      window.removeEventListener("pointerout", onSidebarVideoPointerOut, true);
    }
  }

  window.addEventListener(
    "click",
    (event) => {
      const start = pressed;
      pressed = null;
      const cleanModifiers = !event.ctrlKey && !event.metaKey && !event.shiftKey;
      // A modifier click the anchor path below cannot claim — a button that
      // navigates from script — still declares its intent, so main can Glance
      // the window.open that follows instead of spawning a tab. Only real
      // input qualifies: a synthetic click must not let the page dress its own
      // popups up as Glances.
      const declareIntent = () => {
        if (event.isTrusted && event.altKey && event.button === 0 && cleanModifiers)
          ipcRenderer.send(GLANCE_INTENT_CHANNEL, { source: intentSource(event) } satisfies GlanceIntentRequest);
      };
      if (start === null) {
        declareIntent();
        return;
      }
      if (
        event.button !== 0 ||
        !cleanModifiers ||
        Math.abs(event.clientX - start.x) > DRAG_TOLERANCE ||
        Math.abs(event.clientY - start.y) > DRAG_TOLERANCE
      ) {
        return;
      }
      const link = linkInPath(event);
      if (link === null || link !== start.link) {
        declareIntent();
        return;
      }
      const url = glanceUrl(link);
      if (url === null) {
        // javascript: and other unglanceable hrefs often window.open instead.
        declareIntent();
        return;
      }
      // From a kept page, a link that would open a tab — or leave for another
      // site — Glances instead, so the kept page never navigates away.
      const automatic = !event.altKey && automaticGlance && (opensNewTab(link) || leavesSite(url));
      if (!event.altKey && !automatic) return;
      // Identity links must retain Chromium's real child-window relationship.
      // Replacing sign-in or sign-out with an unrelated Glance breaks the session
      // handoff and leaves the already-open relying-party document stale.
      if (isAuthenticationNavigation(url)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const request: GlanceOpenRequest = {
        url,
        source: sourceBounds(event, link),
        automatic,
      };
      ipcRenderer.send(GLANCE_OPEN_CHANNEL, request);
    },
    true,
  );

  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      ipcRenderer.send(GLANCE_DISMISS_CHANNEL, document.activeElement !== null && document.activeElement !== document.body);
    },
    true,
  );

  // Coalesce page interaction; no screenshot, DOM clone, or remote page execution.
  let resumeTimer: ReturnType<typeof setTimeout> | undefined;
  const reportResume = (): void => {
    if (resumeTimer !== undefined) clearTimeout(resumeTimer);
    resumeTimer = undefined;
    if (window.top === window && /^https?:$/u.test(location.protocol))
      ipcRenderer.send("pistachio:page-resume", capturePageResume());
  };
  const queueResume = (): void => {
    if (resumeTimer === undefined) resumeTimer = setTimeout(reportResume, 600);
  };
  window.addEventListener("scroll", queueResume, { passive: true });
  window.addEventListener("input", queueResume, { passive: true });
  window.addEventListener("pagehide", reportResume);
  window.addEventListener("DOMContentLoaded", queueResume, { once: true });
  ipcRenderer.on("pistachio:restore-page-resume", (_event, value: unknown) => {
    const state = sanitizePageResume(value, location.href);
    if (state) requestAnimationFrame(() => restorePageResume(state));
  });

  // ── Screen sharing ─────────────────────────────────────────────────────────
  // Only the page's own world sees a getDisplayMedia() capture begin and end
  // (@pistachio/shell-contracts/screen-share), so the watcher runs there, ahead
  // of the page's scripts. It reports through a function it alone holds, and
  // hands back the stop the chrome's "Stop sharing" runs.
  let stopScreenShares: (() => void) | null = null;
  try {
    const stop: unknown = contextBridge.executeInMainWorld({
      func: watchScreenShares,
      args: [(state: TabScreenShareReport | null) => ipcRenderer.send(SCREEN_SHARE_REPORT_CHANNEL, state)],
    });
    if (typeof stop === "function") stopScreenShares = stop as () => void;
  } catch {
    // A page the watcher could not reach has no share the chrome can show or stop.
  }
  ipcRenderer.on(SCREEN_SHARE_STOP_CHANNEL, () => stopScreenShares?.());

  // ── Read aloud: following the text ─────────────────────────────────────────
  // Main sends the clip's text, how far its voice has been measured, and where
  // the player is (@pistachio/shell-contracts/read-aloud). This lights the word
  // being spoken and its paragraph through the CSS Custom Highlight API — no
  // node is added or changed, so the page's own scripts and styles are left
  // alone — and keeps the word in view unless the person has just scrolled.

  const FOLLOW_WORD_HIGHLIGHT = "pistachio-read-aloud-word";
  const FOLLOW_PARAGRAPH_HIGHLIGHT = "pistachio-read-aloud-paragraph";
  /** How often the lit word is recomputed while the clip plays. */
  const FOLLOW_TICK_MS = 80;
  /** After the person scrolls, the page is theirs for this long. */
  const FOLLOW_SCROLL_GRACE_MS = 4_000;
  /** Scrolls to the lit word are at least this far apart. */
  const FOLLOW_SCROLL_GAP_MS = 800;
  /** Below this share of matched words, the page is read again later — it may still be rendering. */
  const FOLLOW_REMATCH_BELOW = 0.5;
  const FOLLOW_REMATCH_EVERY_MS = 2_000;
  const FOLLOW_REMATCH_ATTEMPTS = 6;
  /** More tokens than this and the rest of the page is left unlit. */
  const FOLLOW_MAX_PAGE_TOKENS = 250_000;

  const FOLLOW_SKIPPED_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "HEAD", "TEXTAREA", "SELECT", "OPTION", "IFRAME", "OBJECT", "CANVAS",
  ]);
  const FOLLOW_BLOCK_TAGS = new Set([
    "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "BODY", "CAPTION", "DD", "DETAILS", "DIALOG", "DIV", "DL", "DT", "FIELDSET",
    "FIGCAPTION", "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "HGROUP", "HR", "LI", "MAIN",
    "NAV", "OL", "P", "PRE", "SECTION", "SUMMARY", "TABLE", "TBODY", "TD", "TFOOT", "TH", "THEAD", "TR", "UL",
  ]);

  interface FollowPage {
    /** Text nodes in order, with their spans in the joined text. */
    nodes: Array<{ node: Text; start: number; end: number }>;
    /** Whitespace-separated runs of the joined text. */
    tokens: Array<{ start: number; end: number }>;
    /** What the clip's words were matched against, as text. */
    tokenText: string[];
  }

  interface FollowState {
    script: ReadAloudFollowScript;
    sync: ReadAloudFollowSync | null;
    words: SpeechWord[];
    timeline: TimedWord[];
    page: FollowPage | null;
    /** Clip word → page token, or -1. */
    matched: Int32Array | null;
    /** Share of words with a token; low means the page may not have rendered yet. */
    quality: number;
    matchedAt: number;
    attempts: number;
    litWord: number;
    litParagraph: number;
    scrolledAt: number;
  }

  let follow: FollowState | null = null;
  let followTimer: number | null = null;
  let followUserScrolledAt = 0;
  let followSheet: CSSStyleSheet | null = null;

  function followSupported(): boolean {
    return typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight === "function";
  }

  /** The highlight styles, adopted once; readable on a light or a dark page. */
  function ensureFollowSheet(): void {
    if (followSheet !== null) return;
    followSheet = new CSSStyleSheet();
    followSheet.replaceSync(`
    ::highlight(${FOLLOW_PARAGRAPH_HIGHLIGHT}) { background-color: rgba(255, 196, 0, 0.16); }
    ::highlight(${FOLLOW_WORD_HIGHLIGHT}) { background-color: rgba(255, 190, 40, 0.9); color: #17201b; }
  `);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, followSheet];
  }

  /** Whether a block boundary (or a line break) separates two text nodes. */
  function followBoundaryBetween(previous: Text, next: Text): boolean {
    const seen = new Set<Node>();
    for (let node: Node | null = previous.parentNode; node !== null; node = node.parentNode) seen.add(node);
    let common: Node | null = null;
    for (let node: Node | null = next.parentNode; node !== null; node = node.parentNode) {
      if (seen.has(node)) {
        common = node;
        break;
      }
      if (node instanceof Element && FOLLOW_BLOCK_TAGS.has(node.tagName)) return true;
    }
    for (let node: Node | null = previous.parentNode; node !== null && node !== common; node = node.parentNode) {
      if (node instanceof Element && FOLLOW_BLOCK_TAGS.has(node.tagName)) return true;
    }
    return false;
  }

  /** The page's visible text, tokenized, with each token traceable back to its nodes. */
  function collectFollowPage(): FollowPage {
    const nodes: FollowPage["nodes"] = [];
    const parts: string[] = [];
    let length = 0;
    let previous: Text | null = null;
    let lineBreak = false;
    const walker = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node instanceof Element) {
          if (FOLLOW_SKIPPED_TAGS.has(node.tagName) || node.hasAttribute("hidden") || node.getAttribute("aria-hidden") === "true") {
            return NodeFilter.FILTER_REJECT;
          }
          return node.tagName === "BR" ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node instanceof Element) {
        lineBreak = true;
        continue;
      }
      if (!(node instanceof Text)) continue;
      const text = node.data;
      if (text === "") continue;
      if (previous !== null && (lineBreak || followBoundaryBetween(previous, node))) {
        parts.push("\n");
        length += 1;
      }
      lineBreak = false;
      nodes.push({ node, start: length, end: length + text.length });
      parts.push(text);
      length += text.length;
      previous = node;
    }
    const joined = parts.join("");
    const tokens: FollowPage["tokens"] = [];
    const tokenText: string[] = [];
    const pattern = /\S+/gu;
    for (let match = pattern.exec(joined); match !== null && tokens.length < FOLLOW_MAX_PAGE_TOKENS; match = pattern.exec(joined)) {
      tokens.push({ start: match.index, end: match.index + match[0].length });
      tokenText.push(match[0]);
    }
    return { nodes, tokens, tokenText };
  }

  /** The text node holding joined-text offset `offset`, by binary search. */
  function followNodeAt(page: FollowPage, offset: number): { node: Text; start: number; end: number } | null {
    let low = 0;
    let high = page.nodes.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      const entry = page.nodes[middle]!;
      if (offset < entry.start) high = middle - 1;
      else if (offset >= entry.end) low = middle + 1;
      else return entry;
    }
    return null;
  }

  /** A DOM range over page tokens `from` through `to` (inclusive), or null if their nodes are gone. */
  function followRange(page: FollowPage, from: number, to: number): Range | null {
    const first = page.tokens[from];
    const last = page.tokens[to];
    if (first === undefined || last === undefined) return null;
    const startNode = followNodeAt(page, first.start);
    const endNode = followNodeAt(page, last.end - 1);
    if (startNode === null || endNode === null || !startNode.node.isConnected || !endNode.node.isConnected) return null;
    const range = document.createRange();
    try {
      range.setStart(startNode.node, Math.min(startNode.node.length, first.start - startNode.start));
      range.setEnd(endNode.node, Math.min(endNode.node.length, last.end - endNode.start));
    } catch {
      return null;
    }
    return range;
  }

  /** Match the clip's words against the page as it is now. */
  function matchFollowPage(state: FollowState): void {
    const page = collectFollowPage();
    const clipWords = state.words.map((word) => state.script.text.slice(word.start, word.end));
    const matched = matchSpeechWords(clipWords, state.words.map((word) => word.paragraph), page.tokenText);
    let hits = 0;
    for (const index of matched) if (index !== -1) hits += 1;
    state.page = page;
    state.matched = matched;
    state.quality = clipWords.length === 0 ? 1 : hits / clipWords.length;
    state.matchedAt = Date.now();
    state.attempts += 1;
    state.litWord = -2;
    state.litParagraph = -2;
  }

  function setFollowHighlight(name: string, range: Range | null): void {
    if (!followSupported()) return;
    if (range === null) CSS.highlights.delete(name);
    else CSS.highlights.set(name, new Highlight(range));
  }

  function clearFollowHighlights(): void {
    setFollowHighlight(FOLLOW_WORD_HIGHLIGHT, null);
    setFollowHighlight(FOLLOW_PARAGRAPH_HIGHLIGHT, null);
  }

  /** The page tokens of a clip paragraph's first and last matched words. */
  function followParagraphSpan(state: FollowState, paragraph: number): { from: number; to: number } | null {
    const matched = state.matched;
    if (matched === null) return null;
    let from = -1;
    let to = -1;
    state.words.forEach((word, index) => {
      if (word.paragraph !== paragraph || matched[index] === -1) return;
      if (from === -1) from = matched[index]!;
      to = matched[index]!;
    });
    return from === -1 ? null : { from, to };
  }

  /** Bring the lit word into view, unless the person is scrolling on their own. */
  function scrollFollowIntoView(state: FollowState, range: Range): void {
    const now = Date.now();
    if (now - followUserScrolledAt < FOLLOW_SCROLL_GRACE_MS || now - state.scrolledAt < FOLLOW_SCROLL_GAP_MS) return;
    const rect = range.getBoundingClientRect();
    if (rect.height === 0 && rect.width === 0) return;
    const margin = Math.min(80, window.innerHeight / 5);
    if (rect.top >= margin && rect.bottom <= window.innerHeight - margin) return;
    state.scrolledAt = now;
    window.scrollBy({ top: rect.top - window.innerHeight * 0.4, behavior: "smooth" });
  }

  function renderFollow(): void {
    const state = follow;
    if (state === null || !followSupported()) return;
    if (document.visibilityState !== "visible") return;
    const now = Date.now();
    if (
      state.page === null ||
      (state.quality < FOLLOW_REMATCH_BELOW &&
        state.attempts < FOLLOW_REMATCH_ATTEMPTS &&
        now - state.matchedAt > FOLLOW_REMATCH_EVERY_MS)
    ) {
      matchFollowPage(state);
    }
    const { sync, page, matched } = state;
    if (sync === null || page === null || matched === null) return;
    const seconds = sync.position + (sync.playing ? ((now - sync.updatedAt) / 1_000) * sync.playbackRate : 0);
    const index = timedWordAt(state.timeline, seconds);
    if (index === -1) {
      if (state.litWord !== -1) clearFollowHighlights();
      state.litWord = -1;
      state.litParagraph = -1;
      return;
    }
    const word = state.timeline[index]!;
    if (word.paragraph !== state.litParagraph) {
      const span = followParagraphSpan(state, word.paragraph);
      setFollowHighlight(FOLLOW_PARAGRAPH_HIGHLIGHT, span === null ? null : followRange(page, span.from, span.to));
      state.litParagraph = word.paragraph;
    }
    if (index === state.litWord) return;
    state.litWord = index;
    // The timeline is a prefix of `words` (pieces tile the text from its start), so indexes agree.
    const token = matched[index] ?? -1;
    const range = token === -1 ? null : followRange(page, token, token);
    setFollowHighlight(FOLLOW_WORD_HIGHLIGHT, range);
    if (range !== null) scrollFollowIntoView(state, range);
  }

  function syncFollowLoop(): void {
    const running = follow !== null && follow.sync?.playing === true && document.visibilityState === "visible";
    if (running && followTimer === null) followTimer = window.setInterval(renderFollow, FOLLOW_TICK_MS);
    if (!running && followTimer !== null) {
      window.clearInterval(followTimer);
      followTimer = null;
    }
    renderFollow();
  }

  function noteUserScroll(): void {
    followUserScrolledAt = Date.now();
  }

  function startFollowListeners(): void {
    window.addEventListener("wheel", noteUserScroll, { passive: true });
    window.addEventListener("touchmove", noteUserScroll, { passive: true });
    window.addEventListener("keydown", noteUserScroll, { passive: true });
    document.addEventListener("visibilitychange", syncFollowLoop);
  }

  function stopFollow(): void {
    window.removeEventListener("wheel", noteUserScroll);
    window.removeEventListener("touchmove", noteUserScroll);
    window.removeEventListener("keydown", noteUserScroll);
    document.removeEventListener("visibilitychange", syncFollowLoop);
    follow = null;
    clearFollowHighlights();
    syncFollowLoop();
  }

  function isFollowSync(value: unknown): value is ReadAloudFollowSync {
    if (typeof value !== "object" || value === null) return false;
    const sync = value as Record<string, unknown>;
    return (
      typeof sync["position"] === "number" &&
      typeof sync["playing"] === "boolean" &&
      typeof sync["playbackRate"] === "number" &&
      typeof sync["updatedAt"] === "number"
    );
  }

  function isFollowScript(value: unknown): value is ReadAloudFollowScript {
    if (typeof value !== "object" || value === null) return false;
    const script = value as Record<string, unknown>;
    return (
      typeof script["clipId"] === "string" &&
      typeof script["text"] === "string" &&
      Array.isArray(script["pieces"]) &&
      typeof script["done"] === "boolean"
    );
  }

  ipcRenderer.on(READ_ALOUD_FOLLOW_CHANNEL, (_event, message: ReadAloudFollowMessage) => {
    if (typeof message !== "object" || message === null) return;
    if (message.type === "stop") {
      stopFollow();
      return;
    }
    if (message.type === "script") {
      if (!isFollowScript(message.script)) return;
      const { script } = message;
      const sync = isFollowSync(message.sync) ? message.sync : follow?.sync ?? null;
      if (follow === null) startFollowListeners();
      ensureFollowSheet();
      const sameClip = follow !== null && follow.script.clipId === script.clipId && follow.script.text === script.text;
      follow = {
        script,
        sync,
        words: sameClip ? follow!.words : speechWords(script.text),
        timeline: wordTimeline(script.text, script.pieces),
        page: sameClip ? follow!.page : null,
        matched: sameClip ? follow!.matched : null,
        quality: sameClip ? follow!.quality : 0,
        matchedAt: sameClip ? follow!.matchedAt : 0,
        attempts: sameClip ? follow!.attempts : 0,
        litWord: -2,
        litParagraph: -2,
        scrolledAt: sameClip ? follow!.scrolledAt : 0,
      };
      syncFollowLoop();
      return;
    }
    if (message.type === "sync") {
      if (follow === null || follow.script.clipId !== message.clipId || !isFollowSync(message.sync)) return;
      follow.sync = message.sync;
      syncFollowLoop();
    }
  });
}
