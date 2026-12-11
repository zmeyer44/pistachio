import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { History, Keyboard, Mic, PanelRight, X } from "lucide-react";
import type { DeskNotchDroplet } from "@pistachio/shell-contracts/desk";
import { NUB_CLOSE_R, NUB_DROP_R, nubClose, nubDrops, nubSide, type NotchShape } from "../../lib/desk/geometry";
import { PistachioGlyph } from "../PistachioMark";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";
import { NubMotion, type PillParts } from "./nub-motion";

/** The nub's box (`.desk-nub`): the desk's trailing foot corner is its own bottom-right, the droplets' fan in it. */
export const NUB_BOX = { w: 132, h: 132 } as const;

/**
 * The nub's mark: Pistachio's nut in the group's colour — the menu's
 * close while its droplets are out — the arc that runs round it while the
 * agent works, and a dot while the answer floats on the desk. The shell's
 * own nub's, and the notch view's over a live page (NotchApp), so the two
 * are one face.
 */
export function DeskNubMark({ ref, acting, floating }: { ref?: React.Ref<HTMLSpanElement>; acting: boolean; floating: boolean }) {
  return (
    <span ref={ref} className="desk-nub-mark" data-acting={acting ? "" : undefined}>
      <span className="desk-nub-ring" />
      <PistachioGlyph className="desk-nub-logo" />
      <X className="desk-nub-close" aria-hidden="true" />
      {floating ? <span className="desk-nub-dot" data-testid="desk-nub-floating" /> : null}
    </span>
  );
}

/** A tooltip over one of the nub's droplets, or the nub (DeskBar's, as its Bar's): open as Base UI says, seen once no live page is under it. */
export interface NubTip {
  open: boolean;
  shown: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * One of the pill's buttons above the nub (NubPillClose, NubPillSide): the
 * shell's own, with its tooltip (`tip`) — or the notch view's copy of it over
 * a live page (NotchApp), with none: the pointer onto it is said instead
 * (`onHover`), and the shell opens its own button's tooltip, where it stands
 * `veiled` under the view's (in place, unseen, so the tooltip has its box).
 */
interface NubPillButton {
  ref?: React.Ref<HTMLButtonElement>;
  shown: boolean;
  veiled?: boolean;
  tip?: NubTip;
  onHover?: (on: boolean) => void;
}

function NubPillButton({
  ref,
  shown,
  veiled = false,
  tip,
  onHover,
  at,
  className,
  testId,
  label,
  text,
  onPress,
  children,
}: NubPillButton & { at: { x: number; y: number }; className: string; testId: string; label: string; text: string; onPress: () => void; children: React.ReactNode }) {
  const props = {
    ref,
    type: "button" as const,
    className,
    "data-testid": testId,
    "data-shown": shown ? "" : undefined,
    "data-veiled": veiled ? "" : undefined,
    "aria-label": label,
    inert: !shown,
    style: { left: NUB_BOX.w + at.x - NUB_CLOSE_R, top: NUB_BOX.h + at.y - NUB_CLOSE_R, width: NUB_CLOSE_R * 2, height: NUB_CLOSE_R * 2 },
    // A press leaves the keyboard where it was: the close takes it from the field itself.
    onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
    onClick: onPress,
    onPointerEnter: onHover === undefined ? undefined : () => onHover(true),
    onPointerLeave: onHover === undefined ? undefined : () => onHover(false),
  };
  if (tip === undefined) return <button {...props}>{children}</button>;
  return (
    <Tooltip open={tip.open} onOpenChange={tip.onOpenChange}>
      <TooltipTrigger {...props}>{children}</TooltipTrigger>
      <TooltipContent side="left" sideOffset={10} data-testid="desk-bar-tip" data-shown={tip.shown ? "" : undefined} className={tip.shown ? "whitespace-nowrap" : "whitespace-nowrap opacity-0"}>
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The pill's close, above the nub while the pill is out: it puts the pill
 * away whatever is in it (what was typed is kept for when it comes out
 * again), which a press elsewhere does not while it holds anything. It comes
 * up out of the nub as the pill comes out, and goes back into it.
 */
export function NubPillClose({ onClose, ...button }: NubPillButton & { onClose: () => void }) {
  return (
    <NubPillButton {...button} at={nubClose()} className="desk-nub-pill-close" testId="desk-bar-close" label="Put the field away" text="Close" onPress={onClose}>
      <X aria-hidden="true" />
    </NubPillButton>
  );
}

/**
 * The chat's side button (2026-10-09), above the pill's close while the chat
 * is docked: it sends the answer straight into the chat's place at the
 * desk's side, torn off and sprung there as a drag would leave it
 * (AnswerMotion.snapInto) — or, no card out, brings the chat out there. It
 * comes up out of the nub with the close, a step further, and goes back
 * into it; floating or at the side already, it is not offered.
 */
export function NubPillSide({ onSide, ...button }: NubPillButton & { onSide: () => void }) {
  return (
    <NubPillButton {...button} at={nubSide()} className="desk-nub-pill-close desk-nub-pill-side" testId="desk-answer-side" label="Put the chat at the side" text="Chat at the side" onPress={onSide}>
      <PanelRight aria-hidden="true" />
    </NubPillButton>
  );
}

/** What each droplet is, round the fan from the foot up: the prompt, the microphone, past chats — each saying so away from the nub. */
const ITEMS = [
  { id: "prompt", testId: "desk-nub-prompt", label: "Write to Pistachio", icon: Keyboard, side: "left" },
  { id: "mic", testId: "desk-nub-mic", label: "Dictate", icon: Mic, side: "left" },
  { id: "chats", testId: "desk-nub-chats", label: "Past chats", icon: History, side: "top" },
] as const satisfies ReadonlyArray<{ id: DeskNotchDroplet; testId: string; label: string; icon: unknown; side: "left" | "top" }>;

/** What a droplet says it is (its tooltip, its name): the shell's, for the notch view's copy of it too. */
export function nubDropletLabel(droplet: DeskNotchDroplet): string {
  return ITEMS.find((item) => item.id === droplet)!.label;
}

/**
 * The Bar's nub (docs/desk-agent.md §1): a droplet of the shell's ground in
 * the desk's trailing foot corner — a hole the engine cuts, not painted —
 * with its mark; a click lets its menu out: the nub lets go of the desk's
 * edges, a button of its own (the menu's close), and three droplets as round
 * as it fan out of it (the prompt, the microphone, past chats); a click
 * again merges them back and it settles into the corner. What is painted of
 * it is the goo (NubPaint): the nub's own outline, filled with the card's
 * fill while the droplets are out, its circle and the droplets, blurred and
 * thresholded so they melt together where they meet. nub-motion.ts moves all
 * of it; this draws its parts once.
 *
 * Over a live page nothing the shell draws shows, so main's notch view draws
 * the nub there (NotchApp) — and its menu too, with this same component and
 * its own motion: with no tooltips (`faceTip` and `tip` left out), since
 * none could reach past the view's box; the pointer onto a droplet is said
 * instead (`onItemHover`), and the shell opens its own droplet's tooltip,
 * where it stands `veiled` under the view's (in place, unseen: what it paints
 * would show through the view's once a tooltip had made the page a still).
 */
export function DeskNub({
  nubRef,
  faceRef,
  motionRef,
  pill,
  onShape,
  corner,
  label,
  acting,
  floating,
  menuOpen,
  chatsOpen,
  hovered,
  tucked = false,
  faceTip,
  tip,
  veiled = false,
  onItemHover,
  onFaceEnter,
  onFaceLeave,
  onFace,
  onPrompt,
  onMic,
  onChats,
  children,
}: {
  nubRef: RefObject<HTMLDivElement | null>;
  faceRef: RefObject<HTMLButtonElement | null>;
  motionRef: RefObject<NubMotion | null>;
  pill: () => PillParts | null;
  /** The nub as it is drawn now, and how far it is drawn out along the foot (its lane, px). */
  onShape: (shape: NotchShape | null, lane: number) => void;
  corner: () => number;
  /** What the nub is for ("Ask about Research"), and its key, for its tooltip and its name. */
  label: { text: string; shortcut: string | null };
  acting: boolean;
  floating: boolean;
  menuOpen: boolean;
  /** The conversations grown out of the past-chats droplet. */
  chatsOpen: boolean;
  hovered: boolean;
  /** Tucked into the corner (⌥Space; nub-motion's `tuck` draws it going): no pointer, no keys, no tooltip. */
  tucked?: boolean;
  /** The shell's tooltips; left out in main's notch view, which has none (`onItemHover` instead). */
  faceTip?: NubTip;
  tip?: (label: string) => NubTip;
  /** The notch view draws it over a live page: unseen here, in place. */
  veiled?: boolean;
  /** The pointer onto a droplet, or off them (the notch view's word, for the shell's tooltip). */
  onItemHover?: (droplet: DeskNotchDroplet | null) => void;
  onFaceEnter: () => void;
  onFaceLeave: () => void;
  /** A click (or Enter) on the nub: `keyboard`, from the keys — the first droplet then has them. */
  onFace: (keyboard: boolean) => void;
  onPrompt: () => void;
  onMic: () => void;
  onChats: () => void;
  /** The conversations, in the nub's box. */
  children?: React.ReactNode;
}) {
  const paintRef = useRef<SVGSVGElement>(null);
  const baseRef = useRef<SVGPathElement>(null);
  const anchorRef = useRef<SVGCircleElement>(null);
  const tetherRef = useRef<SVGLineElement>(null);
  const blobRef = useRef<SVGCircleElement>(null);
  const dropRefs = useRef<Array<SVGEllipseElement | null>>([]);
  const neckRefs = useRef<Array<SVGLineElement | null>>([]);
  const bridgeRef = useRef<SVGLineElement>(null);
  const bridgeEndRef = useRef<SVGCircleElement>(null);
  const markRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // (React's ids carry characters a url() reference would have to escape.)
  const gooId = `desk-nub-goo-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  // The latest of what the motion asks of the Bar, without making it anew.
  const host = useRef({ pill, onShape, corner });
  host.current = { pill, onShape, corner };

  useLayoutEffect(() => {
    const root = nubRef.current;
    const paint = paintRef.current;
    const base = baseRef.current;
    const anchor = anchorRef.current;
    const tether = tetherRef.current;
    const blob = blobRef.current;
    const bridge = bridgeRef.current;
    const bridgeEnd = bridgeEndRef.current;
    const face = faceRef.current;
    const mark = markRef.current;
    const drops = dropRefs.current.filter((el): el is SVGEllipseElement => el !== null);
    const necks = neckRefs.current.filter((el): el is SVGLineElement => el !== null);
    const items = itemRefs.current.filter((el): el is HTMLButtonElement => el !== null);
    if (root === null || paint === null || base === null || anchor === null || tether === null || blob === null || bridge === null || bridgeEnd === null || face === null || mark === null) return;
    const motion = new NubMotion({
      parts: { root, paint, base, anchor, tether, blob, drops, necks, bridge, bridgeEnd, face, mark, items },
      pill: () => host.current.pill(),
      corner: () => host.current.corner(),
      shape: (shape, lane) => host.current.onShape(shape, lane),
    });
    motionRef.current = motion;
    // The desk resized, or its corners changed (the window's frame): drawn again.
    const stage = root.closest(".desk-stage");
    const observer = new ResizeObserver(() => motion.refresh());
    if (stage !== null) observer.observe(stage);
    return () => {
      observer.disconnect();
      motion.destroy();
      motionRef.current = null;
    };
  }, [nubRef, faceRef, motionRef]);

  const rests = nubDrops();
  /** A droplet run back into the nub while the conversations stand where past chats' was (nub-motion's take). */
  const away = (i: number): boolean => chatsOpen && i !== 2;
  const { w, h } = NUB_BOX;
  const faceProps = {
    ref: faceRef,
    type: "button" as const,
    className: "desk-nub-face",
    "data-testid": "desk-nub",
    "data-hovered": hovered ? "" : undefined,
    "data-acting": acting ? "" : undefined,
    "data-floating": floating ? "" : undefined,
    "data-tucked": tucked ? "" : undefined,
    inert: tucked,
    "aria-label": label.text,
    "aria-haspopup": "menu" as const,
    "aria-expanded": menuOpen,
    "aria-controls": `${gooId}-menu`,
    // A press leaves the keyboard where it was.
    onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
    onPointerEnter: onFaceEnter,
    onPointerLeave: onFaceLeave,
    onClick: (event: React.MouseEvent) => onFace(event.detail === 0),
  };
  const mark = <DeskNubMark ref={markRef} acting={acting} floating={floating} />;
  return (
    <div ref={nubRef} className="desk-nub" data-testid="desk-nub-box" data-open={menuOpen ? "" : undefined} data-veiled={veiled ? "" : undefined} style={{ width: w, height: h }}>
      {/* The goo: in the corner's own coordinates (its viewBox drawn from the corner), clipped to the desk's curve. */}
      <div className="desk-nub-paint" aria-hidden="true">
        <svg ref={paintRef} viewBox={`${String(-w)} ${String(-h)} ${String(w)} ${String(h)}`}>
          <defs>
            <filter id={gooId} filterUnits="userSpaceOnUse" x={-w - 20} y={-h - 20} width={w + 60} height={h + 60} colorInterpolationFilters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation="5" />
              <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8.5" />
            </filter>
          </defs>
          <path ref={baseRef} />
          <g filter={`url(#${gooId})`}>
            <circle ref={anchorRef} r="0" />
            <line ref={tetherRef} strokeWidth="0" />
            <circle ref={blobRef} r="0" />
            {rests.map((_, i) => (
              <line
                key={`neck-${String(i)}`}
                ref={(el) => {
                  neckRefs.current[i] = el;
                }}
                strokeWidth="0"
              />
            ))}
            {rests.map((_, i) => (
              <ellipse
                key={`drop-${String(i)}`}
                ref={(el) => {
                  dropRefs.current[i] = el;
                }}
                rx="0"
                ry="0"
              />
            ))}
            <line ref={bridgeRef} strokeWidth="0" />
            <circle ref={bridgeEndRef} r="0" />
          </g>
        </svg>
      </div>
      {faceTip === undefined ? (
        <button {...faceProps}>{mark}</button>
      ) : (
        <Tooltip open={faceTip.open} onOpenChange={faceTip.onOpenChange}>
          <TooltipTrigger {...faceProps}>{mark}</TooltipTrigger>
          <TooltipContent side="left" sideOffset={10} data-testid="desk-bar-tip" data-shown={faceTip.shown ? "" : undefined} className={faceTip.shown ? "whitespace-nowrap" : "whitespace-nowrap opacity-0"}>
            {label.text}
            {label.shortcut === null ? null : <span className="ml-1 text-background-100/60">{label.shortcut}</span>}
          </TooltipContent>
        </Tooltip>
      )}
      <div
        id={`${gooId}-menu`}
        role="menu"
        aria-label="Pistachio"
        aria-orientation="vertical"
        className="desk-nub-menu"
        data-testid="desk-nub-menu"
        data-open={menuOpen ? "" : undefined}
        inert={!menuOpen}
        onKeyDown={(event) => {
          // Round the fan and back: up (or right) toward past chats, at its top by the trailing edge; down (or left)
          // toward the prompt, out along the foot.
          // (Only the droplets that are out: with the conversations up, the others have run back into the nub.)
          const reachable = ITEMS.map((_, i) => i).filter((i) => !away(i));
          const at = reachable.findIndex((i) => itemRefs.current[i] === document.activeElement);
          if (at < 0) return;
          const next =
            event.key === "ArrowUp" || event.key === "ArrowRight"
              ? at + 1
              : event.key === "ArrowDown" || event.key === "ArrowLeft"
                ? at - 1
                : event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? reachable.length - 1
                    : null;
          if (next === null) return;
          event.preventDefault();
          itemRefs.current[reachable[(next + reachable.length) % reachable.length]!]?.focus({ preventScroll: true });
        }}
      >
        {ITEMS.map((item, i) => {
          const rest = rests[i]!;
          const Icon = item.icon;
          const onClick = i === 0 ? onPrompt : i === 1 ? onMic : onChats;
          const itemProps = {
            ref: (el: HTMLButtonElement | null) => {
              itemRefs.current[i] = el;
            },
            type: "button" as const,
            role: "menuitem" as const,
            className: "desk-nub-item",
            "data-testid": item.testId,
            "aria-label": item.label,
            // Run back into the nub out of the conversations' way, it is out of the keys' and the pointer's reach.
            inert: away(i),
            "aria-expanded": i === 2 ? chatsOpen : undefined,
            style: { left: w + rest.x, top: h + rest.y, width: NUB_DROP_R * 2, height: NUB_DROP_R * 2 },
            onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
            onClick,
            onPointerEnter: onItemHover === undefined ? undefined : () => onItemHover(item.id),
            onPointerLeave: onItemHover === undefined ? undefined : () => onItemHover(null),
          };
          if (tip === undefined) {
            return (
              <button key={item.testId} {...itemProps}>
                <Icon aria-hidden="true" />
              </button>
            );
          }
          const itemTip = tip(item.label);
          return (
            <Tooltip key={item.testId} open={itemTip.open} onOpenChange={itemTip.onOpenChange}>
              <TooltipTrigger {...itemProps}>
                <Icon aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent side={item.side} sideOffset={10} data-testid="desk-bar-tip" data-shown={itemTip.shown ? "" : undefined} className={itemTip.shown ? "whitespace-nowrap" : "whitespace-nowrap opacity-0"}>
                {item.label}
                {/* (The prompt's is the key's too: ⌘I opens it straight.) */}
                {i === 0 && label.shortcut !== null ? <span className="ml-1 text-background-100/60">{label.shortcut}</span> : null}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
      {children}
    </div>
  );
}
