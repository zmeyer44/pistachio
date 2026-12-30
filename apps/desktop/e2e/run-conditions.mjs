/**
 * Says, at the top and the foot of an e2e run, what the Mac was doing while
 * it ran: whether the screen was locked, and the load against the cores.
 *
 * The suite's failures on a locked or busy Mac look like regressions: a spec
 * that needs window focus fails every time the screen is locked, and at a
 * load several times the core count launches and ten-second waits time out
 * in a different spec each run. Runs like that were rerun, then run again
 * against the last release to prove the change innocent, when the cause was
 * on record nowhere. Now it is in the run's own output, where a failure is
 * read from.
 *
 * It only reports. Whether to wait for a quieter Mac is the runner's call.
 */
import { execFileSync } from "node:child_process";
import { availableParallelism, loadavg, platform } from "node:os";

/** A load this many times the core count is one the suite's timeouts were not written for. */
const BUSY = 2;

/** Whether the macOS screen is locked; undefined where that cannot be told. */
export function screenLocked() {
  if (platform() !== "darwin") return undefined;
  try {
    const session = execFileSync("ioreg", ["-n", "Root", "-d1", "-a"], { encoding: "utf8", timeout: 5_000 });
    return /<key>CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(session);
  } catch {
    return undefined;
  }
}

/** The run's conditions as lines to print: the facts, then what each one that matters will do to the run. */
export function conditions(locked, load, cores) {
  const screen = locked === undefined ? "screen state unknown" : locked ? "screen LOCKED" : "screen unlocked";
  const lines = [`e2e: ${screen}; load ${load.toFixed(1)} on ${String(cores)} cores`];
  if (locked === true)
    lines.push(
      "e2e: the screen is locked, so the specs that need window focus will fail whatever the change: the tab switcher, " +
        "keyboard hand-off, fullscreen, the scheduled brief, the desk's mask and dock-menu focus checks. Rerun those unlocked.",
    );
  if (load >= cores * BUSY)
    lines.push(
      `e2e: this Mac is busy (load ${load.toFixed(1)} is ${(load / cores).toFixed(1)} times its cores). Expect launches and waits to ` +
        "time out in specs the change does not touch; a failure here wants one rerun on a quieter Mac before it is believed.",
    );
  return lines;
}

export default function setup() {
  const cores = availableParallelism();
  for (const line of conditions(screenLocked(), loadavg()[0] ?? 0, cores)) console.log(line);
  return () => {
    for (const line of conditions(screenLocked(), loadavg()[0] ?? 0, cores)) console.log(line.replace(/^e2e:/, "e2e (at the end):"));
  };
}
