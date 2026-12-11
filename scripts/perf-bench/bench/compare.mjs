#!/usr/bin/env node
/**
 * Markdown tables from run.mjs result files: per scenario / page / metric, each arm's median (min–max, n) and its
 * ratio to the base arm. A ratio marked "≈" has min–max ranges that overlap the base's: inside the run-to-run spread.
 *
 *   node compare.mjs results/pistachio.json results/electron.json results/chrome.json [--base electron] [--all] [--only nav-cold,scroll]
 */
import { readFileSync } from "node:fs";

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(`--${name}`); return i === -1 ? undefined : argv[i + 1]; };
const files = argv.filter((a, i) => !a.startsWith("--") && !(i > 0 && ["--base", "--only", "--labels"].includes(argv[i - 1])));
const results = files.flatMap((file) => { const value = JSON.parse(readFileSync(file, "utf8")); return Array.isArray(value) ? value : [value]; });
const relabel = opt("labels")?.split(",");
if (relabel) results.forEach((r, i) => { if (relabel[i]) r.label = relabel[i]; });
if (results.length === 0) { console.error("usage: node compare.mjs <result.json>… [--base label] [--all] [--only scenarios]"); process.exit(1); }
const base = results.find((r) => r.label === opt("base")) ?? results[0];
const only = opt("only")?.split(",");

/** The metrics worth a row, by scenario; --all shows every metric found. */
const DEFAULT = {
  "nav-cold": ["cmdToNavStart", "responseStart", "fcp", "dcl", "ready", "load", "ready_fromNavStart"],
  "nav-warm": ["cmdToNavStart", "responseStart", "fcp", "dcl", "ready", "load", "ready_fromNavStart"],
  back: ["cmdToNavStart", "fcp", "ready", "showFromCmd", "frameFromCmd", "restored"],
  resize: ["settleFromLastCmd", "firstChangeFromCmd", "distinctWidths", "frames", "frame_p95", "frame_max", "longTasks"],
  sidebar: ["settleFromLastCmd", "firstChangeFromCmd", "distinctWidths", "frame_p95", "frame_max", "longTasks"],
  scroll: ["fps", "frame_p50", "frame_p95", "frame_max", "pctOver16_7", "pctOver50", "longTasks", "scrolledPx"],
  switch2: ["visibleFromCmd", "frameFromCmd", "mainShowFromCmd"],
  switch6: ["visibleFromCmd", "frameFromCmd", "mainShowFromCmd"],
  "real-cold": ["cmdToNavStart", "responseStart", "fcp", "lcp", "dcl", "load"],
  "real-warm": ["cmdToNavStart", "responseStart", "fcp", "lcp", "dcl", "load"],
};
const LAG = ["mainLag_p50", "mainLag_p99", "mainLag_max", "shellLongTasks", "shellLongTaskMs"];

function summary(values) {
  const v = values.filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  const median = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  return { median, min: v[0], max: v[v.length - 1], n: v.length };
}

const fmt = (x) => (x === null || x === undefined ? "–" : Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2));
const cell = (s) => (s === null ? "–" : `${fmt(s.median)} (${fmt(s.min)}–${fmt(s.max)}, n${s.n})`);

function groups(result) {
  const map = new Map();
  for (const sample of result.samples ?? []) {
    const id = `${sample.scenario}\u0000${sample.key}`;
    if (!map.has(id)) map.set(id, { scenario: sample.scenario, key: sample.key, metrics: new Map() });
    const group = map.get(id);
    for (const [name, value] of Object.entries(sample.metrics ?? {})) {
      if (!group.metrics.has(name)) group.metrics.set(name, []);
      group.metrics.get(name).push(value);
    }
  }
  return map;
}

const grouped = new Map(results.map((r) => [r.label, groups(r)]));
const order = [];
for (const r of results) for (const [id, g] of grouped.get(r.label)) if (!order.some((o) => o.id === id)) order.push({ id, scenario: g.scenario, key: g.key });
const scenarioRank = ["nav-cold", "nav-warm", "back", "switch", "resize", "sidebar", "scroll", "real-cold", "real-warm"];
const rank = (scenario) => scenarioRank.indexOf(scenario.startsWith("switch") ? "switch" : scenario);
order.sort((a, b) => rank(a.scenario) - rank(b.scenario) || a.scenario.localeCompare(b.scenario, "en", { numeric: true }));

function table(title, rowsFor) {
  const header = ["scenario", "key", "metric", ...results.map((r) => r.label), ...results.filter((r) => r !== base).map((r) => `${r.label}/${base.label}`)];
  const lines = [`### ${title}`, "", `| ${header.join(" | ")} |`, `| ${header.map(() => "---").join(" | ")} |`];
  let any = false;
  for (const { id, scenario, key } of order) {
    if (only && !only.includes(scenario)) continue;
    for (const metric of rowsFor(scenario, id)) {
      const cells = results.map((r) => summary(grouped.get(r.label).get(id)?.metrics.get(metric) ?? []));
      if (cells.every((c) => c === null)) continue;
      const b = cells[results.indexOf(base)];
      const ratios = results.map((r, i) => [r, cells[i]]).filter(([r]) => r !== base).map(([, c]) => {
        if (c === null || b === null || b.median === 0) return "–";
        const overlap = c.min <= b.max && b.min <= c.max;
        return `${overlap ? "≈" : ""}${(c.median / b.median).toFixed(2)}×`;
      });
      lines.push(`| ${scenario} | ${key} | ${metric} | ${cells.map(cell).join(" | ")} | ${ratios.join(" | ")} |`);
      any = true;
    }
  }
  return any ? lines.join("\n") : "";
}

const out = [];
out.push("| arm | target | env / mode | versions | batches | fatal | errors | ready by timer | screen locked |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const r of results) {
  const batches = r.batches ?? [];
  const info = batches.find((b) => b.info)?.info ?? {};
  const env = Object.entries(r.env ?? {}).map(([k, v]) => `${k}=${v}`).join(" ");
  const mode = r.mode ? `shields=${r.mode.shields} cursor=${r.mode.cursor ? "on" : "off"}` : "";
  const timers = (r.samples ?? []).filter((s) => s.info?.readyVia === "timer").length;
  const locked = batches.filter((b) => b.screenLocked?.before || b.screenLocked?.after).length;
  out.push(`| ${r.label} | ${r.target}${r.playwright ? " +playwright" : ""} | ${[env, mode].filter(Boolean).join(" ") || "–"} | ${info.chrome ?? ""} ${info.electron ? `/ Electron ${info.electron}` : ""} | ${batches.length} | ${batches.filter((b) => b.fatal).length} | ${batches.reduce((s, b) => s + (b.errors?.length ?? 0), 0)} | ${timers} | ${locked} |`);
}
out.push("");
out.push("Times in ms (frames: count; widths: count; restored: 1 = back/forward cache). Median (min–max, n). Ratio = arm median / base median; ≈ = ranges overlap (no measurable difference).", "");
out.push(table("Scenarios", (scenario, id) => (argv.includes("--all") ? [...new Set(results.flatMap((r) => [...(grouped.get(r.label).get(id)?.metrics.keys() ?? [])]))].filter((m) => !LAG.includes(m)) : DEFAULT[scenario] ?? (scenario.startsWith("switch") ? DEFAULT.switch2 : []))));
out.push("");
out.push(table("Main-process event-loop delay (ms past a 10 ms timer) and shell long tasks, during each scenario", () => LAG));
// What the numbers stand on: per arm, the facts that decide whether a row is comparable.
out.push("", "### Conditions", "", "| arm | scenario | key | readyVia | tracker requests loaded (median) | back/forward cache | discarded tabs reloaded | not-restored reasons (first) |", "| --- | --- | --- | --- | --- | --- | --- | --- |");
for (const r of results) {
  const seen = new Map();
  for (const s of r.samples ?? []) {
    const id = `${s.scenario} ${s.key}`;
    if (!seen.has(id)) seen.set(id, []);
    seen.get(id).push(s);
  }
  for (const [id, list] of seen) {
    const [scenario, key] = id.split(" ");
    if (only && !only.includes(scenario)) continue;
    const via = [...new Set(list.map((s) => s.info?.readyVia).filter(Boolean))].join("/") || "–";
    const trackers = summary(list.map((s) => s.info?.trackerLoaded));
    const restored = list.filter((s) => s.info?.persisted !== undefined);
    const reloaded = list.filter((s) => s.info?.reloaded).length;
    const reasons = list.find((s) => s.info?.notRestoredReasons)?.info.notRestoredReasons;
    const reasonText = reasons ? JSON.stringify(reasons.reasons ?? reasons).slice(0, 120) : "–";
    out.push(`| ${r.label} | ${scenario} | ${key} | ${via} | ${trackers ? fmt(trackers.median) : "–"} | ${restored.length ? `${restored.filter((s) => s.info.persisted).length}/${restored.length}` : "–"} | ${list.some((s) => "reloaded" in (s.info ?? {})) ? reloaded : "–"} | ${reasonText} |`);
  }
}
out.push("", "| arm | processes at end (median) | working set MB at end (median) | Shields engine |", "| --- | --- | --- | --- |");
for (const r of results) {
  const b = r.batches ?? [];
  const procs = summary(b.map((x) => x.processes?.count));
  const ws = summary(b.map((x) => x.processes?.workingSetMB));
  const shields = b.find((x) => x.info?.shields)?.info.shields;
  out.push(`| ${r.label} | ${procs ? fmt(procs.median) : "–"} | ${ws ? fmt(ws.median) : "–"} | ${shields ? `${shields.networkFilters} network / ${shields.cosmeticFilters} cosmetic filters, ${shields.lists} lists` : "–"} |`);
}
console.log(out.filter((line) => line !== undefined).join("\n"));
