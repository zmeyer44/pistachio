import { onlyScrolled, sanitizePageResume, type PageResumeState } from "@pistachio/shell-contracts/page-resume";
import { probeSection } from "./perf-probe";
import { perfFlag } from "./perf-flags";
import { randomUUID } from "node:crypto";
import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import {
  BrowserWindow,
  Menu,
  MenuItem,
  WebContentsView,
  app,
  clipboard,
  desktopCapturer,
  dialog,
  nativeTheme,
  net,
  screen,
  session,
  shell,
  webContents as electronWebContents,
  type ContextMenuParams,
  type DisplayMediaRequestHandlerHandlerRequest,
  type DownloadItem,
  type BrowserWindowConstructorOptions,
  type Cookie,
  type Event as ElectronEvent,
  type HandlerDetails,
  type NativeImage,
  type Session,
  type Streams,
  type WebContents,
  type WebContentsDidStartNavigationEventParams,
  type WebPreferences,
} from "electron";
import type { PolicyEnforcer } from "@pistachio/policy";
import type { ThreadListItem } from "@pistachio/protocol";
import {
  clickPageScript,
  INSPECT_PAGE_SCRIPT,
  scrollScript,
  typePrepareScript,
  typeReadBackScript,
  type PageInspection,
} from "@pistachio/agent-runtime";
import type {
  BrowserLayout,
  ViewFollow,
  BrowserTabInfo,
  CommandPaletteSnapshot,
  ContentBounds,
  GlanceOpenRequest,
  MediaPreviewPlacement,
  ShellGlanceOpenRequest,
  GlanceState,
  PaneStill,
  ShellSnapshot,
  SplitMode,
  SplitSide,
  TabSwitcherPreview,
  TabSwitcherThumbnail,
  RecentlyClosedTabInfo,
} from "@pistachio/shell-contracts/ipc";
import { followedBox, IPC } from "@pistachio/shell-contracts/ipc";
import type { DragSample, ShellCommand } from "@pistachio/shell-contracts/chrome";
import {
  DESK_DRAWER_KEEP,
  DESK_DRAWER_TRIGGER,
  DESK_MINI_ZOOM,
  deskMaskKey,
  holdsDeskGrab,
  holdsDeskModifier,
  isDeskUndoKey,
  isDeskCycleKey,
  isDockCloseKey,
  MAX_DESK_STILL_WIDTH,
  MAX_DESK_WINDOWS,
  type DeskGrab,
  type DeskGrabModifier,
  type DeskHover,
  type DeskMask,
  type DeskMaskedPage,
  type DeskPageInput,
  type DeskState,
  type DeskZoomedPage,
} from "@pistachio/shell-contracts/desk";
import {
  AGENT_GLOW_SUPPRESS_CSS,
  agentGlowCss,
  agentRingDelayMs,
} from "@pistachio/shell-contracts/agent-glow";
import { writeFile } from "node:fs/promises";
import { READ_ALOUD_MAX_ARTICLE_CHARS, ReadAloudService, type ReadAloudClip, type ReadAloudSource } from "./read-aloud";
import type { ReadAloudFollowMessage, ReadAloudFollowSync } from "@pistachio/shell-contracts/read-aloud";
import { extractReaderArticle } from "./reader-extract";
import { SmartFindSession } from "@pistachio/smart-find";
import type { Experimental_EvaluationModel } from "ai";
import { smartFindPageFor } from "./smart-find";
import { focusEmulationAttached, setFocusEmulation } from "./forced-focus";
import { holdDebugger, releaseDebugger } from "./debugger-hold";
import { freshenStills, glanceMoves } from "./glance-scope";
import { PAGE_PICTURE_PATIENT_MS, pictureOf } from "./page-picture";
import { CrashReloads, crashKind, DragWatch, pageSite, readPageDragReport, type PageDrag, type PageHealthEvent } from "./page-health";
import { diedOfMemory, FREEZE_HIDDEN_MS, freezePage, readPressureLevel, tabsToSleep, thawPage, trimPage, TRIM_HIDDEN_MS, type RestingTab } from "./tab-rest";
import { MODIFIER_KEYS, type ModifierKeys } from "./os-keys";
import { APP_ICON_SCRIPT, APP_ICON_WORLD, pickAppIcon } from "./app-icon";
import { PAGE_CORNERS_WORLD, pageCorners, pageCornersScript } from "./page-corners";
import { ConnectionWarmer, followsLink, LearnedOrigins, mayPrerenderAddress, preconnectOrigin, PRERENDER_MEDIA_HOLD, PRERENDER_MEDIA_RELEASE, PRERENDER_MEDIA_WORLD, prerenderAllowedAt, RESOURCE_ORIGINS_WORLD, resourceOriginsScript, swapStack } from "./navigation-warmup";
import { isCrossSite } from "./shields/url-rules";
import { ReaderStore, type ReaderActions } from "./reader-store";
import { runInView } from "./run-scope";
import { readerSpeechText, readerUrl, type ReaderArticle } from "@pistachio/shell-contracts/reader";
import {
  buildPageContextMenu,
  contextMediaScript,
  pageFileName,
  type ContextMediaCommand,
  type PageContextMenuExtensionItem,
} from "./page-context-menu";
import { extensionIdOfUrl } from "@pistachio/shell-contracts/extensions";
import {
  canvasImageScript,
  imageInsertFromBytes,
  parseDataUrl,
  selectionInsert,
  type ChatInsertResult,
} from "./chat-attach";
import {
  authenticationRefreshPlan,
  cookieDomainMatchesHostname,
  shouldPreserveAuthenticationPopup,
} from "@pistachio/shell-contracts/auth-popup";
import {
  BROWSER_PERMISSIONS,
  GUARDED_BROWSER_ACTIONS,
  browserOrigin,
  isSecureBrowserUrl,
  normalizeTabPasskeySupport,
  type BrowserControlCommand,
  type BrowserControlsSnapshot,
  type BrowserDownload,
  type BrowserPermission,
  type BrowserPolicyEvent,
  type BrowserPolicyVerdict,
  type ActionDecision,
  type ExternalAppTarget,
  CLOSED_FIND,
  IDLE_SMART_FIND,
  type FindCommand,
  type FindMode,
  type FindState,
  type GuardedBrowserAction,
  type PermissionDecision,
  type PasskeyAccountOption,
  type TabPasskeySupport,
} from "@pistachio/shell-contracts/browser-controls";
import {
  normalizeTabMediaReport,
  type BrowserMediaInfo,
  type MediaControl,
  type MediaPresentation,
  type ReadAloudStatus,
  type TabMediaReport,
} from "@pistachio/shell-contracts/media";
import {
  normalizeScreenShareReport,
  type ScreenShareInfo,
  type TabScreenShareReport,
} from "@pistachio/shell-contracts/screen-share";
import type { SidebarState } from "@pistachio/shell-contracts/sidebar";
import { DEFAULT_SETTINGS, type DesktopSettings } from "@pistachio/shell-contracts/settings";
import {
  shortcutActionForEvent,
  type ShortcutPlatform,
} from "@pistachio/shell-contracts/shortcuts";
import { copyUrlNotice, pageLinkMarkdown } from "@pistachio/shell-contracts/page-link";
import type { NoticeTone } from "@pistachio/shell-contracts/notice";
import { recordTabVisit, TAB_SWITCHER_LIMIT, type PassedKeystroke } from "@pistachio/shell-contracts/tab-switcher";
import { pasteAndGoUrl, searchUrl } from "@pistachio/shell-contracts/url";
import { isHomeUrl } from "@pistachio/shell-contracts/home";
import { isShellPageUrl, shellPageOf, shellPagePlaceholderHtml } from "@pistachio/shell-contracts/shell-pages";
import { isTerminalUrl } from "@pistachio/shell-contracts/terminal";
import { isPrivateHost } from "@pistachio/shell-contracts/private-network";
import {
  spacePartition,
  type ForkSpaceRequest,
  type ForkSpaceResult,
} from "@pistachio/shell-contracts/spaces";
import {
  MAX_PAGE_IMAGES,
  MAX_PAGE_JSON_LD,
  MAX_PAGE_META,
  MAX_PAGE_TEXT,
  type PageSnapshot,
} from "@pistachio/shell-contracts/bookmarks";
import {
  externalAppScheme,
  isAllowedNavigation,
  isLocalFileUrl,
  normalizeNavigation,
} from "@pistachio/shell-contracts/url";
import { hasFileUpload } from "@pistachio/shell-contracts/request-upload";
import type { ShieldsSiteState } from "@pistachio/shell-contracts/shields";
import { HUB_PRIORITY, RequestHub } from "./shields/request-hub";
import {
  demoAuthRelyingPartyHtml,
  demoOAuthCallbackHtml,
  demoOAuthHtml,
  demoPortalHtml,
  demoToneWav,
  demoVendorHtml,
} from "./demo-page";
import { welcomePageResponse } from "./welcome-pages";
import { navigationErrorScript } from "./navigation-error-page";
import {
  createAuthenticationPopupWindow,
  type AuthenticationPopupWindow,
} from "./auth-popup-window";
import { artifactResponse } from "./artifact-store";
import { BrowserPolicyStore } from "./browser-policy-store";
import { SpaceStore } from "./space-store";
import { TabSessionStore } from "./tab-session-store";
import {
  MAX_RESTORED_HISTORY_ENTRIES,
  MAX_RESTORED_TABS_PER_SPACE,
  TAB_SESSION_VERSION,
  sanitizeTabSession,
  trimTabHistory,
  type DurableSpaceSession,
  type DurableTab,
  type DurableTabHistory,
  type DurableTabSession,
} from "@pistachio/shell-contracts/tab-session";
import { MAX_TABS_KEPT_OF_A_SPACE, firstUnkept, heldSpace, type AwayRefusal, type AwaySpaceInfo } from "@pistachio/shell-contracts/away";
import {
  anchorGroupTabIds,
  asPersons,
  canMergeSpaces,
  DEFAULT_TAB_GROUP_TITLE,
  dayRowUnits,
  groupedTabOrder,
  isPersonsGroup,
  isTabGroupId,
  isTidysGroup,
  looseInPlace,
  MAX_TAB_GROUPS_PER_SPACE,
  nextTabGroupColor,
  tabGroupOf,
  tabGroupTitle,
  tabGroupUnitId,
  withoutTabs,
  type TabGroupColor,
  type TabGroupCommand,
  type TabGroupInfo,
} from "@pistachio/shell-contracts/tab-groups";
import {
  chooseCurrentGroup,
  claimIncomingEntries,
  withoutAway,
  drawnSpacesBroughtDown,
  foldSplitGroups,
  keepWithRoom,
  mostRecentTab,
  newestEmptySpace,
  overCapEmptySpaces,
  placeAmongUnits,
  roomForDrawn,
  settleBeforeUnits,
  tabsWithoutSpace,
  tidyReach,
  unitsInHand,
} from "./spaces";
import { sanitizeArchivedTab, type ArchivedTab } from "@pistachio/shell-contracts/tab-archive";
import type { BringDownPlace } from "@pistachio/shell-contracts/sidebar-controller";
import type { TidyGroupCandidate, TidyTabCandidate } from "@pistachio/shell-contracts/tidy";
import { SessionGate } from "./session-gate";
import type { ProxyCredential } from "./egress/egress-service";
import type { ElectronInputStep } from "@pistachio/live-share";
import { wakeAndLayOut } from "./live/live-hold";
import { PageCaptureGrants } from "./page-capture-grants";
import { tabPreloadArguments, tabPreloadOff } from "./tab-preload-switches";
import { WarmTabView } from "./warm-tab-view";

/** Ignore brief media starts such as notification pings; the card reveal waits them out. */
const MEDIA_REVEAL_DELAY_MS = 900;

/** Grants that make a tab's live stream a call rather than a player. */
const CAPTURE_PERMISSIONS: ReadonlySet<BrowserPermission> = new Set([
  "camera",
  "microphone",
  "display-capture",
]);
/**
 * How long a modifier click on a JS-navigating control speaks for the
 * window.open that follows. Long enough for a handler that fires an async
 * request first; short enough that an unrelated popup rarely inherits it.
 */
const GLANCE_INTENT_TTL_MS = 1_000;
/**
 * How long a Glance back with its tab waits for that tab's page to be on
 * screen, to take its backdrop afresh (#settleBackdrop), before it takes
 * whatever is up and is put up all the same.
 */
const GLANCE_BACKDROP_WAIT_MS = 800;
/**
 * How long a Glance whose load ended with no page come of it waits to hear
 * that its address was a file (will-download follows the end of the load
 * that became the download by a few milliseconds, and closes the Glance
 * itself) before it closes as one with nothing to show (#watchPagelessGlance).
 */
const GLANCE_NO_PAGE_WAIT_MS = 1_000;
/** No Glance down to bring back: #settleGlances for the paths that only take one down. */
const NO_GLANCES: ReadonlyMap<string, never> = new Map<string, never>();
/** How long a released presentation keeps the page's viewport pinned. */
const PRESENTATION_RELEASE_MS = 400;
/** How long a failed "Read aloud" toast stays before clearing itself. */
const READ_ALOUD_FAILURE_LINGER_MS = 6_000;
/**
 * How long a ⌘C speaks for the copy that follows it. The menu's copy reaches
 * the page within milliseconds; this only has to outlast a busy renderer.
 */
const EMPTY_COPY_WINDOW_MS = 1_000;
/** Under PISTACHIO_E2E a probe may shorten a lifecycle clock (PISTACHIO_E2E_TAB_IDLE_MS, …); never otherwise. */
function e2eClock(name: string, fallback: number): number {
  const value = process.env["PISTACHIO_E2E"] === "1" ? Number(process.env[name]) : NaN;
  return Number.isFinite(value) && value > 0 ? value : fallback;
}
const TAB_IDLE_SUSPEND_MS = e2eClock("PISTACHIO_E2E_TAB_IDLE_MS", 60 * 60 * 1_000);
/** The most hidden tabs one conversation keeps (openHiddenTab): opening another closes its oldest. */
const MAX_HIDDEN_TABS = 6;
const TAB_LIFECYCLE_SWEEP_MS = e2eClock("PISTACHIO_E2E_LIFECYCLE_SWEEP_MS", 60 * 1_000);
/**
 * The idle rule's clock starts when the page went out of sight, not when it
 * was last chosen (perf flag "idle-from-hidden"): until 2026-12-09 a tab read
 * for more than TAB_IDLE_SUSPEND_MS was put to sleep within a sweep of being
 * left, its `lastActiveAt` being when it was chosen (docs/performance.md).
 */
const IDLE_FROM_HIDDEN = perfFlag("idle-from-hidden", true);
/**
 * Memory Saver (tab-rest.ts): pressure-led sleep of tabs out of sight, and relief before a page dead of memory is reloaded.
 * Off until its owner says otherwise: a slept tab comes back by a reload (1.5–2 s measured), and under pressure that
 * reaches tabs out of sight for only 15 minutes (docs/performance.md).
 */
const MEMORY_SAVER = perfFlag("memory-saver", false);
/** Tabs out of sight for TRIM_HIDDEN_MS are asked once to give memory back (tab-rest.ts trimPage). */
const TAB_TRIM = perfFlag("tab-trim", false);
/** Tabs out of sight for FREEZE_HIDDEN_MS are frozen (page lifecycle "frozen": no timers, no tasks) until shown (tab-rest.ts). */
const TAB_FREEZE = perfFlag("tab-freeze", false);
/**
 * As the window changes size, main places the pages the shell said follow it (BrowserLayout.for, ViewFollow) itself, in
 * the same turn as the window — before the shell has heard of the size, laid out and said so (docs/performance.md).
 */
const RESIZE_MAIN_GEOMETRY = perfFlag("resize-main-geometry", false);

/** A follow the shell sent that holds up: every number finite, the box not empty. */
function isViewFollow(value: unknown): value is ViewFollow {
  if (typeof value !== "object" || value === null) return false;
  const follow = value as Record<string, unknown>;
  return (
    (["x", "y", "width", "height", "kx", "ky", "kw", "kh"] as const).every((key) => typeof follow[key] === "number" && Number.isFinite(follow[key])) &&
    (follow["foot"] === undefined || (typeof follow["foot"] === "number" && Number.isFinite(follow["foot"])))
  );
}
/** How long publishing's save waits for more changes (persistSessionSoon): the tab session store's own write delay. */
const SESSION_SAVE_DELAY_MS = 120;
/**
 * How long where a page is scrolled to may go unsaved when nothing else changes (acceptPageResume): what a crash
 * costs is that much of a scroll position, and what a quit costs is nothing (shutdown saves).
 */
const SCROLL_SAVE_DELAY_MS = 5_000;
const RECENTLY_CLOSED_LIMIT = 25;
/** How long a closing page gets to answer beforeunload before it is closed regardless. */
const UNLOAD_ANSWER_TIMEOUT_MS = 10_000;
/** How long a capture waits on a page to paint a style change before giving up. */
const FRAME_SETTLE_TIMEOUT_MS = 120;
/** How long a held page is drawn for at most, waiting for it to lay out at its size (#layOutHeldPage; it takes a round trip). */
const LIVE_LAYOUT_WAIT_MS = 500;
/** How long a held page's size is waited on when read (a renderer that does not answer is taken as not at it). */
const LIVE_SIZE_READ_MS = 1_000;

/** What the browser observed of a relying-party page while its popup was open. */
interface AuthenticationOwnerWatch {
  returnedToOwnerOrigin: boolean;
  lastCookieChangeAt: number | null;
  serverCookieChanged: boolean;
  ownerNavigated: boolean;
}
/**
 * How long a woken tab's pane shows the placeholder before the view is
 * revealed regardless. A document that never reaches dom-ready (a stalled
 * server, a download) still has Chromium's own page to show; the placeholder
 * is for the moment before the first paint, not a substitute for the page.
 */
const WAKE_REVEAL_TIMEOUT_MS = 8_000;
/** How long a whole page read may take, redirects included. */
const PAGE_READ_TIMEOUT_MS = 20_000;

/** How many redirects a page read walks before giving up. */
const MAX_PAGE_REDIRECTS = 5;
const PICTURE_IN_PICTURE_SCRIPT = `(() => {
  const current = document.pictureInPictureElement;
  if (current !== null) return document.exitPictureInPicture();
  const videos = [...document.querySelectorAll("video")];
  const video = videos.find((candidate) => !candidate.paused && !candidate.ended) ?? videos[0];
  if (!video || video.disablePictureInPicture) return false;
  return video.requestPictureInPicture();
})()`;

/**
 * One entry of a tab's back/forward stack as Chromium hands it out. The
 * page state (scroll position, form values) only ever travels in memory —
 * a suspended tab wakes with it, a duplicate starts from it — and is
 * stripped before anything reaches disk (DurableTabHistory).
 */
interface TabHistoryEntry {
  url: string;
  title: string;
  pageState?: string;
}

interface TabHistory {
  entries: TabHistoryEntry[];
  index: number;
}

interface ManagedTab {
  info: BrowserTabInfo;
  view: WebContentsView;
  enforcer: PolicyEnforcer | null;
  partition: string;
  /**
   * The back/forward stack as of the last navigation, addresses and titles
   * only, kept so persistSession never has to ask every live page for its
   * whole stack on each tick.
   */
  history: TabHistory | null;
  /**
   * A first load that was held behind the Space's hydration gate, settled
   * once the page has actually been asked for. Anything that reads or drives
   * the page has to await it, or it reads about:blank.
   */
  pendingLoad: Promise<void> | null;
  /**
   * What the shell named this tab while it draws the page (a note's own
   * title), bound to the address it was given for. The placeholder document
   * behind a shell page carries a static `<title>` that lands whenever it
   * loads, so without this a name the shell set a moment earlier would be
   * written back over. Any other address forgets it.
   */
  shellTitle: { url: string; title: string } | null;
  /**
   * The page is laid out at an emulated viewport because it was read or
   * driven off screen before it had ever been drawn (#ensureViewport); the
   * emulation comes off once the view is drawn at a real size.
   */
  offscreenViewport: boolean;
  /**
   * A tab of local files (createTab's `file`): its view runs none of their
   * scripts, and it shows files alone — a link of theirs to the web opens a
   * tab of its own. Electron lets a file: page read any other file (its
   * GrantFileProtocolExtraPrivileges fuse, which the shell's own file: pages
   * need), where Chrome would not: a downloaded .html would read the
   * person's files and send them away. Fixed for the view's life.
   */
  files: boolean;
  /**
   * A Pistachio extension's page (isExtensionTab): the extension whose
   * partition and preload the view was made with. Fixed for the view's life;
   * `info.extensionId` says the same to everything else.
   */
  extensionId: string | null;
  /**
   * The stack the tab had before its page was swapped for a prerendered one
   * (`prerender-typed`, #activatePrerender), page state and all: this view's
   * own stack starts at the swapped-in page, so Back past its start loads
   * these (#backPastPrerender), and the tab's saved stack is both joined.
   */
  priorHistory?: TabHistory | null;
}

/**
 * A Pistachio extension's page (docs/extensions.md §4, "Pages are tabs";
 * BrowserTabInfo.extensionId) — kind "human", marked by `extensionId`, made
 * in #createManagedTab with the extension's partition and preload (the
 * `extensionPages` hook) instead of a Profile's partition and the tab preload.
 *
 * Like any page's: the tab list, the desk (a window, stills, minimize, ⤢),
 * suspension and waking, session restore — on this Mac alone (the session
 * file keeps `extensionId`; the synced restore point drops the tab).
 *
 * Never: Shields, Watchtower's archive, the tab preload, the Profile's session
 * setup (protocols, permissions, egress, the hydration gate), a Glance owned
 * by it, a pop-up from it, moving it to another Profile, closed-tab memory,
 * Tidy, the agent's page tools, the live share — nor a Chrome extension's
 * `addTab` (main/extensions/chrome/, later). A navigation main starts to
 * another origin opens a tab of its own beside it (navigate); one its page
 * starts is refused (will-navigate).
 */
export function isExtensionTab(info: { extensionId?: string | undefined } | null | undefined): boolean {
  return info !== null && info !== undefined && info.extensionId !== undefined;
}

/** Whether `url` is on extension `id`'s own origin. */
function onExtensionOrigin(id: string, url: string): boolean {
  return url.startsWith(`pistachio-ext://${id}/`);
}

/**
 * What a Chrome extension's own page (its popup, its options) may be granted in a Profile's session: writing to the
 * clipboard — a password manager's Copy — and nothing else a tab may ask, never the camera or the screen
 * (docs/extensions.md §6.4).
 */
const CHROME_EXTENSION_PAGE_PERMISSIONS: ReadonlySet<string> = new Set(["clipboard-write", "clipboard-sanitized-write"]);

function isChromeExtensionPage(contents: WebContents | null, requestingUrl: string): boolean {
  return contents !== null && !contents.isDestroyed() && contents.getURL().startsWith("chrome-extension://") && requestingUrl.startsWith("chrome-extension://");
}

interface DormantTab {
  info: BrowserTabInfo;
  /** What the tab wakes with: its stack, and page state when it slept in this process. */
  history: TabHistory | null;
}

/** What #detachTab took out, for #settleClose to choose a successor with. */
interface DetachedTab {
  closingSpaceId: string;
  closingActiveTab: boolean;
  /** The space (tab group) it was in as it went — still listed with it until the next reconcile — or null. */
  closingGroupId: string | null;
}

interface ManagedGlance {
  tab: ManagedTab;
  ownerTabId: string;
  source: ContentBounds;
  backgroundStills: PaneStill[];
  bounds: ContentBounds | null;
  /** The shell has painted the owner's still, so the live owner can hide. */
  ownerRecessed: boolean;
  /** The shell holds the page's last frame; ignore any further placement. */
  preparedForClose: boolean;
  /**
   * Its close has been asked for: set the moment prepareGlanceClose is
   * called, before its last frame is taken, so its tab left meanwhile
   * closes it rather than keeping it (./glance-scope).
   */
  dismissed: boolean;
  /** The same live preview is expanding toward its full-tab bounds. */
  promotionStaged: boolean;
  /** How many times it has come back with its tab (#settleGlances): back, the shell puts it up where it was, with no flight. */
  returns: number;
  /** It had the keyboard as it went down with its tab, and has it back once it is up again. */
  keyboard: boolean;
  /**
   * It has something to show: a page its load brought, or the words for a
   * load that failed (#showNavigationError). Not the same as its view
   * having a document (page-picture.ts, hasDocument): a failed HTTPS upgrade leaves
   * Chromium's empty error document under the HTTP load that follows it,
   * which may yet turn out to be a file.
   */
  shows: boolean;
  /**
   * Back with its tab, its backdrop being taken afresh (#settleBackdrop):
   * the pages under it may have changed while it was down. Until it is,
   * the Glance is its tab's but not yet published (glance() is null).
   */
  refreshing: { taking: boolean; timer: NodeJS.Timeout } | null;
}

interface HeldPermission {
  tabId: string;
  permission: BrowserPermission;
  permissions: BrowserPermission[];
  callback(allowed: boolean): void;
  timer: NodeJS.Timeout;
  /**
   * An `external-app` request: the app it would open, and the page that
   * asked — the site an "always allow" is remembered for.
   */
  externalApp?: ExternalAppTarget & { pageUrl: string };
}

interface HeldPasskeyRequest {
  tabId: string;
  origin: string;
  relyingPartyId: string;
  accounts: PasskeyAccountOption[];
  credentialIds: Map<string, string>;
  requestedAt: number;
  callback(credentialId?: string | null): void;
  timer: NodeJS.Timeout;
  popup?: AuthenticationPopupWindow;
  isCurrent(): boolean;
  cleanup(): void;
}

export interface CapturedPageContext {
  selectedText: string;
  formState: Array<{ name: string; type: string; value: string }>;
}

/** The emulation and band one sidebar card asks of the page it shows. */
interface InstalledPresentation {
  tabId: string;
  /** The band's height over the kept viewport's width (see MediaPresentation). */
  aspect: number;
  /** How far down the kept viewport is drawn to fit the card. */
  scale: number;
  /** The viewport held for the page, or null when the card is all it has. */
  viewport: { width: number; height: number } | null;
}

interface CapturedForkContext extends CapturedPageContext {
  localStorage: Record<string, string>;
  sessionStorage: Record<string, string>;
}

/** What the controller needs of Shields (main/shields/service.ts). */
export interface BrowserShields {
  attachSession(target: Session): void;
  attachContents(contents: WebContents): void;
  /** True when Shields took the failed load over (an HTTPS upgrade falling back). */
  navigationFailed(contents: WebContents, url: string, code: number): boolean;
  siteState(contentsId: number, url: string): ShieldsSiteState;
  setSite(site: string, enabled: boolean): void;
  respond(url: URL): Response | null;
  /** Where a top-level GET of `url` would really go (bounce skipped, http upgraded), or null when Shields would stop it. */
  navigationTarget?(url: string): string | null;
  /** Whether Shields would block a request to `origin` from a page at `topUrl` (nothing is warmed there). */
  blocksOrigin?(origin: string, topUrl: string): boolean;
}

/**
 * What the account, sync, and egress services hang on the controller
 * (docs/cloud-sync-design.md §10.2, §10.3). Every hook is optional: without
 * them the controller behaves exactly as before, which is also the whole of
 * the PISTACHIO_E2E behaviour.
 */
export interface BrowserControllerHooks {
  /**
   * A name for a tab group a person just made without one, from its tabs
   * (docs/tab-tidy.md §3.3). Returns NULL AT ONCE when nobody will be asked —
   * signed out, switched off — so the chrome knows to offer the name field
   * instead of waiting; the promise resolves null when the asking failed.
   */
  nameTabGroup?: (tabs: ReadonlyArray<{ title: string; url: string }>, existingTitles: readonly string[]) => Promise<string | null> | null;
  /**
   * The evaluation model a smart find asks (docs/smart-find.md), or null when
   * nobody can be asked — signed out, the model switched off. Read per search.
   */
  findModel?: () => Experimental_EvaluationModel | null;
  onArchiveTab?: (id: string, contents: WebContents) => void;
  /**
   * The loading predictor's memory (./navigation-warmup.ts LearnedOrigins),
   * persisted by its owner: `changed` after each recorded load. Absent, no
   * site's origins are learned or warmed.
   */
  learnedOrigins?: { store: LearnedOrigins; changed(): void };
  archiveResponse?: (url: URL, spaceId: string) => Promise<Response> | null;
  /**
   * Ad and tracker protection (docs/shields.md): attached to every Space
   * session and every human page. Absent, nothing is blocked. Unlike the
   * account hooks it is present under PISTACHIO_E2E too — it is local, and
   * fetches no list there.
   */
  shields?: BrowserShields;
  /**
   * Awaited before the first WebContentsView is created on a session (and
   * before a fork child receives cookies, and before a browser import): the
   * egress service applies the Space's proxy rules here, so no request ever
   * leaves before they are in place.
   */
  prepareSpaceSession?: (
    target: Session,
    spaceId: string,
    kind: BrowserTabInfo["kind"],
    partition: string,
  ) => Promise<void>;
  /** The gateway credential an identity Space's page read presents, or null to read direct. */
  proxyCredentialFor?: (spaceId: string) => ProxyCredential | null;
  /** The gateway refused the credential a page read presented: refresh it. */
  onProxyCredentialRejected?: (spaceId: string) => void;
  /** A session was configured for the first time (cookie capture attaches here). */
  onSessionCreated?: (
    target: Session,
    spaceId: string,
    partition: string,
    kind: BrowserTabInfo["kind"],
  ) => void;
  /**
   * Brackets a bulk cookie write into a Space's jar (a fork's cookie copy):
   * cookie capture pauses between the two so the copy is not republished as
   * mutations (§10.2).
   */
  beginBulkCookieWrite?: (spaceId: string) => void;
  endBulkCookieWrite?: (spaceId: string) => void;
  /**
   * Give the keyboard to the shell's own document: the home page is drawn
   * there (@pistachio/shell-contracts/home), as is every overlay, so while
   * either is up no tab view — least of all a hidden one — may keep the
   * keyboard (#handKeyboardToShell).
   */
  focusShell?: () => void;
  /**
   * Whether a view of the shell's own that is typed in — the desk's prompt
   * over the pages (main/desk-bar-view.ts) — has the keyboard now. The shell
   * draws it and holds its state: the keyboard there is the shell's already,
   * and is not taken back to the shell's document as one nobody has
   * (#handKeyboardToShell).
   */
  shellViewHoldsKeyboard?: () => boolean;
  /**
   * The desk's grab key was held as a desk page was pressed
   * (@pistachio/shell-contracts/desk): the shell runs the move from here, and
   * `onDeskSample` carries the rest of that press to it.
   */
  onDeskGrab?: (grab: DeskGrab) => void;
  onDeskSample?: (sample: DragSample) => void;
  /**
   * Shift went down or up while a desk is up: held through a window's move
   * it is the desk's snap key, and a key pressed with the pointer standing
   * still reaches no pointer event the shell could read it from.
   */
  onDeskShift?: (held: boolean) => void;
  /**
   * The modifier keys as the OS has them now (main/os-keys.ts), or null where
   * that cannot be read. What the keyboard last said of them is only
   * believed while the OS agrees (#syncDeskKeys): a key let go where this
   * window never hears it would otherwise be held for good.
   */
  deskModifiersNow?: () => ModifierKeys | null;
  /**
   * A desk page took a press, or Escape was struck in any view, while a desk
   * is up: the shell never hears a page's own input, and closes what it has
   * open over the desk (@pistachio/shell-contracts/desk DeskPageInput).
   */
  onDeskPageInput?: (input: DeskPageInput) => void;
  /** The pointer came onto a desk page, or went off it, or into or out of its top band (@pistachio/shell-contracts/desk DeskHover). */
  onDeskHover?: (hover: DeskHover) => void;
  /** A page died, hung, or was let go of a drag it never heard the end of: for the profile's page-health log (page-health.ts). */
  onPageHealth?: (event: PageHealthEvent) => void;
  /** A fresher capture of a card the open tab switcher shows. */
  onTabSwitcherThumbnail?: (thumbnail: TabSwitcherThumbnail) => void;
  /**
   * A page took a click or a scroll: a modifier held down meanwhile belongs
   * to that (⌘-click, ⌃-scroll), not to the tab switcher's hold.
   */
  onPointerInput?: () => void;
  /**
   * What a space (tab group) holds that is the person's (docs/spaces.md §2,
   * isPersonsGroup): a Stack with something in it (`context` — an entry may
   * exist with no items, and is never deleted), and a conversation bound to
   * it whose thread still exists (`conversation` — a binding outlives a
   * pruned thread). Asked as reconcile decides whether an emptied space
   * stays, and by Tidy's guards; main adds `held` (holdGroup) itself.
   * Absent (the cloud host, a unit test) nothing is held: an emptied space
   * stays only if a person made it.
   */
  groupHolds?: (groupId: string) => { context: boolean; conversation: boolean };
  /** A Profile's (Space's) spaces that are away, for the snapshot (main/away-spaces.ts; docs/primitives.md §2). */
  awaySpaces?: (spaceId: string) => AwaySpaceInfo[];
  /**
   * A space (tab group) is going into another — merged (TabGroupCommand `merge`), or a page's space brought whole into
   * one (bringDownPage) — and what it holds of the person's goes with its tabs (docs/spaces.md §1, "Merging spaces";
   * since 2026-10-14): its Stack's items move to the other's (`title` is that space's, for its Stack's entry), its
   * conversation too when the other has none of its own (./spaces moveSpaceHoldings). Throws, moving nothing, when
   * the other's Stack cannot take them all; main then changes nothing. Called inside main's held publish: the Stack's
   * own change (refreshSpaces) goes out with the move. Absent (the cloud host, a unit test), nothing moves.
   */
  moveGroupHoldings?: (fromGroupId: string, intoGroupId: string, title: string) => void;
  /**
   * The active Profile's (Space's) current space changed (docs/spaces.md §2,
   * currentGroupId): the agent's session follows it (RunController
   * .followGroup). Null only while the Profile has none to name. Told once
   * per change, including a Profile switch's.
   */
  onCurrentGroupChange?: (spaceId: string, groupId: string | null) => void;
  /**
   * The title of a sidebar entry — a favorite, an organization's preset, a
   * pin — by its anchor, or null when there is none: a page's space whose
   * page let go of its entry is titled after it (docs/spaces.md §1).
   */
  entryTitle?: (spaceId: string, anchorId: string) => string | null;
  /**
   * What is away now, by id: the spaces, and the tabs their file holds (main/away-store.ts). A restore point applied
   * here leaves them out (./spaces withoutAway): what is away is not touched by one, nor doubled.
   */
  awayHeld?: () => { groupIds: ReadonlySet<string>; tabIds: ReadonlySet<string> };
  /**
   * A tab's page has a new document after its view was made or its renderer
   * went (a wake, a crash), or a live share's page was laid out afresh while
   * hidden (holdLiveTabs): whatever captures the tab must capture it again
   * (docs/live-share.md §6.1). A navigation within a page's life is not one.
   */
  onPageReplaced?: (tabId: string) => void;
  /**
   * Pistachio extensions' pages (docs/extensions.md §4; isExtensionTab). Absent, a `pistachio-ext:` address is no
   * page at all (it is searched for, as any unknown text).
   */
  extensionPages?: {
    /** The partition and preload an extension's page view is made with, and the extension's icon: the tab's mark. */
    view(extensionId: string): { partition: string; preload: string; iconUrl: string | null };
    /** An extension's page view was made (a tab opened, woken, restored): main maps it to its extension. */
    attach(tabId: string, contents: WebContents, extensionId: string): void;
  };
  /** Extensions' declared context-menu items for a page (docs/extensions.md §2), and a click on one. */
  extensionMenu?: {
    items(tab: BrowserTabInfo): PageContextMenuExtensionItem[];
    clicked(item: PageContextMenuExtensionItem, click: { tabId: string; pageUrl: string; linkUrl?: string; selectionText?: string; srcUrl?: string }): void;
  };
  /**
   * Chrome extensions' tabs (docs/extensions.md §4 "Chrome extensions"; main/extensions/chrome/): a person's page view
   * was made (with the address it is to load), or put in use — never a hidden agent tab, an unlisted one, Glance, a
   * sign-in pop-up, an extension's page or a tab of files (#chromeTabContents); the host tells the extensions of it
   * only while it shows a web page, never one of Pistachio's own surfaces. A view that goes is heard by its own
   * `destroyed`. `menuItems` are their `contextMenus` items for a page, appended to its menu.
   */
  chromeTabs?: {
    added(tabId: string, contents: WebContents, url: string): void;
    selected(tabId: string, contents: WebContents): void;
    menuItems(contents: WebContents, params: ContextMenuParams): MenuItem[];
  };
}

/** The hidden tabs' owner a prerendered page is (ManagedTab hiddenFor): no conversation has this id. */
const PRERENDER_OWNER = "pistachio:prerender";
/** How long the address bar's row must hold one address before it is prerendered. */
const PRERENDER_SETTLE_MS = 250;
/** How long a prerendered page waits for ↵ (from the last time the bar named it). */
const PRERENDER_KEEP_MS = 15_000;
/** ↵ before the prerendered page's server answered: how long the page in the tab stays up waiting for it (then it is shown, still loading). */
const PRERENDER_COMMIT_WAIT_MS = 5_000;
/** How long the page being left may take to answer its beforeunload before the swap goes ahead without it. */
const PRERENDER_UNLOAD_WAIT_MS = 1_000;

interface PendingPrerender {
  url: string;
  /** The hidden tab, once made. */
  tabId: string | null;
  /** The tab whose address bar named it: the only one ↵ swaps it into. */
  sourceTabId: string;
  partition: string;
  startedAt: number;
  expires: ReturnType<typeof setTimeout>;
  /** Its document has committed (did-navigate): there is a page to show. */
  committed: boolean;
  /** Its load failed: ↵ loads the address as usual, to a page of its own and with the tab's Back. */
  failed: boolean;
  /** ↵ came before it committed, and waits for it (#activatePrerender). */
  activating: boolean;
  /** Held at the pane's size by an emulated viewport (#startPrerender), taken off once shown. */
  emulated: boolean;
  /** Permission requests it made out of sight: put to the person once it is shown, refused if it never is. */
  parked: { replay: () => void; refuse: () => void }[];
}

/** How long the pointer rests on a link before its origin is warmed (Chrome's hover preconnect waits about as long). */
const LINK_HOVER_WARM_MS = 60;
/** After a page's load, how long before its Resource Timing is read for the loading predictor (late critical fetches in). */
const LEARN_ORIGINS_DELAY_MS = 1500;
/** How long a closed switcher's page waits to be laid out before it gives up on the keyboard. */
const PAGE_FOCUS_WAIT_MS = 1500;
/** How long the switcher waits on its first captures before painting what it has. */
const SWITCHER_FIRST_CAPTURE_MS = 120;
/** How often the open switcher's cards are captured again. */
const SWITCHER_LIVE_CAPTURE_MS = 1000;
/** Device pixels: a card's thumbnail at 2×. */
const SWITCHER_THUMBNAIL_WIDTH = 480;
/** Page input that means a held modifier is part of a pointer gesture. */
const POINTER_INPUT_TYPES: ReadonlySet<string> = new Set(["mouseDown", "mouseWheel", "gestureScrollBegin"]);

/** How a remote restore point is applied to a Space (§10.2 Pull/Merge). */
export type DurableSessionApplyMode = "replace" | "merge";

/**
 * Whether a load's rejection only says the load was overtaken (net error -3).
 * By its number, not its name alone: Electron names it ERR_ABORTED when a
 * navigation is overtaken before it commits, but a document that had
 * committed and was still loading when the next load began fails with -3 and
 * NO name (`did-fail-load` from the renderer carries an empty description),
 * and loadURL rejects the NEW load with that — " (-3) loading '<the old
 * address>'". Read by name alone until 2026-12-09, that one was told to the
 * caller as a failure, though the new page loads.
 */
export function isAbortedLoad(error: unknown): boolean {
  const candidate = error as { errno?: unknown; code?: unknown } | null;
  return typeof candidate === "object" && candidate !== null && (candidate.code === "ERR_ABORTED" || candidate.errno === -3);
}

/**
 * loadURL rejects with ERR_ABORTED when the page supersedes the initial
 * navigation (e.g. Google's SERP replaces a stale `sei=` URL), and when the
 * load overtakes a page still loading (isAbortedLoad); the tab still loads,
 * so that rejection is not a failure.
 */
async function loadTabUrl(contents: WebContents, url: string): Promise<void> {
  try {
    await contents.loadURL(url);
  } catch (error) {
    if (!isAbortedLoad(error)) throw error;
  }
}

/**
 * `webContents.loadURL` rejects a load the network could not complete with
 * Chromium's net error (`errno` -102, `code` "ERR_CONNECTION_REFUSED"…).
 */
export function isLoadFailure(error: unknown): boolean {
  const candidate = error as { errno?: unknown; code?: unknown } | null;
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    typeof candidate.errno === "number" &&
    typeof candidate.code === "string" &&
    candidate.code.startsWith("ERR_")
  );
}

/**
 * A page's back/forward stack as Chromium reports it. With `pageState` the
 * entries carry scroll positions and form values too — for a tab that will
 * come back in this process (suspend, duplicate), never for disk.
 */
function captureTabHistory(contents: WebContents, withPageState: boolean): TabHistory | null {
  if (contents.isDestroyed()) return null;
  try {
    // Only the restorable window is kept: a dormant or closed tab must not
    // hold page-state blobs for entries nothing will ever load again.
    return trimTabHistory(
      contents.navigationHistory.getAllEntries().map((entry) => ({
        url: entry.url,
        title: entry.title,
        ...(withPageState && entry.pageState !== undefined ? { pageState: entry.pageState } : {}),
      })),
      contents.navigationHistory.getActiveIndex(),
      (entry) => restorableUrl(entry.url),
    );
  } catch {
    return null;
  }
}

/**
 * A page's stack as a prerender swap keeps it (./navigation-warmup.ts
 * swapStack): captureTabHistory's, except that a stack of one is a stack — a
 * tab's first page is still reached by Back past the page swapped in after
 * it. `upToShown`: without the entries after the shown one (what a page left
 * by a navigation keeps).
 */
function swapTabHistory(contents: WebContents, withPageState: boolean, upToShown: boolean): TabHistory | null {
  if (contents.isDestroyed()) return null;
  try {
    return swapStack(
      contents.navigationHistory.getAllEntries().map((entry) => ({
        url: entry.url,
        title: entry.title,
        ...(withPageState && entry.pageState !== undefined ? { pageState: entry.pageState } : {}),
      })),
      contents.navigationHistory.getActiveIndex(),
      (entry) => restorableUrl(entry.url),
      MAX_RESTORED_HISTORY_ENTRIES,
      upToShown,
    );
  } catch {
    return null;
  }
}

/**
 * The part of a stack a fresh page can be given again: web and app
 * addresses and local files only (a blob: or about: entry cannot be
 * rebuilt), trimmed the way the durable file is
 * (@pistachio/shell-contracts/tab-session trimTabHistory).
 */
function restorableTabHistory(history: TabHistory | null): TabHistory | null {
  return history === null ? null : trimTabHistory(history.entries, history.index, (entry) => restorableUrl(entry.url));
}

/**
 * An address a stack keeps: a web or app address, or a local file — in a
 * stack only by the person (a file macOS opened, its links: will-navigate),
 * and kept on this device alone (TabSessionStore.restorePoint).
 */
function restorableUrl(url: string): boolean {
  return isAllowedNavigation(url) || isLocalFileUrl(url);
}

/** Whether two addresses are the same once parsed (a typed space is the page's %20). */
function sameUrl(left: string, right: string): boolean {
  try {
    return new URL(left).href === new URL(right).href;
  } catch {
    return false;
  }
}

/**
 * Whether two addresses are the same place, for "has this favorite wandered":
 * the fragment and a trailing slash are not somewhere else.
 */
function sameAddress(left: string, right: string): boolean {
  const place = (value: string): string => {
    try {
      const url = new URL(value);
      url.hash = "";
      return `${url.origin}${url.pathname.replace(/\/+$/u, "")}${url.search}`;
    } catch {
      return value;
    }
  };
  return place(left) === place(right);
}

/**
 * The durable half of a stack: addresses and titles, never page state.
 * Already trimmed; TabSessionStore.save sanitizes the file as a whole.
 */
function durableTabHistory(history: TabHistory | null): DurableTabHistory | null {
  const restorable = restorableTabHistory(history);
  if (restorable === null) return null;
  return { entries: restorable.entries.map(({ url, title }) => ({ url, title })), index: restorable.index };
}

/**
 * Give a fresh page the stack it is meant to continue, and show the entry
 * that was current. A stack Chromium will not take at all falls back to a
 * plain load of the tab's address, so a restore is never worse than the
 * load it replaces; a page that fails to load fails the way loadURL does.
 * A tab of files (`files`, ManagedTab's) takes their entries alone, any
 * other tab none of them.
 */
async function loadTabHistory(contents: WebContents, history: TabHistory | null, url: string, files: boolean): Promise<void> {
  const restorable =
    history === null ? null : trimTabHistory(history.entries, history.index, (entry) => (files ? isLocalFileUrl(entry.url) : isAllowedNavigation(entry.url)));
  if (restorable !== null) {
    try {
      await contents.navigationHistory.restore({ entries: restorable.entries, index: restorable.index });
      return;
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (isAbortedLoad(error)) return;
      // A load error is the page's, and the stack is already in place.
      if (typeof code === "string" || contents.isDestroyed()) throw error;
    }
  }
  await loadTabUrl(contents, url);
}

/**
 * A tab's stack across a prerender swap (ManagedTab.priorHistory): the
 * entries up to and including the page that was swapped out, then the
 * swapped-in view's own — the forward entries the old page had are gone, as
 * a navigation would have dropped them.
 */
function joinTabHistory(prior: TabHistory | null, current: TabHistory | null): TabHistory | null {
  if (prior === null || current === null) return current ?? prior;
  const before = prior.entries.slice(0, prior.index + 1);
  return { entries: [...before, ...current.entries], index: before.length + current.index };
}

/**
 * An event that says where it happened on the screen. A synthesized one
 * (sendInputEvent without globalX/Y) reports the origin; only a real screen
 * point can anchor a press whose view moves under it.
 */
function hasScreenPoint(mouse: Electron.MouseInputEvent): boolean {
  return typeof mouse.globalX === "number" && typeof mouse.globalY === "number" && (mouse.globalX !== 0 || mouse.globalY !== 0);
}

/** Sub-pixel geometry, rounded so a redundant re-issue compares equal. */
function rounded(value: number): number {
  return Math.round(value * 100_000) / 100_000;
}

/**
 * Place a native view only when its box actually changed. #applyLayout runs
 * on every reported layout and from a dozen state changes besides, most of
 * which move nothing; re-issuing identical geometry to the compositor is at
 * best wasted work and at worst a visible re-composite of a live page.
 */
/**
 * A desk page's mask (@pistachio/shell-contracts/desk DeskMask), shown by
 * Chromium's viewport override over the tab's debugger session: the page
 * lays out at its old box (`pageWidth` × `pageHeight`) and only the region
 * is drawn, scaled to the view. The override's offset is in the document,
 * and Chromium paints only what is inside the page's viewport, so the region
 * is re-aimed by the page's scroll, which a script in an isolated world
 * reports through a binding the page itself cannot see. Input is not mapped
 * by the override, so main maps it (#forwardMaskedMouse).
 *
 * The page must never learn it is masked. PROBED (Electron 43): the first
 * override sent WITH a viewport lays the page out at the viewport's size for
 * a frame — a `resize` to the region, media queries flipping — before the
 * width and height take hold, and a responsive app (Notion) reflows for
 * good. The same override sent first WITHOUT one (the page's own box, so
 * nothing changes) and then with it, the page sees no resize at all; nor
 * when the region, its scale or the view's size change afterwards.
 */
const DESK_MASK_WORLD = "pistachio-desk-mask";
/**
 * A page whose mask came off goes on laying out at its box until its view
 * is shown at that box (DeskMaskRelease). Shown at another size — the
 * window was resized meanwhile — it takes that size once it has held this
 * long, as any window resized does.
 */
const DESK_RELEASE_SETTLE_MS = 250;
/** A page found deaf from a drag waits this long for an end already on its way before main ends the drag (#notePagePointer). */
const STUCK_DRAG_SETTLE_MS = 250;
/** Drags stay refused this long after a press main sent a page has come up (#guardSyntheticDrags). */
const SYNTHETIC_DRAG_TAIL_MS = 1000;
/** How long a page asleep may take to wake and load for the rail card's picture of it (previewTabStill). */
const PREVIEW_WAKE_MS = 8_000;
/** How long a page woken for its picture waits for a page in view to be drawn beneath (#previewCover): the card itself may be over the only one. */
const PREVIEW_COVER_WAIT_MS = 10_000;
/** A window other than the one in use hides a page woken for its picture only if the page keeps at least this share of its size beneath it. */
const PREVIEW_MIN_FIT = 0.5;
/** Who sends a page the presses whose drags are refused: a live share guest, or a masked window (#forwardMaskedMouse). */
type SyntheticDragSource = "live-share" | "mask";
/** debugger-hold.ts holders: the moment a stuck drag is ended, and a page taking input main sends it. */
const DRAG_END_HOLDER = "drag-end";
const SYNTHETIC_DRAG_HOLDER = "synthetic-drags";
/** A still of a masked page is taken again, a frame apart, this many times until it comes at its view's size. */
const DESK_STILL_SIZE_TRIES = 8;
/** A capture of a desk page handed to the shell is granted if it is asked for this soon (Chromium's own ids last ten seconds). */
const DESK_LIVE_GRANT_MS = 10_000;
/** While a modifier key is believed down, how often the OS is asked whether it still is (#syncDeskKeys). */
const DESK_KEY_WATCH_MS = 250;
const DESK_MASK_BINDING = "__pistachioDeskMaskScroll";
const DESK_MASK_SCRIPT = `(() => {
  if (window !== window.top) return [0, 0];
  if (!window.__pistachioDeskMaskScroll) {
    window.__pistachioDeskMaskScroll = true;
    const send = () => { try { ${DESK_MASK_BINDING}(JSON.stringify([scrollX, scrollY])); } catch {} };
    addEventListener("scroll", send, { passive: true });
    send();
  }
  return [scrollX, scrollY];
})()`;

/**
 * A desk page shown at a zoom (@pistachio/shell-contracts/desk
 * DeskZoomedPage): a minimized window's, or one zoomed out for the share of
 * the desk its window takes, laid out at its page box over the
 * zoom and drawn scaled into its view by Chromium's device emulation —
 * Electron's, not the debugger's, so it holds no debugger session and
 * leaves the zoom factor (⌘+, per site) alone. PROBED (Electron 43): the
 * page lays out at the emulated size and its media queries follow it; input
 * on the view is mapped to the page by Chromium itself; a view cut shorter
 * than the page box (a window peeking from the desk's foot) changes nothing
 * the page can see; another tab of the same site is untouched. A document
 * loaded afresh in another renderer does not carry the emulation over, so
 * it is set again on every navigation.
 */
interface DeskZoomState {
  /** The page it is set on: a tab that slept and woke has another. */
  contents: WebContents;
  width: number;
  height: number;
  zoom: number;
  /** What the emulation in place was set for (`deskZoomKey`), or null while none is. */
  applied: string | null;
  /** The page has gone fullscreen: its emulation is off until it comes back. */
  suspended: boolean;
  onNavigate: () => void;
}

function deskZoomKey(zoom: { width: number; height: number; zoom: number }): string {
  return `${String(Math.round(zoom.width))}x${String(Math.round(zoom.height))}@${String(zoom.zoom)}`;
}

/** The viewport a zoomed page lays out at: its box over its zoom. */
function deskZoomViewport(zoom: { width: number; height: number; zoom: number }): { width: number; height: number } {
  return { width: Math.max(1, Math.round(zoom.width / zoom.zoom)), height: Math.max(1, Math.round(zoom.height / zoom.zoom)) };
}

interface DeskMaskState {
  /** The page it is set up on: a tab that slept and woke has another, set up afresh. */
  contents: WebContents;
  mask: DeskMask;
  key: string;
  /** The size the region is shown at when the view is not placed: the window's page box. */
  width: number;
  height: number;
  /** The page's scroll (CSS px), as it last said. */
  scroll: { x: number; y: number };
  /** What the override in place was set for (the view's size, the offset, the mask's key), or null until one is. */
  applied: MaskAim | null;
  /** Where the layout wants the view and whether shown; placed once the override fits it. */
  want: { bounds: ContentBounds; shown: boolean } | null;
  /** An override on its way: the next is sent after it. */
  sending: boolean;
  /** The session is set up (binding, scroll script, scroll known). */
  ready: boolean;
  /** It could not be (another debugger holds the tab): the view stays down, and nothing is tried again. */
  failed: boolean;
  /** The page has gone fullscreen: the override is off until it comes back. */
  suspended: boolean;
  scriptId: string | null;
  onMessage: (event: Electron.Event, method: string, params: unknown) => void;
}

/**
 * A page whose mask was taken off. Its override stays, at the page's own
 * box with no region, until its view is shown at that box: the view came
 * down at the region's size, and a page given no override there would lay
 * out at that size — and at every size between as its window grows back —
 * before the view reached its box. The mask is a picture made of the page,
 * never a size the page is given.
 */
interface DeskMaskRelease {
  contents: WebContents;
  width: number;
  height: number;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * The override that holds a masked page at its own box. It never sets the
 * view's "visible size": Chromium would note the view's size when the
 * override began, and put THAT back when it is cleared — for a mask set up
 * again after its page left fullscreen, the whole screen's size, so the
 * unmasked page would lay out a screen wide (probed in Electron 43; with
 * this, clearing leaves the view at the size it is).
 */
function deskMaskMetrics(width: number, height: number): { width: number; height: number; deviceScaleFactor: 0; mobile: false; dontSetVisibleSize: true } {
  return { width: Math.round(width), height: Math.round(height), deviceScaleFactor: 0, mobile: false, dontSetVisibleSize: true };
}

/**
 * A view's contents id, or null for a view whose page went: a `WebContentsView` whose contents was destroyed — a
 * page that closed itself with `window.close()`, until its tab leaves the list a microtask later — reports no
 * `webContents` at all, and a lookup that read `.id` off it threw an uncaught TypeError (the editor's Back, 2026-11-03).
 */
function viewContentsId(view: WebContentsView): number | null {
  const contents = view.webContents as WebContents | undefined;
  return contents === undefined || contents.isDestroyed() ? null : contents.id;
}

function settleViewBounds(view: WebContentsView, bounds: ContentBounds): void {
  const current = view.getBounds();
  if (
    current.x === bounds.x &&
    current.y === bounds.y &&
    current.width === bounds.width &&
    current.height === bounds.height
  )
    return;
  view.setBounds(bounds);
}

/** The size a masked view shows its region at: where the layout places it, or else its window's page box. */
function maskViewSize(state: DeskMaskState): { width: number; height: number } {
  const want = state.want;
  return want !== null && want.shown ? { width: want.bounds.width, height: want.bounds.height } : { width: state.width, height: state.height };
}

interface MaskAim {
  width: number;
  height: number;
  x: number;
  y: number;
  key: string;
}

function sameMaskAim(a: MaskAim, b: MaskAim): boolean {
  return a.key === b.key && a.width === b.width && a.height === b.height && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
}

/** A scroll report from a masked page's isolated world: `[scrollX, scrollY]`, finite. */
function parseScroll(payload: string): { x: number; y: number } | null {
  try {
    const value: unknown = JSON.parse(payload);
    if (!Array.isArray(value) || value.length !== 2) return null;
    const [x, y] = value as unknown[];
    return typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  } catch {
    return null;
  }
}

export class BrowserController {
  readonly #window: BrowserWindow;
  readonly #onChange: () => void;
  /**
   * How many synchronous changes are holding the publish (#withPublishHeld), and whether one was asked for meanwhile.
   * Since 2026-10-14: a bring-down and a merge each took several publishes, and the shell drew the steps between — an
   * entry's page loose in Home on its way into a space; a Stack moved before its space's tabs.
   */
  #publishHeld = 0;
  #publishOwed = false;
  /** The publisher main hands in (index.ts `publish`), without the reconcile #onChange runs first. */
  #publishOnly: () => void = () => {};
  /**
   * A page told something about itself (title, icon, loading, address) since the spaces were last trued up: the
   * reconcile is owed once, before the next snapshot (settleTabGroups), not run on every such event — none of them
   * moves a tab between spaces. (perfFlag "lean-page-publish", OFF by default: measured, each page event comes in
   * its own task and is published on its own, so the reconcile ran as often either way — no gain. Kept to measure
   * bursts of many tabs; off, every page event reconciles as before.)
   */
  #reconcileOwed = false;
  readonly #leanPagePublish = perfFlag("lean-page-publish", false);
  /** The session's save waiting for a burst of publishes to end (persistSessionSoon). */
  #persistTimer: NodeJS.Timeout | null = null;
  /** A save owed to a page scrolled and nothing else (acceptPageResume). */
  #scrollSaveTimer: NodeJS.Timeout | null = null;
  readonly #lazySessionSave = perfFlag("lazy-session-save", true);
  /** Called after a tab view is added to the window, so overlays can re-raise. */
  readonly #onViewAdded: () => void;
  readonly #tabPreload: string;
  readonly #onGlanceChange: (glance: GlanceState | null) => void;
  readonly #onMediaChange: (media: BrowserMediaInfo[]) => void;
  readonly #readAloud: ReadAloudService;
  readonly #reader: ReaderStore;
  /** Bookmarking an article by its own address; the host supplies it. */
  readonly #bookmarkArticle: (url: string, title: string) => Promise<void>;
  readonly #onReadAloudChange: (jobs: ReadAloudStatus[]) => void;
  readonly #readAloudJobs = new Map<string, { status: ReadAloudStatus; abort: AbortController | null }>();
  /**
   * The player tabs of clips being read: which clip each plays and the tab
   * its text came from (null once that tab has closed), plus whether that
   * tab is lighting the words as they are spoken.
   */
  readonly #readAloudPlayers = new Map<string, { clipId: string; sourceTabId: string | null; follow: boolean }>();
  readonly #policy: BrowserPolicyStore;
  readonly #onBrowserControlsChange: (
    snapshot: BrowserControlsSnapshot,
  ) => void;
  readonly #onFindChange: (state: FindState) => void;
  readonly #touchIdConfigured: boolean;
  readonly #spaceStore: SpaceStore;
  readonly #tabSessionStore: TabSessionStore;
  readonly #settings: () => DesktopSettings;
  /** Whether an anchor is a favorites-grid entry; those tabs never idle out. */
  readonly #isFavoriteAnchor: (spaceId: string, anchorId: string) => boolean;
  readonly #tabs = new Map<string, ManagedTab>();
  readonly #dormantTabs = new Map<string, DormantTab>();
  /**
   * The agent-control glow (@pistachio/shell-contracts/agent-glow) per lit tab: the token of
   * the document it was requested for, and the key insertCSS handed back once
   * it landed. A navigation drops the entry — the stylesheet went with the
   * old document — and the next dom-ready lights the new one.
   */
  readonly #glow = new Map<string, { token: number; key: string | null }>();
  /** The site each tab's app icon was read from (BrowserTabInfo.appIconUrl): a page elsewhere drops it. */
  readonly #appIconHosts = new WeakMap<ManagedTab, string>();
  #glowToken = 0;
  /** The tab the agent is driving, if any: its page takes the light. */
  #agentGlowTabId: string | null = null;
  readonly #tabOrder: string[] = [];
  /** Tab groups — spaces, docs/spaces.md — of every Profile (Space), by id (@pistachio/shell-contracts/tab-groups). */
  readonly #tabGroups = new Map<string, TabGroupInfo>();
  /**
   * The Profile (Space) each space (tab group) is in, by group id: its own,
   * set from the session file's nesting key on load and from its first tab
   * (or the active Profile, for an empty one) as it is made — so an empty
   * space still has one (since 2026-10-09; until then it was counted from
   * its members' Profiles, and an empty group had none). Beside the groups
   * rather than on them so TabGroupInfo, which the snapshot and the session
   * file carry, need not; #setTabGroups keeps the two in step.
   */
  readonly #groupSpaceIds = new Map<string, string>();
  /**
   * Each Profile's current space (docs/spaces.md §2, ShellSnapshot
   * .currentGroupId): the one its desk shows. Written by #setCurrentGroup,
   * and by the reconcile as it settles one (#settleCurrentGroups, which
   * tells the hook at its end). A tab in use is always in it (#activateTab);
   * it is set alone only when nothing is in use, which is when it is empty.
   */
  readonly #currentGroupBySpace = new Map<string, string>();
  /** The active Profile's current space as onCurrentGroupChange last told it. */
  #notifiedCurrent: { spaceId: string; groupId: string | null } | null = null;
  /**
   * Each Profile's day row units (dayRowUnits) as the last reconcile left
   * them, by unit id: where an empty space stood is read from here when the
   * unit it stood before goes (settleBeforeUnits).
   */
  readonly #rowOrder = new Map<string, string[]>();
  /** Of each Profile's #rowOrder, the empty spaces' units: one with no `beforeUnit` that was empty then stands at the end on purpose. */
  readonly #emptyUnits = new Map<string, ReadonlySet<string>>();
  /** initialize has run: a Profile left with no space may be given a fresh one (#settleCurrentGroups). */
  #initialized = false;
  readonly #configuredSessions = new WeakSet<Session>();
  /**
   * What this controller put on things that outlive it — a listener on a
   * persisted session, on an app-wide service — each taken off as it goes
   * (shutdown). A session's handlers are replaced by the next controller's
   * (#configureSession); its listeners are not, and one left behind answers
   * for a controller with no tabs: every download cancelled as no tab's,
   * every passkey choice refused. (Until 2026-12-22 they were left: on
   * macOS, a window closed and opened again could download nothing.)
   */
  readonly #lasting: Array<() => void> = [];
  readonly #hooks: BrowserControllerHooks;
  /**
   * Connections warmed before a navigation asks for them (./navigation-warmup.ts): the address bar's active row
   * (`preconnect-typed`), a link pressed (`preconnect-press`) or only pointed at (`preconnect-hover`), and the
   * origins a site needed last time (`preconnect-learned`). Each a performance switch (./perf-flags.ts), read once.
   */
  readonly #warmer = new ConnectionWarmer();
  readonly #warmTyped = perfFlag("preconnect-typed", true);
  readonly #warmPress = perfFlag("preconnect-press", true);
  // OFF until its owner says otherwise: pointing at a link is not choosing it, and the warm-up shows the person's
  // address to a site they may never have visited. A press is followed by the navigation itself within ~100ms.
  readonly #warmHover = perfFlag("preconnect-hover", false);
  // OFF: on the bench it measured no gain (the feed's critical path is CORS fetches, which use Chromium's
  // uncredentialed socket pool; session.preconnect opens credentialed sockets only).
  readonly #warmLearned = perfFlag("preconnect-learned", false);
  /** The learned origins named to the page itself, as `Link: rel=preconnect` on its response (#configureSession). */
  readonly #warmLearnedHeader = perfFlag("preconnect-learned-header", false);
  /** `prerender-typed`, read where it is used: a benchmark may turn it on and off in one launch (PISTACHIO_PERF_LIVE). */
  get #prerenderTyped(): boolean {
    return perfFlag("prerender-typed", false);
  }
  /** The prerendered page waiting for ↵ (`prerender-typed`), and the address about to be prerendered once it holds. */
  /**
   * The next fresh web tab's renderer, already running (`warm-tab-view`, ./warm-tab-view.ts). OFF: it keeps one more
   * renderer process alive (memory this machine and many others are short of), for ~45 ms off a new tab's commit when
   * its response comes sooner than a renderer launches.
   */
  readonly #warmTab = perfFlag("warm-tab-view", false) ? new WarmTabView() : null;
  #prerender: PendingPrerender | null = null;
  #prerenderCandidate: { url: string; tabId: string; timer: ReturnType<typeof setTimeout> } | null = null;
  /** Bumped whenever what is to be prerendered changes: a start that waited on the kernel finds it overtaken. */
  #prerenderSerial = 0;
  /** Page loads wait on a Space's cookie hydration here; the window never does. */
  readonly #gate = new SessionGate();
  readonly #lastActiveTabBySpace = new Map<string, string>();
  readonly #recentTabIdsBySpace = new Map<string, string[]>();
  /** The last switcher thumbnail of each tab, so the next opening paints at once (and a suspended tab still has one). */
  readonly #tabThumbnails = new Map<string, string>();
  /** The cards of the open switcher that main keeps capturing, or null when it is closed. */
  #switcherCapture: { serial: number; tabIds: string[] } | null = null;
  #switcherCaptureSerial = 0;
  /**
   * The tab switcher closed: until this time, the page in front takes the
   * keyboard as soon as it is laid out and uncovered (0 when nothing waits).
   */
  #focusPageUntil = 0;
  /** A page view to have the keyboard back once it is on screen again (giveKeyboardBack), and until when. */
  #keyboardBack: { contents: Electron.WebContents; until: number } | null = null;
  /** A key the switcher passed on while it had the keyboard: it goes with the keyboard. */
  #passedKeystroke: PassedKeystroke | null = null;
  /**
   * Claimed by every selection as it begins and bumped by every activation.
   * A selection that had to wait for a view (waking a sleeping tab) compares
   * its claim after the wait: anything newer — a later click, even one whose
   * own wake finished first, or a new tab — means it was overtaken and must
   * not undo what the person did since.
   */
  #activationSerial = 0;
  /**
   * A tab about to be chosen, drawing while still out of sight (prewarmTab, perf switch `switch-prewarm`): its view
   * shown under the page in use (`shown`), or its page drawn for a hidden capture. Let go of after a moment unchosen.
   */
  #prewarm: { tabId: string; timer: ReturnType<typeof setTimeout>; shown: boolean } | null = null;
  /**
   * Selections waiting on a wake right now (selectTab, #enterGroup, #settleClose's successor): each brings up the tab
   * it was asked for, so the reconcile's own entry into a current space with nothing in use waits for none of them
   * (#settleCurrentGroups) — it would overtake a restore point's tab in use with the space's tab used last (2026-10-09).
   */
  #entering = 0;
  /** The reconcile's entry failed once (logged once: it is retried on every publish). */
  #enterFailureLogged = false;
  /** Sleeping tabs whose view is being created: a second request joins the first instead of making another view. */
  readonly #wakeInFlight = new Map<string, Promise<ManagedTab>>();
  /**
   * Woken tabs whose page has not painted yet, each with the timer that
   * reveals it regardless. #applyLayout keeps these views hidden — the pane
   * shows the tab's mark instead (ShellSnapshot.wakingTabIds) — until the
   * document is ready and has drawn a frame (#revealWoken).
   */
  readonly #waking = new Map<string, NodeJS.Timeout>();
  /**
   * Desk windows asked to wake (DeskState.live) and waiting their turn: one
   * is woken at a time, each once the one before has painted (#pumpDeskWakes),
   * so a desk of eight sleeping windows does not wake eight pages at once.
   */
  #deskWakeQueue: string[] = [];
  /** Pages that died on screen and were reloaded for it, and when: one that dies again soon after is left for the person (page-health.ts). */
  readonly #crashReloads = new CrashReloads();
  /** Each page's drag, as its preload reports it, until it hears the drag end (page-health.ts DragWatch). */
  readonly #pageDrags = new DragWatch();
  /**
   * Pages taking input main sends them — a live share guest's, a masked
   * window's — whose debugger session refuses any drag they begin
   * (#guardSyntheticDrags): whose presses are down there now, whose came
   * last, and the timer that lets go once none has been down for a while.
   */
  readonly #syntheticDragGuards = new Map<
    WebContents,
    {
      pressing: Set<SyntheticDragSource>;
      source: SyntheticDragSource;
      release: NodeJS.Timeout | null;
      onMessage: (event: ElectronEvent, method: string) => void;
      onGone: () => void;
    }
  >();
  /** Pages found deaf from a drag, waiting out STUCK_DRAG_SETTLE_MS before main ends it. */
  readonly #endingDrags = new Set<number>();
  /** When each page last stopped answering (`unresponsive`), for the log's "answered again after". */
  readonly #unresponsiveSince = new Map<WebContents, number>();
  /** The rail card's pictures of pages asleep, one wake at a time (previewTabStill). */
  #previewing: Promise<void> = Promise.resolve();
  /** The desk window being woken from the queue, until it has painted. */
  #deskWaking: string | null = null;
  readonly #recentlyClosedTabs: RecentlyClosedTabInfo[] = [];
  /** What each closed tab comes back with; kept out of the renderer's copy of the list. */
  readonly #closedTabHistory = new WeakMap<RecentlyClosedTabInfo, TabHistory>();
  /** Closes under way, so a second ⌘W joins the first instead of asking the page twice. */
  readonly #closing = new Map<string, Promise<void>>();
  /** Tabs the agent's own input is working, by the conversation a page they open belongs to (holdPopupsHidden). */
  readonly #popupsHiddenFor = new Map<string, { owner: string; setAside: boolean }>();
  /** Hidden tabs still being made (openHiddenTab), each marked if its conversation is set aside meanwhile (closeHiddenTabs). */
  readonly #hiddenOpening = new Set<{ owner: string; setAside: boolean }>();
  readonly #onTabSwitcherInput: (
    event: Electron.Event,
    input: Electron.Input,
    source?: Electron.WebContents,
  ) => boolean;
  #lifecycleTimer: NodeJS.Timeout | null = null;
  /** When each page's view last went out of sight (#settleViewVisible); none while shown, or never shown since made. */
  readonly #viewHiddenAt = new WeakMap<WebContentsView, number>();
  /** The out-of-sight spell (its #viewHiddenAt) a page was last trimmed in: once per spell. */
  readonly #trimmedFor = new WeakMap<WebContentsView, number>();
  /** A Memory Saver pass is under way (it awaits the kernel): the next sweep does not start another. */
  #savingMemory = false;
  /** Pages frozen out of sight (perf flag "tab-freeze"), thawed as their view is shown. */
  readonly #frozen = new WeakSet<WebContentsView>();
  /** The window has closed (shutdown): its pages are gone and the session written is the last. */
  #shutDown = false;
  /** Whether the session's last write, at shutdown, reached the disk (sessionWritten). */
  #writtenAtShutDown = false;
  #activeTabId: string | null = null;
  #layout: BrowserLayout = { views: [] };
  /** The live pages of a stacked layout, bottom to top, as last restacked (#restackViews). */
  #stackedOrder = "";
  /** The desk that is up (@pistachio/shell-contracts/desk), or null. */
  #desk: DeskState | null = null;
  /**
   * A press on a desk page the grab key turned into a window move: the page
   * saw none of it, and every later event of the press is relayed to the
   * shell. `offset` maps the event's screen point to the window's content
   * box, fixed at the press — the view itself moves under the pointer as the
   * shell drags it, so its own origin cannot be the reference.
   */
  #deskGrab: { tabId: string; offset: { x: number; y: number } | null } | null = null;
  /** Captures of pages handed out (deskLiveSource to the shell, liveTabSource to the live share's window), by the captured page's contents. */
  readonly #deskLiveGrants = new PageCaptureGrants(DESK_LIVE_GRANT_MS);
  /**
   * The grab key is down — every key of it, Shift and Option both by
   * default (holdsDeskGrab) — as the keyboard last said. A mouse event reaching
   * `before-mouse-event` carries no modifiers, so the key is followed from
   * the key events instead — the pages' here, the shell's and the utility
   * views' through noteDeskKey — wherever the keyboard happens to be.
   */
  #deskKeyHeld = false;
  /** Shift is down, as the keyboard last said (the desk's snap key; onDeskShift). */
  #deskShiftHeld = false;
  /** Asking the OS, now and then, whether the keys believed down still are (#watchDeskKeys); null while none is. */
  #deskKeyWatch: ReturnType<typeof setInterval> | null = null;
  /** The desk's masked pages (DeskMaskState), by tab. */
  readonly #deskMasks = new Map<string, DeskMaskState>();
  /** The desk's zoomed pages (DeskZoomState), by tab. */
  readonly #deskZooms = new Map<string, DeskZoomState>();
  /**
   * Tabs' pages that have a document (a navigation has committed since the
   * view was made, or since its renderer went): only such a page can be
   * given an emulated viewport. A view just made for a waking tab has none
   * until its first load commits, and enableDeviceEmulation on it then
   * crashes the main process (a desk reopened after a relaunch, a minimized
   * window's tab asleep: 0.0.28).
   */
  readonly #committedPages = new WeakSet<WebContents>();
  /** The desk page the pointer is on, and whether in its top band or near its top, as main last told the shell (onDeskHover). */
  #deskHovered: { tabId: string; top: boolean; near: boolean } | null = null;
  /** The latest work on a tab's mask (set up, re-aim, clear): a still of the tab waits for it. */
  readonly #deskMaskWork = new Map<string, Promise<void>>();
  /** Pages whose masks came off, laying out at their own box until shown there (DeskMaskRelease), by tab. */
  readonly #deskReleases = new Map<string, DeskMaskRelease>();
  /** A masked page's mouse event is being re-sent at the page's own point: it goes to the page as it is. */
  #deskMaskForwarding = false;
  /** A page shown again under the pointer is being told the pointer left it (#releaseRestingPointer). */
  #releasingPointer = false;
  /** A live share guest's input is being sent to a page (sendLiveInput): it is the page's alone, not the host's. */
  #liveInput = false;
  /** The tabs a live share streams, with their pages' sizes on the shared desk: never put to sleep, woken if asleep, laid out (holdLiveTabs). */
  #liveHeld: ReadonlyMap<string, { width: number; height: number }> = new Map();
  /** The space a live share shares: Tidy leaves it be, as it does the space in front (holdLiveTabs). */
  #liveGroupId: string | null = null;
  /**
   * Tabs an extension holds (docs/extensions.md §5 `capture.hold`, and every tab it is capturing): never put to
   * sleep, archived or reset by Tidy, nor zoomed for the desk (the page at 100% while it is recorded); woken if
   * asleep, and laid out at its window's size while hidden (#layOutHeldPage). (holdExtensionTabs)
   */
  #extensionHeld: ReadonlySet<string> = new Set();
  /** The box main last drew each desk page's view at (setLayout), for an extension's `desk.state` while the view is down. */
  readonly #lastViewBoxes = new Map<string, ContentBounds>();
  #liveWaking = false;
  /** Held again while a wake was under way: one more pass follows it. */
  #liveHeldAgain = false;
  /** The size a held page is laid out at, as #layOutHeldPage last drew or read it (a hidden page keeps its layout). */
  readonly #liveDrawn = new WeakMap<WebContents, string>();
  /** Held pages not laid out for want of a view to draw them under, and the one there was then (#liveCover). */
  readonly #liveUnlaid = new Map<string, string>();
  /** The modifier keys down, as the keyboard last said: a mouse event reaching `before-mouse-event` carries none. */
  #deskModifiers: Array<"shift" | "control" | "alt" | "meta"> = [];
  /** The mouse buttons held on a masked page, so a re-sent move says it is a drag. */
  readonly #deskMaskButtons = new Set<"left" | "middle" | "right">();
  /** The cursor forced on a desk page while the grab key is held, and the CSS that forces it. */
  readonly #deskCursors = new Map<string, { cursor: string; key: Promise<string | null> }>();
  #deskBlurWatch = false;
  /** While true the tab views stay hidden so the chrome can paint over them. */
  #overlayActive = false;
  /**
   * Which overlay request is latest, and which prepared capture it may commit.
   * A lower can arrive while a raise is capturing or while its still is being
   * painted; stale commits must never hide the views under nothing.
   */
  #overlayRequest = 0;
  #overlayPreparedRequest: number | null = null;
  /**
   * The tab whose page is in element (HTML) fullscreen. Electron takes the
   * window native-fullscreen for it but leaves a child WebContentsView at its
   * old bounds, so #applyLayout stretches this one view over the whole
   * content box until the page leaves fullscreen.
   */
  #fullscreenTabId: string | null = null;
  /**
   * macOS animates the window into fullscreen, and isFullScreen() is already
   * true while it does. A page that leaves fullscreen before the window's
   * enter-full-screen has fired is stranded — the window comes back but the
   * page still believes it is fullscreen — so exits wait out the transition.
   */
  #windowFullScreenSettled = false;
  #fullscreenExitPending = false;
  /**
   * Whether the fullscreen page took the window into native fullscreen (as
   * opposed to finding it already there). Only then does losing the page —
   * its tab closed, suspended, or moved — give the window back; a page that
   * is gone can no longer leave for itself, and Electron does not do it.
   */
  #fullscreenTookWindow = false;
  #windowReleasePending = false;
  /** The Glance up: the one of the tab in use (#settleGlances). */
  #glance: ManagedGlance | null = null;
  /**
   * The Glances whose tab is not the one in use, by that tab's id (one to a
   * tab): down, their pages kept as they were, until the tab is in use again
   * (#settleGlances) — or goes, and its Glance with it (#dropGlanceOf).
   */
  readonly #hiddenGlances = new Map<string, ManagedGlance>();
  /**
   * The last trusted modifier click that no anchor claimed, held briefly so
   * the window.open it causes Glances instead of spawning a tab.
   */
  #glanceIntent: {
    webContentsId: number;
    source: ContentBounds;
    at: number;
  } | null = null;
  readonly #media = new Map<string, BrowserMediaInfo>();
  /** The one live background video currently composed into the sidebar card. */
  #mediaPreview: MediaPreviewPlacement | null = null;
  /** The tabs whose pages measure their media's loudness for the desk's rail (setMediaMeters). */
  #mediaMeters = new Set<string>();
  /**
   * The last pane a live tab was laid out in — the viewport its document
   * had there, which for a desk page zoomed for its size is its zoom's, not
   * its view's (DeskZoomState). A page composed into the sidebar keeps this
   * viewport (see #syncMediaPresentation), so the card's far narrower box
   * never reaches the document.
   */
  readonly #paneSizes = new Map<string, { width: number; height: number }>();
  /** Emulation overrides waiting for their view's own box to land again. */
  readonly #presentationReleases = new Map<string, NodeJS.Timeout>();
  /** The presentation currently installed on a tab, to avoid re-issuing it. */
  #presentation: InstalledPresentation | null = null;
  readonly #pendingMedia = new Map<
    string,
    { tab: ManagedTab; report: TabMediaReport }
  >();
  readonly #mediaRevealTimers = new Map<string, NodeJS.Timeout>();
  readonly #suppressedMedia = new Set<string>();
  readonly #pendingPermissions = new Map<string, HeldPermission>();
  readonly #pendingPasskeys = new Map<string, HeldPasskeyRequest>();
  readonly #authenticationPopups = new Map<
    number,
    { owner: ManagedTab; popup: AuthenticationPopupWindow }
  >();
  readonly #passkeySupport = new Map<string, TabPasskeySupport>();
  /**
   * Tabs whose current document was granted the camera, microphone, or
   * screen: what tells a call's live audio from a player's (see
   * BrowserMediaInfo.call). Cleared with the document.
   */
  readonly #capturingTabs = new Set<string>();
  /**
   * Tabs sharing the screen, in the order their shares began, as each page
   * reports it (@pistachio/shell-contracts/screen-share). A share belongs to
   * its document: it goes when the document does.
   */
  readonly #screenShares = new Map<string, TabScreenShareReport & { startedAt: number }>();
  readonly #downloads = new Map<string, BrowserDownload>();
  readonly #downloadItems = new Map<string, DownloadItem>();
  readonly #policyEvents: BrowserPolicyEvent[] = [];
  #findState: FindState = CLOSED_FIND;
  /** Searches given their words from outside the bar (`FindState.filled`): kept through a close, which resets the rest. */
  #findFills = 0;
  #findRequestId = 0;
  /** The last bare ⌘C a page let through, until its copy is accounted for (acceptEmptyCopy). */
  #copyKeystroke: { tabId: string; at: number } | null = null;
  /**
   * The smart find under way, if any (docs/smart-find.md): one session per
   * document, so a navigation or another tab starts a new one.
   */
  #smartFind: { tabId: string; session: SmartFindSession } | null = null;
  /**
   * The find session Chromium has open, if any. Electron's `findNext` option
   * is inverted from its name: `true` starts a new session for a query and
   * `false` steps through the session's matches. A request that steps a
   * session that does not exist (a fresh query, another tab, a page that
   * navigated since) is dropped without a `found-in-page` reply.
   */
  #findSession: { tabId: string; query: string } | null = null;

  constructor(
    window: BrowserWindow,
    onChange: () => void,
    onViewAdded: () => void = () => {},
    tabPreload = "",
    onGlanceChange: (glance: GlanceState | null) => void = () => {},
    onMediaChange: (media: BrowserMediaInfo[]) => void = () => {},
    policy = new BrowserPolicyStore("."),
    onBrowserControlsChange: (
      snapshot: BrowserControlsSnapshot,
    ) => void = () => {},
    onFindChange: (state: FindState) => void = () => {},
    touchIdConfigured = false,
    spaceStore = new SpaceStore("."),
    tabSessionStore = new TabSessionStore(
      ".",
      () => new Set(spaceStore.all().map((space) => space.id)),
    ),
    settings: () => DesktopSettings = () => DEFAULT_SETTINGS,
    onTabSwitcherInput: (
      event: Electron.Event,
      input: Electron.Input,
      source?: Electron.WebContents,
    ) => boolean = () => false,
    readAloud = new ReadAloudService(),
    onReadAloudChange: (jobs: ReadAloudStatus[]) => void = () => {},
    isFavoriteAnchor: (spaceId: string, anchorId: string) => boolean = () =>
      false,
    reader = new ReaderStore(),
    bookmarkArticle: (url: string, title: string) => Promise<void> = () =>
      Promise.reject(new Error("Bookmarks are unavailable.")),
    hooks: BrowserControllerHooks = {},
  ) {
    this.#window = window;
    this.#hooks = hooks;
    // Every publish goes through here, so the spaces (tab groups) are trued
    // up first (#reconcileTabGroups) whichever of a dozen paths closed or
    // moved a tab — and the current space with them, which the agent hears
    // of before the snapshot goes out (#notifyCurrentGroup).
    this.#onChange = () => {
      // (Held through a change made in several steps — a merge, a bring-down: it goes out once, whole, at the end.)
      if (this.#publishHeld > 0) {
        this.#publishOwed = true;
        return;
      }
      this.#reconcileOwed = false;
      probeSection("tabs.reconcile", () => this.#reconcileTabGroups());
      onChange();
    };
    this.#publishOnly = onChange;
    // Coming back to the window, macOS hands the keyboard to whichever view
    // last held it — a page hidden under the home page or an overlay
    // included. The hand-off runs once that restoration has settled.
    window.on("focus", () => {
      setImmediate(() => {
        if (!window.isDestroyed()) this.#handKeyboardToShell();
      });
    });
    this.#onViewAdded = onViewAdded;
    this.#tabPreload = tabPreloadOff ? "" : tabPreload;
    this.#onGlanceChange = onGlanceChange;
    this.#onMediaChange = onMediaChange;
    this.#policy = policy;
    this.#onBrowserControlsChange = onBrowserControlsChange;
    this.#onFindChange = onFindChange;
    this.#touchIdConfigured = touchIdConfigured;
    this.#spaceStore = spaceStore;
    this.#tabSessionStore = tabSessionStore;
    this.#settings = settings;
    this.#isFavoriteAnchor = isFavoriteAnchor;
    this.#onTabSwitcherInput = onTabSwitcherInput;
    this.#readAloud = readAloud;
    this.#lasting.push(this.#readAloud.onProgress((clip) => this.#readAloudProgress(clip)));
    this.#reader = reader;
    this.#bookmarkArticle = bookmarkArticle;
    this.#reader.setActions(this.#readerActions());
    this.#onReadAloudChange = onReadAloudChange;
    // The renderer re-reports its panes after a resize, but a fullscreen
    // page is sized from the window itself, so it must follow every step of
    // the native fullscreen transition rather than the shell's next frame.
    window.on("resize", () => {
      if (this.#fullscreenTabId !== null) this.#applyLayout();
      // (The switch: the pages that follow the window are placed now, for its new size — #followedBounds.)
      else if (RESIZE_MAIN_GEOMETRY && this.#layout.for !== undefined && this.#layout.views.some((view) => view.follow !== undefined)) this.#applyLayout();
    });
    this.#windowFullScreenSettled = window.isFullScreen();
    window.on("enter-full-screen", () => {
      this.#windowFullScreenSettled = true;
      if (this.#windowReleasePending) {
        this.#windowReleasePending = false;
        window.setFullScreen(false);
        return;
      }
      if (!this.#fullscreenExitPending) return;
      this.#fullscreenExitPending = false;
      this.#exitHtmlFullscreen();
    });
    // Leaving native fullscreen by the traffic light (rather than Escape in
    // the page) leaves the page believing it is still fullscreen: fully exit
    // so it goes back into its pane instead of covering the restored window.
    window.on("leave-full-screen", () => {
      this.#windowFullScreenSettled = false;
      this.#fullscreenExitPending = false;
      this.#windowReleasePending = false;
      this.#exitHtmlFullscreen();
    });
  }

  async initialize(): Promise<void> {
    this.#restoreDurableSession();
    this.#initialized = true;
    const spaceId = this.activeSpaceId();
    if (!this.#tabSessionStore.existed() && this.#listedTabIds(spaceId).length === 0) {
      // A fresh install — no session at all — opens on a space holding one
      // home tab, as its first window (docs/spaces.md §1); after this main
      // never makes a tab on its own. (A launch under Playwright is one: a
      // spec's first tab is this one.)
      await this.createTab(this.#homeUrl(), { spaceId, group: "current" });
    } else {
      // The current space as it was left: its tab in use, or its tab used
      // last, or nothing — an empty space (until 2026-10-09 a Profile with
      // no tab was given a home tab here). The window waits on this before
      // it shows; the restored page's own load must not hold it back. The
      // view exists and is laid out at once, and the page fills in when it
      // arrives.
      await this.#enterCurrentGroup(spaceId);
      this.#onChange();
    }
    this.#lifecycleTimer = setInterval(
      () => this.#suspendIdleTabs(),
      TAB_LIFECYCLE_SWEEP_MS,
    );
    this.#lifecycleTimer.unref();
  }

  shutdown(): void {
    if (this.#lifecycleTimer !== null) clearInterval(this.#lifecycleTimer);
    this.#lifecycleTimer = null;
    this.#gate.dispose();
    this.persistSession();
    this.#writtenAtShutDown = this.#tabSessionStore.flush();
    // The pages go with the window — the next one restores them from the
    // session just written, which nothing after this may write over. A page
    // left running would keep playing, and keep reporting to a controller
    // main has already let go of. What is still queued for one finds it gone,
    // as it does a closed tab's.
    this.#shutDown = true;
    for (const off of this.#lasting.splice(0)) off();
    for (const timer of this.#mediaRevealTimers.values()) clearTimeout(timer);
    this.#mediaRevealTimers.clear();
    for (const release of this.#deskReleases.values())
      if (release.timer !== null) clearTimeout(release.timer);
    const pages = [...this.#tabs.values()].map((tab) => tab.view.webContents);
    if (this.#glance !== null) pages.push(this.#glance.tab.view.webContents);
    // (A Glance down may have had its page close itself meanwhile: its view then has none.)
    for (const glance of this.#hiddenGlances.values()) {
      const page = glance.tab.view.webContents as WebContents | undefined;
      if (page !== undefined) pages.push(page);
    }
    this.#tabs.clear();
    this.#glance = null;
    this.#hiddenGlances.clear();
    this.#warmTab?.dispose();
    for (const page of pages) if (!page.isDestroyed()) page.close();
  }

  /** Repaint native view properties that cannot be expressed by renderer CSS. */
  refreshAppearance(): void {
    const appearance = this.#settings().appearance;
    const dark =
      appearance.scheme === "dark" ||
      (appearance.scheme === "system" && nativeTheme.shouldUseDarkColors);
    const background = dark ? "#202225" : "#f8f8f3";
    for (const tab of this.#tabs.values()) {
      // A fullscreen page keeps square corners until it leaves fullscreen.
      if (tab.info.id !== this.#fullscreenTabId)
        tab.view.setBorderRadius(appearance.radius);
      tab.view.setBackgroundColor(background);
    }
    for (const glance of [this.#glance, ...this.#hiddenGlances.values()]) {
      if (glance === null) continue;
      glance.tab.view.setBorderRadius(appearance.radius);
      glance.tab.view.setBackgroundColor(background);
    }
    // The glow is painted from the same palette and stops at the same corner
    // radius, so a theme change has to relight rather than wait for the run.
    this.#relightAgentGlow();
  }

  /**
   * The tab the agent is driving (@pistachio/shell-contracts/agent-glow `agentDrivenTabId`),
   * or null when it is not driving one here. While it is, the chrome traces
   * a highlight around that tab's pane (renderer/src/styles.css) and the page
   * inside takes that light on its own edges — the ring cannot reach in,
   * because a tab's WebContentsView covers its pane box exactly and nothing
   * the shell paints appears above a native view, so the spill is a
   * stylesheet injected into the page (@pistachio/shell-contracts/agent-glow).
   *
   * The light goes on the driven tab's page only, and only while that pane
   * is on screen: a person looking at another tab, or at the other pane of a
   * split, sees no light, and the page the agent is working in the
   * background is lit the moment they switch to it.
   *
   * Called on every publish, not just on the change: which pane is lit
   * follows the active tab and the split as they change under a running
   * agent.
   */
  setAgentGlow(tabId: string | null): void {
    this.#agentGlowTabId = tabId;
    this.#syncAgentGlow();
  }

  /** Light the driven tab if it is on screen, and darken everything else. */
  #syncAgentGlow(): void {
    const wanted = this.#agentGlowTabId;
    const visible = wanted !== null && this.#visibleTabIds().includes(wanted);
    for (const tabId of [...this.#glow.keys()])
      if (!visible || tabId !== wanted) this.#clearAgentGlow(tabId);
    if (!visible) return;
    const tab = this.#tabs.get(wanted);
    if (tab !== undefined) this.#applyAgentGlow(tab);
  }

  /** Re-inject the stylesheet wherever it is lit; the palette behind it moved. */
  #relightAgentGlow(): void {
    if (this.#agentGlowTabId === null) return;
    for (const tabId of [...this.#glow.keys()]) this.#clearAgentGlow(tabId);
    this.#syncAgentGlow();
  }

  #applyAgentGlow(tab: ManagedTab): void {
    const id = tab.info.id;
    // Already lit, or lighting: insertCSS is a round trip to the page.
    if (this.#glow.has(id) || tab.view.webContents.isDestroyed()) return;
    const token = ++this.#glowToken;
    const state = { token, key: null as string | null };
    this.#glow.set(id, state);
    const appearance = this.#settings().appearance;
    const css = agentGlowCss({
      colors: appearance.colors,
      radius: appearance.radius,
      delayMs: agentRingDelayMs(Date.now()),
    });
    void tab.view.webContents
      .insertCSS(css)
      .then((key) => {
        if (this.#glow.get(id) === state) {
          state.key = key;
          return;
        }
        // The run ended, or the pane went away, while the page was thinking.
        this.#removeInsertedCss(tab, key);
      })
      .catch(() => {
        // A page that will not take a stylesheet (a PDF, a crashed renderer)
        // simply keeps the ring around it and no light inside.
        if (this.#glow.get(id) === state) this.#glow.delete(id);
      });
  }

  #clearAgentGlow(tabId: string): void {
    const state = this.#glow.get(tabId);
    if (state === undefined) return;
    this.#glow.delete(tabId);
    const tab = this.#tabs.get(tabId);
    if (state.key !== null && tab !== undefined)
      this.#removeInsertedCss(tab, state.key);
  }

  /** The document the key belongs to may already be gone; that is not an error. */
  #removeInsertedCss(tab: ManagedTab, key: string): void {
    if (tab.view.webContents.isDestroyed()) return;
    void tab.view.webContents.removeInsertedCSS(key).catch(() => {});
  }

  /**
   * Run `capture` with the glow off. The agent reads the page through
   * `capturePage`, and a lit band around every edge is the app's own chrome
   * bleeding into what the model takes for the page. Suppressing costs one
   * frame; lifting and re-inserting the whole stylesheet would restart its
   * sweep on every screenshot.
   */
  async #withoutAgentGlow<T>(
    tab: ManagedTab,
    capture: () => Promise<T>,
  ): Promise<T> {
    if (!this.#glow.has(tab.info.id)) return capture();
    let key: string | null = null;
    try {
      key = await tab.view.webContents.insertCSS(AGENT_GLOW_SUPPRESS_CSS);
    } catch {
      // Nothing took; the shot keeps its glow rather than failing.
    }
    try {
      if (key !== null) await this.#settleFrame(tab);
      return await capture();
    } finally {
      if (key !== null) this.#removeInsertedCss(tab, key);
    }
  }

  /**
   * Wait for one painted frame. insertCSS resolves when the stylesheet is in
   * the document, which is a frame or two before the compositor has the
   * picture `capturePage` reads. Bounded, so a page that has stopped painting
   * costs the capture a moment rather than the whole call.
   */
  async #settleFrame(tab: ManagedTab): Promise<void> {
    if (tab.view.webContents.isDestroyed()) return;
    const painted = tab.view.webContents
      .executeJavaScript(
        "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => { resolve(null); })))",
      )
      .catch(() => null);
    await Promise.race([
      painted,
      new Promise((resolve) => setTimeout(resolve, FRAME_SETTLE_TIMEOUT_MS)),
    ]);
  }

  watchtowerSources(): { id: string; spaceId: string; contents: WebContents; visible: boolean; agentDriven: boolean }[] {
    // A hidden tab is the agent's research, never the person's reading.
    return [...this.#tabs.values()].filter((tab) => tab.info.kind === "human" && tab.info.hiddenFor === undefined && tab.extensionId === null && !tab.view.webContents.isDestroyed()).map((tab) => ({
      id: tab.info.id, spaceId: tab.info.spaceId, contents: tab.view.webContents,
      // Only the tab the agent is driving is not the person's reading; their
      // own tabs beside it still are.
      agentDriven: tab.info.id === this.#agentGlowTabId,
      visible: tab.info.id !== this.#agentGlowTabId && !this.#window.isDestroyed() && this.#window.isVisible() && this.#window.isFocused() && tab.view.getVisible(),
    }));
  }

  /** `runIsHere`: the run is the conversation of the space in front, as the hub has it — shown whatever tab it started on (run-scope.ts). */
  snapshot(run: ShellSnapshot["run"], sidebar: SidebarState, threads: ThreadListItem[] = [], runIsHere = false): ShellSnapshot {
    // While the agent is driving a tab the run belongs to that tab's space;
    // a thread that is paused, waiting, or finished is a conversation, not a
    // tab, and shows wherever the person is (including after its tab closed).
    const runTab = run === null || run.humanTabId === null ? undefined : this.#tabs.get(run.humanTabId);
    const scopedRun = runInView(run, runTab?.info.spaceId ?? null, this.activeSpaceId(), runIsHere) ? run : null;
    return {
      spaces: this.#spaceStore.all(),
      activeSpaceId: this.activeSpaceId(),
      tabs: this.tabs(),
      activeTabId: this.#activeTabId,
      currentGroupId: this.currentGroupId(),
      visibleTabIds: this.#visibleTabIds(),
      // Being woken: the desk's windows waiting their turn (#deskWakeQueue)
      // and every woken page not yet painted. A tab merely asleep is in
      // neither: `lifecycle: "suspended"`, drawn without "Waking…".
      wakingTabIds: [...new Set([...this.#waking.keys(), ...this.#deskWakeQueue])].filter(
        (tabId) => this.#tabInfo(tabId)?.spaceId === this.activeSpaceId(),
      ),
      hiddenTabs: this.hiddenTabs(),
      // Splits are the web's (docs/spaces.md §1): the desktop never shows one.
      secondaryTabId: null,
      splitMode: "single",
      splitGroups: [],
      tabGroups: this.tabGroups(),
      looseGroups: this.looseTabGroups(),
      anchorGroups: this.anchorTabGroups(),
      awaySpaces: this.#hooks.awaySpaces?.(this.activeSpaceId()) ?? [],
      run: scopedRun,
      threads,
      sidebar,
      screenShares: this.screenShares(),
    };
  }

  /** Every share, oldest first, in every Space, named after its tab as the tab is now. */
  screenShares(): ScreenShareInfo[] {
    return [...this.#screenShares].flatMap(([tabId, share]) => {
      const info = this.#tabInfo(tabId);
      return info === null
        ? []
        : [{ ...share, tabId, spaceId: info.spaceId, tabTitle: info.title, tabUrl: info.url, faviconUrl: info.faviconUrl }];
    });
  }

  /** Every tab, in the order the chrome lists them. */
  tabs(): BrowserTabInfo[] {
    const spaceId = this.activeSpaceId();
    return this.#tabOrder.flatMap((tabId) => {
      const info = this.#tabInfo(tabId);
      return info?.spaceId === spaceId ? [{ ...info, forcedFocus: info.forcedFocus === true }] : [];
    });
  }

  allTabs(): BrowserTabInfo[] {
    return this.#tabOrder.flatMap((tabId) => {
      const info = this.#tabInfo(tabId);
      return info === null ? [] : [{ ...info, forcedFocus: info.forcedFocus === true }];
    });
  }

  commandPaletteSnapshot(): CommandPaletteSnapshot {
    return {
      tabs: this.allTabs(),
      recentlyClosedTabs: this.#recentlyClosedTabs.map((tab) => ({ ...tab })),
      clipboardUrl: pasteAndGoUrl(clipboard.readText()),
    };
  }

  /**
   * The switcher's cards: the current Space's tabs, the active one first,
   * then in the order they were last visited, at most `limit`. Each carries
   * the thumbnail main last took of it; captures taken now follow as
   * TabSwitcherThumbnail events, the first round briefly awaited so a
   * quick opening paints real pages rather than placeholders, and further
   * rounds keep the cards live until endTabSwitcher().
   */
  async tabSwitcherPreviews(limit = TAB_SWITCHER_LIMIT): Promise<TabSwitcherPreview[]> {
    const spaceId = this.activeSpaceId();
    const active = this.#activeTabId;
    const history = this.#recentTabIdsBySpace.get(spaceId) ?? [];
    if (active !== null) this.#recentTabIdsBySpace.set(spaceId, recordTabVisit(history, active));
    const tabIds = this.#tabSwitcherOrder(spaceId).slice(0, Math.max(0, Math.min(TAB_SWITCHER_LIMIT, limit)));
    const serial = ++this.#switcherCaptureSerial;
    this.#switcherCapture = { serial, tabIds };
    const firstRound = this.#captureSwitcherRound(serial, tabIds, true);
    await Promise.race([firstRound, new Promise((resolve) => setTimeout(resolve, SWITCHER_FIRST_CAPTURE_MS))]);
    void firstRound.then(() => this.#keepSwitcherLive(serial));
    return tabIds.flatMap((tabId) => {
      const info = this.#tabInfo(tabId);
      return info === null ? [] : [{ tab: { ...info }, dataUrl: this.#tabThumbnails.get(tabId) ?? null }];
    });
  }

  /** How many tabs the switcher would show; it opens only for two or more. */
  tabSwitcherCandidateCount(): number {
    return this.#tabSwitcherOrder(this.activeSpaceId()).length;
  }

  /** The switcher closed: stop capturing its cards. */
  endTabSwitcher(): void {
    this.#switcherCapture = null;
  }

  /** Active tab, then visit order, then the never-visited by last activity. */
  #tabSwitcherOrder(spaceId: string): string[] {
    const listed = (tabId: string) => {
      const info = this.#tabInfo(tabId);
      return info !== null && info.spaceId === spaceId && !info.unlisted;
    };
    const active = this.#activeTabId !== null && listed(this.#activeTabId) ? [this.#activeTabId] : [];
    const visited = (this.#recentTabIdsBySpace.get(spaceId) ?? []).filter(listed);
    const seen = new Set([...active, ...visited]);
    const rest = this.#spaceTabIds(spaceId)
      .filter((tabId) => !seen.has(tabId) && listed(tabId))
      .sort((left, right) => (this.#tabInfo(right)?.lastActiveAt ?? 0) - (this.#tabInfo(left)?.lastActiveAt ?? 0));
    return [...new Set([...active, ...visited, ...rest])];
  }

  async #captureSwitcherRound(serial: number, tabIds: readonly string[], first: boolean): Promise<void> {
    await Promise.all(
      tabIds.map(async (tabId) => {
        const tab = this.#tabs.get(tabId);
        if (tab === undefined) return;
        const dataUrl = await this.#captureTabThumbnail(tab, first);
        if (dataUrl === null || !this.#tabs.has(tabId)) return;
        const previous = this.#tabThumbnails.get(tabId);
        this.#tabThumbnails.set(tabId, dataUrl);
        if (this.#switcherCapture?.serial === serial && previous !== dataUrl)
          this.#hooks.onTabSwitcherThumbnail?.({ tabId, dataUrl });
      }),
    );
  }

  async #keepSwitcherLive(serial: number): Promise<void> {
    while (this.#switcherCapture?.serial === serial) {
      await new Promise((resolve) => setTimeout(resolve, SWITCHER_LIVE_CAPTURE_MS));
      const capture = this.#switcherCapture;
      if (capture?.serial !== serial) return;
      await this.#captureSwitcherRound(serial, capture.tabIds, false);
    }
  }

  /**
   * A thumbnail-sized JPEG of the page as it is now. Background pages are
   * drawn for the capture without being told they are visible (no
   * visibilitychange, no resumed video); only the first round, if that
   * yields nothing, falls back to a capture that briefly shows the page.
   */
  async #captureTabThumbnail(tab: ManagedTab, allowShow: boolean): Promise<string | null> {
    const contents = tab.view.webContents;
    // The shell draws the home page and the brief itself; the view has nothing to show.
    if (contents.isDestroyed() || isShellPageUrl(tab.info.url)) return null;
    try {
      let image = await pictureOf(contents, { stayHidden: true });
      if (image === null && allowShow) image = await pictureOf(contents);
      if (image === null) return null;
      // Never wider than the card at 2×, and never wider than the view's
      // CSS box, which a HiDPI capture exceeds by the scale factor.
      const width = Math.min(SWITCHER_THUMBNAIL_WIDTH, tab.view.getBounds().width || SWITCHER_THUMBNAIL_WIDTH);
      return `data:image/jpeg;base64,${fitStillToView(image, width).toJPEG(80).toString("base64")}`;
    } catch {
      // A loading, crashed, or GPU-unavailable page keeps its last thumbnail, or the designed fallback card.
      return null;
    }
  }

  activeSpaceId(): string {
    return this.#spaceStore.activeId();
  }

  /**
   * The Space's persistent session, configured (protocol handler, download
   * and permission hooks) whether or not a tab has opened in it yet. The
   * sync service attaches its cookie capture through `onSessionCreated`,
   * which fires the first time a session is configured.
   */
  sessionFor(spaceId: string): Session {
    const partition = spacePartition(spaceId);
    const target = session.fromPartition(partition);
    this.#configureSession(target, "human", spaceId, partition);
    return target;
  }

  /**
   * The Space's session with its proxy rules applied (`prepareSpaceSession`
   * awaited), for bulk cookie writers that run before any view exists: a
   * browser import, a fork's cookie copy.
   */
  async prepareSpaceSession(spaceId: string): Promise<Session> {
    const target = this.sessionFor(spaceId);
    await this.#hooks.prepareSpaceSession?.(
      target,
      spaceId,
      "human",
      spacePartition(spaceId),
    );
    return target;
  }

  /** Hold page loads in the Space until `markSessionReady` (§10.2 hydration gate). */
  markSessionHydrating(spaceId: string): void {
    this.#gate.markHydrating(spaceId);
  }

  /** The Space's jar is settled: every held load and navigation replays in order. */
  markSessionReady(spaceId: string): void {
    this.#gate.markReady(spaceId);
  }

  isSessionHydrating(spaceId: string): boolean {
    return this.#gate.isHydrating(spaceId);
  }

  /** Spaces whose hydration completed at least once. */
  get sessionReadySpaces(): ReadonlySet<string> {
    return this.#gate.readySpaces;
  }

  /** Reload every live human page in the Space, so it picks up a changed jar. */
  reloadSpace(spaceId: string): void {
    for (const tab of this.#tabs.values()) {
      if (tab.info.spaceId !== spaceId || tab.info.kind !== "human") continue;
      const contents = tab.view.webContents;
      this.#gate.run(spaceId, () => {
        if (!contents.isDestroyed()) contents.reload();
      });
    }
  }

  /**
   * Rebuild one Profile's (Space's) human tabs, order, and spaces from a
   * restore point another device published (§10.2 Pull/Merge). `replace`
   * closes the Profile's current listed human tabs first, and its spaces
   * with them; `merge` keeps them and adds what the restore point has that
   * this Profile does not — an empty space only when its id is not here.
   * Agent tabs and unlisted working tabs are never touched. Mirrors what
   * #restoreDurableSession does at startup for the saved file, splits
   * folded away as there (foldSplitGroups).
   */
  async applyDurableSession(
    durable: DurableTabSession,
    spaceId: string,
    mode: DurableSessionApplyMode = "replace",
  ): Promise<void> {
    if (this.#spaceStore.get(spaceId) === null) throw new Error("unknown Space");
    const read = foldSplitGroups(
      sanitizeTabSession(durable, new Set([spaceId])).spaces[spaceId] ?? {
        tabs: [],
        activeTabId: null,
        recentTabIds: [],
        splitGroups: [],
      },
      { keep: (groupId) => this.#holdsWhatIsTheirs(groupId) },
    );
    // A space that is away here stays in its file, the newer copy: the restore point's own of it — another device's,
    // or an older one — is left out, tabs and all. Brought in, the space would be here and away at once, and
    // bringing it back would find it "here already" and let the file's copy go (main/away-spaces.ts #back).
    const away = this.#hooks.awayHeld?.();
    const saved = away === undefined ? read : withoutAway(read, away);
    const activeSpace = this.activeSpaceId() === spaceId;
    if (mode === "replace") {
      if (activeSpace && this.#glance !== null) this.#discardGlance();
      for (const tabId of this.#spaceTabIds(spaceId)) {
        const info = this.#tabInfo(tabId);
        if (info === null || info.kind !== "human" || info.unlisted) continue;
        this.#discardTab(tabId);
      }
      // The Profile's spaces are the restore point's now, empty ones too:
      // those of the person's that this Mac kept empty go with its tabs.
      // (A space's Stack and conversation are kept by its id, and come back
      // with a space of that id.)
      this.#setTabGroups([...this.#tabGroups.values()].filter((group) => this.#spaceOf(group.id) !== spaceId));
      this.#currentGroupBySpace.delete(spaceId);
    }
    const openUrls = new Set(
      this.#spaceTabIds(spaceId).map((tabId) => this.#tabInfo(tabId)?.url ?? ""),
    );
    // (One page per entry, anchored or linked: an anchor or a link merged in for an entry open here already — or
    // claimed by a tab merged in before it — is not taken, and that tab comes in as a plain one: ./spaces
    // claimIncomingEntries. Until 2026-10-14 only links were checked here.)
    const entriesOpen = new Set(
      this.#spaceTabIds(spaceId).flatMap((tabId) => {
        const info = this.#tabInfo(tabId);
        return [info?.anchorId ?? null, info?.linkedAnchorId ?? null].filter((anchorId): anchorId is string => anchorId !== null);
      }),
    );
    const incoming = claimIncomingEntries(
      saved.tabs.filter((tab) => this.#tabInfo(tab.id) === null && !(mode === "merge" && openUrls.has(tab.url))),
      entriesOpen,
    );
    const added = new Set<string>();
    for (const tab of incoming) {
      added.add(tab.id);
      const linkedAnchorId = tab.linkedAnchorId;
      if (tab.resume) this.#pageResume.set(tab.id, tab.resume);
      this.#dormantTabs.set(tab.id, {
        info: {
          id: tab.id,
          spaceId,
          title: tab.title,
          url: tab.url,
          faviconUrl: tab.faviconUrl,
          loading: false,
          canGoBack: false,
          canGoForward: false,
          kind: "human",
          runId: null,
          anchorId: tab.anchorId,
          ...(linkedAnchorId === undefined ? {} : { linkedAnchorId }),
          lifecycle: "suspended",
          lastActiveAt: tab.lastActiveAt,
          unlisted: false,
        },
        history: tab.history ?? null,
      });
      this.#tabOrder.push(tab.id);
    }
    const validIds = new Set(this.#spaceTabIds(spaceId));
    if (mode === "replace") {
      const recents = saved.recentTabIds.filter((tabId) => validIds.has(tabId));
      this.#recentTabIdsBySpace.set(
        spaceId,
        recents.length > 0
          ? recents
          : [...validIds].sort(
              (left, right) =>
                (this.#tabInfo(right)?.lastActiveAt ?? 0) -
                (this.#tabInfo(left)?.lastActiveAt ?? 0),
            ),
      );
      if (saved.activeTabId !== null && validIds.has(saved.activeTabId))
        this.#lastActiveTabBySpace.set(spaceId, saved.activeTabId);
      else this.#lastActiveTabBySpace.delete(spaceId);
    }
    const restored: TabGroupInfo[] = [];
    for (const group of saved.tabGroups ?? []) {
      if (this.#tabGroups.has(group.id)) continue;
      const tabIds = group.tabIds.filter((tabId) => validIds.has(tabId) && (mode === "replace" || added.has(tabId)));
      // An empty space comes as itself; a loose tab's or a page's is its tab's, and without it is nothing.
      if (tabIds.length === 0 && (group.tabIds.length > 0 || group.loose === true || group.anchorId !== undefined)) continue;
      restored.push({ ...group, tabIds });
    }
    if (restored.length > 0) this.#setTabGroups([...this.#tabGroups.values(), ...restored], spaceId);
    if (mode === "replace" && saved.currentGroupId !== undefined && this.#tabGroups.has(saved.currentGroupId))
      this.#setCurrentGroup(spaceId, saved.currentGroupId);
    // Every tab a space, the current one settled, before anything is shown.
    this.#reconcileTabGroups();
    if (activeSpace) {
      const current = this.#activeTabId;
      const currentHolds =
        current !== null && this.#tabInfo(current)?.spaceId === spaceId;
      // (Until 2026-10-09 a Profile left with nothing was given a home tab here: it keeps or gets an empty space now.)
      if (!currentHolds) await this.#enterCurrentGroup(spaceId);
      this.#applyLayout();
      this.#emitBrowserControls();
    }
    this.#onChange();
    this.persistSession();
  }

  /** Drop a tab without remembering it or choosing a successor (applyDurableSession). */
  #discardTab(tabId: string): void {
    this.#pageResume.delete(tabId);
    this.#tabZoom.delete(tabId);
    this.#lastViewBoxes.delete(tabId);
    const tab = this.#tabs.get(tabId);
    const info = tab?.info ?? this.#dormantTabs.get(tabId)?.info;
    if (info === undefined) return;
    this.#dropGlanceOf(tabId);
    if (tab !== undefined) {
      this.#cancelPermissionsForTab(tabId);
      this.#cancelPasskeysForTab(tabId);
      this.#passkeySupport.delete(tabId);
      this.#capturingTabs.delete(tabId);
      this.#screenShares.delete(tabId);
      this.#forgetWake(tabId);
      this.#paneSizes.delete(tabId);
      this.#cancelPresentationRelease(tabId);
      this.#removeMedia(tabId);
      this.#readAloudTabGone(tabId, "closed");
      this.#releaseFullscreen(tabId);
      this.#window.contentView.removeChildView(tab.view);
      if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
      this.#tabs.delete(tabId);
    } else {
      this.#dormantTabs.delete(tabId);
    }
    const orderIndex = this.#tabOrder.indexOf(tabId);
    if (orderIndex >= 0) this.#tabOrder.splice(orderIndex, 1);
    this.#recentTabIdsBySpace.set(
      info.spaceId,
      (this.#recentTabIdsBySpace.get(info.spaceId) ?? []).filter(
        (candidate) => candidate !== tabId,
      ),
    );
    if (this.#lastActiveTabBySpace.get(info.spaceId) === tabId)
      this.#lastActiveTabBySpace.delete(info.spaceId);
    if (this.#activeTabId === tabId) this.#activeTabId = null;
  }

  readonly #pageResume = new Map<string, PageResumeState>();

  clearPageResume(): void {
    this.#pageResume.clear();
    this.persistSession();
  }

  acceptPageResume(contentsId: number, value: unknown): void {
    const tab = [...this.#tabs.values()].find(candidate => viewContentsId(candidate.view) === contentsId);
    if (!tab || tab.info.kind !== "human" || tab.info.unlisted) return;
    const state = sanitizePageResume(value, tab.view.webContents.getURL());
    const previous = this.#pageResume.get(tab.info.id);
    if (!state || JSON.stringify(state) === JSON.stringify(previous)) return;
    this.#pageResume.set(tab.info.id, state);
    // What was typed is saved at once. Where the page is scrolled to rides with the next save of anything, and by
    // itself asks for one only every few seconds: a page being read reports several times in every two (the
    // preload's 600 ms), and each save rebuilds every Profile's session, writes the file and publishes the whole
    // of it, sealed, to the person's other devices. (Until 2026-12-22 each report did all of that.)
    if (!onlyScrolled(previous, state)) {
      this.persistSession();
      return;
    }
    if (this.#scrollSaveTimer !== null || this.#shutDown) return;
    this.#scrollSaveTimer = setTimeout(() => {
      this.#scrollSaveTimer = null;
      this.persistSession();
    }, SCROLL_SAVE_DELAY_MS);
    this.#scrollSaveTimer.unref?.();
  }

  /**
   * The session saved once a burst of changes is over — what publishing asks for, many times a second while pages
   * load — rather than rebuilt for every publish: built and written together a moment after the first change, which
   * is when the store's own timer wrote it before (tab-session-store.ts WRITE_DELAY_MS). (perfFlag
   * "lazy-session-save"; off, every publish rebuilds the session and the store writes it 120 ms later, as before.)
   */
  persistSessionSoon(): void {
    if (!this.#lazySessionSave) {
      this.persistSession();
      return;
    }
    if (this.#persistTimer !== null || this.#shutDown) return;
    this.#persistTimer = setTimeout(() => {
      this.#persistTimer = null;
      this.persistSession();
      this.#tabSessionStore.flush();
    }, SESSION_SAVE_DELAY_MS);
    this.#persistTimer.unref?.();
  }

  persistSession(): void {
    if (this.#persistTimer !== null) {
      clearTimeout(this.#persistTimer);
      this.#persistTimer = null;
    }
    // (Every save carries where each page is scrolled to: one waiting to be asked for is not needed.)
    if (this.#scrollSaveTimer !== null) {
      clearTimeout(this.#scrollSaveTimer);
      this.#scrollSaveTimer = null;
    }
    if (this.#shutDown) return;
    for (const id of this.#pageResume.keys()) if (this.#tabInfo(id) === null) this.#pageResume.delete(id);
    const spaces: DurableTabSession["spaces"] = {};
    for (const space of this.#spaceStore.all()) {
      const tabs = this.#spaceTabIds(space.id).flatMap((tabId) => {
        const tab = this.#durableTabOf(tabId);
        return tab === null ? [] : [tab];
      });
      const tabGroups = [...this.tabGroups(space.id), ...this.looseTabGroups(space.id), ...this.anchorTabGroups(space.id)];
      // A Profile with spaces is kept even with no tabs (since 2026-10-09): an empty space is the person's.
      if (tabs.length === 0 && tabGroups.length === 0) continue;
      const ids = new Set(tabs.map((tab) => tab.id));
      const current = this.#currentGroupBySpace.get(space.id);
      const currentGroup = tabGroups.find((group) => group.id === current);
      const remembered = this.#lastActiveTabBySpace.get(space.id);
      spaces[space.id] = {
        tabs,
        // (An empty space in front has no tab in use; an older build reading this falls back to the first tab.)
        activeTabId: remembered !== undefined && ids.has(remembered) ? remembered : currentGroup !== undefined && currentGroup.tabIds.length === 0 ? null : (tabs[0]?.id ?? null),
        recentTabIds: (this.#recentTabIdsBySpace.get(space.id) ?? []).filter(
          (tabId) => ids.has(tabId),
        ),
        // Splits are the web's since 2026-10-09: a desktop session never holds one (foldSplitGroups).
        splitGroups: [],
        tabGroups,
        ...(currentGroup === undefined ? {} : { currentGroupId: currentGroup.id }),
      };
    }
    probeSection("tabs.sessionSave", () => this.#tabSessionStore.save({ version: TAB_SESSION_VERSION, spaces }));
  }

  /**
   * The saved session, read once at launch: each Profile's (Space's) tabs
   * asleep, its spaces with their Profile (the nesting key) — empty ones
   * among them — and its splits folded into spaces (foldSplitGroups). The
   * current space is the saved one if it is still a space of that Profile;
   * otherwise the reconcile that follows settles one (the space of the
   * saved tab in use, else of the tab used last), so none is ever dangling.
   */
  #restoreDurableSession(): void {
    const durable = this.#tabSessionStore.get();
    const seen = new Set<string>();
    const folded: string[] = [];
    for (const [spaceId, stored] of Object.entries(durable.spaces)) {
      if (this.#spaceStore.get(spaceId) === null) continue;
      const saved = foldSplitGroups(stored, { keep: (groupId) => this.#holdsWhatIsTheirs(groupId) });
      for (const tab of saved.tabs) {
        if (seen.has(tab.id)) continue;
        seen.add(tab.id);
        if (tab.resume) this.#pageResume.set(tab.id, tab.resume);
        const info: BrowserTabInfo = {
          id: tab.id,
          spaceId,
          title: tab.title,
          url: tab.url,
          faviconUrl: tab.faviconUrl,
          loading: false,
          canGoBack: false,
          canGoForward: false,
          kind: "human",
          runId: null,
          anchorId: tab.anchorId,
          ...(tab.linkedAnchorId === undefined ? {} : { linkedAnchorId: tab.linkedAnchorId }),
          ...(tab.extensionId === undefined ? {} : { extensionId: tab.extensionId }),
          lifecycle: "suspended",
          lastActiveAt: tab.lastActiveAt,
          unlisted: false,
        };
        this.#dormantTabs.set(tab.id, { info, history: tab.history ?? null });
        this.#tabOrder.push(tab.id);
      }
      const validIds = new Set(this.#spaceTabIds(spaceId));
      if (saved.activeTabId !== null && validIds.has(saved.activeTabId)) {
        this.#lastActiveTabBySpace.set(spaceId, saved.activeTabId);
      }
      const recents = saved.recentTabIds.filter((tabId) => validIds.has(tabId));
      this.#recentTabIdsBySpace.set(
        spaceId,
        recents.length > 0
          ? recents
          : [...validIds].sort(
              (left, right) =>
                (this.#tabInfo(right)?.lastActiveAt ?? 0) -
                (this.#tabInfo(left)?.lastActiveAt ?? 0),
            ),
      );
      const was = new Set((stored.tabGroups ?? []).map((group) => group.id));
      const groups = (saved.tabGroups ?? []).filter((group) => !this.#tabGroups.has(group.id)).map((group) => ({ ...group, tabIds: [...group.tabIds] }));
      this.#setTabGroups([...this.#tabGroups.values(), ...groups], spaceId);
      folded.push(...groups.filter((group) => !was.has(group.id)).map((group) => group.id));
      if (saved.currentGroupId !== undefined && this.#tabGroups.has(saved.currentGroupId)) this.#setCurrentGroup(spaceId, saved.currentGroupId);
    }
    this.#reconcileTabGroups();
    // A split folded into a space is named once, as a space made by hand is.
    for (const groupId of folded) {
      const group = this.#tabGroups.get(groupId);
      if (group !== undefined && group.loose !== true && group.anchorId === undefined && group.tabIds.length > 0) this.#nameTabGroup(group);
    }
  }

  #tabInfo(tabId: string): BrowserTabInfo | null {
    return (
      this.#tabs.get(tabId)?.info ?? this.#dormantTabs.get(tabId)?.info ?? null
    );
  }

  #spaceTabIds(spaceId: string): string[] {
    return this.#tabOrder.filter(
      (tabId) => this.#tabInfo(tabId)?.spaceId === spaceId,
    );
  }

  /** The Profile's (Space's) listed tabs — a person's, in a space — in row order. */
  #listedTabIds(spaceId: string): string[] {
    return this.#spaceTabIds(spaceId).filter((tabId) => {
      const info = this.#tabInfo(tabId);
      return info !== null && info.kind === "human" && !info.unlisted;
    });
  }

  /** The Profile's most recently visited surviving listed tab, else its first in sidebar order. */
  #lastVisitedTabId(spaceId: string): string | undefined {
    const listed = new Set(this.#listedTabIds(spaceId));
    return (this.#recentTabIdsBySpace.get(spaceId) ?? []).find((tabId) => listed.has(tabId)) ?? [...listed][0];
  }

  /**
   * Make sure the tab has a live view. A sleeping tab's view is created
   * here; whether the call also waits for its page to LOAD is `awaitLoad`
   * (see #createManagedTab). A switch the person is watching must not: the
   * view is shown at once and the page fills it in, the way a browser shows
   * a reloading tab. (Until 2026-10-09 every pane of the tab's split view
   * was woken with it: the desktop has no splits now.)
   */
  async #hydrateTabAndGroup(
    tabId: string,
    options: { awaitLoad?: boolean } = {},
  ): Promise<void> {
    await this.#ensureLiveTab(tabId, options);
  }

  async #ensureLiveTab(
    tabId: string,
    options: { awaitLoad?: boolean; muted?: boolean } = {},
  ): Promise<ManagedTab> {
    const live = this.#tabs.get(tabId);
    if (live !== undefined) return live;
    // Two quick presses on one sleeping tab must not build it two views: the
    // dormant entry stays until the view exists, so the second request would
    // otherwise start a wake of its own.
    const waking = this.#wakeInFlight.get(tabId);
    if (waking !== undefined) return waking;
    const dormant = this.#dormantTabs.get(tabId);
    if (dormant === undefined) throw new Error(`unknown tab ${tabId}`);
    const wake = this.#createManagedTab({
      url: dormant.info.url,
      kind: "human",
      runId: null,
      spaceId: dormant.info.spaceId,
      activate: false,
      anchorId: dormant.info.anchorId,
      restoredInfo: dormant.info,
      history: dormant.history,
      awaitLoad: options.awaitLoad,
      muted: options.muted,
    }).then(() => this.#requireTab(tabId));
    this.#wakeInFlight.set(tabId, wake);
    try {
      return await wake;
    } finally {
      this.#wakeInFlight.delete(tabId);
    }
  }

  /** The woken view stays hidden behind the pane's placeholder until #endWake. */
  #beginWake(tabId: string): void {
    this.#forgetWake(tabId);
    const timer = setTimeout(() => this.#endWake(tabId), WAKE_REVEAL_TIMEOUT_MS);
    timer.unref?.();
    this.#waking.set(tabId, timer);
  }

  /** Drop the wake without a layout pass: the tab is going away or asleep again. */
  #forgetWake(tabId: string): boolean {
    const timer = this.#waking.get(tabId);
    if (timer === undefined) return false;
    clearTimeout(timer);
    this.#waking.delete(tabId);
    // The desk's next sleeping window may wake now: this one is done, painted or not.
    if (this.#deskWaking === tabId) {
      this.#deskWaking = null;
      queueMicrotask(() => this.#pumpDeskWakes());
    }
    return true;
  }

  /** The page has something to show: reveal the view and take the placeholder down. */
  #endWake(tabId: string): void {
    if (!this.#forgetWake(tabId)) return;
    this.#applyLayout();
    this.#onChange();
  }

  /**
   * Wake the desk's next sleeping window (docs/spaces.md §2, "Waking"): the
   * desk asked for these (DeskState.live), the window in use first, and
   * they wake ONE AT A TIME, each once the one before has painted
   * (#forgetWake, from #endWake or its timeout) — a cold desk of eight
   * windows is a page at a time, not eight. A window no longer on the desk,
   * or awake already, is passed over.
   */
  #pumpDeskWakes(): void {
    if (this.#deskWaking !== null) return;
    const desk = this.#desk;
    while (this.#deskWakeQueue.length > 0) {
      const tabId = this.#deskWakeQueue.shift()!;
      if (desk === null || !desk.tabIds.includes(tabId) || !this.#dormantTabs.has(tabId) || this.#wakeInFlight.has(tabId)) continue;
      this.#deskWaking = tabId;
      void this.#ensureLiveTab(tabId, { awaitLoad: false }).catch(() => {
        // It could not wake (gone meanwhile): the next one may.
        if (this.#deskWaking !== tabId) return;
        this.#deskWaking = null;
        this.#pumpDeskWakes();
      });
      // A view that never began waking (made live another way meanwhile) holds up nothing.
      if (!this.#waking.has(tabId) && !this.#wakeInFlight.has(tabId) && this.#tabs.has(tabId)) {
        this.#deskWaking = null;
        continue;
      }
      return;
    }
  }

  /**
   * The woken document is ready. dom-ready is a frame or two before the
   * compositor has drawn it, so wait for one painted frame (bounded, as the
   * still capture does) before the view replaces the placeholder — swapping
   * on dom-ready itself would show a white flash where the placeholder was.
   */
  async #revealWoken(tab: ManagedTab): Promise<void> {
    if (!this.#waking.has(tab.info.id)) return;
    await this.#settleFrame(tab);
    this.#endWake(tab.info.id);
  }

  /**
   * Forced focus (./forced-focus.ts). A suspended tab keeps the flag and
   * takes it up again when it wakes.
   */
  async setForcedFocus(tabId: string, enabled: boolean): Promise<void> {
    const tab = this.#tabs.get(tabId);
    const info = tab?.info ?? this.#dormantTabs.get(tabId)?.info;
    if (info === undefined) throw new Error("unknown tab");
    if ((info.forcedFocus === true) === enabled) return;
    info.forcedFocus = enabled;
    this.#onChange();
    if (tab !== undefined) await this.#applyForcedFocus(tab);
  }

  async #applyForcedFocus(tab: ManagedTab): Promise<void> {
    const enabled = tab.info.forcedFocus === true;
    try {
      await setFocusEmulation(tab.view.webContents, enabled);
    } catch (error) {
      // Nothing is holding the page up, so the chrome must not say otherwise.
      if (enabled && tab.info.forcedFocus === true) {
        tab.info.forcedFocus = false;
        this.#publishManagedTab(tab);
      }
      throw error;
    }
  }

  /**
   * `evenPlaying`: what the page plays does not keep it awake — a page woken
   * for its picture alone (#sleepPreviewed), muted, plays only what it
   * started itself.
   */
  async suspendTab(tabId: string, options: { evenPlaying?: boolean } = {}): Promise<void> {
    const tab = this.#tabs.get(tabId);
    if (
      tab === undefined ||
      tab.info.kind !== "human" ||
      (this.#visibleTabIds().includes(tabId) || (this.#media.has(tabId) && options.evenPlaying !== true)) ||
      // Sleep would end the share without a word to the people watching it.
      this.#screenShares.has(tabId) ||
      // A desk shows several pages besides the active one: none of them is
      // idle — nor is a window of one that is drawn for now (covered,
      // minimized, under an overlay), whose page is not in the layout.
      this.#layout.views.some((view) => view.tabId === tabId) ||
      this.#desk?.tabIds.includes(tabId) === true ||
      // Guests are watching it live (docs/live-share.md §6.1), whatever space is in front.
      this.#liveHeld.has(tabId) ||
      // An extension records it, or holds it to (docs/extensions.md §5 `capture.hold`).
      this.#extensionHeld.has(tabId)
    )
      return;
    this.#cancelPermissionsForTab(tabId);
    this.#cancelPasskeysForTab(tabId);
    this.#passkeySupport.delete(tabId);
    this.#capturingTabs.delete(tabId);
    this.#forgetWake(tabId);
    this.#paneSizes.delete(tabId);
    this.#cancelPresentationRelease(tabId);
    this.#removeMedia(tabId);
    this.#readAloudTabGone(tabId, "suspended");
    this.#releaseFullscreen(tabId);
    // (A crashed page's tab sleeps as any other: it wakes with a new page.)
    const { crashed: _crashed, ...kept } = tab.info;
    const info: BrowserTabInfo = {
      ...kept,
      loading: false,
      canGoBack: false,
      canGoForward: false,
      lifecycle: "suspended",
    };
    this.#tabs.delete(tabId);
    // The page goes with its process, its stack and state do not: the tab
    // wakes where it was, scrolled where it was, with what was typed.
    this.#dormantTabs.set(tabId, {
      info,
      history: captureTabHistory(tab.view.webContents, true) ?? tab.history,
    });
    tab.view.setVisible(false);
    this.#window.contentView.removeChildView(tab.view);
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
    this.#onChange();
  }

  #suspendIdleTabs(now = Date.now()): void {
    for (const tab of this.#tabs.values()) {
      const { kind, lastActiveAt, spaceId, anchorId, linkedAnchorId, forcedFocus } = tab.info;
      // Idle since it was chosen — or, since 2026-12-09, since it went out of sight, if later (IDLE_FROM_HIDDEN).
      const outOfSight = IDLE_FROM_HIDDEN ? this.#outOfSightSince(tab, now) : lastActiveAt;
      if (
        kind !== "human" ||
        // An agent's hidden tab closes with its conversation instead: it is never activated, so it would look idle while in use.
        tab.info.hiddenFor !== undefined ||
        // Kept running in the background on purpose.
        forcedFocus === true ||
        outOfSight === null ||
        now - Math.max(lastActiveAt, outOfSight) < TAB_IDLE_SUSPEND_MS ||
        (anchorId !== null && this.#isFavoriteAnchor(spaceId, anchorId)) ||
        // (A favorite's page brought into a space is still the favorite's: kept as awake as its own page would be.)
        (linkedAnchorId !== undefined && this.#isFavoriteAnchor(spaceId, linkedAnchorId))
      )
        continue;
      void this.suspendTab(tab.info.id);
    }
    if (MEMORY_SAVER) void this.#saveMemory();
    if (TAB_TRIM) void this.#trimOutOfSight(now);
    if (TAB_FREEZE) this.#freezeOutOfSight(now);
  }

  /**
   * Each tab out of sight for FREEZE_HIDDEN_MS is frozen (tab-rest.ts
   * freezePage) — not one on the desk, even covered, whose still main may
   * take, nor one anything is heard from or held for.
   */
  #freezeOutOfSight(now: number): void {
    for (const tab of this.#tabs.values()) {
      if (this.#frozen.has(tab.view) || !this.#restsForMemory(tab)) continue;
      const since = this.#outOfSightSince(tab, now);
      if (since === null || now - since < FREEZE_HIDDEN_MS || tab.info.loading) continue;
      this.#frozen.add(tab.view);
      freezePage(tab.view.webContents);
    }
  }

  /**
   * Since when a live tab's page has been out of sight, or null while it is
   * shown — the tab in use, a window on the desk, a pane. Recorded as its view
   * goes down (#settleViewVisible); a view never shown since it was made (a
   * tab opened behind) counts from when it was chosen or made.
   */
  #outOfSightSince(tab: ManagedTab, now: number): number | null {
    const tabId = tab.info.id;
    if (tab.view.getVisible()) {
      this.#viewHiddenAt.delete(tab.view);
      return null;
    }
    if (this.#visibleTabIds().includes(tabId) || this.#layout.views.some((view) => view.tabId === tabId) || this.#desk?.tabIds.includes(tabId) === true) {
      // Part of what is shown with its view down (a desk window minimized, or wholly covered): in sight as far as
      // resting goes, and its view makes no change when the desk is left — so the clock is kept at now, and runs
      // from the last look at which the desk still held it.
      this.#viewHiddenAt.set(tab.view, now);
      return null;
    }
    return Math.min(now, this.#viewHiddenAt.get(tab.view) ?? tab.info.lastActiveAt);
  }

  /**
   * Whether Memory Saver may put a tab to sleep, or trim it: a person's tab
   * the idle rule could take too (nothing playing, shared, captured, held,
   * forced awake, or a favorite's), and nothing heard from it now.
   */
  #restsForMemory(tab: ManagedTab): boolean {
    const { info } = tab;
    const contents = tab.view.webContents;
    return !(
      info.kind !== "human" ||
      info.hiddenFor !== undefined ||
      info.forcedFocus === true ||
      (info.anchorId !== null && this.#isFavoriteAnchor(info.spaceId, info.anchorId)) ||
      (info.linkedAnchorId !== undefined && this.#isFavoriteAnchor(info.spaceId, info.linkedAnchorId)) ||
      this.#media.has(info.id) ||
      this.#screenShares.has(info.id) ||
      this.#capturingTabs.has(info.id) ||
      this.#liveHeld.has(info.id) ||
      this.#extensionHeld.has(info.id) ||
      this.#waking.has(info.id) ||
      this.#wakeInFlight.has(info.id) ||
      contents.isDestroyed() ||
      contents.isCurrentlyAudible() ||
      contents.isDevToolsOpened()
    );
  }

  /** The tabs Memory Saver may put to sleep, with what each would give back (its own renderer's working set; 0 when shared). */
  #restingTabs(now: number): RestingTab[] {
    const perProcess = new Map<number, number>();
    for (const contents of electronWebContents.getAllWebContents()) {
      if (contents.isDestroyed()) continue;
      const pid = contents.getOSProcessId();
      perProcess.set(pid, (perProcess.get(pid) ?? 0) + 1);
    }
    const workingSet = new Map(app.getAppMetrics().map((metric) => [metric.pid, metric.memory.workingSetSize * 1024]));
    const resting: RestingTab[] = [];
    for (const tab of this.#tabs.values()) {
      if (!this.#restsForMemory(tab)) continue;
      const hiddenSince = this.#outOfSightSince(tab, now);
      if (hiddenSince === null) continue;
      const pid = tab.view.webContents.getOSProcessId();
      resting.push({ tabId: tab.info.id, hiddenSince, weight: pid > 0 && perProcess.get(pid) === 1 ? (workingSet.get(pid) ?? 0) : 0 });
    }
    return resting;
  }

  /**
   * Memory Saver (tab-rest.ts): under memory pressure — or with many tabs
   * out of sight — the heaviest of them go to sleep well before the idle
   * rule's hour, as suspendTab puts any tab to sleep: its stack, scroll and
   * what was typed kept, its row saying it sleeps.
   */
  async #saveMemory(): Promise<void> {
    if (this.#savingMemory || this.#shutDown) return;
    this.#savingMemory = true;
    try {
      // A spec runs at the pressure it names, else at none: the machine's own would make specs flaky.
      const e2e = process.env["PISTACHIO_E2E"] === "1";
      const forced = e2e ? Number(process.env["PISTACHIO_E2E_PRESSURE"]) : NaN;
      const level = forced === 1 || forced === 2 || forced === 4 ? forced : e2e ? null : await readPressureLevel();
      if (this.#shutDown) return;
      for (const tabId of tabsToSleep(this.#restingTabs(Date.now()), level, Date.now())) await this.suspendTab(tabId);
    } finally {
      this.#savingMemory = false;
    }
  }

  /**
   * A page died of memory where it was shown, and is about to be loaded
   * again: first the heaviest tabs out of sight go to sleep, however briefly
   * out of sight, so it is not loaded back into the same full machine.
   */
  #relieveMemory(exceptTabId: string): void {
    const resting = this.#restingTabs(Date.now()).filter((tab) => tab.tabId !== exceptTabId);
    resting.sort((a, b) => b.weight - a.weight || a.hiddenSince - b.hiddenSince);
    for (const tab of resting.slice(0, 3)) void this.suspendTab(tab.tabId);
  }

  /** Each tab out of sight for TRIM_HIDDEN_MS is asked once per spell to give memory back (tab-rest.ts trimPage). */
  async #trimOutOfSight(now: number): Promise<void> {
    for (const tab of [...this.#tabs.values()]) {
      if (this.#shutDown || !this.#restsForMemory(tab)) continue;
      const since = this.#outOfSightSince(tab, now);
      if (since === null || now - since < TRIM_HIDDEN_MS || this.#trimmedFor.get(tab.view) === since) continue;
      this.#trimmedFor.set(tab.view, since);
      await trimPage(tab.view.webContents);
    }
  }

  async switchSpace(spaceId: string): Promise<void> {
    if (this.#spaceStore.get(spaceId) === null)
      throw new Error("unknown Space");
    const previousSpaceId = this.activeSpaceId();
    if (previousSpaceId === spaceId) return;
    if (this.#activeTabId !== null)
      this.#lastActiveTabBySpace.set(previousSpaceId, this.#activeTabId);
    // Its tab's page goes with the Profile, and its Glance down with it: back with the Profile, the tab is again.
    this.#settleGlances(null, false);
    if (this.#findState.open) this.find({ type: "close" });
    this.#layout = { views: [] };
    this.#applyLayout();
    this.#spaceStore.setActive(spaceId);
    // The Profile's current space as it was left — its tab in use, else its
    // tab used last, else nothing (an empty space); a Profile with none is
    // given a fresh empty one (until 2026-10-09: its first tab, else a new
    // home tab). A tab chosen in the new Profile while its last one woke
    // stands (#enterGroup's serial).
    await this.#enterCurrentGroup(spaceId);
    this.#onChange();
  }

  async forkSpace(request: ForkSpaceRequest): Promise<ForkSpaceResult> {
    const parentSpaceId = this.activeSpaceId();
    const activeTabId = this.#activeTabId;
    const selectedIds =
      request.tabs === "all"
        ? new Set(
            this.#spaceTabIds(parentSpaceId).filter(
              (tabId) => this.#tabInfo(tabId)?.kind === "human",
            ),
          )
        : new Set(activeTabId === null ? [] : [activeTabId]);
    const sources = [...selectedIds].flatMap((tabId) => {
      const info = this.#tabInfo(tabId);
      return info !== null &&
        info.spaceId === parentSpaceId &&
        info.kind === "human"
        ? [{ ...info }]
        : [];
    });
    const origins = request.includeSession
      ? [
          ...new Set(
            sources
              .map((tab) => webOrigin(tab.url))
              .filter((origin): origin is string => origin !== null),
          ),
        ]
      : [];
    const contexts = new Map<string, CapturedForkContext>();
    if (request.includeSession) {
      for (const source of sources) {
        const wasDormant = this.#dormantTabs.has(source.id);
        const live = await this.#ensureLiveTab(source.id);
        contexts.set(source.id, await this.#captureForkContext(live));
        if (wasDormant) await this.suspendTab(source.id);
      }
    }

    const child = this.#spaceStore.createFork(
      parentSpaceId,
      request.name,
      request.purpose,
      origins,
    );
    const createdTabIds: string[] = [];
    try {
      // The child's proxy rules go in before any cookie lands in it.
      await this.prepareSpaceSession(child.id);
      if (request.includeSession) {
        this.#hooks.beginBulkCookieWrite?.(child.id);
        try {
          await this.#copyCookies(
            spacePartition(parentSpaceId),
            spacePartition(child.id),
            origins,
          );
        } finally {
          this.#hooks.endBulkCookieWrite?.(child.id);
        }
      }
      const childBySource = new Map<string, string>();
      for (const source of sources) {
        const childTabId = await this.#createManagedTab({
          url: source.url,
          kind: "human",
          runId: null,
          spaceId: child.id,
          activate: false,
          anchorId: request.includeShelf ? source.anchorId : null,
        });
        createdTabIds.push(childTabId);
        childBySource.set(source.id, childTabId);
        const context = contexts.get(source.id);
        if (context !== undefined)
          await this.#applyForkContext(childTabId, context);
      }
      // (A fork of nothing — an empty space in front — is a Profile with an
      // empty space of its own: until 2026-10-09 it was given a home tab.)
      const preferred =
        activeTabId === null ? undefined : childBySource.get(activeTabId);
      this.#spaceStore.setActive(child.id);
      this.#layout = { views: [] };
      const first = preferred ?? createdTabIds[0];
      if (first !== undefined) this.#activateTab(first);
      else await this.#enterCurrentGroup(child.id);
      this.#applyLayout();
      this.#onChange();
      return {
        spaceId: child.id,
        parentSpaceId,
        copiedTabs: sources.length,
        copiedOrigins: origins,
        limitations: request.includeSession
          ? [
              "IndexedDB, service workers, downloads, grants, and run history stay in the parent Profile.",
            ]
          : [],
      };
    } catch (error) {
      for (const tabId of createdTabIds) await this.closeTab(tabId, { force: true });
      const target = session.fromPartition(spacePartition(child.id));
      await Promise.allSettled([
        target.clearStorageData(),
        target.clearCache(),
      ]);
      this.#spaceStore.remove(child.id);
      this.#spaceStore.setActive(parentSpaceId);
      throw new Error(
        `The Profile was not forked because its context could not be transferred: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async #captureForkContext(tab: ManagedTab): Promise<CapturedForkContext> {
    if (tab.view.webContents.isDestroyed())
      throw new Error(`${tab.info.title} is no longer available`);
    const value = await tab.view.webContents.executeJavaScript(`(() => {
      const read = (storage) => {
        const entries = {};
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index);
          if (key !== null) entries[key] = storage.getItem(key) ?? "";
        }
        return entries;
      };
      return {
        selectedText: String(globalThis.getSelection?.()?.toString() ?? "").slice(0, 12000),
        formState: [...document.querySelectorAll("input, textarea, select")]
          .filter((element) => !(element instanceof HTMLInputElement) || !["hidden", "password"].includes(element.type))
          .map((element) => ({
            name: element.getAttribute("name") || element.id || "unnamed",
            type: element instanceof HTMLInputElement ? element.type : element.tagName.toLowerCase(),
            value: String(element.value ?? "").slice(0, 8000),
          })),
        localStorage: read(globalThis.localStorage),
        sessionStorage: read(globalThis.sessionStorage),
      };
    })()`);
    return value as CapturedForkContext;
  }

  async #applyForkContext(
    tabId: string,
    context: CapturedForkContext,
  ): Promise<void> {
    const encoded = JSON.stringify(context).replaceAll("<", "\\u003c");
    await this.#requireTab(tabId).view.webContents.executeJavaScript(`(() => {
      const context = ${encoded};
      const write = (storage, entries) => {
        storage.clear();
        for (const [key, value] of Object.entries(entries)) storage.setItem(key, value);
      };
      write(globalThis.localStorage, context.localStorage);
      write(globalThis.sessionStorage, context.sessionStorage);
      for (const item of context.formState) {
        const escaped = CSS.escape(item.name);
        const element = document.querySelector('[name="' + escaped + '"], #' + escaped);
        if (element && "value" in element) {
          element.value = item.value;
          element.dispatchEvent(new Event("input", { bubbles: true }));
          element.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    })()`);
  }

  async #copyCookies(
    sourcePartition: string,
    targetPartition: string,
    origins: string[],
  ): Promise<void> {
    const source = session.fromPartition(sourcePartition);
    const target = session.fromPartition(targetPartition);
    const seen = new Set<string>();
    for (const origin of origins) {
      const cookies = await source.cookies.get({ url: origin });
      for (const cookie of cookies) {
        const key = `${cookie.name}\u0000${cookie.domain ?? ""}\u0000${cookie.path ?? "/"}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const domain =
          cookie.domain?.replace(/^\./, "") ?? new URL(origin).hostname;
        const url = `${cookie.secure === true ? "https" : "http"}://${domain}${cookie.path ?? "/"}`;
        await target.cookies.set({
          url,
          name: cookie.name,
          value: cookie.value,
          ...(!cookie.hostOnly && cookie.domain !== undefined
            ? { domain: cookie.domain }
            : {}),
          ...(cookie.path !== undefined ? { path: cookie.path } : {}),
          ...(cookie.secure !== undefined ? { secure: cookie.secure } : {}),
          ...(cookie.httpOnly !== undefined
            ? { httpOnly: cookie.httpOnly }
            : {}),
          ...(!cookie.session && cookie.expirationDate !== undefined
            ? { expirationDate: cookie.expirationDate }
            : {}),
          sameSite: cookie.sameSite,
        });
      }
    }
    await target.cookies.flushStore();
  }

  /** Newest active media first; the shell removes visible tabs and shows the first three. */
  media(): BrowserMediaInfo[] {
    return [...this.#media.values()]
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
      .map((item) => ({ ...item }));
  }

  browserControls(): BrowserControlsSnapshot {
    const active =
      this.#activeTabId === null
        ? undefined
        : this.#tabs.get(this.#activeTabId);
    // A tab whose page is already gone (closing, its teardown under way)
    // has no site to describe.
    const contents = active?.view.webContents as WebContents | undefined;
    const tab = contents === undefined || contents.isDestroyed() ? undefined : active;
    if (tab === undefined) {
      return {
        tabId: null,
        tabKind: null,
        origin: "",
        secure: false,
        zoomPercent: 100,
        muted: false,
        permissions: Object.fromEntries(
          BROWSER_PERMISSIONS.map((permission) => [
            permission,
            { decision: "ask", source: "default", reason: "no active site" },
          ]),
        ) as BrowserControlsSnapshot["permissions"],
        externalAppSchemes: [],
        actions: Object.fromEntries(
          GUARDED_BROWSER_ACTIONS.map((action) => [
            action,
            { decision: "allow", source: "default", reason: "no active site" },
          ]),
        ) as BrowserControlsSnapshot["actions"],
        passkeys: {
          webAuthnAvailable: false,
          platformAuthenticatorAvailable: false,
          conditionalMediationAvailable: false,
          touchIdConfigured: this.#touchIdConfigured,
        },
        pendingPermissions: [],
        pendingPasskeyRequests: [],
        downloads: [],
        recentEvents: [],
        shields: null,
      };
    }
    const taskVerdict = (allowed: boolean, capability: string) => ({
      decision: allowed ? ("allow" as const) : ("block" as const),
      source: "task" as const,
      reason: allowed
        ? `granted by the active task capsule`
        : `${capability} is not granted to this task`,
    });
    const permissions = Object.fromEntries(
      BROWSER_PERMISSIONS.map((permission) => [
        permission,
        tab.info.kind === "agent"
          ? {
              decision: "block",
              source: "task",
              reason: "site permissions are unavailable to task tabs",
            }
          : this.#policy.permission(tab.info.url, permission),
      ]),
    ) as BrowserControlsSnapshot["permissions"];
    const actions = Object.fromEntries(
      GUARDED_BROWSER_ACTIONS.map((action) => {
        if (tab.info.kind === "human")
          return [action, this.#policy.action(tab.info.url, action)];
        const allowed =
          action === "download"
            ? tab.enforcer?.allowsDownloads() === true
            : action === "upload"
              ? tab.enforcer?.allowsUploads() === true
              : action === "copy" || action === "paste"
                ? tab.enforcer?.allowsClipboard() === true
                : false;
        return [action, taskVerdict(allowed, action)];
      }),
    ) as BrowserControlsSnapshot["actions"];
    const passkeySupport =
      tab.info.kind === "human"
        ? this.#passkeySupport.get(tab.info.id)
        : undefined;
    return {
      tabId: tab.info.id,
      tabKind: tab.info.kind,
      origin: browserOrigin(tab.info.url),
      secure: isSecureBrowserUrl(tab.info.url),
      zoomPercent: Math.round(this.#zoomOf(tab) * 100),
      muted: tab.view.webContents.isAudioMuted(),
      permissions,
      externalAppSchemes:
        tab.info.kind === "human"
          ? this.#policy.externalAppSchemes(tab.info.url)
          : [],
      actions,
      passkeys: {
        webAuthnAvailable: passkeySupport?.webAuthnAvailable ?? false,
        platformAuthenticatorAvailable:
          passkeySupport?.platformAuthenticatorAvailable ?? false,
        conditionalMediationAvailable:
          passkeySupport?.conditionalMediationAvailable ?? false,
        touchIdConfigured: this.#touchIdConfigured,
      },
      // A Glance is a page over the active tab rather than a tab of its own:
      // what it asks is answered here too, or nobody would ever see it and
      // the request would sit out its minute and be refused.
      pendingPermissions: [...this.#pendingPermissions.entries()]
        .filter(
          ([, request]) =>
            request.tabId === tab.info.id ||
            (this.#glance?.ownerTabId === tab.info.id &&
              request.tabId === this.#glance.tab.info.id),
        )
        .map(([id, request]) => ({
          id,
          tabId: request.tabId,
          // The page that asked — the Glance's own site, not its owner's.
          origin: browserOrigin(
            (this.#permissionTab(request.tabId) ?? tab).info.url,
          ),
          permission: request.permission,
          permissions: [...request.permissions],
          requestedAt: Number(id.split(":").at(-1)) || Date.now(),
          ...(request.externalApp === undefined
            ? {}
            : {
                externalApp: {
                  scheme: request.externalApp.scheme,
                  appName: request.externalApp.appName,
                },
              }),
        })),
      pendingPasskeyRequests: [...this.#pendingPasskeys.entries()]
        .filter(
          ([, request]) =>
            request.tabId === tab.info.id && request.popup === undefined,
        )
        .map(([id, request]) => ({
          id,
          tabId: request.tabId,
          origin: request.origin,
          relyingPartyId: request.relyingPartyId,
          accounts: request.accounts.map((account) => ({ ...account })),
          requestedAt: request.requestedAt,
        })),
      downloads: [...this.#downloads.values()]
        .filter((download) => download.tabId === tab.info.id)
        .sort((left, right) => right.createdAt - left.createdAt)
        .map((download) => ({ ...download })),
      recentEvents: this.#policyEvents
        .filter((event) => event.tabId === tab.info.id)
        .slice(0, 30)
        .map((event) => ({ ...event })),
      // Task capsules run in partitions of their own, which Shields leave alone.
      shields:
        tab.info.kind === "human" && this.#hooks.shields !== undefined
          ? this.#hooks.shields.siteState(tab.view.webContents.id, tab.info.url)
          : null,
    };
  }

  /** The address a tab's page shows, for Shields' judgment of its requests; null for anything but a tab or Glance. */
  topUrlFor(contentsId: number): string | null {
    const tab = this.#tabForWebContents(contentsId);
    if (tab === undefined) return null;
    return tab.view.webContents.isDestroyed() ? tab.info.url : tab.view.webContents.getURL() || tab.info.url;
  }

  /** Shields' counts for a page changed: its popover redraws if it is the active tab's. */
  shieldsChanged(contentsId: number): void {
    const active = this.#activeTabId === null ? undefined : this.#tabs.get(this.#activeTabId);
    if (active !== undefined && !active.view.webContents.isDestroyed() && active.view.webContents.id === contentsId) this.#emitBrowserControls();
  }

  async browserControl(command: BrowserControlCommand): Promise<void> {
    if (command.type === "resolvePermission") {
      this.#resolvePermission(command.requestId, command.decision);
      return;
    }
    if (command.type === "selectPasskey") {
      this.#resolvePasskey(command.requestId, command.accountId);
      return;
    }
    const tab =
      this.#activeTabId === null
        ? undefined
        : this.#tabs.get(this.#activeTabId);
    if (tab === undefined) return;
    if (command.type === "setPermission") {
      if (tab.info.kind === "human")
        this.#policy.setPermission(
          tab.info.url,
          command.permission,
          command.decision,
        );
      this.#sendTabDataPolicy(tab);
      this.#emitBrowserControls();
      return;
    }
    if (command.type === "clearPermissions") {
      if (tab.info.kind === "human")
        this.#policy.clearPermissions(tab.info.url);
      this.#sendTabDataPolicy(tab);
      this.#emitBrowserControls();
      return;
    }
    if (command.type === "setShields") {
      // A page already loaded with (or without) its blocking only shows the
      // change once it loads again, as in every browser with this switch.
      if (tab.info.kind !== "human" || this.#hooks.shields === undefined || !/^https?:/.test(tab.info.url)) return;
      this.#hooks.shields.setSite(tab.info.url, command.enabled);
      this.#emitBrowserControls();
      if (!tab.view.webContents.isDestroyed()) tab.view.webContents.reload();
      return;
    }
    if (
      command.type === "zoomIn" ||
      command.type === "zoomOut" ||
      command.type === "zoomReset"
    ) {
      const current = this.#zoomOf(tab);
      const next =
        command.type === "zoomReset"
          ? 1
          : Math.min(
              3,
              // (To the step: tenths added up drift, 1.2000000000000002.)
              Math.max(0.5, Math.round((current + (command.type === "zoomIn" ? 0.1 : -0.1)) * 10) / 10),
            );
      this.#setZoom(tab, next);
      this.#emitBrowserControls();
      return;
    }
    if (command.type === "toggleMute") {
      tab.view.webContents.setAudioMuted(!tab.view.webContents.isAudioMuted());
      this.#emitBrowserControls();
      return;
    }
    if (command.type === "copyUrl") {
      this.#copyPageUrl(tab, command.format);
      return;
    }
    if (command.type === "print") {
      await this.#printPage(tab);
      return;
    }
    if (command.type === "clearDownloads") {
      // Live downloads keep going and keep their row; everything settled goes.
      for (const [id, download] of this.#downloads) {
        if (download.state === "progress") continue;
        this.#downloads.delete(id);
        this.#downloadItems.delete(id);
      }
      this.#emitBrowserControls();
      this.#emitDownloads();
      return;
    }
    if (
      command.type !== "cancelDownload" &&
      command.type !== "showDownload" &&
      command.type !== "openDownload" &&
      command.type !== "retryDownload" &&
      command.type !== "removeDownload"
    )
      return;
    const download = this.#downloads.get(command.downloadId);
    if (download === undefined) return;
    const item = this.#downloadItems.get(command.downloadId);
    switch (command.type) {
      case "cancelDownload":
        if (download.state === "progress") item?.cancel();
        return;
      case "showDownload":
        if (item !== undefined && item.getSavePath() !== "")
          shell.showItemInFolder(item.getSavePath());
        return;
      case "openDownload":
        if (download.state === "completed" && item !== undefined && item.getSavePath() !== "")
          void shell.openPath(item.getSavePath());
        return;
      case "removeDownload":
        if (download.state === "progress") return;
        this.#downloads.delete(command.downloadId);
        this.#downloadItems.delete(command.downloadId);
        this.#emitBrowserControls();
        this.#emitDownloads();
        return;
      case "retryDownload": {
        if (download.state !== "cancelled" && download.state !== "interrupted") return;
        // From the tab it came from, so the same site policy applies and
        // will-download tracks the new attempt as that tab's; the active
        // tab stands in once the original is gone.
        const origin = this.#tabs.get(download.tabId);
        const tab =
          origin !== undefined && !origin.view.webContents.isDestroyed()
            ? origin
            : this.#activeTabId === null
              ? undefined
              : this.#tabs.get(this.#activeTabId);
        if (tab === undefined || tab.view.webContents.isDestroyed()) return;
        this.#downloads.delete(command.downloadId);
        this.#downloadItems.delete(command.downloadId);
        tab.view.webContents.downloadURL(download.url);
        this.#emitBrowserControls();
        this.#emitDownloads();
        return;
      }
    }
  }

  /**
   * Every download of this session, from every tab, newest first — what the
   * chrome's downloads chip and list show. The per-tab view of the same
   * records is `browserControls().downloads` (Site controls → Transfers).
   */
  downloads(): BrowserDownload[] {
    return [...this.#downloads.values()]
      .sort((left, right) => right.createdAt - left.createdAt)
      .map((download) => ({ ...download }));
  }

  /** Told on every download change; the host publishes it to the shell. */
  onDownloadsChange: (downloads: BrowserDownload[]) => void = () => {};

  #emitDownloads(): void {
    this.onDownloadsChange(this.downloads());
  }

  /** Toggle Chromium DevTools for the active webpage rather than the app shell. */
  togglePageDevTools(): void {
    const tab =
      this.#activeTabId === null
        ? undefined
        : this.#tabs.get(this.#activeTabId);
    if (tab === undefined || tab.view.webContents.isDestroyed()) return;
    if (tab.view.webContents.isDevToolsOpened()) {
      tab.view.webContents.closeDevTools();
      return;
    }
    tab.view.webContents.openDevTools({ mode: "detach", activate: true });
  }

  findState(): FindState {
    const smartAvailable = this.#smartFindAvailable();
    return {
      ...this.#findState,
      // Signed out or switched off while the bar is open: it falls back to exact.
      mode: smartAvailable ? this.#findState.mode : "exact",
      smartAvailable,
      filled: this.#findFills,
    };
  }

  openFind(mode: FindMode = "exact"): void {
    this.find({ type: "mode", mode });
  }

  /** Whether a smart find could run now: the setting is on and there is a model to ask. */
  #smartFindAvailable(): boolean {
    return this.#settings().search.smartFind && (this.#hooks.findModel?.() ?? null) !== null;
  }

  #endSmartFind(): void {
    const smart = this.#smartFind;
    this.#smartFind = null;
    if (smart !== null) void smart.session.close();
  }

  /** The smart find session for this tab's current document, made on first use. */
  #smartFindFor(tab: ManagedTab): SmartFindSession {
    if (this.#smartFind?.tabId === tab.info.id) return this.#smartFind.session;
    this.#endSmartFind();
    const session = new SmartFindSession({
      page: smartFindPageFor(tab.view.webContents),
      model: () => (this.#settings().search.smartFind ? (this.#hooks.findModel?.() ?? null) : null),
      onChange: (view) => {
        if (this.#smartFind?.session !== session || this.#findState.mode !== "smart") return;
        this.#findState = {
          ...this.#findState,
          activeMatchOrdinal: view.activeMatchOrdinal,
          matches: view.matches,
          smart: view.smart,
        };
        this.#emitFind();
      },
    });
    this.#smartFind = { tabId: tab.info.id, session };
    return session;
  }

  find(command: FindCommand): void {
    const tab =
      this.#activeTabId === null
        ? undefined
        : this.#tabs.get(this.#activeTabId);
    if (command.type === "close") {
      if (tab !== undefined && !tab.view.webContents.isDestroyed())
        tab.view.webContents.stopFindInPage("clearSelection");
      this.#findSession = null;
      this.#endSmartFind();
      this.#findState = CLOSED_FIND;
      this.#emitFind();
      tab?.view.webContents.focus();
      return;
    }
    if (command.type === "search" && command.fill === true) this.#findFills += 1;
    const mode: FindMode =
      (command.mode ?? this.#findState.mode) === "smart" && this.#smartFindAvailable()
        ? "smart"
        : "exact";
    if (mode !== this.#findState.mode || !this.#findState.open) {
      // Whatever the other mode had on the page comes down: the two never paint at once.
      if (tab !== undefined && !tab.view.webContents.isDestroyed()) tab.view.webContents.stopFindInPage("clearSelection");
      this.#findSession = null;
      this.#endSmartFind();
      this.#findState = { ...this.#findState, open: true, mode, activeMatchOrdinal: 0, matches: 0, smart: IDLE_SMART_FIND };
      if (command.type === "mode") {
        this.#emitFind();
        // Back in exact mode, the typed text is searched as it would have been.
        if (mode === "exact" && this.#findState.query !== "") this.find({ type: "search", query: this.#findState.query, forward: true, mode });
        return;
      }
    } else if (command.type === "mode") {
      this.#emitFind();
      return;
    }
    if (tab === undefined || tab.view.webContents.isDestroyed()) return;
    if (mode === "smart") {
      this.#findState = { ...this.#findState, open: true, query: command.query };
      const session = this.#smartFindFor(tab);
      if (command.draft === true) session.edit(command.query);
      else session.search(command.query, command.forward);
      this.#emitFind();
      return;
    }
    // Step the open session only when it is this tab's, for this query, and
    // found something; anything else (a new query, a query that found nothing
    // last time and may now) starts afresh.
    const stepSession =
      this.#findSession !== null &&
      this.#findSession.tabId === tab.info.id &&
      this.#findSession.query === command.query &&
      this.#findState.matches > 0;
    this.#findState = { ...this.#findState, open: true, query: command.query };
    if (command.query === "") {
      tab.view.webContents.stopFindInPage("clearSelection");
      this.#findSession = null;
      this.#findState = {
        ...this.#findState,
        activeMatchOrdinal: 0,
        matches: 0,
      };
    } else {
      this.#findRequestId = tab.view.webContents.findInPage(command.query, {
        forward: command.forward,
        findNext: !stepSession,
      });
      // The counts stay until the session's reply replaces them, so the bar
      // does not flash 0 / 0 between keystrokes.
      if (!stepSession)
        this.#findSession = { tabId: tab.info.id, query: command.query };
    }
    this.#emitFind();
  }

  /**
   * Give the keyboard back to the active tab's page, if its view is on
   * screen to take it. False when it is not (no tab, or a shell overlay has
   * the views hidden) — the caller hands the keyboard to the shell instead.
   * A Glance up over the tab is the page in front of it, and takes it in
   * the tab's place: now, or once the shell has put it up (#glanceInFront).
   */
  focusActivePage(): boolean {
    if (this.#overlayActive || this.#activeTabId === null) return false;
    const glance = this.#glanceInFront();
    if (glance !== null) {
      // (A page that closed itself — window.close() — leaves its view with none.)
      const contents = glance.tab.view.webContents as WebContents | undefined;
      if (contents === undefined || contents.isDestroyed()) return false;
      glance.keyboard = false;
      if (glance.tab.view.getVisible()) contents.focus();
      else this.#keyboardBack = { contents, until: Date.now() + PAGE_FOCUS_WAIT_MS };
      return true;
    }
    const tab = this.#tabs.get(this.#activeTabId);
    if (tab === undefined || tab.view.webContents.isDestroyed()) return false;
    if (!tab.view.getVisible()) return false;
    tab.view.webContents.focus();
    return true;
  }

  /**
   * The tab switcher is done: the page it left in front takes the keyboard
   * the switcher borrowed — now, or when the overlay over it comes down.
   * `keystroke` is a key typed meanwhile that the switcher passed on; it
   * follows the keyboard there.
   */
  focusPageAfterOverlay(keystroke?: PassedKeystroke): void {
    if (keystroke !== undefined) this.#passedKeystroke = keystroke;
    this.#focusPageUntil = Date.now() + PAGE_FOCUS_WAIT_MS;
    this.#settlePageFocus();
  }

  /**
   * The tab switcher is taking the keyboard for its gesture (index.ts
   * openTabSwitcher), before it has it: a Glance that has it now is noted to
   * have had it, so that a gesture taking it down with its tab leaves it
   * the keyboard to have back when it is up again (#hideGlance). Read once
   * the shell has the keyboard, it would say it never had it.
   */
  noteKeyboardBorrowed(): void {
    const glance = this.#glance;
    const contents = glance?.tab.view.webContents as WebContents | undefined;
    if (glance !== null && contents !== undefined && !contents.isDestroyed() && contents.isFocused()) glance.keyboard = true;
  }

  /**
   * Hand the waiting keyboard to the page in front once it is on screen:
   * the overlay down, and the shell's layout placing the tab the switcher
   * chose — which follows the selection by a round trip. A Glance up over
   * that tab is the page in front: it takes the keyboard and the key passed
   * on once the shell has put it up, never the page receded under it.
   */
  #settlePageFocus(): void {
    if (this.#focusPageUntil === 0) return;
    if (Date.now() > this.#focusPageUntil) {
      this.#focusPageUntil = 0;
      this.#passedKeystroke = null;
      return;
    }
    const glance = this.#glanceInFront();
    if (glance !== null) {
      const contents = glance.tab.view.webContents as WebContents | undefined;
      if (contents === undefined || contents.isDestroyed()) {
        this.#focusPageUntil = 0;
        this.#passedKeystroke = null;
        return;
      }
      // (Up again, setGlanceBounds settles this once more.)
      if (this.#overlayActive || !glance.tab.view.getVisible()) return;
      this.#focusPageUntil = 0;
      glance.keyboard = false;
      contents.focus();
      this.#pressPassedKey(contents, glance.tab);
      return;
    }
    const tabId = this.#activeTabId;
    const tab = tabId === null ? undefined : this.#tabs.get(tabId);
    if (tab === undefined || tab.view.webContents.isDestroyed() || isShellPageUrl(tab.info.url)) {
      // Nothing to hand it to: a shell-drawn page keeps the shell's keyboard.
      this.#focusPageUntil = 0;
      this.#pressPassedKey(this.#window.webContents, null);
      return;
    }
    if (
      this.#overlayActive ||
      this.#waking.has(tab.info.id) ||
      tab.info.crashed !== undefined ||
      !this.#layout.views.some((placement) => placement.tabId === tab.info.id)
    )
      return;
    this.#focusPageUntil = 0;
    tab.view.webContents.focus();
    this.#pressPassedKey(tab.view.webContents, tab);
  }

  /**
   * Strike the key the switcher passed on, into the view that now has the
   * keyboard. It passes through before-input-event like a real one, so the
   * app's shortcuts and the data policy see it.
   */
  #pressPassedKey(contents: WebContents, tab: ManagedTab | null): void {
    const keystroke = this.#passedKeystroke;
    this.#passedKeystroke = null;
    if (keystroke === null || contents.isDestroyed()) return;
    const { keyCode, modifiers, char, edit } = keystroke;
    contents.sendInputEvent({ type: "keyDown", keyCode, modifiers });
    if (char) contents.sendInputEvent({ type: "char", keyCode, modifiers });
    contents.sendInputEvent({ type: "keyUp", keyCode, modifiers });
    // macOS does the edit keys' work from the Edit menu, which a sent key
    // never reaches: do it here, unless the data policy keeps it from the page.
    if (edit === null || process.platform !== "darwin") return;
    const guarded = edit === "paste" || edit === "pasteAndMatchStyle" ? "paste" : edit === "copy" || edit === "cut" ? "copy" : null;
    if (tab !== null && guarded !== null && this.#actionVerdict(tab, guarded).decision === "block") return;
    contents[edit]();
  }

  activePaneBounds(): ContentBounds | null {
    const placement = this.#layout.views.find(
      ({ tabId }) => tabId === this.#activeTabId,
    );
    return placement === undefined ? null : { ...this.#followedBounds(placement).bounds };
  }

  /** Accept a report only from the real WebContents of a managed human tab. */
  /** A tab's page says what it shares now, or (null) that it has stopped sharing. */
  acceptScreenShareReport(senderId: number, value: unknown): void {
    const tab = this.#tabForWebContents(senderId);
    if (tab === undefined || tab.info.kind !== "human" || this.#tabs.get(tab.info.id) !== tab) return;
    const tabId = tab.info.id;
    if (value === null) {
      this.#endScreenShare(tabId);
      return;
    }
    const report = normalizeScreenShareReport(value);
    if (report === null) return;
    const current = this.#screenShares.get(tabId);
    if (current?.surface === report.surface && current.audio === report.audio) return;
    this.#screenShares.set(tabId, { ...report, startedAt: current?.startedAt ?? Date.now() });
    this.#onChange();
  }

  /**
   * The chrome's "Stop sharing". The page stops every track it captured and
   * hears each one end, as it would from a browser's own stop button; its
   * report that nothing is shared any more is what takes the share down.
   */
  stopScreenShare(tabId: string): void {
    const tab = this.#tabs.get(tabId);
    if (tab === undefined || !this.#screenShares.has(tabId) || tab.view.webContents.isDestroyed()) return;
    tab.view.webContents.send(IPC.screenShareStop);
  }

  #endScreenShare(tabId: string): void {
    if (this.#screenShares.delete(tabId)) this.#onChange();
  }

  acceptMediaReport(senderId: number, value: unknown): void {
    const tab = this.#tabForWebContents(senderId);
    // A Glance shares the lookup but is not a managed tab until promoted.
    if (
      tab === undefined ||
      tab.info.kind !== "human" ||
      // A hidden tab is muted and has no card: nothing the person cannot see plays to them.
      tab.info.hiddenFor !== undefined ||
      this.#tabs.get(tab.info.id) !== tab
    )
      return;
    if (value === null) {
      this.#removeMedia(tab.info.id);
      return;
    }
    const report = normalizeTabMediaReport(value);
    if (report === null) return;
    const tabId = tab.info.id;
    if (this.#suppressedMedia.has(tabId)) {
      if (!report.playing) return;
      this.#suppressedMedia.delete(tabId);
    }

    const current = this.#media.get(tabId);
    if (current !== undefined) {
      const next = this.#mediaInfo(tab, report, current);
      // The shell projects the clock from `position`/`updatedAt` itself, so
      // a report whose only news is a position the projection already
      // predicts is not worth a round trip through every renderer.
      if (!mediaInfoChanged(current, next)) return;
      this.#media.set(tabId, next);
      this.#syncFollow(tabId, next);
      if (watchedVideo(next) && !watchedVideo(current)) this.#yieldBackgroundVideos(tabId);
      this.#emitMedia();
      return;
    }
    if (!report.playing) {
      this.#clearPendingMedia(tabId);
      return;
    }

    this.#pendingMedia.set(tabId, { tab, report });
    if (this.#mediaRevealTimers.has(tabId)) return;
    const timer = setTimeout(() => {
      this.#mediaRevealTimers.delete(tabId);
      const pending = this.#pendingMedia.get(tabId);
      this.#pendingMedia.delete(tabId);
      if (
        pending === undefined ||
        !pending.report.playing ||
        this.#tabs.get(tabId) !== pending.tab ||
        pending.tab.view.webContents.isDestroyed()
      ) {
        return;
      }
      const revealed = this.#mediaInfo(pending.tab, pending.report);
      this.#media.set(tabId, revealed);
      this.#syncFollow(tabId, revealed);
      if (watchedVideo(revealed)) this.#yieldBackgroundVideos(tabId);
      this.#emitMedia();
    }, MEDIA_REVEAL_DELAY_MS);
    this.#mediaRevealTimers.set(tabId, timer);
  }

  /** Accept capability booleans only from a managed human tab's isolated preload. */
  acceptPasskeySupport(senderId: number, value: unknown): void {
    const tab = [...this.#tabs.values()].find(
      (candidate) =>
        candidate.info.kind === "human" &&
        viewContentsId(candidate.view) === senderId,
    );
    const support = normalizeTabPasskeySupport(value);
    if (tab === undefined || support === null) return;
    this.#passkeySupport.set(tab.info.id, support);
    if (tab.info.id === this.#activeTabId) this.#emitBrowserControls();
  }

  /**
   * Each tab's page zoom (⌘+, ⌘−, ⌘0, the site card's buttons) where it is
   * not 100%. Chromium keeps zoom by site, so a zoom set from here
   * (setZoomFactor) zooms every tab of the host with it — two windows of a
   * site side by side on a desk, a tab and its duplicate. So a person's tab
   * is zoomed by its own page instead (preload/tab.ts, IPC.tabZoom):
   * Chromium keeps a zoom set by the page to that tab, and each document the
   * tab loads asks for it again (IPC.tabZoomGet), the next site's too. Kept
   * while the tab sleeps; not across a restart. (Until 2026-10-14 zoom was by
   * site, as Chromium has it.)
   */
  readonly #tabZoom = new Map<string, number>();

  /** Whether a tab's page runs the preload that zooms it (#tabZoom); any other is zoomed by site. */
  #zoomsOwnPage(tab: ManagedTab): boolean {
    return tab.info.kind === "human" && this.#tabPreload !== "";
  }

  /** The zoom a tab's page is at. (Not Chromium's word for a tab's own zoom, which it can lose across a navigation.) */
  #zoomOf(tab: ManagedTab): number {
    if (this.#zoomsOwnPage(tab)) return this.#tabZoom.get(tab.info.id) ?? 1;
    return tab.view.webContents.isDestroyed() ? 1 : tab.view.webContents.getZoomFactor();
  }

  #setZoom(tab: ManagedTab, factor: number): void {
    const contents = tab.view.webContents;
    if (!this.#zoomsOwnPage(tab)) {
      if (!contents.isDestroyed()) contents.setZoomFactor(factor);
      return;
    }
    if (factor === 1) this.#tabZoom.delete(tab.info.id);
    else this.#tabZoom.set(tab.info.id, factor);
    // (A document still to start asks for it as it does.)
    if (!contents.isDestroyed()) contents.send(IPC.tabZoom, factor);
  }

  /** The zoom the page of a tab (by its contents) is to have, as its document starts (IPC.tabZoomGet). */
  tabZoomFor(contentsId: number): number {
    const tab = this.#tabForWebContents(contentsId);
    return tab === undefined ? 1 : this.#zoomOf(tab);
  }

  async controlMedia(tabId: string, control: MediaControl): Promise<void> {
    const tab = this.#tabs.get(tabId);
    if (
      tab === undefined ||
      tab.info.kind !== "human" ||
      tab.view.webContents.isDestroyed()
    )
      return;
    if (control.type === "focus") {
      await this.selectTab(tabId);
      tab.view.webContents.focus();
      return;
    }
    if (control.type === "followText") {
      await this.#setFollowText(tabId, control.enabled);
      return;
    }
    if (control.type === "dismiss") {
      this.#suppressedMedia.add(tabId);
      this.#clearPendingMedia(tabId);
      if (this.#mediaPreview?.tabId === tabId) this.setMediaPreview(null);
      const removed = this.#media.delete(tabId);
      tab.view.webContents.send(IPC.mediaCommand, control);
      if (removed) this.#emitMedia();
      // An unlisted tab exists only to be this card. Dismissing the card is
      // the only way to close it — there is no row to close instead — so the
      // dismissal takes the tab with it rather than stranding it.
      if (tab.info.unlisted) void this.closeTab(tabId, { force: true });
      return;
    }
    const info = this.#media.get(tabId);
    if (control.type === "mute") {
      if (tab.view.webContents.isAudioMuted()) {
        tab.view.webContents.setAudioMuted(false);
      } else if (info?.elementMuted === true) {
        tab.view.webContents.send(IPC.mediaCommand, control);
        return;
      } else {
        tab.view.webContents.setAudioMuted(true);
      }
      if (info !== undefined) {
        const wasWatched = watchedVideo(info);
        info.muted = tab.view.webContents.isAudioMuted() || info.elementMuted;
        if (watchedVideo(info) && !wasWatched) this.#yieldBackgroundVideos(tabId);
        this.#emitMedia();
      }
      return;
    }
    // Turned up, a player muted page-wide (the card's mute) is heard again: the volume is what was asked for. Its
    // page sets its element's own volume (and lifts that element's mute).
    if (control.type === "setVolume" && control.volume > 0 && tab.view.webContents.isAudioMuted()) {
      tab.view.webContents.setAudioMuted(false);
      if (info !== undefined) {
        const wasWatched = watchedVideo(info);
        info.muted = info.elementMuted;
        if (watchedVideo(info) && !wasWatched) this.#yieldBackgroundVideos(tabId);
        this.#emitMedia();
      }
    }
    if (control.type === "pictureInPicture") {
      await tab.view.webContents.executeJavaScript(
        PICTURE_IN_PICTURE_SCRIPT,
        true,
      );
      return;
    }
    // A play from a card is a choice of what to watch, whatever the card's
    // mute: the other background videos yield now rather than when (and only
    // if) the page reports the sound on.
    if (control.type === "playPause" && info?.hasVideo === true && !info.playing)
      this.#yieldBackgroundVideos(tabId);
    tab.view.webContents.send(IPC.mediaCommand, control);
  }

  /**
   * Only one video plays in the background at a time. The one in `keepTabId`
   * has just started (or just became the one being watched), so every other
   * playing video whose tab is not on screen pauses; its card stays in the
   * stack, paused, for resuming. A pane's video is left alone — a split can
   * show two on purpose — and so is one presented in PiP or fullscreen,
   * which the stack does not list.
   */
  #yieldBackgroundVideos(keepTabId: string): void {
    const visible = new Set(this.#visibleTabIds());
    for (const info of this.#media.values()) {
      if (
        info.tabId === keepTabId ||
        !info.hasVideo ||
        !info.playing ||
        info.presenting ||
        visible.has(info.tabId)
      )
        continue;
      const tab = this.#tabs.get(info.tabId);
      if (tab === undefined || tab.view.webContents.isDestroyed()) continue;
      tab.view.webContents.send(IPC.mediaCommand, { type: "pause" } satisfies MediaControl);
    }
  }

  /**
   * The foreground changed: a tab that was showing a playing video may have
   * just joined the background while another video was already playing
   * there (a card played while a pane played). The one most recently
   * started with its sound on is the one being watched; the rest yield.
   */
  #settleBackgroundVideos(): void {
    const visible = new Set(this.#visibleTabIds());
    const contenders = [...this.#media.values()]
      .filter((info) => watchedVideo(info) && !info.presenting && !visible.has(info.tabId))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
    if (contenders.length > 1) this.#yieldBackgroundVideos(contenders[0]!.tabId);
  }

  /**
   * Re-compose the playing tab's existing WebContentsView into the sidebar.
   * The tab preload presents its selected video as the document surface, so
   * playback, captions, site controls, and MediaSession all remain original.
   */
  setMediaPreview(preview: MediaPreviewPlacement | null): void {
    const previous = this.#mediaPreview;
    const tab = preview === null ? undefined : this.#tabs.get(preview.tabId);
    const media = preview === null ? undefined : this.#media.get(preview.tabId);
    // A card whose tab is still in a pane is a placement waiting to matter,
    // rather than an invalid one, so nothing here tests the layout: the shell
    // reports the card from the same commit that drops the tab from the
    // layout, and the sidebar's effects run before the pane grid's. Rejecting
    // it for that frame left the page hidden between the two messages — long
    // enough for a site to notice its player went off screen. #applyLayout
    // keeps a pane ahead of a card, so holding the placement changes nothing
    // until the pane is gone.
    const valid =
      preview !== null &&
      tab !== undefined &&
      tab.info.kind === "human" &&
      !tab.view.webContents.isDestroyed() &&
      media?.hasVideo === true &&
      !media.presenting &&
      preview.bounds.width >= 1 &&
      preview.bounds.height >= 1;
    const next = valid
      ? { tabId: preview.tabId, bounds: this.#clampWindowBounds(preview.bounds) }
      : null;

    if (previous?.tabId !== next?.tabId) this.#clearMediaPreview();
    this.#mediaPreview = next;
    this.#applyLayout();
    if (next !== null && previous?.tabId !== next.tabId) this.#raiseMediaPreview();
  }

  /**
   * Take the sidebar preview down: the tab goes back to presenting its own
   * document, and the shell hears that nothing is hovered. Every path that
   * drops a preview goes through here — a hover that outlives the view it
   * described leaves the card stuck in its hovered state, since the shell
   * only ever learns the hover ended from this message. Lays out nothing;
   * the caller does that once the rest of its change has settled — and the
   * layout pass is what takes the presentation off the page.
   */
  #clearMediaPreview(): void {
    const preview = this.#mediaPreview;
    if (preview === null) return;
    this.#mediaPreview = null;
    if (!this.#window.isDestroyed())
      this.#window.webContents.send(IPC.mediaPreviewHoverChanged, null);
  }

  /**
   * The tabs whose loudness the desk's rail shows (docs/desk.md, "Now
   * playing"): each page measures its media from a capture while it is
   * listed, and stops when it is not (the tab preload's meter).
   */
  setMediaMeters(tabIds: readonly string[]): void {
    const next = new Set(tabIds.filter((tabId) => this.#tabs.has(tabId)));
    for (const tabId of this.#mediaMeters) if (!next.has(tabId)) this.#sendMediaMeter(tabId, false);
    for (const tabId of next) if (!this.#mediaMeters.has(tabId)) this.#sendMediaMeter(tabId, true);
    this.#mediaMeters = next;
  }

  #sendMediaMeter(tabId: string, on: boolean): void {
    const contents = this.#tabs.get(tabId)?.view.webContents;
    if (contents !== undefined && !contents.isDestroyed()) contents.send(IPC.mediaMeter, on);
  }

  /** A metered page's loudness, relayed to the shell; any other page's is not wanted. */
  acceptMediaLevel(senderId: number, level: number | null): void {
    const tab = this.#tabForWebContents(senderId);
    if (tab === undefined || !this.#mediaMeters.has(tab.info.id) || this.#window.isDestroyed()) return;
    this.#window.webContents.send(IPC.mediaLevelChanged, { tabId: tab.info.id, level });
  }

  /** Forward hover only from the tab currently presented in the sidebar. */
  acceptMediaPreviewHover(senderId: number, hovered: boolean): void {
    const preview = this.#mediaPreview;
    if (preview === null) return;
    const tab = this.#tabs.get(preview.tabId);
    if (tab?.view.webContents.id !== senderId) return;
    this.#window.webContents.send(
      IPC.mediaPreviewHoverChanged,
      hovered ? preview.tabId : null,
    );
  }

  /** The live tab bound to a sidebar shelf entry, if the entry is open. */
  /**
   * Whether a tab anchored to `anchorId` should let go of that anchor when
   * it joins a split view. The sidebar answers "yes" for favorites: a page
   * shown in the tab list is a day tab of its own, not the favorite's tile,
   * so its selection and navigation stop reflecting on the tile.
   */
  anchorLeavesOnSplit: (anchorId: string, spaceId: string) => boolean = () => false;

  tabForAnchor(anchorId: string): BrowserTabInfo | null {
    for (const tabId of this.#tabOrder) {
      const info = this.#tabInfo(tabId);
      if (info?.spaceId === this.activeSpaceId() && info.anchorId === anchorId)
        return { ...info };
    }
    return null;
  }

  /** Bind a tab to a shelf entry (or free it with null). One tab per anchor: a prior holder is freed. */
  setAnchor(tabId: string, anchorId: string | null): void {
    this.#setAnchor(tabId, anchorId);
    this.#onChange();
  }

  /**
   * setAnchor without the publish, for a change made in steps (bringDownPage). A tab bound to an entry is its own page:
   * it lets go of any link it had, and so does any other tab linked to that entry (one page per entry —
   * BrowserTabInfo.linkedAnchorId, since 2026-10-14).
   */
  #setAnchor(tabId: string, anchorId: string | null): void {
    const info = this.#tabInfo(tabId);
    if (info === null) return;
    const changed = new Set<ManagedTab>();
    if (anchorId !== null) {
      for (const otherId of this.#tabOrder) {
        const other = this.#tabInfo(otherId);
        if (other?.spaceId !== info.spaceId || other.id === tabId) continue;
        if (other.linkedAnchorId === anchorId) delete other.linkedAnchorId;
        if (other.anchorId === anchorId) {
          other.anchorId = null;
          const managed = this.#tabs.get(other.id);
          if (managed !== undefined) changed.add(managed);
        }
      }
      delete info.linkedAnchorId;
    }
    // A page's group follows its page to the entry it is the page of now (a favorite made a pin); let go of its entry,
    // the page leaves its group a group like any other (#reconcileTabGroups).
    const led = info.anchorId === null ? undefined : [...this.#tabGroups.values()].find((group) => group.anchorId === info.anchorId && group.tabIds.includes(info.id));
    if (led !== undefined && anchorId !== null) this.#tabGroups.set(led.id, { ...led, anchorId });
    info.anchorId = anchorId;
    const managed = this.#tabs.get(info.id);
    if (managed !== undefined) changed.add(managed);
    for (const tab of changed) this.#sendGlanceConfiguration(tab);
  }

  /**
   * Link a tab to a shelf entry — the entry's page brought into a space, still its entry's (BrowserTabInfo
   * .linkedAnchorId, docs/spaces.md §1, "A favorite in a space"; since 2026-10-14) — or end its link (null): the
   * SidebarTabHost port's, for the shelf's own commands (a favorite made a pin takes its page in a space with it; an
   * entry removed ends it).
   */
  setLink(tabId: string, anchorId: string | null): void {
    if (this.#setLink(tabId, anchorId)) this.#onChange();
  }

  /**
   * Whether a tab is one of Home's (SidebarTabHost.inHome, docs/spaces.md §1, "A favorite in a space"): a loose
   * space's — a Home tab — or an entry's page alone in its page's space; not in a drawn space, nor leading a page's
   * space with tabs beside it (the rail draws both: shell-ui's isHomeSpace).
   */
  inHome(tabId: string): boolean {
    const group = tabGroupOf([...this.#tabGroups.values()], tabId);
    return group === null || this.#isHomeSpace(group);
  }

  /** Whether a space is one of Home's (docs/double-sidebar.md §1): a loose tab's — a Home tab — or a page's alone. */
  #isHomeSpace(group: TabGroupInfo): boolean {
    return group.loose === true || (group.anchorId !== undefined && group.tabIds.length < 2);
  }

  /**
   * A Home space made a space of its own where it stands (TabGroupCommand `ownSpace`; docs/double-sidebar.md §1,
   * "Breaking away"): its window taken off the whole desk by the person, or something put in its Context. The same
   * space — its id, so the desk stays on it, its window where it was let go, its Stack and conversation with it — drawn
   * now, on the rail: the person's, coloured beside its neighbours, named by the namer. A page's lets go of its entry,
   * linked to it (docs/spaces.md §1, "A favorite in a space"). False, nothing changed, for any other space — or with no
   * room for another (MAX_TAB_GROUPS_PER_SPACE): it stays Home's. A space of WINDOWS (TabGroupInfo.windows,
   * docs/space-tabs.md): a Home tab broke away as it always has — its window where it was let go, a file's window
   * opening beside it — never into a space showing its tabs one at a time, which would gather them up again.
   */
  ownSpace(groupId: string): boolean {
    const group = this.#tabGroups.get(groupId);
    const spaceId = this.#spaceOf(groupId);
    if (group === undefined || spaceId === null || !this.#isHomeSpace(group) || group.tabIds.length !== 1) return false;
    if (!this.hasRoomForSpace(spaceId)) return false;
    const tabId = group.tabIds[0]!;
    const entry = group.anchorId;
    this.#withPublishHeld(() => {
      const { loose: _loose, anchorId: _anchorId, beforeUnit: _beforeUnit, ...rest } = group;
      const neighbours = [...this.#tabGroups.values()].filter((other) => other.id !== groupId && other.loose !== true && other.anchorId === undefined && this.#groupSpaceIds.get(other.id) === spaceId);
      const next: TabGroupInfo = { ...asPersons(rest), color: nextTabGroupColor(neighbours), windows: true };
      this.#tabGroups.set(groupId, next);
      // (Its page let go of after its space is drawn: a page's space without its page would be let go of — of one tab, a
      // Home tab again — by the reconcile.)
      if (entry !== undefined) {
        this.#setAnchor(tabId, null);
        this.#setLink(tabId, entry);
      }
      this.#reconcileTabGroups();
      this.#nameTabGroup(this.#tabGroups.get(groupId) ?? next);
      this.#onChange();
    });
    return true;
  }

  /**
   * A space's tabs shown as windows on its desk, or as a browser's tabs, one at a time filling it (TabGroupCommand
   * `setWindows`, TabGroupInfo.windows; docs/space-tabs.md): the person's word — the space's Tabs/Windows control, its
   * menu — or the desk's, a window taken off the whole desk or a second one brought out. The desk follows the snapshot.
   * False, nothing changed, for a Home tab's space (a loose one, the whole desk already) or one already so.
   */
  setWindows(groupId: string, windows: boolean): boolean {
    const group = this.#tabGroups.get(groupId);
    if (group === undefined || group.loose === true || (group.windows === true) === windows) return false;
    const { windows: _windows, ...rest } = group;
    this.#tabGroups.set(groupId, windows ? { ...rest, windows: true } : rest);
    this.#onChange();
    return true;
  }

  /**
   * An entry's page in a space let go of its entry where it stands (SidebarTabHost.releaseEntryPage: the entry chosen
   * opens afresh in Home) — in one publish: linked, the link ends; leading its page's space, that space is a space of
   * its own (#letGoOfPage), set down at the foot of the spaces, as Make it a space of its own leaves it. False, nothing
   * changed, when that space would need room the Profile has not got (MAX_TAB_GROUPS_PER_SPACE): let go of past the
   * bound, it would fall apart into Home tabs, its Stack and conversation orphaned — counted as bringDownPage counts it.
   */
  releaseEntryPage(tabId: string): boolean {
    const info = this.#tabInfo(tabId);
    if (info === null) return false;
    const led = info.anchorId === null ? undefined : [...this.#tabGroups.values()].find((group) => group.anchorId === info.anchorId && group.tabIds.includes(tabId));
    if (this.tabGroups(info.spaceId).length + drawnSpacesBroughtDown(null, led?.tabIds.length ?? null) > MAX_TAB_GROUPS_PER_SPACE) return false;
    return this.#withPublishHeld(() => {
      this.#setLink(tabId, null);
      if (info.anchorId !== null) {
        this.#setAnchor(tabId, null);
        this.#reconcileTabGroups();
        const own = tabGroupOf([...this.#tabGroups.values()], tabId);
        if (own !== null && own.loose !== true) this.#placeAtDayUnit(info.spaceId, own.tabIds, Number.MAX_SAFE_INTEGER, tabGroupUnitId(own.id));
      }
      this.#onChange();
      return true;
    });
  }

  /**
   * setLink without the publish; whether anything changed. One tab per entry: another tab linked to it lets go. Never
   * an anchored tab (it is an entry's own page), nor while the entry has a page of its own anchored: one page per
   * entry, and the anchored one is it.
   */
  #setLink(tabId: string, anchorId: string | null): boolean {
    const info = this.#tabInfo(tabId);
    if (info === null) return false;
    if (anchorId === null) {
      if (info.linkedAnchorId === undefined) return false;
      delete info.linkedAnchorId;
      return true;
    }
    if (info.anchorId !== null || info.kind !== "human" || info.unlisted) return false;
    if (info.linkedAnchorId === anchorId) return false;
    const others = this.#spaceTabIds(info.spaceId).flatMap((otherId) => {
      const other = otherId === tabId ? null : this.#tabInfo(otherId);
      return other === null ? [] : [other];
    });
    if (others.some((other) => other.anchorId === anchorId)) return false;
    for (const other of others) if (other.linkedAnchorId === anchorId) delete other.linkedAnchorId;
    info.linkedAnchorId = anchorId;
    return true;
  }

  /**
   * Name a shell-drawn page's tab (docs/notes.md §4). The placeholder
   * document main serves at `pistachio://notes/<id>` is static — it cannot
   * know the note's title — so the page that draws the pane says what the
   * strip should read, exactly as `page-title-updated` would have. Only a
   * shell page may: a tab showing somebody's site names itself.
   */
  setShellPageTitle(tabId: string, title: string): void {
    const tab = this.#tabs.get(tabId) ?? (this.#glance?.tab.info.id === tabId ? this.#glance.tab : undefined);
    if (tab === undefined) throw new Error(`no tab ${tabId}`);
    if (!isShellPageUrl(tab.info.url)) throw new Error("only a shell page may name its own tab");
    tab.shellTitle = { url: tab.info.url, title };
    if (tab.info.title === title) return;
    tab.info.title = title;
    const shown = tab.history?.entries[tab.history.index];
    if (shown !== undefined && shown.url === tab.info.url) shown.title = title;
    this.#publishManagedTab(tab);
  }

  activeTab(): BrowserTabInfo | null {
    const tab =
      this.#activeTabId === null
        ? undefined
        : this.#tabs.get(this.#activeTabId);
    return tab === undefined ? null : { ...tab.info };
  }

  glance(): GlanceState | null {
    const glance = this.#glance;
    // (Back with its tab, it is published once its backdrop is taken afresh: #settleBackdrop.)
    if (glance === null || glance.refreshing !== null) return null;
    return {
      tab: { ...glance.tab.info },
      ownerTabId: glance.ownerTabId,
      source: { ...glance.source },
      backgroundStills: glance.backgroundStills.map((still) => ({ ...still })),
      returns: glance.returns,
    };
  }

  tab(tabId: string): BrowserTabInfo | null {
    const info = this.#tabInfo(tabId);
    return info === null ? null : { ...info };
  }

  sessionForTab(tabId: string): Session {
    return this.#requireTab(tabId).view.webContents.session;
  }

  /**
   * Synthesize `text` and open its player page as a background tab in the
   * source tab's Space, so the media stack shows the ordinary playback card.
   */
  async readAloud(
    text: string,
    // (A tab, or since 2026-10-09 no tab at all — a reply read in an empty space: `id` null, the card leads nowhere.)
    source: ReadAloudSource,
    options: { maxChars?: number } = {},
  ): Promise<void> {
    const id = randomUUID();
    const abort = new AbortController();
    const excerpt = text.replace(/\s+/gu, " ").trim();
    this.#readAloudJobs.set(id, {
      abort,
      status: {
        id,
        phase: "generating",
        sourceTitle: source.title,
        excerpt: excerpt.length > 120 ? `${excerpt.slice(0, 117).trimEnd()}…` : excerpt,
        startedAt: Date.now(),
        message: null,
      },
    });
    this.#emitReadAloud();
    try {
      // Resolves once the first piece is spoken; the rest follows while it plays.
      const { id: clipId, url, settled } = await this.#readAloud.speak(
        {
          text,
          sourceTitle: source.title,
          sourceUrl: source.url,
          faviconUrl: source.faviconUrl,
          ...(options.maxChars === undefined ? {} : { maxChars: options.maxChars }),
        },
        abort.signal,
      );
      if (abort.signal.aborted) {
        this.#readAloud.abandon(clipId);
        return;
      }
      const playerTabId = await this.createTab(url, {
        spaceId: source.spaceId,
        activate: false,
        // The player is a page only so the media observer reports it; it is
        // driven entirely from the sidebar's media card.
        unlisted: true,
      });
      this.#readAloudPlayers.set(playerTabId, { clipId, sourceTabId: source.id, follow: false });
      this.#readAloudJobs.delete(id);
      this.#emitReadAloud();
      void settled.then(() => this.#readAloudSettled(clipId, source.title));
    } catch (error) {
      const job = this.#readAloudJobs.get(id);
      if (job === undefined) return;
      console.error("[read-aloud]", error);
      job.abort = null;
      job.status = {
        ...job.status,
        phase: "failed",
        message: error instanceof Error && error.message !== "" ? error.message : "The selection could not be spoken.",
      };
      this.#emitReadAloud();
      setTimeout(() => {
        if (this.#readAloudJobs.get(id) === job) {
          this.#readAloudJobs.delete(id);
          this.#emitReadAloud();
        }
      }, READ_ALOUD_FAILURE_LINGER_MS);
    }
  }

  readAloudJobs(): ReadAloudStatus[] {
    return [...this.#readAloudJobs.values()].map((job) => ({ ...job.status }));
  }

  /** Stop a generating job, or clear a failed one, from the shell's toast. */
  cancelReadAloud(id: string): void {
    const job = this.#readAloudJobs.get(id);
    if (job === undefined) return;
    this.#readAloudJobs.delete(id);
    job.abort?.abort(new Error("Read aloud cancelled."));
    this.#emitReadAloud();
  }

  #emitReadAloud(): void {
    this.#onReadAloudChange(this.readAloudJobs());
  }

  /**
   * A clip that stopped before its last piece — the voice failed twice in a
   * row — says so where the generating toast was; a clip dismissed mid-way
   * has nothing to report.
   */
  #readAloudSettled(clipId: string, sourceTitle: string): void {
    const clip = this.#readAloud.clip(clipId);
    const playing = [...this.#readAloudPlayers.values()].some((player) => player.clipId === clipId);
    if (clip === null || clip.error === null || !playing) return;
    const id = randomUUID();
    const job = {
      abort: null,
      status: {
        id,
        phase: "failed" as const,
        sourceTitle,
        excerpt: "",
        startedAt: Date.now(),
        message: `Stopped early: ${clip.error}`,
      },
    };
    this.#readAloudJobs.set(id, job);
    this.#emitReadAloud();
    setTimeout(() => {
      if (this.#readAloudJobs.get(id) === job) {
        this.#readAloudJobs.delete(id);
        this.#emitReadAloud();
      }
    }, READ_ALOUD_FAILURE_LINGER_MS);
  }

  /* ---- Following the text ------------------------------------------ */

  /** What a player tab's card offers: null unless its source page is still around. */
  #followTextState(playerTabId: string): BrowserMediaInfo["followText"] {
    const player = this.#readAloudPlayers.get(playerTabId);
    if (player === undefined || player.sourceTabId === null) return null;
    if (!this.#tabs.has(player.sourceTabId) && !this.#dormantTabs.has(player.sourceTabId)) return null;
    return player.follow ? "on" : "off";
  }

  /**
   * Start or stop lighting the clip's words on the page they came from.
   * Starting also brings that page forward: following is for watching.
   */
  async #setFollowText(playerTabId: string, enabled: boolean): Promise<void> {
    const player = this.#readAloudPlayers.get(playerTabId);
    if (player === undefined || player.sourceTabId === null) return;
    player.follow = enabled;
    const info = this.#media.get(playerTabId);
    if (info !== undefined) {
      info.followText = this.#followTextState(playerTabId);
      this.#emitMedia();
    }
    if (!enabled) {
      this.#sendFollow(player.sourceTabId, { type: "stop" });
      return;
    }
    await this.selectTab(player.sourceTabId);
    this.#sendFollowScript(playerTabId);
  }

  /** The whole script — text and measured pieces — with where the player is now. */
  #sendFollowScript(playerTabId: string): void {
    const player = this.#readAloudPlayers.get(playerTabId);
    if (player === undefined || !player.follow || player.sourceTabId === null) return;
    const clip = this.#readAloud.clip(player.clipId);
    if (clip === null) return;
    const info = this.#media.get(playerTabId);
    this.#sendFollow(player.sourceTabId, {
      type: "script",
      script: {
        clipId: clip.id,
        text: clip.request.text,
        pieces: clip.pieces.map(({ charStart, charEnd, seconds }) => ({ charStart, charEnd, seconds })),
        done: clip.done,
      },
      sync: info === undefined ? null : followSync(info),
    });
  }

  /** Where the player is, for the page to project between reports. */
  #syncFollow(playerTabId: string, info: BrowserMediaInfo): void {
    const player = this.#readAloudPlayers.get(playerTabId);
    if (player === undefined || !player.follow || player.sourceTabId === null) return;
    this.#sendFollow(player.sourceTabId, { type: "sync", clipId: player.clipId, sync: followSync(info) });
  }

  #sendFollow(sourceTabId: string, message: ReadAloudFollowMessage): void {
    const tab = this.#tabs.get(sourceTabId);
    if (tab === undefined || tab.view.webContents.isDestroyed()) return;
    tab.view.webContents.send(IPC.readAloudFollow, message);
  }

  /** Another piece was measured: the following page gets the longer script. */
  #readAloudProgress(clip: ReadAloudClip): void {
    for (const [playerTabId, player] of this.#readAloudPlayers) {
      if (player.clipId === clip.id && player.follow) this.#sendFollowScript(playerTabId);
    }
  }

  /** A source page has a new document (a navigation, a wake): light it again if it has the words. */
  #resumeFollow(sourceTabId: string): void {
    for (const [playerTabId, player] of this.#readAloudPlayers) {
      if (player.sourceTabId === sourceTabId && player.follow) this.#sendFollowScript(playerTabId);
    }
  }

  /**
   * A tab left: a player's clip stops being spoken and its page stops
   * following; a source page that closed leaves its card without the
   * follow control. A source page that was suspended or moved keeps its
   * place — it comes back with a new document, and `#resumeFollow` lights
   * that one.
   */
  #readAloudTabGone(tabId: string, how: "closed" | "suspended"): void {
    const player = this.#readAloudPlayers.get(tabId);
    if (player !== undefined) {
      this.#readAloudPlayers.delete(tabId);
      this.#readAloud.abandon(player.clipId);
      if (player.follow && player.sourceTabId !== null) this.#sendFollow(player.sourceTabId, { type: "stop" });
    }
    if (how !== "closed") return;
    let changed = false;
    for (const [playerTabId, other] of this.#readAloudPlayers) {
      if (other.sourceTabId !== tabId) continue;
      other.sourceTabId = null;
      other.follow = false;
      const info = this.#media.get(playerTabId);
      if (info !== undefined && info.followText !== null) {
        info.followText = null;
        changed = true;
      }
    }
    if (changed) this.#emitMedia();
  }

  /* ---- Reader view ------------------------------------------------- */

  /**
   * Show the tab's article stripped to its prose, or return to the page it
   * was read from when the tab is already showing one. The tab navigates in
   * place, so Back leaves reader view the way it leaves any other page.
   *
   * Returns false when the page has no article to show — reader view is
   * offered, never forced.
   */
  async toggleReaderView(tabId: string): Promise<boolean> {
    const tab = this.#requireTab(tabId);
    const current = this.#readerEntryForUrl(tab.info.url);
    if (current !== null) {
      await tab.view.webContents.loadURL(current.article.url);
      return true;
    }
    const article = await extractReaderArticle(tab.view.webContents);
    if (article === null) return false;
    // The same piece opened twice keeps one address rather than leaking entries.
    const existing = this.#reader.findByUrl(article.url);
    const { url } = existing === null ? this.#reader.open(article, tabId) : { url: readerUrl(existing.id) };
    await tab.view.webContents.loadURL(url);
    return true;
  }

  /** Whether this tab is currently showing a reader page. */
  isReaderView(tabId: string): boolean {
    const info = this.#tabInfo(tabId);
    return info !== null && this.#readerEntryForUrl(info.url) !== null;
  }

  #readerEntryForUrl(url: string): { id: string; article: ReaderArticle } | null {
    const match = /^pistachio:\/\/reader\/([0-9a-f]{32})$/u.exec(url);
    if (match === null) return null;
    const entry = this.#reader.entry(match[1] ?? "");
    return entry === null ? null : { id: entry.id, article: entry.article };
  }

  /**
   * What the reader page's toolbar can do. Each one runs where the app's
   * policy already applies — the copy verdict for the clipboard, the download
   * verdict for the save dialog — rather than in the page.
   */
  #readerActions(): ReaderActions {
    const tabForArticle = (article: ReaderArticle): ManagedTab | null => {
      for (const tab of this.#tabs.values()) {
        if (tab.info.url === article.url || this.#readerEntryForUrl(tab.info.url)?.article.url === article.url) {
          return tab;
        }
      }
      return null;
    };
    return {
      speak: async (article) => {
        // The reader page asking to be spoken IS a tab; without one there is
        // no Space to open the player in.
        const info = tabForArticle(article)?.info ?? this.activeTab();
        if (info === null) throw new Error("There is no tab to play this in.");
        await this.readAloud(
          readerSpeechText(article),
          { ...info, title: article.title, url: article.url },
          { maxChars: READ_ALOUD_MAX_ARTICLE_CHARS },
        );
      },
      copy: async (article, markdown) => {
        const tab = tabForArticle(article);
        if (tab !== null) {
          const verdict = this.#actionVerdict(tab, "copy");
          this.#recordPolicy(tab, "copy", verdict.decision, verdict.source, verdict.reason);
          if (verdict.decision === "block") throw new Error("Copying is blocked here.");
        }
        clipboard.writeText(markdown);
        await Promise.resolve();
      },
      save: async (article, markdown) => {
        const tab = tabForArticle(article);
        if (tab !== null) {
          const verdict = this.#actionVerdict(tab, "download");
          this.#recordPolicy(tab, "download", verdict.decision, verdict.source, verdict.reason);
          if (verdict.decision === "block") throw new Error("Saving is blocked here.");
        }
        const { canceled, filePath } = await dialog.showSaveDialog(this.#window, {
          defaultPath: `${pageFileName(article.title, article.url)}.md`,
          filters: [
            { name: "Markdown", extensions: ["md", "markdown"] },
            { name: "All Files", extensions: ["*"] },
          ],
        });
        if (canceled || filePath === "") return false;
        await writeFile(filePath, markdown, "utf8");
        return true;
      },
      chat: async (article) => {
        const insert = selectionInsert(readerSpeechText(article), {
          title: article.title,
          url: article.url,
        });
        if (insert === null) throw new Error("There was nothing to send.");
        this.#window.webContents.send(IPC.shellCommand, { type: "attachToChat", insert });
        await Promise.resolve();
      },
      bookmark: async (article) => {
        await this.#bookmarkArticle(article.url, article.title);
      },
    };
  }

  /**
   * A web page's view in a Profile's session (#createManagedTab), before what one tab adds (a file's scripts off, an
   * agent's WebAuth off): the person's get the tab preload. A warm view (`warm-tab-view`) is made with exactly these.
   */
  #webTabPreferences(partition: string, kind: BrowserTabInfo["kind"]): WebPreferences {
    return {
      partition,
      // In every frame, not only the top one: Shields protect each frame
      // from its first script (preload/tab.ts runs the rest top-only).
      ...(kind === "human" && this.#tabPreload !== ""
        ? { preload: this.#tabPreload, nodeIntegrationInSubFrames: true, additionalArguments: tabPreloadArguments() }
        : {}),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    };
  }

  /** The page a tab shows when nothing chose one: Settings → General → Home page. */
  #homeUrl(): string {
    return this.#settings().general.homeUrl;
  }

  /**
   * Open a tab in a Profile (Space), the active one unless named. `group`
   * says which space (tab group) it joins (docs/spaces.md §2, "createTab
   * says which space"): `"current"` — the Profile's current space, where the
   * shell's new tabs, a palette choice and Reopen closed tab go; `"loose"` —
   * a space of its own, where a tab from any other path goes; or a space's
   * id. Absent, it is `"loose"`, shown or not: only a path that is the
   * person opening a tab where they are says `"current"` — the shell's
   * createTab (⌘T, New tab, the palette, the home page's links), a space's
   * New tab, Reopen closed tab, the fresh install's first tab. Shown
   * (`activate`, the default), a loose tab takes the desk to its own space.
   * (Until 2026-10-09 a shown tab defaulted to `"current"`: a consent page,
   * a welcome page or a scheduled task's tab grew the space in front into a
   * drawn one the namer then named.) An entry's page (`anchorId`) is its
   * page's space whatever this says, and a tab opened `beside` another joins
   * that one's space while it is on the desk (#setBeside) — a popup's, a
   * page's context menu's.
   */
  async createTab(
    url = this.#homeUrl(),
    options: {
      anchorId?: string | null;
      activate?: boolean;
      spaceId?: string;
      unlisted?: boolean;
      /** Placed after this tab, and in its group, before anything hears of it. */
      beside?: string;
      group?: "current" | "loose" | (string & {});
      /**
       * A file the person put here (main's open-file: one macOS asked
       * Pistachio to open; a file's link asking for a tab): its file:
       * address loads as itself. Any other caller's opens the home page — a
       * tab is only ever sent to a file by the person.
       */
      file?: boolean;
      /**
       * `false`: answered once the tab stands in its space, its page still
       * on its way — for a caller that must itself answer before a slow page
       * would let it (an extension's trigger, which has ten seconds:
       * main/space-making.ts, the scope's `tabs.create` with nobody there).
       * A page that then fails to load shows the tab's own error page, as
       * any does; nobody is left to be told.
       */
      awaitLoad?: boolean;
    } = {},
  ): Promise<string> {
    const spaceId = options.spaceId ?? this.activeSpaceId();
    if (this.#spaceStore.get(spaceId) === null)
      throw new Error("unknown Space");
    const activate = options.activate ?? true;
    return this.#createManagedTab({
      url,
      kind: "human",
      runId: null,
      activate,
      anchorId: options.anchorId ?? null,
      spaceId,
      unlisted: options.unlisted ?? false,
      group: options.group ?? "loose",
      ...(options.beside === undefined ? {} : { beside: options.beside }),
      ...(options.file === true ? { file: true } : {}),
      ...(options.awaitLoad === false ? { awaitLoad: false } : {}),
    });
  }

  /**
   * Open a hidden tab for the agent, in the person's Space session — their
   * sign-ins hold — but out of their sight: in no tab order, so in no list,
   * count, Space or desk; never activated or shown; muted, its media never a
   * card; asking no permission and opening no app; its pages not archived;
   * never put to sleep. Its pages are what the agent searches and browses
   * while the person goes on undisturbed. It belongs to `owner`, the
   * conversation it was opened for, which closes it when set aside
   * (closeHiddenTabs); past MAX_HIDDEN_TABS the owner's oldest closes. Only
   * the person asking to see its page shows it (selectTab,
   * showHiddenTabInGroup), and then it is an ordinary tab of theirs.
   */
  async openHiddenTab(owner: string, url = this.#homeUrl(), options: { spaceId?: string } = {}): Promise<string> {
    const spaceId = options.spaceId ?? this.activeSpaceId();
    if (this.#spaceStore.get(spaceId) === null) throw new Error("unknown Space");
    const opening = { owner, setAside: false };
    this.#hiddenOpening.add(opening);
    let tabId: string;
    try {
      tabId = await this.#createManagedTab({ url, kind: "human", runId: null, activate: false, spaceId, unlisted: true, hiddenFor: owner });
    } finally {
      this.#hiddenOpening.delete(opening);
    }
    // Its conversation was set aside while it was being made — before it was there to close: it goes now.
    if (opening.setAside) {
      void this.closeTab(tabId, { force: true });
      throw new Error("the conversation was set aside; its tab was closed");
    }
    const mine = this.hiddenTabs(owner).filter((tab) => tab.id !== tabId);
    for (const tab of mine.slice(0, Math.max(0, mine.length + 1 - MAX_HIDDEN_TABS))) void this.closeTab(tab.id, { force: true });
    this.#onChange();
    return tabId;
  }

  /** The agent's hidden tabs — `owner`'s alone, when named — oldest first. */
  hiddenTabs(owner?: string): BrowserTabInfo[] {
    return [...this.#tabs.values()].flatMap((tab) =>
      tab.info.hiddenFor !== undefined && (owner === undefined || tab.info.hiddenFor === owner) ? [{ ...tab.info }] : [],
    );
  }

  /** Close a conversation's hidden tabs: it was set aside, and what it looked up goes with it. Never asks to leave a page. */
  closeHiddenTabs(owner: string): void {
    for (const opening of this.#hiddenOpening) if (opening.owner === owner) opening.setAside = true;
    // A click of its agent's still settling opens nothing more: no tab is held hidden for a conversation that is gone.
    for (const hold of this.#popupsHiddenFor.values()) if (hold.owner === owner) hold.setAside = true;
    for (const tab of this.hiddenTabs(owner)) void this.closeTab(tab.id, { force: true });
  }

  /**
   * The person asked to see a hidden tab's page (`tab_show` in a group, at a
   * desk): it joins the group as one of their tabs, the group otherwise as it
   * was. False when the tab is not hidden, or the group is gone or in
   * another Space — a tab cannot change its Space's session.
   */
  showHiddenTabInGroup(groupId: string, tabId: string): boolean {
    const tab = this.#tabs.get(tabId);
    const group = this.#tabGroups.get(groupId);
    // (An empty space has its Profile too since 2026-10-09: the agent may show a page in one.)
    if (tab === undefined || tab.info.hiddenFor === undefined || group === undefined || this.#spaceOf(group.id) !== tab.info.spaceId) return false;
    this.#showHidden(tab, false);
    // The agent's addition leaves the group as it was: Tidy's own group stays Tidy's.
    this.addToTabGroup(groupId, [tabId], { byPerson: false });
    // (Shown in the empty space in front, it is the tab in use: a live tab, so at once.)
    void this.#enterIfIdle(groupId, [tabId]);
    this.#reconcileTabGroups();
    this.#onChange();
    return true;
  }

  /**
   * While the agent's own input works a tab — a click, a key, typing, and
   * the moment it settles — a page it opens in a new tab opens hidden, as
   * `owner`'s (#installWindowOpenHandler): the input is the agent's, so what
   * it opens is the agent's to show or not, whoever's tab it was in.
   */
  holdPopupsHidden(tabId: string, owner: string): () => void {
    const hold = { owner, setAside: false };
    this.#popupsHiddenFor.set(tabId, hold);
    return () => {
      if (this.#popupsHiddenFor.get(tabId) === hold) this.#popupsHiddenFor.delete(tabId);
    };
  }

  /**
   * A hidden tab becomes one of the person's: at the end of the row, heard, its media a card, its pages archived from
   * here on. `publish` false: the caller puts it in a space before anything hears of it (a publish would give it a loose
   * one first).
   */
  #showHidden(tab: ManagedTab, publish = true): void {
    if (tab.info.hiddenFor === undefined) return;
    delete tab.info.hiddenFor;
    tab.info.unlisted = false;
    tab.info.lastActiveAt = Date.now();
    if (!this.#tabOrder.includes(tab.info.id)) this.#tabOrder.push(tab.info.id);
    if (!tab.view.webContents.isDestroyed()) {
      tab.view.webContents.setAudioMuted(false);
      this.#hooks.onArchiveTab?.(tab.info.id, tab.view.webContents);
    }
    if (publish) this.#onChange();
  }

  /**
   * Open a second human tab on the same page, placed beside the original in
   * the tab order, with a copy of the original's back/forward stack and the
   * page state Chromium last committed for it (scroll position, form
   * values) so it can be browsed on as a branch. The copy is its own tab —
   * no anchor, and its stack diverges from here — so closing either leaves
   * the other untouched.
   */
  async duplicateTab(tabId: string, activate = true): Promise<string> {
    const info = this.#tabInfo(tabId);
    if (info === null) throw new Error("unknown tab");
    if (info.kind !== "human")
      throw new Error("only a person's tabs can be duplicated");
    const source = this.#tabs.get(tabId);
    const history =
      source !== undefined
        ? (captureTabHistory(source.view.webContents, true) ?? source.history)
        : (this.#dormantTabs.get(tabId)?.history ?? null);
    const duplicateId = await this.#createManagedTab({
      url: info.url,
      kind: "human",
      runId: null,
      activate,
      spaceId: info.spaceId,
      history,
      beside: tabId,
      // (A tab's own file is the person's: its copy opens it too.)
      file: isLocalFileUrl(info.url),
    });
    // At the zoom it was copied at, from then on its own (#tabZoom).
    const zoom = this.#tabZoom.get(tabId);
    const copy = this.#tabs.get(duplicateId);
    if (zoom !== undefined && copy !== undefined) this.#setZoom(copy, zoom);
    this.#onChange();
    return duplicateId;
  }

  /**
   * A new tab set straight after `beside` in the row, and into its tab group, after it (#createManagedTab's `beside`).
   * `grow`: a second window on `beside`'s (a Glance taken in as a tile beside it), so a Home tab's space takes it too,
   * grown into a space of two as its row's + grows it (addToTabGroup), back to Home once one is closed.
   */
  #setBeside(tabId: string, beside: string, grow = false): void {
    if (!this.#tabOrder.includes(beside)) return;
    const order = this.#tabOrder.filter((id) => id !== tabId);
    order.splice(order.indexOf(beside) + 1, 0, tabId);
    this.#tabOrder.splice(0, this.#tabOrder.length, ...order);
    const group = tabGroupOf([...this.#tabGroups.values()], beside);
    // (A page's space takes it only while it is current or a desk turn holds it (#onDesk): elsewhere its page is its
    // entry's, and a copy of it is a tab of its own. A Home tab's never does (#isHomeSpace, since 2026-10-14): Home is a
    // browser's tabs, each the whole desk, and a tab opened from one is a Home tab of its own — a loose space of its own —
    // unless it is a second window on it, `grow`.)
    if (group !== null && (grow || !this.#isHomeSpace(group)) && (group.anchorId === undefined || this.#onDesk(beside))) this.addToTabGroup(group.id, [tabId], { index: group.tabIds.indexOf(beside) + 1, byPerson: false });
  }

  /**
   * A new tab into the space (tab group) createTab said (docs/spaces.md §2):
   * its Profile's current space, or one by id; `"loose"`, or a space that is
   * not there, leaves it to the reconcile, which gives it a loose space of
   * its own. An entry's page is its page's space, whatever was said. A
   * window opened in a space does not make it the person's (since
   * 2026-10-13, docs/double-sidebar.md; until then it did, and Tidy left the
   * space be): a loose tab's grows into a space made for them, an auto one
   * stays auto, the person's stays theirs; and an empty space main made to
   * have a current one becomes the tab's loose one (#reconcileTabGroups), as
   * a fresh install's first tab is. The current space one of Home's — a
   * Home tab's, or a page's alone (#isHomeSpace) — it is a Home tab of its
   * own (since 2026-10-14; until then ⌘T on a Home tab grew it into a space
   * of two): Home is a browser's tabs, each the whole desk. Only a space
   * named here takes it: a Today row's + (`newTab`) grows its tab into one.
   */
  #joinGroup(tabId: string, group: "current" | "loose" | (string & {})): void {
    const info = this.#tabInfo(tabId);
    if (!this.#groupable(info) || group === "loose") return;
    const targetId = group === "current" ? this.currentGroupId(info.spaceId) : group;
    const target = targetId === null ? undefined : this.#tabGroups.get(targetId);
    if (target === undefined || this.#spaceOf(target.id) !== info.spaceId) return;
    if (group === "current" && this.#isHomeSpace(target)) return;
    this.addToTabGroup(target.id, [tabId], { byPerson: false });
  }

  async #createManagedTab(options: {
    url: string;
    kind: BrowserTabInfo["kind"];
    runId: string | null;
    spaceId: string;
    activate: boolean;
    anchorId?: string | null;
    restoredInfo?: BrowserTabInfo;
    unlisted?: boolean;
    /** An agent's hidden tab, for this conversation (openHiddenTab). */
    hiddenFor?: string;
    /**
     * The back/forward stack the page continues — a woken, restored,
     * duplicated, or reopened tab's — shown at its current entry instead of
     * a plain load of `url`.
     */
    history?: TabHistory | null;
    /**
     * `false`: resolve once the view exists rather than once its page has
     * loaded. A restored tab opts out — its failure is absorbed into the
     * saved title either way — and so may a fresh one opened for a caller
     * that cannot wait on a page (createTab's `awaitLoad`): its failure is
     * the tab's own error page. Any other fresh tab's failure must reach the
     * caller, which needs the awaited load to happen.
     */
    awaitLoad?: boolean;
    /** Silent from before its page loads: a page woken for its picture alone (previewTabStill). */
    muted?: boolean;
    /**
     * Opened beside this tab (a duplicate): straight after it in the row,
     * and in its tab group beside it — before it is ever shown, so it is
     * never seen elsewhere first (a desk would take a tab come up outside
     * its group for the person leaving it).
     */
    beside?: string;
    /**
     * The space (tab group) a new tab joins (createTab's `group`): its
     * Profile's current one, a loose space of its own, or one by id. Not
     * for a woken tab, which is in its space already, nor an entry's page,
     * which is its page's.
     */
    group?: "current" | "loose" | (string & {});
    /**
     * Set down by the caller, in place of `group`, the moment it is a tab and
     * before anything hears of it: a closed entry's fresh page brought down
     * (bringDownPage) goes straight into its space, linked, never by Home.
     */
    place?: (tabId: string) => void;
    /**
     * Asked once the session is ready, before the tab is made, with nothing awaited between it and `place`: throwing
     * makes no tab. A place chosen before the wait may be gone after it (a space closed, the last space slot taken).
     */
    ready?: () => void;
    /** What a fresh tab is called until its page names itself (an entry's page: the entry's title), not "New tab". */
    title?: string;
    /** `url` is a file macOS asked Pistachio to open (createTab's `file`), loaded as itself. */
    file?: boolean;
  }): Promise<string> {
    const id = options.restoredInfo?.id ?? randomUUID();
    // An extension's page (isExtensionTab): its own partition and preload, none of a Profile's session setup. Only a
    // person's listed tab may be one — a hidden or unlisted tab's `pistachio-ext:` address is searched for, as text.
    const extensionPages = this.#hooks.extensionPages;
    const extensionId =
      extensionPages === undefined || options.kind !== "human" || options.hiddenFor !== undefined || options.unlisted === true
        ? null
        : (options.restoredInfo?.extensionId ?? extensionIdOfUrl(options.restoredInfo?.url ?? options.url.trim()));
    const extensionView = extensionId === null ? null : extensionPages!.view(extensionId);
    // (A delegated session's own partition, guard and session hook went with createAgentTab on 2026-10-09: it had no caller.)
    const partition = extensionView?.partition ?? spacePartition(options.spaceId);
    if (extensionView === null) {
      const targetSession = session.fromPartition(partition);
      this.#configureSession(targetSession, options.kind, options.spaceId, partition);
      // Proxy rules before the first view: nothing leaves the session direct
      // that the Space's policy says must not (§10.3).
      await this.#hooks.prepareSpaceSession?.(
        targetSession,
        options.spaceId,
        options.kind,
        partition,
      );
    }
    options.ready?.();
    // A local file only where the person put it (createTab's `file`); anywhere else the home page — never a search,
    // which would send its path to the search engine. A tab of files runs none of their scripts (ManagedTab's `files`).
    // An extension's page is at its own address, as given.
    const url =
      extensionId !== null
        ? (options.restoredInfo?.url ?? options.url.trim())
        : (options.restoredInfo?.url ??
          (isLocalFileUrl(options.url.trim())
            ? options.file === true ? options.url : this.#homeUrl()
            : normalizeNavigation(options.url, this.#settings().search.webProvider)));
    if (extensionId !== null && !onExtensionOrigin(extensionId, url)) throw new Error("an extension's page is at its own address");
    const files = extensionId === null && isLocalFileUrl(url);
    // (An extension page's stack is held to its own origin: a restored one names nothing else.)
    if (extensionId !== null && options.history !== undefined && options.history !== null && options.history.entries.some((entry) => !onExtensionOrigin(extensionId, entry.url))) {
      options = { ...options, history: null };
    }
    const webPreferences: WebPreferences =
      extensionView !== null
        ? {
            partition,
            preload: extensionView.preload,
            // Its frames get no preload: the API is the page's, never a frame's inside it.
            nodeIntegrationInSubFrames: false,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            spellcheck: false,
            webviewTag: false,
          }
        : {
            ...this.#webTabPreferences(partition, options.kind),
            ...(files ? { javascript: false } : {}),
            ...(options.kind === "agent"
              ? { disableBlinkFeatures: "WebAuth" }
              : {}),
          };
    // A fresh web page of the person's starts on the renderer kept running for its Profile (`warm-tab-view`): never a
    // restored or woken page (its stack is restored into an empty view), a file, an extension's page or the home page.
    const warm =
      this.#warmTab !== null &&
      extensionView === null &&
      options.kind === "human" &&
      !files &&
      options.restoredInfo === undefined &&
      (options.history ?? null) === null &&
      /^https?:/iu.test(url)
        ? this.#warmTab.take(webPreferences)
        : null;
    const view = warm ?? new WebContentsView({ webPreferences });
    const appearance = this.#settings().appearance;
    const dark =
      appearance.scheme === "dark" ||
      (appearance.scheme === "system" && nativeTheme.shouldUseDarkColors);
    view.setBackgroundColor(dark ? "#202225" : "#f8f8f3");
    // The renderer draws each pane as a rounded card (App.tsx `rounded-md`,
    // --radius-md). The native view sits on top of that card with the same
    // bounds, so it must be clipped to the same radius or its square corners
    // paint over the card's rounded border.
    view.setBorderRadius(appearance.radius);
    view.setVisible(false);
    this.#window.contentView.addChildView(view);
    this.#onViewAdded();

    const info: BrowserTabInfo =
      options.restoredInfo === undefined
        ? {
            id,
            spaceId: options.spaceId,
            title: options.kind === "agent" ? "Delegated session" : options.title?.trim() || "New tab",
            url,
            faviconUrl: null,
            loading: true,
            canGoBack: false,
            canGoForward: false,
            kind: options.kind,
            runId: options.runId,
            anchorId: options.anchorId ?? null,
            lifecycle: "live",
            lastActiveAt: Date.now(),
            unlisted: options.unlisted ?? false,
            ...(options.hiddenFor === undefined ? {} : { hiddenFor: options.hiddenFor }),
            ...(extensionId === null ? {} : { extensionId }),
          }
        : {
            ...options.restoredInfo,
            loading: true,
            canGoBack: false,
            canGoForward: false,
            lifecycle: "live",
            ...(extensionId === null ? {} : { extensionId }),
          };
    // An extension page's mark is its extension's icon, whatever the page declares (docs/extensions.md §4): the mark
    // says whose the page is.
    if (extensionView !== null) info.faviconUrl = extensionView.iconUrl;
    const tab: ManagedTab = {
      info,
      view,
      enforcer: null,
      partition,
      // The stack the page starts with stands in until its first navigation
      // reports the real one; page state stays with the restore call.
      history:
        options.history === undefined || options.history === null
          ? null
          : { entries: options.history.entries.map(({ url, title }) => ({ url, title })), index: options.history.index },
      pendingLoad: null,
      shellTitle: null,
      offscreenViewport: false,
      files,
      extensionId,
    };
    this.#dormantTabs.delete(id);
    this.#tabs.set(id, tab);
    // Mapped to its extension before its page loads: the page's first call finds it.
    if (extensionId !== null) extensionPages!.attach(id, view.webContents, extensionId);
    // The page closed itself — `window.close()` from a page whose history is one document, as an extension's page may
    // (the Recorder's editor's Back) — or its contents went some other way nobody here asked for: the tab leaves the
    // window's state as closeTab would have had it, before anything meets a listed tab with no page behind it (a
    // publish tick reading its history would throw, and take main down with it). A microtask later: a close of ours
    // destroys the page a line before it deletes the tab, and is not the page's own.
    view.webContents.once("destroyed", () => {
      queueMicrotask(() => {
        // (By the tab's id as it is now: a prerendered page swapped into a tab answers to that tab's — #swapInPrerender.)
        const tabId = info.id;
        if (this.#tabs.get(tabId) !== tab || this.#closing.has(tabId)) return;
        const detached = this.#detachTab(tabId, tab, tab.history);
        if (detached !== null) void this.#settleClose(detached);
      });
    });
    // A tab of the person's, for Chrome extensions, before it is shown (its activation then finds it told).
    const chromeContents = this.#chromeTabContents(tab);
    if (chromeContents !== null) this.#hooks.chromeTabs!.added(id, chromeContents, info.url);
    if (options.restoredInfo !== undefined) this.#beginWake(id);
    // A hidden tab is in no order and never shown: no list, count, Space or
    // desk finds it, and nothing can fall back on it (#spaceTabIds) — not
    // even an empty window. Nor is it heard.
    const hidden = info.hiddenFor !== undefined;
    if (hidden || options.muted === true) view.webContents.setAudioMuted(true);
    if (!hidden && !this.#tabOrder.includes(id)) this.#tabOrder.push(id);
    if (options.beside !== undefined) this.#setBeside(id, options.beside);
    else if (!hidden && options.restoredInfo === undefined && options.place !== undefined) options.place(id);
    else if (!hidden && options.restoredInfo === undefined) this.#joinGroup(id, options.group ?? "loose");
    // Shown when asked — or when it came into the current space with nothing
    // in use there (a new tab in an empty space). Never otherwise: until
    // 2026-10-09 any listed tab made while nothing was active was, so a
    // background tab would have taken an empty space's desk. A woken tab is
    // shown by whoever woke it.
    const joinedCurrent =
      this.#activeTabId === null &&
      info.spaceId === this.activeSpaceId() &&
      tabGroupOf([...this.#tabGroups.values()], id)?.id === this.currentGroupId(info.spaceId);
    if (!hidden && options.restoredInfo === undefined && (options.activate || joinedCurrent)) this.#activateTab(id);
    const refresh = this.#wireManagedTab(tab);
    // Its Profile's session is ready (above) and in use: the next fresh tab of it may start on a warm renderer.
    if (this.#warmTab !== null && extensionId === null && info.kind === "human") this.#warmTab.prepare(this.#webTabPreferences(partition, "human"));
    // A tab waking from suspension takes its forced focus back up — and, out on the desk, its mask.
    if (info.forcedFocus === true) void this.#applyForcedFocus(tab).catch(() => undefined);
    if (this.#desk?.masks?.some((page) => page.tabId === id) === true) this.#syncDeskMasks(this.#desk.masks);
    if (this.#desk?.zoomed?.some((page) => page.tabId === id) === true) this.#syncDeskZooms(this.#desk.zoomed);
    const restored = options.restoredInfo;
    if (
      options.awaitLoad === false ||
      (extensionId === null && this.#gate.isHydrating(info.spaceId))
    ) {
      // The view exists and is laid out at once; the page fills in when it
      // arrives — after the Space's jar is settled, if it is being hydrated
      // right now. Neither the window nor the caller waits on it. (An
      // extension's page is in no Space's jar: it never waits on one.)
      const fallbackTitle = restored?.title ?? info.title;
      const whenReady = (run: () => void): void => {
        if (extensionId !== null) run();
        else this.#gate.run(info.spaceId, run);
      };
      tab.pendingLoad = new Promise<void>((resolve) => {
        whenReady(() => {
          if (view.webContents.isDestroyed()) {
            resolve();
            return;
          }
          void loadTabHistory(view.webContents, options.history ?? null, info.url, files)
            .catch(() => {
              info.loading = false;
              info.title = fallbackTitle;
            })
            .then(refresh)
            .finally(resolve);
        });
      });
      return id;
    }
    try {
      await loadTabHistory(view.webContents, options.history ?? null, info.url, files);
    } catch (error) {
      // Closed while its page loaded (⌘T, then ⌘W): Electron's load rejects
      // as the view goes, and that is no failure to tell anyone of — until
      // 2026-10-14 the shell said "Error invoking remote method".
      if (this.#tabs.get(id) !== tab) return id;
      if (restored === undefined) {
        // A load the network refused shows as the tab's error page
        // (did-fail-load → #showNavigationError): the tab is whole, and a
        // fresh tab, a duplicate, a reopened tab all count as opened.
        // Anything else is still the caller's to hear about.
        if (info.kind !== "human" || !isLoadFailure(error)) throw error;
      } else {
        info.loading = false;
        info.title = restored.title;
      }
    }
    refresh();
    return id;
  }

  /**
   * The address bar's active row changed — as the person types or steers — so
   * the connection its address will need is opened now, before ↵
   * (`preconnect-typed`, ./navigation-warmup.ts). `tabId`: the page it would
   * load in, or null for a new tab in the space in front: that Profile's
   * session either way, and only one a page already uses — a session no view
   * has used yet may not have its Profile's proxy rules in place
   * (`prepareSpaceSession`), and nothing may leave it direct.
   */
  warmAddress(tabId: string | null, url: string, likely = false): void {
    if (typeof url !== "string") return;
    if (url === "") {
      // The row that held an address holds it no longer: an address still waiting out its moment is not loaded. (A
      // page already loading out of sight is left to ↵, which may be what closed the bar, or to its own time limit.)
      if (likely && this.#prerenderCandidate !== null && this.#prerenderCandidate.tabId === tabId) {
        clearTimeout(this.#prerenderCandidate.timer);
        this.#prerenderCandidate = null;
      }
      return;
    }
    const tab = tabId === null ? undefined : this.#tabs.get(tabId);
    // (A tab named and gone meanwhile: its Profile is not the one in front's to stand in for.)
    if (tabId !== null && tab === undefined) return;
    if (tab !== undefined && (tab.info.kind !== "human" || tab.extensionId !== null || tab.files)) return;
    // An address the person typed or visited, held a moment over a page of theirs: loaded already, out of sight.
    if (likely && tab !== undefined && this.#prerenderTyped) this.#considerPrerender(tab, url);
    if (!this.#warmTyped) return;
    const spaceId = tab?.info.spaceId ?? this.activeSpaceId();
    const user =
      tab ??
      [...this.#tabs.values()].find(
        (candidate) => candidate.info.spaceId === spaceId && candidate.info.kind === "human" && candidate.extensionId === null && !candidate.view.webContents.isDestroyed(),
      );
    if (user === undefined || user.view.webContents.isDestroyed()) return;
    this.#warmNavigation(user.view.webContents.session, url, "typed");
  }

  /**
   * `prerender-typed` (./navigation-warmup.ts; off by default): the address
   * bar's row has led to the same typed or visited address for a moment, so
   * it is loaded now in a hidden tab of the same Profile — muted, unlisted,
   * opening nothing, laid out at the pane's size — and ↵ in that tab swaps
   * that page in (#activatePrerender) instead of starting the load. One at a
   * time, gone unused after PRERENDER_KEEP_MS or as soon as the tab loads
   * anything else. Never in an identity Profile, never the site the tab is on
   * or has been on (its session storage lives in this view, and a new view
   * starts with none), never an address that reads like an action (sign out,
   * delete, pay, a file), never while the machine is short of memory.
   */
  #considerPrerender(tab: ManagedTab, rawUrl: string): void {
    const url = normalizeNavigation(rawUrl, this.#settings().search.webProvider);
    const live = this.#prerender;
    if (live !== null && live.url === url && live.sourceTabId === tab.info.id) {
      clearTimeout(live.expires);
      live.expires = setTimeout(() => this.#dropPrerender(), PRERENDER_KEEP_MS);
      return;
    }
    if (this.#prerenderCandidate?.url === url && this.#prerenderCandidate.tabId === tab.info.id) return;
    clearTimeout(this.#prerenderCandidate?.timer);
    const tabId = tab.info.id;
    this.#prerenderCandidate = {
      url,
      tabId,
      timer: setTimeout(() => {
        this.#prerenderCandidate = null;
        void this.#startPrerender(tabId, url);
      }, PRERENDER_SETTLE_MS),
    };
  }

  #mayPrerender(tab: ManagedTab, url: string): boolean {
    if (tab.info.kind !== "human" || tab.info.hiddenFor !== undefined || tab.extensionId !== null || tab.files || tab.view.webContents.isDestroyed()) return false;
    if (this.#spaceStore.get(tab.info.spaceId)?.egressPolicy === "identity") return false;
    const contents = tab.view.webContents;
    // Every entry of the page's own stack, forward ones too: each site in it may keep session storage in this view.
    const stack = contents.navigationHistory.getAllEntries().map((entry) => entry.url);
    if (!mayPrerenderAddress(url, contents.getURL(), stack, isCrossSite)) return false;
    // (Shields' own no — a Security list's — is null; no Shields at all is the address as it is.)
    const shields = this.#hooks.shields;
    return shields?.navigationTarget === undefined || shields.navigationTarget(url) !== null;
  }

  async #startPrerender(tabId: string, url: string): Promise<void> {
    const tab = this.#tabs.get(tabId);
    if (tab === undefined || !this.#mayPrerender(tab, url)) return;
    const serial = ++this.#prerenderSerial;
    // A whole renderer nobody may look at: never while the machine is short of memory. (A spec runs at the pressure it
    // names, as Memory Saver's sweep does.)
    const e2e = process.env["PISTACHIO_E2E"] === "1";
    const forced = e2e ? Number(process.env["PISTACHIO_E2E_PRESSURE"]) : NaN;
    const level = forced === 1 || forced === 2 || forced === 4 ? forced : e2e ? null : await readPressureLevel();
    // (Overtaken while the kernel was asked: another address named, or the tab loaded something itself.)
    if (!prerenderAllowedAt(level) || serial !== this.#prerenderSerial || this.#tabs.get(tabId) !== tab) return;
    this.#dropPrerender();
    const pending: PendingPrerender = {
      url,
      tabId: null,
      sourceTabId: tabId,
      partition: tab.partition,
      startedAt: Date.now(),
      expires: setTimeout(() => this.#dropPrerender(), PRERENDER_KEEP_MS),
      committed: false,
      failed: false,
      activating: false,
      emulated: false,
      parked: [],
    };
    this.#prerender = pending;
    let id: string;
    try {
      id = await this.#createManagedTab({ url, kind: "human", runId: null, activate: false, spaceId: tab.info.spaceId, unlisted: true, hiddenFor: PRERENDER_OWNER, awaitLoad: false, muted: true });
    } catch {
      if (this.#prerender === pending) this.#dropPrerender();
      return;
    }
    if (this.#prerender !== pending) {
      void this.closeTab(id, { force: true });
      return;
    }
    pending.tabId = id;
    const page = this.#tabs.get(id);
    if (page === undefined) return;
    const contents = page.view.webContents;
    // Its document asks for the tab's zoom as it starts (IPC.tabZoomGet), not for 1: laid out once, at the zoom it is
    // shown at.
    const zoom = this.#tabZoom.get(tabId);
    if (zoom !== undefined) this.#tabZoom.set(id, zoom);
    // A hidden view's size never reaches its renderer, which lays the page out at 0×0 (measured: innerWidth 0 until
    // shown). The pane's size goes to it as an emulated viewport, as a desk window's page is held at a size
    // (#applyDeskZoom) — on every document it commits, a new one possibly another renderer's — and comes off once the
    // page is shown (#swapInPrerender).
    const bounds = tab.view.getBounds();
    if (bounds.width > 1 && bounds.height > 1) page.view.setBounds(bounds);
    contents.on("did-navigate", () => {
      if (this.#prerender !== pending) return;
      pending.committed = true;
      if (bounds.width <= 1 || bounds.height <= 1 || contents.isDestroyed() || contents.isCrashed()) return;
      contents.enableDeviceEmulation({
        screenPosition: "desktop",
        screenSize: { width: 0, height: 0 },
        viewPosition: { x: 0, y: 0 },
        deviceScaleFactor: 0,
        viewSize: { width: bounds.width, height: bounds.height },
        scale: 1,
      });
      pending.emulated = true;
    });
    contents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
      if (isMainFrame && code !== -3 && this.#prerender === pending) pending.failed = true;
    });
    // Muted, but playing to nobody all the same: what it starts waits for it to be shown (#swapInPrerender).
    contents.on("dom-ready", () => {
      if (this.#prerender !== pending || contents.isDestroyed()) return;
      void contents.executeJavaScriptInIsolatedWorld(PRERENDER_MEDIA_WORLD, [{ code: PRERENDER_MEDIA_HOLD }]).catch(() => undefined);
    });
    // Its timers and frames at full speed, unseen: its work is done before it is wanted.
    contents.setBackgroundThrottling(false);
  }

  #dropPrerender(): void {
    const pending = this.#prerender;
    this.#prerender = null;
    if (pending === null) return;
    this.#prerenderSerial += 1;
    clearTimeout(pending.expires);
    for (const request of pending.parked.splice(0)) request.refuse();
    if (pending.tabId === null) return;
    this.#tabZoom.delete(pending.tabId);
    if (this.#tabs.get(pending.tabId)?.info.hiddenFor === PRERENDER_OWNER) void this.closeTab(pending.tabId, { force: true });
  }

  /**
   * A navigation of `tabId` that did not use the prerendered page: the page,
   * or the address about to be prerendered, was for it, and is wanted no
   * more — the tab is loading for itself (the same address, a second time,
   * if it was not ready to be swapped in).
   */
  #forgoPrerender(tabId: string): void {
    if (this.#prerenderCandidate?.tabId === tabId) {
      clearTimeout(this.#prerenderCandidate.timer);
      this.#prerenderCandidate = null;
    }
    this.#prerenderSerial += 1;
    if (this.#prerender?.sourceTabId === tabId) this.#dropPrerender();
  }

  /**
   * ↵ on the prerendered address, in the tab that named it: the hidden tab's
   * page takes the place of `tab`'s — under `tab`'s id, in its row, group,
   * space and desk window, at its place among the views — and the old page
   * goes as a navigation would have taken it: asked first (its beforeunload
   * may keep it, and the tab then stays as it was, as when it refuses a
   * navigation), its pagehide and unload run, and what it held is let go.
   * A page whose server has not answered yet keeps the old page up until it
   * has, as a navigation's paint holding would — and one that has not after
   * PRERENDER_COMMIT_WAIT_MS is given up for a plain load. False (the caller loads as
   * usual) when there is no such page, or when something holds on to this
   * tab's view: a live share, an extension's recording, a screen share,
   * forced focus, fullscreen, a Glance.
   */
  async #activatePrerender(tab: ManagedTab, url: string): Promise<boolean> {
    const pending = this.#prerender;
    if (pending === null || pending.url !== url || pending.sourceTabId !== tab.info.id || pending.partition !== tab.partition || pending.tabId === null) return false;
    const page = this.#tabs.get(pending.tabId);
    const id = tab.info.id;
    const usable = (): boolean =>
      page !== undefined &&
      this.#prerender === pending &&
      this.#tabs.get(id) === tab &&
      page.info.hiddenFor === PRERENDER_OWNER &&
      page.info.crashed === undefined &&
      !page.view.webContents.isDestroyed() &&
      !tab.view.webContents.isDestroyed() &&
      !this.#liveHeld.has(id) &&
      !this.#extensionHeld.has(id) &&
      !this.#screenShares.has(id) &&
      tab.info.forcedFocus !== true &&
      this.#fullscreenTab() !== tab &&
      this.#glance === null &&
      !pending.failed &&
      // (The tab may have been somewhere since the address was named.)
      this.#mayPrerender(tab, url);
    // (↵ again while the first one waits for the page: that page is coming.)
    if (pending.activating) return true;
    if (!usable() || page === undefined) return false;
    clearTimeout(pending.expires);
    pending.expires = setTimeout(() => this.#dropPrerender(), PRERENDER_KEEP_MS);
    if (!pending.committed) {
      // Its server has not answered: the page in the tab stays up meanwhile, as a navigation's would.
      pending.activating = true;
      const contents = page.view.webContents;
      const own = tab.view.webContents;
      const outcome = await new Promise<"commit" | "fail" | "late" | "overtaken">((resolve) => {
        const done = (value: "commit" | "fail" | "late" | "overtaken"): void => {
          clearTimeout(timer);
          contents.removeListener("did-navigate", onCommit);
          contents.removeListener("did-fail-load", onFail);
          contents.removeListener("destroyed", onGone);
          if (!own.isDestroyed()) own.removeListener("did-start-navigation", onOwn);
          resolve(value);
        };
        const onCommit = (): void => done("commit");
        const onFail = (_event: ElectronEvent, code: number, _description: string, _url: string, isMainFrame: boolean): void => {
          if (isMainFrame && code !== -3) done("fail");
        };
        const onGone = (): void => done("fail");
        const onOwn = (details: { isMainFrame: boolean; isSameDocument: boolean }): void => {
          if (details.isMainFrame && !details.isSameDocument) done("overtaken");
        };
        const timer = setTimeout(() => done("late"), PRERENDER_COMMIT_WAIT_MS);
        contents.on("did-navigate", onCommit);
        contents.on("did-fail-load", onFail);
        contents.once("destroyed", onGone);
        own.on("did-start-navigation", onOwn);
      });
      pending.activating = false;
      // The tab went somewhere itself meanwhile (a link, Back): that overtakes this ↵, as a later load overtakes a load.
      if (outcome === "overtaken") return true;
      // Failed: loaded as usual, to its error page with the tab's Back.
      if (outcome === "fail" || !usable()) return false;
      if (outcome === "late") {
        // Its server is slow, and what it will answer is not known yet: a download, or a 204, replaces no page — and
        // this tab's would already have been let go for it. Loaded as usual instead, in the tab's own view, which keeps
        // its page until the answer is a document (the page loading out of sight goes: one load of the address).
        this.#dropPrerender();
        return false;
      }
    }
    // The page being left is let go of as a navigation lets go of it. Its stack and sound are read while it is there.
    const prior = joinTabHistory(tab.priorHistory ?? null, swapTabHistory(tab.view.webContents, true, true));
    const muted = tab.view.webContents.isAudioMuted();
    // (Held here: a view whose page is gone reports no webContents at all.)
    const oldContents = tab.view.webContents;
    this.#prerender = null;
    clearTimeout(pending.expires);
    const gone = await this.#confirmUnload(tab, () => this.#swapInPrerender(tab, oldContents, page, pending, prior, muted), { ask: false, waitMs: PRERENDER_UNLOAD_WAIT_MS });
    if (!gone) {
      // It refused to be left (its beforeunload): the tab stays on it, as a navigation it refused leaves it — and the
      // prerendered page goes.
      this.#prerender = pending;
      this.#dropPrerender();
    }
    return true;
  }

  /**
   * The swap itself (#activatePrerender), in the moment the old page is gone:
   * nothing else may see the tab without a page in between.
   */
  #swapInPrerender(old: ManagedTab, oldContents: WebContents, page: ManagedTab, pending: PendingPrerender, prior: TabHistory | null, muted: boolean): void {
    const id = old.info.id;
    const hiddenId = page.info.id;
    const contents = page.view.webContents;
    this.#pageDrags.forget(oldContents.id);
    this.#tabZoom.delete(hiddenId);
    // The hidden tab becomes this one: same object, so every listener wired to it follows. Into the map and the window
    // first, as a closed tab leaves them first (#detachTab): what follows may lay the window out, and the old view's
    // page is gone — it reports no webContents at all.
    this.#tabs.delete(hiddenId);
    const info = page.info;
    const shown = { url: info.url, title: info.title, faviconUrl: info.faviconUrl, appIconUrl: info.appIconUrl };
    Object.assign(info, old.info, shown, { loading: contents.isLoading(), canGoBack: prior !== null, canGoForward: false, lifecycle: "live", lastActiveAt: Date.now() });
    delete info.hiddenFor;
    delete info.crashed;
    page.priorHistory = prior;
    page.history = joinTabHistory(prior, swapTabHistory(contents, false, false));
    this.#tabs.set(id, page);
    // In the old page's place among the views (a desk's windows overlap), then the old one out of the window.
    const at = this.#window.contentView.children.indexOf(old.view);
    if (at !== -1) this.#window.contentView.addChildView(page.view, at);
    old.view.setVisible(false);
    this.#window.contentView.removeChildView(old.view);
    // (Gone already, unless its renderer never answered its beforeunload: then closed the plain way.)
    if (!oldContents.isDestroyed()) oldContents.close();
    // What the old document held goes, as a navigation's start takes it (did-start-navigation, did-navigate).
    this.#removeMedia(id);
    this.#cancelPermissionsForTab(id);
    this.#cancelPasskeysForTab(id);
    this.#passkeySupport.delete(id);
    this.#capturingTabs.delete(id);
    this.#endScreenShare(id);
    if (this.#findSession?.tabId === id) this.#findSession = null;
    if (this.#smartFind?.tabId === id) this.#endSmartFind();
    this.#glow.delete(id);
    this.#forgetWake(id);
    if (!contents.isDestroyed()) {
      contents.setAudioMuted(muted);
      contents.setBackgroundThrottling(true);
      void contents.executeJavaScriptInIsolatedWorld(PRERENDER_MEDIA_WORLD, [{ code: PRERENDER_MEDIA_RELEASE }]).catch(() => undefined);
    }
    // The tab's own zoom (#tabZoom): its document asked for it as it started; said again in case it changed since.
    const zoom = this.#tabZoom.get(id);
    if (zoom !== undefined && zoom !== 1 && this.#zoomsOwnPage(page) && !contents.isDestroyed()) contents.send(IPC.tabZoom, zoom);
    // The person's page from here on: archived (a visit is recorded once it is seen, watchtower's tick), heard,
    // Chrome extensions told of it in its place.
    this.#hooks.onArchiveTab?.(id, contents);
    this.#hooks.onPageReplaced?.(id);
    const chromeContents = this.#chromeTabContents(page);
    if (chromeContents !== null) {
      this.#hooks.chromeTabs!.added(id, chromeContents, info.url);
      if (id === this.#activeTabId) this.#hooks.chromeTabs!.selected(id, chromeContents);
    }
    const zoomed = this.#desk?.zoomed?.some((entry) => entry.tabId === id) === true;
    const masked = this.#desk?.masks?.some((entry) => entry.tabId === id) === true;
    if (masked) this.#syncDeskMasks(this.#desk!.masks!);
    if (zoomed) this.#syncDeskZooms(this.#desk!.zoomed!);
    this.#applyLayout();
    // The pane's size reaches the renderer through the compositor now it is shown; the emulated one comes off once it
    // has (a desk zoom or mask holds its own instead).
    if (pending.emulated && !zoomed && !masked) {
      setTimeout(() => {
        if (contents.isDestroyed() || contents.isCrashed() || this.#tabs.get(id) !== page || this.#deskZooms.has(id) || this.#desk?.masks?.some((entry) => entry.tabId === id) === true) return;
        contents.disableDeviceEmulation();
      }, PRESENTATION_RELEASE_MS);
    }
    // What it asked for out of sight is asked now, of the person, as if it had just asked.
    for (const request of pending.parked.splice(0)) request.replay();
    if (id === this.#activeTabId) this.#emitBrowserControls();
    this.#onChange();
  }

  /**
   * Back past the start of a swapped-in page's own stack (ManagedTab.priorHistory): the tab wakes on the joined stack at
   * the page before — loaded as Back would have loaded it, its scroll and form state with it. The page being left is
   * asked first, as Back asks it.
   */
  async #backPastPrerender(tab: ManagedTab): Promise<void> {
    const prior = tab.priorHistory ?? null;
    if (prior === null) return;
    const id = tab.info.id;
    const joined = joinTabHistory(prior, swapTabHistory(tab.view.webContents, true, false));
    if (joined === null) return;
    const wasActive = this.#activeTabId === id;
    // (Held here: a view whose page is gone reports no webContents at all.)
    const contents = tab.view.webContents;
    let left = false;
    const gone = await this.#confirmUnload(
      tab,
      () => {
        if (this.#tabs.get(id) !== tab) return;
        left = true;
        // Out of the map and the window first (#detachTab's order): the view's page is gone.
        this.#tabs.delete(id);
        // Named for the page it wakes on (its document may set the same title, and a title set again is not news).
        const before = joined.entries[prior.index];
        this.#dormantTabs.set(id, {
          info: { ...tab.info, ...(before !== undefined ? { url: before.url, title: before.title } : {}), loading: false, canGoBack: false, canGoForward: false, lifecycle: "suspended" },
          history: { entries: joined.entries, index: prior.index },
        });
        tab.view.setVisible(false);
        this.#window.contentView.removeChildView(tab.view);
        if (!contents.isDestroyed()) contents.close();
        this.#removeMedia(id);
        this.#cancelPermissionsForTab(id);
        this.#cancelPasskeysForTab(id);
        this.#passkeySupport.delete(id);
        this.#capturingTabs.delete(id);
        this.#endScreenShare(id);
        this.#forgetWake(id);
      },
      { ask: false, waitMs: PRERENDER_UNLOAD_WAIT_MS },
    );
    if (!gone || !left) return;
    await this.#ensureLiveTab(id, { awaitLoad: false });
    if (wasActive) this.#activateTab(id);
    this.#applyLayout();
    this.#onChange();
  }

  /** Warm the connection a top-level GET of `url` would open — where Shields would really send it, or nowhere. */
  #warmNavigation(target: Session, url: string, why: string): void {
    if (url.length > 4096 || preconnectOrigin(url) === null) return;
    const shields = this.#hooks.shields;
    const real = shields?.navigationTarget === undefined ? url : shields.navigationTarget(url);
    if (real === null) return;
    this.#warmer.warm(target, real, why);
  }

  /**
   * A person's page warms what its next navigation will need
   * (./navigation-warmup.ts): a link the pointer rests on for a moment, or
   * presses (Chromium's own status-bubble address, `update-target-url` — no
   * preload involved), and, as any navigation of the page starts, the
   * origins its site needed the last times (and learns them again once the
   * page has loaded). An agent's hidden tab warms nothing: its input is not
   * the person's intent.
   */
  #wireWarmups(tab: ManagedTab): void {
    const { info, view } = tab;
    const contents = view.webContents;
    if (this.#warmHover || this.#warmPress) {
      let pointed: string | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const warmLink = (url: string, why: string): void => {
        if (contents.isDestroyed() || info.hiddenFor !== undefined || this.#tabs.get(info.id) !== tab) return;
        // A link to the page's own origin rides the connection the page already has.
        if (preconnectOrigin(url) === preconnectOrigin(contents.getURL())) return;
        this.#warmNavigation(contents.session, url, why);
      };
      contents.on("update-target-url", (_event, url) => {
        clearTimeout(timer);
        pointed = url === "" ? null : url;
        if (pointed === null) return;
        const target = pointed;
        if (this.#warmHover) timer = setTimeout(() => warmLink(target, "hover"), LINK_HOVER_WARM_MS);
      });
      contents.on("before-mouse-event", (_event, mouse) => {
        // Only a press that follows the link — the main button (⌘ or ⇧ with it opens the same address elsewhere) or
        // the middle one. The press that opens the context menu (the other button, or ⌃ with the main one on a Mac)
        // is somebody copying the address, and nothing is opened to it; nor is a press warmed with its switch off.
        if (!this.#warmPress || mouse.type !== "mouseDown" || pointed === null || !followsLink(mouse)) return;
        clearTimeout(timer);
        warmLink(pointed, "press");
      });
      contents.once("destroyed", () => clearTimeout(timer));
    }
    const learned = this.#hooks.learnedOrigins;
    if (this.#warmLearned && learned !== undefined)
      contents.on("did-start-navigation", (details) => {
        if (!details.isMainFrame || details.isSameDocument || !this.#learnsOrigins(tab)) return;
        const shields = this.#hooks.shields;
        // (Null: Shields stop this navigation, and nothing is opened for a page that will not load.)
        const target = shields?.navigationTarget === undefined ? details.url : shields.navigationTarget(details.url);
        if (target === null || preconnectOrigin(target) === null) return;
        for (const origin of learned.store.predict(tab.partition, target)) {
          if (this.#hooks.shields?.blocksOrigin?.(origin, target) === true) continue;
          this.#warmer.warm(contents.session, origin, "learned");
        }
      });
    // Learned for either way of warming them (at the navigation's start, or named on the response).
    if ((this.#warmLearned || this.#warmLearnedHeader) && learned !== undefined) {
      let learning: ReturnType<typeof setTimeout> | undefined;
      contents.on("did-finish-load", () => {
        clearTimeout(learning);
        learning = setTimeout(() => void this.#learnOrigins(tab), LEARN_ORIGINS_DELAY_MS);
      });
      contents.once("destroyed", () => clearTimeout(learning));
    }
  }

  /**
   * Whether a tab's loads are learned from and warmed by `preconnect-learned`:
   * not a hidden tab's, not an in-memory session's (it keeps nothing on disk,
   * so neither does this), and not an identity Profile's — what such a Profile
   * visits is not written down anywhere it was not already.
   */
  #learnsOrigins(tab: ManagedTab): boolean {
    if (tab.info.hiddenFor !== undefined || !tab.partition.startsWith("persist:")) return false;
    return this.#spaceStore.get(tab.info.spaceId)?.egressPolicy !== "identity";
  }

  /**
   * `preconnect-learned-header`: a person's page is told, on its own response, which origins its site needed early
   * last time (`Link: <origin>; rel=preconnect`), so the page opens them itself as it commits. A session.preconnect
   * from main opens a socket keyed to the origin's own site, which the page's subresources — keyed to the page's
   * site — may not be allowed to share (network state partitioning); a preconnect the page asks for is keyed right.
   * Main frames only (no other request comes through this process for it), 2xx only.
   */
  #wireLearnedHeader(target: Session): void {
    RequestHub.for(target).onHeadersReceived("learned-preconnect", {
      priority: HUB_PRIORITY.shields + 10,
      types: ["mainFrame"],
      handler: (details, headers) => {
        const learned = this.#hooks.learnedOrigins;
        if (learned === undefined || details.statusCode < 200 || details.statusCode > 299 || details.webContentsId === undefined) return;
        const tab = this.#tabForWebContents(details.webContentsId);
        if (tab === undefined || !this.#learnsOrigins(tab)) return;
        const origins = learned.store
          .predict(tab.partition, details.url)
          .filter((origin) => this.#hooks.shields?.blocksOrigin?.(origin, details.url) !== true);
        if (origins.length === 0) return;
        const key = Object.keys(headers).find((name) => name.toLowerCase() === "link") ?? "Link";
        headers[key] = [...(headers[key] ?? []), origins.map((origin) => `<${origin}>; rel=preconnect`).join(", ")];
      },
    });
  }

  /** What the page just loaded needed early, from its own Resource Timing, remembered for its site's next load. */
  async #learnOrigins(tab: ManagedTab): Promise<void> {
    const learned = this.#hooks.learnedOrigins;
    const contents = tab.view.webContents;
    if (learned === undefined || contents.isDestroyed() || !this.#learnsOrigins(tab)) return;
    const url = contents.getURL();
    if (preconnectOrigin(url) === null) return;
    const origins = await contents
      .executeJavaScriptInIsolatedWorld(RESOURCE_ORIGINS_WORLD, [{ code: resourceOriginsScript() }])
      .catch(() => null);
    if (!Array.isArray(origins) || contents.isDestroyed() || contents.getURL() !== url) return;
    learned.store.record(tab.partition, url, origins.filter((origin): origin is string => typeof origin === "string"));
    learned.changed();
  }

  /**
   * The page's app icon (./app-icon.ts), read from its own <link>s in an
   * isolated world, for the desk's dock. A page that does not answer in a
   * moment keeps what it had.
   */
  async #readAppIcon(tab: ManagedTab): Promise<void> {
    const contents = tab.view.webContents;
    if (contents.isDestroyed()) return;
    const url = contents.getURL();
    if (!/^https?:/i.test(url)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const links = await Promise.race([
      contents.executeJavaScriptInIsolatedWorld(APP_ICON_WORLD, [{ code: APP_ICON_SCRIPT }]).catch(() => undefined),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), 2_000);
      }),
    ]).finally(() => clearTimeout(timer));
    if (links === undefined || contents.isDestroyed() || contents.getURL() !== url) return;
    const icon = pickAppIcon(links);
    this.#appIconHosts.set(tab, hostOf(url));
    if ((tab.info.appIconUrl ?? null) === icon) return;
    tab.info.appIconUrl = icon;
    this.#publishManagedTab(tab);
  }

  /**
   * Wire a human/agent page once. The same ManagedTab may begin life as a
   * Glance and later join #tabs, so every callback discovers where it lives
   * when it publishes instead of closing over an ephemeral mode.
   */
  #wireManagedTab(tab: ManagedTab): () => void {
    const { info, view } = tab;
    // A hidden tab's pages are the agent's research: archived once the person is shown it (#showHidden). An
    // extension's page is no Profile's page: neither archived nor shielded (isExtensionTab).
    const extensionId = tab.extensionId;
    if (info.kind === "human" && info.hiddenFor === undefined && extensionId === null) this.#hooks.onArchiveTab?.(info.id, view.webContents);
    if (info.kind === "human" && extensionId === null) this.#hooks.shields?.attachContents(view.webContents);
    const publish = (): void => this.#publishManagedTab(tab);
    const refresh = (): void => {
      if (view.webContents.isDestroyed()) return;
      const wasShellPage = shellPageOf(info.url);
      info.url = view.webContents.getURL() || info.url;
      info.loading = view.webContents.isLoading();
      info.canGoBack = view.webContents.navigationHistory.canGoBack() || (tab.priorHistory ?? null) !== null;
      info.canGoForward = view.webContents.navigationHistory.canGoForward();
      // (Past a prerender swap, the page's own stack may be a stack of one: it is still the page after the prior ones.)
      tab.history = (tab.priorHistory ?? null) === null ? captureTabHistory(view.webContents, false) : joinTabHistory(tab.priorHistory!, swapTabHistory(view.webContents, false, false));
      this.#sendTabDataPolicy(tab);
      if (info.id === this.#activeTabId) this.#emitBrowserControls();
      publish();
      // Arriving at a shell-drawn page — the home page, the daily brief —
      // (Back, a link) or leaving one changes who draws the pane — the shell
      // or this view — and the renderer only re-reports geometry when the
      // panes themselves change.
      if (shellPageOf(info.url) !== wasShellPage && this.#tabs.get(info.id) === tab) this.#applyLayout();
    };
    view.webContents.on("did-start-loading", refresh);
    view.webContents.on("did-stop-loading", refresh);
    // Another site's page is not this one's app: its icon goes until the new page's is read.
    view.webContents.on("did-navigate", (_event, url) => {
      if (info.appIconUrl != null && hostOf(url) !== this.#appIconHosts.get(tab)) info.appIconUrl = null;
    });
    // (Before anything else hears of it: a desk zoom waiting for the page's document is applied on this navigation.)
    view.webContents.prependListener("did-navigate", () => {
      const fresh = !this.#committedPages.has(view.webContents);
      this.#committedPages.add(view.webContents);
      if (!fresh || this.#tabs.get(info.id) !== tab) return;
      this.#hooks.onPageReplaced?.(info.id);
      // A held page's first document, come after its wake was given up on (or its renderer's return): laid out afresh.
      if (this.#liveHeld.has(info.id)) {
        this.#liveDrawn.delete(view.webContents);
        void this.#wakeLiveHeld();
      }
    });
    view.webContents.on("did-navigate", refresh);
    view.webContents.on("did-navigate-in-page", refresh);
    // A capture ends with its document, and only once the next one has
    // committed: a navigation that never does (a download, a cancelled
    // unload) leaves the share running, so its start is too early to say.
    view.webContents.on("did-navigate", () => this.#endScreenShare(info.id));
    // A new document is a new page to drag from: a drag the last one never heard the end of went with it.
    view.webContents.on("did-navigate", () => this.#pageDrags.forget(view.webContents.id));
    // Preloads are ready at dom-ready. Send the anchor-dependent behavior
    // before a slow image or subresource can hold did-finish-load open.
    view.webContents.on("dom-ready", () => {
      const resume = this.#pageResume.get(info.id);
      if (resume?.url === view.webContents.getURL()) view.webContents.send("pistachio:restore-page-resume", resume);
      void this.#revealWoken(tab);
      this.#sendGlanceConfiguration(tab);
      // Injected CSS does not outlive a document. Forget the key rather than
      // try to lift it off a page that no longer exists, and light this one.
      this.#glow.delete(info.id);
      this.#syncAgentGlow();
      this.#resumeFollow(info.id);
      // The debugger session holding forced focus survives navigations but
      // not a renderer that died under it.
      if (info.forcedFocus === true && !focusEmulationAttached(view.webContents)) {
        void this.#applyForcedFocus(tab).catch(() => undefined);
      }
    });
    view.webContents.on("did-finish-load", () => {
      this.#sendTabDataPolicy(tab);
      // A new document's preload measures nothing until it is asked again.
      if (this.#mediaMeters.has(tab.info.id)) this.#sendMediaMeter(tab.info.id, true);
    });
    // A load that failed has Chromium's error page to show; a wake must not
    // hold the placeholder over it. An ABORTED load is not that: the page
    // itself moved on (a script redirect), and the document it went to will
    // have its own dom-ready.
    view.webContents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      // An HTTPS upgrade the site could not answer goes back to HTTP (or to
      // Shields' warning) instead of showing the failure — in a tab, and in
      // a Glance, which lives outside #tabs.
      if (info.kind === "human" && this.#hooks.shields?.navigationFailed(view.webContents, url, code) === true) return;
      // A Glance's failed load says what went wrong as a tab's does. (Until 2026-12-22 only a tab's did: a Glance on an
      // address that could not be reached stood as an empty card, Chromium's error page having nothing in it.)
      const own = this.#tabs.get(info.id) === tab;
      const glance = own ? null : this.#glanceOf(tab);
      if (!own && glance === null) return;
      if (own) this.#endWake(info.id);
      if (glance !== null) glance.shows = true;
      this.#showNavigationError(tab, { url, code, description });
    });
    // A dead renderer leaves nothing behind that can clean up after itself:
    // its fullscreen page can no longer exit (and would strand the window in
    // native fullscreen), its injected stylesheet went with the process, and
    // its media is not playing any more. The view stays, blank — Electron
    // reloads nothing — so this is the same teardown a navigation does,
    // without the tab going, and the page is brought back (#pageCrashed).
    view.webContents.on("render-process-gone", (_event, details) => {
      this.#committedPages.delete(view.webContents);
      this.#liveDrawn.delete(view.webContents);
      this.#pageDrags.forget(view.webContents.id);
      this.#unresponsiveSince.delete(view.webContents);
      if (this.#tabs.get(info.id) !== tab) return;
      // Down at once, inside this event: AppKit goes on sending a drag over
      // this view to it, and Chromium 150 dereferences the dead page's
      // missing RenderWidgetHostView there (-[WebDragDest draggingUpdated:])
      // — the whole app went down with a page that ran out of memory under a
      // drag (2026-10-20; reproduced, and gone with the view hidden here).
      this.#settleViewVisible(tab.view, false);
      this.#forgetWake(info.id);
      this.#pageCrashed(tab, details);
      this.#releaseFullscreen(info.id);
      this.#glow.delete(info.id);
      this.#removeMedia(info.id);
      this.#cancelPermissionsForTab(info.id);
      this.#cancelPasskeysForTab(info.id);
      this.#passkeySupport.delete(info.id);
      this.#capturingTabs.delete(info.id);
      this.#endScreenShare(info.id);
      this.#applyLayout();
      this.#onChange();
    });
    // A page that stops answering input for a while (Chromium's hang watch), and answers again: for the log alone.
    view.webContents.on("unresponsive", () => {
      if (this.#unresponsiveSince.has(view.webContents)) return;
      this.#unresponsiveSince.set(view.webContents, Date.now());
      this.#hooks.onPageHealth?.({ event: "unresponsive", site: pageSite(info.url) });
    });
    view.webContents.on("responsive", () => {
      const since = this.#unresponsiveSince.get(view.webContents);
      if (since === undefined) return;
      this.#unresponsiveSince.delete(view.webContents);
      this.#hooks.onPageHealth?.({ event: "responsive", site: pageSite(info.url), afterMs: Date.now() - since });
    });
    view.webContents.on("did-start-navigation", (details) => {
      // A crashed page loading anything — its reload, from the window's
      // Reload or anywhere else, Back, an address — has a renderer again:
      // the window's Reload gives way, and the view stays down behind the
      // tab's mark until the new document has painted, as a woken tab's does.
      if (details.isMainFrame && !details.isSameDocument && info.crashed !== undefined && this.#tabs.get(info.id) === tab) {
        delete info.crashed;
        this.#beginWake(info.id);
        this.#applyLayout();
        this.#onChange();
      }
      if (
        details.isMainFrame &&
        !details.isSameDocument &&
        this.#tabs.get(info.id) === tab
      ) {
        // The tab went somewhere itself (a link, Back, a reload): what was prerendered for its address bar is not wanted.
        if (this.#prerender?.sourceTabId === info.id || this.#prerenderCandidate?.tabId === info.id) this.#forgoPrerender(info.id);
        this.#removeMedia(info.id);
        this.#cancelPermissionsForTab(info.id);
        this.#cancelPasskeysForTab(info.id);
        this.#passkeySupport.delete(info.id);
        this.#capturingTabs.delete(info.id);
        // The document the find session was scoped to is going away.
        if (this.#findSession?.tabId === info.id) this.#findSession = null;
        if (this.#smartFind?.tabId === info.id) {
          this.#endSmartFind();
          if (this.#findState.mode === "smart") {
            this.#findState = { ...this.#findState, activeMatchOrdinal: 0, matches: 0, smart: IDLE_SMART_FIND };
            this.#emitFind();
          }
        }
      }
    });
    view.webContents.on("page-title-updated", (_event, title) => {
      // A shell page's placeholder never outranks the name the shell gave it.
      const named = tab.shellTitle;
      info.title =
        named !== null && named.url === info.url
          ? named.title
          : title || (info.kind === "agent" ? "Delegated session" : "Untitled");
      // The stack was read before the page had its title; the entry being
      // shown is the one this title belongs to.
      const shown = tab.history?.entries[tab.history.index];
      if (shown !== undefined && shown.url === info.url) shown.title = info.title;
      this.#refreshMediaTab(tab);
      publish();
    });
    view.webContents.on("page-favicon-updated", (_event, favicons) => {
      // (An extension page's mark stays its extension's icon: what the page declares is not taken.)
      if (extensionId !== null) return;
      info.faviconUrl = favicons[0] ?? null;
      this.#refreshMediaTab(tab);
      publish();
      // The page's icon links changed, or were read at last: so may its app icon.
      void this.#readAppIcon(tab);
    });
    view.webContents.on("dom-ready", () => void this.#readAppIcon(tab));
    view.webContents.on("audio-state-changed", (event) => {
      const media = this.#media.get(info.id);
      // A page that goes while it plays — with its window, or closing itself — falls silent on its way out, once its
      // view has let go of it: what it played leaves with its tab, and there is no page here to ask whether it is muted.
      const contents = view.webContents as WebContents | undefined;
      if (media === undefined || contents === undefined) return;
      const wasWatched = watchedVideo(media);
      media.audible = event.audible;
      media.muted = contents.isAudioMuted() || media.elementMuted;
      // Unmuted from its tab row: the video is being listened to again.
      if (watchedVideo(media) && !wasWatched) this.#yieldBackgroundVideos(info.id);
      this.#emitMedia();
      if (info.id === this.#activeTabId) this.#emitBrowserControls();
    });
    view.webContents.on("found-in-page", (_event, result) => {
      if (
        info.id !== this.#activeTabId ||
        result.requestId !== this.#findRequestId
      )
        return;
      this.#findState = {
        ...this.#findState,
        activeMatchOrdinal: result.activeMatchOrdinal,
        matches: result.matches,
      };
      this.#emitFind();
    });
    // (The desk's grab key is followed through #onTabSwitcherInput, which
    // is main's relay of every view's keys — noteDeskKey.)
    view.webContents.on("before-input-event", (event, input) =>
      this.#handleTabShortcut(tab, event, input),
    );
    view.webContents.on("before-mouse-event", (event, mouse) => {
      this.#notePagePointer(tab, mouse);
      this.#handleDeskMouse(tab, event, mouse);
    });
    view.webContents.on("input-event", (_event, input) => {
      // (A live share guest's pointer — heard inside sendLiveInput — is not the host's: it never cancels their ⌥⌘ hold.)
      if (POINTER_INPUT_TYPES.has(input.type) && !this.#liveInput) this.#hooks.onPointerInput?.();
    });
    if (info.kind === "human" && extensionId === null && !tab.files) this.#wireWarmups(tab);
    this.#installWindowOpenHandler(tab, view.webContents);
    // A page never makes itself a terminal (docs/terminal.md §5): a shell is started by the person, not by a link — nor by
    // a server's redirect, which will-navigate never sees (it saw the address that redirected).
    view.webContents.on("will-redirect", (event) => {
      if (event.isMainFrame && isTerminalUrl(event.url)) event.preventDefault();
      if (event.isMainFrame && extensionId !== null && !onExtensionOrigin(extensionId, event.url)) event.preventDefault();
    });
    view.webContents.on("will-navigate", (event, url) => {
      if (isTerminalUrl(url)) {
        event.preventDefault();
        return;
      }
      // An extension's page goes nowhere but its own pages (docs/extensions.md §4): it opens the web with
      // pistachio.tabs.create.
      if (extensionId !== null) {
        if (!onExtensionOrigin(extensionId, url)) event.preventDefault();
        return;
      }
      // A tab of files (ManagedTab's `files`) follows their links to the files beside them — a coverage report's, a
      // saved site's — and shows nothing else: one to the web opens a tab of its own, beside it, with scripts. A web
      // page never reaches a file.
      if (tab.files && !isLocalFileUrl(url)) {
        event.preventDefault();
        if (isAllowedNavigation(url)) void this.createTab(url, { spaceId: info.spaceId, beside: info.id });
        else this.#offerExternalApp(tab, url);
        return;
      }
      const allowed =
        info.kind === "agent"
          ? tab.enforcer?.isNavigationAllowed(url) === true
          : tab.files || isAllowedNavigation(url);
      if (allowed) return;
      event.preventDefault();
      // A link meant for another app (a meeting page's `zoommtg:`). The tab
      // never goes there; the link is offered to the system instead. Done
      // here rather than left to Chromium because a navigation that starts
      // cancels the tab's pending prompts — this one included.
      this.#offerExternalApp(tab, url);
    });
    view.webContents.on("context-menu", (_event, params) => {
      // A Glance's page has the page's menu too. (Until 2026-12-09 it had none at all: the menu was once the one item
      // "Open Link in Glance", kept from every page outside #tabs — which a Glance's is — and stayed kept from it as
      // it grew into this one.) What the menu does there is done to the Glance's own page, and what it opens is opened
      // beside the tab the Glance is over; it has no reader, no Glance of its own, and no extension's items — those
      // name a tab, which a Glance is not until it is taken in.
      const inGlance = this.#glance?.tab === tab;
      if (info.kind !== "human" || (!inGlance && this.#tabs.get(info.id) !== tab)) return;
      const besideId = inGlance ? this.#glance!.ownerTabId : info.id;
      const history = view.webContents.navigationHistory;
      // An extension's page: its editing, Reload and Inspect — none of a web page's (save, reader, search, Glance).
      if (extensionId !== null) {
        const template: Electron.MenuItemConstructorOptions[] = [
          ...(params.isEditable
            ? ([{ role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }, { type: "separator" }] as const)
            : params.selectionText.trim() !== ""
              ? ([{ role: "copy" }, { type: "separator" }] as const)
              : []),
          { label: "Reload", click: () => void this.reload(info.id) },
          { label: "Inspect", click: () => view.webContents.inspectElement(params.x, params.y) },
        ];
        Menu.buildFromTemplate(template).popup({ window: this.#window });
        return;
      }
      const allows = (action: GuardedBrowserAction): boolean =>
        this.#actionVerdict(tab, action).decision === "allow";
      // A file's own links, from its page or a frame of files (not a web page framed in it): links to open (createTab's
      // `file`), as the file follows them itself (will-navigate, the window-open handler).
      const fileLinks = tab.files && (params.frameURL === "" || isLocalFileUrl(params.frameURL));
      const template = buildPageContextMenu(
        params,
        {
          canGoBack: inGlance ? history.canGoBack() : info.canGoBack,
          canGoForward: inGlance ? history.canGoForward() : info.canGoForward,
          copyAllowed: allows("copy"),
          pasteAllowed: allows("paste"),
          downloadAllowed: allows("download"),
          printAllowed: allows("print"),
          inReaderView: this.#readerEntryForUrl(info.url) !== null,
          platform: process.platform === "darwin" ? "darwin" : "other",
          shortcuts: this.#settings().shortcuts,
          searchProvider: this.#settings().search.webProvider,
          fileLinks,
          ...(inGlance ? { inGlance: true } : {}),
          // Extensions' declared items for this page (held to their Profiles and hosts by main).
          ...(this.#hooks.extensionMenu === undefined || info.hiddenFor !== undefined || inGlance ? {} : { extensions: this.#hooks.extensionMenu.items({ ...info }) }),
        },
        {
          // (A Glance's page is no tab to be found by id: its own history and page, directly.)
          back: () => (inGlance ? history.goBack() : void this.goBack(info.id)),
          forward: () => (inGlance ? history.goForward() : void this.goForward(info.id)),
          reload: () => (inGlance ? view.webContents.reload() : void this.reload(info.id)),
          // Beside the page, in its space (as a link it opens itself), not the space in front's by default (2026-10-09).
          openInNewTab: (url) =>
            void this.createTab(url, { spaceId: info.spaceId, beside: besideId, ...(fileLinks && isLocalFileUrl(url) ? { file: true } : {}) }),
          // (Electron's point is the view's, not the page's: drawn at a zoom, the two differ.)
          openInGlance: (url) =>
            void this.openGlance(
              view.webContents.id,
              { url, source: { x: params.x, y: params.y, width: 1, height: 1 }, automatic: false },
              "view",
            ),
          copyText: (text) => clipboard.writeText(text),
          copyImage: () => view.webContents.copyImageAt(params.x, params.y),
          // Goes through the session's will-download hook like any other
          // download, so policy and the downloads shelf both see it.
          save: (url) => view.webContents.downloadURL(url),
          savePage: () => void this.#savePage(tab),
          search: (query) =>
            void this.createTab(searchUrl(query, this.#settings().search.webProvider), { spaceId: info.spaceId, beside: besideId }),
          lookUp: () => view.webContents.showDefinitionForSelection(),
          // (Read from a Glance, its card leads to no tab: the Glance is none.)
          readAloud: (text) => void this.readAloud(text, inGlance ? { ...info, id: null } : info),
          readerView: () => void this.toggleReaderView(info.id),
          // (The page the menu was opened on — a Glance's is not the tab in use, which the toolbar's Print is for.)
          print: () => void this.#printPage(tab),
          inspect: () => view.webContents.inspectElement(params.x, params.y),
          replaceMisspelling: (word) =>
            view.webContents.replaceMisspelling(word),
          addToDictionary: (word) =>
            view.webContents.session.addWordToSpellCheckerDictionary(word),
          showEmojiPanel: () => app.showEmojiPanel(),
          media: (command) =>
            void this.#runContextMediaCommand(view.webContents, params, command),
          addImageToChat: () => void this.#attachImageToChat(tab, params),
          addSelectionToChat: (text) => this.#attachSelectionToChat(tab, text),
          extensionItem: (item) =>
            this.#hooks.extensionMenu?.clicked(item, {
              tabId: info.id,
              pageUrl: params.pageURL,
              ...(params.linkURL === "" ? {} : { linkUrl: params.linkURL }),
              ...(params.selectionText === "" ? {} : { selectionText: params.selectionText }),
              ...(params.srcURL === "" ? {} : { srcUrl: params.srcURL }),
            }),
        },
      );
      const menu = Menu.buildFromTemplate(template);
      // Chrome extensions' `contextMenus` items, after the page's own (docs/extensions.md §2).
      const chromeContents = this.#chromeTabContents(tab);
      const chromeItems = chromeContents === null ? [] : this.#hooks.chromeTabs!.menuItems(chromeContents, params);
      if (chromeItems.length > 0) {
        menu.append(new MenuItem({ type: "separator" }));
        for (const item of chromeItems) menu.append(item);
      }
      menu.popup({ window: this.#window });
    });
    // A site entering fullscreen from a Glance becomes a regular selected tab:
    // fullscreen is never trapped in the preview.
    view.webContents.on("enter-html-full-screen", () => {
      if (this.#glance?.tab === tab) this.promoteGlance();
      if (!this.#tabs.has(info.id)) return;
      this.#fullscreenTabId = info.id;
      this.#fullscreenTookWindow = !this.#windowFullScreenSettled;
      // The pane card's rounded corners would clip the screen's corners.
      view.setBorderRadius(0);
      this.#applyLayout();
    });
    view.webContents.on("leave-html-full-screen", () => {
      if (this.#fullscreenTabId !== info.id) return;
      this.#fullscreenTabId = null;
      this.#fullscreenExitPending = false;
      view.setBorderRadius(this.#settings().appearance.radius);
      this.#applyLayout();
    });
    return refresh;
  }

  /** Print a page — a tab's, or a Glance's — if the policy lets it leave that way; the verdict is recorded either way. */
  async #printPage(tab: ManagedTab): Promise<void> {
    const verdict = this.#actionVerdict(tab, "print");
    this.#recordPolicy(tab, "print", verdict.decision, verdict.source, verdict.reason);
    if (verdict.decision !== "allow" || tab.view.webContents.isDestroyed()) return;
    await new Promise<void>((resolve) => tab.view.webContents.print({ printBackground: true }, () => resolve()));
  }

  /**
   * "Save Page As…" writes the document and its subresources next to each
   * other, the way Chrome's "Webpage, Complete" does. It never passes through
   * will-download, so the download policy is applied here instead.
   */
  async #savePage(tab: ManagedTab): Promise<void> {
    const verdict = this.#actionVerdict(tab, "download");
    this.#recordPolicy(
      tab,
      "download",
      verdict.decision,
      verdict.source,
      verdict.reason,
    );
    if (verdict.decision === "block") return;
    const { canceled, filePath } = await dialog.showSaveDialog(this.#window, {
      defaultPath: `${pageFileName(tab.info.title, tab.info.url)}.html`,
      filters: [
        { name: "Webpage, Complete", extensions: ["html", "htm"] },
        { name: "All Files", extensions: ["*"] },
      ],
    });
    if (canceled || filePath === "") return;
    await tab.view.webContents.savePage(filePath, "HTMLComplete");
  }

  /**
   * Loop / Show Controls / Picture in Picture act on the element the menu
   * was opened over, inside whichever frame holds it. The script runs with a
   * user gesture so Picture in Picture, which requires one, is honored.
   */
  async #runContextMediaCommand(
    contents: WebContents,
    params: ContextMenuParams,
    command: ContextMediaCommand,
  ): Promise<void> {
    const frame = params.frame ?? contents.mainFrame;
    try {
      await frame.executeJavaScript(
        contextMediaScript(params.srcURL, command),
        true,
      );
    } catch {
      // The frame navigated away or refused the script; nothing to apply.
    }
  }

  /**
   * "Add Selection to Chat": the words go straight to the composer, with the
   * page they came from so the message can say so.
   */
  #attachSelectionToChat(tab: ManagedTab, text: string): void {
    const insert = selectionInsert(text, {
      title: tab.info.title,
      url: tab.info.url,
    });
    if (insert === null) return;
    const groupId = this.currentGroupId();
    this.#window.webContents.send(IPC.shellCommand, {
      type: "attachToChat",
      insert,
      ...(groupId === null ? {} : { groupId }),
    });
  }

  /**
   * "Add Image to Chat": read the image the menu was opened over and stage
   * it in the composer as if it had been dropped there.
   */
  async #attachImageToChat(
    tab: ManagedTab,
    params: ContextMenuParams,
  ): Promise<void> {
    // The space in front as the item is chosen: the chat it is added to (docs/desk-agent.md §1, "The chat is its
    // space's"). The picture takes its time to read, and the person may be in another space when it has been.
    const groupId = this.currentGroupId();
    const space = groupId === null ? {} : { groupId };
    const result = await this.#chatImageInsert(tab, params);
    if (this.#tabs.get(tab.info.id) !== tab && this.#glance?.tab !== tab)
      return;
    this.#window.webContents.send(
      IPC.shellCommand,
      result.ok
        ? { type: "attachToChat", insert: result.insert, ...space }
        : { type: "attachToChatFailed", reason: result.reason, ...space },
    );
  }

  /**
   * Three ways to the bytes, in order of fidelity: an inline data: URL is
   * decoded as is; a web address is fetched through the tab's own session,
   * so a picture behind a login comes back exactly as served; and anything
   * else — a format the model cannot take, a blob:, a fetch the site refused
   * — is re-rendered from the page's own `<img>` as a PNG.
   */
  async #chatImageInsert(
    tab: ManagedTab,
    params: ContextMenuParams,
  ): Promise<ChatInsertResult> {
    const src = params.srcURL;
    let attempt: ChatInsertResult | null = null;
    const inline = parseDataUrl(src);
    if (inline !== null) {
      attempt = imageInsertFromBytes(inline.bytes, inline.mediaType, src);
      if (attempt.ok) return attempt;
    } else if (/^https?:/iu.test(src)) {
      try {
        const response = await tab.view.webContents.session.fetch(src, {
          credentials: "include",
          signal: AbortSignal.timeout(15_000),
        });
        if (response.ok) {
          const bytes = new Uint8Array(await response.arrayBuffer());
          attempt = imageInsertFromBytes(
            bytes,
            response.headers.get("content-type") ?? "",
            src,
          );
          if (attempt.ok) return attempt;
        }
      } catch {
        // Fall through to the rendered pixels.
      }
    }
    const frame = params.frame ?? tab.view.webContents.mainFrame;
    try {
      const rendered: unknown = await frame.executeJavaScript(
        canvasImageScript(src),
        true,
      );
      const decoded = typeof rendered === "string" ? parseDataUrl(rendered) : null;
      if (decoded !== null) {
        const fromCanvas = imageInsertFromBytes(
          decoded.bytes,
          decoded.mediaType,
          src,
        );
        if (fromCanvas.ok) return fromCanvas;
        attempt ??= fromCanvas;
      }
    } catch {
      // The frame navigated away or refused the script.
    }
    return attempt ?? { ok: false, reason: "Couldn't read that image" };
  }

  /**
   * Keep OAuth in a real Chromium child context. Replacing window.open with an
   * unrelated tab severs window.opener/postMessage, which Google sign-in flows
   * on sites such as X rely on to deliver their authorization result.
   */
  #installWindowOpenHandler(tab: ManagedTab, contents: WebContents): void {
    contents.setWindowOpenHandler((details: HandlerDetails) => {
      // (Nor does it open one: docs/terminal.md §5. Nor an extension's page: it opens tabs with pistachio.tabs.create.)
      if (tab.info.kind === "agent" || isTerminalUrl(details.url) || tab.extensionId !== null) return { action: "deny" };
      // (Nor a prerendered page nobody has asked for yet.)
      if (tab.info.hiddenFor === PRERENDER_OWNER) return { action: "deny" };
      // Nor a Glance down with its tab: no window, tab, sign-in or app comes up over the page the person is on from a
      // page they cannot see.
      if (this.#isGlanceDown(tab)) return { action: "deny" };
      // (Never from a tab of files: a popup takes its opener's preferences, scripts off — a sign-in that could not run.
      // Its web links open a tab of their own, with scripts.)
      const preservePopup = !tab.files && shouldPreserveAuthenticationPopup(details);
      // A file's link to a file beside it that asks for a tab (`target="_blank"`, ⌘-click): a tab of the person's own,
      // as the links it follows in place are (will-navigate) — never a sign-in popup, a Glance or a hidden page.
      const fileLink = tab.files && isLocalFileUrl(details.url);
      const safeUrl =
        fileLink ||
        isAllowedNavigation(details.url) ||
        (preservePopup && details.url === "about:blank");
      if (!safeUrl) {
        // `window.open("zoommtg://…")`: no window, but maybe an app.
        this.#offerExternalApp(tab, details.url);
        return { action: "deny" };
      }
      // A page out of the person's sight opens nothing in it: no sign-in
      // window over theirs (they sign in when shown the page), and its new
      // tab is hidden too, the same conversation's. So is one the agent's
      // own input opened from any tab (holdPopupsHidden).
      if (tab.info.hiddenFor !== undefined && preservePopup) return { action: "deny" };
      // (Nor a page a set-aside conversation's click opens late, in the person's tab: it was no one's to show.)
      const hold = this.#popupsHiddenFor.get(tab.info.id);
      if (hold?.setAside === true) return { action: "deny" };
      const hiddenFor = tab.info.hiddenFor ?? hold?.owner;
      if (fileLink && hiddenFor !== undefined) return { action: "deny" };
      if (hiddenFor !== undefined && !preservePopup) {
        void this.openHiddenTab(hiddenFor, details.url, { spaceId: tab.info.spaceId }).catch(() => undefined);
        return { action: "deny" };
      }
      if (preservePopup && !fileLink) {
        return {
          action: "allow",
          overrideBrowserWindowOptions: this.#authenticationPopupOptions(tab),
          createWindow: (options) => {
            const popup = createAuthenticationPopupWindow(options, {
              dark: this.#popupIsDark(),
              onSelectPasskey: (requestId, accountId) =>
                this.#resolvePasskey(requestId, accountId),
              onOpenInMainApp: (url) => {
                if (
                  url !== "" &&
                  url !== "about:blank" &&
                  isAllowedNavigation(url)
                )
                  void this.createTab(url, { spaceId: tab.info.spaceId });
                if (!popup.window.isDestroyed()) popup.window.close();
              },
            });
            this.#configureAuthenticationPopup(tab, popup);
            return popup.page;
          },
        };
      }
      // A Glance sits above every tab, so a tab opened from inside it would
      // land behind the preview, unseen. A `target="_blank"` link or a
      // window.open follows in place instead; only an explicit background
      // open (a modifier or middle click) still asks for a tab.
      if (
        this.#glance?.tab === tab &&
        details.disposition !== "background-tab"
      ) {
        void contents
          .loadURL(
            details.url,
            details.referrer.url === ""
              ? {}
              : { httpReferrer: details.referrer },
          )
          .catch(() => {
            // Superseded or failed: the page's own load events report it.
          });
        return { action: "deny" };
      }
      // The person modifier-clicked a control that navigates from script;
      // honor that window.open the way an anchor click would, as a Glance.
      // Authentication popups were already preserved above, where they keep
      // their real child-window relationship.
      const intentSource = this.#takeGlanceIntent(contents.id);
      if (intentSource !== null && this.#glance === null && !fileLink) {
        void this.openGlance(contents.id, {
          url: details.url,
          source: intentSource,
          automatic: false,
        });
        return { action: "deny" };
      }
      // A page off screen — one the agent is working in behind the person's
      // back — opens its new tab behind them too, rather than switching
      // them to it.
      void this.createTab(details.url, {
        spaceId: tab.info.spaceId,
        activate: this.#visibleTabIds().includes(tab.info.id),
        // From a tab of the space in front, or of one a desk turn holds, the
        // new tab is that space's too (docs/spaces.md §1): it joins before
        // it is shown, so the desk never passes to a space of its own, and
        // the desk's agent may use it (docs/desk-agent.md §2). Elsewhere it
        // is a loose space of its own (createTab's `group`).
        ...(this.#onDesk(tab.info.id) ? { beside: tab.info.id } : {}),
        ...(fileLink ? { file: true } : {}),
      });
      return { action: "deny" };
    });
  }

  /**
   * A trusted modifier click on a JS-navigating control in a tab page. There
   * is no URL until the page reacts, so the click is only remembered; the
   * window-open that follows within the TTL consumes it.
   */
  recordGlanceIntent(senderId: number, source: ContentBounds): void {
    const tab = this.#tabForWebContents(senderId);
    if (tab === undefined || tab.info.kind !== "human" || tab.extensionId !== null) return;
    this.#glanceIntent = { webContentsId: senderId, source, at: Date.now() };
  }

  #takeGlanceIntent(webContentsId: number): ContentBounds | null {
    const intent = this.#glanceIntent;
    if (intent === null) return null;
    if (Date.now() - intent.at > GLANCE_INTENT_TTL_MS) {
      this.#glanceIntent = null;
      return null;
    }
    if (intent.webContentsId !== webContentsId) return null;
    this.#glanceIntent = null;
    return intent.source;
  }

  #authenticationPopupOptions(
    tab: ManagedTab,
  ): BrowserWindowConstructorOptions {
    const dark = this.#popupIsDark();
    return {
      parent: this.#window,
      autoHideMenuBar: true,
      minWidth: 360,
      minHeight: 480,
      backgroundColor: dark ? "#202225" : "#f8f8f3",
      webPreferences: {
        partition: tab.partition,
        ...(this.#tabPreload === "" ? {} : { preload: this.#tabPreload, nodeIntegrationInSubFrames: true, additionalArguments: tabPreloadArguments() }),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true,
      },
    };
  }

  #popupIsDark(): boolean {
    const appearance = this.#settings().appearance;
    return (
      appearance.scheme === "dark" ||
      (appearance.scheme === "system" && nativeTheme.shouldUseDarkColors)
    );
  }

  #configureAuthenticationPopup(
    owner: ManagedTab,
    authenticationPopup: AuthenticationPopupWindow,
  ): void {
    const { window: popup, page } = authenticationPopup;
    this.#authenticationPopups.set(page.id, { owner, popup: authenticationPopup });
    page.once("destroyed", () => this.#authenticationPopups.delete(page.id));
    const ownerUrl = owner.info.url;
    const beforeCookies = this.#cookieFingerprint(owner, ownerUrl);
    const ownerHostname = this.#hostname(ownerUrl);
    const ownerContents = owner.view.webContents;
    const cookies = ownerContents.session.cookies;
    const watch: AuthenticationOwnerWatch = {
      returnedToOwnerOrigin: false,
      lastCookieChangeAt: null,
      serverCookieChanged: false,
      ownerNavigated: false,
    };
    const onCookieChanged = (_event: ElectronEvent, cookie: Cookie): void => {
      if (
        ownerHostname === null ||
        !cookieDomainMatchesHostname(cookie.domain, ownerHostname)
      )
        return;
      watch.lastCookieChangeAt = Date.now();
      // Script cannot write an HttpOnly cookie: this one came from a server
      // response, the shape of a session being established or torn down.
      if (cookie.httpOnly) watch.serverCookieChanged = true;
    };
    cookies.on("changed", onCookieChanged);
    // The page moving itself — a script redirect once its credential exchange
    // returns, or an opener reload from the callback page — is the site
    // finishing sign-in on its own. A browser reload issued into that
    // navigation cancels it and strands the stale sign-in document. So is an
    // app routing in place to its callback address (Notion pushes
    // `/oauth2callback?code=…` and exchanges the code from there): a reload
    // would re-serve that address, and the code is good for one exchange.
    const onOwnerNavigation = (
      details: ElectronEvent<WebContentsDidStartNavigationEventParams>,
    ): void => {
      if (
        details.isMainFrame &&
        (!details.isSameDocument || details.url !== ownerUrl)
      )
        watch.ownerNavigated = true;
    };
    ownerContents.on("did-start-navigation", onOwnerNavigation);
    let leftOwnerOrigin = false;
    popup.setMenuBarVisibility(false);
    this.#installWindowOpenHandler(owner, page);
    page.on("will-navigate", (event, url) => {
      if (url !== "about:blank" && !isAllowedNavigation(url))
        event.preventDefault();
    });
    // The popup shares its tab's session, upgrades included: an HTTPS upgrade
    // the site cannot answer falls back (or warns) here as in a tab. And it
    // is a page of its own to Shields — its WebRTC policy is not inherited.
    this.#hooks.shields?.attachContents(page);
    page.on("did-fail-load", (_event, code, _description, url, isMainFrame) => {
      if (isMainFrame && code !== -3) this.#hooks.shields?.navigationFailed(page, url, code);
    });
    page.on("did-navigate", (_event, url) => {
      if (url === "about:blank") return;
      if (browserOrigin(url) === browserOrigin(ownerUrl)) {
        if (leftOwnerOrigin) watch.returnedToOwnerOrigin = true;
      } else {
        leftOwnerOrigin = true;
      }
    });
    popup.once("closed", () => {
      void this.#refreshOwnerAfterAuthentication(
        owner,
        ownerUrl,
        beforeCookies,
        watch,
      ).finally(() => {
        cookies.off("changed", onCookieChanged);
        if (!ownerContents.isDestroyed())
          ownerContents.off("did-start-navigation", onOwnerNavigation);
      });
    });
  }

  #hostname(value: string): string | null {
    try {
      return new URL(value).hostname.toLowerCase() || null;
    } catch {
      return null;
    }
  }

  async #cookieFingerprint(
    tab: ManagedTab,
    url: string,
  ): Promise<string | null> {
    try {
      const cookies = await tab.view.webContents.session.cookies.get({ url });
      return cookies
        .map(
          (cookie) =>
            `${cookie.name}\u0000${cookie.domain ?? ""}\u0000${cookie.path ?? "/"}\u0000${cookie.value}`,
        )
        .sort()
        .join("\u0001");
    } catch {
      return null;
    }
  }

  /**
   * Reload the relying-party page once its authentication popup has closed
   * and the session it shares with that popup looks different — unless the
   * page is handling the transition itself, in which case the reload would
   * only race (and cancel) the page's own navigation. The timing lives in
   * `authenticationRefreshPlan`; this loop feeds it the live signals.
   */
  async #refreshOwnerAfterAuthentication(
    owner: ManagedTab,
    ownerUrl: string,
    beforeCookies: Promise<string | null>,
    watch: AuthenticationOwnerWatch,
  ): Promise<void> {
    const closedAt = Date.now();
    const before = await beforeCookies;
    for (;;) {
      const contents = owner.view.webContents;
      if (this.#tabs.get(owner.info.id) !== owner || contents.isDestroyed())
        return;
      const plan = authenticationRefreshPlan({
        closedAt,
        now: Date.now(),
        returnedToOwnerOrigin: watch.returnedToOwnerOrigin,
        lastCookieChangeAt: watch.lastCookieChangeAt,
        serverCookieChanged: watch.serverCookieChanged,
        ownerNavigated: watch.ownerNavigated || contents.isLoading(),
      });
      if (plan.action === "wait") {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(
            resolve,
            Math.max(0, plan.until - Date.now()),
          );
          timer.unref();
        });
        continue;
      }
      if (plan.action === "skip") return;
      if (browserOrigin(owner.info.url) !== browserOrigin(ownerUrl)) return;
      if (plan.action === "compare") {
        const after = await this.#cookieFingerprint(owner, ownerUrl);
        if (before === null || after === null || after === before) return;
        // The fingerprint took a moment; the page may have moved meanwhile.
        if (watch.ownerNavigated || contents.isDestroyed()) return;
      }
      contents.reload();
      return;
    }
  }

  #publishManagedTab(tab: ManagedTab): void {
    if (this.#glance?.tab === tab) {
      this.#emitGlance();
      return;
    }
    if (this.#tabs.get(tab.info.id) !== tab) return;
    if (!this.#leanPagePublish) {
      this.#onChange();
      return;
    }
    if (this.#publishHeld > 0) {
      this.#publishOwed = true;
      return;
    }
    this.#reconcileOwed = true;
    this.#publishOnly();
  }

  /**
   * The reconcile page events left owed (#reconcileOwed), run now: the publisher calls this before it reads the tabs,
   * so every snapshot is of trued-up spaces, as when each event reconciled on its own.
   */
  settleTabGroups(): void {
    if (!this.#reconcileOwed) return;
    this.#reconcileOwed = false;
    probeSection("tabs.reconcile", () => this.#reconcileTabGroups());
  }

  #emitGlance(): void {
    this.#onGlanceChange(this.glance());
  }

  #mediaInfo(
    tab: ManagedTab,
    report: TabMediaReport,
    previous?: BrowserMediaInfo,
  ): BrowserMediaInfo {
    const now = Date.now();
    return {
      ...report,
      tabId: tab.info.id,
      tabTitle: tab.info.title,
      tabUrl: tab.info.url,
      faviconUrl: tab.info.faviconUrl,
      muted: tab.view.webContents.isAudioMuted() || report.elementMuted,
      audible: tab.view.webContents.isCurrentlyAudible(),
      updatedAt: now,
      lastActiveAt:
        previous === undefined || (report.playing && !previous.playing)
          ? now
          : previous.lastActiveAt,
      followText: this.#followTextState(tab.info.id),
      call: report.stream && this.#capturingTabs.has(tab.info.id),
    };
  }

  /** A capture grant turns the tab's live stream, already shown or not, into a call. */
  #grantCapture(tab: ManagedTab, permissions: readonly BrowserPermission[]): void {
    if (!permissions.some((permission) => CAPTURE_PERMISSIONS.has(permission))) return;
    const tabId = tab.info.id;
    this.#capturingTabs.add(tabId);
    const media = this.#media.get(tabId);
    if (media === undefined || media.call || !media.stream) return;
    this.#media.set(tabId, { ...media, call: true });
    this.#emitMedia();
  }

  #refreshMediaTab(tab: ManagedTab): void {
    const media = this.#media.get(tab.info.id);
    if (media === undefined) return;
    media.tabTitle = tab.info.title;
    media.tabUrl = tab.info.url;
    media.faviconUrl = tab.info.faviconUrl;
    this.#emitMedia();
  }

  #emitMedia(): void {
    this.#onMediaChange(this.media());
  }

  #clearPendingMedia(tabId: string): void {
    this.#pendingMedia.delete(tabId);
    const timer = this.#mediaRevealTimers.get(tabId);
    if (timer !== undefined) clearTimeout(timer);
    this.#mediaRevealTimers.delete(tabId);
  }

  #removeMedia(tabId: string): void {
    this.#clearPendingMedia(tabId);
    this.#suppressedMedia.delete(tabId);
    if (this.#mediaPreview?.tabId === tabId) this.setMediaPreview(null);
    if (this.#media.delete(tabId)) this.#emitMedia();
  }

  #configureSession(
    target: Session,
    kind: BrowserTabInfo["kind"],
    spaceId: string,
    partition: string,
  ): void {
    if (this.#configuredSessions.has(target)) return;
    this.#configuredSessions.add(target);
    if (kind === "human" && this.#warmLearnedHeader && this.#hooks.learnedOrigins !== undefined) this.#wireLearnedHeader(target);
    // Reported once the configuration below has run: the hook may attach
    // its own listeners and never sees a half-configured session.
    queueMicrotask(() => this.#hooks.onSessionCreated?.(target, spaceId, partition, kind));
    // A persisted session outlives the controller: the window closes, the
    // controller goes with it, and the next window's controller meets the
    // same session already carrying the last one's handler — which Electron
    // refuses to layer a second over. The old handler closes over a dead
    // controller, so it is replaced, not kept.
    if (target.protocol.isProtocolHandled("pistachio")) target.protocol.unhandle("pistachio");
    target.protocol.handle("pistachio", (request) => {
      const url = new URL(request.url);
      const archived = kind === "human" ? this.#hooks.archiveResponse?.(url, spaceId) : null;
      if (archived) return archived;
      const shielded = kind === "human" ? this.#hooks.shields?.respond(url) : null;
      if (shielded) return shielded;
      const spoken = this.#readAloud.respond(url, request.headers);
      if (spoken !== null) return spoken;
      const read = this.#reader.respond(url, request);
      if (read !== null) return read;
      const welcome = welcomePageResponse(url);
      if (welcome !== null) return welcome;
      // The home page and the daily brief are drawn by the shell over this
      // tab's hidden view (#applyLayout); the document only names the tab and
      // gives it an icon.
      const placeholder = shellPagePlaceholderHtml(url.href);
      if (placeholder !== null) {
        return new Response(placeholder, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
        });
      }
      const artifact = artifactResponse(url);
      if (artifact !== null) return artifact;
      if (url.host === "demo" && url.pathname === "/invoices") {
        return new Response(demoPortalHtml(), {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      if (url.host === "demo" && url.pathname === "/vendors/atlas-medical") {
        return new Response(demoVendorHtml(), {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      if (url.host === "demo" && url.pathname === "/auth/relying-party") {
        return new Response(demoAuthRelyingPartyHtml(), {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      if (url.host === "accounts" && url.pathname === "/oauth/google") {
        return new Response(
          demoOAuthHtml(url.searchParams.get("flow") ?? "youtube"),
          {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          },
        );
      }
      if (url.host === "demo" && url.pathname === "/oauth/callback") {
        return new Response(
          demoOAuthCallbackHtml(url.searchParams.get("flow") ?? "youtube"),
          {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          },
        );
      }
      if (url.host === "demo" && url.pathname === "/media/test.wav") {
        return new Response(new Blob([demoToneWav()], { type: "audio/wav" }), {
          status: 200,
          headers: {
            "content-type": "audio/wav",
            "cache-control": "public, max-age=3600",
          },
        });
      }
      if (
        url.host === "demo" &&
        url.pathname === "/api/invoices/NS-2048/reconciliation/submit" &&
        request.method === "POST"
      ) {
        return Response.json({
          ok: true,
          submittedAt: new Date().toISOString(),
        });
      }
      return new Response("Not found", { status: 404 });
    });
    if (kind === "agent") {
      target.on("select-webauthn-account", (_event, _details, callback) =>
        callback(null),
      );
      this.#untilShutdown(target, "select-webauthn-account");
      target.setPermissionRequestHandler((_contents, _permission, callback) =>
        callback(false),
      );
      target.setPermissionCheckHandler(() => false);
      return;
    }
    target.on("select-webauthn-account", (_event, details, callback) => {
      const frame = details.frame;
      const contents =
        frame === null || frame.detached
          ? undefined
          : electronWebContents.fromFrame(frame);
      const authentication =
        contents === undefined
          ? undefined
          : this.#authenticationPopups.get(contents.id);
      const popup = authentication?.popup;
      const tab =
        contents === undefined
          ? undefined
          : authentication?.owner ?? this.#tabForWebContents(contents.id);
      const activeHumanTab =
        tab !== undefined &&
        tab.info.kind === "human" &&
        tab.info.id === this.#activeTabId &&
        this.#tabs.get(tab.info.id) === tab;
      if (
        !activeHumanTab ||
        contents === undefined ||
        frame === null ||
        frame.detached ||
        details.accounts.length === 0 ||
        (popup !== undefined &&
          (popup.window.isDestroyed() || !popup.window.isVisible()))
      ) {
        callback(null);
        return;
      }
      // A newer request from this document replaces any stale account chooser.
      for (const [id, held] of this.#pendingPasskeys) {
        if (held.tabId === tab.info.id && held.popup === popup)
          this.#resolvePasskey(id, null);
      }
      const requestId = randomUUID();
      const origin = browserOrigin(frame.url);
      const credentialIds = new Map<string, string>();
      const accounts = details.accounts.slice(0, 25).map((account, index) => {
        const id = randomUUID();
        credentialIds.set(id, account.credentialId);
        const name = boundedLabel(account.name, `Account ${index + 1}`);
        return {
          id,
          name,
          displayName: boundedLabel(account.displayName, name),
        };
      });
      const timer = setTimeout(
        () =>
          this.#resolvePasskey(requestId, null, "passkey selection timed out"),
        60_000,
      );
      timer.unref();
      const cancel = (): void =>
        this.#resolvePasskey(requestId, null, "passkey document closed or navigated");
      const onNavigation = (
        event: ElectronEvent<WebContentsDidStartNavigationEventParams>,
      ): void => {
        if (!event.isSameDocument && (event.isMainFrame || event.frame === frame))
          cancel();
      };
      contents.on("did-start-navigation", onNavigation);
      contents.on("destroyed", cancel);
      contents.on("render-process-gone", cancel);
      this.#pendingPasskeys.set(requestId, {
        tabId: tab.info.id,
        origin,
        relyingPartyId: boundedLabel(
          details.relyingPartyId,
          origin,
          253,
        ),
        accounts,
        credentialIds,
        requestedAt: Date.now(),
        callback,
        timer,
        ...(popup === undefined ? {} : { popup }),
        isCurrent: () =>
          !contents.isDestroyed() &&
          !frame.detached &&
          browserOrigin(frame.url) === origin &&
          this.#tabs.get(tab.info.id) === tab &&
          this.#activeTabId === tab.info.id &&
          (popup === undefined ||
            (!popup.window.isDestroyed() &&
              this.#authenticationPopups.get(contents.id)?.popup === popup)),
        cleanup: () => {
          contents.off("did-start-navigation", onNavigation);
          contents.off("destroyed", cancel);
          contents.off("render-process-gone", cancel);
          popup?.showPasskeyRequest(null);
        },
      });
      popup?.showPasskeyRequest({
        id: requestId,
        tabId: tab.info.id,
        origin,
        relyingPartyId: boundedLabel(details.relyingPartyId, origin, 253),
        accounts,
        requestedAt: Date.now(),
      });
      this.#recordPolicy(
        tab,
        "passkey",
        "ask",
        "user",
        "site requested a passkey account selection",
        origin,
      );
    });
    this.#untilShutdown(target, "select-webauthn-account");
    const onPermissionRequest = (
      contents: WebContents,
      rawPermission: Parameters<Parameters<Session["setPermissionRequestHandler"]>[0] & object>[1],
      callback: (granted: boolean) => void,
      details: Parameters<Parameters<Session["setPermissionRequestHandler"]>[0] & object>[3],
    ): void => {
        const tab = this.#tabForWebContents(contents.id);
        // A Chrome extension's popup or page: copying, and nothing else (CHROME_EXTENSION_PAGE_PERMISSIONS).
        if (tab === undefined && isChromeExtensionPage(contents, details.requestingUrl)) {
          callback(CHROME_EXTENSION_PAGE_PERMISSIONS.has(rawPermission));
          return;
        }
        // The shell drawing a desk window's page live (deskLiveSource): Electron asks the captured page's session.
        if (rawPermission === "media" && this.#takeDeskLiveGrant(contents.id, details)) {
          callback(true);
          return;
        }
        // A prerendered page (`prerender-typed`) asks once it is shown, as
        // Chrome's prerendering defers what a page asks: held until ↵ swaps
        // it in (#swapInPrerender), refused if it is dropped unseen.
        const pending = this.#prerender;
        if (tab !== undefined && tab.info.hiddenFor === PRERENDER_OWNER && pending !== null && pending.tabId === tab.info.id) {
          pending.parked.push({ replay: () => onPermissionRequest(contents, rawPermission, callback, details), refuse: () => callback(false) });
          return;
        }
        // A page out of the person's sight gets nothing that reaches them —
        // a camera, a notification, the screen, another app — whatever its
        // site may do in their own tabs. Nor is there anyone to ask. So for
        // a Glance down with its tab: what it asks is never put to them over
        // another tab (one asked while it was up waits for it to come back).
        if (tab?.info.hiddenFor !== undefined || this.#isGlanceDown(tab)) {
          callback(false);
          return;
        }
        // Element fullscreen (a video's ⛶ button) is not a privacy
        // permission: Chromium only asks so the embedder can veto it, and
        // Chrome grants it silently. Without this grant Electron drops the
        // request and the page's requestFullscreen() rejects.
        if (rawPermission === "fullscreen") {
          callback(tab !== undefined);
          return;
        }
        // Chromium reached a link it cannot load itself — from a frame, or
        // at the end of a redirect, where will-navigate never saw it — and
        // asks whether to hand it to the system. Granting makes Electron
        // open it, so the answer IS the launch.
        if (rawPermission === "openExternal") {
          this.#requestExternalApp(
            tab,
            "externalURL" in details ? details.externalURL : undefined,
            callback,
          );
          return;
        }
        const permissions = normalizeElectronPermissions(
          rawPermission,
          "mediaTypes" in details ? details.mediaTypes : undefined,
        );
        if (tab === undefined || permissions.length === 0) {
          callback(false);
          return;
        }
        const permission = permissions[0]!;
        const clipboardAction =
          permission === "clipboard-read"
            ? "paste"
            : permission === "clipboard-write"
              ? "copy"
              : null;
        if (clipboardAction !== null) {
          const actionVerdict = this.#policy.action(
            tab.info.url,
            clipboardAction,
          );
          if (actionVerdict.decision === "block") {
            this.#recordPolicy(
              tab,
              clipboardAction,
              "block",
              actionVerdict.source,
              actionVerdict.reason,
            );
            callback(false);
            return;
          }
        }
        const verdicts = permissions.map((requested) => ({
          permission: requested,
          verdict: this.#policy.permission(tab.info.url, requested),
        }));
        const blocked = verdicts.find(
          ({ verdict }) => verdict.decision === "block",
        );
        if (blocked !== undefined) {
          this.#recordPolicy(
            tab,
            blocked.permission,
            "block",
            blocked.verdict.source,
            blocked.verdict.reason,
          );
          callback(false);
          return;
        }
        if (verdicts.every(({ verdict }) => verdict.decision === "allow")) {
          for (const allowed of verdicts) {
            this.#recordPolicy(
              tab,
              allowed.permission,
              "allow",
              allowed.verdict.source,
              allowed.verdict.reason,
            );
          }
          this.#grantCapture(tab, permissions);
          callback(true);
          return;
        }
        const requestedAt = Date.now();
        const id = `${randomUUID()}:${requestedAt}`;
        const timer = setTimeout(
          () => this.#resolvePermission(id, "block"),
          60_000,
        );
        timer.unref();
        const firstAsk = verdicts.find(
          ({ verdict }) => verdict.decision === "ask",
        )!;
        this.#pendingPermissions.set(id, {
          tabId: tab.info.id,
          permission: firstAsk.permission,
          permissions,
          callback,
          timer,
        });
        this.#recordPolicy(
          tab,
          firstAsk.permission,
          "ask",
          firstAsk.verdict.source,
          firstAsk.verdict.reason,
        );
        this.#emitBrowserControls();
    };
    target.setPermissionRequestHandler(onPermissionRequest);
    // getDisplayMedia() reaches this only after the permission handler
    // above granted display-capture. Without a handler here Chromium
    // answers every request "Not supported" — the error Meet reports as
    // being unable to share from this application.
    target.setDisplayMediaRequestHandler(
      (request, callback) => void this.#shareScreenWithoutPicker(request, callback),
      { useSystemPicker: true },
    );
    target.setPermissionCheckHandler((contents, rawPermission, origin, details) => {
      const tab =
        contents === null ? undefined : this.#tabForWebContents(contents.id);
      if (tab === undefined && isChromeExtensionPage(contents, origin)) return CHROME_EXTENSION_PAGE_PERMISSIONS.has(rawPermission);
      // A check names the one device it is about ("unknown" is taken as
      // the camera); it is never about screen capture.
      const permission =
        normalizeElectronPermissions(rawPermission, [
          details.mediaType === "audio" ? "audio" : "video",
        ])[0] ?? null;
      // (Nor for a page out of the person's sight, a hidden tab or a Glance down with its tab: some calls act on a
      // check alone, never asking, so a check is refused as a request would be.)
      if (tab === undefined || permission === null || tab.info.hiddenFor !== undefined || this.#isGlanceDown(tab)) return false;
      const clipboardAction =
        permission === "clipboard-read"
          ? "paste"
          : permission === "clipboard-write"
            ? "copy"
            : null;
      return (
        (clipboardAction === null ||
          this.#policy.action(tab.info.url, clipboardAction).decision ===
            "allow") &&
        this.#policy.permission(tab.info.url, permission).decision === "allow"
      );
    });
    // Only a filesystem file in the body matters here, and only a document
    // form, a fetch/XHR, or a beacon can carry one. Leaving images, scripts,
    // styles, fonts, and media out of the filter spares every one of them a
    // round trip through this process.
    //
    // The session's webRequest events are shared with Shields through the
    // RequestHub (Electron keeps one listener per event); this handler runs
    // first, so a refused upload is refused whatever Shields would say.
    RequestHub.for(target).onBeforeRequest("upload-policy", {
      priority: HUB_PRIORITY.policy,
      types: ["mainFrame", "subFrame", "xhr", "ping"],
      handler: (details) => {
        if (!hasFileUpload(details.uploadData)) return undefined;
        const tab =
          details.webContentsId === undefined
            ? undefined
            : this.#tabForWebContents(details.webContentsId);
        if (tab === undefined) return { cancel: true };
        const verdict = this.#policy.action(tab.info.url, "upload");
        this.#recordPolicy(
          tab,
          "upload",
          verdict.decision,
          verdict.source,
          verdict.reason,
        );
        return verdict.decision === "block" ? { cancel: true } : undefined;
      },
    });
    this.#hooks.shields?.attachSession(target);
    target.on("will-download", (event, item, contents) => {
      const tab = this.#tabForWebContents(contents.id);
      if (tab === undefined) {
        event.preventDefault();
        return;
      }
      // A prerendered address that turned out to be a file: nothing is saved that nobody asked for.
      if (tab.info.hiddenFor === PRERENDER_OWNER) {
        event.preventDefault();
        if (this.#prerender?.tabId === tab.info.id) this.#dropPrerender();
        return;
      }
      this.#trackDownload(tab, item, event);
      this.#closeGlanceForFile(tab, item, event.defaultPrevented);
    });
    this.#untilShutdown(target, "will-download");
  }

  /**
   * The listener just put on a session for `event` (the last one on it) is
   * this controller's until it goes: taken off at shutdown (#lasting).
   */
  #untilShutdown(target: Session, event: "will-download" | "select-webauthn-account"): void {
    const listener = target.listeners(event).at(-1) as ((...args: unknown[]) => void) | undefined;
    if (listener === undefined) return;
    this.#lasting.push(() => void target.removeListener(event as "will-download", listener as never));
  }

  acceptPolicyBlocked(senderId: number, action: GuardedBrowserAction): void {
    if (action !== "copy" && action !== "paste") return;
    const tab = this.#tabForWebContents(senderId);
    if (tab === undefined) return;
    const verdict = this.#actionVerdict(tab, action);
    if (verdict.decision === "block")
      this.#recordPolicy(tab, action, "block", verdict.source, verdict.reason);
  }

  /**
   * A copy in a tab's page found nothing to copy: no selection, and no
   * handler of the page's own took it. When ⌘C asked for that copy, the
   * page's address is copied instead, as ⌘⇧C would. A copy nobody pressed
   * ⌘C for — Edit › Copy, a script's execCommand — leaves the clipboard be.
   */
  /**
   * A desk window's page reports files dragged over it from outside
   * (its preload, on a trusted dragenter): the shell puts up the desk's
   * drop targets (docs/desk-documents.md §1). Any other tab's is its own.
   */
  acceptFileDrag(senderId: number): void {
    const tab = this.#tabForWebContents(senderId);
    const desk = this.#desk;
    if (tab === undefined || desk === null || !desk.tabIds.includes(tab.info.id)) return;
    this.#hooks.onDeskPageInput?.("fileDrag");
  }

  /**
   * A tab's page began a drag, or heard it end (its preload: a dragstart the
   * page did not cancel, a dragend). Kept until the end comes — or until the
   * pointer's own events reaching the page say it never will
   * (#notePagePointer).
   */
  acceptPageDrag(senderId: number, report: unknown): void {
    const read = readPageDragReport(report);
    if (read === null || this.#tabForWebContents(senderId) === undefined) return;
    if (read.dragging) this.#pageDrags.started(senderId, read.point, Date.now());
    else this.#pageDrags.ended(senderId);
  }

  /**
   * The OS pointer's own event on a tab's page (input main sent it is
   * passed over: it never went through the OS). A page whose drag is still
   * on by its preload's word, though the pointer reaches it — a press, or
   * moves well after the drag began, which no page hears while the OS runs
   * a drag — drops all input until it is told the drag ended: it is told
   * now, after a moment's wait for an end already on its way. Logged.
   */
  #notePagePointer(tab: ManagedTab, mouse: Electron.MouseInputEvent): void {
    if (this.#deskMaskForwarding || this.#releasingPointer || this.#liveInput) return;
    const contents = tab.view.webContents;
    const drag = this.#pageDrags.stuck(contents.id, mouse.type, Date.now());
    if (drag === null || this.#endingDrags.has(contents.id)) return;
    this.#endingDrags.add(contents.id);
    const trigger = mouse.type === "mouseDown" ? "press" : "hover";
    setTimeout(() => {
      this.#endingDrags.delete(contents.id);
      if (contents.isDestroyed() || this.#pageDrags.drag(contents.id)?.since !== drag.since) return;
      this.#pageDrags.forget(contents.id);
      // Named now: the page may close while its drag is being ended.
      const site = pageSite(contents.getURL());
      void this.#endPageDrag(contents, drag).then((released) => {
        this.#hooks.onPageHealth?.({ event: "drag-released", site, trigger, draggingMs: Date.now() - drag.since, released });
      });
    }, STUCK_DRAG_SETTLE_MS);
  }

  /**
   * End the drag a page began, nothing dropped (CDP Input.dispatchDragEvent
   * "dragCancel": the widget under the point is told the drag ended). The
   * point is where the drag began, in the page's main frame, so the widget
   * found there is the one that began it; its top left if that misses. True
   * once Chromium took it. Nothing when another debugger (DevTools) has the page.
   */
  async #endPageDrag(contents: WebContents, drag: PageDrag | null): Promise<boolean> {
    if (contents.isDestroyed()) return false;
    try {
      holdDebugger(contents, DRAG_END_HOLDER);
    } catch {
      return false;
    }
    try {
      for (const at of drag === null ? [{ x: 1, y: 1 }] : [drag.point, { x: 1, y: 1 }]) {
        if (contents.isDestroyed()) return false;
        const sent = await contents.debugger
          .sendCommand("Input.dispatchDragEvent", { type: "dragCancel", x: at.x, y: at.y, data: { items: [], dragOperationsMask: 1 } })
          .then(
            () => true,
            () => false,
          );
        if (sent) return true;
      }
      return false;
    } finally {
      if (!contents.isDestroyed()) releaseDebugger(contents, DRAG_END_HOLDER);
    }
  }

  /**
   * A press main is about to send a page — a live share guest's, a masked
   * window's: until it has long come up, any drag the page begins is
   * refused, intercepted before the OS is asked for one (CDP
   * Input.setInterceptDrags) and ended at once (#endPageDrag). Chromium 150
   * never ends a drag begun by input sent this way: the page dropped all
   * input until it was reloaded, and AppKit was left holding a drag session
   * (probed 2026-10-20). The host's own drag on that page in the same
   * moment is refused with it. Each sender's press holds the refusal until
   * it comes up, or until that sender has given the page up
   * (#unguardSyntheticDragsSoon).
   */
  #guardSyntheticDrags(contents: WebContents, source: SyntheticDragSource): void {
    if (contents.isDestroyed()) return;
    const held = this.#syntheticDragGuards.get(contents);
    if (held !== undefined) {
      held.pressing.add(source);
      held.source = source;
      if (held.release !== null) clearTimeout(held.release);
      held.release = null;
      return;
    }
    try {
      holdDebugger(contents, SYNTHETIC_DRAG_HOLDER);
    } catch {
      return;
    }
    const onMessage = (_event: ElectronEvent, method: string): void => {
      if (method !== "Input.dragIntercepted" || contents.isDestroyed()) return;
      const drag = this.#pageDrags.drag(contents.id);
      this.#pageDrags.forget(contents.id);
      const site = pageSite(contents.getURL());
      const from = this.#syntheticDragGuards.get(contents)?.source ?? source;
      void this.#endPageDrag(contents, drag).then((released) => {
        this.#hooks.onPageHealth?.({ event: "drag-refused", site, source: from, released });
      });
    };
    const onGone = (): void => this.#unguardSyntheticDrags(contents);
    contents.debugger.on("message", onMessage);
    contents.once("destroyed", onGone);
    this.#syntheticDragGuards.set(contents, { pressing: new Set([source]), source, release: null, onMessage, onGone });
    void contents.debugger.sendCommand("Input.setInterceptDrags", { enabled: true }).catch(() => undefined);
  }

  /**
   * The sender's press has come up, or it sends the page no more (a mask
   * taken off or suspended): once no sender's press is down, the guard goes
   * a moment later, unless another press comes first.
   */
  #unguardSyntheticDragsSoon(contents: WebContents, source: SyntheticDragSource): void {
    const held = this.#syntheticDragGuards.get(contents);
    if (held === undefined) return;
    held.pressing.delete(source);
    if (held.pressing.size > 0) return;
    if (held.release !== null) clearTimeout(held.release);
    held.release = setTimeout(() => this.#unguardSyntheticDrags(contents), SYNTHETIC_DRAG_TAIL_MS);
    held.release.unref?.();
  }

  #unguardSyntheticDrags(contents: WebContents): void {
    const held = this.#syntheticDragGuards.get(contents);
    if (held === undefined) return;
    this.#syntheticDragGuards.delete(contents);
    if (held.release !== null) clearTimeout(held.release);
    if (contents.isDestroyed()) return;
    contents.removeListener("destroyed", held.onGone);
    contents.debugger.removeListener("message", held.onMessage);
    if (contents.debugger.isAttached()) void contents.debugger.sendCommand("Input.setInterceptDrags", { enabled: false }).catch(() => undefined);
    releaseDebugger(contents, SYNTHETIC_DRAG_HOLDER);
  }

  /**
   * A tab's renderer died (its view already down). A page on screen is
   * reloaded at once, the tab's mark shown until the new page has painted,
   * as a woken tab's is — unless it was reloaded for a crash a moment ago:
   * one that runs out of memory may only do it again, so it is left
   * `crashed`, its view down and its window saying what happened with
   * Reload (DeskWindow), as a page off screen is until something loads in
   * it. Logged. The caller lays the window out once its teardown is done.
   */
  #pageCrashed(tab: ManagedTab, details: Electron.RenderProcessGoneDetails): void {
    const { info } = tab;
    const contents = tab.view.webContents;
    this.#unguardSyntheticDrags(contents);
    const shown = this.#layout.views.some((placement) => placement.tabId === info.id);
    const reloaded = shown && this.#crashReloads.take(info.id, Date.now());
    this.#hooks.onPageHealth?.({ event: "crashed", site: pageSite(info.url), reason: details.reason, exitCode: details.exitCode, shown, reloaded });
    if (!reloaded) {
      info.crashed = crashKind(details.reason);
      return;
    }
    delete info.crashed;
    // Not back into the machine that ran out: tabs out of sight make room first (Memory Saver).
    if (MEMORY_SAVER && diedOfMemory(details.reason, details.exitCode)) this.#relieveMemory(info.id);
    this.#beginWake(info.id);
    // (Not from inside the event: the dead page's teardown is still under way.)
    setImmediate(() => {
      if (this.#tabs.get(info.id) === tab && !contents.isDestroyed()) contents.reload();
    });
  }

  acceptEmptyCopy(senderId: number): void {
    const keystroke = this.#copyKeystroke;
    this.#copyKeystroke = null;
    const tab = this.#tabForWebContents(senderId);
    if (
      tab === undefined ||
      keystroke === null ||
      keystroke.tabId !== tab.info.id ||
      Date.now() - keystroke.at > EMPTY_COPY_WINDOW_MS
    )
      return;
    this.#copyPageUrl(tab, "plain");
  }

  /**
   * Where macOS has no system picker (before 15), the page gets the whole
   * display its window is on. The person has already said yes to "capture
   * your screen", and only a click in the page (its share button) may start
   * it — a script acting on its own gets nothing.
   */
  async #shareScreenWithoutPicker(
    request: DisplayMediaRequestHandlerHandlerRequest,
    callback: (streams: Streams) => void,
  ): Promise<void> {
    const frame = request.frame;
    const contents =
      frame === null || frame.detached
        ? undefined
        : electronWebContents.fromFrame(frame);
    const tab =
      contents === undefined ? undefined : this.#tabForWebContents(contents.id);
    // (Never from a Glance down with its tab: the screen is not shared from a page out of sight.)
    if (tab === undefined || this.#isGlanceDown(tab) || !request.userGesture || !request.videoRequested) {
      callback({});
      return;
    }
    try {
      const displayId = String(
        screen.getDisplayMatching(this.#window.getBounds()).id,
      );
      const screens = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: { width: 0, height: 0 },
      });
      const source =
        screens.find((candidate) => candidate.display_id === displayId) ??
        screens[0];
      callback(source === undefined ? {} : { video: source });
    } catch {
      callback({});
    }
  }

  /**
   * The corner radius a page's native view is cut to (setBorderRadius has no
   * getter), for a screenshot that lays the window up as the compositor
   * does; null for contents that are no page's.
   */
  /** The desk's grab key as the shell last reported it, or null (no desk, or none chosen). */
  deskGrabKey(): DeskGrabModifier | null {
    return this.#desk?.grab ?? null;
  }

  /** The page view that has the keyboard — a tab's, or the Glance preview's — or null (the shell, a utility view). */
  pageWithKeyboard(): Electron.WebContents | null {
    for (const tab of this.#tabs.values()) if (!tab.view.webContents.isDestroyed() && tab.view.webContents.isFocused()) return tab.view.webContents;
    const glance = this.#glance?.tab.view.webContents;
    return glance !== undefined && !glance.isDestroyed() && glance.isFocused() ? glance : null;
  }

  /**
   * Give the keyboard back to this page view (pageWithKeyboard's) once the
   * overlay that took it is down and the view is on screen again — within
   * PAGE_FOCUS_WAIT_MS, or not at all (another tab came to the front).
   */
  giveKeyboardBack(contents: Electron.WebContents): void {
    this.#keyboardBack = { contents, until: Date.now() + PAGE_FOCUS_WAIT_MS };
    this.#settleKeyboardBack();
  }

  #settleKeyboardBack(): void {
    const back = this.#keyboardBack;
    if (back === null) return;
    if (back.contents.isDestroyed() || Date.now() > back.until) {
      this.#keyboardBack = null;
      return;
    }
    if (this.#overlayActive) return;
    const view =
      [...this.#tabs.values()].find((tab) => tab.view.webContents === back.contents)?.view ??
      (this.#glance?.tab.view.webContents === back.contents ? this.#glance.tab.view : undefined);
    if (view === undefined || !view.getVisible()) return;
    this.#keyboardBack = null;
    back.contents.focus();
  }

  /** Where the page in HTML fullscreen lies (the whole window, over the shell's layout), or null when none is. */
  fullscreenPageBounds(): ContentBounds | null {
    const tab = this.#fullscreenTab();
    return tab === null || !tab.view.getVisible() ? null : tab.view.getBounds();
  }

  /** Whether `contents` is a page's: a tab's, or a Glance's. */
  isPageContents(contents: Electron.WebContents): boolean {
    return !contents.isDestroyed() && this.#tabForWebContents(contents.id) !== undefined;
  }

  pageViewRadius(contents: Electron.WebContents): number | null {
    const tab = this.#tabForWebContents(contents.id);
    if (tab === undefined) return null;
    return tab.info.id === this.#fullscreenTabId ? 0 : this.#settings().appearance.radius;
  }

  /**
   * The page of a contents: a tab's, the Glance's up — or a Glance's down
   * with its tab, still a page of the person's for the session's handlers
   * (an upload or a download it began goes on, judged by its site). What
   * needs the person's eye asks #isGlanceDown of it.
   */
  #tabForWebContents(id: number): ManagedTab | undefined {
    for (const tab of this.#tabs.values())
      if (viewContentsId(tab.view) === id) return tab;
    if (this.#glance !== null && viewContentsId(this.#glance.tab.view) === id) return this.#glance.tab;
    for (const glance of this.#hiddenGlances.values()) if (viewContentsId(glance.tab.view) === id) return glance.tab;
    return undefined;
  }

  #actionVerdict(
    tab: ManagedTab,
    action: GuardedBrowserAction,
  ): BrowserPolicyVerdict<ActionDecision> {
    if (tab.info.kind === "human")
      return this.#policy.action(tab.info.url, action);
    const allowed =
      action === "download"
        ? tab.enforcer?.allowsDownloads() === true
        : action === "upload"
          ? tab.enforcer?.allowsUploads() === true
          : action === "copy" || action === "paste"
            ? tab.enforcer?.allowsClipboard() === true
            : false;
    return {
      decision: allowed ? "allow" : "block",
      source: "task",
      reason: allowed
        ? "granted by the active task capsule"
        : `${action} is not granted to this task`,
    };
  }

  #sendTabDataPolicy(tab: ManagedTab): void {
    if (tab.info.kind !== "human" || tab.view.webContents.isDestroyed()) return;
    tab.view.webContents.send(IPC.tabDataPolicy, {
      copy: this.#policy.action(tab.info.url, "copy").decision,
      paste: this.#policy.action(tab.info.url, "paste").decision,
    });
  }

  /** Let the isolated page decide synchronously whether a clean click can Glance. */
  #sendGlanceConfiguration(tab: ManagedTab): void {
    if (tab.info.kind !== "human" || tab.view.webContents.isDestroyed()) return;
    tab.view.webContents.send(IPC.glanceConfiguration, {
      automatic:
        this.#tabs.get(tab.info.id) === tab && tab.info.anchorId !== null,
    });
  }

  #recordPolicy(
    tab: ManagedTab,
    capability: BrowserPermission | GuardedBrowserAction | "passkey",
    decision: "allow" | "block" | "ask",
    source: BrowserPolicyEvent["source"],
    reason: string,
    origin = browserOrigin(tab.info.url),
  ): void {
    this.#policyEvents.unshift({
      id: randomUUID(),
      tabId: tab.info.id,
      origin,
      capability,
      decision,
      source,
      reason,
      occurredAt: Date.now(),
    });
    this.#policyEvents.splice(200);
    this.#emitBrowserControls();
  }

  /**
   * A page pointed the tab at a link only another app can open. Ask (or
   * consult what was already answered), then hand the link to the system.
   */
  #offerExternalApp(tab: ManagedTab, url: string): void {
    this.#requestExternalApp(tab, url, (allowed) => {
      if (!allowed) return;
      void shell.openExternal(url).catch(() => {
        this.#notice("That app could not be opened", "warning");
      });
    });
  }

  /**
   * Decide whether `url` may leave the browser for another app, calling
   * `settle` exactly once. Only a person's own tab may ask; a task tab never
   * reaches another app, nor does a page out of their sight (a hidden tab, a
   * Glance down with its tab). A scheme nothing on this computer answers is
   * dropped without a prompt — there would be nothing to open.
   */
  #requestExternalApp(
    tab: ManagedTab | undefined,
    url: string | undefined,
    settle: (allowed: boolean) => void,
  ): void {
    const scheme = url === undefined ? null : externalAppScheme(url);
    if (
      tab === undefined ||
      url === undefined ||
      scheme === null ||
      tab.info.kind !== "human" ||
      tab.info.hiddenFor !== undefined ||
      this.#isGlanceDown(tab)
    ) {
      settle(false);
      return;
    }
    const appName = externalAppName(url);
    if (appName === null) {
      settle(false);
      return;
    }
    const verdict = this.#policy.externalApp(tab.info.url, scheme);
    if (verdict.decision !== "ask") {
      this.#recordPolicy(
        tab,
        "external-app",
        verdict.decision,
        verdict.source,
        verdict.reason,
      );
      settle(verdict.decision === "allow");
      return;
    }
    // One question per tab: a page that asks again (its "Launch" button,
    // after the automatic attempt) replaces its earlier request rather than
    // stacking prompts, and the fresh id raises the prompt again.
    for (const [id, held] of this.#pendingPermissions) {
      if (held.tabId !== tab.info.id || held.externalApp === undefined) continue;
      clearTimeout(held.timer);
      held.callback(false);
      this.#pendingPermissions.delete(id);
    }
    const requestedAt = Date.now();
    const id = `${randomUUID()}:${requestedAt}`;
    const timer = setTimeout(() => this.#resolvePermission(id, "block"), 60_000);
    timer.unref();
    this.#pendingPermissions.set(id, {
      tabId: tab.info.id,
      permission: "external-app",
      permissions: ["external-app"],
      callback: settle,
      timer,
      externalApp: { scheme, appName, pageUrl: tab.info.url },
    });
    this.#recordPolicy(
      tab,
      "external-app",
      "ask",
      verdict.source,
      `asked to open ${appName} (${scheme} link)`,
    );
  }

  #resolvePermission(
    requestId: string,
    decision: "allow-once" | "allow" | "block",
  ): void {
    const held = this.#pendingPermissions.get(requestId);
    if (held === undefined) return;
    this.#pendingPermissions.delete(requestId);
    clearTimeout(held.timer);
    const tab = this.#permissionTab(held.tabId);
    if (held.externalApp !== undefined) {
      // Remembered per scheme, and only a yes: a "no" to one meeting link is
      // not a standing order, and a silent dead button would be the result.
      if (decision === "allow")
        this.#policy.allowExternalApp(
          held.externalApp.pageUrl,
          held.externalApp.scheme,
        );
    } else if (tab !== undefined && decision !== "allow-once") {
      for (const permission of held.permissions) {
        this.#policy.setPermission(
          tab.info.url,
          permission,
          decision as PermissionDecision,
        );
      }
    }
    const allowed = decision === "allow" || decision === "allow-once";
    if (allowed && tab !== undefined && held.externalApp === undefined)
      this.#grantCapture(tab, held.permissions);
    held.callback(allowed);
    if (tab !== undefined) {
      this.#recordPolicy(
        tab,
        held.permission,
        allowed ? "allow" : "block",
        decision === "allow-once" || held.externalApp !== undefined
          ? "user"
          : this.#policy.permission(tab.info.url, held.permission).source,
        held.externalApp !== undefined
          ? externalAppReason(held.externalApp, decision)
          : decision === "allow-once"
            ? "allowed for this request only"
            : "person answered the site request",
      );
    } else {
      this.#emitBrowserControls();
    }
  }

  /**
   * The page's address to the clipboard, bare or as `[title](url)`. A reader
   * view copies the article it is showing, not its own pistachio:// address.
   * It leaves the page the way a copy does, so the copy verdict applies.
   *
   * A copy has no visible result, and the key that asks for it (⌘⇧C) may be
   * pressed with the page, the shell or the menu holding the keyboard — every
   * path ends here, so this is where the chrome is told what happened.
   */
  #copyPageUrl(tab: ManagedTab, format: "plain" | "markdown"): void {
    const reader = this.#readerEntryForUrl(tab.info.url);
    const url = reader?.article.url ?? tab.info.url;
    const title = reader?.article.title ?? tab.info.title;
    if (url === "") return;
    const verdict = this.#actionVerdict(tab, "copy");
    this.#recordPolicy(
      tab,
      "copy",
      verdict.decision,
      verdict.source,
      verdict.reason,
    );
    if (verdict.decision === "block") {
      this.#notice("Copying is blocked on this site", "warning");
      return;
    }
    clipboard.writeText(
      format === "markdown" ? pageLinkMarkdown(title, url) : url,
    );
    this.#notice(copyUrlNotice(format), "success");
  }

  /** A brief word in the shell's notice stack (@pistachio/shell-contracts/notice). */
  #notice(message: string, tone: NoticeTone): void {
    if (this.#window.isDestroyed()) return;
    this.#window.webContents.send(IPC.shellCommand, {
      type: "notice",
      message,
      tone,
    } satisfies ShellCommand);
  }

  /** The page a held request belongs to: a tab, or the Glance over one. */
  #permissionTab(tabId: string): ManagedTab | undefined {
    return (
      this.#tabs.get(tabId) ??
      (this.#glance?.tab.info.id === tabId ? this.#glance.tab : undefined)
    );
  }

  #cancelPermissionsForTab(tabId: string): void {
    for (const [id, held] of this.#pendingPermissions) {
      if (held.tabId !== tabId) continue;
      clearTimeout(held.timer);
      held.callback(false);
      this.#pendingPermissions.delete(id);
    }
    this.#emitBrowserControls();
  }

  #resolvePasskey(
    requestId: string,
    accountId: string | null,
    reason?: string,
  ): void {
    const held = this.#pendingPasskeys.get(requestId);
    if (held === undefined) return;
    this.#pendingPasskeys.delete(requestId);
    clearTimeout(held.timer);
    const credentialId =
      accountId === null || !held.isCurrent()
        ? undefined
        : held.credentialIds.get(accountId);
    held.cleanup();
    held.callback(credentialId ?? null);
    const tab = this.#tabs.get(held.tabId);
    if (tab !== undefined) {
      this.#recordPolicy(
        tab,
        "passkey",
        credentialId === undefined ? "block" : "allow",
        "user",
        reason ??
          (credentialId === undefined
            ? "person cancelled passkey selection"
            : "person selected a passkey account"),
        held.origin,
      );
    } else {
      this.#emitBrowserControls();
    }
  }

  #cancelPasskeysForTab(tabId: string): void {
    for (const [id, held] of this.#pendingPasskeys) {
      if (held.tabId !== tabId) continue;
      clearTimeout(held.timer);
      this.#pendingPasskeys.delete(id);
      held.cleanup();
      held.callback(null);
    }
    this.#emitBrowserControls();
  }

  #trackDownload(
    tab: ManagedTab,
    item: DownloadItem,
    event: Electron.Event,
  ): void {
    const verdict = this.#actionVerdict(tab, "download");
    const id = randomUUID();
    const download: BrowserDownload = {
      id,
      tabId: tab.info.id,
      origin: browserOrigin(tab.info.url),
      url: item.getURL(),
      fileName: item.getFilename(),
      receivedBytes: item.getReceivedBytes(),
      totalBytes: item.getTotalBytes(),
      state: verdict.decision === "block" ? "blocked" : "progress",
      createdAt: Date.now(),
      finishedAt: verdict.decision === "block" ? Date.now() : null,
      reason: verdict.reason,
      source: verdict.source,
    };
    this.#downloads.set(id, download);
    this.#recordPolicy(
      tab,
      "download",
      verdict.decision,
      verdict.source,
      verdict.reason,
    );
    if (verdict.decision === "block") {
      event.preventDefault();
      this.#emitBrowserControls();
      this.#emitDownloads();
      return;
    }
    this.#downloadItems.set(id, item);
    item.on("updated", (_updatedEvent, state) => {
      download.receivedBytes = item.getReceivedBytes();
      download.totalBytes = item.getTotalBytes();
      download.state = state === "interrupted" ? "interrupted" : "progress";
      this.#emitBrowserControls();
      this.#emitDownloads();
    });
    item.once("done", (_doneEvent, state) => {
      download.receivedBytes = item.getReceivedBytes();
      download.totalBytes = item.getTotalBytes();
      download.state = state;
      download.finishedAt = Date.now();
      this.#emitBrowserControls();
      this.#emitDownloads();
    });
    this.#emitBrowserControls();
    this.#emitDownloads();
  }

  #handleTabShortcut(
    tab: ManagedTab,
    event: Electron.Event,
    input: Electron.Input,
  ): void {
    // A live share guest's key (sendLiveInput) is the page's alone: none of the app's bindings, the switcher's or the desk's.
    if (this.#liveInput) return;
    if (this.#onTabSwitcherInput(event, input, tab.view.webContents)) return;
    if (input.type !== "keyDown") return;
    if (
      input.key === "Escape" &&
      this.#fullscreenTabId === tab.info.id &&
      this.#window.isFullScreen() &&
      !this.#windowFullScreenSettled
    ) {
      // Escape while the window is still animating into fullscreen would
      // strand the page (see #windowFullScreenSettled): hold the exit until
      // the transition ends, then leave as the user asked.
      event.preventDefault();
      this.#fullscreenExitPending = true;
      return;
    }
    const platform: ShortcutPlatform =
      process.platform === "darwin" ? "darwin" : "other";
    // (Only what the desktop offers holds a key here: an action of the web's alone — ⌘\ Toggle split view — lets its
    // key reach the page, rather than be taken from it for a shell that drops it. 2026-10-09.)
    const action = shortcutActionForEvent(
      this.#settings().shortcuts,
      input,
      platform,
      "native",
    );
    if (action === null) {
      // Not a binding of ours: the edit keys reach the page, gated by the
      // data policy. A configured binding comes first so that ⌘⇧C can be
      // "copy the URL" rather than a shifted copy; the bare edit keys can
      // never be bound (reservedShortcutReason), so they always land here.
      const command =
        process.platform === "darwin" ? input.meta : input.control;
      const key = input.key.toLowerCase();
      if (command && !input.alt && (key === "c" || key === "x" || key === "v")) {
        const edit = key === "v" ? "paste" : "copy";
        const verdict = this.#actionVerdict(tab, edit);
        if (verdict.decision === "block") {
          event.preventDefault();
          this.#recordPolicy(
            tab,
            edit,
            "block",
            verdict.source,
            verdict.reason,
          );
        } else if (key === "c" && !input.shift) {
          this.#copyKeystroke = { tabId: tab.info.id, at: Date.now() };
        }
      }
      return;
    }
    event.preventDefault();
    // The keystroke came from this page, so this page holds the keyboard —
    // and these bindings move the typing that follows into the shell's own
    // document (the address bar; the new tab's home page or address bar).
    // Hand it over now rather than at the next layout pass: letters typed
    // in the meantime would land in the page, not in the field they were
    // meant for.
    // ⌘I is the Bar's (docs/desk-agent.md §1): its field is the shell's too — always, since the desk is the browser
    // (2026-10-09; until then only while a desk was up).
    // A new space's name field (⌘N) is the shell's too, and a new terminal (⌘J, docs/terminal.md).
    // ⌘⇧E puts the keyboard on the Ledge, the shell's (docs/extensions.md §2).
    if (action === "editAddress" || action === "newTabAddress" || action === "newSpaceAddress" || action === "newTab" || action === "newSpace" || action === "newTerminal" || action === "toggleConsole" || action === "focusLedge") this.#hooks.focusShell?.();
    switch (action) {
      case "back":
        void this.goBack(tab.info.id);
        return;
      case "forward":
        void this.goForward(tab.info.id);
        return;
      case "reload":
        void this.reload(tab.info.id);
        return;
      case "editAddress":
        this.#window.webContents.send(IPC.shellCommand, {
          type: "openUrlBar",
          tabId: tab.info.id,
        });
        return;
      case "find":
        this.openFind();
        return;
      case "smartFind":
        this.openFind("smart");
        return;
      case "print":
        void this.browserControl({ type: "print" });
        return;
      case "zoomIn":
        void this.browserControl({ type: "zoomIn" });
        return;
      case "zoomOut":
        void this.browserControl({ type: "zoomOut" });
        return;
      case "zoomReset":
        void this.browserControl({ type: "zoomReset" });
        return;
      case "copyUrl":
        void this.browserControl({ type: "copyUrl", format: "plain" });
        return;
      case "copyUrlMarkdown":
        void this.browserControl({ type: "copyUrl", format: "markdown" });
        return;
      default:
        this.#window.webContents.send(IPC.shellCommand, {
          type: "runShortcut",
          id: action,
          tabId: tab.info.id,
        });
    }
  }

  #emitBrowserControls(): void {
    this.#onBrowserControlsChange(this.browserControls());
  }

  #emitFind(): void {
    this.#onFindChange(this.findState());
  }

  /**
   * A navigation failed before any document arrived: Chromium committed an
   * empty error page at the failed address. Write Pistachio's own into it —
   * what went wrong, Retry (a reload, which retries the address), Back. The
   * tab keeps the failed URL and its history, and a later load replaces the
   * document like any other.
   */
  #showNavigationError(
    tab: ManagedTab,
    failure: { url: string; code: number; description: string },
  ): void {
    const contents = tab.view.webContents;
    if (contents.isDestroyed()) return;
    void contents
      .executeJavaScript(
        navigationErrorScript({
          ...failure,
          canGoBack: contents.navigationHistory.canGoBack(),
        }),
        true,
      )
      .catch(() => {
        // The error document was already replaced (a redirect, a retry).
      });
  }

  /**
   * Open a Glance explicitly, or automatically from a pinned/favorited tab.
   * Its source box is the page's own (CSS px, what its preload measures), or
   * — from the page's context menu, Electron's own point — the view's.
   */
  async openGlance(
    senderId: number,
    request: GlanceOpenRequest,
    sourceIn: "page" | "view" = "page",
  ): Promise<void> {
    if (this.#glance !== null || !isAllowedNavigation(request.url)) return;
    // (Never an extension's page: a Glance takes its owner's partition.)
    const owner = [...this.#tabs.values()].find(
      (candidate) =>
        candidate.info.kind === "human" &&
        candidate.extensionId === null &&
        viewContentsId(candidate.view) === senderId,
    );
    if (
      owner === undefined ||
      !this.#layout.views.some(({ tabId }) => tabId === owner.info.id) ||
      (request.automatic && owner.info.anchorId === null)
    )
      return;

    const ownerBounds = owner.view.getBounds();
    // A box of the page's own: a page drawn at a zoom in its view (#drawnScale) shows it that much smaller.
    const scale = sourceIn === "page" ? this.#drawnScale(owner) : 1;
    const drawn = { x: request.source.x * scale, y: request.source.y * scale, width: request.source.width * scale, height: request.source.height * scale };
    const localSource = clampSourceBounds(drawn, ownerBounds);
    const source = {
      x: ownerBounds.x + localSource.x,
      y: ownerBounds.y + localSource.y,
      width: localSource.width,
      height: localSource.height,
    };
    const backgroundStills = await this.#captureVisibleStills("jpeg");
    // The owner may have closed or another gesture may have won while the
    // compositor captures were in flight.
    if (this.#glance !== null || this.#tabs.get(owner.info.id) !== owner)
      return;
    this.#spawnGlance(owner, request.url, source, backgroundStills);
  }

  /**
   * Preview a link the shell rendered itself (the agent console) above the
   * page the person is looking at. The owner must be a human tab: agent tabs
   * live in a per-run partition, so a preview there would lack the person's
   * sessions. Returns false when no human tab is on screen to own it.
   */
  async openGlanceFromShell(request: ShellGlanceOpenRequest): Promise<boolean> {
    if (!isAllowedNavigation(request.url)) return false;
    const onScreen = (tab: ManagedTab): boolean =>
      tab.info.kind === "human" &&
      tab.extensionId === null &&
      this.#layout.views.some(({ tabId }) => tabId === tab.info.id);
    const active =
      this.#activeTabId === null ? undefined : this.#tabs.get(this.#activeTabId);
    const owner =
      active !== undefined && onScreen(active)
        ? active
        : [...this.#tabs.values()].find(onScreen);
    if (owner === undefined) return false;

    // A second console link replaces the preview already open rather than
    // being swallowed by it.
    this.#discardGlance();
    const source = this.#clampWindowBounds(request.source);
    const backgroundStills = await this.#captureVisibleStills("jpeg");
    if (this.#glance !== null || this.#tabs.get(owner.info.id) !== owner)
      return false;
    this.#spawnGlance(owner, request.url, source, backgroundStills);
    return true;
  }

  #spawnGlance(
    owner: ManagedTab,
    url: string,
    source: ContentBounds,
    backgroundStills: PaneStill[],
  ): void {
    // A tab has one Glance: a new one takes the place of one it had down (a console link previewed over it).
    const replaced = this.#hiddenGlances.get(owner.info.id);
    if (replaced !== undefined) {
      this.#hiddenGlances.delete(owner.info.id);
      this.#closeGlancePage(replaced);
    }
    const view = new WebContentsView({
      webPreferences: {
        partition: owner.partition,
        ...(this.#tabPreload === "" ? {} : { preload: this.#tabPreload, nodeIntegrationInSubFrames: true, additionalArguments: tabPreloadArguments() }),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true,
        disableBlinkFeatures: "WebAuth",
      },
    });
    const appearance = this.#settings().appearance;
    const dark =
      appearance.scheme === "dark" ||
      (appearance.scheme === "system" && nativeTheme.shouldUseDarkColors);
    view.setBackgroundColor(dark ? "#202225" : "#f8f8f3");
    view.setBorderRadius(appearance.radius);
    view.setVisible(false);
    this.#window.contentView.addChildView(view);
    this.#onViewAdded();

    const info: BrowserTabInfo = {
      // A Glance is already outside #tabs, so it is never listed either way.
      unlisted: false,
      id: randomUUID(),
      spaceId: owner.info.spaceId,
      title: "Loading preview…",
      url: normalizeNavigation(url, this.#settings().search.webProvider),
      faviconUrl: null,
      loading: true,
      canGoBack: false,
      canGoForward: false,
      kind: "human",
      runId: null,
      anchorId: null,
      lifecycle: "live",
      lastActiveAt: Date.now(),
    };
    const tab: ManagedTab = {
      info,
      view,
      enforcer: null,
      history: null,
      partition: owner.partition,
      pendingLoad: null,
      shellTitle: null,
      offscreenViewport: false,
      files: false,
      extensionId: null,
    };
    const glance: ManagedGlance = {
      tab,
      ownerTabId: owner.info.id,
      source,
      backgroundStills,
      bounds: null,
      ownerRecessed: false,
      preparedForClose: false,
      dismissed: false,
      promotionStaged: false,
      returns: 0,
      keyboard: false,
      shows: false,
      refreshing: null,
    };
    this.#glance = glance;
    const refresh = this.#wireManagedTab(tab);
    view.webContents.once("did-navigate", () => {
      glance.shows = true;
    });
    view.webContents.on("did-stop-loading", () => this.#watchPagelessGlance(tab));
    this.#applyLayout();
    this.#emitGlance();
    void view.webContents
      .loadURL(info.url)
      .then(refresh)
      .catch(() => refresh());
  }

  /** True when Escape came from the preview or its owner page. */
  acceptsGlanceDismiss(senderId: number): boolean {
    const glance = this.#glance;
    // (Not yet published, back with its tab: there is no card to close.)
    if (glance === null || glance.refreshing !== null) return false;
    if (viewContentsId(glance.tab.view) === senderId) return true;
    const owner = this.#tabs.get(glance.ownerTabId);
    return owner !== undefined && viewContentsId(owner.view) === senderId;
  }

  /**
   * The shell has the owner's still painted under the live owner: hiding the
   * owner now swaps two identical pictures. Hiding it any earlier — as the
   * spawn used to — left a blank pane while the still was still decoding.
   */
  recedeGlanceOwner(): void {
    const glance = this.#glance;
    // (A card that was up before its tab was left may still be heard from: nothing is staged until it is published.)
    if (glance === null || glance.ownerRecessed || glance.refreshing !== null) return;
    glance.ownerRecessed = true;
    this.#applyLayout();
  }

  /** Position the live native preview after the shell's opening flight lands (or, back with its tab, as it is put up). */
  setGlanceBounds(bounds: ContentBounds | null): void {
    const glance = this.#glance;
    if (glance === null) return;
    if (bounds === null) {
      glance.bounds = null;
      glance.tab.view.setVisible(false);
      return;
    }
    if (glance.preparedForClose || glance.refreshing !== null) return;
    glance.bounds = this.#clampWindowBounds(bounds);
    glance.tab.view.setBounds(glance.bounds);
    glance.tab.view.setVisible(!this.#overlayActive);
    // Back with its tab, the keyboard it had as it went down (#showGlance), or the one the tab switcher hands the page
    // in front (#settlePageFocus), now that it is on screen to take it.
    this.#settleKeyboardBack();
    this.#settlePageFocus();
  }

  /**
   * Freeze the live page's last frame for a close handoff. The view stays up
   * until the shell has painted the capture underneath, so the native-to-DOM
   * swap changes nothing. From here ordinary placement stops.
   */
  async prepareGlanceClose(): Promise<string | null> {
    const glance = this.#glance;
    if (glance === null || glance.preparedForClose) return null;
    // Closing from now, before the capture yields: its tab left while the frame is taken closes it, never keeps it.
    glance.dismissed = true;
    let dataUrl: string | null = null;
    // (A page that closed itself — window.close() — leaves its view with none.)
    const contents = glance.tab.view.webContents as WebContents | undefined;
    // Only a page with a document has a frame to take: of one without — still waiting on its server, or its address no
    // page at all — capturePage never answers, and the shell, which waits here before it closes the card, never closed
    // it: no Escape, click or ✕ after the first did anything (until 2026-12-22). Nor is any other frame waited on for
    // long (a page that has stopped painting): the card then settles away empty. (pictureOf, as for every picture.)
    if (glance.tab.view.getVisible()) {
      // (None either when the opening animation is dismissed before the first frame.)
      const image = await pictureOf(contents);
      if (image !== null) dataUrl = encodeStill(image, "jpeg");
    }
    if (this.#glance !== glance) return null;
    glance.preparedForClose = true;
    return dataUrl;
  }

  /** Keep the same native preview live while the shell advances its bounds. */
  stageGlancePromotion(bounds: ContentBounds): void {
    const glance = this.#glance;
    if (glance === null || glance.preparedForClose || glance.refreshing !== null) return;
    glance.promotionStaged = true;
    glance.bounds = this.#clampWindowBounds(bounds);
    glance.tab.view.setBounds(glance.bounds);
    glance.tab.view.setVisible(!this.#overlayActive);
  }

  closeGlance(): void {
    this.#discardGlance();
  }

  /**
   * Promote the exact live preview WebContentsView to a normal selected tab: taken in on the desk filling it, or as a
   * tile beside the page that opened it (ShellApi.promoteGlance's `how`).
   */
  promoteGlance(how: "fill" | "tile" = "fill"): void {
    const glance = this.#glance;
    if (glance === null) return;
    const { tab } = glance;
    const revealStagedView =
      glance.promotionStaged &&
      glance.bounds !== null &&
      !this.#overlayActive;
    if (!revealStagedView) tab.view.setVisible(false);
    this.#glance = null;
    this.#insertTabAfter(glance.ownerTabId, tab);
    // Into its page's space, as a page it opens beside itself is (#setBeside) — on the desk, a window of the space in
    // front (docs/spaces.md §1) — before it is shown, so the desk never passes to a loose space of its own. Beside a Home
    // tab, only as a tile: filling the desk it is a Home tab of its own (docs/double-sidebar.md §1).
    this.#setBeside(tab.info.id, glance.ownerTabId, how === "tile");
    this.#activateTab(tab.info.id);
    // Keep the live view visible across the metadata transition; the shell's
    // now-transparent Glance chrome unmounts underneath the same page.
    if (revealStagedView) {
      this.#thawIfFrozen(tab.view);
      tab.view.setVisible(true);
    }
    this.#emitGlance();
    this.#onChange();
  }

  /**
   * Promote the live preview and pair it with the page that opened it, side
   * by side — the web's (its host's own). On the desktop a Glance is taken
   * onto the desk as a window or a tile, through promoteGlance; this answers
   * an older shell's ask with nothing (2026-10-09).
   */
  splitGlance(): void {}

  #insertTabAfter(ownerTabId: string, tab: ManagedTab): void {
    this.#tabs.set(tab.info.id, tab);
    const ownerIndex = this.#tabOrder.indexOf(ownerTabId);
    this.#tabOrder.splice(
      ownerIndex < 0 ? this.#tabOrder.length : ownerIndex + 1,
      0,
      tab.info.id,
    );
  }

  #discardGlance(): void {
    const glance = this.#glance;
    if (glance === null) return;
    this.#glance = null;
    this.#closeGlancePage(glance);
    this.#applyLayout();
    this.#emitGlance();
  }

  /** Close a Glance's page for good: its view out of the window, and whatever the preview was waiting to be told with it. */
  #closeGlancePage(glance: ManagedGlance): void {
    this.#stopRefreshing(glance);
    this.#cancelPermissionsForTab(glance.tab.info.id);
    glance.tab.view.setVisible(false);
    this.#window.contentView.removeChildView(glance.tab.view);
    // (A page that closed itself — window.close() — leaves its view with none.)
    const contents = glance.tab.view.webContents as WebContents | undefined;
    if (contents !== undefined && !contents.isDestroyed()) contents.close();
  }

  /** The Glance a page is, up or down with its tab: null for a tab's page (a Glance taken in is one). */
  #glanceOf(tab: ManagedTab): ManagedGlance | null {
    if (this.#glance?.tab === tab) return this.#glance;
    for (const glance of this.#hiddenGlances.values()) if (glance.tab === tab) return glance;
    return null;
  }

  /** Close one Glance, up or down with its tab. */
  #dropGlance(glance: ManagedGlance): void {
    if (this.#glance === glance) {
      this.#discardGlance();
      return;
    }
    if (this.#hiddenGlances.get(glance.ownerTabId) !== glance) return;
    this.#hiddenGlances.delete(glance.ownerTabId);
    this.#closeGlancePage(glance);
  }

  /**
   * The Glance a page is, if it has nothing to show: no page of its load's,
   * no words for a failed one. Null too for one being taken in
   * (promotionStaged): the desk has already made room for its window, and it
   * is a tab from here, as one opened on a file is.
   */
  #pagelessGlance(tab: ManagedTab): ManagedGlance | null {
    const glance = this.#glanceOf(tab);
    const contents = tab.view.webContents as WebContents | undefined;
    if (glance === null || glance.shows || glance.promotionStaged) return null;
    return contents === undefined || contents.isDestroyed() ? null : glance;
  }

  /**
   * A Glance's load has ended. One that left it nothing to show — its
   * address was a file (will-download closes it then, #closeGlanceForFile),
   * was answered with nothing (a 204), or went to another app — has nothing
   * to preview and never will: after a moment's wait to hear of a download,
   * it closes, rather than stand as an empty card. One with a page, or
   * loading again by then (an HTTPS upgrade gone back to HTTP), stays. So
   * does one with a question still open (may its link open another app?):
   * closing it would answer no for the person, so it is looked at again
   * each moment until they have answered.
   */
  #watchPagelessGlance(tab: ManagedTab): void {
    const idle = (): ManagedGlance | null => {
      const glance = this.#pagelessGlance(tab);
      return glance === null || glance.tab.view.webContents.isLoading() ? null : glance;
    };
    if (idle() === null) return;
    const timer = setTimeout(() => {
      const glance = idle();
      if (glance === null) return;
      for (const held of this.#pendingPermissions.values()) {
        if (held.tabId !== tab.info.id) continue;
        this.#watchPagelessGlance(tab);
        return;
      }
      this.#dropGlance(glance);
    }, GLANCE_NO_PAGE_WAIT_MS);
    timer.unref?.();
  }

  /**
   * The address a Glance was opened on turned out to be a file: there is
   * nothing to preview, so the card goes at once — as the tab a browser
   * opens for a file closes itself — and the download goes on, in the list
   * as any is. (Until 2026-12-22 the card stayed, empty: a file opened from
   * a kept tab, Slack's, left one up that could not be closed.) Its page is
   * closed only once the file has somewhere to go, or the download is over:
   * where to save it is asked on the window of the page that began it, which
   * a page closed before then is not on. A Glance with a page, one of whose
   * links began the download, stays up.
   */
  #closeGlanceForFile(tab: ManagedTab, item: DownloadItem, blocked: boolean): void {
    const glance = this.#pagelessGlance(tab);
    if (glance === null) return;
    const contents = tab.view.webContents;
    if (this.#glance === glance) {
      this.#glance = null;
      this.#stopRefreshing(glance);
      glance.tab.view.setVisible(false);
      this.#applyLayout();
      this.#emitGlance();
    } else {
      this.#hiddenGlances.delete(glance.ownerTabId);
    }
    let closed = false;
    const close = (): void => {
      if (closed) return;
      closed = true;
      item.removeListener("updated", settled);
      item.removeListener("done", close);
      // (The window may have gone meanwhile, the app quitting with the download under way: only the page is left to close.)
      if (!this.#shutDown) this.#closeGlancePage(glance);
      else if (!contents.isDestroyed()) contents.close();
    };
    const settled = (): void => {
      if (item.getSavePath() !== "") close();
    };
    // A download the policy refused is cancelled as this returns, and is heard from no more. (Not from inside the
    // event: the load that became it is still being let go of.)
    if (blocked) {
      setImmediate(close);
      return;
    }
    item.on("updated", settled);
    item.once("done", close);
  }

  /**
   * The Glance up over the tab in use, unless it is on its way out: the page
   * in front of that tab, which the keyboard handed to the tab goes to.
   */
  #glanceInFront(): ManagedGlance | null {
    const glance = this.#glance;
    return glance !== null && glance.ownerTabId === this.#activeTabId && !glance.dismissed ? glance : null;
  }

  /**
   * Whether a page is a Glance down with its tab (#hiddenGlances): a page of
   * the person's, found by the session's handlers as any is (its uploads and
   * downloads judged by its site), but out of their sight — nothing it asks
   * for is put to them over another tab, and nothing opens from it.
   */
  #isGlanceDown(tab: ManagedTab | undefined): boolean {
    if (tab === undefined) return false;
    for (const glance of this.#hiddenGlances.values()) if (glance.tab === tab) return true;
    return false;
  }

  /** A tab going — closed, dropped, moved to another Profile — takes its Glance with it, up or down: its page is closed. */
  #dropGlanceOf(tabId: string): void {
    if (this.#glance?.ownerTabId === tabId) this.#discardGlance();
    const hidden = this.#hiddenGlances.get(tabId);
    if (hidden === undefined) return;
    this.#hiddenGlances.delete(tabId);
    this.#closeGlancePage(hidden);
  }

  /**
   * A Glance is the tab's it was opened from (./glance-scope): up while that
   * tab is the one in use, down while another is — its page kept as it was,
   * hidden, not closed — and back, as it was, when that tab is in use again.
   * On a desk that is its window's page being the one in use: another window
   * chosen, or another space, takes it down; its window in use again, as its
   * space comes back, brings it back. Run as the tab in use changes
   * (#activateTab, #deactivate); and, `bringBack` false, by the paths that
   * leave a tab before the next has woken (selectTab, a space or a Profile
   * chosen), so a Glance goes down with its page at once.
   */
  #settleGlances(inUse: string | null = this.#activeTabId, bringBack = true): void {
    const { hide, close, show } = glanceMoves(this.#glance, bringBack ? this.#hiddenGlances : NO_GLANCES, inUse);
    if (close !== null) this.#discardGlance();
    if (hide !== null) this.#hideGlance(hide);
    if (show !== null) this.#showGlance(show);
  }

  /** Take the Glance up down with its tab, no longer in use: its view hidden, its page kept as it was, to come back. */
  #hideGlance(glance: ManagedGlance): void {
    this.#glance = null;
    this.#stopRefreshing(glance);
    // Back, it is put up and staged afresh (its owner recedes under the shell's still again); a promotion it was flying
    // into goes with the shell's card, and it comes back a Glance.
    glance.bounds = null;
    glance.ownerRecessed = false;
    glance.promotionStaged = false;
    const contents = glance.tab.view.webContents as WebContents | undefined;
    const live = contents !== undefined && !contents.isDestroyed();
    // (Or had it when the tab switcher borrowed it for the gesture taking it down: noteKeyboardBorrowed.)
    glance.keyboard = live && (glance.keyboard || contents.isFocused());
    glance.tab.view.setVisible(false);
    // Nothing the person cannot see plays to them, as for a hidden tab; nor does a page out of sight keep the keyboard.
    if (live) contents.setAudioMuted(true);
    if (glance.keyboard) this.#hooks.focusShell?.();
    const before = this.#hiddenGlances.get(glance.ownerTabId);
    if (before !== undefined && before !== glance) this.#closeGlancePage(before);
    this.#hiddenGlances.set(glance.ownerTabId, glance);
    this.#applyLayout();
    this.#emitGlance();
  }

  /**
   * Bring a tab's Glance back as the tab is in use again: the same page, as
   * it was, which the shell stages and puts up where it was — and, if it had
   * the keyboard as it went down, the keyboard once it is on screen.
   */
  #showGlance(glance: ManagedGlance): void {
    this.#hiddenGlances.delete(glance.ownerTabId);
    const contents = glance.tab.view.webContents as WebContents | undefined;
    // (Its page closed itself while it was down: there is nothing to bring back.)
    if (contents === undefined || contents.isDestroyed()) {
      this.#closeGlancePage(glance);
      return;
    }
    this.#glance = glance;
    glance.returns += 1;
    contents.setAudioMuted(false);
    // Its page died while it was down (nothing brings a Glance's back, as a tab's is): it comes back at its address.
    if (contents.isCrashed()) contents.reload();
    // Over every page again (one made or raised while it was down went above it), and the chrome's views over it.
    this.#window.contentView.addChildView(glance.tab.view);
    this.#onViewAdded();
    if (glance.keyboard) this.#keyboardBack = { contents, until: Date.now() + PAGE_FOCUS_WAIT_MS };
    glance.keyboard = false;
    // The pages under it may have changed while it was down (its owner's, another window's on its desk): it is put up
    // over pictures of them taken afresh, as when it opened, never the ones it opened over (#settleBackdrop).
    const timer = setTimeout(() => this.#settleBackdrop(true), GLANCE_BACKDROP_WAIT_MS);
    timer.unref?.();
    glance.refreshing = { taking: false, timer };
    this.#settleBackdrop();
  }

  /**
   * Take a returning Glance's backdrop afresh — the pages on screen, as
   * openGlance takes them — once its tab's page is up to be taken (the
   * shell lays the tab out a round trip after it comes into use), or,
   * `force`d, whatever is up after GLANCE_BACKDROP_WAIT_MS; then publish it,
   * for the shell to stage over those pictures. Run from #applyLayout.
   */
  #settleBackdrop(force = false): void {
    const glance = this.#glance;
    const refreshing = glance?.refreshing ?? null;
    if (glance === null || refreshing === null || refreshing.taking) return;
    if (!force) {
      const owner = this.#tabs.get(glance.ownerTabId);
      if (owner === undefined || !owner.view.getVisible()) return;
    }
    refreshing.taking = true;
    const publish = (fresh: PaneStill[]): void => {
      if (this.#glance !== glance || glance.refreshing !== refreshing) return;
      this.#stopRefreshing(glance);
      glance.backgroundStills = freshenStills(glance.backgroundStills, fresh);
      this.#emitGlance();
    };
    this.#captureVisibleStills("jpeg").then(publish, () => publish([]));
  }

  #stopRefreshing(glance: ManagedGlance): void {
    if (glance.refreshing === null) return;
    clearTimeout(glance.refreshing.timer);
    glance.refreshing = null;
  }

  #clampWindowBounds(bounds: ContentBounds): ContentBounds {
    const content = this.#window.getContentBounds();
    const x = Math.max(
      0,
      Math.min(Math.round(bounds.x), Math.max(0, content.width - 1)),
    );
    const y = Math.max(
      0,
      Math.min(Math.round(bounds.y), Math.max(0, content.height - 1)),
    );
    return {
      x,
      y,
      width: Math.max(1, Math.min(Math.round(bounds.width), content.width - x)),
      height: Math.max(
        1,
        Math.min(Math.round(bounds.height), content.height - y),
      ),
    };
  }

  /**
   * Close a tab. A page with unsaved changes gets to ask the person to stay
   * (its beforeunload handler); `force` skips that for programmatic closes
   * — a fork's rollback, a dismissed media card — where nobody is there to
   * answer and the tab must go. A close already under way for the tab is
   * returned rather than started over.
   */
  closeTab(tabId: string, options: { force?: boolean } = {}): Promise<void> {
    const pending = this.#closing.get(tabId);
    if (pending !== undefined) return pending;
    const run = this.#closeTabNow(tabId, options.force ?? false).finally(() => {
      if (this.#closing.get(tabId) === run) this.#closing.delete(tabId);
    });
    this.#closing.set(tabId, run);
    return run;
  }

  async #closeTabNow(tabId: string, force: boolean): Promise<void> {
    const tab = this.#tabs.get(tabId);
    const dormant = this.#dormantTabs.get(tabId);
    const info = tab?.info ?? dormant?.info;
    if (info === undefined) return;
    // What the tab can come back as (restoreClosedTab), read while its page
    // is still here: the stack, and the state Chromium last committed for
    // the page — an accidental ⌘W should not cost a half-written form.
    const history =
      tab !== undefined
        ? (captureTabHistory(tab.view.webContents, true) ?? tab.history)
        : (dormant?.history ?? null);
    // The page has its say first: one with unsaved changes asks to stay,
    // the way it would in any browser, and the close stops there. When it
    // goes, the tab leaves the window's state in the same tick its page is
    // destroyed — nothing gets to see a listed tab with no page behind it.
    const closing: { detached: DetachedTab | null } = { detached: null };
    const detach = (): void => {
      closing.detached = this.#detachTab(tabId, tab, history);
    };
    if (!force && tab !== undefined && info.kind === "human") {
      if (!(await this.#confirmUnload(tab, detach))) return;
    } else detach();
    // Closed, suspended, or moved by someone else while the page was asked.
    if (closing.detached === null) return;
    await this.#settleClose(closing.detached);
  }

  /**
   * Take a tab out of the window's state — the list, its Space's recents,
   * its split group, its view — remembering it for restoreClosedTab. Null
   * when the tab is no longer the one the caller saw. Synchronous on
   * purpose: it runs inside the page's `destroyed` event (closeTab).
   */
  #detachTab(tabId: string, tab: ManagedTab | undefined, history: TabHistory | null): DetachedTab | null {
    const dormant = this.#dormantTabs.get(tabId);
    if (tab !== undefined ? this.#tabs.get(tabId) !== tab : dormant === undefined) return null;
    const info = tab?.info ?? dormant?.info;
    if (info === undefined) return null;
    const closingSpaceId = info.spaceId;
    const closingGroupId = tabGroupOf([...this.#tabGroups.values()], tabId)?.id ?? null;
    const closingActiveTab = this.#activeTabId === tabId;
    if (this.#prerender?.sourceTabId === tabId || this.#prerenderCandidate?.tabId === tabId) this.#forgoPrerender(tabId);
    // A working tab — the read-aloud player, the agent's hidden tab — was never the person's to reopen.
    if (info.kind === "human" && !info.unlisted) this.#rememberClosedTab(info, history);
    this.#tabZoom.delete(tabId);
    this.#lastViewBoxes.delete(tabId);
    if (tab !== undefined) {
      // Out of the window and the map first: what follows may lay the
      // window out (the Glance it owned, its video in the media preview, the
      // fullscreen it held), and #confirmUnload already took the page down —
      // a view whose page is gone reports no webContents at all, so a layout
      // pass that met it would throw and leave the tab listed with nothing
      // behind it.
      this.#window.contentView.removeChildView(tab.view);
      const contents = tab.view.webContents as WebContents | undefined;
      if (contents !== undefined && !contents.isDestroyed()) contents.close();
      this.#tabs.delete(tabId);
      this.#cancelPermissionsForTab(tabId);
      this.#cancelPasskeysForTab(tabId);
      this.#passkeySupport.delete(tabId);
      this.#capturingTabs.delete(tabId);
      this.#screenShares.delete(tabId);
      this.#forgetWake(tabId);
      this.#paneSizes.delete(tabId);
      this.#cancelPresentationRelease(tabId);
      this.#removeMedia(tabId);
      this.#readAloudTabGone(tabId, "closed");
      this.#releaseFullscreen(tabId);
    } else {
      this.#dormantTabs.delete(tabId);
    }
    this.#dropGlanceOf(tabId);
    const orderIndex = this.#tabOrder.indexOf(tabId);
    if (orderIndex >= 0) this.#tabOrder.splice(orderIndex, 1);
    this.#tabThumbnails.delete(tabId);
    this.#recentTabIdsBySpace.set(
      closingSpaceId,
      (this.#recentTabIdsBySpace.get(closingSpaceId) ?? []).filter(
        (candidate) => candidate !== tabId,
      ),
    );
    return { closingSpaceId, closingActiveTab, closingGroupId };
  }

  /**
   * Choose what shows in the closed tab's place, and tell everyone. Only the
   * tab in use needs a successor, and it is chosen in its own space first
   * (docs/spaces.md §2): that space's tab used last — the desk stays where
   * it was; with none left and the space the person's (isPersonsGroup), the
   * desk stays on it, empty, nothing in use; with none left and the space
   * going with its last tab, the desk passes to the space of the Profile's
   * tab used last; with no tab left in the Profile, to a fresh empty space.
   * Never a new tab: until 2026-10-09 the fallback was any tab of the
   * Profile, and a Profile left with none was given a home tab here.
   */
  async #settleClose({ closingSpaceId, closingActiveTab, closingGroupId }: DetachedTab): Promise<void> {
    if (closingActiveTab) {
      // (The closed tab is still listed in its space until the reconcile that follows.)
      const group = closingGroupId === null ? undefined : this.#tabGroups.get(closingGroupId);
      const survivors = (group?.tabIds ?? []).filter((tabId) => {
        const info = this.#tabInfo(tabId);
        return group !== undefined && this.#canHold(group, info) && info.spaceId === closingSpaceId;
      });
      const own = mostRecentTab(survivors, this.#recentTabIdsBySpace.get(closingSpaceId) ?? [], (tabId) => this.#tabInfo(tabId)?.lastActiveAt ?? 0);
      // A choice made while a sleeping successor woke stands, as in selectTab (the activation serial): another tab, a
      // space selected empty, a Profile switch — and the successor is never put in use in a Profile no longer up. (Until
      // 2026-10-09 this asked only whether the tab in use was gone, which an empty select or an empty Profile's null
      // also answered yes: the desk jumped back, or the tab in use was another Profile's.)
      const wake = async (tabId: string): Promise<void> => {
        const serial = ++this.#activationSerial;
        this.#entering += 1;
        let woke = true;
        try {
          await this.#hydrateTabAndGroup(tabId, { awaitLoad: false });
        } catch (error: unknown) {
          woke = false;
          console.warn("[spaces] the closed tab's successor could not be woken", error);
        } finally {
          this.#entering -= 1;
        }
        if (this.#activationSerial !== serial && this.#activeTabId !== tabId) return;
        if (!woke || this.activeSpaceId() !== closingSpaceId || this.#tabInfo(tabId) === null) {
          // Nothing chosen since, and no successor to be had here: the closed tab is not left in use — nothing is,
          // and the reconcile brings up the current space's tab used last (#settleCurrentGroups).
          if (this.#activeTabId !== null && this.#tabInfo(this.#activeTabId) === null) this.#deactivate();
          return;
        }
        this.#activateTab(tabId);
      };
      if (own !== undefined) {
        await wake(own);
      } else if (group !== undefined && this.#isPersons(group) && ((group.loose !== true && group.anchorId === undefined) || this.hasRoomForSpace(closingSpaceId))) {
        // (Kept only as the reconcile will keep it: a loose or page space drawn from now on needs room — keepWithRoom.)
        this.#deactivate();
        this.#setCurrentGroup(closingSpaceId, group.id);
      } else {
        const fallback = this.#lastVisitedTabId(closingSpaceId);
        if (fallback !== undefined) {
          await wake(fallback);
        } else {
          this.#deactivate();
          // (At the bound, an empty space of the Profile's instead: there is always a current one.)
          const fresh = this.#freshGroup(closingSpaceId)?.id ?? newestEmptySpace(this.#spaceTabGroups(closingSpaceId), closingGroupId ?? undefined);
          if (fresh !== null) this.#setCurrentGroup(closingSpaceId, fresh);
        }
      }
    }
    if (closingActiveTab && this.#findState.open) this.find({ type: "close" });
    this.#emitBrowserControls();
    this.#onChange();
  }

  /**
   * Let the page object to going away. A page whose beforeunload handler
   * asks to stay gets the person's decision in a dialog; false means they
   * chose to stay and the page is untouched. True means the page is gone
   * (its WebContents destroyed) and the caller can take the view down.
   * `ask: false` (a page left by a navigation, not a close: the prerender
   * swap): the page's objection stands without a dialog, as Electron has a
   * navigation it refuses — the page stays. `waitMs`: how long an unanswering
   * renderer may hold it up (onGone then runs with the page still there).
   */
  #confirmUnload(tab: ManagedTab, onGone: () => void, options: { ask?: boolean; waitMs?: number } = {}): Promise<boolean> {
    const contents = tab.view.webContents;
    if (contents.isDestroyed()) {
      onGone();
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      let settled = false;
      let deadline: NodeJS.Timeout | null = null;
      const settle = (gone: boolean): void => {
        if (settled) return;
        settled = true;
        if (deadline !== null) clearTimeout(deadline);
        contents.removeListener("will-prevent-unload", onPrevent);
        contents.removeListener("destroyed", onDestroyed);
        if (gone) {
          // The close must settle even if the teardown trips: a pending
          // closeTab would otherwise hold its caller forever.
          try {
            onGone();
          } catch (error) {
            console.error("[browser] tab teardown failed after its page closed", error);
          }
        }
        resolve(gone);
      };
      // A renderer that never answers its beforeunload (hung, or gone)
      // must not hold the tab open forever: the tab goes, and its teardown
      // closes the page the plain way. Not while the person is being asked:
      // the dialog's nested run loop keeps timers going.
      const arm = (): void => {
        if (deadline !== null) clearTimeout(deadline);
        deadline = setTimeout(() => {
          deadline = null;
          settle(true);
        }, options.waitMs ?? UNLOAD_ANSWER_TIMEOUT_MS);
      };
      const onPrevent = (event: ElectronEvent): void => {
        if (settled) return;
        if (deadline !== null) clearTimeout(deadline);
        deadline = null;
        if (options.ask === false) {
          settle(false);
          return;
        }
        const choice = dialog.showMessageBoxSync(this.#window, {
          type: "question",
          buttons: ["Leave", "Stay"],
          defaultId: 0,
          cancelId: 1,
          message: "Leave this page?",
          detail: "Changes you made may not be saved.",
        });
        if (settled) return;
        if (choice === 1) {
          // The page's objection stands: it stays, untouched.
          settle(false);
          return;
        }
        // Electron's preventDefault here means "ignore the handler and
        // unload anyway"; `destroyed` follows and takes the tab down.
        event.preventDefault();
        arm();
      };
      const onDestroyed = (): void => settle(true);
      contents.on("will-prevent-unload", onPrevent);
      contents.once("destroyed", onDestroyed);
      arm();
      contents.close({ waitForBeforeUnload: true });
    });
  }

  #rememberClosedTab(info: BrowserTabInfo, history: TabHistory | null): void {
    // (An extension's page is the extension's to open again, not ⌘⇧T's.)
    if (isExtensionTab(info)) return;
    const closed: RecentlyClosedTabInfo = {
      spaceId: info.spaceId,
      title: info.title,
      url: info.url,
      faviconUrl: info.faviconUrl,
      anchorId: info.anchorId,
      closedAt: Date.now(),
    };
    this.#recentlyClosedTabs.unshift(closed);
    if (history !== null) this.#closedTabHistory.set(closed, history);
    this.#recentlyClosedTabs.splice(RECENTLY_CLOSED_LIMIT);
  }

  /**
   * Move a human tab without crossing Space session boundaries. Its old view
   * is discarded and the tab is rehydrated in the destination partition;
   * any source shelf anchor stays behind as a durable page.
   */
  async moveTabToSpace(tabId: string, targetSpaceId: string): Promise<void> {
    const info = this.#tabInfo(tabId);
    if (info === null) throw new Error("unknown tab");
    if (info.kind !== "human")
      throw new Error("delegated tabs cannot move between Profiles");
    if (isExtensionTab(info)) throw new Error("an extension's page belongs to no Profile's session and does not move between them");
    if (this.#spaceStore.get(targetSpaceId) === null)
      throw new Error("unknown Space");
    if (info.spaceId === targetSpaceId) {
      await this.selectTab(tabId);
      return;
    }

    const sourceSpaceId = info.spaceId;
    const movingActiveTab = this.#activeTabId === tabId;
    this.#dropGlanceOf(tabId);
    if (movingActiveTab && this.#findState.open) this.find({ type: "close" });

    const live = this.#tabs.get(tabId);
    // The stack crosses with the tab; page state does not, since the page
    // is rebuilt against another Space's partition.
    const history =
      live !== undefined
        ? (captureTabHistory(live.view.webContents, false) ?? live.history)
        : (this.#dormantTabs.get(tabId)?.history ?? null);
    if (live !== undefined) {
      this.#cancelPermissionsForTab(tabId);
      this.#cancelPasskeysForTab(tabId);
      this.#passkeySupport.delete(tabId);
      this.#capturingTabs.delete(tabId);
      this.#screenShares.delete(tabId);
      this.#forgetWake(tabId);
      this.#paneSizes.delete(tabId);
      this.#cancelPresentationRelease(tabId);
      this.#removeMedia(tabId);
      this.#readAloudTabGone(tabId, "suspended");
      this.#releaseFullscreen(tabId);
      live.view.setVisible(false);
      this.#window.contentView.removeChildView(live.view);
      if (!live.view.webContents.isDestroyed()) live.view.webContents.close();
      this.#tabs.delete(tabId);
    } else {
      this.#dormantTabs.delete(tabId);
    }

    this.#recentTabIdsBySpace.set(
      sourceSpaceId,
      (this.#recentTabIdsBySpace.get(sourceSpaceId) ?? []).filter(
        (candidate) => candidate !== tabId,
      ),
    );
    if (this.#lastActiveTabBySpace.get(sourceSpaceId) === tabId)
      this.#lastActiveTabBySpace.delete(sourceSpaceId);
    // The tab leaves its space (tab group) HERE: a space keeps its own
    // Profile (Space), and a tab gone to another is no tab of it — the space
    // stays, empty, if it is the person's (#isPersons); otherwise it goes,
    // and the reconcile settles the Profile left behind on another.
    this.#setTabGroups(this.#withoutTabs([...this.#tabGroups.values()], new Set([tabId])));
    const orderIndex = this.#tabOrder.indexOf(tabId);
    if (orderIndex >= 0) this.#tabOrder.splice(orderIndex, 1);
    this.#tabOrder.push(tabId);
    // (Its entry, anchored or linked, is the Profile left's shelf's: the page crosses as a tab of its own.)
    const { linkedAnchorId: _linkedAnchorId, ...unlinked } = info;
    this.#dormantTabs.set(tabId, {
      info: {
        ...unlinked,
        spaceId: targetSpaceId,
        anchorId: null,
        loading: false,
        canGoBack: false,
        canGoForward: false,
        lifecycle: "suspended",
      },
      history,
    });

    if (movingActiveTab) {
      this.#activeTabId = null;
      this.#layout = { views: [] };
      this.#applyLayout();
      await this.selectTab(tabId);
      return;
    }
    this.#onChange();
  }

  async restoreClosedTab(): Promise<void> {
    const closed = this.#recentlyClosedTabs[0];
    if (closed === undefined) return;
    const targetSpaceId =
      this.#spaceStore.get(closed.spaceId) === null
        ? this.activeSpaceId()
        : closed.spaceId;
    // (Its entry open by now — its own page, or one in a space linked to it — and it comes back a tab of its own.)
    const anchorInUse =
      closed.anchorId !== null &&
      this.allTabs().some(
        (tab) =>
          tab.spaceId === targetSpaceId && (tab.anchorId === closed.anchorId || tab.linkedAnchorId === closed.anchorId),
      );
    // The record is spent the moment the tab is being built — a second
    // ⌘⇧T while the page loads must reach the next record, not open
    // another copy of this one.
    this.#recentlyClosedTabs.shift();
    const history = this.#closedTabHistory.get(closed) ?? null;
    this.#closedTabHistory.delete(closed);
    // Back in the Profile (Space) it was closed in (selectTab switches
    // there), with the stack and page state it was closed with — in that
    // Profile's current space, as any new tab the person opens (an entry's
    // page in its page's).
    const tabId = await this.#createManagedTab({
      url: closed.url,
      kind: "human",
      runId: null,
      spaceId: targetSpaceId,
      anchorId: anchorInUse ? null : closed.anchorId,
      activate: false,
      history,
      group: "current",
      // (The record is the closed tab's own address: a file it showed opens again.)
      file: isLocalFileUrl(closed.url),
    });
    await this.selectTab(tabId);
  }

  async clearUnpinnedTabs(): Promise<void> {
    // (A favorite's or pin's page's group is its entry's, under it: not the day's tabs to clear.)
    const underEntries = anchorGroupTabIds([...this.#tabGroups.values()]);
    const tabIds = this.#spaceTabIds(this.activeSpaceId()).filter((tabId) => {
      const info = this.#tabInfo(tabId);
      return info?.kind === "human" && info.anchorId === null && !underEntries.has(tabId);
    });
    for (const tabId of tabIds) await this.closeTab(tabId);
  }

  /**
   * Make a tab the one on screen. The switch is immediate whether the tab is
   * awake or asleep: a sleeping tab gets its view and is shown while its page
   * loads into it, rather than the window staying on the old tab until the
   * load settles — with a slow page that read as a click that did nothing.
   *
   * Waking a tab still yields for a moment (the view, the session hooks), and
   * a person switching quickly may have clicked elsewhere by the time it
   * returns. The activation serial says so; then the later click stands and
   * this one only leaves the woken view ready, out of sight.
   */
  /**
   * The person is about to choose this tab (its row pressed, or the pointer resting on it; perf switch
   * `switch-prewarm`): a page hidden since it was last shown has let its picture go, and drawing it again takes a
   * heavy page tens of milliseconds after it is shown. Started now — the click lands 80–120ms after the press — its
   * first frame is ready, or nearly, when selectTab shows it. With `switch-prewarm-shown` its view is shown under the
   * page in use, at that page's box (only where it would fill the same box: a Home tab, a space of tabs), where
   * nothing of it is seen, and the page hears it is visible; otherwise a hidden capture makes it draw without telling
   * it (the way capturePage draws a hidden page). An asleep tab starts waking (`switch-prewake`), and selectTab waits
   * on that same wake. Null, or another tab, lets the last one go.
   */
  prewarmTab(tabId: string | null): void {
    if (!perfFlag("switch-prewarm", false)) return;
    if (this.#prewarm !== null && this.#prewarm.tabId !== tabId) this.#endPrewarm();
    if (tabId === null || tabId === this.#activeTabId || this.#overlayActive) return;
    const tab = this.#tabs.get(tabId);
    if (tab === undefined) {
      if (perfFlag("switch-prewake", false) && this.#dormantTabs.get(tabId)?.info.spaceId === this.activeSpaceId())
        void this.#ensureLiveTab(tabId, { awaitLoad: false }).catch(() => {
          // Gone meanwhile: the click, if it comes, says so.
        });
      return;
    }
    const contents = tab.view.webContents;
    if (contents.isDestroyed() || tab.info.crashed !== undefined || this.#waking.has(tabId) || isShellPageUrl(tab.info.url) || tab.info.spaceId !== this.activeSpaceId()) return;
    if (this.#prewarm !== null) {
      this.#prewarm.timer.refresh();
      return;
    }
    let shown = false;
    const active = this.#activeTabId === null ? undefined : this.#tabs.get(this.#activeTabId);
    if (!tab.view.getVisible() && perfFlag("switch-prewarm-shown", false) && active !== undefined && active.view.getVisible()) {
      const box = active.view.getBounds();
      const own = tab.view.getBounds();
      if (own.x === box.x && own.y === box.y && own.width === box.width && own.height === box.height) {
        // Beneath the page in front, never over it: addChildView takes a view out before it puts it back, so a view
        // already below stays where it is (moved, it would land one place too high — over the page), and only one
        // above (or not yet a child) is put in at the page's own index.
        const children = this.#window.contentView.children;
        const at = children.indexOf(active.view);
        const now = children.indexOf(tab.view);
        if (now === -1 || now > at) this.#window.contentView.addChildView(tab.view, Math.max(0, at));
        // (Shown without #settleViewVisible, which would count it as seen: thawed here as it is there.)
        this.#thawIfFrozen(tab.view);
        tab.view.setVisible(true);
        shown = true;
      }
    }
    if (!shown && !tab.view.getVisible())
      void contents.capturePage(undefined, { stayHidden: true }).catch(() => null);
    const timer = setTimeout(() => this.#endPrewarm(), 1_200);
    timer.unref?.();
    this.#prewarm = { tabId, timer, shown };
  }

  /** The tab warmed for a choice that did not come (or came): its view down again unless the layout shows it. */
  #endPrewarm(): void {
    const warm = this.#prewarm;
    if (warm === null) return;
    this.#prewarm = null;
    clearTimeout(warm.timer);
    if (warm.shown && !this.#window.isDestroyed()) this.#applyLayout();
  }

  async selectTab(tabId: string): Promise<void> {
    // Selecting the agent's hidden tab is the person asking to see its page
    // (the agent's tab_show, the chat's Show, a takeover's page): it becomes theirs.
    const hidden = this.#tabs.get(tabId);
    if (hidden?.info.hiddenFor !== undefined) this.#showHidden(hidden);
    // A tab warmed for this choice is the shell's layout's to show or hide from here; another one is let go.
    if (this.#prewarm?.tabId === tabId) {
      clearTimeout(this.#prewarm.timer);
      this.#prewarm = null;
    } else this.#endPrewarm();
    const info = this.#tabInfo(tabId);
    if (info === null) return;
    if (info.spaceId !== this.activeSpaceId()) {
      if (this.#activeTabId !== null)
        this.#lastActiveTabBySpace.set(this.activeSpaceId(), this.#activeTabId);
      this.#layout = { views: [] };
      this.#applyLayout();
      this.#spaceStore.setActive(info.spaceId);
    }
    // Another tab's Glance goes down at once, not once this one has woken; this one's comes back as it is in use.
    this.#settleGlances(tabId, false);
    const serial = ++this.#activationSerial;
    this.#entering += 1;
    try {
      await this.#hydrateTabAndGroup(tabId, { awaitLoad: false });
    } finally {
      this.#entering -= 1;
    }
    // Overtaken while waking: a later selection, or another activation —
    // unless that activation was this very tab's (a woken view in an empty
    // window activates itself).
    if (this.#activationSerial !== serial && this.#activeTabId !== tabId) return;
    this.#activateTab(tabId);
    this.#onChange();
  }

  async navigate(tabId: string, rawUrl: string): Promise<void> {
    const tab = await this.#ensureLiveTab(tabId);
    // A file: address is never searched for (its path would go to the search engine), nor loaded on a caller's say —
    // the agent navigates through here too: the tab's own file, given back from the address bar, loads again; any
    // other is refused (createTab's `file`).
    if (isLocalFileUrl(rawUrl.trim())) {
      if (!sameUrl(rawUrl.trim(), tab.view.webContents.getURL())) throw new Error("a local file opens only from Finder");
      await this.#whenSessionReady(tab.info.spaceId);
      tab.view.webContents.reload();
      return;
    }
    // A tab of files shows nothing else (ManagedTab's `files`): an address for the web opens a tab of its own beside it.
    if (tab.files) {
      await this.selectTab(await this.createTab(rawUrl, { spaceId: tab.info.spaceId, beside: tabId }));
      return;
    }
    // Nor does an extension's page (isExtensionTab): an address typed over it, the agent's navigate, anything main
    // loads that is not one of that extension's own pages opens a tab of its own beside it — a load from here fires no
    // will-navigate, and the view carries the extension's preload.
    if (tab.extensionId !== null) {
      if (onExtensionOrigin(tab.extensionId, rawUrl.trim())) {
        await loadTabUrl(tab.view.webContents, rawUrl.trim());
        return;
      }
      await this.selectTab(await this.createTab(rawUrl, { spaceId: tab.info.spaceId, beside: tabId }));
      return;
    }
    const url = normalizeNavigation(rawUrl, this.#settings().search.webProvider);
    if (tab.enforcer !== null && !tab.enforcer.isNavigationAllowed(url)) {
      throw new Error("navigation is outside the task capsule");
    }
    await this.#whenSessionReady(tab.info.spaceId);
    if (this.#prerender !== null || this.#prerenderCandidate !== null) {
      if (await this.#activatePrerender(tab, url)) return;
      // Loaded for itself: a page prerendered for this tab, or about to be, is wanted no more.
      this.#forgoPrerender(tabId);
    }
    await loadTabUrl(tab.view.webContents, url);
  }

  async goBack(tabId: string): Promise<void> {
    const tab = await this.#ensureLiveTab(tabId);
    await this.#whenSessionReady(tab.info.spaceId);
    const contents = tab.view.webContents;
    if (contents.navigationHistory.canGoBack())
      contents.navigationHistory.goBack();
    else if ((tab.priorHistory ?? null) !== null) await this.#backPastPrerender(tab);
  }

  async goForward(tabId: string): Promise<void> {
    const tab = await this.#ensureLiveTab(tabId);
    await this.#whenSessionReady(tab.info.spaceId);
    const contents = tab.view.webContents;
    if (contents.navigationHistory.canGoForward())
      contents.navigationHistory.goForward();
  }

  async reload(tabId: string): Promise<void> {
    const tab = await this.#ensureLiveTab(tabId);
    await this.#whenSessionReady(tab.info.spaceId);
    tab.view.webContents.reload();
  }

  /** Resolves at once unless the Space is being hydrated, then when it is ready. */
  #whenSessionReady(spaceId: string): Promise<void> {
    return new Promise((resolve) => this.#gate.run(spaceId, resolve));
  }

  /**
   * The tab's page is there to be read or driven: the Space's jar is settled
   * and a first load held behind the gate has run. Without this an agent that
   * calls page_inspect straight after tab_open reads about:blank, and
   * click/type fail with 'page control not found'.
   */
  async #whenTabReady(tab: ManagedTab): Promise<void> {
    await this.#whenSessionReady(tab.info.spaceId);
    if (tab.pendingLoad !== null) await tab.pendingLoad;
  }

  /**
   * A split view of the tab in use — the web's (its host's own, docs/spaces.md
   * §1): the desktop shows a space as its desk, side by side is a tile, and
   * this answers an older shell's ask with nothing (until 2026-10-09 it
   * formed a split). The snapshot's split fields stay single and empty.
   */
  async setSplit(_mode: SplitMode): Promise<void> {}

  /**
   * Move a tab to `index`, which counts positions WITHOUT the moved tab (the
   * same convention as Array.splice after removing it) — among the Profile's
   * tabs (`"tabs"`, ShellApi.reorderTab's default), or among the day's row
   * units as the sidebar draws them with the tab in hand (`"units"`, empty
   * spaces counted: #placeAtDayUnit, its drawn space staying a unit). Either way an empty space never moves with the
   * tab: one standing before it (TabGroupInfo.beforeUnit) stays where it is
   * drawn, before the unit that followed the tab (2026-10-09).
   */
  reorderTab(tabId: string, index: number, among: "tabs" | "units" = "tabs"): void {
    const info = this.#tabInfo(tabId);
    if (info === null) return;
    if (among === "units") {
      this.#placeAtDayUnit(info.spaceId, [tabId], index, tabId);
      this.#regroupAfterMove(tabId);
      this.#onChange();
      return;
    }
    this.#keepEmptySpacesFrom(info.spaceId, tabId);
    const sameSpace = this.#spaceTabIds(info.spaceId).filter(
      (id) => id !== tabId,
    );
    sameSpace.splice(Math.min(index, sameSpace.length), 0, tabId);
    const otherSpaces = this.#tabOrder.filter(
      (id) => this.#tabInfo(id)?.spaceId !== info.spaceId,
    );
    this.#tabOrder.splice(
      0,
      this.#tabOrder.length,
      ...otherSpaces,
      ...sameSpace,
    );
    this.#regroupAfterMove(tabId);
    this.#onChange();
  }

  /**
   * Before a tab moves by the tab order (reorderTab's `"tabs"`): an empty
   * space standing before the tab's own unit is set before the unit that
   * followed it in the row as last drawn (#rowOrder, settleBeforeUnits with
   * the tab's unit counted gone) — else it would follow the tab wherever it
   * went, an empty space dragged along with a tab.
   */
  #keepEmptySpacesFrom(spaceId: string, tabId: string): void {
    const drawn = this.tabGroups(spaceId);
    const standing = drawn.filter((group) => group.tabIds.length === 0 && group.beforeUnit === tabId);
    if (standing.length === 0) return;
    const present = new Set(dayRowUnits(this.#dayTabIds(spaceId, new Set([tabId])), [], drawn).map((unit) => unit.id));
    this.#setBeforeUnits(settleBeforeUnits(standing, this.#rowOrder.get(spaceId) ?? [], this.#emptyUnits.get(spaceId) ?? new Set(), present));
  }

  /** Empty spaces take these `beforeUnit`s (undefined: at the end); a space with tabs stands by them and is left be. */
  #setBeforeUnits(beforeUnits: ReadonlyMap<string, string | undefined>): void {
    for (const [groupId, beforeUnit] of beforeUnits) {
      const group = this.#tabGroups.get(groupId);
      if (group === undefined || group.tabIds.length > 0) continue;
      const { beforeUnit: _beforeUnit, ...rest } = group;
      this.#tabGroups.set(groupId, beforeUnit === undefined ? rest : { ...rest, beforeUnit });
    }
  }

  /* ------------------------------ tab groups ------------------------------ */
  // Spaces (docs/spaces.md; docs/tab-tidy.md §3.3) — the model is
  // @pistachio/shell-contracts/tab-groups, the pure rules main applies are
  // ./spaces. A space is a tab group here; a Profile is a Space.

  /** Only a listed human day tab can be grouped: a pinned or favorite tab belongs to its shelf entry. */
  #groupable(info: BrowserTabInfo | null): info is BrowserTabInfo {
    return info !== null && info.kind === "human" && !info.unlisted && info.anchorId === null;
  }

  /** What a group may hold: day tabs — and a page's group (TabGroupInfo.anchorId), its entry's page too. */
  #canHold(group: TabGroupInfo, info: BrowserTabInfo | null): info is BrowserTabInfo {
    if (info === null || info.kind !== "human" || info.unlisted) return false;
    return info.anchorId === null || (group.anchorId !== undefined && info.anchorId === group.anchorId);
  }

  /** A Space's day tabs as the sidebar lists them, in row order: groupable, and none of a page's group (listed under its entry). */
  #dayTabIds(spaceId: string, without: ReadonlySet<string> = new Set(), groups: readonly TabGroupInfo[] = [...this.#tabGroups.values()]): string[] {
    const pages = anchorGroupTabIds(groups);
    return this.#spaceTabIds(spaceId).filter((tabId) => !without.has(tabId) && !pages.has(tabId) && this.#groupable(this.#tabInfo(tabId)));
  }

  /**
   * The Profile (Space) a space (tab group) is in (#groupSpaceIds), or null
   * when there is no such space. (Until 2026-10-09 it was counted from the
   * members' Profiles, so an empty group had none, and every command on one
   * did nothing.)
   */
  #spaceOf(groupId: string): string | null {
    return this.#tabGroups.has(groupId) ? (this.#groupSpaceIds.get(groupId) ?? null) : null;
  }

  /**
   * A Space's groups as the chrome draws them, and Tidy and the namer see them: not the loose tabs' (looseTabGroups),
   * nor the pages' (anchorTabGroups). In row order (dayRowUnits) — an empty space where it stands — as the snapshot
   * publishes them.
   */
  tabGroups(spaceId = this.activeSpaceId()): TabGroupInfo[] {
    const drawn = this.#spaceTabGroups(spaceId).filter((group) => group.loose !== true && group.anchorId === undefined);
    const position = new Map(dayRowUnits(this.#dayTabIds(spaceId), [], drawn).map((unit, index) => [unit.id, index]));
    return drawn.sort((a, b) => (position.get(tabGroupUnitId(a.id)) ?? Infinity) - (position.get(tabGroupUnitId(b.id)) ?? Infinity));
  }

  /** A Space's loose tabs' groups (TabGroupInfo.loose): each a space of one day tab, drawn as that tab alone. */
  looseTabGroups(spaceId = this.activeSpaceId()): TabGroupInfo[] {
    return this.#spaceTabGroups(spaceId).filter((group) => group.loose === true);
  }

  /** A Space's pages' groups (TabGroupInfo.anchorId): each led by a favorite's or pin's page, and drawn under that entry. */
  anchorTabGroups(spaceId = this.activeSpaceId()): TabGroupInfo[] {
    return this.#spaceTabGroups(spaceId).filter((group) => group.anchorId !== undefined);
  }

  #spaceTabGroups(spaceId: string): TabGroupInfo[] {
    return [...this.#tabGroups.values()]
      .filter((group) => this.#groupSpaceIds.get(group.id) === spaceId)
      .map((group) => ({ ...group, tabIds: [...group.tabIds] }));
  }

  /**
   * Replace the groups. A group new here takes `spaceId` for its Profile —
   * or, unsaid, its first tab's; one with neither is no space at all and is
   * dropped. A group made anywhere else goes through #putGroup, which says.
   */
  #setTabGroups(groups: readonly TabGroupInfo[], spaceId?: string): void {
    this.#tabGroups.clear();
    for (const group of groups) {
      if (!this.#groupSpaceIds.has(group.id)) {
        const home = spaceId ?? group.tabIds.map((tabId) => this.#tabInfo(tabId)?.spaceId).find((id) => id !== undefined);
        if (home === undefined) continue;
        this.#groupSpaceIds.set(group.id, home);
      }
      this.#tabGroups.set(group.id, group);
    }
    for (const groupId of [...this.#groupSpaceIds.keys()]) if (!this.#tabGroups.has(groupId)) this.#groupSpaceIds.delete(groupId);
  }

  /** A new space, in a Profile. */
  #putGroup(group: TabGroupInfo, spaceId: string): void {
    this.#groupSpaceIds.set(group.id, spaceId);
    this.#tabGroups.set(group.id, group);
  }

  /** A space gone. */
  #dropGroup(groupId: string): void {
    this.#tabGroups.delete(groupId);
    this.#groupSpaceIds.delete(groupId);
  }

  /** What a space holds of the person's, as isPersonsGroup takes it: the stores' word (groupHolds), and a desk turn's hold. */
  #holdsOf(groupId: string): { context: boolean; conversation: boolean; held: boolean } {
    const facts = this.#hooks.groupHolds?.(groupId);
    return { context: facts?.context === true, conversation: facts?.conversation === true, held: this.#heldGroups.has(groupId) };
  }

  /** A space holds what is the person's by its id — a Stack with something in it, a bound conversation: a fold keeps it (./spaces foldSplitGroups). */
  #holdsWhatIsTheirs(groupId: string): boolean {
    const holds = this.#holdsOf(groupId);
    return holds.context || holds.conversation;
  }

  /**
   * withoutTabs as main runs it: the person's spaces are kept — an emptied
   * loose or page one, which would be drawn from then on, only while its
   * Profile has room for another drawn space (./spaces keepWithRoom), so
   * what is in memory is what a save keeps (2026-10-09). `alsoDrawn`: the
   * Profile of each drawn space left out of `groups` that the caller puts
   * back (a destination rebuilt by hand, a space being made), so the room
   * is counted as it will be after the move.
   */
  #withoutTabs(groups: readonly TabGroupInfo[], gone: ReadonlySet<string>, alsoDrawn: readonly string[] = []): readonly TabGroupInfo[] {
    return withoutTabs(groups, gone, keepWithRoom(groups, gone, (group) => this.#isPersons(group), (groupId) => this.#groupSpaceIds.get(groupId) ?? null, alsoDrawn));
  }

  /** The space is the person's (docs/spaces.md §1): it outlives its last tab, and Tidy leaves it be. */
  #isPersons(group: TabGroupInfo): boolean {
    return isPersonsGroup(group, this.#holdsOf(group.id));
  }

  /**
   * Whether a space is the person's as an extension is told it (`pistachio.spaces.list` → `byPerson`,
   * docs/primitives.md §2.6): anything but one Tidy may file whole — Tidy's own (isTidysGroup) that holds nothing
   * of the person's. A space that is not here is taken as theirs: nothing is filed on a guess.
   */
  isPersonsSpace(groupId: string): boolean {
    const group = this.#tabGroups.get(groupId);
    return group === undefined || !isTidysGroup(group) || this.#isPersons(group);
  }

  /* -------------------------- the current space -------------------------- */

  /**
   * A Profile's (Space's) current space (docs/spaces.md §2): the one its
   * desk shows, the active Profile's unless named — the snapshot's
   * `currentGroupId`. The tab in use is always in it; nothing in use, it is
   * an empty space. Null only while the Profile has none (before launch has
   * settled one, or for a Profile with nothing that was never shown).
   */
  currentGroupId(spaceId = this.activeSpaceId()): string | null {
    const groupId = this.#currentGroupBySpace.get(spaceId);
    return groupId !== undefined && this.#spaceOf(groupId) === spaceId ? groupId : null;
  }

  /** The one place the current space is set, outside a reconcile; the agent hears of a change in front (onCurrentGroupChange). */
  #setCurrentGroup(spaceId: string, groupId: string | null): void {
    if (groupId === null) this.#currentGroupBySpace.delete(spaceId);
    else this.#currentGroupBySpace.set(spaceId, groupId);
    this.#notifyCurrentGroup();
  }

  /** Tell the hook the active Profile's current space if it is not what it was last told — a Profile switch's included. */
  #notifyCurrentGroup(): void {
    const spaceId = this.activeSpaceId();
    const groupId = this.currentGroupId(spaceId);
    const told = this.#notifiedCurrent;
    if (told !== null && told.spaceId === spaceId && told.groupId === groupId) return;
    this.#notifiedCurrent = { spaceId, groupId };
    // Back to the space the shell's last desk report named: its windows wake from that report (#queueDeskWakes) —
    // after this step, never inside the activation that got here.
    if (groupId !== null && this.#desk?.groupId === groupId) {
      queueMicrotask(() => {
        if (this.#desk?.groupId === groupId && this.currentGroupId() === groupId) this.#queueDeskWakes();
      });
    }
    this.#hooks.onCurrentGroupChange?.(spaceId, groupId);
  }

  /**
   * The space (tab group) a listed tab is in — made now if it has none
   * (docs/spaces.md §1, "Every listed tab is in a space"): a page's space
   * for an entry's page, else a loose one. #activateTab asks, so a tab put
   * in use the instant it was made has its space in the same step. Null for
   * a tab no space holds (hidden, unlisted, not a person's) or past the
   * bound (tabsWithoutSpace).
   */
  #ensureSpaceFor(tabId: string): TabGroupInfo | null {
    const groups = [...this.#tabGroups.values()];
    const held = tabGroupOf(groups, tabId);
    if (held !== null) return held;
    const info = this.#tabInfo(tabId);
    if (info === null || info.kind !== "human" || info.unlisted) return null;
    const own = groups.filter((group) => this.#groupSpaceIds.get(group.id) === info.spaceId);
    if (tabsWithoutSpace([{ id: tabId, anchorId: info.anchorId }], own).length === 0) return null;
    const group = this.#spaceForTab(tabId, info.anchorId);
    this.#putGroup(group, info.spaceId);
    return group;
  }

  /** A space of one tab: its page's (an entry's page), or a loose tab's. Grey, called by its tab; `manual` as the shell's were. */
  #spaceForTab(tabId: string, anchorId: string | null): TabGroupInfo {
    const base = { id: randomUUID(), title: DEFAULT_TAB_GROUP_TITLE, color: "gray" as const, tabIds: [tabId], origin: "manual" as const, open: false, createdAt: Date.now() };
    return anchorId === null ? { ...base, loose: true } : { ...base, anchorId };
  }

  /**
   * A fresh empty space main makes so a Profile has a current one
   * (docs/spaces.md §1): `auto` — nothing of the person's — so it goes once
   * the person moves away from it, and a first tab opened in it makes it
   * that tab's loose space. Null when the Profile has no room for another.
   */
  #freshGroup(spaceId: string): TabGroupInfo | null {
    return this.createTabGroup({ tabIds: [], origin: "auto", spaceId });
  }

  /**
   * Bring a space up (docs/spaces.md §2): make it current, and put its tab
   * in use — `preferred` if it is the space's (the window that was on top
   * when it was left), else its tab used last — or, with none, nothing:
   * an empty desk, the keyboard the shell's. A selection made while the tab
   * woke stands (the activation serial), as in selectTab.
   */
  async #enterGroup(spaceId: string, groupId: string, preferred?: string): Promise<void> {
    const group = this.#tabGroups.get(groupId);
    if (group === undefined) return;
    const members = group.tabIds.filter((tabId) => this.#tabInfo(tabId)?.spaceId === spaceId);
    const pick =
      preferred !== undefined && members.includes(preferred)
        ? preferred
        : mostRecentTab(members, this.#recentTabIdsBySpace.get(spaceId) ?? [], (tabId) => this.#tabInfo(tabId)?.lastActiveAt ?? 0);
    const serial = ++this.#activationSerial;
    if (pick === undefined) {
      this.#deactivate();
      this.#layout = { views: [] };
      this.#applyLayout();
      this.#setCurrentGroup(spaceId, groupId);
      return;
    }
    this.#entering += 1;
    try {
      await this.#hydrateTabAndGroup(pick, { awaitLoad: false });
    } finally {
      this.#entering -= 1;
    }
    if (this.#activationSerial !== serial && this.#activeTabId !== pick) return;
    this.#activateTab(pick);
  }

  /**
   * Tabs just joined `groupId` (a row let go on its header, a page the agent
   * showed in it): when it is the active Profile's current space and nothing
   * is in use — an empty space on the desk — the first of them is put in use,
   * its window out on the desk (docs/spaces.md §2: the tab in use is in the
   * current space, which is empty only while nothing is; §1: a row let go on
   * the header "comes out on its desk if it is current"). A live tab at once,
   * a sleeping one once woken (#enterGroup). Until 2026-10-09 none was, and
   * the desk stood on a space with tabs and nothing in use.
   */
  #enterIfIdle(groupId: string, tabIds: readonly string[]): Promise<void> {
    const spaceId = this.#spaceOf(groupId);
    if (spaceId === null || spaceId !== this.activeSpaceId() || this.#activeTabId !== null || this.currentGroupId(spaceId) !== groupId) return Promise.resolve();
    const tabId = tabIds.find((id) => this.#tabGroups.get(groupId)?.tabIds.includes(id) === true);
    if (tabId === undefined) return Promise.resolve();
    if (this.#tabs.has(tabId)) {
      this.#activateTab(tabId);
      return Promise.resolve();
    }
    return this.#enterGroup(spaceId, groupId, tabId);
  }

  /**
   * Bring up a Profile's current space as it was left (launch, a Profile
   * switch, a restore point applied): its remembered tab if that is the
   * space's, else the space's tab used last, else nothing. With no current
   * space the reconcile settles one — a fresh empty space when the Profile
   * has no tab — so there is always one (until 2026-10-09 these paths made
   * a home tab instead).
   */
  async #enterCurrentGroup(spaceId: string): Promise<void> {
    if (this.currentGroupId(spaceId) === null) this.#reconcileTabGroups();
    const groupId = this.currentGroupId(spaceId);
    if (groupId === null) {
      this.#deactivate();
      return;
    }
    await this.#enterGroup(spaceId, groupId, this.#lastActiveTabBySpace.get(spaceId));
  }

  /** Choose a space by hand (`select`): its Profile brought up first if it is another's, as selectTab does. */
  async #selectGroup(groupId: string, tabId?: string): Promise<void> {
    const spaceId = this.#spaceOf(groupId);
    if (spaceId === null) return;
    if (spaceId !== this.activeSpaceId()) {
      if (this.#activeTabId !== null) this.#lastActiveTabBySpace.set(this.activeSpaceId(), this.#activeTabId);
      this.#layout = { views: [] };
      this.#applyLayout();
      this.#spaceStore.setActive(spaceId);
    }
    // A Glance of another space's tab goes down with its desk at once; one of this space's stays unless another of its
    // tabs comes into use (#activateTab).
    const glance = this.#glance;
    if (glance !== null && !(this.#tabGroups.get(groupId)?.tabIds.includes(glance.ownerTabId) ?? false)) this.#settleGlances(null, false);
    await this.#enterGroup(spaceId, groupId, tabId);
  }

  /**
   * The space in front is going (closed whole): the desk passes BEFORE its
   * tabs close, so it never flickers through one of them — to the space of
   * the Profile's tab used last outside it, else to a fresh empty space.
   */
  async #passFrom(spaceId: string, groupId: string): Promise<void> {
    const leaving = new Set(this.#tabGroups.get(groupId)?.tabIds ?? []);
    const others = this.#listedTabIds(spaceId).filter((tabId) => !leaving.has(tabId));
    const next = mostRecentTab(others, this.#recentTabIdsBySpace.get(spaceId) ?? [], (tabId) => this.#tabInfo(tabId)?.lastActiveAt ?? 0);
    const nextGroup = next === undefined ? null : this.#ensureSpaceFor(next);
    // (At the bound, another empty space of the Profile's: a fresh one cannot be made — ./spaces newestEmptySpace.)
    const successor = nextGroup?.id ?? this.#freshGroup(spaceId)?.id ?? newestEmptySpace(this.#spaceTabGroups(spaceId), groupId);
    if (successor === null) return;
    if (spaceId !== this.activeSpaceId()) {
      this.#setCurrentGroup(spaceId, successor);
      return;
    }
    await this.#enterGroup(spaceId, successor, next);
  }

  /** Nothing in use: an empty space is in front (docs/spaces.md §1), and the keyboard is the shell's. */
  #deactivate(): void {
    const previous = this.#activeTabId;
    if (previous === null) return;
    // (Find closes while the tab is still the one in use: its matches come off its page.)
    if (this.#findState.open) this.find({ type: "close" });
    this.#activeTabId = null;
    this.#settleGlances();
    this.#cancelPasskeysForTab(previous);
    if (this.#fullscreenTabId !== null) this.#exitHtmlFullscreen();
    this.#settleBackgroundVideos();
    this.#emitBrowserControls();
  }

  /* ------------------------------ the reconcile ---------------------------- */

  /**
   * Keep the spaces true to the tabs, before every publish — the one place
   * the rule runs (docs/spaces.md §2, "Reconcile"). A tab leaves its space
   * by closing, being pinned, or moving to another Profile — a dozen paths,
   * none of which need to know spaces exist — and each space's tabs are
   * held together in the one tab order, which is what makes a space a
   * single row. In order:
   *
   * 1. members gone, unholdable, or in another Profile leave their space —
   *    which, emptied, stays only if it is the person's (isPersonsGroup);
   *    an `auto` one left with one tab is that tab's loose space in place;
   * 2. a page's space without its page lets go of it (#letGoOfPage);
   * 3. any `auto` space of one tab not the person's is its tab's loose space
   *    in place, its name let go of (looseInPlace: a first tab in main's
   *    fresh empty space; a space grown from a Home tab, closed down to one);
   * 4. every listed tab in no space gets one: a loose space, or its page's;
   * 5. each Profile's current space is settled (#settleCurrentGroups) — the
   *    tab in use's, else the one that stands, else a successor;
   * 6. empty spaces neither the person's nor current go;
   * 7. the row order: each space's tabs together (groupedTabOrder), each
   *    empty space where it stands (settleBeforeUnits).
   */
  #reconcileTabGroups(): void {
    const before = [...this.#tabGroups.values()];
    const gone = new Set<string>();
    for (const group of before) {
      const spaceId = this.#spaceOf(group.id);
      for (const tabId of group.tabIds) {
        const info = this.#tabInfo(tabId);
        if (!this.#canHold(group, info) || info.spaceId !== spaceId) gone.add(tabId);
      }
    }
    let groups = [...this.#withoutTabs(before, gone)];
    // 2. A page's space whose page let go of its entry — brought down, closed — is a space like any other.
    const named: string[] = [];
    groups = groups.flatMap((group) => {
      if (group.anchorId === undefined || group.tabIds.some((tabId) => this.#tabInfo(tabId)?.anchorId === group.anchorId)) return [group];
      const free = this.#letGoOfPage(group, groups);
      if (free !== null && free.loose !== true && free.tabIds.length > 0 && free.title === DEFAULT_TAB_GROUP_TITLE) named.push(free.id);
      return free === null ? [] : [free];
    });
    // 3. An auto space of one, not the person's, is its tab's — under no name: grown again, it is named afresh.
    groups = groups.map((group) => {
      if (group.loose === true || group.anchorId !== undefined || group.origin !== "auto" || group.tabIds.length !== 1 || this.#isPersons(group)) return group;
      return looseInPlace(group);
    });
    // 4. Every listed tab a space.
    for (const space of this.#spaceStore.all()) {
      const own = groups.filter((group) => this.#groupSpaceIds.get(group.id) === space.id);
      const listed = this.#listedTabIds(space.id).map((tabId) => ({ id: tabId, anchorId: this.#tabInfo(tabId)?.anchorId ?? null }));
      for (const { tabId, anchorId } of tabsWithoutSpace(listed, own)) {
        const group = this.#spaceForTab(tabId, anchorId);
        this.#groupSpaceIds.set(group.id, space.id);
        groups.push(group);
      }
    }
    // 5. The current space settled — before 6, so the space in front never goes from under the desk.
    this.#settleCurrentGroups(groups);
    // 6. An empty space nobody keeps goes — and one of nobody's past the drawn bound, however it got there, oldest first,
    // never the current one nor one of the person's (./spaces overCapEmptySpaces).
    groups = groups.filter((group) => group.tabIds.length > 0 || this.#currentGroupBySpace.get(this.#groupSpaceIds.get(group.id) ?? "") === group.id || this.#isPersons(group));
    const overCap = overCapEmptySpaces(groups, (groupId) => this.#groupSpaceIds.get(groupId) ?? null, (spaceId) => this.#currentGroupBySpace.get(spaceId) ?? null, (group) => this.#isPersons(group));
    if (overCap.size > 0) groups = groups.filter((group) => !overCap.has(group.id));
    // 7. The row order: a space's tabs together; an empty space where it stood; a space with tabs stands by them.
    const order = groupedTabOrder(this.#tabOrder, groups);
    if (order.some((tabId, index) => tabId !== this.#tabOrder[index])) this.#tabOrder.splice(0, this.#tabOrder.length, ...order);
    groups = groups.map((group) => {
      if (group.tabIds.length === 0 || group.beforeUnit === undefined) return group;
      const { beforeUnit: _beforeUnit, ...rest } = group;
      return rest;
    });
    for (const space of this.#spaceStore.all()) {
      const drawn = (list: readonly TabGroupInfo[]): TabGroupInfo[] =>
        list.filter((group) => this.#groupSpaceIds.get(group.id) === space.id && group.loose !== true && group.anchorId === undefined);
      const dayTabs = this.#dayTabIds(space.id, new Set(), groups);
      const present = new Set(dayRowUnits(dayTabs, [], drawn(groups)).map((unit) => unit.id));
      const previous = this.#rowOrder.get(space.id) ?? [];
      const settled = settleBeforeUnits(drawn(groups), previous, this.#emptyUnits.get(space.id) ?? new Set(), present);
      if (settled.size > 0) {
        groups = groups.map((group) => {
          if (!settled.has(group.id)) return group;
          const { beforeUnit: _beforeUnit, ...rest } = group;
          const unit = settled.get(group.id);
          return unit === undefined ? rest : { ...rest, beforeUnit: unit };
        });
      }
      const units = dayRowUnits(dayTabs, [], drawn(groups));
      this.#rowOrder.set(space.id, units.map((unit) => unit.id));
      this.#emptyUnits.set(space.id, new Set(units.filter((unit) => unit.kind === "group" && unit.tabIds.length === 0).map((unit) => unit.id)));
    }
    if (groups.length !== before.length || groups.some((group, index) => group !== before[index])) this.#setTabGroups(groups);
    for (const groupId of named) {
      const group = this.#tabGroups.get(groupId);
      if (group !== undefined) this.#nameTabGroup(group);
    }
    this.#notifyCurrentGroup();
  }

  /**
   * Step 5 of the reconcile, for every Profile (Space): the current space
   * is the tab in use's (the invariant); else the one that was current, if
   * it stands; else a successor — the space of the Profile's remembered
   * tab, else of its tab used last (chooseCurrentGroup) — and, in the active
   * Profile once launch has settled, a fresh empty space when there is no
   * tab at all. A successor with tabs and nothing in use comes up a moment
   * later (#enterGroup): a reconcile shows nothing itself.
   */
  #settleCurrentGroups(groups: TabGroupInfo[]): void {
    const activeSpaceId = this.activeSpaceId();
    for (const space of this.#spaceStore.all()) {
      const spaceId = space.id;
      const own = groups.filter((group) => this.#groupSpaceIds.get(group.id) === spaceId);
      const inUse = spaceId === activeSpaceId && this.#activeTabId !== null && this.#tabInfo(this.#activeTabId)?.spaceId === spaceId ? this.#activeTabId : null;
      const was = this.#currentGroupBySpace.get(spaceId) ?? null;
      let current = inUse === null ? null : (tabGroupOf(own, inUse)?.id ?? null);
      if (current === null && was !== null && own.some((group) => group.id === was)) current = was;
      let successor = false;
      if (current === null) {
        current = chooseCurrentGroup({
          groups: own,
          activeTabId: this.#lastActiveTabBySpace.get(spaceId) ?? null,
          recentTabIds: this.#recentTabIdsBySpace.get(spaceId) ?? [],
          lastActiveAt: (tabId) => this.#tabInfo(tabId)?.lastActiveAt ?? 0,
        });
        successor = current !== null;
      }
      if (current === null && spaceId === activeSpaceId && this.#initialized) {
        const drawn = own.filter((group) => group.loose !== true && group.anchorId === undefined);
        if (drawn.length < MAX_TAB_GROUPS_PER_SPACE) {
          const fresh: TabGroupInfo = { id: randomUUID(), title: DEFAULT_TAB_GROUP_TITLE, color: nextTabGroupColor(drawn), tabIds: [], origin: "auto", open: false, createdAt: Date.now() };
          this.#groupSpaceIds.set(fresh.id, spaceId);
          groups.push(fresh);
          current = fresh.id;
        } else {
          // At the bound with no tab anywhere: the newest empty space is current, never none (./spaces newestEmptySpace).
          current = newestEmptySpace(own);
        }
      }
      if (current === null) this.#currentGroupBySpace.delete(spaceId);
      else this.#currentGroupBySpace.set(spaceId, current);
      // A successor chosen, or a current space holding tabs with nothing in use (a tab put in it by a path that did
      // not bring it up): its tab used last is put in use, so the desk never stands on tabs with none in use (§2's
      // invariant; until 2026-10-09 only a successor was entered). Not while a selection waits on a wake: it brings up
      // its own tab (a restore point's tab in use, a click), and this entry would overtake it.
      const holding = current !== null && own.some((group) => group.id === current && group.tabIds.length > 0);
      if ((successor || holding) && current !== null && spaceId === activeSpaceId && inUse === null && this.#initialized) {
        const groupId = current;
        queueMicrotask(() => {
          if (this.#entering > 0) return;
          if (this.activeSpaceId() === spaceId && this.#activeTabId === null && this.currentGroupId(spaceId) === groupId)
            void this.#enterGroup(spaceId, groupId).then(
              () => this.#onChange(),
              (error: unknown) => {
                // (The tab it picked closed before it woke, or its view could not be made: the next publish tries again.)
                if (this.#enterFailureLogged) return;
                this.#enterFailureLogged = true;
                console.error("[spaces] the current space could not be brought up", error);
              },
            );
        });
      }
    }
  }

  /**
   * A page's space without its page — brought down, closed, put to sleep
   * elsewhere — is a space like any other (docs/spaces.md §1): titled after
   * the entry it was (entryTitle; else the default, for the namer),
   * coloured beside its neighbours; of one tab, that tab's loose space; of
   * none, a drawn empty space only if it holds what is the person's (a
   * Stack, a conversation, a turn), else nothing — being in front does not
   * keep it: the desk passes on (#settleCurrentGroups).
   */
  #letGoOfPage(group: TabGroupInfo, groups: readonly TabGroupInfo[]): TabGroupInfo | null {
    const { anchorId, ...rest } = group;
    if (rest.tabIds.length === 1) return { ...rest, color: "gray", loose: true };
    if (rest.tabIds.length === 0 && !this.#isPersons(group)) return null;
    const spaceId = this.#groupSpaceIds.get(group.id) ?? null;
    // Drawn from now on, so only while the Profile has room for it (./spaces keepWithRoom): past the bound a save would
    // drop it. Without room it goes, its tabs each a loose space (step 4), what it held left under its id.
    if (!roomForDrawn(groups.filter((other) => other.id !== group.id), spaceId, (groupId) => this.#groupSpaceIds.get(groupId) ?? null)) return null;
    const entry = spaceId === null || anchorId === undefined ? null : (this.#hooks.entryTitle?.(spaceId, anchorId) ?? null);
    const drawn = groups.filter((other) => other.id !== group.id && other.loose !== true && other.anchorId === undefined && this.#groupSpaceIds.get(other.id) === spaceId);
    return { ...rest, title: entry === null || entry.trim() === "" ? DEFAULT_TAB_GROUP_TITLE : tabGroupTitle(entry), origin: "manual", color: nextTabGroupColor(drawn) };
  }

  /** Re-run the reconcile and publish: what keeps a space the person's changed outside main's tabs (a Stack filled or emptied). */
  refreshSpaces(): void {
    this.#onChange();
  }

  /**
   * Run a change made in several steps with every publish it asks for held back to one, at its end (reconciled then,
   * as every publish is) — so the shell never draws a step between. Synchronous work only: a publish held across an
   * await would hold every other change's with it. A throw publishes what was done before it, if anything asked.
   */
  #withPublishHeld<T>(work: () => T): T {
    this.#publishHeld += 1;
    try {
      return work();
    } finally {
      this.#publishHeld -= 1;
      if (this.#publishHeld === 0 && this.#publishOwed) {
        this.#publishOwed = false;
        this.#onChange();
      }
    }
  }

  /* ---------------------------- making and moving ---------------------------- */

  /**
   * Form a space (tab group). From day tabs of one Profile (the first tab's):
   * they leave any space they were in and gather where the first of them
   * sits. With none (since 2026-10-09): an EMPTY space in `spaceId`, the
   * active Profile unless named — the person's New space (`manual`) or one
   * main keeps current (`auto`). Null when the id is taken, nothing is left
   * to form it from, or the Profile already has MAX_TAB_GROUPS_PER_SPACE
   * drawn spaces (enforced here since 2026-10-09: until then only on read,
   * so the extras were lost at the next launch).
   */
  createTabGroup(options: {
    id?: string;
    title?: string;
    color?: TabGroupColor;
    tabIds: readonly string[];
    origin: TabGroupInfo["origin"];
    loose?: boolean;
    anchored?: boolean;
    spaceId?: string;
    /** A space of windows from the start (TabGroupInfo.windows, docs/space-tabs.md); not a loose tab's, nor a page's. */
    windows?: boolean;
  }): TabGroupInfo | null {
    const id = options.id ?? randomUUID();
    const windows = options.windows === true ? { windows: true as const } : {};
    // (An id a space that is away goes by is not free: made here under it — an archive entry of an older copy
    // restored "as itself" — the space would be here and away at once, and its return would find it "here already"
    // and let the away file's copy go. The caller asks again with no id, as it does for one taken.)
    if (!isTabGroupId(id) || this.#tabGroups.has(id) || this.#hooks.awayHeld?.().groupIds.has(id) === true) return null;
    if (options.anchored === true) return this.#createPageGroup(id, options.tabIds);
    if (options.tabIds.length === 0) {
      const spaceId = options.spaceId ?? this.activeSpaceId();
      if (options.loose === true || this.#spaceStore.get(spaceId) === null) return null;
      const drawn = this.tabGroups(spaceId);
      if (drawn.length >= MAX_TAB_GROUPS_PER_SPACE) return null;
      const group: TabGroupInfo = { id, title: tabGroupTitle(options.title), color: options.color ?? nextTabGroupColor(drawn), tabIds: [], origin: options.origin, open: false, createdAt: Date.now(), ...windows };
      this.#putGroup(group, spaceId);
      return group;
    }
    const spaceId = this.#tabInfo(options.tabIds[0] ?? "")?.spaceId;
    const position = new Map(this.#tabOrder.map((tabId, index) => [tabId, index]));
    const tabIds = [...new Set(options.tabIds)]
      .filter((tabId) => {
        const info = this.#tabInfo(tabId);
        return this.#groupable(info) && info.spaceId === spaceId;
      })
      .sort((a, b) => (position.get(a) ?? 0) - (position.get(b) ?? 0));
    if (spaceId === undefined || tabIds.length === 0) return null;
    // A loose tab's group is of its one tab, and grey: it takes no colour from the groups drawn beside it.
    const loose = options.loose === true && tabIds.length === 1;
    if (!loose && this.tabGroups(spaceId).length >= MAX_TAB_GROUPS_PER_SPACE) return null;
    // (The space being made counts toward the room an emptied source of the person's needs.)
    const others = this.#withoutTabs([...this.#tabGroups.values()], new Set(tabIds), loose ? [] : [spaceId]);
    const group: TabGroupInfo = {
      id,
      title: tabGroupTitle(options.title),
      color: options.color ?? (loose ? "gray" : nextTabGroupColor(others.filter((other) => this.#groupSpaceIds.get(other.id) === spaceId && other.loose !== true))),
      tabIds,
      origin: options.origin,
      open: false,
      createdAt: Date.now(),
      ...(loose ? { loose: true } : windows),
    };
    this.#groupSpaceIds.set(id, spaceId);
    this.#setTabGroups([...others, group]);
    return group;
  }

  /**
   * A page's group (TabGroupInfo.anchorId) for a sidebar entry's page: of
   * that one tab, grey as a loose tab's, and called by its page (the desk
   * names it so). One per entry: with one already, nothing is made.
   */
  #createPageGroup(id: string, tabIds: readonly string[]): TabGroupInfo | null {
    const info = tabIds.length === 1 ? this.#tabInfo(tabIds[0]!) : null;
    if (info === null || info.anchorId === null || info.kind !== "human" || info.unlisted) return null;
    const anchorId = info.anchorId;
    if ([...this.#tabGroups.values()].some((group) => group.anchorId === anchorId && this.#spaceOf(group.id) === info.spaceId)) return null;
    const group: TabGroupInfo = { id, title: DEFAULT_TAB_GROUP_TITLE, color: "gray", tabIds: [info.id], origin: "manual", open: false, createdAt: Date.now(), anchorId };
    this.#groupSpaceIds.set(id, info.spaceId);
    this.#setTabGroups([...this.#withoutTabs([...this.#tabGroups.values()], new Set([info.id])), group]);
    return group;
  }

  /**
   * Put day tabs into a group at `index` among its tabs, counted WITHOUT the
   * tabs being put — so a tab already in the group is moved within it, the
   * same act as bringing one in. `byPerson` makes the group theirs: a tab
   * they brought to it (a drag, a menu's Add to). Tidy's own additions, the
   * agent's, and a window opened in the space (⌘T, New tab, a link opened
   * beside its page) do not. Returns the tabs that were not in it before.
   *
   * Into an EMPTY space (since 2026-10-09) the tabs go where the space
   * stands (its `beforeUnit`), not where they were — it does not jump — and
   * a space still called by the default, made by a person, is named from
   * them, as a loose tab's grown to two is.
   */
  addToTabGroup(groupId: string, tabIds: readonly string[], options: { index?: number; byPerson: boolean }): string[] {
    const target = this.#tabGroups.get(groupId);
    const spaceId = this.#spaceOf(groupId);
    if (target === undefined || spaceId === null) return [];
    const placed = [...new Set(tabIds)].filter((tabId) => {
      const info = this.#tabInfo(tabId);
      return this.#groupable(info) && info.spaceId === spaceId;
    });
    if (placed.length === 0) return [];
    const moving = new Set(placed);
    const added = placed.filter((tabId) => !target.tabIds.includes(tabId));
    const members = target.tabIds.filter((tabId) => !moving.has(tabId));
    const first = target.tabIds.length === 0;
    if (added.length > 0 && first) this.#placeInEmptySpace(spaceId, target, added);
    // A tab brought in from elsewhere in the row joins the group where the
    // group is: it is set down beside the members first, since a group sits
    // where its first tab in the row does (groupedTabOrder) and would
    // otherwise move to where the tab was.
    const last = Math.max(-1, ...members.map((tabId) => this.#tabOrder.indexOf(tabId)));
    if (added.length > 0 && last >= 0) {
      const after = this.#tabOrder[last]!;
      const order = this.#tabOrder.filter((tabId) => !added.includes(tabId));
      order.splice(order.indexOf(after) + 1, 0, ...added);
      this.#tabOrder.splice(0, this.#tabOrder.length, ...order);
    }
    members.splice(Math.min(options.index ?? members.length, members.length), 0, ...placed);
    // The others lose what came from them (and an emptied one dissolves, unless it is the person's); the
    // target is rebuilt by hand, since it is never emptied by its own tabs.
    // A loose tab's group given a second tab is a group like any other: drawn, coloured beside its neighbours, and named from its tabs.
    // Grown by a window opened in it (⌘T, its row's +, a link opened beside its page) it is made FOR the person, `auto`:
    // down to one tab again it goes back to being a Home tab (#reconcileTabGroups, step 3) unless they have made it
    // theirs since — named, coloured, given a Stack or a conversation. Grown by a tab they brought to it, it is theirs.
    // (Until 2026-10-13 every grown space was `manual`, and stayed drawn at one tab: docs/double-sidebar.md.)
    const grown = target.loose === true && members.length > 1;
    // A Home tab — a loose tab's space, or an entry's page alone — given a second tab here was given a second WINDOW
    // (its row's +, a row or window let go on the desk beside it, a Glance taken in as a tile): a space of windows, its
    // desk split between the two, as Home's has always grown (docs/space-tabs.md; every other space starts as tabs).
    const twoWindows = (target.loose === true || (target.anchorId !== undefined && target.tabIds.length < 2)) && members.length > 1 ? { windows: true as const } : {};
    // (Left out of the list, the target is counted all the same, as it will be: drawn, unless a page's or a loose tab's
    // still of one — else at the bound an emptied source of the person's was kept, and the Profile made fifty-one.)
    const targetDrawn = target.anchorId === undefined && (target.loose !== true || grown);
    const others = this.#withoutTabs([...this.#tabGroups.values()].filter((group) => group.id !== groupId), new Set(added), targetDrawn ? [spaceId] : []);
    // (Made for them, it is `grown`: Tidy never archives nor unmakes it, as it may a space of its own — isTidysGroup.)
    const { loose: _loose, beforeUnit: _beforeUnit, ...drawn } = target;
    const color = (): TabGroupInfo["color"] => nextTabGroupColor(others.filter((other) => this.#groupSpaceIds.get(other.id) === spaceId && other.loose !== true));
    const next: TabGroupInfo = grown
      ? options.byPerson
        ? { ...asPersons(drawn), tabIds: members, color: color(), ...twoWindows }
        : { ...drawn, tabIds: members, origin: "auto", grown: true, color: color(), ...twoWindows }
      : options.byPerson
        ? { ...asPersons(first ? drawn : target), tabIds: members, ...twoWindows }
        : { ...(first ? drawn : target), tabIds: members, ...twoWindows };
    this.#setTabGroups([...others, next]);
    if (grown || (first && next.origin === "manual" && next.title === DEFAULT_TAB_GROUP_TITLE)) this.#nameTabGroup(next);
    return added;
  }

  /** The first tabs of an empty space go into the row where it stands: before the first unit after it that has a tab. */
  #placeInEmptySpace(spaceId: string, target: TabGroupInfo, added: readonly string[]): void {
    const moving = new Set(added);
    // (Counted with the tabs in hand, as drawn: a space standing before one of them is where it stands, not at the end.)
    const units = unitsInHand(this.#dayTabIds(spaceId), this.tabGroups(spaceId), moving);
    const at = units.findIndex((unit) => unit.id === tabGroupUnitId(target.id));
    const before = at < 0 ? undefined : units.slice(at + 1).find((unit) => unit.tabIds.length > 0)?.tabIds[0];
    const order = this.#tabOrder.filter((tabId) => !moving.has(tabId));
    const index = before === undefined ? -1 : order.indexOf(before);
    order.splice(index < 0 ? order.length : index, 0, ...added);
    this.#tabOrder.splice(0, this.#tabOrder.length, ...order);
  }

  /** Take tabs out of whatever groups hold them; each stays open, straight after the group it left. */
  removeFromTabGroups(tabIds: readonly string[]): void {
    for (const tabId of tabIds) {
      const group = tabGroupOf([...this.#tabGroups.values()], tabId);
      if (group === null) continue;
      const last = group.tabIds.filter((member) => member !== tabId).at(-1);
      this.#setTabGroups(this.#withoutTabs([...this.#tabGroups.values()], new Set([tabId])));
      if (last === undefined) continue;
      const from = this.#tabOrder.indexOf(tabId);
      if (from >= 0) this.#tabOrder.splice(from, 1);
      this.#tabOrder.splice(this.#tabOrder.indexOf(last) + 1, 0, tabId);
    }
  }

  /**
   * Release spaces' tabs — each a loose space of its own from the next
   * reconcile (if a released space was current, the tab in use's new loose
   * space is, in that same step).
   *
   * The person's Ungroup (`byPerson`, "Release the tabs"): the tabs go, and
   * the space stays, empty, if it holds a Stack or a conversation (or a desk
   * turn is working in it); otherwise it goes. (Until 2026-10-09 it went
   * whatever it held, its Stack and conversation left behind.)
   *
   * Tidy's Undo (no `byPerson`): a space that is the person's by now —
   * renamed, recoloured, a tab brought to it (a drag, Add to), a Stack, a
   * conversation — is left as it is, and so is one that is no longer Tidy's
   * own (isTidysGroup): gone back to Home since and grown again for the
   * person by a window opened beside it, under the same id (`grown`). A
   * window merely opened in it (⌘T) does not make it theirs (since
   * 2026-10-13, docs/double-sidebar.md; until then it did). The others go.
   */
  dissolveTabGroups(groupIds: readonly string[], options: { byPerson?: boolean } = {}): void {
    for (const groupId of groupIds) {
      const group = this.#tabGroups.get(groupId);
      if (group === undefined) continue;
      if (options.byPerson !== true) {
        if (!this.#isPersons(group) && group.grown !== true) this.#dropGroup(groupId);
        continue;
      }
      const holds = this.#holdsOf(groupId);
      if (!holds.context && !holds.conversation && !holds.held) {
        this.#dropGroup(groupId);
        continue;
      }
      const { loose: _loose, anchorId: _anchorId, ...rest } = group;
      this.#tabGroups.set(groupId, { ...rest, tabIds: [] });
    }
  }

  // The desk agent's hold on a group (docs/desk-agent.md §2, desk-scope.ts).

  /** Groups a desk turn is working in, and how many turns hold each (holdGroup). */
  readonly #heldGroups = new Map<string, number>();

  /**
   * A desk turn is working in this space (tab group): until the returned
   * release, a page opened from one of its tabs joins it, whether it is
   * still the current space or the person has passed to another meanwhile
   * (the turn goes on — RunController), and it is the person's
   * (isPersonsGroup's `held`): it does not go with its last tab. Released
   * once, however often it is called.
   */
  holdGroup(groupId: string): () => void {
    this.#heldGroups.set(groupId, (this.#heldGroups.get(groupId) ?? 0) + 1);
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      const count = (this.#heldGroups.get(groupId) ?? 1) - 1;
      if (count <= 0) this.#heldGroups.delete(groupId);
      else this.#heldGroups.set(groupId, count);
      // An empty space only the turn kept may go now.
      if (count <= 0 && this.#tabGroups.get(groupId)?.tabIds.length === 0) this.#onChange();
    };
  }

  /**
   * The tab is one of a desk's (docs/spaces.md §2): of its Profile's current
   * space, or of a space a desk turn holds (holdGroup). (Until 2026-10-09:
   * of a space with a window out on the desk that was up.)
   */
  #onDesk(tabId: string): boolean {
    const group = tabGroupOf([...this.#tabGroups.values()], tabId);
    if (group === null) return false;
    if (this.#heldGroups.has(group.id)) return true;
    const spaceId = this.#spaceOf(group.id);
    return spaceId !== null && this.currentGroupId(spaceId) === group.id;
  }

  /** A group's tabs, in whatever Space it lives; null when there is no such group. */
  tabGroupMembers(groupId: string): readonly string[] | null {
    const group = this.#tabGroups.get(groupId);
    return group === undefined ? null : [...group.tabIds];
  }

  /** The Profile (Space) a space (tab group) is in — its own, an empty one's too — or null when it is gone. */
  tabGroupSpaceId(groupId: string): string | null {
    return this.#spaceOf(groupId);
  }

  /** Take tabs out of a group, after the person agreed; each stays open beside it. */
  ungroupTabs(groupId: string, tabIds: readonly string[]): string[] {
    const members = new Set(this.#tabGroups.get(groupId)?.tabIds ?? []);
    const leaving = tabIds.filter((tabId) => members.has(tabId));
    if (leaving.length === 0) return [];
    this.removeFromTabGroups(leaving);
    this.#reconcileTabGroups();
    this.#onChange();
    return leaving;
  }

  /**
   * After a tab was moved in the row: a member that no longer touches its
   * group has been dragged out of it, and a day tab set down BETWEEN two
   * members of one group has been dragged into it. Dragging is the person's
   * own hand, so a group they drop a tab into becomes theirs.
   */
  #regroupAfterMove(tabId: string): void {
    const info = this.#tabInfo(tabId);
    if (info === null || this.#tabGroups.size === 0) return;
    const order = this.#spaceTabIds(info.spaceId);
    const at = order.indexOf(tabId);
    const groups = [...this.#tabGroups.values()];
    const groupAt = (index: number): TabGroupInfo | null => {
      const neighbour = order[index];
      return neighbour === undefined ? null : tabGroupOf(groups, neighbour);
    };
    const before = groupAt(at - 1);
    const after = groupAt(at + 1);
    const own = tabGroupOf(groups, tabId);
    // (A loose tab's group is its one tab, wherever it is set down; a page's group is under its entry, not in the row.)
    if (own !== null && own.loose !== true && own.anchorId === undefined) {
      if (before?.id === own.id || after?.id === own.id) {
        const position = new Map(order.map((id, index) => [id, index]));
        this.#tabGroups.set(own.id, { ...own, tabIds: [...own.tabIds].sort((a, b) => (position.get(a) ?? 0) - (position.get(b) ?? 0)) });
        return;
      }
      this.#setTabGroups(this.#withoutTabs(groups, new Set([tabId])));
    }
    if (before === null || before.id !== after?.id || before.id === own?.id || before.anchorId !== undefined || !this.#groupable(info)) return;
    const next = order[at + 1];
    this.addToTabGroup(before.id, [tabId], { index: next === undefined ? undefined : before.tabIds.indexOf(next), byPerson: true });
  }

  /** Whether a Profile (Space) has room for one more drawn space (MAX_TAB_GROUPS_PER_SPACE): a restore asks before it spends its archive entry. */
  hasRoomForSpace(spaceId: string): boolean {
    return this.#spaceStore.get(spaceId) !== null && this.tabGroups(spaceId).length < MAX_TAB_GROUPS_PER_SPACE;
  }

  /**
   * Make a space current, its tab used last in use — the `select` command,
   * for main's own callers: a conversation answered from afar comes up in
   * its space (RunController.answerIMessageQuestion).
   */
  selectGroup(groupId: string): Promise<void> {
    return this.tabGroupCommand({ type: "select", groupId });
  }

  /** Apply one of the chrome's group commands ("close" is the caller's: it files the group in the archive). */
  async tabGroupCommand(command: Exclude<TabGroupCommand, { type: "close" | "sendAway" | "bringBack" }>): Promise<void> {
    switch (command.type) {
      case "create": {
        // (No tabs: the person's New space, in the active Profile — the shell opens its name field.)
        const group = this.createTabGroup({ id: command.id, title: command.title, color: command.color, tabIds: command.tabIds, origin: "manual", loose: command.loose, anchored: command.anchored, windows: command.windows });
        if (command.url !== undefined) {
          // ⌘⇧L's address bar: a space opened at a page. The tab is made in it before either is shown, so the desk
          // passes straight to the page; naming waits for that tab, as for any space's first. It is in use as it is
          // made, the space current with it, not once its page has loaded: a slow page must neither keep the person
          // on the old space nor, loaded, take them back from wherever they went meanwhile.
          const spaceId = group === null ? null : this.#spaceOf(group.id);
          if (group === null || spaceId === null) throw new Error(`There's no room for another space: a Profile holds ${MAX_TAB_GROUPS_PER_SPACE}.`);
          await this.createTab(command.url, { spaceId, activate: true, group: group.id });
          this.#reconcileTabGroups();
          break;
        }
        // (A loose tab's group is called by its tab, drawn as it is; it is named once it has a second. A page's, by its page.)
        if (group !== null && command.title === undefined && group.loose !== true && group.anchorId === undefined) this.#nameTabGroup(group);
        if (group !== null && command.select === true) await this.#selectGroup(group.id);
        break;
      }
      case "select":
        await this.#selectGroup(command.groupId, command.tabId);
        break;
      case "rename":
      case "recolor":
      case "setOpen": {
        const group = this.#tabGroups.get(command.groupId);
        if (group === undefined) return;
        // Their name stands: one the model is still thinking of is no longer wanted (#nameTabGroup).
        if (command.type === "rename") this.#tabGroups.set(group.id, { ...asPersons(group), title: tabGroupTitle(command.title), naming: false });
        else if (command.type === "recolor") this.#tabGroups.set(group.id, { ...asPersons(group), color: command.color });
        else this.#tabGroups.set(group.id, { ...group, open: command.open });
        break;
      }
      case "addTab":
        this.addToTabGroup(command.groupId, [command.tabId], { index: command.index, byPerson: true });
        // A row let go on the header of the empty space in front comes out on its desk, the tab in use (docs/spaces.md §1).
        await this.#enterIfIdle(command.groupId, [command.tabId]);
        break;
      case "removeTab":
        this.removeFromTabGroups([command.tabId]);
        break;
      case "ungroup":
        this.dissolveTabGroups([command.groupId], { byPerson: true });
        break;
      case "newTab": {
        // (An empty space's too since 2026-10-09: its Profile is its own.)
        const spaceId = this.#spaceOf(command.groupId);
        if (spaceId === null) return;
        const tabId = await this.createTab(command.url ?? this.#homeUrl(), { spaceId, activate: false, group: command.groupId });
        this.#reconcileTabGroups();
        await this.selectTab(tabId);
        return;
      }
      case "openAsSplit":
        // The web's: on the desktop a space's tabs side by side are a tile on its desk (2026-10-09).
        return;
      case "move": {
        const group = this.#tabGroups.get(command.groupId);
        const spaceId = this.#spaceOf(command.groupId);
        if (group === undefined || spaceId === null) return;
        this.#placeAtDayUnit(spaceId, group.tabIds, command.index, tabGroupUnitId(group.id));
        break;
      }
      case "ownSpace":
        this.ownSpace(command.groupId);
        return;
      case "setWindows":
        this.setWindows(command.groupId, command.windows);
        return;
      case "merge": {
        const moved = this.#mergeTabGroups(command.groupId, command.into);
        // Into the empty space in front, the first of them comes out on its desk, in use.
        await this.#enterIfIdle(command.into, moved);
        break;
      }
    }
    this.#onChange();
  }

  /**
   * Set a run of a Space's tabs — a group's, or one tab — down before the
   * `index`th of the day's ROW UNITS (lone tabs, groups, empty spaces) as
   * the sidebar drew them with the run in hand (./spaces unitsInHand: every
   * empty space where it stands, the run lifted out); past the last, after
   * everything. `unit` is the moved run's own unit (its id, or
   * `group:<id>`), lifted out whole: an empty space moved is that alone,
   * its `beforeUnit` set. Every empty space takes the unit after it as its
   * `beforeUnit` (placeAmongUnits), so the row reads exactly as dropped.
   * The group `move` command, placeDayTab and reorderTab's `"units"` all
   * come here.
   */
  #placeAtDayUnit(spaceId: string, tabIds: readonly string[], index: number, unit: string = tabIds.length === 1 ? tabIds[0]! : ""): void {
    const moving = new Set(tabIds);
    const units = unitsInHand(this.#dayTabIds(spaceId), this.tabGroups(spaceId), moving, unit);
    const { beforeTabId, beforeUnits } = placeAmongUnits(units, index, unit);
    if (tabIds.length > 0) {
      const rest = this.#spaceTabIds(spaceId).filter((tabId) => !moving.has(tabId));
      const at = beforeTabId === undefined ? -1 : rest.indexOf(beforeTabId);
      rest.splice(at < 0 ? rest.length : at, 0, ...tabIds);
      const others = this.#tabOrder.filter((tabId) => this.#tabInfo(tabId)?.spaceId !== spaceId);
      this.#tabOrder.splice(0, this.#tabOrder.length, ...others, ...rest);
    }
    this.#setBeforeUnits(beforeUnits);
  }

  /**
   * A day tab set down by the sidebar (SidebarTabHost.placeDayTab: an
   * entry's page brought down, or a pin or favorite let go): at `index`
   * among the day's row units, the group it is in going with it as one —
   * the page's group it led, which is a group like any other now — or into
   * the group `groupId`, its own group's tabs with it.
   */
  placeDayTab(tabId: string, place: { index: number } | { groupId: string; index?: number }): void {
    // A page that just let go of its entry: its group is a group like any other from here.
    this.#reconcileTabGroups();
    const info = this.#tabInfo(tabId);
    if (!this.#groupable(info)) return;
    const own = tabGroupOf([...this.#tabGroups.values()], tabId);
    // (A loose tab's group is its one tab's desk, not something it carries.)
    const carried = own === null || own.loose === true ? [tabId] : own.tabIds;
    if ("groupId" in place) {
      if (own?.id === place.groupId) return;
      this.addToTabGroup(place.groupId, carried, { index: place.index, byPerson: true });
      void this.#enterIfIdle(place.groupId, carried).then(
        () => this.#onChange(),
        (error: unknown) => console.error("[spaces] a tab set down in the space in front could not be brought up", error),
      );
    } else {
      this.#placeAtDayUnit(info.spaceId, carried, place.index, own === null || own.loose === true ? tabId : tabGroupUnitId(own.id));
    }
    this.#reconcileTabGroups();
    this.#onChange();
  }

  /**
   * An entry's page brought down (SidebarTabHost.bringDownPage, the shelf's
   * `bringDown`; docs/spaces.md §1, "A favorite in a space") — in ONE step,
   * published once. (Until 2026-10-14 the shelf let go of the anchor and then
   * placed the page, and the publish between showed it loose in Home — the
   * desk passed there for a frame when it was in use — and a closed entry's
   * fresh page was made in Home and moved once its page had loaded.)
   *
   * - `page`: its tab — anchored to the entry, which lets go of it here, or
   *   linked to it (brought into a space before), which is the tab moved:
   *   never a second page — or, the entry closed, the address (and title) to
   *   open a fresh page at, made where it goes before anything hears of it.
   * - `place`: into a space (`groupId`, at `index` among its tabs) — its
   *   page's space with it, if it led one, and that space's Stack and
   *   conversation too, as it is emptied (#moveHoldings: a merge, in effect;
   *   until 2026-10-14 it stayed behind, an empty space holding them); into a
   *   new space (`newGroupId`: the person's, of the page alone — tabs beside
   *   it stay in its page's space, which lets go of its page; the page's
   *   space, of the page alone, hands its Stack on — named by the namer, not
   *   chosen); among the day's row units (`index`); or where it stands (null).
   * - The link (BrowserTabInfo.linkedAnchorId): where it lands decides. In a
   *   space — anything but a loose tab's, which is Home's — the page stays its
   *   entry's, and choosing the entry goes there; in Home it is a plain Home
   *   tab and the entry is closed, as every bring-down left it before.
   * - The bound: one that needs more drawn spaces than there is room left
   *   for (MAX_TAB_GROUPS_PER_SPACE) — a new space; a page's space with
   *   tabs beside it set down among the day's tabs or where it stands; BOTH,
   *   a page whose space keeps two tabs or more behind going into a new one
   *   (./spaces drawnSpacesBroughtDown) — throws, nothing changed, rather
   *   than letting go of the entry with its space falling apart into Home
   *   tabs as it did until 2026-10-14. So does one whose page's space holds
   *   a Stack the target's cannot take.
   */
  async bringDownPage(anchorId: string, page: { tabId: string } | { url: string; title: string }, place: BringDownPlace): Promise<void> {
    const spaceId = this.activeSpaceId();
    const full = (): Error => new Error(`There's no room for another space: a Profile holds ${MAX_TAB_GROUPS_PER_SPACE}.`);
    // (A place that names something gone is a stale drop: a no-op, as a group command's is.)
    if (place !== null && "groupId" in place && this.#spaceOf(place.groupId) !== spaceId) return;
    if (place !== null && "newGroupId" in place) {
      if (!isTabGroupId(place.newGroupId) || this.#tabGroups.has(place.newGroupId)) return;
      if (!this.hasRoomForSpace(spaceId)) throw full();
    }
    if ("url" in page) {
      await this.#openEntryPage(anchorId, page, place, spaceId);
      return;
    }
    const info = this.#tabInfo(page.tabId);
    if (info === null || info.spaceId !== spaceId || info.kind !== "human" || info.unlisted) return;
    const anchored = info.anchorId === anchorId;
    if (!anchored && info.linkedAnchorId !== anchorId) return;
    const tabId = info.id;
    // The page's space, if it leads one: let go on that space itself, it is a space of its own in place.
    const led = anchored ? [...this.#tabGroups.values()].find((group) => group.anchorId === anchorId && group.tabIds.includes(tabId)) : undefined;
    const at: BringDownPlace = place !== null && "groupId" in place && place.groupId === led?.id ? null : place;
    const intoSpace = at !== null && "groupId" in at ? at : null;
    const intoNew = at !== null && "newGroupId" in at ? at.newGroupId : null;
    const amongDay = at !== null && !("groupId" in at) && !("newGroupId" in at) ? at.index : null;
    // Every drawn space it adds, counted together before anything changes (./spaces drawnSpacesBroughtDown): a new space,
    // and its page's space staying a space as the page lets go — here, among the day's tabs, or left with two tabs or
    // more as its page goes into the new one. (Until 2026-10-14 a new space was counted alone: made in the last slot, it
    // left its page's space no room, and that space fell apart into Home tabs, its Stack and conversation orphaned.)
    if (this.tabGroups(spaceId).length + drawnSpacesBroughtDown(at, led?.tabIds.length ?? null) > MAX_TAB_GROUPS_PER_SPACE) throw full();
    // A page's space a desk turn is working in (holdGroup) stays while it works: brought whole into another space, or its
    // lone page into a new one, it would be gone, and the turn's scope and what it saves with it (2026-10-14, as a merge).
    if (led !== undefined && this.#heldGroups.has(led.id) && (intoSpace !== null || (intoNew !== null && led.tabIds.length === 1)))
      throw new Error(`The agent is working in “${led.title.trim() || DEFAULT_TAB_GROUP_TITLE}”: bring it in once it's done.`);
    this.#withPublishHeld(() => {
      // What the page's space holds goes where all of it goes — first, so a Stack the target cannot take refuses the whole.
      if (led !== undefined && intoSpace !== null) this.#moveHoldings(led.id, intoSpace.groupId);
      if (led !== undefined && intoNew !== null && led.tabIds.length === 1) this.#moveHoldings(led.id, intoNew, DEFAULT_TAB_GROUP_TITLE);
      if (anchored) this.#setAnchor(tabId, null);
      if (intoSpace !== null) {
        this.addToTabGroup(intoSpace.groupId, led?.tabIds ?? [tabId], { index: intoSpace.index, byPerson: true });
        // (Emptied into it, its page's space is gone, what it held with the tabs: kept by a desk turn, it would stand
        // empty under the entry's name.)
        if (led !== undefined && this.#tabGroups.get(led.id)?.tabIds.length === 0) this.#dropGroup(led.id);
      } else if (intoNew !== null) {
        // (Room and the id were checked above, in this same step: it is made.)
        const group = this.createTabGroup({ id: intoNew, tabIds: [tabId], origin: "manual", spaceId });
        if (led !== undefined && this.#tabGroups.get(led.id)?.tabIds.length === 0) this.#dropGroup(led.id);
        if (group !== null) this.#nameTabGroup(group);
      } else if (amongDay !== null) {
        // A page linked into a space comes out of it alone; one that led its page's space brings it, a space like any
        // other now (the reconcile lets go of its page) — or, of the page alone, a Home tab.
        // (Already a Home tab, it keeps its own loose space, and what that holds.)
        if (!anchored && tabGroupOf([...this.#tabGroups.values()], tabId)?.loose !== true) this.removeFromTabGroups([tabId]);
        this.#reconcileTabGroups();
        const own = tabGroupOf([...this.#tabGroups.values()], tabId);
        const whole = anchored && own !== null && own.loose !== true;
        this.#placeAtDayUnit(spaceId, whole ? own.tabIds : [tabId], amongDay, whole ? tabGroupUnitId(own.id) : tabId);
      }
      this.#reconcileTabGroups();
      this.#linkWhereItLands(tabId, anchorId);
      this.#onChange();
    });
    // Into the empty space in front, its window comes out on the desk, in use (as a row let go on its header does).
    if (intoSpace === null) return;
    await this.#enterIfIdle(intoSpace.groupId, led?.tabIds ?? [tabId]);
    this.#onChange();
  }

  /**
   * A closed entry's fresh page brought down (bringDownPage): made where it
   * goes — into its space, or its new one, or among the day's tabs — and
   * linked there before anything hears of it, called by its entry until its
   * page names itself; out on the desk if it joins the current space with
   * nothing in use (#createManagedTab). Its new space is made around it, so
   * none stands empty while the page is made.
   */
  async #openEntryPage(anchorId: string, page: { url: string; title: string }, place: BringDownPlace, spaceId: string): Promise<void> {
    // Where it goes, looked at again once the session is ready (2026-10-14, a review's P2): a space closed meanwhile is a
    // stale drop, a no-op, and the last space slot taken refuses it — never a page set down in Home instead, unlinked.
    const gone = new Error("the place it was brought to is gone");
    try {
      await this.#createManagedTab({
        url: page.url,
        kind: "human",
        runId: null,
        spaceId,
        activate: false,
        title: page.title,
        ready: () => {
          if (place !== null && "groupId" in place && this.#spaceOf(place.groupId) !== spaceId) throw gone;
          if (place !== null && "newGroupId" in place) {
            if (this.#tabGroups.has(place.newGroupId)) throw gone;
            if (!this.hasRoomForSpace(spaceId)) throw new Error(`There's no room for another space: a Profile holds ${MAX_TAB_GROUPS_PER_SPACE}.`);
          }
        },
        place: (tabId) => {
          if (place !== null && "newGroupId" in place) {
            const group = this.createTabGroup({ id: place.newGroupId, tabIds: [tabId], origin: "manual", spaceId });
            if (group !== null) this.#nameTabGroup(group);
          } else if (place !== null && "groupId" in place) {
            this.addToTabGroup(place.groupId, [tabId], { index: place.index, byPerson: true });
          } else if (place !== null) {
            this.#placeAtDayUnit(spaceId, [tabId], place.index, tabId);
          }
          this.#linkWhereItLands(tabId, anchorId);
        },
      });
    } catch (error) {
      if (error === gone) return;
      throw error;
    }
    this.#onChange();
  }

  /** The rule a bring-down ends with: in a space (anything but Home's loose one), the page is linked to its entry; in Home, not. */
  #linkWhereItLands(tabId: string, anchorId: string): void {
    const group = tabGroupOf([...this.#tabGroups.values()], tabId);
    this.#setLink(tabId, group !== null && group.loose !== true ? anchorId : null);
  }

  /**
   * What a space going holds of the person's — its Stack's items, its
   * conversation — moved into the space taking its tabs
   * (BrowserControllerHooks.moveGroupHoldings, main/spaces moveSpaceHoldings):
   * a merge, a page's space brought whole into another. Throws, moving
   * nothing, when the target's Stack cannot take it. No hook (a unit test,
   * the cloud host): nothing to move.
   */
  #moveHoldings(fromGroupId: string, intoGroupId: string, title = this.#tabGroups.get(intoGroupId)?.title ?? ""): void {
    this.#hooks.moveGroupHoldings?.(fromGroupId, intoGroupId, title);
  }

  /**
   * One space merged into another (TabGroupCommand `merge`; docs/spaces.md
   * §1, "Merging spaces"; since 2026-10-14), in one publish: what it holds
   * moves first (#moveHoldings: its Stack's items — refused whole, nothing
   * changed, when the target's cannot take them — and its conversation if
   * the target has none), then its tabs join the target at its end, in
   * order, as tabs the person brought (`manual`: the target is theirs, its
   * name and colour kept), and it is gone: dropped, not archived — nothing of
   * it is left to restore. Current, the target is current after it, on the
   * tab in use (which went with it; with none, the target's tab used last
   * comes up, as a space chosen does). Refused (a no-op) for the same space,
   * a loose tab's either side, a page's as the one going (canMergeSpaces),
   * one gone or two Profiles. Into a page's space the tabs join beside its
   * page, which stays its entry's; Tidy's favorites reset may take that space
   * whole later (docs/tab-tidy.md §3.7) unless it holds a Stack or a
   * conversation, as any page's space with tabs beside it. Returns the tabs
   * that moved.
   */
  #mergeTabGroups(groupId: string, into: string): string[] {
    const source = this.#tabGroups.get(groupId);
    const target = this.#tabGroups.get(into);
    const spaceId = this.#spaceOf(groupId);
    if (source === undefined || target === undefined || !canMergeSpaces(source, target) || spaceId === null || this.#spaceOf(into) !== spaceId) return [];
    // A space a desk turn is working in (holdGroup) stays while it works: its scope and what it saves name it (2026-10-14,
    // a review's P2). Merging INTO it only adds tabs to it.
    if (this.#heldGroups.has(groupId)) throw new Error(`The agent is working in “${source.title.trim() || DEFAULT_TAB_GROUP_TITLE}”: merge it once it's done.`);
    const wasCurrent = this.currentGroupId(spaceId) === groupId;
    return this.#withPublishHeld(() => {
      this.#moveHoldings(groupId, into, target.title);
      const moved = this.addToTabGroup(into, source.tabIds, { byPerson: true });
      // (Nothing to bring — an empty space with only a Stack — the target is the person's all the same.)
      const now = this.#tabGroups.get(into);
      if (now !== undefined && moved.length === 0) this.#tabGroups.set(into, asPersons(now));
      this.#namingAsks.delete(groupId);
      this.#dropGroup(groupId);
      if (wasCurrent) this.#setCurrentGroup(spaceId, into);
      this.#onChange();
      return moved;
    });
  }

  /** The latest ask for each space's name (#nameTabGroup): an older one's answer is for tabs it no longer holds. */
  readonly #namingAsks = new Map<string, object>();

  /**
   * Ask for a name for a group made without one. The group is marked
   * `naming` while the model thinks — the row says so rather than showing a
   * placeholder — and takes the name only if it is still waiting for it, and
   * for this ask: a person who renamed it meanwhile, or closed it, has had
   * the last word, and a space gone back to Home and grown again since has
   * asked afresh for the tabs it holds now (2026-10-13).
   */
  #nameTabGroup(group: TabGroupInfo): void {
    const tabs = group.tabIds.flatMap((tabId) => {
      const info = this.#tabInfo(tabId);
      return info === null || isShellPageUrl(info.url) ? [] : [{ title: info.title, url: info.url }];
    });
    const spaceId = this.#spaceOf(group.id);
    const existing = this.tabGroups(spaceId ?? undefined).filter((other) => other.id !== group.id).map((other) => other.title);
    const asking = tabs.length === 0 ? null : (this.#hooks.nameTabGroup?.(tabs, existing) ?? null);
    // (An older ask still out is for tabs it no longer holds, whether or not this one is made.)
    this.#namingAsks.delete(group.id);
    if (asking === null) return;
    const ask = {};
    this.#namingAsks.set(group.id, ask);
    this.#tabGroups.set(group.id, { ...group, naming: true });
    void asking
      .catch(() => null)
      .then((name) => {
        if (this.#namingAsks.get(group.id) !== ask) return;
        this.#namingAsks.delete(group.id);
        const current = this.#tabGroups.get(group.id);
        if (current === undefined || current.naming !== true) return;
        this.#tabGroups.set(group.id, { ...current, naming: false, ...(name === null ? {} : { title: tabGroupTitle(name) }) });
        this.#onChange();
      });
  }

  /** What a tab is, as the archive keeps it: what a restart would have kept. */
  #archivedTabOf(tabId: string): ArchivedTab | null {
    const info = this.#tabInfo(tabId);
    if (info === null) return null;
    const live = this.#tabs.get(tabId);
    const history = durableTabHistory(
      live !== undefined ? (captureTabHistory(live.view.webContents, false) ?? live.history) : (this.#dormantTabs.get(tabId)?.history ?? null),
    );
    const resume = this.#pageResume.get(tabId);
    return {
      title: info.title,
      url: info.url,
      faviconUrl: info.faviconUrl,
      lastActiveAt: info.lastActiveAt,
      ...(history === null ? {} : { history }),
      ...(resume?.url === info.url ? { resume } : {}),
    };
  }

  /**
   * Close a whole space and hand back what it was, for the archive (§3.5) —
   * an empty one too (since 2026-10-09), which is filed as the space alone
   * (ArchivedGroupEntry.groupId keeps its Stack and conversation reachable).
   * The space in front passes the desk on first (#passFrom), so it never
   * flickers through one of its tabs; then pages out of sight go first and
   * quietly, so the surface changes once. `persons`: it was the person's
   * (isPersonsGroup) as it closed — an empty one that was not (main's fresh
   * space) is not worth an entry. A space grown from a Home tab for them
   * (`grown`) is handed back as theirs (`manual`): filed so, it comes back
   * from the archive theirs, not as one Tidy made and may archive.
   */
  async closeTabGroup(
    groupId: string,
    guard?: { ownTurn?: boolean; unattended?: boolean; absent?: boolean },
  ): Promise<{ group: TabGroupInfo; spaceId: string; tabs: ArchivedTab[]; persons: boolean } | null> {
    let group = this.#tabGroups.get(groupId);
    const spaceId = this.#spaceOf(groupId);
    if (group === undefined || spaceId === null) return null;
    const persons = this.#isPersons(group);
    if (this.currentGroupId(spaceId) === groupId) await this.#passFrom(spaceId, groupId);
    // `guard`: a close nobody pressed (main/space-closing.ts), asked again now that the desk has passed on — a page
    // may have gone to an address the archive does not keep, or begun to be recorded, meanwhile. Refused here,
    // nothing is closed: null, as takeGroupAway answers. (The person's own close is asked nothing.)
    if (guard !== undefined) {
      const now = this.#tabGroups.get(groupId);
      if (this.#shutDown || now === undefined || this.awayBlock(groupId, guard) !== null || this.closeUnkept(groupId) !== null) return null;
      group = now;
    }
    this.#dropGroup(groupId);
    const members = group.tabIds.filter((tabId) => this.#tabInfo(tabId) !== null);
    const tabs = members.flatMap((tabId) => {
      const tab = this.#archivedTabOf(tabId);
      return tab === null || isShellPageUrl(tab.url) ? [] : [tab];
    });
    const visible = new Set(this.#visibleTabIds());
    for (const tabId of members) if (!visible.has(tabId)) this.#discardTab(tabId);
    for (const tabId of members) if (visible.has(tabId)) await this.closeTab(tabId, { force: true });
    this.#onChange();
    return { group: group.grown === true ? asPersons(group) : group, spaceId, tabs, persons };
  }

  /**
   * The tab of a space the archive would not keep were the space closed now — its title, "" when it has none — or
   * null when it keeps them all. The archive's file reads a tab back by its own rule (sanitizeArchivedTab): an
   * address longer than it keeps, a blank page, a `blob:` one is dropped there, its page long closed, and Undo
   * could not return it. So a close nobody pressed asks first (main/space-closing.ts); the person's own is theirs.
   * (A shell page — Home, a note — is no page to keep: closeTabGroup leaves it out, and nothing of it is lost.)
   */
  closeUnkept(groupId: string): string | null {
    const group = this.#tabGroups.get(groupId);
    if (group === undefined) return null;
    for (const tabId of group.tabIds) {
      const info = this.#tabInfo(tabId);
      if (info === null || isShellPageUrl(info.url)) continue;
      if (sanitizeArchivedTab({ title: info.title, url: info.url, faviconUrl: info.faviconUrl, lastActiveAt: info.lastActiveAt }, { files: true }) === null) return info.title;
    }
    return null;
  }

  /* --------------------------------- away --------------------------------- */
  // docs/primitives.md §2 — which spaces are away, who sent them and when they
  // are due back is main/away-spaces.ts; these are the two things only the
  // owner of the tabs can do for it.

  /** A space (tab group) of some Profile is here, on the rail or in Home: an away one is not. */
  hasTabGroup(groupId: string): boolean {
    return this.#tabGroups.has(groupId);
  }

  /** The Profile (Space) a space here is in, or null. */
  profileOfTabGroup(groupId: string): string | null {
    return this.#spaceOf(groupId);
  }

  /**
   * Why a space cannot be sent away now, or null: it is not a drawn space
   * (a Home tab's, a page's), guests are watching it, or one of its pages
   * shares the screen or is being recorded — each would end without a word
   * to whoever is on the other side of it — or the agent is at work in it.
   */
  awayBlock(groupId: string, options: { ownTurn?: boolean; unattended?: boolean; absent?: boolean } = {}): AwayRefusal | null {
    const group = this.#tabGroups.get(groupId);
    if (group === undefined || this.#spaceOf(groupId) === null) return "unknown";
    if (group.loose === true || group.anchorId !== undefined) return "notASpace";
    // A desk turn works in it (holdGroup): its pages are not taken from under the agent — unless the turn asking is
    // that one (`ownTurn`: the agent sending away the space it was asked to, from inside it).
    if ((this.#heldGroups.get(groupId) ?? 0) > (options.ownTurn === true ? 1 : 0)) return "working";
    if (this.#liveGroupId === groupId || group.tabIds.some((tabId) => this.#liveHeld.has(tabId))) return "live";
    if (group.tabIds.some((tabId) => this.#screenShares.has(tabId))) return "sharing";
    if (group.tabIds.some((tabId) => this.#extensionHeld.has(tabId))) return "recording";
    // More tabs than are read back of one space, from the away file as from the archive: the rest would be dropped as
    // the space was filed, their pages already gone. Refused before anything moves.
    if (group.tabIds.length > MAX_TABS_KEPT_OF_A_SPACE) return "tooMany";
    // Code asking with nobody there (an extension's trigger, docs/primitives.md §3) is refused what the person's own
    // press is not: the space they are in, one that is playing, and one whose terminal would end with it. (`absent`:
    // main can see that nobody is at the Mac — its screen locked, or idle as the trigger in hand says — so the space
    // in front is in front of no one.)
    if (options.unattended === true) {
      const spaceId = this.#spaceOf(groupId);
      if (options.absent !== true && spaceId !== null && spaceId === this.activeSpaceId() && this.currentGroupId(spaceId) === groupId) return "inFront";
      if (group.tabIds.some((tabId) => this.#media.has(tabId))) return "playing";
      if (group.tabIds.some((tabId) => isTerminalUrl(this.#tabInfo(tabId)?.url ?? ""))) return "terminal";
    }
    return null;
  }

  /**
   * Take a space out of the window whole and hand back what it was, as the
   * session would have kept it (a DurableSpaceSession of that one space):
   * its tabs under their own ids, in its order, with their stacks, their
   * checkpoints and their links to favorites — so putGroupBack makes it the
   * same space again. The space in front passes the desk on first
   * (#passFrom), as a closed one does; its pages then go quietly: no
   * "recently closed" (they are not closed), no successor to choose. It is
   * handed back as the person's (asPersons): a space someone sent away is
   * one they keep, and Tidy must not file it the minute it is back for
   * having been idle all the while. Null when it cannot go (awayBlock).
   */
  async takeGroupAway(groupId: string, options: { ownTurn?: boolean; unattended?: boolean; absent?: boolean } = {}): Promise<{ spaceId: string; held: DurableSpaceSession } | null> {
    // (A window that has closed writes its session no more: nothing is taken out of one, or put back into it.)
    if (this.#shutDown || this.awayBlock(groupId, options) !== null) return null;
    const spaceId = this.#spaceOf(groupId);
    if (spaceId === null) return null;
    if (this.currentGroupId(spaceId) === groupId) await this.#passFrom(spaceId, groupId);
    // (Read again: the desk passing woke a page, and anything may have moved meanwhile.)
    const group = this.#tabGroups.get(groupId);
    if (this.#shutDown || group === undefined || this.awayBlock(groupId, options) !== null) return null;
    const { members, held } = this.#heldOf(group, spaceId, true);
    // (Every tab of it, or none: one the file would not read back is not taken with the rest — awayUnkept.)
    if (firstUnkept(held, heldSpace(held, spaceId, groupId)) !== null) return null;
    // Nowhere for the desk to pass to (no other tab, no room for a fresh space): nothing is left in use, and the
    // reconcile that follows settles a current space now that this one has made room.
    if (this.#activeTabId !== null && members.includes(this.#activeTabId)) {
      this.#deactivate();
      this.#layout = { views: [] };
      this.#applyLayout();
    }
    this.#dropGroup(groupId);
    for (const tabId of members) this.#discardTab(tabId);
    this.#onChange();
    this.persistSession();
    return { spaceId, held };
  }

  /**
   * A space as the session would keep it — the slice takeGroupAway hands over: its tabs under their own ids, in its
   * order, with their stacks (`fresh`: read from their pages now, as a close reads them), and the space itself as
   * the person's. `members`: the tabs it is made of here.
   */
  #heldOf(group: TabGroupInfo, spaceId: string, fresh: boolean): { members: string[]; held: DurableSpaceSession } {
    const members = group.tabIds.filter((tabId) => {
      const info = this.#tabInfo(tabId);
      return this.#canHold(group, info) && info.spaceId === spaceId;
    });
    const tabs = members.flatMap((tabId) => {
      const tab = this.#durableTabOf(tabId, fresh);
      return tab === null ? [] : [tab];
    });
    const kept = new Set(tabs.map((tab) => tab.id));
    const recentTabIds = (this.#recentTabIdsBySpace.get(spaceId) ?? []).filter((tabId) => kept.has(tabId));
    const { beforeUnit: _beforeUnit, naming: _naming, ...rest } = asPersons(group);
    const held: DurableSpaceSession = {
      tabs,
      activeTabId: mostRecentTab([...kept], recentTabIds, (tabId) => this.#tabInfo(tabId)?.lastActiveAt ?? 0) ?? null,
      recentTabIds,
      splitGroups: [],
      tabGroups: [{ ...rest, tabIds: tabs.map((tab) => tab.id), open: false }],
    };
    return { members, held };
  }

  /**
   * The tab of a space that would not be kept were the space sent away now — its title, "" when it has none — or
   * null when every tab would be. The away file reads a space back as the session reads one (heldSpace): a page no
   * relaunch reopens (an address longer than the session keeps, a blank page, a `blob:` one) is dropped there, and
   * its page would be closed already. So a send asks first, and says which tab.
   */
  awayUnkept(groupId: string): string | null {
    const group = this.#tabGroups.get(groupId);
    const spaceId = this.#spaceOf(groupId);
    if (group === undefined || spaceId === null) return null;
    const { held } = this.#heldOf(group, spaceId, false);
    return firstUnkept(held, heldSpace(held, spaceId, groupId))?.title ?? null;
  }

  /**
   * Put a space taken away back in its Profile, as itself: its tabs asleep
   * under the ids they had (each wakes with its stack and checkpoint when it
   * is next shown), the space under its own id, at the end of the rail. An
   * entry's page that the entry has since opened elsewhere comes back a
   * plain tab (./spaces claimIncomingEntries: one page per entry). Nothing
   * is brought in front: whoever asked chooses that. The session's save is
   * only scheduled: a caller holding the one other copy asks `sessionWritten`
   * before it forgets that copy. Null, nothing changed, when the Profile is
   * gone, has no room for another space (hasRoomForSpace), or a space of
   * that id is here already.
   */
  putGroupBack(spaceId: string, held: DurableSpaceSession): TabGroupInfo | null {
    const group = held.tabGroups?.[0];
    // (Shut down: this window's session has had its last write, and what was put back now would be in no file.)
    if (this.#shutDown || group === undefined || this.#tabGroups.has(group.id) || !this.hasRoomForSpace(spaceId)) return null;
    const entriesOpen = new Set(
      this.#spaceTabIds(spaceId).flatMap((tabId) => {
        const info = this.#tabInfo(tabId);
        return [info?.anchorId ?? null, info?.linkedAnchorId ?? null].filter((anchorId): anchorId is string => anchorId !== null);
      }),
    );
    const incoming = claimIncomingEntries(
      held.tabs.filter((tab) => this.#tabInfo(tab.id) === null && tab.anchorId === null),
      entriesOpen,
    );
    const added = new Set<string>();
    for (const tab of incoming) {
      added.add(tab.id);
      if (tab.resume) this.#pageResume.set(tab.id, tab.resume);
      this.#dormantTabs.set(tab.id, {
        info: {
          id: tab.id,
          spaceId,
          title: tab.title,
          url: tab.url,
          faviconUrl: tab.faviconUrl,
          loading: false,
          canGoBack: false,
          canGoForward: false,
          kind: "human",
          runId: null,
          anchorId: null,
          ...(tab.linkedAnchorId === undefined ? {} : { linkedAnchorId: tab.linkedAnchorId }),
          ...(tab.extensionId === undefined ? {} : { extensionId: tab.extensionId }),
          lifecycle: "suspended",
          lastActiveAt: tab.lastActiveAt,
          unlisted: false,
        },
        history: tab.history ?? null,
      });
      this.#tabOrder.push(tab.id);
    }
    const back: TabGroupInfo = { ...group, tabIds: group.tabIds.filter((tabId) => added.has(tabId)) };
    this.#putGroup(back, spaceId);
    // Used before whatever the Profile has used since: they join the end of its recents.
    const recents = this.#recentTabIdsBySpace.get(spaceId) ?? [];
    this.#recentTabIdsBySpace.set(spaceId, [...recents, ...held.recentTabIds.filter((tabId) => added.has(tabId) && !recents.includes(tabId))]);
    this.#onChange();
    this.persistSession();
    return this.#tabGroups.get(back.id) ?? null;
  }

  /**
   * Whether a Profile's session would keep `coming` more tabs beside the ones it has: a Profile's tabs are read back
   * two hundred at most (MAX_RESTORED_TABS_PER_SPACE — a save is read as a launch reads it), the first two hundred
   * in their order, and a space put back joins the end. Past that its tabs would be written nowhere, and gone at
   * the next launch with the copy they came from let go: a space away stays away, and one filed stays filed, until
   * tabs are closed. False once shut down: this window's session has had its last write.
   */
  hasRoomForTabs(spaceId: string, coming: number): boolean {
    if (this.#shutDown) return false;
    const here = this.#spaceTabIds(spaceId).filter((tabId) => {
      const info = this.#tabInfo(tabId);
      return info !== null && info.kind === "human" && !info.unlisted;
    }).length;
    return here + coming <= MAX_RESTORED_TABS_PER_SPACE;
  }

  /**
   * Write the session as it is now, and say whether it reached the disk.
   * False — a disk that is full, a folder that cannot be written — means
   * what the window holds is in memory alone: a restart would read the last
   * session that was written, so whoever keeps another copy of something now
   * in the session (an away space just put back) keeps it until this says yes.
   * After shutdown: whether the session's last write did.
   */
  sessionWritten(): boolean {
    if (this.#shutDown) return this.#writtenAtShutDown;
    this.persistSession();
    return this.#tabSessionStore.flush();
  }

  /** A listed tab as the session keeps it — `fresh`: its stack read from its page now, if it has one, as a close reads it. */
  #durableTabOf(tabId: string, fresh = false): DurableTab | null {
    const info = this.#tabInfo(tabId);
    if (info === null || info.kind !== "human" || info.unlisted) return null;
    const live = this.#tabs.get(tabId);
    const history = durableTabHistory(
      fresh && live !== undefined ? (captureTabHistory(live.view.webContents, false) ?? live.history) : (live?.history ?? this.#dormantTabs.get(tabId)?.history ?? null),
    );
    const resume = this.#pageResume.get(info.id);
    return {
      id: info.id,
      spaceId: info.spaceId,
      title: info.title,
      url: info.url,
      faviconUrl: info.faviconUrl,
      anchorId: info.anchorId,
      ...(info.linkedAnchorId === undefined ? {} : { linkedAnchorId: info.linkedAnchorId }),
      // (This Mac's file alone keeps it: the synced restore point drops an extension's page.)
      ...(info.extensionId === undefined ? {} : { extensionId: info.extensionId }),
      lastActiveAt: info.lastActiveAt,
      ...(history === null ? {} : { history }),
      ...(resume?.url === info.url ? { resume } : {}),
    };
  }

  /* --------------------------------- tidy --------------------------------- */
  // docs/tab-tidy.md — the run itself is main/tab-tidy.ts; these are the
  // things only the owner of the tabs can do for it.

  /**
   * What Tidy may look at in a Space. A loose tab is a day tab in no tab
   * group and no split; one in view, playing, loading, or never yet seen can
   * be grouped but is never `eligible` to be archived. A stale blank page is
   * not worth a model's attention or a place in the archive: it is reported
   * apart, to be closed.
   */
  tidyCandidates(spaceId: string, now: number, idleMs: number): {
    tabs: TidyTabCandidate[];
    groups: TidyGroupCandidate[];
    idleAutoGroupIds: string[];
    staleHomeTabIds: string[];
  } {
    const visible = new Set(this.activeSpaceId() === spaceId ? this.#visibleTabIds() : []);
    // (A terminal is never idle: its shell may be serving, building or waiting, and archiving it would end it.)
    const idle = (info: BrowserTabInfo): boolean =>
      idleMs > 0 && info.lastActiveAt > 0 && now - info.lastActiveAt >= idleMs && !visible.has(info.id) && !this.#media.has(info.id) && !info.loading && info.runId === null && !isTerminalUrl(info.url) && !this.#extensionHeld.has(info.id);
    // Never the space in front, nor a space that is the person's (docs/spaces.md §1, "Tidy"; ./spaces tidyReach).
    const reach = this.#tidyReach(spaceId);
    const current = this.currentGroupId(spaceId);
    const groups = this.tabGroups(spaceId);
    // (A page's group's tabs are its entry's until the favorites reset: theirs is favoriteGroupsDue.)
    const grouped = new Set([...groups, ...this.anchorTabGroups(spaceId)].flatMap((group) => group.tabIds));
    const tabs: TidyTabCandidate[] = [];
    const staleHomeTabIds: string[] = [];
    for (const tabId of this.#spaceTabIds(spaceId)) {
      const info = this.#tabInfo(tabId);
      // (Skipped outright, not just kept from the archive: the model regroups none of them either. Nor an extension's page.)
      if (!this.#groupable(info) || grouped.has(tabId) || info.runId !== null || reach.spareTabIds.has(tabId) || isExtensionTab(info) || this.#extensionHeld.has(tabId)) continue;
      if (isHomeUrl(info.url)) {
        if (idle(info)) staleHomeTabIds.push(tabId);
        continue;
      }
      // The daily brief is the shell's own page: nothing for the model to
      // sort, and not the person's browsing to describe to it.
      if (isShellPageUrl(info.url)) continue;
      tabs.push({ id: tabId, title: info.title, url: info.url, lastActiveAt: info.lastActiveAt, eligible: idle(info) });
    }
    return {
      tabs,
      // (The space in front takes no tab from Tidy: it is the person's to change while they are in it.)
      groups: groups.filter((group) => group.id !== current).map((group) => ({ id: group.id, title: group.title, tabCount: group.tabIds.length })),
      idleAutoGroupIds: groups
        // (Tidy's own: not a space grown from a Home tab, which was made for the person — isTidysGroup.)
        .filter((group) => isTidysGroup(group) && group.tabIds.length > 0 && !reach.spareGroupIds.has(group.id) && group.tabIds.every((tabId) => {
          const info = this.#tabInfo(tabId);
          return info !== null && idle(info);
        }))
        .map((group) => group.id),
      staleHomeTabIds,
    };
  }

  /** What Tidy may not touch in a Profile (Space): ./spaces tidyReach over its spaces, its current one, the person's, the desk's windows and the space shared live. */
  #tidyReach(spaceId: string): ReturnType<typeof tidyReach> {
    return tidyReach(this.#spaceTabGroups(spaceId), this.currentGroupId(spaceId), (group) => this.#isPersons(group), this.#desk?.tabIds ?? [], this.#liveGroupId);
  }

  /**
   * Close tabs for the archive and say what each was and where it sat. No
   * "recently closed", no successor to choose: a tab in view, playing, or
   * owned by a run is refused here too, whatever the plan said.
   */
  archiveTabs(tabIds: readonly string[]): Array<{ tabId: string; index: number; tab: ArchivedTab }> {
    const visible = new Set(this.#visibleTabIds());
    const reach = new Map<string, Set<string>>();
    const spared = (info: BrowserTabInfo): boolean => {
      let tabs = reach.get(info.spaceId);
      if (tabs === undefined) reach.set(info.spaceId, (tabs = this.#tidyReach(info.spaceId).spareTabIds));
      return tabs.has(info.id);
    };
    const archived: Array<{ tabId: string; index: number; tab: ArchivedTab }> = [];
    for (const tabId of tabIds) {
      const info = this.#tabInfo(tabId);
      // (The last line: a tab of the space in front, or a loose tab whose space is the person's, never goes; nor a terminal.)
      if (!this.#groupable(info) || visible.has(tabId) || this.#media.has(tabId) || info.runId !== null || spared(info) || isTerminalUrl(info.url) || isExtensionTab(info) || this.#extensionHeld.has(tabId)) continue;
      const tab = this.#archivedTabOf(tabId);
      if (tab === null) continue;
      archived.push({ tabId, index: this.#spaceTabIds(info.spaceId).indexOf(tabId), tab });
      this.#discardTab(tabId);
    }
    return archived;
  }

  /**
   * Bring archived tabs back as sleeping tabs — instant, and each wakes with
   * its stack and checkpoint when it is next shown. `indexes` puts each where
   * it sat in the Space's row (an Undo); without it they join the end.
   */
  restoreArchivedTabs(spaceId: string, tabs: readonly ArchivedTab[], indexes?: readonly number[]): string[] {
    if (this.#spaceStore.get(spaceId) === null) return [];
    return tabs.map((tab, i) => {
      const id = randomUUID();
      if (tab.resume) this.#pageResume.set(id, tab.resume);
      this.#dormantTabs.set(id, {
        info: {
          id,
          spaceId,
          title: tab.title,
          url: tab.url,
          faviconUrl: tab.faviconUrl,
          loading: false,
          canGoBack: false,
          canGoForward: false,
          kind: "human",
          runId: null,
          anchorId: null,
          lifecycle: "suspended",
          lastActiveAt: Date.now(),
          unlisted: false,
        },
        history: tab.history ?? null,
      });
      const before = indexes === undefined ? undefined : this.#spaceTabIds(spaceId)[indexes[i] ?? Number.MAX_SAFE_INTEGER];
      if (before === undefined) this.#tabOrder.push(id);
      else this.#tabOrder.splice(this.#tabOrder.indexOf(before), 0, id);
      return id;
    });
  }

  /**
   * Send favorites that wandered back to their address (§3.7). The tab is put
   * to sleep and re-addressed rather than navigated: nothing loads until the
   * favorite is next opened, and the page it was on stays one Back away.
   */
  async resetFavoriteTabs(
    spaceId: string,
    homeOf: (anchorId: string) => { url: string; title: string } | null,
    now: number,
    minIdleMs: number,
  ): Promise<Array<{ tabId: string; url: string; title: string; history: TabHistory | null }>> {
    const visible = new Set(this.activeSpaceId() === spaceId ? this.#visibleTabIds() : []);
    // Never the current space's, a space's that is the person's, nor a window on the desk, asleep or not (./spaces
    // tidyReach): until 2026-10-09 every desk window was awake and suspendTab's refusal kept them; a minimized one is
    // dormant now, and would come back at the favorite's address.
    const kept = this.#tidyReach(spaceId).keepAddressTabIds;
    const reset: Array<{ tabId: string; url: string; title: string; history: TabHistory | null }> = [];
    for (const tabId of this.#spaceTabIds(spaceId)) {
      const info = this.#tabInfo(tabId);
      if (info === null || info.anchorId === null || info.kind !== "human" || info.runId !== null || kept.has(tabId) || this.#extensionHeld.has(tabId)) continue;
      if (visible.has(tabId) || this.#media.has(tabId) || now - info.lastActiveAt < minIdleMs) continue;
      const home = homeOf(info.anchorId);
      if (home === null || sameAddress(info.url, home.url)) continue;
      if (this.#tabs.has(tabId)) await this.suspendTab(tabId);
      const dormant = this.#dormantTabs.get(tabId);
      if (dormant === undefined) continue;
      reset.push({ tabId, url: dormant.info.url, title: dormant.info.title, history: dormant.history });
      const stack = dormant.history ?? { entries: [{ url: dormant.info.url, title: dormant.info.title }], index: 0 };
      const entries = [...stack.entries.slice(0, stack.index + 1), { url: home.url, title: home.title }];
      dormant.history = { entries, index: entries.length - 1 };
      dormant.info = { ...dormant.info, url: home.url, title: home.title || dormant.info.title };
      this.#pageResume.delete(tabId);
    }
    return reset;
  }

  /**
   * The favorites' groups the reset may take now (docs/tab-tidy.md §3.7): a
   * favorite's (or preset's) page's group holding more than its page, every
   * tab of it out of view, silent, settled and left alone for `minIdleMs`.
   * `idle`: every one of them past the archive age too — the group goes to
   * the archive; otherwise it comes down into the day's tabs. A pin's group
   * is never reset, nor the space in front, nor one that is the person's
   * (./spaces tidyReach: its Stack, its conversation — Tidy leaves it whole;
   * until 2026-10-09 it was brought down).
   */
  favoriteGroupsDue(spaceId: string, isFavorite: (anchorId: string) => boolean, now: number, idleMs: number, minIdleMs: number): Array<{ groupId: string; idle: boolean }> {
    const visible = new Set(this.activeSpaceId() === spaceId ? this.#visibleTabIds() : []);
    const spared = this.#tidyReach(spaceId).spareGroupIds;
    return this.anchorTabGroups(spaceId).flatMap((group) => {
      if (group.tabIds.length < 2 || spared.has(group.id) || !isFavorite(group.anchorId!)) return [];
      const members = group.tabIds.map((tabId) => this.#tabInfo(tabId));
      // (Nor an extension's page, as archiveTabs: the archive has no place for one, and Tidy never discards an editor.)
      const settled = members.every(
        (info) =>
          info !== null && !visible.has(info.id) && !this.#media.has(info.id) && !info.loading && info.runId === null && !isExtensionTab(info) && !this.#extensionHeld.has(info.id) && now - info.lastActiveAt >= minIdleMs,
      );
      if (!settled) return [];
      // (Holding a terminal, it is never idle: it comes down instead of going to the archive, which would end the shell.)
      const idle = idleMs > 0 && members.every((info) => info !== null && info.lastActiveAt > 0 && now - info.lastActiveAt >= idleMs && !isTerminalUrl(info.url));
      return [{ groupId: group.id, idle }];
    });
  }

  /**
   * A page's group goes to the archive whole, its page with it — or none of
   * it, a tab of it being in view, playing or a run's — and its entry is
   * left closed. What each was and where it sat, as archiveTabs says.
   */
  archivePageGroup(groupId: string): { anchorId: string; pageTabId: string; tabs: Array<{ tabId: string; index: number; tab: ArchivedTab }> } | null {
    const group = this.#tabGroups.get(groupId);
    if (group?.anchorId === undefined) return null;
    const spaceId = this.#spaceOf(groupId);
    if (spaceId === null || this.currentGroupId(spaceId) === groupId || this.#isPersons(group)) return null;
    const visible = new Set(this.#visibleTabIds());
    const members = group.tabIds.map((tabId) => this.#tabInfo(tabId));
    // (Nor a terminal: archiving ends its shell — docs/terminal.md §2.)
    if (members.some((info) => info === null || !this.#canHold(group, info) || visible.has(info.id) || this.#media.has(info.id) || info.runId !== null || isTerminalUrl(info.url) || this.#extensionHeld.has(info.id))) return null;
    const pageTabId = members.find((info) => info?.anchorId === group.anchorId)?.id;
    if (pageTabId === undefined) return null;
    const tabs = members.flatMap((info) => {
      const tab = info === null ? null : this.#archivedTabOf(info.id);
      return info === null || tab === null ? [] : [{ tabId: info.id, index: this.#spaceTabIds(info.spaceId).indexOf(info.id), tab }];
    });
    for (const { tabId } of tabs) this.#discardTab(tabId);
    return { anchorId: group.anchorId, pageTabId, tabs };
  }

  /**
   * A page's group comes down into the day's tabs, after the last of them:
   * its page lets go of its entry, which is left closed, and the group is a
   * group like any other, named from its tabs.
   */
  bringDownPageGroup(groupId: string): { anchorId: string; pageTabId: string } | null {
    const group = this.#tabGroups.get(groupId);
    const spaceId = this.#spaceOf(groupId);
    if (group?.anchorId === undefined || spaceId === null) return null;
    const page = group.tabIds.map((tabId) => this.#tabInfo(tabId)).find((info) => info?.anchorId === group.anchorId);
    if (page == null) return null;
    this.setAnchor(page.id, null);
    this.#reconcileTabGroups();
    const now = this.#tabGroups.get(groupId);
    if (now !== undefined) this.#placeAtDayUnit(spaceId, now.tabIds, Number.MAX_SAFE_INTEGER, now.loose === true ? (now.tabIds[0] ?? "") : tabGroupUnitId(now.id));
    return { anchorId: group.anchorId, pageTabId: page.id };
  }

  /** Undo of the two above: the tab is its entry's page again, leading the group — unless the entry has another page by now. */
  leadGroup(groupId: string, tabId: string, anchorId: string): void {
    const group = this.#tabGroups.get(groupId);
    const info = this.#tabInfo(tabId);
    if (group === undefined || info === null || !group.tabIds.includes(tabId)) return;
    // (Another page of it by now — its own, or one brought into a space and linked to it.)
    if (this.#spaceTabIds(info.spaceId).some((other) => this.#tabInfo(other)?.anchorId === anchorId || (other !== tabId && this.#tabInfo(other)?.linkedAnchorId === anchorId))) return;
    const { loose: _loose, grown: _grown, ...rest } = group;
    this.#tabGroups.set(groupId, { ...rest, title: DEFAULT_TAB_GROUP_TITLE, color: "gray", naming: false, anchorId });
    this.setAnchor(tabId, anchorId);
  }

  /** Undo of the above: a favorite still asleep at its home address goes back to where it had been. */
  restoreFavoriteTabs(previous: ReadonlyArray<{ tabId: string; url: string; title: string; history: TabHistory | null }>): void {
    for (const was of previous) {
      const dormant = this.#dormantTabs.get(was.tabId);
      if (dormant === undefined) continue;
      dormant.history = was.history;
      dormant.info = { ...dormant.info, url: was.url, title: was.title };
    }
  }

  /** A Space's tabs in row order — what a Tidy run records before it groups anything. */
  tabOrderOf(spaceId: string): string[] {
    return this.#spaceTabIds(spaceId);
  }

  /**
   * Put a Space's tabs back in a recorded order (Tidy's undo: forming a group
   * gathers its tabs, and dissolving it does not scatter them again). Tabs
   * the record does not know — opened since — follow, as new tabs do; ids it
   * names that are gone are skipped.
   */
  restoreTabOrder(spaceId: string, order: readonly string[]): void {
    const current = this.#spaceTabIds(spaceId);
    const here = new Set(current);
    const known = new Set(order);
    const next = [...new Set(order)].filter((tabId) => here.has(tabId));
    next.push(...current.filter((tabId) => !known.has(tabId)));
    const others = this.#tabOrder.filter((tabId) => !here.has(tabId));
    this.#tabOrder.splice(0, this.#tabOrder.length, ...others, ...next);
  }

  /** Tell everyone after a batch of the primitives above (they do not publish one by one). */
  commitTidy(): void {
    this.#applyLayout();
    this.#onChange();
    this.persistSession();
  }

  /**
   * A tab beside the one in use as a split view, and a tab out of one — the
   * web's (its host's own, docs/spaces.md §1). The desktop shows a space as
   * its desk; side by side is a tile. These answer an older shell's ask
   * with nothing (until 2026-10-09 they formed and unformed splits).
   */
  async splitWith(_tabId: string, _side: SplitSide): Promise<void> {}

  removeFromSplit(_tabId: string): void {}

  /** The pages on screen as the snapshot names them: the tab in use, or none (an empty space). */
  #visibleTabIds(): string[] {
    return this.#activeTabId === null ? [] : [this.#activeTabId];
  }

  /**
   * Make a tab the one in use — the one place it happens, so it is where
   * the current space follows (docs/spaces.md §2): the tab's space becomes
   * its Profile's current one, made now if the tab has none yet (a tab
   * made this instant), so a tab in use is always in the current space.
   * (Until 2026-10-09 it also brought up the tab's whole split view.)
   */
  #activateTab(tabId: string): void {
    const target = this.#tabs.get(tabId);
    if (target === undefined) return;
    this.#activationSerial += 1;
    this.#recentTabIdsBySpace.set(
      target.info.spaceId,
      recordTabVisit(
        this.#recentTabIdsBySpace.get(target.info.spaceId) ?? [],
        tabId,
      ),
    );
    const previousActiveTabId = this.#activeTabId;
    target.info.lastActiveAt = Date.now();
    target.info.lifecycle = "live";
    if (previousActiveTabId !== null && previousActiveTabId !== tabId)
      this.#cancelPasskeysForTab(previousActiveTabId);
    // Like Chrome, moving to another tab ends the fullscreen presentation;
    // the page's leave-html-full-screen then reveals the new selection.
    if (this.#fullscreenTabId !== null && this.#fullscreenTabId !== tabId)
      this.#exitHtmlFullscreen();
    this.#activeTabId = tabId;
    this.#lastActiveTabBySpace.set(target.info.spaceId, tabId);
    // A Glance is its tab's: another tab's goes down, this one's comes back.
    this.#settleGlances();
    // Chrome extensions hear `tabs.onActivated` (a Glance promoted, a hidden tab shown: told now, as a tab of the person's).
    const chromeContents = this.#chromeTabContents(target);
    if (chromeContents !== null) this.#hooks.chromeTabs!.selected(tabId, chromeContents);
    // (A tab no space may hold — the agent's, an unlisted one — leaves the current space as it was.)
    const space = this.#ensureSpaceFor(tabId);
    if (space !== null) this.#setCurrentGroup(target.info.spaceId, space.id);
    if (previousActiveTabId !== tabId) this.#settleBackgroundVideos();
    this.#emitBrowserControls();
  }

  /** A person's own page as Chrome extensions see tabs (the `chromeTabs` hook), or null for any other. */
  #chromeTabContents(tab: ManagedTab): WebContents | null {
    const { info } = tab;
    // (The host tells the library of it only while it shows a web page — never one of Pistachio's own surfaces.)
    if (this.#hooks.chromeTabs === undefined || info.kind !== "human" || info.hiddenFor !== undefined || info.unlisted || tab.extensionId !== null || tab.files || this.#tabs.get(info.id) !== tab)
      return null;
    const contents = tab.view.webContents as WebContents | undefined;
    return contents === undefined || contents.isDestroyed() ? null : contents;
  }

  setLayout(layout: BrowserLayout): void {
    // (Switch off, or a word that does not hold up: the boxes as they are, as before the switch.)
    if (layout.for !== undefined || layout.views.some((view) => view.follow !== undefined)) {
      const at = layout.for;
      const usable = RESIZE_MAIN_GEOMETRY && typeof at === "object" && at !== null && Number.isFinite(at.width) && Number.isFinite(at.height) && at.width > 0 && at.height > 0;
      layout = usable
        ? { ...layout, for: { width: at.width, height: at.height }, views: layout.views.map(({ tabId, bounds, follow }) => (isViewFollow(follow) ? { tabId, bounds, follow } : { tabId, bounds })) }
        : { ...(layout.stacked === undefined ? {} : { stacked: layout.stacked }), views: layout.views.map(({ tabId, bounds }) => ({ tabId, bounds })) };
    }
    const preview = this.#mediaPreview;
    // A tab back in a pane shows its own page again, not the sidebar's
    // picture of it.
    if (preview !== null && layout.views.some(({ tabId }) => tabId === preview.tabId))
      this.#clearMediaPreview();
    this.#layout = layout;
    // (Kept per tab: a window covered or minimized since is where main last drew it, for an extension's desk.state.)
    if (layout.stacked === true) for (const view of layout.views) this.#lastViewBoxes.set(view.tabId, view.bounds);
    this.#applyLayout();
    this.#restackViews();
  }

  /**
   * A stacked layout (the desk) may overlap its pages: put the shown ones in
   * the order it lists them, bottom to top. Re-adding a child view moves it
   * to the top without reloading it, so each is re-added in turn — only when
   * the order actually changed, which is a raise, not every frame of a drag.
   * The utility views then go back above them all.
   */
  #restackViews(): void {
    if (this.#layout.stacked !== true) {
      this.#stackedOrder = "";
      return;
    }
    const shown = this.#layout.views
      .map(({ tabId }) => this.#tabs.get(tabId))
      .filter((tab): tab is ManagedTab => tab !== undefined && tab.view.getVisible());
    const order = shown.map((tab) => tab.info.id).join(" ");
    let moved = false;
    if (order !== this.#stackedOrder) {
      this.#stackedOrder = order;
      if (shown.length >= 2) {
        for (const tab of shown) this.#window.contentView.addChildView(tab.view);
        moved = true;
      }
    }
    // The floating player over them all: a page shown since (one alone, or one created above it) is put under it.
    const preview = this.#mediaPreview === null ? undefined : this.#tabs.get(this.#mediaPreview.tabId);
    if (preview !== undefined) {
      const children = this.#window.contentView.children;
      const at = children.indexOf(preview.view);
      if (moved || shown.some((tab) => children.indexOf(tab.view) > at)) {
        this.#raiseMediaPreview(false);
        moved = true;
      }
    }
    if (moved) this.#onViewAdded();
  }

  /**
   * Over a desk, the media preview is the rail's floating player
   * (docs/desk.md, "Now playing"): it floats over the desk's pages, so it
   * goes above them — and the chrome views above it, the pip view's controls
   * among them — whenever they are put back in order.
   */
  #raiseMediaPreview(chrome = true): void {
    const preview = this.#mediaPreview;
    const tab = preview === null ? undefined : this.#tabs.get(preview.tabId);
    if (this.#layout.stacked !== true || tab === undefined || this.#window.isDestroyed()) return;
    this.#window.contentView.addChildView(tab.view);
    if (chrome) this.#onViewAdded();
  }

  // ── The desk (@pistachio/shell-contracts/desk) ──────────────────────────────

  /**
   * What the desk reports as it changes (@pistachio/shell-contracts/desk
   * DeskState): its windows, the grab key, masks and zooms, and which
   * windows it wants live. Null only as the shell tears its desk down (a
   * reload, a Profile switch's remount): the desk is the browser on the
   * desktop since 2026-10-09, and a malformed report is dropped before here
   * (index.ts), never read as "no desk" — that dropped every mask and zoom.
   * (DeskState.dock is no longer read: the dock is the sidebar, and the
   * engine reports null.)
   */
  /**
   * The windows the desk's last report wants live (DeskState.live: the one
   * in use and every one neither covered nor minimized; an older shell's
   * report, every window) are woken — the one in use first, the rest one at
   * a time as each paints (#pumpDeskWakes) — and shown, as any wake is, once
   * painted (#beginWake). The others stay asleep, drawn as placeholders
   * until raised or uncovered; the idle sweep never puts a desk window to
   * sleep (suspendTab). (Until 2026-10-09 every window was woken at once.)
   * A report about a space no longer in front — the desk still passing from
   * it, its windows flying home — wakes nothing: DeskState.groupId says
   * whose windows these are. Run on every report, and again when the space
   * in front becomes the one the last report named (#notifyCurrentGroup):
   * main may pass A → B → A before the shell draws B, the report sent in
   * between still says A, and the shell's next one is deduped — nothing
   * else would wake A's windows.
   */
  #queueDeskWakes(): void {
    const desk = this.#desk;
    const passing = desk?.groupId !== undefined && desk.groupId !== this.currentGroupId();
    const wanted = desk === null || passing ? [] : (desk.live ?? desk.tabIds);
    const inUse = this.#activeTabId;
    this.#deskWakeQueue = (inUse !== null && wanted.includes(inUse) ? [inUse, ...wanted.filter((tabId) => tabId !== inUse)] : wanted).filter(
      (tabId) => this.#dormantTabs.has(tabId) && tabId !== this.#deskWaking,
    );
    this.#pumpDeskWakes();
  }

  setDesk(state: DeskState | null): void {
    const tabIds = state === null ? [] : state.tabIds.slice(0, MAX_DESK_WINDOWS);
    this.#desk =
      state === null
        ? null
        : {
            tabIds,
            ...(state.live === undefined ? {} : { live: state.live.filter((tabId) => tabIds.includes(tabId)) }),
            ...(state.groupId === undefined ? {} : { groupId: state.groupId }),
            grab: state.grab,
            dockHover: state.dockHover === true,
            undoKey: state.undoKey === true,
            cycleKey: state.cycleKey === true,
            masks: state.masks ?? [],
            zoomed: state.zoomed ?? [],
          };
    // A page off the desk is no page of its: the pointer on it is on nothing of the desk's.
    const hovered = this.#deskHovered;
    if (hovered !== null && !(this.#desk?.tabIds.includes(hovered.tabId) ?? false)) this.#noteDeskHover(hovered.tabId, false);
    this.#queueDeskWakes();
    // Zooms first: a page masked as it leaves them (a window zoomed for its size, masked) has its zoom's emulation off
    // before its mask's override is set up.
    this.#syncDeskZooms(state?.zoomed ?? []);
    this.#syncDeskMasks(state?.masks ?? []);
    const desk = this.#desk;
    for (const tabId of [...this.#deskCursors.keys()]) {
      const tab = this.#tabs.get(tabId);
      if (tab === undefined) this.#deskCursors.delete(tabId);
      else if (desk === null || desk.grab === null || !desk.tabIds.includes(tabId)) this.#setDeskCursor(tab, null);
    }
    if (desk === null && this.#deskGrab !== null) this.#endDeskGrab("cancel");
    // The next desk starts from the keys as they are then, and hears of them afresh.
    if (desk === null) {
      this.#deskShiftHeld = false;
      this.#deskModifiers = [];
      this.#watchDeskKeys();
    }
    if (desk !== null && !this.#deskBlurWatch) {
      this.#deskBlurWatch = true;
      // Keys released outside the app are never seen: a window that loses
      // focus drops the grab cursor, and a press in progress is cancelled.
      this.#window.on("blur", () => {
        this.#deskKeyHeld = false;
        this.#noteDeskShift(false);
        // (None believed down: back in this window, the OS's word for them is taken afresh — #syncDeskKeys.)
        this.#deskModifiers = [];
        this.#watchDeskKeys();
        if (this.#deskGrab !== null) this.#endDeskGrab("cancel");
        for (const tabId of [...this.#deskCursors.keys()]) {
          const tab = this.#tabs.get(tabId);
          if (tab !== undefined) this.#setDeskCursor(tab, null);
        }
      });
    }
  }

  /**
   * A picture of a page asleep, for its space's tile's card on the rail
   * (RailSpaceCard), at most `width` device px wide: the tab is woken for
   * it (muted before its page loads), given its window's page size (`size`,
   * CSS px) by being drawn for a moment beneath a page in view — as a live
   * share's held pages are (#layOutHeldPage), scaled down to fit under it;
   * once one is up, if the card is over the only one (#previewCover) —
   * captured, and put back to sleep, so a look at a space never keeps its
   * pages awake on this Mac. One at a time, whoever asks (#previewing). Null
   * when it is awake already (captureTabStills is for those), will not wake
   * or lay out in time, or has nothing to picture. (Until 2026-10-21 the
   * card drew a sleeping page as its icon.)
   */
  previewTabStill(tabId: string, size: { width: number; height: number }, width: number): Promise<PaneStill | null> {
    const run = this.#previewing.then(() => this.#previewSleepingTab(tabId, size, width));
    this.#previewing = run.then(
      () => undefined,
      () => undefined,
    );
    return run.catch(() => null);
  }

  async #previewSleepingTab(tabId: string, size: { width: number; height: number }, width: number): Promise<PaneStill | null> {
    const dormant = this.#dormantTabs.get(tabId);
    // (One waking already is someone else's, and a window on the desk asleep — minimized — the desk's: both stay as they are.)
    if (
      dormant === undefined ||
      this.#wakeInFlight.has(tabId) ||
      this.#previewTakenUp(tabId) ||
      dormant.info.spaceId !== this.activeSpaceId() ||
      isShellPageUrl(dormant.info.url)
    )
      return null;
    const limit = Math.max(64, Math.min(MAX_DESK_STILL_WIDTH, Math.round(Number.isFinite(width) ? width : 0)));
    // Its view at once, its page loading after (so the person choosing it meanwhile waits for nothing).
    const waking = this.#ensureLiveTab(tabId, { awaitLoad: false, muted: true });
    const loaded = waking.then(async (up) => {
      if (up.pendingLoad !== null) await up.pendingLoad;
      return up;
    });
    // Taken up meanwhile — chosen, on the desk, held — it is the person's: heard at once, and the picture let go.
    let takenUp = false;
    let letGo: (value: null) => void = () => undefined;
    const lettingGo = new Promise<null>((done) => (letGo = done));
    const watch = setInterval(() => {
      if (!this.#previewTakenUp(tabId)) return;
      takenUp = true;
      clearInterval(watch);
      const up = this.#tabs.get(tabId);
      if (up !== undefined && !up.view.webContents.isDestroyed()) up.view.webContents.setAudioMuted(false);
      letGo(null);
    }, 100);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const tab = await Promise.race([loaded.catch(() => null), lettingGo, new Promise<null>((done) => (timer = setTimeout(() => done(null), PREVIEW_WAKE_MS)))]).finally(
        () => clearTimeout(timer),
      );
      if (tab === null) {
        // (Not up in time, its page failed, or taken up: back to sleep now if it may — its view is made before its page
        // loads — or once it is made.)
        const late = this.#tabs.get(tabId);
        if (late !== undefined) await this.#sleepPreviewed(late);
        else void waking.then((up) => this.#sleepPreviewed(up)).catch(() => undefined);
        return null;
      }
      try {
        const contents = tab.view.webContents;
        // Drawn for a moment beneath a page in view, at its window's size scaled to fit — once one is up.
        let under = this.#previewCover(tab, size);
        for (const until = Date.now() + PREVIEW_COVER_WAIT_MS; under === null && Date.now() < until; under = this.#previewCover(tab, size)) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          if (takenUp || contents.isDestroyed() || this.#tabs.get(tabId) !== tab) return null;
        }
        if (under === null || takenUp || contents.isDestroyed()) return null;
        const laid = await this.#layOutHeldPage(tab, under.size, under.cover);
        if (!this.#liveHeld.has(tabId)) this.#liveUnlaid.delete(tabId);
        if (!laid || contents.isDestroyed()) return null;
        const taken = await pictureOf(contents, { within: PAGE_PICTURE_PATIENT_MS });
        if (taken === null) return null;
        const scale = this.#captureScale();
        const pictured = taken.getSize();
        return {
          tabId,
          dataUrl: `data:image/jpeg;base64,${fitStillToView(taken, limit).toJPEG(84).toString("base64")}`,
          width: Math.round(pictured.width / scale),
          height: Math.round(pictured.height / scale),
        };
      } finally {
        await this.#sleepPreviewed(tab);
      }
    } finally {
      clearInterval(watch);
    }
  }

  /** The person has a page woken for its picture now (suspendTab's reasons to keep a page awake, but for what it plays). */
  #previewTakenUp(tabId: string): boolean {
    return (
      this.#visibleTabIds().includes(tabId) ||
      this.#layout.views.some((view) => view.tabId === tabId) ||
      this.#desk?.tabIds.includes(tabId) === true ||
      this.#liveHeld.has(tabId) ||
      this.#screenShares.has(tabId)
    );
  }

  /**
   * The page in view a page woken for its picture is drawn beneath
   * (#layOutHeldPage), and the size it is drawn at there — its window's,
   * scaled down to fit inside the cover's box: the window in use, or else
   * the desk's window it fits best, if it keeps half its size there
   * (PREVIEW_MIN_FIT). Null while none is up — a card of the shell's over
   * the desk takes the pages under it down, as the rail card itself does
   * over a filled window.
   */
  #previewCover(tab: ManagedTab, size: { width: number; height: number }): { cover: ManagedTab; size: { width: number; height: number } } | null {
    let best: { cover: ManagedTab; fit: number } | null = null;
    for (const tabId of new Set([this.#activeTabId, ...this.#layout.views.map((view) => view.tabId)])) {
      const cover = tabId === null ? undefined : this.#tabs.get(tabId);
      if (cover === undefined || cover === tab || !cover.view.getVisible() || this.#deskMasks.has(cover.info.id)) continue;
      const box = cover.view.getBounds();
      const fit = Math.min(1, box.width / Math.max(1, size.width), box.height / Math.max(1, size.height));
      if (box.width < 1 || box.height < 1 || (tabId !== this.#activeTabId && fit < PREVIEW_MIN_FIT)) continue;
      if (tabId === this.#activeTabId) {
        best = { cover, fit };
        break;
      }
      if (best === null || fit > best.fit) best = { cover, fit };
    }
    if (best === null) return null;
    return { cover: best.cover, size: { width: Math.max(1, Math.floor(size.width * best.fit)), height: Math.max(1, Math.floor(size.height * best.fit)) } };
  }

  /**
   * A page woken for its picture alone goes back to sleep — whatever it
   * plays, muted, it started itself — unless it was taken up meanwhile
   * (suspendTab leaves a page shown, on the desk, or held); then it is heard.
   */
  async #sleepPreviewed(tab: ManagedTab): Promise<void> {
    if (this.#tabs.get(tab.info.id) !== tab) return;
    await this.suspendTab(tab.info.id, { evenPlaying: true });
    if (this.#tabs.get(tab.info.id) === tab && !tab.view.webContents.isDestroyed()) tab.view.webContents.setAudioMuted(false);
  }

  /**
   * Stills of these tabs' pages for the desk's drawn windows and its
   * inventory, shown or hidden — capturePage renders a hidden view for the
   * capture, as the tab switcher's previews do. At most `width` device px
   * wide: a window that sits behind another shows its still for as long as
   * it stays there, so it is taken at the display's density.
   */
  async captureTabStills(tabIds: readonly string[], width: number): Promise<PaneStill[]> {
    const limit = Math.max(64, Math.min(MAX_DESK_STILL_WIDTH, Math.round(Number.isFinite(width) ? width : 0)));
    const captures = [...new Set(tabIds)].slice(0, MAX_DESK_WINDOWS * 2).map(async (tabId): Promise<PaneStill | null> => {
      const tab = this.#tabs.get(tabId);
      if (
        tab === undefined ||
        tab.info.spaceId !== this.activeSpaceId() ||
        tab.view.webContents.isDestroyed() ||
        this.#waking.has(tabId) ||
        tab.info.crashed !== undefined ||
        // The shell draws these pages itself.
        isShellPageUrl(tab.info.url)
      )
        return null;
      try {
        // A mask being set up, re-aimed or taken off first: the still is of the page as it then stands.
        await this.#deskMaskWork.get(tabId);
        if (tab.view.webContents.isDestroyed()) return null;
        // A masked page's view is resized for what it is to show (the
        // region, the whole page while the mask is edited or comes off), and
        // is drawn at that size a frame or so later: a picture taken before
        // is the wrong part of the page at the wrong scale.
        const sized = this.#deskMasks.has(tabId) || this.#deskReleases.has(tabId);
        // A zoomed page's view, resized while down (#applyLayout), draws at its box a frame or so later too.
        const zoomed = this.#deskZooms.get(tabId);
        const taken =
          zoomed !== undefined
            ? ((await this.#captureAtViewSize(tab)) ?? (await pictureOf(tab.view.webContents, { within: PAGE_PICTURE_PATIENT_MS })))
            : sized
              ? await this.#captureAtViewSize(tab)
              : await pictureOf(tab.view.webContents, { within: PAGE_PICTURE_PATIENT_MS });
        if (taken === null) return null;
        // A capture is in the display's pixels (two to a CSS px on a Retina display), the boxes here in CSS px.
        const scale = this.#captureScale();
        const image = zoomed === undefined || zoomed.applied === null ? taken : zoomedStill(taken, zoomed, scale);
        const masked = this.#deskMasks.get(tabId);
        // (Its size as the page box it pictures: a view resized while down is drawn at the size it had until it is shown.)
        const pictured = image.getSize();
        const still: PaneStill = {
          tabId,
          dataUrl: `data:image/jpeg;base64,${fitStillToView(image, limit).toJPEG(84).toString("base64")}`,
          width: Math.round(pictured.width / scale),
          height: Math.round(pictured.height / scale),
        };
        return masked?.applied != null ? { ...still, mask: masked.applied.key } : still;
      } catch {
        return null;
      }
    });
    return (await Promise.all(captures)).filter((still): still is PaneStill => still !== null);
  }

  /**
   * A capture of a desk window's page, for the shell to draw it live where its
   * still is — a covered window whose page plays a video
   * (components/desk/DeskLivePicture.tsx). Electron asks the captured page's
   * session, not the shell's, whether the capture may start, and a tab
   * session grants nothing to a contents not its tab's: so it is granted
   * here, once, to this shell, for this page (#takeDeskLiveGrant).
   */
  deskLiveSource(tabId: string, requester: WebContents): string | null {
    const tab = this.#tabs.get(tabId);
    if (tab === undefined || tab.info.kind !== "human" || tab.view.webContents.isDestroyed() || requester.isDestroyed() || this.#desk?.tabIds.includes(tabId) !== true) return null;
    if (!this.#grantPageCapture(tab.view.webContents, requester)) return null;
    return tab.view.webContents.getMediaSourceId(requester);
  }

  /** A capture of `captured` handed to `requester`, granted once, for ten seconds, to its origin (#takeDeskLiveGrant). */
  #grantPageCapture(captured: WebContents, requester: WebContents): boolean {
    const origin = schemeHost(requester.getURL());
    if (origin === null) return false;
    this.#deskLiveGrants.grant(captured.id, origin);
    return true;
  }

  // ── Live share (docs/live-share.md §6.1) ─────────────────────────────────────

  /** A space (tab group) by its id, whatever its kind (drawn, loose, a page's); null when there is none. */
  tabGroup(groupId: string): TabGroupInfo | null {
    const group = this.#tabGroups.get(groupId);
    return group === undefined ? null : { ...group, tabIds: [...group.tabIds] };
  }

  /**
   * A desk as main knows it, for an extension's `desk.state` (docs/extensions.md §5). The geometry is the shell's:
   * main has the windows the shell last reported for the space in front (in its stacking order, bottom first), the one
   * in use, and the window-relative box of each page the layout draws now — and, for a window whose view is down now
   * (covered, minimized, put to sleep), the box main last drew it at (#lastViewBoxes): where it was, which is where
   * it is unless it was moved while covered. `minimized` is a window whose page the desk holds at its minimized
   * zoom out of the layout. A window main never drew, and the windows of a space not in front (its tabs in their
   * row's order), have a zero box.
   */
  extensionDeskState(profileId: string, groupId: string | null): {
    spaceId: string | null;
    stage: { width: number; height: number };
    windows: { tabId: string; box: { x: number; y: number; width: number; height: number }; z: number; inUse: boolean; minimized: boolean; pageKind: "page" | "shell" | "extension"; title: string }[];
  } {
    const current = this.currentGroupId(profileId);
    const spaceId = groupId ?? current;
    const front = profileId === this.activeSpaceId() && spaceId !== null && spaceId === current && this.#desk !== null;
    const tabIds = front ? this.#desk!.tabIds : spaceId === null ? [] : (this.#tabGroups.get(spaceId)?.tabIds ?? []);
    const [width, height] = this.#window.isDestroyed() ? [0, 0] : this.#window.getContentSize();
    const laid = new Map(this.#layout.stacked === true ? this.#layout.views.map((view) => [view.tabId, view.bounds]) : []);
    const mini = new Set((this.#desk?.zoomed ?? []).filter((page) => page.zoom === DESK_MINI_ZOOM).map((page) => page.tabId));
    const zero = { x: 0, y: 0, width: 0, height: 0 };
    return {
      spaceId,
      stage: { width: width ?? 0, height: height ?? 0 },
      windows: tabIds.flatMap((tabId, z) => {
        const info = this.#tabInfo(tabId);
        if (info === null || info.hiddenFor !== undefined) return [];
        const box = front ? (laid.get(tabId) ?? this.#lastViewBoxes.get(tabId) ?? zero) : zero;
        return [
          {
            tabId,
            box: { x: box.x, y: box.y, width: box.width, height: box.height },
            z,
            inUse: front && tabId === this.#activeTabId,
            minimized: front && mini.has(tabId) && !laid.has(tabId),
            pageKind: isExtensionTab(info) ? "extension" : isShellPageUrl(info.url) ? "shell" : "page",
            title: info.title,
          },
        ];
      }),
    };
  }

  // ── Extensions' holds and captures (docs/extensions.md §5 `capture`, `input`) ──

  /**
   * The tabs extensions hold now (capture.hold, and each tab captured or armed for a capture), the rest let go: a
   * held tab is never put to sleep, archived or reset by Tidy, nor zoomed for the desk — its page at 100% while it
   * is recorded — and one asleep is woken and laid out at its window's size while hidden, as a live share's held
   * pages are (#layOutHeldPage). One let go takes its desk zoom again.
   */
  holdExtensionTabs(tabIds: readonly string[]): void {
    const next = new Set(tabIds.filter((tabId) => this.#tabInfo(tabId) !== null));
    const before = this.#extensionHeld;
    if (next.size === before.size && [...next].every((tabId) => before.has(tabId))) return;
    this.#extensionHeld = next;
    this.#syncDeskZooms(this.#desk?.zoomed ?? []);
    for (const tabId of next) if (!before.has(tabId)) void this.wakeExtensionTab(tabId).catch(() => false);
  }

  /** A held tab's page, woken if asleep and laid out at its window's size if its view is down. Whether it has a page. */
  async wakeExtensionTab(tabId: string): Promise<boolean> {
    const info = this.#tabInfo(tabId);
    if (info === null || info.kind !== "human" || info.hiddenFor !== undefined || isExtensionTab(info)) return false;
    const tab = await this.#ensureLiveTab(tabId, { awaitLoad: false });
    if (tab.view.webContents.isDestroyed()) return false;
    if (!tab.view.getVisible()) {
      const size = this.extensionCaptureSize(tabId);
      if (size !== null) await this.#layOutHeldPage(tab, size).catch(() => false);
      // (Not one of a live share's: not tried again for it.)
      if (!this.#liveHeld.has(tabId)) this.#liveUnlaid.delete(tabId);
    }
    return this.#tabs.get(tabId) === tab;
  }

  /** A listed tab's page view while it has one (not asleep, not an agent's hidden tab), for an extension's capture and input taps. */
  extensionTabView(tabId: string): WebContentsView | null {
    const tab = this.#tabs.get(tabId);
    if (tab === undefined || tab.info.kind !== "human" || tab.info.hiddenFor !== undefined || tab.info.unlisted === true || tab.view.webContents.isDestroyed()) return null;
    return tab.view;
  }

  /**
   * The size (DIP) a tab's page is laid out at for a capture: its view's while shown, else the pane it was last laid
   * out in, else the box main last drew its window at, else the size of the page in view. Null when there is none.
   */
  extensionCaptureSize(tabId: string): { width: number; height: number } | null {
    const view = this.#tabs.get(tabId)?.view;
    if (view !== undefined && view.getVisible()) {
      const { width, height } = view.getBounds();
      if (width > 0 && height > 0) return { width, height };
    }
    const known = this.#paneSizes.get(tabId) ?? this.#lastViewBoxes.get(tabId);
    if (known !== undefined && known.width > 0 && known.height > 0) return { width: Math.round(known.width), height: Math.round(known.height) };
    const cover = this.#activeTabId === null ? undefined : this.#tabs.get(this.#activeTabId);
    if (cover === undefined || !cover.view.getVisible()) return null;
    const { width, height } = cover.view.getBounds();
    return width > 0 && height > 0 ? { width, height } : null;
  }

  /**
   * A capture of a shared window's page for the live-host app to stream: a
   * tab media source id for one getUserMedia within 10 s — of the page's
   * picture alone, as no window's sound is shared (docs/live-share.md §3) —
   * granted to that requester alone, as deskLiveSource's is. The live share
   * decides which tabs it streams; here only a human tab with a page qualifies.
   */
  liveTabSource(tabId: string, requester: WebContents): string | null {
    const tab = this.#tabs.get(tabId);
    if (tab === undefined || tab.info.kind !== "human" || tab.view.webContents.isDestroyed() || requester.isDestroyed() || isShellPageUrl(tab.info.url)) return null;
    if (!this.#grantPageCapture(tab.view.webContents, requester)) return null;
    return tab.view.webContents.getMediaSourceId(requester);
  }

  /**
   * The space a live share shares (docs/live-share.md §6.1), which Tidy
   * leaves alone as it does the space in front, and the tabs it streams to
   * guests, each with its page's size on the shared desk (DIP): none of them
   * is put to sleep while held, one asleep is woken — a few at a time, a page
   * that never finishes loading holding up only its own place (live-hold.ts)
   * — and one whose view is not shown is laid out at its size
   * (#layOutHeldPage), so a covered window, or one of a space that is not in
   * front, is live for the guests all the same.
   */
  holdLiveTabs(groupId: string | null, tabs: ReadonlyArray<{ tabId: string; width: number; height: number }>): void {
    this.#liveGroupId = groupId;
    this.#liveHeld = new Map(tabs.map(({ tabId, width, height }) => [tabId, { width: Math.round(width), height: Math.round(height) }]));
    for (const tabId of [...this.#liveUnlaid.keys()]) if (!this.#liveHeld.has(tabId)) this.#liveUnlaid.delete(tabId);
    if (this.#liveHeld.size > 0) void this.#wakeLiveHeld();
  }

  async #wakeLiveHeld(): Promise<void> {
    if (this.#liveWaking) {
      this.#liveHeldAgain = true;
      return;
    }
    this.#liveWaking = true;
    try {
      do {
        this.#liveHeldAgain = false;
        await wakeAndLayOut([...this.#liveHeld.keys()], {
          asleep: (tabId) => this.#dormantTabs.has(tabId),
          wake: (tabId) => this.#ensureLiveTab(tabId, { awaitLoad: true }),
          layOut: async (tabId) => {
            const tab = this.#tabs.get(tabId);
            const size = this.#liveHeld.get(tabId);
            if (tab !== undefined && size !== undefined) await this.#layOutHeldPage(tab, size);
          },
        });
      } while (this.#liveHeldAgain);
    } finally {
      this.#liveWaking = false;
    }
  }

  /**
   * A page whose view is not shown is laid out at the size its view was last
   * drawn at — 0×0 if it never was (a covered window woken for the share),
   * and the capture of such a page never starts — and new bounds given to a
   * hidden view do not reach its page (probed, Electron 43). So a held page
   * not at its size is drawn at it for a moment, directly beneath the view
   * the person is looking at and inside its box, so nothing shows: only
   * until the page has the size (it lays out at once), then hidden again,
   * after which it keeps that size, and its pictures, while hidden. Its
   * capture is then taken afresh (onPageReplaced). With no such view to draw
   * it under, or one too small to hide it, it is left as it is. (`under`:
   * another view in sight to draw it beneath, for a page woken for its
   * picture — #previewCover.) Whether the page is at its size.
   *
   * A hold comes with every change of any streamed window's size (each frame
   * of a resize drag), so a page known to be at its size — drawn at it here,
   * or read at it, since — is not read again. The size is read from the main
   * frame, which answers while the page is still loading (the contents' own
   * executeJavaScript waits for the load to end, and one that never ends
   * would never answer), and a renderer that does not answer within a second
   * is taken as not at it.
   */
  async #layOutHeldPage(tab: ManagedTab, size: { width: number; height: number }, under?: ManagedTab): Promise<boolean> {
    const contents = tab.view.webContents;
    if (contents.isDestroyed() || tab.view.getVisible() || size.width < 1 || size.height < 1) return false;
    const tabId = tab.info.id;
    const drawnAt = `${String(size.width)}x${String(size.height)}`;
    if (this.#liveDrawn.get(contents) === drawnAt) {
      this.#liveUnlaid.delete(tabId);
      return true;
    }
    // A page zoomed for its window lays out at its zoom's box, whatever it was drawn at: it is drawn once at each size.
    const zoom = this.#deskZooms.get(tabId);
    const zoomed = zoom !== undefined && zoom.applied !== null && zoom.contents === contents;
    const atSize = async (): Promise<boolean> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const reading = contents.mainFrame.executeJavaScript("[innerWidth, innerHeight]").catch(() => null);
      const read: unknown = await Promise.race([reading, new Promise((resolve) => (timer = setTimeout(() => resolve(null), LIVE_SIZE_READ_MS)))]).finally(() => clearTimeout(timer));
      return Array.isArray(read) && Math.abs(Number(read[0]) - size.width) <= 1 && Math.abs(Number(read[1]) - size.height) <= 1;
    };
    if (!zoomed && (await atSize())) {
      this.#liveUnlaid.delete(tabId);
      if (!contents.isDestroyed()) this.#liveDrawn.set(contents, drawnAt);
      return true;
    }
    const cover = under ?? (this.#activeTabId === null ? undefined : this.#tabs.get(this.#activeTabId));
    const box = cover?.view.getBounds();
    const children = this.#window.contentView.children;
    const at = cover === undefined ? -1 : children.indexOf(cover.view);
    if (cover === undefined || box === undefined || cover === tab || !cover.view.getVisible() || this.#deskMasks.has(cover.info.id) || at < 0 || size.width > box.width || size.height > box.height) {
      // (The windows under a cover of the shell's — a card, a menu — are stills, their views down: tried again once one is up.)
      this.#liveUnlaid.set(tabId, this.#liveCover());
      return false;
    }
    if (tab.view.getVisible()) return false;
    // (Re-adding takes it out first: a view above the cover, or out of the window, lands in its slot, directly beneath it.)
    const own = children.indexOf(tab.view);
    if (own === -1 || own > at) this.#window.contentView.addChildView(tab.view, at);
    settleViewBounds(tab.view, { x: box.x, y: box.y, width: size.width, height: size.height });
    this.#thawIfFrozen(tab.view);
    tab.view.setVisible(true);
    try {
      if (zoomed) await this.#settleFrame(tab);
      else for (let waited = 0; waited < LIVE_LAYOUT_WAIT_MS && !contents.isDestroyed() && !(await atSize()); waited += 16) await new Promise((resolve) => setTimeout(resolve, 16));
    } finally {
      // The layout decides what is shown: the person may have raised this very window meanwhile.
      this.#applyLayout();
    }
    if (contents.isDestroyed() || this.#tabs.get(tabId) !== tab) return false;
    this.#liveUnlaid.delete(tabId);
    this.#liveDrawn.set(contents, drawnAt);
    this.#hooks.onPageReplaced?.(tabId);
    return true;
  }

  /** The view a held page would be drawn under now — the one the person is looking at, and its size — or "" when none is up. */
  #liveCover(): string {
    const cover = this.#activeTabId === null ? undefined : this.#tabs.get(this.#activeTabId);
    if (cover === undefined || !cover.view.getVisible()) return "";
    const { width, height } = cover.view.getBounds();
    return `${cover.info.id}:${String(width)}x${String(height)}`;
  }

  /** After a layout: a held page left unlaid is tried again if there is another view to draw it under now. */
  #retryLiveLayouts(): void {
    if (this.#liveUnlaid.size === 0 || this.#liveWaking) return;
    const cover = this.#liveCover();
    if (cover !== "" && [...this.#liveUnlaid.values()].some((tried) => tried !== cover)) void this.#wakeLiveHeld();
  }

  /** A live tab's view size (DIP), the box a guest's input is mapped into; null when it has no page or no size. */
  liveViewSize(tabId: string): { width: number; height: number } | null {
    const tab = this.#tabs.get(tabId);
    if (tab === undefined || tab.view.webContents.isDestroyed()) return null;
    const { width, height } = tab.view.getBounds();
    return width > 0 && height > 0 ? { width, height } : null;
  }

  /**
   * A live share guest's input on a tab's page (docs/live-share.md §6.1): sent
   * as the page's own events, past main's hooks — a guest's ⌘W is not the
   * host's, nor is a guest's press a grab of the window — and text inserted as
   * a paste would be. sendInputEvent never reaches the app's menu, so no key
   * of theirs touches the app or the host's clipboard. False without a page.
   */
  sendLiveInput(tabId: string, steps: readonly ElectronInputStep[]): boolean {
    const tab = this.#tabs.get(tabId);
    if (tab === undefined || tab.info.kind !== "human" || tab.view.webContents.isDestroyed()) return false;
    const contents = tab.view.webContents;
    // (before-input-event and before-mouse-event hear a sent event at once, inside sendInputEvent.)
    this.#liveInput = true;
    try {
      for (const step of steps) {
        if (step.type === "insertText") {
          void contents.insertText(step.text);
          continue;
        }
        // A guest's press never begins a drag on the host's Mac (#guardSyntheticDrags).
        if (step.type === "mouseDown") this.#guardSyntheticDrags(contents, "live-share");
        contents.sendInputEvent(step);
        if (step.type === "mouseUp") this.#unguardSyntheticDragsSoon(contents, "live-share");
      }
    } finally {
      this.#liveInput = false;
    }
    return true;
  }

  /**
   * The colours just inside a desk page's two top corners (DeskWindow paints
   * them behind the page while a bar lies over its top). setBorderRadius
   * cuts all four corners alike, so a page under a bar would show the shell
   * through its top corners: painted the page's own colour there, the page
   * meets the bar square and its foot stays round. Read from the page's
   * styles, as far in as the round reaches (page-corners.ts).
   */
  async deskPageCorners(tabId: string): Promise<{ left: string; right: string } | null> {
    const tab = this.#tabs.get(tabId);
    if (tab === undefined || tab.info.kind !== "human" || tab.view.webContents.isDestroyed() || this.#desk?.tabIds.includes(tabId) !== true) return null;
    const inset = Math.max(1, Math.round(this.#settings().appearance.radius));
    const read: unknown = await tab.view.webContents.executeJavaScriptInIsolatedWorld(PAGE_CORNERS_WORLD, [{ code: pageCornersScript(inset) }]).catch(() => null);
    return pageCorners(read);
  }

  /**
   * A capture deskLiveSource (or liveTabSource) handed out, asked for now: by a renderer it went to, of the page's
   * picture alone — no camera, no microphone, no sound.
   */
  #takeDeskLiveGrant(contentsId: number, details: Electron.PermissionRequest | Electron.MediaAccessPermissionRequest | Electron.FilesystemPermissionRequest | Electron.OpenExternalPermissionRequest): boolean {
    const mediaTypes = "mediaTypes" in details ? (details.mediaTypes ?? []) : [];
    const origin = "securityOrigin" in details && typeof details.securityOrigin === "string" ? schemeHost(details.securityOrigin) : null;
    return this.#deskLiveGrants.take(contentsId, origin, mediaTypes);
  }

  /** A picture of the tab's page at its view's size, taken again a frame apart until it is (null if it never is). */
  async #captureAtViewSize(tab: ManagedTab): Promise<NativeImage | null> {
    for (let attempt = 1; ; attempt += 1) {
      const image = await pictureOf(tab.view.webContents, { within: PAGE_PICTURE_PATIENT_MS });
      if (image === null) return null;
      const size = image.getSize();
      const scale = this.#captureScale();
      const { width, height } = tab.view.getBounds();
      if (Math.abs(size.width / scale - width) <= 2 && Math.abs(size.height / scale - height) <= 2) return image;
      if (attempt >= DESK_STILL_SIZE_TRIES) return null;
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
  }

  /**
   * The display's pixels to a CSS px in a capture of one of the window's
   * pages: capturePage's picture is in device pixels (two to a CSS px on a
   * Retina display, its NativeImage at scale factor 1), never in the CSS px
   * the views are laid out in.
   */
  #captureScale(): number {
    if (this.#window.isDestroyed()) return 1;
    const scale = screen.getDisplayMatching(this.#window.getBounds()).scaleFactor;
    return Number.isFinite(scale) && scale > 0 ? scale : 1;
  }

  /** Select a desk window's tab and hand its page the keyboard once it is on screen. */
  async focusTab(tabId: string): Promise<void> {
    if (this.#activeTabId !== tabId) await this.selectTab(tabId);
    if (this.#activeTabId !== tabId) return;
    this.focusActivePage();
  }

  /**
   * Any key event, from any of the window's views: every one says whether
   * the grab key is down (its own flags), and when that changes every desk
   * page shows — or drops — the open hand at once. Shift is passed on to the
   * shell as it changes, whatever the grab key: it is the desk's snap key.
   */
  noteDeskKey(input: Electron.Input, quiet = false): void {
    const desk = this.#desk;
    if (desk === null || (input.type !== "keyDown" && input.type !== "keyUp")) return;
    this.#setDeskKeys(input);
    // (Quiet: the keys are followed, but no press is the desk's — the screenshot selector has them.)
    if (!quiet && input.type === "keyDown" && input.key === "Escape") this.#hooks.onDeskPageInput?.("escape");
    this.#watchDeskKeys();
  }

  /**
   * The modifier keys held down, as a key event's own flags say — or as the
   * OS does (#syncDeskKeys): Shift passed on to the shell as it changes, the
   * keys put back on the mouse events main sends on (#deskModifiers), and the
   * grab key, which every desk page shows the open hand for.
   */
  #setDeskKeys(keys: ModifierKeys): void {
    const desk = this.#desk;
    if (desk === null) return;
    this.#noteDeskShift(keys.shift);
    this.#deskModifiers = MODIFIER_KEYS.filter((key) => keys[key]);
    if (desk.grab === null) return;
    const held = holdsDeskGrab(keys, desk.grab);
    if (held === this.#deskKeyHeld) return;
    this.#deskKeyHeld = held;
    for (const tabId of desk.tabIds) {
      const tab = this.#tabs.get(tabId);
      if (tab === undefined || this.#deskGrab?.tabId === tabId) continue;
      this.#setDeskCursor(tab, held ? "grab" : null);
    }
  }

  /**
   * The keys the keyboard last said are down, checked against the OS
   * (hooks.deskModifiersNow). The key events are the keyboard's last word to
   * this window, not the keyboard: a key let go where the window never hears
   * it — ⌘⇧4 takes the keys for its crosshair, and Shift goes up there; a
   * key released into another app's sheet — stayed down as far as the desk
   * knew. Shift being the grab key then (it is half of it now) and the snap
   * key, every press on a page then grabbed its window, and every window
   * moved snapped, until some key was pressed again (2026-11-17: "as if I'm
   * holding down the shift key").
   * So a key is believed down only while the OS agrees — and one the OS says
   * is down, which no view was sent, is down. Asked as a press lands on a
   * page and as the pointer comes onto one, and now and then for as long as
   * any key is believed down (#watchDeskKeys). Where the OS cannot be asked
   * (null), the key events stand, as they did.
   */
  #syncDeskKeys(): void {
    if (this.#desk === null) return;
    const real = this.#hooks.deskModifiersNow?.() ?? null;
    if (real === null) return;
    if (MODIFIER_KEYS.some((key) => real[key] !== this.#deskModifiers.includes(key))) this.#setDeskKeys(real);
  }

  /** The OS asked now and then while any modifier key is believed down, and no longer once none is (or it cannot be asked). */
  #watchDeskKeys(): void {
    const wanted = this.#desk !== null && this.#hooks.deskModifiersNow !== undefined && (this.#deskModifiers.length > 0 || this.#deskKeyHeld || this.#deskShiftHeld);
    if (!wanted) {
      if (this.#deskKeyWatch !== null) clearInterval(this.#deskKeyWatch);
      this.#deskKeyWatch = null;
      return;
    }
    if (this.#deskKeyWatch !== null) return;
    this.#deskKeyWatch = setInterval(() => {
      this.#syncDeskKeys();
      this.#watchDeskKeys();
    }, DESK_KEY_WATCH_MS);
    this.#deskKeyWatch.unref?.();
  }

  /**
   * ⇧⌫ with a tab's icon in the dock under the pointer (DeskState.dockHover),
   * from whichever view has the keyboard: that view never sees it, and the
   * shell closes the tab (DeskPageInput "close"). Held down, it closes one
   * tab, not one per repeat.
   */
  takeDeskDockKey(event: Electron.Event, input: Electron.Input): boolean {
    if (this.#desk?.dockHover !== true || !isDockCloseKey(input)) return false;
    event.preventDefault();
    if (!input.isAutoRepeat) this.#hooks.onDeskPageInput?.("close");
    return true;
  }

  /**
   * ⌃Z a moment after the desk laid itself out (DeskState.undoKey), from a
   * page or a utility view: that view never sees it, and the shell puts the
   * layout back (DeskPageInput "undo"). Struck in the shell's own document
   * it goes on there, which can tell a terminal's keyboard from the rest
   * (DeskSurface): a terminal's ⌃Z stops the job in front (docs/terminal.md).
   */
  takeDeskUndoKey(event: Electron.Event, input: Electron.Input, source?: Electron.WebContents): boolean {
    if (this.#desk?.undoKey !== true || !isDeskUndoKey(input)) return false;
    if (source !== undefined && source.id === this.#window.webContents.id) return false;
    event.preventDefault();
    if (!input.isAutoRepeat) this.#hooks.onDeskPageInput?.("undo");
    return true;
  }

  /**
   * Tab or ⇧Tab with a layout looked at with the pointer in the space view
   * (DeskState.cycleKey, since 2026-10-14), from a page or a utility view:
   * that view never sees it, and the shell moves the layout's windows round
   * its places (DeskPageInput "cycle", "cycleBack"). Struck in the shell's
   * own document it goes on there (LayoutControl hears it). Held down, it
   * goes round once.
   */
  takeDeskCycleKey(event: Electron.Event, input: Electron.Input, source?: Electron.WebContents): boolean {
    if (this.#desk?.cycleKey !== true || !isDeskCycleKey(input)) return false;
    if (source !== undefined && source.id === this.#window.webContents.id) return false;
    event.preventDefault();
    if (!input.isAutoRepeat) this.#hooks.onDeskPageInput?.(input.shift ? "cycleBack" : "cycle");
    return true;
  }

  #noteDeskShift(held: boolean): void {
    if (held === this.#deskShiftHeld) return;
    this.#deskShiftHeld = held;
    this.#hooks.onDeskShift?.(held);
  }

  /**
   * Every mouse event on a tab's page passes here before the page sees it.
   * Only a desk page is of interest: a press with the grab key held is taken
   * from the page and becomes a window move, and a plain press makes that
   * window's tab the active one — the desk's pages are all on screen, so a
   * click into one is the only way the browser learns which is in use.
   */
  #handleDeskMouse(tab: ManagedTab, event: Electron.Event, mouse: Electron.MouseInputEvent): void {
    // A masked page's own event, re-sent at its point on the page (#forwardMaskedMouse),
    // the leave a page shown under a resting pointer is told (#releaseRestingPointer),
    // or a live share guest's (sendLiveInput), whose press grabs no window: it went where it was sent.
    if (this.#deskMaskForwarding || this.#releasingPointer || this.#liveInput) return;
    const tabId = tab.info.id;
    const grab = this.#deskGrab;
    if (grab !== null && grab.tabId === tabId) {
      // The drag layer the shell raises for the move may take the release
      // itself, and then this page never hears the button come up: a new
      // press says the grab is long over (and the shell's gesture ending
      // says so first — releaseDeskGrab).
      if (mouse.type === "mouseDown") {
        this.#deskGrab = null;
        this.#setDeskCursor(tab, null);
      } else {
        if (mouse.type === "mouseWheel") return;
        event.preventDefault();
        if (mouse.type === "mouseMove") this.#hooks.onDeskSample?.({ ...this.#deskPoint(tab, mouse, grab.offset), phase: "move" });
        if (mouse.type === "mouseUp") {
          this.#hooks.onDeskSample?.({ ...this.#deskPoint(tab, mouse, grab.offset), phase: "up" });
          this.#deskGrab = null;
          this.#setDeskCursor(tab, this.#deskKeyHeld ? "grab" : null);
        }
        return;
      }
    }
    const desk = this.#desk;
    if (desk === null || !desk.tabIds.includes(tabId)) return;
    // What the keyboard last said of the grab key is only believed while the OS agrees: asked as a press lands, and as
    // the pointer comes onto the page (the open hand, or none).
    if (mouse.type === "mouseDown" || mouse.type === "mouseEnter") {
      this.#syncDeskKeys();
      this.#watchDeskKeys();
    }
    const armed = desk.grab !== null && (this.#deskKeyHeld || holdsDeskModifier(mouse.modifiers, desk.grab));
    switch (mouse.type) {
      case "mouseMove":
      case "mouseEnter":
        this.#setDeskCursor(tab, armed ? "grab" : null);
        this.#noteDeskHover(tabId, true, mouse.y < DESK_DRAWER_TRIGGER, mouse.y < DESK_DRAWER_KEEP);
        this.#forwardMaskedMouse(tab, event, mouse);
        return;
      case "mouseLeave":
        this.#setDeskCursor(tab, null);
        this.#noteDeskHover(tabId, false);
        this.#forwardMaskedMouse(tab, event, mouse);
        return;
      case "mouseDown":
        break;
      default:
        this.#forwardMaskedMouse(tab, event, mouse);
        return;
    }
    this.#hooks.onDeskPageInput?.("press");
    if (armed && (mouse.button ?? "left") === "left") {
      event.preventDefault();
      this.#startDeskGrab(tab, mouse);
      return;
    }
    if (this.#activeTabId !== tabId) void this.selectTab(tabId);
    this.#forwardMaskedMouse(tab, event, mouse);
  }

  /**
   * A masked page draws a region of itself, scaled, into its view, but the
   * override does not map input: a point on the view would land where that
   * point is on the whole page. So each of its mouse events is re-sent at
   * the page's own point under the pointer — the region's corner, plus the
   * point on the view over the scale — and the original never reaches the
   * page. `before-mouse-event` sees the re-sent one too, at once: it passes
   * (#deskMaskForwarding). The events come without modifiers, so the keys
   * down (noteDeskKey) and the buttons held are put back on them: a Shift-
   * or ⌘-click stays one, and a move with a button held stays a drag.
   * (The wheel never comes this way; the compositor scrolls what is under
   * the pointer as drawn.)
   */
  #forwardMaskedMouse(tab: ManagedTab, event: Electron.Event, mouse: Electron.MouseInputEvent): void {
    const state = this.#deskMasks.get(tab.info.id);
    if (state === undefined || state.suspended) return;
    event.preventDefault();
    const aim = state.applied;
    if (aim === null || tab.view.webContents.isDestroyed()) return;
    const scale = aim.width / state.mask.width;
    const button = mouse.button ?? "left";
    if (mouse.type === "mouseDown") {
      this.#deskMaskButtons.add(button);
      // Nor does a press forwarded to a masked page (#guardSyntheticDrags).
      this.#guardSyntheticDrags(tab.view.webContents, "mask");
    }
    if (mouse.type === "mouseUp") this.#deskMaskButtons.delete(button);
    const held = [...this.#deskMaskButtons].map((pressed) => `${pressed}buttondown` as const);
    const forwarded: Electron.MouseInputEvent = {
      ...mouse,
      x: Math.round(state.mask.x + mouse.x / scale),
      y: Math.round(state.mask.y + mouse.y / scale),
      modifiers: [...this.#deskModifiers, ...held],
    };
    if (mouse.movementX !== undefined) forwarded.movementX = Math.round(mouse.movementX / scale);
    if (mouse.movementY !== undefined) forwarded.movementY = Math.round(mouse.movementY / scale);
    this.#deskMaskForwarding = true;
    try {
      tab.view.webContents.sendInputEvent(forwarded);
    } finally {
      this.#deskMaskForwarding = false;
    }
    if (mouse.type === "mouseUp") this.#unguardSyntheticDragsSoon(tab.view.webContents, "mask");
  }

  /** A press on a desk page becomes its window's move: the page hears none of it, the shell runs it. */
  #startDeskGrab(tab: ManagedTab, mouse: Electron.MouseInputEvent): void {
    const bounds = tab.view.getBounds();
    const local = { x: bounds.x + mouse.x, y: bounds.y + mouse.y };
    const offset = hasScreenPoint(mouse) ? { x: local.x - mouse.globalX!, y: local.y - mouse.globalY! } : null;
    this.#deskGrab = { tabId: tab.info.id, offset };
    this.#setDeskCursor(tab, "grabbing");
    this.#hooks.onDeskGrab?.({ tabId: tab.info.id, ...local });
  }

  // ── Desk masks (DeskMaskState) ────────────────────────────────────────────

  /** The desk's masked pages now: new ones set up, sizes followed, the rest taken off. */
  #syncDeskMasks(pages: readonly DeskMaskedPage[]): void {
    const wanted = new Map(pages.map((page) => [page.tabId, page]));
    // A page that is gone (its tab slept, and woke with another) holds nothing to take off.
    for (const [tabId, state] of [...this.#deskMasks]) {
      if (this.#tabs.get(tabId)?.view.webContents === state.contents) continue;
      this.#deskMasks.delete(tabId);
      if (state.contents.isDestroyed()) continue;
      state.contents.debugger.removeListener("message", state.onMessage);
      this.#unguardSyntheticDragsSoon(state.contents, "mask");
    }
    for (const [tabId, release] of [...this.#deskReleases]) {
      if (this.#tabs.get(tabId)?.view.webContents === release.contents) continue;
      if (release.timer !== null) clearTimeout(release.timer);
      this.#deskReleases.delete(tabId);
    }
    for (const [tabId, state] of [...this.#deskMasks]) {
      const page = wanted.get(tabId);
      if (page === undefined || !this.#tabs.has(tabId)) {
        this.#clearDeskMask(tabId);
        continue;
      }
      const key = deskMaskKey(page.mask);
      if (key === state.key) continue;
      // Another region of the same page box (the mask edited, or the whole
      // page shown while it is): the override is re-aimed where it stands,
      // and the page, laying out at the same box, never knows.
      const samePage =
        Math.round(page.mask.pageWidth) === Math.round(state.mask.pageWidth) && Math.round(page.mask.pageHeight) === Math.round(state.mask.pageHeight);
      if (!samePage) {
        this.#clearDeskMask(tabId);
        continue;
      }
      state.mask = page.mask;
      state.key = key;
    }
    for (const page of pages) {
      const tab = this.#tabs.get(page.tabId);
      if (tab === undefined || tab.view.webContents.isDestroyed()) continue;
      const state = this.#deskMasks.get(page.tabId) ?? this.#startDeskMask(tab, page.mask);
      state.width = Math.max(1, Math.round(page.width));
      state.height = Math.max(1, Math.round(page.height));
      this.#placeMaskedView(tab, state);
    }
  }

  /** Queue work on a tab's mask after whatever is under way for it. */
  #deskMaskStep(tabId: string, work: () => Promise<void>): Promise<void> {
    const next = (this.#deskMaskWork.get(tabId) ?? Promise.resolve()).then(work).catch((error: unknown) => {
      console.warn("[desk mask]", error instanceof Error ? error.message : error);
    });
    this.#deskMaskWork.set(tabId, next);
    void next.then(() => {
      if (this.#deskMaskWork.get(tabId) === next) this.#deskMaskWork.delete(tabId);
    });
    return next;
  }

  #startDeskMask(tab: ManagedTab, mask: DeskMask): DeskMaskState {
    const tabId = tab.info.id;
    const contents = tab.view.webContents;
    // Masked again before its last mask had quite come off: the override in
    // place (its box, no region) is where a new one starts anyway.
    const release = this.#deskReleases.get(tabId);
    if (release !== undefined) {
      if (release.timer !== null) clearTimeout(release.timer);
      this.#deskReleases.delete(tabId);
    }
    const state: DeskMaskState = {
      contents,
      mask,
      key: deskMaskKey(mask),
      width: Math.round(mask.width),
      height: Math.round(mask.height),
      scroll: { x: 0, y: 0 },
      applied: null,
      want: null,
      sending: false,
      ready: false,
      failed: false,
      suspended: false,
      scriptId: null,
      onMessage: (_event, method, params) => {
        if (method !== "Runtime.bindingCalled" || this.#deskMasks.get(tabId) !== state) return;
        const call = params as { name?: unknown; payload?: unknown };
        if (call.name !== DESK_MASK_BINDING || typeof call.payload !== "string") return;
        const scroll = parseScroll(call.payload);
        if (scroll === null) return;
        state.scroll = scroll;
        this.#aimDeskMask(tab, state);
      },
    };
    this.#deskMasks.set(tabId, state);
    contents.debugger.on("message", state.onMessage);
    void this.#deskMaskStep(tabId, async () => {
      if (contents.isDestroyed() || this.#deskMasks.get(tabId) !== state) return;
      // Set to false once it is ready: any throw below leaves it failed.
      state.failed = true;
      holdDebugger(contents, "desk-mask");
      const session = contents.debugger;
      await session.sendCommand("Runtime.enable");
      await session.sendCommand("Page.enable");
      await session.sendCommand("Runtime.addBinding", { name: DESK_MASK_BINDING, executionContextName: DESK_MASK_WORLD });
      const script = (await session.sendCommand("Page.addScriptToEvaluateOnNewDocument", { source: DESK_MASK_SCRIPT, worldName: DESK_MASK_WORLD })) as { identifier?: string };
      state.scriptId = script.identifier ?? null;
      const tree = (await session.sendCommand("Page.getFrameTree")) as { frameTree: { frame: { id: string } } };
      const world = (await session.sendCommand("Page.createIsolatedWorld", { frameId: tree.frameTree.frame.id, worldName: DESK_MASK_WORLD })) as { executionContextId: number };
      const evaluated = (await session.sendCommand("Runtime.evaluate", { expression: DESK_MASK_SCRIPT, contextId: world.executionContextId, returnByValue: true })) as { result?: { value?: unknown } };
      state.scroll = parseScroll(JSON.stringify(evaluated.result?.value)) ?? state.scroll;
      state.ready = true;
      state.failed = false;
    });
    this.#aimDeskMask(tab, state);
    return state;
  }

  /**
   * Set the override for the size the view is to have and the page's
   * scroll now, if it is not already that; then place the view. One
   * override is sent at a time, and the latest wish wins.
   */
  #aimDeskMask(tab: ManagedTab, state: DeskMaskState): void {
    if (state.sending || state.failed || state.suspended) return;
    const tabId = tab.info.id;
    const contents = tab.view.webContents;
    const target = (): MaskAim => {
      const size = maskViewSize(state);
      const zoom = contents.isDestroyed() ? 1 : this.#zoomOf(tab);
      return { ...size, x: state.mask.x + state.scroll.x * zoom, y: state.mask.y + state.scroll.y * zoom, key: state.key };
    };
    const current = state.applied;
    const wanted = target();
    if (state.ready && current !== null && sameMaskAim(current, wanted)) {
      this.#placeMaskedView(tab, state);
      return;
    }
    state.sending = true;
    void this.#deskMaskStep(tabId, async () => {
      if (contents.isDestroyed() || this.#deskMasks.get(tabId) !== state || !state.ready) return;
      const aim = target();
      const { mask } = state;
      const metrics = deskMaskMetrics(mask.pageWidth, mask.pageHeight);
      // Turned on at the page's own box before any region is set: sent
      // with a viewport first, it would lay the page out at the region's
      // size for a frame (see DESK_MASK_WORLD).
      if (state.applied === null) await contents.debugger.sendCommand("Emulation.setDeviceMetricsOverride", metrics);
      await contents.debugger.sendCommand("Emulation.setDeviceMetricsOverride", {
        ...metrics,
        viewport: { x: aim.x, y: aim.y, width: mask.width, height: mask.height, scale: aim.width / mask.width },
      });
      state.applied = aim;
    }).then(() => {
      state.sending = false;
      if (this.#deskMasks.get(tabId) !== state || contents.isDestroyed() || state.suspended) return;
      // Not set up (it failed), or sent nothing: aiming again would only spin.
      if (!state.ready || state.applied === null) return;
      // Something changed while it was sent: aim again (or, on target, place the view).
      this.#aimDeskMask(tab, state);
    });
  }

  /**
   * A masked view goes where the layout wants it only once the override
   * fits its size — shown at another size, it would show the region at the
   * wrong scale for a frame. Until then it stays down, and the window's
   * still, painted under every live page, is what shows.
   */
  #placeMaskedView(tab: ManagedTab, state: DeskMaskState): void {
    // Fullscreen, the page is placed as the whole window is (#applyLayout).
    if (state.suspended) return;
    const size = maskViewSize(state);
    const fits = state.applied !== null && state.applied.key === state.key && state.applied.width === size.width && state.applied.height === size.height;
    if (!fits) {
      this.#settleViewVisible(tab.view, false);
      this.#aimDeskMask(tab, state);
      return;
    }
    const want = state.want;
    if (want !== null && want.shown) {
      settleViewBounds(tab.view, want.bounds);
      this.#settleViewVisible(tab.view, true);
      return;
    }
    this.#settleViewVisible(tab.view, false);
    // Down, it is still captured for the window's still: at the size it shows the region at.
    const bounds = tab.view.getBounds();
    if (bounds.width !== size.width || bounds.height !== size.height) settleViewBounds(tab.view, { x: bounds.x, y: bounds.y, ...size });
  }

  /**
   * A masked page gone fullscreen: its override off, so the page fills the
   * screen as itself, and forwarded input goes as it is. Its mask is aimed
   * again when it leaves fullscreen (#applyLayout).
   */
  #suspendDeskMask(tab: ManagedTab, state: DeskMaskState): void {
    if (state.suspended) return;
    state.suspended = true;
    state.applied = null;
    const contents = tab.view.webContents;
    // Input goes to the page as it is now: no press of the mask's is down there any more.
    this.#deskMaskButtons.clear();
    this.#unguardSyntheticDragsSoon(contents, "mask");
    void this.#deskMaskStep(tab.info.id, async () => {
      if (contents.isDestroyed() || !contents.debugger.isAttached() || !state.suspended) return;
      await contents.debugger.sendCommand("Emulation.clearDeviceMetricsOverride");
    });
  }

  /**
   * Take a page's mask off. The page shows all of itself again, still
   * laid out at its own box by the override (no region now): its view is
   * down at the region's size, and its window grows back through every
   * size between, none of which the page is to be given. The override
   * comes off once the view is shown at that box (#settleDeskRelease).
   */
  #clearDeskMask(tabId: string): void {
    const state = this.#deskMasks.get(tabId);
    if (state === undefined) return;
    this.#deskMasks.delete(tabId);
    const tab = this.#tabs.get(tabId);
    if (tab === undefined || tab.view.webContents.isDestroyed()) return;
    const contents = tab.view.webContents;
    contents.debugger.removeListener("message", state.onMessage);
    // Nor any press the mask forwarded and never saw come up: the page's drags are the person's own again.
    this.#deskMaskButtons.clear();
    this.#unguardSyntheticDragsSoon(contents, "mask");
    const width = Math.round(state.mask.pageWidth);
    const height = Math.round(state.mask.pageHeight);
    // Down, at its box: a still taken meanwhile is of the whole page as it will be.
    this.#settleViewVisible(tab.view, false);
    const bounds = tab.view.getBounds();
    settleViewBounds(tab.view, { x: bounds.x, y: bounds.y, width, height });
    const release: DeskMaskRelease = { contents, width, height, timer: null };
    this.#deskReleases.set(tabId, release);
    void this.#deskMaskStep(tabId, async () => {
      if (contents.isDestroyed() || !contents.debugger.isAttached()) return;
      const session = contents.debugger;
      await session.sendCommand("Emulation.setDeviceMetricsOverride", deskMaskMetrics(width, height));
      if (state.scriptId !== null) await session.sendCommand("Page.removeScriptToEvaluateOnNewDocument", { identifier: state.scriptId }).catch(() => undefined);
      await session.sendCommand("Runtime.removeBinding", { name: DESK_MASK_BINDING }).catch(() => undefined);
    }).then(() => {
      // Placed meanwhile as a plain page: its box is the layout's again.
      if (this.#tabs.get(tabId) === tab && !this.#deskMasks.has(tabId)) this.#applyLayout();
    });
  }

  /**
   * Where the layout put a page whose mask came off (null: not on screen).
   * Shown at its box, the override comes off a frame later, and the page —
   * laid out at that box all along — never knows. Shown at another size, it
   * comes off once that size has held a moment: the window was resized,
   * and the page is resized with it, as any is. Not shown, it waits.
   */
  #settleDeskRelease(tab: ManagedTab, shownAt: ContentBounds | null): void {
    const release = this.#deskReleases.get(tab.info.id);
    if (release === undefined) return;
    if (release.timer !== null) clearTimeout(release.timer);
    release.timer = null;
    if (shownAt === null) return;
    const atBox = Math.abs(shownAt.width - release.width) <= 1 && Math.abs(shownAt.height - release.height) <= 1;
    release.timer = setTimeout(() => this.#endDeskRelease(tab, atBox), atBox ? 0 : DESK_RELEASE_SETTLE_MS);
  }

  /** The override off a page whose mask came off: it lays out at its view's size again. */
  #endDeskRelease(tab: ManagedTab, settle = false): void {
    const tabId = tab.info.id;
    const release = this.#deskReleases.get(tabId);
    if (release === undefined) return;
    if (release.timer !== null) clearTimeout(release.timer);
    release.timer = null;
    const { contents } = release;
    void this.#deskMaskStep(tabId, async () => {
      // Shown at its box just now: a frame for the view to be drawn at it first.
      if (settle) await this.#settleFrame(tab);
      if (this.#deskReleases.get(tabId) !== release) return;
      this.#deskReleases.delete(tabId);
      if (contents.isDestroyed()) return;
      if (contents.debugger.isAttached()) await contents.debugger.sendCommand("Emulation.clearDeviceMetricsOverride").catch(() => undefined);
      releaseDebugger(contents, "desk-mask");
      // Zoomed for its window's size since (DeskZoomState): set now that the override is off.
      const zoom = this.#deskZooms.get(tabId);
      if (zoom !== undefined && this.#tabs.get(tabId) === tab) {
        zoom.applied = null;
        this.#applyDeskZoom(tab, zoom);
      }
    });
  }

  // ── Desk zooms (DeskZoomState) ────────────────────────────────────────────

  /**
   * The desk's zoomed pages now: new ones zoomed, sizes followed, the rest set back to their views. A page an
   * extension holds (docs/extensions.md §5 `capture.hold`) is never one: it stays at 100% while it is recorded, and
   * takes its zoom again once let go (holdExtensionTabs).
   */
  #syncDeskZooms(reported: readonly DeskZoomedPage[]): void {
    const pages = this.#extensionHeld.size === 0 ? reported : reported.filter((page) => !this.#extensionHeld.has(page.tabId));
    const wanted = new Map(pages.map((page) => [page.tabId, page]));
    for (const [tabId, state] of [...this.#deskZooms]) {
      const tab = this.#tabs.get(tabId);
      // Gone from the list, or its page is another now (it slept, and woke): set back, or forgotten.
      if (!wanted.has(tabId) || tab === undefined || tab.view.webContents !== state.contents) this.#clearDeskZoom(tabId);
    }
    for (const page of pages) {
      const tab = this.#tabs.get(page.tabId);
      if (tab === undefined || tab.view.webContents.isDestroyed()) continue;
      let state = this.#deskZooms.get(page.tabId);
      if (state === undefined) {
        const contents = tab.view.webContents;
        const created: DeskZoomState = {
          contents,
          width: page.width,
          height: page.height,
          zoom: page.zoom,
          applied: null,
          suspended: false,
          // A new document may be another renderer's, which knows nothing of the emulation.
          onNavigate: () => {
            if (this.#deskZooms.get(page.tabId) !== created) return;
            created.applied = null;
            this.#applyDeskZoom(tab, created);
          },
        };
        contents.on("did-navigate", created.onNavigate);
        this.#deskZooms.set(page.tabId, created);
        state = created;
      }
      state.width = Math.max(1, Math.round(page.width));
      state.height = Math.max(1, Math.round(page.height));
      state.zoom = page.zoom;
      this.#applyDeskZoom(tab, state);
    }
  }

  /**
   * Emulate the page's zoomed box, unless that is what is in place (or it is
   * fullscreen) — or the page has no document yet (#committedPages): its
   * first navigation applies it (DeskZoomState.onNavigate). Nor while
   * another emulation owns the page — a mask's override or its release, the
   * sidebar card's presentation — which sets this one again as it goes
   * (#endDeskRelease, #releasePresentation): the two would undo each other.
   */
  #applyDeskZoom(tab: ManagedTab, state: DeskZoomState): void {
    const contents = tab.view.webContents;
    if (state.suspended || contents.isDestroyed() || contents !== state.contents || !this.#committedPages.has(contents)) return;
    const tabId = tab.info.id;
    if (this.#deskMasks.has(tabId) || this.#deskReleases.has(tabId) || this.#presentation?.tabId === tabId) return;
    const key = deskZoomKey(state);
    if (state.applied === key) return;
    contents.enableDeviceEmulation({
      screenPosition: "desktop",
      screenSize: { width: 0, height: 0 },
      viewPosition: { x: 0, y: 0 },
      deviceScaleFactor: 0,
      viewSize: deskZoomViewport(state),
      scale: state.zoom,
    });
    state.applied = key;
    // The emulation is this one now: an off-screen viewport the page had is gone with it.
    tab.offscreenViewport = false;
  }

  /**
   * A page no longer zoomed: it lays out at its view's own size again —
   * unless it is masked now (a window zoomed for its size, masked): its
   * mask's override takes the emulation over where it stands, at the box the
   * page is laid out at already. Taken off first, the page laid out at its
   * view's size for a moment (two resizes) before the override put it back.
   * Nor while the sidebar's card or the floating player presents it (its
   * window popped out, put away or closing as it plays): the card holds the
   * viewport the page has, its zoom's (#paneSizes), until it lets it go.
   */
  #clearDeskZoom(tabId: string): void {
    const state = this.#deskZooms.get(tabId);
    if (state === undefined) return;
    this.#deskZooms.delete(tabId);
    if (state.contents.isDestroyed()) return;
    state.contents.removeListener("did-navigate", state.onNavigate);
    const masked = this.#desk?.masks?.some((page) => page.tabId === tabId) === true;
    if (state.applied === null || masked) return;
    if (this.#presentation?.tabId === tabId) {
      this.#paneSizes.set(tabId, deskZoomViewport(state));
      return;
    }
    // (Not on a page whose renderer is gone: disableDeviceEmulation there takes main down — a page held while its window
    // was resized, crashed, and let go. Its next document starts with none.)
    if (!this.#committedPages.has(state.contents)) return;
    state.contents.disableDeviceEmulation();
  }

  /** The scale a page is drawn at in its view: a desk page zoomed for its size (DeskZoomState) at its zoom, while that is in place. */
  #drawnScale(tab: ManagedTab): number {
    const zoom = this.#deskZooms.get(tab.info.id);
    return zoom !== undefined && zoom.applied !== null && zoom.contents === tab.view.webContents ? zoom.zoom : 1;
  }

  /** A zoomed page gone fullscreen (a player's own button) is the page itself on the whole screen, until it comes back. */
  #suspendDeskZoom(tab: ManagedTab, state: DeskZoomState): void {
    if (state.suspended) return;
    state.suspended = true;
    if (state.applied !== null && !tab.view.webContents.isDestroyed() && this.#committedPages.has(tab.view.webContents)) tab.view.webContents.disableDeviceEmulation();
    state.applied = null;
  }

  /**
   * The pointer came onto a desk page, or went off it, or into or out of
   * its top band, or of the band near its top that keeps a drawer out: a
   * minimized window peeking from the desk's foot rises while it is on it,
   * and a window's drawer comes out and stays out — and over a live page the
   * shell hears no pointer (onDeskHover). Told once each change.
   */
  #noteDeskHover(tabId: string, over: boolean, top = false, near = top): void {
    const hovered = this.#deskHovered;
    if (over) {
      if (hovered?.tabId === tabId && hovered.top === top && hovered.near === near) return;
      if (hovered !== null && hovered.tabId !== tabId) this.#hooks.onDeskHover?.({ tabId: hovered.tabId, over: false, top: false, near: false });
      this.#deskHovered = { tabId, top, near };
      this.#hooks.onDeskHover?.({ tabId, over: true, top, near });
      return;
    }
    if (hovered?.tabId !== tabId) return;
    this.#deskHovered = null;
    this.#hooks.onDeskHover?.({ tabId, over: false, top: false, near: false });
  }

  /** An event of the grabbed press, in the window's content box. */
  #deskPoint(tab: ManagedTab, mouse: Electron.MouseInputEvent, offset: { x: number; y: number } | null): { x: number; y: number } {
    if (offset !== null && hasScreenPoint(mouse)) return { x: mouse.globalX! + offset.x, y: mouse.globalY! + offset.y };
    const bounds = tab.view.getBounds();
    return { x: bounds.x + mouse.x, y: bounds.y + mouse.y };
  }

  /** The shell's move is over, however it ended: a press still marked as grabbed is not one any more. */
  releaseDeskGrab(): void {
    const grab = this.#deskGrab;
    if (grab === null) return;
    this.#deskGrab = null;
    const tab = this.#tabs.get(grab.tabId);
    if (tab !== undefined) this.#setDeskCursor(tab, this.#deskKeyHeld ? "grab" : null);
  }

  #endDeskGrab(phase: "up" | "cancel"): void {
    const grab = this.#deskGrab;
    if (grab === null) return;
    this.#deskGrab = null;
    const tab = this.#tabs.get(grab.tabId);
    if (tab !== undefined) this.#setDeskCursor(tab, null);
    this.#hooks.onDeskSample?.({ x: 0, y: 0, phase });
  }

  /**
   * Force a cursor over a whole desk page, or give the page its own back.
   * An !important rule outranks what pages declare for the cursor, and the
   * hand shows the moment the key goes down rather than on the next move
   * over an element that happens to be a link. Author-origin, not user: on
   * Electron 43 removeInsertedCSS leaves a user-origin sheet in place, so
   * every grab key pressed over the desk left its pages the hand for good.
   */
  #setDeskCursor(tab: ManagedTab, cursor: "grab" | "grabbing" | null): void {
    const tabId = tab.info.id;
    const contents = tab.view.webContents;
    const current = this.#deskCursors.get(tabId);
    if ((current?.cursor ?? null) === cursor) return;
    if (current !== undefined) {
      this.#deskCursors.delete(tabId);
      void current.key.then((key) => {
        if (key !== null && !contents.isDestroyed()) void contents.removeInsertedCSS(key).catch(() => undefined);
      });
    }
    if (cursor === null || contents.isDestroyed()) return;
    this.#deskCursors.set(tabId, {
      cursor,
      key: contents
        .insertCSS(`*, *::before, *::after { cursor: ${cursor} !important; }`)
        .catch(() => null),
    });
  }

  /**
   * Capture the live panes without hiding them. The shell decodes and paints
   * these frames first, then calls setOverlay(true): the native-to-still swap
   * is between identical composited frames instead of exposing a blank pane.
   */
  async prepareOverlay(options: { keepFullscreen?: boolean } = {}): Promise<PaneStill[]> {
    const request = ++this.#overlayRequest;
    // Another overlay is coming up; it keeps the keyboard.
    this.#focusPageUntil = 0;
    this.#passedKeystroke = null;
    if (this.#overlayActive) return [];
    // A modal over a fullscreen video would veil the whole screen; end the
    // presentation the way Chrome does when its own UI comes up. Not for the
    // screenshot selector: it is drawn over a picture of the fullscreen page,
    // which is back, still fullscreen, once an area is chosen.
    if (options.keepFullscreen !== true) this.#exitHtmlFullscreen();
    const stills = await this.#captureVisibleStills("jpeg");
    // A later prepare or lower owns the hand-off now.
    if (request !== this.#overlayRequest) return [];
    this.#overlayPreparedRequest = request;
    return stills;
  }

  /** Commit a prepared raise, or lower immediately and cancel any preparation. */
  setOverlay(active: boolean): void {
    if (!active) {
      ++this.#overlayRequest;
      this.#overlayPreparedRequest = null;
      this.#overlayActive = false;
      this.#applyLayout();
      return;
    }
    if (this.#overlayActive) return;
    if (this.#overlayPreparedRequest !== this.#overlayRequest) return;
    this.#overlayPreparedRequest = null;
    this.#overlayActive = true;
    this.#applyLayout();
  }

  async #captureVisibleStills(
    format: StillFormat = "png",
  ): Promise<PaneStill[]> {
    const captures = this.#layout.views.map(async ({ tabId }): Promise<PaneStill | null> => {
      const tab = this.#tabs.get(tabId);
      if (
        tab === undefined ||
        !tab.view.getVisible() ||
        tab.view.webContents.isDestroyed() ||
        // The shell draws the home page and the brief itself; the view has nothing to show.
        isShellPageUrl(tab.info.url)
      )
        return null;
      // A pane with no picture to have — none drawn yet, none in time — simply shows its background: what asked
      // (the address bar, a menu) comes up over it all the same.
      const image = await pictureOf(tab.view.webContents);
      if (image === null) return null;
      try {
        return { tabId, dataUrl: encodeStill(fitStillToView(image, tab.view.getBounds().width), format) };
      } catch {
        return null;
      }
    });
    return (await Promise.all(captures)).filter((still): still is PaneStill => still !== null);
  }

  /** The live tab whose page is in HTML fullscreen. */
  #fullscreenTab(): ManagedTab | null {
    if (this.#fullscreenTabId === null) return null;
    const tab = this.#tabs.get(this.#fullscreenTabId);
    if (tab === undefined || tab.view.webContents.isDestroyed()) return null;
    return tab;
  }

  /**
   * The fullscreen page is being taken down (closed, suspended, or moved to
   * another space) without leaving fullscreen. Forget it, and if it was the
   * page that took the window fullscreen, bring the window back — once any
   * transition still running has ended (see #windowFullScreenSettled).
   */
  #releaseFullscreen(tabId: string): void {
    if (this.#fullscreenTabId !== tabId) return;
    this.#fullscreenTabId = null;
    this.#fullscreenExitPending = false;
    // The page never left fullscreen for itself, so nothing has undone what
    // entering it did: the card's corners are still square, and every other
    // pane is still hidden under the one page that owned the whole content
    // box. Undo both here rather than in each caller — when the page found
    // the window already fullscreen there is no window transition coming,
    // and so no later pass that would put the panes back.
    this.#tabs.get(tabId)?.view.setBorderRadius(this.#settings().appearance.radius);
    if (this.#fullscreenTookWindow && this.#window.isFullScreen()) {
      if (!this.#windowFullScreenSettled) {
        this.#windowReleasePending = true;
        this.#applyLayout();
        return;
      }
      this.#window.setFullScreen(false);
    }
    this.#applyLayout();
  }

  /**
   * Ask the fullscreen page to leave fullscreen. There is no main-process
   * call for this: only the page can exit, and exiting from the top document
   * also ends fullscreen for an embedded player in a frame. The page's
   * leave-html-full-screen then restores the layout.
   */
  #exitHtmlFullscreen(): void {
    const tab = this.#fullscreenTab();
    if (tab === null) return;
    if (this.#window.isFullScreen() && !this.#windowFullScreenSettled) {
      this.#fullscreenExitPending = true;
      return;
    }
    void tab.view.webContents
      .executeJavaScript(
        "document.fullscreenElement !== null && document.exitFullscreen().catch(() => {})",
        true,
      )
      .catch(() => {
        // A crashed or navigating page has nothing left to exit.
      });
  }

  #applyLayout(): void {
    // (Once this layout is in place: a held page may have a view to be drawn under now.)
    if (this.#liveUnlaid.size > 0) queueMicrotask(() => this.#retryLiveLayouts());
    const layout = this.#layout;
    const fullscreen = this.#fullscreenTab();
    if (fullscreen !== null) {
      // One page owns the whole content box, above the pane layout the
      // renderer reports; every other page and the Glance stay out of sight
      // until it leaves fullscreen.
      const { width, height } = this.#window.getContentBounds();
      for (const tab of this.#tabs.values())
        if (tab !== fullscreen) this.#settleViewVisible(tab.view, false);
      // A masked page gone fullscreen (the player's own button) is the whole page for as long as it is.
      const maskedFullscreen = this.#deskMasks.get(fullscreen.info.id);
      if (maskedFullscreen !== undefined) this.#suspendDeskMask(fullscreen, maskedFullscreen);
      const zoomedFullscreen = this.#deskZooms.get(fullscreen.info.id);
      if (zoomedFullscreen !== undefined) this.#suspendDeskZoom(fullscreen, zoomedFullscreen);
      this.#endDeskRelease(fullscreen);
      if (this.#glance !== null) this.#settleViewVisible(this.#glance.tab.view, false);
      settleViewBounds(fullscreen.view, {
        x: 0,
        y: 0,
        width: Math.max(1, width),
        height: Math.max(1, height),
      });
      this.#settleViewVisible(fullscreen.view, !this.#overlayActive);
      this.#syncMediaPresentation(null);
      // Under an overlay that keeps the page fullscreen (the screenshot selector) the keyboard is the shell's,
      // and the page's again once it is down, as below.
      if (this.#overlayActive) this.#handKeyboardToShell();
      this.#settleKeyboardBack();
      return;
    }
    const visible = new Set(layout.views.map(({ tabId }) => tabId));
    let presented: { tab: ManagedTab; bounds: ContentBounds } | null = null;
    for (const [tabId, tab] of this.#tabs) {
      const panePlacement = layout.views.find(
        (candidate) => candidate.tabId === tabId,
      );
      const previewPlacement = this.#mediaPreview?.tabId === tabId ? this.#mediaPreview : null;
      const placement = panePlacement === undefined ? previewPlacement : this.#followedBounds(panePlacement);
      const masked = this.#deskMasks.get(tabId);
      // Back from fullscreen: its mask is aimed afresh.
      if (masked !== undefined && masked.suspended) {
        masked.suspended = false;
        masked.applied = null;
      }
      const zoomed = this.#deskZooms.get(tabId);
      if (zoomed !== undefined && zoomed.suspended) {
        zoomed.suspended = false;
        this.#applyDeskZoom(tab, zoomed);
      }
      if (
        placement === undefined ||
        placement === null ||
        placement.bounds.width < 1 ||
        placement.bounds.height < 1
      ) {
        // (Warmed under the page in use for a choice about to come: it stays, unseen, until chosen or let go.)
        if (this.#prewarm?.shown === true && this.#prewarm.tabId === tabId && !this.#overlayActive) continue;
        this.#settleViewVisible(tab.view, false);
        if (masked !== undefined) {
          masked.want = null;
          this.#placeMaskedView(tab, masked);
        }
        // Down, a zoomed page is captured for its window's still: all of its box, not the part a peeking window shows.
        if (zoomed !== undefined) {
          const down = tab.view.getBounds();
          settleViewBounds(tab.view, { x: down.x, y: down.y, width: zoomed.width, height: zoomed.height });
        }
        this.#settleDeskRelease(tab, null);
        continue;
      }
      const bounds = {
        x: Math.max(0, Math.round(placement.bounds.x)),
        y: Math.max(0, Math.round(placement.bounds.y)),
        width: Math.max(1, Math.round(placement.bounds.width)),
        height: Math.max(1, Math.round(placement.bounds.height)),
      };
      // The viewport the page lays out at in its pane: a zoomed desk page's is its zoom's, not its view's.
      if (panePlacement !== undefined)
        this.#paneSizes.set(tabId, zoomed !== undefined && zoomed.applied !== null ? deskZoomViewport(zoomed) : { width: bounds.width, height: bounds.height });
      if (masked !== undefined && panePlacement !== undefined) {
        masked.want = {
          bounds,
          shown: !this.#waking.has(tabId) && tab.info.crashed === undefined && !this.#overlayActive && this.#glance?.ownerRecessed !== true && visible.has(tabId),
        };
        if (masked.want.shown && tab.offscreenViewport) this.#releaseOffscreenViewport(tab);
        this.#placeMaskedView(tab, masked);
        continue;
      }
      settleViewBounds(tab.view, bounds);
      // A pane comes down for a raised overlay (its still is painted under
      // the modal) and while a Glance's owner is recessed — until the shell
      // has its still painted. The sidebar's video card is neither: it sits
      // beside the page, not under what is drawn over it, so the page it
      // presents stays live through a Glance or a settings page. The shell
      // drops the preview itself when something paints over the sidebar
      // (components/MediaStack.tsx).
      // A shell-drawn page (home, the brief) is the shell's drawing in this
      // pane's box: its own view stays down under it
      // (@pistachio/shell-contracts/shell-pages).
      const shown =
        !isShellPageUrl(tab.info.url) &&
        !this.#waking.has(tabId) &&
        // A dead page's view stays down: the window says so and offers Reload.
        tab.info.crashed === undefined &&
        (panePlacement !== undefined
          ? !this.#overlayActive &&
            this.#glance?.ownerRecessed !== true &&
            visible.has(tabId)
          : previewPlacement !== null);
      this.#settleViewVisible(tab.view, shown);
      this.#settleDeskRelease(tab, shown ? bounds : null);
      // Drawn at a real size now: a viewport emulated while it was off
      // screen (#ensureViewport) gives way to the pane's own.
      if (shown && tab.offscreenViewport) this.#releaseOffscreenViewport(tab);
      if (shown && panePlacement === undefined && previewPlacement !== null)
        presented = { tab, bounds };
    }
    this.#syncMediaPresentation(presented);
    this.#handKeyboardToShell();
    this.#settlePageFocus();
    const glance = this.#glance;
    if (glance !== null) {
      if (glance.bounds !== null) settleViewBounds(glance.tab.view, glance.bounds);
      // Bounds go null when the shell takes the view down for its closing
      // flight; until then a layout pass must not hide a page mid-capture.
      this.#settleViewVisible(
        glance.tab.view,
        !this.#overlayActive && glance.bounds !== null,
      );
    }
    this.#settleKeyboardBack();
    // (A Glance back with its tab, once that tab's page is up: its backdrop taken afresh.)
    this.#settleBackdrop();
  }

  /**
   * A pane's box for the window as it is now: the shell's, or — the switch, a box the shell said follows the window
   * (ViewFollow) laid out for another size — carried to this one, rounded as the shell rounds it, so the shell's next
   * word for this size is the same box. A word laid out for an older size so never puts a page back where it was.
   */
  #followedBounds(placement: BrowserLayout["views"][number]): { tabId: string; bounds: ContentBounds } {
    const follow = placement.follow;
    const at = this.#layout.for;
    if (follow === undefined || at === undefined || this.#window.isDestroyed()) return placement;
    const { width, height } = this.#window.getContentBounds();
    const dw = width - at.width;
    const dh = height - at.height;
    if (dw === 0 && dh === 0) return placement;
    return { tabId: placement.tabId, bounds: followedBox(follow, dw, dh) };
  }

  /** A frozen page (perf flag "tab-freeze") runs again before it is seen: the thaw reaches the renderer ahead of the show. */
  #thawIfFrozen(view: WebContentsView): void {
    if (this.#frozen.delete(view)) thawPage(view.webContents);
  }

  /** Show or hide a page's native view only on a real transition, as settleViewBounds. */
  #settleViewVisible(view: WebContentsView, visible: boolean): void {
    if (view.getVisible() === visible) return;
    if (visible) {
      this.#viewHiddenAt.delete(view);
      this.#thawIfFrozen(view);
    } else this.#viewHiddenAt.set(view, Date.now());
    view.setVisible(visible);
    if (visible) this.#releaseRestingPointer(view);
    else this.#forgetDeskHover(view);
  }

  /**
   * A desk page taken down under the pointer (its window drawn, or an
   * overlay raised over the desk) hears nothing of it going on macOS, and
   * shown again it is told the pointer left without the desk hearing
   * (#releaseRestingPointer): the shell would keep the pointer on it — a
   * drawer left out, a parked window left raised — and the next move on it
   * would be a repeat main keeps to itself. Say it left now, as Chromium
   * itself does under Playwright, so the next move on it is an entry.
   */
  #forgetDeskHover(view: WebContentsView): void {
    const hovered = this.#deskHovered;
    if (hovered !== null && this.#tabs.get(hovered.tabId)?.view === view) this.#noteDeskHover(hovered.tabId, false);
  }

  /**
   * A page shown again under a resting pointer is told the pointer left it.
   * Down, it heard nothing of the pointer going (the shell drew its still
   * there and set its own cursor), and Chromium on macOS sets a page's cursor
   * only when the page asks for a different one: its links and buttons kept
   * the shell's arrow, as if something invisible lay over them, until the
   * pointer crossed text or left the page. The leave makes the next move an
   * entry, which sets the page's cursor afresh. (Launched by Playwright,
   * Chromium sends that leave itself as the page goes down: specs never see
   * the stale cursor.)
   * Only under the pointer, since coming onto the page later is an entry
   * anyway, and at the pointer's own point: a leave at the page's corner is
   * what exit-intent scripts take for the pointer heading off the page. The
   * desk hears nothing of it (#handleDeskMouse): the pointer has not moved.
   */
  #releaseRestingPointer(view: WebContentsView): void {
    const contents = view.webContents;
    if (contents.isDestroyed() || this.#window.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const content = this.#window.getContentBounds();
    const box = view.getBounds();
    const x = cursor.x - content.x - box.x;
    const y = cursor.y - content.y - box.y;
    if (x < 0 || y < 0 || x >= box.width || y >= box.height) return;
    this.#releasingPointer = true;
    try {
      contents.sendInputEvent({ type: "mouseLeave", x: Math.round(x), y: Math.round(y) });
    } finally {
      this.#releasingPointer = false;
    }
  }

  /**
   * The shell's own document takes the keyboard whenever what is on screen
   * is the shell's drawing: a shell-drawn page — the home page, the daily
   * brief — (drawn in the pane, its tab's view kept down under it —
   * @pistachio/shell-contracts/shell-pages) and a raised
   * overlay (the address bar, settings, the tab switcher: the panes under it
   * are stills). A tab view that still holds the keyboard then — the page ⌘L
   * or ⌘T was pressed over, hidden now — would take the typing the shell's
   * focused field is waiting for, into a page nobody can see. And hiding a
   * view can drop its focus on the floor instead, leaving nobody with the
   * keyboard; the shell takes it then too. A hidden view never rightly keeps
   * the keyboard, whatever is showing.
   *
   * Not from the shell's own prompt, though (`shellViewHoldsKeyboard`): the
   * desk's pill over the pages is a view of its own, and the keyboard in its
   * field is the shell's already. Until 2026-11-20 it counted as nobody's:
   * on the home page, the brief, or a space with nothing in use, the next
   * layout of the views, or the window coming to the front, took the
   * keyboard out of the field, and the pill, empty, went back into the nub
   * (a recording holds it out whoever has the keyboard, so the microphone's
   * droplet showed nothing of it). Specs never saw it: the window is not the
   * key window while the screen is locked, and Playwright's pages are never
   * told they lost the keyboard.
   */
  #handKeyboardToShell(): void {
    const active = this.#activeTabId === null ? undefined : this.#tabs.get(this.#activeTabId);
    // (Nothing in use — an empty space in front, docs/spaces.md §1 — is the shell's too.)
    const shellOwns = this.#overlayActive || this.#activeTabId === null || (active !== undefined && isShellPageUrl(active.info.url));
    for (const tab of this.#tabs.values()) {
      const contents = tab.view.webContents;
      if (contents.isDestroyed() || !contents.isFocused()) continue;
      if (shellOwns || !tab.view.getVisible()) this.#hooks.focusShell?.();
      return;
    }
    if (
      shellOwns &&
      this.#window.isFocused() &&
      !this.#window.webContents.isDestroyed() &&
      !this.#window.webContents.isFocused() &&
      this.#hooks.shellViewHoldsKeyboard?.() !== true
    )
      this.#hooks.focusShell?.();
  }

  /**
   * Put the sidebar card's page into — or take it out of — its presentation.
   *
   * The card is a fraction of the pane the page was laid out in, so sizing
   * the view to it would resize the DOCUMENT: a responsive site re-lays out
   * at ~230px, a virtualized feed recycles the rows around the scroll offset
   * (taking the playing element out of the document with them), and the
   * offset the person left behind is gone by the time they come back. So the
   * view shrinks but the page does not: Chromium's own view emulation keeps
   * the pane-sized viewport and draws it scaled into the card, which is the
   * one change a page cannot notice. The page's slice of that viewport is
   * the card-shaped band at its top, and `aspect` is what tells the preload
   * to lay its video into exactly that band.
   */
  #syncMediaPresentation(
    presented: { tab: ManagedTab; bounds: ContentBounds } | null,
  ): void {
    const next = presented === null ? null : this.#presentationFor(presented);
    const previous = this.#presentation;
    if (
      previous?.tabId === next?.tabId &&
      previous?.aspect === next?.aspect &&
      previous?.scale === next?.scale &&
      previous?.viewport?.width === next?.viewport?.width &&
      previous?.viewport?.height === next?.viewport?.height
    ) {
      return;
    }
    if (previous !== null && previous.tabId !== next?.tabId) this.#releasePresentation(previous);
    this.#presentation = next;
    if (next === null || presented === null) return;
    const contents = presented.tab.view.webContents;
    this.#cancelPresentationRelease(next.tabId);
    if (next.viewport !== null) {
      contents.enableDeviceEmulation({
        screenPosition: "desktop",
        screenSize: { width: 0, height: 0 },
        viewPosition: { x: 0, y: 0 },
        deviceScaleFactor: 0,
        viewSize: next.viewport,
        scale: next.scale,
      });
    } else if (previous !== null && previous.viewport !== null) {
      contents.disableDeviceEmulation();
    }
    contents.send(IPC.mediaPresentation, { aspect: next.aspect } satisfies MediaPresentation);
  }

  /**
   * Hand a page back the viewport it keeps while presented.
   *
   * The view's own box has to come back first — the page is leaving the card
   * either for its pane or for no placement at all, and clearing the
   * emulation over a card-sized view is what would finally hand the document
   * the card's size, which is the reflow this whole path exists to avoid.
   * That box travels to the renderer through the compositor while the
   * emulation IPC goes straight there, so it can arrive second: hold the
   * viewport at the pane, one-to-one, and clear the override only once the
   * new box has had time to land.
   */
  #releasePresentation(previous: InstalledPresentation): void {
    const tab = this.#tabs.get(previous.tabId);
    if (tab === undefined || tab.view.webContents.isDestroyed()) return;
    const contents = tab.view.webContents;
    contents.send(IPC.mediaPresentation, null);
    if (previous.viewport === null) return;
    // Back to a desk window zoomed for its size (DeskZoomState): held at its zoom's viewport, drawn at its zoom.
    const zoom = this.#deskZooms.get(previous.tabId);
    const zoomed = zoom !== undefined && !zoom.suspended && zoom.contents === contents ? zoom : null;
    const pane = this.#paneSizes.get(previous.tabId) ?? previous.viewport;
    if (!this.#layout.views.some(({ tabId }) => tabId === previous.tabId)) {
      const { x, y } = tab.view.getBounds();
      tab.view.setBounds({ x, y, width: zoomed?.width ?? pane.width, height: zoomed?.height ?? pane.height });
    }
    contents.enableDeviceEmulation({
      screenPosition: "desktop",
      screenSize: { width: 0, height: 0 },
      viewPosition: { x: 0, y: 0 },
      deviceScaleFactor: 0,
      viewSize: zoomed === null ? pane : deskZoomViewport(zoomed),
      scale: zoomed?.zoom ?? 1,
    });
    this.#cancelPresentationRelease(previous.tabId);
    this.#presentationReleases.set(
      previous.tabId,
      setTimeout(() => {
        this.#presentationReleases.delete(previous.tabId);
        if (contents.isDestroyed()) return;
        // A desk window's page zoomed for its size (DeskZoomState) is laid out at its zoom's box again, not its view's —
        // unless it went fullscreen from the card (its zoom suspended): it is the page itself on the whole screen.
        const zoom = this.#deskZooms.get(previous.tabId);
        if (zoom === undefined || zoom.suspended) {
          contents.disableDeviceEmulation();
          return;
        }
        zoom.applied = null;
        this.#applyDeskZoom(tab, zoom);
      }, PRESENTATION_RELEASE_MS),
    );
  }

  #cancelPresentationRelease(tabId: string): void {
    const timer = this.#presentationReleases.get(tabId);
    if (timer === undefined) return;
    clearTimeout(timer);
    this.#presentationReleases.delete(tabId);
  }

  /** The emulation and band a card of these bounds asks of its page. */
  #presentationFor({
    tab,
    bounds,
  }: {
    tab: ManagedTab;
    bounds: ContentBounds;
  }): InstalledPresentation {
    // A desk window's page zoomed for its size (DeskZoomState) is laid out at its zoom's viewport, not its view's.
    const zoom = this.#deskZooms.get(tab.info.id);
    const pane = zoom !== undefined && zoom.applied !== null && zoom.contents === tab.view.webContents ? deskZoomViewport(zoom) : this.#paneSizes.get(tab.info.id);
    const aspect = rounded(bounds.height / bounds.width);
    // A page that has never been laid out in a pane has no viewport worth
    // keeping, so the card simply is its viewport, and the band is all of it.
    if (pane === undefined || pane.width < 1 || pane.height < 1)
      return { tabId: tab.info.id, aspect, scale: 1, viewport: null };
    return {
      tabId: tab.info.id,
      aspect,
      scale: rounded(bounds.width / pane.width),
      viewport: pane,
    };
  }

  async captureContext(tabId: string): Promise<CapturedPageContext> {
    const value = await this.#requireTab(tabId).view.webContents
      .executeJavaScript(`(() => ({
      selectedText: String(globalThis.getSelection?.()?.toString() ?? "").slice(0, 12000),
      formState: [...document.querySelectorAll("input, textarea, select")]
        .filter((element) => !(element instanceof HTMLInputElement) || !["hidden", "password"].includes(element.type))
        .map((element) => ({
        name: element.getAttribute("name") || element.id || "unnamed",
        type: element instanceof HTMLInputElement ? element.type : element.tagName.toLowerCase(),
        value: String(element.value ?? "").slice(0, 8000),
        })),
    }))()`);
    return value as CapturedPageContext;
  }

  /**
   * Read a compact, semantic view of a live page for the conversational agent.
   * This deliberately goes through the tab's existing WebContents so the
   * agent sees the same authenticated session and page state as the person.
   */
  async inspectPage(tabId: string): Promise<PageInspection> {
    const tab = await this.#ensureLiveTab(tabId);
    await this.#whenTabReady(tab);
    await this.#ensureViewport(tab);
    return tab.view.webContents.executeJavaScript(INSPECT_PAGE_SCRIPT) as Promise<PageInspection>;
  }

  /**
   * What a page says about itself, for a bookmark (@pistachio/shell-contracts/bookmarks
   * PageSnapshot): its meta tags, JSON-LD, the pictures it shows largest,
   * and an excerpt of its text — read through the tab's own WebContents,
   * so a page behind a sign-in is read as the person sees it.
   */
  async capturePage(tabId: string): Promise<PageSnapshot> {
    const value: unknown = await this.#requireTab(tabId).view.webContents.executeJavaScript(`(() => {
      const absolute = (raw) => {
        if (!raw) return null;
        try {
          const url = new URL(raw, document.baseURI);
          return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
        } catch {
          return null;
        }
      };
      const meta = [...document.querySelectorAll("meta[property], meta[name], meta[itemprop]")]
        .map((tag) => ({
          name: String(tag.getAttribute("property") || tag.getAttribute("name") || tag.getAttribute("itemprop") || "").trim().toLowerCase(),
          content: String(tag.getAttribute("content") || "").replace(/\\s+/g, " ").trim().slice(0, 2000),
        }))
        .filter((tag) => tag.name !== "" && tag.content !== "")
        .slice(0, ${String(MAX_PAGE_META)});
      const links = [...document.querySelectorAll("link[rel][href]")]
        .map((tag) => ({ rel: String(tag.getAttribute("rel") || "").trim().toLowerCase(), href: absolute(tag.getAttribute("href")) }))
        .filter((tag) => tag.rel !== "" && tag.href !== null)
        .slice(0, 40);
      const jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')]
        .map((script) => {
          try {
            return JSON.parse(script.textContent || "");
          } catch {
            return null;
          }
        })
        .filter((block) => block !== null)
        .slice(0, ${String(MAX_PAGE_JSON_LD)});
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const pictures = [...document.images]
        .map((image) => {
          const rect = image.getBoundingClientRect();
          const src = absolute(image.currentSrc || image.src);
          const width = rect.width || image.naturalWidth;
          const height = rect.height || image.naturalHeight;
          const onScreen = rect.bottom > 0 && rect.top < viewport.height * 3;
          return { src, area: width * height, onScreen, square: Math.min(width, height) };
        })
        .filter((image) => image.src !== null && image.square >= 120 && !/\\b(sprite|icon|logo|pixel|spacer|tracking|badge|avatar)\\b/i.test(image.src))
        .sort((a, b) => Number(b.onScreen) - Number(a.onScreen) || b.area - a.area);
      const images = [];
      for (const picture of pictures) {
        if (!images.includes(picture.src)) images.push(picture.src);
        if (images.length >= ${String(MAX_PAGE_IMAGES)}) break;
      }
      const headline = String(document.querySelector("h1")?.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 300);
      const text = String(document.body?.innerText || "").replace(/\\s+/g, " ").trim().slice(0, ${String(MAX_PAGE_TEXT)});
      return {
        url: location.href,
        title: document.title,
        lang: document.documentElement.lang || "",
        meta,
        links,
        jsonLd,
        headline,
        images,
        text,
      };
    })()`);
    if (typeof value !== "object" || value === null) throw new Error("the page could not be read");
    return value as PageSnapshot;
  }

  /**
   * A page's HTML fetched over the active Space's session — its cookies,
   * so a listing behind a sign-in reads as the person would see it — for a
   * bookmark of an address that has no tab. Capped: a page is read for its
   * head and an excerpt, not archived.
   *
   * Every address in the chain is cleared before it is asked for, the first
   * and each redirect alike (`assertPublicUrl`). This read carries the
   * person's cookies to an address they did not choose — the agent names it,
   * and the agent may be acting on what some page told it — so an address
   * pointing back at this machine, its network, or a cloud metadata endpoint
   * would otherwise reach a private service with their credentials attached
   * and feed what it says to the model. Each hop is dialled at the address
   * that cleared, not at the name — the one exception being a hop that
   * really leaves through the identity gateway, which resolves and re-vets
   * the target itself and which Chromium never resolves for.
   */
  async fetchPageHtml(url: string, maxBytes = 2_000_000): Promise<string> {
    const spaceId = this.activeSpaceId();
    const partition = session.fromPartition(spacePartition(spaceId));
    const deadline = AbortSignal.timeout(PAGE_READ_TIMEOUT_MS);
    return readPageChain(
      url,
      partition,
      (vetted) => this.#requestPageThroughSession(partition, spaceId, vetted, deadline, maxBytes),
      async (vetted, pinned) =>
        requestPage(vetted, pinned, await pageReadHeaders(partition, vetted), deadline, maxBytes),
    );
  }

  /**
   * One hop through the Space session (§10.3): `net.request` with the
   * session's cookies and proxy rules, a per-request `login` listener that
   * answers ONLY the gateway's proxy challenge with the egress credential, a
   * redirect reported rather than followed (the caller vets the next
   * address), and the body cut at `maxBytes`. A second proxy challenge means
   * the credential was refused: the read fails and the credential is
   * refreshed for the next one.
   */
  #requestPageThroughSession(
    partition: Session,
    spaceId: string,
    url: URL,
    signal: AbortSignal,
    maxBytes: number,
  ): Promise<PageRead> {
    return new Promise<PageRead>((resolve, reject) => {
      const request = net.request({
        session: partition,
        url: url.href,
        method: "GET",
        useSessionCookies: true,
        redirect: "manual",
        headers: {
          accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "user-agent": partition.getUserAgent(),
        },
      });
      let settled = false;
      const finish = (run: () => void): void => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onDeadline);
        run();
      };
      const onDeadline = (): void => {
        finish(() => reject(new Error("the page took too long to read")));
        request.abort();
      };
      if (signal.aborted) {
        onDeadline();
        return;
      }
      signal.addEventListener("abort", onDeadline, { once: true });
      let challenges = 0;
      request.on("login", (authInfo, callback) => {
        const credential = this.#hooks.proxyCredentialFor?.(spaceId) ?? null;
        const ours =
          credential !== null &&
          authInfo.isProxy &&
          authInfo.host === credential.host &&
          authInfo.port === credential.port;
        if (!ours) {
          // An origin's own challenge, or another proxy: never the egress credential.
          callback();
          return;
        }
        challenges += 1;
        if (challenges > 1) {
          this.#hooks.onProxyCredentialRejected?.(spaceId);
          callback();
          finish(() => reject(new Error("the identity gateway refused this Mac's credential")));
          request.abort();
          return;
        }
        callback(credential.username, credential.password);
      });
      request.on("redirect", (_status, _method, redirectUrl) => {
        finish(() => resolve({ html: "", redirectTo: redirectUrl }));
        request.abort();
      });
      request.on("response", (response) => {
        const status = response.statusCode;
        if (status < 200 || status >= 300) {
          finish(() => reject(new Error(`the page answered ${String(status)}`)));
          request.abort();
          return;
        }
        const rawType = response.headers["content-type"];
        const type = Array.isArray(rawType) ? (rawType[0] ?? "") : String(rawType ?? "");
        if (type !== "" && !/text\/html|application\/xhtml/i.test(type)) {
          finish(() => reject(new Error(`not a web page (${type})`)));
          request.abort();
          return;
        }
        const chunks: Buffer[] = [];
        let received = 0;
        const html = (): string => Buffer.concat(chunks).toString("utf8");
        response.on("data", (chunk: Buffer) => {
          if (received >= maxBytes) return;
          const slice = chunk.length > maxBytes - received ? chunk.subarray(0, maxBytes - received) : chunk;
          chunks.push(slice);
          received += slice.length;
          if (received >= maxBytes) {
            finish(() => resolve({ html: html() }));
            request.abort();
          }
        });
        response.on("end", () => finish(() => resolve({ html: html() })));
        response.on("error", () => finish(() => resolve({ html: html() })));
      });
      request.on("error", (error: Error) => finish(() => reject(error)));
      request.on("abort", () => finish(() => reject(new Error("the page read was aborted"))));
      request.end();
    });
  }

  async clickPage(tabId: string, target: string): Promise<void> {
    const tab = await this.#ensureLiveTab(tabId);
    await this.#whenTabReady(tab);
    await this.#ensureViewport(tab);
    const clicked = await tab.view.webContents.executeJavaScript(clickPageScript(target));
    if (clicked !== true) throw new Error(`page control not found: ${target}`);
  }

  /**
   * Types by striking real keys through the input pipeline, not by setting
   * `.value` and dispatching synthetic events: search typeaheads, mention
   * pickers, and rich composers gate themselves on trusted keystrokes and
   * simply do not react to the synthetic path (a LinkedIn search box takes
   * the synthetic value silently and never opens its dropdown).
   *
   * Returns what the control holds afterwards, read back from the page, so
   * the caller reports ground truth instead of assuming the text landed.
   * When the keystrokes did not land — some widgets re-render mid-type —
   * the old synthetic path runs as a fallback before that read-back.
   *
   * The keyboard moves to the page only when it is on screen. Keystrokes
   * sent to a page in the background land without it, and taking it would
   * pull the person's typing out of whatever they are writing in.
   */
  async typePage(tabId: string, target: string, value: string): Promise<string> {
    const tab = await this.#ensureLiveTab(tabId);
    await this.#whenTabReady(tab);
    await this.#ensureViewport(tab);
    const contents = tab.view.webContents;
    const prepared = await contents.executeJavaScript(typePrepareScript(target));
    if (prepared !== true) throw new Error(`editable page control not found: ${target}`);
    if (tab.view.getVisible()) contents.focus();
    for (const character of value) {
      const keyCode = character === "\n" ? "Return" : character;
      contents.sendInputEvent({ type: "keyDown", keyCode });
      contents.sendInputEvent({ type: "char", keyCode });
      contents.sendInputEvent({ type: "keyUp", keyCode });
    }
    const written = await contents.executeJavaScript(typeReadBackScript(target, value));
    return typeof written === "string" ? written : "";
  }

  /**
   * One real keystroke to whatever holds focus — Enter to submit a search
   * the page offers no button for, arrows and Escape for typeaheads and
   * menus. The same trusted input pipeline as typePage, for the same
   * reason. `keyCode` is the name Chromium's input pipeline knows the key
   * by (DesktopBrowserBackend maps the agent's key names); `char` sends
   * the char event a key that produces input would. Like typePage, it
   * takes the keyboard only for a page on screen.
   */
  async pressKeyPage(tabId: string, keyCode: string, char: boolean): Promise<void> {
    const tab = await this.#ensureLiveTab(tabId);
    await this.#ensureViewport(tab);
    const contents = tab.view.webContents;
    if (tab.view.getVisible()) contents.focus();
    contents.sendInputEvent({ type: "keyDown", keyCode });
    if (char) contents.sendInputEvent({ type: "char", keyCode });
    contents.sendInputEvent({ type: "keyUp", keyCode });
  }

  async scrollPage(tabId: string, deltaY: number): Promise<void> {
    const tab = await this.#ensureLiveTab(tabId);
    await this.#ensureViewport(tab);
    await tab.view.webContents.executeJavaScript(scrollScript(deltaY));
  }

  async screenshotPage(tabId: string): Promise<string> {
    const tab = await this.#ensureLiveTab(tabId);
    await this.#ensureViewport(tab, { drawn: true });
    const image = await this.#withoutAgentGlow(tab, () =>
      pictureOf(tab.view.webContents, { within: PAGE_PICTURE_PATIENT_MS }),
    );
    if (image === null)
      throw new Error(
        "this background tab has not been drawn yet, so there is no picture of it; read it with page_inspect instead",
      );
    return image.toDataURL();
  }

  /**
   * Give a page read or driven off screen a real viewport.
   *
   * Chromium sizes a view's page only while the view is shown in the window:
   * a tab opened in the background — the agent's, or a link the person sent
   * behind — lays out at 0×0 until it is first drawn, and a view resized
   * while hidden keeps the size it had. Such a page reads as a column of
   * collapsed controls and pictures as nothing. So the first time one is
   * read or driven, it is drawn once, beneath the page the person is looking
   * at, at that page's size (#drawUnderCover): the size then sticks, and
   * captures of it stay live while it is hidden again. With nothing opaque on
   * screen to draw it under — a shell-drawn page like the home page, an
   * overlay — the page gets an emulated viewport of the pane's size instead,
   * which is enough to lay out, read and drive it but not to picture it; a
   * `drawn` caller (a screenshot) tries the draw again first.
   *
   * Cheap when there is nothing to do: one round trip to ask the page its
   * size. It asks every time because a navigation to another site swaps the
   * page's renderer, which does not carry an emulated viewport across.
   */
  async #ensureViewport(tab: ManagedTab, options: { drawn?: boolean } = {}): Promise<void> {
    const contents = tab.view.webContents;
    // (A zoomed desk page lays out at its emulated box already.)
    if (contents.isDestroyed() || tab.view.getVisible() || this.#deskZooms.has(tab.info.id)) return;
    if (!(options.drawn === true && tab.offscreenViewport)) {
      const size: unknown = await contents.executeJavaScript("[innerWidth, innerHeight]").catch(() => null);
      if (!Array.isArray(size) || (Number(size[0]) > 0 && Number(size[1]) > 0)) return;
    }
    if (await this.#drawUnderCover(tab)) {
      if (tab.offscreenViewport) this.#releaseOffscreenViewport(tab);
      return;
    }
    const pane = this.#offscreenViewportSize();
    contents.enableDeviceEmulation({
      screenPosition: "desktop",
      screenSize: { width: 0, height: 0 },
      viewPosition: { x: 0, y: 0 },
      deviceScaleFactor: 0,
      viewSize: pane,
      scale: 1,
    });
    tab.offscreenViewport = true;
  }

  /**
   * Draw a hidden tab's view for a frame, directly beneath the view the
   * person is looking at and in exactly its box, so the page takes that size
   * without anything showing. False when there is no such view to hide it
   * under: the active tab is a shell-drawn page or not live, an overlay has
   * the panes down, or the desk stacks and masks its pages.
   */
  async #drawUnderCover(tab: ManagedTab): Promise<boolean> {
    const cover = this.#activeTabId === null ? undefined : this.#tabs.get(this.#activeTabId);
    if (
      cover === undefined ||
      cover === tab ||
      !cover.view.getVisible() ||
      this.#layout.stacked === true ||
      this.#deskMasks.has(cover.info.id)
    )
      return false;
    const bounds = cover.view.getBounds();
    const children = this.#window.contentView.children;
    const at = children.indexOf(cover.view);
    if (at < 0 || bounds.width < 1 || bounds.height < 1) return false;
    // Re-adding a child takes it out before inserting it at the index, so
    // only a view above the cover moves — into the cover's slot, which puts
    // it directly beneath. One already below is covered where it is, and
    // moving it would land it one place above the cover.
    if (children.indexOf(tab.view) > at) this.#window.contentView.addChildView(tab.view, at);
    settleViewBounds(tab.view, bounds);
    this.#thawIfFrozen(tab.view);
    tab.view.setVisible(true);
    try {
      await this.#settleFrame(tab);
    } finally {
      // The layout decides what is shown: the person may have switched to
      // this very tab meanwhile.
      this.#applyLayout();
    }
    return true;
  }

  /** The size a page laid out off screen is given: the pane the person is looking at, else the window's content box. */
  #offscreenViewportSize(): { width: number; height: number } {
    const pane = this.#activeTabId === null ? undefined : this.#paneSizes.get(this.#activeTabId);
    if (pane !== undefined && pane.width > 0 && pane.height > 0) return pane;
    const { width, height } = this.#window.getContentBounds();
    return { width: Math.max(1, width), height: Math.max(1, height) };
  }

  /** Take off the emulated viewport #ensureViewport gave a page, unless the sidebar card's presentation owns the emulation now. */
  #releaseOffscreenViewport(tab: ManagedTab): void {
    tab.offscreenViewport = false;
    if (tab.view.webContents.isDestroyed() || this.#presentation?.tabId === tab.info.id) return;
    // A zoomed desk page's emulation is its zoom's (#applyDeskZoom): set again, whatever was in place.
    const zoom = this.#deskZooms.get(tab.info.id);
    if (zoom !== undefined) {
      zoom.applied = null;
      this.#applyDeskZoom(tab, zoom);
      return;
    }
    tab.view.webContents.disableDeviceEmulation();
  }

  async applyFormState(
    tabId: string,
    state: CapturedPageContext["formState"],
  ): Promise<void> {
    const encoded = JSON.stringify(state);
    await this.#requireTab(tabId).view.webContents.executeJavaScript(`(() => {
      const state = ${encoded};
      for (const item of state) {
        const escaped = CSS.escape(item.name);
        const element = document.querySelector('[name="' + escaped + '"], #' + escaped);
        if (element && "value" in element) {
          element.value = item.value;
          element.dispatchEvent(new Event("input", { bubbles: true }));
          element.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    })()`);
  }

  async applyAgentDraft(tabId: string): Promise<void> {
    await this.#requireTab(tabId).view.webContents.executeJavaScript(`(() => {
      const memo = document.querySelector('#memo');
      if (memo) {
        memo.value = 'PO total matched. Documented the $20 freight variance from the vendor invoice.';
        memo.dispatchEvent(new Event('input', { bubbles: true }));
      }
      document.body.dataset.agent = 'working';
    })()`);
  }

  async submitAgentAction(
    tabId: string,
  ): Promise<"blocked" | "completed" | "timeout"> {
    const result = await this.#requireTab(tabId).view.webContents
      .executeJavaScript(`(async () => {
      delete document.body.dataset.submitResult;
      const form = document.querySelector('#reconcile-form');
      if (form instanceof HTMLFormElement) form.requestSubmit();
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const result = document.body.dataset.submitResult;
        if (result === 'blocked' || result === 'completed') return result;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return 'timeout';
    })()`);
    return result as "blocked" | "completed" | "timeout";
  }

  async prepareAgentSession(tabId: string): Promise<void> {
    const tab = this.#requireTab(tabId);
    await tab.view.webContents.session.clearStorageData();
    await tab.view.webContents.session.enableNetworkEmulation({
      offline: true,
    });
  }

  #requireTab(tabId: string): ManagedTab {
    const tab = this.#tabs.get(tabId);
    if (tab === undefined) throw new Error(`unknown tab ${tabId}`);
    return tab;
  }
}

/**
 * Clear one address, and pin it.
 *
 * The name is checked first — that alone stops the obvious
 * `http://localhost:9200` or `http://169.254.169.254` — and then every
 * address it resolves to, which stops a public name pointed at one of those.
 * The address that comes back is the ONLY one the socket may use: checking a
 * name and then letting the stack resolve it again leaves the name free to
 * answer differently the second time (DNS rebinding), and Chromium keeps its
 * own resolver and cache, so those two answers are genuinely independent.
 *
 * Fails closed throughout: a name that will not resolve is never asked for.
 */
async function vetUrl(value: string): Promise<{ url: URL; pinned: LookupAddress }> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("that is not a web address");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new Error(`only http(s) pages can be read (${url.protocol})`);
  const refusal = (): Error =>
    new Error(`that address is not on the public web (${url.hostname})`);
  if (isPrivateHost(url.hostname)) throw refusal();
  let resolved: LookupAddress[];
  try {
    resolved = await lookup(url.hostname, { all: true });
  } catch {
    throw new Error(`that address could not be resolved (${url.hostname})`);
  }
  for (const address of resolved) if (isPrivateHost(address.address)) throw refusal();
  const pinned = resolved[0];
  if (pinned === undefined) throw refusal();
  return { url, pinned };
}

/**
 * A page read, hop by hop: every address cleared before it is asked for, and
 * each one dialled the only way that keeps the clearance meaningful.
 *
 * An identity Space's reads go through the gateway like its pages do (D14) —
 * Chromium's stack on the Space session, so the proxy rules and the
 * credential apply, and never Node's, which knows no proxy. But only a hop
 * the session REALLY sends to the gateway may take that path. The Space's
 * policy alone does not say so: a Space switched to identity after launch, a
 * Space browsing direct by override, a signed-out Mac, and every host in the
 * media, checkout, or local bypass all browse direct with
 * `egressPolicy: 'identity'` still set. A direct hop must take the pinned
 * path instead, because `net.request` resolves the name a second time with
 * Chromium's own resolver, and a rebinding answer would then reach a private
 * address carrying the Space's cookies.
 */
export async function readPageChain(
  start: string,
  partition: Session,
  viaGateway: (url: URL) => Promise<PageRead>,
  viaPin: (url: URL, pinned: LookupAddress) => Promise<PageRead>,
): Promise<string> {
  let target = start;
  for (let hop = 0; hop <= MAX_PAGE_REDIRECTS; hop += 1) {
    const { url: vetted, pinned } = await vetUrl(target);
    const read = (await hopLeavesThroughProxy(partition, vetted))
      ? await viaGateway(vetted)
      : await viaPin(vetted, pinned);
    if (read.redirectTo === undefined) return read.html;
    target = read.redirectTo;
  }
  throw new Error("the page redirected too many times");
}

/**
 * Whether this session sends this address through a proxy right now.
 *
 * A Space's egress policy says what it WANTS; `resolveProxy` says what the
 * session was actually configured to do, bypass rules and all, which is what
 * decides whether a page read may hand the name to Chromium (the gateway
 * re-vets and re-resolves it itself) or must be dialled at the vetted
 * address. A proxy list that can fall back to DIRECT is not good enough:
 * that fallback is a direct connection to a name resolved a second time.
 *
 * Fails safe: an answer that cannot be had means the pinned path.
 */
export async function hopLeavesThroughProxy(partition: Session, url: URL): Promise<boolean> {
  let resolved: string;
  try {
    resolved = await partition.resolveProxy(url.href);
  } catch {
    return false;
  }
  const entries = resolved
    .split(";")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  return entries.length > 0 && entries.every((entry) => !/^DIRECT\b/i.test(entry));
}

/**
 * What the read sends: the person's cookies for exactly this address, and
 * the browser's own user agent. Rebuilt per hop rather than carried along,
 * so a redirect to another site is answered with that site's cookies and
 * never with the previous one's.
 */
async function pageReadHeaders(partition: Session, url: URL): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
    "accept-encoding": "gzip, deflate, br",
    "user-agent": partition.getUserAgent(),
  };
  try {
    const cookies = await partition.cookies.get({ url: url.href });
    const cookie = cookies
      // Electron matches domain and path; the secure attribute is the rest
      // of it, and a secure cookie belongs to https alone.
      .filter((candidate) => url.protocol === "https:" || candidate.secure !== true)
      .map((candidate) => `${candidate.name}=${candidate.value}`)
      .join("; ");
    if (cookie !== "") headers["cookie"] = cookie;
  } catch {
    // A page read without the sign-in still describes the page.
  }
  return headers;
}

/** Either the page's HTML, or the one address it redirects to. */
interface PageRead {
  html: string;
  redirectTo?: string;
}

/**
 * One hop. Redirects are reported rather than followed, so the caller can
 * put the next address through `vetUrl` before asking for it, and the body
 * stops at `maxBytes` — a page is read for its head and an excerpt, so the
 * rest is never wanted and the connection is dropped instead of drained.
 *
 * Node's stack rather than Chromium's, for the one thing only it offers: a
 * `lookup` the caller supplies, which is what makes the vetted address the
 * address actually dialled. The page's own session still comes along, as the
 * cookies in `headers`; what does not is Chromium's proxy configuration, so
 * a page read behind a system proxy falls back to a direct connection.
 */
function requestPage(
  url: URL,
  pinned: LookupAddress,
  headers: Record<string, string>,
  signal: AbortSignal,
  maxBytes: number,
): Promise<PageRead> {
  return new Promise<PageRead>((resolve, reject) => {
    const secure = url.protocol === "https:";
    const request = (secure ? httpsRequest : httpRequest)({
      hostname: url.hostname,
      ...(url.port === "" ? {} : { port: Number(url.port) }),
      path: `${url.pathname}${url.search}`,
      headers,
      // One connection, kept by nobody. A page read happens now and again,
      // to whatever address the agent named; pooling those sockets holds
      // resources for reuse that never comes.
      agent: false,
      // The name is still what the certificate is checked against and what
      // the Host header carries; only the address dialled is fixed.
      ...(secure ? { servername: url.hostname } : {}),
      lookup: (_hostname, options, callback) => {
        // Asked for every address while the socket is racing families, and
        // for one otherwise. Either way it gets the vetted one and no other.
        if (options.all === true) callback(null, [pinned]);
        else callback(null, pinned.address, pinned.family);
      },
    });
    let settled = false;
    const finish = (run: () => void): void => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onDeadline);
      run();
    };
    // Settling alone would leave a server that has stopped answering holding
    // this socket for as long as it liked; the read is over, so is the
    // connection. Rejecting first keeps the reason from becoming the
    // teardown's own error.
    const onDeadline = (): void => {
      finish(() => reject(new Error("the page took too long to read")));
      request.destroy();
    };
    if (signal.aborted) {
      onDeadline();
      return;
    }
    signal.addEventListener("abort", onDeadline, { once: true });
    request.on("response", (response) => {
      const status = response.statusCode ?? 0;
      const location = response.headers.location;
      if (status >= 300 && status < 400 && typeof location === "string" && location !== "") {
        response.destroy();
        let next: string;
        try {
          next = new URL(location, url).href;
        } catch {
          finish(() => reject(new Error("the page redirected somewhere unreadable")));
          return;
        }
        finish(() => resolve({ html: "", redirectTo: next }));
        return;
      }
      if (status < 200 || status >= 300) {
        response.destroy();
        finish(() => reject(new Error(`the page answered ${String(status)}`)));
        return;
      }
      const type = String(response.headers["content-type"] ?? "");
      if (type !== "" && !/text\/html|application\/xhtml/i.test(type)) {
        response.destroy();
        finish(() => reject(new Error(`not a web page (${type})`)));
        return;
      }
      // Chromium decompressed for us; Node hands the bytes over as they came.
      // The cap therefore counts the page as read rather than as sent, which
      // is also what keeps a small compressed body from expanding without
      // bound.
      const encoding = String(response.headers["content-encoding"] ?? "").trim().toLowerCase();
      const body =
        encoding === "gzip"
          ? response.pipe(createGunzip())
          : encoding === "deflate"
            ? response.pipe(createInflate())
            : encoding === "br"
              ? response.pipe(createBrotliDecompress())
              : response;
      const chunks: Buffer[] = [];
      let received = 0;
      const html = (): string => Buffer.concat(chunks).toString("utf8");
      body.on("data", (chunk: Buffer) => {
        if (received >= maxBytes) return;
        const slice = chunk.length > maxBytes - received ? chunk.subarray(0, maxBytes - received) : chunk;
        chunks.push(slice);
        received += slice.length;
        if (received >= maxBytes) {
          response.destroy();
          finish(() => resolve({ html: html() }));
        }
      });
      body.on("end", () => finish(() => resolve({ html: html() })));
      // A truncated or malformed body still describes the page well enough
      // to draft from.
      body.on("error", () => finish(() => resolve({ html: html() })));
    });
    request.on("error", (error: Error) => finish(() => reject(error)));
    request.end();
  });
}

/** An address's scheme and host, for any scheme (the shell's own included, which URL gives no origin). */
function schemeHost(value: string): string | null {
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

function webOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

type StillFormat = "png" | "jpeg";

/** Playback position may drift this far from the projection before it is republished. */
const MEDIA_POSITION_DRIFT_S = 1;

/**
 * Where playback stands now according to the record the shell holds — the
 * same projection MediaStack.tsx draws from — so a fresh report is compared
 * against what the shell already shows, not against a stale number.
 */
function projectedMediaPosition(media: BrowserMediaInfo, now: number): number {
  const elapsed = media.playing
    ? (Math.max(0, now - media.updatedAt) / 1_000) * media.playbackRate
    : 0;
  return Math.min(
    media.duration ?? Number.POSITIVE_INFINITY,
    Math.max(0, media.position + elapsed),
  );
}

/**
 * A video someone is watching, as far as a report can tell: playing with
 * its sound on. A feed's muted autoplay clip is scenery, not a session, and
 * must not make another video yield.
 */
export function watchedVideo(info: BrowserMediaInfo): boolean {
  return info.hasVideo && info.playing && !info.muted;
}

/**
 * Whether a new media record says anything the published one does not:
 * any field other than the clock, or a clock more than a second off the
 * projection of the published one.
 */
/** The part of a card's state a following page needs. */
function followSync(info: BrowserMediaInfo): ReadAloudFollowSync {
  return { position: info.position, playing: info.playing, playbackRate: info.playbackRate, updatedAt: info.updatedAt };
}

export function mediaInfoChanged(
  previous: BrowserMediaInfo,
  next: BrowserMediaInfo,
): boolean {
  for (const key of Object.keys(next) as (keyof BrowserMediaInfo)[]) {
    if (key === "position" || key === "updatedAt") continue;
    if (previous[key] !== next[key]) return true;
  }
  return (
    Math.abs(next.position - projectedMediaPosition(previous, next.updatedAt)) >
    MEDIA_POSITION_DRIFT_S
  );
}

/**
 * Shrink a compositor capture from device pixels to the CSS pixels the view
 * occupies. Nothing that shows these stills paints them larger than the view,
 * so the extra pixels of a HiDPI capture only cost encode and decode time.
 */
/**
 * A zoomed page's picture: its page box, from the top. The emulation draws
 * the page scaled into the corner of whatever the view's surface is, so a
 * view still at a larger size (just resized while down, not yet drawn at
 * it) has the page in its top-left and nothing past it; one cut short (a
 * window peeking from the desk's foot) has the top of it.
 */
function zoomedStill(image: NativeImage, zoom: { width: number; height: number }, scale: number): NativeImage {
  // (The box in the picture's own pixels: in CSS px it was the top-left quarter of a Retina capture, drawn over the whole window.)
  const box = { width: Math.round(zoom.width * scale), height: Math.round(zoom.height * scale) };
  const { width, height } = image.getSize();
  if (width <= box.width + scale && height <= box.height + scale) return image;
  return image.crop({ x: 0, y: 0, width: Math.min(width, box.width), height: Math.min(height, box.height) });
}

function fitStillToView(image: NativeImage, cssWidth: number): NativeImage {
  const { width } = image.getSize();
  return cssWidth > 0 && width > cssWidth
    ? image.resize({ width: cssWidth, quality: "good" })
    : image;
}

/**
 * A still that stands in for a live page for a moment. JPEG encodes and
 * decodes in a fraction of PNG's time at a fraction of the bytes: for the
 * Glance motions that is the difference between a swap that shows nothing
 * and a blank pane while a multi-megabyte PNG decodes.
 */
function encodeStill(image: NativeImage, format: StillFormat): string {
  return format === "jpeg"
    ? `data:image/jpeg;base64,${image.toJPEG(92).toString("base64")}`
    : image.toDataURL();
}

/** Keep an untrusted page's claimed link rectangle inside its own view. */
function clampSourceBounds(
  source: ContentBounds,
  owner: ContentBounds,
): ContentBounds {
  const finite = (value: number): number =>
    Number.isFinite(value) ? Math.round(value) : 0;
  const x = Math.max(
    0,
    Math.min(finite(source.x), Math.max(0, owner.width - 1)),
  );
  const y = Math.max(
    0,
    Math.min(finite(source.y), Math.max(0, owner.height - 1)),
  );
  return {
    x,
    y,
    width: Math.max(1, Math.min(finite(source.width), owner.width - x)),
    height: Math.max(1, Math.min(finite(source.height), owner.height - y)),
  };
}

/**
 * The app the system would open `url` with, or null when nothing on this
 * computer answers its scheme.
 */
function externalAppName(url: string): string | null {
  try {
    const name = app.getApplicationNameForProtocol(url).trim();
    return name === "" ? null : boundedLabel(name.replace(/\.app$/iu, ""), "an app", 60);
  } catch {
    return null;
  }
}

function externalAppReason(
  target: ExternalAppTarget,
  decision: "allow-once" | "allow" | "block",
): string {
  if (decision === "block") return `did not open ${target.appName}`;
  return decision === "allow"
    ? `always allowed to open ${target.scheme} links`
    : `opened ${target.appName} this once`;
}

function normalizeElectronPermissions(
  permission: string,
  mediaTypes: readonly string[] = [],
): BrowserPermission[] {
  switch (permission) {
    case "media": {
      // Electron lists only device capture in mediaTypes, so a request
      // naming neither device is getDisplayMedia() asking for the screen.
      if (mediaTypes.length === 0) return ["display-capture"];
      const requested: BrowserPermission[] = [];
      if (mediaTypes.includes("video")) requested.push("camera");
      if (mediaTypes.includes("audio")) requested.push("microphone");
      return requested;
    }
    case "geolocation":
    case "notifications":
    case "clipboard-read":
    case "display-capture":
    case "idle-detection":
      return [permission];
    case "clipboard-sanitized-write":
      return ["clipboard-write"];
    case "midi":
    case "midiSysex":
      return ["midi"];
    default:
      return [];
  }
}

function boundedLabel(
  value: string | undefined,
  fallback: string,
  maxLength = 160,
): string {
  const normalized = value?.replace(/\s+/g, " ").trim() ?? "";
  return (normalized === "" ? fallback : normalized).slice(0, maxLength);
}

/** A page's host, for telling one site's page from another's ("" when it has none). */
function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}
