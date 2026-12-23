import { describe, expect, it, vi } from "vitest";
import type { NativeImage, WebContents } from "electron";
import { hasDocument, PICTURE_LATE, pictureOf, pictureOrLate } from "../src/main/page-picture";

const image = (empty = false): NativeImage => ({ isEmpty: () => empty }) as unknown as NativeImage;

function page(options: { url?: string; destroyed?: boolean; capture?: () => Promise<NativeImage> }): WebContents & { capturePage: ReturnType<typeof vi.fn> } {
  return {
    getURL: () => options.url ?? "https://example.com/",
    isDestroyed: () => options.destroyed ?? false,
    capturePage: vi.fn(options.capture ?? (() => Promise.resolve(image()))),
  } as unknown as WebContents & { capturePage: ReturnType<typeof vi.fn> };
}

describe("pictureOf", () => {
  it("is the page's picture", async () => {
    const taken = image();
    const contents = page({ capture: () => Promise.resolve(taken) });
    expect(await pictureOf(contents)).toBe(taken);
    expect(contents.capturePage).toHaveBeenCalledWith(undefined, undefined);
  });

  it("asks for the part and the manner it was told", async () => {
    const contents = page({});
    const rect = { x: 1, y: 2, width: 3, height: 4 };
    await pictureOf(contents, { rect, stayHidden: true });
    expect(contents.capturePage).toHaveBeenCalledWith(rect, { stayHidden: true });
  });

  it("asks nothing of a page with no document, which would never answer", async () => {
    const contents = page({ url: "", capture: () => new Promise<NativeImage>(() => undefined) });
    expect(hasDocument(contents)).toBe(false);
    expect(await pictureOf(contents)).toBeNull();
    expect(contents.capturePage).not.toHaveBeenCalled();
  });

  it("has none of a page that is gone, or of no page", async () => {
    const contents = page({ destroyed: true });
    expect(await pictureOf(contents)).toBeNull();
    expect(await pictureOf(undefined)).toBeNull();
    expect(contents.capturePage).not.toHaveBeenCalled();
  });

  it("has none of a page with nothing drawn, or whose capture fails", async () => {
    expect(await pictureOf(page({ capture: () => Promise.resolve(image(true)) }))).toBeNull();
    expect(await pictureOf(page({ capture: () => Promise.reject(new Error("no frame")) }))).toBeNull();
  });

  it("stops waiting on a page that does not answer in time", async () => {
    vi.useFakeTimers();
    try {
      let settled: NativeImage | null | undefined;
      void pictureOf(page({ capture: () => new Promise<NativeImage>(() => undefined) }), { within: 200 }).then((value) => {
        settled = value;
      });
      await vi.advanceTimersByTimeAsync(199);
      expect(settled).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(settled).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells a page that was late from one with nothing to show, for whoever must not leave the late one out", async () => {
    vi.useFakeTimers();
    try {
      const late = pictureOrLate(page({ capture: () => new Promise<NativeImage>(() => undefined) }), { within: 200 });
      await vi.advanceTimersByTimeAsync(200);
      expect(await late).toBe(PICTURE_LATE);
    } finally {
      vi.useRealTimers();
    }
    expect(await pictureOrLate(page({ url: "" }))).toBeNull();
    expect(await pictureOrLate(page({ capture: () => Promise.resolve(image(true)) }))).toBeNull();
    expect(await pictureOrLate(page({ capture: () => Promise.reject(new Error("no frame")) }))).toBeNull();
    expect(await pictureOrLate(page({}))).not.toBeNull();
  });

  it("leaves no timer behind once the page has answered", async () => {
    vi.useFakeTimers();
    try {
      await pictureOf(page({}));
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
