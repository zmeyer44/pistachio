/**
 * The shell's own performance switches (perf-flags.ts), laid into its document
 * as a style sheet: the shell cannot read PISTACHIO_PERF, and these are rules
 * about what it draws, so main hands them over as CSS on every load of it.
 *
 * - `quiet-placeholder` (on): a desk window's placeholder — its favicon,
 *   pulsing forever — under a live page's native view is out of sight
 *   (PanePlaceholder's `data-unseen`), yet its pulse kept the window's
 *   compositor drawing a frame on every display refresh, the GPU process and
 *   WindowServer with it, for as long as a window with no still was on the
 *   desk (measured, desk at rest on one static page, screen locked: the GPU
 *   process 8.8–13.1% of a core and ~170 wakeups/s with the pulse, 0.1–0.2%
 *   and 9–17/s without; the app's processes together ~15% → ~0.5%).
 */

import type { WebContents } from "electron";
import { perfFlag } from "./perf-flags";

/** The rules for the switches that are on; empty when none is. */
export function shellPerfCss(): string {
  const rules: string[] = [];
  if (perfFlag("quiet-placeholder", true)) rules.push(".animate-pulse-dot[data-unseen]{animation:none!important}");
  return rules.join("\n");
}

/** Lay the rules into the shell's document now and on every load after (a reload, a dev-server refresh). */
export function applyShellPerfCss(contents: WebContents): void {
  const css = shellPerfCss();
  if (css === "") return;
  const apply = (): void => {
    if (!contents.isDestroyed()) contents.insertCSS(css).catch(() => undefined);
  };
  contents.on("dom-ready", apply);
}
