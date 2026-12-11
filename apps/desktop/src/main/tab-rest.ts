import { execFile } from "node:child_process";
import type { WebContents } from "electron";
import { holdDebugger, releaseDebugger } from "./debugger-hold";

/**
 * Tabs nobody is looking at, and what memory they hold (docs/performance.md,
 * "Memory"). Measured 2026-12-09 on a 16 GB Mac that lives in swap at
 * pressure level 2: a hidden tab is throttled by Chromium already (timers at
 * 1 Hz, no frames: ~0.5% CPU for a churning feed), but it keeps every byte —
 * 60–300 MB for a heavy page with its frames and GPU tiles — until the 1 h
 * idle rule puts it to sleep (BrowserController.suspendTab). These are the
 * rules that give that memory back sooner, kept apart from the controller so
 * they can be read and tested on their own.
 */

/** The kernel's word on memory (`kern.memorystatus_vm_pressure_level`): 1 normal, 2 warn, 4 critical. */
export type PressureLevel = 1 | 2 | 4;

/**
 * Asks the kernel once (a ~3 ms `sysctl`; the lifecycle sweep asks once a
 * minute). Null off macOS or when it cannot say.
 */
export function readPressureLevel(): Promise<PressureLevel | null> {
  if (process.platform !== "darwin") return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level"], { timeout: 2_000 }, (error, stdout) => {
      const level = Number(String(stdout).trim());
      resolve(error === null && (level === 1 || level === 2 || level === 4) ? level : null);
    });
  });
}

/** A live tab the sweep may put to sleep. */
export interface RestingTab {
  tabId: string;
  /** Since when its page has been out of sight (ms since epoch). */
  hiddenSince: number;
  /** What its renderer would give back (bytes): its own process's working set, 0 when the process is shared or unknown. */
  weight: number;
}

/** How long a tab must have been out of sight before Memory Saver puts it to sleep, by pressure. */
export const MEMORY_SAVER_HIDDEN_MS: Readonly<Record<PressureLevel, number | null>> = {
  // Normal: only the crowded rule and the 1 h idle rule.
  1: null,
  // Warn (this Mac's usual state): a quarter of an hour out of sight.
  2: 15 * 60_000,
  // Critical: the OS is about to kill processes — two minutes.
  4: 2 * 60_000,
};
/** At most this many go to sleep per sweep, by pressure — the next sweep sees what that gave back first. */
export const MEMORY_SAVER_PER_SWEEP: Readonly<Record<PressureLevel, number>> = { 1: 1, 2: 1, 4: 3 };
/** More live tabs out of sight than this, and the oldest of them past CROWDED_HIDDEN_MS go to sleep whatever the pressure. */
export const CROWDED_LIVE_TABS = 8;
export const CROWDED_HIDDEN_MS = 20 * 60_000;

/**
 * Which tabs to put to sleep now, heaviest first: those out of sight long
 * enough for the pressure, and — when more than CROWDED_LIVE_TABS are out of
 * sight at all — those past CROWDED_HIDDEN_MS. `tabs` holds only tabs that
 * may sleep (the caller leaves out what is shown, playing, captured, held or
 * a favorite).
 */
export function tabsToSleep(tabs: readonly RestingTab[], level: PressureLevel | null, now: number): string[] {
  const pressure: PressureLevel = level ?? 1;
  const after = MEMORY_SAVER_HIDDEN_MS[pressure];
  const crowded = tabs.length > CROWDED_LIVE_TABS;
  const due = tabs.filter((tab) => (after !== null && now - tab.hiddenSince >= after) || (crowded && now - tab.hiddenSince >= CROWDED_HIDDEN_MS));
  due.sort((a, b) => b.weight - a.weight || a.hiddenSince - b.hiddenSince);
  // Crowded at normal pressure: only as many as bring it back to the limit.
  const limit = pressure === 1 ? Math.min(MEMORY_SAVER_PER_SWEEP[1], Math.max(0, tabs.length - CROWDED_LIVE_TABS)) : MEMORY_SAVER_PER_SWEEP[pressure];
  return due.slice(0, limit).map((tab) => tab.tabId);
}

/**
 * Whether a renderer that went away ran out of memory. Electron reports a
 * PartitionAlloc OOM on macOS as `crashed` with SIGTRAP's number (5) as the
 * exit code (page-health.ts, x.com, October 2026), not as `oom`.
 */
export function diedOfMemory(reason: string, exitCode: number, platform: string = process.platform): boolean {
  return reason === "oom" || reason === "memory-eviction" || (platform === "darwin" && reason === "crashed" && exitCode === 5);
}

/** How long a tab is out of sight before it is asked to give memory back (perf flag "tab-trim"). */
export const TRIM_HIDDEN_MS = 2 * 60_000;

/**
 * Ask a page's renderer to give back what it can — what Chromium does to
 * every renderer when the OS reports critical pressure (decoded images,
 * caches, a full V8 collection), here to one page out of sight before the OS
 * has to ask. Measured on the bench feed: its processes 92.7 → 79.0 MB, in
 * 31 ms. Over the tab's debugger session, shared with forced focus and the
 * desk's masks (./debugger-hold.ts); a page someone else debugs is skipped.
 */
export async function trimPage(contents: WebContents): Promise<void> {
  if (contents.isDestroyed()) return;
  try {
    holdDebugger(contents, "trim");
    await contents.debugger.sendCommand("Memory.simulatePressureNotification", { level: "critical" });
  } catch {
    // Detached under us (the page went, DevTools took it): nothing to give back now.
  } finally {
    if (!contents.isDestroyed()) releaseDebugger(contents, "trim");
  }
}

/** How long a tab is out of sight before it is frozen (perf flag "tab-freeze"). Chromium's own intensive throttling starts at 5 min. */
export const FREEZE_HIDDEN_MS = 5 * 60_000;

/**
 * Freeze a page out of sight: Chromium's page lifecycle "frozen" — no
 * timers, no tasks, no frames; the page hears `freeze`, and `resume` when
 * thawed. Measured (no-CDP harness, 2026-12-09): the bench feed hidden used
 * 0.30 s CPU a minute (1 Hz timers), frozen 0.006 s; its footprint did not
 * change; a thaw ran its next task at once. A frozen page answers nothing,
 * main's executeJavaScript included, until thawed — hence only pages main
 * leaves alone (not on the desk), and a thaw before any show.
 */
export function freezePage(contents: WebContents): void {
  if (contents.isDestroyed()) return;
  try {
    holdDebugger(contents, "freeze");
    void contents.debugger.sendCommand("Page.setWebLifecycleState", { state: "frozen" }).catch(() => undefined);
  } catch {
    // Someone else debugs it (DevTools): left running.
  }
}

export function thawPage(contents: WebContents): void {
  if (contents.isDestroyed() || !contents.debugger.isAttached()) return;
  void contents.debugger
    .sendCommand("Page.setWebLifecycleState", { state: "active" })
    .catch(() => undefined)
    .finally(() => {
      if (!contents.isDestroyed()) releaseDebugger(contents, "freeze");
    });
}
