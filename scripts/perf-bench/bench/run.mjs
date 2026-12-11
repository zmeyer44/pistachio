#!/usr/bin/env node
/**
 * The campaign's yardstick: Pistachio vs bare Electron vs Google Chrome on the same workloads. See README.md.
 *
 *   node run.mjs --target pistachio --app <worktree>/apps/desktop [--env K=V]… --scenarios nav,back,switch,resize,scroll \
 *                --runs 7 --out result.json
 *   node run.mjs --app <apps/desktop> --arm pistachio:pistachio --arm off:pistachio:PISTACHIO_PERF=none \
 *                --arm electron:electron --arm chrome:chrome --runs 7 --out-dir results/
 *
 * Every arm is one fresh launch per round; rounds interleave the arms (A B C, B C A, C A B, …), each launch under the
 * machine-wide lock ($PERF/bin/heavy) so no other agent's heavy job overlaps it, the lock let go between launches.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PERF, SHIELDS_SEED, TMP, screenLocked } from "./batch.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const all = (name) => argv.flatMap((a, i) => (a === `--${name}` ? [argv[i + 1]] : []));
const opt = (name, fallback) => { const v = all(name); return v.length === 0 ? fallback : v[v.length - 1]; };
const flag = (name) => argv.includes(`--${name}`);

if (flag("help") || argv.length === 0) {
  process.stdout.write(readFileSync(join(here, "README.md"), "utf8"));
  process.exit(0);
}

const PORT = Number(opt("port", "8801"));
const ORIGIN = `http://127.0.0.1:${PORT}`;
const ALT = `http://localhost:${PORT}`;
const parseEnv = (list) => Object.fromEntries(list.filter(Boolean).map((kv) => { const i = kv.indexOf("="); return [kv.slice(0, i), kv.slice(i + 1)]; }));
const app = opt("app") ? resolve(opt("app")) : undefined;
const pistachioMode = {
  shields: opt("shields", "lists"), // lists: real filter lists (PISTACHIO_SHIELDS_FETCH=1, seeded) | none: the e2e default, no lists | off: Shields off
  cursor: opt("cursor", "on") !== "off", // the pointer watch (PISTACHIO_E2E_CURSOR=1), as outside a test
};

/** --arm label:target[:K=V;K=V] (or the single-arm --target/--env form). */
function arms() {
  const list = all("arm").map((spec) => {
    const [label, target, envText] = spec.split(":");
    return { label, target, env: parseEnv((envText ?? "").split(";")) };
  });
  if (list.length === 0) list.push({ label: opt("label", opt("target", "pistachio")), target: opt("target", "pistachio"), env: parseEnv(all("env")) });
  for (const arm of list) {
    if (!["pistachio", "electron", "chrome"].includes(arm.target)) throw new Error(`unknown target ${arm.target}`);
    if (arm.target !== "chrome") {
      if (!app) throw new Error("--app <…/apps/desktop> is needed for pistachio and electron (the Electron binary comes from it)");
      arm.app = app;
    }
    // One arm's own mode: BENCH_SHIELDS=lists|none|off, BENCH_CURSOR=on|off in its env (else --shields / --cursor).
    if (arm.target === "pistachio") arm.mode = { ...pistachioMode, ...(arm.env.BENCH_SHIELDS ? { shields: arm.env.BENCH_SHIELDS } : {}), ...(arm.env.BENCH_CURSOR ? { cursor: arm.env.BENCH_CURSOR !== "off" } : {}) };
    if (flag("playwright") && arm.target !== "chrome") arm.playwright = true;
    if (arm.target === "chrome" && opt("chrome")) arm.binary = opt("chrome");
  }
  return list;
}

function sh(command, args, options = {}) {
  return new Promise((resolveRun) => {
    const child = spawn(command, args, { stdio: ["ignore", "inherit", "inherit"], ...options });
    child.once("exit", (code) => resolveRun(code));
  });
}

async function startServer() {
  let found = null;
  try {
    const rules = await (await fetch(`${ORIGIN}/hosts`)).text();
    // Somebody else's server (a series' own, or another queued run's): used only as the one this run asked for —
    // a run timed against another run's latency or video would report conditions it never had.
    const have = await (await fetch(`${ORIGIN}/__settings`)).json().catch(() => null);
    const want = { latency: Number(opt("latency") ?? 0), video: opt("video") ?? null };
    if (have !== null && (have.latency !== want.latency || have.video !== want.video)) {
      found = new Error(`a server already answers on ${PORT} with latency ${have.latency} ms and video ${String(have.video)}; this run asked for ${want.latency} ms and ${String(want.video)}. Stop it, or give this run its own --port.`);
      throw found;
    }
    process.stderr.write(`bench: a server already answers on ${PORT}; using it\n`);
    return { rules, stop: () => {} };
  } catch (error) {
    if (error === found) throw error;
  }
  const args = [join(PERF, "site/server.mjs"), "--port", String(PORT), ...(opt("latency") ? ["--latency", opt("latency")] : []), ...(opt("video") ? ["--video", opt("video")] : [])];
  const child = spawn(process.execPath, args, { stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; i < 100; i += 1) {
    try {
      const rules = await (await fetch(`${ORIGIN}/hosts`)).text();
      return { rules, stop: () => child.kill("SIGTERM") };
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill("SIGKILL");
  throw new Error("the test site did not start");
}

async function batch(arm, plan, { solo = false } = {}) {
  mkdirSync(TMP, { recursive: true });
  const stamp = `${Array.isArray(arm) ? "round" : arm.label}-r${plan.run}-${Date.now()}`;
  const planFile = join(TMP, `${stamp}.plan.json`);
  const partFile = join(TMP, `${stamp}.part.json`);
  writeFileSync(planFile, JSON.stringify(plan));
  const command = [process.execPath, join(here, "batch.mjs"), "--arm", JSON.stringify(arm), "--plan", planFile, "--out", partFile];
  const heavy = join(PERF, "bin/heavy");
  const started = Date.now();
  // The machine's queue: a shared turn, or (--solo, for a series to publish) a turn alone.
  await (flag("no-lock") ? sh(command[0], command.slice(1)) : sh(heavy, solo ? ["--solo", ...command] : command));
  const parts = existsSync(partFile) ? JSON.parse(readFileSync(partFile, "utf8")) : [];
  rmSync(planFile, { force: true });
  rmSync(partFile, { force: true });
  const arms = Array.isArray(arm) ? arm : [arm];
  return arms.map((one) => ({ ...(parts.find((p) => p.label === one.label) ?? { label: one.label, fatal: "no result", samples: [], errors: [] }), wallMs: Date.now() - started }));
}

async function main() {
  const list = arms();
  const scenarios = opt("scenarios", "nav,back,resize,sidebar,scroll,switch").split(",");
  const runs = Number(opt("runs", "7"));
  const [vw, vh] = opt("viewport", "1280x800").split("x").map(Number);
  const server = await startServer();
  const switches = ["--disable-backgrounding-occluded-windows", ...(opt("dsf") ? [`--force-device-scale-factor=${opt("dsf")}`] : []), ...all("switch")];
  const basePlan = {
    origin: ORIGIN, alt: ALT, hostRules: server.rules, switches, scenarios,
    pages: opt("pages", "feed,watch,article,light").split(","), viewport: { width: vw, height: vh },
    size: { width: vw + 400, height: vh + 120 }, refreshMs: Number(opt("refresh-ms", String(1000 / 75))),
    query: opt("query", ""), switchTabs: opt("switch-tabs", "2,6").split(",").map(Number), switchCount: Number(opt("switch-count", "6")),
    scrollMs: Number(opt("scroll-ms", "5000")), resizeSteps: Number(opt("resize-steps", "30")),
    watchdogMs: Number(opt("watchdog-ms", "220000")),
    realUrls: opt("real-urls", "https://www.youtube.com/,https://www.youtube.com/watch?v=jNQXAC9IVRw,https://www.cnn.com/,https://www.theverge.com/").split(","),
  };
  const results = new Map(list.map((arm) => [arm.label, { harness: "scoreboard-bench/1", label: arm.label, target: arm.target, app: arm.app ?? null, env: arm.env, mode: arm.target === "pistachio" ? arm.mode : null, playwright: Boolean(arm.playwright), plan: basePlan, started: new Date().toISOString(), batches: [], samples: [] }]));
  try {
    if (flag("prime-shields") || (list.some((a) => a.target === "pistachio" && a.mode.shields === "lists") && !existsSync(join(SHIELDS_SEED, "engine.bin")))) {
      const arm = list.find((a) => a.target === "pistachio") ?? { label: "prime", target: "pistachio", app, env: {}, mode: pistachioMode };
      process.stderr.write("bench: priming the Shields seed (downloads the public filter lists once)\n");
      const [part] = await batch({ ...arm, label: "prime", mode: { ...arm.mode, shields: "lists" }, playwright: false }, { ...basePlan, run: 0, prime: true, scenarios: [], shieldsWaitMs: 150_000 });
      if (part.fatal || !existsSync(join(SHIELDS_SEED, "engine.bin"))) throw new Error(`priming failed: ${part.fatal ?? "no engine.bin"}`);
      process.stderr.write(`bench: Shields seed ready (${JSON.stringify(part.info?.shields)})\n`);
      if (flag("prime-shields") && scenarios.length === 0) return;
    }
    // One hold of the lock per round (all arms, the order rotating round by round), unless --lock-per-arm.
    const perArm = flag("lock-per-arm");
    for (let run = 1; run <= runs; run += 1) {
      if (flag("when-unlocked")) {
        // A locked screen occludes every window: a hidden page shown again then waits ~1 s for its first frame (measured:
        // bare Electron and Chrome alike). Scenarios that show hidden pages (switch, sidebar) wait for an unlocked screen.
        const until = Date.now() + Number(opt("unlock-wait-min", "120")) * 60_000;
        while (screenLocked() && Date.now() < until) await new Promise((r) => setTimeout(r, 30_000));
        if (screenLocked()) { process.stderr.write("bench: the screen stayed locked; stopping\n"); break; }
      }
      const order = list.map((_, i) => list[(i + run - 1) % list.length]);
      const parts = [];
      const solo = flag("solo");
      if (perArm) for (const arm of order) parts.push(...(await batch(arm, { ...basePlan, run }, { solo })));
      else {
        process.stderr.write(`bench: run ${run}/${runs}: ${order.map((a) => a.label).join(", ")} …\n`);
        parts.push(...(await batch(order, { ...basePlan, run }, { solo })));
      }
      for (const part of parts) {
        const arm = list.find((a) => a.label === part.label);
        const result = results.get(arm.label);
        const { samples = [], ...meta } = part;
        result.batches.push(meta);
        result.samples.push(...samples);
        const bad = samples.filter((s) => s.info?.readyVia === "timer").length;
        process.stderr.write(`bench:   ${arm.label}: ${samples.length} samples, ${(part.errors ?? []).length} errors${part.fatal ? `, FATAL ${part.fatal.split("\n")[0]}` : ""}${bad ? `, ${bad} ready by timer (occluded?)` : ""}, ${Math.round((part.durationMs ?? 0) / 1000)} s (+${Math.round((part.wallMs - (part.durationMs ?? 0)) / 1000)} s waiting)\n`);
        for (const e of part.errors ?? []) process.stderr.write(`bench:   error in ${e.scenario}: ${e.error.split("\n")[0]}\n`);
      }
      save(results, false);
    }
  } finally {
    server.stop();
    save(results, true);
  }
}

/** Write what is there (after every round too, so an interrupted series keeps its rounds). */
function save(results, final) {
  {
    for (const result of results.values()) {
      result.finished = new Date().toISOString();
      if (final) result.screenLockedAtEnd = screenLocked();
    }
    const outDir = opt("out-dir");
    if (outDir) {
      mkdirSync(outDir, { recursive: true });
      for (const result of results.values()) writeFileSync(join(outDir, `${result.label}.json`), JSON.stringify(result, null, 1));
      if (final) process.stderr.write(`bench: wrote ${[...results.keys()].map((l) => join(outDir, `${l}.json`)).join(", ")}\n`);
    }
    const out = opt("out");
    if (out) {
      const value = results.size === 1 ? [...results.values()][0] : [...results.values()];
      writeFileSync(out, JSON.stringify(value, null, 1));
      if (final) process.stderr.write(`bench: wrote ${out}\n`);
    }
  }
}

main().catch((error) => { process.stderr.write(`bench: ${error?.stack ?? error}\n`); process.exit(1); });
