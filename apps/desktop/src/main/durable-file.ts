/**
 * A JSON file a person's things are kept in — their tabs, their Profiles,
 * what they filed — written so that a crash or a power cut leaves either the
 * old file or the new one, and read so that a file gone bad costs one save,
 * not everything in it.
 *
 * Written: to a temp file, flushed to the disk, then renamed over the file.
 * (Until 2026-12-22 nothing was flushed: a rename can reach the disk before
 * the bytes it names, and a power cut between leaves the file empty.) The
 * file it replaces stays beside it as `.bak` — unless the save is one that
 * forgets (`forget`): what somebody asked to be rid of is then in no copy.
 *
 * Read: a file that is there and cannot be read — not JSON, or not what its
 * store accepts — is moved aside as `.unreadable`, never written over, and
 * the `.bak` is read in its place, and put back as the file: the store as it
 * was one save before, there again at the next launch whether or not anything
 * is saved in this one. (A
 * store used to start again from nothing there, and its first save replaced
 * the file — for the list of Profiles, every other Profile's tabs with it,
 * the session keeping only the Profiles there are.) A file that is not there
 * is simply not there, whatever lies beside it: a fresh install, or a store
 * somebody deleted to start over.
 */

import { closeSync, copyFileSync, fsyncSync, linkSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const backupOf = (path: string): string => `${path}.bak`;
export const unreadableOf = (path: string): string => `${path}.unreadable`;

export interface DurableWrite {
  /**
   * The save takes something out that its owner asked to be rid of: no copy
   * of the file as it was is kept, and the ones there are go — the backup,
   * and a file set aside as unreadable. (Kept, they would hold what was
   * forgotten until the next save, and a file gone bad would bring it back.)
   */
  forget?: boolean;
}

/** Write `text` as the file at `path`, whole or not at all. Throws when it could not be written (a full disk): the file is then as it was. */
export function writeFileDurably(path: string, text: string, options: DurableWrite = {}): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeWhole(tmp, text);
  if (options.forget !== true) keepBackup(path);
  renameSync(tmp, path);
  if (options.forget === true) {
    for (const copy of [backupOf(path), unreadableOf(path)]) {
      try {
        rmSync(copy, { force: true });
      } catch {
        // (Still there: the next forgetting save tries again.)
      }
    }
  }
}

/** All of `text` in the file at `path`, and on the disk. (writeFileSync, not writeSync: one write may take only part of what it is given, and says so only in what it returns.) */
function writeWhole(path: string, text: string): void {
  const fd = openSync(path, "w");
  try {
    writeFileSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/**
 * The file as it stands — the last one written whole — kept beside it. With no file there (the first save, or one
 * set aside as unreadable) the backup there is stays. Best effort: a save never fails for want of its backup.
 */
function keepBackup(path: string): void {
  const backup = backupOf(path);
  const next = `${backup}.tmp`;
  try {
    rmSync(next, { force: true });
    try {
      // (A second name for the same bytes: nothing is copied, and the file itself is never away.)
      linkSync(path, next);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      copyFileSync(path, next);
    }
    renameSync(next, backup);
  } catch {
    // No new backup this time.
  }
}

/**
 * What the file at `path` holds, as `accept` reads it (which throws for what
 * its store cannot use), or null when there is nothing to read: no file, or
 * none that can be read and no backup that can.
 */
export function readFileDurably<T>(path: string, accept: (value: unknown) => T): T | null {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    return readBackup(path, accept);
  }
  try {
    return accept(JSON.parse(text));
  } catch {
    // Out of the way of the next save, which would otherwise be the end of it — and of the backup after that.
    try {
      renameSync(path, unreadableOf(path));
    } catch {
      // (Left where it is: the backup is still read.)
    }
    console.warn(`[durable-file] ${path} could not be read; kept as ${unreadableOf(path)}`);
    const kept = readBackup(path, accept);
    if (kept !== null) reinstate(path);
    return kept;
  }
}

/**
 * The backup, put back as the file it backs up. Without this a store read
 * from its backup and not saved before quitting had no file at the next
 * launch, and was read as not there at all. Best effort: the backup is still
 * there to be read while nothing has been saved.
 */
function reinstate(path: string): void {
  const tmp = `${path}.tmp`;
  try {
    copyFileSync(backupOf(path), tmp);
    const fd = openSync(tmp, "r");
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    // (Never over a file: the unreadable one has been moved away, or could not be and is left as it is.)
    linkSync(tmp, path);
  } catch {
    // The file stays away.
  } finally {
    rmSync(tmp, { force: true });
  }
}

function readBackup<T>(path: string, accept: (value: unknown) => T): T | null {
  try {
    return accept(JSON.parse(readFileSync(backupOf(path), "utf8")));
  } catch {
    return null;
  }
}
