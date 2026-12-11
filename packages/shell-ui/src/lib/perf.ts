import { perfFlag } from "../api";

let stand: Record<string, boolean> | null = null;

/**
 * Whether a performance switch is on, asked from the shell: main's word for it (PISTACHIO_PERF, through the preload's
 * perfFlag), else `fallback` — the switch's default, written here at its call site (the web and a unit test have no
 * main to ask).
 */
export function shellPerf(name: string, fallback: boolean): boolean {
  if (stand !== null) return stand[name] ?? fallback;
  return perfFlag(name, fallback);
}

/** For tests: main's answer stood in for (null: asked afresh at the next read). */
export function setShellPerfForTests(next: Record<string, boolean> | null): void {
  stand = next;
}
