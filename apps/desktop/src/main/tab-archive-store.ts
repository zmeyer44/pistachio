/**
 * Atomic, debounced persistence for the tab archive (docs/tab-tidy.md §3.6):
 * tabs Tidy closed for going idle and groups a person closed, newest first,
 * kept for the days Settings → Tabs says. Its own file because what is
 * archived is not a setting and is not part of the session a restart reopens.
 */

import { randomUUID } from "node:crypto";
import { readFileDurably, writeFileDurably } from "./durable-file";
import { join } from "node:path";
import {
  EMPTY_TAB_ARCHIVE,
  MAX_ARCHIVE_ENTRIES,
  pruneArchive,
  sanitizeTabArchive,
  TAB_ARCHIVE_VERSION,
  type ArchiveEntry,
  type ArchivedTab,
  type ArchiveReason,
  type ArchivedGroupEntry,
  type TabArchiveFile,
} from "@pistachio/shell-contracts/tab-archive";

const WRITE_DELAY_MS = 150;

/**
 * What a caller files; the store names it and stamps it. A space's (tab
 * group's) entry carries its id when it was a live space (ArchivedGroupEntry
 * .groupId, since 2026-10-09), and then may hold no tabs.
 */
export type ArchiveDraft =
  | { kind: "tab"; spaceId: string; reason: ArchiveReason; runId: string | null; tab: ArchivedTab }
  | { kind: "group"; spaceId: string; reason: ArchiveReason; runId: string | null; groupId?: string; group: ArchivedGroupEntry["group"]; tabs: ArchivedTab[] };

export class TabArchiveStore {
  readonly #path: string;
  readonly #retentionDays: () => number;
  readonly #now: () => number;
  #current: TabArchiveFile;
  /**
   * Entries taken out to be opened again, as they were when taken: in the
   * file still until it is next written at its own time, a moment after the
   * session they went back into. A save that cannot wait (`add`) writes them
   * with the rest. (It used to write the archive as it stood: restore a tab,
   * close a space within the session's tenth of a second, and the tab was in
   * neither file until the session's save landed.)
   */
  #leaving: ArchiveEntry[] = [];
  #timer: NodeJS.Timeout | null = null;

  constructor(userDataDir: string, retentionDays: () => number, now: () => number = Date.now) {
    this.#path = join(userDataDir, "tab-archive.json");
    this.#retentionDays = retentionDays;
    this.#now = now;
    this.#current = this.#read();
  }

  /** A Space's entries, newest first, with what has lapsed already gone. */
  list(spaceId: string): ArchiveEntry[] {
    this.#prune();
    return this.#current.entries.filter((entry) => entry.spaceId === spaceId);
  }

  get(entryId: string): ArchiveEntry | null {
    return this.#current.entries.find((entry) => entry.id === entryId) ?? null;
  }

  /** Whether anything was ever filed — a profile's first Tidy run explains itself. */
  isEmpty(): boolean {
    return this.#current.entries.length === 0;
  }

  /**
   * File what the session is letting go of. Written at once, not a moment
   * later with the rest: what is filed here is closed in the session, whose
   * own save follows by a tenth of a second, and from then until this file
   * is written the tabs are in neither — a crash there, and they are gone.
   * (Until 2026-12-22 this waited its 150 ms, the session's save 120: every
   * Tidy run and every closed space passed through that gap.) A crash the
   * other side of it leaves the tabs in both, which loses nothing.
   */
  add(drafts: readonly ArchiveDraft[]): ArchiveEntry[] {
    if (drafts.length === 0) return [];
    const archivedAt = this.#now();
    const entries = drafts.map((draft): ArchiveEntry => ({ ...draft, id: randomUUID(), archivedAt }));
    this.#current = { ...this.#current, entries: [...entries, ...this.#current.entries].slice(0, MAX_ARCHIVE_ENTRIES) };
    this.#prune();
    this.#write({ early: true });
    return entries;
  }

  /** Take an entry out to open it again (./archive-restore). What a person wants gone is `discard`ed. */
  remove(entryId: string): ArchiveEntry | null {
    const entry = this.get(entryId);
    if (entry === null) return null;
    this.#leave([entry]);
    this.#current = { ...this.#current, entries: this.#current.entries.filter((candidate) => candidate.id !== entryId) };
    this.#schedule();
    return entry;
  }

  /**
   * Remove an entry for good, as its row's Remove asks. Written at once and
   * with no copy kept (durable-file's `forget`): nothing on disk brings it
   * back.
   */
  discard(entryId: string): boolean {
    if (this.get(entryId) === null) return false;
    this.#current = { ...this.#current, entries: this.#current.entries.filter((candidate) => candidate.id !== entryId) };
    this.#leaving = this.#leaving.filter((candidate) => candidate.id !== entryId);
    this.#write({ early: true, forget: true });
    return true;
  }

  /**
   * Take one tab out of a group entry. The entry goes with its last tab —
   * unless it is a space's own (`groupId`, since 2026-10-09): then it stays
   * as the space alone, `tabs: []`, so Restore can still bring the space
   * back by its id, with the Stack and conversation kept under it. It goes
   * when the space is restored whole or the person removes it. (Until
   * 2026-10-09 it went here, and with it the only way back to them.)
   */
  removeGroupTab(entryId: string, tabIndex: number): ArchivedTab | null {
    const entry = this.get(entryId);
    if (entry === null || entry.kind !== "group") return null;
    const tab = entry.tabs[tabIndex];
    if (tab === undefined) return null;
    const tabs = entry.tabs.filter((_, index) => index !== tabIndex);
    this.#leave([entry]);
    this.#current = {
      ...this.#current,
      entries: this.#current.entries.flatMap((candidate) =>
        candidate.id !== entryId ? [candidate] : tabs.length === 0 && entry.groupId === undefined ? [] : [{ ...entry, tabs }],
      ),
    };
    this.#schedule();
    return tab;
  }

  /** Everything a Tidy run filed, removed — what that run's Undo reopens. */
  takeRun(runId: string): ArchiveEntry[] {
    const taken = this.#current.entries.filter((entry) => entry.runId === runId);
    if (taken.length === 0) return [];
    this.#leave(taken);
    this.#current = { ...this.#current, entries: this.#current.entries.filter((entry) => entry.runId !== runId) };
    this.#schedule();
    return taken;
  }

  /** Forget a Profile's archive ("This cannot be undone"): written at once, and with no copy kept, as `discard` is. */
  clear(spaceId: string): void {
    this.#current = { ...this.#current, entries: this.#current.entries.filter((entry) => entry.spaceId !== spaceId) };
    this.#leaving = this.#leaving.filter((entry) => entry.spaceId !== spaceId);
    this.#write({ early: true, forget: true });
  }

  /** Flush pending state during a clean quit; the temp+rename also protects crash reads. */
  flush(): void {
    if (this.#timer === null) return;
    clearTimeout(this.#timer);
    this.#timer = null;
    this.#write();
  }

  #prune(): void {
    const kept = pruneArchive(this.#current.entries, this.#now(), this.#retentionDays());
    if (kept === this.#current.entries) return;
    this.#current = { ...this.#current, entries: [...kept] };
    this.#schedule();
  }

  /** These, as they are now, stay in the file until its own save (the first taking of an entry is the one kept: it is the whole of it). */
  #leave(entries: readonly ArchiveEntry[]): void {
    const held = new Set(this.#leaving.map((entry) => entry.id));
    this.#leaving = [...this.#leaving, ...entries.filter((entry) => !held.has(entry.id))];
  }

  #schedule(): void {
    if (this.#timer !== null) return;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#write();
    }, WRITE_DELAY_MS);
    this.#timer.unref();
  }

  #read(): TabArchiveFile {
    // (This device's own archive: its tabs of local files kept, as the session's are — TabSessionStore.)
    return (
      readFileDurably(this.#path, (value) => {
        const root = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
        if (root === null || root["version"] !== TAB_ARCHIVE_VERSION || !Array.isArray(root["entries"])) throw new Error("not a tab archive");
        return sanitizeTabArchive(value, { files: true });
      }) ?? structuredClone(EMPTY_TAB_ARCHIVE)
    );
  }

  /**
   * `early`: ahead of the file's own save, which still comes — what is
   * `#leaving` is written too, as it was. Otherwise this is that save, and
   * they have left. `forget`: no copy of the file as it was is kept.
   */
  #write(options: { early?: boolean; forget?: boolean } = {}): void {
    if (options.early !== true) this.#leaving = [];
    const leaving = new Set(this.#leaving.map((entry) => entry.id));
    const file: TabArchiveFile =
      leaving.size === 0 ? this.#current : { ...this.#current, entries: [...this.#leaving, ...this.#current.entries.filter((entry) => !leaving.has(entry.id))] };
    try {
      writeFileDurably(this.#path, JSON.stringify(file, null, 2), options.forget === true ? { forget: true } : {});
    } catch {
      // The in-memory archive remains authoritative for this process.
    }
  }
}
