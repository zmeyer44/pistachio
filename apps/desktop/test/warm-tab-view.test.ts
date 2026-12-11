import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ WebContentsView: class {} }));

const { dropWarmEntry, warmTabKey } = await import("../src/main/warm-tab-view");

/** A page's history as Electron keeps it, and the events a navigation sends. */
class FakeContents extends EventEmitter {
  entries: string[];
  active: number;
  constructor(entries: string[], active = entries.length - 1) {
    super();
    this.entries = entries;
    this.active = active;
  }
  isDestroyed(): boolean {
    return false;
  }
  navigationHistory = {
    length: (): number => this.entries.length,
    getActiveIndex: (): number => this.active,
    getEntryAtIndex: (index: number): { url: string } | undefined => (this.entries[index] === undefined ? undefined : { url: this.entries[index] }),
    removeEntryAtIndex: (index: number): boolean => {
      if (index === this.active) return false;
      this.entries.splice(index, 1);
      if (index < this.active) this.active -= 1;
      return true;
    },
  };
  /** A page committed: a new entry, shown. */
  commit(url: string): void {
    this.entries = [...this.entries.slice(0, this.active + 1), url];
    this.active = this.entries.length - 1;
    this.emit("did-navigate", {}, url);
  }
  failed(url: string, isMainFrame = true): void {
    this.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", url, isMainFrame);
  }
}

function warmContents(): FakeContents {
  const contents = new FakeContents(["about:blank"], 0);
  dropWarmEntry(contents as never);
  return contents;
}

describe("dropWarmEntry", () => {
  it("takes the blank entry out at the first commit, before the tab's own listeners read the history", () => {
    const contents = warmContents();
    const seen: string[][] = [];
    contents.on("did-navigate", () => seen.push([...contents.entries]));
    contents.commit("https://a.test/");
    expect(contents.entries).toEqual(["https://a.test/"]);
    expect(contents.active).toBe(0);
    expect(seen).toEqual([["https://a.test/"]]);
    expect(contents.listenerCount("did-navigate")).toBe(1);
    expect(contents.listenerCount("did-fail-load")).toBe(0);
  });

  it("takes it out when the first load fails into a committed error page", () => {
    const contents = warmContents();
    contents.entries = ["about:blank", "https://gone.test/"];
    contents.active = 1;
    contents.failed("https://gone.test/");
    expect(contents.entries).toEqual(["https://gone.test/"]);
    expect(contents.listenerCount("did-fail-load")).toBe(0);
  });

  it("waits past a first load that committed nothing (a failure with no error page, a 204, a download)", () => {
    const contents = warmContents();
    contents.failed("https://refused.test/");
    expect(contents.entries).toEqual(["about:blank"]);
    contents.failed("https://frame.test/", false);
    contents.commit("https://b.test/");
    expect(contents.entries).toEqual(["https://b.test/"]);
    expect(contents.listenerCount("did-navigate")).toBe(0);
  });

  it("leaves a history whose first entry is a page alone, and stops listening", () => {
    const contents = new FakeContents(["https://a.test/"], 0);
    dropWarmEntry(contents as never);
    contents.commit("about:blank");
    contents.commit("https://c.test/");
    expect(contents.entries).toEqual(["https://a.test/", "about:blank", "https://c.test/"]);
    expect(contents.listenerCount("did-navigate")).toBe(0);
  });
});

describe("warmTabKey", () => {
  it("is the same for the same preferences in any order, and differs when one differs", () => {
    expect(warmTabKey({ partition: "persist:a", sandbox: true, preload: "/p.js" })).toBe(warmTabKey({ preload: "/p.js", sandbox: true, partition: "persist:a" }));
    expect(warmTabKey({ partition: "persist:a", sandbox: true })).not.toBe(warmTabKey({ partition: "persist:b", sandbox: true }));
    expect(warmTabKey({ partition: "persist:a", additionalArguments: ["--x"] })).not.toBe(warmTabKey({ partition: "persist:a", additionalArguments: ["--y"] }));
  });
});
