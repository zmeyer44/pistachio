// First: with PISTACHIO_PERF_PROBE set, the probe of main's thread wraps what everything after it registers.
import { probeCount, probeEnabled, probeSection } from "./perf-probe";
import { perfFlag, perfFlagState } from "./perf-flags";
import { applyDesktopIcon, desktopIconPath } from "./desktop-icon";
import { DEFAULT_WATCHTOWER_SETTINGS, WATCHTOWER_URL } from "@pistachio/shell-contracts/watchtower";
import { join, resolve, relative, isAbsolute } from "node:path";
import { hostname } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import {
  app,
  BaseWindow,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  net,
  Notification,
  powerMonitor,
  protocol,
  screen,
  session,
  shell,
  systemPreferences,
  type WebContents,
  WebContentsView,
} from "electron";
import {
  NotificationRouter,
  type NotificationAdapter,
} from "@pistachio/notifications";
import { isIntegrationAccess, isIntegrationProvider, type AgentAttachment } from "@pistachio/protocol";
import { BrowserController, isLoadFailure } from "./browser-controller";
import { detectBrowsers, importBrowserProfile } from "./browser-import";
import { extractIntake, transcribeIntroduction } from "./onboarding";
import { setWelcomeContext, welcomePageResponse } from "./welcome-pages";
import {
  ArtifactStore,
  artifactResponse,
  setArtifactStore,
} from "./artifact-store";
import { NoteStore } from "./note-store";
import { ThreadStore } from "./thread-store";
import { VaultService } from "./account/vault-service";
import { IntegrationService } from "./account/integration-service";
import { ChromeOverlayView, chromePagesOnAppScheme, chromeViewCachePreferences, loadChromePage } from "./chrome-view";
import { NoticeLayer } from "./notice-layer";
import { PointerZoneWatch } from "./pointer-zone-watch";
import { Screenshots, screenshotFolder } from "./screenshots";
import { LocalApps } from "./local-apps";
import { installIpcGate, type GateIpc } from "./ipc-gate";
import { ExtensionService } from "./extensions/service";
import { AiPlanService } from "./ai-plans/service";
import { AI_PLANS_FILE, AiPlanStore, type PlanCipher } from "./ai-plans/store";
import { parseAiPlanRequest } from "@pistachio/shell-contracts/ai-plans";
import { calendarAnswer, type CalendarAnswer, type SignalSources } from "./extensions/signals";
import { extensionBrowserHost } from "./extensions/browser-host";
import { EXTENSION_SCHEME_PRIVILEGES } from "./extensions/protocol";
import { EXT_CALL_CHANNEL } from "@pistachio/extension-api/wire";
import { submitFeedback } from "./feedback";
import {
  demoAuthRelyingPartyHtml,
  demoOAuthCallbackHtml,
  demoOAuthHtml,
  demoPortalHtml,
  demoToneWav,
  demoVendorHtml,
} from "./demo-page";
import { UpdateService } from "./update-service";
import { whatsNewEnabled, whatsNewVersion, WhatsNewService } from "./whats-new-service";
import { ReadAloudService, shellReadAloudSource } from "./read-aloud";
import { WatchtowerService } from "./watchtower/service";
import { TerminalService } from "./terminal/service";
import { ShieldsService } from "./shields/service";
import { forgetPersistedLearnedOrigins, persistedLearnedOrigins } from "./navigation-warmup";
import { isShieldsRequest } from "@pistachio/shell-contracts/shields";
import { SHIELDS_COSMETICS_CHANNEL, SHIELDS_FRAME_CHANNEL, type ShieldsDomFeatures } from "@pistachio/shell-contracts/shields-page";
import { watchtowerRequestSchema } from "@pistachio/shell-contracts/watchtower";
import { ReaderStore } from "./reader-store";
import type { RunExtensions } from "./run-controller";
import type { PistachioToolHost } from "@pistachio/agent-runtime";
import { buildOutcome, extensionListView, pageCommand, PISTACHIO_PAGES, planSettingsChange, readSettings, settingsSections } from "./pistachio-agent";
import { RunHub } from "./run-hub";
import { createMemoryEmbedder } from "./memory-engine";
import { aiProviderStatus, configuredBriefModel, configuredIntentModel, configuredTidyModel, setAiSession, workspaceEnvironmentKeys } from "./model-provider";
import type { ReportRecord } from "@pistachio/reports/contract";
import { BriefScheduler } from "./brief-scheduler";
import { BriefService, scriptedBriefMaterials } from "./brief-service";
import { restoreArchiveEntry } from "./archive-restore";
import { TabArchiveStore } from "./tab-archive-store";
import { AwayStore } from "./away-store";
import { AwaySpaces } from "./away-spaces";
import { SpaceClosing } from "./space-closing";
import { SpaceMaking } from "./space-making";
import { DeskBarView } from "./desk-bar-view";
import { promptViewEnabled } from "./prompt-view-enabled";
import { CLOCK_MOMENTS, MainClock } from "./main-clock";
import { HeldNotices } from "./held-notices";
import { completeWith, scriptedComplete } from "./extensions/complete";
import { scriptedGroupNamer, scriptedTidyJudge, TabTidy } from "./tab-tidy";
import { judgeTidy, nameTabGroup } from "@pistachio/agent-runtime/tab-tidy";
import { archiveEntryView, isTabArchiveRequest, type TabArchiveResponse } from "@pistachio/shell-contracts/tab-archive";
import { isTabGroupCommand, type TabGroupCommandResult } from "@pistachio/shell-contracts/tab-groups";
import { moveSpaceHoldings, spaceHolds } from "./spaces";
import { isTidyRequest, type TidyResponse } from "@pistachio/shell-contracts/tidy";
import { AddressIntentRanker, scriptedIntentModel } from "./address-intent";
import { DeskLayoutJudge, scriptedLayoutModel } from "./desk-layout";
import { scriptedFindModelFromEnv } from "@pistachio/smart-find/scripted";
import { MemoryStore } from "./memory-store";
import { ReminderScheduler, type ReminderExecutor } from "./reminder-scheduler";
import { ReminderStore } from "./reminder-store";
import { BookmarkStore } from "./bookmark-store";
import { BookmarkService } from "./bookmarks";
import { SettingsStore } from "./settings-store";
import { PageHealthLog } from "./page-health";
import { BrowserPolicyStore } from "./browser-policy-store";
import { SidebarController } from "@pistachio/shell-contracts/sidebar-controller";
import { SidebarStore } from "./sidebar-store";
import { SpaceStore } from "./space-store";
import { TabSessionStore } from "./tab-session-store";
import { DeviceStore, safeStorageCipher } from "./account/device-store";
import { AuthService } from "./account/auth-service";
import {
  resolveControlUrl,
  resolveWebUrl,
  type ControlClient,
  type ControlHostedNote,
  type ControlNoteShare,
} from "./account/control-client";
import { EgressService } from "./egress/egress-service";
import { spacesFileHasIdentitySpace } from "./egress/egress-state";
import { featureHandlers, installFeatureHandlers } from "./feature-handlers";
import { WorkspaceRecords } from "./sync/records";
import { DeskBridge } from "./desk-bridge";
import { DeskGlass } from "./desk-glass";
import { applyShellPerfCss } from "./shell-perf-css";
import { modifierKeysFrom, osModifierKeys, type ModifierKeys } from "./os-keys";
import { DeskPipPress } from "./desk-pip-press";
import { liveBrowser } from "./live/live-browser";
import { liveControl, LiveUnavailableError } from "./live/live-control";
import { LiveHostWindow } from "./live/live-host-window";
import { macHostName } from "./live/live-host-name";
import { livePrefsFile } from "./live/live-prefs";
import { watchLivePresence } from "./live/live-presence";
import { LiveShareService } from "./live/live-service";
import { DeskConversationStore } from "./desk-conversations";
import { GroupContextStore } from "./group-context-store";
import { macDocumentConverter } from "./document-convert";
import { scriptedAgentModel, scriptedAgentStreams } from "./scripted-agent-model";
import { SyncService } from "./sync/service";
import { CloudRunService } from "./cloud/cloud-run-service";
import { LiveViewClient } from "./cloud/live-view-client";
import { createChannelsFeature } from "./cloud/channels";
import {
  DEFAULT_SHELL_STATE,
  isShellState,
  isDragCursor,
  isDragSample,
  isTabDragVisual,
  type ChromeViewId,
  type DragCursor,
  type ShellCommand,
  type ShellState,
  pointerHitsPaneToolbarTrigger,
  pointerHitsSidebarTrigger,
  pointerHoldsPaneToolbar,
  pointerHoldsSidebar,
  SIDEBAR_DESK_TRIGGER_W,
} from "@pistachio/shell-contracts/chrome";
import { EMPTY_NOTICE_STACK, isNoticeEvent, isNoticeFootprint, isNoticeFrame } from "@pistachio/shell-contracts/notice";
import { agentDrivenTabId } from "@pistachio/shell-contracts/agent-glow";
import {
  IPC,
  isShellCreateTabGroup,
  type AccountState,
  type AppInfo,
  type BrowserLayout,
  type ChannelCreateRequest,
  type CloudFrame,
  type CloudLiveInput,
  type CloudStartRunRequest,
  type CloudStatus,
  type ContentBounds,
  type CursorPoint,
  type DeviceInfo,
  type EgressStatus,
  type FeedbackOutcome,
  type GlanceIntentRequest,
  type GlanceOpenRequest,
  type GlanceState,
  type MediaPreviewPlacement,
  type ShellGlanceOpenRequest,
  type ShellLaunchState,
  type SplitMode,
  type SplitSide,
  type SyncOriginOverride,
  type SyncStatus,
  type TabSwitcherInput,
  type VaultEntryDraft,
  type WorkspaceSyncAction,
  type WorkspaceSyncStatus,
} from "@pistachio/shell-contracts/ipc";
import {
  MAX_FAVORITES,
  favoriteOf,
  isPresetAnchorId,
  pinOf,
  presetAnchorId,
  type SidebarFavorite,
} from "@pistachio/shell-contracts/sidebar";
import {
  sanitizeBrowserImportRequests,
  type BrowserImportResult,
} from "@pistachio/shell-contracts/browser-import";
import {
  favoriteApp,
  MAX_INTRO_AUDIO_BYTES,
  MAX_INTRO_TRANSCRIPT,
  sanitizeOnboardingCompletion,
  WELCOME_TABS,
  type OnboardingCompletion,
} from "@pistachio/shell-contracts/onboarding";
import {
  factKey,
  MAX_MEMORY_REASON,
  PROFILE_KEY,
  sanitizeMemoryAddInput,
  sanitizeMemoryUpdateInput,
  type MemorySource,
} from "@pistachio/shell-contracts/memory";
import {
  isRemindersUrl,
  REMINDERS_URL,
  sanitizeReminderInput,
  sanitizeReminderPatch,
  type ReminderOccurrence,
  type ReminderSource,
} from "@pistachio/shell-contracts/reminders";
import {
  bookmarkUrlKey,
  isBookmarksUrl,
  sanitizeBookmarkInput,
  sanitizeBookmarkPatch,
  type BookmarkToast,
} from "@pistachio/shell-contracts/bookmarks";
import {
  isNoteBlobId,
  isNoteId,
  MAX_NOTE_TITLE,
  NOTE_BLOB_MEDIA_TYPES,
  type NoteBlobMediaType,
  type NoteHosting,
  type NoteInput,
  type NotePatch,
  type NoteRequest,
  type NoteResponse,
  type NoteSource,
  noteFrameDocument,
} from "@pistachio/shell-contracts/notes";
import { shellPageOf, shellPageTitle } from "@pistachio/shell-contracts/shell-pages";
import { terminalUrlId } from "@pistachio/shell-contracts/terminal";
import { isUpdateSnooze } from "@pistachio/shell-contracts/updates";
import { HTML_BLOCK_FRAME_CSP, renderNoteHtml } from "@pistachio/notes";
import { DoubleTap } from "@pistachio/shell-contracts/double-shift";
import { isScreenshotRequest } from "@pistachio/shell-contracts/screenshot";
import { idleLiveShare, isLiveCommand, isLiveDeskReport, isLiveHostReport } from "@pistachio/shell-contracts/live-share";
import { deskPipSlot, isDeskBarViewPlace, isDeskNotchFrame, isDeskNotchInput, isDeskPipFrame, isDeskPipInput, isDeskShelfFrame, isDeskShelfInput, isDeskState, type DeskNotchFrame, type DeskPipFrame, type DeskShelfFrame } from "@pistachio/shell-contracts/desk";
import {
  isDeskConversationCommand,
  isGroupContextCommand,
  isGroupContextItemId,
  isGroupFileWrite,
  type GroupContextCommand,
  type GroupContextResult,
} from "@pistachio/shell-contracts/desk-agent";
import {
  menuKeepsKey,
  passedKeystroke,
  DEFAULT_TAB_SWITCHER_HOLD,
  TAB_SWITCHER_HOLD_MS,
  TabSwitcherGesture,
  type PassedKeystroke,
} from "@pistachio/shell-contracts/tab-switcher";
import {
  optionAlone,
  sheetPassedKeystroke,
  SHORTCUT_SHEET_DRIFT,
  SHORTCUT_SHEET_HOLD_MS,
  ShortcutSheetGesture,
} from "@pistachio/shell-contracts/shortcut-sheet";
import type { DesktopSettings } from "@pistachio/shell-contracts/settings";
import {
  SHORTCUT_DEFINITIONS,
  shortcutAccelerator,
  shortcutActionForEvent,
  shortcutOffered,
  type ShortcutActionId,
  type ShortcutPlatform,
  type ShortcutSettings,
} from "@pistachio/shell-contracts/shortcuts";
import {
  isMediaControl,
  isMediaLevelReport,
  type BrowserMediaInfo,
  type ReadAloudStatus,
} from "@pistachio/shell-contracts/media";
import { isSidebarCommand } from "@pistachio/shell-contracts/sidebar";
import {
  isSpaceEgressPolicy,
  sanitizeForkSpaceRequest,
  spacePartition,
} from "@pistachio/shell-contracts/spaces";
import {
  FIND_BAR,
  FIND_BAR_ROOM,
  isBrowserControlCommand,
  isFindCommand,
  isGuardedBrowserAction,
  type BrowserControlsSnapshot,
  type BrowserDownload,
  type FindState,
} from "@pistachio/shell-contracts/browser-controls";

// The process's one call: Electron takes the privileged schemes once, so every scheme is named here — an
// extension's pages (docs/extensions.md §4) and Chrome's `crx:` icons (electron-chrome-extensions registers it at
// import otherwise, which is why main/extensions/chrome/ is imported dynamically after ready).
// `codeCache` (perfFlag "shell-code-cache", read here because the registration is once): V8 keeps the shell's compiled
// scripts in the profile's `Code Cache/` from one launch to the next, as it does for http(s). Without it Chromium keeps
// none for a custom scheme, whatever the window's `v8CacheOptions` asks: the shell's bundle was compiled from source at
// every launch. Measured 2026-12-09: ~1.2 MB on disk; at a second launch the shell's renderer parses 6 ms in the
// background instead of 56 and spends ~5–9 ms less on its main thread (the first launch pays ~11 ms to write it); the
// time to the chrome did not change measurably. Entries are keyed by the script's address and the page's origin, and a
// script whose text changed under the same address is compiled afresh (Blink checks the text's hash; tried with an
// edit of the same length). Not `pistachio:`: its pages carry inline scripts only, which no code cache keeps.
protocol.registerSchemesAsPrivileged([
  { scheme: "pistachio-app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, codeCache: perfFlag("shell-code-cache", true) } },
  {
    scheme: "pistachio",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
  { scheme: EXTENSION_SCHEME_PRIVILEGES.scheme, privileges: { ...EXTENSION_SCHEME_PRIVILEGES.privileges } },
  { scheme: "crx", privileges: { bypassCSP: true } },
]);

const currentDir = fileURLToPath(new URL(".", import.meta.url));
let shellWindow: BrowserWindow | null = null;
let updates: UpdateService | null = null;
let whatsNew: WhatsNewService | null = null;
let browser: BrowserController | null = null;
let runs: RunHub | null = null;
let settings: SettingsStore | null = null;
let memory: MemoryStore | null = null;
/** Every write from the settings page is the person's own word. */
const USER_MEMORY_SOURCE: MemorySource = { kind: "user", runId: null };
let reminders: ReminderStore | null = null;
let reminderScheduler: ReminderScheduler | null = null;
let artifacts: ArtifactStore | null = null;
/** The person's own writing (docs/notes.md §3); local on a signed-out Mac, synced on an enrolled one. */
let notes: NoteStore | null = null;
/** Each tab group's context: the files and facts its desk keeps (docs/desk-agent.md §3). */
let groupContexts: GroupContextStore | null = null;
/** Which conversation each group's desk opens. */
let deskConversations: DeskConversationStore | null = null;
/** Every write from the notes page is the person's own; the agent's carry its run. */
const USER_NOTE_SOURCE: NoteSource = { kind: "user", runId: null };
/**
 * How long a published note's edits settle before the public copy is
 * refreshed (docs/notes.md §8). The editor saves every 600 ms of quiet, so
 * without this a person typing a paragraph would publish it a dozen times.
 */
const NOTE_PUBLISH_DEBOUNCE_MS = 2_000;
/**
 * How often a shared note is read back from control (docs/notes.md §9), on
 * top of a read whenever the window is focused. An editor writing on the web
 * has nowhere to push to but control; this is how their writing gets into
 * the sealed note, and from there onto the person's other devices.
 */
const SHARED_NOTE_POLL_MS = 30_000;
/**
 * What this Mac believes about each note it owns: whether anyone has been
 * named on it, and what control last agreed its shared body was (§9).
 *
 * The mirror is what keeps the two from chasing each other. Applying a
 * pulled revision is a local write, which bumps the note past what control
 * holds, which has to be pushed back or the next poll pulls the same thing
 * again — so a push is sent when the note has moved past the mirror, and
 * skipped when it has not.
 */
const noteSharing = new Map<
  string,
  { shared: boolean; mirror: { title: string; html: string; markdown: string; revision: number } | null }
>();
/** Note ids a refused push is already reading back; one pass, not a chain. */
const reconciling = new Set<string>();
/** Long after startup has settled, then twice a day: collecting pictures is never urgent. */
const NOTE_BLOB_SWEEP_DELAY_MS = 30_000;
const NOTE_BLOB_SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1_000;
let threads: ThreadStore | null = null;
/** Every write from the reminders page is the person's own. */
const USER_REMINDER_SOURCE: ReminderSource = { kind: "user", runId: null };
let bookmarks: BookmarkStore | null = null;
let bookmarkService: BookmarkService | null = null;
/**
 * The bookmark card above the page (@pistachio/shell-contracts/chrome, view "bookmark"): a
 * utility view like the find bar, since the tab views sit above the shell
 * page and a card drawn there would be invisible. Sized to what the card
 * reports (IPC.bookmarkToastResize) and parked at the active pane's
 * bottom-right corner.
 */
let bookmarkLayer: ChromeOverlayView | null = null;
/**
 * The notice stack above the page (@pistachio/shell-contracts/notice, view
 * "notice"): the shell's brief words, drawn where a hidden sidebar or a
 * fullscreen page cannot take them away.
 */
let noticeLayer: NoticeLayer | null = null;
/**
 * The desk's idle Bar drawn over the live pages under it (docs/desk.md, "The
 * foot"): a utility view of its own, since a tab view paints over everything
 * the shell draws. The shell says where and what while a live page is under
 * the notch, and null otherwise; the pointer on it and a press go back to the
 * shell's Bar, which grows from there as if the pointer were on it.
 */
let notchLayer: ChromeOverlayView | null = null;
/**
 * Whether the notch view's page has drawn the nub (its word, IPC.deskNotchDrawn): the view is on screen only once it
 * has. Its page is some half a second in mounting — longer since it shares a renderer with the other eight — and a
 * view put up over a live page before then was an empty box in the page's corner: no nub, and a press there taken by
 * nothing (0.0.59; a tab restored at launch has its page before the nub's has mounted). Not yet again whenever its
 * page loads anew: brought back after its renderer died, or given a renderer of its own.
 */
let notchDrawn = false;
let deskNotch: DeskNotchFrame | null = null;
/** deskNotch as the shell sent it (JSON), to know the same frame again (perfFlag "skip-repeat-nub-frames"). */
let deskNotchText = "";
/**
 * The nub's frame as the shell last sent it, which deskNotch is — carried, with perfFlag "resize-main-geometry", to the
 * window's size now (followedNotch): the nub's views go with the desk's corner as the window is resized, in the same
 * turn as the pages under them (BrowserController), not a word from the shell later.
 */
let deskNotchShell: DeskNotchFrame | null = null;
const resizeMainGeometry = perfFlag("resize-main-geometry", false);

/** The shell's nub frame for the window's content size now: its views moved with the desk's trailing foot corner, its ground with the window. */
function followedNotch(frame: DeskNotchFrame | null, window: BrowserWindow | null): DeskNotchFrame | null {
  const at = frame?.for;
  if (!resizeMainGeometry || frame === null || at === undefined || window === null || window.isDestroyed()) return frame;
  if (typeof at !== "object" || at === null || !Number.isFinite(at.width) || !Number.isFinite(at.height)) return frame;
  const { width, height } = window.getContentBounds();
  const dw = width - at.width;
  const dh = height - at.height;
  if (dw === 0 && dh === 0) return frame;
  const move = <T extends { x: number; y: number } | null | undefined>(box: T): T => (box === null || box === undefined ? box : { ...box, x: box.x + dw, y: box.y + dh });
  return {
    ...frame,
    bounds: move(frame.bounds),
    ground: { ...frame.ground, width: Math.max(1, frame.ground.width + dw), height: Math.max(1, frame.ground.height + dh) },
    ...(frame.column === undefined ? {} : { column: move(frame.column) }),
    ...(frame.fan === undefined ? {} : { fan: move(frame.fan) }),
  };
}

/** Two nub frames that lay the views and draw the nub alike (the size each was laid out for aside). */
function sameNotchPlace(a: DeskNotchFrame, b: DeskNotchFrame): boolean {
  return JSON.stringify({ ...a, for: undefined }) === JSON.stringify({ ...b, for: undefined });
}
/**
 * The pill's buttons above the nub, over a live page: a view of their own beside the notch's (DeskNotchFrame's
 * `column`), of one size, shown and hidden — so the notch view is not made taller for them as the pill comes out. A
 * view's page is drawn again for a new box a frame or two after the box is laid, its last picture pinned to the box's
 * top-left corner meanwhile: grown upward, the notch view showed its nub a second time, above itself, in the moment
 * the prompt appeared.
 */
let notchButtonsLayer: ChromeOverlayView | null = null;
/**
 * The nub's menu over a live page: a view of its own over the notch's (DeskNotchFrame's `fan`), for the same reason —
 * the notch view grown to the droplets' fan showed the nub up and left of the corner, and none in the corner, until
 * its page was drawn again. The same page as the notch view's, told this box as its own; and the box it was last
 * shown in, which it is still told while it is away, so what it shows as it comes up next is the nub as it is.
 */
let notchFanLayer: ChromeOverlayView | null = null;
let notchFanBox: DeskNotchFrame["bounds"] | null = null;

/** The nub as one of its views is told it: the menu's view has a box of its own. */
function deskNotchFor(id: ChromeViewId | null): DeskNotchFrame | null {
  if (deskNotch === null || id !== "notch-fan") return deskNotch;
  const box = deskNotch.fan ?? notchFanBox;
  return box === null ? deskNotch : { ...deskNotch, bounds: box };
}
/** The desk's prompt over a live page (./desk-bar-view.ts): the shell's own view, placed by the shell. */
let deskBarView: DeskBarView | null = null;
/** The window's own glass under the notch view, the nub laid on it again (main/desk-glass.ts). */
let deskGlass: DeskGlass | null = null;
/** Whether a view stacked over the notch view lies over it (notchCovered): the glass steps aside meanwhile. */
let deskNotchCovered = false;
/** The desk's parked windows over the live pages under them, the same way (the "shelf" view). */
let shelfLayer: ChromeOverlayView | null = null;
let deskShelf: DeskShelfFrame | null = null;

/**
 * A desk view raised over the pages — and the drag layer back over it, as
 * onViewAdded orders them: a drag in progress keeps the pointer, however
 * often what it moves is raised (the floating player, following it).
 */
function raiseDeskLayer(layer: ChromeOverlayView): void {
  layer.raise();
  dragLayer?.raise();
}

function applyDeskShelf(): void {
  const layer = shelfLayer;
  if (layer === null) return;
  // Raised as it comes up (the tab views raise it again as they change), not on every word from the shell — a parked
  // window's picture changes, the shelf is laid afresh — as the notch view is: re-added under the pointer, it would lose
  // the pointer it has and say it had gone, and the window it had raised would drop, and rise again on the next move.
  const was = layer.onScreen;
  layer.setSlot(deskShelf?.bounds ?? null);
  layer.setVeiled(shellState.veiled);
  layer.setShown(deskShelf !== null);
  const rising = !was && layer.onScreen;
  if (rising) raiseDeskLayer(layer);
  // Back on screen, it is told the pointer has gone: it went from under the pointer when last hidden (a window it raised
  // covering the page under it), never heard it leave, and would hear no coming onto that same window again.
  if (rising) layer.sendInputEvent({ type: "mouseLeave", x: -1, y: -1 });
  layer.send(IPC.deskShelfChanged, deskShelf);
}

/** The desk's floating player on the rail: its controls over the media preview's picture (the "pip" view). */
let pipLayer: ChromeOverlayView | null = null;
let deskPip: DeskPipFrame | null = null;
/** A press on its picture: the view keeps the pointer while it is held, so its moves are relayed from here (desk-pip-press.ts). */
const deskPipPress = new DeskPipPress(
  () => pipLayer?.bounds() ?? null,
  (sample) => {
    if (shellWindow !== null && !shellWindow.isDestroyed()) shellWindow.webContents.send(IPC.dragSample, sample);
  },
);

function applyDeskPip(): void {
  const layer = pipLayer;
  if (layer === null) return;
  // Its edges straddle the picture's border: the view stands out from the picture all round.
  layer.setSlot(deskPip === null ? null : deskPipSlot(deskPip.bounds));
  layer.setVeiled(shellState.veiled);
  layer.setShown(deskPip !== null);
  // Not while a press on it moves it: re-adding a view takes it out, from under the press it holds.
  if (deskPip !== null && !deskPipPress.grabbed) raiseDeskLayer(layer);
  layer.send(IPC.deskPipChanged, deskPip);
}

function applyDeskNotch(): void {
  const layer = notchLayer;
  if (layer === null) return;
  // Raised as it comes up (the tab views raise it again as they change), not on every word from the shell: the nub
  // swells under the pointer, and a view re-added there would lose the pointer it has and say it had gone.
  // (As it would stand, not as it is on screen: it is kept off the screen until its page has the nub to show —
  // notchDrawn — and takes its place among the views meanwhile, so a notice that comes up before the nub is drawn
  // lies over it as it always has.)
  const rising = deskNotch !== null && !layer.stands;
  layer.setSlot(deskNotch?.bounds ?? null);
  layer.setVeiled(shellState.veiled);
  layer.setShown(deskNotch !== null);
  layer.setWaiting(!notchDrawn);
  if (rising) raiseDeskLayer(layer);
  // The pill's buttons above the nub: their own view, where the shell says they stand — just under the nub's, which
  // it reaches down behind (they come up out of the nub), so the nub's keeps the pointer over its own box.
  const buttons = notchButtonsLayer;
  const column = deskNotch?.column ?? null;
  const buttonsComing = buttons !== null && column !== null && !buttons.onScreen;
  if (buttons !== null) {
    buttons.setSlot(column);
    buttons.setVeiled(shellState.veiled);
    buttons.setShown(column !== null);
    if (column !== null && (buttonsComing || rising)) buttons.raise(layer);
    buttons.send(IPC.deskNotchChanged, deskNotch);
  }
  // The nub's menu: its own view over the nub's, the droplets' fan — and the prompt's back over that, where it is
  // out (the two are one or the other, but one goes as the other comes: the droplets run back in under the pill).
  const fan = notchFanLayer;
  const fanBox = deskNotch?.fan ?? null;
  const fanComing = fan !== null && fanBox !== null && !fan.onScreen;
  if (fanBox !== null) notchFanBox = fanBox;
  if (fan !== null) {
    fan.setSlot(fanBox);
    fan.setVeiled(shellState.veiled);
    fan.setShown(fanBox !== null);
    if (fanBox !== null && (fanComing || rising)) {
      fan.raise();
      if (deskBarView?.shown === true) deskBarView.raise();
    }
    fan.send(IPC.deskNotchChanged, deskNotchFor("notch-fan"));
  }
  // What lies over the nub's views and the prompt's is put back over them: the parked windows' view, the floating
  // video's (not while a press on it moves it: re-adding a view takes it out from under the press it holds), and the
  // drag layer.
  if (buttonsComing || fanComing) {
    if (shelfLayer?.shown === true) shelfLayer.raise();
    if (pipLayer?.shown === true && !deskPipPress.grabbed) pipLayer.raise();
    dragLayer?.raise();
  }
  // The glass lies over every view's page (they are all one layer, under all their NSViews), so where a view stacked
  // over this one lies over it — the drag layer as a drag goes, a toast — the glass would hide that view's page: it
  // steps aside, and this view's stand-in shows meanwhile, as the views are stacked (checkNotchCover).
  deskNotchCovered = notchCovered();
  deskGlass?.setFrame(deskNotch);
  syncDeskGlass();
  layer.send(IPC.deskNotchChanged, deskNotch);
}

/**
 * The glass under the notch view as the view stands — and again as the window's display changes, with no word about
 * the nub: the nub's picture paints at the display's scale and refresh rate (main/desk-glass.ts).
 */
function syncDeskGlass(): void {
  const layer = notchLayer;
  if (layer === null) return;
  deskGlass?.sync(layer.bounds(), layer.onScreen, settings !== null && desktopGlassEnabled(leanSettingsReads ? (settings.peek() as DesktopSettings) : settings.get()), deskNotchCovered);
}

/** Whether a view on screen stacked over the notch view lies over its box. */
function notchCovered(): boolean {
  const layer = notchLayer;
  const window = shellWindow;
  const box = layer?.bounds() ?? null;
  if (layer === null || box === null || !layer.onScreen || window === null || window.isDestroyed()) return false;
  const children = window.contentView.children;
  const at = children.findIndex((child) => layer.isView(child));
  return (
    at >= 0 &&
    children.slice(at + 1).some((child) => {
      if (!child.getVisible()) return false;
      // (Not the nub's own menu, in the view over it. Nor the prompt's view, which lies beside the nub: its box
      // reaches a few px into the nub's for the pill's shadow and holds nothing there — counted, the glass stepped
      // aside for as long as the pill was out, and the nub changed from its glass to its stand-in and back.)
      if ("webContents" in child) {
        const contents = (child as WebContentsView).webContents;
        if (notchFanLayer?.owns(contents) === true || contents === deskBarView?.webContents) return false;
      }
      const over = child.getBounds();
      return over.x < box.x + box.width && box.x < over.x + over.width && over.y < box.y + box.height && box.y < over.y + over.height;
    })
  );
}

let notchCoverCheck = false;
/** A view was placed, shown, hidden or raised: whether one lies over the notch view now, once this turn is done (a raise of every view is one change). */
function checkNotchCover(): void {
  if (notchCoverCheck) return;
  notchCoverCheck = true;
  queueMicrotask(() => {
    notchCoverCheck = false;
    if (notchCovered() !== deskNotchCovered) applyDeskNotch();
  });
}

let bookmarkToastHeight = 104;
const BOOKMARK_TOAST_WIDTH = 400;
const BOOKMARK_TOAST_MARGIN = 4;
/**
 * The double tap of shift that saves the page. One detector for every
 * view: only one has the keyboard at a time, and a tap that lands in the
 * page and a tap that lands in the chrome are the same gesture.
 */
const doubleShift = new DoubleTap("Shift");
let sidebar: SidebarStore | null = null;
/** Tabs Tidy put away and groups that were closed (docs/tab-tidy.md §3.6). */
let tabArchive: TabArchiveStore | null = null;
/** The Tidy pass over the window's tabs; it goes with the window, as the controller does. */
let tabTidy: TabTidy<Awaited<ReturnType<BrowserController["resetFavoriteTabs"]>>[number]> | null = null;
/** The file of spaces that are away (docs/primitives.md §2). */
let awayStore: AwayStore | null = null;
/** Sending spaces away and bringing them back, and the clock that does the latter; it goes with the window, as the controller does. */
let awaySpaces: AwaySpaces | null = null;
/**
 * The moments everything that keeps time is asked again (./main-clock.ts; docs/primitives.md §5, stage 6): the Mac
 * waking, its screen unlocking — and, for what cares, its screen locking, its power and its displays changing. Each
 * service joins it where it is made; the power monitor is wired to it once.
 */
const mainClock = new MainClock({ onError: (name, error) => console.error(`[clock] ${name}`, error) });
/** The one verb that closes a space into the archive (./space-closing.ts): the window's, like the away spaces. */
let spaceClosing: SpaceClosing | null = null;
let spaceMaking: SpaceMaking | null = null;
let sidebarController: SidebarController | null = null;
let spaces: SpaceStore | null = null;
let tabSessions: TabSessionStore | null = null;
let touchIdConfigured = false;
/**
 * Everything in docs/cloud-sync-design.md is off under Playwright (D22):
 * no account.json, no control, no hub, no gateway, no proxy.
 */
const featureEnabled = process.env["PISTACHIO_E2E"] !== "1";
/**
 * A spec's stand-in for "an account is required" (docs/onboarding.md, "The account"): under PISTACHIO_E2E no account
 * layer is built, so nothing would ask for one and every spec opens on the browser. With PISTACHIO_E2E_ACCOUNT=required
 * the state main reports says a sign-in is owed and could work, and the spec answers the account channels itself
 * (e2e/tests/onboarding.spec.ts).
 */
const e2eAccountRequired = !featureEnabled && process.env["PISTACHIO_E2E_ACCOUNT"] === "required";
let deviceStore: DeviceStore | null = null;
let auth: AuthService | null = null;
let egress: EgressService | null = null;
/** Cookie + workspace sync (main/sync), the cloud run observer and live view (main/cloud); null under E2E. */
let syncService: SyncService | null = null;
let cloudRuns: CloudRunService | null = null;
/** Dedicated integrations (D29): the consent flow and the sealed grants; null under E2E. */
let integrationService: IntegrationService | null = null;
let briefScheduler: BriefScheduler | null = null;
/** Held until clicked or closed: a Notification that is collected never delivers its click. */
const briefNotifications = new Set<Notification>();
const readAloud = new ReadAloudService();
const reader = new ReaderStore();
let watchtower: WatchtowerService | null = null;
/** The terminals' shells (docs/terminal.md): a utility process of their own, started with the first terminal. */
let terminals: TerminalService | null = null;
/** Ad and tracker protection (docs/shields.md), made before the window so the first page is covered. */
let shields: ShieldsService | null = null;
/** The loading predictor's memory (./navigation-warmup.ts), when its switch is on: made with the window's controller. */
let learnedOrigins: ReturnType<typeof persistedLearnedOrigins> | null = null;
const learnedOriginsFile = (): string => join(app.getPath("userData"), "learned-origins.json");

/**
 * What was learned of a Profile's sites (or of every Profile's) goes with its browsing data — from the disk at once,
 * not at the next half-minute write, and from the file of a launch that is not learning as well.
 */
function forgetLearnedOrigins(partition?: string): void {
  if (learnedOrigins === null) return forgetPersistedLearnedOrigins(learnedOriginsFile(), partition);
  learnedOrigins.store.forget(partition);
  learnedOrigins.flush();
}
/** This Mac's live share (docs/live-share.md §6.1): made with the browser's window, gone with it. */
let liveShare: LiveShareService | null = null;
/** The live share's host window, while a share is live. */
let liveHost: LiveHostWindow | null = null;
/** Pistachio extensions (docs/extensions.md): the registry, their views, the dev folder — app-wide; the window attaches. */
let extensions: ExtensionService | null = null;
/** The person's own AI plan, used for the chat (docs/ai-plans.md): the sign-in, its state, the model a turn is handed. */
let aiPlans: AiPlanService | null = null;

/**
 * A spec's stand-in for OpenAI (e2e/tests/ai-plan.spec.ts): under PISTACHIO_E2E, `PISTACHIO_E2E_AI_PLAN` is the
 * origin of a local server that plays the sign-in service and the Responses API. Never read outside a test run.
 */
function e2eAiPlanOrigin(): string | null {
  if (process.env["PISTACHIO_E2E"] !== "1") return null;
  const origin = process.env["PISTACHIO_E2E_AI_PLAN"]?.trim();
  return origin === undefined || origin === "" ? null : origin.replace(/\/+$/, "");
}

/** What a test run opened "in the person's browser" instead of opening one: read by a spec through `app.evaluate`. */
const e2eOpenedExternally: string[] = [];
(globalThis as { __pistachioE2EOpened?: string[] }).__pistachioE2EOpened = e2eOpenedExternally;

function startAiPlans(): AiPlanService {
  const testing = process.env["PISTACHIO_E2E"] === "1";
  const origin = e2eAiPlanOrigin();
  // (A test run seals nothing in the Mac's keychain, and asks it for nothing.)
  const plain: PlanCipher = { available: () => true, encrypt: (text) => Buffer.from(text, "utf8").toString("base64"), decrypt: (sealed) => Buffer.from(sealed, "base64").toString("utf8") };
  const service = new AiPlanService({
    store: new AiPlanStore(join(app.getPath("userData"), AI_PLANS_FILE), testing ? plain : safeStorageCipher()),
    onChange: (snapshot) => {
      if (shellWindow !== null && !shellWindow.isDestroyed()) shellWindow.webContents.send(IPC.aiPlansChanged, snapshot);
    },
    openExternal: async (url) => {
      if (!testing) {
        await shell.openExternal(url);
        return;
      }
      // A test run opens no browser: the address is kept for the spec, and a sign-in is walked the way a browser
      // would walk it — the stand-in's authorize page answers with the redirect to the loopback callback.
      e2eOpenedExternally.push(url);
      if (origin !== null && url.startsWith(`${origin}/`)) {
        const page = await fetch(url, { redirect: "manual" });
        const next = page.headers.get("location");
        if (next !== null) void fetch(next).catch(() => undefined);
      }
    },
    focus: () => {
      if (shellWindow === null || shellWindow.isDestroyed()) return;
      if (shellWindow.isMinimized()) shellWindow.restore();
      shellWindow.show();
      app.focus({ steal: true });
    },
    ...(origin === null
      ? {}
      : {
          endpoints: { issuer: origin, authorize: `${origin}/api/accounts/authorize`, token: `${origin}/api/accounts/oauth/token`, api: `${origin}/v1` },
          discoveryUrl: `${origin}/.well-known/openid-configuration`,
        }),
  });
  service.start();
  return service;
}

/**
 * Pistachio itself as the agent reaches it (docs/agent-pistachio.md; the rules are ./pistachio-agent.ts): the
 * settings file read and — what the catalog leaves the agent — changed through the store, so every view hears it as
 * it hears the Settings page; the app's own pages, shown by the shell; and the extensions, listed from the snapshot
 * and built into a draft folder the service hands out.
 */
function pistachioForRuns(): PistachioToolHost {
  const service = extensions;
  return {
    settings: {
      sections: () => settingsSections(),
      read: (section) => readSettings(requireSettings().get(), section),
      change: (changes, context) => {
        const plan = planSettingsChange(requireSettings().get(), changes, context);
        if (plan.changed.length > 0) requireSettings().update(plan.patch);
        return plan.changed;
      },
    },
    pages: () => [...PISTACHIO_PAGES],
    open: async (page) => {
      const target = pageCommand(page);
      if (target === null) throw new Error(`There is no page "${page}".`);
      if (shellWindow === null || shellWindow.isDestroyed()) throw new Error("Pistachio's window is not open.");
      sendShellCommand(target.command);
      return target.opened;
    },
    ...(service === null
      ? {}
      : {
          extensions: {
            list: () => service.agentExtensions().map(({ info, slug }) => extensionListView(info, slug)),
            builder: {
              open: async (input) => service.agentDraft(input),
              author: service.authorHost,
              guide: () => service.authorGuide(),
              drafting: (slug, on) => service.setBuilding(slug, on),
              outcome: async (slug) => buildOutcome(await service.agentOutcome(slug)),
            },
          },
        }),
  };
}

/** The extension service as the agent reaches it (docs/extensions.md §6.2 "Agent tools", §8): tools, and the author turn's drafts. */
function extensionsForRuns(service: ExtensionService): RunExtensions {
  return {
    tools: (profileId) => service.agentTools(profileId),
    call: (extensionId, tool, input, ctx) => service.callTool(extensionId, tool, input, ctx),
    claimDraft: (slug, token) => service.claimDraft(slug, token),
    authorHost: service.authorHost,
    authorGuide: () => service.authorGuide(),
    setDrafting: (folder, on) => service.setDrafting(folder, on),
  };
}

/**
 * Where an artifact link points. The web app renders an artifact out of the
 * signed-in account's sync session, so an unenrolled Mac gets null and links
 * to its own `pistachio://artifact/<id>` copy instead of a page that cannot
 * show its build. The origin itself follows PISTACHIO_WEB_URL/packaging —
 * never a hardcoded production host, so a dev or self-hosted control links
 * to the web app that belongs to it.
 */
function artifactWebOrigin(): string | null {
  return auth?.enrolled() === true ? resolveWebUrl(process.env, app.isPackaged) : null;
}

/** AppKit's behind-window material: it samples and blurs the real desktop. */
const DESKTOP_GLASS_MATERIAL = "under-window" as const;

/** The compact column's CSS retreat; its native traffic lights leave after it lands. */
const SIDEBAR_CLOSE_MS = 180;
/** Under Playwright the OS pointer is the real one, wherever it is: unread, unless a spec stubs `screen.getCursorScreenPoint` and says so. */
const cursorWatchDisabled = process.env["PISTACHIO_E2E"] === "1" && process.env["PISTACHIO_E2E_CURSOR"] !== "1";

/**
 * The compact sidebar's pointer watch (@pistachio/shell-contracts/chrome, "the compact
 * sidebar"). The shell says where its column is; this polls the OS pointer
 * and tells the shell once the pointer no longer holds the column — the one
 * reading the drag region, the tab views, and the traffic lights cannot
 * fake. While the column is hidden it watches the reveal target instead.
 */
class SidebarWatch {
  readonly #window: BrowserWindow;
  readonly #zone: PointerZoneWatch;
  #entryEnabled = false;

  constructor(window: BrowserWindow) {
    this.#window = window;
    this.#zone = new PointerZoneWatch(
      window,
      { entered: IPC.sidebarPointerEntered, left: IPC.sidebarPointerLeft },
      () => cursorPoint(window),
      { enabled: !cursorWatchDisabled },
    );
  }

  set(box: ContentBounds | null): void {
    if (box !== null) {
      // The column is up: the reveal target has done its work.
      this.#entryEnabled = false;
      this.#zone.setEntry(null);
    }
    this.#zone.setHold(box === null ? null : (point) => pointerHoldsSidebar(point, box));
  }

  /**
   * Watch the hidden sidebar's reveal target without changing shell layout:
   * on the desk the strip's first 5px (SIDEBAR_DESK_TRIGGER_W, since
   * 2026-10-09 — the desk is the browser), so the west resize edge of a
   * window flush with the desk's leading edge can still be reached.
   */
  setEntryEnabled(enabled: boolean): void {
    if (enabled === this.#entryEnabled) return;
    this.#entryEnabled = enabled;
    // A hidden column must not retain the revealed column's old leave box.
    if (enabled) this.#zone.setHold(null);
    this.#zone.setEntry(
      enabled
        ? (point) => pointerHitsSidebarTrigger(point, this.#window.getContentBounds().height, SIDEBAR_DESK_TRIGGER_W)
        : null,
    );
  }

  dispose(): void {
    this.#entryEnabled = false;
    this.#zone.dispose();
  }
}

/**
 * The pane toolbar's pointer watch (@pistachio/shell-contracts/chrome, "pane toolbar"). The
 * shell names both boxes — the reveal target in the gap above the page card,
 * and the revealed row — since both are its layout; this only reads the
 * pointer against them, which the drag region and the tab views keep from
 * the shell.
 */
class PaneToolbarWatch {
  readonly #zone: PointerZoneWatch;

  constructor(window: BrowserWindow) {
    this.#zone = new PointerZoneWatch(
      window,
      { entered: IPC.paneToolbarPointerEntered, left: IPC.paneToolbarPointerLeft },
      () => cursorPoint(window),
      { enabled: !cursorWatchDisabled },
    );
  }

  setTrigger(box: ContentBounds | null): void {
    this.#zone.setEntry(box === null ? null : (point) => pointerHitsPaneToolbarTrigger(point, box));
  }

  setWatch(box: ContentBounds | null): void {
    this.#zone.setHold(box === null ? null : (point) => pointerHoldsPaneToolbar(point, box));
  }

  dispose(): void {
    this.#zone.dispose();
  }
}

/** The OS pointer in the window's content box, or null when it cannot be read. */
function cursorPoint(window: BrowserWindow): CursorPoint | null {
  if (
    cursorWatchDisabled ||
    window.isDestroyed() ||
    !window.isVisible() ||
    window.isMinimized()
  )
    return null;
  const cursor = screen.getCursorScreenPoint();
  const content = window.getContentBounds();
  return { x: cursor.x - content.x, y: cursor.y - content.y };
}

let sidebarWatch: SidebarWatch | null = null;
/** The drag layer's cursor while it holds the pointer for a gesture, or null (setDragCapture). */
let dragCaptureCursor: DragCursor | null = null;
let paneToolbarWatch: PaneToolbarWatch | null = null;
/** A malformed desk report was refused once already: said once, not at every frame. */
let deskStateRefused = false;
/**
 * The transparent, full-window view that holds the pointer for a pane-resize
 * drag (@pistachio/shell-contracts/chrome, "drag capture").
 */
let dragLayer: ChromeOverlayView | null = null;
/** Native page-find bar above live tab views. */
let findLayer: ChromeOverlayView | null = null;
/** The shell's last published state, used by native window/view coordination. */
let shellState: ShellState = DEFAULT_SHELL_STATE;
/** The shell has said its state at least once (shellState is DEFAULT_SHELL_STATE's guess until then). */
let shellStateReported = false;
let windowButtonHideTimer: NodeJS.Timeout | null = null;

/**
 * The tab switcher's held-modifier gesture, fed by every view's keyboard
 * (@pistachio/shell-contracts/tab-switcher). It opens only when there are
 * two tabs to choose between; the hold also waits out any overlay already up.
 */
const tabSwitcher = new TabSwitcherGesture(
  () => browser !== null && browser.tabSwitcherCandidateCount() >= 2,
);
let tabSwitcherHoldTimer: NodeJS.Timeout | null = null;
/**
 * The switcher took the keyboard from a page, not from the shell's own
 * document: a key it passes on goes back with the keyboard, to the page.
 */
let tabSwitcherBorrowedKeyboard = false;
/** Where the OS pointer was when the hold began: a pointer that travels is on its way to a ⌘-click. */
let tabSwitcherHoldCursor: Electron.Point | null = null;
/** Farther than this and the pointer is going somewhere. */
const TAB_SWITCHER_HOLD_DRIFT = 6;

function clearTabSwitcherHold(): void {
  if (tabSwitcherHoldTimer !== null) clearTimeout(tabSwitcherHoldTimer);
  tabSwitcherHoldTimer = null;
  tabSwitcherHoldCursor = null;
}

function tabSwitcherHoldElapsed(): void {
  const start = tabSwitcherHoldCursor;
  tabSwitcherHoldTimer = null;
  tabSwitcherHoldCursor = null;
  const cursor = screen.getCursorScreenPoint();
  const drifted =
    start !== null &&
    Math.hypot(cursor.x - start.x, cursor.y - start.y) > TAB_SWITCHER_HOLD_DRIFT;
  const busy = shellState.veiled || shellState.settingsOpen;
  if (
    drifted ||
    busy ||
    shellWindow === null ||
    shellWindow.isDestroyed() ||
    !shellWindow.isFocused()
  ) {
    tabSwitcher.disarm();
    return;
  }
  const input = tabSwitcher.holdElapsed();
  if (input !== null) openTabSwitcher(input);
}

/**
 * The switcher is opening: the shell takes the keyboard now, before the
 * modifier comes up. A view whose keyDown main consumed drops its later
 * keyUps (Chromium suppresses them until the next keyDown), so the release
 * that commits must land in a view that has consumed nothing — the shell,
 * whose keys main only reads.
 */
function openTabSwitcher(input: TabSwitcherInput): void {
  if (shellWindow !== null && !shellWindow.isDestroyed()) {
    const shell = shellWindow.webContents;
    // A switcher still landing the gesture before may be why the shell has it.
    if (!shellState.tabSwitcherOpen) tabSwitcherBorrowedKeyboard = !shell.isFocused();
    // (A Glance that has it is noted as having had it, while it still does.)
    browser?.noteKeyboardBorrowed();
    shell.focus();
  }
  publishTabSwitcherInput(input);
}

/**
 * One key from any view, for the switcher. `source` is the view it came
 * from, when that is the shell: the shell's keys are read, never consumed —
 * its document keeps them from its own focus and buttons while the switcher
 * is open (components/TabSwitcher.tsx), and its releases stay visible.
 */
function relayTabSwitcherInput(
  event: Electron.Event,
  input: Electron.Input,
  source?: WebContents,
): boolean {
  const wasOpen = tabSwitcher.open;
  const outcome = tabSwitcher.key(input);
  if (tabSwitcher.armed) {
    if (tabSwitcherHoldTimer === null) {
      tabSwitcherHoldCursor = screen.getCursorScreenPoint();
      // How long is the person's choice (Settings → Tabs); "instant" still
      // lets this key's own handling finish before the switcher takes the keyboard.
      const hold = TAB_SWITCHER_HOLD_MS[settings?.get().tabs.switcherHold ?? DEFAULT_TAB_SWITCHER_HOLD];
      tabSwitcherHoldTimer = setTimeout(tabSwitcherHoldElapsed, hold);
    }
  } else clearTabSwitcherHold();
  if (outcome.input !== null) {
    if (outcome.input.type === "open") openTabSwitcher(outcome.input);
    else publishTabSwitcherInput(outcome.input);
    // Ended before the shell said it was showing (it declined, or the
    // release beat it): the keyboard the opening borrowed goes back.
    if (wasOpen && !tabSwitcher.open && !shellState.tabSwitcherOpen) browser?.focusPageAfterOverlay();
  }
  const shell = shellWindow !== null && !shellWindow.isDestroyed() ? shellWindow.webContents : null;
  if (outcome.consume && source !== shell) event.preventDefault();
  // A key the switcher passed on reached the shell only because the switcher
  // had its keyboard; it was going to the page, and goes there with the
  // keyboard (⌘B after a ⌘ hold is still bold) instead of to the shell.
  if (
    !outcome.consume &&
    outcome.input !== null &&
    source === shell &&
    tabSwitcherBorrowedKeyboard &&
    passKeyToPage(input)
  )
    event.preventDefault();
  return outcome.consume;
}

/** Queue `input` for the page the keyboard goes back to; false leaves it with the shell. */
function passKeyToPage(input: Electron.Input): boolean {
  if (browser === null || input.type !== "keyDown") return false;
  if (process.platform === "darwin" && menuKeepsKey(input)) return false;
  const keystroke = passedKeystroke(input);
  if (keystroke === null) return false;
  browser.focusPageAfterOverlay(keystroke);
  return true;
}

/** A click or scroll anywhere: a modifier held for it is not a switcher hold. */
function disarmTabSwitcher(): void {
  tabSwitcher.disarm();
  clearTabSwitcherHold();
}

function publishTabSwitcherInput(input: TabSwitcherInput): void {
  if (shellWindow === null || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send(IPC.tabSwitcherInput, input);
}

/**
 * The shortcut sheet's held-⌥ gesture (@pistachio/shell-contracts/shortcut-sheet), fed by every view's keys as the
 * switcher's is. While the sheet is up the shell has the keyboard — ⌥'s release is heard there, in a view whose keys
 * main never consumed — and the view that had it gets it back as the sheet goes.
 */
const shortcutSheet = new ShortcutSheetGesture();
let shortcutSheetTimer: NodeJS.Timeout | null = null;
/** Where the OS pointer was as the hold began (SHORTCUT_SHEET_DRIFT). */
let shortcutSheetCursor: Electron.Point | null = null;
/**
 * The view ⌥ was pressed in, for the hold in progress: the view that had the keyboard. (Read from the key rather than
 * asked of the views: a view's isFocused() is false for every view while the Mac is locked, and a spec runs there.)
 */
let shortcutSheetSource: WebContents | null = null;
/** The view the open sheet took the keyboard from — a page, a utility view's field, the desk's prompt — or null: the shell had it. */
let shortcutSheetKeyboard: WebContents | null = null;
/** That view is a page (a tab's): a key struck over the sheet goes on to it. */
let shortcutSheetFromPage = false;
/** While the sheet is up the OS is asked, now and then, whether ⌥ still is: a release no view heard puts it away too. */
let shortcutSheetWatch: NodeJS.Timeout | null = null;
const SHORTCUT_SHEET_WATCH_MS = 150;

function clearShortcutSheetHold(): void {
  if (shortcutSheetTimer !== null) clearTimeout(shortcutSheetTimer);
  shortcutSheetTimer = null;
  shortcutSheetCursor = null;
  shortcutSheetSource = null;
}

/** Something else has the window — an overlay, a drag, a screenshot's area — or ⌥ alone is the desk's grab key. */
function shortcutSheetRefused(): boolean {
  return (
    shellState.veiled ||
    shellState.settingsOpen ||
    shellState.remindersOpen ||
    shellState.bookmarksOpen ||
    shellState.liveViewOpen ||
    shellState.tabSwitcherOpen ||
    dragLayer?.shown === true ||
    screenshots.selecting ||
    // (Chosen in Settings: held, ⌥ is about to take a window from its page.)
    browser?.deskGrabKey() === "alt"
  );
}

function shortcutSheetHoldElapsed(): void {
  const start = shortcutSheetCursor;
  const source = shortcutSheetSource;
  shortcutSheetTimer = null;
  shortcutSheetCursor = null;
  shortcutSheetSource = null;
  const cursor = screen.getCursorScreenPoint();
  const drifted = start !== null && Math.hypot(cursor.x - start.x, cursor.y - start.y) > SHORTCUT_SHEET_DRIFT;
  // The OS's word where it can be had: ⌥ let go where no view heard it (the system took the keys) is no hold.
  const os = deskModifiersNow?.() ?? null;
  const window = shellWindow;
  if (
    drifted ||
    (os !== null && !optionAlone(os)) ||
    shortcutSheetRefused() ||
    window === null ||
    window.isDestroyed() ||
    !window.isVisible() ||
    window.isMinimized()
  ) {
    shortcutSheet.disarm();
    return;
  }
  if (!shortcutSheet.holdElapsed()) return;
  const shell = window.webContents;
  shortcutSheetKeyboard = source === null || source.isDestroyed() || source.id === shell.id ? null : source;
  shortcutSheetFromPage = shortcutSheetKeyboard !== null && browser?.isPageContents(shortcutSheetKeyboard) === true;
  shell.focus();
  if (deskModifiersNow !== null) {
    shortcutSheetWatch = setInterval(() => {
      const keys = deskModifiersNow?.() ?? null;
      if (keys !== null && !keys.alt) closeShortcutSheet();
    }, SHORTCUT_SHEET_WATCH_MS);
  }
  publishShortcutSheet(true);
}

/**
 * The sheet goes: the shell is told, and the keyboard goes back where it was — unless `keystroke`, a key struck with
 * the sheet up, goes on to the page in front, and the keyboard with it (as a key the switcher passes on does).
 */
function closeShortcutSheet(keystroke?: PassedKeystroke): void {
  if (shortcutSheetWatch !== null) clearInterval(shortcutSheetWatch);
  shortcutSheetWatch = null;
  shortcutSheet.reset();
  const holder = shortcutSheetKeyboard;
  shortcutSheetKeyboard = null;
  shortcutSheetFromPage = false;
  publishShortcutSheet(false);
  if (keystroke !== undefined) browser?.focusPageAfterOverlay(keystroke);
  else if (holder !== null) giveKeyboardBackTo(holder);
}

function publishShortcutSheet(open: boolean): void {
  if (shellWindow === null || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send(IPC.shortcutSheet, open);
}

/**
 * One key from any view, for the sheet; true when it was kept from the view it was struck in, to go on to the page
 * the sheet took the keyboard from.
 */
function relayShortcutSheetInput(event: Electron.Event, input: Electron.Input, source?: WebContents): boolean {
  const outcome = shortcutSheet.key(input);
  if (shortcutSheet.armed) {
    if (shortcutSheetTimer === null) {
      shortcutSheetCursor = screen.getCursorScreenPoint();
      shortcutSheetSource = source ?? null;
      shortcutSheetTimer = setTimeout(shortcutSheetHoldElapsed, SHORTCUT_SHEET_HOLD_MS);
    }
  } else clearShortcutSheetHold();
  if (!outcome.closed) return false;
  // A key struck over the sheet was going to the page the sheet took the keyboard from (⌥Space, a letter): it goes
  // there now, after the sheet. One for the shell, or one with no page to go to, stays where it was struck.
  const shell = shellWindow !== null && !shellWindow.isDestroyed() ? shellWindow.webContents : null;
  const keystroke =
    outcome.passOn && shortcutSheetFromPage && source === shell && input.type === "keyDown" && !(process.platform === "darwin" && menuKeepsKey(input))
      ? sheetPassedKeystroke(input)
      : null;
  closeShortcutSheet(keystroke ?? undefined);
  if (keystroke === null) return false;
  event.preventDefault();
  return true;
}

/**
 * A click or a scroll anywhere: a modifier held for it is no hold, for the switcher or for the sheet. (`press`: a
 * click in one of the window's own views, where the open sheet is: it puts the sheet away.)
 */
function disarmKeyHolds(press = false): void {
  disarmTabSwitcher();
  shortcutSheet.disarm();
  if (!shortcutSheet.armed) clearShortcutSheetHold();
  if (press && shortcutSheet.open) closeShortcutSheet();
}

/**
 * Shift, shift: bookmark the page in front, whichever view had the
 * keyboard. Both taps must finish without another key before saving.
 */
function relayDoubleShift(input: Electron.Input): boolean {
  if (settings === null || !settings.get().bookmarks.doubleShift) {
    doubleShift.reset();
    return false;
  }
  if (!doubleShift.press(input)) return false;
  // The page saw both key-downs; let their releases through as well.
  captureActivePage();
  return true;
}

/** Save the active tab's page, quietly declining pages that are not web pages. */
function captureActivePage(tabId?: string): void {
  const service = bookmarkService;
  if (service === null) return;
  try {
    service.captureTab(tabId);
  } catch (error) {
    console.warn("[bookmarks]", error instanceof Error ? error.message : error);
  }
}

/** Every chrome view, the shell and the tab views relay the same two gestures. */
function relayChromeInput(
  event: Electron.Event,
  input: Electron.Input,
  source?: WebContents,
): boolean {
  // The desk follows its grab key from every view's keys (@pistachio/shell-contracts/desk) — only follows them while
  // an area is being chosen for a screenshot, when no key is the desk's (below).
  browser?.noteDeskKey(input, screenshots.selecting);
  // An area being chosen for a screenshot has every key (the shell's lib/screenshot.ts): none of main's gestures
  // runs under it, and none is left half-pressed for after. The shell's keys go on to its guard; a page's or a
  // utility view's are kept from them.
  if (screenshots.selecting) {
    forgetKeyGestures();
    if (source !== undefined && shellWindow !== null && !shellWindow.isDestroyed() && source.id === shellWindow.webContents.id) return false;
    event.preventDefault();
    return true;
  }
  // The sheet sees every key first (it consumes none of its own); a key struck over it that goes on to the page is
  // the page's to act on when it gets there, not the shell's now.
  if (relayShortcutSheetInput(event, input, source)) return true;
  // Shift tapped while a drag holds the pointer is a snap key being tried
  // (a desk window's move), never a double-Shift bookmark.
  if (dragLayer?.shown === true) doubleShift.reset();
  // The detector must see even the events consumed by another shortcut
  // (and the switcher every key before the desk takes one).
  return (
    relayDoubleShift(input) ||
    relayTabSwitcherInput(event, input, source) ||
    browser?.takeDeskDockKey(event, input) === true ||
    browser?.takeDeskUndoKey(event, input, source) === true ||
    browser?.takeDeskCycleKey(event, input, source) === true ||
    // An extension's declared key (docs/extensions.md §2), from whichever view has the keyboard: a key the app holds is
    // never one (the service asks the person's shortcuts first).
    extensions?.takeKey(event, input) === true
  );
}

/**
 * Every key gesture main follows starts afresh: a double Shift, a tab switcher hold (an open switcher is cancelled),
 * the shortcut sheet's hold (an open sheet is put away).
 */
function forgetKeyGestures(): void {
  doubleShift.reset();
  clearTabSwitcherHold();
  clearShortcutSheetHold();
  if (shortcutSheet.open) closeShortcutSheet();
  else shortcutSheet.reset();
  const wasOpen = tabSwitcher.open;
  tabSwitcher.reset();
  if (wasOpen) publishTabSwitcherInput({ type: "cancel" });
}

/** The hidden sidebar (SidebarMode "hidden"; "compact" until 2026-10-09): the column hides itself, and the window buttons with it. */
function isCompactSidebar(current: DesktopSettings): boolean {
  return current.layout.sidebar === "hidden";
}

/**
 * Keep the native reveal target armed only while the sidebar is hidden and
 * away (docs/spaces.md §3, "What brings it out") — and not while a drag has
 * the pointer (a window carried to the desk's leading edge passes over the
 * strip without bringing the column out) nor under a shell overlay. Re-synced
 * whenever any of those changes: the shell's state, the settings, the drag
 * capture. (Until 2026-10-09 it was off on a desk, whose dock the column was.)
 */
function syncSidebarEntryWatch(): void {
  if (sidebarWatch === null || settings === null) return;
  sidebarWatch.setEntryEnabled(
    isCompactSidebar(settings.get()) &&
      !shellState.sidebarRevealed &&
      dragCaptureCursor === null &&
      !shellState.veiled,
  );
}

/**
 * The macOS traffic lights sit in the sidebar's toolbar (docs/spaces.md §3).
 * They show while the column is on screen — the shell says so
 * (ShellState.sidebarRevealed: whole always; hidden only once brought out,
 * its cover up and its slide begun, so they never show over a window's live
 * page before the column is there) — and not on the rail
 * (ShellState.sidebarRail), which is too narrow for them: they would hang
 * over the desk's corner. Before the shell's first report the setting
 * stands in (a whole sidebar shows them at once). On close they remain
 * through the CSS retreat rather than popping away from a toolbar that is
 * still visible; a reversal cancels that pending hide. On the rail they go
 * at once: the rail's head moves up into their place as it comes. (Until
 * 2026-10-09 they also stayed whenever a desk was up — a ShellState field
 * since gone, the desk being the browser itself.)
 *
 * In native fullscreen they stay on: macOS then keeps them in the titlebar
 * that slides down with the menu bar when the pointer reaches the top edge,
 * which is where one reaches for them there — not the sidebar's left edge.
 * `immediate` skips the retreat wait (leaving fullscreen has no retreat).
 */
function applyWindowButtons(immediate = false): void {
  if (
    process.platform !== "darwin" ||
    shellWindow === null ||
    shellWindow.isDestroyed()
  )
    return;
  const window = shellWindow;
  const shouldShow = () =>
    window.isFullScreen() ||
    (!shellState.sidebarRail &&
      (shellState.sidebarRevealed ||
        (!shellStateReported && requireSettings().get().layout.sidebar === "whole")));
  if (shouldShow()) {
    if (windowButtonHideTimer !== null) clearTimeout(windowButtonHideTimer);
    windowButtonHideTimer = null;
    shellWindow.setWindowButtonVisibility(true);
    return;
  }
  const hide = () => {
    windowButtonHideTimer = null;
    if (window.isDestroyed()) return;
    if (!shouldShow()) window.setWindowButtonVisibility(false);
  };
  // Startup has no transition to watch and the window is not visible yet; the
  // desk's rail has its head where they were from its first frame.
  if (immediate || !window.isVisible() || shellState.sidebarRail) {
    hide();
    return;
  }
  if (windowButtonHideTimer !== null) clearTimeout(windowButtonHideTimer);
  windowButtonHideTimer = setTimeout(hide, SIDEBAR_CLOSE_MS);
}

function requireMemory(): MemoryStore {
  if (memory === null) throw new Error("memory store is not ready");
  return memory;
}

function requireReminders(): ReminderStore {
  if (reminders === null) throw new Error("reminder store is not ready");
  return reminders;
}

function requireBookmarks(): BookmarkStore {
  if (bookmarks === null) throw new Error("bookmark store is not ready");
  return bookmarks;
}

function requireBookmarkService(): BookmarkService {
  if (bookmarkService === null) throw new Error("bookmarks are not ready");
  return bookmarkService;
}

function requireNotes(): NoteStore {
  if (notes === null) throw new Error("note store is not ready");
  return notes;
}

/**
 * One note as the finished document that gets published (docs/notes.md N9).
 * Rendered here, on the owner's device: control is handed HTML and never
 * learns markdown, and the pictures travel inside it as `data:` URIs.
 */
function noteHtml(id: string): string {
  const store = requireNotes();
  const note = store.get(id);
  if (note === null) throw new Error(`no note ${id}`);
  return renderNoteHtml(note, { blob: (blobId) => store.getBlob(blobId) });
}

/** Control's hosting row as the editor's Share menu reads it. */
function noteHosting(row: ControlHostedNote): NoteHosting {
  const web = artifactWebOrigin();
  return {
    visibility: row.visibility,
    shareId: row.shareId,
    revision: row.revision,
    publicUrl: row.visibility === "public" && web !== null ? `${web}/notes/${row.shareId}` : null,
  };
}

/**
 * The control client a note's sharing needs, or null. Sharing is an account
 * feature end to end: without one there is nowhere to publish to, and saying
 * so (a null hosting) is better than a refusal the Share menu has to decode.
 */
function sharingClient(): ControlClient | null {
  if (auth?.enrolled() !== true || artifactWebOrigin() === null) return null;
  return auth.controlClient();
}

/**
 * The account client a note's SHARES need. Unlike publishing, this one does
 * not want a web origin: a share is read in the dashboard, which control
 * knows the address of, not at a public link this Mac has to compose.
 */
function shareClient(): ControlClient | null {
  return auth?.enrolled() === true ? auth.controlClient() : null;
}

/** Record what control just said about one note's shares, keeping the mirror. */
function rememberNoteShares(id: string, shares: ControlNoteShare[]): ControlNoteShare[] {
  const held = noteSharing.get(id);
  // No share left, no reason to remember a body: control has deleted its
  // copy, and this Mac forgets what it thought control held.
  noteSharing.set(id, {
    shared: shares.length > 0,
    mirror: shares.length > 0 ? (held?.mirror ?? null) : null,
  });
  return shares;
}

/**
 * Push this note's plaintext to control while someone is named on it
 * (docs/notes.md §9). Nothing is sent for a note nobody shares — that is
 * the whole of the promise — and nothing is sent when control already
 * agrees, so a poll does not re-upload an untouched note every 30 seconds.
 */
async function pushSharedNote(id: string): Promise<void> {
  const client = shareClient();
  const state = noteSharing.get(id);
  if (client === null || state?.shared !== true) return;
  const note = notes?.get(id) ?? null;
  if (note === null) return;
  const mirror = state.mirror;
  if (
    mirror !== null &&
    mirror.revision >= note.revision &&
    mirror.title === note.title &&
    mirror.html === note.html &&
    mirror.markdown === note.markdown
  ) return;
  const result = await client.putSharedNote(id, {
    title: note.title,
    html: note.html,
    markdown: note.markdown,
    revision: note.revision,
  });
  if (result.note === undefined) {
    // Another device pushed a later revision, or the last share went while
    // we were typing. Forget the mirror and read what is actually there —
    // once: two devices racing must not turn into a chain of round trips,
    // and the 30 s poll settles whatever one pass did not.
    noteSharing.set(id, { shared: state.shared, mirror: null });
    if (!reconciling.has(id)) {
      reconciling.add(id);
      try {
        await pullSharedNote(id);
      } finally {
        reconciling.delete(id);
      }
    }
    return;
  }
  noteSharing.set(id, {
    shared: true,
    mirror: { title: result.note.title, html: result.note.html, markdown: result.note.markdown, revision: result.note.revision },
  });
}

/**
 * Read back what an editor wrote (§9). A revision above this Mac's is
 * applied as the person's OWN write — it is their note, edited by someone
 * they named — so it seals, syncs to their other devices and shows up in the
 * open editor like any other remote change. That write climbs past the
 * shared revision, so it goes straight back to control and the two agree.
 */
async function pullSharedNote(id: string): Promise<void> {
  const client = shareClient();
  const state = noteSharing.get(id);
  if (client === null || state?.shared !== true) return;
  const remote = await client.sharedNote(id);
  if (remote === null) return;
  noteSharing.set(id, {
    shared: true,
    mirror: { title: remote.title, html: remote.html, markdown: remote.markdown, revision: remote.revision },
  });
  const local = notes?.get(id) ?? null;
  if (local === null || remote.revision <= local.revision) return;
  // The web editor writes the HTML (N1) and the store derives the markdown;
  // a body that arrived as markdown alone is completed the other way.
  notes?.update(
    id,
    remote.html.trim() === "" ? { title: remote.title, markdown: remote.markdown } : { title: remote.title, html: remote.html },
    USER_NOTE_SOURCE,
  );
  await pushSharedNote(id);
}

/**
 * One `NoteRequest` answered against the library (docs/notes.md §4, §8). The
 * renderer is ours, but the union is still checked: a request whose shape is
 * wrong is a bug to say out loud rather than a store call made with
 * undefined.
 */
async function handleNoteRequest(value: unknown): Promise<NoteResponse> {
  const request = noteRequest(value);
  const store = requireNotes();
  switch (request.type) {
    case "list":
      return { type: "list", notes: store.list() };
    case "search":
      return { type: "list", notes: store.search(request.query, request.limit) };
    case "get":
      return { type: "maybeNote", note: store.get(request.id) };
    case "create":
      return { type: "note", note: store.create(request.input ?? {}, USER_NOTE_SOURCE) };
    case "update":
      return { type: "note", note: store.update(request.id, request.patch, USER_NOTE_SOURCE) };
    case "delete":
      store.remove(request.id);
      return { type: "deleted" };
    case "putBlob":
      return { type: "blobId", id: store.putBlob(new Uint8Array(Buffer.from(request.data, "base64")), request.mediaType).id };
    case "getBlob":
      return { type: "blob", blob: store.getBlob(request.id) };
    case "exportHtml":
      return { type: "html", html: noteHtml(request.id) };
    case "sharing": {
      const client = sharingClient();
      if (client === null) return { type: "sharing", hosting: null };
      const row = await client.notePublishing(request.id);
      return { type: "sharing", hosting: row === null ? null : noteHosting(row) };
    }
    case "setVisibility": {
      const client = sharingClient();
      if (client === null) return { type: "sharing", hosting: null };
      const note = store.get(request.id);
      if (note === null) throw new Error(`no note ${request.id}`);
      const row = await client.setNoteVisibility(request.id, {
        revision: note.revision,
        visibility: request.visibility,
        // Publishing sends the body as it stands now; revoking sends nothing,
        // and control clears the copy it held.
        ...(request.visibility === "public" ? { html: noteHtml(request.id) } : {}),
      });
      return { type: "sharing", hosting: noteHosting(row) };
    }
    case "shares": {
      const client = shareClient();
      if (client === null) return { type: "shares", shares: null, found: true };
      return { type: "shares", shares: rememberNoteShares(request.id, await client.noteShares(request.id)), found: true };
    }
    case "share": {
      const client = shareClient();
      if (client === null) return { type: "shares", shares: null, found: true };
      const { share, shares } = await client.shareNote(request.id, { email: request.email, role: request.role });
      rememberNoteShares(request.id, shares);
      // A share has nothing to read until this Mac has pushed the body once,
      // so the first one carries it up rather than waiting for a keystroke.
      if (share !== null) await pushSharedNote(request.id);
      return { type: "shares", shares, found: share !== null };
    }
    case "unshare": {
      const client = shareClient();
      if (client === null) return { type: "shares", shares: null, found: true };
      return {
        type: "shares",
        shares: rememberNoteShares(request.id, await client.unshareNote(request.id, request.shareId)),
        found: true,
      };
    }
  }
}

/** The renderer's `NoteRequest`, or a thrown error naming what was wrong with it. */
function noteRequest(value: unknown): NoteRequest {
  const raw = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const type = raw["type"];
  const id = (): string => {
    const candidate = raw["id"];
    if (typeof candidate !== "string" || !isNoteId(candidate)) throw new Error("a note request needs a note id");
    return candidate;
  };
  const patch = (): NotePatch =>
    typeof raw["patch"] === "object" && raw["patch"] !== null ? (raw["patch"] as NotePatch) : {};
  switch (type) {
    case "list":
      return { type: "list" };
    case "search":
      return {
        type: "search",
        query: typeof raw["query"] === "string" ? raw["query"] : "",
        ...(typeof raw["limit"] === "number" && Number.isFinite(raw["limit"]) ? { limit: Math.floor(raw["limit"]) } : {}),
      };
    case "get":
    case "delete":
    case "exportHtml":
    case "sharing":
    case "shares":
      return { type, id: id() };
    case "share": {
      const email = raw["email"];
      if (typeof email !== "string" || email.trim() === "") throw new Error("a share needs an email address");
      return { type: "share", id: id(), email: email.trim(), role: raw["role"] === "editor" ? "editor" : "viewer" };
    }
    case "unshare": {
      const shareId = raw["shareId"];
      if (typeof shareId !== "string" || shareId === "") throw new Error("a share to end needs its id");
      return { type: "unshare", id: id(), shareId };
    }
    case "create":
      return { type: "create", input: typeof raw["input"] === "object" && raw["input"] !== null ? (raw["input"] as NoteInput) : {} };
    case "update":
      // The store sanitizes every field; what is checked here is that there
      // is an id and something shaped like a patch to apply to it.
      return { type: "update", id: id(), patch: patch() };
    case "putBlob": {
      const mediaType = raw["mediaType"];
      if (typeof mediaType !== "string" || !(NOTE_BLOB_MEDIA_TYPES as readonly string[]).includes(mediaType)) {
        throw new Error("that is not an image a note can hold");
      }
      if (typeof raw["data"] !== "string" || raw["data"] === "") throw new Error("an image needs bytes");
      return { type: "putBlob", mediaType: mediaType as NoteBlobMediaType, data: raw["data"] };
    }
    case "getBlob": {
      const blobId = raw["id"];
      if (typeof blobId !== "string" || !isNoteBlobId(blobId)) throw new Error("that is not a note image id");
      return { type: "getBlob", id: blobId };
    }
    case "setVisibility":
      return { type: "setVisibility", id: id(), visibility: raw["visibility"] === "public" ? "public" : "private" };
    default:
      throw new Error(`unknown note request ${String(type)}`);
  }
}

/**
 * The bookmark card: told to the shell and the card's own view, and the
 * view placed over the active pane's corner — or taken down. Re-run on
 * every layout change so the card follows its pane.
 */
function publishBookmarkToast(toast: BookmarkToast | null): void {
  if (shellWindow !== null && !shellWindow.isDestroyed())
    shellWindow.webContents.send(IPC.bookmarkToastChanged, toast);
  bookmarkLayer?.send(IPC.bookmarkToastChanged, toast);
  syncBookmarkLayer();
}

function syncBookmarkLayer(): void {
  const layer = bookmarkLayer;
  if (layer === null) return;
  const toast = bookmarkService?.toast() ?? null;
  const pane = browser?.activePaneBounds() ?? null;
  if (pane === null || toast === null) {
    layer.setShown(false);
    return;
  }
  const width = Math.min(BOOKMARK_TOAST_WIDTH, Math.max(280, pane.width - 2 * BOOKMARK_TOAST_MARGIN));
  const height = Math.min(bookmarkToastHeight, Math.max(64, pane.height - 2 * BOOKMARK_TOAST_MARGIN));
  layer.setSlot({
    x: pane.x + pane.width - width - BOOKMARK_TOAST_MARGIN,
    y: pane.y + pane.height - height - BOOKMARK_TOAST_MARGIN,
    width,
    height,
  });
  // The card has nothing to say over the bookmarks page itself, and stays
  // under any full-window veil like the find bar does.
  layer.setVeiled(shellState.veiled || shellState.bookmarksOpen);
  layer.setShown(true);
  layer.raise();
}

/** Ask the shell to do something UI-side, if there is a shell to ask. */
/**
 * The controller's `nameTabGroup` hook (docs/tab-tidy.md §3.3). Null AT ONCE
 * when no model will be asked — grouping switched off, signed out, a spec
 * with no script — so the chrome offers the name field instead of waiting.
 */
function nameTabGroupHook(tabs: ReadonlyArray<{ title: string; url: string }>, existingTitles: readonly string[]): Promise<string | null> | null {
  if (!requireSettings().get().tabs.groupRelated) return null;
  const scripted = scriptedGroupNamer();
  if (scripted !== null) return scripted();
  if (process.env["PISTACHIO_E2E"] === "1" && process.env["PISTACHIO_AGENT_LIVE"] !== "1") return null;
  const model = configuredTidyModel();
  return model === null ? null : nameTabGroup(tabs, existingTitles, { model: model.model });
}

/**
 * Tidy for this window's tabs (docs/tab-tidy.md). Under Playwright the model
 * is a spec's script or nothing, the way bookmarks and the embedder stay
 * offline; otherwise it is the account's, and null — the clock alone — when
 * signed out or switched off.
 */
/**
 * Away spaces for this window's tabs (docs/primitives.md §2). A space sent — by the person, the agent or an extension —
 * and one the clock brought back are said in a notice the shell raises (it carries the way back, an action); like
 * Tidy's, a notice nobody is there to see is held until the window is next in front.
 */
/** How lately a key or the pointer must have been touched for somebody to be taken as there to read a notice. */
const SOMEONE_THERE_IDLE_S = 30;

/** What main reads of the Mac for extensions' signals — and for whether anybody is there (a spec's, under its seam). */
let signalSources: SignalSources | null = null;
function extensionSignals(): SignalSources {
  return (signalSources ??= e2eSignals() ?? macSignals());
}

/**
 * What waits to be said until somebody is there to read it (./held-notices.ts): a space an extension took from in
 * front while the Mac sat idle or locked (docs/primitives.md §3.6), one it closed overnight. The window in front, the
 * screen not locked, a key or the pointer touched in the last half minute. (Under Playwright with no signals seam the
 * window in front is all that is asked: the spec's own Mac may be locked.)
 */
const heldNotices = new HeldNotices({
  // (No window, or one whose shell is still loading, is in front of nobody: a notice sent then would be heard by nothing.)
  focused: () => shellWindow !== null && !shellWindow.isDestroyed() && shellWindow.isFocused() && !shellWindow.webContents.isLoadingMainFrame(),
  // (A window that closes first never says so; the next one takes the wait over — createWindow, `windowChanged`.)
  onceFocused: (listener) => {
    const window = shellWindow;
    if (window !== null && !window.isDestroyed()) window.once("focus", listener);
  },
  someoneThere: () => {
    if (process.env["PISTACHIO_E2E"] === "1" && e2eSignals() === null) return true;
    try {
      const sources = extensionSignals();
      return sources.locked?.() !== true && (sources.idleSeconds() ?? 0) < SOMEONE_THERE_IDLE_S;
    } catch {
      return true;
    }
  },
});

/** Say what the person themselves just did, where they are: the window in front is all that is waited for. */
function whenInFront(say: () => void): void {
  const window = shellWindow;
  if (window === null || window.isDestroyed() || window.isFocused()) say();
  else window.once("focus", say);
}

function startAwaySpaces(controller: BrowserController): void {
  if (awayStore === null) return;
  const service = new AwaySpaces({ store: awayStore, host: controller, profileExists: (spaceId) => spaces?.get(spaceId) !== null });
  service.onChange((change) => {
    // A return somebody asked for is said only when an extension asked: the person sees their own, and the agent's answer says its.
    const broughtBy = change.event === "returned" && change.by?.kind === "extension" ? change.by.name : undefined;
    if (change.event === "returned" && change.cause !== "clock" && broughtBy === undefined) return;
    const say = (): void => sendShellCommand({ type: "spaceAway", event: change.event, space: change.space, ...(broughtBy === undefined || broughtBy === "" ? {} : { broughtBy }) });
    // The person's own Send away is said to them where they are. Anyone else's, and the clock's, once somebody is
    // there — one notice a space (its latest coming or going takes the place of an earlier one still waiting), and
    // only if it is still so by then: away still, or here still.
    const id = change.space.id;
    if (change.event === "sent" && change.space.by.kind === "person") whenInFront(say);
    else heldNotices.hold(`away:${id}`, say, () => (change.event === "sent" ? service.get(id) !== null : controller.hasTabGroup(id)));
  });
  awaySpaces = service;
  // (Then the triggers: a handler acts on away spaces, so the clock is looked at once they are up.)
  void service.start().then(() => extensions?.tickTriggers());
}

/**
 * Closing a space into the archive, for this window's tabs (docs/primitives.md §2.6): one verb for the space's menu
 * the agent's `space_close` and an extension's `pistachio.spaces.close`. The person's own close is said by the shell,
 * which asked for it; one the agent or an extension made is said from here — who, and Undo — held, like the others,
 * until the window is next in front.
 */
function startSpaceClosing(controller: BrowserController): void {
  if (tabArchive === null) return;
  const service = new SpaceClosing({ host: controller, archive: tabArchive, profileExists: (spaceId) => spaces?.get(spaceId) !== null });
  service.onChange((closed) => {
    // The person's own close is said by the shell, which asked for it. Anyone else's — an extension, by its name on
    // the sheet; the agent, as Pistachio — is said from here.
    if (closed.by.kind === "person") return;
    const by = closed.by.kind === "extension" ? closed.by.name : "Pistachio";
    // (Said once somebody is there, and only while the archive still holds it: restored meanwhile, there is nothing to undo.)
    const entryId = closed.entryId;
    heldNotices.hold(`closed:${closed.groupId}`, () => sendShellCommand({ type: "spaceClosed", title: closed.title, tabCount: closed.tabCount, entryId, by }), () => entryId === null || service.filed(entryId));
  });
  spaceClosing = service;
}

/**
 * Making a space, for this window's tabs (docs/primitives.md §2.7): an extension's `pistachio.spaces.create`, at a
 * time main's clock keeps. One made behind what is in front is said from here — who made it, and Show — held, like
 * the others, until somebody is there to read it, and only while the space still stands.
 */
function startSpaceMaking(controller: BrowserController): void {
  const service = new SpaceMaking({ host: controller });
  service.onChange((made) => {
    // (Brought in front as it was made — the person ran the extension — it needs no saying: they are looking at it.)
    if (made.by.kind === "person" || made.shown) return;
    const by = made.by.kind === "extension" ? made.by.name : "Pistachio";
    heldNotices.hold(`made:${made.groupId}`, () => sendShellCommand({ type: "spaceMade", groupId: made.groupId, title: made.title, tabCount: made.tabIds.length, by }), () => controller.hasTabGroup(made.groupId));
  });
  spaceMaking = service;
}

/**
 * `pistachio.ai.complete` (docs/primitives.md §3.8): the account's fast model — Tidy's — asked one question. Under
 * Playwright it is a spec's script or nobody, as Tidy's judge is; null whenever no model can be asked.
 */
function extensionComplete(request: { prompt: string; system: string | null; maxTokens: number }, limits: { timeoutMs: number; signal: AbortSignal }): Promise<string | null> {
  const scripted = scriptedComplete();
  if (scripted !== null) return scripted(request);
  if (process.env["PISTACHIO_E2E"] === "1" && process.env["PISTACHIO_AGENT_LIVE"] !== "1") return Promise.resolve(null);
  const model = configuredTidyModel();
  // (Within the time the handler that asked has left, and stopped if whoever asked goes: ./extensions/complete.)
  return model === null ? Promise.resolve(null) : completeWith(model.model, request, limits);
}

/** Tell the window's views the settings again (createWindow's tellSettings); null while no window is up. */
let sendSettings: ((settings: DesktopSettings) => void) | null = null;

/**
 * The settings as a view is told them: the person's own, with the accent an extension's theme sets for the space in
 * front laid over the appearance (docs/primitives.md §4; AppearanceSettings.accentOverride). Never stored: what the
 * person set is untouched, and comes back the moment the theme is gone.
 */
function shownSettings(settings: DesktopSettings): DesktopSettings {
  const accent = extensions?.hostAccent() ?? null;
  return accent === null ? settings : { ...settings, appearance: { ...settings.appearance, accentOverride: accent } };
}

/**
 * A spec's clock for extensions' triggers (docs/primitives.md §3): under PISTACHIO_E2E, the file
 * PISTACHIO_E2E_TRIGGER_CLOCK names holds the instant the triggers are read against, in ms — a spec writes it to
 * make it Sunday morning — and the clock is looked at every quarter second. Null anywhere else: the Mac's clock.
 */
function e2eTriggerClock(): { triggerClock: { now(): number; tickMs: number } } | null {
  const file = process.env["PISTACHIO_E2E"] === "1" ? process.env["PISTACHIO_E2E_TRIGGER_CLOCK"] : undefined;
  if (file === undefined || file === "") return null;
  return {
    triggerClock: {
      now: () => {
        try {
          const at = Number(readFileSync(file, "utf8").trim());
          return Number.isFinite(at) && at > 0 ? at : Date.now();
        } catch {
          return Date.now();
        }
      },
      tickMs: 250,
    },
  };
}

/**
 * What main can see for extensions' signals (docs/primitives.md §3.6): the power monitor, the network, the screens,
 * and a Profile's connected Google Calendar — asked for only the Profiles an extension is on in. An extension is
 * told only whether what it declared holds.
 */
function macSignals(): SignalSources {
  return {
    battery: () => powerMonitor.isOnBatteryPower(),
    online: () => net.isOnline(),
    displays: () => screen.getAllDisplays().length,
    idleSeconds: () => powerMonitor.getSystemIdleTime(),
    // (The idle state says "locked" whatever threshold is asked; anything else is a screen that is not.)
    locked: () => {
      const state = powerMonitor.getSystemIdleState(1);
      return state === "unknown" ? null : state === "locked";
    },
    calendar: async (profileId, from, to): Promise<CalendarAnswer> => {
      const service = integrationService;
      if (service === null) return calendarAnswer({ status: "not_connected", events: [] });
      return calendarAnswer(await service.calendarAgenda(profileId, new Date(from).toISOString(), new Date(to).toISOString()).catch(() => null));
    },
  };
}

/**
 * The modifier keys as the OS has them now, for the desk's grab key and snap key (main/os-keys.ts): what the keyboard
 * last said of them is only believed while the OS agrees. Under PISTACHIO_E2E a spec's keys are Playwright's — sent to
 * a page, never pressed — so the OS would say none is ever down: it is not asked there. A spec that is about the two
 * disagreeing names a file (PISTACHIO_E2E_MODIFIERS) holding what the OS is to be taken to say, `{"shift": false, …}`;
 * until the file is there, nothing is known (null), and the key events stand.
 */
const deskModifiersNow: (() => ModifierKeys | null) | null = (() => {
  if (process.env["PISTACHIO_E2E"] !== "1") return osModifierKeys();
  const file = process.env["PISTACHIO_E2E_MODIFIERS"];
  if (file === undefined || file === "") return null;
  return () => {
    try {
      return modifierKeysFrom(JSON.parse(readFileSync(file, "utf8")));
    } catch {
      return null;
    }
  };
})();

/**
 * A spec's signals (docs/primitives.md §3.6): under PISTACHIO_E2E, the file PISTACHIO_E2E_SIGNALS names holds what
 * main reads — `{ battery, online, displays, idleSeconds, locked, calendar }`, `calendar` the events (`{ title, start, end }`
 * in ms; every Profile's the same) or left out for a calendar that is not connected — read afresh at every look.
 * Null anywhere else.
 */
function e2eSignals(): SignalSources | null {
  const file = process.env["PISTACHIO_E2E"] === "1" ? process.env["PISTACHIO_E2E_SIGNALS"] : undefined;
  if (file === undefined || file === "") return null;
  const read = (): Record<string, unknown> => {
    try {
      const value: unknown = JSON.parse(readFileSync(file, "utf8"));
      return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };
  const flag = (key: string): boolean | null => (typeof read()[key] === "boolean" ? (read()[key] as boolean) : null);
  const count = (key: string): number | null => (typeof read()[key] === "number" ? (read()[key] as number) : null);
  return {
    battery: () => flag("battery"),
    online: () => flag("online"),
    displays: () => count("displays"),
    idleSeconds: () => count("idleSeconds"),
    locked: () => flag("locked"),
    calendar: (): Promise<CalendarAnswer> => {
      const events = read()["calendar"];
      if (!Array.isArray(events)) return Promise.resolve(calendarAnswer({ status: "not_connected", events: [] }));
      return Promise.resolve({ status: "ok", events: events.flatMap((event: { title?: unknown; start?: unknown; end?: unknown }) => (typeof event.title === "string" && typeof event.start === "number" && typeof event.end === "number" ? [{ title: event.title, start: event.start, end: event.end }] : [])) });
    },
    calendarRefreshMs: 250,
  };
}

function startTabTidy(controller: BrowserController): void {
  const archive = tabArchive;
  if (archive === null) return;
  const scripted = scriptedTidyJudge();
  const offline = process.env["PISTACHIO_E2E"] === "1" && process.env["PISTACHIO_AGENT_LIVE"] !== "1";
  tabTidy = new TabTidy({
    host: controller,
    archive,
    settings: () => requireSettings().get().tabs,
    spaceIds: () => spaces?.all().map((space) => space.id) ?? [],
    activeSpaceId: () => controller.activeSpaceId(),
    favoriteHome: (spaceId, anchorId) => {
      if (isPresetAnchorId(anchorId)) {
        const preset = requireSettings().get().organization.presetLinks.find((link) => presetAnchorId(link.url) === anchorId);
        return preset === undefined ? null : { url: preset.url, title: preset.title };
      }
      const favorite = sidebar === null ? null : favoriteOf(sidebar.get(spaceId), anchorId);
      return favorite === null ? null : { url: favorite.url, title: favorite.title };
    },
    judge: async (input) => {
      if (scripted !== null) return scripted(input);
      const model = offline ? null : configuredTidyModel();
      return model === null ? null : judgeTidy(input, { model: model.model });
    },
    // Most runs happen while nobody is looking — tabs go idle overnight — and
    // a notice that came and went unseen explains nothing. It is held until
    // the window is next in front (docs/tab-tidy.md §3.1).
    announce: (summary) => {
      const say = (): void => sendShellCommand({ type: "tidyFinished", summary });
      const window = shellWindow;
      if (window === null || window.isDestroyed() || window.isFocused()) say();
      else window.once("focus", say);
    },
  });
  tabTidy.start();
}

function sendShellCommand(command: ShellCommand): void {
  if (shellWindow === null || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send(IPC.shellCommand, command);
}

/**
 * A scheduled brief is ready. In front of the person it is a note in the
 * window; behind other apps it is a system notification whose click opens
 * the brief; with notifications off it waits for the window to come forward.
 */
function announceBrief(record: ReportRecord): void {
  const window = shellWindow !== null && !shellWindow.isDestroyed() ? shellWindow : null;
  const inApp = () => sendShellCommand({ type: "briefReady", title: record.title });
  if (window?.isFocused() === true) {
    inApp();
    return;
  }
  const wanted = requireSettings().get().general.morningBriefNotify;
  if (!wanted || process.env["PISTACHIO_E2E"] === "1" || !Notification.isSupported()) {
    window?.once("focus", inApp);
    return;
  }
  const headline = ((record.spec.state ?? {}) as { text?: { headline?: unknown } }).text?.headline;
  const notice = new Notification({ title: `${record.title} is ready`, body: typeof headline === "string" ? headline : "Your day, on one page.", silent: true });
  briefNotifications.add(notice);
  notice.on("close", () => briefNotifications.delete(notice));
  // The system can refuse — notifications turned off for Pistachio, or an
  // unsigned development build. The news then waits in the window instead.
  notice.on("failed", (_event, error) => {
    briefNotifications.delete(notice);
    console.error("[brief] the notification was refused:", error);
    window?.once("focus", inApp);
  });
  notice.on("click", () => {
    briefNotifications.delete(notice);
    const target = shellWindow;
    if (target === null || target.isDestroyed()) {
      // No window: the new one opens on the home page, whose teaser carries the brief.
      void createWindow();
      return;
    }
    target.show();
    target.focus();
    sendShellCommand({ type: "openBrief" });
  });
  notice.show();
}

/** What the renderer sees before sign-in, in an E2E run, or when the keychain is unavailable. */
function accountState(): AccountState {
  return (
    auth?.state() ?? {
      state: "unenrolled",
      // An account is owed even where its services could not start: the sign-in screen says why it cannot be given.
      required: featureEnabled || e2eAccountRequired,
      email: null,
      userId: null,
      deviceId: null,
      deviceName: "",
      controlUrl: "",
      encryptionAvailable: e2eAccountRequired,
      cloudDevicePin: null,
      cloudDeviceChanged: null,
      revoked: false,
      hubUrl: null,
      cloudBrowserUrl: null,
      error: featureEnabled && deviceStore === null ? "Account features could not start on this Mac." : null,
    }
  );
}

/**
 * Whether the sign-in screen stands first (the shell's `accountGated`, lib/account.ts): an account is required and
 * this Mac is not signed in to one — nobody signed in, an account made but this Mac not enrolled, or a revoked device.
 */
function signInOwed(): boolean {
  const state = accountState();
  return state.required && (state.revoked || state.state !== "enrolled");
}

function egressStatus(): EgressStatus {
  return (
    egress?.status() ?? {
      enabled: false,
      gateway: null,
      health: "unknown",
      credentialExpiresAt: null,
      quicDisabledAtStartup,
      spaces: requireSpaces()
        .all()
        .map((space) => ({
          spaceId: space.id,
          policy: space.egressPolicy,
          failClosed: false,
          temporaryDirectOverride: false,
          restartRequired: false,
        })),
    }
  );
}

/**
 * `cloud:status` is composed: the account half (what this Mac knows from
 * AuthService and SpaceStore) under the live-view half the cloud service
 * installs on `featureHandlers.cloud` (main/feature-handlers.ts).
 */
function cloudStatus(): CloudStatus {
  const state = auth?.state() ?? null;
  return {
    available: auth?.enrolled() === true && auth.cloudBrowserUrl() !== null,
    cloudBrowserUrl: auth?.cloudBrowserUrl() ?? null,
    device: state?.cloudDevicePin ?? null,
    spaces: requireSpaces()
      .all()
      .map((space) => ({ spaceId: space.id, enabled: space.cloudEnabled })),
    ...featureHandlers.cloud.status(),
  };
}

function sendToShell(channel: string, payload: unknown): void {
  if (shellWindow !== null && !shellWindow.isDestroyed())
    shellWindow.webContents.send(channel, payload);
}

/** Main's questions to the desk the shell draws, answered on IPC.deskReply (docs/desk-agent.md §3). */
const deskBridge = new DeskBridge((id, request) => {
  if (shellWindow === null || shellWindow.isDestroyed()) return false;
  shellWindow.webContents.send(IPC.deskRequest, id, request);
  return true;
});

function requireGroupContexts(): GroupContextStore {
  if (groupContexts === null) throw new Error("group context store is not ready");
  return groupContexts;
}

/**
 * One of the Stack's commands. The files arrive as base64 from the drop; a person's additions say so. Something the
 * person puts in a Home tab's Context — added, or brought in from another's — makes it a space of its own (BrowserController.ownSpace; docs/double-sidebar.md
 * §1, "Breaking away"): a Home tab is a page and nothing else.
 */
async function handleGroupContextCommand(command: GroupContextCommand): Promise<GroupContextResult> {
  const store = requireGroupContexts();
  switch (command.type) {
    case "addFiles": {
      const files = command.files.map((file) => ({ name: file.name, mediaType: file.mediaType, bytes: Buffer.from(file.data, "base64") }));
      const result = store.addFiles(command.groupId, command.title, files, "person");
      if (result.kept.length > 0) requireBrowser().ownSpace(command.groupId);
      return { rejected: result.rejected, added: result.kept.map((item) => ({ id: item.id, name: item.name })) };
    }
    case "addText":
      store.addText(
        command.groupId,
        command.title,
        {
          kind: command.kind,
          text: command.text,
          ...(command.url === undefined ? {} : { url: command.url }),
          ...(command.sourceTitle === undefined ? {} : { title: command.sourceTitle }),
        },
        "person",
      );
      requireBrowser().ownSpace(command.groupId);
      return { rejected: [] };
    case "remove":
      store.remove(command.groupId, command.itemId);
      return { rejected: [] };
    case "open": {
      const path = store.openablePath(command.groupId, command.itemId);
      if (path === null) throw new Error("that file is not on this Mac");
      const failure = await shell.openPath(path);
      if (failure !== "") throw new Error(failure);
      return { rejected: [] };
    }
    case "adopt":
      if (store.adopt(command.groupId, command.title, command.fromGroupId) > 0) requireBrowser().ownSpace(command.groupId);
      return { rejected: [] };
  }
}

function publishAccount(state: AccountState): void {
  sendToShell(IPC.accountChanged, state);
  // The pin and the enabled Spaces ride on the cloud status too.
  publishCloudStatus();
}

function publishDevices(devices: DeviceInfo[]): void {
  sendToShell(IPC.devicesUpdated, devices);
  // `devices:updated` re-reads the verifier registry (§10.2). The registry
  // reads control directly, so this never loops back here.
  syncService?.refreshRegistry();
}

function publishEgressStatus(status: EgressStatus): void {
  sendToShell(IPC.egressChanged, status);
}

/** For the sync service (main/sync): its status on `sync:changed`. */
function publishSyncStatus(status: SyncStatus): void {
  sendToShell(IPC.syncChanged, status);
}

/** For the workspace sync service: its status on `workspaceSync:changed`. */
function publishWorkspaceSyncStatus(status: WorkspaceSyncStatus): void {
  sendToShell(IPC.workspaceSyncChanged, status);
}

/** For the cloud service: the composed status on `cloud:changed`. */
function publishCloudStatus(): void {
  if (spaces === null) return;
  sendToShell(IPC.cloudChanged, cloudStatus());
}

/** For the live-view client: one screencast frame on `cloud:frame`. */
function publishCloudFrame(frame: CloudFrame): void {
  sendToShell(IPC.cloudFrame, frame);
}

/**
 * The publishers the sync, workspace-sync, and cloud services take when they
 * are constructed here in `initializeAccountServices` (main/feature-handlers.ts).
 */
export const featurePublishers = {
  publishSyncStatus,
  publishWorkspaceSyncStatus,
  publishCloudStatus,
  publishCloudFrame,
};

/** This Mac's name as the account's device list shows it. */
function computerName(): string {
  const name = hostname().replace(/\.local$/i, "").trim();
  return name === "" ? "This Mac" : name;
}

/**
 * Sign-out (§10.1): every Space's cookies, storage, and cached credentials
 * go, so the account's sessions do not linger on a Mac that no longer holds
 * the account; the Spaces and their tabs stay, and reload signed out.
 */
async function clearSpaceSessions(): Promise<void> {
  browser?.clearPageResume();
  forgetLearnedOrigins();
  for (const space of requireSpaces().all()) {
    const target = session.fromPartition(spacePartition(space.id));
    try {
      await target.clearStorageData();
      await target.clearCache();
      await target.clearAuthCache();
    } catch (error) {
      console.error(`[account] could not clear the session of Space ${space.id}`, error);
    }
    browser?.reloadSpace(space.id);
  }
}

/**
 * The account, egress, and feature seam, built once the stores exist and
 * before the window (the `login` listener must be installed before any page
 * can be challenged). Nothing here runs under PISTACHIO_E2E.
 */
async function initializeAccountServices(): Promise<void> {
  const userData = app.getPath("userData");
  try {
    deviceStore = await DeviceStore.load(userData, { deviceName: computerName() });
  } catch (error) {
    console.error("[account] the device store could not be opened; account features are off", error);
    return;
  }
  const store = deviceStore;
  const refreshPublicArtifact = async (client: ControlClient, id: string): Promise<void> => {
    const record = artifacts?.syncGet(id) ?? null;
    if (record === null) return;
    const hosted = await client.artifactPublishing(id);
    // Private HTML is never sent to control. A public row is the owner's
    // explicit instruction to keep its plaintext share snapshot current.
    if (hosted?.visibility !== "public") return;
    await client.putArtifactRevision(id, {
      revision: record.revision,
      html: record.html,
    });
  };
  const refreshPublicArtifacts = (client: ControlClient): void => {
    for (const record of artifacts?.syncAll() ?? []) {
      void refreshPublicArtifact(client, record.id).catch((error: unknown) => {
        console.error(`[artifacts] could not refresh public artifact ${record.id}`, error);
      });
    }
  };
  /**
   * The same bargain a published artifact strikes (docs/notes.md §8): read
   * the hosting row first — metadata only — and upload a freshly rendered
   * document ONLY while the owner still has this note public. A private note
   * never leaves this Mac in plaintext.
   */
  const refreshPublicNote = async (client: ControlClient, id: string): Promise<void> => {
    const note = notes?.get(id) ?? null;
    if (note === null) return;
    const hosted = await client.notePublishing(id);
    if (hosted?.visibility !== "public") return;
    await client.putNoteRevision(id, { revision: note.revision, html: noteHtml(id) });
  };
  /**
   * A deleted note must not go on being readable. Whatever control still
   * holds for it — the public page, the plaintext the people named on it
   * read — comes down the moment this Mac sees the note go, whoever deleted
   * it: the person, the agent, or another device through sync. Nothing is
   * retired on mere absence, though: a Mac that has just enrolled holds no
   * notes until the workspace hydrates, and that is not a deletion.
   */
  const retireNoteSharing = async (client: ControlClient, id: string): Promise<void> => {
    const hosted = await client.notePublishing(id);
    if (hosted !== null && hosted.visibility === "public") {
      await client.setNoteVisibility(id, { revision: hosted.revision, visibility: "private" });
    }
    for (const share of await client.noteShares(id)) await client.unshareNote(id, share.id);
    noteSharing.delete(id);
  };
  const refreshPublicNotes = (client: ControlClient): void => {
    for (const record of notes?.syncAll("note") ?? []) {
      void refreshPublicNote(client, record.id).catch((error: unknown) => {
        console.error(`[notes] could not refresh public note ${record.id}`, error);
      });
    }
  };
  /**
   * Which notes anyone is named on, and what they hold now (docs/notes.md
   * §9). One request answers the first half for every note at once — a
   * person with five hundred notes and two shares asks about two — and each
   * of those is then read back in case an editor has written into it.
   */
  const refreshSharedNotes = async (client: ControlClient): Promise<void> => {
    const shares = await client.myNoteShares();
    const shared = new Set(shares.map((share) => share.noteId));
    for (const [id, state] of noteSharing) {
      if (!shared.has(id) && state.shared) noteSharing.set(id, { shared: false, mirror: null });
    }
    for (const id of shared) {
      const held = noteSharing.get(id);
      noteSharing.set(id, { shared: true, mirror: held?.mirror ?? null });
    }
    for (const id of shared) {
      await pullSharedNote(id).catch((error: unknown) => {
        console.error(`[notes] could not read the shared copy of ${id}`, error);
      });
    }
  };
  const pollSharedNotes = (): void => {
    if (!auth?.enrolled()) return;
    void refreshSharedNotes(auth.controlClient()).catch((error: unknown) => {
      console.error("[notes] could not read what is shared", error);
    });
  };
  const egressService = new EgressService({
    spaces: requireSpaces(),
    control: () => (auth?.enrolled() === true ? auth.controlClient() : null),
    quicDisabledAtStartup,
    egressUrlPin: process.env["PISTACHIO_EGRESS_URL"],
    publish: publishEgressStatus,
  });
  egress = egressService;
  const authService = new AuthService({
    store,
    spaces: requireSpaces(),
    controlUrl: resolveControlUrl(process.env, app.isPackaged),
    hubUrlPin: process.env["PISTACHIO_HUB_URL"] ?? null,
    // An account is required (docs/onboarding.md, "The account"), so nobody is given an anonymous one. A development
    // run can still ask for it (`PISTACHIO_ANONYMOUS=1`, never in a packaged app): the models then work signed out and
    // no sign-in is owed, which is what the specs that host a live share run on.
    anonymousAccounts: !app.isPackaged && process.env["PISTACHIO_ANONYMOUS"] === "1",
    publish: publishAccount,
    publishDevices,
    onEnrolled: () => {
      egressService.start();
      featureHandlers.lifecycle.onEnrolled();
      // A completed install may enroll later, or predate account-backed
      // onboarding. Reconcile on enrollment and startup so its next web
      // sign-in resumes browsing instead of repeating the walkthrough.
      if (requireSettings().get().onboarding.completed) {
        void authService.controlClient().completeOnboarding().catch((error: unknown) => {
          console.error("[account] could not sync onboarding completion", error);
        });
      }
      refreshPublicArtifacts(authService.controlClient());
      refreshPublicNotes(authService.controlClient());
      void refreshSharedNotes(authService.controlClient()).catch((error: unknown) => {
        console.error("[notes] could not read what is shared", error);
      });
      publishCloudStatus();
      // (Another account's calendar, or the first: what extensions' signals read of the last is not this one's.)
      extensions?.calendarChanged();
    },
    onSignedOut: async (reason) => {
      // What extensions' calendar signals read was that account's: dropped at once, not at the next paced read
      // (docs/primitives.md §3.6).
      extensions?.calendarChanged();
      // A live share ended as the account left (beforeAccountChange); a Mac control stopped honouring could tell control
      // nothing, so its share stops here and control's sweep ends it (docs/live-share.md §5, §6.1).
      void liveShare?.accountChanging();
      egressService.stop();
      // Await the drain: an apply already inside Electron's cookie API must
      // settle before the partition is wiped, or it recreates what we cleared.
      await featureHandlers.lifecycle.onSignedOut(reason);
      if (reason === "sign-out") await clearSpaceSessions();
      publishCloudStatus();
    },
    onTokenChanged: () => featureHandlers.lifecycle.onTokenChanged(),
    // The share is the account's: it ends while the account's token still speaks for it (docs/live-share.md §6.1).
    beforeAccountChange: () => liveShare?.accountChanging() ?? Promise.resolve(),
  });
  auth = authService;
  // Every model call the agent, memory, and read-aloud make goes to control
  // under this Mac's device token; there is no key on the device to set.
  // That is the signed-in account's — or, in a development run that asked
  // for one, an anonymous account's (docs/anonymous-accounts.md).
  setAiSession({
    controlUrl: authService.controlClient().url,
    enrolled: () => authService.modelsAvailable(),
    getToken: () => authService.getModelToken(),
  });
  artifacts?.onRecordChange((id) => {
    if (!authService.enrolled()) return;
    void refreshPublicArtifact(authService.controlClient(), id).catch((error: unknown) => {
      console.error(`[artifacts] could not refresh public artifact ${id}`, error);
    });
  });
  // An artifact is rewritten when the agent rebuilds it — rarely. A note is
  // saved every 600 ms the person is typing (docs/notes.md §5), so the same
  // hook here would ask control about a published note twice a second. One
  // timer per note id collapses a burst of keystrokes into one upload.
  const notePublishTimers = new Map<string, NodeJS.Timeout>();
  notes?.onRecordChange((kind, id) => {
    if (kind !== "note" || !authService.enrolled()) return;
    const held = notePublishTimers.get(id);
    if (held !== undefined) clearTimeout(held);
    notePublishTimers.set(
      id,
      setTimeout(() => {
        notePublishTimers.delete(id);
        if (!authService.enrolled()) return;
        void refreshPublicNote(authService.controlClient(), id).catch((error: unknown) => {
          console.error(`[notes] could not refresh public note ${id}`, error);
        });
        // The same edit, to the same debounce, for the people named on this
        // note (docs/notes.md §9). A note nobody shares sends nothing.
        void pushSharedNote(id).catch((error: unknown) => {
          console.error(`[notes] could not send the shared copy of ${id}`, error);
        });
      }, NOTE_PUBLISH_DEBOUNCE_MS).unref(),
    );
  });
  // Deletions, from whichever side: the snapshot is the one place every
  // way a note can go — the library, the agent's tool, a tombstone from
  // another device — shows up the same, as an id that was there and is not.
  let knownNoteIds = new Set((notes?.list() ?? []).map((summary) => summary.id));
  notes?.onChange((snapshot) => {
    const current = new Set(snapshot.notes.map((summary) => summary.id));
    for (const id of knownNoteIds) {
      if (current.has(id)) continue;
      const held = notePublishTimers.get(id);
      if (held !== undefined) {
        clearTimeout(held);
        notePublishTimers.delete(id);
      }
      if (!authService.enrolled()) continue;
      void retireNoteSharing(authService.controlClient(), id).catch((error: unknown) => {
        console.error(`[notes] could not take down what was shared of deleted note ${id}`, error);
      });
    }
    knownNoteIds = current;
  });
  // An editor writing on the web has nowhere to push but control, so this
  // Mac is the one that goes and looks: on a timer, and the moment the
  // person comes back to the window, which is when they would notice.
  setInterval(pollSharedNotes, SHARED_NOTE_POLL_MS).unref();
  app.on("browser-window-focus", pollSharedNotes);
  // A fork made after enrollment needs a root secret and a control row
  // before its cookies can sync; a Space that arrived from another device
  // already has both.
  requireSpaces().onChange((change) => {
    if (!change.remote && change.kind === "created") void authService.ensureSpaceSecrets();
    if (change.kind === "created" || change.kind === "removed" || change.kind === "updated") publishCloudStatus();
    // (A Profile gone — on another device — leaves its away spaces to the Profile in front: AwaySpaces.list. Said now.)
    if (change.kind === "removed") browser?.refreshSpaces();
  });
  // The gateway's proxy challenge, and nothing else, is answered with the
  // egress credential (§10.3). Installed before createWindow.
  app.on("login", (event, _contents, details, authInfo, callback) =>
    egressService.handleLogin(event, details, authInfo, callback),
  );
  const controlWhenEnrolled = (): ControlClient | null =>
    authService.enrolled() ? authService.controlClient() : null;
  const sync = new SyncService({
    device: store,
    spaces: requireSpaces(),
    // What the person keeps travels with the account, not with this Mac.
    records: new WorkspaceRecords({
      bookmark: requireBookmarks(),
      reminder: requireReminders(),
      memory: requireMemory(),
      artifact: {
        all: () => artifacts?.syncAll() ?? [],
        get: (id) => artifacts?.syncGet(id) ?? null,
        applyRemote: (value) => artifacts?.applyRemote(value) ?? null,
        removeRemote: (id) => artifacts?.removeRemote(id) ?? false,
        onRecordChange: (listener) => artifacts?.onRecordChange(listener) ?? (() => undefined),
      },
      // A note is one register; each picture it references is another, so a
      // keystroke re-seals kilobytes of text (docs/notes.md N2, N3).
      note: {
        all: () => notes?.syncAll("note") ?? [],
        get: (id) => notes?.syncGet("note", id) ?? null,
        applyRemote: (value) => notes?.applyRemote("note", value) ?? null,
        removeRemote: (id) => notes?.removeRemote("note", id) ?? false,
        onRecordChange: (listener) =>
          notes?.onRecordChange((kind, id) => {
            if (kind === "note") listener(id);
          }) ?? (() => undefined),
      },
      // A group's context is one register and each file in it another, as
      // with notes; a file too large to sync stays where it was dropped.
      groupContext: {
        all: () => groupContexts?.syncAll("groupContext") ?? [],
        get: (id) => groupContexts?.get(id) ?? null,
        applyRemote: (value) => groupContexts?.applyRemote("groupContext", value) ?? null,
        removeRemote: (id) => groupContexts?.removeRemote("groupContext", id) ?? false,
        onRecordChange: (listener) =>
          groupContexts?.onRecordChange((kind, id) => {
            if (kind === "groupContext") listener(id);
          }) ?? (() => undefined),
      },
      groupBlob: {
        all: () => groupContexts?.syncAll("groupBlob") ?? [],
        get: (id) => groupContexts?.getBlob(id) ?? null,
        applyRemote: (value) => groupContexts?.applyRemote("groupBlob", value) ?? null,
        removeRemote: (id) => groupContexts?.removeRemote("groupBlob", id) ?? false,
        onRecordChange: (listener) =>
          groupContexts?.onRecordChange((kind, id) => {
            if (kind === "groupBlob") listener(id);
          }) ?? (() => undefined),
      },
      noteBlob: {
        all: () => notes?.syncAll("noteBlob") ?? [],
        get: (id) => notes?.syncGet("noteBlob", id) ?? null,
        applyRemote: (value) => notes?.applyRemote("noteBlob", value) ?? null,
        removeRemote: (id) => notes?.removeRemote("noteBlob", id) ?? false,
        onRecordChange: (listener) =>
          notes?.onRecordChange((kind, id) => {
            if (kind === "noteBlob") listener(id);
          }) ?? (() => undefined),
      },
    }),
    browser: () => browser,
    restorePoint: () => requireTabSessions().restorePoint(),
    onSessionPersisted: (listener) => requireTabSessions().onChange(() => listener()),
    control: controlWhenEnrolled,
    enrolled: () => authService.enrolled(),
    getToken: () => authService.getToken(),
    hubUrl: () => authService.hubUrl(),
    hubUrlPinned: (process.env["PISTACHIO_HUB_URL"] ?? "").trim() !== "",
    packaged: app.isPackaged,
    listDevices: () => authService.controlClient().listDevices(),
    userDataDir: userData,
    publishStatus: publishSyncStatus,
    publishWorkspaceStatus: publishWorkspaceSyncStatus,
  });
  syncService = sync;
  const cloud = new CloudRunService({
    control: controlWhenEnrolled,
    spaces: requireSpaces(),
    spaceSecret: (spaceId) => store.spaceSecret(spaceId),
    threads: requireThreads(),
    runs: () => runs,
    activeTab: () => browser?.activeTab() ?? null,
    onChange: publishRun,
  });
  cloudRuns = cloud;
  const live = new LiveViewClient({
    // Control names the worker holding the run and mints the credential for
    // it; this Mac's own device token never rides in the socket's URL (§8.5).
    ticket: async (runId) => (await controlWhenEnrolled()?.runLiveTicket(runId)) ?? null,
    // The runner makes every viewer prove it holds the run's Space key before
    // it sends a pixel; this Mac answers with the key it already syncs under.
    proveSpaceKey: (spaceId, runId, nonce) => cloud.proveSpaceKey(spaceId, runId, nonce),
    publishFrame: publishCloudFrame,
    onStatusChanged: publishCloudStatus,
  });
  installFeatureHandlers({
    sync: {
      status: () => sync.status(),
      originInfo: (spaceId, host) => sync.originInfo(spaceId, host),
      setOriginOverride: (spaceId, host, override) => sync.setOriginOverride(spaceId, host, override),
      rollbackOrigin: async (spaceId, host) => {
        await sync.rollbackOrigin(spaceId, host);
      },
      retry: () => sync.retry(),
    },
    workspaceSync: {
      status: () => sync.workspaceStatus(),
      run: (action) => sync.runWorkspaceSync(action),
    },
    cloud: {
      status: () => live.status(),
      startRun: (request) => cloud.startRun(request),
      liveOpen: (runId) => live.open(runId),
      liveClose: () => live.close(),
      liveInput: (input) => live.input(input),
    },
    channels: createChannelsFeature({ control: controlWhenEnrolled }),
    lifecycle: {
      onEnrolled: () => {
        sync.start();
        cloud.start();
      },
      onSignedOut: async (reason) => {
        void live.close();
        cloud.stop();
        await sync.stop(reason ?? "sign-out");
      },
      onTokenChanged: () => sync.refreshAuth(),
      onSessionCreated: (target, spaceId, partition, kind) => sync.onSessionCreated(target, spaceId, partition, kind),
      beginBulkCookieWrite: (spaceId) => sync.beginBulkCookieWrite(spaceId),
      endBulkCookieWrite: (spaceId) => sync.endBulkCookieWrite(spaceId),
      flush: () => sync.flush(),
    },
  });
  authService.start();
}

function requireUpdates(): UpdateService {
  if (updates === null) throw new Error("updates are not ready");
  return updates;
}

function requireWhatsNew(): WhatsNewService {
  if (whatsNew === null) throw new Error("what's new is not ready");
  return whatsNew;
}

function requireSettings(): SettingsStore {
  if (settings === null) throw new Error("settings are not ready");
  return settings;
}

function requireSpaces(): SpaceStore {
  if (spaces === null) throw new Error("Space store is not ready");
  return spaces;
}

function requireTabSessions(): TabSessionStore {
  if (tabSessions === null) throw new Error("tab session store is not ready");
  return tabSessions;
}

function requireThreads(): ThreadStore {
  if (threads === null) throw new Error("thread store is not ready");
  return threads;
}

function requireSidebar(): SidebarStore {
  if (sidebar === null) throw new Error("sidebar store is not ready");
  return sidebar;
}

function requireSidebarController(): SidebarController {
  if (sidebarController === null)
    throw new Error("sidebar controller is not ready");
  return sidebarController;
}

// Publishing is coalesced: a tab event, a sidebar write, and an agent step
// that land in the same synchronous run produce one flush, and the tab side
// and the run side of the snapshot travel on separate channels (@pistachio/shell-contracts/ipc
// ShellTabsSnapshot / ShellRunSnapshot). A title tick therefore no longer
// re-serializes the whole conversation, and a tool step no longer re-sends
// every tab.
/**
 * The hot paths read settings without copying them (SettingsStore.peek), and the spec's scripted find model is read
 * from the environment once, not on every find-state publish (perfFlag "lean-settings-reads"; off, a deep clone of
 * the whole settings file and an environment parse per read, as before).
 */
const leanSettingsReads = perfFlag("lean-settings-reads", true);
/** A nub frame the same as the one before it is not applied again (off: every frame re-applied, as before). */
const skipRepeatNubFrames = perfFlag("skip-repeat-nub-frames", true);
/** Whether a spec scripts the find model (PISTACHIO_FIND_SCRIPT under PISTACHIO_E2E): read once; only then is it parsed per read. */
const findScripted = process.env["PISTACHIO_E2E"] === "1" && (process.env["PISTACHIO_FIND_SCRIPT"]?.trim() ?? "") !== "";
let lastTabsProbeText = "";
let tabsPublishPending = false;
let runPublishPending = false;
let publishScheduled = false;
/** Whether the run last sent to the shell was visible (scoped into the active Space). */
let lastRunVisible: boolean | null = null;

/** The tab side changed: tabs, spaces, split groups, the shelf. */
function publish(): void {
  tabsPublishPending = true;
  schedulePublish();
}

/** The run side changed: the conversation, its status, the thread list. */
function publishRun(): void {
  runPublishPending = true;
  schedulePublish();
}

function schedulePublish(): void {
  if (publishScheduled) return;
  publishScheduled = true;
  // A microtask, not setImmediate: every publish a mutation handler causes
  // is queued before that handler's promise settles, so the flush — and the
  // snapshot it sends — always precedes the handler's IPC reply. Renderers
  // that await a mutation and then read the store (a drag positioning the
  // rest of a split after `reorderTab`) see the new order, as they did when
  // publishing was synchronous. Publishes within one synchronous burst
  // still coalesce into a single flush.
  queueMicrotask(flushPublish);
}

function flushPublish(): void {
  probeSection("publish.flush", flushPublishNow);
}

function flushPublishNow(): void {
  publishScheduled = false;
  if (shellWindow === null || browser === null || shellWindow.isDestroyed()) {
    tabsPublishPending = false;
    runPublishPending = false;
    return;
  }
  const shelf = requireSidebar();
  const controller = browser;
  if (tabsPublishPending) {
    // An anchored tab's title and favicon are the entry's too, so a pin whose
    // page is closed keeps showing what it last was.
    // (The spaces trued up first, if page events left that owed: the session and the snapshot read them.)
    controller.settleTabGroups();
    probeSection("publish.persistSession", () => controller.persistSessionSoon());
    probeSection("publish.syncAnchors", () => {
      for (const tab of controller.allTabs()) {
        if (tab.anchorId !== null && !tab.loading)
          shelf.syncAnchor(tab.spaceId, tab.anchorId, tab.title, tab.faviconUrl);
      }
    });
  }
  const tabsChanged = tabsPublishPending;
  const runChanged = runPublishPending;
  // A terminal no tab names any more (its tab closed, or gone elsewhere) has its shell closed (docs/terminal.md §3).
  if (tabsChanged) probeSection("publish.terminals", () => terminals?.retain(controller.allTabs().flatMap((tab) => terminalUrlId(tab.url) ?? [])));
  // A live share ends with its space or its Profile, and follows its tabs (docs/live-share.md §6.1).
  if (tabsChanged) probeSection("publish.liveShare", () => liveShare?.refresh());
  // Extensions hear of their tabs once per tick, coalesced (docs/extensions.md §5 `tabs.onUpdated`).
  if (tabsChanged) probeSection("publish.extensions", () => extensions?.tabsChanged());
  tabsPublishPending = false;
  runPublishPending = false;
  if (!tabsChanged && !runChanged) return;
  // The live run, not a clone: IPC serializes at send time, and the scoping
  // below only reads it.
  const { run, threads, ...tabs } = probeSection("publish.snapshot", () => controller.snapshot(
    runs?.peek() ?? null,
    shelf.get(controller.activeSpaceId()),
    runChanged ? (runs?.threads() ?? []) : [],
    // (The conversation of the space in front, as the hub has it: shown there whatever tab it started on.)
    (runs?.frontGroup() ?? null) !== null,
  ));
  if (tabsChanged && probeEnabled()) {
    // (Probe only: how many tab snapshots repeat the one before them word for word.)
    const text = JSON.stringify(tabs);
    probeCount(text === lastTabsProbeText ? "publish.tabs.same" : "publish.tabs.changed");
    lastTabsProbeText = text;
  }
  if (tabsChanged) shellWindow.webContents.send(IPC.snapshotChanged, tabs);
  // A Space switch can scope the same run in or out of view: that is a run
  // publish too, even though nothing in the run changed.
  const runVisible = run !== null;
  if (runChanged || runVisible !== lastRunVisible) {
    lastRunVisible = runVisible;
    shellWindow.webContents.send(IPC.runChanged, {
      run,
      threads: runChanged ? threads : (runs?.threads() ?? []),
      // What goes on in the spaces nobody is looking at (docs/desk-agent.md §3, "Conversations stay in their space"),
      // and which space this conversation is the one of.
      spaceAgents: runs?.spaceAgents() ?? {},
      runSpace: runs?.frontGroup() ?? null,
    });
  }
  // The very tab the shell puts the highlight ring around: the ring is
  // chrome, the glow inside the pane is injected into the page, and one
  // predicate means neither can outlast the other. A finished turn is
  // `completed` before its answer is published, so this publish carries the
  // answer and takes the light off the page together. A cloud run names no
  // tab here: its light is on its live view, not on these panes.
  probeSection("publish.agentGlow", () => controller.setAgentGlow(agentDrivenTabId(run)));
}

function publishGlance(glance: GlanceState | null): void {
  if (shellWindow === null || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send(IPC.glanceChanged, glance);
}

/** Media is shell-only and intentionally separate from the high-fanout snapshot. */
function publishMedia(media: BrowserMediaInfo[]): void {
  if (shellWindow === null || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send(IPC.mediaChanged, media);
}

function publishReadAloud(jobs: ReadAloudStatus[]): void {
  if (shellWindow === null || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send(IPC.readAloudChanged, jobs);
}

function publishBrowserControls(snapshot: BrowserControlsSnapshot): void {
  if (shellWindow === null || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send(IPC.browserControlsChanged, snapshot);
}

function publishDownloads(downloads: BrowserDownload[]): void {
  if (shellWindow === null || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send(IPC.downloadsChanged, downloads);
}

/** The find bar's view at the top-right of the page in use (its box only). */
function placeFindLayer(layer: ChromeOverlayView, state: FindState): void {
  const pane = browser?.activePaneBounds() ?? null;
  // A description is longer than a word: smart mode gets a wider bar.
  const width =
    pane === null
      ? 0
      : Math.min(state.mode === "smart" ? FIND_BAR.smartWidth : FIND_BAR.width, Math.max(260, pane.width - 2 * FIND_BAR.inset));
  // Smart mode has a second line: what is happening, then the match's key sentence.
  const height = state.mode === "smart" ? FIND_BAR.height + FIND_BAR.detailHeight : FIND_BAR.height;
  // The view is the card plus transparent room for its shadow.
  layer.setSlot(
    pane === null
      ? null
      : {
          x: pane.x + pane.width - width - FIND_BAR.inset - FIND_BAR_ROOM.side,
          y: pane.y + FIND_BAR.inset - FIND_BAR_ROOM.top,
          width: width + 2 * FIND_BAR_ROOM.side,
          height: height + FIND_BAR_ROOM.top + FIND_BAR_ROOM.bottom,
        },
  );
}

/** The find state, told to the shell and the find bar's view — which, open, is placed, raised and (unless `focus` is false) given the keyboard. */
function publishFind(state: FindState, focus = true): void {
  if (shellWindow === null || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send(IPC.findChanged, state);
  const layer = findLayer;
  if (layer === null) return;
  placeFindLayer(layer, state);
  layer.setVeiled(shellState.veiled);
  layer.setShown(state.open);
  if (state.open) {
    layer.raise();
    layer.send(IPC.findChanged, state);
    if (!focus) return;
    layer.focus();
    const focusRetry = setTimeout(() => {
      if (browser?.findState().open !== true || findLayer !== layer) return;
      layer.focus();
      layer.send(IPC.findChanged, state);
    }, 60);
    focusRetry.unref();
  }
}

function requireBrowser(): BrowserController {
  if (browser === null) throw new Error("browser is not ready");
  return browser;
}

function requireRuns(): RunHub {
  if (runs === null) throw new Error("run controller is not ready");
  return runs;
}

function desktopAdapter(
  window: BrowserWindow,
  store: SettingsStore,
): NotificationAdapter {
  return {
    id: "desktop",
    async deliver(message) {
      const settings = store.get();
      const prefs = settings.approvals;
      if (prefs.flashDock && !window.isDestroyed()) {
        window.flashFrame(true);
        const timer = setTimeout(() => {
          if (!window.isDestroyed()) window.flashFrame(false);
        }, 1_800);
        timer.unref();
      }
      const wanted =
        message.kind === "reminder"
          ? settings.reminders.desktopNotifications
          : prefs.desktopNotifications;
      if (!wanted) return;
      if (process.env["PISTACHIO_E2E"] === "1" || !Notification.isSupported())
        return;
      const notice = new Notification({
        title: message.title,
        body: message.body,
        silent: message.kind !== "reminder",
      });
      notice.on("click", () => {
        if (window.isDestroyed()) return;
        window.show();
        window.focus();
        // What it is about is a conversation, which may be another space's (or a reminder's task, no space's): the
        // click goes to it — its space comes to the front, or it opens in the one the person is in — and the chat
        // comes out there (RunHub.reveal; the shell's `openConsole`).
        void (runs?.reveal(message.runId) ?? Promise.resolve(false))
          .catch(() => false)
          .then((shown) => {
            if (shown || message.kind === "reminder") sendShellCommand({ type: "openConsole" });
          });
      });
      notice.show();
    },
  };
}

/**
 * What a reminder does to the outside world once the scheduler has
 * recorded it: a desktop notification under the reminder's own title,
 * and the console brought forward if the person asked for that. The
 * console card itself follows from the store's snapshot.
 */
function reminderExecutor(store: SettingsStore): ReminderExecutor {
  return {
    async runAgent(request) {
      // No window (macOS, every window closed): the task waits for one.
      if (runs === null) return { status: "busy" };
      return runs.startScheduled(request);
    },
    async notify(occurrence: ReminderOccurrence) {
      const prefs = store.get().reminders;
      if (prefs.openConsoleOnFire) sendShellCommand({ type: "openConsole" });
      const router = notifications;
      if (router === null) return;
      const body = (occurrence.output ?? occurrence.error ?? "")
        .replace(/\s+/g, " ")
        .trim();
      const short = body.length > 200 ? `${body.slice(0, 197)}…` : body;
      const title =
        occurrence.status === "completed"
          ? `Done: ${occurrence.title}`
          : occurrence.status === "failed"
            ? `Couldn’t run: ${occurrence.title}`
            : occurrence.status === "missed"
              ? `Missed: ${occurrence.title}`
              : occurrence.title;
      await router.deliver({
        id: `reminder:${occurrence.id}:${occurrence.status}`,
        userId: "local-user",
        runId: occurrence.runId ?? occurrence.reminderId,
        kind: "reminder",
        title,
        body: short === "" ? "Open Pistachio to see it" : short,
        actionUrl: REMINDERS_URL,
        capabilityCeiling: [],
      });
    },
  };
}

/** The router the window's run controller and the reminder executor share. */
let notifications: NotificationRouter | null = null;

async function createWindow(): Promise<void> {
  const store = requireSettings();
  const initialSettings = store.get();
  // Before the window: its first frame is already on the glass of the chosen scheme.
  applyColorScheme(initialSettings);
  const initialGlass = desktopGlassEnabled(initialSettings);
  const windowIcon =
    process.platform === "darwin" ? null : desktopIconPath(initialSettings.appearance.desktopIcon);
  const window = new BrowserWindow({
    width: 1450,
    height: 920,
    minWidth: 980,
    minHeight: 680,
    show: false,
    title: app.isPackaged ? "Pistachio" : "Pistachio (dev)",
    // macOS takes the app icon from the dock (set at startup), not the window.
    ...(windowIcon !== null ? { icon: windowIcon } : {}),
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 15 },
    backgroundColor: windowBackground(initialSettings),
    // Transparency is a construction-time window property. Keep it available
    // on macOS and paint an opaque shell when glass is disabled, so switching
    // the setting never has to destroy and recreate the browser window.
    transparent: process.platform === "darwin",
    // CSS backdrop-filter cannot sample pixels outside Chromium. AppKit's
    // behind-window material is what actually blurs the macOS desktop; install
    // it at construction so the first visible frame is already glass.
    ...(initialGlass
      ? {
          vibrancy: DESKTOP_GLASS_MATERIAL,
          visualEffectState: "followWindow" as const,
        }
      : {}),
    webPreferences: {
      preload: join(currentDir, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      // This app-owned bridge needs the full preload runtime. Untrusted tab
      // contents remain isolated in sandboxed WebContentsViews with a tiny,
      // separate gesture-only preload.
      sandbox: false,
      // The shell bundle is large and identical across launches: keep its
      // compiled code in V8's cache without waiting for it to run hot.
      v8CacheOptions: "bypassHeatCheck",
    },
  });
  shellWindow = window;
  applyShellPerfCss(window.webContents);
  const preload = join(currentDir, "../preload/index.cjs");
  const tabPreload = join(currentDir, "../preload/tab.cjs");
  const rendererUrl = process.env["ELECTRON_RENDERER_URL"];
  const rendererFile = join(currentDir, "../renderer/index.html");
  const dragView = new ChromeOverlayView(window, {
    id: "drag",
    preload,
    placed: checkNotchCover,
    recovered: overlaysRecovered,
  });
  // The other views' pages are opened in the drag layer's, so all of them live in its renderer rather than one each
  // (perfFlag "overlay-shared-process", ./chrome-view.ts): adopted once it has loaded — or given a renderer of their own,
  // not opened there in time — each is put where it belongs in the stack if it is already to be shown.
  const sharedHost = perfFlag("overlay-shared-process", true) ? { host: dragView, adopted: () => restackChromeViews() } : {};
  const findView = new ChromeOverlayView(window, {
    id: "find",
    preload,
    placed: checkNotchCover,
    recovered: overlaysRecovered,
    ...sharedHost,
  });
  const bookmarkView = new ChromeOverlayView(window, {
    id: "bookmark",
    preload,
    placed: checkNotchCover,
    recovered: overlaysRecovered,
    ...sharedHost,
  });
  const noticeView = new ChromeOverlayView(window, {
    id: "notice",
    preload,
    placed: checkNotchCover,
    recovered: overlaysRecovered,
    ...sharedHost,
  });
  const notchView = new ChromeOverlayView(window, {
    id: "notch",
    preload,
    placed: checkNotchCover,
    recovered: overlaysRecovered,
    ...sharedHost,
  });
  notchLayer = notchView;
  // A page of its own, and that page loaded anew, has drawn nothing yet: the view comes off the screen until it has.
  notchDrawn = false;
  notchView.withContents((contents) => {
    const undrawn = (): void => {
      if (!notchDrawn || notchLayer !== notchView) return;
      notchDrawn = false;
      applyDeskNotch();
    };
    undrawn();
    contents.on("did-navigate", undrawn);
    contents.on("render-process-gone", undrawn);
  });
  const notchButtonsView = new ChromeOverlayView(window, {
    id: "notch-buttons",
    preload,
    placed: checkNotchCover,
    recovered: overlaysRecovered,
    ...sharedHost,
  });
  notchButtonsLayer = notchButtonsView;
  const notchFanView = new ChromeOverlayView(window, {
    id: "notch-fan",
    preload,
    placed: checkNotchCover,
    recovered: overlaysRecovered,
    ...sharedHost,
  });
  notchFanLayer = notchFanView;
  notchFanBox = null;
  deskGlass = new DeskGlass(window, {
    // The nub painted offscreen, as the notch view paints it, for the glass over that view.
    picture: (scale) => {
      // (A window of its own, never shown, which the page paints at the size of: a BaseWindow, so none of the code that
      // takes the browser's windows — BrowserWindow.getAllWindows, newest first — ever takes it for the browser's.)
      const host = new BaseWindow({ show: false, frame: false, transparent: true, focusable: false, skipTaskbar: true, width: 1, height: 1 });
      host.excludedFromShownWindowsMenu = true;
      const view = new WebContentsView({
        webPreferences: {
          offscreen: { deviceScaleFactor: scale },
          preload,
          contextIsolation: true,
          nodeIntegration: false,
          // Same trusted, app-owned CommonJS preload as the chrome views (chrome-view.ts).
          sandbox: false,
          backgroundThrottling: false,
          ...chromeViewCachePreferences(),
        },
      });
      view.setBackgroundColor("#00000000");
      view.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      view.webContents.on("will-navigate", (event) => event.preventDefault());
      host.contentView.addChildView(view);
      void loadChromePage(view.webContents, "notch-picture", rendererUrl, rendererFile);
      return {
        webContents: view.webContents,
        getContentSize: () => host.getContentSize(),
        setContentSize: (width, height) => {
          host.setContentSize(width, height);
          view.setBounds({ x: 0, y: 0, width, height });
        },
        isDestroyed: () => host.isDestroyed(),
        destroy: () => {
          if (!view.webContents.isDestroyed()) view.webContents.close();
          if (!host.isDestroyed()) host.destroy();
        },
      };
    },
    display: () => screen.getDisplayMatching(window.getBounds()),
  });
  // Moved to another display, or the display changed (its refresh rate, its scale): the picture follows it.
  window.on("moved", syncDeskGlass);
  screen.on("display-metrics-changed", syncDeskGlass);
  screen.on("display-removed", syncDeskGlass);
  const shelfView = new ChromeOverlayView(window, {
    id: "shelf",
    preload,
    placed: checkNotchCover,
    recovered: overlaysRecovered,
    ...sharedHost,
  });
  shelfLayer = shelfView;
  const pipView = new ChromeOverlayView(window, {
    id: "pip",
    preload,
    placed: checkNotchCover,
    recovered: overlaysRecovered,
    ...sharedHost,
  });
  pipLayer = pipView;
  pipView.withContents((contents) => contents.on("before-mouse-event", (_event, mouse) => deskPipPress.mouse(mouse)));
  const notices = new NoticeLayer(
    noticeView,
    window,
    () => {
      if (browser?.focusActivePage() === true) return;
      if (!window.isDestroyed()) window.webContents.focus();
    },
    // (A live share's outlines go under the cards: docs/live-share.md §6.3.)
    (box) => liveShare?.setNoticeCover(box === null ? null : { x: box.x, y: box.y, w: box.width, h: box.height }),
  );
  noticeLayer = notices;
  dragLayer = dragView;
  findLayer = findView;
  bookmarkLayer = bookmarkView;
  const relayInput = (contents: WebContents): void => {
    contents.on("before-input-event", (event, input) => {
      relayChromeInput(event, input, contents);
    });
    contents.on("input-event", (_event, input) => {
      if (input.type === "mouseDown" || input.type === "mouseWheel") disarmKeyHolds(input.type === "mouseDown");
    });
  };
  relayInput(window.webContents);
  // (A view whose page its host opens has its contents once that page is open: hooked then.)
  for (const view of [dragView, findView, bookmarkView, noticeView, notchView, notchButtonsView, notchFanView, shelfView, pipView]) view.withContents(relayInput);
  window.on("blur", () => {
    forgetKeyGestures();
    deskPipPress.cancel();
  });
  sidebarWatch = new SidebarWatch(window);
  paneToolbarWatch = new PaneToolbarWatch(window);
  syncSidebarEntryWatch();
  if (learnedOrigins === null && (perfFlag("preconnect-learned", false) || perfFlag("preconnect-learned-header", false))) learnedOrigins = persistedLearnedOrigins(learnedOriginsFile());
  // What is up of the chrome views, put back over the pages in their order: as each tab's view is added, and as a
  // view whose page its host opened comes in shown.
  function restackChromeViews(): void {
    // An extension's panel first: over the pages, under the find bar, the toasts and the desk's own views.
    extensions?.raisePanel();
    if (findView.shown) findView.raise();
    if (bookmarkView.shown) bookmarkView.raise();
    if (noticeView.shown) noticeView.raise();
    if (notchView.shown) notchView.raise();
    // (The pill's buttons just under the nub's view, the nub's menu over it, and the prompt over them all.)
    if (notchButtonsView.shown) notchButtonsView.raise(notchView);
    if (notchFanView.shown) notchFanView.raise();
    if (deskBarView?.shown === true) deskBarView.raise();
    if (shelfView.shown) shelfView.raise();
    if (pipView.shown) pipView.raise();
    // Last, so a drag in progress keeps the pointer over a tab view that
    // was created under it.
    dragView.raise();
  }
  // The chrome views' renderer died — one renderer for all nine, with overlay-shared-process — and their pages are back
  // (./chrome-view.ts brings them back, out of the window meanwhile): put back in their order, each is told what it shows
  // as it is told after its first load (its page also asks, as it mounts), and the keyboard goes back to the one that had
  // it if it is still up — else to the page, as a notice gives it back — unless something else has taken it since.
  function overlaysRecovered(views: readonly ChromeOverlayView[], keyboard: ChromeOverlayView | null): void {
    if (window.isDestroyed()) return;
    if (views.includes(findView) && browser !== null) publishFind(browser.findState(), false);
    if (views.includes(bookmarkView)) syncBookmarkLayer();
    if (views.includes(noticeView)) notices.loaded();
    if (views.includes(notchView) || views.includes(notchButtonsView) || views.includes(notchFanView)) applyDeskNotch();
    if (views.includes(shelfView)) applyDeskShelf();
    if (views.includes(pipView)) applyDeskPip();
    // (Last: whatever the replays raised, the views that are up end in their order, the drag layer on top.)
    restackChromeViews();
    if (keyboard === null) return;
    if (keyboard.shown) keyboard.focus();
    else if (browser?.focusActivePage() !== true) window.webContents.focus();
  }
  browser = new BrowserController(
    window,
    publish,
    restackChromeViews,
    tabPreload,
    publishGlance,
    publishMedia,
    new BrowserPolicyStore(app.getPath("userData")),
    publishBrowserControls,
    publishFind,
    touchIdConfigured,
    requireSpaces(),
    requireTabSessions(),
    // (Read many times a second — every layout, keystroke and find-state publish reads a value or two.)
    leanSettingsReads ? () => store.peek() as DesktopSettings : () => store.get(),
    relayChromeInput,
    readAloud,
    publishReadAloud,
    (spaceId, anchorId) =>
      isPresetAnchorId(anchorId) ||
      (sidebar !== null && favoriteOf(sidebar.get(spaceId), anchorId) !== null),
    reader,
    // Reader view bookmarks the ARTICLE's address, not the reader page's.
    async (url, title) => {
      await requireBookmarkService().create({ url, title }, { kind: "user", runId: null });
    },
    {
      onArchiveTab: (id, contents) => watchtower?.attach(id, contents),
      ...(learnedOrigins === null ? {} : { learnedOrigins }),
      archiveResponse: (url, spaceId) => watchtower?.respond(url, spaceId) ?? null,
      ...(shields === null ? {} : { shields }),
      // A group made by hand is named by the fast model from its tabs — under the same switch as
      // Tidy's grouping, since it sends the same thing: titles, and addresses without queries.
      nameTabGroup: nameTabGroupHook,
      // A spec that scripts the answer (PISTACHIO_FIND_SCRIPT) gets its script;
      // everything else gets the account's model, or none (docs/smart-find.md §9).
      findModel: () => (leanSettingsReads && !findScripted ? null : scriptedFindModelFromEnv(process.env)) ?? configuredIntentModel()?.model ?? null,
      prepareSpaceSession: async (target, spaceId, kind, partition) => {
        if (egress !== null) await egress.applyProxy(target, spaceId, partition);
        // A Profile's Chrome extensions load before its page does, when it has any on (docs/extensions.md §4).
        if (kind === "human") await extensions?.profileSession(target, spaceId, partition);
      },
      proxyCredentialFor: (spaceId) => egress?.proxyCredentialFor(spaceId) ?? null,
      onProxyCredentialRejected: () => void egress?.refreshCredential(),
      onSessionCreated: (target, spaceId, partition, kind) =>
        featureHandlers.lifecycle.onSessionCreated(target, spaceId, partition, kind),
      beginBulkCookieWrite: (spaceId) => featureHandlers.lifecycle.beginBulkCookieWrite(spaceId),
      endBulkCookieWrite: (spaceId) => featureHandlers.lifecycle.endBulkCookieWrite(spaceId),
      onDeskGrab: (grab) => {
        // The grab key held through a press is not a tap of it, nor a switcher hold
        // (the page never sees this press, so its pointer never disarms the hold).
        doubleShift.reset();
        disarmKeyHolds();
        if (shellWindow !== null && !shellWindow.isDestroyed()) shellWindow.webContents.send(IPC.deskGrab, grab);
      },
      // The rest of a grabbed press rides the drag layer's channel: the shell
      // runs the move with the same code either way (lib/pane-drag.ts).
      onDeskSample: (sample) => {
        if (shellWindow !== null && !shellWindow.isDestroyed()) shellWindow.webContents.send(IPC.dragSample, sample);
      },
      onDeskShift: (held) => {
        if (shellWindow !== null && !shellWindow.isDestroyed()) shellWindow.webContents.send(IPC.deskShift, held);
      },
      ...(deskModifiersNow === null ? {} : { deskModifiersNow }),
      onDeskPageInput: (input) => {
        if (shellWindow !== null && !shellWindow.isDestroyed()) shellWindow.webContents.send(IPC.deskPageInput, input);
      },
      onDeskHover: (hover) => {
        if (shellWindow !== null && !shellWindow.isDestroyed()) shellWindow.webContents.send(IPC.deskHover, hover);
      },
      onPageHealth: (event) => void pageHealthLog.record(event),
      onTabSwitcherThumbnail: (thumbnail) => {
        if (shellWindow === null || shellWindow.isDestroyed()) return;
        shellWindow.webContents.send(IPC.tabSwitcherThumbnail, thumbnail);
      },
      onPointerInput: () => disarmKeyHolds(),
      // What makes a space (tab group) the person's, beyond their own hand (docs/spaces.md §2): a Stack with
      // something in it (an entry may stand empty, never deleted), and a conversation bound to it whose thread is
      // still there (a binding outlives a thread the store pruned). Read from memory, on every reconcile.
      groupHolds: (groupId) => spaceHolds({ contexts: groupContexts, conversations: deskConversations, threads })(groupId),
      awaySpaces: (spaceId) => awaySpaces?.list(spaceId) ?? [],
      // A space going into another (a merge on the rail, a page's space brought whole into one) takes what it holds with
      // its tabs: its Stack's items, and its conversation when the other has none (docs/spaces.md §1, "Merging spaces").
      // The other given a conversation may be the space in front, which stays in front: the session hears it, and opens it.
      moveGroupHoldings: (fromGroupId, intoGroupId, title) => {
        if (moveSpaceHoldings({ contexts: groupContexts, conversations: deskConversations, threads }, fromGroupId, intoGroupId, title))
          runs?.groupConversationChanged(intoGroupId);
      },
      // The space in front shows its own conversation (RunHub.followGroup); the one left goes on in its own space.
      onCurrentGroupChange: (_spaceId, groupId) => {
        runs?.followGroup(groupId);
        // (After the step that changed it: a share ending here closes a window mid-activation otherwise.)
        queueMicrotask(() => liveShare?.refresh());
      },
      // A shared window's page woken or back from a crash: the live share captures it again.
      onPageReplaced: (tabId) => liveShare?.pageReplaced(tabId),
      // Pistachio extensions' pages are tabs (docs/extensions.md §4), and their declared items are in the page's menu.
      // Chrome extensions hear the person's tabs (made, put in use) and add to a page's menu.
      ...(extensions === null ? {} : { extensionPages: extensions.pageHooks, extensionMenu: extensions.menuHooks, chromeTabs: extensions.chromeTabs }),
      // What is away is not a restore point's to bring in again (applyDurableSession; ./spaces withoutAway).
      awayHeld: () => {
        const held = awayStore?.all() ?? [];
        return { groupIds: new Set(held.map((space) => space.id)), tabIds: new Set(held.flatMap((space) => space.held.tabs.map((tab) => tab.id))) };
      },
      // A page's space whose page let go of its entry is titled after the entry.
      entryTitle: (spaceId, anchorId) => {
        if (isPresetAnchorId(anchorId)) return requireSettings().get().organization.presetLinks.find((link) => presetAnchorId(link.url) === anchorId)?.title ?? null;
        const shelf = sidebar === null ? null : sidebar.get(spaceId);
        return shelf === null ? null : (favoriteOf(shelf, anchorId)?.title ?? pinOf(shelf, anchorId)?.title ?? null);
      },
      focusShell: () => {
        if (shellWindow === null || shellWindow.isDestroyed()) return;
        // A shown utility layer that is being typed into (the find bar, the
        // bookmark toast) keeps the keyboard: it is the shell's, drawn in a
        // view of its own.
        for (const layer of [findLayer, bookmarkLayer])
          if (layer !== null && layer.shown && layer.isFocused()) return;
        shellWindow.webContents.focus();
      },
      // The desk's prompt over the pages, typed in: the keyboard there is the shell's own (./desk-bar-view.ts).
      shellViewHoldsKeyboard: () => {
        const contents = deskBarView?.shown === true ? deskBarView.webContents : null;
        return contents !== null && !contents.isDestroyed() && contents.isFocused();
      },
    },
  );
  browser.onDownloadsChange = (downloads) => {
    publishDownloads(downloads);
    // (A download that has just finished is an event an extension may declare: docs/primitives.md §3.7.)
    extensions?.downloadsChanged(downloads);
  };
  extensions?.attachWindow({
    window,
    browser: extensionBrowserHost(
      browser,
      window,
      () => requireSpaces().all().map((space) => space.id),
      () => cursorPoint(window),
    ),
    notice: (message) => sendShellCommand({ type: "notice", message }),
    shell: sendShellCommand,
    relayKeys: relayExtensionPanelKeys,
    veiled: () => shellState.veiled,
    placed: checkNotchCover,
  });
  // The host at the shared desk as far as the window goes: up, the app not hidden, the Mac awake and unlocked; each change is
  // looked at again, and guests hear the host away (docs/live-share.md §6.1, §10).
  const livePresence = watchLivePresence({ window, power: powerMonitor, app }, () => liveShare?.refresh());
  liveShare = new LiveShareService({
    // Any device token hosts, an anonymous account's too (docs/live-share.md §5); under E2E there is none.
    control: async () => {
      if (auth === null) throw new LiveUnavailableError("Sign-in services are off.");
      if (!auth.modelsAvailable() && !(await auth.ensureAnonymous())) throw new LiveUnavailableError("Pistachio couldn't reach your account. Try again in a moment.");
      return liveControl(auth.controlClient());
    },
    browser: liveBrowser(browser, window, {
      contexts: () => groupContexts,
      shown: livePresence.shown,
      shortcuts: () => requireSettings().get().shortcuts,
      // (The shell's page is the window's own: the terminal is drawn there.)
      terminalInput: (input) => {
        if (window.isDestroyed() || window.webContents.isDestroyed()) return false;
        if (input.events.length > 0) window.webContents.send(IPC.liveTerminalInput, input);
        return true;
      },
    }),
    openHost: () => {
      // (Its own preload: the room's members alone, never the shell's API — preload/live-host.ts.)
      const host = new LiveHostWindow({ parent: window, preload: join(currentDir, "../preload/live-host.cjs"), rendererUrl, rendererFile, onGone: () => liveShare?.hostGone() });
      liveHost = host;
      return {
        send: (event) => host.send(event),
        setInteractive: (active) => host.setInteractive(active),
        setDrawing: (drawing) => host.setDrawing(drawing),
        close: () => {
          host.destroy();
          if (liveHost === host) liveHost = null;
        },
      };
    },
    writeClipboard: (text) => clipboard.writeText(text),
    publish: (state) => {
      if (!window.isDestroyed()) window.webContents.send(IPC.liveShareChanged, state);
    },
    publishRoster: (participants) => {
      if (!window.isDestroyed()) window.webContents.send(IPC.liveRosterChanged, participants);
    },
    openCard: () => sendShellCommand({ type: "openLiveCard" }),
    pointer: () => cursorPoint(window),
    hostName: macHostName,
    // (The Live card's settings as the host last set them, for the next share: this Mac's alone.)
    prefs: livePrefsFile(app.getPath("userData")),
  });
  // The drag layer covers the whole content box. Sizing it here — and on
  // every window resize — keeps it laid out BEFORE a gesture shows it: a
  // view resized while visible shows its last frame stretched until it
  // paints again (see ChromeOverlayView).
  const sizeDragLayer = (): void => {
    if (window.isDestroyed()) return;
    const { width, height } = window.getContentBounds();
    dragView.setSlot({ x: 0, y: 0, width, height });
  };
  sizeDragLayer();
  window.on("resize", sizeDragLayer);
  // (The switch: the nub's views follow the desk's corner as the window is resized, with the pages under them.)
  if (resizeMainGeometry)
    window.on("resize", () => {
      // (The find bar with the page in use, which BrowserController has placed by now: its box only.)
      if (findLayer !== null && browser !== null) placeFindLayer(findLayer, browser.findState());
      if (deskNotchShell?.for === undefined || deskNotch === null) return;
      const placed = followedNotch(deskNotchShell, window);
      if (placed === null || sameNotchPlace(placed, deskNotch)) return;
      deskNotch = placed;
      applyDeskNotch();
    });
  // Fullscreen keeps the traffic lights in the top-edge titlebar; leaving it
  // returns them to the compact sidebar's rule (applyWindowButtons).
  window.on("enter-full-screen", () => applyWindowButtons());
  window.on("leave-full-screen", () => applyWindowButtons(true));
  notifications = new NotificationRouter([desktopAdapter(window, store)]);
  runs = new RunHub({
    browser,
    notifications,
    onChange: publishRun,
    settings: () => store.get(),
    memory: requireMemory(),
    reminders: requireReminders(),
    artifacts,
    watchtower,
    bookmarks: { store: requireBookmarks(), service: requireBookmarkService() },
    threads,
    // Cloud runs are steered through control (§10.4); null under E2E.
    cloud: cloudRuns,
    spaceId: () => requireSpaces().activeId(),
    artifactWebUrl: artifactWebOrigin,
    // Read per run: a connection made in Settings applies to the next turn.
    integrations: { hostsFor: (spaceId) => integrationService?.hostsFor(spaceId) ?? Promise.resolve([]) },
    // The person's extensions' tools in a turn, and the author turn's draft folders (docs/extensions.md §6.2, §8).
    ...(extensions === null ? {} : { extensions: extensionsForRuns(extensions) }),
    // Pistachio itself: its settings, its own pages, its extensions listed and built (docs/agent-pistachio.md).
    pistachio: pistachioForRuns(),
    // The person's own AI plan, when the chat is on it (docs/ai-plans.md): asked as each turn begins.
    ownModel: () => aiPlans?.turn() ?? null,
    // The agent's space tools (docs/primitives.md §2): the rail's spaces, and the away service's two verbs — read as each
    // is called, since the service starts once the session is restored, after this controller is made.
    spaces: {
      list: (profileId) => (browser?.tabGroups(profileId) ?? []).map((group) => ({ id: group.id, title: group.title, tabCount: group.tabIds.length })),
      current: (profileId) => browser?.currentGroupId(profileId) ?? null,
      away: (profileId) => awaySpaces?.list(profileId) ?? [],
      send: (groupId, options) => awaySpaces?.send(groupId, options) ?? Promise.resolve({ ok: false, refusal: "failed", reason: "Spaces cannot be sent away here." }),
      bringBack: (id, options) => awaySpaces?.bringBack(id, options) ?? Promise.resolve({ ok: false, refusal: "failed", reason: "Spaces cannot be brought back here." }),
      // And the one that closes a space into the archive (./space-closing.ts), as the space's own menu does.
      close: (groupId, options) => spaceClosing?.close(groupId, options) ?? Promise.resolve({ ok: false as const, reason: "Spaces cannot be closed here." }),
    },
    // Under E2E, a spec may script the model (docs/desk-agent.md §4).
    ...(scriptedAgentModel() === null ? {} : { model: scriptedAgentModel()!, stream: scriptedAgentStreams() }),
    desk: {
      bridge: deskBridge,
      bindings: deskConversations ?? new DeskConversationStore(null),
      browser,
      context: requireGroupContexts(),
    },
    onRunEnded: () => {
      // The turn is over and its answer is out: take the light off the pages
      // here rather than leave it to the publish that follows. The glow is
      // injected INTO each page, so a run that ends without one reaching it
      // would strand a lit page with no agent behind it. (The light is the
      // conversation in front's: a turn that ended in another space leaves
      // the one still running here lit.)
      browser?.setAgentGlow(agentDrivenTabId(runs?.peek() ?? null));
      // A reminder's task ended: a queued one can run.
      void reminderScheduler?.tick();
    },
  });
  // The person's notes: read, searched and written by the agent's tools, and
  // the page in view when a note tab is in front (docs/notes.md §6).
  runs.setNoteStore(notes);
  // The conversation that was open when the app last quit comes back — then
  // the current space's, once launch settles one (onCurrentGroupChange).
  runs.restore();
  runs.followGroup(browser.currentGroupId());
  const offMemory = requireMemory().onChange((next) => {
    if (!window.isDestroyed()) window.webContents.send(IPC.memoryChanged, next);
  });
  const offReminders = requireReminders().onChange((next) => {
    if (!window.isDestroyed())
      window.webContents.send(IPC.remindersChanged, next);
  });
  // The card's view reads the same file the page does: a completed
  // extraction reaches both in one push.
  const offBookmarks = requireBookmarks().onChange((next) => {
    if (!window.isDestroyed())
      window.webContents.send(IPC.bookmarksChanged, next);
    bookmarkView.send(IPC.bookmarksChanged, next);
  });
  // Metadata only, so a keystroke in one note never serialises the library
  // (docs/notes.md §3); it is also how a note edited on another device
  // reaches an open editor.
  const offNotes = requireNotes().onChange((next) => {
    if (!window.isDestroyed()) window.webContents.send(IPC.notesChanged, next);
  });
  const offGroupContexts = requireGroupContexts().onChange((next) => {
    if (!window.isDestroyed()) window.webContents.send(IPC.groupContextsChanged, next);
    // A Stack filled keeps its space through its last tab; one emptied lets an empty space go (docs/spaces.md §2).
    browser?.refreshSpaces();
  });
  // Nothing the shell was asked before a reload will be answered. (Until
  // 2026-10-09 the agent's session also left the desk here, to come back as
  // the reloaded shell entered it again: it follows main's current space
  // now, which a reload does not change.)
  // The shell reloading, and only that: `did-start-loading` would also fire
  // for a frame inside the shell starting to load — a note's widget served
  // from `pistachio-app://note-frame/`, an embed — while the desk stays up.
  window.webContents.on("did-start-navigation", (details) => {
    if (!details.isMainFrame || details.isSameDocument) return;
    deskBridge.cancelAll("the desk reloaded");
    screenshots.reset();
    // Until the reloaded desk reports again, no shell-drawn window's picture is cut from what the page shows (docs/live-share.md §6.6).
    liveShare?.shellLoading();
  });
  sidebarController = new SidebarController({
    store: requireSidebar(),
    browser,
    settings: () => store.get(),
  });
  const offSidebar = requireSidebar().onChange(publish);
  let paneMaterialSignature = nativePaneMaterialSignature(store.get());
  let windowMaterialSignature = nativeWindowMaterialSignature(store.get());
  let shortcutsSignature = JSON.stringify(store.get().shortcuts);
  // The settings as the views are told them (shownSettings): the shell, and every chrome view — each runs the theme
  // (ThemeRuntime) and hears the appearance as it changes, or as an extension's theme changes the accent in force.
  const tellSettings = (next: DesktopSettings): void => {
    if (window.isDestroyed()) return;
    const shown = shownSettings(next);
    window.webContents.send(IPC.settingsChanged, shown);
    for (const view of [dragView, findView, bookmarkView, noticeView, notchView, notchButtonsView, notchFanView, shelfView, pipView])
      view.send(IPC.settingsChanged, shown);
    deskGlass?.picture?.send(IPC.settingsChanged, shown);
  };
  sendSettings = tellSettings;
  const offSettings = store.onChange((next) => {
    if (window.isDestroyed()) return;
    tellSettings(next);
    const nextPaneMaterialSignature = nativePaneMaterialSignature(next);
    if (nextPaneMaterialSignature !== paneMaterialSignature) {
      paneMaterialSignature = nextPaneMaterialSignature;
      browser?.refreshAppearance();
    }
    const nextWindowMaterialSignature = nativeWindowMaterialSignature(next);
    if (nextWindowMaterialSignature !== windowMaterialSignature) {
      windowMaterialSignature = nextWindowMaterialSignature;
      applyColorScheme(next);
      applyWindowMaterial(window, next);
    }
    const nextShortcutsSignature = JSON.stringify(next.shortcuts);
    if (nextShortcutsSignature !== shortcutsSignature) {
      shortcutsSignature = nextShortcutsSignature;
      installMenu();
    }
    applyWindowButtons();
    syncSidebarEntryWatch();
  });

  // The drag layer takes the pointer for the WHOLE window, so it must never
  // outlive the gesture that showed it: a shell that reloaded mid-drag has
  // forgotten it started one, and a layer whose own renderer died can no
  // longer report the pointerup. Either way the window would be left unable
  // to take a click.
  window.webContents.on("did-finish-load", () => setDragCapture(null));
  dragView.withContents((contents) => contents.on("render-process-gone", () => setDragCapture(null)));

  // The shell opens one window of its own: the desk's prompt, which main makes a view over the pages (./desk-bar-view.ts).
  const barView = new DeskBarView(window, {
    released: () => {
      if (!window.isDestroyed()) window.webContents.focus();
    },
    // What lies over the prompt (the order every tab's view is answered with, below it): the parked windows' view,
    // the floating video's, and the drag layer, which has the pointer for the whole window while a drag is on.
    restack: () => {
      if (shelfView.shown) shelfView.raise();
      if (pipView.shown) pipView.raise();
      dragView.raise();
    },
    adopted: (contents) => {
      // Its keys are the window's as any view's are: main's own gestures, then the configured bindings, which go to
      // the shell as a tab's ⌘ keys do — and the keyboard with them, so ⌘L or ⌘T struck in the prompt types into the
      // shell's field, not the prompt's. (The shell's own shortcut handler hears its own window's keys, and the
      // prompt's document is another's: without this a shortcut struck while writing in the prompt reached nothing.)
      contents.on("before-input-event", (event, input) => relayExtensionPanelKeys(event, input, contents));
      contents.on("input-event", (_event, input) => {
        if (input.type === "mouseDown" || input.type === "mouseWheel") disarmKeyHolds(input.type === "mouseDown");
      });
    },
  });
  deskBarView = barView;
  window.webContents.setWindowOpenHandler((details) => (promptViewEnabled(process.env) ? barView.opening(details) : null) ?? { action: "deny" });
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  // The shell installs the React shortcut handler. The two utility views do
  // not, so main relays a configured binding caught there to the shell.
  for (const view of [dragView, findView, bookmarkView, noticeView]) view.withContents((contents) => contents.on("before-input-event", nativeChromeShortcut));

  if (rendererUrl !== undefined) {
    await loadDevShell(window, rendererUrl);
  } else {
    await window.loadURL("pistachio-app://shell/index.html");
  }
  // The utility views load alongside the first tab but do not gate the first
  // frame: the drag layer is needed at the first gesture, the find layer at
  // the first ⌘F, and each loads its own small chunk of the renderer bundle.
  const utilityViews = Promise.all([
    dragView.load(rendererUrl, rendererFile),
    findView.load(rendererUrl, rendererFile),
  ]);
  await browser.initialize();
  startAwaySpaces(browser);
  startSpaceClosing(browser);
  startSpaceMaking(browser);
  // (This window's shell is loaded and can hear: what waited for somebody at a window since closed is this one's to say.)
  heldNotices.windowChanged();
  startTabTidy(browser);
  publish();
  publishBrowserControls(browser.browserControls());
  publishFind(browser.findState());
  applyWindowButtons();
  window.show();
  void utilityViews;
  // The card is not needed until the first save: its view loads once the
  // window is up, off the path that gates the first frame and the first tab.
  void bookmarkView.load(rendererUrl, rendererFile).then(syncBookmarkLayer);
  // Nor the notice stack until the first notice; one said before its view
  // has loaded is handed over the moment it has.
  void noticeView.load(rendererUrl, rendererFile).then(() => notices.loaded());
  // The desk's notch, once a desk puts its Bar over a live page.
  void notchView.load(rendererUrl, rendererFile).then(applyDeskNotch);
  void notchButtonsView.load(rendererUrl, rendererFile).then(applyDeskNotch);
  void notchFanView.load(rendererUrl, rendererFile).then(applyDeskNotch);
  void shelfView.load(rendererUrl, rendererFile).then(applyDeskShelf);
  void pipView.load(rendererUrl, rendererFile).then(applyDeskPip);
  window.on("closed", () => {
    liveShare?.windowClosed();
    liveShare = null;
    livePresence.dispose();
    if (windowButtonHideTimer !== null) clearTimeout(windowButtonHideTimer);
    windowButtonHideTimer = null;
    offSettings();
    offMemory();
    offReminders();
    offBookmarks();
    offNotes();
    offGroupContexts();
    deskBridge.cancelAll("the window closed");
    offSidebar();
    extensions?.detachWindow();
    sendSettings = null;
    browser?.shutdown();
    sidebarController = null;
    dragView.destroy();
    findView.destroy();
    bookmarkView.destroy();
    notices.dispose();
    noticeView.destroy();
    noticeLayer = null;
    notchView.destroy();
    notchButtonsView.destroy();
    notchFanView.destroy();
    barView.destroy();
    if (deskBarView === barView) deskBarView = null;
    notchLayer = null;
    notchDrawn = false;
    notchButtonsLayer = null;
    notchFanLayer = null;
    deskNotch = null;
    deskNotchText = "";
    screen.off("display-metrics-changed", syncDeskGlass);
    screen.off("display-removed", syncDeskGlass);
    deskGlass?.dispose();
    deskGlass = null;
    shelfView.destroy();
    shelfLayer = null;
    deskShelf = null;
    pipView.destroy();
    pipLayer = null;
    deskPip = null;
    bookmarkService?.dismissToast();
    sidebarWatch?.dispose();
    sidebarWatch = null;
    paneToolbarWatch?.dispose();
    paneToolbarWatch = null;
    dragLayer = null;
    findLayer = null;
    bookmarkLayer = null;
    shellWindow = null;
    tabTidy?.stop();
    tabTidy = null;
    awaySpaces?.stop();
    awaySpaces = null;
    spaceClosing?.stop();
    spaceClosing = null;
    spaceMaking?.stop();
    spaceMaking = null;
    browser = null;
    // The controller goes with the window; the thread it held is written
    // and marked paused so the next window restores exactly that.
    runs?.shutdown();
    runs = null;
  });
}

function desktopGlassEnabled(settings: DesktopSettings): boolean {
  return process.platform === "darwin" && settings.appearance.desktopGlass;
}

function solidWindowBackground(settings: DesktopSettings): string {
  const dark =
    settings.appearance.scheme === "dark" ||
    (settings.appearance.scheme === "system" &&
      nativeTheme.shouldUseDarkColors);
  return dark ? "#191b1d" : "#f7f8f5";
}

function windowBackground(settings: DesktopSettings): string {
  return desktopGlassEnabled(settings)
    ? "#00000000"
    : solidWindowBackground(settings);
}

function nativePaneMaterialSignature(settings: DesktopSettings): string {
  // The palette is in here for the agent glow: it is painted inside the
  // pages, from the theme's own colours (BrowserController.refreshAppearance).
  return `${settings.appearance.scheme}:${settings.appearance.radius}:${settings.appearance.colors.join(",")}`;
}

function nativeWindowMaterialSignature(settings: DesktopSettings): string {
  return `${settings.appearance.scheme}:${settings.appearance.desktopGlass ? "glass" : "solid"}`;
}

/**
 * The app's colour scheme, told to the OS. The window's glass (AppKit's
 * material under the chrome) takes the window's appearance, which follows the
 * system unless told: a dark app on a light Mac sat on light glass, and the
 * desk's notch over a page, painted for dark, stood out from it. Told, the
 * native window, its menus and dialogs, and every page's
 * prefers-color-scheme — the shell's and the tabs' — answer to the scheme
 * chosen in Settings; "system" leaves them all with the OS.
 */
function applyColorScheme(settings: DesktopSettings): void {
  if (nativeTheme.themeSource !== settings.appearance.scheme) nativeTheme.themeSource = settings.appearance.scheme;
}

function applyWindowMaterial(
  window: BrowserWindow,
  settings: DesktopSettings,
): void {
  window.setBackgroundColor(windowBackground(settings));
  if (process.platform === "darwin") {
    // This NSVisualEffectView uses behind-window blending, so it samples the
    // desktop and other windows instead of Chromium's own transparent surface.
    // The renderer adds only the selected tint/gradient above the native blur.
    window.setVibrancy(
      desktopGlassEnabled(settings) ? DESKTOP_GLASS_MATERIAL : null,
    );
    window.invalidateShadow();
    // The notch view's own glass with it (main/desk-glass.ts): taken out, or laid in afresh as the window's is now.
    applyDeskNotch();
  }
}

/**
 * An extension's panel (docs/extensions.md §4, "The panel"): main's own gestures, then the configured bindings go
 * to the shell as a tab's ⌘ keys do — and the keyboard with them, so ⌘L or ⌘T types into the shell's field, not the
 * panel. (⎋ closes the panel: the service takes it first.)
 */
function relayExtensionPanelKeys(event: Electron.Event, input: Electron.Input, contents: WebContents): void {
  if (relayChromeInput(event, input, contents)) return;
  nativeChromeShortcut(event, input);
  if (event.defaultPrevented && shellWindow !== null && !shellWindow.isDestroyed()) shellWindow.webContents.focus();
}

/** Configurable shortcuts for standalone chrome views that have no React host. */
function nativeChromeShortcut(
  event: Electron.Event,
  input: Electron.Input,
): void {
  if (
    input.type !== "keyDown" ||
    shellWindow === null ||
    shellWindow.isDestroyed()
  )
    return;
  const platform: ShortcutPlatform =
    process.platform === "darwin" ? "darwin" : "other";
  // (Only what the desktop offers: the web's own actions hold no key here.)
  const action = shortcutActionForEvent(
    requireSettings().get().shortcuts,
    input,
    platform,
    "native",
  );
  if (action === null) return;
  event.preventDefault();
  shellWindow.webContents.send(IPC.shellCommand, {
    type: "runShortcut",
    id: action,
  });
}

/**
 * The application menu, declared so that Electron's default one is not:
 * that one binds ⌘W to File › Close Window and ⌘R to View › Reload, and a
 * ⌘-key no page handled — one pressed while a tab's page or a chrome view
 * holds the keyboard — would fall through to them and close the whole
 * window or reload a renderer. This menu keeps the roles the app needs
 * (quit, the edit clipboard, the window controls, DevTools) and nothing
 * that shadows a tab shortcut.
 */
function installMenu(): void {
  const shortcuts = requireSettings().get().shortcuts;
  const item = (id: ShortcutActionId, options: { label: string; click: () => void }): Electron.MenuItemConstructorOptions[] =>
    menuShortcutItem(shortcuts, id, options);
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu" },
      { role: "editMenu" },
      {
        label: "View",
        submenu: [
          ...item("find", {
            label: "Find in Page",
            click: () => requireBrowser().openFind(),
          }),
          ...item("smartFind", {
            label: "Find by Meaning",
            click: () => requireBrowser().openFind("smart"),
          }),
          { type: "separator" },
          ...item("zoomIn", {
            label: "Zoom In",
            click: () =>
              void requireBrowser().browserControl({ type: "zoomIn" }),
          }),
          ...item("zoomOut", {
            label: "Zoom Out",
            click: () =>
              void requireBrowser().browserControl({ type: "zoomOut" }),
          }),
          ...item("zoomReset", {
            label: "Actual Size",
            click: () =>
              void requireBrowser().browserControl({ type: "zoomReset" }),
          }),
          { type: "separator" },
          ...item("screenshotView", {
            label: "Screenshot Page",
            click: () => sendShellCommand({ type: "runShortcut", id: "screenshotView" }),
          }),
          ...item("screenshotArea", {
            label: "Screenshot Area…",
            click: () => sendShellCommand({ type: "runShortcut", id: "screenshotArea" }),
          }),
          { type: "separator" },
          {
            label: "Toggle Page Developer Tools",
            accelerator:
              process.platform === "darwin"
                ? "Alt+Command+I"
                : "Control+Shift+I",
            click: () => requireBrowser().togglePageDevTools(),
          },
          {
            label: "Toggle Pistachio Developer Tools",
            click: () => {
              if (shellWindow === null || shellWindow.isDestroyed()) return;
              shellWindow.webContents.toggleDevTools();
            },
          },
          { role: "togglefullscreen" },
        ],
      },
      {
        label: "Page",
        submenu: [
          ...item("copyUrl", {
            label: "Copy URL",
            click: () =>
              void requireBrowser().browserControl({
                type: "copyUrl",
                format: "plain",
              }),
          }),
          ...item("copyUrlMarkdown", {
            label: "Copy URL as Markdown",
            click: () =>
              void requireBrowser().browserControl({
                type: "copyUrl",
                format: "markdown",
              }),
          }),
          { type: "separator" },
          ...item("print", {
            label: "Print…",
            click: () =>
              void requireBrowser().browserControl({ type: "print" }),
          }),
          { type: "separator" },
          ...item("openDownloads", {
            label: "Downloads",
            click: () => sendShellCommand({ type: "toggleDownloads" }),
          }),
          { type: "separator" },
          // Archive idle tabs and group related ones, now (docs/tab-tidy.md §3.2).
          ...item("tidyTabs", {
            label: "Tidy Tabs",
            click: () => sendShellCommand({ type: "tidyTabs" }),
          }),
          {
            label: "Archived Tabs",
            click: () => sendShellCommand({ type: "openArchive" }),
          },
          { type: "separator" },
          // A blank note in a tab; there is nothing to save (docs/notes.md N8).
          ...item("newNote", {
            label: "New Note",
            click: () => sendShellCommand({ type: "newNote" }),
          }),
          ...item("openNotes", {
            label: "Notes",
            click: () => sendShellCommand({ type: "openNotes" }),
          }),
          { type: "separator" },
          // A shell on this Mac in a tab of its own (docs/terminal.md).
          ...item("newTerminal", {
            label: "New Terminal",
            click: () => sendShellCommand({ type: "newTerminal" }),
          }),
        ],
      },
      { role: "windowMenu" },
    ]),
  );
}

/**
 * A menu item that runs a shortcut's action, with the action's key as its
 * accelerator — listed only where the desktop offers the action
 * (shortcutOffered "native"), so an action of the web's alone neither shows
 * here nor holds a key: two actions sharing a key across surfaces never
 * share an accelerator (2026-10-09).
 */
function menuShortcutItem(
  shortcuts: ShortcutSettings,
  id: ShortcutActionId,
  options: { label: string; click: () => void },
): Electron.MenuItemConstructorOptions[] {
  const definition = SHORTCUT_DEFINITIONS.find((candidate) => candidate.id === id);
  if (definition === undefined || !shortcutOffered(definition, "native")) return [];
  return [{ ...options, accelerator: shortcutAccelerator(shortcuts[id]) }];
}

/**
 * What the address bar asks when the typed words are prose
 * (docs/smart-suggestions.md). Both halves are read fresh on every
 * question: the setting can be turned off in the window that is asking,
 * and the model comes and goes with this Mac's enrollment.
 */
const addressIntent = new AddressIntentRanker({
  enabled: () => settings?.get().search.smartSuggestions ?? false,
  // A spec that scripts the answer (PISTACHIO_INTENT_SCRIPT) gets its script;
  // everything else gets the account's model, or none.
  model: () => scriptedIntentModel() ?? configuredIntentModel()?.model ?? null,
});

/**
 * What the desk asks when a window comes or goes, or the person asks for a
 * better layout (docs/desk-layout.md). A spec that scripts the answer
 * (PISTACHIO_LAYOUT_SCRIPT) gets its script; everything else the account's
 * evaluation model, or none.
 */
const deskLayout = new DeskLayoutJudge({
  model: () => scriptedLayoutModel() ?? configuredIntentModel()?.model ?? null,
});

/**
 * The window's screenshots (@pistachio/shell-contracts/screenshot): the
 * shell names the box, this lays the window's layers up into it. Pages are
 * cut to the corners main gave them; the notices are never in a picture,
 * nor the desk's nub.
 */
const screenshots = new Screenshots({
  window: () => (shellWindow === null || shellWindow.isDestroyed() ? null : shellWindow),
  radiusOf: (contents) => browser?.pageViewRadius(contents) ?? 0,
  fullscreenPage: () => browser?.fullscreenPageBounds() ?? null,
  keyboardHolder: keyboardHolderNow,
  giveKeyboardBack: giveKeyboardBackTo,
  // (The notch view is the Bar's nub over a live page: no screenshot has the Bar in it — screenshot.ts takes it down.)
  leftOut: (contents) => chromeViewOf(contents) === "notice" || chromeViewOf(contents) === "notch" || chromeViewOf(contents) === "notch-buttons" || chromeViewOf(contents) === "notch-fan",
});

/** The web apps on this Mac's ports, for the address bar's chips (docs/local-apps.md). */
const localApps = new LocalApps();

/** A utility view to have the keyboard back once it is on screen again (the screenshot selector veiled it), and until when. */
let utilityKeyboardBack: { layer: ChromeOverlayView; until: number } | null = null;
const UTILITY_KEYBOARD_WAIT_MS = 1_500;

/** The utility view with a field that has the keyboard (the find bar, the bookmark card), or null. */
function utilityWithKeyboard(): ChromeOverlayView | null {
  for (const layer of [findLayer, bookmarkLayer])
    if (layer !== null && layer.shown && layer.isFocused()) return layer;
  return null;
}

/**
 * The view that has the keyboard, if not the shell: a page (a tab's, a Glance's), a utility view's field (the find
 * bar, the bookmark card), or the desk's prompt — for an overlay that takes the keyboard to give it back to.
 */
function keyboardHolderNow(): WebContents | null {
  const prompt = deskBarView?.shown === true ? deskBarView.webContents : null;
  return (
    browser?.pageWithKeyboard() ??
    utilityWithKeyboard()?.webContents ??
    (prompt !== null && !prompt.isDestroyed() && prompt.isFocused() ? prompt : null)
  );
}

/** Give `contents` (keyboardHolderNow's) the keyboard back once it is on screen again: the overlay that took it is going. */
function giveKeyboardBackTo(contents: WebContents): void {
  if (contents.isDestroyed()) return;
  const layer = [findLayer, bookmarkLayer].find((candidate) => candidate !== null && candidate.owns(contents)) ?? null;
  if (layer !== null) {
    utilityKeyboardBack = { layer, until: Date.now() + UTILITY_KEYBOARD_WAIT_MS };
    settleUtilityKeyboard();
  } else if (contents === deskBarView?.webContents) {
    promptKeyboardBack = Date.now() + UTILITY_KEYBOARD_WAIT_MS;
    settlePromptKeyboard();
  } else if (browser?.isPageContents(contents) === true) browser.giveKeyboardBack(contents);
  // (Any other view — the nub's, an extension's panel — is left as it is: none of them takes the keyboard back.)
}

/** Until when the desk's prompt is to have the keyboard back once it is over the pages again (its veil lifted), or 0. */
let promptKeyboardBack = 0;

function settlePromptKeyboard(): void {
  if (promptKeyboardBack === 0) return;
  const prompt = deskBarView?.webContents ?? null;
  if (prompt === null || prompt.isDestroyed() || Date.now() > promptKeyboardBack) {
    promptKeyboardBack = 0;
    return;
  }
  if (deskBarView?.shown !== true) return;
  promptKeyboardBack = 0;
  prompt.focus();
}

/** Hand the keyboard back to the utility view waiting for it, once it is on screen; forget it after a while. */
function settleUtilityKeyboard(): void {
  const back = utilityKeyboardBack;
  if (back === null) return;
  if (back.layer.webContents === null || back.layer.isDestroyed() || Date.now() > back.until || !back.layer.shown) {
    utilityKeyboardBack = null;
    return;
  }
  if (!back.layer.onScreen) return;
  utilityKeyboardBack = null;
  back.layer.focus();
}

/** The address of the top frame above `frame` (the site being visited), or null when it is gone. */
function frameTopUrl(frame: Electron.WebFrameMain | null): string | null {
  try {
    const top = frame?.top?.url;
    return top === undefined || top === "" ? null : top;
  } catch {
    return null;
  }
}

function installIpc(): void {
  // The tab preload's question at document start (docs/shields.md §5). Sync:
  // the frame's scriptlets and protections must run before its own scripts.
  // Answered for every frame of a page in a protected session, judged by the
  // address the frame committed — and, for exceptions and the seed, by the
  // site being visited (the top frame's).
  ipcMain.on(SHIELDS_FRAME_CHANNEL, (event, url: unknown) => {
    // Assigning returnValue SENDS the reply: it is assigned exactly once.
    const frame = event.senderFrame;
    const answers = shields !== null && frame !== null && shields.covers(event.sender.session);
    const address = frame !== null && frame.url !== "" ? frame.url : typeof url === "string" ? url : "";
    let boot: ReturnType<ShieldsService["frameBootstrap"]> = null;
    try {
      boot = answers && shields !== null ? shields.frameBootstrap(address, frameTopUrl(frame) ?? address) : null;
    } catch (error) {
      // The page waits on this answer: it gets one, whatever went wrong.
      console.error("[shields] bootstrap failed", error);
    }
    event.returnValue = boot;
  });
  ipcMain.handle(SHIELDS_COSMETICS_CHANNEL, (event, features: unknown) => {
    const frame = event.senderFrame;
    if (shields === null || frame === null || !shields.covers(event.sender.session)) return "";
    if (typeof features !== "object" || features === null) return "";
    return shields.cosmetics(frame.url, features as ShieldsDomFeatures, frameTopUrl(frame) ?? frame.url);
  });
  ipcMain.handle(IPC.shields, async (event, value: unknown) => {
    if (!isShell(event.sender) || event.senderFrame !== event.sender.mainFrame) throw new Error("Shields are shell-only.");
    if (shields === null) throw new Error("Shields are starting.");
    if (!isShieldsRequest(value)) throw new Error("That is not a Shields request.");
    return shields.request(value);
  });
  ipcMain.handle(IPC.watchtower, async (event, value: unknown) => {
    if (!isShell(event.sender) || event.senderFrame !== event.sender.mainFrame) throw new Error("Watchtower is shell-only.");
    if (!watchtower) throw new Error("Watchtower is starting.");
    const request = watchtowerRequestSchema.parse(value);
    const spaceId = requireBrowser().activeSpaceId();
    if (request.type === "export") {
      const result = await dialog.showOpenDialog({ title: "Export Watchtower as Markdown", properties: ["openDirectory", "createDirectory"] });
      if (result.canceled || !result.filePaths[0]) return { ...await watchtower.request(spaceId, { type: "status" }), exportPath: null };
      return watchtower.export(spaceId, join(result.filePaths[0], `Watchtower-${Date.now()}`));
    }
    return watchtower.request(spaceId, request);
  });
  ipcMain.handle(IPC.snapshot, () => {
    const browser = requireBrowser();
    return {
      ...browser.snapshot(
        runs?.snapshot() ?? null,
        requireSidebar().get(browser.activeSpaceId()),
        runs?.threads() ?? [],
        (runs?.frontGroup() ?? null) !== null,
      ),
      spaceAgents: runs?.spaceAgents() ?? {},
      runSpace: runs?.frontGroup() ?? null,
    };
  });
  ipcMain.handle(IPC.commandPaletteGet, (event) => {
    if (!isShell(event.sender))
      throw new Error("command palette data is shell-only");
    return requireBrowser().commandPaletteSnapshot();
  });
  ipcMain.handle(IPC.addressIntentRank, (event, request: unknown) => {
    if (!isShell(event.sender))
      throw new Error("address intent ranking is shell-only");
    return addressIntent.rank(event.sender.id, request);
  });
  ipcMain.handle(IPC.spaceSwitch, (_event, spaceId: unknown) =>
    requireBrowser().switchSpace(requireString(spaceId, "spaceId")),
  );
  ipcMain.handle(IPC.spaceFork, async (_event, value: unknown) => {
    const request = sanitizeForkSpaceRequest(value);
    if (request === null) throw new Error("Give the fork a name.");
    const result = await requireBrowser().forkSpace(request);
    requireSidebar().fork(
      result.parentSpaceId,
      result.spaceId,
      request.includeShelf,
    );
    publish();
    return result;
  });
  ipcMain.handle(IPC.tabCreate, (_event, url: unknown, options: unknown) => {
    // The reminders and bookmarks pages are chrome surfaces, not documents:
    // the address opens them in place rather than loading a tab.
    if (typeof url === "string" && (url === WATCHTOWER_URL || url === `${WATCHTOWER_URL}/`)) {
      sendShellCommand({ type: "openWatchtower" });
      return Promise.resolve();
    }
    if (typeof url === "string" && isRemindersUrl(url)) {
      sendShellCommand({ type: "openReminders" });
      return Promise.resolve();
    }
    if (typeof url === "string" && isBookmarksUrl(url)) {
      sendShellCommand({ type: "openBookmarks" });
      return Promise.resolve();
    }
    // The shell's new tabs (⌘T, New tab, the palette, the home page's links) open where the person is: the current
    // space (docs/spaces.md §1), said here since createTab's default became loose (2026-10-09). Or, asked (`group:
    // "loose"`, since 2026-10-13), a Home tab of their own: the double sidebar's Home with none to go back to.
    const asked = typeof options === "object" && options !== null ? (options as { group?: unknown; file?: unknown }) : {};
    const group = isShellCreateTabGroup(asked.group) ? asked.group : "current";
    // `file: true` is the shell's word that the person clicked a local file's link in a note or document of theirs.
    return requireBrowser()
      .createTab(typeof url === "string" ? url : newTabUrl(), { group, ...(asked.file === true ? { file: true } : {}) })
      .then(() => undefined);
  });
  ipcMain.handle(IPC.tabClose, (_event, tabId: unknown) =>
    requireBrowser().closeTab(requireString(tabId, "tabId")),
  );
  ipcMain.handle(IPC.tabSelect, (_event, tabId: unknown) =>
    requireBrowser().selectTab(requireString(tabId, "tabId")),
  );
  ipcMain.handle(IPC.tabSuspend, (_event, tabId: unknown) =>
    requireBrowser().suspendTab(requireString(tabId, "tabId")),
  );
  ipcMain.handle(IPC.tabNavigate, (_event, tabId: unknown, url: unknown) => {
    const target = requireString(url, "url");
    if ((target === WATCHTOWER_URL || target === `${WATCHTOWER_URL}/`)) {
      sendShellCommand({ type: "openWatchtower" });
      return Promise.resolve();
    }
    if (isRemindersUrl(target)) {
      sendShellCommand({ type: "openReminders" });
      return Promise.resolve();
    }
    if (isBookmarksUrl(target)) {
      sendShellCommand({ type: "openBookmarks" });
      return Promise.resolve();
    }
    return requireBrowser()
      .navigate(requireString(tabId, "tabId"), target)
      .catch((error: unknown) => {
        // A load the network refused shows as the tab's error page (a
        // "This site can't be reached" document with Retry); the shell has
        // nothing to add. Anything else is still the shell's to report.
        if (!isLoadFailure(error)) throw error;
      });
  });
  ipcMain.handle(IPC.tabBack, (_event, tabId: unknown) =>
    requireBrowser().goBack(requireString(tabId, "tabId")),
  );
  ipcMain.handle(IPC.tabForward, (_event, tabId: unknown) =>
    requireBrowser().goForward(requireString(tabId, "tabId")),
  );
  ipcMain.handle(IPC.tabReload, (_event, tabId: unknown) =>
    requireBrowser().reload(requireString(tabId, "tabId")),
  );
  ipcMain.handle(IPC.splitSet, (_event, mode: unknown) =>
    requireBrowser().setSplit(requireSplitMode(mode)),
  );
  ipcMain.handle(IPC.tabReorder, (_event, tabId: unknown, index: unknown, among: unknown) => {
    // (`among` absent — an older shell — is "tabs", the index's meaning before 2026-10-09.)
    if (among !== undefined && among !== "tabs" && among !== "units") throw new Error("invalid reorder");
    requireBrowser().reorderTab(
      requireString(tabId, "tabId"),
      requireIndex(index),
      among ?? "tabs",
    );
  });
  ipcMain.handle(IPC.tabSplitWith, (_event, tabId: unknown, side: unknown) =>
    requireBrowser().splitWith(
      requireString(tabId, "tabId"),
      requireSplitSide(side),
    ),
  );
  ipcMain.handle(IPC.tabRemoveFromSplit, (_event, tabId: unknown) => {
    requireBrowser().removeFromSplit(requireString(tabId, "tabId"));
  });
  ipcMain.handle(IPC.tabDuplicate, (_event, tabId: unknown) =>
    requireBrowser().duplicateTab(requireString(tabId, "tabId")),
  );
  ipcMain.handle(IPC.tabForcedFocus, (_event, tabId: unknown, enabled: unknown) => {
    if (typeof enabled !== "boolean") throw new Error("enabled must be a boolean");
    return requireBrowser().setForcedFocus(requireString(tabId, "tabId"), enabled);
  });
  ipcMain.handle(IPC.tabStopScreenShare, (event, tabId: unknown) => {
    if (!isShell(event.sender)) return;
    requireBrowser().stopScreenShare(requireString(tabId, "tabId"));
  });
  ipcMain.handle(
    IPC.tabMoveToSpace,
    (_event, tabId: unknown, spaceId: unknown) =>
      requireBrowser().moveTabToSpace(
        requireString(tabId, "tabId"),
        requireString(spaceId, "spaceId"),
      ),
  );
  ipcMain.handle(IPC.tabRestoreClosed, () =>
    requireBrowser().restoreClosedTab(),
  );
  ipcMain.handle(IPC.tabsClearUnpinned, () =>
    requireBrowser().clearUnpinnedTabs(),
  );
  // ── Media: isolated tab observer → main-owned controls → shell stack ────
  ipcMain.handle(IPC.mediaGet, (event) =>
    isShell(event.sender) ? requireBrowser().media() : [],
  );
  ipcMain.on("pistachio:page-resume", (event, value: unknown) => {
    if (auth?.enrolled() !== true || event.senderFrame !== event.sender.mainFrame) return;
    browser?.acceptPageResume(event.sender.id, value);
  });
  // What a page sends one way has no caller to hear a throw: with no browser
  // (the window has closed) it is dropped, not raised as a dialog per message.
  ipcMain.on(IPC.mediaReport, (event, report: unknown) => {
    browser?.acceptMediaReport(event.sender.id, report);
  });
  // Any frame of a page, as its media starts (preload/tab.ts): the speed to
  // start at. Nothing private — the one number the person chose.
  ipcMain.handle(IPC.mediaDefaultRate, () => settings?.get().media.defaultPlaybackRate ?? 1);
  // The top document's share; the tab preload runs nowhere else.
  ipcMain.on(IPC.screenShareReport, (event, report: unknown) => {
    if (event.senderFrame !== event.sender.mainFrame) return;
    browser?.acceptScreenShareReport(event.sender.id, report);
  });
  ipcMain.handle(IPC.readAloudGet, (event) =>
    isShell(event.sender) ? requireBrowser().readAloudJobs() : [],
  );
  ipcMain.handle(IPC.readerToggle, (_event, tabId: unknown) => {
    const browserNow = requireBrowser();
    const target =
      typeof tabId === "string" && tabId !== "" ? tabId : (browserNow.activeTab()?.id ?? null);
    if (target === null) return false;
    return browserNow.toggleReaderView(target);
  });
  ipcMain.handle(IPC.readAloudCancel, (event, id: unknown) => {
    if (!isShell(event.sender)) return;
    requireBrowser().cancelReadAloud(requireString(id, "read aloud id"));
  });
  ipcMain.handle(IPC.readAloudSpeak, async (event, text: unknown, title: unknown) => {
    if (!isShell(event.sender)) return;
    const browserNow = requireBrowser();
    // What the media card calls it: a note's name, or the app's.
    const named = typeof title === "string" ? title.trim().slice(0, 200) : "";
    // The player opens as a tab in a Profile: the tab in view's — or, in an empty space with none in use (a reply read
    // there, since 2026-10-09), the active Profile's alone (shellReadAloudSource).
    const source = shellReadAloudSource(browserNow.activeTab(), browserNow.activeSpaceId(), named === "" ? "Pistachio" : named);
    await browserNow.readAloud(requireString(text, "text"), source);
  });
  ipcMain.handle(
    IPC.mediaControl,
    (event, tabId: unknown, control: unknown) => {
      if (!isShell(event.sender)) return;
      if (!isMediaControl(control)) throw new Error("invalid media control");
      return requireBrowser().controlMedia(
        requireString(tabId, "tabId"),
        control,
      );
    },
  );
  ipcMain.on(IPC.mediaPreviewSet, (event, preview: unknown) => {
    if (!isShell(event.sender)) return;
    if (preview === null) {
      requireBrowser().setMediaPreview(null);
      return;
    }
    if (typeof preview !== "object" || preview === null) return;
    const candidate = preview as Record<string, unknown>;
    if (typeof candidate["tabId"] !== "string" || !isBounds(candidate["bounds"])) return;
    requireBrowser().setMediaPreview(candidate as unknown as MediaPreviewPlacement);
  });
  ipcMain.on(IPC.mediaPreviewHoverReport, (event, hovered: unknown) => {
    if (typeof hovered !== "boolean") return;
    browser?.acceptMediaPreviewHover(event.sender.id, hovered);
  });
  // The desk's rail shows how loud the media it lists is: their pages measure it while it is up.
  ipcMain.on(IPC.mediaMetersSet, (event, tabIds: unknown) => {
    if (!isShell(event.sender) || !Array.isArray(tabIds) || tabIds.length > 16 || !tabIds.every((id) => typeof id === "string" && id.length <= 200)) return;
    requireBrowser().setMediaMeters(tabIds as string[]);
  });
  ipcMain.on(IPC.mediaLevelReport, (event, level: unknown) => {
    if (!isMediaLevelReport(level)) return;
    browser?.acceptMediaLevel(event.sender.id, level);
  });
  ipcMain.handle(IPC.browserControlsGet, (event) => {
    if (!isShell(event.sender))
      throw new Error("browser controls are shell-only");
    return requireBrowser().browserControls();
  });
  ipcMain.handle(IPC.browserControl, (event, command: unknown) => {
    if (!isShell(event.sender) || !isBrowserControlCommand(command)) return;
    return requireBrowser().browserControl(command);
  });
  ipcMain.handle(IPC.downloadsGet, (event) => {
    if (!isShell(event.sender)) throw new Error("downloads are shell-only");
    return requireBrowser().downloads();
  });
  ipcMain.on(IPC.tabPolicyBlocked, (event, action: unknown) => {
    if (isGuardedBrowserAction(action))
      browser?.acceptPolicyBlocked(event.sender.id, action);
  });
  ipcMain.on(IPC.tabEmptyCopy, (event) => {
    browser?.acceptEmptyCopy(event.sender.id);
  });
  ipcMain.on(IPC.tabFileDrag, (event) => {
    browser?.acceptFileDrag(event.sender.id);
  });
  ipcMain.on(IPC.tabPageDrag, (event, report: unknown) => {
    browser?.acceptPageDrag(event.sender.id, report);
  });
  ipcMain.on(IPC.tabPasskeySupportReport, (event, report: unknown) => {
    browser?.acceptPasskeySupport(event.sender.id, report);
  });
  ipcMain.handle(IPC.tabZoomGet, (event) => requireBrowser().tabZoomFor(event.sender.id));
  ipcMain.handle(IPC.findGet, () => requireBrowser().findState());
  ipcMain.handle(IPC.findCommand, (event, command: unknown) => {
    if (
      (isShell(event.sender) || chromeViewOf(event.sender) === "find") &&
      isFindCommand(command)
    ) {
      requireBrowser().find(command);
    }
  });
  ipcMain.handle(IPC.sidebarCommand, (_event, command: unknown) => {
    if (!isSidebarCommand(command)) throw new Error("invalid sidebar command");
    return requireSidebarController().run(command);
  });
  ipcMain.handle(IPC.tabGroupCommand, async (event, command: unknown): Promise<TabGroupCommandResult> => {
    if (!isShell(event.sender)) throw new Error("Tab groups are shell-only.");
    if (!isTabGroupCommand(command)) throw new Error("invalid tab group command");
    // Away and back (docs/primitives.md §2) are the away service's: the same two verbs the agent and an extension reach.
    if (command.type === "sendAway" || command.type === "bringBack") {
      if (awaySpaces === null) return { archivedEntryId: null, refused: "Spaces cannot be sent away here." };
      const outcome =
        command.type === "sendAway"
          ? await awaySpaces.send(command.groupId, { by: { kind: "person" }, ...(command.until === undefined ? {} : { until: command.until }) })
          : await awaySpaces.bringBack(command.groupId, { select: true });
      return { archivedEntryId: null, ...(outcome.ok ? {} : { refused: outcome.reason }) };
    }
    if (command.type !== "close") {
      await requireBrowser().tabGroupCommand(command);
      return { archivedEntryId: null };
    }
    // Closing a space files it whole, so it is one Restore away (docs/tab-tidy.md §3.5) — an empty one too, as the
    // space alone (since 2026-10-09): the entry keeps its id, and restoring it brings its Stack and conversation back.
    // The one verb an extension's `spaces.close` reaches too (./space-closing.ts; docs/primitives.md §2.6): the
    // person's own press is refused nothing.
    if (spaceClosing === null) {
      // (No archive to file it in: closed all the same, as before there was one.)
      await requireBrowser().closeTabGroup(command.groupId);
      return { archivedEntryId: null };
    }
    const closed = await spaceClosing.close(command.groupId, { by: { kind: "person" } });
    return { archivedEntryId: closed.ok ? closed.entryId : null };
  });
  ipcMain.handle(IPC.tabArchive, async (event, request: unknown): Promise<TabArchiveResponse> => {
    if (!isShell(event.sender)) throw new Error("The tab archive is shell-only.");
    if (!isTabArchiveRequest(request) || tabArchive === null) throw new Error("invalid tab archive request");
    const archive = tabArchive;
    switch (request.type) {
      case "list":
        return { type: "list", entries: archive.list(request.spaceId).map(archiveEntryView), retentionDays: requireSettings().get().tabs.archiveRetentionDays };
      case "remove":
        return { type: "done", ok: archive.discard(request.entryId) };
      case "clear":
        archive.clear(request.spaceId);
        return { type: "done", ok: true };
      case "restore": {
        // Spent only once what it held is back: a space the Profile has no room for keeps its entry (./archive-restore).
        const restored = await restoreArchiveEntry(archive, requireBrowser(), request, (spaceId) => spaces?.get(spaceId) !== null);
        return { type: "done", ...restored };
      }
    }
  });
  ipcMain.handle(IPC.tidy, async (event, request: unknown): Promise<TidyResponse> => {
    if (!isShell(event.sender)) throw new Error("Tidy is shell-only.");
    if (!isTidyRequest(request) || tabTidy === null) throw new Error("invalid tidy request");
    switch (request.type) {
      case "run":
        return { type: "ran", summary: await tabTidy.run(request.spaceId ?? requireBrowser().activeSpaceId(), "manual") };
      case "undo":
        return { type: "undone", ok: tabTidy.undo() };
      case "status":
        return { type: "status", ...tabTidy.status() };
    }
  });
  // The performance switches, for the shell's preload (perf-flags.ts): it cannot read the environment.
  ipcMain.on(IPC.perfFlags, (event) => {
    event.returnValue = perfFlagState();
  });
  ipcMain.on(IPC.tabPrewarm, (event, tabId: unknown) => {
    if (isShell(event.sender)) requireBrowser().prewarmTab(typeof tabId === "string" ? tabId : null);
  });
  ipcMain.on(IPC.layoutSet, (_event, layout: BrowserLayout) => {
    requireBrowser().setLayout(layout);
    publishFind(requireBrowser().findState());
    syncBookmarkLayer();
    // The windows' boxes moved: an extension's desk.changed, at most four times a second.
    extensions?.deskChanged();
  });
  ipcMain.handle(IPC.overlayPrepare, (event, options: unknown) =>
    isShell(event.sender)
      ? requireBrowser().prepareOverlay({
          keepFullscreen: typeof options === "object" && options !== null && (options as { keepFullscreen?: unknown }).keepFullscreen === true,
        })
      : [],
  );
  ipcMain.handle(IPC.overlaySet, (event, active: unknown) => {
    if (isShell(event.sender)) requireBrowser().setOverlay(active === true);
  });
  // The address bar's active row (NativeSurfaceApi.warmAddress): its destination's connection, warmed before ↵.
  ipcMain.on(IPC.addressWarm, (event, tabId: unknown, url: unknown, likely: unknown) => {
    if (!isShell(event.sender) || typeof url !== "string" || (tabId !== null && typeof tabId !== "string")) return;
    browser?.warmAddress(tabId, url, likely === true);
  });
  ipcMain.on(IPC.deskSet, (event, state: unknown) => {
    if (!isShell(event.sender)) return;
    // Null is the desk torn down (a reload, a Profile switch's remount). A malformed report is dropped, not read as
    // no desk — that took every mask and zoom off the desk that is always up (until 2026-10-09 it did).
    if (state !== null && !isDeskState(state)) {
      if (!deskStateRefused) console.warn("[desk] a malformed desk report was ignored");
      deskStateRefused = true;
      return;
    }
    requireBrowser().setDesk(state);
    extensions?.deskChanged();
  });
  ipcMain.handle(IPC.deskStillsCapture, (event, tabIds: unknown, width: unknown) => {
    if (!isShell(event.sender) || !Array.isArray(tabIds)) return [];
    return requireBrowser().captureTabStills(
      tabIds.filter((tabId): tabId is string => typeof tabId === "string"),
      typeof width === "number" ? width : 0,
    );
  });
  ipcMain.handle(IPC.deskStillPreview, (event, tabId: unknown, size: unknown, width: unknown) => {
    if (!isShell(event.sender) || typeof tabId !== "string" || typeof size !== "object" || size === null) return null;
    const { width: pageWidth, height: pageHeight } = size as Record<string, unknown>;
    if (typeof pageWidth !== "number" || typeof pageHeight !== "number" || !Number.isFinite(pageWidth) || !Number.isFinite(pageHeight)) return null;
    return requireBrowser().previewTabStill(
      tabId,
      { width: Math.min(8192, Math.max(1, Math.round(pageWidth))), height: Math.min(8192, Math.max(1, Math.round(pageHeight))) },
      typeof width === "number" ? width : 0,
    );
  });
  ipcMain.handle(IPC.deskLiveSource, (event, tabId: unknown) => {
    if (!isShell(event.sender) || typeof tabId !== "string") return null;
    return requireBrowser().deskLiveSource(tabId, event.sender);
  });
  // ── Live share (docs/live-share.md §6.2): the shell's commands and desk, the live-host app's room ──
  ipcMain.handle(IPC.liveShareCommand, async (event, command: unknown) => {
    if (!isShell(event.sender) || !isLiveCommand(command)) return;
    await liveShare?.command(command);
  });
  ipcMain.handle(IPC.liveShareGet, (event) => (isShell(event.sender) ? (liveShare?.state ?? idleLiveShare()) : idleLiveShare()));
  ipcMain.on(IPC.liveDeskSet, (event, report: unknown) => {
    if (!isShell(event.sender) || (report !== null && !isLiveDeskReport(report))) return;
    liveShare?.setDesk(report);
  });
  ipcMain.handle(IPC.liveHostConfig, (event) => (isLiveHost(event.sender) ? (liveShare?.hostConfig() ?? null) : null));
  // (The live-host window has no settings of its own: its theme's appearance, and nothing else of them.)
  ipcMain.handle(IPC.liveHostAppearance, (event) => (isLiveHost(event.sender) ? requireSettings().get().appearance : null));
  ipcMain.on(IPC.liveHostReport, (event, report: unknown) => {
    if (isLiveHost(event.sender) && isLiveHostReport(report)) liveShare?.hostReport(report);
  });
  ipcMain.handle(IPC.liveHostSource, (event, tabId: unknown) => {
    if (!isLiveHost(event.sender) || typeof tabId !== "string" || liveShare?.streams(tabId) !== true) return null;
    return requireBrowser().liveTabSource(tabId, event.sender);
  });
  // The shell's own page, for the live-host app to cut the shared desk's shell-drawn windows from (docs/live-share.md
  // §6.6): only while the host is on the shared space and such a window streams. The id is good for that window's
  // renderer alone (the shell's session sets no permission handler, so Electron lets the capture start).
  ipcMain.handle(IPC.liveHostShellSource, (event) => {
    if (!isLiveHost(event.sender) || liveShare?.shellStreams() !== true || shellWindow === null || shellWindow.isDestroyed()) return null;
    return shellWindow.webContents.getMediaSourceId(event.sender);
  });
  ipcMain.handle(IPC.deskPageCorners, (event, tabId: unknown) => {
    if (!isShell(event.sender) || typeof tabId !== "string") return null;
    return requireBrowser().deskPageCorners(tabId);
  });
  ipcMain.on(IPC.deskFocus, (event, tabId: unknown) => {
    if (isShell(event.sender) && typeof tabId === "string") void requireBrowser().focusTab(tabId);
  });
  ipcMain.handle(IPC.deskLayoutJudge, (event, request: unknown) => {
    if (!isShell(event.sender)) throw new Error("the desk's layout model is shell-only");
    return deskLayout.judge(event.sender.id, request);
  });
  // ── The desk's agent (docs/desk-agent.md §3) ───────────────────────────
  ipcMain.handle(IPC.deskConversation, (event, command: unknown) => {
    shellOnly(event, "the desk's conversation");
    if (!isDeskConversationCommand(command)) throw new Error("not a desk conversation command");
    return requireRuns().deskConversation(command);
  });
  ipcMain.on(IPC.deskReply, (event, id: unknown, reply: unknown) => {
    if (isShell(event.sender)) deskBridge.reply(id, reply);
  });
  // A terminal tab's shell (docs/terminal.md §3): the shell window asks for its port to the terminal host.
  ipcMain.on(IPC.terminalConnect, (event) => {
    if (isShell(event.sender)) terminals?.connect(event.sender);
  });
  ipcMain.handle(IPC.groupContextsGet, (event) => {
    shellOnly(event, "the groups' context");
    return requireGroupContexts().list();
  });
  ipcMain.handle(IPC.groupContextCommand, (event, command: unknown) => {
    shellOnly(event, "the groups' context");
    if (!isGroupContextCommand(command)) throw new Error("not a group context command");
    return handleGroupContextCommand(command);
  });
  // A document window's file, and its edits (docs/desk-documents.md).
  ipcMain.handle(IPC.groupFileRead, (event, groupId: unknown, itemId: unknown) => {
    shellOnly(event, "the groups' context");
    if (typeof groupId !== "string" || !isGroupContextItemId(itemId)) throw new Error("not a context file");
    return requireGroupContexts().fileContent(groupId, itemId);
  });
  ipcMain.handle(IPC.groupFileWrite, (event, write: unknown) => {
    shellOnly(event, "the groups' context");
    if (!isGroupFileWrite(write)) throw new Error("not a context file's new bytes");
    return requireGroupContexts().writeFile(write);
  });
  ipcMain.handle(IPC.groupFileForMessage, (event, groupId: unknown, itemId: unknown) => {
    shellOnly(event, "the groups' context");
    if (typeof groupId !== "string" || !isGroupContextItemId(itemId)) throw new Error("not a context file");
    return requireGroupContexts().forMessage(groupId, itemId);
  });
  ipcMain.handle(IPC.tabSwitcherPreviewsGet, (event, limit: unknown) => {
    if (!isShell(event.sender)) return [];
    return requireBrowser().tabSwitcherPreviews(
      typeof limit === "number" && Number.isInteger(limit) ? limit : undefined,
    );
  });
  // ── Glance: sandboxed tab gesture → main-owned view ↔ shell UI ─────
  ipcMain.handle(IPC.glanceGet, (event) =>
    isShell(event.sender) ? requireBrowser().glance() : null,
  );
  ipcMain.on(IPC.glanceOpenRequest, (event, request: unknown) => {
    if (!isGlanceOpenRequest(request)) return;
    void browser?.openGlance(event.sender.id, request);
  });
  ipcMain.on(IPC.glanceIntent, (event, request: unknown) => {
    if (!isGlanceIntentRequest(request)) return;
    browser?.recordGlanceIntent(event.sender.id, request.source);
  });
  ipcMain.handle(IPC.glanceOpenFromShell, (event, request: unknown) => {
    if (!isShell(event.sender) || !isShellGlanceOpenRequest(request))
      return false;
    return requireBrowser().openGlanceFromShell(request);
  });
  ipcMain.on(IPC.glanceDismissRequest, (event, hasFocused: unknown) => {
    if (browser?.acceptsGlanceDismiss(event.sender.id) !== true) return;
    if (shellWindow !== null && !shellWindow.isDestroyed()) {
      shellWindow.webContents.send(
        IPC.glanceDismissRequested,
        hasFocused === true,
      );
    }
  });
  ipcMain.on(IPC.glanceOwnerRecede, (event) => {
    if (isShell(event.sender)) requireBrowser().recedeGlanceOwner();
  });
  ipcMain.on(IPC.glanceBoundsSet, (event, bounds: unknown) => {
    if (!isShell(event.sender) || (bounds !== null && !isBounds(bounds)))
      return;
    requireBrowser().setGlanceBounds(bounds as ContentBounds | null);
  });
  ipcMain.handle(IPC.glancePrepareClose, (event) =>
    isShell(event.sender) ? requireBrowser().prepareGlanceClose() : null,
  );
  ipcMain.handle(IPC.glancePromotionStage, (event, bounds: unknown) => {
    if (isShell(event.sender) && isBounds(bounds))
      requireBrowser().stageGlancePromotion(bounds);
  });
  ipcMain.handle(IPC.glanceClose, (event) => {
    if (isShell(event.sender)) requireBrowser().closeGlance();
  });
  ipcMain.handle(IPC.glancePromote, (event, how: unknown) => {
    if (isShell(event.sender)) requireBrowser().promoteGlance(how === "tile" ? "tile" : "fill");
  });
  ipcMain.handle(IPC.glanceSplit, (event) => {
    if (isShell(event.sender)) requireBrowser().splitGlance();
  });
  // ── Shell and native utility views (@pistachio/shell-contracts/chrome) ──────────────────
  ipcMain.on(IPC.sidebarWatchSet, (event, box: unknown) => {
    if (!isShell(event.sender) || sidebarWatch === null) return;
    if (box !== null && !isBounds(box)) return;
    sidebarWatch.set(box as ContentBounds | null);
    // The hold watch set turns the entry watch off; the hold let go (a reveal cancelled before its cover cleared, the
    // column gone) arms it again by the rule, or the hidden column's edge would be the shell's alone from then on.
    if (box === null) syncSidebarEntryWatch();
  });
  ipcMain.on(IPC.paneToolbarTriggerSet, (event, box: unknown) => {
    if (!isShell(event.sender) || paneToolbarWatch === null) return;
    if (box !== null && !isBounds(box)) return;
    paneToolbarWatch.setTrigger(box as ContentBounds | null);
  });
  ipcMain.on(IPC.paneToolbarWatchSet, (event, box: unknown) => {
    if (!isShell(event.sender) || paneToolbarWatch === null) return;
    if (box !== null && !isBounds(box)) return;
    paneToolbarWatch.setWatch(box as ContentBounds | null);
  });
  ipcMain.handle(IPC.cursorPoint, (event): CursorPoint | null => {
    if (!isShell(event.sender) || shellWindow === null) return null;
    return cursorPoint(shellWindow);
  });
  ipcMain.handle(IPC.screenshot, (event, request: unknown) => {
    if (!isShell(event.sender) || event.senderFrame !== event.sender.mainFrame) throw new Error("Screenshots are shell-only.");
    if (!isScreenshotRequest(request)) throw new Error("That is not a screenshot request.");
    return screenshots.request(request);
  });
  ipcMain.handle(IPC.localApps, (event) => {
    if (!isShell(event.sender) || event.senderFrame !== event.sender.mainFrame) throw new Error("Local apps are shell-only.");
    return localApps.list();
  });
  ipcMain.on(IPC.shellStateSet, (event, state: unknown) => {
    if (!isShell(event.sender) || !isShellState(state)) return;
    const switcherEnded = shellState.tabSwitcherOpen && !state.tabSwitcherOpen;
    const veilChanged = shellState.veiled !== state.veiled;
    shellState = state;
    shellStateReported = true;
    if (switcherEnded) {
      tabSwitcher.reset();
      clearTabSwitcherHold();
      browser?.endTabSwitcher();
      // Unless something else took over the overlay (⌘T went on to the
      // address bar), the page now in front gets the keyboard back.
      if (!state.veiled && !state.settingsOpen) browser?.focusPageAfterOverlay();
    }
    // The sidebar's column came or went (compact, or put away for a desk): the traffic lights follow it.
    applyWindowButtons();
    syncSidebarEntryWatch();
    if (findLayer !== null) findLayer.setVeiled(state.veiled);
    notchLayer?.setVeiled(state.veiled);
    notchButtonsLayer?.setVeiled(state.veiled);
    notchFanLayer?.setVeiled(state.veiled);
    // The glass under the nub follows the nub's view off and back on: said here, since the shell's word about the nub
    // — the same nub as before the veil — no longer puts everything again (skip-repeat-nub-frames).
    if (veilChanged) syncDeskGlass();
    deskBarView?.setVeiled(state.veiled);
    shelfLayer?.setVeiled(state.veiled);
    pipLayer?.setVeiled(state.veiled);
    // An extension's panel is never over the shell's sheets, ⌘L or Settings (its veil).
    extensions?.reveil();
    syncBookmarkLayer();
    // A utility view the screenshot selector (or the shortcut sheet) veiled is back: its field has the keyboard again.
    settleUtilityKeyboard();
    settlePromptKeyboard();
  });
  // ── The drag layer: shell → main → layer, and the samples back ──────────
  ipcMain.on(IPC.dragCaptureSet, (event, cursor: unknown) => {
    if (!isShell(event.sender)) return;
    setDragCapture(
      cursor === null ? null : isDragCursor(cursor) ? cursor : "col-resize",
    );
  });
  ipcMain.on(IPC.tabDragVisualSet, (event, visual: unknown) => {
    if (!isShell(event.sender) || dragLayer === null) return;
    dragLayer.send(
      IPC.tabDragVisualChanged,
      visual === null || isTabDragVisual(visual) ? visual : null,
    );
  });
  ipcMain.on(IPC.dragSample, (event, sample: unknown) => {
    if (chromeViewOf(event.sender) !== "drag" || !isDragSample(sample)) return;
    if (shellWindow === null || shellWindow.isDestroyed()) return;
    shellWindow.webContents.send(IPC.dragSample, sample);
  });
  ipcMain.handle(
    IPC.runStart,
    (_event, intent: unknown, attachments: unknown, options: unknown) =>
      requireRuns().start(
        requireString(intent, "intent"),
        requireAttachments(attachments),
        turnOptions(options),
      ),
  );
  ipcMain.handle(
    IPC.runMessage,
    (_event, content: unknown, attachments: unknown, options: unknown) =>
      requireRuns().message(
        requireString(content, "content"),
        requireAttachments(attachments),
        turnOptions(options),
      ),
  );
  ipcMain.handle(
    IPC.runAnswer,
    (_event, questionId: unknown, answer: unknown) =>
      requireRuns().answerQuestion(
        requireString(questionId, "questionId"),
        requireString(answer, "answer"),
      ),
  );
  ipcMain.handle(IPC.runInterrupt, () => requireRuns().interrupt());
  ipcMain.handle(IPC.runRetry, () => requireRuns().retry());
  ipcMain.handle(IPC.runApprove, (_event, approvalId: unknown) =>
    requireRuns().approve(requireString(approvalId, "approvalId")),
  );
  ipcMain.handle(IPC.runReject, (_event, approvalId: unknown) =>
    requireRuns().reject(requireString(approvalId, "approvalId")),
  );
  ipcMain.handle(IPC.runTakeControl, () => requireRuns().takeControl());
  ipcMain.handle(IPC.runReleaseControl, () => requireRuns().releaseControl());
  ipcMain.handle(IPC.runRevoke, () => requireRuns().revoke());
  ipcMain.handle(IPC.threadOpen, (_event, runId: unknown) =>
    requireRuns().openThread(requireString(runId, "runId")),
  );
  ipcMain.handle(IPC.threadNew, () => requireRuns().newThread());
  ipcMain.handle(IPC.threadDelete, (_event, runId: unknown) =>
    requireRuns().deleteThread(requireString(runId, "runId")),
  );
  ipcMain.handle(IPC.evidenceGet, () => requireRuns().evidence());
  ipcMain.handle(
    IPC.feedbackSubmit,
    (event, input: unknown): Promise<FeedbackOutcome> => {
      if (!isShell(event.sender))
        return Promise.resolve({
          ok: false,
          error: "Feedback is sent from the console.",
        });
      const active = requireBrowser().activeTab();
      return submitFeedback(input, {
        app: appBuild(),
        browser: {
          activeTab:
            active === null ? null : { url: active.url, title: active.title },
          tabCount: requireBrowser().tabs().length,
        },
        run: runs?.snapshot() ?? null,
      });
    },
  );
  ipcMain.handle(IPC.settingsGet, () => shownSettings(requireSettings().get()));
  ipcMain.handle(IPC.aiStatusGet, (event) => {
    if (!isShell(event.sender)) throw new Error("not the shell");
    return aiProviderStatus();
  });
  ipcMain.handle(IPC.aiUsageGet, (event) => {
    if (!isShell(event.sender)) throw new Error("not the shell");
    // An anonymous account has a meter too: its allowance is the cap it reports.
    return auth === null || !auth.modelsAvailable() ? null : auth.controlClient().aiUsage();
  });
  // (Answered as the views were just told them — shownSettings: the shell keeps the answer as its settings, after
  // the event, and the two should not differ by a theme's accent. What is drawn never did: ThemeRuntime listens to
  // the event alone.)
  ipcMain.handle(IPC.settingsUpdate, (_event, patch: unknown) =>
    shownSettings(requireSettings().update(patch)),
  );
  ipcMain.handle(IPC.settingsReset, () => shownSettings(requireSettings().reset()));
  ipcMain.handle(IPC.memoryGet, () => requireMemory().snapshot());
  ipcMain.handle(IPC.memoryAdd, (_event, input: unknown) => {
    const sanitized = sanitizeMemoryAddInput(input);
    if (sanitized === null) throw new Error("a memory needs content");
    return requireMemory().add(sanitized, USER_MEMORY_SOURCE);
  });
  ipcMain.handle(IPC.memoryUpdate, (_event, id: unknown, patch: unknown) =>
    requireMemory().update(
      requireString(id, "id"),
      sanitizeMemoryUpdateInput(patch),
      USER_MEMORY_SOURCE,
    ),
  );
  ipcMain.handle(IPC.memoryForget, (_event, id: unknown, reason: unknown) =>
    requireMemory().forget(
      requireString(id, "id"),
      requireString(reason, "reason").slice(0, MAX_MEMORY_REASON),
      USER_MEMORY_SOURCE,
    ),
  );
  ipcMain.handle(IPC.memoryRestore, (_event, id: unknown) =>
    requireMemory().restore(requireString(id, "id")),
  );
  ipcMain.handle(IPC.memoryReview, (_event, id: unknown, decision: unknown) => {
    if (decision !== "approved" && decision !== "declined")
      throw new Error("decision must be approved or declined");
    return requireMemory().review(requireString(id, "id"), decision);
  });
  ipcMain.handle(IPC.memoryForgetAll, () =>
    requireMemory().forgetAll("Forgotten from Settings", USER_MEMORY_SOURCE),
  );
  ipcMain.handle(IPC.remindersGet, () => requireReminders().snapshot());
  ipcMain.handle(IPC.reminderAdd, (_event, input: unknown) => {
    const sanitized = sanitizeReminderInput(input);
    if (sanitized === null)
      throw new Error(
        "A reminder needs a schedule and something to say or do.",
      );
    return requireReminders().add(sanitized, USER_REMINDER_SOURCE);
  });
  ipcMain.handle(IPC.reminderUpdate, (_event, id: unknown, patch: unknown) =>
    requireReminders().update(
      requireString(id, "id"),
      sanitizeReminderPatch(patch),
      USER_REMINDER_SOURCE,
    ),
  );
  ipcMain.handle(IPC.reminderCancel, (_event, id: unknown) =>
    requireReminders().cancel(requireString(id, "id"), USER_REMINDER_SOURCE),
  );
  ipcMain.handle(IPC.reminderDelete, (_event, id: unknown) => {
    requireReminders().remove(requireString(id, "id"));
  });
  ipcMain.handle(IPC.reminderRunNow, async (_event, id: unknown) => {
    requireReminders().fireNow(requireString(id, "id"));
    await reminderScheduler?.tick();
  });
  ipcMain.handle(IPC.reminderAcknowledge, (_event, ids: unknown) => {
    if (ids === "all") return requireReminders().acknowledge("all");
    if (!Array.isArray(ids)) throw new Error('ids must be a list or "all"');
    return requireReminders().acknowledge(
      ids.map((id) => requireString(id, "id")),
    );
  });
  ipcMain.handle(
    IPC.reminderSnooze,
    (_event, occurrenceId: unknown, minutes: unknown) => {
      if (
        typeof minutes !== "number" ||
        !Number.isFinite(minutes) ||
        minutes < 1 ||
        minutes > 60 * 24 * 7
      ) {
        throw new Error("snooze minutes must be between 1 and a week");
      }
      return requireReminders().snooze(
        requireString(occurrenceId, "occurrenceId"),
        minutes,
        USER_REMINDER_SOURCE,
      );
    },
  );
  // ── Artifacts: the pages the agent built (@pistachio/shell-contracts/artifacts) ─
  // What they hold is the person's own; only the shell lists them.
  ipcMain.handle(IPC.artifactsGet, (event) => {
    if (!isShell(event.sender)) throw new Error("The artifact library is shell-only.");
    return artifacts?.listing() ?? [];
  });
  // ── Bookmarks: the store, the capture, and the card (@pistachio/shell-contracts/bookmarks) ─
  ipcMain.handle(IPC.bookmarksGet, () => requireBookmarks().snapshot());
  ipcMain.handle(IPC.bookmarkTab, (_event, tabId: unknown) =>
    requireBookmarkService().captureTab(
      typeof tabId === "string" && tabId !== "" ? tabId : undefined,
    ),
  );
  ipcMain.handle(IPC.bookmarkAdd, (_event, input: unknown) => {
    const sanitized = sanitizeBookmarkInput(input);
    if (sanitized === null) throw new Error("A bookmark needs a web address.");
    return requireBookmarkService().create(sanitized, {
      kind: "user",
      runId: null,
    });
  });
  ipcMain.handle(IPC.bookmarkUpdate, (_event, id: unknown, patch: unknown) =>
    requireBookmarks().update(
      requireString(id, "id"),
      sanitizeBookmarkPatch(patch),
    ),
  );
  ipcMain.handle(IPC.bookmarkDelete, (_event, id: unknown) => {
    const target = requireString(id, "id");
    const service = requireBookmarkService();
    if (service.toast()?.id === target) service.dismissToast();
    requireBookmarks().remove(target);
  });
  ipcMain.handle(IPC.bookmarkRefresh, (_event, id: unknown) =>
    requireBookmarkService().refresh(requireString(id, "id")),
  );
  ipcMain.handle(IPC.bookmarkToastGet, () => bookmarkService?.toast() ?? null);
  ipcMain.on(IPC.bookmarkToastDismiss, () => bookmarkService?.dismissToast());
  ipcMain.on(IPC.bookmarkToastResize, (event, height: unknown) => {
    if (chromeViewOf(event.sender) !== "bookmark") return;
    if (typeof height !== "number" || !Number.isFinite(height)) return;
    const next = Math.round(Math.min(720, Math.max(64, height)));
    if (next === bookmarkToastHeight) return;
    bookmarkToastHeight = next;
    syncBookmarkLayer();
  });
  // ── The notice stack: shell → main → view, and the view's clicks back ────
  ipcMain.on(IPC.noticesSet, (event, frame: unknown) => {
    if (!isShell(event.sender) || !isNoticeFrame(frame)) return;
    noticeLayer?.setFrame(frame);
  });
  ipcMain.handle(IPC.noticesGet, () => noticeLayer?.state() ?? EMPTY_NOTICE_STACK);
  ipcMain.on(IPC.noticeViewResize, (event, height: unknown) => {
    if (chromeViewOf(event.sender) !== "notice") return;
    if (typeof height !== "number" || !Number.isFinite(height)) return;
    noticeLayer?.resize(height);
  });
  ipcMain.on(IPC.noticeViewFootprint, (event, footprint: unknown) => {
    if (chromeViewOf(event.sender) !== "notice" || (footprint !== null && !isNoticeFootprint(footprint))) return;
    noticeLayer?.footprint(footprint);
  });
  ipcMain.on(IPC.deskBarViewSet, (event, place: unknown) => {
    if (!isShell(event.sender) || (place !== null && !isDeskBarViewPlace(place))) return;
    deskBarView?.place(place);
  });
  ipcMain.on(IPC.deskNotchSet, (event, frame: unknown) => {
    if (!isShell(event.sender) || (frame !== null && !isDeskNotchFrame(frame))) return;
    // The shell says the nub again as it stands — both its stage's resize watch and the window's say each step of a
    // resize — and the views' boxes, the nub views' frames and the glass would all be put again as they are: what else
    // moves them (the veil, a view stacked over the nub, the appearance) puts them itself.
    const text = skipRepeatNubFrames || probeEnabled() ? JSON.stringify(frame) : "";
    const same = text === deskNotchText && deskNotch !== null && frame !== null;
    if (probeEnabled()) probeCount(same ? "deskNotch.same" : "deskNotch.changed");
    if (skipRepeatNubFrames && same) return;
    deskNotchText = text;
    deskNotchShell = frame;
    const placed = followedNotch(frame, shellWindow);
    // (The switch: where the window's resize has already put the views, a word that says the same lays nothing again.)
    if (resizeMainGeometry && placed !== null && deskNotch !== null && placed.for !== undefined && sameNotchPlace(placed, deskNotch)) {
      deskNotch = placed;
      return;
    }
    deskNotch = placed;
    applyDeskNotch();
  });
  // (The nub's picture reads the nub it paints, which it keeps while the view is away.)
  ipcMain.handle(IPC.deskNotchGet, (event) => (deskGlass !== null && event.sender.id === deskGlass.picture?.id ? deskGlass.frame : deskNotchFor(chromeViewOf(event.sender))));
  ipcMain.on(IPC.deskNotchDrawn, (event) => {
    if (notchLayer === null || !notchLayer.owns(event.sender) || notchDrawn) return;
    notchDrawn = true;
    applyDeskNotch();
  });
  ipcMain.on(IPC.deskNotchInput, (event, input: unknown) => {
    const from = chromeViewOf(event.sender);
    if ((from !== "notch" && from !== "notch-buttons" && from !== "notch-fan") || !isDeskNotchInput(input)) return;
    if (shellWindow === null || shellWindow.isDestroyed()) return;
    // A press puts the keyboard in the Bar's field, which is the shell's — and one of the pill's buttons pressed, as the
    // view draws them over a live page, leaves the keys the shell's, not this view's. A droplet of the nub's menu
    // pressed there too: the prompt's and the microphone's bring out the field, the keyboard in it.
    if (input === "press" || (typeof input === "object" && ("bar" in input || "menu" in input))) shellWindow.webContents.focus();
    shellWindow.webContents.send(IPC.deskNotchInput, input);
  });
  ipcMain.on(IPC.deskShelfSet, (event, frame: unknown) => {
    if (!isShell(event.sender) || (frame !== null && !isDeskShelfFrame(frame))) return;
    deskShelf = frame;
    applyDeskShelf();
  });
  ipcMain.handle(IPC.deskShelfGet, () => deskShelf);
  ipcMain.on(IPC.deskShelfInput, (event, input: unknown) => {
    if (chromeViewOf(event.sender) !== "shelf" || !isDeskShelfInput(input)) return;
    if (shellWindow === null || shellWindow.isDestroyed()) return;
    shellWindow.webContents.send(IPC.deskShelfInput, input);
  });
  ipcMain.on(IPC.deskPipSet, (event, frame: unknown) => {
    if (!isShell(event.sender) || (frame !== null && !isDeskPipFrame(frame))) return;
    deskPip = frame;
    applyDeskPip();
  });
  ipcMain.handle(IPC.deskPipGet, () => deskPip);
  ipcMain.on(IPC.deskPipInput, (event, input: unknown) => {
    if (chromeViewOf(event.sender) !== "pip" || !isDeskPipInput(input) || (input.type === "control" && !isMediaControl(input.control))) return;
    if (shellWindow === null || shellWindow.isDestroyed()) return;
    if (input.type === "grab" && !deskPipPress.grab(input)) return;
    shellWindow.webContents.send(IPC.deskPipInput, input);
  });
  ipcMain.on(IPC.noticeEvent, (event, noticeEvent: unknown) => {
    if (chromeViewOf(event.sender) !== "notice" || !isNoticeEvent(noticeEvent)) return;
    if (shellWindow === null || shellWindow.isDestroyed()) return;
    shellWindow.webContents.send(IPC.noticeEvent, noticeEvent);
  });
  ipcMain.on(IPC.bookmarksOpen, (_event, bookmarkId: unknown, entityId: unknown) => {
    bookmarkService?.dismissToast();
    // From a save's card: the Watchtower entry the page was filed under.
    if (typeof entityId === "number" && Number.isSafeInteger(entityId) && entityId > 0) {
      sendShellCommand({ type: "openWatchtower", entityId });
      return;
    }
    sendShellCommand({
      type: "openBookmarks",
      ...(typeof bookmarkId === "string" && bookmarkId !== ""
        ? { bookmarkId }
        : {}),
    });
  });
  ipcMain.handle(IPC.browsingDataClear, async () => {
    // (Named once: the Profile in front may be another by the time its storage is gone.)
    const name = spacePartition(requireBrowser().activeSpaceId());
    const partition = session.fromPartition(name);
    await partition.clearStorageData();
    await partition.clearCache();
    forgetLearnedOrigins(name);
  });
  ipcMain.handle(
    IPC.appInfo,
    (): AppInfo => ({
      ...appBuild(),
      userDataPath: app.getPath("userData"),
    }),
  );
  // ── Account, devices, sync, egress, cloud, channels (§10.5) ─────────────
  // Getters answer before sign-in and under PISTACHIO_E2E; every mutation is
  // shell-only. sync/workspaceSync/cloud/channels go through the seam in
  // main/feature-handlers.ts; account/devices/egress are wired here.
  const shellOnly = (event: Electron.IpcMainInvokeEvent, what: string): void => {
    if (!isShell(event.sender)) throw new Error(`${what} is shell-only`);
  };
  const requireAuth = (): AuthService => {
    if (auth === null) throw new Error(accountState().error ?? "Account features are off in this run.");
    return auth;
  };
  ipcMain.handle(IPC.accountGet, () => accountState());
  ipcMain.handle(IPC.accountSignUp, (event, email: unknown, password: unknown) => {
    shellOnly(event, "sign-up");
    return requireAuth().signUp(requireString(email, "email"), requireString(password, "password"));
  });
  ipcMain.handle(IPC.accountSignIn, (event, email: unknown, password: unknown) => {
    shellOnly(event, "sign-in");
    return requireAuth().signIn(requireString(email, "email"), requireString(password, "password"));
  });
  ipcMain.handle(IPC.accountEnroll, (event) => {
    shellOnly(event, "enroll");
    return requireAuth().enroll();
  });
  ipcMain.handle(IPC.accountSignOut, (event) => {
    shellOnly(event, "sign-out");
    return requireAuth().signOut();
  });
  ipcMain.handle(IPC.accountChangePassword, (event, current: unknown, next: unknown) => {
    shellOnly(event, "changing the password");
    return requireAuth().changePassword(
      requireString(current, "currentPassword"),
      requireString(next, "newPassword"),
    );
  });
  ipcMain.handle(IPC.accountRecoveryCode, (event) => {
    shellOnly(event, "the recovery code");
    return requireAuth().recoveryCode();
  });
  ipcMain.handle(IPC.devicesList, async () => (auth === null ? [] : auth.listDevices().catch(() => [])));
  ipcMain.handle(IPC.devicesRename, (event, deviceId: unknown, name: unknown) => {
    shellOnly(event, "renaming a device");
    return requireAuth().renameDevice(requireString(deviceId, "deviceId"), requireString(name, "name"));
  });
  ipcMain.handle(IPC.devicesRevoke, (event, deviceId: unknown) => {
    shellOnly(event, "revoking a device");
    return requireAuth().revokeDevice(requireString(deviceId, "deviceId"));
  });
  ipcMain.handle(IPC.devicesConfirmCloud, (event) => {
    shellOnly(event, "confirming the cloud device");
    return requireAuth().confirmCloudDevice();
  });
  ipcMain.handle(IPC.syncStatus, () => featureHandlers.sync.status());
  ipcMain.handle(IPC.syncOriginInfo, (_event, spaceId: unknown, host: unknown) =>
    featureHandlers.sync.originInfo(requireString(spaceId, "spaceId"), requireString(host, "host")),
  );
  ipcMain.handle(IPC.syncSetOriginOverride, (event, spaceId: unknown, host: unknown, override: unknown) => {
    shellOnly(event, "a sync override");
    if (override !== null && override !== "sync" && override !== "never") throw new Error("invalid override");
    return featureHandlers.sync.setOriginOverride(
      requireString(spaceId, "spaceId"),
      requireString(host, "host"),
      override as SyncOriginOverride | null,
    );
  });
  ipcMain.handle(IPC.syncRollbackOrigin, (event, spaceId: unknown, host: unknown) => {
    shellOnly(event, "a rollback");
    return featureHandlers.sync.rollbackOrigin(requireString(spaceId, "spaceId"), requireString(host, "host"));
  });
  ipcMain.handle(IPC.syncRetry, (event) => {
    shellOnly(event, "a sync retry");
    return featureHandlers.sync.retry();
  });
  ipcMain.handle(IPC.workspaceSyncGet, () => featureHandlers.workspaceSync.status());
  ipcMain.handle(IPC.workspaceSyncRun, (event, action: unknown) => {
    shellOnly(event, "workspace sync");
    if (typeof action !== "object" || action === null || typeof (action as { kind?: unknown }).kind !== "string")
      throw new Error("invalid workspace sync action");
    return featureHandlers.workspaceSync.run(action as WorkspaceSyncAction);
  });
  ipcMain.handle(IPC.egressStatus, () => egressStatus());
  ipcMain.handle(IPC.egressSetSpacePolicy, async (event, spaceId: unknown, policy: unknown) => {
    shellOnly(event, "the egress policy");
    const id = requireString(spaceId, "spaceId");
    if (!isSpaceEgressPolicy(policy)) throw new Error("invalid egress policy");
    if (egress !== null) return egress.setSpacePolicy(id, policy);
    if (requireSpaces().setEgressPolicy(id, policy) === null) throw new Error("unknown Space");
    const status = egressStatus();
    publishEgressStatus(status);
    return status;
  });
  ipcMain.handle(IPC.egressBrowseDirect, (event, spaceId: unknown) => {
    shellOnly(event, "browsing direct");
    if (egress === null) return egressStatus();
    return egress.browseDirect(requireString(spaceId, "spaceId"));
  });
  ipcMain.handle(IPC.cloudStatus, () => cloudStatus());
  ipcMain.handle(IPC.cloudEnable, async (event, spaceId: unknown) => {
    shellOnly(event, "enabling the cloud browser");
    await requireAuth().enableCloud(requireString(spaceId, "spaceId"));
    return cloudStatus();
  });
  ipcMain.handle(IPC.cloudDisable, async (event, spaceId: unknown) => {
    shellOnly(event, "disabling the cloud browser");
    await requireAuth().disableCloud(requireString(spaceId, "spaceId"));
    return cloudStatus();
  });
  ipcMain.handle(IPC.cloudStartRun, async (event, request: unknown) => {
    shellOnly(event, "a cloud run");
    if (typeof request !== "object" || request === null) throw new Error("invalid run request");
    const raw = request as Record<string, unknown>;
    const input: CloudStartRunRequest = {
      intent: requireString(raw["intent"], "intent"),
      ...(typeof raw["spaceId"] === "string" ? { spaceId: raw["spaceId"] } : {}),
      ...(typeof raw["startUrl"] === "string" ? { startUrl: raw["startUrl"] } : {}),
      ...(raw["attachments"] === undefined ? {} : { attachments: requireAttachments(raw["attachments"]) }),
    };
    const started = await featureHandlers.cloud.startRun(input);
    // Asked from a space's Bar: that space's conversation from now (RunHub.cloudStarted), wherever the person is by
    // the time control has made it.
    const groupId = raw["groupId"];
    if (typeof groupId === "string" && groupId !== "") runs?.cloudStarted(started.runId, groupId);
    return started;
  });
  ipcMain.handle(IPC.cloudLiveOpen, async (event, runId: unknown) => {
    shellOnly(event, "the live view");
    await featureHandlers.cloud.liveOpen(requireString(runId, "runId"));
    return cloudStatus();
  });
  ipcMain.handle(IPC.cloudLiveClose, (event) => {
    shellOnly(event, "the live view");
    return featureHandlers.cloud.liveClose();
  });
  ipcMain.on(IPC.cloudLiveInput, (event, input: unknown) => {
    if (!isShell(event.sender)) return;
    if (typeof input !== "object" || input === null || typeof (input as { t?: unknown }).t !== "string") return;
    featureHandlers.cloud.liveInput(input as CloudLiveInput);
  });
  ipcMain.handle(IPC.channelsList, () => featureHandlers.channels.list().catch(() => []));
  ipcMain.handle(IPC.channelsCreate, (event, request: unknown) => {
    shellOnly(event, "creating a channel");
    if (typeof request !== "object" || request === null) throw new Error("invalid channel request");
    const raw = request as Record<string, unknown>;
    const input: ChannelCreateRequest = {
      name: requireString(raw["name"], "name"),
      spaceId: requireString(raw["spaceId"], "spaceId"),
      ...(typeof raw["outboundUrl"] === "string" && raw["outboundUrl"] !== "" ? { outboundUrl: raw["outboundUrl"] } : {}),
    };
    return featureHandlers.channels.create(input);
  });
  ipcMain.handle(IPC.channelsDelete, (event, linkId: unknown) => {
    shellOnly(event, "deleting a channel");
    return featureHandlers.channels.delete(requireString(linkId, "linkId"));
  });
  ipcMain.handle(IPC.imessageGet, () =>
    auth === null || !auth.enrolled()
      ? { available: false, linked: false, phone: null, verifiedAt: null }
      : auth.controlClient().imessageLink(),
  );
  ipcMain.handle(IPC.imessageStart, (event, phone: unknown) => {
    shellOnly(event, "linking iMessage");
    return requireAuth().controlClient().startIMessageLink(requireString(phone, "phone"));
  });
  ipcMain.handle(IPC.imessageVerify, (event, challengeId: unknown, code: unknown) => {
    shellOnly(event, "verifying iMessage");
    return requireAuth().controlClient().verifyIMessageLink(
      requireString(challengeId, "challengeId"),
      requireString(code, "code"),
    );
  });
  ipcMain.handle(IPC.imessageUnlink, async (event) => {
    shellOnly(event, "unlinking iMessage");
    const control = requireAuth().controlClient();
    await control.unlinkIMessage();
    return control.imessageLink();
  });
  // ── Credential vault ────────────────────────────────────────────────
  // Values are opened on this side of the bridge with the Space key and
  // cross to the shell only on an explicit reveal or edit.
  const vault = new VaultService({
    control: () => requireAuth().controlClient(),
    spaceSecret: (spaceId) => deviceStore?.spaceSecret(spaceId) ?? null,
  });
  ipcMain.handle(IPC.credentialCaptureGet, (event, captureId: unknown) => {
    shellOnly(event, "loading a credential form");
    return requireAuth().controlClient().getCredentialCapture(requireString(captureId, "captureId"));
  });
  ipcMain.handle(IPC.credentialCaptureSubmit, (event, captureId: unknown, sealedPayload: unknown) => {
    shellOnly(event, "submitting encrypted credentials");
    const payload = requireString(sealedPayload, "sealedPayload");
    if (payload.length > 131_072) throw new Error("encrypted credential payload is too large");
    return requireAuth().controlClient().submitCredentialCapture(requireString(captureId, "captureId"), payload);
  });
  ipcMain.handle(IPC.vaultList, (event, spaceId: unknown) => {
    shellOnly(event, "reading the vault");
    return vault.list(requireString(spaceId, "spaceId"));
  });
  ipcMain.handle(IPC.vaultReveal, (event, spaceId: unknown, entryId: unknown) => {
    shellOnly(event, "revealing a vault entry");
    return vault.reveal(requireString(spaceId, "spaceId"), requireString(entryId, "entryId"));
  });
  ipcMain.handle(IPC.vaultSave, (event, spaceId: unknown, entryId: unknown, draft: unknown) => {
    shellOnly(event, "saving a vault entry");
    if (typeof draft !== "object" || draft === null) throw new Error("vault entry draft is required");
    return vault.save(
      requireString(spaceId, "spaceId"),
      entryId === null ? null : requireString(entryId, "entryId"),
      draft as VaultEntryDraft,
    );
  });
  ipcMain.handle(IPC.vaultDelete, (event, spaceId: unknown, entryId: unknown) => {
    shellOnly(event, "removing a vault entry");
    return vault.delete(requireString(spaceId, "spaceId"), requireString(entryId, "entryId"));
  });
  // ── Integrations (D29) ──────────────────────────────────────────────
  // The consent page opens as a tab of this browser — in the Space's own
  // session, so an account already signed in is one click — and the grant
  // is sealed on this side of the bridge before control ever sees it.
  const integrations = new IntegrationService({
    control: () => requireAuth().controlClient(),
    enrolled: () => auth?.enrolled() === true,
    spaceSecret: (spaceId) => deviceStore?.spaceSecret(spaceId) ?? null,
    openConsent: async (url, spaceId) => {
      // The Space being connected, not whichever one is showing: its cookie
      // jar is the account the person means, and it is where the grant is
      // sealed. Showing that Space first keeps the tab in front of them.
      const browser = requireBrowser();
      if (browser.activeSpaceId() !== spaceId) await browser.switchSpace(spaceId);
      const tabId = await browser.createTab(url, { spaceId, activate: true });
      sendShellCommand({ type: "closeSettings" });
      return () => {
        void requireBrowser().closeTab(tabId, { force: true }).catch(() => undefined);
        sendShellCommand({ type: "openSettings", section: "integrations" });
      };
    },
  });
  integrationService = integrations;
  ipcMain.handle(IPC.integrationProviders, () => integrations.providers());
  ipcMain.handle(IPC.integrationList, (event, spaceId: unknown) => {
    shellOnly(event, "listing integrations");
    return integrations.list(requireString(spaceId, "spaceId"));
  });
  ipcMain.handle(IPC.integrationConnect, (event, spaceId: unknown, provider: unknown, access: unknown) => {
    shellOnly(event, "connecting an integration");
    if (!isIntegrationProvider(provider)) throw new Error("unknown integration");
    if (!isIntegrationAccess(access)) throw new Error("unknown access level");
    // (A calendar connected is one an extension's signal can now read: §3.6.)
    return integrations.connect(requireString(spaceId, "spaceId"), provider, access).finally(() => extensions?.calendarChanged());
  });
  ipcMain.handle(IPC.integrationSetAccess, (event, spaceId: unknown, connectionId: unknown, access: unknown) => {
    shellOnly(event, "changing an integration");
    if (!isIntegrationAccess(access)) throw new Error("unknown access level");
    return integrations.setAccess(requireString(spaceId, "spaceId"), requireString(connectionId, "connectionId"), access);
  });
  ipcMain.handle(IPC.integrationDisconnect, (event, spaceId: unknown, connectionId: unknown) => {
    shellOnly(event, "disconnecting an integration");
    return integrations.disconnect(requireString(spaceId, "spaceId"), requireString(connectionId, "connectionId")).finally(() => extensions?.calendarChanged());
  });
  ipcMain.handle(IPC.integrationCalendarEvents, (event, spaceId: unknown, from: unknown, to: unknown) => {
    shellOnly(event, "reading the calendar");
    return integrations.calendarAgenda(requireString(spaceId, "spaceId"), requireString(from, "from"), requireString(to, "to"));
  });
  // ── Reports (docs/reports.md) ───────────────────────────────────────
  // The daily brief reads the same connections the home page's schedule
  // does, plus what this Mac already keeps: reminders, the archive, threads.
  // Under e2e the models stay off unless a spec asks for the live ones.
  const briefOffline = process.env["PISTACHIO_E2E"] === "1" && process.env["PISTACHIO_AGENT_LIVE"] !== "1";
  const briefs = new BriefService({
    userDataDir: app.getPath("userData"),
    enrolled: () => auth?.enrolled() === true,
    calendar: (spaceId, from, to) => integrations.calendarAgenda(spaceId, from, to),
    mail: (spaceId) => integrations.mailDigest(spaceId),
    reminders: () => reminders?.snapshot() ?? { reminders: [], occurrences: [] },
    watchtower: {
      settings: () => watchtower?.settings() ?? DEFAULT_WATCHTOWER_SETTINGS,
      request: (spaceId, request) => (watchtower === null ? Promise.reject(new Error("the archive is not running")) : watchtower.request(spaceId, request)),
    },
    threads: (spaceId) => {
      const store = threads;
      if (store === null) return [];
      const since = Date.now() - 2 * 86_400_000;
      return store
        .list()
        .filter((thread) => Date.parse(thread.updatedAt) >= since)
        .slice(0, 12)
        // A thread belongs to the Space it ran in; one written before Spaces carried an id belongs to none.
        .filter((thread) => store.get(thread.runId)?.spaceId === spaceId)
        .map((thread) => ({ id: thread.runId, title: thread.title, updatedAt: thread.updatedAt, status: thread.status }));
    },
    decide: () => (briefOffline ? null : configuredIntentModel()),
    write: () => (briefOffline ? null : configuredBriefModel()),
    scripted: () => scriptedBriefMaterials(),
    onGenerated: (record) => briefScheduler?.generated(record),
    onError: (error) => console.error("[brief]", error),
  });
  // The brief's clock (docs/reports.md "The morning brief"). The shell makes
  // a due brief when there is one to ask — it has the to-dos — and main makes
  // it alone when there is not.
  const scheduler = new BriefScheduler({
    userDataDir: app.getPath("userData"),
    schedule: () => {
      const general = requireSettings().get().general;
      return { enabled: general.morningBrief, time: general.morningBriefTime };
    },
    // The Space store, not the window's controller: closing the last window
    // leaves the app running with no controller, and the brief is still due.
    spaceId: () => browser?.activeSpaceId() ?? spaces?.activeId() ?? null,
    hasBrief: (spaceId, date) => briefs.has(spaceId, date),
    generating: (spaceId) => briefs.generating(spaceId),
    askShell: (spaceId) => {
      const window = shellWindow;
      if (window === null || window.isDestroyed() || window.webContents.isLoading()) return false;
      sendShellCommand({ type: "prepareBrief", spaceId });
      return true;
    },
    generate: (spaceId) => briefs.generateFromLastLocal(spaceId),
    announce: announceBrief,
    onError: (error) => console.error("[brief]", error),
  });
  briefScheduler = scheduler;
  // A Mac asleep at the hour makes the brief on waking; turning the schedule on, or moving it earlier, is looked at at once.
  // (A Mac asleep at the hour makes the brief as it wakes: the same moments everything else is asked at.)
  mainClock.onLook("brief", () => scheduler.tick());
  requireSettings().onChange(() => scheduler.tick());
  ipcMain.handle(IPC.reports, (event, request: unknown) => {
    shellOnly(event, "reading the daily brief");
    return briefs.handle(request);
  });
  // ── Notes (@pistachio/shell-contracts/notes) ───────────────────────────
  ipcMain.handle(IPC.notes, (event, request: unknown) => {
    shellOnly(event, "the notes");
    return handleNoteRequest(request);
  });
  // ── Extensions (docs/extensions.md) ───────────────────────────────────────
  // The shell's word about them, and the slot of the open panel's card.
  ipcMain.handle(IPC.extensions, (event, request: unknown) => {
    shellOnly(event, "the extensions");
    if (extensions === null) throw new Error("Extensions are starting.");
    return extensions.request(request);
  });
  // ── The person's own AI plan (docs/ai-plans.md) ───────────────────────────
  // The shell's alone: a page never learns whether a plan is connected, nor starts a sign-in.
  ipcMain.handle(IPC.aiPlans, (event, request: unknown) => {
    shellOnly(event, "the AI plan");
    if (aiPlans === null) throw new Error("The AI plan is starting.");
    const parsed = parseAiPlanRequest(request);
    if (parsed === null) throw new Error("That is not a request about the AI plan.");
    return aiPlans.request(parsed);
  });
  ipcMain.on(IPC.extensionPanelBounds, (event, bounds: unknown) => {
    if (!isShell(event.sender) || (bounds !== null && !isBounds(bounds))) return;
    extensions?.setPanelBounds(bounds as ContentBounds | null);
  });
  // An extension context's call (the extension preload's one channel): who calls is read from the view and its
  // origin, never from the message; the answer is an ExtReply, never a throw.
  ipcMain.handle(EXT_CALL_CHANNEL, (event, method: unknown, args: unknown) =>
    extensions === null ? { ok: false, code: "UNAVAILABLE", message: "extensions are starting" } : extensions.call(event, method, args),
  );
  // A tab preload's frame, while an extension watches its page's input (docs/extensions.md §5 `input`): only to the
  // tap on that page, which checks the report's shape and drops what it does not expect.
  ipcMain.on(IPC.extensionInput, (event, message: unknown) => {
    extensions?.preloadInput(event, message);
  });
  /**
   * A shell-drawn page naming its own tab (docs/notes.md §4): the note's
   * title on its tab, where the static placeholder document could only say
   * "Notes". Refused for any other address — a page must not be able to
   * relabel the tab a person is reading.
   */
  ipcMain.handle(IPC.setTabTitle, (event, tabId: unknown, title: unknown) => {
    shellOnly(event, "naming a tab");
    const id = requireString(tabId, "tabId");
    const tab = requireBrowser().tab(id);
    const page = tab === null ? null : shellPageOf(tab.url);
    if (page === null) throw new Error("only a shell page may name its own tab");
    const wanted = typeof title === "string" ? title.replace(/\s+/gu, " ").trim().slice(0, MAX_NOTE_TITLE) : "";
    // (Empty: what its placeholder named it — a note "Notes", a terminal "Terminal".)
    requireBrowser().setShellPageTitle(id, wanted === "" ? shellPageTitle(page) : wanted);
  });
  // ── App updates (@pistachio/shell-contracts/updates) ────────────────────────────────────
  ipcMain.handle(IPC.updateGet, () => requireUpdates().state());
  ipcMain.handle(IPC.updateCheck, (event) =>
    isShell(event.sender) ? requireUpdates().check() : requireUpdates().state(),
  );
  ipcMain.handle(IPC.updateDownload, (event) =>
    isShell(event.sender) ? requireUpdates().download() : requireUpdates().state(),
  );
  ipcMain.on(IPC.updateInstall, (event) => {
    if (isShell(event.sender)) requireUpdates().install();
  });
  ipcMain.on(IPC.updateSnooze, (event, choice: unknown) => {
    if (isShell(event.sender) && isUpdateSnooze(choice)) requireUpdates().snooze(choice);
  });
  // ── What's new (@pistachio/shell-contracts/whats-new) ─────────────────────────────────
  ipcMain.handle(IPC.whatsNewGet, () => requireWhatsNew().state());
  ipcMain.on(IPC.whatsNewSeen, (event) => {
    if (isShell(event.sender)) requireWhatsNew().seen();
  });
  // ── First-run onboarding (@pistachio/shell-contracts/onboarding) ──────────────────────
  ipcMain.handle(IPC.browsersDetect, (event) =>
    isShell(event.sender) ? detectBrowsers() : [],
  );
  ipcMain.handle(IPC.browserImport, async (event, input: unknown) => {
    if (!isShell(event.sender)) throw new Error("import is shell-only");
    const requests = sanitizeBrowserImportRequests(input);
    if (requests === null)
      throw new Error("Choose at least one browser profile to bring over.");
    const spaceId = requireBrowser().activeSpaceId();
    // With the Space's proxy rules already in place (§10.3).
    const partition = await requireBrowser().prepareSpaceSession(spaceId);
    // One after another: profiles signed in to the same site both write its
    // cookies, and the order chosen decides which sign-in wins. Cookie
    // capture pauses for the bulk write (§10.2) and seeds what landed after.
    const results: BrowserImportResult[] = [];
    featureHandlers.lifecycle.beginBulkCookieWrite(spaceId);
    try {
      for (const request of requests) {
        const outcome = await importBrowserProfile(request, {
          session: partition,
        });
        if (outcome.entries.length > 0) {
          const shelf = requireSidebar();
          const state = shelf.get(spaceId);
          shelf.set(spaceId, {
            ...state,
            entries: [...state.entries, ...outcome.entries],
          });
        }
        results.push(outcome.result);
      }
    } finally {
      featureHandlers.lifecycle.endBulkCookieWrite(spaceId);
    }
    publish();
    return results;
  });
  ipcMain.handle(IPC.microphoneRequest, async (event) => {
    if (!isShell(event.sender)) return false;
    if (process.platform !== "darwin") return true;
    try {
      return await systemPreferences.askForMediaAccess("microphone");
    } catch {
      return false;
    }
  });
  ipcMain.handle(IPC.speechTranscribe, (event, input: unknown) => {
    if (!isShell(event.sender)) throw new Error("speech is shell-only");
    const { data, mediaType } = requireSpeechInput(input);
    return transcribeIntroduction(
      new Uint8Array(Buffer.from(data, "base64")),
      mediaType,
    );
  });
  ipcMain.handle(IPC.onboardingExtract, (event, transcript: unknown) => {
    if (!isShell(event.sender)) throw new Error("onboarding is shell-only");
    return extractIntake(
      requireString(transcript, "transcript").slice(0, MAX_INTRO_TRANSCRIPT),
    );
  });
  // Synchronous: the preload asks while the shell page loads, and the
  // renderer is blocked until `returnValue` is set — so it always is, even
  // for a sender that is not the shell or a store that is not ready.
  ipcMain.on(IPC.launchState, (event) => {
    let firstRun = false;
    let signedOut = false;
    try {
      firstRun = isShell(event.sender) && !requireSettings().get().onboarding.completed;
      signedOut = isShell(event.sender) && signInOwed();
    } catch (error) {
      console.error("[onboarding] could not read launch state", error);
    }
    event.returnValue = { firstRun, signedOut } satisfies ShellLaunchState;
  });
  ipcMain.handle(IPC.onboardingComplete, async (event, input: unknown) => {
    if (!isShell(event.sender)) throw new Error("onboarding is shell-only");
    const completion = sanitizeOnboardingCompletion(input);
    if (completion === null) throw new Error("nothing to finish");
    await completeOnboarding(completion);
  });
}

/**
 * Everything the wizard gathered, applied in one go: the introduction as
 * keyed memories (the same slots Settings → Memory edits), the first
 * Space named after its person, the chosen apps as favorites, the flag
 * that keeps the wizard from coming back, and the welcome tabs.
 */
async function completeOnboarding(
  completion: OnboardingCompletion,
): Promise<void> {
  const browser = requireBrowser();
  const memoryStore = requireMemory();
  const spaceId = browser.activeSpaceId();
  if (completion.name !== "") {
    memoryStore.add(
      {
        key: PROFILE_KEY.name,
        label: "Name",
        content: completion.name,
        kind: "static",
        bucket: "profile",
      },
      USER_MEMORY_SOURCE,
    );
  }
  if (completion.about !== "") {
    memoryStore.add(
      {
        key: PROFILE_KEY.about,
        label: "About",
        content: completion.about,
        kind: "static",
        bucket: "profile",
      },
      USER_MEMORY_SOURCE,
    );
  }
  for (const fact of completion.facts) {
    try {
      const key =
        fact.label !== null &&
        (fact.bucket === "location" || fact.bucket === "project")
          ? factKey(fact.bucket, fact.label)
          : null;
      memoryStore.add(
        {
          content: fact.content,
          bucket: fact.bucket,
          kind: fact.kind,
          label: fact.label,
          key,
        },
        USER_MEMORY_SOURCE,
      );
    } catch {
      // One refused fact (a secret, a clash) must not stop the rest.
    }
  }
  if (completion.spaceName !== null)
    requireSpaces().rename(spaceId, completion.spaceName);
  const shelf = requireSidebar();
  const state = shelf.get(spaceId);
  const taken = new Set(state.favorites.map((favorite) => favorite.url));
  const favorites: SidebarFavorite[] = [...state.favorites];
  // Catalog apps and sites typed in by hand, in the one order they were
  // picked — the order the wizard's preview showed them in.
  for (const pick of completion.favorites) {
    const appEntry = pick.kind === "app" ? favoriteApp(pick.id) : null;
    const site = pick.kind === "site" ? pick : appEntry === null ? null : { url: appEntry.url, title: appEntry.name };
    if (site === null || taken.has(site.url) || favorites.length >= MAX_FAVORITES) continue;
    taken.add(site.url);
    // A first icon for the grid: the site's own favicon replaces it the
    // moment its tab loads (SidebarStore.syncAnchor); until then a
    // catalog app should not sit there as a letter.
    favorites.push({
      id: randomUUID(),
      url: site.url,
      title: site.title,
      faviconUrl: seedFaviconUrl(site.url),
    });
  }
  shelf.set(spaceId, { ...state, favorites });
  // The web gate reads the account database. Finish that write before
  // dismissing this wizard; a failed save leaves setup open for retry.
  const accountCompletion = auth?.enrolled() === true
    ? await auth.controlClient().completeOnboarding()
    : null;
  if (completion.openWelcomeTabs) {
    for (const [index, tab] of WELCOME_TABS.entries()) {
      await browser.createTab(tab.url, { spaceId, activate: index === 0 });
    }
  }
  requireSettings().update({
    onboarding: { completed: true, completedAt: accountCompletion?.onboardingCompletedAt ?? new Date().toISOString() },
  });
  publish();
}

/** The favicon service's rendering of a catalog site, for a favorite whose page has not loaded yet. */
function seedFaviconUrl(url: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(url).host)}&sz=64`;
}

/** Where the welcome pages' videos live, if a directory for them exists (main/welcome-pages.ts). */
function welcomeAssetsDir(): string | null {
  const candidates = [
    process.env["PISTACHIO_WELCOME_ASSETS"],
    join(app.getAppPath(), "resources", "welcome"),
    join(app.getPath("userData"), "welcome"),
  ];
  return (
    candidates.find(
      (candidate): candidate is string =>
        candidate !== undefined && candidate !== "" && existsSync(candidate),
    ) ?? null
  );
}

/** A recording from the shell: base64 audio of a bounded size, and an audio media type. */
function requireSpeechInput(value: unknown): {
  data: string;
  mediaType: string;
} {
  if (typeof value !== "object" || value === null)
    throw new Error("no recording");
  const input = value as Record<string, unknown>;
  const data = input["data"];
  const mediaType = input["mediaType"];
  if (
    typeof data !== "string" ||
    data.length === 0 ||
    data.length > MAX_INTRO_AUDIO_BYTES * 1.4
  ) {
    throw new Error(
      "The recording is too long to send — keep it under a minute and a half.",
    );
  }
  if (
    typeof mediaType !== "string" ||
    !/^audio\/[\w.+-]+(;.*)?$/.test(mediaType)
  )
    throw new Error("not an audio recording");
  return { data, mediaType };
}

/**
 * Hand the pointer to the drag layer, or give it back. Unlike raising the
 * chrome, this leaves every tab view VISIBLE: the shell keeps re-reporting
 * its panes as the drag goes and main tracks the views to them, so the pages
 * reflow live instead of stretching a still (@pistachio/shell-contracts/chrome).
 */
function setDragCapture(cursor: DragCursor | null): void {
  const layer = dragLayer;
  if (layer === null || shellWindow === null || shellWindow.isDestroyed())
    return;
  dragCaptureCursor = cursor;
  // A drag has the pointer: the hidden sidebar's edge brings nothing out meanwhile.
  syncSidebarEntryWatch();
  layer.send(IPC.dragCaptureChanged, cursor);
  if (cursor !== null) {
    // Above the tab views and sidebar: nothing else may take the pointer for
    // this gesture.
    layer.raise();
    layer.setShown(true);
    return;
  }
  layer.setShown(false);
  layer.send(IPC.tabDragVisualChanged, null);
  // A desk page grabbed with the grab key may never have heard its release — the layer took it.
  browser?.releaseDeskGrab();
  deskPipPress.end();
  // The pointerdown that ended over the layer left the keyboard there; a
  // A hidden utility view must never keep keyboard focus.
  if (layer.isFocused()) shellWindow.webContents.focus();
}

function isShell(sender: Electron.WebContents): boolean {
  return shellWindow !== null && sender.id === shellWindow.webContents.id;
}

/** The live share's host app (main/live/live-host-window.ts), while a share is live. */
function isLiveHost(sender: Electron.WebContents): boolean {
  return liveHost?.owns(sender) === true;
}

/**
 * The build, as the About box and a feedback report name it.
 *
 * Spelled out rather than `Pick<AppInfo, …>`: `AppInfo.electron` is optional
 * on the contract because a session host has no Electron to name, while a
 * feedback report from THIS process always does — and the report's own type
 * requires it. What the desktop reports is unchanged either way.
 */
function appBuild(): {
  version: string;
  electron: string;
  chrome: string;
  platform: string;
} {
  return {
    version: app.getVersion(),
    electron: process.versions.electron ?? "",
    chrome: process.versions.chrome ?? "",
    platform: `${process.platform} ${process.arch}`,
  };
}

/** Which chrome view a message came from, or null for anything else (the shell included). */
function chromeViewOf(sender: Electron.WebContents): ChromeViewId | null {
  if (dragLayer !== null && dragLayer.owns(sender))
    return dragLayer.id;
  if (findLayer !== null && findLayer.owns(sender))
    return findLayer.id;
  if (bookmarkLayer !== null && bookmarkLayer.owns(sender))
    return bookmarkLayer.id;
  if (noticeLayer !== null && noticeLayer.view.owns(sender))
    return noticeLayer.view.id;
  if (notchLayer !== null && notchLayer.owns(sender))
    return notchLayer.id;
  if (notchButtonsLayer !== null && notchButtonsLayer.owns(sender))
    return notchButtonsLayer.id;
  if (notchFanLayer !== null && notchFanLayer.owns(sender))
    return notchFanLayer.id;
  if (shelfLayer !== null && shelfLayer.owns(sender))
    return shelfLayer.id;
  if (pipLayer !== null && pipLayer.owns(sender))
    return pipLayer.id;
  return null;
}

function isBounds(value: unknown): value is ContentBounds {
  if (typeof value !== "object" || value === null) return false;
  const box = value as Record<string, unknown>;
  return (["x", "y", "width", "height"] as const).every(
    (key) => typeof box[key] === "number" && Number.isFinite(box[key]),
  );
}

function isGlanceIntentRequest(value: unknown): value is GlanceIntentRequest {
  if (typeof value !== "object" || value === null) return false;
  return isBounds((value as Record<string, unknown>)["source"]);
}

function isGlanceOpenRequest(value: unknown): value is GlanceOpenRequest {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Record<string, unknown>;
  return (
    typeof request["url"] === "string" &&
    typeof request["automatic"] === "boolean" &&
    isBounds(request["source"])
  );
}

function isShellGlanceOpenRequest(
  value: unknown,
): value is ShellGlanceOpenRequest {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Record<string, unknown>;
  return typeof request["url"] === "string" && isBounds(request["source"]);
}

function remindersPlaceholderHtml(): string {
  return `<!doctype html><meta charset="utf-8"><title>Reminders</title>
<style>body{font:15px/1.5 -apple-system,system-ui,sans-serif;color:#333;background:#f7f8f5;display:grid;place-items:center;height:100vh;margin:0}main{max-width:420px;text-align:center;padding:24px}h1{font-size:18px;margin:0 0 8px}p{margin:0;color:#666}kbd{font:inherit;padding:1px 6px;border:1px solid #ccc;border-radius:4px;background:#fff}</style>
<main><h1>Reminders</h1><p>Reminders are a page of Pistachio itself. Press <kbd>⌘⇧R</kbd> or choose Reminders from the toolbar.</p></main>`;
}

function bookmarksPlaceholderHtml(): string {
  return `<!doctype html><meta charset="utf-8"><title>Bookmarks</title>
<style>body{font:15px/1.5 -apple-system,system-ui,sans-serif;color:#333;background:#f7f8f5;display:grid;place-items:center;height:100vh;margin:0}main{max-width:420px;text-align:center;padding:24px}h1{font-size:18px;margin:0 0 8px}p{margin:0;color:#666}kbd{font:inherit;padding:1px 6px;border:1px solid #ccc;border-radius:4px;background:#fff}</style>
<main><h1>Bookmarks</h1><p>Bookmarks are a page of Pistachio itself. Press <kbd>⌘⇧B</kbd> or choose Bookmarks from the toolbar. Tap <kbd>⇧</kbd> twice on any page to save it.</p></main>`;
}

/** Where ⌘T lands when the renderer does not say: the configured page, or the home page. */
function newTabUrl(): string {
  const general = requireSettings().get().general;
  return general.newTab === "url" && general.newTabUrl !== ""
    ? general.newTabUrl
    : general.homeUrl;
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 8_192) {
    throw new Error(`${label} must be a non-empty string`);
  }
  return value;
}

/**
 * A dropped file arriving from the renderer. The renderer already refuses
 * anything larger, but this is the trust boundary, so the ceilings are
 * enforced here too — base64 costs ~4/3, plus room for the data: header.
 */
const MAX_ATTACHMENTS_PER_MESSAGE = 6;
const MAX_ATTACHMENT_URL_LENGTH = 6 * 1024 * 1024;

/** A console turn's options from the renderer; anything malformed is the default (page attached). */
function turnOptions(value: unknown): { page: boolean; groupId?: string } {
  const options = typeof value === "object" && value !== null ? (value as { page?: unknown; groupId?: unknown }) : {};
  // (The space whose Bar sent it: a message is that space's, though the person has gone on — RunHub.start.)
  return { page: options.page !== false, ...(typeof options.groupId === "string" && options.groupId !== "" ? { groupId: options.groupId } : {}) };
}

function requireAttachments(value: unknown): AgentAttachment[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error("attachments must be an array");
  if (value.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    throw new Error(
      `at most ${String(MAX_ATTACHMENTS_PER_MESSAGE)} attachments per message`,
    );
  }
  return value.map((entry): AgentAttachment => {
    if (typeof entry !== "object" || entry === null)
      throw new Error("attachment must be an object");
    const record = entry as Record<string, unknown>;
    const url = record["url"];
    if (
      typeof url !== "string" ||
      !url.startsWith("data:") ||
      url.length > MAX_ATTACHMENT_URL_LENGTH
    ) {
      throw new Error("attachment url must be a data: URL under 6 MB");
    }
    return {
      id: requireString(record["id"], "attachment id"),
      name: requireString(record["name"], "attachment name"),
      mediaType: requireString(record["mediaType"], "attachment mediaType"),
      url,
    };
  });
}

function requireIndex(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error("index must be a non-negative integer");
  }
  return value;
}

function requireSplitSide(value: unknown): SplitSide {
  if (
    value !== "left" &&
    value !== "right" &&
    value !== "top" &&
    value !== "bottom"
  )
    throw new Error("invalid split side");
  return value;
}

function requireSplitMode(value: unknown): SplitMode {
  if (
    value !== "single" &&
    value !== "vertical" &&
    value !== "horizontal" &&
    value !== "grid"
  ) {
    throw new Error("invalid split mode");
  }
  return value;
}

/**
 * The dev shell comes over HTTP from Vite, so its one load goes through the
 * network service — and a dev launch is when that service is likeliest to be
 * restarted under it. The dev Electron shares the installed app's "Pistachio
 * Safe Storage" Keychain item but not its signature, so macOS answers the
 * first read with a password prompt; while that is up the service stalls,
 * Chromium restarts it, and the pending load rejects with ERR_FAILED. Left
 * at that, the window stays empty for the life of the process and the only
 * way out is to relaunch. So the dev load is tried again until it lands. A
 * packaged shell loads from its own scheme and never takes this path.
 */
const DEV_SHELL_LOAD_ATTEMPTS = 20;
const DEV_SHELL_RETRY_MS = 1_500;
async function loadDevShell(window: BrowserWindow, url: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await window.loadURL(url);
      return;
    } catch (error) {
      if (attempt >= DEV_SHELL_LOAD_ATTEMPTS || window.isDestroyed()) throw error;
      console.warn(
        `The dev shell did not load (${error instanceof Error ? error.message : String(error)}); trying again.`,
      );
      await new Promise((resolve) => setTimeout(resolve, DEV_SHELL_RETRY_MS));
    }
  }
}

// package.json "productName" names the packaged app (and its userData dir)
// "Pistachio". A dev run keeps its historical "@pistachio/desktop" directory,
// so it never shares a profile or the single-instance lock with an installed
// build, and so an installed build can run beside `pnpm dev`.
if (!app.isPackaged)
  app.setPath(
    "userData",
    join(app.getPath("appData"), "@pistachio", "desktop"),
  );

// Tests point userData at a scratch directory so a run never reads or writes
// the person's real settings file.
const userDataOverride = process.env["PISTACHIO_USER_DATA"];
if (userDataOverride !== undefined && userDataOverride !== "")
  app.setPath("userData", userDataOverride);

/** Pages that died, hung, or were let go of a drag they never heard the end of (page-health.ts). */
const pageHealthLog = new PageHealthLog(join(app.getPath("userData"), "logs"));

// Two Chromium processes must never mutate the same persistent Space session.
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();

/**
 * A CONNECT proxy tunnels TCP only: with QUIC on, Chromium would race HTTP/3
 * over UDP straight past the identity gateway and leak the real IP (D13).
 * The switch only counts before app ready, so it is keyed off the raw
 * spaces.json here; a Space switched to identity later browses direct until
 * the next launch and says so (EgressStatus.restartRequired).
 */
const quicDisabledAtStartup =
  featureEnabled && spacesFileHasIdentitySpace(join(app.getPath("userData"), "spaces.json"));
if (quicDisabledAtStartup) app.commandLine.appendSwitch("disable-quic");
if (featureEnabled) {
  // WebRTC never learns the real address either: only proxied UDP, which a
  // CONNECT proxy has none of.
  app.on("web-contents-created", (_event, contents) => {
    // (The live share's room sets its own after this, as its window is made: docs/live-share.md §10.)
    contents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  });
}

/**
 * The Chromium lock alone does not keep that invariant: an orphaned run —
 * a dev server that died without its Electron — keeps the profile's
 * databases open, but its singleton socket lives in a temp directory the
 * OS may clean, so the next launch judges the lock stale, steals it, and
 * both processes mutate the same Space session. That is exactly the state
 * that leaves storage-hungry sites (x.com) hanging on their splash.
 *
 * So the winner of the Chromium lock also checks a pid file. A recorded
 * pid that is still alive *and* still an Electron is that unreachable
 * stray — unreachable, because a reachable one would have won the socket
 * race and this process would have quit above — and it is killed rather
 * than shared with. SIGKILL is safe here: Chromium's stores are
 * crash-safe, and the stray's helpers exit on their own once the browser
 * process dies.
 */
function reapStaleInstance(): void {
  const pidPath = join(app.getPath("userData"), "instance.pid");
  try {
    const recorded = Number.parseInt(readFileSync(pidPath, "utf8").trim(), 10);
    if (Number.isInteger(recorded) && recorded > 0 && recorded !== process.pid && process.platform !== "win32") {
      const command = execFileSync("ps", ["-o", "command=", "-p", String(recorded)], {
        encoding: "utf8",
      });
      if (command.includes("Electron")) {
        process.kill(recorded, "SIGKILL");
        console.warn(
          `Killed stray Pistachio instance ${String(recorded)} that was still holding this profile.`,
        );
      }
    }
  } catch {
    // No pid file, or the recorded process is gone: nothing to reap.
  }
  try {
    writeFileSync(pidPath, String(process.pid));
  } catch {
    // A profile that cannot record a pid still runs; the guard just lapses.
  }
}
if (hasSingleInstanceLock) {
  reapStaleInstance();
  app.on("will-quit", () => {
    learnedOrigins?.flush();
    const pidPath = join(app.getPath("userData"), "instance.pid");
    try {
      // Only this process's own registration is cleaned up: a successor
      // that already took over the file keeps its record.
      if (readFileSync(pidPath, "utf8").trim() === String(process.pid)) unlinkSync(pidPath);
    } catch {
      // Already gone.
    }
  });
}
app.on("second-instance", () => {
  if (shellWindow === null || shellWindow.isDestroyed()) return;
  if (shellWindow.isMinimized()) shellWindow.restore();
  shellWindow.show();
  shellWindow.focus();
});

/**
 * Links and files other apps open, Pistachio being the default web browser
 * (the http and https schemes, and the HTML files, electron-builder.yml
 * claims): a file — an .html file double-clicked in Finder — at its file:
 * address. A link that launches the app arrives before the window and its
 * tabs are up, so links wait until the launch's window is; one opened after
 * the window was closed brings a new one. Each opens as a tab of the
 * showing Space, in front.
 */
const pendingOpenUrls: string[] = [];
let openUrlsReady = false;
let openingUrls = false;
app.on("open-url", (event, url) => {
  event.preventDefault();
  if (!/^https?:/iu.test(url)) return;
  pendingOpenUrls.push(url);
  void openPendingUrls();
});
app.on("open-file", (event, path) => {
  event.preventDefault();
  pendingOpenUrls.push(pathToFileURL(path).href);
  void openPendingUrls();
});

async function openPendingUrls(): Promise<void> {
  if (!openUrlsReady || openingUrls) return;
  openingUrls = true;
  try {
    while (pendingOpenUrls.length > 0) {
      if (shellWindow === null || shellWindow.isDestroyed()) await createWindow();
      const url = pendingOpenUrls.shift()!;
      // (A file: address is only ever open-file's: a link's is http or https.)
      await requireBrowser().createTab(url, { activate: true, file: url.startsWith("file:") });
    }
    if (shellWindow === null || shellWindow.isDestroyed()) return;
    if (shellWindow.isMinimized()) shellWindow.restore();
    shellWindow.show();
    shellWindow.focus();
  } catch (error) {
    console.warn("Could not open a link from another app:", error);
  } finally {
    openingUrls = false;
  }
}

/** `<TEAM_ID>.<BUNDLE_ID>.webauthn`, matching entitlements.mac.plist. */
const DEFAULT_WEBAUTHN_ACCESS_GROUP =
  "PHSRT54C87.run.pistachio.desktop.webauthn";

function configurePlatformPasskeys(): boolean {
  if (process.platform !== "darwin") return false;
  // Packaged builds are signed with the keychain-access-groups entitlement in
  // entitlements.mac.plist, so they default to that group. Dev runs on the
  // unsigned stock Electron binary and stays opt-in via the env variable.
  const keychainAccessGroup =
    process.env["PISTACHIO_WEBAUTHN_ACCESS_GROUP"]?.trim() ||
    (app.isPackaged ? DEFAULT_WEBAUTHN_ACCESS_GROUP : "");
  if (keychainAccessGroup === "") return false;
  if (!/^[A-Za-z0-9.-]{3,255}$/.test(keychainAccessGroup)) {
    throw new Error(
      "PISTACHIO_WEBAUTHN_ACCESS_GROUP is not a valid keychain access group",
    );
  }
  app.configureWebAuthn({
    touchID: {
      keychainAccessGroup,
      promptReason: "sign in to $1",
    },
  });
  return true;
}

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return;
  touchIdConfigured = configurePlatformPasskeys();
  // The trusted shell has its own origin. Sites always run in native tab views.
  protocol.handle("pistachio-app", request => {
    const url = new URL(request.url);
    // A widget's document, served under a policy of its own (docs/notes.md
    // §5): the shell's page allows no inline script, and a frame made from
    // `srcdoc` would inherit that and run none of the widget. The whole
    // document is in the address; nothing is kept between the two.
    const frame = noteFrameDocument(url);
    if (frame !== null) {
      return new Response(frame, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": HTML_BLOCK_FRAME_CSP,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      });
    }
    const root = resolve(currentDir, "../renderer");
    const target = resolve(root, `.${decodeURIComponent(url.pathname)}`);
    const path = relative(root, target);
    // (The chrome views' pages are served from a host of their own under perfFlag "overlay-code-cache", ./chrome-view.ts.)
    const host = url.hostname === "shell" || (url.hostname === "chrome" && chromePagesOnAppScheme);
    if (!host || path.startsWith("..") || isAbsolute(path)) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(target).href);
  });
  protocol.handle("pistachio", (request) => {
    const url = new URL(request.url);
    const archived = browser ? watchtower?.respond(url, browser.activeSpaceId()) : null;
    if (archived) return archived;
    const spoken = readAloud.respond(url, request.headers);
    if (spoken !== null) return spoken;
    const read = reader.respond(url, request);
    if (read !== null) return read;
    const welcome = welcomePageResponse(url);
    if (welcome !== null) return welcome;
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
    if (url.host === "reminders") {
      // The page itself is chrome (the address opens it in place); this is
      // what a tab shows if something loads the address as a document.
      return new Response(remindersPlaceholderHtml(), {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (url.host === "bookmarks") {
      return new Response(bookmarksPlaceholderHtml(), {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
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
    return new Response("Not found", { status: 404 });
  });
  settings = new SettingsStore(app.getPath("userData"));
  // Read before anything else of this launch is written: an install whose walkthrough is done has run before, so
  // one with no record of the news came from a build older than the record, and is owed this build's.
  whatsNew = new WhatsNewService({
    userData: app.getPath("userData"),
    version: whatsNewVersion(app.getVersion()),
    ranBefore: settings.get().onboarding.completed,
    enabled: whatsNewEnabled(),
  });
  let desktopIcon = settings.get().appearance.desktopIcon;
  applyDesktopIcon(desktopIcon);
  settings.onChange((next) => {
    if (next.appearance.desktopIcon === desktopIcon) return;
    desktopIcon = next.appearance.desktopIcon;
    applyDesktopIcon(desktopIcon);
  });
  // Playwright starts every run from an empty userData; the wizard would
  // stand in front of every test. Only its own spec asks for it.
  if (
    process.env["PISTACHIO_E2E"] === "1" &&
    process.env["PISTACHIO_ONBOARDING"] !== "1" &&
    !settings.get().onboarding.completed
  ) {
    settings.update({ onboarding: { completed: true, completedAt: null } });
  }
  memory = new MemoryStore(app.getPath("userData"), {
    embedder: createMemoryEmbedder(),
    embeddingEnabled: settings.get().memory.enabled,
  });
  settings.onChange((next) => memory?.setEmbeddingEnabled(next.memory.enabled));
  reminders = new ReminderStore(app.getPath("userData"), {
    timezone: () => runs?.timezone() ?? "UTC",
  });
  const reminderSettings = settings;
  reminderScheduler = new ReminderScheduler(
    reminders,
    reminderExecutor(reminderSettings),
    {
      enabled: () => reminderSettings.get().reminders.enabled,
      onError: (error) => {
        console.error("[reminders]", error);
      },
    },
  );
  // Turning reminders back on looks at the clock at once.
  settings.onChange((next) => {
    if (next.reminders.enabled) void reminderScheduler?.tick();
  });
  // One clock (./main-clock.ts): what keeps time here is asked, not fired, and asked at the same moments.
  // A Mac that slept through a reminder's fire catches up on waking, not a tick later.
  mainClock.onLook("reminders", () => reminderScheduler?.tick());
  // The morning case: tabs went idle while the Mac slept, and Tidy should
  // not wait out another minute of the sweep to notice (docs/tab-tidy.md §3.1).
  mainClock.onLook("tidy", () => tabTidy?.sweep());
  // A space due back while the Mac slept is back as it wakes (docs/primitives.md §2: the clock asks, it is not told).
  mainClock.onLook("away", () => awaySpaces?.tick());
  // And an extension's trigger whose answer changed meanwhile is heard as it wakes (docs/primitives.md §3) — as is a
  // signal the Mac says the moment it changes (§3.6): the screen locked, the charger, a display. The rest are read at
  // each look.
  mainClock.onLook("triggers", () => extensions?.tickTriggers(), CLOCK_MOMENTS);
  // The one place the Mac is wired to it.
  powerMonitor.on("resume", () => mainClock.look("wake"));
  powerMonitor.on("unlock-screen", () => mainClock.look("unlock"));
  powerMonitor.on("lock-screen", () => mainClock.look("lock"));
  powerMonitor.on("on-ac", () => mainClock.look("power"));
  powerMonitor.on("on-battery", () => mainClock.look("power"));
  screen.on("display-added", () => mainClock.look("display"));
  screen.on("display-removed", () => mainClock.look("display"));
  artifacts = new ArtifactStore(app.getPath("userData"), { webUrl: artifactWebOrigin });
  notes = new NoteStore(app.getPath("userData"));
  // Extensions (docs/extensions.md): the registry, the bundled set and the dev folder, before the window whose tabs
  // may be an extension's pages.
  const extensionSettings = settings;
  extensions = new ExtensionService({
    userDataDir: app.getPath("userData"),
    homeDir: app.getPath("home"),
    isPackaged: app.isPackaged,
    appPath: app.getAppPath(),
    resourcesPath: process.resourcesPath,
    preload: join(currentDir, "../preload/extension.cjs"),
    settings: () => extensionSettings.get().extensions,
    setSettings: (patch) => void extensionSettings.update({ extensions: patch }),
    onSettingsChange: (listener) => extensionSettings.onChange(listener),
    notes: () => notes,
    screenshotFolder,
    shortcuts: () => extensionSettings.get().shortcuts,
    // Away spaces go with the window (startAwaySpaces): an extension reaches the two verbs the space's menu does.
    away: () => awaySpaces,
    // So does the verb that closes a space into the archive (startSpaceClosing), and the account's model for one question.
    closing: () => spaceClosing,
    // And the one that makes a space (startSpaceMaking): named, with its pages, behind what is in front.
    making: () => spaceMaking,
    complete: extensionComplete,
    ...(e2eTriggerClock() ?? {}),
    signals: extensionSignals(),
    // The accent an extension's theme sets for the space in front changed: every view that runs the theme is told.
    themeChanged: () => sendSettings?.(requireSettings().get()),
  });
  extensions.start();
  aiPlans = startAiPlans();
  groupContexts = new GroupContextStore(app.getPath("userData"), { convert: macDocumentConverter() });
  deskConversations = new DeskConversationStore(app.getPath("userData"));
  // A context's file no context names any more is kept a day, as a note's picture is.
  const sweepGroupBlobs = (): void => {
    try {
      const swept = groupContexts?.sweepOrphanBlobs() ?? 0;
      if (swept > 0) console.log(`[group-context] collected ${String(swept)} unreferenced file(s)`);
    } catch (error) {
      console.error("[group-context] could not collect unreferenced files", error);
    }
  };
  setTimeout(sweepGroupBlobs, NOTE_BLOB_SWEEP_DELAY_MS).unref();
  setInterval(sweepGroupBlobs, NOTE_BLOB_SWEEP_INTERVAL_MS).unref();
  // A picture an edit orphaned is collected a day later, not at once: ⌘Z puts
  // the image node back, and a blob taken the moment its last reference went
  // would come back as a broken box. Idle timers, unref'd, so a sweep never
  // holds the app open (the reminder and brief schedulers keep the same rule).
  const sweepNoteBlobs = (): void => {
    try {
      const swept = notes?.sweepOrphanBlobs() ?? [];
      if (swept.length > 0) console.log(`[notes] collected ${String(swept.length)} unreferenced image(s)`);
    } catch (error) {
      console.error("[notes] could not collect unreferenced images", error);
    }
  };
  setTimeout(sweepNoteBlobs, NOTE_BLOB_SWEEP_DELAY_MS).unref();
  setInterval(sweepNoteBlobs, NOTE_BLOB_SWEEP_INTERVAL_MS).unref();
  threads = new ThreadStore(app.getPath("userData"));
  setArtifactStore(artifacts);
  watchtower = new WatchtowerService(app.getPath("userData"), join(currentDir, "watchtower-worker.js"), () => browser?.watchtowerSources() ?? []);
  terminals = new TerminalService({
    hostPath: join(currentDir, "terminal-host.js"),
    stateDir: join(app.getPath("userData"), "terminal"),
    appVersion: app.getVersion(),
    locale: app.getLocale(),
    omitEnv: workspaceEnvironmentKeys,
  });
  const shieldsSettings = settings;
  shields = new ShieldsService({
    directory: join(app.getPath("userData"), "shields"),
    settings: () => shieldsSettings.get().shields,
    // Chromium's network stack: the system proxy applies, as it does to pages.
    fetch: (url, init) => net.fetch(url, { headers: init.headers, signal: init.signal }),
    workerPath: join(currentDir, "shields-worker.js"),
    // Specs never reach the list servers; they block with filters of their own.
    offline: process.env["PISTACHIO_E2E"] === "1" && process.env["PISTACHIO_SHIELDS_FETCH"] !== "1",
    topUrlFor: (contentsId) => browser?.topUrlFor(contentsId) ?? null,
    onPageChanged: (contentsId) => browser?.shieldsChanged(contentsId),
    // An identity Space's WebRTC may only go through the gateway (D13).
    webRtcFloor: () => (featureEnabled ? "proxied" : "default"),
  });
  settings.onChange((next) => shields?.applySettings(next.shields));
  await shields.start();
  bookmarks = new BookmarkStore(app.getPath("userData"));
  const bookmarkSettings = settings;
  // A saved page is kept in Watchtower for as long as its saved record
  // exists — deleted here or on another device, the page ages normally.
  const savedStore = bookmarks;
  const keptKeys = (): string[] => savedStore.all().map((saved) => bookmarkUrlKey(saved.url));
  watchtower.trackKept(keptKeys);
  let keptSync: NodeJS.Timeout | null = null;
  bookmarks.onChange(() => {
    if (keptSync !== null) clearTimeout(keptSync);
    keptSync = setTimeout(() => {
      keptSync = null;
      watchtower?.refreshKept();
    }, 2000);
  });
  bookmarkService = new BookmarkService({
    store: bookmarks,
    // A save is also a Watchtower save: the page's text kept, and what it
    // is about filed in the index (main/bookmarks.ts).
    archive: () => {
      const archive = watchtower;
      return archive === null
        ? null
        : {
            keep: (tabId, keptKey) => archive.keep(tabId, keptKey),
            file: (kept, entities) => archive.file(kept, entities),
            about: (spaceId, url) => archive.about(spaceId, url),
            rekeep: (kept, keptKey) => archive.rekeep(kept, keptKey),
          };
    },
    // Reached through the live browser, which comes and goes with the window.
    reader: () => {
      const live = browser;
      if (live === null) return null;
      return {
        activeTab: () => live.activeTab(),
        tab: (tabId) => live.tab(tabId),
        allTabs: () => live.allTabs(),
        capturePage: (tabId) => live.capturePage(tabId),
        fetchHtml: (url) => live.fetchPageHtml(url),
      };
    },
    useModel: () => bookmarkSettings.get().bookmarks.enrichWithModel,
    onToast: publishBookmarkToast,
  });
  sidebar = new SidebarStore(app.getPath("userData"));
  tabArchive = new TabArchiveStore(app.getPath("userData"), () => requireSettings().get().tabs.archiveRetentionDays);
  awayStore = new AwayStore(app.getPath("userData"));
  spaces = new SpaceStore(app.getPath("userData"));
  setWelcomeContext(() => ({
    name: memory?.profile().name ?? "",
    appearance: requireSettings().get().appearance,
    shortcuts: requireSettings().get().shortcuts,
    platform: process.platform === "darwin" ? "darwin" : "other",
    assetsDir: welcomeAssetsDir(),
    systemDark: nativeTheme.shouldUseDarkColors,
  }));
  tabSessions = new TabSessionStore(
    app.getPath("userData"),
    () =>
      new Set(
        requireSpaces()
          .all()
          .map((space) => space.id),
      ),
  );
  nativeTheme.on("updated", () => {
    if (shellWindow !== null && !shellWindow.isDestroyed())
      applyWindowMaterial(shellWindow, requireSettings().get());
    browser?.refreshAppearance();
  });
  // Account, egress, and the feature seam (docs/cloud-sync-design.md §10),
  // before the window so the `login` listener precedes the first page.
  if (featureEnabled) await initializeAccountServices();
  updates = new UpdateService({
    publish: (state) => {
      if (shellWindow !== null && !shellWindow.isDestroyed())
        shellWindow.webContents.send(IPC.updateChanged, state);
    },
    focusUpdates: async () => {
      // Checks outlive the last window on macOS; a click on the notification
      // then needs a window before there is anywhere to show the dialog.
      // createWindow resolves once the shell has loaded, so the command has a
      // listener. Asked for, the update's controls come up whatever the
      // screen: the shell's own offer waits for a free one, and an open
      // window may never be (shell-host's showUpdate).
      if (shellWindow === null || shellWindow.isDestroyed()) await createWindow();
      if (shellWindow === null || shellWindow.isDestroyed()) return;
      shellWindow.show();
      shellWindow.focus();
      sendShellCommand({ type: "showUpdate" });
    },
  });
  installMenu();
  // Before any handler: every `pistachio:*` message from a frame inside the shell, or from an extension's context, is
  // refused (docs/extensions.md §6.2, main/ipc-gate.ts).
  installIpcGate(ipcMain as unknown as GateIpc, {
    shellId: () => (shellWindow === null || shellWindow.isDestroyed() ? null : shellWindow.webContents.id),
    isExtension: (contentsId) => extensions?.isExtensionSender(contentsId) === true,
  });
  installIpc();
  await createWindow();
  openUrlsReady = true;
  void openPendingUrls();
  void reminderScheduler.start();
  briefScheduler?.start();
  updates.start();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// The open thread's last changes are still coalescing; write them before the process goes.
app.on("before-quit", (event) => {
  // A live share ends first, its guests told it ended rather than left with a host who vanished; then the quit goes on.
  if (liveShare?.active === true) {
    event.preventDefault();
    void liveShare.quit().finally(() => app.quit());
    return;
  }
  briefScheduler?.stop();
  watchtower?.close();
  terminals?.dispose();
  extensions?.dispose();
  shields?.stop();
  runs?.flush();
  sidebar?.flush();
  tabArchive?.flush();
  auth?.shutdown();
  featureHandlers.lifecycle.flush();
});
