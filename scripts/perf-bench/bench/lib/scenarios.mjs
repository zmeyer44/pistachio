/**
 * The benchmark's scenarios, written once against a small adapter so the same steps run in Pistachio, in bare
 * Electron (both driven from inside their own main process: electron/probe.cjs) and in Google Chrome (driven over a
 * raw CDP pipe: lib/chrome.mjs). Every interval is read after the fact from timers in the page (Navigation/Paint
 * Timing, rAF timestamps, event times) and converted to the driver's clock with a measured offset, never from a
 * round trip.
 *
 * Adapter (all async unless said):
 *   kind                         "pistachio" | "electron" | "chrome"
 *   now()                        sync: the driver's clock, epoch ms (performance.timeOrigin + performance.now())
 *   firstTab()                   the tab the browser opened with -> tab
 *   newTab(url)                  open a tab in front, loading url -> tab
 *   navigate(tab, url)           issue the navigation; resolves once ISSUED -> t0 (driver clock just before the command)
 *   back(tab) / forward(tab)     same, for history
 *   select(tab)                  bring the tab to the front -> t0
 *   evalIn(tab, expression)      evaluate in the page's main world, awaiting a promise, by value
 *   clearCache(tab)              HTTP cache (+ code cache where the browser separates them)
 *   resize(width, height)        the window's outer size, as a person's drag would set it
 *   windowSize()                 sync-ish: { width, height } outer
 *   wheel(tab, x, y, deltaY)     one wheel event at the page's (x, y), deltaY > 0 scrolls down
 *   sidebar?(mode)               Pistachio only: layout.sidebar
 *   lag?                         { start(), stop() -> stats } main-process event-loop delay (Electron targets)
 *   viewEvents?(tab, since)      main-side visibility/bounds changes of the tab's view since a driver time
 *   mainNavEvents?(tab, since)   main-side navigation events of the tab since a driver time
 *   shellStats?()                long tasks in the browser's own UI renderer (Pistachio's shell)
 *   info()                       versions, window, flags
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TRACKERS = [
  "cdn.taboola.com", "widgets.outbrain.com", "static.criteo.net", "ib.adnxs.com", "fastlane.rubiconproject.com",
  "ads.pubmatic.com", "c.amazon-adsystem.com", "secure.quantserve.com", "static.chartbeat.com",
  "sb.scorecardresearch.com", "z.moatads.com", "match.adsrvr.org",
];

function withTimeout(promise, ms, what) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timeout ${ms} ms: ${what}`)), ms); }),
  ]);
}

/** Poll an expression in the page until it is truthy. Errors (a page mid-navigation) count as "not yet". */
async function waitFor(a, tab, expression, { timeout = 30_000, every = 50, what = expression.slice(0, 60) } = {}) {
  const end = a.now() + timeout;
  let last = null;
  while (a.now() < end) {
    try {
      const value = await withTimeout(a.evalIn(tab, expression), 3000, what);
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await sleep(every);
  }
  throw new Error(`waited ${timeout} ms for ${what}${last ? ` (last error: ${last.message})` : ""}`);
}

/** The page's clock minus the driver's (ms), from the tightest of a few round trips; error is ± rtt/2. */
async function clockOffset(a, tab) {
  let best = null;
  for (let i = 0; i < 5; i += 1) {
    const before = a.now();
    const page = await a.evalIn(tab, "performance.timeOrigin + performance.now()");
    const after = a.now();
    const rtt = after - before;
    if (best === null || rtt < best.rtt) best = { offset: page - (before + after) / 2, rtt };
  }
  return best;
}

const READY = (url) => `(() => location.href === ${JSON.stringify(url)} && document.documentElement.dataset.ready === "1" && document.readyState === "complete")()`;

/** Everything a load left in the page's timeline, relative to its navigation start (its timeOrigin). */
const NAV_METRICS = `(async () => {
  const n = performance.getEntriesByType("navigation")[0] || {};
  const paint = {};
  for (const p of performance.getEntriesByType("paint")) paint[p.name] = p.startTime;
  const lcp = await new Promise((resolve) => {
    let last = null;
    try {
      const o = new PerformanceObserver((list) => { const e = list.getEntries(); last = e[e.length - 1]; });
      o.observe({ type: "largest-contentful-paint", buffered: true });
      setTimeout(() => { o.disconnect(); resolve(last ? last.startTime : null); }, 60);
    } catch (e) { resolve(null); }
  });
  const ready = performance.getEntriesByName("bench-ready")[0];
  const trackers = new Set(${JSON.stringify(TRACKERS)});
  const res = performance.getEntriesByType("resource");
  let transfer = 0, cached = 0, trackerLoaded = 0;
  for (const r of res) {
    transfer += r.transferSize || 0;
    if (r.transferSize === 0 && r.decodedBodySize > 0) cached += 1;
    try { if (trackers.has(new URL(r.name).hostname)) trackerLoaded += 1; } catch (e) {}
  }
  let nrr = null;
  try { if (n.notRestoredReasons) nrr = JSON.parse(JSON.stringify(n.notRestoredReasons)); } catch (e) {}
  const B = window.__bench || {};
  return {
    url: location.href, timeOrigin: performance.timeOrigin, type: n.type, activationStart: n.activationStart,
    redirectEnd: n.redirectEnd, fetchStart: n.fetchStart, connectStart: n.connectStart, connectEnd: n.connectEnd,
    requestStart: n.requestStart, responseStart: n.responseStart, responseEnd: n.responseEnd,
    domInteractive: n.domInteractive, dcl: n.domContentLoadedEventEnd, loadStart: n.loadEventStart, load: n.loadEventEnd,
    fp: paint["first-paint"] ?? null, fcp: paint["first-contentful-paint"] ?? null, lcp,
    ready: ready ? ready.startTime : null, readyVia: document.documentElement.dataset.readyVia || null,
    longTasks: B.longTasks ?? null, cards: B.cards ?? null, resources: res.length, transfer, cached, trackerLoaded,
    notRestoredReasons: nrr, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
    visibility: document.visibilityState, focused: document.hasFocus(),
  };
})()`;

const MILESTONES = ["responseStart", "responseEnd", "domInteractive", "fcp", "lcp", "dcl", "ready", "load"];

/** Navigation metrics from the command (driver clock) and from the page's own navigation start. */
function navSample(t0, metrics, clock, mainEvents) {
  const navStart = metrics.timeOrigin - clock.offset - t0;
  const out = { cmdToNavStart: navStart };
  for (const name of MILESTONES) {
    const value = metrics[name];
    if (typeof value !== "number" || !(value > 0)) continue;
    out[name] = navStart + value;
    out[`${name}_fromNavStart`] = value;
  }
  if (mainEvents) for (const [name, at] of Object.entries(mainEvents)) out[`main_${name}`] = at - t0;
  return out;
}

const pick = (m) => ({
  readyVia: m.readyVia, type: m.type, resources: m.resources, trackerLoaded: m.trackerLoaded, cached: m.cached,
  transfer: m.transfer, longTasks: m.longTasks, width: m.width, height: m.height, dpr: m.dpr, visibility: m.visibility,
  focused: m.focused,
});

async function load(a, tab, url, { timeout = 45_000 } = {}) {
  const t0 = await a.navigate(tab, url);
  await waitFor(a, tab, READY(url), { timeout, what: `ready ${url}` });
  return t0;
}

/** Drop the server's idle connections: the next load opens fresh ones, in any browser. */
async function dropConnections(origin) {
  try { await fetch(`${origin}/__drop`, { headers: { connection: "close" } }); } catch {}
}

function stats(values) {
  const v = values.filter((x) => typeof x === "number" && Number.isFinite(x)).sort((x, y) => x - y);
  if (v.length === 0) return null;
  const q = (p) => v[Math.min(v.length - 1, Math.max(0, Math.ceil((p / 100) * v.length) - 1))];
  return { n: v.length, p50: q(50), p95: q(95), max: v[v.length - 1], min: v[0], mean: v.reduce((s, x) => s + x, 0) / v.length };
}

/** Frame intervals from rAF timestamps inside [from, to] (page clock). */
function frameStats(frames, from, to, refreshMs) {
  const inside = frames.filter((t) => t >= from && t <= to);
  const gaps = [];
  for (let i = 1; i < inside.length; i += 1) gaps.push(inside[i] - inside[i - 1]);
  const s = stats(gaps);
  const over = (ms) => (gaps.length === 0 ? null : (100 * gaps.filter((g) => g > ms).length) / gaps.length);
  const dropped = gaps.reduce((sum, g) => sum + Math.max(0, Math.round(g / refreshMs) - 1), 0);
  return {
    frames: inside.length, fps: inside.length > 1 ? (1000 * (inside.length - 1)) / (inside[inside.length - 1] - inside[0]) : null,
    p50: s?.p50 ?? null, p95: s?.p95 ?? null, max: s?.max ?? null, over16: over(16.7), over50: over(50), dropped,
    firstGap: inside.length > 0 ? inside[0] - from : null,
  };
}

/* ---------------------------------------------------------------- scenarios ---------------------------------------------------------------- */

async function scenarioNav(a, ctx, push) {
  const { tab, origin, alt, plan } = ctx;
  for (const page of plan.pages) {
    const url = `${origin}/${page}${plan.query ? `?${plan.query}` : ""}`;
    // Cold: a cross-site page first (a new renderer for the measured page), then empty caches and no open connections.
    await load(a, tab, `${alt}/light?prep=cold`);
    await a.clearCache(tab);
    await dropConnections(origin);
    await sleep(plan.coldPauseMs ?? 400);
    for (const variant of ["cold", "warm"]) {
      if (variant === "warm") {
        await load(a, tab, `${alt}/light?prep=warm`);
        await sleep(plan.coldPauseMs ?? 400);
      }
      a.lag?.start();
      const shellBefore = await a.shellStats?.();
      const t0 = await load(a, tab, url);
      await sleep(plan.settleMs ?? 600);
      const lag = a.lag?.stop();
      const shellAfter = await a.shellStats?.();
      const metrics = await a.evalIn(tab, NAV_METRICS);
      const clock = await clockOffset(a, tab);
      const events = a.mainNavEvents ? await a.mainNavEvents(tab, t0) : null;
      push({
        scenario: `nav-${variant}`, key: page,
        metrics: { ...navSample(t0, metrics, clock, events), ...(lag ? lagMetrics(lag) : {}), ...shellDelta(shellBefore, shellAfter) },
        info: { ...pick(metrics), clockRtt: clock.rtt, clockOffset: clock.offset },
      });
    }
  }
}

function lagMetrics(lag) {
  return { mainLag_p50: lag.p50, mainLag_p99: lag.p99, mainLag_max: lag.max };
}

function shellDelta(before, after) {
  if (!before || !after) return {};
  return { shellLongTasks: after.count - before.count, shellLongTaskMs: after.total - before.total };
}

async function scenarioBack(a, ctx, push) {
  const { tab, origin, plan } = ctx;
  const feed = `${origin}/feed${plan.query ? `?${plan.query}` : ""}`;
  await load(a, tab, `${ctx.alt}/light?prep=back`);
  await load(a, tab, feed); // warm: the nav scenario (or an earlier run) filled the cache
  await sleep(400);
  // Through to the watch page by a click on a card: real input (a user activation — without one, Chromium marks the
  // entry skippable and history back would pass over it).
  const at = await a.evalIn(tab, `(async () => { const link = document.querySelector("bench-card").shadowRoot.querySelector("a");
    link.scrollIntoView({ block: "center" }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const box = link.getBoundingClientRect(); return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + Math.min(box.height / 2, 60)) }; })()`);
  await sleep(300);
  const feedClock = await clockOffset(a, tab);
  const t0 = a.now();
  await a.click(tab, at.x, at.y);
  const watchUrl = await waitFor(a, tab, `(() => location.pathname === "/watch" && document.documentElement.dataset.ready === "1" && document.readyState === "complete" && location.href)()`, { what: "watch after click" });
  await sleep(plan.settleMs ?? 600);
  {
    const metrics = await a.evalIn(tab, NAV_METRICS);
    const clock = await clockOffset(a, tab);
    push({ scenario: "back", key: "click", metrics: navSample(t0, metrics, clock, null), info: { ...pick(metrics), clockRtt: clock.rtt } });
  }
  const watchClock = await clockOffset(a, tab);
  for (const [step, pathname, clockBefore] of [["back", "/feed", feedClock], ["forward", "/watch", watchClock]]) {
    a.lag?.start();
    const t1 = step === "back" ? await a.back(tab) : await a.forward(tab);
    // Either the same document comes back (back/forward cache: a persisted pageshow) or a new one loads.
    const shown = await waitFor(
      a, tab,
      `(() => { if (location.pathname !== ${JSON.stringify(pathname)} || document.readyState !== "complete" || document.documentElement.dataset.ready !== "1") return null;
        const B = window.__bench; if (!B || B.shows.length === 0) return null;
        const e = B.shows[B.shows.length - 1];
        // (A restored document can be read between its commit and its pageshow: only a show after the command counts.)
        if (performance.timeOrigin + e.t < ${t1 + clockBefore.offset - 5}) return null;
        const frame = B.frames.find((f) => f >= e.t - 0.5);
        return frame === undefined ? null : { persisted: e.persisted, t: e.t, frame, timeOrigin: performance.timeOrigin, shows: B.shows.length }; })()`,
      { what: `${step} shown` },
    ).catch(async (error) => {
      const state = await a.evalIn(tab, `JSON.stringify({ href: location.href, rs: document.readyState, ready: document.documentElement.dataset.ready, shows: window.__bench && window.__bench.shows })`).catch((e) => e.message);
      throw new Error(`${error.message}; page: ${state}`);
    });
    await sleep(plan.settleMs ?? 600);
    const lag = a.lag?.stop();
    const metrics = await a.evalIn(tab, NAV_METRICS);
    const clock = await clockOffset(a, tab);
    const toDriver = (pageT) => shown.timeOrigin + pageT - clock.offset - t1;
    const sample = { showFromCmd: toDriver(shown.t), frameFromCmd: toDriver(shown.frame), restored: shown.persisted ? 1 : 0 };
    if (!shown.persisted) Object.assign(sample, navSample(t1, metrics, clock, null));
    push({
      scenario: "back", key: step,
      metrics: { ...sample, ...(lag ? lagMetrics(lag) : {}) },
      info: { ...pick(metrics), persisted: shown.persisted, notRestoredReasons: shown.persisted ? null : metrics.notRestoredReasons, clockRtt: clock.rtt, offsetDrift: clock.offset - clockBefore.offset },
    });
  }
  void watchUrl;
}

async function scenarioResize(a, ctx, push) {
  const { tab, origin, plan } = ctx;
  const feed = `${origin}/feed${plan.query ? `?${plan.query}` : ""}`;
  await load(a, tab, `${ctx.alt}/light?prep=resize`);
  await load(a, tab, feed);
  await sleep(600);
  const base = await a.windowSize();
  const steps = plan.resizeSteps ?? 30;
  const span = plan.resizeSpan ?? 360;
  const sweeps = [
    ["shrink", Array.from({ length: steps }, (_, i) => base.width - Math.round((span * (i + 1)) / steps))],
    ["grow", Array.from({ length: steps }, (_, i) => base.width - span + Math.round((span * (i + 1)) / steps))],
  ];
  for (const [name, widths] of sweeps) {
    await measureLayoutChange(a, ctx, push, `resize`, name, async () => {
      const t0 = a.now();
      let tLast = t0;
      for (const [i, width] of widths.entries()) {
        if (i > 0) await sleep(plan.resizeEveryMs ?? 16);
        tLast = a.now();
        await a.resize(width, base.height);
      }
      return { t0, tLast, commands: widths.length };
    });
  }
  void feed;
}

/** Pistachio only: the sidebar's mode, whole → rail → whole (the desk beside it narrows and widens the page). */
async function scenarioSidebar(a, ctx, push) {
  if (!a.sidebar) return;
  const { tab, origin, plan } = ctx;
  const feed = `${origin}/feed${plan.query ? `?${plan.query}` : ""}`;
  await load(a, tab, `${ctx.alt}/light?prep=sidebar`);
  await load(a, tab, feed);
  await sleep(600);
  {
    for (const mode of ["rail", "whole"]) {
      await measureLayoutChange(a, ctx, push, "sidebar", mode, async () => {
        const t0 = a.now();
        await a.sidebar(mode);
        return { t0, tLast: t0, commands: 1 };
      });
    }
  }
  void feed;
}

const RESIZE_RECORDER = `(() => { const B = window.__bench; B.sizes = [{ t: performance.now(), w: innerWidth, h: innerHeight }];
  if (!B.sizeHook) { B.sizeHook = true; addEventListener("resize", () => B.sizes && B.sizes.push({ t: performance.now(), w: innerWidth, h: innerHeight })); }
  return { lt: B.longTasks, w: innerWidth, timeOrigin: performance.timeOrigin }; })()`;

async function measureLayoutChange(a, ctx, push, scenario, key, act) {
  const { tab, plan } = ctx;
  const clock = await clockOffset(a, tab);
  const before = await a.evalIn(tab, RESIZE_RECORDER);
  const shellBefore = await a.shellStats?.();
  a.lag?.start();
  const { t0, tLast, commands } = await act();
  // Settled: no size change for 800 ms (or 8 s at most).
  const quietMs = 800;
  const end = a.now() + 8000;
  let sizes = [];
  while (a.now() < end) {
    await sleep(100);
    sizes = await a.evalIn(tab, "window.__bench.sizes");
    const lastChange = before.timeOrigin + sizes[sizes.length - 1].t - clock.offset;
    if (a.now() - lastChange > quietMs) break;
  }
  const lag = a.lag?.stop();
  const shellAfter = await a.shellStats?.();
  const after = await a.evalIn(tab, `({ frames: window.__bench.frames.slice(), lt: window.__bench.longTasks, timeOrigin: performance.timeOrigin, w: innerWidth, h: innerHeight })`);
  const toDriver = (pageT) => after.timeOrigin + pageT - clock.offset;
  const toPage = (driverT) => driverT + clock.offset - after.timeOrigin;
  const changes = sizes.slice(1);
  const lastT = changes.length > 0 ? toDriver(changes[changes.length - 1].t) : null;
  const widths = new Set(changes.map((s) => s.w));
  const fs = frameStats(after.frames, toPage(t0), toPage(Math.max(lastT ?? tLast, tLast) + 100), ctx.refreshMs);
  const views = a.viewEvents ? await a.viewEvents(tab, t0) : null;
  push({
    scenario, key,
    metrics: {
      settleFromLastCmd: lastT === null ? null : lastT - tLast,
      settleFromFirstCmd: lastT === null ? null : lastT - t0,
      firstChangeFromCmd: changes.length > 0 ? toDriver(changes[0].t) - t0 : null,
      distinctWidths: widths.size, commands, sizeEvents: changes.length,
      frames: fs.frames, frame_p50: fs.p50, frame_p95: fs.p95, frame_max: fs.max, framesOver50: fs.over50, dropped: fs.dropped,
      longTasks: after.lt - before.lt,
      ...(views ? { viewBoundsChanges: views.filter((e) => e.kind === "bounds").length, viewHidden: views.filter((e) => e.kind === "visible" && !e.visible).length } : {}),
      ...(lag ? lagMetrics(lag) : {}), ...shellDelta(shellBefore, shellAfter),
    },
    info: { widthBefore: before.w, widthAfter: after.w, heightAfter: after.h, clockRtt: clock.rtt },
  });
  await sleep(300);
}

async function scenarioScroll(a, ctx, push) {
  const { tab, origin, plan } = ctx;
  const feed = `${origin}/feed${plan.query ? `?${plan.query}` : ""}`;
  await load(a, tab, `${ctx.alt}/light?prep=scroll`);
  await load(a, tab, feed);
  await sleep(800);
  const clock = await clockOffset(a, tab);
  const before = await a.evalIn(tab, `({ lt: window.__bench.longTasks, y: scrollY, cards: window.__bench.cards, w: innerWidth, h: innerHeight, timeOrigin: performance.timeOrigin })`);
  const shellBefore = await a.shellStats?.();
  a.lag?.start();
  const t0 = a.now();
  const duration = plan.scrollMs ?? 5000;
  let sent = 0;
  while (a.now() - t0 < duration) {
    await a.wheel(tab, Math.round(before.w / 2), Math.round(before.h / 2), plan.scrollDelta ?? 100);
    sent += 1;
    const next = t0 + sent * (plan.scrollEveryMs ?? 16);
    const wait = next - a.now();
    if (wait > 0) await sleep(wait);
  }
  const t1 = a.now();
  await sleep(300);
  const lag = a.lag?.stop();
  const shellAfter = await a.shellStats?.();
  const after = await a.evalIn(tab, `({ frames: window.__bench.frames.slice(), lt: window.__bench.longTasks, y: scrollY, cards: window.__bench.cards })`);
  const toPage = (driverT) => driverT + clock.offset - before.timeOrigin;
  const fs = frameStats(after.frames, toPage(t0), toPage(t1), ctx.refreshMs);
  push({
    scenario: "scroll", key: "feed",
    metrics: {
      fps: fs.fps, frame_p50: fs.p50, frame_p95: fs.p95, frame_max: fs.max, pctOver16_7: fs.over16, pctOver50: fs.over50,
      dropped: fs.dropped, longTasks: after.lt - before.lt, scrolledPx: after.y - before.y, cardsAdded: after.cards - before.cards,
      ...(lag ? lagMetrics(lag) : {}), ...shellDelta(shellBefore, shellAfter),
    },
    info: { wheelEvents: sent, clockRtt: clock.rtt },
  });
}

async function scenarioSwitch(a, ctx, push) {
  const { origin, plan } = ctx;
  const tabs = [{ tab: ctx.tab, url: null }];
  const pageFor = (i) => `${origin}/${i % 2 === 0 ? "feed" : "watch"}?tab=${i}${plan.switchQuery ? `&${plan.switchQuery}` : ""}`;
  // The first tab shows a heavy page too.
  tabs[0].url = pageFor(0);
  await load(a, ctx.tab, tabs[0].url);
  for (const count of plan.switchTabs ?? [2, 6]) {
    while (tabs.length < count) {
      const url = pageFor(tabs.length);
      const tab = await a.newTab(url);
      await waitFor(a, tab, READY(url), { timeout: 45_000, what: `tab ready ${url}` });
      tabs.push({ tab, url });
      await sleep(300);
    }
    await sleep(800);
    // Round robin from the tab in front: each switch goes to the tab hidden longest.
    let current = tabs.length - 1;
    const switches = plan.switchCount ?? 6;
    for (let s = 0; s < switches; s += 1) {
      const target = (current + 1) % tabs.length;
      const { tab } = tabs[target];
      const clock = await clockOffset(a, tab).catch(() => null);
      const state = await a.evalIn(tab, `({ vis: document.visibilityState, timeOrigin: performance.timeOrigin, now: performance.now() })`);
      a.lag?.start();
      const shellBefore = await a.shellStats?.();
      const t0 = await a.select(tab);
      const pageT0 = clock ? t0 + clock.offset - state.timeOrigin : state.now;
      let shown = null;
      try {
        // (A page the browser discarded while hidden comes back as a new document: its first frame once it is ready.)
        shown = await waitFor(a, tab, `(() => { if (document.visibilityState !== "visible") return null;
          const B = window.__bench; if (!B) return null;
          if (performance.timeOrigin !== ${state.timeOrigin}) {
            if (document.documentElement.dataset.ready !== "1") return null;
            return { reloaded: true, visibleAt: null, frame: B.frames[0], timeOrigin: performance.timeOrigin };
          }
          const v = B.vis.filter((e) => e.state === "visible" && e.t >= ${pageT0 - 1});
          const at = v.length > 0 ? v[v.length - 1].t : ${pageT0};
          const frame = B.frames.find((f) => f >= at - 0.5);
          return frame === undefined ? null : { visibleAt: v.length > 0 ? at : null, frame, timeOrigin: performance.timeOrigin }; })()`, { timeout: 15000, every: 20, what: "switched tab frame" });
      } catch (error) {
        shown = null;
      }
      await sleep(plan.switchSettleMs ?? 900);
      const lag = a.lag?.stop();
      const shellAfter = await a.shellStats?.();
      const views = a.viewEvents ? await a.viewEvents(tab, t0) : null;
      const shownView = views?.find((e) => e.kind === "visible" && e.visible);
      const toDriver = (pageT) => (clock ? (shown?.timeOrigin ?? state.timeOrigin) + pageT - clock.offset - t0 : null);
      push({
        scenario: `switch${count}`, key: tabs[target].url.includes("/feed") ? "to-feed" : "to-watch",
        metrics: {
          visibleFromCmd: shown?.visibleAt == null ? null : toDriver(shown.visibleAt),
          frameFromCmd: shown == null ? null : toDriver(shown.frame),
          ...(shownView ? { mainShowFromCmd: shownView.t - t0 } : {}),
          ...(lag ? lagMetrics(lag) : {}), ...shellDelta(shellBefore, shellAfter),
        },
        info: { hiddenBefore: state.vis === "hidden", timedOut: shown === null, reloaded: Boolean(shown?.reloaded), clockRtt: clock?.rtt ?? null, viewEvents: views?.length ?? null },
      });
      current = target;
    }
  }
}

/**
 * Real public sites, signed out (noisy: the network, the sites' own A/B tests and ads). Each URL is visited twice in a
 * fresh profile: `real-cold` (first visit of the launch) and `real-warm` (the next). Done when the load event has run and
 * 2 s have passed; FCP/LCP/DCL/load from the command.
 */
async function scenarioReal(a, ctx, push) {
  const { tab, plan } = ctx;
  for (const url of plan.realUrls ?? []) {
    for (const variant of ["cold", "warm"]) {
      await load(a, tab, `${ctx.alt}/light?prep=real`);
      const prepOrigin = await a.evalIn(tab, "performance.timeOrigin");
      await sleep(400);
      a.lag?.start();
      const t0 = await a.navigate(tab, url);
      try {
        await waitFor(a, tab, `performance.timeOrigin > ${prepOrigin} && document.readyState === "complete"`, { timeout: 30_000, every: 100, what: `load ${url}` });
      } catch (error) {
        a.lag?.stop();
        push({ scenario: `real-${variant}`, key: new URL(url).hostname + new URL(url).pathname.slice(0, 20), metrics: {}, info: { timedOut: true, error: String(error.message) } });
        continue;
      }
      await sleep(2000);
      const lag = a.lag?.stop();
      const metrics = await a.evalIn(tab, NAV_METRICS);
      const clock = await clockOffset(a, tab);
      push({
        scenario: `real-${variant}`, key: new URL(url).hostname + new URL(url).pathname.slice(0, 20),
        metrics: { ...navSample(t0, metrics, clock, a.mainNavEvents ? await a.mainNavEvents(tab, t0) : null), ...(lag ? lagMetrics(lag) : {}) },
        info: { ...pick(metrics), url: metrics.url, clockRtt: clock.rtt },
      });
    }
  }
}

export const SCENARIOS = { nav: scenarioNav, back: scenarioBack, resize: scenarioResize, sidebar: scenarioSidebar, scroll: scenarioScroll, real: scenarioReal, switch: scenarioSwitch };
export const SCENARIO_ORDER = ["nav", "back", "resize", "sidebar", "scroll", "real", "switch"];

/** Run the plan's scenarios (switch last: it opens tabs the others do not want) and return the samples. */
export async function runScenarios(a, plan, log = () => {}, partial = { samples: [], errors: [] }) {
  const { samples, errors } = partial;
  const tab = await a.firstTab();
  const ctx = { tab, origin: plan.origin, alt: plan.alt, plan, refreshMs: plan.refreshMs ?? 1000 / 60 };
  const push = (sample) => samples.push({ run: plan.run, ...sample });
  for (const name of SCENARIO_ORDER) {
    if (!plan.scenarios.includes(name)) continue;
    const started = a.now();
    log(`scenario ${name}`);
    try {
      await SCENARIOS[name](a, ctx, push);
    } catch (error) {
      errors.push({ scenario: name, error: String(error?.stack ?? error) });
      log(`scenario ${name} failed: ${error?.message ?? error}`);
    }
    log(`scenario ${name} took ${Math.round(a.now() - started)} ms`);
  }
  return { samples, errors };
}

export { stats, frameStats, waitFor, clockOffset, load, NAV_METRICS, READY, sleep };
