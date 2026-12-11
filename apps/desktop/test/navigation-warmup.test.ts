/**
 * The navigation warm-ups' bookkeeping (src/main/navigation-warmup.ts): a
 * preconnect is asked once per origin per session in a while, only for
 * http(s); and the loading predictor's memory learns what a site's loads
 * need, forgets what they stop needing, keeps Profiles apart, survives a
 * round trip through its snapshot, and refuses a snapshot it cannot read.
 * A prerender (`prerender-typed`) loads only what may be loaded unasked, only
 * with memory to spare, and its swap keeps a stack Back can walk.
 */

import { describe, expect, it } from "vitest";
import { ConnectionWarmer, followsLink, LearnedOrigins, mayPrerenderAddress, preconnectOrigin, prerenderAllowedAt, siteKeyOf, swapStack } from "../src/main/navigation-warmup";
import { isCrossSite } from "../src/main/shields/url-rules";

function fakeSession(): { preconnect(options: { url: string; numSockets?: number }): void; asked: string[] } {
  const asked: string[] = [];
  return { asked, preconnect: (options) => void asked.push(options.url) };
}

describe("preconnectOrigin", () => {
  it("is the origin of a web address and nothing else", () => {
    expect(preconnectOrigin("https://www.example.com/path?q=1#x")).toBe("https://www.example.com");
    expect(preconnectOrigin("http://127.0.0.1:8841/feed")).toBe("http://127.0.0.1:8841");
    expect(preconnectOrigin("file:///Users/x/a.html")).toBeNull();
    expect(preconnectOrigin("pistachio://home")).toBeNull();
    expect(preconnectOrigin("not a url")).toBeNull();
    expect(siteKeyOf("https://News.Example.com:8443/a")).toBe("news.example.com:8443");
  });
});

describe("ConnectionWarmer", () => {
  it("asks once per origin per session until the hold has passed", () => {
    let now = 1_000;
    const warmer = new ConnectionWarmer({ now: () => now, holdMs: 8_000 });
    const a = fakeSession();
    const b = fakeSession();
    expect(warmer.warm(a, "https://example.com/one", "typed")).toBe(true);
    expect(warmer.warm(a, "https://example.com/two", "hover")).toBe(false);
    expect(warmer.warm(b, "https://example.com/two", "hover")).toBe(true);
    expect(warmer.warm(a, "https://other.example/", "hover")).toBe(true);
    expect(warmer.warm(a, "pistachio://home", "typed")).toBe(false);
    now += 8_000;
    expect(warmer.warm(a, "https://example.com/", "press")).toBe(true);
    expect(a.asked).toEqual(["https://example.com", "https://other.example", "https://example.com"]);
    expect(b.asked).toEqual(["https://example.com"]);
    expect(warmer.log.map((entry) => entry.why)).toEqual(["typed", "hover", "hover", "press"]);
  });
});

describe("LearnedOrigins", () => {
  it("predicts the origins a site's loads needed, most needed first, never its own", () => {
    const learned = new LearnedOrigins();
    learned.record("p1", "https://news.example/a", ["https://cdn.example", "https://news.example", "https://api.example"]);
    learned.record("p1", "https://news.example/b", ["https://cdn.example", "https://ads.example"]);
    expect(learned.predict("p1", "https://news.example/c")).toEqual(["https://cdn.example", "https://api.example", "https://ads.example"]);
    // Needed in at least three quarters of the loads: the CDN alone.
    expect(learned.predict("p1", "https://news.example/c", 6, 0.75)).toEqual(["https://cdn.example"]);
    expect(learned.predict("p1", "https://elsewhere.example/")).toEqual([]);
  });

  it("keeps each partition's browsing to itself", () => {
    const learned = new LearnedOrigins();
    learned.record("p1", "https://news.example/", ["https://cdn.example"]);
    expect(learned.predict("p2", "https://news.example/")).toEqual([]);
    learned.forget("p1");
    expect(learned.predict("p1", "https://news.example/")).toEqual([]);
  });

  it("lets an origin the site stopped needing fall away", () => {
    const learned = new LearnedOrigins();
    learned.record("p", "https://site.example/", ["https://old-cdn.example"]);
    for (let i = 0; i < 12; i += 1) learned.record("p", "https://site.example/", ["https://new-cdn.example"]);
    expect(learned.predict("p", "https://site.example/")).toEqual(["https://new-cdn.example"]);
  });

  it("round-trips through its snapshot, and starts empty from one it cannot read", () => {
    const learned = new LearnedOrigins();
    learned.record("p", "https://site.example/", ["https://cdn.example", "javascript:alert(1)", "https://cdn.example/path"]);
    expect(learned.dirty).toBe(true);
    const snapshot = JSON.parse(JSON.stringify(learned.snapshot()));
    expect(learned.dirty).toBe(false);
    expect(new LearnedOrigins(snapshot).predict("p", "https://site.example/x")).toEqual(["https://cdn.example"]);
    expect(new LearnedOrigins({ version: 2 }).predict("p", "https://site.example/")).toEqual([]);
    expect(new LearnedOrigins("garbage").predict("p", "https://site.example/")).toEqual([]);
  });
});

describe("prerender", () => {
  const shown = "https://news.example/today";
  it("loads only a web address that reads like no action, on a site the tab has not been on", () => {
    expect(mayPrerenderAddress("https://video.example/watch?v=1", shown, [shown], isCrossSite)).toBe(true);
    expect(mayPrerenderAddress("http://127.0.0.1:8861/feed", shown, [shown], isCrossSite)).toBe(true);
    for (const refused of ["file:///Users/x/a.html", "pistachio://home", "javascript:alert(1)", "not a url"]) {
      expect(mayPrerenderAddress(refused, shown, [shown], isCrossSite)).toBe(false);
    }
    for (const action of ["https://mail.example/logout", "https://shop.example/checkout", "https://list.example/unsubscribe?id=1", "https://files.example/a.zip", "https://x.example/item/delete"]) {
      expect(mayPrerenderAddress(action, shown, [shown], isCrossSite)).toBe(false);
    }
    // The tab's own site, or one in its stack — back or forward — may keep session storage in this view.
    expect(mayPrerenderAddress("https://www.news.example/other", shown, [shown], isCrossSite)).toBe(false);
    expect(mayPrerenderAddress("https://video.example/", shown, ["https://video.example/old", shown], isCrossSite)).toBe(false);
    expect(mayPrerenderAddress("https://video.example/", shown, [shown, "https://m.video.example/next"], isCrossSite)).toBe(false);
  });

  it("starts only when the kernel says memory is normal (or cannot say)", () => {
    expect(prerenderAllowedAt(1)).toBe(true);
    expect(prerenderAllowedAt(null)).toBe(true);
    expect(prerenderAllowedAt(2)).toBe(false);
    expect(prerenderAllowedAt(4)).toBe(false);
  });

  it("keeps a stack of one, so Back past a swapped-in page reaches the tab's first page", () => {
    const keep = (entry: { url: string }) => entry.url.startsWith("http");
    expect(swapStack([{ url: "https://a.example/" }], 0, keep, 50, true)).toEqual({ entries: [{ url: "https://a.example/" }], index: 0 });
    // A page left by a navigation keeps what came before it, not its forward entries; unloadable ones are skipped.
    const stack = [{ url: "https://a.example/1" }, { url: "about:blank" }, { url: "https://a.example/2" }, { url: "https://a.example/3" }];
    expect(swapStack(stack, 2, keep, 50, true)).toEqual({ entries: [stack[0], stack[2]], index: 1 });
    expect(swapStack(stack, 2, keep, 50, false)).toEqual({ entries: [stack[0], stack[2], stack[3]], index: 1 });
    // Nothing when the shown page itself cannot be loaded again, or the index is off the stack.
    expect(swapStack(stack, 1, keep, 50, true)).toBeNull();
    expect(swapStack(stack, 7, keep, 50, true)).toBeNull();
    // At most `max`, the shown one among them.
    const long = Array.from({ length: 80 }, (_, i) => ({ url: `https://a.example/${i}` }));
    const trimmed = swapStack(long, 79, keep, 50, true)!;
    expect(trimmed.entries).toHaveLength(50);
    expect(trimmed.entries[trimmed.index]).toEqual(long[79]);
    const middle = swapStack(long, 10, keep, 50, false)!;
    expect(middle.entries).toHaveLength(50);
    expect(middle.entries[middle.index]).toEqual(long[10]);
  });
});

describe("followsLink", () => {
  it("takes the main button, with ⌘ or ⇧ too, and the middle one", () => {
    expect(followsLink({ button: "left" }, true)).toBe(true);
    expect(followsLink({ button: "left", modifiers: ["meta"] }, true)).toBe(true);
    expect(followsLink({ button: "left", modifiers: ["shift"] }, true)).toBe(true);
    expect(followsLink({ button: "middle" }, true)).toBe(true);
    expect(followsLink({}, true)).toBe(true);
  });

  it("leaves the press that opens the context menu alone", () => {
    expect(followsLink({ button: "right" }, true)).toBe(false);
    expect(followsLink({ button: "right" }, false)).toBe(false);
    expect(followsLink({ button: "left", modifiers: ["control"] }, true)).toBe(false);
    expect(followsLink({ button: "left", modifiers: ["Ctrl"] }, true)).toBe(false);
    // (Off a Mac, ⌃ with the main button opens the link in a new tab.)
    expect(followsLink({ button: "left", modifiers: ["control"] }, false)).toBe(true);
  });
});
