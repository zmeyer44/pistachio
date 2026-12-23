/**
 * Which build's news the person has seen (@pistachio/shell-contracts/whats-new):
 * one small file under userData, read at launch and written when they have
 * been through the "What's new" page. What the page says is the shell's, in
 * the build; this only says whether a run owes it.
 */
import { join } from "node:path";
import {
  parseWhatsNewRecord,
  whatsNewAtLaunch,
  whatsNewSeen,
  type WhatsNewRecord,
  type WhatsNewState,
} from "@pistachio/shell-contracts/whats-new";
import { readFileDurably, writeFileDurably } from "./durable-file";

/** The record, under userData. */
export const WHATS_NEW_FILE = "whats-new.json";

export interface WhatsNewOptions {
  /** The profile folder the record lives in. */
  userData: string;
  /** The running build. */
  version: string;
  /** Whether this install has run before this launch (its walkthrough is done): no record then means an older build, not a new arrival. */
  ranBefore: boolean;
  /**
   * False where nothing is to be offered or written at all: a test run, whose
   * every launch is a profile that "ran before" and would open on the page.
   */
  enabled: boolean;
}

export class WhatsNewService {
  #state: WhatsNewState;
  readonly #path: string;
  readonly #enabled: boolean;

  constructor(options: WhatsNewOptions) {
    this.#path = join(options.userData, WHATS_NEW_FILE);
    this.#enabled = options.enabled;
    if (!options.enabled) {
      this.#state = { version: options.version, seen: options.version, due: false };
      return;
    }
    const { state, write } = whatsNewAtLaunch(this.#read(), options.version, options.ranBefore);
    this.#state = state;
    if (write !== null) this.#write(write);
  }

  state(): WhatsNewState {
    return this.#state;
  }

  /** The person has been through the news: this build's is not owed again. */
  seen(): WhatsNewState {
    if (!this.#enabled) return this.#state;
    const { state, write } = whatsNewSeen(this.#state);
    this.#state = state;
    if (write !== null) this.#write(write);
    return this.#state;
  }

  #read(): WhatsNewRecord | null {
    try {
      return readFileDurably(this.#path, (value) => {
        const record = parseWhatsNewRecord(value);
        if (record === null) throw new Error("not a what's-new record");
        return record;
      });
    } catch {
      return null;
    }
  }

  #write(record: WhatsNewRecord): void {
    try {
      writeFileDurably(this.#path, JSON.stringify(record));
    } catch (error) {
      // Held for this run all the same; at worst the next launch tells the news again.
      console.error("[whats-new] could not save the record:", error instanceof Error ? error.message : error);
    }
  }
}

/**
 * The build a run takes itself for where the news is concerned.
 * `PISTACHIO_WHATS_NEW=<version>` stands in for the real one: a rehearsal of
 * the next release's page before its version is bumped (docs/releasing.md),
 * and a spec's way to have an update behind it.
 */
export function whatsNewVersion(real: string, env: NodeJS.ProcessEnv = process.env): string {
  const rehearsed = env["PISTACHIO_WHATS_NEW"]?.trim() ?? "";
  return /^\d+(\.\d+){0,3}(-[\w.]+)?$/.test(rehearsed) ? rehearsed : real;
}

/** Off in a test run, unless the spec asked for it by naming a build. */
export function whatsNewEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env["PISTACHIO_E2E"] !== "1" || (env["PISTACHIO_WHATS_NEW"]?.trim() ?? "") !== "";
}
