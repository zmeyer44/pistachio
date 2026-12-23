import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WHATS_NEW_FILE, whatsNewEnabled, WhatsNewService, whatsNewVersion } from "../src/main/whats-new-service";

const profile = (): string => mkdtempSync(join(tmpdir(), "whats-new-"));
const recordIn = (userData: string): unknown => JSON.parse(readFileSync(join(userData, WHATS_NEW_FILE), "utf8"));

describe("which build's news has been seen", () => {
  it("writes a new arrival's build down and owes it nothing", () => {
    const userData = profile();
    const service = new WhatsNewService({ userData, version: "0.0.60", ranBefore: false, enabled: true });
    expect(service.state()).toEqual({ version: "0.0.60", seen: "0.0.60", due: false });
    expect(recordIn(userData)).toEqual({ seen: "0.0.60" });
  });

  it("owes an install from before the record, until it is told, and not at the launch after", () => {
    const userData = profile();
    const service = new WhatsNewService({ userData, version: "0.0.60", ranBefore: true, enabled: true });
    expect(service.state()).toEqual({ version: "0.0.60", seen: null, due: true });
    expect(service.seen().due).toBe(false);
    expect(recordIn(userData)).toEqual({ seen: "0.0.60" });
    expect(new WhatsNewService({ userData, version: "0.0.60", ranBefore: true, enabled: true }).state().due).toBe(false);
  });

  it("owes the news again once a newer build is running", () => {
    const userData = profile();
    writeFileSync(join(userData, WHATS_NEW_FILE), JSON.stringify({ seen: "0.0.60" }));
    expect(new WhatsNewService({ userData, version: "0.0.61", ranBefore: true, enabled: true }).state()).toEqual({ version: "0.0.61", seen: "0.0.60", due: true });
  });

  it("takes a record it cannot read for none", () => {
    const userData = profile();
    writeFileSync(join(userData, WHATS_NEW_FILE), "{ not json");
    expect(new WhatsNewService({ userData, version: "0.0.60", ranBefore: true, enabled: true }).state().seen).toBeNull();
  });

  it("offers and writes nothing where it is off", () => {
    const userData = profile();
    const service = new WhatsNewService({ userData, version: "0.0.60", ranBefore: true, enabled: false });
    expect(service.state().due).toBe(false);
    service.seen();
    expect(() => recordIn(userData)).toThrow();
  });
});

describe("a rehearsal's build", () => {
  it("stands in for the real one only when it is a version", () => {
    expect(whatsNewVersion("0.0.59", { PISTACHIO_WHATS_NEW: "0.0.60" })).toBe("0.0.60");
    expect(whatsNewVersion("0.0.59", { PISTACHIO_WHATS_NEW: " 1.2.0-beta.1 " })).toBe("1.2.0-beta.1");
    expect(whatsNewVersion("0.0.59", { PISTACHIO_WHATS_NEW: "1" })).toBe("1");
    expect(whatsNewVersion("0.0.59", { PISTACHIO_WHATS_NEW: "yes" })).toBe("0.0.59");
    expect(whatsNewVersion("0.0.59", {})).toBe("0.0.59");
  });

  it("is what turns the news on in a test run", () => {
    expect(whatsNewEnabled({})).toBe(true);
    expect(whatsNewEnabled({ PISTACHIO_E2E: "1" })).toBe(false);
    expect(whatsNewEnabled({ PISTACHIO_E2E: "1", PISTACHIO_WHATS_NEW: "0.0.60" })).toBe(true);
  });
});
