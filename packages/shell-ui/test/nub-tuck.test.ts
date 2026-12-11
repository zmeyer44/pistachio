/**
 * The Bar's nub tucked into the desk's corner and back out (⌥Space;
 * components/desk/nub-motion.ts, `tuck`): all of it shrinks along the line
 * into the corner until nothing is left — no hole for the engine to cut,
 * nothing for main's notch view to draw — and comes back out, a little past
 * its size and back. Read off the wall clock, so the notch view's nub (which
 * `follow`s the shell's way) is drawn in step with the shell's own.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NubMotion, TUCK_IN_MS, TUCK_OUT_MS, UNTUCKED, tuckAt, type NubParts } from "../src/components/desk/nub-motion";
import { NUB_IDLE, type NotchShape } from "../src/lib/desk/geometry";

/** The nub at rest, within the hundredth of a px the motion tells its outline to (a change under that is not told). */
function atRest(shape: NotchShape | null | undefined): void {
  expect(shape).not.toBeNull();
  expect(shape!.radius).toBeCloseTo(NUB_IDLE.radius, 2);
  expect(shape!.sink).toBeCloseTo(NUB_IDLE.sink, 2);
  expect(shape!.fillet).toBeCloseTo(NUB_IDLE.fillet, 2);
}

/** A stand-in for one of the nub's elements: what the motion writes to it. */
interface Fake {
  attrs: Map<string, string>;
  style: Record<string, string>;
  setAttribute(name: string, value: string): void;
  getBoundingClientRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number };
}

function fake(): Fake {
  const attrs = new Map<string, string>();
  return {
    attrs,
    style: {},
    setAttribute: (name, value) => void attrs.set(name, value),
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 132, bottom: 132, width: 132, height: 132 }),
  };
}

let clock = 1_760_000_000_000;
let frames: Array<() => void> = [];

/** The clock on by `ms`, and every frame asked for until then drawn. */
function advance(ms: number): void {
  const step = 8;
  for (let gone = 0; gone < ms; gone += step) {
    clock += Math.min(step, ms - gone);
    const now = frames;
    frames = [];
    for (const frame of now) frame();
  }
}

/** A nub drawn by its own motion: what it says of its outline in the corner, as it says it, and its face. */
function nub(): { motion: NubMotion; shapes: Array<NotchShape | null>; face: Fake } {
  const face = fake();
  const shapes: Array<NotchShape | null> = [];
  const parts = {
    root: fake(),
    paint: fake(),
    base: fake(),
    anchor: fake(),
    tether: fake(),
    blob: fake(),
    drops: [fake(), fake(), fake()],
    necks: [fake(), fake(), fake()],
    bridge: fake(),
    bridgeEnd: fake(),
    face,
    mark: fake(),
    items: [fake(), fake(), fake()],
  } as unknown as NubParts;
  const motion = new NubMotion({ parts, pill: () => null, corner: () => 12, shape: (shape) => shapes.push(shape === null ? null : { ...shape }) });
  return { motion, shapes, face };
}

beforeEach(() => {
  clock = 1_760_000_000_000;
  frames = [];
  vi.spyOn(Date, "now").mockImplementation(() => clock);
  vi.spyOn(performance, "now").mockImplementation(() => clock - 1_760_000_000_000);
  vi.stubGlobal("requestAnimationFrame", (frame: () => void) => {
    frames.push(frame);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the nub tucked into the corner", () => {
  it("goes in on a way that never comes back out past where it is, and ends in", () => {
    const way = { from: 0, to: 1, at: 0, ms: TUCK_IN_MS };
    let was = 0;
    for (let t = 0; t <= TUCK_IN_MS; t += 10) {
      const at = tuckAt(way, t);
      expect(at).toBeGreaterThanOrEqual(was - 1e-9);
      expect(at).toBeLessThanOrEqual(1);
      was = at;
    }
    expect(tuckAt(way, TUCK_IN_MS)).toBe(1);
    // Out again a little past its size (below 0: more of it out than at rest), and back.
    const out = { from: 1, to: 0, at: 0, ms: TUCK_OUT_MS };
    const samples = Array.from({ length: TUCK_OUT_MS / 10 + 1 }, (_, i) => tuckAt(out, i * 10));
    expect(Math.min(...samples)).toBeLessThan(0);
    expect(Math.min(...samples)).toBeGreaterThan(-0.15);
    expect(tuckAt(out, TUCK_OUT_MS)).toBe(0);
  });

  it("shrinks along the line into the corner until there is no hole left, its face with it; and comes back out as it was", () => {
    const { motion, shapes, face } = nub();
    expect(shapes.at(-1)).toEqual(NUB_IDLE);

    const way = motion.tuck(1);
    expect(way).toMatchObject({ from: 0, to: 1, at: clock, ms: TUCK_IN_MS });
    advance(TUCK_IN_MS / 2);
    // Halfway in: smaller and nearer the corner, its shape kept (the circle's centre on the line to the corner).
    const half = shapes.at(-1)!;
    expect(half).not.toBeNull();
    expect(half.radius).toBeLessThan(NUB_IDLE.radius);
    expect(half.radius).toBeGreaterThan(0);
    expect(half.sink / half.radius).toBeCloseTo(NUB_IDLE.sink / NUB_IDLE.radius, 5);
    expect(half.fillet / half.radius).toBeCloseTo(NUB_IDLE.fillet / NUB_IDLE.radius, 5);
    advance(TUCK_IN_MS / 2 + 40);
    // In: nothing of it in the corner — no hole through the well or the windows, nothing for the notch view to draw.
    expect(shapes.at(-1)).toBeNull();
    expect(face.style["transform"]).toMatch(/scale\(0(\.0+)?\)/);
    expect(Number(face.style["opacity"])).toBe(0);
    expect(frames).toHaveLength(0);

    motion.tuck(0);
    advance(TUCK_OUT_MS + 40);
    atRest(shapes.at(-1));
    expect(face.style["transform"]).toBe("");
    expect(face.style["opacity"]).toBe("");
    expect(frames).toHaveLength(0);
  });

  it("comes back out only once its lead is over, so a view shown for it draws the way from the start", () => {
    const { motion, shapes } = nub();
    motion.tuck(1);
    advance(TUCK_IN_MS + 20);
    expect(shapes.at(-1)).toBeNull();
    motion.tuck(0, 60);
    advance(40);
    expect(shapes.at(-1)).toBeNull();
    advance(60);
    expect(shapes.at(-1)).not.toBeNull();
  });

  it("put in at once where it was in already (the Bar come up tucked)", () => {
    const { motion, shapes } = nub();
    const way = motion.tuck(1, 0, true);
    expect(way.ms).toBe(0);
    advance(16);
    expect(shapes.at(-1)).toBeNull();
  });

  it("is drawn by the notch view in step with the shell's own, from the shell's word of its way", () => {
    const shell = nub();
    const view = nub();
    const way = shell.motion.tuck(1);
    advance(100);
    view.motion.follow({ from: 0, to: 0, at: 0, ms: 0 }, { from: 0, to: 0, at: 0, ms: 0 }, way);
    advance(16);
    expect(view.shapes.at(-1)).toEqual(shell.shapes.at(-1));
    advance(TUCK_IN_MS);
    expect(view.shapes.at(-1)).toBeNull();
    // (A view told no tuck draws the nub out, as before the tuck existed.)
    view.motion.follow({ from: 0, to: 0, at: 0, ms: 0 }, { from: 0, to: 0, at: 0, ms: 0 }, UNTUCKED);
    advance(16);
    atRest(view.shapes.at(-1));
  });
});
