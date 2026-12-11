/**
 * Google Chrome as a benchmark target: launched with a throwaway profile and driven over a raw CDP pipe
 * (--remote-debugging-pipe), with no domain enabled on any page — no Network/Page/Runtime.enable, no focus emulation,
 * no init scripts. Navigation, history, tab activation and window resizing are the browser's own commands
 * (Page.navigate, Page.navigateToHistoryEntry, Target.activateTarget, Browser.setWindowBounds); wheel input is
 * Input.dispatchMouseEvent. The page is read with Runtime.evaluate only.
 */
import { spawn } from "node:child_process";

export const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

class Cdp {
  #write;
  #next = 1;
  #pending = new Map();
  #buffer = "";
  #closed = null;
  constructor(input, output) {
    this.#write = (text) => input.write(`${text}\0`);
    output.setEncoding("utf8");
    output.on("data", (chunk) => {
      this.#buffer += chunk;
      let end;
      while ((end = this.#buffer.indexOf("\0")) !== -1) {
        const text = this.#buffer.slice(0, end);
        this.#buffer = this.#buffer.slice(end + 1);
        let message;
        try { message = JSON.parse(text); } catch { continue; }
        if (message.id !== undefined) {
          const waiter = this.#pending.get(message.id);
          this.#pending.delete(message.id);
          if (waiter === undefined) continue;
          if (message.error) waiter.reject(new Error(`${waiter.method}: ${message.error.message}`));
          else waiter.resolve(message.result);
        }
      }
    });
  }
  /** The pipe closed or the browser went: every command still waiting fails, and so does any sent after. */
  fail(reason) {
    this.#closed = reason;
    for (const waiter of this.#pending.values()) waiter.reject(new Error(`${waiter.method}: ${reason}`));
    this.#pending.clear();
  }
  send(method, params = {}, sessionId) {
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      if (this.#closed !== null) return reject(new Error(`${method}: ${this.#closed}`));
      this.#pending.set(id, { resolve, reject, method });
      this.#write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function chromeAdapter({ binary = CHROME, userDataDir, hostRules, switches = [], plan }) {
  const now = () => performance.timeOrigin + performance.now();
  const args = [
    `--user-data-dir=${userDataDir}`, "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
    "--disable-search-engine-choice-screen", "--password-store=basic", "--use-mock-keychain",
    // No component downloads into a throwaway profile (on-device models are gigabytes; this Mac has little disk).
    "--disable-component-update",
    "--disable-features=OptimizationGuideModelDownloading,OptimizationHintsFetching,OptimizationTargetPrediction,OptimizationGuideOnDeviceModel",
    `--host-resolver-rules=${hostRules}`, "--window-position=0,0", `--window-size=${plan.size?.width ?? 1280},${plan.size?.height ?? 900}`,
    ...switches, "about:blank",
  ];
  const child = spawn(binary, args, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  let stderr = "";
  child.stdio[2].on("data", (d) => { if (stderr.length < 20000) stderr += d; });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const cdp = new Cdp(child.stdio[3], child.stdio[4]);
  child.once("exit", () => cdp.fail("Chrome exited"));
  child.stdio[4].once("close", () => cdp.fail("Chrome's pipe closed"));
  const version = await cdp.send("Browser.getVersion");
  let targets = [];
  for (let i = 0; i < 100; i += 1) {
    targets = (await cdp.send("Target.getTargets")).targetInfos.filter((t) => t.type === "page");
    if (targets.length > 0) break;
    await sleep(50);
  }
  const attach = async (targetId) => {
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    return { targetId, sessionId };
  };
  const first = await attach(targets[0].targetId);
  const { windowId } = await cdp.send("Browser.getWindowForTarget", { targetId: first.targetId });

  const evalIn = async (tab, expression) => {
    const result = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, tab.sessionId);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const getBounds = async () => (await cdp.send("Browser.getWindowBounds", { windowId })).bounds;
  const setSize = (width, height) => cdp.send("Browser.setWindowBounds", { windowId, bounds: { width, height } });

  const adapter = {
    kind: "chrome",
    now,
    lag: null,
    evalIn,
    async firstTab() {
      const url = `${plan.alt}/light?first=1`;
      void cdp.send("Page.navigate", { url }, first.sessionId).catch(() => undefined);
      for (let i = 0; i < 400; i += 1) {
        if (await evalIn(first, `location.href === ${JSON.stringify(url)} && document.documentElement.dataset.ready === "1"`).catch(() => false)) break;
        await sleep(50);
      }
      for (let pass = 0; pass < 3; pass += 1) {
        const { width, height } = await evalIn(first, `({ width: innerWidth, height: innerHeight })`);
        const dw = plan.viewport.width - width;
        const dh = plan.viewport.height - height;
        if (dw === 0 && dh === 0) break;
        const bounds = await getBounds();
        await setSize(bounds.width + dw, bounds.height + dh);
        await sleep(700);
      }
      return first;
    },
    async newTab(url) {
      const { targetId } = await cdp.send("Target.createTarget", { url });
      return attach(targetId);
    },
    async navigate(tab, url) {
      const t0 = now();
      void cdp.send("Page.navigate", { url }, tab.sessionId).catch(() => undefined);
      return t0;
    },
    async back(tab) {
      const history = await cdp.send("Page.getNavigationHistory", {}, tab.sessionId);
      const entry = history.entries[history.currentIndex - 1];
      const t0 = now();
      void cdp.send("Page.navigateToHistoryEntry", { entryId: entry.id }, tab.sessionId).catch(() => undefined);
      return t0;
    },
    async forward(tab) {
      const history = await cdp.send("Page.getNavigationHistory", {}, tab.sessionId);
      const entry = history.entries[history.currentIndex + 1];
      const t0 = now();
      void cdp.send("Page.navigateToHistoryEntry", { entryId: entry.id }, tab.sessionId).catch(() => undefined);
      return t0;
    },
    async select(tab) {
      const t0 = now();
      void cdp.send("Target.activateTarget", { targetId: tab.targetId }).catch(() => undefined);
      return t0;
    },
    async clearCache(tab) {
      // (Network.clearBrowserCache is the browser's "cached images and files": the HTTP cache and the code caches.)
      await cdp.send("Network.clearBrowserCache", {}, tab.sessionId);
    },
    async resize(width, height) {
      await setSize(width, height);
    },
    async windowSize() {
      const { width, height } = await getBounds();
      return { width, height };
    },
    async click(tab, x, y) {
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, tab.sessionId);
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 }, tab.sessionId);
      void cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 }, tab.sessionId).catch(() => undefined);
    },
    async wheel(tab, x, y, deltaY) {
      void cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY }, tab.sessionId).catch(() => undefined);
    },
    async info() {
      return { chrome: version.product, userAgent: version.userAgent, window: await getBounds(), argv: args.filter((a) => a.startsWith("--") && !a.startsWith("--user-data-dir")) };
    },
    async close() {
      // (Armed before the asking: a Chrome that never answers Browser.close is killed all the same.)
      const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
      void cdp.send("Browser.close").catch(() => undefined);
      await exited;
      clearTimeout(timer);
    },
    kill() {
      child.kill("SIGKILL");
    },
    stderr: () => stderr,
    pid: child.pid,
  };
  return adapter;
}
