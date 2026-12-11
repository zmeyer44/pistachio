import { Fragment, memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { createPortal, flushSync } from "react-dom";
import { MessageScroller } from "@shadcn/react/message-scroller";
import {
  AlarmClock,
  Archive,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  CircleStop,
  Cloud,
  ChevronUp,
  Columns2,
  FileClock,
  FileText,
  Globe,
  History,
  Languages,
  LayoutGrid,
  Lightbulb,
  Loader2,
  Megaphone,
  MessagesSquare,
  Mic,
  Monitor,
  Newspaper,
  NotebookPen,
  Paperclip,
  PenLine,
  PictureInPicture2,
  Plus,
  Puzzle,
  Radio,
  RotateCcw,
  ScrollText,
  Square,
  SquarePen,
  SquareTerminal,
  Telescope,
  TextQuote,
  TextSearch,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import type { AgentAttachment, RunSummary, ThreadListItem } from "@pistachio/protocol";
import type { DeskNotchButton, DeskNotchPill } from "@pistachio/shell-contracts/desk";
import { groupContextMediaTypeOf, type GroupContextFile, type GroupContextView } from "@pistachio/shell-contracts/desk-agent";
import { shortcutLabel } from "@pistachio/shell-contracts/shortcuts";
import { webSearchUrl } from "@pistachio/shell-contracts/search";
import type { TabGroupInfo } from "@pistachio/shell-contracts/tab-groups";
import { nativeApi, shellApi } from "../../api";
import { shellPerf } from "../../lib/perf";
import { composerAccepts, formatAttachmentText, formatSelectionText, selectionChipLabel, toAgentAttachments, type ComposerAttachment } from "../../lib/chat-attachments";
import { useDeskFileDrag } from "../../lib/desk/file-drag";
import { addContextFiles } from "../../lib/desk/group-context";
import { activeMention, insertMention, mentionCandidates, mentionQuery, mentionsIn } from "../../lib/desk/mentions";
import {
  BAR_COMMAND_GROUPS,
  barCommandsFor,
  commandCandidates,
  commandDescription,
  commandPrompt,
  commandQuery,
  commandSpan,
  commandWaiting,
  extensionDraftName,
  extensionPrompt,
  insertCommand,
  parseCommand,
  type BarCommand,
  type BuiltinBarCommandId,
  type CommandSettings,
} from "../../lib/desk/slash-commands";
import { runExtensionBarCommand } from "../../lib/extensions/actions";
import { extensionsRequest, useAllExtensions } from "../../lib/extensions/use-extensions";
import { arrangeDesk, takeDeskAskText } from "../../lib/desk/open";
import { shareSpace, toggleLiveDrawing } from "../../lib/live/actions";
import { screenshotView } from "../../lib/screenshot";
import { isProbablyUrl } from "../../lib/url";
import { agentActivity } from "../../lib/desk/agent";
import { dictationSupported, spokenInsert, useDictation } from "../../lib/dictation";
import { DESK_GAP, NUB_CLOSE_R, NUB_DROP_R, NUB_IDLE, NUB_SWELL, nubClose, nubDrops, nubExtent, nubLaneFor, nubSide, type NotchShape, type Rect } from "../../lib/desk/geometry";
import { readFloatSpot, writeFloatSpot } from "../../lib/desk/answer-float";
import { beginCloudStart, cloudStartArrived, cloudStartContext, cloudStarting, cloudStartTaken, hearCloudStart, settleCloudStart, watchCloudStarts, type CloudStart } from "../../lib/desk/cloud-start";
import { chatUpOnArrival, insertInSpace, keepSpaceChat, newSinceLeft, queueSpaceSend, spaceChat, stageInSpace, takeStagedFor, takeTextFor, type LeftChat } from "../../lib/desk/space-chat";
import { isHomeSpace } from "../space-rail/rail-model";
import { useChatInbox } from "../chat/chat-inbox";
import { EvidenceReplay } from "../chat/EvidenceReplay";
import { FeedbackPopover } from "../FeedbackPopover";
import { ReminderInbox } from "../reminders/ReminderInbox";
import { runFailure } from "../../lib/chat-trace";
import { AnswerMotion, type AnswerEdge } from "./answer-motion";
import { useDeskStore } from "../../lib/desk/store";
import { agentHoldsChat, cloudReadiness, isCloudRun } from "../../lib/cloud";
import { agentIsActing, contextMeter, endTaskLabel, relativeTime, sortThreads } from "../../lib/run";
import { useAppStore } from "../../store";
import { AttachmentDropVeil, useAttachmentDrop } from "../chat/attachment-drop";
import { LiveReply } from "../chat/LiveReply";
import { PlanLine } from "../chat/PlanLine";
import { ApprovalCard, ClarificationCard, CompletionMeta, MessageActions, MessageRow, TaskNotes, TERMINAL, formatTime } from "../chat/parts";
import { useReplyBegun } from "../chat/SmoothHeight";
import { FailureTrace, TurnTrace } from "../chat/trace";
import { useThreadLayout } from "../chat/use-thread-layout";
import { OutputCards } from "../OutputCard";
import { SearchProviderLogo } from "../SearchProviderLogo";
import { TakeoverCard } from "../TakeoverCard";
import { Textarea } from "../ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/tooltip";
import type { DeskEngine, DeskView } from "./desk-engine";
import { copyCard, drawPose, type CardCopy } from "./card-pass";
import { DeskNub, NUB_BOX, nubDropletLabel, NubPillClose, NubPillSide, type NubTip } from "./DeskNub";
import { elementOf, focusField, focusedWithin, listenInBoth, placePromptView, promptView, whenPromptViewDrawn } from "../../lib/desk/prompt-view";
import { DictationWave } from "./DictationWave";
import { ExtensionMark } from "../extensions/LedgeIcon";
import { StatusPillRow } from "../extensions/StatusPillRow";
import { sendRowPress, sendStatusAction, StatusPills, useStatusPills } from "../extensions/StatusPills";
import { FileGlyph, fileKindLabel } from "./files/FileGlyph";
import { TUCK_IN_MS, UNTUCKED, nubTimeScale, type NubMotion, type PillParts, type PillSource, type PillWay, type Swelling } from "./nub-motion";

/** A file of the group's context the Bar can mention: its bytes are on this Mac. */
type MentionFile = GroupContextFile & { here: boolean };

/**
 * The menu over the field: the files a mention being typed offers, or the
 * commands a `/` does (whole and in groups while nothing follows the slash);
 * which is lit, and how to choose one.
 */
type FieldMenuState =
  | { kind: "mentions"; candidates: readonly MentionFile[]; index: number; pick(file: MentionFile): void; point(index: number): void }
  | {
      kind: "commands";
      candidates: readonly BarCommand[];
      grouped: boolean;
      index: number;
      settings: CommandSettings;
      pick(command: BarCommand): void;
      point(index: number): void;
    };

/** At most this many files a message carries as files (pictures, PDFs) through its mentions and what was attached. */
const MAX_MESSAGE_FILES = 6;

/** The pill at one line (it grows taller with more lines): answer-motion.ts measures the docked slot from its top. */
export const BAR_H = 52;
/** What the Bar opens out of the nub stays a cover this long after it starts back: it is over the pages until it is in. */
const NOTCH_CLOSE_MS = 280;
/** The nub's menu longer: its droplets run back into it and it settles into the corner again (nub-motion's FREE_CLOSE). */
const NUB_CLOSE_MS = 400;
/** Opening waits for the pages under it to give way, but never longer than this. */
const NOTCH_WAIT_MS = 300;
/** The conversations go back into their droplet over this long (shell.css, the morph's close). */
const PICKER_CLOSE_MS = 260;
/** The chat's header's conversations fold back up over this long (shell.css, .desk-chat-picker). */
const CHAT_PICKER_CLOSE_MS = 160;
/** A tooltip over the Bar's buttons opens after this long, as the dock's do. */
const TIP_DELAY_MS = 350;
/** The band a tooltip appears in stays a cover this long after it closes: moving from one button to the next, the next's does not wait. */
const TIP_LINGER_MS = 200;
/** The pointer on the nub this long before it swells (and what it opens is made room for): one passing over it on its way elsewhere moves nothing (transitions.dev's intent delay, `--duration-micro`). */
const NUB_HOVER_MS = 80;
/**
 * The nub coming back out of the corner over a live page sets off this long after it is asked for (ms): main's notch
 * view, taken away while it was in, is shown again first, so its way out is drawn there from the start.
 */
const TUCK_LEAD_MS = 60;
/** Tucked, the nub's view goes once the nub is in (TUCK_IN_MS) and a moment more, so the last it drew is the corner empty. */
const TUCK_SETTLE_MS = 60;
/** While the pointer is on the nub, the OS's pointer is read this often, for a leave the shell never hears. */
const BAR_POINTER_CHECK_MS = 150;
/** The pointer on the pill's tray this long before it opens (the same intent delay), and off it this long before it closes: a pass on the way to the field, or a slip off its end, moves nothing. */
const TRAY_OPEN_MS = 80;
const TRAY_CLOSE_MS = 160;
const PLATFORM = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "darwin" : "other";
/** The band above the pill where its tooltips appear, and how far past its ends they may reach; beside the nub, where its droplets' do (to their left). */
const TIP_BAND_H = 44;
const TIP_BAND_REACH = 56;
const TIP_SIDE_W = 200;
/** The pill's shadow, which the pages under it give way for too. */
const PILL_SHADOW = 16;
/** The room above the pill's box its footprint takes (its shadow reaches a few px up): the band the desk keeps clear for it ends there. */
const PILL_ABOVE = DESK_GAP;
/**
 * The prompt's view over a live page (lib/desk/prompt-view.ts): the room its box keeps around the pill for the pill's
 * shadow — beside it, above it, and below it down to the desk's foot (shell.css .desk-prompt-view pads by the same).
 */
const OVER_SIDE = 16;
const OVER_ABOVE = 10;
const OVER_BELOW = 16;
/** The gap between the pill and a list standing on it (shell.css .desk-mentions: `bottom: calc(100% + 8px)`). */
const OVER_LIST_GAP = 8;
/** The view's room round the pill, as the nub's motion is told it (PillParts' `reach`): what the pill's glass comes out of is brought inside it. */
const OVER_REACH = { side: OVER_SIDE, above: OVER_ABOVE, below: OVER_BELOW };
/** A tooltip that never opens: the pill's buttons in the view have none (their band would be the shell's, under the page). */
const NO_TIP: NubTip = { open: false, shown: false, onOpenChange: () => undefined };
/** How far one of the pill's buttons above the nub reaches past its circle (its shadow), for the notch view's box over them. */
const BUTTON_SHADOW = 8;
/** How long the nub's own view and its menu's view both draw the nub, as one takes over from the other (ms): a few frames of either. */
const FAN_HANDOVER_MS = 80;
/** How far up from the desk's foot the pill's buttons reach, both up (the side button above the close): their view's box is always this tall. */
const COLUMN_REACH = Math.ceil(-nubSide().y + NUB_CLOSE_R + BUTTON_SHADOW);
/** The view over a live page holds the nub swelled (and a little past, as the swell overshoots), its corner the desk's (NotchApp). */
const NUB_VIEW = Math.ceil(nubExtent(NUB_SWELL)) + 3;
/**
 * The nub's lane (the extensions' pills lie in it, geometry's nubOutline) steps by LANE_STEP and narrows only once it
 * is LANE_SLACK wider than it need be: a pill's text changing by a pixel never resizes the notch view over a page
 * (Chromium stretches a view's last frame a moment as it is resized). No wider than the notch view may be.
 */
const LANE_STEP = 4;
const LANE_SLACK = 12;
const LANE_MAX = 2048 - NUB_VIEW - 8;
/** The pills stand this far left of the Bar's pill while it is out (shell.css, .extension-status-pills[data-raised]). */
const STATUS_RAISED_GAP = 8;
/** No pills in the lane (one array, so the notch view is not told afresh for nothing). */
const NO_PILLS: DeskNotchPill[] = [];

/** A tooltip over one of the Bar's buttons (as the dock's DockTip): open as Base UI says, seen once no live page is under it. */
type BarTip = NubTip;

/**
 * An element's laid-out box in the stage (its transforms — the Bar rising
 * in — never move it). In the card torn off the Bar it is the box as drawn:
 * the card stands where its transform puts it, not where it is laid out
 * (2026-10-10: the band of a tooltip in its row, and the mentions in it, were
 * read at the lane's corner).
 */
function stageBox(el: HTMLElement): Rect | null {
  const card = el.closest<HTMLElement>(".desk-answer");
  if (card !== null && card.dataset["mode"] === "detached") {
    const stage = card.closest(".desk-stage");
    if (stage === null) return null;
    const at = stage.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return { x: box.left - at.left, y: box.top - at.top, w: box.width, h: box.height };
  }
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node !== null && !node.classList.contains("desk-stage")) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return node === null ? null : { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** The desk's corner radius (the stage's, a window's), which the nub's outline rounds into. */
function cornerOf(el: Element | null): number {
  const stage = el?.closest(".desk-stage");
  if (stage === null || stage === undefined) return 0;
  return Number.parseFloat(getComputedStyle(stage).borderBottomRightRadius) || 0;
}

/**
 * What the Bar draws over the desk is a cover (DeskEngine.setCover): a live
 * page is a native view and would paint over it, so the windows under it
 * give way to their stills while it is up. `shape` makes the cover of the
 * element's box (the pill's, with its shadow).
 */
function useCover(engine: DeskEngine, key: string, ref: RefObject<HTMLElement | null>, active: boolean, shape?: (box: Rect) => Rect, rebind?: unknown): void {
  // (`rebind`: what the ref follows a different element on — the mentions, in the pill or in the card — so the
  // element is read again then; the ref itself never changes, 2026-10-10.)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || el === null) {
      engine.setCover(key, null);
      return;
    }
    const measure = (): void => {
      const box = stageBox(el);
      engine.setCover(key, box === null || shape === undefined ? box : shape(box));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // (The stage too: the desk resized moves what is centred on it.)
    const stage = el.closest(".desk-stage");
    if (stage !== null) observer.observe(stage);
    // In the card torn off the Bar, which moves by its transform — no resize, no layout — it is read again as the
    // card moves, and as the card docks or tears off (2026-10-10: the mentions' cover stayed where the card was torn
    // off, and a window the card had left stayed a still).
    const card = el.closest<HTMLElement>(".desk-answer");
    const moved = card === null ? null : new MutationObserver(measure);
    if (card !== null) moved?.observe(card, { attributes: true, attributeFilter: ["style", "data-mode"] });
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      moved?.disconnect();
      window.removeEventListener("resize", measure);
      engine.setCover(key, null);
    };
  }, [engine, key, ref, active, shape, rebind]);
}

/** The pill's footprint as a cover: its box and its shadow (above it, only the room the band keeps clear: pillBand). */
function pillFootprint(box: Rect): Rect {
  return { x: box.x - PILL_SHADOW, y: box.y - PILL_ABOVE, w: box.w + PILL_SHADOW * 2, h: box.h + PILL_ABOVE + PILL_SHADOW };
}

/** The band the desk keeps clear at its foot for the pill (DeskEngine.setBand): from the foot up to its footprint's top. */
function pillBand(stageHeight: number, box: Rect): number {
  return Math.max(0, Math.ceil(stageHeight - pillFootprint(box).y));
}

/** True while `on`, and for `ms` after it goes — stretched, with `slowed`, as the nub's motion is (nub-motion's nubTimeScale). */
function useLinger(on: boolean, ms: number, slowed = false): boolean {
  const [lingering, setLingering] = useState(on);
  useLayoutEffect(() => {
    if (on) {
      setLingering(true);
      return;
    }
    const timer = window.setTimeout(() => setLingering(false), slowed ? ms * nubTimeScale() : ms);
    return () => window.clearTimeout(timer);
  }, [on, ms, slowed]);
  return on || lingering;
}

/** The lane `wanted` (px, 0 for none) as the nub is drawn out by: in steps, and narrowing only past a little slack. */
function useSteadyLane(wanted: number): number {
  const [lane, setLane] = useState(0);
  useLayoutEffect(() => {
    setLane((current) => {
      if (wanted <= 0) return 0;
      const next = Math.min(LANE_MAX, Math.ceil(wanted / LANE_STEP) * LANE_STEP);
      return next > current || next < current - LANE_SLACK ? next : current;
    });
  }, [wanted]);
  return lane;
}

/** True once `on` has held for `ms` (what waits on the pages giving way waits no longer than that). */
function useOverdue(on: boolean, ms: number): boolean {
  const [overdue, setOverdue] = useState(false);
  useEffect(() => {
    setOverdue(false);
    if (!on) return;
    const timer = window.setTimeout(() => setOverdue(true), ms);
    return () => window.clearTimeout(timer);
  }, [on, ms]);
  return overdue;
}

/**
 * The desk's agent, as a nub in the desk's trailing foot corner (docs/desk-agent.md
 * §1): a droplet of the shell's own ground there, partly sunk into the corner
 * and joined to both edges by fillets — a hole the engine cuts through the
 * well and the windows under it (DeskEngine.setNotchShape), so it is the
 * ground whatever the theme; over a live page, main's notch view draws it
 * (NotchApp). The pointer resting on it swells it; a click lets out its
 * menu, three droplets that pinch off up the trailing edge (DeskNub,
 * nub-motion.ts): the prompt, the microphone, past chats.
 *
 * The prompt's droplet becomes the pill — the message field, attach, a new
 * conversation, the answer and send (stop while the agent works) — a
 * floating glass field at the desk's foot beside the nub; the microphone's
 * becomes the same pill already listening; past chats' grows into the
 * conversations. Above the pill, the answer card shows the latest exchange
 * as it happens; it opens when a turn starts and stays until closed, and
 * can be taken off into a window of its own (answer-motion.ts). The
 * conversations it lists are every thread, each marked with the group it
 * started in: choosing one continues it at this desk. Everything out of
 * the nub is a cover, drawn once the pages under it have given way (asked
 * as the menu is: the droplet's pill and its pages then open at once).
 *
 * `undo` is offered on the card after a turn that moved the windows.
 */
export const DeskBar = memo(function DeskBar({
  group,
  groups,
  engine,
  view,
  run,
  settled,
  threads,
  undo,
  onUndo,
  focusSignal,
  chatSignal,
  context,
}: {
  group: TabGroupInfo;
  /** The Space's groups, to name the group a conversation started in. */
  groups: readonly TabGroupInfo[];
  engine: DeskEngine;
  view: DeskView;
  /** This space's conversation (the store's selectSpaceRun): never another space's. */
  run: RunSummary | null;
  /** `run` is what main says of THIS space: false for the moment after the desk passed here, while main's word of its conversation is on its way. */
  settled: boolean;
  threads: readonly ThreadListItem[];
  undo: boolean;
  onUndo: () => void;
  /** Changes when the keyboard should come to the field (⌘I on a desk). */
  focusSignal: number;
  /** Changes when the chat is wanted on screen (a reminder fired, the agent paused for the person, the activity record asked for: DeskSurface). */
  chatSignal: number;
  /** The group's context: its files can be @mentioned. */
  context: GroupContextView | null;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  /** The message field's place in the card, while it floats. */
  const footRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const nubRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLButtonElement>(null);
  const nubMotion = useRef<NubMotion | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const sideRef = useRef<HTMLButtonElement>(null);
  /** The side button pressed with no card out: the card goes to the side as soon as it is up. */
  const sideWanted = useRef(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const fieldMenuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** The composer's own: puts text at the caret (a mention of a file just taken into the context). */
  const insertRef = useRef<((text: string) => void) | null>(null);
  /** The composer's own: the field holds this, the caret at its end (askDesk's text: `/extension `). */
  const fillRef = useRef<((text: string) => void) | null>(null);
  /** The composer's own: starts dictation (the microphone's droplet), and drops a recording (the pill put away). */
  const dictateRef = useRef<(() => void) | null>(null);
  const undictateRef = useRef<(() => void) | null>(null);
  // The prompt's view over the live pages, where there is one (the desktop): the pill is drawn in it, so no window
  // gives way to the pill and no page under it is a still (lib/desk/prompt-view.ts; docs/desk.md, "The foot").
  const [over] = useState(promptView);
  /** The pill as the view draws it: its box, its glass, and the row's place in it. */
  const overPillRef = useRef<HTMLDivElement>(null);
  const overFrameRef = useRef<HTMLDivElement>(null);
  const overBodyRef = useRef<HTMLDivElement>(null);
  /**
   * The view is drawing where the pill was placed in it (whenPromptViewDrawn): from then the pill is out. Until then
   * it is laid out there unseen — placed, the view is main's to lay and show, a moment later in another process, and
   * a pill let out before that would be on its way before a frame of it could be seen (until 2026-11-19 it was simply
   * there, whole, in the first frame the view drew: no way out of the nub at all).
   */
  const [overReady, setOverReady] = useState(false);
  /** Whether the pill is the view's now (read where it is decided, below). */
  const overViewNow = useRef(false);
  /** The keys are wanted in the field once it is where it is typed in: the view placed, main hands them over. */
  const focusWanted = useRef(false);
  const [focusTick, setFocusTick] = useState(0);
  const focusInput = useCallback(() => {
    // In the view the field has the keys only once the view has them, which is main's to give as it places it: the
    // pill is asked for, and the view placed again with the keyboard.
    if (overViewNow.current) {
      focusWanted.current = true;
      setAsked(true);
      setFocusTick((tick) => tick + 1);
      // And the field takes them there, not here. Still in the shell's own pill (the pill in the nub), it is not where
      // it is typed in: given the keyboard here first, it lost it as it was moved into the view (a field taken out of
      // its document is told the keyboard left it), a moment before main handed the view the keys — and in that moment
      // nothing held the pill out (2026-11-20: the nub's keyboard droplet, and ⌘I, brought nothing out in the app; the
      // microphone's did, a recording holding the pill whoever has the keyboard). Placed, the view's field takes it.
      if (inputRef.current?.ownerDocument === document) return;
    }
    inputRef.current?.focus({ preventScroll: true });
  }, []);
  // A Word or Excel file dropped on the Bar goes into the group's context, and the message mentions it.
  const groupRef = useRef(group);
  groupRef.current = group;
  const divert = useCallback((files: File[]): File[] => {
    const elsewhere = files.filter((file) => !composerAccepts(file) && groupContextMediaTypeOf(file.name, file.type) !== null);
    if (elsewhere.length === 0) return files;
    const target = groupRef.current;
    void addContextFiles(target.id, target.title, elsewhere).then((result) => {
      const names = (result.added ?? []).map((added) => `@${added.name} `).join("");
      // (Its space's message mentions it: the field of the composer up for that space — this Bar's, or the one made
      // since — and otherwise the words that space was left with: never the field of the space the person went on
      // to. lib/desk/space-chat.ts.)
      if (names !== "") insertInSpace(target.id, names);
      if (result.rejected.length > 0) useAppStore.getState().showNotice(result.rejected.map((entry) => `${entry.name}: ${entry.reason}`).join(" · "), { tone: "warning" });
    });
    return files.filter((file) => !elsewhere.includes(file));
  }, []);
  // (A file still being read as the desk passes on is its own space's: kept with what that space was left with.)
  // And what the space was left with is staged as the Bar comes up: the Bar itself is made anew when the Profile
  // changes (ContentArea's DeskMount), which no passing of the desk (below) ever sees.
  const drop = useAttachmentDrop(focusInput, { divert, owner: group.id, keepFor: keepStagedFor, initial: () => spaceChat(group.id).staged });
  // This Bar is the one up for its space: a file staged for the space from elsewhere — one a Bar that has gone was
  // still reading (the person away in another Profile, and back) — joins the list on screen (takeStagedFor), as
  // does anything kept for it between this Bar's first reading of what the space was left with and now.
  const stageHere = drop.setStaged;
  useEffect(() => {
    const kept = spaceChat(group.id).staged;
    if (kept.length > 0) {
      stageHere((prev) => {
        const have = new Set(prev.map((attachment) => attachment.id));
        const late = kept.filter((attachment) => !have.has(attachment.id));
        return late.length === 0 ? prev : [...prev, ...late];
      });
    }
    return takeStagedFor(group.id, (attachment) => stageHere((prev) => [...prev, attachment]));
  }, [group.id, stageHere]);
  const fileDrag = useDeskFileDrag((state) => state.active);
  const [fieldMenu, setFieldMenu] = useState<FieldMenuState | null>(null);
  // Whose place the chat stands in (answer-float.ts's spots): this space's own — and, for Home, Home's. Home's tabs
  // are each a space of their own under the hood (a loose tab's, a favorite's page's: docs/double-sidebar.md §1), but
  // Home is one place to the person: the chat taken to the side beside one of its tabs comes up at the side beside
  // any other. WHERE it stands is the place's; WHETHER it is up is each tab's own, as its conversation is
  // (space-chat.ts's `chatUpOnArrival`): a change of tab never opens it.
  const place = useAppStore((state) => (isHomeSpace(group.id, state.snapshot) ? `home:${state.snapshot?.activeSpaceId ?? ""}` : group.id));
  const placeNow = useRef(place);
  placeNow.current = place;
  // (The card's motion is made for a place, and made anew only when the desk passes to a space of another place
  // than the one it keeps its spot for — counted here: never between Home's tabs, nor when the space in front changes
  // place where it stands, below. Counted, not named by the place: a Home tab that became a space of its own took
  // the motion with it, and the next Home tab the desk passes to is Home's place again — the same name as before it
  // left, and another place than the motion's all the same.)
  const [motionKey, setMotionKey] = useState(0);
  /**
   * The place the card's motion keeps its spot for: its own for as long as it lives. A motion on its way out — the
   * desk passed to a space of another place while the card was docking, and its last word is written as it goes —
   * still writes to the place it was made for, never to the one being drawn by then. (It follows its space only
   * where the space itself changes place: below.)
   */
  const motionOwner = useRef<{ place: string } | null>(null);
  const [answerOpen, setAnswerOpen] = useState(() => chatUpOnArrival(group.id, place, readFloatSpot(place)));
  const [whole, setWhole] = useState(() => spaceChat(group.id).whole);
  const [menuOpen, setMenuOpen] = useState(false);
  /**
   * How the menu out now is drawn over a page (`toggleMenu`): `live`, the page under it its own — main's notch view
   * draws the menu there, as it draws the nub — or `cover`, the page given way to its still and the menu the shell's,
   * as it was for every menu until 2026-11-17. A cover still where the view could not stand in: opened from the keys
   * (the keyboard is among the shell's droplets, and the ring round the one that has it is the shell's to draw), or
   * with extensions' pills standing (out of the nub's lane, they stand by the pill's place for as long as the menu
   * is out, and a page over them would hide them).
   */
  const [menuPath, setMenuPath] = useState<"live" | "cover">("live");
  /** A droplet was pressed for the pill, which is not out yet (the page under its place still giving way): the menu holds until it is. */
  const [morphing, setMorphing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // The desk passed to another group: what was out of the nub for this one goes back in.
  useEffect(() => {
    setMenuOpen(false);
    setPickerOpen(false);
  }, [group.id]);
  // The card taken off the Bar (answer-motion.ts): whether it floats now, whether it is in the chat's own place (the
  // message field then the card's), and whether it is in hand.
  const cardWasUp = useRef(false);
  const [floating, setFloating] = useState(() => readFloatSpot(place)?.floating === true);
  const [chat, setChat] = useState(() => spotAtSide(place));
  const [cardHeld, setCardHeld] = useState(false);
  // The chat is its space's (docs/desk-agent.md §1; since 2026-11-16). The Bar is one, drawn for whichever space is in
  // front: the desk passed to another, this space's chat is put away as it stands — its card up or not, the whole
  // conversation or the last turn, the files staged (the field's words are the composer's, which is the space's own
  // too) — and the other's taken out as IT was left, standing where it stood there: docked, floating, at the side
  // (answer-float.ts keeps each space's place). Nothing goes with the person. Done while rendering, so no frame draws
  // one space's chat in another.
  // (Reminders that fired and wait to be seen are the chat's to show, conversation or none: reminders/ReminderInbox.)
  const reminding = useAppStore((state) => state.reminders.occurrences.some((occurrence) => occurrence.acknowledgedAt === null && occurrence.status !== "queued" && occurrence.status !== "running"));
  const cardShown = answerOpen && (run !== null || chat || reminding || (floating && cardWasUp.current));
  useLayoutEffect(() => {
    cardWasUp.current = cardShown;
  });
  // (Until 2026-11-17 the chat's place brought the card up by itself — `chat` true, `answerOpen` followed — so a chat
  // at Home's side opened again with every change of tab, and its × lasted until the next one. Where it would stand
  // is no word that it is up: whoever takes it to the side — the motion's snap, the side button — has it up already.)
  // A chat at its space's side that the person closed stays closed there, the next time Pistachio opens too
  // (FloatSpot.shut); asked for again, it is up there from then. (A tab of Home's stands in Home's place, which is
  // every tab's: whether its chat is up is never kept past this run.)
  useEffect(() => {
    if (place !== group.id) return;
    const spot = readFloatSpot(place);
    if (spot === null || !spot.floating || spot.zone !== "chat" || (spot.shut === true) === !answerOpen) return;
    const { shut: _shut, ...stands } = spot;
    writeFloatSpot(place, answerOpen ? stands : { ...stands, shut: true });
  }, [answerOpen, place, group.id]);
  const motionRef = useRef<AnswerMotion | null>(null);
  useLayoutEffect(() => {
    const card = cardRef.current;
    const lane = laneRef.current;
    const ghost = ghostRef.current;
    const zone = zoneRef.current;
    const hint = hintRef.current;
    if (!cardShown || card === null || lane === null || ghost === null || zone === null || hint === null) return;
    const owner = { place: placeNow.current };
    motionOwner.current = owner;
    // Covers are the stage's: the lane stands in it at its gutter.
    const origin = stageBox(lane) ?? { x: DESK_GAP, y: 0, w: 0, h: 0 };
    const atStage = (rect: Rect | null): Rect | null => (rect === null ? null : { x: rect.x + origin.x, y: rect.y + origin.y, w: rect.w, h: rect.h });
    const motion = new AnswerMotion(
      {
        lane,
        card,
        ghost,
        zone,
        hint,
        bar: () => barRef.current,
        floating: setFloating,
        snapped: (snapped) => setChat(snapped === "chat"),
        // In the chat's place it is a part of the desk: the windows keep a gutter clear of it.
        place: (width) => engine.setReserve(width === null ? 0 : width + DESK_GAP),
        notch: () => {
          const shape = hole.current.off ? null : hole.current.shape;
          return shape === null ? null : { shape, corner: cornerOf(nubRef.current), lane: hole.current.lane };
        },
        held: setCardHeld,
        cover: (rect, slot, lit) => {
          engine.setCover("answer", atStage(rect));
          engine.setCover("answer-slot", atStage(slot));
          engine.setCover("answer-zone", atStage(lit));
        },
        keep: (spot) => writeFloatSpot(owner.place, spot),
      },
      readFloatSpot(owner.place),
    );
    motionRef.current = motion;
    // Asked for the side before it was up (NubPillSide with no card out): it goes there now, from the Bar.
    if (sideWanted.current) {
      sideWanted.current = false;
      motion.snapInto("chat");
    }
    return () => {
      motion.destroy();
      motionRef.current = null;
      if (motionOwner.current === owner) motionOwner.current = null;
      setCardHeld(false);
    };
    // (Its place's own: where it stands, and where that is kept — the space's, or Home's for every tab of Home.)
  }, [cardShown, engine, motionKey]);
  // Floating, it is a window among the desk's: one the person brings up comes in front of it, its page live again,
  // and a press on the card (or its button on the pill) brings it back in front of them all.
  useLayoutEffect(() => {
    engine.stackCover("answer", cardShown && floating);
  }, [engine, cardShown, floating]);
  useEffect(
    () => () => {
      engine.stackCover("answer", false);
      engine.setReserve(0);
    },
    [engine],
  );
  // The desk passed to another space (card-pass.ts): the card that stood here goes with that space's windows — its
  // still copy, made as the Bar was drawn for the next space (below), stands where it stood until they are dismissed
  // and goes on their exit — and this space's card, if it has one up, comes with its own windows on their entrance.
  // (Until 2026-11-19 the card left was simply gone in the commit, the page it stood beside left alone on the desk
  // for as long as its still took; and the next space's was up at once, over the page still going.) After the card's
  // motion above has put the card where it stands, and before the desk's own passing (DeskSurface's effect, the
  // parent's, which runs after this one): the engine has both by then.
  const leavingRef = useRef<HTMLDivElement>(null);
  const leavingCard = useRef<CardCopy | null>(null);
  const passedTo = useRef(group.id);
  const arriving = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (passedTo.current === group.id) return;
    passedTo.current = group.id;
    const copy = leavingCard.current;
    leavingCard.current = null;
    const layer = leavingRef.current;
    if (copy !== null && layer !== null) {
      layer.appendChild(copy.el);
      copy.settle();
      engine.sendOff({ rect: copy.rect, pose: (drawn) => (drawn === null ? undefined : drawPose(copy.el, drawn)), done: () => copy.el.remove() });
    }
    // (A card still on its way in from the passing before this one is this passing's now, or gone.)
    arriving.current?.();
    arriving.current = null;
    const card = cardRef.current;
    const vis = card?.querySelector<HTMLElement>(".desk-answer-vis") ?? null;
    const box = card === null ? null : stageBox(card);
    if (vis === null || box === null) return;
    const letGo = engine.bringIn({
      rect: box,
      pose: (drawn) => drawPose(vis, drawn),
      done: () => {
        if (arriving.current === letGo) arriving.current = null;
      },
    });
    arriving.current = letGo;
  }, [group.id, engine]);
  useEffect(
    () => () => {
      arriving.current?.();
      arriving.current = null;
    },
    [],
  );
  const raiseAnswer = useCallback(() => engine.raiseCover("answer"), [engine]);
  /** Floating, the field is the card's: asked for (the nub's prompt or microphone, ⌘I), the card comes in front of the windows and calls out where it is. */
  const callAnswer = useCallback(() => {
    raiseAnswer();
    motionRef.current?.flash();
  }, [raiseAnswer]);
  // (A window's z is 10 above its place in the stack: DeskWindow.)
  const answerZ = floating ? view.coverZ.get("answer") : undefined;
  // Shown once no live page is under it — and, moving, kept shown while the pages it comes over give way.
  const answerClear = view.clearCovers.has("answer");
  const [answerSeen, setAnswerSeen] = useState(false);
  useEffect(() => {
    if (!cardShown) setAnswerSeen(false);
    else if (answerClear) setAnswerSeen(true);
  }, [cardShown, answerClear]);
  const answerShown = answerClear || (cardShown && answerSeen);

  // The message field — its draft, files staged, a recording — is one, wherever it is: in the pill, or, the answer
  // floating, in the card (the pill then stays in the nub). It is drawn into a box of its own, and that box is moved
  // between the two (never drawn again, so nothing in it is lost); the keyboard in it goes with it.
  const [composerBox] = useState(() => {
    const box = document.createElement("div");
    box.className = "desk-bar-composer";
    return box;
  });
  const inCard = floating && cardShown;
  const inCardNow = useRef(inCard);
  inCardNow.current = inCard;
  useLayoutEffect(() => {
    // (Over a live page the pill is the prompt view's: the row lies in it there, for as long as the view draws it.)
    const home = inCard ? footRef.current : overUp ? overBodyRef.current : bodyRef.current;
    if (home === null || composerBox.parentElement === home) return;
    const typing = focusedWithin(composerBox);
    const crossing = home.ownerDocument !== composerBox.ownerDocument;
    home.appendChild(composerBox);
    typing?.focus({ preventScroll: true });
    // (Into the view's document the keys go with the field: main hands them over as the view is placed — the effect
    // that places it runs after this one, in the same pass, since the row moves there as the view comes up.)
    if (typing !== null && crossing && home.ownerDocument !== document) focusWanted.current = true;
  });

  // The conversations stay a moment once put away, going back into their droplet.
  const pickerUp = useLinger(pickerOpen, PICKER_CLOSE_MS, true);
  useCover(engine, "conversations", pickerRef, pickerUp);

  // The card opens when a turn starts — the person's message, or the agent
  // asking something — and when the person picks another conversation, so
  // they see they are in a different thread; it stays until it is closed.
  const userMessages = run?.messages.filter((message) => message.role === "user").length ?? 0;
  const asking = run?.pendingQuestion?.id ?? run?.pendingTakeover?.id ?? run?.pendingApproval?.id ?? null;
  const seen = useRef({ runId: run?.runId ?? null, userMessages, asking });
  const floatingNow = useRef(floating);
  floatingNow.current = floating;
  // The conversation just picked in the picker, until it is the one open: set on the click, so it is in place
  // whichever comes first, the picker's answer from main or the run it publishes.
  const chosen = useRef<string | null>(null);
  // The conversation is a home page's (docs/home-chat.md): the tab in use draws it whole, and the card does not come up
  // over it by itself to say the same again — it is there when asked for (its button, ⌘I's field, a reminder).
  // (Asked there a moment ago, its run not named yet — main's answer on its way — it is the page's already.)
  const onPage = useAppStore((state) => {
    const tabId = state.snapshot?.activeTabId ?? null;
    const asked = tabId === null ? undefined : state.homeChats[tabId];
    return asked !== undefined && (asked.runId === null || asked.runId === run?.runId);
  });
  const onPageNow = useRef(onPage);
  onPageNow.current = onPage;
  useEffect(() => {
    // (The desk has just passed here, and main's word of this space's conversation is on its way: nothing is known yet.)
    if (!settled) return;
    const before = seen.current;
    seen.current = { runId: run?.runId ?? null, userMessages, asking };
    left.current = run === null ? null : { runId: run.runId, messages: run.messages.length, asking };
    // Back in a space: its chat is as it was left (above) — unless the agent went on meanwhile, in the background.
    // More said since, or something newly asked of the person, and the card comes up to show it. (Asked already when
    // they left, the card put away then, it is not brought up again by every return: space-chat.ts's `newSinceLeft`.)
    const arrival = arrived.current;
    arrived.current = null;
    if (arrival !== null && run !== null) {
      if (newSinceLeft(arrival.was, { runId: run.runId, messages: run.messages.length, asking })) {
        setAnswerOpen(true);
        raiseAnswer();
      }
      return;
    }
    if (run === null) {
      // (Floating, it is a window: it stays, with nothing in it yet.)
      if (!floatingNow.current) setAnswerOpen(false);
      return;
    }
    if (before.runId !== run.runId) {
      setWhole(false);
      // Another conversation in this space's chat. The one the person just picked is shown — so is one asked for on
      // screen a moment ago, before it was known (a notification pressed: `wanted`), and one that has only now begun
      // by another hand than the Bar's (the brief's ask, a command of the shell's): its first turn, still going.
      const begun = run.turns === 1 && !TERMINAL.has(run.status) && !onPageNow.current;
      if (chosen.current === run.runId || wanted.current || begun) {
        chosen.current = null;
        wanted.current = false;
        setAnswerOpen(true);
        raiseAnswer();
      }
      return;
    }
    if (onPageNow.current) return;
    if (userMessages > before.userMessages || (asking !== null && asking !== before.asking)) {
      setAnswerOpen(true);
      raiseAnswer();
    }
  }, [run, settled, userMessages, asking, raiseAnswer]);

  const activity = agentActivity(run);
  const shownCover = (key: string): boolean => view.clearCovers.has(key);

  // The pill. The composer says whether it holds anything; the rest is what holds it out: the keyboard in it, the
  // answer docked on it (or in hand on its way home), the @ list, files on their way — and a droplet just pressed
  // (`asked`), until the keyboard or the microphone has it. Put away with its close (`stowed`), it stays away whatever
  // it holds — what was typed is kept — until something asks for it again: the keyboard coming to it (⌘I, a droplet),
  // files dragged to it, an answer docking on it.
  const [composerIdle, setComposerIdle] = useState(true);
  const [focusWithin, setFocusWithin] = useState(false);
  const [asked, setAsked] = useState(false);
  const [stowed, setStowed] = useState(false);
  /** The chat was wanted on screen (`chatSignal`) with no conversation to show yet: the one that comes is shown. */
  const wanted = useRef(false);
  const [chatOf, setChatOf] = useState({ group: group.id, place });
  /** This space's conversation as main last said it was (which, and how much said), for when the person leaves. */
  const left = useRef<LeftChat | null | undefined>(undefined);
  /** The desk has just passed here: how this space's conversation was left, until main's word of it now is in (`settled`). */
  // (The Bar come up anew for a space left earlier — back from another Profile — has arrived there too.)
  const arrived = useRef<{ was: LeftChat | null } | null>(spaceChat(group.id).left === undefined ? null : { was: spaceChat(group.id).left ?? null });
  if (chatOf.group === group.id && chatOf.place !== place) {
    // The space in front changed place where it stands — a Home tab given a second tab is a space of its own from
    // here on (and one back to a single tab is Home's again): its chat stays exactly as it is, on screen and in the
    // conversation, and where it stands is its new place's from now.
    const stands = readFloatSpot(chatOf.place);
    if (stands !== null) writeFloatSpot(place, stands);
    // (Whether it is up is the space's own, and the space is the same one: nothing to keep.)
    // (The card's motion goes on as it is, and keeps its spot for the space's new place.)
    if (motionOwner.current !== null) motionOwner.current.place = place;
    setChatOf({ group: group.id, place });
  } else if (chatOf.group !== group.id) {
    // (This space's card and pill go, in this very commit, before the desk has passed — its effect runs after the
    // Bar's: the window they covered is not handed the keyboard on its way out. DeskEngine.leaving.)
    engine.leaving();
    // Its card, up, goes with its windows: copied as it stands now — the document is still this space's, the commit
    // not yet made — for the passing to send off (the effect above).
    const standing = cardRef.current;
    leavingCard.current = standing !== null && laneRef.current !== null && standing.dataset["shown"] !== undefined ? copyCard(standing, laneRef.current) : null;
    // (All of it with the conversation's own space — whether the card is up too, since 2026-11-17: a tab of Home's
    // is a space of its own here, and the chat up beside it is not up beside the next. Only where the card STANDS is
    // the place's: Home's, for all of Home's tabs.)
    keepSpaceChat(chatOf.group, { open: answerOpen, whole, staged: drop.staged, ...(left.current === undefined ? {} : { left: left.current }) });
    const next = spaceChat(group.id);
    const spot = readFloatSpot(place);
    const atSide = spot?.floating === true && spot.zone === "chat";
    // As this space's chat was left: never opened by the desk's coming here (space-chat.ts).
    const up = chatUpOnArrival(group.id, place, spot);
    arrived.current = { was: next.left ?? null };
    left.current = undefined;
    // (A floating card that was up is a window, and is up again though it has nothing to show yet.)
    cardWasUp.current = up;
    setChatOf({ group: group.id, place });
    if (chatOf.place !== place) setMotionKey((key) => key + 1);
    setAnswerOpen(up);
    setWhole(next.whole);
    setFloating(spot?.floating === true);
    setChat(atSide);
    drop.setStaged(next.staged);
    // (What held the pill out was the space left's: the keyboard in its field — gone with that field, which says no
    // goodbye — a droplet just pressed, its close's word that it stay away.)
    setFocusWithin(false);
    setAsked(false);
    setStowed(false);
    setComposerIdle(true);
    setFieldMenu(null);
    wanted.current = false;
  }
  // The Bar going altogether is a leaving like any other — the Profile changed, and the desk is mounted anew for each
  // (ContentArea's DeskMount): what this space's chat held is kept as it is when the desk passes on, and taken up
  // when the Bar next comes up for it (the state above starts from it; the staged files, useAttachmentDrop's `initial`).
  const keepOnLeave = useRef<() => void>(() => undefined);
  keepOnLeave.current = () => {
    keepSpaceChat(group.id, { open: answerOpen, whole, staged: drop.staged, ...(left.current === undefined ? {} : { left: left.current }) });
  };
  useEffect(() => () => keepOnLeave.current(), []);
  // (Until 2026-10-09 everything below also stood down while the desk was leaving: it never is now.)
  // Floating and up, it is a window, and stays with no conversation to show (a new one, a space with none yet) — though
  // it does not come up for none; in the chat's place it shows with none too, the message field in it, for as long as
  // the person has it up.
  useEffect(() => {
    // (The keyboard in the field while the field is still the shell's own, the pill the view's to draw: on its way
    // there, where it has yet to be handed the keys — the droplet's word holds the pill until it has them there.)
    const onItsWay = overViewNow.current && composerBox.ownerDocument === document;
    if ((focusWithin && !onItsWay) || !composerIdle) setAsked(false);
  }, [focusWithin, composerIdle, composerBox]);
  const dockedAnswer = cardShown && !floating;
  useEffect(() => {
    if (!(focusWithin || fileDrag || drop.dragging || dockedAnswer)) return;
    setStowed(false);
    // (The pill and the menu are one or the other: the pill asked for, the menu goes in.)
    setMenuOpen(false);
    setPickerOpen(false);
  }, [focusWithin, fileDrag, drop.dragging, dockedAnswer]);
  /** What the pill comes out of next: the droplet pressed, or the nub itself. */
  const pillSource = useRef<PillSource>("nub");
  // (A floating answer is no reason to: only one docked on it, or one in hand on its way home. Nor is anything while the
  // menu is out: the two are one or the other.)
  // (The answer floating, the message field is the card's: the pill stays in.)
  const pillWanted = !inCard && !stowed && !menuOpen && (asked || !composerIdle || focusWithin || dockedAnswer || cardHeld || fieldMenu !== null || fileDrag || drop.dragging);
  // The extensions' live pills (docs/extensions.md §5, `ui.setStatus`; and the rows of extensions' bands for this
  // space — docs/primitives.md §4.5): where they lie is below, with the nub's lane.
  const statusPills = useStatusPills(group.id);
  // Over the live pages the pill is the prompt view's (2026-11-18): drawn above them, so no window moves or changes
  // size for it and no page under it is a still. Not in the card, where the field is the card's. (Extensions' live
  // pills at the foot stand beside it in the view: the pill takes them with it there, as it took them into its cover.)
  const overView = over !== null && !inCard;
  overViewNow.current = overView;
  // Out, it is the view's as soon as the view draws where it lies (`overReady`: a frame or two) — or, the shell's own,
  // a cover (its whole footprint), from the pointer coming to the nub until it is back in.
  const pillOverdue = useOverdue(pillWanted, NOTCH_WAIT_MS);
  const pillOpen = pillWanted && ((overView && overReady) || shownCover("pill") || pillOverdue);
  // (The @ list is the field's, shown while the pill is out — or in the card, over the field there: put away with what
  // was typed in it, the list goes too. A cover of its own in the card as well: a long list stands up past a short
  // card, over a window that would otherwise stay live and paint over it — 2026-10-10.)
  const fieldMenuUp = fieldMenu !== null && (pillOpen || inCard);
  // (Read again as the list turns from the @ list to the commands, or back, too: each is an element of its own.)
  // (Over the live pages the list is the prompt view's, with the pill: it lies on the page, and is no cover.)
  const listOver = overView && !inCard;
  useCover(engine, "field-menu", fieldMenuRef, fieldMenuUp && !listOver, undefined, `${inCard ? "card" : listOver ? "view" : "pill"}:${fieldMenu?.kind ?? ""}`);
  const compact = !pillOpen;

  // The nub: the pointer resting on it swells it.
  const [arming, setArming] = useState(false);
  const [hovered, setHovered] = useState(false);
  /** The pointer on the notch view over a page (not the shell's nub, whose tooltip Base UI opens itself). */
  const [viewHover, setViewHover] = useState(false);
  /** The pointer on one of the pill's buttons above the nub as the notch view draws them (its word), for its tooltip. */
  const [viewButtonHover, setViewButtonHover] = useState<DeskNotchButton | null>(null);
  const armed = useRef(false);
  const hoverTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  /** The pointer came onto the nub (or the notch view over a page): it swells once the pointer has rested. */
  const enterNub = useCallback(() => {
    armed.current = true;
    setArming(true);
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHovered(true), NUB_HOVER_MS);
  }, []);
  const leaveNub = useCallback(() => {
    armed.current = false;
    setArming(false);
    window.clearTimeout(hoverTimer.current);
    setHovered(false);
    setViewHover(false);
  }, []);
  /** The notch view's box in the window while it is up over a page (setDeskNotch, below). */
  const notchBox = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  /**
   * Whether the OS's pointer (main's word) is on the nub: its face, or the
   * notch view over a page — null where it cannot be read (Playwright), and
   * the pointer events have the last word.
   */
  const pointerOnNub = useCallback(async (): Promise<boolean | null> => {
    let point: { x: number; y: number } | null = null;
    try {
      point = (await nativeApi()?.getCursorPoint()) ?? null;
    } catch {
      point = null;
    }
    if (point === null) return null;
    const box = notchBox.current;
    if (box !== null && point.x >= box.x - 2 && point.x <= box.x + box.width + 2 && point.y >= box.y - 2 && point.y <= box.y + box.height + 2) return true;
    const under = document.elementFromPoint(point.x, point.y);
    return under !== null && faceRef.current?.contains(under) === true;
  }, []);
  // A leave the shell never hears would leave the nub swelled for good: the notch view goes from under the pointer
  // once what the nub opens has made the page under it a still, so it never hears the pointer go, and the shell hears
  // the pointer on the nub only once it moves there. While the pointer is on the nub, then, the OS's pointer is read
  // now and then: off the nub, it has gone.
  const pointerHeld = arming || hovered;
  useEffect(() => {
    if (!pointerHeld) return;
    let stopped = false;
    const timer = window.setInterval(() => {
      void pointerOnNub().then((on) => {
        if (!stopped && on === false) leaveNub();
      });
    }, BAR_POINTER_CHECK_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [pointerHeld, pointerOnNub, leaveNub]);

  // The menu is out for as long as it is asked for — and, a droplet pressed for the pill, until the pill is out of it:
  // the pill's place is a cover from that press, and the page under it takes a moment to give way; the droplet the
  // pill grows out of waits there for it rather than running back into the nub first.
  const menuWanted = menuOpen || (morphing && pillWanted && !pillOpen);
  useEffect(() => {
    if (morphing && (pillOpen || !pillWanted)) setMorphing(false);
  }, [morphing, pillOpen, pillWanted]);
  // Over a live page the menu is main's notch view's to draw (`menuPath`, above; NotchApp), so the page under it stays
  // live and its own: no cover, nothing to wait for. (Until 2026-11-17 the menu was a cover wherever it opened: the
  // page under it was its still for as long as the droplets were out — every filled page, since the pill's place along
  // the foot was covered with them — and a press on that picture was a press on the window: dragged, it carried the
  // window off, and one filling the desk let go of it.) As a cover (the keys' menu, the pills'), it is drawn once the
  // pages under it have given way, or after NOTCH_WAIT_MS.
  const menuCovers = menuPath === "cover";
  const menuOverdue = useOverdue(menuWanted && menuCovers, NOTCH_WAIT_MS);
  const menuShown = menuWanted && (!menuCovers || shownCover("bar") || menuOverdue);
  /** Out with the page under it live: the notch view's, where there is one (below). */
  const menuLive = menuShown && !menuCovers;
  // A cover's: the nub's box — the droplets' fan — and the pill's footprint, from the menu being asked for (the pill's
  // too, so a droplet's pill opens at once) until they are back in. The conversations' always: they stand in the nub's
  // box. Not the pointer resting on the nub: the swell is the nub's own (over a live page, the notch view draws it),
  // and a pointer passing the corner freezes no page.
  const nubCovering = useLinger((menuShown && menuCovers) || pickerOpen, NUB_CLOSE_MS, true) || (menuWanted && menuCovers);
  useCover(engine, "bar", nubRef, nubCovering);

  // The extensions' live pills (docs/extensions.md §5, `ui.setStatus`): in the nub's lane — the nub drawn out along the
  // foot by their width (geometry's nubOutline), a hole as the nub is — so no page under them gives way; over a live
  // page main's notch view draws them in it (below). Until 2026-10-30 they were a cover of their own, and a page being
  // recorded under them froze into its still for the whole recording. While the Bar's pill or menu is out, the foot is
  // the Bar's: the lane closes and they stand left of the pill, in its cover (its footprint reaches over them).
  // (And the rows of extensions' bands for this space — docs/primitives.md §4.5 — chips in the same lane.)
  const [pillsWidth, setPillsWidth] = useState(0);
  const statusRaised = statusPills.length > 0 && (pillWanted || menuWanted);
  const raisedWidth = useLinger(statusRaised, NOTCH_CLOSE_MS, true) && statusPills.length > 0 ? pillsWidth : 0;
  const pillShape = useCallback(
    (box: Rect): Rect => {
      const foot = pillFootprint(box);
      if (raisedWidth <= 0) return foot;
      const left = box.x - STATUS_RAISED_GAP - raisedWidth - PILL_SHADOW;
      return { x: left, y: foot.y, w: foot.x + foot.w - left, h: foot.h };
    },
    [raisedWidth],
  );
  const pillLingers = useLinger(pillOpen, NOTCH_CLOSE_MS, true);
  // Tucked into the corner (⌥Space; the desk store's `nubTucked`), out of the way of the page under it: the nub, its
  // lane and the extensions' pills in it — once nothing is out of it. What it opens still comes out of it meanwhile
  // (⌘I brings the pill out of the corner, the nub with it), and once that is back in, the nub goes back in too.
  const nubTucked = useDeskStore((state) => state.nubTucked);
  const outOfNub = useLinger(pillWanted || pillOpen || menuWanted || pickerOpen || dockedAnswer, NUB_CLOSE_MS, true);
  const tucked = nubTucked && !outOfNub;
  const tuckedNow = useRef(tucked);
  tuckedNow.current = tucked;
  /** Tucked and in: nothing of the nub is drawn, and main's notch view goes (below). */
  const tuckOverdue = useOverdue(tucked, (TUCK_IN_MS + TUCK_SETTLE_MS) * nubTimeScale());
  /** Tucked with no way to go (reduced motion, or the Bar come up tucked): in at once (`tuckWay`, below). */
  const tuckAtOnce = useRef(false);
  const tuckedAway = tucked && (tuckOverdue || tuckAtOnce.current);
  // (The view's pill is no cover: it lies over the pages. The keys' menu still covers the pill's place with its own.)
  const pillCovering = (!overView && (pillLingers || pillWanted)) || (menuWanted && menuCovers);
  useCover(engine, "pill", barRef, pillCovering, pillShape);
  const laneTarget = useSteadyLane(statusPills.length > 0 && !statusRaised && !tucked ? nubLaneFor(pillsWidth) : 0);
  // The pill's close above the nub, while the pill is out (not while the menu is: it would stand among its droplets).
  const closeUp = pillOpen && !menuWanted && !pickerOpen;
  // The chat's side button above it (2026-10-09), while no card floats — not out on the desk, nor at the side already.
  // (By the card up, not the way it floats: an empty chat put away from its place with × is still a floating one, and
  // nothing else brings it back — 2026-10-10.)
  const sideUp = closeUp && !inCard;
  // (Neither is a cover: over a live page main's notch view draws them, as it draws the nub — below, the view's box.)

  // Out, the pill is no cover the windows freeze under for long: the desk keeps a band clear at its foot for it (the
  // engine's setBand) — up to the pill's footprint — and the windows glide up out of it, their pages live, and back
  // down as the pill goes in (2026-11-05: until then a page that reached the foot was its still under the pill, dead
  // to the pointer, for as long as the pill was out). The pill lies on the ground the band leaves. Held through the
  // pill's way back into the nub, as its cover is, so nothing comes down under it while it is still drawn. (Not for
  // the menu, which lies over the pages as the nub does — main's notch view draws it; nor in the card, where the field is the card's.)
  // (Since 2026-11-18 only where the pill is the shell's own: over the live pages it is the prompt view's, which lies
  // on them, and no window moves or changes size for it.)
  const bandLingers = useLinger(pillOpen, NOTCH_CLOSE_MS, true);
  const bandWanted = !overView && (bandLingers || pillWanted);
  useLayoutEffect(() => {
    const el = barRef.current;
    const stage = el?.closest(".desk-stage") ?? null;
    if (!bandWanted || el === null || stage === null) {
      engine.setBand(0);
      return;
    }
    const measure = (): void => {
      const box = stageBox(el);
      if (box !== null) engine.setBand(pillBand(stage.getBoundingClientRect().height, box));
    };
    measure();
    // (The pill grows with what it holds — lines, files — and the desk resized moves it: read again.)
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(stage);
    return () => {
      observer.disconnect();
      engine.setBand(0);
    };
  }, [engine, bandWanted]);

  const pillParts = useCallback((): PillParts | null => {
    const bar = barRef.current;
    if (bar === null) return null;
    // Over the live pages the glass and the row are the prompt view's (there for as long as the view draws the pill):
    // the nub's motion morphs those, in that view's own frames, by the box the shell's pill keeps under them — the
    // same way out of a droplet, or the nub, and back, as the shell's own pill has.
    const overFrame = overFrameRef.current;
    const overBody = overBodyRef.current;
    if (over !== null && overFrame !== null && overBody !== null) return { bar, frame: overFrame, body: overBody, reach: OVER_REACH, frames: over.window };
    const frame = frameRef.current;
    const body = bodyRef.current;
    return frame === null || body === null ? null : { bar, frame, body };
  }, [over]);
  // The nub as it is drawn now, swelling and settling: the engine cuts it through the well and the windows under it.
  // A screenshot of the desk is the windows without the Bar: neither it nor its hole is drawn while one is taken.
  const capturing = useDeskStore((state) => state.capturing);
  const holeOff = capturing;

  // The prompt's view: over the pages for as long as the pill is out (and through its way back in), where the shell's
  // own pill rests — that box, and the room its shadow takes. The shell's pill stays laid out under it, unseen, at the
  // view's pill's height, so what stands on it (the answer docked, the mentions, the commands) stands as it did. The
  // keys go to the view as main places it, when they were asked for. (Not while a screenshot of the desk is taken:
  // the desk is its windows without the Bar.)
  const overUp = overView && !capturing && (pillLingers || pillWanted);
  const [overHeight, setOverHeight] = useState(0);
  /** The pill's width in the view: the shell's pill's, whatever else the view's box holds beside it. */
  const [overWidth, setOverWidth] = useState(0);
  // Extensions' live pills, while the Bar's pill is out, stand left of it — in the view, whose box reaches left over
  // them (their row's width as the shell measures it in its own lane, and the gap between it and the pill).
  const overPills = overUp && statusPills.length > 0;
  const pillsRoom = overPills && pillsWidth > 0 ? pillsWidth + STATUS_RAISED_GAP : 0;
  /** The list standing on the view's pill, by its kind (each is an element of its own), or null. */
  const overList = overUp && fieldMenuUp && fieldMenu !== null ? fieldMenu.kind : null;
  useLayoutEffect(() => {
    const bar = barRef.current;
    const pill = overPillRef.current;
    const stage = bar?.closest(".desk-stage") ?? null;
    if (over === null) return;
    if (!overUp || bar === null || pill === null || stage === null) {
      placePromptView(null);
      return;
    }
    const place = (): void => {
      setOverHeight(pill.offsetHeight);
      const box = stageBox(bar);
      if (box === null) return;
      setOverWidth(box.w);
      const at = stage.getBoundingClientRect();
      const focus = focusWanted.current;
      focusWanted.current = false;
      // (And up over a list standing on the pill — the @ list, the commands — which is the view's too.)
      const list = fieldMenuRef.current;
      const room = list !== null && list.ownerDocument !== document ? list.offsetHeight + OVER_LIST_GAP : 0;
      placePromptView({
        bounds: { x: at.left + box.x - OVER_SIDE - pillsRoom, y: at.top + box.y - OVER_ABOVE - room, width: box.w + OVER_SIDE * 2 + pillsRoom, height: box.h + OVER_ABOVE + OVER_BELOW + room },
        ...(focus ? { focus: true } : {}),
      });
      if (focus) inputRef.current?.focus({ preventScroll: true });
    };
    place();
    // (The pill grows with what it holds — lines, files — and the desk resized moves it: placed again. The view's own
    // pill, and a list on it, are its document's to watch.)
    const observer = new ResizeObserver(place);
    observer.observe(bar);
    observer.observe(stage);
    const Watcher = (over.window as Window & typeof globalThis).ResizeObserver;
    const inView = new Watcher(place);
    inView.observe(pill);
    const list = fieldMenuRef.current;
    if (list !== null && list.ownerDocument !== document) inView.observe(list);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      inView.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [over, overUp, focusTick, overList, pillsRoom]);
  // The view drawing where it was just placed (above: this runs after it): the pill is let out of the nub in that very
  // frame of the view's, so the first frame of its way out is the first one seen. Unseen again, it waits again.
  useLayoutEffect(() => {
    if (!overUp) {
      setOverReady(false);
      return;
    }
    if (overReady) return;
    return whenPromptViewDrawn(() => flushSync(() => setOverReady(true)));
  }, [overUp, overReady]);
  // A list in the view comes in a frame after it is made, so it fades in as the shell's does (and the view has been
  // placed with room for it by then).
  const [overListIn, setOverListIn] = useState(false);
  useEffect(() => {
    if (overList === null) {
      setOverListIn(false);
      return;
    }
    const frame = requestAnimationFrame(() => setOverListIn(true));
    return () => cancelAnimationFrame(frame);
  }, [overList]);
  useEffect(() => () => placePromptView(null), []);
  const hole = useRef<{ shape: NotchShape | null; lane: number; off: boolean }>({ shape: NUB_IDLE, lane: 0, off: holeOff });
  hole.current.off = holeOff;
  // (None while it stands free of the corner for its menu. Drawn out along the foot, its lane, while the extensions'
  // pills lie there.)
  const cutNub = useCallback(
    (shape: NotchShape | null, drawnOut: number) => {
      hole.current.shape = shape;
      hole.current.lane = drawnOut;
      if (!hole.current.off) engine.setNotchShape(shape, drawnOut);
      // (A card over the corner — the chat's place — has it cut through its glass too.)
      motionRef.current?.nub();
    },
    [engine],
  );
  useLayoutEffect(() => {
    engine.setNotchShape(holeOff ? null : hole.current.shape, hole.current.lane);
    motionRef.current?.nub();
  }, [engine, holeOff]);
  useEffect(() => () => engine.setNotchShape(null), [engine]);
  const deskCorner = useCallback(() => cornerOf(nubRef.current), []);
  // The lane on its way out or in, on the nub's clock (nub-motion's laneAt), which the notch view reads too; and the
  // view's box meanwhile, which holds the wider of where it is and where it goes until it is there.
  const [laneWay, setLaneWay] = useState<Swelling>({ from: 0, to: 0, at: 0, ms: 0 });
  useLayoutEffect(() => {
    const motion = nubMotion.current;
    if (motion !== null) setLaneWay(motion.lane(laneTarget));
  }, [laneTarget]);
  const [laneHeld, setLaneHeld] = useState(0);
  useLayoutEffect(() => {
    setLaneHeld(Math.ceil(Math.max(laneWay.from, laneWay.to)));
    if (laneWay.to >= laneWay.from) return;
    const timer = window.setTimeout(() => setLaneHeld(Math.ceil(laneWay.to)), Math.max(0, laneWay.at + laneWay.ms - Date.now()) + 32);
    return () => window.clearTimeout(timer);
  }, [laneWay]);
  // The idle nub's box, in the desk's trailing foot corner, and its lane left of it: the engine knows where it lies over
  // the windows (whether a live page is under it). And, the pill out, the pill's buttons above the nub (NubPillClose,
  // NubPillSide): over a live page the notch view draws them, as it draws the nub, so its box reaches up over their
  // column at the trailing edge — held there while they go back into the nub, as the lane is held.
  const buttonsOut = useLinger(closeUp, NUB_CLOSE_MS, true);
  const sideOut = useLinger(sideUp, NUB_CLOSE_MS, true);
  const buttonsReach = buttonsOut ? Math.ceil(-(sideOut ? nubSide() : nubClose()).y + NUB_CLOSE_R + BUTTON_SHADOW) : 0;
  // (Over a live page they are drawn by a view of their own, of one size, beside the notch's — DeskNotchFrame's
  // `column`, below: the notch view's own box does not grow for them.)
  // And, its menu out with the pages under it live, the box its droplets fan out in (the nub's own box, NUB_BOX): the
  // view draws them there, so the engine counts a live page anywhere under the fan as under the nub — held while they
  // run back into it.
  const menuBox = useLinger(menuLive, NUB_CLOSE_MS, true);
  // The notch view's own box is the nub's, and its lane's: the menu's fan and the pill's buttons are views of their
  // own beside it (DeskNotchFrame's `fan` and `column`), each of one size, so the nub's view is never laid out again
  // for them with the nub in it. What the engine counts as under the nub still reaches over both.
  const notchW = NUB_VIEW + laneHeld;
  const notchH = NUB_VIEW;
  // The menu's view is up a moment longer than the menu's own box, and has the nub to itself only in between: as it
  // comes up, and before it goes, the nub's own view draws the nub too (at rest in the corner then, in both), so no
  // frame is without it while one of the two is not yet, or no longer, drawing.
  const fanUp = useLinger(menuLive, NUB_CLOSE_MS + FAN_HANDOVER_MS, true);
  const fanIn = useOverdue(menuLive, FAN_HANDOVER_MS);
  const fanDraws = fanIn || (menuBox && !menuLive);
  // The menu's view gone from over the nub's: the pointer may be resting on the nub still (the menu put away by its
  // own button, or from the keys), in a view that heard it leave when the menu's came up over it and hears nothing
  // more until it moves. The OS's pointer says — as it has the last word on every coming the views report — so the
  // nub is swelled under a pointer that never left it, as it was while the nub and its menu were one view.
  const fanWas = useRef(false);
  useEffect(() => {
    if (fanWas.current === fanUp) return;
    fanWas.current = fanUp;
    if (fanUp) return;
    let stopped = false;
    void (async () => {
      let point: { x: number; y: number } | null = null;
      try {
        point = (await nativeApi()?.getCursorPoint()) ?? null;
      } catch {
        point = null;
      }
      const box = notchBox.current;
      if (stopped || point === null || box === null || armed.current) return;
      // (On the nub itself, not merely in its view's box: nothing will say it has gone from a corner of that.)
      const centre = { x: box.x + box.width - NUB_IDLE.sink, y: box.y + box.height - NUB_IDLE.sink };
      if (Math.hypot(point.x - centre.x, point.y - centre.y) > NUB_IDLE.radius + 2) return;
      enterNub();
      setViewHover(true);
    })();
    return () => {
      stopped = true;
    };
  }, [fanUp, enterNub]);
  const reachW = Math.max(notchW, menuBox ? NUB_BOX.w : 0);
  const reachH = Math.max(notchH, buttonsReach, menuBox ? NUB_BOX.h : 0);
  useLayoutEffect(() => {
    engine.setNotch({ w: reachW, h: reachH });
  }, [engine, reachW, reachH]);
  useEffect(() => () => engine.setNotch(null), [engine]);

  // Swelled while the pointer rests on it and while its droplets are out; the pill out of its droplet (or the nub),
  // and back into the nub; the conversations standing where past chats' droplet was.
  const [swelling, setSwelling] = useState<Swelling>({ from: 0, to: 0, at: 0, ms: 0 });
  const swellTo = hovered || menuShown ? 1 : 0;
  useLayoutEffect(() => {
    const motion = nubMotion.current;
    if (motion !== null) setSwelling(motion.swell(swellTo));
  }, [swellTo]);
  // Into the corner and back out, on the nub's clock (nub-motion's tuckAt), which the notch view reads too.
  // (The Bar come up with the nub tucked away already — the Profile changed — has it in the corner from the start.)
  const [tuckWay, setTuckWay] = useState<Swelling>(UNTUCKED);
  const tuckFirst = useRef(true);
  useLayoutEffect(() => {
    const motion = nubMotion.current;
    const first = tuckFirst.current;
    tuckFirst.current = false;
    if (motion === null) return;
    const way = motion.tuck(tucked ? 1 : 0, tucked ? 0 : TUCK_LEAD_MS, first);
    tuckAtOnce.current = way.to === 1 && way.ms === 0;
    setTuckWay(way);
  }, [tucked]);
  // Tucked away with something out of it: that goes back in first — the menu and the conversations, the pill (what
  // is typed in it kept, as its close keeps it), and the answer docked on it — and the nub after it. The pointer
  // resting on it is gone with it.
  const tuckAsked = useRef(nubTucked);
  const putAway = useRef({ pillWanted, stowPill: (): void => undefined });
  useEffect(() => {
    if (tuckAsked.current === nubTucked) return;
    tuckAsked.current = nubTucked;
    if (!nubTucked) return;
    setMenuOpen(false);
    setPickerOpen(false);
    leaveNub();
    if (putAway.current.pillWanted && !inCardNow.current) putAway.current.stowPill();
  }, [nubTucked, leaveNub]);
  const pillWas = useRef(false);
  /** The pill's way out as the nub's motion began it, for the notch view's nub (DeskNotchFrame's `pill`); none once it goes back in. */
  const [pillWay, setPillWay] = useState<PillWay | null>(null);
  useLayoutEffect(() => {
    const motion = nubMotion.current;
    if (motion === null || pillOpen === pillWas.current) return;
    pillWas.current = pillOpen;
    if (pillOpen) setPillWay(motion.openPill(pillSource.current));
    else {
      motion.closePill();
      setPillWay(null);
    }
    pillSource.current = "nub";
  }, [pillOpen]);
  /** The menu opened from the keys: its first droplet has them once it is out. */
  const keysToMenu = useRef(false);
  /** The live menu out or in, and since when (wall-clock ms): the notch view moves its own from this word (DeskNotchFrame's `menu`). */
  const [menuWay, setMenuWay] = useState({ open: false, at: 0 });
  useLayoutEffect(() => {
    setMenuWay((way) => (way.open === menuLive ? way : { open: menuLive, at: Date.now() }));
  }, [menuLive]);
  useLayoutEffect(() => {
    const motion = nubMotion.current;
    if (motion === null) return;
    if (menuShown) motion.openMenu();
    else motion.closeMenu();
    if (menuShown && keysToMenu.current) document.querySelector<HTMLElement>("[data-testid='desk-nub-prompt']")?.focus({ preventScroll: true });
    keysToMenu.current = false;
  }, [menuShown]);
  useLayoutEffect(() => {
    nubMotion.current?.take(2, pickerUp);
  }, [pickerUp]);

  // Escape unwinds what is out, one at a time: the conversations, the menu, the answer docked (a floating one is a
  // window, and stays), the pill if nothing is in it.
  const answerCloses = cardShown && !floating;
  const unwind = useRef({ pickerOpen, menuOpen, answerCloses, pillOpen, composerIdle });
  unwind.current = { pickerOpen, menuOpen, answerCloses, pillOpen, composerIdle };
  /**
   * The pill's field lets go of the keyboard, wherever its row lies — the shell's document, or the prompt view's over
   * a live page. (Not the card's: floating, the field is the card's own.)
   */
  const blurPillField = useCallback(() => {
    if (inCardNow.current) return;
    focusedWithin(composerBox)?.blur();
  }, [composerBox]);

  /**
   * The pill's close: the pill back into the nub whatever it holds — what was typed and staged kept for when it comes
   * out again; a recording dropped, and the answer docked on it closed (a floating one is a window, and stays).
   */
  const stowPill = useCallback(() => {
    undictateRef.current?.();
    setAsked(false);
    setStowed(true);
    if (unwind.current.answerCloses) setAnswerOpen(false);
    blurPillField();
  }, [blurPillField]);
  putAway.current = { pillWanted, stowPill };
  /**
   * The side button above the close (2026-10-09): the chat into its place at the desk's side — the card docked on the
   * pill torn off and sprung there, as a drag would leave it; no card out, it comes out there (the motion snaps it as
   * it is made).
   */
  const toSide = useCallback(() => {
    const motion = motionRef.current;
    if (motion !== null) {
      motion.snapInto("chat");
      return;
    }
    sideWanted.current = true;
    setChat(true);
    setAnswerOpen(true);
  }, []);
  useEffect(() => {
    // Escape in a document's window is the document's (its editor, its sheet).
    const theirs = (event: KeyboardEvent): boolean => event.key !== "Escape" || elementOf(event.target)?.closest(".desk-window") != null;
    // What is out of the nub hears it first: a tooltip open over a droplet (Base UI's) would take it otherwise. Only
    // where the keys are the nub's — on it or its droplets, in the pill, or nowhere — though: an overlay in front of
    // the desk with the keyboard in it (the address bar, a dialog) has its own Escape first.
    const onNubKey = (event: KeyboardEvent): void => {
      if (theirs(event) || event.defaultPrevented) return;
      // (In the pill is in the row too, wherever the row lies: the prompt view's document, over a live page.)
      const at = elementOf(event.target);
      const target = at !== null && at !== at.ownerDocument.body ? at : null;
      if (target !== null && nubRef.current?.contains(target) !== true && barRef.current?.contains(target) !== true && !composerBox.contains(target)) return;
      const now = unwind.current;
      const inMenu = target !== null && nubRef.current?.contains(target) === true;
      if (now.pickerOpen) {
        setPickerOpen(false);
        if (inMenu) document.querySelector<HTMLElement>("[data-testid='desk-nub-chats']")?.focus({ preventScroll: true });
      } else if (now.menuOpen) {
        setMenuOpen(false);
        if (inMenu) faceRef.current?.focus({ preventScroll: true });
      } else return;
      event.stopPropagation();
    };
    // Back at the window, an Escape nothing in front took (the keyboard on another of the shell's controls): what is
    // out of the nub goes first here too.
    const onKey = (event: KeyboardEvent): void => {
      if (theirs(event) || event.defaultPrevented) return;
      const now = unwind.current;
      if (now.pickerOpen) setPickerOpen(false);
      else if (now.menuOpen) setMenuOpen(false);
      else if (now.answerCloses) setAnswerOpen(false);
      else if (now.pillOpen && now.composerIdle) {
        setAsked(false);
        blurPillField();
      }
    };
    // (In the prompt's view too: Escape struck in the field over a live page is struck in the view's document.)
    const offNub = listenInBoth("keydown", onNubKey, true);
    const offKey = listenInBoth("keydown", onKey);
    return () => {
      offNub();
      offKey();
    };
  }, [blurPillField, composerBox]);

  // The menu and the conversations go on a press anywhere else — a live page's too, which the shell never hears
  // itself (main relays it) — or Escape in a page. The nub's own click toggles them itself.
  const nubOut = menuOpen || pickerOpen;
  useEffect(() => {
    if (!nubOut) return;
    const offPage = nativeApi()?.onDeskPageInput((input) => {
      if (input === "press" || input === "escape") {
        setPickerOpen(false);
        setMenuOpen(false);
      }
    });
    const onDown = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target !== null && nubRef.current?.contains(target) === true) return;
      setPickerOpen(false);
      setMenuOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      offPage?.();
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [nubOut]);

  // A droplet pressed holds the pill out until the keyboard has it; a press elsewhere lets it go.
  useEffect(() => {
    if (!asked) return;
    const offPage = nativeApi()?.onDeskPageInput((input) => {
      if (input === "press") setAsked(false);
    });
    const onDown = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target !== null && (anchorRef.current?.contains(target) === true || nubRef.current?.contains(target) === true)) return;
      setAsked(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      offPage?.();
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [asked]);

  // The answer goes as the conversations do, on a press anywhere else — a live page's too, which main relays — but
  // not on the pill, where the person writes to it, nor in what opens over it (the nub's menu, the conversations,
  // the mentions). Floating, it is a window: it stays.
  useEffect(() => {
    if (!answerCloses) return;
    const offPage = nativeApi()?.onDeskPageInput((input) => {
      if (input === "press") setAnswerOpen(false);
    });
    const onDown = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target !== null && (cardRef.current?.contains(target) === true || anchorRef.current?.contains(target) === true || nubRef.current?.contains(target) === true)) return;
      setAnswerOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      offPage?.();
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [answerCloses]);

  // A press on a window gives it the keyboard once its page is live (the engine's pendingFocus), so the pill lets go
  // of it at once: out over the windows while it held it, it would keep that page a still for good.
  useEffect(() => {
    const onDown = (event: PointerEvent): void => {
      if (!(event.target instanceof Element) || event.target.closest(".desk-window") === null || event.target.closest("button") !== null) return;
      blurPillField();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [blurPillField]);

  // ⌘I: the keyboard in the field, the pill out of the nub — and what was out of the nub back in, as the prompt's
  // droplet puts it.
  useEffect(() => {
    if (focusSignal === 0) return;
    setStowed(false);
    setMenuOpen(false);
    setPickerOpen(false);
    // (Floating, the card comes in front of the windows with it.)
    if (inCardNow.current) callAnswer();
    focusInput();
    const text = takeDeskAskText();
    if (text !== null) fillRef.current?.(text);
  }, [focusSignal, focusInput, callAnswer]);

  // The chat wanted on screen, by something other than the person at the Bar (DeskSurface's `chatSignal`): this
  // space's answer comes up, in front. With nothing to show yet, what it is wanted for is shown as it comes — the
  // conversation main's word of is a moment behind, a reminder's card not yet recorded (`wanted`, below) — and the
  // keyboard is NOT taken: a reminder fires while the person is typing in a page. Only as the app starts (Settings'
  // "Open the agent chat on launch", nothing else on screen yet) does the pill come out for it, the keyboard in it.
  const cardable = useRef(false);
  cardable.current = run !== null || chat || reminding;
  const [mountedAt] = useState(() => performance.now());
  useEffect(() => {
    if (chatSignal === 0) return;
    if (cardable.current) {
      setMenuOpen(false);
      setPickerOpen(false);
      setStowed(false);
      setAnswerOpen(true);
      raiseAnswer();
      motionRef.current?.flash();
      return;
    }
    wanted.current = true;
    const forget = window.setTimeout(() => (wanted.current = false), CHAT_WANTED_MS);
    if (performance.now() - mountedAt < CHAT_LAUNCH_MS) {
      setMenuOpen(false);
      setPickerOpen(false);
      setStowed(false);
      focusInput();
    }
    return () => window.clearTimeout(forget);
  }, [chatSignal, focusInput, raiseAnswer, mountedAt]);
  // (A reminder that fired is the chat's to show: wanted for it a moment ago, the card comes up as its card is there.)
  useEffect(() => {
    if (!reminding || !wanted.current) return;
    wanted.current = false;
    setStowed(false);
    setAnswerOpen(true);
    raiseAnswer();
  }, [reminding, raiseAnswer]);

  // The activity record shown is one conversation's (⌘E, the card's button): another conversation in the card — a new
  // one, the next space's — and it is put away, never drawn over a conversation it is not the record of.
  const replayOf = useRef(run?.runId ?? null);
  useEffect(() => {
    const now = run?.runId ?? null;
    if (replayOf.current === now) return;
    replayOf.current = now;
    const store = useAppStore.getState();
    if (store.evidence !== null) store.closeEvidence();
  }, [run?.runId]);

  // "Add … to Chat" from a page's right-click menu (chat/chat-inbox.ts): staged in this space's field, the pill out
  // for it with the keyboard — as ⌘I brings it.
  useChatInbox(drop, () => {
    setStowed(false);
    setMenuOpen(false);
    setPickerOpen(false);
    if (inCardNow.current) callAnswer();
    focusInput();
  });

  /** The nub pressed (or the notch view over a page): its menu out, or back in — opened from the keys, the keys go to its first droplet. */
  const menuNow = useRef(menuOpen);
  menuNow.current = menuOpen;
  const pillsNow = useRef(statusPills.length);
  pillsNow.current = statusPills.length;
  const toggleMenu = useCallback(
    (keyboard: boolean) => {
      const opening = !menuNow.current;
      keysToMenu.current = keyboard && opening;
      // How it is drawn over a page is settled as it opens (`menuPath`), and kept until it is in again.
      if (opening) setMenuPath(keyboard || pillsNow.current > 0 ? "cover" : "live");
      setPickerOpen(false);
      setMenuOpen(opening);
      // The pill and the menu are one or the other, never both: let out, the menu puts the pill away first (what is in
      // it kept, as its close keeps it), and the answer docked on it with it. (The field in a floating card is not
      // the pill's: it stays as it is.)
      if (opening && !inCardNow.current) stowPill();
    },
    [stowPill],
  );
  const choosePrompt = (): void => {
    if (!pillOpen) pillSource.current = "prompt";
    if (!pillOpen) setMorphing(true);
    setStowed(false);
    setAsked(true);
    setMenuOpen(false);
    setPickerOpen(false);
    if (inCard) callAnswer();
    focusInput();
  };
  const chooseMic = (): void => {
    if (!pillOpen) pillSource.current = "mic";
    if (!pillOpen) setMorphing(true);
    setStowed(false);
    setAsked(true);
    setMenuOpen(false);
    setPickerOpen(false);
    if (inCard) callAnswer();
    dictateRef.current?.();
  };

  /** The menu's droplets as the notch view's copies of them are pressed (below): the shell's own, as they are now. */
  const dropletActs = useRef({ prompt: choosePrompt, mic: chooseMic, chats: (): void => setPickerOpen((open) => !open) });
  dropletActs.current = { prompt: choosePrompt, mic: chooseMic, chats: (): void => setPickerOpen((open) => !open) };

  // The pointer on the notch view, and a press there: the nub's, as if they were on it. The view's word that the
  // pointer came is checked against the OS's pointer: hidden under the pointer (as it is once what the nub opens has
  // made the page under it a still), it never hears the pointer go, and shown again — a window brought down under
  // the nub — it still has it there, and says so wherever the pointer is. (It says it again as the pointer moves on
  // it: once the nub has swelled, nothing new.)
  useEffect(
    () =>
      nativeApi()?.onDeskNotchInput((input) => {
        // (An action of an extension's pill in the nub's lane, pressed in the view: the pill's own. One of the pill's
        // buttons above the nub, as the view draws them: the Bar's, as if the shell's own were pressed — and the pointer
        // onto one, for its tooltip.)
        // (And the menu as the view draws it over a live page: a droplet pressed there is the shell's own pressed, and a
        // press in the view's box beside them is a press elsewhere, which puts the menu away as one on the page does.)
        if (typeof input === "object") {
          if ("status" in input) sendStatusAction(input.status.id, input.status.action);
          else if ("row" in input) sendRowPress(input.row);
          else if ("bar" in input) (input.bar === "close" ? stowPill : toSide)();
          else if ("menu" in input) dropletActs.current[input.menu]();
          else setViewButtonHover(input.hover);
        } else if (input === "away") {
          setPickerOpen(false);
          setMenuOpen(false);
        } else if (tuckedNow.current && input !== "leave") {
          // (On its way into the corner the view is still up: the pointer passing it, a press, are the page's.)
        } else if (input === "enter") {
          if (armed.current) return;
          void pointerOnNub().then((on) => {
            if (on !== false && !armed.current) {
              enterNub();
              setViewHover(true);
            }
          });
        } else if (input === "leave") leaveNub();
        else toggleMenu(false);
      }),
    [enterNub, leaveNub, toggleMenu, pointerOnNub, stowPill, toSide],
  );

  const askKey = useAppStore((state) => shortcutLabel(state.settings.shortcuts.toggleConsole, PLATFORM));
  const acting = activity !== null;
  const floatingOut = cardShown && floating;
  // Over a live page, the idle nub is main's notch view (NotchApp), drawn over the page as nothing of the shell's can
  // be: it is told where (the box the nub may fill, its corner the desk's), how swelled it is, and what it shows.
  // Once what the nub opens has made the page under it a still, there is no live page under it, and the view goes.
  // (Tucked into the corner and in, there is none: the page under the corner is the page's again.)
  // Nor under the walkthrough or the sign-in screen, which take the whole window: the pages are put away under them
  // and the view would stand over them in its corner, as it did until 2026-12-09. (Asked of main as a nub gone, not
  // left to the veil: the glass under the view goes with it only on a word about the nub.)
  const onboardingOpen = useAppStore((state) => state.onboardingOpen);
  const overPage = view.notchOver && !capturing && !tuckedAway && !onboardingOpen;
  // The pills in the lane, for the view to lay where the shell lays them (none while they stand by the Bar's pill).
  const lanePills = statusRaised || tucked ? NO_PILLS : statusPills;
  useLayoutEffect(() => {
    const api = nativeApi();
    const el = nubRef.current;
    if (api === null) return;
    if (!overPage || el === null) {
      notchBox.current = null;
      api.setDeskNotch(null);
      return;
    }
    const followMain = shellPerf("resize-main-geometry", false);
    const send = (): void => {
      const stage = el.closest(".desk-stage")?.getBoundingClientRect();
      if (stage === undefined) return;
      const ground = el.closest(".chrome-container")?.getBoundingClientRect() ?? { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
      const right = Math.round(stage.right);
      const bottom = Math.round(stage.bottom);
      // The nub's own box in the corner (what the pointer on it is checked against), and the lane drawn out left of it.
      notchBox.current = { x: right - NUB_VIEW, y: bottom - NUB_VIEW, width: NUB_VIEW, height: NUB_VIEW };
      const bounds = { x: right - notchW, y: bottom - notchH, width: notchW, height: notchH };
      api.setDeskNotch({
        bounds,
        label: `Ask about ${group.title}`,
        shortcut: askKey,
        color: group.color,
        idle: NUB_IDLE,
        swell: NUB_SWELL,
        corner: cornerOf(el),
        swelling,
        tuck: tuckWay,
        acting,
        floating: floatingOut,
        ground: { x: ground.x, y: ground.y, width: ground.width, height: ground.height },
        lane: laneWay,
        pills: lanePills,
        pillsWidth: lanePills.length === 0 ? 0 : Math.min(2048, pillsWidth),
        nub: NUB_VIEW,
        buttons: { close: closeUp, side: sideUp },
        // Their own view's box, while they are up and on their way back in: from the top of the higher one's reach
        // down behind the nub (to its middle — they come up out of it), always that size.
        column: buttonsOut ? { x: right - NUB_VIEW, y: bottom - COLUMN_REACH, width: NUB_VIEW, height: COLUMN_REACH - NUB_IDLE.sink } : null,
        // The menu's own view's box, while it is out and on its way back in: the nub's box and its droplets' fan.
        fan: fanUp ? { x: right - NUB_BOX.w, y: bottom - NUB_BOX.h, width: NUB_BOX.w, height: NUB_BOX.h } : null,
        fanDraws,
        menu: menuWay,
        pill: pillWay,
        // (The window's size it was laid out for: main moves the views with the desk's corner meanwhile.)
        ...(followMain ? { for: { width: window.innerWidth, height: window.innerHeight } } : {}),
      });
    };
    send();
    const observer = new ResizeObserver(send);
    const stage = el.closest(".desk-stage");
    if (stage !== null) observer.observe(stage);
    window.addEventListener("resize", send);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", send);
    };
  }, [overPage, group.title, group.color, askKey, swelling, tuckWay, acting, floatingOut, laneWay, laneHeld, lanePills, pillsWidth, notchW, notchH, closeUp, sideUp, buttonsOut, fanUp, fanDraws, menuWay, pillWay]);
  useEffect(() => () => nativeApi()?.setDeskNotch(null), []);

  // A button's tooltip is open: the band it appears in — above the pill, or beside the nub — is a cover, and stays
  // one a moment after it closes (the dock's rule). The nub's is main's notch view's to lie over (`underNotch`): over a
  // live page the view stays, the nub swelled under the pointer, while the page under it is a still for the tooltip —
  // going from under the pointer and coming back once the tooltip had gone, it changed the pointer's cursor and drew
  // the nub afresh each way (2026-10-16).
  const [tip, setTip] = useState<{ label: string; where: "pill" | "nub" } | null>(null);
  const openTip = tip;
  useLayoutEffect(() => {
    // (The row's buttons are in the card while the answer floats: their band is above the row where it is, not the
    // pill's place — 2026-10-10.)
    const el = openTip === null ? null : openTip.where === "pill" ? (inCard ? footRef.current : barRef.current) : nubRef.current;
    if (openTip === null || el === null) {
      const timer = window.setTimeout(() => {
        engine.setCover("bar-tip", null);
        engine.setCover("nub-tip", null);
      }, TIP_LINGER_MS);
      return () => window.clearTimeout(timer);
    }
    const box = stageBox(el);
    if (box === null) return;
    if (openTip.where === "pill") {
      engine.setCover("nub-tip", null);
      engine.setCover("bar-tip", { x: box.x - TIP_BAND_REACH, y: box.y - TIP_BAND_H, w: box.w + TIP_BAND_REACH * 2, h: TIP_BAND_H });
    } else {
      engine.setCover("bar-tip", null);
      engine.setCover("nub-tip", { x: box.x - TIP_SIDE_W, y: box.y - TIP_BAND_H, w: TIP_SIDE_W + box.w, h: box.h + TIP_BAND_H }, { underNotch: true });
    }
  }, [engine, openTip, inCard]);
  useEffect(
    () => () => {
      engine.setCover("bar-tip", null);
      engine.setCover("nub-tip", null);
    },
    [engine],
  );
  // A button that goes while its tooltip is open (the row changing for dictation) never says it closed.
  const closeTips = useCallback(() => setTip(null), []);
  // (By where it is as well as what it says: the pill's Dictate is not the nub's.)
  const someTip = (label: string, where: "pill" | "nub"): BarTip => ({
    open: openTip?.label === label && openTip.where === where,
    shown: shownCover(where === "pill" ? "bar-tip" : "nub-tip"),
    onOpenChange: (open) => setTip((current) => (open ? { label, where } : current?.label === label && current.where === where ? null : current)),
  });
  // (In the prompt's view the pill's buttons have none: a tooltip's band is the shell's, which lies under the page.)
  const barTip = (label: string): BarTip => (overView ? NO_TIP : someTip(label, "pill"));
  const nubTip = (label: string): BarTip => someTip(label, "nub");
  const faceLabel = `Ask about ${group.title}`;
  // (Not while the nub's menu is out: its droplets say what they are.)
  const faceTip = nubTip(faceLabel);
  if (menuOpen) faceTip.open = false;
  // Over a live page the pointer rests on the notch view, which Base UI never hears: the nub's tooltip opens for the
  // view's hover as for its own — its mark alone does not say what it is for. Its band given way (a cover), the page
  // under it is a still, the view still over it with the pointer; the pointer gone, so is the tooltip.
  useEffect(() => {
    if (!viewHover || menuOpen) return;
    const timer = window.setTimeout(() => setTip({ label: faceLabel, where: "nub" }), TIP_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      setTip((current) => (current?.label === faceLabel && current.where === "nub" ? null : current));
    };
  }, [viewHover, menuOpen, faceLabel]);
  // The same for the pill's buttons above the nub as the view draws them: the pointer on one (the view's word) opens the
  // shell's own button's tooltip, beside the shell's button where it stands veiled under the view's.
  useEffect(() => {
    if (!overPage) setViewButtonHover(null);
  }, [overPage]);
  // (And for the menu's droplets as the view draws them: each says what it is beside the shell's own, in its place.)
  useEffect(() => {
    if (viewButtonHover === null) return;
    const ofPill = viewButtonHover === "close" || viewButtonHover === "side";
    if (ofPill ? !closeUp : !menuLive) return;
    const label = viewButtonHover === "close" ? "Close" : viewButtonHover === "side" ? "Chat at the side" : nubDropletLabel(viewButtonHover);
    const timer = window.setTimeout(() => setTip({ label, where: "nub" }), TIP_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      setTip((current) => (current?.label === label && current.where === "nub" ? null : current));
    };
  }, [viewButtonHover, closeUp, menuLive]);

  // The conversations stand where past chats' droplet rests, growing up and left from it.
  const chats = nubDrops()[2]!;
  return (
    <div
      ref={laneRef}
      className="desk-bar-lane"
      data-testid="desk-bar-lane"
      style={{ left: DESK_GAP, right: DESK_GAP, bottom: 0, visibility: capturing ? "hidden" : undefined, "--desk-answer-z": answerZ === undefined ? undefined : String(10 + answerZ) } as React.CSSProperties}
    >
      {/* The docked answer's slot, while a floating one comes back to it (answer-motion.ts draws it). */}
      <div ref={ghostRef} className="desk-answer-ghost" data-testid="desk-answer-ghost" aria-hidden="true" />
      {/* Where a floating answer in hand would land — a tile, as a window's, or the chat's own place — and the chat's
          place hinted as it comes toward it (answer-motion.ts places them). */}
      <div ref={zoneRef} className="desk-answer-zone" data-testid="desk-answer-zone" aria-hidden="true">
        <div className="desk-answer-zone-chat">
          <span className="desk-answer-zone-label">
            <MessagesSquare aria-hidden="true" />
            Chat
          </span>
          <span className="desk-answer-zone-field" />
        </div>
      </div>
      <div ref={hintRef} className="desk-answer-hint" data-testid="desk-answer-hint" aria-hidden="true" />
      {/* Extensions' live pills in the nub's lane (pistachio.ui.setStatus): left of the pill while it is out. */}
      <StatusPills pills={statusPills} raised={statusRaised} shown={!tucked && (!statusRaised || shownCover("pill"))} onWidth={setPillsWidth} />
      {/* One column, the pill's width: the answer rests on the pill, however tall the pill grows. */}
      <div className="desk-bar-column">
        {/* The card of the space the desk just passed from, on its way out with that space's windows (card-pass.ts). */}
        <div ref={leavingRef} className="desk-answer-leaving" aria-hidden="true" />
        {cardShown ? (
          <AnswerCard
            ref={cardRef}
            run={run}
            space={group.title}
            whole={whole}
            shown={answerShown}
            onWhole={() => setWhole((value) => !value)}
            undo={undo}
            onUndo={onUndo}
            onClose={() => setAnswerOpen(false)}
            // (Closed floating, or at the side, it comes back there: its spot is kept.)
            onDismiss={() => setAnswerOpen(false)}
            onPress={(event, edge) => motionRef.current?.press(event, edge)}
            onDock={() => motionRef.current?.dock()}
            onRaise={raiseAnswer}
            footRef={footRef}
            chat={chat}
            conversations={{ groupId: group.id, groups, threads, onChoose: (runId) => (chosen.current = runId) }}
            field={{
              acting,
              dropping: inCard && drop.dragging,
              dropTarget: inCard && fileDrag && !drop.dragging,
              handlers: drop.handlers,
              menu: inCard && fieldMenuUp && fieldMenu !== null ? <FieldMenu ref={fieldMenuRef} menu={fieldMenu} shown={answerShown && shownCover("field-menu")} /> : null,
            }}
          />
        ) : null}
        <div ref={anchorRef} className="desk-bar-anchor">
          {/* (Over the live pages the list stands on the view's pill, in the field's own document: below.) */}
          {!inCard && !overUp && fieldMenuUp && fieldMenu !== null ? <FieldMenu ref={fieldMenuRef} menu={fieldMenu} shown={shownCover("field-menu")} /> : null}
          {/* The pill: its box always where it rests; its glass and row what the nub's motion morphs. */}
          <div
            ref={barRef}
            {...drop.handlers}
            role="region"
            aria-label="Ask Pistachio about this space"
            data-testid="desk-bar"
            data-acting={acting ? "" : undefined}
            data-drop-target={fileDrag && !drop.dragging ? "" : undefined}
            data-compact={compact ? "" : undefined}
            // The pill is the prompt view's, over the pages: this one keeps its box, unseen (shell.css).
            data-over={overUp ? "" : undefined}
            className="desk-bar"
            style={overUp && overHeight > 0 ? { minHeight: overHeight } : undefined}
            onFocus={() => setFocusWithin(true)}
            onBlur={(event) => {
              // (Within the row counts wherever the row lies: in the card, or in the prompt view's document.)
              const next = event.relatedTarget as Node | null;
              if (!event.currentTarget.contains(next) && !(next !== null && composerBox.contains(next))) setFocusWithin(false);
            }}
          >
            {/* Over the live pages, the pill itself: drawn in the prompt's view, the row's box in it (composerBox). */}
            {over !== null && overUp
              ? createPortal(
                  // (No drop handlers of its own: it is drawn through a portal from inside the shell's pill, whose
                  // handlers hear a file dragged or dropped here by React's tree — once.)
                  <div className="desk-prompt-view-anchor" style={overWidth > 0 ? { width: overWidth } : undefined}>
                  {/* Extensions' live pills, beside the pill while it is out (the shell's own row stands unseen under
                      the page meanwhile, measured for the room these take). */}
                  {overPills ? <StatusPillRow pills={statusPills} onAction={sendStatusAction} onRow={sendRowPress} className="desk-prompt-view-pills" shown={pillOpen} raised /> : null}
                  {/* The @ list and the commands stand on the pill here, in the field's own document: the field names
                      them (aria-controls, aria-activedescendant), which only an element of its document answers to;
                      a row pressed leaves the keyboard in the field; and the page under them is itself, not a still. */}
                  {fieldMenuUp && fieldMenu !== null ? <FieldMenu ref={fieldMenuRef} menu={fieldMenu} shown={overListIn} /> : null}
                  <div
                    ref={overPillRef}
                    role="region"
                    aria-label="Ask Pistachio about this space"
                    data-testid="desk-bar-over"
                    data-shown={pillOpen ? "" : undefined}
                    // (Shut, nothing of it is drawn or reached — as the shell's own: its glass and row are what the
                    // nub's motion morphs out of a droplet and back into the nub.)
                    data-compact={compact ? "" : undefined}
                    data-acting={acting ? "" : undefined}
                    data-drop-target={fileDrag && !drop.dragging ? "" : undefined}
                    className="desk-bar desk-bar-over"
                  >
                    <div ref={overFrameRef} className="desk-bar-frame" aria-hidden="true" />
                    {drop.dragging ? <AttachmentDropVeil data-testid="desk-bar-drop-veil" className="inset-1 rounded-[16px]" /> : null}
                    <div ref={overBodyRef} className="desk-bar-body" />
                  </div>
                  </div>,
                  over.host,
                )
              : null}
            <div ref={frameRef} className="desk-bar-frame" aria-hidden="true" />
            {drop.dragging && !inCard && !overUp ? <AttachmentDropVeil data-testid="desk-bar-drop-veil" className="inset-1 rounded-[16px]" /> : null}
            {/* The row's place: the message field's box lies here, or in the card while it floats (composerBox). */}
            <div ref={bodyRef} className="desk-bar-body" />
            {createPortal(
            <TooltipProvider delay={TIP_DELAY_MS}>
              {/* In a floating card the row is a portal: a press on it reaches the card's own handlers by the DOM, never
                  by React's tree (the row stays the pill's child there), so it says itself that the card is pressed —
                  behind a window, it comes back in front (2026-10-10). */}
              <div className="contents" onPointerDownCapture={() => { if (inCardNow.current) raiseAnswer(); }}>
              <BarComposer
                // (Each space's own field: its words kept, and taken up again, as the desk passes — space-chat.ts.)
                key={group.id}
                group={group}
                context={context}
                run={run}
                activity={activity}
                inputRef={inputRef}
                insertRef={insertRef}
                fillRef={fillRef}
                dictateRef={dictateRef}
                undictateRef={undictateRef}
                fileDrag={fileDrag}
                onFieldMenu={setFieldMenu}
                drop={drop}
                answerOpen={cardShown}
                floating={floatingOut}
                inCard={inCard}
                tip={barTip}
                onTipsGone={closeTips}
                onSent={() => setAnswerOpen(true)}
                // Floating, the answer is a window of its own: the button calls out where it is.
                onToggleAnswer={() => {
                  if (!cardShown || !floating) setAnswerOpen((value) => !value);
                  else {
                    raiseAnswer();
                    motionRef.current?.flash();
                  }
                }}
                onIdle={setComposerIdle}
              />
              </div>
            </TooltipProvider>,
              composerBox,
            )}
          </div>
        </div>
      </div>
      <TooltipProvider delay={TIP_DELAY_MS}>
        <DeskNub
          nubRef={nubRef}
          faceRef={faceRef}
          motionRef={nubMotion}
          pill={pillParts}
          onShape={cutNub}
          corner={deskCorner}
          label={{ text: faceLabel, shortcut: askKey }}
          acting={acting}
          floating={floatingOut}
          menuOpen={menuShown}
          chatsOpen={pickerOpen}
          hovered={hovered}
          tucked={tucked}
          faceTip={faceTip}
          tip={nubTip}
          // Over a live page the notch view draws the menu (veiled here: in place for the droplets' tooltips, unseen).
          veiled={overPage && menuBox}
          onFaceEnter={enterNub}
          onFaceLeave={leaveNub}
          onFace={toggleMenu}
          onPrompt={choosePrompt}
          onMic={chooseMic}
          onChats={() => setPickerOpen((open) => !open)}
        >
          {pickerUp ? (
            <ConversationPicker
              ref={pickerRef}
              groupId={group.id}
              groups={groups}
              threads={threads}
              run={run}
              shown={shownCover("conversations")}
              open={pickerOpen && shownCover("conversations")}
              gone={!menuShown}
              place={{ right: -(chats.x + NUB_DROP_R), bottom: -(chats.y + NUB_DROP_R) }}
              onChoose={(runId) => (chosen.current = runId)}
              // (A conversation chosen, or a new one, is what the menu was opened for: it goes in too.)
              onClose={() => {
                setPickerOpen(false);
                setMenuOpen(false);
              }}
            />
          ) : null}
          {/* Over a live page the notch view draws them (veiled here: in place for their tooltips, unseen). */}
          <NubPillClose ref={closeRef} shown={closeUp} veiled={overPage} tip={nubTip("Close")} onClose={stowPill} />
          <NubPillSide ref={sideRef} shown={sideUp} veiled={overPage} tip={nubTip("Chat at the side")} onSide={toSide} />
        </DeskNub>
      </TooltipProvider>
    </div>
  );
});

/** The pill's own row: the field and its buttons; files staged for the message above them. In the pill, or in the card while it floats. */
/** The chat asked for on screen with nothing to show yet: a conversation that comes within this long is the one it was asked for. */
const CHAT_WANTED_MS = 3000;
/** Asked for this soon after the Bar first came up, it was asked for by the launch ("Open the agent chat on launch"). */
const CHAT_LAUNCH_MS = 4000;

/** A file read for a space the person has left meanwhile: staged there, for when they are back (useAttachmentDrop's `keepFor`). */
function keepStagedFor(groupId: string, attachment: ComposerAttachment): void {
  stageInSpace(groupId, attachment);
}

/** A place's chat stands at its desk's trailing side (the chat's place): where it comes up, when it is up (never a word that it is — space-chat.ts's `chatUpOnArrival`). */
function spotAtSide(place: string): boolean {
  const spot = readFloatSpot(place);
  return spot?.floating === true && spot.zone === "chat";
}

function BarComposer({
  group,
  context,
  run,
  activity,
  inputRef,
  insertRef,
  fillRef,
  dictateRef,
  undictateRef,
  fileDrag,
  onFieldMenu,
  drop,
  answerOpen,
  floating,
  inCard,
  tip,
  onTipsGone,
  onSent,
  onToggleAnswer,
  onIdle,
}: {
  group: TabGroupInfo;
  context: GroupContextView | null;
  run: RunSummary | null;
  activity: string | null;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  insertRef: RefObject<((text: string) => void) | null>;
  /** The field holds this, the caret at its end. */
  fillRef: RefObject<((text: string) => void) | null>;
  /** Starts dictation (the nub's microphone droplet). */
  dictateRef: RefObject<(() => void) | null>;
  undictateRef: RefObject<(() => void) | null>;
  /** Files are being dragged over the desk: the Bar says it takes them. */
  fileDrag: boolean;
  onFieldMenu: (menu: FieldMenuState | null) => void;
  drop: ReturnType<typeof useAttachmentDrop>;
  answerOpen: boolean;
  /** The answer floats, a window of its own: the button says so, and calls it out. */
  floating: boolean;
  /** It is the floating card's: the answer is right above it, and needs no button of its own. */
  inCard: boolean;
  tip: (label: string) => BarTip;
  /** The row's buttons changed under the pointer: whatever tooltip was open has gone with its button. */
  onTipsGone: () => void;
  onSent: () => void;
  onToggleAnswer: () => void;
  /** Whether it holds nothing and nothing is going on in it: the pill may then go back into the nub. */
  onIdle: (idle: boolean) => void;
}) {
  const sendMessage = useAppStore((state) => state.sendAgentMessage);
  const interrupt = useAppStore((state) => state.interruptAgent);
  // Where the NEXT conversation runs (docs/cloud-sync-design.md §10.4; the sidebar console's toggle until 2026-11-16):
  // on this Mac, at this desk — or, the tray's cloud button pressed, in the cloud browser, in its own copy of the
  // Profile's sessions. Seeded from the stored preference; only a fresh conversation can choose (an open one already
  // runs somewhere), and a cloud run has no desk: it is not scoped to this space's windows.
  const startCloudRun = useAppStore((state) => state.startCloudRun);
  const cloud = useAppStore((state) => state.cloud);
  const profileId = useAppStore((state) => state.snapshot?.activeSpaceId ?? null);
  const runByDefault = useAppStore((state) => state.settings.cloud.runByDefault);
  const [cloudMode, setCloudMode] = useState(runByDefault);
  useEffect(() => setCloudMode(runByDefault), [runByDefault]);
  const readiness = cloudReadiness(cloud, profileId);
  const toCloud = run === null && cloudMode && readiness.ready;
  /** This composer is up: one left behind by a change of space touches nothing the Bar shares with the next. */
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  // (The space's own words: the composer is made anew for each space — DeskBar keys it — and takes up what was left.)
  const [value, setValue] = useState(() => spaceChat(group.id).draft);
  useEffect(() => {
    keepSpaceChat(group.id, { draft: value });
  }, [group.id, value]);
  const [caret, setCaret] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  /** A mention menu the person dismissed (Escape) stays away until the next `@`. */
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [commandIndex, setCommandIndex] = useState(0);
  /** A command menu the person dismissed (Escape) stays away until the field's `/` goes. */
  const [commandsDismissed, setCommandsDismissed] = useState(false);
  const webProvider = useAppStore((state) => state.settings.search.webProvider);
  const commandSettings = useMemo<CommandSettings>(() => ({ webProvider }), [webProvider]);
  // The Bar's own commands, then each extension's (docs/extensions.md §2): the same array while the extensions stand.
  const extensions = useAllExtensions();
  const catalog = useMemo(() => barCommandsFor(extensions), [extensions]);
  // A list put away stays away only while what it was for is there: the field emptied, or its `/` gone, however
  // that came about (sent, a command run, edited), the next `/` or `@` opens its list.
  useEffect(() => {
    if (!value.startsWith("/")) setCommandsDismissed(false);
    if (value === "") setDismissedAt(null);
  }, [value]);
  const fileRef = useRef<HTMLInputElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const acting = agentIsActing(run);
  /** The conversation cannot be left for a new one until its turn here is stopped (never so a cloud run: lib/cloud.ts). */
  const held = agentHoldsChat(run);
  const { staged, setStaged } = drop;
  const doneRef = useRef<HTMLButtonElement>(null);

  // Dictation: while the microphone listens the field gives way to what it
  // hears, and what was said goes in where the caret was — to be read back
  // and sent, as the console's composer does.
  const [canDictate] = useState(dictationSupported);
  /** The keyboard back in the field, unless it has gone somewhere else meanwhile (a document's window). */
  const refocus = useCallback(
    (caretAt?: number) => {
      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el === null) return;
        // (The field's own document: the shell's, or the prompt view's over a live page.)
        const active = el.ownerDocument.activeElement;
        if (active !== null && active !== el.ownerDocument.body && el.closest(".desk-bar")?.contains(active) !== true) return;
        focusField(el);
        if (caretAt !== undefined) el.setSelectionRange(caretAt, caretAt);
      });
    },
    [inputRef],
  );
  const voice = useDictation({
    onText: (spoken) => {
      // The field keeps its selection while it is hidden.
      const el = inputRef.current;
      const next = spokenInsert(value, el?.selectionStart ?? value.length, el?.selectionEnd ?? value.length, spoken);
      setValue(next.text);
      setCaret(next.caret);
      refocus(next.caret);
    },
    onError: (message) => {
      drop.reject(message);
      refocus();
    },
  });
  const listening = voice.phase !== "idle";
  const startDictation = (): void => {
    drop.dismissRejection();
    voice.start();
  };
  useEffect(() => {
    dictateRef.current = startDictation;
    // (Put away listening, the recording goes: nothing is transcribed into a field no one sees.)
    undictateRef.current = () => {
      if (voice.phase !== "idle") voice.cancel();
    };
    return () => {
      dictateRef.current = null;
      undictateRef.current = null;
    };
  });
  const discardDictation = (): void => {
    voice.cancel();
    refocus();
  };
  useEffect(() => {
    onTipsGone();
    // Listening, the keyboard is on Done: Enter or Space finishes, Escape discards. (From the nub's too — its
    // microphone droplet clicked with the keyboard on the nub, which would otherwise hear Enter and Escape itself.)
    if (listening) {
      const own = doneRef.current?.ownerDocument ?? document;
      const active = own.activeElement ?? document.activeElement;
      if (active === null || active === own.body || active === document.body || active.closest(".desk-bar, .desk-nub") !== null) focusField(doneRef.current);
    }
  }, [listening, onTipsGone]);
  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing || (event.key !== "Escape" && event.key !== "Enter")) return;
      // A key in a document's window, or in a field elsewhere, is theirs; Enter on one of the Bar's buttons presses it.
      const at = elementOf(event.target);
      const target = at !== null && at !== at.ownerDocument.body ? at : null;
      if (target !== null && target.closest(".desk-bar") === null) return;
      if (event.key === "Enter" && (target?.tagName === "BUTTON" || event.shiftKey || event.metaKey || event.altKey || event.ctrlKey)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") discardDictation();
      else voice.finish();
    };
    // Capturing, so the Bar's own Escape (closing the answer) waits for it. (In the prompt's view too, where the keys
    // are while the pill lies over a live page.)
    return listenInBoth("keydown", onKey, true);
  });

  // The group's files that can be mentioned: those whose bytes are on this Mac.
  const files = useMemo(() => (context?.items ?? []).filter((item): item is MentionFile => item.kind === "file" && item.here), [context]);
  const names = useMemo(() => files.map((file) => file.name), [files]);
  const spans = useMemo(() => mentionsIn(value, names), [value, names]);
  // (A mention accepted, or dismissed, is not being typed: Enter sends, Tab leaves.)
  const typing = activeMention(value, caret, names, dismissedAt);
  const typed = typing?.query ?? null;
  const candidates = useMemo(() => (typed === null ? [] : mentionCandidates(files, typed)), [files, typed]);
  // The commands a `/` at the head of the field offers, while the caret is in its word (lib/desk/slash-commands.ts).
  const commandTyping = listening || commandsDismissed ? null : commandQuery(value, caret);
  const commandTyped = commandTyping?.query ?? null;
  const commands = useMemo(() => (commandTyped === null ? [] : commandCandidates(commandTyped, catalog)), [commandTyped, catalog]);
  const commandsOpen = commands.length > 0;
  const commandLit = Math.min(commandIndex, Math.max(0, commands.length - 1));
  /** The command the field holds, marked in the mirror, its hint after it while nothing follows it. */
  const command = listening ? null : commandSpan(value, catalog);
  const mentionsOpen = !listening && !commandsOpen && typing !== null && candidates.length > 0;
  const lit = Math.min(mentionIndex, Math.max(0, candidates.length - 1));

  /** The field as tall as what is in it (up to its max-height). */
  const fit = useCallback(() => {
    const el = inputRef.current;
    if (el === null) return;
    el.style.height = "auto";
    el.style.height = `${String(el.scrollHeight)}px`;
    if (mirrorRef.current !== null) mirrorRef.current.scrollTop = el.scrollTop;
  }, [inputRef]);
  // (Hidden while dictating, it has no height to measure; shown again, it is measured afresh.)
  useLayoutEffect(fit, [value, listening, fit]);
  // Laid out narrower or wider — moved into a floating card, the card resized — its lines wrap afresh: measured again.
  useEffect(() => {
    const el = inputRef.current;
    if (el === null || typeof ResizeObserver !== "function") return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [inputRef, fit]);

  /** Put text at the caret, as if typed. */
  const insertText = useCallback(
    (text: string) => {
      const el = inputRef.current;
      const at = el?.selectionStart ?? value.length;
      const next = `${value.slice(0, at)}${text}${value.slice(el?.selectionEnd ?? at)}`;
      setValue(next);
      const moved = at + text.length;
      setCaret(moved);
      requestAnimationFrame(() => {
        focusField(el ?? null);
        el?.setSelectionRange(moved, moved);
      });
    },
    [inputRef, value],
  );
  useEffect(() => {
    insertRef.current = insertText;
    // (And for whatever is put into this space's field from outside the Bar that is up: insertInSpace.)
    const stop = takeTextFor(group.id, insertText);
    return () => {
      insertRef.current = null;
      stop();
    };
  }, [group.id, insertRef, insertText]);

  const pick = useCallback(
    (file: MentionFile) => {
      if (typing === null) return;
      const el = inputRef.current;
      const next = insertMention(value, typing.start, caret, file.name);
      setValue(next.text);
      setCaret(next.caret);
      setMentionIndex(0);
      requestAnimationFrame(() => {
        focusField(el ?? null);
        el?.setSelectionRange(next.caret, next.caret);
      });
    },
    [caret, inputRef, typing, value],
  );

  /** The field holds `text`, the caret at `at`, and the keyboard is in it. */
  const fill = (text: string, at: number): void => {
    const el = inputRef.current;
    setValue(text);
    setCaret(at);
    requestAnimationFrame(() => {
      focusField(el ?? null);
      // Typed into before this frame (keys struck right after a command was chosen), the caret stays where the typing
      // left it: put back at `at`, the rest of the words would go in ahead of the first.
      if (el?.value === text) el.setSelectionRange(at, at);
    });
  };
  useEffect(() => {
    fillRef.current = (text) => fill(text, text.length);
    return () => {
      fillRef.current = null;
    };
  });

  /**
   * A command chosen from the menu: Enter (or a click) runs one that needs
   * nothing more, with whatever follows its word; Tab — or a command that
   * waits for what it takes — puts it in the field, to go on typing after.
   */
  const chooseCommand = (chosen: BarCommand, how: "run" | "complete"): void => {
    if (commandTyping === null) return;
    setCommandIndex(0);
    if (how === "run" && chosen.arg?.required !== true) {
      runCommand(chosen, value.slice(commandTyping.end).trim());
      return;
    }
    const next = insertCommand(value, commandTyping.end, chosen);
    fill(next.text, next.caret);
  };

  /**
   * A command sent: a request to Pistachio goes as the message it stands for
   * (lib/desk/slash-commands.ts, `commandPrompt`); the rest the Bar does
   * itself, and the field empties (files staged stay for the next message).
   * One that waits for what it takes stays in the field, its hint saying what.
   */
  const runCommand = (chosen: BarCommand, args: string): void => {
    if (chosen.arg?.required === true && args === "") {
      const next = insertCommand(value, /^\/\S*/.exec(value)?.[0].length ?? value.length, chosen);
      fill(next.text, next.caret);
      return;
    }
    const prompt = commandPrompt(chosen.id, args);
    if (prompt !== null) {
      send(prompt);
      return;
    }
    const store = useAppStore.getState();
    if (chosen.id === "new" && held) {
      store.showNotice("Stop the agent first, then start a new conversation", { tone: "warning" });
      return;
    }
    setValue("");
    setCaret(0);
    // An extension's (docs/extensions.md §2): main runs it — its declared command (a prompt or an event), or a Chrome
    // extension's action — on this space and the window in use.
    if (chosen.extension !== undefined) {
      runExtensionBarCommand(chosen.extension, args, group.id);
      // (The extension has it now: the field lets go, and the pill goes in unless something else holds it out — an
      // answer docked on it — so the window in use is live again at once: `/record`'s page never stands frozen as its
      // still under the pill, the person's first click on it landing on the shell.)
      const field = inputRef.current;
      if (field !== null && field.ownerDocument.activeElement === field) field.blur();
      return;
    }
    switch (chosen.id) {
      case "search":
        void store.createTab(webSearchUrl(args, webProvider));
        break;
      case "open":
        void store.createTab(isProbablyUrl(args) ? args : webSearchUrl(args, webProvider));
        break;
      case "find":
        // On the window in use, by meaning when smart find is on (else the words as typed); `fill`, so the Find bar
        // shows these words even while it is open on others (its field is otherwise the person's).
        void shellApi()
          .find({ type: "search", query: args, forward: true, mode: "smart", fill: true })
          .catch(() => store.showNotice("There's no page to find in", { tone: "warning" }));
        break;
      case "new":
        startNewConversation();
        break;
      case "feedback":
        // (Main attaches the conversation open here, as it does for the form: a report is enough to see what the person saw.)
        void store.submitFeedback({ message: args, reaction: null }).then((outcome) =>
          store.showNotice(outcome.ok ? "Your feedback has been received. Thank you." : outcome.error, { tone: outcome.ok ? "success" : "warning" }),
        );
        break;
      case "arrange":
        if (!arrangeDesk("smart")) store.showNotice("The desk can't be arranged just now", { tone: "warning" });
        break;
      case "tidy":
        void store.tidyTabs();
        break;
      case "remember":
        nativeApi()
          ?.groupContext({ type: "addText", groupId: group.id, title: group.title, kind: "fact", text: args })
          .then(() => store.showNotice(`Saved to ${group.title}'s context`, { tone: "success" }))
          .catch(() => store.showNotice("That fact could not be saved", { tone: "warning" }));
        break;
      case "screenshot":
        if (!screenshotView()) store.showNotice("There's nothing on the desk to capture yet", { tone: "warning" });
        break;
      case "share":
        // This space, live (shared already: its Live card).
        void shareSpace(group.id);
        break;
      case "draw":
        toggleLiveDrawing();
        break;
      case "note":
        void newNoteTitled(args);
        break;
      case "brief":
        store.openBrief();
        break;
      case "terminal":
        void store.newTerminal();
        break;
      case "extension": {
        // A draft folder first (main makes it in the dev folder, where it will land paused for the person's approval),
        // then the wish to Pistachio, who writes the extension there (docs/extensions.md §8).
        const wish = args;
        void extensionsRequest({ type: "draftFolder", name: extensionDraftName(wish) }).then((response) =>
          // (Always at this desk: the draft is a folder on this Mac, written by main's author turn — the cloud browser
          // has neither the folder nor the tools, whatever the next conversation is set to run in.)
          send(extensionPrompt(wish, response?.type === "folder" ? response.path : null, response?.type === "folder" ? (response.author ?? null) : null), { local: true }),
        );
        break;
      }
      default:
        break;
    }
  };

  // The menu is drawn beside the Bar, where the glass behind it is the desk's (DeskBar). What it is handed to choose
  // with reads the composer as it is when chosen (`chooseRef`), so the menu reported changes only when it does.
  const chooseRef = useRef({ mention: (_file: MentionFile): void => undefined, command: (_chosen: BarCommand): void => undefined });
  chooseRef.current = { mention: (file) => pick(file), command: (chosen) => chooseCommand(chosen, "run") };
  const pickMention = useCallback((file: MentionFile) => chooseRef.current.mention(file), []);
  const pickCommand = useCallback((chosen: BarCommand) => chooseRef.current.command(chosen), []);
  const grouped = commandTyped === "";
  useEffect(() => {
    onFieldMenu(
      commandsOpen
        ? { kind: "commands", candidates: commands, grouped, index: commandLit, settings: commandSettings, pick: pickCommand, point: setCommandIndex }
        : mentionsOpen
          ? { kind: "mentions", candidates, index: lit, pick: pickMention, point: setMentionIndex }
          : null,
    );
  }, [candidates, commandLit, commandSettings, commands, commandsOpen, grouped, lit, mentionsOpen, onFieldMenu, pickCommand, pickMention]);
  useEffect(() => () => onFieldMenu(null), [onFieldMenu]);

  // The field waiting on what its command must have, there is nothing to send yet.
  const empty = (value.trim() === "" && staged.length === 0) || commandWaiting(value, catalog);
  const idle = value === "" && staged.length === 0 && drop.rejection === null && !listening && !acting;
  useEffect(() => onIdle(idle), [idle, onIdle]);
  // How this space's cloud start went, heard by whichever composer of the space is up when it answers.
  const cloudStarted = useRef<(result: CloudStart) => void>(() => undefined);
  cloudStarted.current = (result) => {
    if (!result.ok) {
      drop.reject(result.error);
      return;
    }
    setValue("");
    setCaret(0);
    setStaged([]);
    onSent();
  };
  useEffect(() => hearCloudStart(group.id, (result) => cloudStarted.current(result)), [group.id]);
  /** A cloud start from this space is under way: where the next conversation runs is not to be changed meanwhile. */
  const cloudBusy = useSyncExternalStore(
    watchCloudStarts,
    () => cloudStarting(group.id),
    () => false,
  );
  // The conversation a cloud start made is in this space: what is sent from here on continues it.
  const hasRun = run !== null;
  useEffect(() => {
    if (hasRun) cloudStartArrived(group.id);
  }, [group.id, hasRun]);
  /** Send `text` as the person's message, with the files staged and those it @mentions. */
  const send = (text: string, where: { local?: boolean } = {}): void => {
    const origin = group.id;
    // A cloud conversation asked for from this space is still on its way (control has yet to answer, or its first
    // word to arrive): nothing more goes from here meanwhile — to the cloud, where it would be a second conversation,
    // or to this Mac, where the same words would run twice. The field keeps what it holds, and says why once there
    // is something new in it to say it about.
    if (cloudStarting(origin)) {
      if (here.current && (cloudStartTaken(origin) || where.local === true)) drop.reject("The cloud browser is starting this conversation. Send this once it has begun.");
      return;
    }
    const mentioned = [...new Set(mentionsIn(text, names).map((span) => span.name))].flatMap((name) => files.filter((file) => file.name === name).slice(0, 1));
    const textBlocks = staged.flatMap((file) => {
      if (file.kind === "text") return [formatAttachmentText(file.name, file.text ?? "")];
      if (file.kind === "selection") return [formatSelectionText(file.name, file.url, file.text ?? "")];
      return [];
    });
    const attachments = toAgentAttachments(staged);
    /**
     * Each file @mentioned rides with the message, as the agent would read it: its text, or the file itself. One that
     * cannot (too large, a kind no model reads) is named: at this desk the agent reads it with its own tool, and in
     * the cloud — which has no desk, and none of this space's context — it is told the file stayed behind.
     */
    const withMentions = async (cloud: boolean): Promise<string[]> => {
      const mentionBlocks: string[] = [];
      const api = nativeApi();
      for (const file of mentioned) {
        const reading = api === null ? null : await api.groupFileForMessage(origin, file.id).catch(() => null);
        if (reading?.kind === "text") mentionBlocks.push(formatAttachmentText(file.name, reading.text));
        else if (reading?.kind === "file" && attachments.length < MAX_MESSAGE_FILES) attachments.push({ id: crypto.randomUUID(), name: file.name, mediaType: reading.mediaType, url: reading.dataUrl } satisfies AgentAttachment);
        else if (cloud) mentionBlocks.push(`“${file.name}” is a file in the person's browser that could not be sent along${reading?.kind === "reference" ? ` (${reading.reason})` : ""}: say so if the answer needs it.`);
        else mentionBlocks.push(`“${file.name}” is in this space's context as ${file.id}${reading?.kind === "reference" ? ` (${reading.reason})` : ""}: read it with context_read.`);
      }
      return mentionBlocks;
    };
    // To the cloud browser: the one send that can be refused where it stands (the Profile lost its key, control is
    // unreachable), so the field keeps what was typed until control has taken it, and says the refusal in its banner.
    if (toCloud && where.local !== true) {
      // (One start at a time from a space: checked above, and taken here.)
      if (!beginCloudStart(origin)) return;
      drop.dismissRejection();
      // How it went is this space's to hear (lib/desk/cloud-start.ts): its composer when one is up — this one, or the
      // one made when the person came back — and otherwise where its field is kept. A refusal with the person in
      // another space is said there, since the banner is the field's.
      const title = group.title;
      // Where it runs is read now, as it is sent: the Profile and the page in view (cloudStartContext), not whichever
      // are in view once the files it mentions have been read.
      const where = cloudStartContext(useAppStore.getState().snapshot);
      const settle = (result: CloudStart): void =>
        settleCloudStart(origin, result, (error) => useAppStore.getState().showNotice(`${title}'s message was not sent to the cloud browser: ${error}`, { tone: "warning" }));
      const go = async (): Promise<void> => {
        const mentionBlocks = await withMentions(true);
        // (Named with its space: the conversation control makes is this space's from then on — main binds it, and
        // shows it here as its first word comes, or when the person is back. RunHub.cloudStarted.)
        settle(await startCloudRun({ ...where, groupId: origin, intent: [text, ...mentionBlocks, ...textBlocks].filter((block) => block !== "").join("\n\n"), ...(attachments.length === 0 ? {} : { attachments }) }));
      };
      void go().catch(() => settle({ ok: false, error: "The cloud browser could not be reached" }));
      return;
    }
    if (here.current) {
      setValue("");
      setCaret(0);
      setStaged([]);
      drop.dismissRejection();
      onSent();
    } else if (staged.length > 0) {
      // (Sent from a composer the person has left — a command that had something to fetch first: what it took along is
      // no longer staged in its space, and the Bar's own list is the next space's by now.)
      keepSpaceChat(origin, { staged: [] });
    }
    const go = async (): Promise<void> => {
      const mentionBlocks = await withMentions(false);
      // The desk is the subject, not the page in view: the desk block tells the agent what is on it. And the message
      // is this space's, though the person has gone on while a file was read (main: RunHub.start).
      //
      // Handed to main, not waited on: main answers a message when the turn it started has ended, and one sent
      // meanwhile is a steer of that very turn — held in line behind main's answer, it would reach the agent only
      // once there was nothing left to steer. The line (queueSpaceSend) is for the reading of files alone: the
      // messages reach main in the order they were sent, which is the order main takes them in.
      void sendMessage([text, ...mentionBlocks, ...textBlocks].filter((block) => block !== "").join("\n\n"), attachments, { page: false, groupId: origin });
    };
    // (In the order sent, whichever composer of this space sent each: lib/desk/space-chat.ts.)
    void queueSpaceSend(origin, go);
  };
  const submit = (): void => {
    if (value.trim() === "" && staged.length === 0) return;
    // A message that starts with a command's name is that command (any other `/word` is a message).
    const parsed = parseCommand(value, catalog);
    if (parsed === null) send(value.trim());
    else runCommand(parsed.command, parsed.args);
  };

  const onFieldKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (commandsOpen && !event.nativeEvent.isComposing) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setCommandIndex((commandLit + step + commands.length) % commands.length);
        return;
      }
      if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
        event.preventDefault();
        const chosen = commands[commandLit];
        if (chosen !== undefined) chooseCommand(chosen, event.key === "Tab" ? "complete" : "run");
        return;
      }
      if (event.key === "Escape") {
        // The menu goes, and stays away while the field starts with this `/`; the answer card stays.
        event.preventDefault();
        event.stopPropagation();
        setCommandsDismissed(true);
        return;
      }
    }
    if (mentionsOpen && !event.nativeEvent.isComposing) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setMentionIndex((lit + step + candidates.length) % candidates.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        const chosen = candidates[lit];
        if (chosen !== undefined) pick(chosen);
        return;
      }
      if (event.key === "Escape") {
        // The menu goes; the answer card stays (the Bar's own Escape is not reached).
        event.preventDefault();
        event.stopPropagation();
        setDismissedAt(typing?.start ?? null);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };
  const noteCaret = (event: React.SyntheticEvent<HTMLTextAreaElement>): void => setCaret(event.currentTarget.selectionStart);
  /** The tray's New conversation: as the conversations' own, an empty one for the group, which the next message starts. */
  const startNewConversation = (): void => {
    nativeApi()
      ?.deskConversation({ type: "new", groupId: group.id })
      .catch((failure: unknown) => {
        useAppStore.getState().showNotice(failure instanceof Error ? failure.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "A new conversation could not be started", { tone: "warning" });
      });
  };

  const placeholder = fileDrag
    ? "Drop here to attach to your message"
    : acting
      ? `${activity ?? "Working"}… type to steer`
      : run === null || TERMINAL.has(run.status) || run.messages.length === 0
        ? files.length > 0
          ? `Ask about ${group.title}… (/ for commands, @ for files)`
          : `Ask about ${group.title}… (/ for commands)`
        : "Ask a follow-up…";
  return (
    <div className="flex flex-col">
      {drop.rejection === null ? null : (
        <div role="status" className="mx-2.5 mt-2 flex items-start gap-1.5 rounded-md bg-amber-100 px-2 py-1 text-[11px] leading-4 text-amber-900">
          <span className="min-w-0 flex-1">{drop.rejection}</span>
          <button type="button" aria-label="Dismiss" onClick={drop.dismissRejection} className="shrink-0 cursor-pointer rounded-xs p-0.5 hover:bg-amber-400">
            <X className="size-3" aria-hidden="true" />
          </button>
        </div>
      )}
      {/* Whose plan the next turn runs on, when it is the person's own (docs/ai-plans.md §5). */}
      <PlanLine className="mx-3 mt-2" />
      {staged.length === 0 ? null : (
        <div className="desk-bar-staged mx-2.5 mt-2 flex flex-wrap items-end gap-1.5" data-testid="desk-bar-staged">
          {staged.map((file) => (
            <span key={file.id} className="group/chip relative">
              {file.kind === "image" ? (
                <img src={file.url} alt={file.name} title={file.name} draggable={false} className="block h-9 w-auto max-w-20 rounded-sm object-cover shadow-border" />
              ) : (
                <span title={file.kind === "selection" ? `Selected on ${file.name}` : file.name} data-testid={file.kind === "selection" ? "staged-selection" : undefined} className="flex h-7 max-w-44 items-center gap-1.5 rounded-sm bg-background-200 px-2 text-label-12 text-gray-900 shadow-border">
                  {file.kind === "selection" ? <TextQuote className="size-3 shrink-0 text-gray-700" aria-hidden="true" /> : <FileText className="size-3 shrink-0 text-gray-700" aria-hidden="true" />}
                  <span className="truncate">{file.kind === "selection" ? selectionChipLabel(file.text ?? "") : file.name}</span>
                </span>
              )}
              <button
                type="button"
                title="Remove"
                aria-label={file.kind === "selection" ? "Remove selection" : `Remove ${file.name}`}
                onClick={() => setStaged((prev) => prev.filter((entry) => entry.id !== file.id))}
                className="absolute -top-1.5 -right-1.5 grid size-4 cursor-pointer place-items-center rounded-full bg-gray-1000 text-background-100 opacity-0 transition-opacity group-hover/chip:opacity-100 focus-visible:opacity-100"
              >
                <X className="size-2.5" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="desk-bar-row" data-listening={listening ? "" : undefined}>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          data-testid="desk-bar-attach-input"
          onChange={(event) => {
            const files = event.currentTarget.files;
            if (files !== null && files.length > 0) void drop.addFiles(files);
            event.currentTarget.value = "";
          }}
        />
        {/* Discard at the leading end, clear of where the microphone was: a second press there only listens on. */}
        {listening ? (
          <>
            <BarButton label="Discard recording" testId="desk-bar-dictation-discard" tip={tip("Discard recording")} onClick={discardDictation}>
              <X aria-hidden="true" />
            </BarButton>
            <DictationWave dictation={voice.dictation} phase={voice.phase} />
          </>
        ) : null}
        {listening ? null : (
          <BarTray>
            <BarButton label="Attach files" testId="desk-bar-attach" tip={tip("Attach files")} onClick={() => fileRef.current?.click()}>
              <Paperclip aria-hidden="true" />
            </BarButton>
            <BarButton
              label="New conversation"
              testId="desk-bar-new-conversation"
              unavailable={held || run === null}
              tip={tip(held ? "Stop the agent first" : "New conversation")}
              onClick={startNewConversation}
            >
              <SquarePen aria-hidden="true" />
            </BarButton>
            {cloud.available ? (
              <BarButton
                label="Run in cloud"
                testId="desk-bar-cloud"
                pressed={toCloud}
                unavailable={run !== null || !readiness.ready || cloudBusy}
                tip={tip(
                  cloudBusy
                    ? "The cloud browser is starting this conversation"
                    : run !== null
                      ? isCloudRun(run)
                        ? "This conversation is already running in the cloud browser"
                        : "This conversation runs at this desk. Start a new one to run in the cloud"
                      : (readiness.reason ?? (toCloud ? "The next conversation runs in the cloud browser" : "Run the next conversation in the cloud browser")),
                )}
                onClick={() => setCloudMode((mode) => !mode)}
              >
                <Cloud aria-hidden="true" />
              </BarButton>
            ) : null}
          </BarTray>
        )}
        <div className="desk-bar-field" hidden={listening}>
          {/* The mentions, lit behind the field's own text (which stays the field's, caret and all). */}
          <div ref={mirrorRef} aria-hidden="true" className="desk-bar-mirror text-copy-14 px-1 py-[7px] text-[15px] leading-[22px]">
            {spans.length === 0 && command === null ? null : mirrorSegments(value, spans, command)}
          </div>
          <Textarea
            ref={inputRef}
            data-testid="desk-bar-input"
            aria-label={acting ? "Steer Pistachio" : "Ask Pistachio"}
            aria-autocomplete="list"
            aria-expanded={commandsOpen || mentionsOpen}
            aria-controls={commandsOpen ? "desk-commands" : mentionsOpen ? "desk-mentions" : undefined}
            aria-activedescendant={commandsOpen ? `desk-command-${String(commandLit)}` : mentionsOpen ? `desk-mention-${String(lit)}` : undefined}
            placeholder={placeholder}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setCaret(event.target.selectionStart);
              setMentionIndex(0);
              setCommandIndex(0);
              if (dismissedAt !== null && mentionQuery(event.target.value, event.target.selectionStart)?.start !== dismissedAt) setDismissedAt(null);
            }}
            onSelect={noteCaret}
            onClick={noteCaret}
            onScroll={(event) => {
              if (mirrorRef.current !== null) mirrorRef.current.scrollTop = event.currentTarget.scrollTop;
            }}
            onKeyDown={onFieldKeyDown}
            className="relative max-h-32 min-h-9 flex-1 overflow-y-auto px-1 py-[7px] text-[15px] leading-[22px]"
            variant="bare"
            rows={1}
          />
        </div>
        {run === null || listening || inCard ? null : (
          <BarButton
            label={floating ? "Show where the answer is" : answerOpen ? "Hide the answer" : "Show the answer"}
            testId="desk-bar-answer"
            pressed={answerOpen && !floating}
            floating={floating}
            tip={tip(floating ? "The answer is floating" : answerOpen ? "Hide the answer" : "Show the answer")}
            onClick={onToggleAnswer}
          >
            {floating ? <PictureInPicture2 aria-hidden="true" /> : answerOpen ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}
          </BarButton>
        )}
        {canDictate && !listening ? (
          <BarButton label="Dictate" testId="desk-bar-dictate" tip={tip("Dictate")} onClick={startDictation}>
            <Mic aria-hidden="true" />
          </BarButton>
        ) : null}
        {listening ? (
          <BarButton
            buttonRef={doneRef}
            label="Done"
            testId="desk-bar-dictation-done"
            kind="send"
            unavailable={voice.phase !== "recording"}
            tip={tip("Done")}
            onClick={voice.finish}
          >
            {voice.phase === "transcribing" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
          </BarButton>
        ) : acting ? (
          <BarButton label="Stop" testId="desk-bar-stop" kind="send" tip={tip("Stop")} onClick={() => void interrupt()}>
            <Square className="fill-current" aria-hidden="true" />
          </BarButton>
        ) : (
          // Not `disabled` while empty: a disabled button hears no pointer, and its tooltip would never show.
          <BarButton label="Send" testId="desk-bar-send" kind="send" unavailable={empty} tip={tip("Send")} onClick={submit}>
            <ArrowUp aria-hidden="true" />
          </BarButton>
        )}
      </div>
    </div>
  );
}

/** A new note, opened: titled with what followed `/note` (its first line; the rest its text), or blank as ⌘N's in Notes. */
async function newNoteTitled(text: string): Promise<void> {
  const store = useAppStore.getState();
  if (text === "") return store.newNote();
  // (The notes store is the editor chunk's, asked for when a note is wanted, as store.newNote does.)
  const { useNotes } = await import("../notes/use-notes");
  const [title = "", ...rest] = text.split("\n");
  const body = rest.join("\n").trim();
  const note = await useNotes.getState().create(body === "" ? { title: title.trim() } : { title: title.trim(), markdown: body });
  if (note !== null) store.openNotes(note.id);
}

/**
 * The field's text with its command and mentions marked, for the mirror
 * behind it, and a command's hint after it while nothing follows it (a last
 * line break kept, as the field lays it out).
 */
function mirrorSegments(value: string, spans: ReadonlyArray<{ start: number; end: number }>, command: { end: number; hint: string | null } | null): React.ReactNode[] {
  const marks = [...(command === null ? [] : [{ start: 0, end: command.end, className: "desk-bar-command" }]), ...spans.map((span) => ({ ...span, className: "desk-bar-mention" }))];
  const out: React.ReactNode[] = [];
  let at = 0;
  marks.forEach((mark, index) => {
    if (mark.start > at) out.push(value.slice(at, mark.start));
    out.push(
      <mark key={index} className={mark.className}>
        {value.slice(mark.start, mark.end)}
      </mark>,
    );
    at = mark.end;
  });
  out.push(value.slice(at));
  if (command?.hint != null) {
    out.push(
      <span key="hint" className="desk-bar-hint" data-testid="desk-bar-command-hint">
        {command.hint}
      </span>,
    );
  }
  out.push("\u200b");
  return out;
}

/** The menu over the field: the files an `@` offers, or the commands a `/` does. */
function FieldMenu({ ref, menu, shown }: { ref: React.Ref<HTMLDivElement>; menu: FieldMenuState; shown: boolean }) {
  return menu.kind === "commands" ? <CommandMenu ref={ref} menu={menu} shown={shown} /> : <MentionMenu ref={ref} menu={menu} shown={shown} />;
}

const COMMAND_ICONS: Record<Exclude<BuiltinBarCommandId, "search">, LucideIcon> = {
  open: Globe,
  find: TextSearch,
  summarize: ScrollText,
  compare: Columns2,
  explain: BookOpen,
  translate: Languages,
  research: Telescope,
  new: SquarePen,
  feedback: Megaphone,
  arrange: LayoutGrid,
  tidy: Archive,
  remember: Lightbulb,
  screenshot: Camera,
  share: Radio,
  draw: PenLine,
  note: NotebookPen,
  brief: Newspaper,
  terminal: SquareTerminal,
  extension: Puzzle,
};

/** A row's mark: the search engine's for `/search`, an extension's own (its icon, else its monogram), else the command's. */
function CommandMark({ entry, settings }: { entry: BarCommand; settings: CommandSettings }) {
  if (entry.extension !== undefined) return <ExtensionMark extension={entry.extension} className="desk-command-extension-mark" />;
  if (entry.id === "search") return <SearchProviderLogo provider={settings.webProvider} className="size-4" />;
  const Icon = entry.id.startsWith("ext:") ? Puzzle : COMMAND_ICONS[entry.id as Exclude<BuiltinBarCommandId, "search">];
  return <Icon className="size-4 shrink-0 text-gray-900" aria-hidden="true" />;
}

/**
 * The commands a `/` offers, over the desk above the Bar's leading end, as
 * the @ list is: a bare slash lists them all under their groups, typing
 * narrows them to a list, best first. Each row is its mark, `/name` and what
 * it does; the lit one is run by Enter (or put in the field by Tab), any by
 * a click, and the list scrolls to keep the lit one in sight.
 */
function CommandMenu({ ref, menu, shown }: { ref: React.Ref<HTMLDivElement>; menu: Extract<FieldMenuState, { kind: "commands" }>; shown: boolean }) {
  const listRef = useRef<HTMLDivElement>(null);
  /** Rows below the fold: the list's foot fades, so the groups past it are known to be there. */
  const [more, setMore] = useState(false);
  const measure = useCallback(() => {
    const el = listRef.current;
    if (el !== null) setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 1);
  }, []);
  useLayoutEffect(measure, [measure, menu.candidates]);
  useEffect(() => {
    listRef.current?.querySelector(`#desk-command-${String(menu.index)}`)?.scrollIntoView({ block: "nearest" });
  }, [menu.index]);
  const row = (entry: BarCommand, index: number): React.ReactNode => {
    return (
      <button
        key={entry.id}
        id={`desk-command-${String(index)}`}
        type="button"
        role="option"
        aria-selected={index === menu.index}
        data-testid="desk-command"
        data-command={entry.name}
        data-extension-id={entry.extension?.id}
        className="desk-mention desk-command"
        onMouseDown={(event) => event.preventDefault()}
        onPointerEnter={() => menu.point(index)}
        onClick={() => menu.pick(entry)}
      >
        <CommandMark entry={entry} settings={menu.settings} />
        <span className="shrink-0 text-[13px] font-medium text-gray-1000">/{entry.name}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] text-gray-700">{commandDescription(entry, menu.settings)}</span>
      </button>
    );
  };
  return (
    <div ref={ref} id="desk-commands" role="listbox" aria-label="Commands" data-testid="desk-commands" data-shown={shown ? "" : undefined} className="desk-mentions desk-commands">
      <div ref={listRef} className="desk-commands-list flex flex-col gap-px p-1.5" data-more={more ? "" : undefined} onScroll={measure}>
        {menu.grouped
          ? BAR_COMMAND_GROUPS.map((name) => {
              const rows = menu.candidates.flatMap((entry, index) => (entry.group === name ? [row(entry, index)] : []));
              return rows.length === 0 ? null : (
                <div key={name} role="group" aria-label={name} className="flex flex-col gap-px">
                  <div aria-hidden="true" className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium text-gray-700">
                    {name}
                  </div>
                  {rows}
                </div>
              );
            })
          : menu.candidates.map(row)}
      </div>
    </div>
  );
}

/**
 * The files a mention offers, over the desk above the Bar's leading end:
 * each with its kind, the lit one chosen by Enter or Tab, any by a click.
 */
function MentionMenu({ ref, menu, shown }: { ref: React.Ref<HTMLDivElement>; menu: Extract<FieldMenuState, { kind: "mentions" }>; shown: boolean }) {
  return (
    <div ref={ref} id="desk-mentions" role="listbox" aria-label="Mention a file" data-testid="desk-mentions" data-shown={shown ? "" : undefined} className="desk-mentions">
      <div className="flex flex-col gap-px p-1.5">
        {menu.candidates.map((file, index) => (
          <button
            key={file.id}
            id={`desk-mention-${String(index)}`}
            type="button"
            role="option"
            aria-selected={index === menu.index}
            data-testid="desk-mention"
            className="desk-mention"
            onMouseDown={(event) => event.preventDefault()}
            onPointerEnter={() => menu.point(index)}
            onClick={() => menu.pick(file)}
          >
            <FileGlyph mediaType={file.mediaType} className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate text-[13px] text-gray-1000">{file.name}</span>
            <span className="shrink-0 text-[11px] text-gray-700">{fileKindLabel(file.mediaType, file.name)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The tray at the field's leading end: a plus that, under the pointer or the
 * keyboard, lets out the pill's other tools — attach files, a new
 * conversation — sliding the field aside (shell.css, "The Bar's tray"). (The
 * conversations are the nub's past-chats droplet.) A click on the plus opens
 * or shuts it, for a pointer that cannot hover or one that wants it shut;
 * shut while the pointer is on it, it waits for the pointer to leave and
 * come back.
 */
function BarTray({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const later = (next: boolean, ms: number): void => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(next), ms);
  };
  const shown = open;
  const itemsId = useId();
  return (
    <div
      className="desk-bar-tray"
      data-testid="desk-bar-tray"
      data-open={shown ? "" : undefined}
      onPointerEnter={() => later(true, TRAY_OPEN_MS)}
      onPointerLeave={() => later(false, TRAY_CLOSE_MS)}
      onFocus={() => {
        window.clearTimeout(timer.current);
        setOpen(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        type="button"
        className="desk-bar-button desk-bar-tray-plus"
        data-testid="desk-bar-more"
        aria-label="More"
        aria-expanded={shown}
        aria-controls={itemsId}
        // A press leaves the keyboard where it was.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          window.clearTimeout(timer.current);
          setOpen((value) => !value);
        }}
      >
        <Plus aria-hidden="true" />
      </button>
      {/* Shut, its tools are out of reach as well as out of sight. */}
      <div id={itemsId} className="desk-bar-tray-items" inert={!shown}>
        {children}
      </div>
    </div>
  );
}

/** One of the pill's buttons, its label in a tooltip above it. */
function BarButton({
  buttonRef,
  label,
  testId,
  pressed,
  floating = false,
  kind = "tool",
  unavailable = false,
  tip,
  onClick,
  children,
}: {
  buttonRef?: React.Ref<HTMLButtonElement>;
  label: string;
  testId: string;
  pressed?: boolean;
  /** Marked with a dot: what it stands for floats elsewhere on the desk. */
  floating?: boolean;
  /** Send and Stop are the Bar's filled round button; the rest its quiet ones. */
  kind?: "tool" | "send";
  /** Nothing to do yet (Send with nothing typed): it says so, but still shows its tooltip. */
  unavailable?: boolean;
  tip: BarTip;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip open={tip.open} onOpenChange={tip.onOpenChange}>
      <TooltipTrigger
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        aria-disabled={unavailable ? true : undefined}
        data-testid={testId}
        data-floating={floating ? "" : undefined}
        className={kind === "send" ? "desk-bar-send" : "desk-bar-button"}
        // A press leaves the keyboard where it was.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (!unavailable) onClick();
        }}
      >
        {children}
        {floating ? <span className="desk-bar-floating-dot" aria-hidden="true" /> : null}
      </TooltipTrigger>
      <TooltipContent
        side="top"
        sideOffset={10}
        data-testid="desk-bar-tip"
        data-shown={tip.shown ? "" : undefined}
        // Until the pages under it have given way, it is there but unseen.
        className={tip.shown ? "whitespace-nowrap" : "whitespace-nowrap opacity-0"}
      >
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The latest exchange, over the desk above the Bar: what was asked, the
 * agent's steps as it takes them, its reply as it streams, and anything it
 * asks. "Whole conversation" shows every turn, scrolled to the end.
 */
/** The resize ring's edges and corners, as a floating window's. */
const ANSWER_EDGES: readonly AnswerEdge[] = ["n", "s", "e", "w", "nw", "ne", "sw", "se"];

/** The message field's place in the card, floating: what it says about files, and the @ list over it. */
interface CardField {
  acting: boolean;
  /** Files dragged over it, and over the desk (it takes them). */
  dropping: boolean;
  dropTarget: boolean;
  handlers: ReturnType<typeof useAttachmentDrop>["handlers"];
  menu: React.ReactNode;
}

function AnswerCard({
  ref,
  run,
  space,
  whole,
  shown,
  onWhole,
  undo,
  onUndo,
  onClose,
  onDismiss,
  onPress,
  onDock,
  onRaise,
  footRef,
  chat,
  conversations,
  field,
}: {
  ref: React.Ref<HTMLDivElement>;
  /** Null: no conversation yet (a new one, a space with none) — floating, it stays, a window with nothing in it yet. */
  run: RunSummary | null;
  space: string;
  whole: boolean;
  shown: boolean;
  onWhole: () => void;
  undo: boolean;
  onUndo: () => void;
  onClose: () => void;
  /** Its × (2026-10-09): the card closes, docked, floating or in the chat's place — where it was is kept for the next. */
  onDismiss: () => void;
  /** A press on its header (to lift it off the Bar, or move it) or on an edge of it floating (to resize it): answer-motion.ts's. */
  onPress: (event: PointerEvent, edge?: AnswerEdge) => void;
  /** Its dock button, floating: back onto the Bar. */
  onDock: () => void;
  /** A press anywhere on it: floating behind a window, it comes back in front (DeskEngine.raiseCover). */
  onRaise: () => void;
  /** Where the message field lies, floating (DeskBar moves it there): React keeps it empty. */
  footRef: RefObject<HTMLDivElement | null>;
  /** In the chat's place: its header is a chat's (the conversation's name opening the conversations, its actions), and it shows the whole conversation. */
  chat: boolean;
  /** Every conversation, for the chat's header to choose from (as the nub's past chats). */
  conversations: { groupId: string; groups: readonly TabGroupInfo[]; threads: readonly ThreadListItem[]; onChoose: (runId: string | null) => void };
  field: CardField;
}) {
  // Shown docked, it opens out of the pill's trailing end (the plus → menu morph's open: its clip grows from a circle
  // there, up and left, a little past and back). Played once, as it comes — a clip left on it would make it a
  // backdrop root, its glass blurring nothing — and not again as a floating card docks (answer-motion.ts morphs that).
  const visRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const vis = visRef.current;
    if (!shown || vis === null || typeof vis.animate !== "function" || vis.parentElement?.dataset["mode"] === "detached") return;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const reveal = vis.animate(
      [
        // (Past the card all round at the end: its shadow, and a held card's deeper one, are never cut.)
        { clipPath: "inset(calc(100% - 52px) 0 0 calc(100% - 52px) round 26px)", transform: "translateY(10px)" },
        { clipPath: "inset(-160px round 18px)", transform: "none" },
      ],
      { duration: 350 * nubTimeScale(), easing: "cubic-bezier(0.34, 1.25, 0.64, 1)" },
    );
    return () => reveal.cancel();
  }, [shown]);
  let lastAsked = (run?.messages.length ?? 0) - 1;
  while (run !== null && lastAsked > 0 && run.messages[lastAsked]?.role !== "user") lastAsked -= 1;
  // (A chat shows the whole conversation: the chat's place is its height.)
  const from = whole || chat ? 0 : Math.max(0, lastAsked);
  const earlier = from > 0;
  const title = run === null ? "New conversation" : run.title.trim() === "" ? "Untitled conversation" : run.title;
  // The chat's header's conversations, dropped down from its name; put away with the chat's place.
  const [picking, setPicking] = useState(false);
  const pickerUp = useLinger(picking, CHAT_PICKER_CLOSE_MS);
  const titleRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!chat) setPicking(false);
  }, [chat]);
  useEffect(() => {
    if (!picking) return;
    // A press anywhere else puts them away — a live page's too, which main relays — and Escape, the keys back on the name.
    const offPage = nativeApi()?.onDeskPageInput((input) => {
      if (input === "press" || input === "escape") setPicking(false);
    });
    const onDown = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target !== null && (pickerRef.current?.contains(target) === true || titleRef.current?.contains(target) === true)) return;
      setPicking(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setPicking(false);
      titleRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      offPage?.();
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [picking]);
  const held = agentHoldsChat(run);
  const evidence = useAppStore((state) => state.evidence);
  const replaying = evidence !== null;
  const loadEvidence = useAppStore((state) => state.loadEvidence);
  const closeEvidence = useAppStore((state) => state.closeEvidence);
  const openLiveView = useAppStore((state) => state.openLiveView);
  // (A host that cannot open a live view keeps the button off the header: the store remembers the refusal.)
  const liveViewUnavailable = useAppStore((state) => state.unavailable["openLiveView"] ?? null);
  const newConversation = (): void => {
    nativeApi()
      ?.deskConversation({ type: "new", groupId: conversations.groupId })
      .catch((failure: unknown) => {
        useAppStore.getState().showNotice(failure instanceof Error ? failure.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "A new conversation could not be started", { tone: "warning" });
      });
  };
  // Its layers (shell.css, "The answer, detached"): where it is drawn and its mode are answer-motion.ts's to write,
  // never React's — nothing here sets a style, or data-mode, on them.
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Pistachio's answer"
      data-testid="desk-answer"
      data-shown={shown ? "" : undefined}
      className="desk-answer"
      onPointerDownCapture={onRaise}
    >
      <div ref={visRef} className="desk-answer-vis">
        <div className="desk-answer-frame" aria-hidden="true">
          <div className="desk-answer-lift" />
          <div className="desk-answer-sheen" />
          <div className="desk-answer-flash" />
        </div>
        <div className="desk-answer-content">
          <header className="desk-answer-head flex h-8 shrink-0 items-center gap-1.5 pr-1 pl-3.5" data-testid="desk-answer-head" onPointerDown={(event) => onPress(event.nativeEvent)}>
            <span className="desk-answer-grab" aria-hidden="true" />
            <span className="desk-answer-title min-w-0 flex-1 truncate text-[12px] font-medium text-gray-900" data-testid="desk-answer-title">
              {run?.title ?? "New conversation"}
            </span>
            {/* In the chat's place (shell.css): the conversation's name, which drops down the conversations to choose another. */}
            <button
              ref={titleRef}
              type="button"
              data-testid="desk-chat-title"
              className="desk-answer-chat-title desk-answer-chat-only"
              aria-haspopup="dialog"
              aria-expanded={picking}
              title="Choose a conversation"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setPicking((open) => !open)}
            >
              <span className="min-w-0 truncate">{title}</span>
              <ChevronDown aria-hidden="true" />
            </button>
            <div className="desk-answer-actions flex shrink-0 items-center gap-1">
              {undo && run !== null ? (
                <button type="button" data-testid="desk-undo-layout" className="desk-answer-action desk-answer-not-chat" onMouseDown={(event) => event.preventDefault()} onClick={onUndo}>
                  <Undo2 aria-hidden="true" />
                  Undo layout
                </button>
              ) : null}
              {run !== null && (earlier || whole) ? (
                <button type="button" data-testid="desk-answer-whole" className="desk-answer-action desk-answer-not-chat" aria-pressed={whole} onMouseDown={(event) => event.preventDefault()} onClick={onWhole}>
                  {whole ? "Latest" : "Whole conversation"}
                </button>
              ) : null}
              {/* What the sidebar's console had at its head (until 2026-11-16, when the desk's chat became the only
                  one): the conversation's activity record, a cloud run's live view — and, in the chat's place, where
                  there is the room of a column, the feedback form. (Few, and none in a narrow column: what is left of
                  the header beside the name is what the chat is taken out of its place by — shell.css.) */}
              {run === null ? null : (
                <button
                  type="button"
                  aria-label="Activity record"
                  title={replaying ? "Back to the conversation" : "Activity record"}
                  aria-pressed={replaying}
                  data-testid="desk-answer-evidence"
                  className="desk-bar-button desk-answer-tool"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => (replaying ? closeEvidence() : void loadEvidence())}
                >
                  <FileClock aria-hidden="true" />
                </button>
              )}
              {run === null || run.executor?.kind !== "cloud" || liveViewUnavailable !== null ? null : (
                <button
                  type="button"
                  aria-label="Watch this run in the cloud browser"
                  title="This run works in the cloud browser — watch it live"
                  data-testid="desk-answer-live-view"
                  className="desk-bar-button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void openLiveView(run.runId)}
                >
                  <Monitor aria-hidden="true" />
                </button>
              )}
              {/* (Its form is its own: a press in it is never the card taken in hand.) */}
              <span className="desk-answer-chat-tool" data-testid="desk-chat-feedback" onPointerDown={(event) => event.stopPropagation()}>
                <FeedbackPopover />
              </span>
              {/* The chat's actions: its layout undone, a new conversation (and, as floating, back onto the pill). */}
              {undo && run !== null ? (
                <button type="button" aria-label="Undo layout" title="Undo layout" data-testid="desk-chat-undo" className="desk-bar-button desk-answer-chat-only" onMouseDown={(event) => event.preventDefault()} onClick={onUndo}>
                  <Undo2 aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                aria-label="New conversation"
                title={held ? "Stop the agent first" : "New conversation"}
                data-testid="desk-chat-new"
                className="desk-bar-button desk-answer-chat-only"
                aria-disabled={held || run === null ? "true" : undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (!held && run !== null) newConversation();
                }}
              >
                <SquarePen aria-hidden="true" />
              </button>
              <button type="button" aria-label="Hide the answer" title="Hide (Esc)" data-testid="desk-answer-close" className="desk-bar-button desk-answer-docked-only" onMouseDown={(event) => event.preventDefault()} onClick={onClose}>
                <ChevronDown aria-hidden="true" />
              </button>
              <button type="button" aria-label="Put it back on the pill" title="Put it back on the pill" data-testid="desk-answer-dock" className="desk-bar-button desk-answer-floating-only" onMouseDown={(event) => event.preventDefault()} onClick={onDock}>
                <ArrowDownToLine aria-hidden="true" />
              </button>
              {/* Its ×, last in every state: the card closes (floating or at the side, where it was is kept for the next). */}
              <button type="button" aria-label="Close the chat" title="Close" data-testid="desk-answer-dismiss" className="desk-bar-button" onMouseDown={(event) => event.preventDefault()} onClick={onDismiss}>
                <X aria-hidden="true" />
              </button>
            </div>
          </header>
          {pickerUp ? (
            <div ref={pickerRef} role="dialog" aria-label="Conversations" data-testid="desk-chat-picker" data-open={picking ? "" : undefined} className="desk-chat-picker" inert={!picking}>
              <ConversationList
                groupId={conversations.groupId}
                groups={conversations.groups}
                threads={conversations.threads}
                run={run}
                onChoose={conversations.onChoose}
                onClose={() => setPicking(false)}
              />
            </div>
          ) : null}
          {/* (A wrapper that stays whatever is in it: answer-motion.ts fades it as the card morphs.) */}
          <div className="desk-answer-body relative flex min-h-0 min-w-0 flex-1 flex-col">
            {run !== null && replaying ? (
              // The conversation's activity record, in its place until closed (⌘E, the header's button).
              <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)]">
                <EvidenceReplay entries={evidence} onClose={closeEvidence} />
              </div>
            ) : run === null ? (
              <div className="scroll-thin flex min-h-0 flex-1 flex-col overflow-y-auto">
                {/* Reminders that fired and wait to be seen are the chat's to show, with no conversation too. */}
                <div className="px-3.5 pt-1 empty:hidden">
                  <ReminderInbox />
                </div>
                <p className="desk-answer-empty" data-testid="desk-answer-empty">
                  Ask about {space} — the conversation shows here.
                </p>
              </div>
            ) : (
              <AnswerThread run={run} from={from} />
            )}
          </div>
          {/* The message field, floating: the pill's own, moved here (DeskBar), on the pill's glass. */}
          <div className="desk-answer-foot" data-testid="desk-answer-foot">
            <div
              {...field.handlers}
              className="desk-bar desk-answer-field"
              data-testid="desk-answer-field"
              data-acting={field.acting ? "" : undefined}
              data-drop-target={field.dropTarget ? "" : undefined}
            >
              <div className="desk-bar-frame" aria-hidden="true" />
              {field.dropping ? <AttachmentDropVeil className="inset-1 rounded-[16px]" /> : null}
              {field.menu}
              <div ref={footRef} className="desk-bar-body" />
            </div>
          </div>
        </div>
        {/* The morph's still copy of how it was lies here (answer-motion.ts): React keeps it empty. */}
        <div className="desk-answer-snap" aria-hidden="true" />
      </div>
      <div className="desk-answer-edges" aria-hidden="true">
        {ANSWER_EDGES.map((edge) => (
          <div key={edge} className="desk-answer-edge" data-edge={edge} onPointerDown={(event) => onPress(event.nativeEvent, edge)} />
        ))}
      </div>
    </div>
  );
}

/**
 * The conversation in the card: the latest exchange (or every turn), scrolled to the end as it streams. The agent's
 * side of each turn — what it thought, its steps, why it stopped — is drawn as Trace lines (chat/trace.tsx).
 */
function AnswerThread({ run, from }: { run: RunSummary; from: number }) {
  const layout = useThreadLayout(run);
  const { tracesAt, outputsAt, pendingOutputs, sourcesAt, pendingSources } = layout;
  const failure = runFailure(run);
  // The turn at work: the run's latest, its reply not begun (its words held a moment: useReplyBegun) — its steps' line
  // stays running between two steps.
  const replyBegun = useReplyBegun(run);
  const working = run.status === "running" && !replyBegun;
  // Paused with nothing asked of the person — stopped by them, by the turn's own allowance, by a restart; or theirs to
  // drive, taken without being asked (a takeover asked for has its own card): Resume hands it back, and the turn picks
  // up from its last finished step (the sidebar console's button until 2026-11-16; main's releaseControl).
  const releaseControl = useAppStore((state) => state.releaseControl);
  const paused = (run.status === "interrupted" || run.status === "human_control") && run.pendingTakeover === null && run.pendingQuestion === null && run.pendingApproval === null;
  // And a conversation not over yet can be ended while the agent is not at it — paused, or waiting on the person —
  // as the console let it be (main's revoke): the only way to end a cloud run from here, which goes on without this
  // Mac. (While it acts, Stop pauses it first.)
  const revoke = useAppStore((state) => state.revokeRun);
  const endable = !TERMINAL.has(run.status) && !agentIsActing(run);
  return (
    <MessageScroller.Provider autoScroll defaultScrollPosition="end" scrollPreviousItemPeek={48}>
      <MessageScroller.Root className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <MessageScroller.Viewport className="desk-answer-viewport scroll-thin flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto" aria-label="Conversation">
          <MessageScroller.Content className="flex shrink-0 flex-col px-3.5 pt-1 pb-3.5" aria-busy={run.status === "running"}>
            <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
              {run.result === null ? "" : "Answer complete"}
            </span>
            <ReminderInbox />
            {/* From its head (the whole conversation, the chat's place): what started it, when a reminder did, and the task's notes. */}
            {from === 0 && run.origin?.kind === "reminder" ? (
              <div className="mb-3 flex min-w-0 items-center gap-1 text-[11px] font-medium text-gray-700" data-testid="run-origin" title={`Scheduled for ${formatTime(run.origin.scheduledFor)}`}>
                <AlarmClock className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">Scheduled · {run.origin.title}</span>
              </div>
            ) : null}
            {from === 0 && run.notes.trim() !== "" ? <TaskNotes run={run} /> : null}
            {run.messages.map((message, index) => {
              if (index < from) return null;
              const canRetry =
                message.role === "assistant" &&
                index === run.messages.length - 1 &&
                !agentIsActing(run) &&
                run.status !== "waiting_for_judgment" &&
                run.status !== "waiting_for_approval" &&
                run.status !== "human_control" &&
                run.executor?.kind !== "cloud";
              return (
                <MessageScroller.Item key={message.id} messageId={message.id} scrollAnchor={message.role === "user"} className="mb-4 min-w-0">
                  {failure?.messageId === message.id ? (
                    // (What the turn made before it stopped is shown under the line, as under a reply.)
                    <FailureTrace failure={failure}>
                      {outputsAt.has(index) ? <OutputCards outputs={outputsAt.get(index)!} /> : null}
                      <MessageActions text={message.content} canRetry={canRetry} />
                    </FailureTrace>
                  ) : (
                    <MessageRow message={message} outputs={outputsAt.get(index)} sources={sourcesAt.get(index)} links="glance" canRetry={canRetry} trace />
                  )}
                  {(tracesAt.get(index) ?? []).map((turn) => (
                    <Fragment key={turn.turn}>
                      <TurnTrace
                        turn={turn}
                        live={working && turn.turn === run.turns}
                        latest={turn.toolCalls.at(-1) === run.toolCalls.at(-1)}
                        awaitingApproval={run.status === "waiting_for_approval"}
                      />
                      {pendingOutputs.has(turn.turn) ? (
                        <div className="mt-3">
                          <OutputCards outputs={pendingOutputs.get(turn.turn)!} />
                        </div>
                      ) : null}
                    </Fragment>
                  ))}
                </MessageScroller.Item>
              );
            })}
            {run.pendingQuestion === null ? null : (
              <MessageScroller.Item messageId={run.pendingQuestion.id} className="mb-4 min-w-0">
                <ClarificationCard run={run} />
              </MessageScroller.Item>
            )}
            {run.pendingTakeover === null ? null : (
              <MessageScroller.Item messageId={run.pendingTakeover.id} className="mb-4 min-w-0">
                <TakeoverCard run={run} />
              </MessageScroller.Item>
            )}
            {run.pendingApproval === null ? null : (
              <MessageScroller.Item messageId={run.pendingApproval.id} className="mb-4 min-w-0">
                <ApprovalCard run={run} />
              </MessageScroller.Item>
            )}
            {paused || endable ? (
              <MessageScroller.Item messageId={`paused-${run.runId}`} className="mb-4 flex min-w-0 items-center gap-3">
                {paused ? (
                  <button
                    type="button"
                    data-testid="desk-answer-resume"
                    className="flex cursor-pointer items-center gap-1 text-[11px] font-medium text-blue-900"
                    onClick={() => void releaseControl()}
                  >
                    <RotateCcw className="size-3" aria-hidden="true" /> Resume
                  </button>
                ) : null}
                {endable ? (
                  <button
                    type="button"
                    data-testid="desk-answer-end"
                    className="flex cursor-pointer items-center gap-1 text-[11px] text-gray-700 hover:text-red-900"
                    onClick={() => void revoke()}
                  >
                    <CircleStop className="size-3" aria-hidden="true" /> {endTaskLabel(run)}
                  </button>
                ) : null}
              </MessageScroller.Item>
            ) : null}
            {run.result === null ? null : (
              <MessageScroller.Item messageId={`result-${run.runId}`} className="mb-1 min-w-0">
                <CompletionMeta run={run} />
              </MessageScroller.Item>
            )}
            {run.status === "running" ? (
              <MessageScroller.Item messageId={`working-${run.runId}`} className="mb-4 min-w-0">
                <LiveReply
                  run={run}
                  sources={pendingSources}
                  links="glance"
                  tabChip={false}
                  trace
                  trailing={
                    <span data-testid="context-meter" className="ml-auto shrink-0 text-[11px] text-gray-700 tabular-nums">
                      {contextMeter(run.context)}
                    </span>
                  }
                />
              </MessageScroller.Item>
            ) : null}
          </MessageScroller.Content>
        </MessageScroller.Viewport>
        <MessageScroller.Button
          direction="end"
          className="absolute bottom-2 left-1/2 z-10 flex h-6 -translate-x-1/2 cursor-pointer items-center gap-1 rounded-full bg-gray-1000 px-2.5 text-[11px] font-medium whitespace-nowrap text-background-100 shadow-menu transition-[opacity,translate] inert:pointer-events-none inert:translate-y-2 inert:opacity-0"
        >
          <ArrowDown className="size-3" aria-hidden="true" /> Latest
        </MessageScroller.Button>
      </MessageScroller.Root>
    </MessageScroller.Provider>
  );
}

/** An armed delete waits this long for its second press before standing down (the sidebar's thread list's). */
const CONVERSATION_DELETE_ARM_MS = 4000;
/** A thread's turn is running (main's ACTIVE_STATUSES). */
const ACTING_STATUSES: ReadonlySet<string> = new Set(["capturing", "ready", "running"]);
/** A thread waits on the person: a question, an approval, a takeover. */
const WAITING_STATUSES: ReadonlySet<string> = new Set(["waiting_for_approval", "waiting_for_judgment", "waiting_for_step_up", "human_control"]);

/** Where a conversation started: this group, another of the Space's, one no longer here, or elsewhere in the browser. */
function startedIn(thread: ThreadListItem, groupId: string, groups: readonly TabGroupInfo[]): { label: string; color: TabGroupInfo["color"] | null } {
  if (thread.groupId === undefined) return { label: thread.origin?.kind === "reminder" ? "Reminder" : "Sidebar", color: null };
  if (thread.groupId === groupId) return { label: "This space", color: groups.find((group) => group.id === groupId)?.color ?? null };
  const group = groups.find((candidate) => candidate.id === thread.groupId);
  return group === undefined ? { label: "Another space", color: null } : { label: group.title, color: group.color };
}

/**
 * Every conversation, newest first, each marked with the group it started
 * in. Choosing one continues it at this desk — the group's conversation
 * from then on — and the Bar opens its card on it (`onChoose`, null again
 * when it could not be opened); New conversation starts an empty one for
 * the group. While the agent is acting the console is its, and nothing here
 * can be chosen.
 *
 * It is the nub's past-chats droplet grown into a list (shell.css, "The
 * conversations"): laid out at its open size where the droplet rests
 * (`place`, from the nub's corner), its glass grown from the droplet's box
 * and its rows clipped to it while `open` comes and goes; `gone`, it fades
 * as it shrinks, the droplet it would go back into going too.
 */
function ConversationPicker({
  ref,
  groupId,
  groups,
  threads,
  run,
  shown,
  open,
  gone,
  place,
  onChoose,
  onClose,
}: {
  ref: React.Ref<HTMLDivElement>;
  groupId: string;
  groups: readonly TabGroupInfo[];
  threads: readonly ThreadListItem[];
  run: RunSummary | null;
  shown: boolean;
  open: boolean;
  gone: boolean;
  place: { right: number; bottom: number };
  onChoose: (runId: string | null) => void;
  onClose: () => void;
}) {
  // Opened from the keys, on the droplet it grew out of: the keys go into the list.
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open && (document.activeElement?.closest("[data-testid='desk-nub-chats']") ?? null) !== null) firstRef.current?.focus({ preventScroll: true });
  }, [open]);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Conversations"
      data-testid="desk-conversations"
      data-shown={shown && open ? "" : undefined}
      data-open={open ? "" : undefined}
      data-gone={gone && !open ? "" : undefined}
      className="desk-conversations"
      style={{ right: place.right, bottom: place.bottom }}
    >
      <div className="desk-conversations-frame" aria-hidden="true" />
      <span className="desk-conversations-mark" aria-hidden="true">
        <History />
      </span>
      <div className="desk-conversations-body" inert={!open}>
        <ConversationList groupId={groupId} groups={groups} threads={threads} run={run} onChoose={onChoose} onClose={onClose} firstRef={firstRef} />
      </div>
    </div>
  );
}

/**
 * The conversations' rows, as the nub's past chats and the chat's header
 * list them: New conversation first, then every conversation, newest
 * first, each marked with the group it started in. Choosing one continues
 * it at this desk (`onChoose`, null again when it could not be opened);
 * while the agent is acting the console is its, and nothing here can be
 * chosen.
 */
function ConversationList({
  groupId,
  groups,
  threads,
  run,
  onChoose,
  onClose,
  firstRef,
}: {
  groupId: string;
  groups: readonly TabGroupInfo[];
  threads: readonly ThreadListItem[];
  run: RunSummary | null;
  onChoose: (runId: string | null) => void;
  onClose: () => void;
  firstRef?: React.Ref<HTMLButtonElement>;
}) {
  // (Held by a turn at work on this Mac — not by a cloud run, which goes on without it: lib/cloud.ts.)
  const acting = agentHoldsChat(run);
  const [error, setError] = useState<string | null>(null);
  const act = (command: Parameters<NonNullable<ReturnType<typeof nativeApi>>["deskConversation"]>[0]): void => {
    const api = nativeApi();
    if (api === null) return;
    if (command.type === "choose") onChoose(command.runId);
    api.deskConversation(command).then(
      () => onClose(),
      (failure: unknown) => {
        if (command.type === "choose") onChoose(null);
        setError(failure instanceof Error ? failure.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "That conversation could not be opened");
      },
    );
  };
  const sorted = sortThreads([...threads]);
  // Deleting takes two presses of a row's ×: the first arms it (it says so), the second deletes — and it stands down
  // by itself. One the agent is acting in cannot go (main refuses it; here it is not offered).
  const deleteThread = useAppStore((state) => state.deleteThread);
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => {
    if (armed === null) return;
    const timer = window.setTimeout(() => setArmed(null), CONVERSATION_DELETE_ARM_MS);
    return () => window.clearTimeout(timer);
  }, [armed]);
  return (
    <>
      <div className="p-1 pb-0">
        <button
          ref={firstRef}
          type="button"
          data-testid="desk-conversation-new"
          disabled={acting}
          title={acting ? "Stop the agent first" : "Start a new conversation for this space"}
          className="desk-conversation"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => act({ type: "new", groupId })}
        >
          <SquarePen className="size-3.5 shrink-0 text-gray-800" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-gray-1000">New conversation</span>
        </button>
      </div>
      <div className="desk-conversations-rule" />
      {error === null ? null : (
        <div role="status" className="mx-2 mb-1.5 rounded-md bg-amber-100 px-2 py-1 text-[11px] leading-4 text-amber-900">
          {error}
        </div>
      )}
      <div className="scroll-thin flex min-h-0 flex-col gap-px overflow-y-auto px-1 pb-1" role="list" aria-label="Earlier conversations">
        {sorted.length === 0 ? <div className="px-2.5 py-2 text-[12px] text-gray-700">No conversations yet</div> : null}
        {sorted.map((thread) => {
          const current = run?.runId === thread.runId;
          const where = startedIn(thread, groupId, groups);
          // What goes on in it now, where something does: a turn running (in this space, or the one it is at home in),
          // or the person waited on. Otherwise when it was last touched.
          const working = thread.executor?.kind !== "cloud" && ACTING_STATUSES.has(thread.status);
          const waiting = WAITING_STATUSES.has(thread.status);
          const title = thread.title.trim() === "" ? "Untitled conversation" : thread.title;
          return (
            <div key={thread.runId} role="listitem" className="desk-conversation-row" data-armed={armed === thread.runId ? "" : undefined}>
              <button
                type="button"
                data-testid="desk-conversation"
                data-run-id={thread.runId}
                data-open={current ? "" : undefined}
                data-status={thread.status}
                aria-current={current ? "true" : undefined}
                disabled={acting && !current}
                title={acting && !current ? "Stop the agent first" : current ? "Open in this space" : "Continue here"}
                className="desk-conversation"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => (current ? onClose() : act({ type: "choose", groupId, runId: thread.runId }))}
              >
                <span className={`min-w-0 flex-1 truncate text-[12.5px] text-gray-1000${current ? " font-medium" : ""}`}>{title}</span>
                <span className="desk-conversation-group tab-group-tone" data-group-color={where.color ?? undefined} data-toned={where.color === null ? undefined : ""}>
                  {where.label}
                </span>
                <span className="desk-conversation-when w-12 shrink-0 text-right text-[10.5px] text-gray-700 tabular-nums" data-live={working || waiting ? "" : undefined}>
                  {working ? "Working" : waiting ? "Needs you" : relativeTime(thread.updatedAt)}
                </span>
              </button>
              {working ? null : (
                <button
                  type="button"
                  data-testid="desk-conversation-delete"
                  data-run-id={thread.runId}
                  aria-label={armed === thread.runId ? `Click again to delete ${title}` : `Delete ${title}`}
                  title={armed === thread.runId ? "Click again to delete" : "Delete conversation"}
                  className="desk-conversation-delete"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (armed !== thread.runId) {
                      setArmed(thread.runId);
                      return;
                    }
                    setArmed(null);
                    void deleteThread(thread.runId);
                  }}
                >
                  <X aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
