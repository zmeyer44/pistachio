/**
 * The tab archive's restore (main/archive-restore.ts; docs/tab-tidy.md §3.5,
 * docs/spaces.md §1 "Close space"): an entry is spent only once what it held
 * is back — a space filed whole (empty, or with its tabs) that the Profile
 * has no room for stays in the archive, to be restored, with its own id,
 * once a space is freed.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_TAB_GROUPS_PER_SPACE, type TabGroupInfo } from "@pistachio/shell-contracts/tab-groups";
import type { ArchivedTab } from "@pistachio/shell-contracts/tab-archive";
import { NO_ROOM_FOR_TAB, NO_ROOM_FOR_TABS, restoreArchiveEntry, type ArchiveRestoreHost } from "../src/main/archive-restore";
import { TabArchiveStore } from "../src/main/tab-archive-store";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function archive(): TabArchiveStore {
  const dir = mkdtempSync(join(tmpdir(), "pistachio-archive-restore-"));
  dirs.push(dir);
  return new TabArchiveStore(dir, () => 30);
}

/** Main's side, as far as a restore reaches it: one Profile ("work") holding at most MAX_TAB_GROUPS_PER_SPACE drawn spaces. */
function browser(spaces: number) {
  let made = 0;
  const groups: TabGroupInfo[] = Array.from({ length: spaces }, (_, index) => ({ id: `other-${String(index)}`, title: "Other", color: "blue", tabIds: [], origin: "manual", open: false, createdAt: index }));
  const state = { tabRoom: true };
  const host = {
    activeSpaceId: () => "work",
    hasRoomForSpace: () => groups.length < MAX_TAB_GROUPS_PER_SPACE,
    /** Whether the Profile's session would keep that many more tabs (two hundred of a Profile are read back). */
    hasRoomForTabs: vi.fn((_spaceId: string, _coming: number) => state.tabRoom),
    restoreArchivedTabs: vi.fn((_spaceId: string, tabs: readonly ArchivedTab[]) => tabs.map(() => `tab-${String(++made)}`)),
    createTabGroup: vi.fn((options: { id?: string; title?: string; tabIds: readonly string[]; origin: TabGroupInfo["origin"] }) => {
      const id = options.id ?? `space-${String(++made)}`;
      if (groups.some((group) => group.id === id) || groups.length >= MAX_TAB_GROUPS_PER_SPACE) return null;
      const group: TabGroupInfo = { id, title: options.title ?? "New space", color: "blue", tabIds: [...options.tabIds], origin: options.origin, open: false, createdAt: 99 };
      groups.push(group);
      return group;
    }),
    commitTidy: vi.fn(),
    selectTab: vi.fn(async () => undefined),
    selectGroup: vi.fn(async () => undefined),
  };
  return { groups, state, host, restoring: host as unknown as ArchiveRestoreHost };
}

const page = (url: string): ArchivedTab => ({ title: url, url, faviconUrl: null, lastActiveAt: 1 });

describe("filing into the archive", () => {
  it("is on disk as soon as it is filed: the session forgets these tabs a moment later, and they must not be in neither", () => {
    const dir = mkdtempSync(join(tmpdir(), "pistachio-archive-restore-"));
    dirs.push(dir);
    const store = new TabArchiveStore(dir, () => 30);
    store.add([{ kind: "tab", spaceId: "work", reason: "idle", runId: null, tab: page("https://a.example/") }]);
    // (Read by a second store, as a launch after a crash would: nothing flushed, no timer run.)
    expect(new TabArchiveStore(dir, () => 30).list("work").map((entry) => (entry.kind === "tab" ? entry.tab.url : null))).toEqual(["https://a.example/"]);
  });

  it("keeps what was just taken out to be reopened in the file until its own save: the session has not written it yet", () => {
    vi.useFakeTimers();
    try {
      const dir = mkdtempSync(join(tmpdir(), "pistachio-archive-restore-"));
      dirs.push(dir);
      const urls = () => new TabArchiveStore(dir, () => 30).list("work").flatMap((entry) => (entry.kind === "tab" ? [entry.tab.url] : entry.tabs.map((tab) => tab.url))).sort();
      const store = new TabArchiveStore(dir, () => 30);
      const [single, group] = store.add([
        { kind: "tab", spaceId: "work", reason: "idle", runId: null, tab: page("https://a.example/") },
        { kind: "group", spaceId: "work", reason: "closed", runId: null, group: { title: "Trip", color: "blue", origin: "manual" }, tabs: [page("https://b.example/"), page("https://c.example/")] },
      ]);
      // Restored: out of the archive in memory, and one of the space's two tabs with it.
      store.remove(single!.id);
      store.removeGroupTab(group!.id, 0);
      expect(store.list("work")).toHaveLength(1);
      // A space closed in the same moment is filed at once — with the restored still in the file, whole.
      store.add([{ kind: "tab", spaceId: "work", reason: "closed", runId: null, tab: page("https://d.example/") }]);
      expect(urls()).toEqual(["https://a.example/", "https://b.example/", "https://c.example/", "https://d.example/"]);
      // The file's own save, after the session's: they have left it.
      vi.advanceTimersByTime(200);
      expect(urls()).toEqual(["https://c.example/", "https://d.example/"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps no copy of what a person removed or forgot", () => {
    const dir = mkdtempSync(join(tmpdir(), "pistachio-archive-restore-"));
    dirs.push(dir);
    const path = join(dir, "tab-archive.json");
    const store = new TabArchiveStore(dir, () => 30);
    const [secret] = store.add([{ kind: "tab", spaceId: "work", reason: "idle", runId: null, tab: page("https://secret.example/") }]);
    store.add([{ kind: "tab", spaceId: "home", reason: "idle", runId: null, tab: page("https://kept.example/") }]);
    store.add([{ kind: "tab", spaceId: "work", reason: "idle", runId: null, tab: page("https://other.example/") }]);
    expect(readFileSync(`${path}.bak`, "utf8")).toContain("secret.example");

    expect(store.discard(secret!.id)).toBe(true);
    expect(store.discard(secret!.id)).toBe(false);
    expect(existsSync(`${path}.bak`)).toBe(false);
    expect(readFileSync(path, "utf8")).not.toContain("secret.example");

    store.add([{ kind: "tab", spaceId: "work", reason: "idle", runId: null, tab: page("https://more.example/") }]);
    expect(readFileSync(`${path}.bak`, "utf8")).toContain("other.example");
    store.clear("work");
    expect(existsSync(`${path}.bak`)).toBe(false);
    expect(readFileSync(path, "utf8")).not.toMatch(/other\.example|more\.example/);
    // The file gone bad after, nothing forgotten comes back — and the other Profile's entry was written with it.
    expect(new TabArchiveStore(dir, () => 30).list("home")).toHaveLength(1);
  });

  it("reads the save before when the file is an archive of no version it knows", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const dir = mkdtempSync(join(tmpdir(), "pistachio-archive-restore-"));
    dirs.push(dir);
    const path = join(dir, "tab-archive.json");
    const store = new TabArchiveStore(dir, () => 30);
    store.add([{ kind: "tab", spaceId: "work", reason: "idle", runId: null, tab: page("https://a.example/") }]);
    store.add([{ kind: "tab", spaceId: "work", reason: "idle", runId: null, tab: page("https://b.example/") }]);
    writeFileSync(path, JSON.stringify({ version: 99, entries: [] }));
    expect(new TabArchiveStore(dir, () => 30).list("work")).toHaveLength(1);
    warn.mockRestore();
  });
});

describe("restoring a space from the archive", () => {
  it("keeps an empty space's entry when the Profile has no room for it, and restores it with its own id once a space is freed", async () => {
    const store = archive();
    const [entry] = store.add([{ kind: "group", spaceId: "work", reason: "closed", runId: null, groupId: "lisbon", group: { title: "Lisbon", color: "green", origin: "manual" }, tabs: [] }]);
    const { groups, host, restoring } = browser(MAX_TAB_GROUPS_PER_SPACE);

    const refused = await restoreArchiveEntry(store, restoring, { entryId: entry!.id }, () => true);
    expect(refused.ok).toBe(false);
    expect(refused.reason).toMatch(/space/i);
    // Its only entry is still there.
    expect(store.get(entry!.id)?.kind).toBe("group");

    groups.pop();
    const restored = await restoreArchiveEntry(store, restoring, { entryId: entry!.id }, () => true);
    expect(restored.ok).toBe(true);
    expect(groups.some((group) => group.id === "lisbon" && group.title === "Lisbon")).toBe(true);
    expect(host.selectGroup).toHaveBeenCalledWith("lisbon");
    expect(store.get(entry!.id)).toBeNull();
  });

  it("keeps a filed space's entry while the Profile's session has no room for its tabs: restored, the session would drop them and the entry be spent", async () => {
    const store = archive();
    const [entry] = store.add([{ kind: "group", spaceId: "work", reason: "closed", runId: null, groupId: "trip", group: { title: "Trip", color: "blue", origin: "manual" }, tabs: [page("https://a.example/"), page("https://b.example/")] }]);
    const { groups, state, host, restoring } = browser(0);
    state.tabRoom = false;
    const refused = await restoreArchiveEntry(store, restoring, { entryId: entry!.id }, () => true);
    expect(refused).toEqual({ ok: false, reason: NO_ROOM_FOR_TABS });
    expect(host.hasRoomForTabs).toHaveBeenLastCalledWith("work", 2);
    expect(host.restoreArchivedTabs).not.toHaveBeenCalled();
    expect(groups).toEqual([]);
    expect(store.get(entry!.id)?.kind).toBe("group");
    // Tabs closed, it comes back whole.
    state.tabRoom = true;
    expect((await restoreArchiveEntry(store, restoring, { entryId: entry!.id }, () => true)).ok).toBe(true);
    expect(groups.find((group) => group.id === "trip")?.tabIds).toHaveLength(2);
    expect(store.get(entry!.id)).toBeNull();
  });

  it("brings none of a filed space's tabs back while there is no room for the space, so nothing is restored twice", async () => {
    const store = archive();
    const [entry] = store.add([{ kind: "group", spaceId: "work", reason: "closed", runId: null, groupId: "trip", group: { title: "Trip", color: "blue", origin: "manual" }, tabs: [page("https://a.example/"), page("https://b.example/")] }]);
    const { groups, host, restoring } = browser(MAX_TAB_GROUPS_PER_SPACE);

    expect((await restoreArchiveEntry(store, restoring, { entryId: entry!.id }, () => true)).ok).toBe(false);
    expect(host.restoreArchivedTabs).not.toHaveBeenCalled();
    expect(store.get(entry!.id)).not.toBeNull();

    groups.pop();
    expect((await restoreArchiveEntry(store, restoring, { entryId: entry!.id }, () => true)).ok).toBe(true);
    expect(groups.find((group) => group.id === "trip")?.tabIds).toEqual(["tab-1", "tab-2"]);
    expect(host.selectTab).toHaveBeenCalledWith("tab-1");
    expect(store.get(entry!.id)).toBeNull();
  });

  it("keeps a filed space as an empty entry with its id once its tabs are restored one at a time, so the space itself can still come back", async () => {
    const store = archive();
    const [entry] = store.add([{ kind: "group", spaceId: "work", reason: "closed", runId: null, groupId: "lisbon", group: { title: "Lisbon", color: "green", origin: "manual" }, tabs: [page("https://a.example/"), page("https://b.example/")] }]);
    const { groups, restoring } = browser(3);

    expect((await restoreArchiveEntry(store, restoring, { entryId: entry!.id, tabIndex: 1 }, () => true)).ok).toBe(true);
    expect((await restoreArchiveEntry(store, restoring, { entryId: entry!.id, tabIndex: 0 }, () => true)).ok).toBe(true);
    // Both tabs are back, loose; the space — its Stack and conversation kept by its id — is still one Restore away.
    const left = store.get(entry!.id);
    expect(left).toMatchObject({ kind: "group", groupId: "lisbon", tabs: [] });
    expect(groups.some((group) => group.id === "lisbon")).toBe(false);

    expect((await restoreArchiveEntry(store, restoring, { entryId: entry!.id }, () => true)).ok).toBe(true);
    expect(groups.find((group) => group.id === "lisbon")).toMatchObject({ title: "Lisbon", tabIds: [] });
    expect(store.get(entry!.id)).toBeNull();
  });

  it("keeps a filed tab's entry while the Profile's session has no room for it, and a filed space's tab in its entry", async () => {
    const store = archive();
    const [alone, space] = store.add([
      { kind: "tab", spaceId: "work", reason: "idle", runId: null, tab: page("https://alone.example/") },
      { kind: "group", spaceId: "work", reason: "closed", runId: null, groupId: "trip", group: { title: "Trip", color: "blue", origin: "manual" }, tabs: [page("https://a.example/"), page("https://b.example/")] },
    ]);
    const { state, host, restoring } = browser(0);
    state.tabRoom = false;
    expect(await restoreArchiveEntry(store, restoring, { entryId: alone!.id }, () => true)).toEqual({ ok: false, reason: NO_ROOM_FOR_TAB });
    expect(await restoreArchiveEntry(store, restoring, { entryId: space!.id, tabIndex: 1 }, () => true)).toEqual({ ok: false, reason: NO_ROOM_FOR_TAB });
    expect(host.hasRoomForTabs).toHaveBeenLastCalledWith("work", 1);
    expect(host.restoreArchivedTabs).not.toHaveBeenCalled();
    expect(store.get(alone!.id)?.kind).toBe("tab");
    expect(store.get(space!.id)).toMatchObject({ kind: "group", tabs: [{ url: "https://a.example/" }, { url: "https://b.example/" }] });
    // Tabs closed, each comes back and leaves the archive.
    state.tabRoom = true;
    expect((await restoreArchiveEntry(store, restoring, { entryId: alone!.id }, () => true)).ok).toBe(true);
    expect((await restoreArchiveEntry(store, restoring, { entryId: space!.id, tabIndex: 1 }, () => true)).ok).toBe(true);
    expect(store.get(alone!.id)).toBeNull();
    expect(store.get(space!.id)).toMatchObject({ kind: "group", tabs: [{ url: "https://a.example/" }] });
  });

  it("leaves a filed space's tab in its entry when it could not be brought back", async () => {
    const store = archive();
    const [entry] = store.add([{ kind: "group", spaceId: "work", reason: "closed", runId: null, groupId: "trip", group: { title: "Trip", color: "blue", origin: "manual" }, tabs: [page("https://a.example/")] }]);
    const { host, restoring } = browser(0);
    // (The Profile gone under it: nothing is restored.)
    host.restoreArchivedTabs.mockReturnValueOnce([]);
    expect((await restoreArchiveEntry(store, restoring, { entryId: entry!.id, tabIndex: 0 }, () => true)).ok).toBe(false);
    expect(store.get(entry!.id)).toMatchObject({ kind: "group", tabs: [{ url: "https://a.example/" }] });
  });

  it("lets an entry filed with no id (before spaces kept theirs) go with its last tab, as before", async () => {
    const store = archive();
    const [entry] = store.add([{ kind: "group", spaceId: "work", reason: "closed", runId: null, group: { title: "Old", color: "blue", origin: "manual" }, tabs: [page("https://a.example/")] }]);
    const { restoring } = browser(3);
    expect((await restoreArchiveEntry(store, restoring, { entryId: entry!.id, tabIndex: 0 }, () => true)).ok).toBe(true);
    expect(store.get(entry!.id)).toBeNull();
  });
});
