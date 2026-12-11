import { describe, expect, it } from "vitest";
import { CROWDED_HIDDEN_MS, CROWDED_LIVE_TABS, diedOfMemory, MEMORY_SAVER_HIDDEN_MS, tabsToSleep, type RestingTab } from "../src/main/tab-rest";

const MIN = 60_000;
const now = 1_000 * MIN;
const tab = (tabId: string, hiddenMinutes: number, weightMB = 100): RestingTab => ({ tabId, hiddenSince: now - hiddenMinutes * MIN, weight: weightMB * 1048576 });

describe("tabsToSleep", () => {
  it("puts nothing to sleep at normal pressure while few tabs are out of sight", () => {
    expect(tabsToSleep([tab("a", 50), tab("b", 59)], 1, now)).toEqual([]);
    expect(tabsToSleep([tab("a", 50)], null, now)).toEqual([]);
  });

  it("at warn, the heaviest tab out of sight a quarter of an hour, one a sweep", () => {
    expect(MEMORY_SAVER_HIDDEN_MS[2]).toBe(15 * MIN);
    expect(tabsToSleep([tab("light", 30, 40), tab("heavy", 16, 400), tab("fresh", 5, 900)], 2, now)).toEqual(["heavy"]);
  });

  it("at critical, up to three tabs out of sight two minutes, heaviest first", () => {
    const tabs = [tab("a", 3, 100), tab("b", 3, 300), tab("c", 1, 900), tab("d", 10, 200), tab("e", 4, 50)];
    expect(tabsToSleep(tabs, 4, now)).toEqual(["b", "d", "a"]);
  });

  it("with more than the crowded limit out of sight, the long-hidden heaviest goes even at normal pressure — only down to the limit", () => {
    const many = Array.from({ length: CROWDED_LIVE_TABS + 1 }, (_, i) => tab(`t${String(i)}`, 1));
    many.push(tab("old-light", CROWDED_HIDDEN_MS / MIN + 1, 10), tab("old-heavy", CROWDED_HIDDEN_MS / MIN + 5, 500));
    expect(tabsToSleep(many, 1, now)).toEqual(["old-heavy"]);
    expect(tabsToSleep(many.slice(0, CROWDED_LIVE_TABS), 1, now)).toEqual([]);
  });

  it("orders equal weights by how long they have been out of sight", () => {
    expect(tabsToSleep([tab("newer", 20, 0), tab("older", 40, 0)], 2, now)).toEqual(["older"]);
  });
});

describe("diedOfMemory", () => {
  it("reads oom, eviction, and macOS's SIGTRAP crash as running out of memory", () => {
    expect(diedOfMemory("oom", 0)).toBe(true);
    expect(diedOfMemory("memory-eviction", 0)).toBe(true);
    expect(diedOfMemory("crashed", 5, "darwin")).toBe(true);
    expect(diedOfMemory("crashed", 11, "darwin")).toBe(false);
    expect(diedOfMemory("crashed", 5, "linux")).toBe(false);
    expect(diedOfMemory("killed", 9, "darwin")).toBe(false);
  });
});
