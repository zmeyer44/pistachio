#!/usr/bin/env node
/**
 * Where a navigation's time goes, per arm: medians of the phases between the milestones the harness records.
 *   node phases.mjs <result.json>… [--scenario nav-cold]
 * Phases (ms): cmd→navStart (the browser's own path before Chromium starts the navigation), navStart→responseStart
 * (network, request hooks before the response), responseStart→commit (main's did-navigate: response hooks, the new
 * renderer's launch, its preload), commit→domInteractive (parse, blocking scripts), domInteractive→DCL (deferred
 * scripts), DCL→ready (the page's API data and two frames), and FCP from the command. Electron arms only for "commit".
 */
import { readFileSync } from "node:fs";

const argv = process.argv.slice(2);
const files = argv.filter((a, i) => !a.startsWith("--") && argv[i - 1] !== "--scenario");
const only = argv.includes("--scenario") ? argv[argv.indexOf("--scenario") + 1].split(",") : ["nav-cold", "nav-warm"];
const results = files.flatMap((f) => { const v = JSON.parse(readFileSync(f, "utf8")); return Array.isArray(v) ? v : [v]; });
const median = (v) => { const s = v.filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const fmt = (x) => (x === null ? "–" : x.toFixed(x >= 100 ? 0 : 1));

const phases = {
  "cmd→navStart": (m) => m.cmdToNavStart,
  "navStart→response": (m) => m.responseStart_fromNavStart,
  "response→commit": (m) => (m.main_commit === undefined ? null : m.main_commit - m.responseStart),
  "renderer launched at": (m) => m.main_procCreated ?? null,
  "commit→domInteractive": (m) => (m.main_commit === undefined ? null : m.domInteractive - m.main_commit),
  "response→domInteractive": (m) => m.domInteractive - m.responseStart,
  "domInteractive→DCL": (m) => m.dcl - m.domInteractive,
  "DCL→ready": (m) => m.ready - m.dcl,
  "FCP (from cmd)": (m) => m.fcp,
  "ready (from cmd)": (m) => m.ready,
};

for (const scenario of only) {
  const keys = [...new Set(results.flatMap((r) => r.samples.filter((s) => s.scenario === scenario).map((s) => s.key)))];
  for (const key of keys) {
    console.log(`\n#### ${scenario} ${key}\n`);
    console.log(`| phase | ${results.map((r) => r.label).join(" | ")} |`);
    console.log(`| --- | ${results.map(() => "---").join(" | ")} |`);
    for (const [name, fn] of Object.entries(phases)) {
      const cells = results.map((r) => median(r.samples.filter((s) => s.scenario === scenario && s.key === key).map((s) => fn(s.metrics))));
      if (cells.every((c) => c === null)) continue;
      console.log(`| ${name} | ${cells.map(fmt).join(" | ")} |`);
    }
  }
}
