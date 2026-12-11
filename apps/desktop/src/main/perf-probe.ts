/**
 * A probe of main's thread, for performance work: off unless PISTACHIO_PERF_PROBE names a JSON file.
 *
 * In Electron the browser process's UI thread runs main's JavaScript too, so a stall here stalls every page's
 * network, every new frame and every native view. With the probe on, main keeps:
 *
 *   - its event-loop delay (perf_hooks.monitorEventLoopDelay, 10 ms resolution): p50/p90/p99/max;
 *   - its CPU (process.cpuUsage, user + system, every thread of the browser process) and, per process type, the
 *     cumulative CPU app.getAppMetrics reports; GC pauses (a PerformanceObserver);
 *   - per source, the count and the time spent SYNCHRONOUSLY on this thread (total, self — nested sources taken
 *     out — and the longest one): every ipcMain message (`ipc:<channel>`) and invoke (`invoke:<channel>`), every
 *     event a WebContents, a window or the app emits (`wc:<event>`, `win:<event>`, `app:<event>`), every timer by
 *     where it was made (`timeout:` / `interval:` / `immediate:` + the creating function and bundle line), every
 *     session.webRequest listener (`webRequest:<stage>`), sync fs calls by caller (`fs:<call>@<caller>`), native
 *     image work (`image:<method>`), view moves (`view:<method>`), and any section main names with `probeSection`;
 *   - every webContents.send by target and channel: count, time, and payload bytes (v8.serialize, outside the timed
 *     part); capturePage and executeJavaScript calls by caller, with how long their promises took (`async`, not this
 *     thread's time);
 *   - every single invocation of 16 ms or more, with when it happened (`long`).
 *
 * Read and steer it from a script through `app.evaluate`: `globalThis.__pistachioPerf` has `reset()`, `snapshot()`,
 * `write(path?)`, `mark(label)`, and `profileStart(intervalUs?)` / `profileStop(path)` — a V8 CPU profile of main
 * through an in-process inspector session (`--cpu-prof` does not cover Electron's main). The file is written on quit
 * too. Off, nothing here is installed and `probeSection` is a plain call.
 *
 * Reading it: the delay monitor records each whole timer interval, so an idle thread reads ~10.5–12 ms — a stall is
 * the figure less 10. The timer wrapper takes a two-frame stack for each timer made (a few µs; `callerOf` and
 * `defaultPrepareStackTrace` in a profile), so take absolute JavaScript time from a CPU profile, and counts, payload
 * sizes and who-calls-what from the probe. Measure arms of a change with the same probe on in both
 * (PISTACHIO_PERF, perf-flags.ts).
 */
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { Session } from "node:inspector";
import { monitorEventLoopDelay, performance, PerformanceObserver, type IntervalHistogram } from "node:perf_hooks";
import { serialize } from "node:v8";
import { app, BaseWindow, ipcMain, nativeImage, View, type Session as ElectronSession, type WebContents } from "electron";

const target = process.env["PISTACHIO_PERF_PROBE"]?.trim() ?? "";
const enabled = target !== "";
/** An invocation this long is logged one by one. */
const LONG_MS = 16;
const LONG_KEEP = 200;

interface Bucket {
  count: number;
  /** Inclusive ms. */
  total: number;
  /** Exclusive ms: nested sources taken out. */
  self: number;
  max: number;
}

interface SendBucket {
  count: number;
  ms: number;
  bytes: number;
  maxBytes: number;
}

interface AsyncBucket {
  count: number;
  /** Sum of call → settle ms. */
  ms: number;
  max: number;
}

interface Frame {
  name: string;
  start: number;
  child: number;
}

const buckets = new Map<string, Bucket>();
const sends = new Map<string, SendBucket>();
const asyncs = new Map<string, AsyncBucket>();
const counters = new Map<string, number>();
const stack: Frame[] = [];
let long: { name: string; ms: number; at: number }[] = [];
const marks: { label: string; at: number }[] = [];
let gcMs = 0;
let gcCount = 0;
let windowStart = performance.now();
let cpuStart = process.cpuUsage();
let metricsStart: Map<number, { type: string; cumulative: number }> = new Map();
let histogram: IntervalHistogram | null = null;

function bucket(name: string): Bucket {
  let found = buckets.get(name);
  if (found === undefined) {
    found = { count: 0, total: 0, self: 0, max: 0 };
    buckets.set(name, found);
  }
  return found;
}

function enter(name: string): void {
  stack.push({ name, start: performance.now(), child: 0 });
}

function exit(): void {
  const frame = stack.pop();
  if (frame === undefined) return;
  const elapsed = performance.now() - frame.start;
  const found = bucket(frame.name);
  found.count += 1;
  found.total += elapsed;
  found.self += elapsed - frame.child;
  if (elapsed > found.max) found.max = elapsed;
  const parent = stack[stack.length - 1];
  if (parent !== undefined) parent.child += elapsed;
  if (elapsed >= LONG_MS) {
    long.push({ name: frame.name, ms: round(elapsed), at: round(frame.start - windowStart) });
    if (long.length > LONG_KEEP * 2) long = long.sort((a, b) => b.ms - a.ms).slice(0, LONG_KEEP);
  }
}

function timed<T>(name: string, run: () => T): T {
  enter(name);
  try {
    return run();
  } finally {
    exit();
  }
}

/** Run `run` as a named section of main's time when the probe is on; a plain call when it is off. */
export function probeSection<T>(name: string, run: () => T): T {
  return enabled ? timed(name, run) : run();
}

/** Count something (no time) when the probe is on. */
export function probeCount(name: string, by = 1): void {
  if (enabled) counters.set(name, (counters.get(name) ?? 0) + by);
}

export function probeEnabled(): boolean {
  return enabled;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

/** The function and bundle line that called into a patched API: `fn@index.js:123`. */
function callerOf(skip: Function): string {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 2;
  const holder: { stack?: string } = {};
  Error.captureStackTrace(holder, skip);
  Error.stackTraceLimit = limit;
  const line = holder.stack?.split("\n")[1]?.trim() ?? "";
  // "at Name (file:///…/index.js:12:3)" or "at file:///…/index.js:12:3"
  const match = /^at (?:(.+?) \()?(?:.*\/)?([^/()]+?):(\d+):\d+\)?$/.exec(line);
  if (match === null) return line.slice(0, 80) || "?";
  return `${match[1] ?? "<anon>"}@${match[2]}:${match[3]}`;
}

function addAsync(name: string, ms: number): void {
  let found = asyncs.get(name);
  if (found === undefined) {
    found = { count: 0, ms: 0, max: 0 };
    asyncs.set(name, found);
  }
  found.count += 1;
  found.ms += ms;
  if (ms > found.max) found.max = ms;
}

/* ----------------------------------- patches ----------------------------------- */

function patchEmit(holder: { emit: (...args: unknown[]) => boolean }, prefix: string): void {
  const original = holder.emit;
  if ((original as { __probe?: true }).__probe === true) return;
  const patched = function probeEmit(this: unknown, name: unknown, ...args: unknown[]): boolean {
    const label = `${prefix}:${typeof name === "string" ? name : String(name)}`;
    enter(label);
    try {
      return original.call(this, name, ...args);
    } finally {
      exit();
    }
  };
  (patched as { __probe?: true }).__probe = true;
  holder.emit = patched;
}

function patchIpc(): void {
  const main = ipcMain as unknown as {
    emit: (...args: unknown[]) => boolean;
    handle: (channel: string, listener: (...args: unknown[]) => unknown) => void;
    handleOnce: (channel: string, listener: (...args: unknown[]) => unknown) => void;
  };
  patchEmit(main, "ipc");
  for (const method of ["handle", "handleOnce"] as const) {
    const original = main[method].bind(ipcMain);
    main[method] = (channel, listener) =>
      original(channel, function probeInvoke(this: unknown, ...args: unknown[]) {
        return timed(`invoke:${channel}`, () => listener.apply(this, args));
      });
  }
}

const TIMER_KINDS = ["setTimeout", "setInterval", "setImmediate"] as const;

function patchTimers(): void {
  const scope = globalThis as unknown as Record<string, (...args: unknown[]) => unknown>;
  for (const kind of TIMER_KINDS) {
    const original = scope[kind]!;
    const prefix = kind === "setTimeout" ? "timeout" : kind === "setInterval" ? "interval" : "immediate";
    const patched = function probeTimerMake(this: unknown, callback: unknown, ...rest: unknown[]): unknown {
      if (typeof callback !== "function") return original.call(this, callback, ...rest);
      const label = `${prefix}:${callerOf(patched)}`;
      const run = callback as (...args: unknown[]) => unknown;
      return original.call(
        this,
        function probeTimer(this: unknown, ...args: unknown[]) {
          enter(label);
          try {
            return run.apply(this, args);
          } finally {
            exit();
          }
        },
        ...rest,
      );
    };
    // (util.promisify.custom and the like: a promisified setTimeout keeps working.)
    for (const key of Reflect.ownKeys(original)) {
      if (key === "length" || key === "name" || key === "prototype") continue;
      const descriptor = Object.getOwnPropertyDescriptor(original, key);
      if (descriptor !== undefined) Object.defineProperty(patched, key, descriptor);
    }
    scope[kind] = patched;
  }
}

const FS_CALLS = ["writeFileSync", "readFileSync", "renameSync", "existsSync", "statSync", "mkdirSync", "appendFileSync", "readdirSync", "unlinkSync", "rmSync", "copyFileSync"] as const;

function patchFs(): void {
  const scope = fs as unknown as Record<string, (...args: unknown[]) => unknown>;
  for (const call of FS_CALLS) {
    const original = scope[call];
    if (typeof original !== "function") continue;
    const patched = function probeFs(this: unknown, ...args: unknown[]): unknown {
      const label = `fs:${call}@${callerOf(patched)}`;
      if (call === "writeFileSync" || call === "appendFileSync") {
        const data = args[1];
        const size = typeof data === "string" ? Buffer.byteLength(data) : data instanceof Uint8Array ? data.byteLength : 0;
        probeCount(`fsBytes:${call}@${callerOf(patched)}`, size);
      }
      enter(label);
      try {
        return original.apply(this, args);
      } finally {
        exit();
      }
    };
    scope[call] = patched;
  }
  // The bundle imports these by name (ESM): its bindings follow the module object only once synced.
  syncBuiltinESMExports();
}

const WEB_REQUEST_STAGES = ["onBeforeRequest", "onBeforeSendHeaders", "onSendHeaders", "onHeadersReceived", "onResponseStarted", "onBeforeRedirect", "onCompleted", "onErrorOccurred"] as const;
const webRequestPatched = new WeakSet<object>();

/** Each session's webRequest, on the object itself: its methods are the native wrapper's own, not a shared prototype's. */
function patchWebRequest(session: ElectronSession): void {
  const target = session.webRequest as unknown as Record<string, (...args: unknown[]) => unknown>;
  if (webRequestPatched.has(target)) return;
  webRequestPatched.add(target);
  for (const stage of WEB_REQUEST_STAGES) {
    const original = target[stage];
    if (typeof original !== "function") continue;
    target[stage] = function probeWebRequestOn(this: unknown, ...args: unknown[]): unknown {
      const at = args.findIndex((arg) => typeof arg === "function");
      if (at !== -1) {
        const listener = args[at] as (...listenerArgs: unknown[]) => unknown;
        args[at] = function probeWebRequest(this: unknown, ...listenerArgs: unknown[]) {
          return timed(`webRequest:${stage}`, () => listener.apply(this, listenerArgs));
        };
      }
      return original.apply(this ?? target, args);
    };
  }
}

/** A short name for where a send goes: the shell's views by their hash, any web page as "page". */
const targetNames = new Map<number, { name: string; at: number }>();
function targetName(contents: WebContents): string {
  const now = performance.now();
  const known = targetNames.get(contents.id);
  if (known !== undefined && now - known.at < 5000) return known.name;
  let name = "?";
  try {
    const url = contents.getURL();
    if (/^https?:/.test(url)) name = "page";
    else {
      const hash = url.indexOf("#");
      const scheme = url.slice(0, url.indexOf(":") + 1);
      name = `${scheme === "file:" ? "shell" : scheme}${hash === -1 ? "" : url.slice(hash, hash + 24)}`;
    }
  } catch {
    // (destroyed)
  }
  targetNames.set(contents.id, { name, at: now });
  return name;
}

function patchWebContents(proto: Record<string, unknown>): void {
  if ((proto as { __probePatched?: true }).__probePatched === true) return;
  (proto as { __probePatched?: true }).__probePatched = true;
  patchEmit(proto as unknown as { emit: (...args: unknown[]) => boolean }, "wc");
  const send = proto["send"] as (this: WebContents, channel: string, ...args: unknown[]) => void;
  proto["send"] = function probeSend(this: WebContents, channel: string, ...args: unknown[]): void {
    let bytes = 0;
    try {
      bytes = serialize(args).byteLength;
    } catch {
      bytes = -1;
    }
    const key = `${targetName(this)} ${channel}`;
    const start = performance.now();
    enter(`send:${channel}`);
    try {
      send.call(this, channel, ...args);
    } finally {
      exit();
      let found = sends.get(key);
      if (found === undefined) {
        found = { count: 0, ms: 0, bytes: 0, maxBytes: 0 };
        sends.set(key, found);
      }
      found.count += 1;
      found.ms += performance.now() - start;
      found.bytes += Math.max(0, bytes);
      if (bytes > found.maxBytes) found.maxBytes = bytes;
    }
  };
  for (const method of ["capturePage", "executeJavaScript", "executeJavaScriptInIsolatedWorld"] as const) {
    const original = proto[method] as (...args: unknown[]) => Promise<unknown>;
    if (typeof original !== "function") continue;
    const patched = function probeAsync(this: unknown, ...args: unknown[]): Promise<unknown> {
      const label = `${method}@${callerOf(patched)}`;
      const start = performance.now();
      const result = timed(`call:${method}`, () => original.apply(this, args));
      const settle = (): void => addAsync(label, performance.now() - start);
      result.then(settle, settle);
      return result;
    };
    proto[method] = patched;
  }
  for (const getter of ["getURL", "getTitle", "isLoading", "isDestroyed"] as const) {
    const original = proto[getter] as (...args: unknown[]) => unknown;
    if (typeof original !== "function") continue;
    proto[getter] = function probeGetter(this: unknown, ...args: unknown[]): unknown {
      counters.set(`wc.${getter}`, (counters.get(`wc.${getter}`) ?? 0) + 1);
      return original.apply(this, args);
    };
  }
}

function patchMethods(proto: Record<string, unknown> | null, prefix: string, methods: readonly string[]): void {
  if (proto === null) return;
  for (const method of methods) {
    const original = proto[method] as (...args: unknown[]) => unknown;
    if (typeof original !== "function") continue;
    proto[method] = function probeMethod(this: unknown, ...args: unknown[]): unknown {
      enter(`${prefix}:${method}`);
      try {
        return original.apply(this, args);
      } finally {
        exit();
      }
    };
  }
}

/** The prototype that holds `method`, walking up from `object` (so a patch lands where the method lives). */
function holderOf(object: object, method: string): Record<string, unknown> | null {
  for (let proto: object | null = object; proto !== null; proto = Object.getPrototypeOf(proto) as object | null) {
    if (Object.prototype.hasOwnProperty.call(proto, method)) return proto as Record<string, unknown>;
  }
  return null;
}

/* ------------------------------------ reading ------------------------------------ */

/** Each process's CPU seconds since it started, by pid: a window's work is told process by process (snapshot). */
function metricsNow(): Map<number, { type: string; cumulative: number }> {
  const byPid = new Map<number, { type: string; cumulative: number }>();
  try {
    for (const metric of app.getAppMetrics()) {
      const cumulative = (metric.cpu as { cumulativeCPUUsage?: number }).cumulativeCPUUsage;
      if (typeof cumulative !== "number") continue;
      byPid.set(metric.pid, { type: metric.type, cumulative });
    }
  } catch {
    // (before ready)
  }
  return byPid;
}

function reset(): void {
  buckets.clear();
  sends.clear();
  asyncs.clear();
  counters.clear();
  long = [];
  marks.length = 0;
  gcMs = 0;
  gcCount = 0;
  histogram?.reset();
  windowStart = performance.now();
  cpuStart = process.cpuUsage();
  metricsStart = metricsNow();
}

const ms = (ns: number): number => round(ns / 1e6);

function snapshot(): Record<string, unknown> {
  const elapsed = performance.now() - windowStart;
  const cpu = process.cpuUsage(cpuStart);
  const metrics = metricsNow();
  // Process by process, then by kind: summed by kind first, a renderer that went during the window took its whole
  // life's CPU out of the later sum and the window's work came out negative. One that went leaves what it did in the
  // window unknown: counted (processGone), not guessed. One that came counts from its start.
  const processCpu: Record<string, number> = {};
  const processGone: Record<string, number> = {};
  for (const [pid, { type, cumulative }] of metrics) processCpu[type] = (processCpu[type] ?? 0) + cumulative - (metricsStart.get(pid)?.cumulative ?? 0);
  for (const type of Object.keys(processCpu)) processCpu[type] = round(processCpu[type]!);
  for (const [pid, { type }] of metricsStart) if (!metrics.has(pid)) processGone[type] = (processGone[type] ?? 0) + 1;
  const rows = [...buckets.entries()]
    .map(([name, found]) => ({ name, count: found.count, self: round(found.self), total: round(found.total), max: round(found.max) }))
    .sort((a, b) => b.self - a.self);
  return {
    windowMs: round(elapsed),
    flags: process.env["PISTACHIO_PERF"] ?? "",
    eld:
      histogram === null
        ? null
        : {
            min: ms(histogram.min),
            p50: ms(histogram.percentile(50)),
            p90: ms(histogram.percentile(90)),
            p99: ms(histogram.percentile(99)),
            max: ms(histogram.max),
            mean: ms(histogram.mean),
            count: histogram.count,
          },
    cpu: { userMs: round(cpu.user / 1000), systemMs: round(cpu.system / 1000), totalMs: round((cpu.user + cpu.system) / 1000) },
    /** CPU-seconds per process type over the window (app.getAppMetrics cumulativeCPUUsage). */
    processCpu,
    processGone,
    gc: { count: gcCount, ms: round(gcMs) },
    sections: rows,
    sends: [...sends.entries()]
      .map(([key, found]) => ({ key, count: found.count, ms: round(found.ms), bytes: found.bytes, maxBytes: found.maxBytes }))
      .sort((a, b) => b.bytes - a.bytes),
    async: [...asyncs.entries()].map(([key, found]) => ({ key, count: found.count, ms: round(found.ms), max: round(found.max) })).sort((a, b) => b.count - a.count),
    counters: Object.fromEntries([...counters.entries()].sort((a, b) => b[1] - a[1])),
    long: [...long].sort((a, b) => b.ms - a.ms).slice(0, LONG_KEEP),
    marks: [...marks],
  };
}

function write(path: string = target): string {
  fs.writeFileSync(path, JSON.stringify(snapshot(), null, 1));
  return path;
}

let profiler: Session | null = null;

function post(session: Session, method: string, params?: object): Promise<unknown> {
  return new Promise((resolve, reject) => {
    session.post(method, params ?? {}, (error, result) => (error === null ? resolve(result) : reject(error)));
  });
}

async function profileStart(intervalUs = 250): Promise<void> {
  if (profiler !== null) return;
  const session = new Session();
  session.connect();
  profiler = session;
  await post(session, "Profiler.enable");
  await post(session, "Profiler.setSamplingInterval", { interval: intervalUs });
  await post(session, "Profiler.start");
}

async function profileStop(path: string): Promise<string> {
  const session = profiler;
  if (session === null) throw new Error("no profile is running");
  profiler = null;
  const { profile } = (await post(session, "Profiler.stop")) as { profile: unknown };
  session.disconnect();
  fs.writeFileSync(path, JSON.stringify(profile));
  return path;
}

/* ------------------------------------ install ------------------------------------ */

function install(): void {
  histogram = monitorEventLoopDelay({ resolution: 10 });
  histogram.enable();
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        gcCount += 1;
        gcMs += entry.duration;
      }
    }).observe({ entryTypes: ["gc"] });
  } catch {
    // (no gc entries here)
  }
  patchIpc();
  patchTimers();
  patchFs();
  patchEmit(app as unknown as { emit: (...args: unknown[]) => boolean }, "app");
  patchEmit(BaseWindow.prototype as unknown as { emit: (...args: unknown[]) => boolean }, "win");
  app.on("session-created", (session) => patchWebRequest(session));
  app.on("web-contents-created", (_event, contents) => patchWebContents(Object.getPrototypeOf(contents) as Record<string, unknown>));
  app.once("ready", () => {
    try {
      patchMethods(holderOf(nativeImage.createEmpty(), "resize"), "image", ["resize", "crop", "toPNG", "toJPEG", "toDataURL", "toBitmap", "getBitmap"]);
    } catch {
      // (no native image yet)
    }
    patchMethods(holderOf(View.prototype, "setBounds"), "view", ["setBounds", "setVisible", "addChildView", "removeChildView", "setBorderRadius", "setBackgroundColor"]);
    reset();
  });
  app.on("will-quit", () => {
    try {
      write();
    } catch (error) {
      console.error("[perf-probe] could not write", error);
    }
  });
  (globalThis as { __pistachioPerf?: unknown }).__pistachioPerf = {
    reset,
    snapshot,
    write,
    mark: (label: string) => marks.push({ label, at: round(performance.now() - windowStart) }),
    profileStart,
    profileStop,
    section: probeSection,
  };
  console.log(`[perf-probe] on, writing ${target}`);
}

if (enabled) install();
