import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebContents } from "electron";

/** shell-perf-css.ts as PISTACHIO_PERF says at startup (perf-flags.ts reads it once, as its module loads). */
async function load(perf: string | undefined): Promise<typeof import("../src/main/shell-perf-css")> {
  vi.resetModules();
  if (perf === undefined) delete process.env["PISTACHIO_PERF"];
  else process.env["PISTACHIO_PERF"] = perf;
  return import("../src/main/shell-perf-css");
}

function contents() {
  const listeners = new Map<string, () => void>();
  const insertCSS = vi.fn(async () => "key");
  return {
    insertCSS,
    isDestroyed: () => false,
    on: (event: string, listener: () => void) => listeners.set(event, listener),
    load: () => listeners.get("dom-ready")?.(),
  };
}

describe("the shell's performance switches", () => {
  afterEach(() => {
    delete process.env["PISTACHIO_PERF"];
  });

  it("stops an unseen placeholder's pulse by default, and only an unseen one", async () => {
    const { shellPerfCss } = await load(undefined);
    expect(shellPerfCss()).toBe(".animate-pulse-dot[data-unseen]{animation:none!important}");
  });

  it("lays nothing in with the switch off", async () => {
    const { shellPerfCss, applyShellPerfCss } = await load("none");
    expect(shellPerfCss()).toBe("");
    const shell = contents();
    applyShellPerfCss(shell as unknown as WebContents);
    shell.load();
    expect(shell.insertCSS).not.toHaveBeenCalled();
  });

  it("lays the rules into every load of the shell's document", async () => {
    const { applyShellPerfCss } = await load("none,+quiet-placeholder");
    const shell = contents();
    applyShellPerfCss(shell as unknown as WebContents);
    shell.load();
    shell.load();
    expect(shell.insertCSS).toHaveBeenCalledTimes(2);
    expect(shell.insertCSS).toHaveBeenLastCalledWith(".animate-pulse-dot[data-unseen]{animation:none!important}");
  });
});
