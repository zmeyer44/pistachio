# bench — Pistachio vs bare Electron vs Chrome

The browser-speed campaign's yardstick (`scoreboard`). One command runs the same workloads in up to N "arms" — Pistachio
(any build, any env), bare Electron (the same Electron binary, no Pistachio code) and Google Chrome — interleaved, each
launch under the machine lock, and writes JSON; `compare.mjs` turns result files into markdown tables.

```sh
PERF=<repo>/scripts/perf-bench            # the harness folder: bin/heavy (the queue), site/, bench/; results/ and tmp/ appear in it
APP=<repo>/apps/desktop                    # built: (cd $APP && $PERF/bin/heavy pnpm build)

# one arm (the brief's form)
node $PERF/bench/run.mjs --target pistachio --app $APP --env PISTACHIO_PERF=none --scenarios nav,back,switch,resize,scroll --runs 7 --out off.json

# several arms, interleaved round by round (A B C, B C A, C A B …) — the right way to compare
node $PERF/bench/run.mjs --app $APP --arm on:pistachio --arm off:pistachio:PISTACHIO_PERF=none \
     --arm electron:electron --arm chrome:chrome --runs 7 --out-dir $PERF/results/x/

node $PERF/bench/compare.mjs $PERF/results/x/off.json $PERF/results/x/on.json $PERF/results/x/electron.json $PERF/results/x/chrome.json
```

`--arm label:target[:K=V;K=V…]`, target `pistachio | electron | chrome`. The env goes to that arm's process (for
Electron targets: `PISTACHIO_PERF=…`, anything else). `--app` is the `apps/desktop` folder of a BUILT checkout (its
`out/` runs; its `node_modules/electron` is also the bare-Electron binary).

Options (defaults in brackets):

| option | meaning |
| --- | --- |
| `--scenarios` [`nav,back,resize,scroll,switch`] | which scenarios (always run in that order; `switch` opens tabs, so it is last) |
| `--runs` [7] | rounds; each round = one fresh launch (fresh profile) of every arm |
| `--pages` [`feed,watch,article,light`] | pages for `nav` |
| `--viewport` [`1280x800`] | the page's CSS viewport each target's window is sized to (measured, then corrected) |
| `--shields` [`lists`] | Pistachio only. `lists`: real public filter lists (`PISTACHIO_SHIELDS_FETCH=1`, from a seed fetched once, see below); `none`: the e2e default (Shields on, no lists); `off`: Shields switched off in settings |
| `--cursor` [`on`] | Pistachio only: the OS-pointer watch (`PISTACHIO_E2E_CURSOR=1`), as outside a test |
| `--playwright` | launch Electron arms through Playwright's `_electron` (attached to every page, as the e2e suite is) — to see what Playwright costs; for one arm only, give it `BENCH_PLAYWRIGHT=1` in its env |
| (per arm) | `BENCH_SHIELDS=lists\|none\|off` and `BENCH_CURSOR=on\|off` in one Pistachio arm's env override `--shields` / `--cursor` for it, e.g. `--arm noshields:pistachio:BENCH_SHIELDS=off` |
| `--when-unlocked` | before each round, wait (up to `--unlock-wait-min`, 120) for the screen to be unlocked (for `switch`) |
| `--dsf N` | `--force-device-scale-factor=N` for every arm (this Mac's display is 1×; a Retina laptop is 2×) |
| `--switch ARG` | extra Chromium switch for every arm (repeatable) |
| `--switch-tabs` [`2,6`], `--switch-count` [6] | tab counts for `switch`, switches per count |
| `--scroll-ms` [5000], `--resize-steps` [30] | |
| `--refresh-ms` [13.33] | the display's frame interval, for "dropped frames" (this Mac: 75 Hz) |
| `--query` | extra query for the site's pages (e.g. `ads=0`, `n=300`) |
| `--latency ms`, `--video file` | passed to the site server |
| `--port` [8801] | the site's port (the scoreboard's) — the harness starts and stops `$PERF/site/server.mjs` itself |
| `--solo` | take each round's turn ALONE on the machine's queue (`heavy --solo`): for a series you will publish. Without it a round is a shared turn (fine for checking the harness, not for numbers) |
| `--no-lock` | do not take `$PERF/bin/heavy` (only for a quick look; numbers taken so are not comparable) |
| `--prime-shields` | (re)fetch the Shields seed now |
| `--chrome PATH` | another Chrome binary |
| `--out file` / `--out-dir dir` | one JSON (an array if several arms) / one `<label>.json` per arm |

`BENCH_VERBOSE=1` prints the driver's progress.

## How it measures

**Drivers — no Playwright, no DevTools on the pages.** Electron arms are driven from *inside their own main process*:
`electron/probe.cjs` is loaded with `NODE_OPTIONS=--require` (into Pistachio's main, or into the empty `electron/bare`
app) and runs `lib/scenarios.mjs` over Electron's APIs. In Pistachio every command goes the app's own way, through the
shell's `window.pistachio` API (what the address bar, the tab list and the back button call): `navigate`, `goBack`,
`goForward`, `selectTab`, `createTab`, `updateSettings({layout:{sidebar}})`; window resizes are `BrowserWindow.setSize`
(what a drag of the window's edge does). Bare Electron is a minimal tabbed browser built by the probe: a window, one
`WebContentsView` per tab filling the content area (`setBounds` on `resize`), the others `setVisible(false)`. Chrome is
launched with a throwaway profile and driven over `--remote-debugging-pipe` (`lib/chrome.mjs`): the browser's own
commands (`Page.navigate`, `Page.navigateToHistoryEntry`, `Target.activateTarget`, `Browser.setWindowBounds`,
`Input.dispatchMouseEvent`) and `Runtime.evaluate` to read the page; no CDP domain is enabled on any page.

**Clocks.** Every interval ends in the page's own timeline (Navigation/Paint Timing, LCP, the site's `bench-ready`
mark, rAF timestamps, `pageshow`/`visibilitychange`/`resize` event times) and starts at the command, in the driver's
clock (`performance.timeOrigin + performance.now()` in main, or in the harness for Chrome). The page clock is mapped to
the driver's with an offset measured right after the interval (best of 5 eval round trips; error ± rtt/2, recorded as
`clockRtt`, typically < 1 ms). Polling (50 ms; 20 ms for `switch`) only decides *when* to read, never *what* is read.

**Scenarios** (`samples[].scenario` / `key`):
- `nav-cold` / `nav-warm` × page: the tab is first sent to `http://localhost:8801/light` (another site, so the measured
  page gets a fresh renderer), then for cold the browser's HTTP and code caches are cleared and the server drops every
  idle connection (`/__drop`); warm is the next visit (cache and connections warm). Metrics from the command:
  `cmdToNavStart` (command → the browser's navigation start: the app's own path before Chromium starts), `responseStart`,
  `fcp`, `lcp`, `dcl` (DOMContentLoaded end), `ready` (the site's `bench-ready`: scripts run, API data in, two frames),
  `load` (load event end); the same from navigation start as `*_fromNavStart`; Electron arms also `main_start` /
  `main_commit` / `main_finishLoad` (main-process navigation events). `info.trackerLoaded` = tracker requests that
  reached the network (resource timing), `info.readyVia` must be `frame`.
- `back`: `/feed` → click a card (renderer-initiated) → `/watch` (`key: click`), then history back and forward through
  the browser's own command. `restored` = 1 when the back/forward cache brought the same document back (persisted
  `pageshow`); `showFromCmd` (pageshow) and `frameFromCmd` (first rAF after it); when not restored, the new load's
  milestones and `info.notRestoredReasons`.
- `switch2` / `switch6`: 2, then 6 tabs (feed / watch alternating, each loaded in front); 6 switches each, round robin
  (always to the tab hidden longest). `visibleFromCmd` = the page's `visibilitychange` → visible; `frameFromCmd` = its
  first rAF timestamp after that; `mainShowFromCmd` (Electron arms) = main's `setVisible(true)` on its view. In
  Pistachio this is Home tabs (each a space of its own): the desk's passing (Bloom/Matched) is part of the time.
- `resize`: with `/feed` shown, 30 window sizes 16 ms apart (as a drag), `shrink` (−360 px wide) then `grow` back.
  `settleFromLastCmd` = last size change the page saw − last command; `firstChangeFromCmd`; `distinctWidths` = layout
  widths the page saw (of 30 asked); frame intervals (rAF) and long tasks during the sweep; Electron arms also count
  main's `setBounds` on the page's view and any hide of it (`viewHidden`).
- `sidebar` (Pistachio only, its own scenario): `layout.sidebar` whole → rail (`key: rail`) → whole, same metrics.
- `scroll`: `/feed`, a wheel event (100 px down, precise deltas) every 16 ms for 5 s at the viewport's centre. rAF
  frame-interval distribution (p50/p95/max, % over 16.7 and 50 ms, dropped frames at the display rate), long tasks,
  pixels scrolled. rAF measures the page's *main-thread* frames; compositor-only scrolling can stay smooth while it drops.
- `mainLag_*` (Electron arms, every scenario): `perf_hooks.monitorEventLoopDelay` (10 ms resolution) over the scenario's
  measured interval, reported as delay past the 10 ms (p50/p99/max). `shellLongTasks/Ms` (Pistachio): long tasks in the
  shell renderer over the same interval.

**A locked screen.** While the Mac's screen is locked every window is occluded. With
`--disable-backgrounding-occluded-windows` (on in every arm) visible pages keep drawing at the display's rate, so `nav`,
`back`, `resize`, `scroll` and `sidebar` measure normally (checked: rAF at 75 Hz, `readyVia: frame`). But a page whose
view is *shown again* (a tab switch) gets its first frame and its `visibilitychange` ~1000 ms after the show, in bare
Electron and in Chrome alike (measured; not the MacWebContentsOcclusion feature). So run `switch` with `--when-unlocked`;
every batch records `screenLocked` before and after.

**Pistachio's mode.** `PISTACHIO_E2E=1` is the only way to start it without an account, and it turns real features
off. The harness turns back on what touches page speed: real Shields lists (`--shields lists`, default:
`PISTACHIO_SHIELDS_FETCH=1`; the engine is checked to be ready with >1000 network filters before anything is measured)
and the pointer watch (`--cursor on`). Still off under E2E (not measurable here): the account, sync, cloud, egress
proxy/gateway, the agents, onboarding. Watchtower, extensions, the desk and everything local are on. Recorded in each
result's `mode`.

**Shields seed.** Fetching the public lists in every fresh profile would cost a download per launch, so the first
Pistachio `lists` run starts the app once with `PISTACHIO_SHIELDS_FETCH=1`, waits for the engine, and keeps
`<profile>/shields` as `$PERF/tmp/scoreboard/shields-seed`; every launch then starts from a copy (the cached engine
loads in milliseconds, lists are fresh so nothing is fetched). `--prime-shields` refreshes it.

**Switches common to every arm:** `--host-resolver-rules` (the site's `/hosts`), `--disable-backgrounding-occluded-windows`
(a window covered by another app's keeps drawing; it does not change a visible window). Chrome also gets
`--use-mock-keychain --password-store=basic --no-first-run --no-default-browser-check --disable-search-engine-choice-screen
--disable-component-update` and the optimization-guide downloads off (a throwaway profile must not download models onto
this disk).

**Cleanliness.** Profiles live in `$PERF/tmp/scoreboard/prof-*` and are deleted after each launch; the harness refuses to
start a browser with < 1500 MB free. Each launch is killed by its own pid after a watchdog.

## Output

`{ label, target, env, mode, plan, batches: [{ run, info, errors, fatal?, durationMs, screenLocked, processes }], samples: [{ run, scenario, key, metrics, info }] }`
— all times in ms. `batches[].info` has versions, window/content bounds, scale factor, refresh rate, whether the OS
cursor was over the window, Shields' engine size; `processes` = process count and working set at the end (Electron arms).
