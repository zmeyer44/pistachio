import type { ReactNode } from "react";
import { ArrowRight, Check, Copy, Download, FileText, Globe, HardDrive, LoaderCircle, Search } from "lucide-react";
import { cn } from "../../../lib/cn";
import { SceneCanvas } from "../../SceneCanvas";

/**
 * The scenes of 0.0.60's "What's new": small drawings of the window, in the
 * window's own colours, that act out what changed. Each is laid out on
 * SceneCanvas's 520 × 300 board.
 *
 * Their motion is theirs alone, so its keyframes travel with them (a style
 * element, named for the release) rather than joining the shell's sheet for
 * good.
 */
const MOTION = `
@keyframes wn60-pop { from { opacity: 0; transform: scale(0.6); } }
@keyframes wn60-rise { from { opacity: 0; transform: translateY(8px); } }
@keyframes wn60-load { from { transform: translateX(-100%); } to { transform: translateX(340%); } }
@keyframes wn60-drop { from { opacity: 0; transform: translate(-50%, -8px) scale(0.98); } }
@keyframes wn60-type { from { width: 0; } }
@keyframes wn60-caret { 50% { opacity: 0; } }
@keyframes wn60-glance {
  0% { opacity: 0; transform: scale(0.96); }
  8%, 44% { opacity: 1; transform: none; }
  58%, 100% { opacity: 0; transform: translate(126px, -96px) scale(0.1); }
}
@keyframes wn60-chip { 0%, 54%, 70%, 100% { transform: none; } 61% { transform: scale(1.25); } }
@keyframes wn60-file { 0%, 58% { opacity: 0; transform: translateY(-4px); } 66%, 100% { opacity: 1; transform: none; } }
@keyframes wn60-fill { 0%, 64% { width: 0; } 92%, 100% { width: 100%; } }
`;

const HAIRLINE = "shadow-[0_0_0_1px_var(--color-alpha-400)]";
const LIFTED = "shadow-[0_0_0_1px_var(--color-alpha-400),0_10px_28px_oklch(0_0_0/0.12)]";

/** The tabs a drawn sidebar holds: a mark's colour and how long its title runs. */
const TABS: ReadonlyArray<{ mark: string; title: number }> = [
  { mark: "bg-blue-700", title: 52 },
  { mark: "bg-amber-700", title: 38 },
  { mark: "bg-green-700", title: 58 },
  { mark: "bg-red-700", title: 44 },
  { mark: "bg-gray-700", title: 34 },
  { mark: "bg-blue-700", title: 48 },
];

function Scene({ children }: { children: ReactNode }) {
  return (
    <SceneCanvas>
      <style>{MOTION}</style>
      {children}
    </SceneCanvas>
  );
}

/** A tab's row in a drawn sidebar: its mark (or a spinner while it loads) and the bar that stands for its title. */
function TabRow({ mark, title, loading = false, current = false }: { mark: string; title: number; loading?: boolean; current?: boolean }) {
  return (
    <div className={cn("flex h-[18px] items-center gap-[6px] rounded-[5px] px-[5px]", current && "bg-alpha-200")}>
      {loading ? <LoaderCircle className="size-[10px] shrink-0 animate-spin text-gray-700" strokeWidth={2.5} /> : <span className={cn("size-[10px] shrink-0 rounded-[3px]", mark)} />}
      <span className="h-[5px] rounded-full bg-alpha-300" style={{ width: title }} />
    </div>
  );
}

/** The window, small: its sidebar on the left and one page in the hole beside it. */
function MiniWindow({ loading = [], children }: { loading?: readonly number[]; children: ReactNode }) {
  return (
    <div className={cn("absolute top-[32px] left-[60px] flex h-[236px] w-[400px] overflow-hidden rounded-[11px] bg-background-200", LIFTED)}>
      <div className="relative w-[104px] shrink-0 px-[7px] pt-[30px]">
        <div className="absolute top-[11px] left-[11px] flex gap-[5px]">
          {[0, 1, 2].map((dot) => (
            <span key={dot} className="size-[7px] rounded-full bg-alpha-500" />
          ))}
        </div>
        <div className="grid gap-[3px]">
          {TABS.map((tab, at) => (
            <TabRow key={at} {...tab} current={at === 0} loading={loading.includes(at)} />
          ))}
        </div>
      </div>
      <div className={cn("relative my-[6px] mr-[6px] flex-1 overflow-hidden rounded-[8px] bg-background-100", HAIRLINE)}>{children}</div>
    </div>
  );
}

/** The bars that stand for a page's text. */
function PageText({ className }: { className?: string }) {
  return (
    <div className={cn("grid gap-[7px]", className)}>
      <span className="h-[9px] w-[120px] rounded-full bg-alpha-300" />
      <span className="h-[5px] w-[210px] rounded-full bg-alpha-200" />
      <span className="h-[5px] w-[190px] rounded-full bg-alpha-200" />
      <span className="h-[5px] w-[150px] rounded-full bg-alpha-200" />
    </div>
  );
}

/** Nothing open gets lost: the sidebar's tabs, written out in full with a spare beside them. */
export function KeptScene() {
  return (
    <Scene>
      <div className={cn("absolute top-[44px] left-[70px] h-[212px] w-[168px] rounded-[11px] bg-background-100 px-[10px] pt-[14px]", LIFTED)}>
        <span className="mb-[10px] ml-[5px] block h-[6px] w-[44px] rounded-full bg-alpha-500" />
        <div className="grid gap-[5px]">
          {TABS.map((tab, at) => (
            <div key={at} style={{ animation: `wn60-rise 360ms cubic-bezier(0.2, 0, 0, 1) ${80 + at * 60}ms both` }}>
              <TabRow {...tab} title={tab.title + 34} current={at === 0} />
            </div>
          ))}
        </div>
      </div>

      <ArrowRight className="absolute top-[139px] left-[258px] size-[22px] text-gray-700" strokeWidth={1.75} style={{ animation: "wn60-rise 360ms cubic-bezier(0.2, 0, 0, 1) 520ms both" }} />

      <div className="absolute top-[66px] left-[302px] h-[168px] w-[150px]">
        <div className={cn("absolute top-[34px] left-[14px] h-[112px] w-[136px] rounded-[11px] bg-background-100 opacity-70", HAIRLINE)} style={{ animation: "wn60-rise 420ms cubic-bezier(0.2, 0, 0, 1) 900ms both" }}>
          <span className="absolute right-[12px] bottom-[10px] flex items-center gap-[4px] text-[10px] leading-[12px] text-gray-900">
            <Copy className="size-[10px]" />
            Spare copy
          </span>
        </div>
        <div className={cn("absolute top-0 left-0 grid h-[112px] w-[136px] place-items-center rounded-[11px] bg-background-100", LIFTED)} style={{ animation: "wn60-rise 420ms cubic-bezier(0.2, 0, 0, 1) 640ms both" }}>
          <div className="grid justify-items-center gap-[9px]">
            <span className="relative grid size-[40px] place-items-center rounded-[11px] bg-gray-100 text-gray-900">
              <HardDrive className="size-[20px]" strokeWidth={1.75} />
              <span
                className="absolute -right-[6px] -bottom-[6px] grid size-[18px] place-items-center rounded-full bg-green-700 text-white shadow-[0_0_0_2.5px_var(--color-background-100)]"
                style={{ animation: "wn60-pop 320ms cubic-bezier(0.3, 1.4, 0.5, 1) 1200ms both" }}
              >
                <Check className="size-[11px]" strokeWidth={3} />
              </span>
            </span>
            <span className="text-[11px] leading-[14px] font-medium text-gray-1000">Saved in full</span>
          </div>
        </div>
      </div>
    </Scene>
  );
}

/** Quicker when pages are slow: the address bar up over a page still waiting, beside a sidebar of tabs still loading. */
export function QuickerScene() {
  const typed = "pistachio.run";
  return (
    <Scene>
      <MiniWindow loading={[0, 2, 3, 5]}>
        <div className="absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-alpha-200">
          <span className="block h-full w-[30%] rounded-full bg-blue-700" style={{ animation: "wn60-load 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite" }} />
        </div>
        <PageText className="absolute top-[150px] left-[22px] opacity-50" />
        <div
          className={cn("absolute top-[26px] left-1/2 w-[236px] -translate-x-1/2 rounded-[11px] bg-background-100", LIFTED)}
          style={{ animation: "wn60-drop 320ms cubic-bezier(0.2, 0, 0, 1) 450ms both" }}
        >
          <div className="flex h-[34px] items-center gap-[8px] px-[11px]">
            <Search className="size-[12px] shrink-0 text-gray-700" strokeWidth={2.25} />
            <span
              className="overflow-hidden font-mono text-[11px] leading-[14px] whitespace-nowrap text-gray-1000"
              style={{ width: `${typed.length}ch`, animation: `wn60-type 1.2s steps(${typed.length}) 900ms both` }}
            >
              {typed}
            </span>
            <span className="-ml-[7px] h-[13px] w-[1.5px] bg-blue-700" style={{ animation: "wn60-caret 1s steps(1) infinite" }} />
          </div>
          <div className="grid gap-[9px] border-t border-alpha-400 px-[11px] py-[10px]">
            {[112, 84].map((width) => (
              <div key={width} className="flex items-center gap-[8px]">
                <Globe className="size-[11px] shrink-0 text-gray-700" />
                <span className="h-[5px] rounded-full bg-alpha-300" style={{ width }} />
              </div>
            ))}
          </div>
        </div>
      </MiniWindow>
    </Scene>
  );
}

/** A Glance that is really a file: it leaves for the downloads chip, where the file is seen coming in. */
export function GlanceScene() {
  const loop = "5.2s cubic-bezier(0.4, 0, 0.2, 1) 400ms infinite both";
  return (
    <Scene>
      <MiniWindow>
        <PageText className="absolute top-[44px] left-[22px]" />
        <span className="absolute top-[9px] right-[9px] grid size-[22px] place-items-center rounded-full bg-gray-100 text-gray-900" style={{ animation: `wn60-chip ${loop}` }}>
          <Download className="size-[11px]" strokeWidth={2.25} />
        </span>
        <div className={cn("absolute top-[38px] right-[9px] w-[158px] rounded-[9px] bg-background-100 p-[9px]", LIFTED)} style={{ animation: `wn60-file ${loop}` }}>
          <div className="flex items-center gap-[7px]">
            <FileText className="size-[13px] shrink-0 text-gray-900" strokeWidth={1.75} />
            <span className="text-[10.5px] leading-[13px] font-medium text-gray-1000">Q3-report.pdf</span>
          </div>
          <div className="mt-[8px] h-[3px] overflow-hidden rounded-full bg-alpha-200">
            <span className="block h-full rounded-full bg-blue-700" style={{ animation: `wn60-fill ${loop}` }} />
          </div>
        </div>
        <div className={cn("absolute inset-x-[30px] top-[30px] bottom-[16px] grid place-items-center rounded-[10px] bg-background-100", LIFTED)} style={{ animation: `wn60-glance ${loop}` }}>
          <div className="grid justify-items-center gap-[8px]">
            <FileText className="size-[30px] text-gray-700" strokeWidth={1.5} />
            <span className="text-[11px] leading-[14px] text-gray-900">Q3-report.pdf</span>
          </div>
        </div>
      </MiniWindow>
    </Scene>
  );
}
