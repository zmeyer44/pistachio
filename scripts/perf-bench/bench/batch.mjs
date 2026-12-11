#!/usr/bin/env node
/**
 * One launch of one arm: a fresh profile, the browser started, the plan's scenarios run once, the browser stopped, the
 * profile deleted. run.mjs calls this through $PERF/bin/heavy (the machine-wide lock), once per arm per round.
 *
 *   node batch.mjs --arm '<json>' --plan <plan.json> --out <part.json>
 *
 * arm: { label, target: "pistachio" | "electron" | "chrome", app?: <apps/desktop>, env?: {…}, playwright?: bool,
 *        mode?: { shields: "lists" | "none" | "off", cursor: bool } }
 */
import { spawn, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromeAdapter } from "./lib/chrome.mjs";
import { runScenarios } from "./lib/scenarios.mjs";

const here = dirname(fileURLToPath(import.meta.url));
/** The campaign folder (bin/heavy, site/, tmp/): BENCH_PERF, else the folder this harness sits in. */
export const PERF = process.env.BENCH_PERF ?? resolve(here, "..");
export const TMP = join(PERF, "tmp/scoreboard");
export const SHIELDS_SEED = join(TMP, "shields-seed");

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(`--${name}`); return i === -1 ? undefined : argv[i + 1]; };

export function screenLocked() {
  try {
    return execFileSync("/bin/sh", ["-c", "ioreg -n Root -d1 -a | grep -c CGSSessionScreenIsLocked || true"], { encoding: "utf8" }).trim() !== "0";
  } catch { return null; }
}

function freeDiskMB() {
  try { return Number(execFileSync("/bin/df", ["-m", "/System/Volumes/Data"], { encoding: "utf8" }).split("\n")[1].trim().split(/\s+/)[3]); } catch { return null; }
}

export function electronBinary(app) {
  return join(app, "node_modules/electron/dist/Electron.app/Contents/MacOS/Electron");
}

async function runElectron(arm, plan, profile, outFile) {
  const bare = arm.target === "electron";
  const app = arm.app;
  const binary = electronBinary(app);
  if (!existsSync(binary)) throw new Error(`no Electron at ${binary}`);
  const probe = join(here, "electron/probe.cjs");
  const planFile = join(profile, "..", `${profile.split("/").pop()}.plan.json`);
  writeFileSync(planFile, JSON.stringify({ ...plan, pistachio: bare ? null : (arm.mode ?? {}) }));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  Object.assign(env, {
    NODE_OPTIONS: `--require ${probe}`,
    BENCH_PLAN: planFile, BENCH_OUT: outFile, BENCH_TARGET: arm.target, BENCH_LAUNCHED_AT: String(performance.timeOrigin + performance.now()),
  });
  // (Bare Electron too: left to its default it kept one profile — cookies, storage, the HTTP cache — across every
  // round and every series, while the other arms started each round empty.)
  if (bare) env.BENCH_USER_DATA = profile;
  if (!bare) {
    Object.assign(env, { PISTACHIO_E2E: "1", PISTACHIO_USER_DATA: profile });
    const mode = arm.mode ?? {};
    if (mode.shields === "lists") env.PISTACHIO_SHIELDS_FETCH = "1";
    if (mode.cursor !== false) env.PISTACHIO_E2E_CURSOR = "1";
  }
  Object.assign(env, arm.env ?? {});
  const args = [bare ? join(here, "electron/bare") : ".", `--host-resolver-rules=${plan.hostRules}`, ...plan.switches];
  const started = Date.now();
  const limit = (plan.watchdogMs ?? 220_000) + 40_000;
  // (Per arm: --playwright for every Electron arm, or BENCH_PLAYWRIGHT=1 in one arm's env.)
  if (arm.playwright || arm.env?.BENCH_PLAYWRIGHT === "1") {
    const require = createRequire(join(app, "package.json"));
    const { _electron } = require("@playwright/test");
    const launched = await _electron.launch({ executablePath: binary, args, cwd: app, env, timeout: 60_000 });
    const proc = launched.process();
    await new Promise((resolveExit) => {
      const timer = setTimeout(() => { try { proc.kill("SIGKILL"); } catch {} resolveExit(); }, limit);
      proc.once("exit", () => { clearTimeout(timer); resolveExit(); });
    });
    await launched.close().catch(() => undefined);
  } else {
    const child = spawn(binary, args, { cwd: bare ? here : app, env, stdio: ["ignore", "ignore", process.env.BENCH_VERBOSE === "1" ? "inherit" : "ignore"] });
    await new Promise((resolveExit) => {
      const timer = setTimeout(() => { try { child.kill("SIGKILL"); } catch {} resolveExit(); }, limit);
      child.once("exit", () => { clearTimeout(timer); resolveExit(); });
    });
  }
  rmSync(planFile, { force: true });
  if (!existsSync(outFile)) return { fatal: `no result (exited after ${Date.now() - started} ms)`, samples: [], errors: [] };
  return JSON.parse(readFileSync(outFile, "utf8"));
}

async function runChrome(arm, plan, profile) {
  const a = await chromeAdapter({ binary: arm.binary, userDataDir: profile, hostRules: plan.hostRules, switches: plan.switches, plan });
  // Its own limit, as the Electron arms have: a Chrome that stops answering is killed, and the turn it holds in the
  // machine's queue is given back (every command still waiting fails as its pipe closes).
  const watchdog = setTimeout(() => a.kill(), (plan.watchdogMs ?? 220_000) + 40_000);
  try {
    const info = await a.info();
    const { samples, errors } = await runScenarios(a, plan, (line) => { if (process.env.BENCH_VERBOSE === "1") process.stderr.write(`[chrome] ${line}\n`); });
    info.after = await a.info().catch(() => null);
    return { target: "chrome", info, samples, errors };
  } finally {
    clearTimeout(watchdog);
    await a.close();
  }
}

export async function runBatch(arm, plan) {
  mkdirSync(TMP, { recursive: true });
  const free = freeDiskMB();
  if (free !== null && free < 1500) throw new Error(`only ${free} MB free on disk: not starting a browser`);
  const profile = join(TMP, `prof-${arm.label}-${process.pid}-${Date.now()}`);
  mkdirSync(profile, { recursive: true });
  const outFile = `${profile}.out.json`;
  const lockedBefore = screenLocked();
  const started = Date.now();
  try {
    if (arm.target === "pistachio") {
      const mode = arm.mode ?? {};
      const settings = { ...(mode.settings ?? {}) };
      if (mode.shields === "off") settings.shields = { ...(settings.shields ?? {}), enabled: false };
      writeFileSync(join(profile, "settings.json"), JSON.stringify(settings));
      if (mode.shields === "lists" && !plan.prime) {
        if (!existsSync(join(SHIELDS_SEED, "engine.bin"))) throw new Error(`no Shields seed at ${SHIELDS_SEED}: run run.mjs --prime-shields first`);
        execFileSync("/bin/cp", ["-cR", SHIELDS_SEED, join(profile, "shields")]);
      }
    }
    const result = arm.target === "chrome" ? await runChrome(arm, plan, profile) : await runElectron(arm, plan, profile, outFile);
    if (plan.prime && arm.target === "pistachio" && !result.fatal) {
      rmSync(SHIELDS_SEED, { recursive: true, force: true });
      cpSync(join(profile, "shields"), SHIELDS_SEED, { recursive: true });
    }
    return { ...result, label: arm.label, run: plan.run, durationMs: Date.now() - started, screenLocked: { before: lockedBefore, after: screenLocked() }, freeDiskMB: free };
  } finally {
    rmSync(profile, { recursive: true, force: true });
    rmSync(outFile, { force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // --arm is one arm or an array of arms, run one after the other in this one process (one hold of the lock).
  const given = JSON.parse(opt("arm"));
  const list = Array.isArray(given) ? given : [given];
  const plan = JSON.parse(readFileSync(opt("plan"), "utf8"));
  const out = opt("out");
  (async () => {
    const parts = [];
    for (const arm of list) {
      try {
        parts.push(await runBatch(arm, plan));
      } catch (error) {
        parts.push({ label: arm.label, run: plan.run, fatal: String(error?.stack ?? error), samples: [], errors: [] });
      }
      writeFileSync(out, JSON.stringify(parts));
    }
    process.exit(0);
  })();
}
