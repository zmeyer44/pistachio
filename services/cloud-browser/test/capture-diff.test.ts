import type { CdpCookie } from "@pistachio/sync-protocol";
import { describe, expect, it, vi } from "vitest";
import { PlaywrightCookieCapture, projectCdpCookie, type CookieJarReader } from "../src/sync/capture.js";
import { attrs, identity, testSpaceKeys } from "./helpers/keys.js";

const SPACE = "work";
const NOW = 1_700_000_000_000;

function cdp(overrides: Partial<CdpCookie> & Pick<CdpCookie, "name" | "domain">): CdpCookie {
  return { value: "v", path: "/", expires: -1, secure: true, httpOnly: false, session: true, ...overrides };
}

class FakeJar implements CookieJarReader {
  cookies: CdpCookie[] = [];
  reads = 0;
  async read(): Promise<CdpCookie[]> {
    this.reads += 1;
    return this.cookies.map((cookie) => ({ ...cookie }));
  }
}

describe("cookie capture diff", () => {
  it("projects CDP cookies through the shared cookie map", () => {
    const projected = projectCdpCookie(SPACE, cdp({ name: "sid", domain: ".example.com", expires: 1_800_000_000, session: false, sameSite: "None" }));
    expect(projected?.identity).toEqual(identity(SPACE, ".example.com", "sid"));
    expect(projected?.projection).toEqual({ value: "v", expiresSec: 1_800_000_000, persistent: true, secure: true, httpOnly: false, sameSite: "no_restriction" });
    expect(projectCdpCookie(SPACE, cdp({ name: "p", domain: "example.com", partitionKey: { topLevelSite: "https://top.example" } }))).toBeNull();
    expect(projectCdpCookie(SPACE, cdp({ name: "u", domain: "example.com" }))?.projection.sameSite).toBe("unspecified");
  });

  it("reports expiry as 'expired', removals as 'explicit', new cookies as 'explicit', and changes as 'overwrite'", async () => {
    const keys = await testSpaceKeys(SPACE);
    const jar = new FakeJar();
    const clock = { now: NOW };
    const localChange = vi.fn(async () => null);
    const capture = new PlaywrightCookieCapture({ spaceId: SPACE, jar, idKey: keys.idKey, now: () => clock.now, isHydrating: () => false });
    capture.attach({ localChange });
    const expiring = cdp({ name: "sid", domain: "example.com", expires: NOW / 1000 + 60, session: false });
    const session = cdp({ name: "tmp", domain: ".example.com", value: "s" });
    jar.cookies = [expiring, session];
    await capture.seedBaseline();
    expect(localChange).not.toHaveBeenCalled();
    expect(capture.baseline.size).toBe(2);

    // Nothing changed: no local change.
    await capture.diff();
    expect(localChange).not.toHaveBeenCalled();

    // The persistent cookie vanished after its expiry: 'expired'.
    clock.now = NOW + 120_000;
    jar.cookies = [session];
    await capture.diff();
    expect(localChange).toHaveBeenCalledTimes(1);
    expect(localChange).toHaveBeenLastCalledWith(identity(SPACE, "example.com", "sid"), null, true, "expired");

    // The session cookie vanished before any expiry: 'explicit'.
    jar.cookies = [];
    await capture.diff();
    expect(localChange).toHaveBeenLastCalledWith(identity(SPACE, ".example.com", "tmp"), null, true, "explicit");

    // A new cookie: 'explicit' write with its attributes.
    const fresh = cdp({ name: "new", domain: "example.com", value: "1", httpOnly: true, sameSite: "Lax" });
    jar.cookies = [fresh];
    await capture.diff();
    expect(localChange).toHaveBeenLastCalledWith(identity(SPACE, "example.com", "new"), attrs("1", { httpOnly: true, sameSite: "lax" }), false, "explicit");

    // A changed value: 'overwrite'.
    jar.cookies = [{ ...fresh, value: "2" }];
    await capture.diff();
    expect(localChange).toHaveBeenLastCalledWith(identity(SPACE, "example.com", "new"), attrs("2", { httpOnly: true, sameSite: "lax" }), false, "overwrite");
    expect(localChange).toHaveBeenCalledTimes(4);

    // A partitioned cookie is never captured.
    jar.cookies = [{ ...fresh, value: "2" }, cdp({ name: "chips", domain: "example.com", partitionKey: { topLevelSite: "https://top.example" } })];
    await capture.diff();
    expect(localChange).toHaveBeenCalledTimes(4);
  });

  it("skips diffs while hydrating and coalesces scheduled diffs", async () => {
    const keys = await testSpaceKeys(SPACE);
    const jar = new FakeJar();
    let hydrating = true;
    const localChange = vi.fn(async () => null);
    const capture = new PlaywrightCookieCapture({ spaceId: SPACE, jar, idKey: keys.idKey, now: () => NOW });
    capture.attach({ localChange }, () => hydrating);
    jar.cookies = [cdp({ name: "a", domain: "example.com" })];
    await capture.diff();
    expect(localChange).not.toHaveBeenCalled();
    hydrating = false;
    const before = jar.reads;
    capture.scheduleDiff();
    capture.scheduleDiff();
    capture.scheduleDiff();
    await capture.drain();
    expect(jar.reads - before).toBe(1);
    expect(localChange).toHaveBeenCalledTimes(1);
    capture.detach();
    capture.scheduleDiff();
    await capture.drain();
    expect(localChange).toHaveBeenCalledTimes(1);
  });
});
