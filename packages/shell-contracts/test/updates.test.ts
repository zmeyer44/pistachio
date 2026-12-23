import { describe, expect, it } from "vitest";
import {
  parseUpdateSnoozeRecord,
  snoozeUpdate,
  UPDATE_SNOOZE_MS,
  UPDATE_SUMMARY_MAX,
  updatePrompt,
  updateSummary,
  type UpdateSnoozeRecord,
} from "../src/updates.js";

const BUILD = "0.0.30";
const NOW = new Date("2026-10-04T15:00:00.000Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);

describe("the update prompt", () => {
  it("is due for a release nobody has put off, offering only tomorrow", () => {
    expect(updatePrompt(null, BUILD, "0.0.31", NOW)).toEqual({ due: true, snoozes: 0 });
  });

  it("waits a day after tomorrow, then asks again with later on offer", () => {
    const record = snoozeUpdate(null, BUILD, "0.0.31", "tomorrow", NOW);
    expect(record.count).toBe(1);
    expect(updatePrompt(record, BUILD, "0.0.31", later(UPDATE_SNOOZE_MS - 1))).toEqual({ due: false, snoozes: 1 });
    expect(updatePrompt(record, BUILD, "0.0.31", later(UPDATE_SNOOZE_MS))).toEqual({ due: true, snoozes: 1 });
  });

  it("keeps a day's snooze over a newer release", () => {
    const record = snoozeUpdate(null, BUILD, "0.0.31", "tomorrow", NOW);
    expect(updatePrompt(record, BUILD, "0.0.32", later(60_000)).due).toBe(false);
  });

  it("holds later for that release alone", () => {
    const first = snoozeUpdate(null, BUILD, "0.0.31", "tomorrow", NOW);
    const record = snoozeUpdate(first, BUILD, "0.0.31", "later", later(UPDATE_SNOOZE_MS));
    expect(record).toEqual({ build: BUILD, version: "0.0.31", until: null, count: 2 });
    expect(updatePrompt(record, BUILD, "0.0.31", later(30 * UPDATE_SNOOZE_MS)).due).toBe(false);
    expect(updatePrompt(record, BUILD, "0.0.32", later(UPDATE_SNOOZE_MS))).toEqual({ due: true, snoozes: 2 });
  });

  it("starts over once an update is installed", () => {
    const record = snoozeUpdate(null, BUILD, "0.0.31", "later", NOW);
    expect(updatePrompt(record, "0.0.31", "0.0.32", NOW)).toEqual({ due: true, snoozes: 0 });
    expect(snoozeUpdate(record, "0.0.31", "0.0.32", "tomorrow", NOW).count).toBe(1);
  });
});

describe("the snooze record on disk", () => {
  const record: UpdateSnoozeRecord = { build: BUILD, version: "0.0.31", until: NOW.toISOString(), count: 1 };

  it("reads back what was written", () => {
    expect(parseUpdateSnoozeRecord(JSON.parse(JSON.stringify(record)))).toEqual(record);
    expect(parseUpdateSnoozeRecord({ ...record, until: null })).toEqual({ ...record, until: null });
  });

  it("refuses anything else", () => {
    expect(parseUpdateSnoozeRecord(null)).toBeNull();
    expect(parseUpdateSnoozeRecord({ ...record, until: "soon" })).toBeNull();
    expect(parseUpdateSnoozeRecord({ ...record, count: -1 })).toBeNull();
    expect(parseUpdateSnoozeRecord({ ...record, build: 30 })).toBeNull();
  });
});

describe("what a release brings, as its feed says it", () => {
  it("is the feed's sentence, on one line", () => {
    expect(updateSummary("Tabs come back faster after a restart,\nand downloads survive a closed window.\n", "0.0.60")).toBe(
      "Tabs come back faster after a restart, and downloads survive a closed window.",
    );
  });

  it("is only the first paragraph, past a heading and without the file's marks", () => {
    const notes = "# Pistachio 0.0.60\r\n\r\n- A **faster** sidebar, and [safer saves](https://example.com/saves).\r\n\r\nThe long story, which the dialog has no room for.";
    expect(updateSummary(notes, "0.0.60")).toBe("A faster sidebar, and safer saves.");
  });

  it("reads notes written as HTML as their text", () => {
    expect(updateSummary("<p>Pages <b>open</b> sooner.</p>", "0.0.60")).toBe("Pages open sooner.");
  });

  it("takes the note for the release on offer out of a list of them", () => {
    const notes = [
      { version: "0.0.59", note: "The one before." },
      { version: "0.0.60", note: "This one." },
    ];
    expect(updateSummary(notes, "0.0.60")).toBe("This one.");
    expect(updateSummary(notes, "0.0.61")).toBeNull();
  });

  it("is cut at a word when it runs long", () => {
    const summary = updateSummary(`${"word ".repeat(100)}`, "0.0.60");
    expect(summary).not.toBeNull();
    expect(summary!.length).toBeLessThanOrEqual(UPDATE_SUMMARY_MAX);
    expect(summary!.endsWith("word…")).toBe(true);
  });

  it("is nothing when the feed says nothing", () => {
    for (const notes of [undefined, null, "", "  \n\n ", "# Only a heading", 7, {}, []]) expect(updateSummary(notes, "0.0.60")).toBeNull();
  });

  it("keeps to the first paragraph of notes written as HTML, a heading over it passed by", () => {
    expect(updateSummary("<h1>Pistachio</h1><p>A faster sidebar.</p><p>The long story.</p>", "1.0.0")).toBe("A faster sidebar.");
    expect(updateSummary('<h2 class="title">0.0.60</h2>\n<div>Tabs <strong>outlast</strong> a crash.<br>And more.</div><div>Later.</div>', "1.0.0")).toBe("Tabs outlast a crash. And more.");
    expect(updateSummary("<ul><li>One thing</li><li>Another</li></ul><p>Then this.</p>", "1.0.0")).toBe("One thing Another");
  });
});
