import { describe, expect, it } from "vitest";
import {
  compareVersions,
  parseWhatsNewRecord,
  WHATS_NEW_MAX_RELEASES,
  whatsNewAtLaunch,
  whatsNewLatest,
  whatsNewOwed,
  whatsNewSeen,
} from "../src/whats-new.js";

const releases = (...versions: string[]) => versions.map((version) => ({ version }));
const versionsOf = (list: ReadonlyArray<{ version: string }>) => list.map((release) => release.version);

describe("two versions in order", () => {
  it("compares their numbers, not their text", () => {
    expect(compareVersions("0.0.9", "0.0.10")).toBeLessThan(0);
    expect(compareVersions("0.1.0", "0.0.60")).toBeGreaterThan(0);
    expect(compareVersions("1.2", "1.2.0")).toBe(0);
    expect(compareVersions("v0.0.60", "0.0.60")).toBe(0);
  });

  it("puts a pre-release before its release, and ignores build metadata", () => {
    expect(compareVersions("0.0.60-beta.1", "0.0.60")).toBeLessThan(0);
    expect(compareVersions("0.0.60-beta.1", "0.0.60-beta.2")).toBeLessThan(0);
    expect(compareVersions("0.0.60+abc", "0.0.60")).toBe(0);
  });

  it("reads what is not a version as zero rather than throwing", () => {
    expect(compareVersions("", "0.0.1")).toBeLessThan(0);
    expect(compareVersions("nonsense", "0")).toBe(0);
  });
});

describe("whether a launch owes the news", () => {
  it("owes a new arrival nothing, and writes its build down as seen", () => {
    expect(whatsNewAtLaunch(null, "0.0.60", false)).toEqual({
      state: { version: "0.0.60", seen: "0.0.60", due: false },
      write: { seen: "0.0.60" },
    });
  });

  it("owes an install from before the record this build's news, with nothing known of what it saw", () => {
    expect(whatsNewAtLaunch(null, "0.0.60", true)).toEqual({ state: { version: "0.0.60", seen: null, due: true }, write: null });
  });

  it("owes the news once the build is newer than the one seen, and not before", () => {
    expect(whatsNewAtLaunch({ seen: "0.0.59" }, "0.0.60", true).state.due).toBe(true);
    expect(whatsNewAtLaunch({ seen: "0.0.60" }, "0.0.60", true).state.due).toBe(false);
  });

  it("owes nothing after a downgrade, and keeps the record", () => {
    expect(whatsNewAtLaunch({ seen: "0.0.61" }, "0.0.60", true)).toEqual({ state: { version: "0.0.60", seen: "0.0.61", due: false }, write: null });
  });

  it("is told once: seen writes the build down and stops owing", () => {
    const { state } = whatsNewAtLaunch({ seen: "0.0.59" }, "0.0.60", true);
    expect(whatsNewSeen(state)).toEqual({ state: { version: "0.0.60", seen: "0.0.60", due: false }, write: { seen: "0.0.60" } });
    expect(whatsNewSeen({ version: "0.0.60", seen: null, due: true }).write).toEqual({ seen: "0.0.60" });
  });

  it("leaves a newer mark alone when an older build's page is looked at", () => {
    expect(whatsNewSeen({ version: "0.0.60", seen: "0.0.61", due: false })).toEqual({ state: { version: "0.0.60", seen: "0.0.61", due: false }, write: null });
  });
});

describe("which releases' news is owed", () => {
  const all = releases("0.0.58", "0.0.62", "0.0.60", "0.0.61");

  it("is every release after the one seen, up to the running build, newest first", () => {
    expect(versionsOf(whatsNewOwed(all, { version: "0.0.61", seen: "0.0.58" }))).toEqual(["0.0.61", "0.0.60"]);
  });

  it("never tells of a build newer than the one running", () => {
    expect(versionsOf(whatsNewOwed(all, { version: "0.0.59", seen: "0.0.57" }))).toEqual(["0.0.58"]);
    expect(whatsNewOwed(releases("0.0.60"), { version: "0.0.59", seen: null })).toEqual([]);
  });

  it("is the newest alone when nothing is known of what was seen", () => {
    expect(versionsOf(whatsNewOwed(all, { version: "0.0.62", seen: null }))).toEqual(["0.0.62"]);
  });

  it("is nothing when the releases since have no news", () => {
    expect(whatsNewOwed(all, { version: "0.0.64", seen: "0.0.62" })).toEqual([]);
  });

  it("stops at a few releases for someone far behind", () => {
    const many = releases("0.0.1", "0.0.2", "0.0.3", "0.0.4", "0.0.5", "0.0.6");
    const owed = versionsOf(whatsNewOwed(many, { version: "0.0.6", seen: "0.0.0" }));
    expect(owed).toHaveLength(WHATS_NEW_MAX_RELEASES);
    expect(owed[0]).toBe("0.0.6");
  });

  it("shows the newest this build has when asked for", () => {
    expect(whatsNewLatest(all, "0.0.61")?.version).toBe("0.0.61");
    expect(whatsNewLatest(all, "0.0.59")?.version).toBe("0.0.58");
    expect(whatsNewLatest(all, "0.0.1")).toBeNull();
  });
});

describe("the record off disk", () => {
  it("is read only when it is one", () => {
    expect(parseWhatsNewRecord({ seen: "0.0.60" })).toEqual({ seen: "0.0.60" });
    for (const value of [null, 7, "0.0.60", {}, { seen: 60 }, { seen: " " }, { seen: "x".repeat(65) }]) expect(parseWhatsNewRecord(value)).toBeNull();
  });
});
