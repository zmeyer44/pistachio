import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The chrome views' pages in one renderer (main/chrome-view.ts, perfFlag "overlay-shared-process"): the way a hosted
 * view's page is opened in its host's — bounded, and a renderer of its own when it cannot be — and the views brought
 * back when that renderer dies. Electron's views and contents are stand-ins here: what is tested is the order of things,
 * which the real app's spec (e2e/tests/chrome-view-recovery.spec.ts) cannot make go wrong on purpose.
 */

const fakes = vi.hoisted(() => {
  type Listener = (...args: unknown[]) => void;
  const state = {
    /** What `webContents.getFocusedWebContents()` answers. */
    focused: null as unknown,
    /** How the next contents made loads its page. */
    nextLoad: "ok" as "ok" | "fail",
    made: [] as FakeContents[],
  };
  class FakeContents {
    static next = 1;
    readonly id = FakeContents.next++;
    readonly listeners = new Map<string, Listener[]>();
    url = "";
    loading = false;
    crashed = false;
    destroyed = false;
    load: "ok" | "fail" | "hang" = state.nextLoad;
    openHandler: ((details: { url: string; frameName: string }) => { action: string; createWindow?: (options: unknown) => unknown }) | null = null;
    /** What the page does with `executeJavaScript` (a host's opens its guests' pages). */
    script: (code: string) => Promise<unknown> = async () => undefined;
    reloads = 0;
    readonly send = vi.fn();
    readonly focus = vi.fn();
    constructor() {
      state.made.push(this);
    }
    on(event: string, listener: Listener): this {
      this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
      return this;
    }
    off(event: string, listener: Listener): this {
      this.listeners.set(event, (this.listeners.get(event) ?? []).filter((candidate) => candidate !== listener));
      return this;
    }
    emit(event: string, ...args: unknown[]): void {
      for (const listener of this.listeners.get(event) ?? []) listener(...args);
    }
    getURL(): string {
      return this.url;
    }
    isLoading(): boolean {
      return this.loading;
    }
    isCrashed(): boolean {
      return this.crashed;
    }
    isDestroyed(): boolean {
      return this.destroyed;
    }
    isFocused(): boolean {
      return false;
    }
    setWindowOpenHandler(handler: FakeContents["openHandler"]): void {
      this.openHandler = handler;
    }
    executeJavaScript(code: string): Promise<unknown> {
      return this.script(code);
    }
    close(): void {
      this.destroyed = true;
      this.emit("destroyed");
    }
    /** At `url`, loaded. */
    arrive(url: string): void {
      this.url = url;
      this.loading = false;
      this.crashed = false;
      this.emit("did-finish-load");
      this.emit("did-stop-loading");
    }
    loadURL(url: string): Promise<void> {
      this.loading = true;
      if (this.load === "hang") return new Promise(() => undefined);
      return Promise.resolve().then(() => {
        if (this.load === "fail") {
          this.loading = false;
          this.emit("did-stop-loading");
          throw new Error("ERR_FAILED");
        }
        this.arrive(url);
      });
    }
    loadFile(path: string, options?: { hash?: string }): Promise<void> {
      return this.loadURL(`${pathToFileURL(path).href}${options?.hash === undefined ? "" : `#${options.hash}`}`);
    }
    reload(): void {
      this.reloads += 1;
      this.loading = true;
      queueMicrotask(() => this.arrive(this.url));
    }
    /** Its renderer killed. */
    die(reason = "crashed"): void {
      this.crashed = true;
      this.loading = false;
      this.emit("render-process-gone", {}, { reason, exitCode: 1 });
    }
  }
  class FakeView {
    readonly webContents: FakeContents;
    visible = true;
    constructor(options: { webContents?: FakeContents }) {
      this.webContents = options.webContents ?? new FakeContents();
    }
    setBackgroundColor(): void {}
    setVisible(visible: boolean): void {
      this.visible = visible;
    }
    getVisible(): boolean {
      return this.visible;
    }
    setBounds(): void {}
  }
  return { state, FakeContents, FakeView };
});

vi.mock("electron", () => ({
  BrowserWindow: class {},
  WebContentsView: fakes.FakeView,
  webContents: { getFocusedWebContents: () => fakes.state.focused },
}));

const { ChromeOverlayView } = await import("../src/main/chrome-view");
type FakeContents = InstanceType<typeof fakes.FakeContents>;
type FakeView = InstanceType<typeof fakes.FakeView>;

const FILE = "/app/out/renderer/index.html";
const pageUrl = (id: string): string => `${pathToFileURL("/app/out/renderer/chrome.html").href}#${id}`;

function fakeWindow() {
  const children: FakeView[] = [];
  const contentView = {
    get children() {
      return [...children];
    },
    addChildView: vi.fn((view: FakeView, index?: number) => {
      const at = children.indexOf(view);
      if (at >= 0) children.splice(at, 1);
      if (index === undefined) children.push(view);
      else children.splice(index, 0, view);
    }),
    removeChildView: vi.fn((view: FakeView) => {
      const at = children.indexOf(view);
      if (at >= 0) children.splice(at, 1);
    }),
  };
  return { isDestroyed: () => false, contentView, children };
}

/** A host's page as the drag layer's is: its `window.open` of a guest's page answered by main's handler, the page then loading. */
function opensGuests(host: FakeContents, arrives = true): void {
  host.script = async (code) => {
    const match = /window\.open\(("[^"]*"), ("[^"]*")\)/.exec(code);
    if (match === null || host.openHandler === null) return false;
    const url = JSON.parse(match[1]!) as string;
    const answer = host.openHandler({ url, frameName: JSON.parse(match[2]!) as string });
    if (answer.action !== "allow") return false;
    const child = new fakes.FakeContents();
    child.loading = true;
    answer.createWindow!({ webContents: child, webPreferences: {} });
    if (arrives) queueMicrotask(() => child.arrive(url));
    return true;
  };
}

/** A drag layer and two views whose pages it opens, as main makes them. */
function group() {
  const window = fakeWindow();
  const recovered = vi.fn();
  const adopted = vi.fn();
  const host = new ChromeOverlayView(window as never, { id: "drag", preload: "/preload.cjs", recovered });
  const hostContents = host.webContents as unknown as FakeContents;
  opensGuests(hostContents);
  const find = new ChromeOverlayView(window as never, { id: "find", preload: "/preload.cjs", host, adopted, recovered });
  const notch = new ChromeOverlayView(window as never, { id: "notch", preload: "/preload.cjs", host, adopted, recovered });
  return { window, host, hostContents, find, notch, recovered, adopted };
}

const contentsOf = (view: { webContents: unknown }): FakeContents => view.webContents as FakeContents;

describe("chrome views whose pages live in their host's renderer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fakes.state.focused = null;
    fakes.state.nextLoad = "ok";
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("opens a guest's page in its host's: the view's contents are the opened page's, its hooks run on them, and it is in the window", async () => {
    const { window, host, hostContents, find } = group();
    const hooked = vi.fn();
    find.withContents(hooked);
    await host.load(undefined, FILE);
    expect(hostContents.url).toBe(pageUrl("drag"));
    await find.load(undefined, FILE);
    const contents = contentsOf(find);
    expect(contents).not.toBe(hostContents);
    expect(contents.url).toBe(pageUrl("find"));
    expect(hooked).toHaveBeenCalledWith(contents);
    expect(window.children.some((view) => view.webContents === contents)).toBe(true);
  });

  it("a host that never answers: at the deadline the guest has a renderer of its own, loaded, hooked and in the window — and a late open is refused", async () => {
    const { window, host, hostContents, find, adopted } = group();
    hostContents.script = () => new Promise(() => undefined);
    const hooked = vi.fn();
    find.withContents(hooked);
    find.setSlot({ x: 0, y: 0, width: 300, height: 40 });
    find.setShown(true);
    await host.load(undefined, FILE);
    let settled = false;
    const loading = find.load(undefined, FILE).then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).toBe(false);
    expect(find.webContents).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await loading;
    const own = contentsOf(find);
    expect(own).not.toBeNull();
    expect(own.url).toBe(pageUrl("find"));
    expect(hooked).toHaveBeenCalledWith(own);
    expect(window.children.some((view) => view.webContents === own)).toBe(true);
    // (Shown already: put where it belongs among the views.)
    expect(adopted).toHaveBeenCalledTimes(1);
    expect(hostContents.openHandler!({ url: pageUrl("find"), frameName: "pistachio-chrome-find" }).action).toBe("deny");
  });

  it("a host whose page failed to load: its guests do not wait out the deadline, each loads in a renderer of its own", async () => {
    const { host, hostContents, find, notch } = group();
    hostContents.load = "fail";
    await host.load(undefined, FILE);
    await Promise.all([find.load(undefined, FILE), notch.load(undefined, FILE)]);
    for (const view of [find, notch]) {
      expect(contentsOf(view)).not.toBeNull();
      expect(contentsOf(view).url).toBe(pageUrl(view.id));
    }
  });

  it("opened in its host's but not loaded in time: that page is let go — closed, out of the window — and one of its own takes its place", async () => {
    const { window, host, hostContents, find } = group();
    opensGuests(hostContents, false);
    await host.load(undefined, FILE);
    const loading = find.load(undefined, FILE);
    await vi.advanceTimersByTimeAsync(0);
    const opened = contentsOf(find);
    expect(opened.loading).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    await loading;
    expect(opened.destroyed).toBe(true);
    expect(window.children.some((view) => view.webContents === opened)).toBe(false);
    expect(contentsOf(find)).not.toBe(opened);
    expect(contentsOf(find).url).toBe(pageUrl("find"));
  });

  it("a load that failed every way is not kept as done: the next load tries again", async () => {
    const { host, hostContents, find } = group();
    hostContents.load = "fail";
    await host.load(undefined, FILE);
    fakes.state.nextLoad = "fail";
    await find.load(undefined, FILE);
    expect(contentsOf(find).url).toBe("");
    fakes.state.nextLoad = "ok";
    await find.load(undefined, FILE);
    expect(contentsOf(find).url).toBe(pageUrl("find"));
  });
});

describe("chrome views whose renderer died", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fakes.state.focused = null;
    fakes.state.nextLoad = "ok";
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** The group loaded, and its one renderer killed: every view's contents hears it, in one turn. */
  async function loadedGroup() {
    const loaded = group();
    await loaded.host.load(undefined, FILE);
    await Promise.all([loaded.find.load(undefined, FILE), loaded.notch.load(undefined, FILE)]);
    const all = [loaded.host, loaded.find, loaded.notch].map(contentsOf);
    const die = (reason?: string): void => {
      for (const contents of all) contents.crashed = true;
      for (const contents of all) contents.die(reason);
    };
    return { ...loaded, all, die };
  }

  it("brings every page back — each out of the window meanwhile, put back after — and says so once, with the view that had the keyboard", async () => {
    const { window, host, find, notch, all, die, recovered } = await loadedGroup();
    contentsOf(find).emit("focus");
    const before = window.children.length;
    die();
    expect(all.every((contents) => contents.reloads === 0)).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(all.map((contents) => contents.reloads)).toEqual([1, 1, 1]);
    for (const contents of all) {
      expect(contents.crashed).toBe(false);
      expect(window.contentView.removeChildView).toHaveBeenCalledWith(expect.objectContaining({ webContents: contents }));
    }
    expect(window.children.length).toBe(before);
    expect(recovered).toHaveBeenCalledTimes(1);
    expect(recovered).toHaveBeenCalledWith([host, find, notch], find);
  });

  it("does not hand the keyboard back once something else has taken it", async () => {
    const { find, die, recovered } = await loadedGroup();
    contentsOf(find).emit("focus");
    fakes.state.focused = new fakes.FakeContents();
    die();
    await vi.advanceTimersByTimeAsync(0);
    expect(recovered).toHaveBeenCalledWith(expect.any(Array), null);
  });

  it("a view out of the window is not raised back into it before its page is back", async () => {
    const { window, find, all, die } = await loadedGroup();
    for (const contents of all) contents.reload = function (this: FakeContents) {
      this.reloads += 1;
      this.loading = true;
    };
    die();
    await vi.advanceTimersByTimeAsync(0);
    expect(window.children.some((view) => view.webContents === contentsOf(find))).toBe(false);
    find.raise();
    expect(window.children.some((view) => view.webContents === contentsOf(find))).toBe(false);
    // (Back once its page is, or the wait is over.)
    await vi.advanceTimersByTimeAsync(10_000);
    expect(window.children.some((view) => view.webContents === contentsOf(find))).toBe(true);
  });

  it("a renderer that keeps dying is let go: three times within the minute it comes back, the fourth it does not, and the log says so", async () => {
    const { all, die, recovered } = await loadedGroup();
    for (let time = 0; time < 3; time += 1) {
      die();
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(recovered).toHaveBeenCalledTimes(3);
    die();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(recovered).toHaveBeenCalledTimes(3);
    expect(all.every((contents) => contents.crashed && contents.reloads === 3)).toBe(true);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("not brought back again"));
  });
});

describe("a chrome view waiting on its page", () => {
  it("is off the screen though shown, in its place among the views, and on it once its page has something to show", () => {
    const window = fakeWindow();
    const notch = new ChromeOverlayView(window as never, { id: "notch", preload: "/preload.cjs" });
    const notice = new ChromeOverlayView(window as never, { id: "notice", preload: "/preload.cjs" });
    notch.setWaiting(true);
    notch.setSlot({ x: 0, y: 0, width: 40, height: 40 });
    notch.setShown(true);
    // Not there to see or to press — but standing, as far as its place among the views goes.
    expect(notch.onScreen).toBe(false);
    expect(notch.stands).toBe(true);
    notch.raise();
    // A view that comes up meanwhile lies over it…
    notice.setSlot({ x: 0, y: 0, width: 40, height: 40 });
    notice.setShown(true);
    notice.raise();
    // …and still does once the page has drawn: showing it does not raise it.
    notch.setWaiting(false);
    expect(notch.onScreen).toBe(true);
    expect(window.children.map((view) => view.webContents)).toEqual([notch.webContents, notice.webContents]);
    // Waiting again (its page loaded anew), off again; veiled or hidden, it does not stand.
    notch.setWaiting(true);
    expect(notch.onScreen).toBe(false);
    expect(notch.stands).toBe(true);
    notch.setVeiled(true);
    expect(notch.stands).toBe(false);
    notch.setVeiled(false);
    notch.setShown(false);
    expect(notch.stands).toBe(false);
  });
});
