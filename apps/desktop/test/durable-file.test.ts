import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { backupOf, readFileDurably, unreadableOf, writeFileDurably } from "../src/main/durable-file";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

function file(): string {
  const dir = mkdtempSync(join(tmpdir(), "pistachio-durable-"));
  dirs.push(dir);
  return join(dir, "nested", "store.json");
}

/** A store's reading: a list of numbers, or it is not its file. */
const numbers = (value: unknown): number[] => {
  if (!Array.isArray(value)) throw new Error("not a list");
  return value as number[];
};

describe("a durable file", () => {
  it("reads back what was written, and keeps the file it replaced beside it", () => {
    const path = file();
    expect(readFileDurably(path, numbers)).toBeNull();
    writeFileDurably(path, "[1]");
    expect(readFileDurably(path, numbers)).toEqual([1]);
    expect(existsSync(backupOf(path))).toBe(false);
    writeFileDurably(path, "[1,2]");
    expect(readFileDurably(path, numbers)).toEqual([1, 2]);
    expect(readFileSync(backupOf(path), "utf8")).toBe("[1]");
    writeFileDurably(path, "[1,2,3]");
    expect(readFileSync(backupOf(path), "utf8")).toBe("[1,2]");
    expect(existsSync(`${path}.tmp`)).toBe(false);
  });

  it("reads the save before when the file cannot be read, and sets the file aside", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const path = file();
    writeFileDurably(path, "[1]");
    writeFileDurably(path, "[1,2]");
    writeFileSync(path, "[1,2");
    expect(readFileDurably(path, numbers)).toEqual([1]);
    expect(readFileSync(unreadableOf(path), "utf8")).toBe("[1,2");
    // The save before is the file again: a launch with nothing saved in it leaves the next one the same store.
    expect(readFileSync(path, "utf8")).toBe("[1]");
    expect(readFileDurably(path, numbers)).toEqual([1]);
    expect(existsSync(`${path}.tmp`)).toBe(false);
    // The next save does not put the bad file in the backup's place: read again unreadable, the same save is there.
    writeFileDurably(path, "[1,9]");
    expect(readFileSync(backupOf(path), "utf8")).toBe("[1]");
    expect(readFileDurably(path, numbers)).toEqual([1, 9]);
  });

  it("writes all of a long file", () => {
    const path = file();
    const long = JSON.stringify(Array.from({ length: 400_000 }, (_, index) => index));
    writeFileDurably(path, long);
    expect(readFileSync(path, "utf8")).toBe(long);
  });

  it("keeps no copy of what a forgetting save takes out", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const path = file();
    writeFileDurably(path, "[1]");
    writeFileDurably(path, "[1,2]");
    writeFileSync(unreadableOf(path), "[1,2,3");
    writeFileDurably(path, "[2]", { forget: true });
    expect(readFileSync(path, "utf8")).toBe("[2]");
    expect(existsSync(backupOf(path))).toBe(false);
    expect(existsSync(unreadableOf(path))).toBe(false);
    // Gone bad now, there is nothing to bring the forgotten back from.
    writeFileSync(path, "[2");
    expect(readFileDurably(path, numbers)).toBeNull();
    // The save after is backed up as any is.
    writeFileDurably(path, "[2,5]");
    writeFileDurably(path, "[2,5,6]");
    expect(readFileSync(backupOf(path), "utf8")).toBe("[2,5]");
  });

  it("counts a file its store cannot use as unreadable", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const path = file();
    writeFileDurably(path, "[4]");
    writeFileDurably(path, '{"not":"a list"}');
    expect(readFileDurably(path, numbers)).toEqual([4]);
    expect(readFileSync(unreadableOf(path), "utf8")).toBe('{"not":"a list"}');
  });

  it("has nothing to read when neither the file nor its backup can be", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const path = file();
    writeFileDurably(path, "nonsense");
    writeFileDurably(path, "more nonsense");
    expect(readFileDurably(path, numbers)).toBeNull();
    expect(readFileSync(unreadableOf(path), "utf8")).toBe("more nonsense");
  });

  it("does not bring a deleted file back from its backup", () => {
    const path = file();
    writeFileDurably(path, "[1]");
    writeFileDurably(path, "[1,2]");
    rmSync(path);
    expect(readFileDurably(path, numbers)).toBeNull();
  });

  it("leaves the file as it was when the new one cannot be written", () => {
    const path = file();
    writeFileDurably(path, "[1]");
    // (Its temp file's place taken by a folder: nothing can be written there.)
    rmSync(`${path}.tmp`, { force: true });
    const blocked = `${path}.tmp`;
    mkdirSync(blocked);
    expect(() => writeFileDurably(path, "[2]")).toThrow();
    expect(readFileDurably(path, numbers)).toEqual([1]);
  });
});
