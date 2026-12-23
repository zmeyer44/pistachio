# Performance

What was measured about the desktop app's speed on 2026-12-09, what was changed, and how to measure it again. Started from the person's report: "occasionally the browser feels very sluggish and heavy, especially on sites like YouTube … things just take too long to navigate, load, resize", and their goal of being faster than plain Chrome.

Every number here was taken on an Apple M4 with 16 GB, a 75 Hz display at 1×, **with the screen locked** (see §4), against Electron 43.4.1 (Chromium 150) and Chrome 158. A range in brackets is min–max over the runs.

## 1. The switches

A performance change that alters when or how something is drawn, loaded or kept sits behind a switch, so one build can be measured with it on and off.

- **In main:** `perfFlag("name", default)` (`apps/desktop/src/main/perf-flags.ts`).
- **In the shell:** `shellPerf("name", default)` (`packages/shell-ui/src/lib/perf.ts`), which asks main through the preload's `perfFlag`.
- **In the tab preload:** words on the renderer's command line (`apps/desktop/src/main/tab-preload-switches.ts`), so a frame asks nobody.
- **From outside:** `PISTACHIO_PERF`, a comma list: `none` (every switch off), `all`, `+name`, `-name`. Unset, each switch has its default.

| switch | default | what it does | measured |
| --- | --- | --- | --- |
| `quiet-placeholder` | on | A desk window's placeholder stops pulsing while its live page lies over it. | App CPU at rest 18.3 % [13.3–20.5] → 0.7 % [0.6–0.8] of a core, n=3. Playing 1080p60: 20.3–22.8 % → 11.7–11.8 %, n=2 (Chrome 12.0–13.5 %). |
| `overlay-slim-entry` | on | The nine chrome overlay views and the notch picture load their own small entry (`src/renderer/chrome.html`), not the whole shell bundle. | With the next row: memory at rest, one page open, 894 MB [888–895] → 520 MB [516–521], 17 processes → 9, n=3. Alone: 823 → 669 MB. |
| `overlay-shared-process` | on | Eight of the overlays are `window.open` children of the drag view's page, adopted as views (the prompt view's way), so all nine share one renderer. | Nine views 377 → 107 MB. A find bar or notice appears no later (2.1 → 0.7 ms, 2.9 → 1.5 ms, n=14). **The nub's motion with its three views on one thread was not watched on a screen.** |
| `idle-from-hidden` | on | A tab's idle hour starts when its page goes out of sight, not when it was last chosen. | A tab read for over an hour was put to sleep within a minute of being left. |
| `preconnect-typed` | on | The address bar's active row, when its host is one already visited, has its connection opened before ↵. | Cold origin with a 150 ms handshake: response 188 → 38 ms, content on screen 1404 → 1279 ms, n=7–8. |
| `preconnect-press` | on | A pressed link's origin is connected to at the press. | Measured together with `preconnect-hover`: response 190 → 38 ms, content 1403 → 1245 ms, n=7. |
| `shields-inherit` | on | An about:, blob: or srcdoc frame of its parent's origin takes its protections from the parent's isolated world, not from main. | A page of such frames: 11 → 1 synchronous calls per load, load 89.8 → 85.8 ms, n=4. |
| `lean-dom-watch` | on | Shields' hiding watcher reads an element whose own class, id or link changed, not its subtree. | YouTube watch page, 10 s: 50,309 → 12,832 elements walked, n=1. |
| `lean-settings-reads` | on | Hot paths read settings without a deep copy (`SettingsStore.peek`). | 67 ms of copying gone from a resize profile; no change on the scoreboard. |
| `lazy-session-save` | on | The tab session is built once a burst of publishes ends, not for each. | 89 tabs, three loads: 24 → 10 builds, publishing 37–42 → 14–17 ms; load times unchanged. |
| `skip-repeat-nub-frames` | on | A nub frame the same as the last is not applied again. | A resize sweep: 1620 → 900 messages to the views; main's delay unchanged. |
| `shell-direct-mount` | on | The shell is mounted as it is, not through `React.lazy` under a `<Suspense>`. | The window's chrome laid out 863 ms [845–952] → 595 ms [572–681] after the app is started, at a second launch, n=8 (§7). |
| `shell-code-cache` | on | `pistachio-app:` is registered with `codeCache`: V8 keeps the shell's compiled scripts from one launch to the next. | None was kept before (0 KB). At a second launch the shell parses 6 ms in the background instead of 56 and spends ~9 ms less on its thread; the time to the chrome did not change (862 against 863 ms, n=8). 1.2 MB on disk. |
| `switch-live-arrival` | **off** | A chosen tab's live page is shown at once; the motion runs on the frame only. | Click → live page 453 ms [441–481] → 6–10 ms, n=10. **Changes the designed space-switch look; nobody has watched it on a screen.** |
| `desk-resize-hold`, `-shrink`, `-stage` | **off** | A desk page keeps one layout while its window is resized; the view crops it; it is laid out once at the end. | Resizes per gesture 45 → 2, layout 66.8 → 9.2 ms, n=8. **No gain in frame times on the test page, and the page is cropped during the drag**; the final layout lands ~50–100 ms later. |
| `resize-main-geometry` | **off** | On the window's own resize, main places the pages, the nub and the find bar the shell said follow the window, without waiting for the shell's layout. | First new size at the page 28.8 ms [21.8–38.4] → 11.4 ms [6.7–17.7] shrinking and 32.6 → 11.2 ms growing, n=7 (bare Electron 9.2 and 10.6). **Nobody has watched it, and a window that is zoomed, masked, minimized or moving still waits for the shell (§7).** |
| `memory-saver` | **off** | Under memory pressure the heaviest tabs out of sight are put to sleep. | Frees ~126 MB a tab; a slept tab comes back by a 1.5–2 s reload. |
| `preconnect-hover` | **off** | A link pointed at for 60 ms has its origin connected to. | As `preconnect-press`. Off because pointing is not choosing: it shows the person's address to a site they may never have visited. |
| `warm-tab-view` | **off** | One hidden about:blank view with a web tab's exact preferences is kept in the Profile in use; the next new http(s) tab is made on it. | New tab, command → commit 70.3 ms [57.5–94.5] → 19.2 ms [6.2–23.2], n=14 (bare Electron 57.8). Costs 17 MB at rest, and about 7 ms on a response that takes 120 ms, for a reason not found. |
| `prerender-typed` | **off** | A typed, visited address held in the bar for 250 ms is loaded hidden and swapped into the tab on ↵. | ↵ → page shown by main 3.4 ms [2.7–5.3], against 1238 ms [1227–1377] to a ready feed without it, n=8; ↵ before it is ready is never slower. **Costs:** it holds 79–207 MB while it waits (freed after 15 s unused), Back after a swap is slower (1828 against 956 ms), and sessionStorage from before the swap is gone on Back. The first frame after the swap could not be read under the lock. |
| `tab-trim`, `tab-freeze`, `switch-prewarm*`, `switch-prewake`, `preconnect-learned*`, `lean-page-publish`, `desk-resize-reflow`, `overlay-code-cache`, `overlay-background-throttling` | off | Built, measured, no gain. Kept for measuring again. | — |

`PISTACHIO_TAB_PRELOAD_PROBE` and `PISTACHIO_PERF_PROBE` are measuring aids. The first is heard only under `PISTACHIO_E2E=1`: its words can leave a page's protections out.

## 2. Where the app stood

Pistachio (real Shields lists), bare Electron (the same binary, a minimal tabbed window) and Chrome, n=4 rounds, arms interleaved.

| operation | Pistachio | bare Electron | Chrome | whose gap |
| --- | --- | --- | --- | --- |
| Back, page shown again | 510 ms | 516 ms | 6 ms | Electron: no back/forward cache |
| Cross-site navigation, response → commit | 42–47 ms | 42–47 ms | ~3 ms | Electron: no renderer waiting |
| Light page ready | 73 ms | 70 ms | 19 ms | the same |
| Content page ready (feed / watch / article) | 1052 / 1015 / 1010 ms | 1064 / 1020 / 1011 ms | 946 / 963 / 943 ms | none: the page's own scripts |
| Tab chosen → live page shown | 446–454 ms | 0.3–0.4 ms | — | Pistachio: the switch's motion |
| Window resize, first new size at the page | 27–38 ms | 7–12 ms | 6–12 ms | Pistachio: sizes go through the shell |
| Scroll | 75 fps, no frame over 16.7 ms | the same | the same | none |
| Memory at rest, no page | 695 MB | 85 MB | 231 MB | Pistachio: its own renderers |

## 3. What was ruled out

Each of these was a suspect and was measured, so it need not be chased again without new evidence.

- **Main's thread.** 92–99 % idle through load, scroll, video and rest with nine tabs. A window resize is the exception: it keeps it 98 % busy (delay p99 31 ms), about 3 ms a step in native `setContentSize` plus seven `setBounds`.
- **Shields' request path.** The cost is Electron's request proxy once any `webRequest` listener exists (51 µs a request with none, 130 with the upload policy alone, 169 with Shields); narrowing the filters does not skip it. A blocked tracker costs 39 µs, and a feed loads 58 resources instead of 106.
- **The tab preload.** It adds 34–58 ms to a load. The piece worth having back is the top frame's synchronous call to main, 4–11 ms of waiting on main's queue at commit; main's own answer takes 0.1 ms.
- **The GPU path.** Everything is hardware accelerated; no Chromium switch helps. Rounded corners, the transparent window, glass, the overlay views and the desk's zoom add nothing measurable to video.
- **Hidden tabs.** A hidden view costs 0.2–0.3 % CPU and decodes no video. Freezing one saves no memory.
- **Making the overlays lazy.** Once they share a renderer each costs about 9 MB, and opening one on demand takes 38 ms; the nub's views cannot wait at all.
- **Chromium's own accelerators.** This Electron refuses the back/forward cache (`BackForwardCacheDisabledForDelegate`) and speculation-rules prerender (`PreloadingUnsupportedByWebContents`); feature flags change neither. Electron 44.12.2 and 45.7.0 refuse both in the same words. Speculation-rules *prefetch* is not refused, in 43 either: over HTTPS a same-origin link a page prefetched loads in 4–21 ms against 156–175 ms (150 ms at the server), with a Profile's partition, Shields' listeners and the tab preload in place. That is the page's to ask for, and it already works.
- **A spare renderer.** The 42–47 ms between response and commit is a renderer process starting (about 35 ms to its main, 6 ms of start-up, the first frame and the commit on top). Chrome hides it with a spare process: 3.1 ms with one, 32 ms without. Electron 43 puts `SpareRendererForSitePerProcess` in its own disabled features, and no switch brings it back (Electron 44 does keep one: §7); a hidden view that never navigates has no process, and a warm view's process is never handed to another view. So only a view that itself becomes the tab helps (`warm-tab-view`), and a navigation inside a tab cannot be helped.

## 4. Measuring again

`scripts/perf-bench/` holds the harness: the same workloads in Pistachio, bare Electron and Chrome, arms interleaved round by round, driven from inside main with no Playwright and no DevTools on the pages (`bench/README.md`). Its own queue, `bin/heavy [--solo] <command>`, keeps two measurements from overlapping.

```sh
cd scripts/perf-bench/bench
node run.mjs --solo --app ../../../apps/desktop --arm off:pistachio:PISTACHIO_PERF=none --arm on:pistachio --runs 5 --out-dir ../results/onoff
node compare.mjs ../results/onoff/off.json ../results/onoff/on.json
```

Traps that cost time:

- **Playwright keeps hidden pages "visible"** (its focus and visibility emulation). Anything about a page out of sight must be measured from a probe loaded into main with `NODE_OPTIONS=--require`.
- **A locked screen occludes every window.** First paint then lands in one of two buckets about 230 ms apart, and a page shown again waits about a second for its first frame, in Chrome too. Use `--disable-backgrounding-occluded-windows` in every arm, and trust commit, `DOMContentLoaded`, the site's ready mark and main's own times, not paint times.
- **`PISTACHIO_E2E=1` is not the app a person runs.** Shields have no lists without `PISTACHIO_SHIELDS_FETCH=1`, and the pointer watch is off without `PISTACHIO_E2E_CURSOR=1`.

## 5. Not done

- Nothing here was watched on an unlocked screen: frame times, the first frame after a switch, and WindowServer's share are unverified.
- Tab Tidy still reads the old idle clock (`lastActiveAt`).
- A page's stills are still encoded on main's thread at a switch (13–15 ms).
- YouTube's frame answer carries 35 scriptlets, five of them twice.
- `prerender-typed` left open: after a swap the find bar's ↵ starts again at the first match, an address that answers as a file has already been requested, and Shields' site-wide total counts prerenders nobody used. Its swap was not checked against the desk's stacking and masks, or with `warm-tab-view` on at the same time.
- `resize-main-geometry` was not watched, and was measured with `setSize`, not a person's drag. Not checked: the find bar's place under it (only its time), a layout whose insets change with the window's width, native fullscreen.
- The chrome views' own entry (`chrome.tsx`) still mounts through `React.lazy`, with the same 300 ms hold as the shell had. Whether a view shown for the first time waits on it was not measured.
- Main's own bundle is compiled from source at every launch. Node's compile cache took app-ready from 287 ms [284–290] to 252 ms [248–257], n=10, for 2.9 MB; it needs a small entry that loads before the bundle and was not tried in a packaged app.
- A chrome view's page that shares the renderer stays a visible page while its view is hidden and while the window is minimized (`requestAnimationFrame` at the display's rate). Nothing in the views animates at rest, so today it costs nothing; an animation left running in a hidden one would cost about 1 % of the GPU and 2–3 % of a core for as long as it ran.
- `warm-tab-view` does not let its view go under memory pressure, and was not tried with a proxied Profile or a link a page opens in a new tab.

## 6. A second review

Another model (Codex, `gpt-6.2-astra`) reviewed the branch against `main` and was asked three things: which "cannot be done" findings are wrong, what is unsafe in what is on by default, and what was missed. Every claim was checked against the code, a test or a run before anything was changed.

**Held, in what is on by default — fixed.**

| switch | what was wrong | now |
| --- | --- | --- |
| `preconnect-press` | Every mouse press over a link warmed its origin: the press that opens the context menu told the site of a visit that never came. It also ran with its own switch off while `preconnect-hover` was on. | Only a press that follows the link (main button, ⌘/⇧ with it, middle), under its own switch. |
| `shields-inherit` | A page handed down the answer it got at its start: a frame it made after Global Privacy Control, fingerprinting or an exception changed was answered as of the page's load. (Red in `shields.spec.ts` on the build before.) | Main tells every open document when its answer would be another; from then on its frames ask main. A frame made in the instant before that word arrives still takes the old answer — as its parent, which it can script, has. |
| `idle-from-hidden` | A desk window minimized or covered lost its hide time at every sweep and was counted from when it was last chosen once the desk was left: asleep at once. | Its clock runs from the last sweep at which the desk still held it. |
| `skip-repeat-nub-frames` | Nothing put the glass under the nub again when the veil came or went with the nub unchanged. | Put again on every veil change. |
| `preconnect-typed` | The clipboard's "Paste and Go" row warmed whatever was copied; a tab named and gone fell back to the Profile in front. | The clipboard's row warms only a visited host; a gone tab warms nothing. |
| `overlay-shared-process` | One renderer for nine views: a crash, or one failed open, takes all nine until the app restarts, and nothing brought them back. | A renderer that dies is replaced and the nine pages are opened in it again: 249 ms, measured by killing it. A page that has not opened in 10 s gets a renderer of its own. After three recoveries in a minute the views are left down. Red on the build before in `chrome-view-recovery.spec.ts`. The nub's picture and the prompt view, renderers of their own, are still not brought back. |

**Held, behind switches that are off — fixed:** `prerender-typed` read Shields' refusal as consent (`?? url`), swapped in a page whose server had not answered after five seconds (a download or a 204 would have left the tab empty), and loaded an address after the bar had let go of it; `preconnect-learned` cleared what it had learned half a minute late, for the wrong Profile if it changed meanwhile, and not at all in a launch with the switch off; `tab-freeze` with `switch-prewarm-shown` showed a frozen page; `desk-resize-hold` left the window across a seam laid out at the drag's size when the dragged window closed mid-drag.

**Held, not fixed — each stands between its switch and "on":**

- `prerender-typed` runs a page with the Profile's cookies before ↵, judged safe by the words in its address. A one-time link need not contain any of them, and the page cannot tell it is being loaded ahead (`document.prerendering` is Chromium's own prerender, which Electron refuses). This is the design, not a bug in it: the honest form of this switch is a preconnect.
- Its swap gives the page being left one second to answer its `beforeunload` and goes on without an answer. Chromium's own navigation does the same with a renderer that does not answer; that was not verified here.
- A permission asked by the page loaded ahead is kept for the swap and replayed under whatever address the page has by then; the history joined across a swap is lost when the tab sleeps, is duplicated or reopened; Back across a swap chooses the tab again after a newer choice.
- `warm-tab-view`: a refresh of the tab while its first response is still coming may write `about:blank` over the address it is going to, and a session saved then would not restore it. Not reproduced.

**Did not hold.**

- *Typed guesses use every Profile's recents.* They do, and it does not matter: the connection is opened from the session ↵ would load in, so it shows the site nothing ↵ would not. The visited-host rule exists to keep a half-typed name from reaching somebody else's server.
- *A srcdoc frame a page makes by script may get no protections* (left open in §5 until now). Probed: a parser-made frame, `srcdoc` set before and after `appendChild`, `document.write` into a blank frame, a blank frame read from its parent, and `innerHTML` all report Global Privacy Control and the page's own canvas noise from their first script, with the defaults and with `PISTACHIO_PERF=none`.

**The harness (`scripts/perf-bench`) — fixed.** Bare Electron kept one profile across every round while the other arms started empty (so §2's bare-Electron column had a warm cache: the bias runs against Pistachio, and the "no gap" rows stand); `--connect-delay` ran from the first request, not the socket's connect (the preconnect numbers in §1 came from the navigate work's own copy of the site, which did it right); a run reused whatever server was listening, whatever its latency; Chrome had no watchdog; the probe's CPU per process kind could come out negative when a renderer went mid-window.

## 7. Three experiments the review ranked

Run the same day. Each was measured in turns of its own, arms interleaved, the screen locked.

### Main places the pages on a resize (`resize-main-geometry`, off)

§2's resize gap is one hop. Pistachio sets a page's bounds only after the shell has heard of the new size, laid out and said so; bare Electron sets them inside the window's own `resize`. macOS holds main's thread 0–20 ms before each commit, in bare Electron too, and when the shell's word lands behind that, the page misses the commit. With the switch the shell sends, with each layout, the size it was made for and how each resting window's box follows the window; on a resize main carries the boxes to the new size itself, and a late layout made for an older size is carried the same way.

Milliseconds from `setSize`, median [p10–p90], 840 steps an arm:

| hop | off | on | bare Electron |
| --- | --- | --- | --- |
| the page's `setBounds` | 3.1 [2.4–16.7] | 0.7 [0.7–0.9] | 0.7 |
| the page's `resize` event | 15.6 [6.8–28.7], 9 steps never seen | 7.8 [3.6–12.7], none missed | 7.7 [2.7–12.8] |

- The nub's views and the find bar follow in the same turn (0.8 ms, from 3.0 and 2.8).
- A unit test holds main's carried box equal to the engine's next layout, to the pixel. In the app the shell's later word changed no box in 840 steps.
- Frame times are the same with it on and off. Settle time and main's delay improve, inside each other's ranges.
- **Still waiting for the shell:** a window that is zoomed (any desk of several windows under the default Fit), masked, minimized, growing, held, moving or closing; the Glance; the media preview; the bookmark toast; the prompt view.
- **Why off:** nobody watched it, and a layout whose insets change with the window's width would put a page one frame wrong until the shell corrects it.

### A renderer waiting, in Electron 44 (not built)

§3's "no switch brings it back" is true of Electron 43 only. Electron 44.12.2 and 45.7.0, started with `--enable-features=SpareRendererForSitePerProcess`, keep one renderer waiting and hand it to the next cross-site navigation or new tab. Plain sandboxed tabs, n=8 an arm:

| | response → commit | command → `domInteractive` |
| --- | --- | --- |
| Electron 43 | 46.6 ms [43.4–49.8] | 57.0 ms [48.3–58.9] |
| Electron 44, the feature on | 5.1 ms [4.2–5.4] | 19.1 ms [16.5–19.8] |
| Electron 45, the feature on | 3.5 ms [1.2–4.7] | 11.3 ms [4.6–15.7] |

Unlike `warm-tab-view` it covers a navigation inside a tab. In Pistachio as it is, on 45, the spare was there and was used 0 times in 6: two of a tab's preferences disqualify it.

- **Any `additionalArguments`.** Every human tab, sign-in popup and Glance carries the tab preload's words there (`tabPreloadArguments()`). With those words taken off (`PISTACHIO_PERF=-lean-dom-watch,-shields-inherit`) the app used the spare in 4 navigations of 6: response → commit 5.4 ms [2.4–6.6].
- **`disableBlinkFeatures`.** Agent tabs and the Glance turn WebAuthn off that way.
- The partition, the preload, `nodeIntegrationInSubFrames`, spellcheck, Shields' blocking listeners, extensions' preload scripts and `javascript: false` do not disqualify.

A spare belongs to one session and follows whichever started a renderer last: the two misses of six came after the shell's own session had started one, and two Profiles taking turns never got it. It costs 13.8 MB.

What it would take: Electron 44 (macOS 13 or later; the native modules load unchanged; Playwright drives it), the feature switch, the preload's words carried some other way, and another way to keep WebAuthn from agent tabs. A new Electron binary is a new keychain identity: on this machine the app hung at start in `SecItemCopyMatching` until given `--use-mock-keychain`, with the screen locked and no one to answer. Electron 45 would also need three repairs: the prompt view's `window.open` child loses its unsandboxed opener, tab capture is reported as `display-capture` (the desk's live picture and live share would be refused), and the synchronous `safeStorage` calls are deprecated.

Electron 43.5.0's request bypass (resources no longer wait on main's thread) applies only to a session with no blocking `webRequest` listener. Shields has one in every Profile: tabs gain nothing.

### The shell's start (`shell-direct-mount`, `shell-code-cache`, on)

The code cache was never in use: Chromium keeps none for a custom scheme unless it is registered with `codeCache`, whatever `v8CacheOptions` asks. With it the shell's scripts are no longer compiled at every launch, and the launch is no faster for it: the time went somewhere else.

The shell's root was a `React.lazy` under a `<Suspense>`. React 19 commits the empty fallback and then holds the content back until 300 ms after it, so reveals do not flash: at every launch and reload both the shell and main sat idle about 280 ms with the window up and empty. Mounted as it is, the chrome is laid out at 595 ms instead of 863 ms; at a first launch main's own `window.show()`, at about 600 ms, is then the limit.

The chrome views' pages are loaded from `file:`, which keeps no code cache either. Served from the app's scheme (`overlay-code-cache`) their background parsing falls from 63 ms to 1 ms and nothing shows sooner; off, because their origin changes for no time gained. Throttling them in the background (`overlay-background-throttling`) changes nothing at rest.

### Found on the way

- **A load that overtakes a page still loading was told as a failure.** `loadURL` rejects the new load with -3 and no name when the page it overtakes had committed and was still loading; the controller knew an overtaken load by its name alone. The shell's navigate was refused, though the page loaded. Sharing one renderer among the chrome views brought the shell up soon enough for `smart-find.spec.ts` to fall into it two runs in three; known by its number as well now.

### What is left of the review's list

- **Show a live tab at once** (`switch-live-arrival`): built, 453 → 6–10 ms. It waits for someone to watch the space switch with it on.
- **Shields' answer pushed with the document's commit**, instead of asked for by the frame: needs a patch to Electron.
- **The owner's own complaint, on a screen that is on:** a cold article's first paint was 361 ms against Chrome's 101 ms, and the defaults did not move it.

## 8. What breaks, and the sidebar's rows (2026-12-22)

A third review — four readings of the code by area, a second by Codex, and probes of the built app — looked for what §1–§7 could not have found. Their benches run with `PISTACHIO_E2E=1`, which leaves the account's services off: nothing a signed-in account does (sync, the session's restore point, the polls) is in any number above. What follows was built; what was found and not built is at the end.

**Main waited for good, or left itself behind.**

- *A picture of a page with no document.* Electron's `capturePage` never settles on a page that has committed no document — one still waiting on its server, or whose address was a file. The address bar, the menus and the tab switcher show once the pages beneath are pictured, so ⌘L over such a tab did nothing (probed: not up after 8 s). Every picture main takes is now `pictureOf` (`page-picture.ts`): none is asked of a page with no document, and none is waited on past 1 s where somebody is waiting, 2 s where nobody is.
- *A window closed and opened again.* On macOS the app outlives its window; the next window's controller met the same persisted sessions still carrying the last one's `will-download` and passkey listeners, which answer for a controller with no tabs. Probed: the second window's download came back `cancelled`. A controller now takes its listeners off what outlives it (`#lasting`), the read-aloud service's among them.

**Tabs in neither file.**

- *Filed, then written.* Tidy and a closed space took tabs out of the session (saved 120 ms later) and then filed them in the archive (saved 150 ms later): 30 ms and more with the tabs in neither file. The archive now writes what it is given at once, and Tidy files what it has closed before it commits the session or waits on anything.
- *One tab restored into a full Profile* (200 tabs are read back) was reported restored, its entry spent, and gone at the next launch. It is refused as a space is, and its entry kept.
- *The files themselves* (`durable-file.ts`: the session, the Profiles, the archive, the spaces away, the shelf). Flushed before the rename, where nothing was; the file replaced kept as `.bak`; a file that cannot be read set aside as `.unreadable` and the `.bak` read in its place and put back as the file, so the launch after reads the same. What a person removes from the archive, or forgets of it, is saved with no copy kept (`forget`): the `.bak` would otherwise hold it, and a file gone bad bring it back. The startup QUIC decision asks the same file the Profile store will read, backup included. Until now an unreadable list of Profiles became the default Profile alone, and the session's next save dropped every other Profile's tabs.

**Work for nothing.**

- *A page being read* reported where it was scrolled to every 600 ms, and for a signed-in account each report rebuilt every Profile's session, wrote it and published all of it, sealed, to the other devices. What is typed still saves at once; a scroll alone asks for a save at most every 5 s (`SCROLL_SAVE_DELAY_MS`) and otherwise rides with the next one.
- *The sidebar's rows.* The list is drawn for every publish of the tabs — nine for one page's load — and handed each row new handlers, so every row was drawn again each time. With 41 tabs, twenty loads of pages not in front:

| The shell's thread, 20 background loads, 41 tabs | Before | Rows memoized |
|---|---:|---:|
| Tasks | 1,087 ms | 575 ms |
| Script | 545 ms | 137 ms |
| Garbage collection | 58 ms | 4 ms |

  One run each, by CDP's clocks and a 200 µs sampling profile, on the built bundle. What is left is mostly not script: 305 ms outside it, the snapshot's arrival among it.

**Measured and left alone.** At rest main and the shell say nothing to each other (0 messages in 10 s, with 1 tab or 41). The shell does not leak (nodes and listeners flat after a collection across 60 switches and 20 loads). The address bar's wait for its pictures is 43–59 ms over one page (106 the first time).

**Found and not built.** A Profile's 201st tab is dropped at the next save (the restores above are guarded; opening one is not). The shell window has no recovery from a crash, a hang or a load that fails. Links from other apps wait on each page's load before the window comes forward. The desk pictures hidden pages on its timers at rest (44 captures in 32 s for a space of 12 tabs) and never lets go of a closed tab's picture. Watchtower's process runs while Watchtower is off (63 MB at launch). A streamed reply resends the whole conversation every 40 ms. Each synced bookmark rewrites the library. The other stores still write unflushed.
