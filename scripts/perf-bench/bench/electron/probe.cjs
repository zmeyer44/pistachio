/**
 * The benchmark's driver inside an Electron main process — no CDP, no Playwright, nothing attached to any page.
 *
 * Loaded with NODE_OPTIONS="--require <this file>" into Pistachio's main (BENCH_TARGET=pistachio) or into the bare
 * Electron app next to it (bare/, BENCH_TARGET=electron). It reads the plan from BENCH_PLAN, runs lib/scenarios.mjs
 * through an adapter over Electron's own APIs (Pistachio's tabs are driven through its shell's `window.pistachio`
 * API — the address bar's, the tab list's and the back button's own path), writes the samples to BENCH_OUT and exits.
 *
 * Child processes inherit NODE_OPTIONS: only Electron's browser process on its main thread runs anything here.
 */
"use strict";

const isMain = process.type === "browser" && process.versions.electron !== undefined && require("node:worker_threads").isMainThread;
if (isMain && process.env.BENCH_PLAN) setImmediate(start);

function start() {
  const { app, BrowserWindow, WebContentsView, View, webContents, screen } = require("electron");
  const { monitorEventLoopDelay } = require("node:perf_hooks");
  const { writeFileSync, readFileSync } = require("node:fs");
  const { pathToFileURL } = require("node:url");
  const path = require("node:path");
  const plan = JSON.parse(readFileSync(process.env.BENCH_PLAN, "utf8"));
  const target = process.env.BENCH_TARGET;
  const out = process.env.BENCH_OUT;
  const now = () => performance.timeOrigin + performance.now();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const logs = [];
  const log = (line) => {
    logs.push(`${Math.round(now() - launchedAt)} ${line}`);
    if (process.env.BENCH_VERBOSE === "1") process.stderr.write(`[probe] ${line}\n`);
  };
  const launchedAt = Number(process.env.BENCH_LAUNCHED_AT ?? now());
  const marks = { probeLoaded: now() - launchedAt };

  // Every show/hide and every resize of a page's native view, by its contents' id, in the driver's clock.
  const viewLog = [];
  for (const proto of [View.prototype, WebContentsView.prototype]) {
    for (const [name, kind] of [["setVisible", "visible"], ["setBounds", "bounds"]]) {
      const own = Object.getOwnPropertyDescriptor(proto, name);
      if (own === undefined || typeof own.value !== "function") continue;
      const original = own.value;
      proto[name] = function (value) {
        try {
          const id = this.webContents?.id;
          if (id !== undefined && viewLog.length < 20000) viewLog.push(kind === "visible" ? { t: now(), id, kind, visible: Boolean(value) } : { t: now(), id, kind, w: value?.width, h: value?.height });
        } catch {}
        return original.call(this, value);
      };
    }
  }

  // Main-side navigation events of every page, by contents' id.
  const navLog = [];
  app.on("web-contents-created", (_event, contents) => {
    const id = contents.id;
    const note = (kind, extra) => { if (navLog.length < 20000) navLog.push({ t: now(), id, kind, ...extra }); };
    contents.on("did-start-navigation", (details) => { if (details.isMainFrame && !details.isSameDocument) note("start"); });
    contents.on("did-navigate", () => { let pid = null; try { pid = contents.getOSProcessId(); } catch {} note("commit", { pid }); });
    contents.on("dom-ready", () => note("domReady"));
    contents.on("did-finish-load", () => note("finishLoad"));
  });

  let lagHistogram = null;
  const lag = {
    start() {
      lagHistogram?.disable();
      lagHistogram = monitorEventLoopDelay({ resolution: 10 });
      lagHistogram.enable();
    },
    stop() {
      if (lagHistogram === null) return null;
      lagHistogram.disable();
      // A sample is the whole interval between timer runs: the 10 ms asked for plus the delay. Report the delay.
      const ms = (ns) => Math.max(0, ns / 1e6 - 10);
      const result = { p50: ms(lagHistogram.percentile(50)), p99: ms(lagHistogram.percentile(99)), max: ms(lagHistogram.max), samples: lagHistogram.count };
      lagHistogram = null;
      return result;
    },
  };

  const finish = (result) => {
    try {
      const metrics = app.getAppMetrics();
      result.processes = { count: metrics.length, workingSetMB: Math.round(metrics.reduce((sum, m) => sum + (m.memory?.workingSetSize ?? 0), 0) / 1024) };
    } catch {}
    result.logs = logs;
    result.marks = marks;
    writeFileSync(out, JSON.stringify(result));
    app.exit(0);
  };

  // What has been measured so far: a watchdog's exit still hands it back.
  const partial = { samples: [], errors: [] };
  const fail = (error) => {
    log(`fatal: ${error?.stack ?? error}`);
    finish({ target, fatal: String(error?.stack ?? error), ...partial });
  };

  const watchdog = setTimeout(() => fail(new Error(`probe watchdog: ${plan.watchdogMs ?? 220000} ms`)), plan.watchdogMs ?? 220000);
  watchdog.unref?.();

  (async () => {
    await app.whenReady();
    marks.appReady = now() - launchedAt;
    const adapter = target === "pistachio" ? await pistachioAdapter() : await bareAdapter();
    marks.adapterReady = now() - launchedAt;
    const { runScenarios } = await import(pathToFileURL(path.join(__dirname, "../lib/scenarios.mjs")).href);
    const info = await adapter.info();
    const { samples, errors } = await runScenarios(adapter, plan, log, partial);
    info.after = await adapter.info().catch(() => null);
    clearTimeout(watchdog);
    finish({ target, info, samples, errors });
  })().catch(fail);

  /* ------------------------------------------------------------------ shared ------------------------------------------------------------------ */

  function windowAwayFromCursor(window) {
    try {
      const cursor = screen.getCursorScreenPoint();
      const area = screen.getDisplayNearestPoint(cursor).workArea;
      const primary = screen.getPrimaryDisplay().workArea;
      const bounds = window.getBounds();
      // The left or right end of the primary display, whichever is farther from the cursor.
      const leftX = primary.x;
      const rightX = primary.x + primary.width - bounds.width;
      const x = Math.abs(cursor.x - (leftX + bounds.width / 2)) > Math.abs(cursor.x - (rightX + bounds.width / 2)) ? leftX : rightX;
      window.setPosition(Math.max(primary.x, x), primary.y);
      void area;
    } catch {}
  }

  function cursorInside(window) {
    try {
      const c = screen.getCursorScreenPoint();
      const b = window.getBounds();
      return c.x >= b.x && c.x < b.x + b.width && c.y >= b.y && c.y < b.y + b.height;
    } catch { return null; }
  }

  async function fitViewport(window, measure) {
    // Size the window so that the page's viewport is plan.viewport (CSS px): two passes, the second corrects rounding.
    for (let pass = 0; pass < 3; pass += 1) {
      const { width, height } = await measure();
      const dw = plan.viewport.width - width;
      const dh = plan.viewport.height - height;
      if (dw === 0 && dh === 0) return;
      const size = window.getSize();
      window.setSize(size[0] + dw, size[1] + dh);
      await sleep(700);
    }
  }

  function commonAdapter(window) {
    return {
      kind: target,
      now,
      lag,
      async evalIn(tab, expression) {
        return tab.wc.executeJavaScript(expression);
      },
      async clearCache(tab) {
        await tab.wc.session.clearCache();
        await tab.wc.session.clearCodeCaches({});
      },
      async resize(width, height) {
        window.setSize(width, height);
      },
      async windowSize() {
        const [width, height] = window.getSize();
        return { width, height };
      },
      async wheel(tab, x, y, deltaY) {
        tab.wc.sendInputEvent({ type: "mouseWheel", x, y, deltaX: 0, deltaY: -deltaY, canScroll: true, hasPreciseScrollingDeltas: true });
      },
      async click(tab, x, y) {
        tab.wc.sendInputEvent({ type: "mouseMove", x, y });
        tab.wc.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 });
        tab.wc.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 });
      },
      async back(tab) {
        const t0 = now();
        tab.wc.navigationHistory.goBack();
        return t0;
      },
      async forward(tab) {
        const t0 = now();
        tab.wc.navigationHistory.goForward();
        return t0;
      },
      viewEvents(tab, since) {
        return viewLog.filter((e) => e.id === tab.wc.id && e.t >= since).map((e) => ({ ...e }));
      },
      mainNavEvents(tab, since) {
        const out = {};
        let pid = null;
        for (const e of navLog) {
          if (e.id !== tab.wc.id || e.t < since || out[e.kind] !== undefined) continue;
          out[e.kind] = e.t;
          if (e.kind === "commit") pid = e.pid;
        }
        // The page's renderer process, when it was started for this navigation: its launch is part of the commit.
        try {
          const proc = pid === null ? undefined : app.getAppMetrics().find((m) => m.pid === pid);
          if (proc !== undefined && proc.creationTime >= since - 1) out.procCreated = proc.creationTime;
        } catch {}
        return out;
      },
      baseInfo() {
        const display = screen.getDisplayMatching(window.getBounds());
        return {
          electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node,
          window: window.getBounds(), content: window.getContentBounds(), scaleFactor: display.scaleFactor,
          refreshRate: display.displayFrequency, cursorInside: cursorInside(window), focused: window.isFocused(),
          argv: process.argv.slice(1).filter((a) => a.startsWith("--")),
        };
      },
    };
  }

  /* ----------------------------------------------------------------- Pistachio ----------------------------------------------------------------- */

  async function pistachioAdapter() {
    // The shell's window: the one whose page has the chrome up and the desk open (e2e/tests/windows.ts shellReady).
    const READY = `Boolean(window.pistachio && document.querySelector('[data-testid="chrome-layout-ground"]') && document.querySelector('.desk-stage[data-phase="open"]'))`;
    let window = null;
    for (let i = 0; i < 1200 && window === null; i += 1) {
      for (const candidate of BrowserWindow.getAllWindows()) {
        if (candidate.isDestroyed() || candidate.webContents.isDestroyed()) continue;
        if (await candidate.webContents.executeJavaScript(READY).catch(() => false)) { window = candidate; break; }
      }
      if (window === null) await sleep(50);
    }
    if (window === null) throw new Error("no Pistachio shell window came up");
    const shell = window.webContents;
    const shellEval = (expression) => shell.executeJavaScript(expression);
    marks.shellReady = now() - launchedAt;
    await shellEval(`(() => { const s = window.__benchShell = { count: 0, total: 0 };
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { s.count += 1; s.total += e.duration; } }).observe({ type: "longtask" }); } catch (e) {}
      return true; })()`);
    windowAwayFromCursor(window);
    if (plan.size) window.setSize(plan.size.width, plan.size.height);

    let shieldsInfo = null;
    if (plan.pistachio?.shields === "lists") {
      // The engine must be built from real lists before anything is measured.
      for (let i = 0; i < (plan.shieldsWaitMs ?? 30_000) / 100; i += 1) {
        const status = await shellEval(`window.pistachio.shields({ type: "status" })`).catch(() => null);
        if (status && status.engine.state === "ready" && status.engine.networkFilters > 1000) {
          shieldsInfo = { state: status.engine.state, networkFilters: status.engine.networkFilters, cosmeticFilters: status.engine.cosmeticFilters, lists: status.lists.filter((l) => l.enabled !== false && l.rules > 0).length };
          break;
        }
        await sleep(100);
      }
      if (shieldsInfo === null) throw new Error("Shields never had its lists loaded (seed missing?)");
      marks.shieldsReady = now() - launchedAt;
    }

    const snapshot = () => shellEval(`window.pistachio.getSnapshot()`);
    const contentsFor = async (url) => {
      for (let i = 0; i < 600; i += 1) {
        const found = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL() === url);
        if (found) return found;
        await sleep(25);
      }
      throw new Error(`no contents for ${url}`);
    };
    const tabIdFor = async (wc) => {
      for (let i = 0; i < 200; i += 1) {
        const snap = await snapshot();
        const url = wc.getURL();
        const tab = snap.tabs.find((t) => t.url === url);
        if (tab) return tab.id;
        await sleep(50);
      }
      throw new Error(`no tab id for ${wc.getURL()}`);
    };
    const navigateTo = async (tabId, url) => {
      const t0 = now();
      await shellEval(`void window.pistachio.navigate(${JSON.stringify(tabId)}, ${JSON.stringify(url)})`);
      return t0;
    };

    const base = commonAdapter(window);
    const adapter = {
      ...base,
      async firstTab() {
        const snap = await snapshot();
        const tabId = snap.activeTabId;
        if (!tabId) throw new Error("no active tab at launch");
        const url = `${plan.alt}/light?first=1`;
        await navigateTo(tabId, url);
        const wc = await contentsFor(url);
        const tab = { tabId, wc };
        for (let i = 0; i < 400; i += 1) {
          if (await wc.executeJavaScript(`document.documentElement.dataset.ready === "1"`).catch(() => false)) break;
          await sleep(50);
        }
        await fitViewport(window, () => wc.executeJavaScript(`({ width: innerWidth, height: innerHeight })`));
        return tab;
      },
      async newTab(url) {
        await shellEval(`void window.pistachio.createTab(${JSON.stringify(url)})`);
        const wc = await contentsFor(url);
        return { tabId: await tabIdFor(wc), wc };
      },
      async navigate(tab, url) {
        return navigateTo(tab.tabId, url);
      },
      async back(tab) {
        const t0 = now();
        await shellEval(`void window.pistachio.goBack(${JSON.stringify(tab.tabId)})`);
        return t0;
      },
      async forward(tab) {
        const t0 = now();
        await shellEval(`void window.pistachio.goForward(${JSON.stringify(tab.tabId)})`);
        return t0;
      },
      async select(tab) {
        const t0 = now();
        await shellEval(`void window.pistachio.selectTab(${JSON.stringify(tab.tabId)})`);
        return t0;
      },
      async sidebar(mode) {
        await shellEval(`window.pistachio.updateSettings({ layout: { sidebar: ${JSON.stringify(mode)} } })`);
      },
      async shellStats() {
        return shellEval(`({ ...window.__benchShell })`);
      },
      async shieldsBlocked() {
        const status = await shellEval(`window.pistachio.shields({ type: "status" })`).catch(() => null);
        return status?.stats?.blocked ?? null;
      },
      async info() {
        const snap = await snapshot().catch(() => null);
        return { ...base.baseInfo(), shields: shieldsInfo, shieldsBlocked: await adapter.shieldsBlocked(), tabs: snap?.tabs?.length ?? null, perf: process.env.PISTACHIO_PERF ?? null };
      },
    };
    return adapter;
  }

  /* --------------------------------------------------------------- bare Electron --------------------------------------------------------------- */

  async function bareAdapter() {
    // A minimal tabbed browser: a window (its own page a blank "shell") and one WebContentsView per tab, the one in front
    // filling the content area, the rest hidden — the same native structure Pistachio's tabs have, and nothing else.
    const window = new BrowserWindow({ x: 0, y: 0, width: plan.size?.width ?? 1280, height: plan.size?.height ?? 900, show: true, backgroundColor: "#ffffff" });
    await window.loadURL("data:text/html,<title>bench</title><body style='background:%23eee'>");
    windowAwayFromCursor(window);
    const tabs = [];
    let front = null;
    const fill = (tab) => {
      const { width, height } = window.getContentBounds();
      tab.view.setBounds({ x: 0, y: 0, width, height });
    };
    window.on("resize", () => { if (front) fill(front); });
    const show = (tab) => {
      for (const other of tabs) if (other !== tab) other.view.setVisible(false);
      fill(tab);
      tab.view.setVisible(true);
      front = tab;
    };
    const open = (url) => {
      const view = new WebContentsView();
      window.contentView.addChildView(view);
      const tab = { view, wc: view.webContents };
      tabs.push(tab);
      show(tab);
      void view.webContents.loadURL(url).catch(() => undefined);
      return tab;
    };
    const base = commonAdapter(window);
    const adapter = {
      ...base,
      async firstTab() {
        const url = `${plan.alt}/light?first=1`;
        const tab = open(url);
        for (let i = 0; i < 400; i += 1) {
          if (await tab.wc.executeJavaScript(`location.href === ${JSON.stringify(url)} && document.documentElement.dataset.ready === "1"`).catch(() => false)) break;
          await sleep(50);
        }
        await fitViewport(window, () => tab.wc.executeJavaScript(`({ width: innerWidth, height: innerHeight })`));
        return tab;
      },
      async newTab(url) {
        return open(url);
      },
      async navigate(tab, url) {
        const t0 = now();
        void tab.wc.loadURL(url).catch(() => undefined);
        return t0;
      },
      async select(tab) {
        const t0 = now();
        show(tab);
        return t0;
      },
      async info() {
        return { ...base.baseInfo(), tabs: tabs.length };
      },
    };
    return adapter;
  }
}
