# Performance and online reliability pass

Baseline: `79ca4f32` on `futa0.5-online` and `live`, 13 November 2026.
Working branch: `perf/mobile-rendering-power`. Other agents' unfinished visual work is excluded.

## Acceptance and measurement

Preserve appearance, normal animation timing, rules, saves/replays and authoritative deadlines.
Measure before/after with the same fixtures. Never infer physical battery/thermal performance from
software rendering. Application rAF gaps are not displayed frame times. A sphere with 3,000 claimed
tiles does not expose all 3,000 faces simultaneously; report that distinction.

| Scenario | Evidence / acceptance |
| --- | --- |
| Idle board and menu | Passive rAF/timer/GL counters, long tasks, CDP main-thread metrics |
| Ten animated moves | Actual legal human actions and the production opponent worker, normal timing |
| Six complete offline games | One document, deterministic fresh positions, retained heap after GC, actual DOM/listeners, animations/canvases |
| Planet navigation cycles | Warm-up versus retained resources after repeated entry/exit |
| Drag and zoom | Same scripted gestures, geometry reads, draw/upload counts and submitted pixel bounds |
| 3,000 claimed tiles | Real planet cell IDs/topology, fixed ownership fixture, no backend writes |
| Hidden, pagehide and resume | No unnecessary drawing/socket heartbeats, exact animation recovery |
| Pairing and Blitz | Two authenticated clients, both directions, existing games/parked searches, interruption, notification failure and stale response cases |
| Regressions | Full typechecks/unit tests, required builds/assets, relevant browser and database suites |

Test scripts are under `web/e2e/performance-{lifecycle,offline-soak}.ts` and the existing online
journey suites. `helpers/activity-probe.ts` does not schedule its own idle frames or read back GPU
pixels. Resource counts use CDP, not an add/remove-listener approximation that misses AbortSignal
cleanup. Full visual/pixel checks are separate from performance windows.

## Confirmed findings so far

- The globe was still building a hidden legacy SVG map. With 3,000 claimed cells the mobile
  fixture retained a median 10,447 DOM nodes and 3,958 actual listeners. The candidate retains
  2,818 nodes and 430 listeners. Desktop: 10,415/3,947 becomes 2,814/430. The flat channel keeps
  its renderer; the globe retains its existing data, materials, geometry, camera and controls.
- Free-tile actions now derive availability from world data rather than the hidden SVG's classes.
  Preserve both the current `growAnywhere` capability and older servers' seen/adjacency rules.
- The settled Planet already requests zero frames and uploads no textures. Preserve that behaviour.
- In the initial mobile drag sample the renderer read the same panel twice per frame and queried
  three unchanged shader attribute locations per draw. Both are invariant work.
- The full-screen WebGL canvas shades outside the CSS-clipped Planet window. Limit rasterisation to
  the visible crop without changing viewport, resolution, projection, geometry or iris timing.
- Ten human actions in the initial offline run caused 216 canvas dimension assignments, including
  45 assignments of an unchanged dimension. The LED repeatedly bakes the same captions. A bounded
  exact-pixel sprite cache and explicit clearing can reuse those resources without changing art.
- The notification socket continued heartbeat work while hidden and could exhaust its retry budget
  without an immediate recovery on returning online. A known disconnect did not re-arm the inbox's
  slow connected-channel timer immediately. Cover these with transport and center tests.
- The invitation gesture gate tracked only a boolean. A lost pointer-up outside the app could leave
  it blocked; multitouch also cleared it too early. Track held pointers and clear on blur/suspension.
- Two already parked searches belonging to players who share a game bypassed shared-game
  continuation. The regression fails on the baseline and passes with a common atomic continuation
  path in both storage adapters. Never delete or duplicate their real shared game.
- A fresh Find could reopen an old, unmoved game created by an earlier Find. Fresh requests now
  explicitly opt out of arbitrary resume; search heartbeats carry their own match ID. Omitted
  fields preserve old-client behaviour. Membership is checked by the storage query, never trusted
  from that ID. The waiting page listens to the existing activation broadcast while searching,
  with the original two-second safety poll and clean teardown on entry, hiding and cancellation.
- A match channel could remain unjoined after a topic error while its socket stayed open. Old
  socket messages could also acknowledge a replacement connection. Rejoin failed transports,
  bound connecting/join waits, ignore stale attempts, and stop transport work while suspended.
- A missing invitation broadcast formerly left the receiver waiting for the slow inbox safety
  read. Authenticated match status now supplies a deduplicated hint to that same inbox. It never
  invents a challenge or increases the ordinary idle polling frequency.
- Duplicate hidden events forgot the animation set to resume. The gate also ignored pagehide.
  Both new lifecycle tests fail on the baseline and pass with idempotent pause ownership.
- The app-level Blitz display used a permanent 250 ms interval even with no live clock/countdown.
  Keep its original precision when needed, with no timer while inactive or hidden.
- The browser sweep exposed a startup ownership race: the HTML's missing-code fallback could
  reveal before the working app's first Planet frame (observed at 1,595 ms with app ready, no
  painted frame and no fade). Three later alternating baseline/candidate cold-launch pairs
  passed, confirming it is intermittent, not a consistently slow import. A subsequent diagnostic
  caught the timer firing before the app module even mounted. A longer emergency ceiling did not
  reliably fix the check on this software-GPU host. Do not change the approved startup timing on
  that evidence: startup runtime is unchanged. Its strict first-paint check remains a release gate;
  report any remaining failure and require the normal CI/device checks, rather than weakening it.
  The delayed-import regression now requires zero old SVG allocations, stronger than merely
  requiring them to be hidden.

## Results and limits

These are recorded candidate measurements, not release sign-off. Require the exact candidate's
normal CI gates before integration or publication.
An initial healthy local account/guest journey paired in 1,872 ms, became mutually online 401 ms
after entry, and delivered its invitation in 50 ms. That does not prove production Supabase delivery
or physical-device behaviour; fault injection and both directions are separate acceptance checks.

### Repeated material benchmark and visual checks

Serial Chromium runs, CPU slowdown 4, DPR 3, 60 LED caption changes, three repetitions:

| Work | Baseline | Candidate |
| --- | --- | --- |
| Component time, median | 920.7 ms | 43.7 ms |
| Canvas dimension assignments | 840 | 90 |
| Assignments of an unchanged dimension | 270 | 0 |
| Cache after the sequence | none | 8 sprites / 429,728 bytes |

This is a component microbenchmark, **not whole-game FPS or battery evidence**. First-draw hashes
of DRAW, GROW, THROW and 12:8 match for all three LED canvases. The full globe hash matches too;
the visible scissored crop has zero differing channels and expanding it restores the same full
image. Native repeated canvas readbacks have small backend-dependent differences in both builds;
do not claim all repeated readbacks are identical.

During scripted drag, panel rectangle reads per globe draw fall from approximately 2.04 to 1.04.
The three shader attribute locations are looked up once per renderer rather than every frame.
They are resolved lazily at the original first-draw point; construction does not move those GL
queries ahead of the first frame. Full-window draws keep the original unclipped GL path, while
cropped draws apply and release the scissor exactly once. Native GL counters and exact pixels
verify both paths. This preserves baseline ordering without changing startup timers.
The scissor limits submitted pixel bounds, not geometry submission; it does not claim to cull
3,000 simultaneously visible faces or measure actual GPU fragment execution.

In the lifecycle fixture the inactive app's 250 ms callbacks fall from 16 per four seconds to zero.
Settled Planet frames and texture uploads were already zero in the baseline and stay zero.
Software-GPU timing is highly variable, including samples where the candidate is slower; use
the repeatable work-count and pixel evidence above, not a blanket frame-rate improvement claim.

### Sustained play and sound

The completed baseline consists of six real games in one document, with normal animations and
the production opponent worker. Retained heap after each result: 11.34, 11.85, 12.25, 12.35,
12.66 and 12.78 MiB. The matching candidate results are 11.36, 11.88, 12.27, 12.41, 12.69 and
12.81 MiB. Listener counts fluctuate and fall again after game five; this does not show a
monotonically growing per-game listener leak. Candidate listeners stay exactly two above the
baseline at every result (the added pagehide/pageshow gate), rather than growing per game.
Both builds leave zero running animations and zero app frame callbacks at every result.

| Game | Human actions (both builds) | Baseline session time | Candidate session time |
| --- | --- | --- | --- |
| 1 | 38 | 118 s | 189 s |
| 2 | 34 | 101 s | 106 s |
| 3 | 35 | 110 s | 127 s |
| 4 | 14 | 68 s | 70 s |
| 5 | 31 | 90 s | 90 s |
| 6 | 37 | 107 s | 107 s |

Do not call this an across-the-board speedup: the first candidate game was substantially slower.
Both runs include normal effects and bot thinking, and run on software graphics. A separate
repeated move-cost comparison is required to investigate that difference. The first ten human
actions reduced canvas dimension assignments from 262 to 141, including same-size resets from
57 to zero, but frame pacing and real-device power remain distinct questions.

The first soak fixture used the wrong saved sound key (`sound`, rather than `soundOn`), so the
effective six-game baseline was silent. The corrected comparative fixture explicitly asserts
that same silent condition. Sound was then checked separately with the real enabled sound
engine, a trusted unlocking gesture and 240 cues: 328 audio nodes created, 320 destroyed,
eight retained at every 40-cue checkpoint. No audio rewrite is justified by that evidence.

### Database and regression checks

Final `npm run check` passes: 482 files, 4,740 tests, one expected failure,
six skipped files / 70 skipped tests. Full typechecks cover game, web and admin. The required
futa04 and futa05 product builds and asset checks pass. Browser release
verification is still in progress, including the cold-start limitation recorded above.
Real Postgres matching tests passed five cases and live transaction/security
tests passed eight. The local fixture excludes platform-only pg_cron/pg_net migrations 0005/0007;
hosted cron execution is not tested here. Live database timeout assertions were corrected to the
owner-approved rule shipped in `6ccf625e`: connected Blitz timeout auto-plays a turn, not a loss.
No gameplay runtime or migration was changed for those assertions.

Two-client HTTP-service journeys pass all four account/guest entry and invitation directions:
pairing 802–1,807 ms, normal invitation presentation 30–251 ms, observed remote move 166–255 ms.
These use independently authenticated clients and the real local service, with the Supabase wire
simulated and graphics disabled for transport isolation. They are not production latency numbers.
The old-third-party-game, lost-pointer release and held invitation response combination passes;
the sender adopts the actual pending row in about 1.1 s without duplicating the invitation.
A dropped invitation notification recovers from authenticated status in 8.8 s, within the existing
ten-second status cadence. Healthy idle polling remains unchanged. The no-Realtime matchmaking
fallback also passes, joining an away player's open game after the existing live-search window.

The first six-match online soak found no growing live-listener drift, no duel requests after exit,
and no requests while hidden. Its zero-socket assertion caught the legitimate app-level invitation
reconnect attempts after each simulated resume. The fixture already waited for those bounded
retries at boot; it now checks the same quiet state after resume, retaining the zero-socket
assertion and adding an explicit failure if retries do not settle within the original 60 s limit.
The immediate post-exit polling window is unchanged.

The old soak probe also retained metadata for every collected listener and could count a dead
callback on a surviving target. Two new deterministic tests fail before fixing that bookkeeping
and pass afterwards. The probe now sweeps collected callback/target records; reachable detached
nodes remain visible in diagnostics. Its descriptive counts are estimates, not native listener
totals. The primary lifecycle/offline measurements above use native CDP counters without this
listener wrapper. Do not interpret the first online probe's heap slope as proven application leakage;
the corrected soak passes six matches / 24 turns across live and async play and all five exit routes.
Every teardown converges to zero sockets, zero intervals and zero frame callbacks. The corrected
tail still measures about 266 KiB/match in this short run, below the existing guard. That is **not**
proof of unlimited-session stability: warming caches, the retained current board and match-list
rows remain, and longer hardware sessions should verify that they plateau. Do not extrapolate
six matches linearly to hundreds or claim the measuring-tool fix explains all heap growth.

### Repeated animation comparison

Existing `motion-cost.ts`, unchanged legal fixtures, normal motion, 390×844, CPU slowdown 4,
three serial repetitions per action on the original runtime and candidate. These are medians
of three runs; p95 is the median of each run's rAF-opportunity p95, not presented display frames.

| Action | Main-thread work before / after | Script before / after | rAF p95 before / after |
| --- | --- | --- | --- |
| Blast | 2,378 / 2,101 ms | 265 / 230 ms | 67 / 100 ms |
| Bomb | 2,726 / 2,448 ms | 243 / 197 ms | 83 / 117 ms |
| Huge Cut | 3,123 / 2,869 ms | 259 / 192 ms | 50 / 50 ms |
| Bloom | 1,407 / 1,269 ms | 147 / 111 ms | 67 / 33 ms |

Main-thread medians fall 8–12%, with lower median script/style work for all four moves. The
frame-gap results remain uneven: Blast/Bomb p95 worsens in these samples. Report the reduction
in work, **not** a uniform FPS improvement. Recalculation/painting at existing full-render
boundaries remains expensive. No broad animation/main-module rewrite or visual degradation is
justified by this software-GPU run. Real iPhone/Android frame, thermal and power checks remain.

For reproductions, run benchmarks serially, outside unit/build jobs. The lifecycle and offline
fixtures require a futa05 build with the local API at `http://127.0.0.1:65530`; the online journey
builds its own local service fixture at port 4305. Do not reuse one fixture's build for the other.
`motion-cost.ts` uses a futa04 build and its existing main2 save prefix. Copy measurement harnesses
to the baseline checkout without changing its runtime; keep CPU, DPR, seeds and audio identical.

The first lifecycle benchmark stopped on a heavy-map browser timeout; retain its partial data only
as diagnostic evidence, not a completed stress-test result. The first sustained-play attempt hit
the legitimate install invitation after its first game. The final fixture records an existing
player's "don't show again" setting so that invitation cannot interrupt the multi-game run.

No physical iPhone, Android, power, thermal or Safari-on-device measurements are available here.
Local WebKit launch was attempted: the binary is absent. Its official download host is denied by
the managed network policy (HTTP 403), so local Safari-engine checks are unavailable; release CI
must supply its usual WebKit gates.
Production domains/API access may be restricted by the environment; use local authenticated
services and clearly disclose the deployment/device checks that remain unavailable.

## Integration

The implementation is isolated on `perf/mobile-rendering-power`, based on the approved Beta 0.85
`79ca4f32`. Other worktrees and unrelated visual changes are excluded. There are no migrations,
dependencies, engine changes or new UI controls. The Edge bundle is rebuilt and committed.

The new matchmaking field is optional: older pages retain their behaviour, and the new page stays
compatible while waiting for the server update. Integrate only after the exact commit passes CI,
then use the existing `futa0.5-online` release flow, including its server deployment. Do not
promote a failed gate, change `main`, or force-push over concurrent work. Recheck the remote head
before integration. Production verification must check the actually served build and server,
not just branch refs. Physical iPhone/Android thermal and power validation remains a separate step.

## Beta 0.86: Forest & Ash board, new cards, planet tiles (2026-11-14)

Same machine, serial runs, `motion-cost.ts` (unchanged fixtures, 390x844, CPU slowdown 4), medians of
three: the published Blast build (`4b4ad839`, the base) against the 0.86 build (board art that spills
over its hex, rocks/homes layers, home outline mask and rims, painted backgrounds off by default, new
card atlases, planet tile atlas).

| Action | Main-thread work base / 0.86 | Script | Style recalc | rAF p95 |
| --- | --- | --- | --- | --- |
| Blast | 1,052 / 1,051 ms | 100 / 97 | 272 / 271 | 33 / 33 |
| Bomb | 1,285 / 1,319 ms | 93 / 92 | 349 / 381 | 33 / 33 |
| Huge Cut | 1,444 / 1,427 ms | 108 / 99 | 314 / 347 | 17 / 17 |
| Bloom | 649 / 674 ms | 49 / 51 | 162 / 176 | 17 / 33 |

This machine reads about half of the 2026-11 table above (e.g. Blast 1,052 vs 2,101 ms): compare rows
here with each other, not with that table. Total work is flat (-1% to +4%); style recalculation is up
9-10% on Bomb, Huge Cut and Bloom (more `<image>` nodes: unclipped sprites, a rocks layer, a home
fringe layer), and Bloom's p95 moved up one frame bucket (17 -> 33 ms). Not yet reduced; recorded so it
is not accepted silently. Candidates: share one `<use>` per sprite variant, drop the per-tile territory
base path where the art is opaque.

Planet: `sphere-test` (all four sizes) passes "no idle rendering while the ground fills the window" and
"at rest only the slow star slide runs" with the levelling turn; the tile atlas (512x512, mipmapped) is
uploaded once, the first time the world view opens, never for the menu planet and never at rest. The
ground buffers grow by one 2-byte attribute per vertex (`renderer.bytes` reports it).

## Action latency: tap → grown tile, and throw → the bot (2026-11-15)

Owner report on `/test/` (`17dd1114`), compared with the live root (`f4ba65f5`): "after choosing card
to grow and taping tile it takes way longer to grow. after throwing it takes a long time for opp bot
to start". This is INPUT → RESULT latency, not frame rate: the earlier 60 fps/idle-cadence pass could
not see it, so it was measured again with a real gesture on a real move.

**Probe** (`probe/latency.ts`, kept out of the repo's suites): a 390x844 phone profile, real
pointer press/release on a hand card, then on a legal empty hex; the throw is the real drag onto the
Throw pile. Phases are read in the page: the pointer event, the engine state (`__severgrow.state()`),
the DOM node the board writes, the first frame after that write, plus `longtask`, CDP
`Performance.getMetrics` deltas and the page's own `renderCosts()`. Medians of 6 moves (8 for the
frame-cadence probe), 1x and 4x CPU throttle (`Emulation.setCPUThrottlingRate`).

Chromium 142 (bare Chromium, no service worker), ms, p50/p95:

| Phase | live `f4ba65f5` | `/test/` `17dd1114` | ratio |
| --- | --- | --- | --- |
| Grow: tap → state | 22.2 / 29.5 | 18.6 / 29.1 | 0.84 |
| Grow: tap → tile in the DOM | 19.2 / 26.7 | 15.2 / 25.6 | 0.79 |
| Grow: tap → first frame showing it | 29.4 / 30.0 | 28.5 / 30.1 | 0.97 |
| Grow: tap → input open again | 408 / 415 | 406 / 413 | 0.99 |
| Throw: release → state | 3.7 / 5.5 | 3.6 / 5.5 | 0.97 |
| Throw: release → "opponent's turn" pill | 744 / 746 | 747 / 748 | 1.00 |
| Throw: release → my reveal ends | 1,010 / 1,012 | 1,013 / 1,015 | 1.00 |
| Throw: release → bot's first tile | 1,572 / 1,574 | 1,575 / 1,580 | 1.00 |

At 4x CPU throttle the same rows read 114.8/106.9 (grow state), 118.2/108.8 (first frame),
761.7/771.1 (pill) and 1,611.6/1,633.7 (bot's first tile): the new build is 1-12% faster on the
move and identical on the bot's start. WebKit 26 (the owner's engine), iPhone DPR 3, tap → state:
**128 ms old, 113 ms new**; the old build also had a 722 ms outlier that the new one does not.

The bot's start after a Throw is dominated by INTENDED time and is unchanged: the throw animation
(320 ms x speed) plus the planned "think" beat (`USUAL.first` 550 ms, `logic/emptyturn.ts`), which
is the 562 ms gap measured between my reveal ending and the bot's first tile — identical on both
builds (561.5 vs 561.9 ms). No bot strength or pace was touched.

**Bisect** (`2fb65b48`, `4803b9db`, `bc5fdeec`, `6997120f`, `13096336`, `3b8e8459`, `cc072a20`,
`17dd1114`, each built and served on its own port): no commit shows a step. Hand-arrival, draw-tap
and render costs are flat across all eight.

**What the new board does cost.** It paints a per-cell ground picture, so a tile that grows onto a
cell whose variant the page has not rasterised yet pays a GPU image decode inside that move's raster:
62-68 ms measured in a Chrome trace (the old 14-picture board: 37-39 ms). That is the same extra
`<image>` work the Beta 0.86 table above already records as +9-10% style recalc. On this machine it
does not reach the tap→result numbers; on a slower phone it is the one thing in the move path that
grew, so `ui/art-warm.ts` now rasterises every picture the board can draw once, at its drawn device
size, when the board is set up (about 25 canvases, ~2 MB, once per page, off the move path).
Measured after it: WebKit render p95 38 → 29 ms and tap → state 113 → 79 ms in a local-served run
(a local server flatters both numbers, so only the direction is claimed), and the unit, build and
browser gates are unchanged. **It is not proven to be the owner's bug**: on this machine the reported
latency could not be reproduced at all, in either engine, with or without the service worker.

**Not measured:** a physical iPhone (iOS compositing, ProMotion pacing, thermal state), real touch
coalescing, and the owner's installed PWA cache. If the report stands, the shipped `?debug=timing`
trace from his phone after two moves names the slow segment directly.

## Beta 0.86 release pass: the new baseline (2026-11-16)

Live `f4ba65f5` (Beta 0.85) against `/test/` `69e69422` (Beta 0.86) before and after this pass
(`4800deac`..`1ed337d6`). All three built from source on one machine (4 cores, software GPU
SwiftShader), runs serial, never two measurements at once. **This table is the baseline future work
must not regress.** Medians unless stated.

| Measure | live 0.85 | 0.86 before | 0.86 after |
| --- | --- | --- | --- |
| perf-phone idle style recalcs (futa05, 390x844 DPR 3, 4x CPU, 3 runs) | 60 /s | 60 /s | **0.3 /s** |
| perf-phone idle recalc time | 266 ms/s | 419 ms/s | **2.7 ms/s** |
| perf-phone idle main-thread work | 421 ms/s | 576 ms/s | **10 ms/s** |
| perf-phone idle main frames | 182 /s | 181 /s | **1 /s** |
| perf-phone idle heat gates (4 gates) | 2 fail | 2 fail | **all pass** |
| performance-lifecycle board idle, 390 / 1440 (4 s window) | 355 / 157 ms, 44 / 14 recalcs | 344 / 174 ms, 43 / 14 | **10 / 11 ms, 0 / 0** |
| performance-lifecycle menu, planet, hidden, pagehide, 10 navigations | level | level | level |
| performance-offline-soak heap after game 1 / 6 (MiB) | 11.35 / 12.79 | 11.67 / 13.17 | 11.69 / 13.14 |
| motion-cost main-thread, Blast+Bomb+Huge Cut+Bloom (3 runs each) | 5,408 ms | 5,398 ms | -0.8% vs 0.86 before (same session) |
| Cold load to menu, 9 Mbps / 85 ms, 4x CPU (3 runs) | 3.40-3.48 s | 3.87-4.00 s | **3.45-3.53 s** |
| Requests / KB before the menu is ready | 105 / 2,593 | 105 / 3,141 | **84 / 2,407** |
| Total KB by 6 s after the menu (board art included) | 2,997 | 3,518 | 3,518 (same bytes, after the menu) |
| Tap Easy -> game dealt (same link) | 2.1-2.3 s | 2.5-2.6 s | 2.0-2.5 s |
| Board `<image>` nodes at start / game end | 13 / 60 | 49 / 103 | 49 / 103 |
| Planet drag: ground off the finger's direction / miss (8 directions, both engines) | 0-1 deg / 6-9% | **30 deg / 50%** | 0-1 deg / 6-9% |
| Legal-target outline visible, worst of 190 (5 games x 2 sizes) | 100% | 90% | 90% |

What changed (each commit carries its own measurement):

- **Idle heat** (`4800deac`): in game the near star canvas is `display:none`, yet its 20 s slide kept
  running. Chromium cannot composite an animation on a hidden element and ticked it on the main
  thread, a style recalculation every frame. Live had the same cost. `planet-matte` asserts it.
- **Move** (`15a34195`): the veil gate re-read every veil's boxes on every `hidden` toggle in the
  page, forcing a layout mid-move. It now reads only when a veil or its wrapper was toggled
  (-49 ms forced layout in a Draw at 4x CPU; part of it moves to the next reader, ~5% net).
- **Load** (`8b04e4e9`, `d45d70b8`, `1ed337d6`): the board's ~1 MB of pictures were requested at
  module load, competing with the menu's own files. They start on `severor-ready` (not at the next
  idle moment: a board drawn at once then measured ~5% more move work), or at once when a board or
  replay is drawn. `boardArtReady` still means decoded.
- **Shell** (`5d01d20e`): 0.86's worker announces a new build with `client.postMessage()`, which is
  delivered to `navigator.serviceWorker`, never to `window`; the page listened on `window` only. Real
  two-build upgrade (HTTPS, real worker, 404s like production): with the fix an app left on the menu
  moves onto the new build with exactly one reload, never over a game.
- **Planet drag** (`488e450a`, owner report): the flat-side-up roll was applied after the north-up
  drag, so the finger's movement was read in the unturned frame. `rolledDrag` reads it in the turned
  view; sphere-test asserts the ground follows the finger at four sizes, both engines.

Checked, no change needed:

- **"GPU stall due to ReadPixels"**: the page makes zero `readPixels` / `getImageData` /
  `toDataURL` / WebGL-to-canvas copies in normal play (instrumented). A bare WebGL canvas that only
  draws and is shown logs the identical warning on this machine: it is SwiftShader presenting WebGL,
  not the app. Chrome mutes it after four per GPU process.
- **`paint-wordmark.svg` (516 KB)**: never requested by any page (`PAINT_URL` has no reader) and the
  worker has no precache list, so no player downloads it. It is the brand build's source and pinned by
  branding tests. **`futasaku-stone-atlas` (515 KB)**: used (every tile's strength stone).
- **Upgrade 0.85 -> 0.86** (served 0.85, installed its worker, left a game unfinished, replaced the
  site with 0.86): first relaunch is still 0.85 (the old worker answers, as always), the second runs
  0.86; one navigation each, no loop; every saved key unchanged; the v4 cache dropped; the unfinished
  game resumes on 0.86 with the same turn, hand and board. Open mid-game: never reloaded.
- **Console errors** (menu, settings, campaign, tutorial, planet, online lobby, a practice game with
  fast taps, offline mid-game, hide/show, rotation, storage blocked, two tabs) in Chromium and WebKit:
  identical on live and 0.86; the only messages are the absent local game server of the fixture.
- **Visual**: before/after captures at 390x844 and 1440x900 (menu, play menu, game start, mid-game,
  card selected) are pixel-identical apart from capture noise and the LED's own score/prompt cycle.
- **WebKit** now runs here (the network allows `cdn.playwright.dev`): art-lab-ios, blast-input-ios,
  planet-login-ios, sphere-test-ios, territory-gestures-ios, living-territory-ios pass.

Still open (not small; see the release report):

- perf-phone's move gate (p95 of one Draw move <= 34 ms at 4x CPU) flips between 33 and 150 ms on
  every build, live included: each Draw has one 100-150 ms frame, the whole-page `render()` in
  `main.ts` (no partial path for a hand-only change) plus `feedCamera`'s layout read after writes.
- 25 infinite compositor-only pulses keep the compositor drawing at idle (~180 draws/s here, every
  build). Main-thread cost is ~0; GPU/battery cost on a phone is not measured.
- 0.86 holds ~0.35 MiB more heap than live at every game end (bigger art set); no growth per game.
- The painted ground is 37 `<image>`s (one per cell, each its own patch of the painting); one picture
  for the whole board would not be pixel-identical (outer cells reuse inner patches) and needs owner
  sign-off.

### Practice start against the live server (2026-11-16, evening)

Real taps on futasaku.com/test/ against the live game server (Chromium, 390x844, a fresh profile per
"new visitor"). Tap on a Practice difficulty -> game dealt:

| Case | before (`9ea27c2e`) | after (`212b476f`) |
| --- | --- | --- |
| Easy, new visitor, taps at once | 0.4-9.4 s | 0.36 s |
| Easy, returning, taps at once | 3.3 s | 0.37 s |
| Easy, returning, 3 s on the menu | 3.4 s | 0.38 s |
| Hard, new visitor, taps at once | 9.4 s | 0.35 s |
| Hard, returning (either way) | 3.3-3.4 s | 0.36 s |

Causes, each fixed: the live database refused Practice tickets for the rival bots 10-12 (migration 0027,
applied 2026-11-16 and recorded in schema_migrations); a fresh device minted two guests at once
(`bf8c3dca`); and the tap waited up to 3 s / 8 s for a ticket from a server whose write requests are at
times slow or hang. Now a tap with no ticket deals at once and its proof names the deal
(`513140b6`, `212b476f`): proved live, a dealt win paid 20 Seeds once and a resend answered
`replayed: true`. seeds-settle's 'no ticket' scenario holds the line (ticket requests that never answer:
old 3,334 ms and unpaid, new 431 ms and paid). Budget for future work: a Practice tap deals in under
1.5 s with no ticket to be had.

### Opening a match from Your matches, and the Seeds answer (2026-11-16, night)

Opening a match where it is my turn (local server, 390x844, 4x CPU, 250 ms added network delay, three
rounds each). Tap on the row -> board on screen with Draw legal and nothing busy:

| | before (`485bc963`) | after (`79c8e68a`) |
| --- | --- | --- |
| tap -> playable board | 790-890 ms | 570-610 ms |
| requests at the tap | 1 (`/view`, ~330 ms) | 0 |

The list now reads the matches waiting for my move while it is on screen (at most 3, once per new move,
`online/view-prefetch.ts`). What is left is building the board (`openDuel` ~435 ms of CPU at 4x, ~110 ms
unthrottled: the whole-page `render()`, board setup and layout reads). Not changed here.

The Seeds answer for a Practice win, live server, measured from the server's Europe region (the
database is in eu-west-1; from the US region every query crosses the Atlantic and a wallet read takes
1.1 s instead of 0.17 s):

| Bot | first answer | rounds |
| --- | --- | --- |
| 1 | 0.45 s | 1 |
| 6 | 0.90 s | 1 |
| 10 | 3.3-5.1 s | 2-3, one `546 WORKER_RESOURCE_LIMIT` |
| 12 | 4.3 s | 3, a resend hit 546 |

The server replays the whole game to verify it; the rival bots (10-12) need several 1.2 s slices and a
slice can overrun the Edge CPU limit (the page retries, so the payout still lands). Open, for the owner:
show the award at once and correct it only if the server disagrees, and/or smaller slices server side.

The ritual's emblem cover (`ef84de7f`) is four DOM nodes for one kanji rise (~0.6 s), transform and
opacity only, removed as the kanji leaves; `ritual-centering` measures the turned hex on the tile at six
screen sizes (fit within 0.3-0.9 px).

### Seeds on the card, and the rival-bot proof slices (2026-11-17, on the real /test)

A fresh visitor plays one Practice game to its end on futasaku.com/test against the live server
(`probe/real-finish.ts`, local only). Game end -> the finish card; -> "+N Seeds" on it:

| | before (`987b7034`) | after (`94d7494a`) |
| --- | --- | --- |
| Chromium 390x844: card / Seeds | card ~1.25 s, Seeds 1.36 s | 1.25 s / 1.25 s (same frame) |
| iPhone 13 (WebKit): card / Seeds | card ~1.25 s, Seeds 1.84 s | 1.26 s / 1.26 s (same frame) |

The ~1.25 s is the finish card's own entrance after the last move; the Seeds line now arrives with it
(`logic/seed-forecast.ts`), and on one iPhone run it was on the card while the server had not yet
answered. Both runs: the ritual's emblem cover ran, no page errors.

Rival-bot proofs after `c2d129c2` (700 ms slices), live server: 6 wins against bots 10 and 12, all
paid 20, 5-6 rounds, 5-7 s from this machine's region, no `546 WORKER_RESOURCE_LIMIT` (before: 2 of 8
hit it). Promoted live 2026-11-17 (`live` f4ba65f5 -> 94d7494a).

### Public Planet and global chat readiness (2026-11-17)

Baseline for this focused foundation pass: `bc855ad7` on `futa0.5-online` and `live`. The
client already paints a versioned cached world and shares public reads. The remaining critical
path was `WorldView.refresh()` awaiting the public map, wallet and challenges together before
painting fresh ownership. The chat's one-page prefetch was called after a null-world early return,
so a new visitor could not warm chat until the world arrived. These paths were changed without
altering the engine, public map protocol, read cadence, artwork or settled Planet renderer.

Controlled mobile Chromium probe (`web/e2e/foundation-loading.ts`, 390 × 844, local mocked API,
80 ms public map and 800 ms private wallet/challenges):

| Observation | Baseline | Candidate |
| --- | ---: | ---: |
| Fresh connected ownership visible in Planet ranking after the request gate opens | 899 ms | 184 ms |
| Chat GET starts relative to a 900 ms public world request | 961 ms after world start | 1 ms before world start |

Three further serial runs with the same build variables produced fresh-ownership times of
902/844/852 ms on the baseline and 190/187/184 ms on the candidate (medians 852 → 187 ms).
The chat request started 939/966 ms after the world started in two baseline runs; one baseline
run did not start chat within the probe's observation window. It started 1/7/6 ms before the
world request in all three candidate runs. Software-rendered boot/menu timings varied by
seconds in both builds, so this probe does not establish a general cold-start speedup.

The ranking is a visible UI proxy for public ownership paint, not a GPU frame timestamp. A
separate five-run unit-level deferred-read probe measured a median 802 → 80 ms to the public
paint callback with the same 80/800 ms delays. A cached world remains on screen before release
of the fresh response. The candidate's one warm chat GET still shares an open-panel read; no
extra polling was added. A failed cold chat read now leaves `LOADING` for a truthful offline
status; a 10-second read deadline aborts a stalled request and permits a retry. Closing chat
aborts its pending GET.

The real public world endpoint, read twice from this execution region without writes or load
testing, took 2.43 s and 1.39 s for 22,639 bytes. Those are network/server samples, not the
controlled client comparison. First visitors without a cached world still depend on that path;
its lazy challenge settlement and expiry preserve authoritative territory state. No database
latency breakdown or physical phone battery/thermal measurement was available in this pass.

The reported `online-soak-teardown` CI failure occurred at the app-level retry convergence
check on matches 8 and 15. A local 15-match baseline run passed those checks. An initial
fixture change pointed Realtime at its local HTTP server, but GitHub still failed at match 12:
Node left some unhandled WebSocket Upgrade connections pending until the product's 12-second
deadline. The socket trace showed retry gaps of up to 18 seconds. The fixture now explicitly
answers each Upgrade with HTTP 426 and closes it; a direct local handshake probe failed in
16 ms rather than waiting for the product's 12-second deadline. It retains the same
60-second convergence condition, zero-socket/interval/frame assertions and real product retry
logic. The pre-426 candidate passed all 15 matches locally, including 8 and 15; the final
post-426 GitHub result is the release check. Both local builds had zero
requests during each five-second hidden-tab sample and zero sockets/intervals/frame callbacks
after every exit route. The candidate's last-ten-match retained-heap slopes were 152 and
245 KiB/match for the two seats, versus 271 and 134 KiB/match on the baseline; all four are
below the existing 1,024 KiB/match guard. These short-run slopes are not proof of a permanent
plateau, and the change is not claimed as a general memory-speed improvement.

The first split-read candidate needlessly repainted wallet, panel, rings, swords and challenge
controls when an unchanged private response followed the public paint. A focused mobile drag
repeat exposed this extra work, and the final implementation only repaints private controls when
wallet balance or challenge state changes. It also refreshes the selected tile when a late wallet
read changes affordability. The regular public challenge paint remains in place so countdowns
still update on a normal poll. This was verified with a regression test and a repeat of the
same software-browser probe:

| 390 × 844, 4× CPU, Chromium SwiftShader | Baseline repeat | Split-read before cleanup | Final |
| --- | ---: | ---: | ---: |
| Planet drag main-thread task duration (ms/s) | 194 | 297 | 190 |
| Planet drag application frame callbacks | 77 | 77 | 77 |
| 3,000-tile drag main-thread task duration (ms/s) | 174 | 239 | 184 |
| 3,000-tile drag application frame callbacks | 26 | 26 | 26 |

These are single action windows, not battery or real display-frame measurements. The full
baseline and candidate lifecycle runs differed widely in short idle samples even before the
cleanup (for example the baseline 3,000-tile idle sample read 400 then 95 ms/s), so no general
frame-rate gain is inferred from the drag table. The two full runs had zero board rAF callbacks
in the sampled game-idle windows and zero menu callbacks after the 45-second rest. The candidate
desktop Planet drag and ten-navigation costs were 64 and 165 ms/s versus 87 and 186 ms/s on the
baseline. The final mobile repeat is the relevant guard for the code added in this pass.

Three complete offline games in one document, normal motion, 390 × 844, software WebGL, and the
real bot worker finished after 38, 34 and 35 automated player actions. There were no page errors,
and all three four-second postgame idle captures recorded zero application rAF callbacks. The
garbage-collected result-screen heap was 11.67, 12.35 and 12.63 MiB; this is consistent with the
earlier documented six-game pattern (11.69 to 13.14 MiB), although that earlier run was on a
different commit and is not an exact A/B comparison. The 15-match online soak is the stricter
teardown and request-rate check. No new images, packages, render loop or polling cadence were
introduced. Physical iPhone/Android battery draw and temperature remain unmeasured; these CDP
numbers only describe a throttled desktop software renderer.

### Cold start on the real server: Planet, Global chat, achievements (2026-11-18)

Owner report: on a fresh iPhone visit to /test (1852a15d), Global chat stayed loading and the
achievements never showed. Measured with a fresh phone context (Chromium 390 × 844 and WebKit
iPhone 13) on the real futasaku.com/test and futasaku.com, same server, 5 cold + 5 warm runs each,
interleaved, every API request marked as test traffic, 30 s watch after the Planet opened.

**The server answers in under 3 s, or not at all.** Health and auth-methods answered in 0.2–0.6 s
throughout. Requests that touch the database — guest creation, the map, wallet, challenges, chat,
presence — were sometimes left open with no answer for 30 s and more, on both sites. In the
Chromium runs live got no guest within 30 s in 7 of 10 loads, /test in 3 of 10 (/test retries the
guest every 12 s; live never does). A burst of 20 parallel map reads from one host hung 18 of them
for 25 s; the map answered in 0.4–2.7 s once single requests resumed. The database was not
inspected (no access from this pass); the cause of the silences is a server question
(docs/DEPLOY-ONLINE.md) and no server code was changed.

**What stalled on /test.** Achievements were only requested after the wallet read, and the wallet
read had no time limit: one silent wallet read left "Reading your progress…" for as long as the
page stayed open (reproduced on real /test, Chromium cold run 3 and 4; live showed the same stall
in its run 3 and warm 5). Fix: achievements are their own read (on identity, and on the next 12 s
poll while no list has arrived or a read failed); wallet, challenges, achievements and colour reads
end after 12 s like the map and guest creation (four times the slowest real answer seen); chat
shows the last page this account read (one slot, credential digest, 24 h) on the next visit.

`web/e2e/cold-start-slow.ts` (+ `-ios`), local API: first guest never answers then 7 s, first map
8 s, first two wallet reads never answer, first achievements 503, first chat 6 s; fresh visitor:

| | Planet | Chat messages | Achievements | Longest loading line |
| --- | ---: | ---: | ---: | ---: |
| 1852a15d, Chromium | 7.9 s | 24.9 s | never (stuck 34 s+) | 34 s (achievements) |
| 1852a15d, WebKit | 7.3 s | 24.3 s | never (stuck 34 s+) | 35 s (achievements) |
| fix, Chromium | 7.9 s | 24.9 s | 31.0 s | 7.4 s (map) |
| fix, WebKit | 7.2 s | 24.3 s | 30.3 s | 6.6 s (map) |

Chat and achievements wait on the guest (first creation silent for 12 s, then 7 s). No new
interval, frame callback or socket: each bound is one timer per request, cleared on answer.

**Second pass, same day (owner: "25 seconds to load the chat?").** The first fix finished, but
slowly: each silent request cost the full 12 s before a retry, and a failed achievements read
waited for the next 12 s poll. Now a request still silent after 3 s gets ONE second copy beside it
(first answer wins, the other is cancelled; the map, guest creation, wallet, challenges,
achievements, colour and the chat page), and a failed achievements read is asked again at 2, 4
and 8 s (one-shot timers, none while hidden). The slow-server check was rewritten to the measured
pattern (answers in under 3 s or never) and now fails on slow, not only on never:

| Same scenario, fresh visitor | Planet | Chat messages | Achievements |
| --- | ---: | ---: | ---: |
| 1852a15d, Chromium | 14.8 s | 32.8 s | never |
| 1852a15d, WebKit | 14.1 s | 32.1 s | never |
| fix, Chromium | 3.4 s | 7.7 s | 8.7 s |
| fix, WebKit | 3.7 s | 8.0 s | 9.0 s |

Chat and achievements still wait for the guest (the server serves chat only to an identity): a
silent first guest creation costs 3 s plus the second copy's answer. A guest creation answered twice
leaves one unused guest row on the server; only the first answer is kept on the device.

**Ready before the tap (owner, same day: "this should load as soon as player opens the game right?
even on main menu").** The menu already read the map; chat was warmed only if an identity existed
when the menu painted (a new visitor's guest arrives a moment later), and achievements were never
read before the Planet opened. Now the moment an identity is known on the main menu (a returning
player at once, a new visitor when the guest is created), the chat page and the achievements are
read once each (achievements again only when over a minute old). Same slow server, visitor first
spends 12 s on the menu, then taps the Planet:

| After 12 s on the menu | Planet | Chat messages | Achievements (incl. ~1 s of the check's own taps) |
| --- | ---: | ---: | ---: |
| Chromium | 0.35 s | 0.35 s | 1.3 s |
| WebKit | 0.35 s | 0.35 s | 1.3 s |

No poll, interval or socket was added: one read per identity, and nothing runs while hidden.

## Debug pass re-measure (2026-11-19)

Live `1776fe3d` against this branch (`c3e41cf3`: sound warm-up gated by the master switch, the
streak fold window, test-only fixes). Same machine, serial runs, futa05 builds, 4x CPU.

| Measure | live 1776fe3d | branch |
| --- | --- | --- |
| performance-lifecycle board idle, 390 / 1440 (median task ms, recalcs) | 12.7 / 6.1 ms, 0.25 / 0 | 4.0 / 6.4 ms, 0 / 0 |
| performance-lifecycle menu asleep, 390 / 1440 | 4.7 / 8.2 ms, 0 recalcs | 6.2 / 10.4 ms, 0 recalcs |
| performance-lifecycle 10 navigations, 390 / 1440 (task ms, `/v1/` requests) | 231 / 130 ms, 109 / 112 | 240 / 126 ms, 110 / 115 |
| performance-offline-soak heap after game 1 / 6 (MiB) | 11.69 / 13.22 | 11.74 / 13.24 |

Level with live and with the 0.86 baseline above. `hidden-synthetic` counted 2 requests on live and
3 on the branch: logged per URL, both builds make the same reads, all started by the synthetic
`pageshow` a moment before the page is hidden (wallet, challenges, matches, achievements, chat); which
of them land after the window opens is timing. Nothing new runs while hidden.

### Accounts pass re-measure (2026-11-19)

`44bfd948` (merge, settings sync, win ownership, sign-in warm-up) against `c3e41cf3` (before it),
same machine, serial, 5 samples each. performance-lifecycle board idle, median task ms (390 / 1440):
**10.9 / 10.1** vs 12.9 / 11.5 before; menu asleep 0 recalcs on both. Level. The settings sync runs
only for a signed-in account, on start-up, on return to the page (at most every 30 s), when Settings
opens and on the way out: no timer, no polling, nothing while hidden.

### Menu Planet skins and Profile (19 November)

Chromium at 390×844, same slow-server fixture on the live baseline `95494bb9` and the candidate.
From the immediate Planet tap, Planet/chat/achievements appeared at 1.61/6.03/7.11 s before and
0.40/4.21/5.31 s after. After 12 s on the menu, the same values were 0.46/0.46/1.48 s and
0.43/0.43/1.50 s. These are single runs against a simulated slow API. The Planet skin suite
also holds the atlas response while the menu paints, then checks the menu and Territory share
one atlas request. A menu with no skinned claims keeps the plain path.

Profile shares the menu's pending wallet read. Its achievements and Blitz requests only start
when Profile opens. The browser fixture exercises a transient public Profile failure and a
failed map and combined record response while all the individual Profile fields populate.

## Part B re-measure (2026-11-22)

Live `e60c525a` against the branch (`3f7ad2e1`, then `e4fa878e` for the start-up count). Same machine,
serial runs, futa05 builds, 4x CPU.

| Measure | live e60c525a | branch |
| --- | --- | --- |
| performance-lifecycle board idle, 390 (task ms over 4 s, 3 windows) | 20.5 / 6.8 / 15.1 ms, recalcs 0.75 / 0 / 0 | 21.0 / 6.9 / 8.4 ms, recalcs 0.75 / 0 / 0 |
| performance-lifecycle menu asleep, 390 | 4.9 ms, 0 recalcs | 4.9 ms, 0 recalcs |
| performance-lifecycle 10 navigations, 390 (task ms, `/v1/` requests) | 277 ms, 110 | 288 ms, 111 |
| performance-lifecycle hidden-synthetic (requests, rAF) | 2, 1 scheduled / 0 run | 2, 1 scheduled / 0 run |
| performance-offline-soak heap after game 3 / 6 (MB) | 13.13 / 14.03 | 13.38 / 14.23 |
| Elements on the menu at start-up | 1,252 | 2,402 before `e4fa878e`, **1,266** after |
| Cold start to a ready menu, 390, 5 fresh loads (min / median / max) | 1.42 / 1.53 / 1.64 s | 1.18 / 1.59 / 1.69 s |

Level with live. The one difference found was structural, not a leak: the SKINS picker built all its
chips at start-up (1,134 elements, every load) for a pane most visits never open. It is now built the
first time that pane opens (`online/skin-switch.ts`, test in `skin-picker-gate.test.ts`), which brings
the start-up count back to live's. The heap stays flat across six games on both builds; no animation
or timer outlives a finished game; nothing runs while hidden beyond the same synthetic-pageshow reads
recorded above. Console errors in the cold-start runs: the same two on both builds, both the local
build's API port being closed (no server in the harness).

## Launch readiness re-measure (2026-11-23)

What changed in the measured areas: the menu wordmark became FUTASAKU.COM (same ink width, so the
planet lockup keeps its size), a visit/milestone queue (`online/activity-sync.ts`: no timer while
hidden, one send per milestone, nothing ticking at rest), and the Planet map read on the server is one
statement (no transaction). `performance-lifecycle` on the build before this work (`pb2`) and after
(`brand`), same machine, back to back, CPU throttled 4x, three runs each (task ms per 4 s window,
median of the scenario's samples):

| Scenario (390 / 1440) | before | after |
| --- | --- | --- |
| board idle | 9.1 / 12.3 ms, 0 recalcs | 11.9 / 10.3 ms, 0 recalcs |
| menu asleep | 5.7 / 6.9 ms, 0 recalcs | 4.3 / 3.4 ms, 0 recalcs |
| 10 navigations (task ms, `/v1/` requests) | 232 / 122 ms, 111 / 112 | 239 / 122 ms, 113 / 113 |
| planet 3000 owned, drag (390, three runs) | 76, 88, 161 ms | 136, 112, 108 ms |
| planet drag + zoom (390, three runs) | 123, 114, 161 ms | 116, 120, 152 ms |

Level within the spread of the old build's own runs; no long task in any drag run on either build.
The first single drag sample (136 vs 76) looked like a regression and was re-run twice before this
verdict. The menu still sleeps (0 recalcs) and nothing new runs while hidden.

Server under a wave (real server, 300 test visitors over 15 minutes from one network, before the map
fix): a third of guest creations and 15-30% of the reads after them failed. Ten map reads at once took
10-20 s or failed while ten chat/challenge/presence reads answered in 0.1-1.5 s; the database itself
answered every statement in about 1 ms (`pg_stat_statements`), with the stuck transactions idle after
BEGIN. Production: Supabase Micro (2 shared cores, 1 GB, 60 direct / 200 pooled connections), two
connections per Edge isolate.

**Root cause and fix (same evening).** Two first guesses (a one-statement map, then no transaction for
the map's lazy challenge expiry) were deployed and measured: neither ended the hang. Sampling
pg_stat_activity during a burst of ten map reads showed the stuck statements `active` with wait
`ClientRead`: the database held the start of a parameterised query and waited for the rest. postgres.js
pipelines queries onto a busy connection, and the transaction pooler does not carry a pipelined,
parameterised query intact; a value-less `select 1` (one simple message) never hung. Fix (d00b48c8):
the Edge adapter keeps one query per connection in flight (`storage/postgres-js-pool.ts`).

| Real server, after d00b48c8 | before | after |
| --- | --- | --- |
| ten map reads at once | 10-30 s, 2-9 of 10 failed (503/500) | 0.2-1.4 s, 0 failed |
| 300 visitors / 15 min, one network: server errors | 95 guests + 15-30% of reads failed | 0 |
| same: map / chat / challenges / presence latency (median, p95) | n/a (failing) | 0.19 / 0.53 s, all four alike |
| guests refused by the per-network limit (200 an hour) | 0 (the server failed first) | 79 (by design; see the launch report) |

All test guests of these runs were deleted afterwards.

### Lesson idle redraws (2026-11-25)

The Lesson 1 opening explanation was left untouched through the 6, 12 and 20 second guidance checkpoints.
At 390×844 in Chromium, the published build ran three full match renders and the candidate ran zero.
Both runs kept the original hand and home artwork and issued zero image requests in the observed window.
The browser test also checks that idle guidance can still appear for a well-practised Draw.

### Online idle redraws (2026-11-25)

Two local Chromium seats with Realtime unavailable were observed for 11.5 seconds each. The shared
online driver previously triggered 20 and 40 board renders on the two idle seats. With unchanged
view and connection notifications dropped, both seats drew zero times and still received five and
twelve view polls. In both runs the hand and home artwork stayed attached, with zero image requests.
The waiting seat received and replayed the next turn. Separate Blitz browser checks passed live
draws, turn handoffs, the countdown and timeout, and the finish on both seats.

### Throw ink and home handoffs (2026-11-26)

The Throw hand draws a static layer baked from the existing suit atlases. The four layers add
about 26 kB of WebP data in the card chunk and made zero extra image requests. Chromium and WebKit
screenshots of the four printed suits kept over 99% of the sampled cream identical. The final pass
keeps 8% more of the visible suit ink from the charcoal version. In an isolated seven-card
breath probe (Chromium, 4× CPU throttle), the 95th-percentile frame gap was 33.4 ms before and
after, with 149–151 frames before and 157–167 after in three-second windows. The artwork's
breath and the home handoff now use separate SVG groups. The board-motion test observes that the
handoff keeps the existing ambient animation instance and that Reduce Motion still suppresses it.
Delayed online reads returning after a newer move or after leaving the match have separate tests.

### Flourish pass: ten additions to existing beats (2026-12-01)

Owner brief: "analyse the existing animations, like big cuts, blooms ... cheap, but very satisfying
... while being elegant, find 10 improvements". Plans and limits: `web/src/logic/flourish.ts`
(tests `web/tests/flourish.test.ts`); drawing: `web/src/ui/flourish-fx.ts`. Each one is added to a
beat that already exists. No pinned duration changed, no step is longer, nothing loops, nothing
plays with Reduce motion / Speed off, and a cut or a Blast still makes no sparks.

| | Beat | Addition |
| --- | --- | --- |
| 1 | Cut (3+ tiles, mine to make) | the fuse: a thin line runs through the branch a link ahead of each falling tile |
| 2 | Cut (3+) | the blade: the tile that made the cut pops 6% with the shared ring |
| 3 | Cut (Big/Huge) | the surge: my own tiles rise 2.2 px once, ring by ring, from the blade (nearest 24) |
| 4 | Cut (Big/Huge) | the stamp: the one −N lands large-to-size instead of drifting in |
| 5 | Bloom | crescendo: each tile's pop grows from 2% to 7% on the last |
| 6 | Bloom | the bow: the finished tiles settle together (3.5%), each stone glints |
| 7 | Grow on a gold hex | a gold ring a beat after the tile's own, five motes rising |
| 8 | Overgrow | the shove: the loser's tiles beside the taken hex are pushed 2 px back |
| 9 | Top-rank tile lands | its stone glints (the Strengthen glint, reused) |
| 10 | Bomb / Blast | pressure: tiles left standing are pushed 2 / 3 px away from the hit |

`motion-cost.ts` (unchanged fixtures, 390x844, CPU slowdown 4, Chromium, same machine, serial; main-
thread task ms per move; before = the commit under this pass, 2 runs; after = 3 runs):

| Move | before | after |
| --- | --- | --- |
| Blast | 1750, 1774 | 1618, 1732, 1736 |
| Bomb | 1795, 1751 | 1857, 1846, 2030 |
| Huge cut | 2123, 1906 | 2260, 2327, 2036 |
| Bloom | 1077, 865 | 1478, 965, 1072 |

Frame-gap p95 stayed in the same 33-67 ms band on both builds. The runs overlap; the Bomb and the
Huge cut may be a few percent heavier (the extra short tile animations), and the first Bloom sample
(1478) is an outlier against its own two repeats. Not measured: a real phone, WebKit.
Browser suites run on this build (Chromium): `cut-severe`, `futa04-motion`, `board-impact-motion`,
`mega-bomb`, `bloom-order`, `replay-offline`.

### Juice pass 2: twenty more additions (2026-12-01)

Owner: "20 things you'd do in a juice pass" then "do all". Same contract as the flourish pass above
(plans and limits: `JUICE` in `web/src/logic/flourish.ts`; drawing: `web/src/ui/flourish-fx.ts`,
`ui/effects.ts` `floatCount`, `ui/feel.ts`, `ui/seed-reveal.ts`).

| | Addition | State |
| --- | --- | --- |
| 1 | Strangle: the six tiles close in one after another, with a rising buzz | wired |
| 2 | Victory wave: my network rises once from home; the plate waits 560 ms instead of 264 ms on my win | wired; the hold is the only timing that grew |
| 3 | Result scores race: the loser's number is home first, the winner's lands last with one click | wired |
| 4 | The cut's number counts −1 ... −N as tiles fall (OWNER RULE CHANGE: was one −N) | wired, but NOT VISIBLE in the product cockpit: see below |
| 5 | Each further cut of one move shakes a quarter harder (ceiling 6 px) | wired |
| 6 | A picked whole Bloom's cards hop together once | wired |
| 7 | Hand closes the gap with a spring | already existed (weight-scaled overshoot, 2026-11); unchanged |
| 8 | A thin link from the hand to the hex a single Grow claims | removed 2026-12-31 on the owner's word ("a straight line from hand to board ... I don't really like it") |
| 9 | Two Bombs with a Blast available hop together once | wired |
| 10 | A Throw-pile draw is flatter than a deck draw (same 312 ms) | wired |
| 11 | A home shivers when a tile beside it is cut; the new leader's home perks up | wired |
| 12 | Gold hexes I can take glint once when my Grow step opens (at most 3) | wired |
| 13 | An overgrow won by exactly one rank sparks tighter (4 sparks and the ring) | wired |
| 14 | Strengthen sends one pulse home along the network (at most 12 links) | wired |
| 15 | The board edge nearest a Blast takes one soft light (28%) | wired |
| 16 | Lead change: the display rises (taken) or dips (lost) | wired (a transform on `#smart-led`; the LED canvases are not redrawn) |
| 17 | The Draw pile's last three cards leave it with a bigger give | wired; the pile does not visibly thin |
| 18 | The opponent's home lifts a hair as its move starts | wired (the seat is an invisible anchor, so the home carries it) |
| 19 | Haptics: `bloomFinish`, `leadTaken`, `strangle` (Effects High only; pulses at most 12 ms, under 250 ms) | wired; never felt on a real phone |
| 20 | One seed flies from the Seeds line to the card's wallet, which pops | wired; only where the planet card shows its wallet |

**The cut's floating number is hidden in the product.** `player/smart-cockpit.ts` hides `#captions`
inside the board for the product cockpit ("by design", `main.ts`), and the −N lives there. So in the
live game neither the old single −N, nor the first pass's stamp, nor this pass's running count is
seen; the display's CUT-N is what the player reads. The browser suites read the text from the DOM,
which is why they pass. The first pass's table above listed the stamp as an addition: it is real code
with no visible effect in the product. Showing a count on the board would reverse that design
choice and is the owner's to decide.

`motion-cost.ts`, same machine and settings as the table above, main-thread task ms (2 runs):
Blast 1664, 1761; Bomb 1772, 1638; Huge cut 2246, 2044; Bloom 1024, 902. Within the spread of both
earlier columns. Chromium suites on this build: `futa04-critical` (252 checks), `cut-severe`,
`futa04-motion`, `board-impact-motion`, `mega-bomb`, `bloom-order`, `replay-offline`. `cut-severe` and
`futa04-motion` were rewritten where they pinned a single −N text (now a rising count ending on −N).
Not verified by eye or on a device: 1, 2, 3, 6, 9, 11-16, 18-20. Not run: WebKit.

**The cut's number is now shown on the board, designed (owner, same day: "yes show it on the board",
then "the numbers have to look designed and lowkey, not that random").** It has its own layer over
the board (`#cut-float`, `ui/effects.ts`), which the cockpit does not hide. Form: the game's numeral
(Futasaku Numerals) in ivory just above the cut, no box, no border, no bounce; each tick comes up 3 px;
a Big/Huge cut is one size larger and draws one hairline rule when the count is complete; then it
holds and leaves upward. My own losses use the same form in a muted warm red. This replaces the mint
pill and the first pass's "stamp". Seen in frame captures of a Huge cut; the seven Chromium suites and
`npm run check` were re-run on it. `web/e2e/futa04-board-turn-polish.ts` (not in any workflow) fails one
card-background check on this build; whether it also fails without these changes was not checked.

## 2026-12-02: sound on for players (re-measured)

Sound is on by default from this release (`docs/look/audio/SOUND-AUDIT-2026-12.md`). Two things touch this
document's ground: every visit now warms six small key recordings, and a match plays through a short
convolver room. What was done so neither undoes anything above:

- The warm-up starts AFTER the page's own first reveal (`futasaku:startup-visible`), never during it.
  A browser with no idle callback (Safari) used to start it at 1.2 s, while the planet and the menu
  are composed. `web/e2e/startup-ground.ts` passes locally with sound on.
- The measurement fixtures that mean "a silent player" now save that as a choice made since the rework
  (`soundOn:false` with `soundChosenAt`), because a bare saved "off" is no longer read. They measure
  what they measured before.

`web/e2e/performance-lifecycle.ts`, silent fixture, Chromium software GPU, 4x CPU, 3 windows of 4 s:

| | this release | last recorded (above) |
| --- | --- | --- |
| board idle, 390 / 1440 (task ms per s, frames, recalcs) | 6.0 / 4.9 ms, 0 frames, 0 recalcs | 4.0-21.0 / 6.4 ms, 0 recalcs |
| menu asleep, 390 / 1440 | 6.0 / 9.5 ms, 0 frames, 0 recalcs | 6.2 / 10.4 ms, 0 recalcs |

`web/e2e/audio-resource-soak.ts` (sound on, 240 cues): 14 audio nodes retained and level across the
run (one convolver for the room, built on first use; the tail's convolver is built on the first big
sound), 497 created / 483 destroyed. Not measured: the same with sound on in a whole match on a real
phone; the online soak.

## 2026-12-02: Content Studio added beside the game (re-measured, game unchanged)

The Content Studio (`docs/tools/CONTENT-STUDIO.md`) is its own build in `web/dist/content/`. Nothing in the
rendering, timer, socket or planet code was touched. Two game files changed: the first-visit source
tag also reads a clip id (`web/src/logic/activity-queue.ts`), and the offline worker steps aside for
`/content/` and `/clip/` (`web/public/futa04-sw.js`, one path test above the navigation branch).

Build, same settings, before (`aeb70d4b`) against after: 684 game files both times, 680 byte-identical.
`activity-sync` chunk 3,976 to 4,085 bytes; `futa04-sw.js` 12,391 to 12,754 bytes; the main chunk and
`index.html` the same size (only a hashed file name inside them differs). All JavaScript 2,463,652 to
2,464,124 bytes (gzip 913,053 to 913,221).

`web/e2e/performance-lifecycle.ts`, silent fixture, Chromium software GPU, 4x CPU, same machine, serial,
3 windows of 4 s, before against after:

| | before | after |
| --- | --- | --- |
| board idle, 390 / 1440 (median task ms, recalcs) | 5.9 / 5.9 ms, 0 / 0 | 5.3 / 4.3 ms, 0 / 0 |
| menu asleep, 390 / 1440 | 4.0 / 7.7 ms, 0 recalcs | 4.0 / 4.3 ms, 0 recalcs |
| planet at rest, 390 (median task ms, recalcs) | 8.7 ms, 0.25 | 9.1 ms, 0.25 |
| 10 navigations, 390 / 1440 (`/v1/` requests) | 110 / 126 | 109 / 121 |

Level. Not re-run: `performance-offline-soak.ts`, `motion-cost.ts`, the online soak, and anything on a
real phone.

### Invitation inbox backs off during an outage (2026-12-03)

The challenge listener (`web/src/online/live/center.ts`) asked the inbox every 4 s for as long as
the read kept failing, so a phone on a dead network (or a server that is down) made a paid call
every 4 s for the whole session. A failing read now waits 4, 8, 16, then 30 s (the idle safety
net); the first good answer, a ping or a return to the page reads at once and goes back to the
ordinary rhythm. No new timer: the same single poll timeout, re-armed with a longer delay.

Measured on a futa05 /test build with the API port refusing (Chromium phone, 60 s on the menu,
`/players/me/challenges` calls): **19 before, 7 after** (at 1, 1, 2, 4, 8, 16, 31 s), then 2 a
minute. The Realtime socket's own retry already backed off (1, 2, 4, 8, 16, 31 s) and is unchanged.
Pinned by `web/tests/live-center.test.ts` ("backs off while the inbox keeps failing").

Also found in the same idle probe and left as it is (owner-designed): in a match with nobody
touching the phone, 27 CSS animations keep running (the seven dust motes, the warm pass, four board
glints, the draw/throw pile breathe and glow, the LED's turn alarm and the hand's breath). Most of
them are the "your turn" signals, so pausing only the decorative ones would not let the compositor
rest; an idle rest for the whole set is a design decision for the owner.

## 0.9 foundation pass re-measure (2026-12-04)

What changed in or near the protected areas: 19 feature stylesheets moved from TypeScript strings to
`.css` files (same text injected at the same moment; the build strips comments and spaces only,
`web/build/inline-css.ts`), `main.ts` split into `web/src/app/` (same code, mounted where it ran), the
Void and Dune tile pictures, and the removal of modules nothing loaded. No rendering, timer, socket,
planet or LED logic was rewritten. Before = `515fbc6c` (/test before 0.9), after = the 0.9 branch.
Same machine, serial, Chromium software GPU, 4x CPU, nothing else running.

Build size: futa05 JavaScript 2,079,278 → 1,982,706 bytes (−4.6%), futa04 2,061,151 → 1,936,276
(gzip 748,902 → 700,031), CSS files unchanged (169,676). futa05 dist 25,688 → 25,496 KB.

`web/e2e/performance-lifecycle.ts` (3 windows of 4 s, two full runs per build):

| | before | after |
| --- | --- | --- |
| board idle, 390 / 1440 (median task ms, rAF) | 7.3–9.2 / 6.2–8.1 ms, 0 | 5.5–7.0 / 4.4–7.1 ms, 0 |
| menu asleep, 390 / 1440 (task ms, rAF) | 5.0–9.1 / 4.1–7.0 ms, 0 | 4.1–5.1 / 4.9–6.2 ms, 0 |
| planet at rest, 390 (median task ms, rAF) | 8.5–12.7 ms, 0 | 11.6–12.6 ms, 0 |
| 10 navigations, 390 / 1440 (`/v1/` requests) | 107 / 129, 105 / 113 | 108 / 118, 105 / 120 |
| hidden-synthetic, 4 windows (rAF scheduled / run) | 0/0, 0/0, 0/1, 1/0 | 0/1, 0/1, 0/1, 0/1 |

Level. Two rows looked different on the first run and were checked:

- **hidden-synthetic, one frame run.** It is the Planet's wake-up frame, requested by its `pageshow`
  listener *before* the page is hidden (stack recorded with a wrapped `requestAnimationFrame`: the
  same single request, from the same listener, on both builds). Whether it lands just inside the
  4 s window is timing: the before build also ran it in one window of four. The after build schedules
  no frame while hidden (0 in all four windows); the before build scheduled one in one window.
- **board idle DOM nodes** (3,538 → 3,682 on the first run). `Memory.getDOMCounters` counts detached
  nodes the collector has not freed yet. The second run read 3,651 before / 3,647 after (390) and
  3,473 / 3,370 (1440); a direct count of the board at rest is 1,820 elements on both builds.

`web/e2e/performance-offline-soak.ts` (3 games): no errors; heap after game 1 / 2 / 3 13.15 / 13.93 /
14.26 MB before, 13.16 / 13.96 / 14.22 MB after; DOM nodes and listeners identical at every step.

`web/e2e/motion-cost.ts` (390×844, 4x CPU), **8 interleaved runs per build**, median main-thread task ms
(range): Blast 1,638 (1,465–1,875) → 1,609 (1,468–1,786); Bomb 1,826 → 1,761; Huge cut 2,292 → 2,162;
Bloom 944 (771–1,277) → 1,050 (802–1,187). Sum 6,700 → 6,582 ms (−1.8%). Level. One or two runs per
build were not enough on this machine: single runs of the same build differed by up to 35%, and a
three-run sample first suggested +17%; an intermediate build with neither the stylesheet move nor the
split (`fdeb56e9`) read the same as both. Use 8+ interleaved runs for motion-cost comparisons here.

The settled-Planet rules (no frame, no texture upload at rest, overhang pass included) are asserted by
`web/e2e/planet-skins.ts`, green in CI on the 0.9 branch. Not re-run: the online soak and anything on
a real phone.

## 0.9 pass 2 re-measure (2026-12-04)

What changed in or near the protected areas: the Planet's view (`online/world-view.ts`) split into
seven parts under `online/world/` (code moved line for line; the parts reach the view's state through
one accessor object made once), the rest of `main.ts` moved into `web/src/app/` (same pattern), and
eight small polish commits (hover looks only under a mouse, no `filter` on pressed keys, the tile bar
and the account backdrops fade, a `:has()` rule for Settings switch rows, a size-aware WATCH REPLAY
key, the offline-worker check guarded). No rendering, timer, socket, planet or LED logic was rewritten.
Before = `f0e3d131` (/test after pass 1), after = `60d64f9c`. Same machine, serial, Chromium software
GPU, 4x CPU, nothing else running.

Build size (assets over 1 KB): futa05 JavaScript 1,982,706 → 2,046,248 bytes (+3.2%; gzip 714,886 →
727,924, +1.8%), futa04 1,960,324 → 2,024,650 (gzip 704,374 → 717,937, +1.9%), CSS 169,676 → 169,969.
Where: the main chunk +48 KB and the online chunk +14 KB. The moved modules read shared state through
named accessors (`app.settings`, `this.view.world`), which the minifier cannot shorten the way it
shortened local names. This is the cost of the split; pass 1's removals had saved 6.5%.

`web/e2e/performance-lifecycle.ts` (3 windows of 4 s, two full runs per build; task ms per second):

| | before | after |
| --- | --- | --- |
| board idle, 390 / 1440 (median task ms, rAF) | 14.7 / 5.4, 0 | 5.9 / 5.7, 0 |
| menu asleep, 390 / 1440 (task ms, rAF) | 4.1–5.6 / 4.9–5.7, 0 | 3.6 / 4.3–4.4, 0 |
| planet at rest, 390 (median task ms, rAF) | 13.4, 0 | 10.3, 0 |
| planet, 3,000 owned tiles, 390 (median task ms, rAF) | 13.6, 0 | 10.8, 0 |
| planet drag + zoom, 390 / 1440 (task ms) | 843–863 / 1,001–1,002 | 839–845 / 986–988 |
| 10 navigations, 390 / 1440 (`/v1/` requests) | 107 / 108, 116 / 117 | 107 / 106, 117 / 114 |
| hidden-synthetic (rAF scheduled / run) | 0/1, 0/0–1 | 0/1, 0/1 |

Level. While hidden, no frame is scheduled on either build; the one frame run is the Planet's
`pageshow` wake-up frame described in the pass 1 section. The desktop (1440) rows that read about
1,000 ms per second are windows where a slowed CPU is fully busy turning the Planet; their medians
move a few percent either way between runs (planet rest 1,041 → 1,114, menu drift 1,079 → 1,023).
The DOM counts that first looked different (board idle 3,635 vs 3,186 nodes, listeners 643 vs 670 in a
drag) swapped between runs: `Memory.getDOMCounters` counts nodes not yet collected.

Retained memory, forced collection (`HeapProfiler.collectGarbage`, 390, `futa05`): menu 9.71 → 10.01
MB, Planet with 3,000 owned tiles 11.17 → 11.46 MB, after 10 Planet round trips 12.01 → 12.34 MB (two
runs each, ±0.01). A fixed +0.3 MB from start-up that does not grow. Heap snapshots at the menu say
what it is: +128 KB of script text and about +250 KB of compiled functions (8,214 vs 7,040 function
records, 3,153 vs 2,470 getter/setter pairs: the accessors the moved code reads shared state through);
ordinary objects +2 KB, page elements and listeners identical.

`web/e2e/performance-offline-soak.ts` (3 games, forced collection): no errors; heap after game 1 / 2 / 3
13.16 / 13.98 / 14.26 MB before, 13.59 / 14.40 / 14.65 MB after: the same +0.4 MB start-up offset, and
the same growth per game (+0.82, +0.25 MB on both). DOM nodes and listeners identical at every step.

`web/e2e/motion-cost.ts` (390×844, 4x CPU), main-thread ms summed over Blast + Bomb + Huge cut + Bloom.
16 interleaved runs per build (8 with each build first): median 7,404 (6,686–7,796) → 7,508
(7,134–8,136), +1.4%. Within the spread of the old build's own runs, but the style part was higher in
both orders (2,008 → 2,124 ms, +6%). To place it, three builds in rotation, 9 runs each: before 7,656,
pass-2 polish only (`5e67a342`) 7,655, after 7,806 (+2%); style 2,071 / 2,123 / 2,231, script 608 / 632
/ 679. So the polish is level and the `main.ts` move costs about 2% of main-thread work during the
effects at 4x CPU (about 40 ms of real time over the four effects on an unslowed CPU), from reading
state through accessors. Recorded as the split's cost, not accepted as noise; it can be won back by
having the hot animation paths read fixed references once at mount. **Corrected in pass 3 (below):
the cost was not the split but one `:has()` rule from the polish; it is fixed.**

`web/e2e/territory-smooth.ts` (flat map, 390, 4x CPU). The suite's frame budget (p95 ≤ 34 ms) fails on
this machine for both builds, as before. Long-task ms during the gestures first read higher on the
new build in 11 runs (pan median 861 → 1,457, pinch 324 → 670), always with the old build run first.
Reversed (new first, 8 runs): pan 1,758 → 1,795, pinch 778 → 523. A CPU profile of both gestures
(6 runs each, 200 µs sampling) shows the same work or less on the new build in every function
(`setAttribute` 359 → 331 ms, the map warp 219 → 198 ms, garbage collection 104 → 83 ms; all sampled
work 6,066 → 5,858 ms per run). Level: the first reading was the order the runs went in. Frame p95
(67 / 50 ms) and idle cost (51 → 57 ms/s, overlapping ranges) are level too.

Not re-run: the online soak and anything on a real phone.

## 0.9 pass 3: the effects cost found and won back (2026-12-04)

Pass 2 put about 2% more main-thread work during the four big effects down to the `main.ts` split.
That was wrong. Twelve rotated rounds of three builds (`web/e2e/motion-cost.ts`, 390×844, 4x CPU,
main-thread task ms summed over Blast + Bomb + Huge cut + Bloom) read: pass 1 (`f0e3d131`) 5,974,
pass-2 polish only, before the split (`5e67a342`) 6,083, after the split and pass 3's first four
items (`11b0689f`) 6,048; style 1,599 / 1,668 / 1,703, script 506 / 494 / 495. The cost arrived with
the polish, and the split added nothing measurable.

**Cause.** A Chrome trace of the four effects (unminified builds, invalidation tracking, 4 runs per
build, alternating) showed the same number of style recalculations but 18,308 → 21,163 elements
restyled per run (+16%) and style time 2,134 → 2,626 ms. The new work was all "invalidation set
matched tagName SPAN" on the hand's and piles' spans (`c-num`, `c-suit`, `futa04-card-art`,
`pile-meter-*`, `pile-label`), from the Settings switch-row rule of `0e9c4568`:
`.row:has(> input[type='checkbox']) > span`. With that selector in the sheet, Chrome re-checks
every span whose parent changes, and the board changes card classes on every frame of an effect.

**Fix** (`974113d9`). The 11 switch rows carry a class, `switch-row`, and the rule is
`.row.switch-row > span`. Same look: `web/e2e/settings-visual.ts` passes at all six sizes.
`web/tests/settings-switch-row.test.ts` keeps the class on every switch row and keeps `:has()` off
`.row`. None of the 22 other `:has()` selectors in `style.css` is new since pass 1.

**After.** The same trace on the fixed code (4 runs per build): 18,046 → 17,540 elements restyled
per run, fewer than pass 1. The SPAN invalidations are gone. Timing, minified builds, 12 rotated
rounds each, median main-thread task ms (style ms):

| run | pass 1 `f0e3d131` | before the fix `11b0689f` | the fix alone | branch head (fix + /test's readable moves) |
| --- | --- | --- | --- | --- |
| A (3 builds) | 6,422 (1,642) | 6,612 (1,910) | — | 6,538 (1,745) |
| B (4 builds) | 6,794 (1,796) | 6,760 (1,877) | 6,908 (1,828) | 6,732 (1,744) |

Level with pass 1 within this machine's noise: two builds with identical JavaScript (before the
fix, and the fix alone, which changes only CSS and HTML) differed by 8% in paired script time in
run B, so single-digit percentages between these columns are not readable as gains or losses. The
deterministic reading is the element count above.

One reading stays open, recorded rather than accepted: in the unminified traces, style time per
restyled element is still about 15% above pass 1 in 4 of 4 runs (2,121 → 2,461 ms for fewer
elements). A selector-timing trace (Chrome `SelectorStats`, 2 runs per build) finds no selector
behind it: total selector matching is 477 → 522 ms of those ~2,100–2,500 ms, the largest single
increase is 5 ms per run (`.guide-arrow svg`), and match attempts rise the same 3.6% on every
page-wide selector: a little more matching overall, not one costly rule. The minified builds the game ships do not show it (table above).

**The phone-Back module** (`web/src/platform/back-closes-sheet.ts`, `11b0689f`) adds six listeners
at start-up (window `popstate` and `pageshow`; document `click`, `keydown`, `focusin`, `focusout`)
and two one-shot timers after a tap, a key or a focus move. Nothing at rest. Before = `60d64f9c`
(pass 2), after = branch head `974113d9`, `futa05` builds, serial:

- `web/e2e/performance-lifecycle.ts`, two runs each, alternating: no frames at rest on either
  (board idle, menu asleep, Planet at rest and with 3,000 tiles: rAF 0), none scheduled while
  hidden. Median task ms per second: board idle 10.8 → 7.2, menu asleep 5.7 → 4.2, Planet at rest
  10.3 → 10.9, with 3,000 tiles 14.0 → 11.0, drag + zoom 834.5 → 821.8, hidden 62.5 → 41.3; 10
  navigations 106 → 105 `/v1/` requests. Level. Listeners +6 at every step: the module's own six.
- `web/e2e/performance-offline-soak.ts` (3 games): no errors; heap after game 1 / 2 / 3 13.62 /
  14.41 / 14.71 MB before, 13.63 / 14.45 / 14.73 MB after; listeners 593 / 608 / 618 → 599 / 614 /
  624 (the same six, the same growth per game), nodes +3.

After the release gate's catch, the module stopped moving history by itself (`1a794335`: same
listeners and timers, one history step fewer). One more `performance-lifecycle` run on that build:
no frames at rest (board idle, menu asleep, Planet at rest and with 3,000 tiles), none scheduled
while hidden; median task ms per second board idle 5.5, menu asleep 4.0, Planet at rest 8.5, with
3,000 tiles 13.7, hidden 51.4, against 5.6 / 4.1 / 12.6 / 11.8 / 56.9 on the build measured above
in the same window. Level.

Not re-run: `territory-smooth` (nothing on the Planet's gestures changed), the online soak, and
anything on a real phone.

## Performance pass, part 1: taps and start-up work (2026-12-05)

What changed in or near the protected areas (`034d504c` = /test before the pass, then 16 commits):

- **Fewer whole-page redraws per tap.** A Grow draws once; a settle that is followed by a redraw
  skips its own (`2956e2ce`). The app's size is read once per frame, not per part (`7a9092fc`).
  The score bar is re-fitted only when a flag that can change its width changes (`2c872e1b`;
  `web/tests/score-fit-key.test.ts` also checks that the flags it ignores only touch animation,
  opacity and pointer events).
- **A step change no longer restyles the whole page** (`c6e19f9f`). One rule keyed on `<html>`'s
  `data-step` ended in `> *`, so Chrome re-checked every element (674 on a Draw tap). It now names
  the move bar's children inside `:where()`; the largest restyle on a Draw tap is 139 elements.
  `web/tests/step-flag-restyle.test.ts` keeps play-time page flags off rules that end in `*`.
- **Work moved out of taps.** The coach's advice (69 ms at 4x CPU, first 15 actions only) is worked
  out in the bot's worker while the move animates (`4a677fc6`); an answer is used only if it is for
  the exact position asked and nothing newer was asked. The sound's three room echoes (the tail's
  was 70 ms at 4x CPU, inside the first Bloom) are built in idle slices after the sound starts
  (`648bc2a3`; their samples are pinned bit for bit in `web/tests/sound-rooms.test.ts`). The audio
  engine opens while the menu is idle (`4d13bea3`), the bot's worker starts during the opening
  ritual (`b11f820d`), and the stones' picture loads with the board's other pictures (`97ba4abc`).
- **The Bomb/Grow wording pass** walks each added part of the page once, skips the parts it must
  not touch as whole subtrees, and only rewrites text that can contain an old word (`b7dcc3a6`).
- **The API's preflight answer is cached for two hours** (`64584f45`, `Access-Control-Max-Age`).
- **The game's own speed recorder** (`8a5edfd3`): tap-to-result and freeze times, kept in memory;
  with usage stats on, one short anonymous note when the game goes out of view (`/v1/speed`,
  migration `0038`; privacy page section "Speed reports"). It stays off under automation, so none
  of the measurements below include it.
- **New check: `web/e2e/tap-budget.ts`** counts whole-page redraws and page changes (mutation
  records) for everyday taps on a `futa05` build, with fixed ceilings. Counts, not times, so it is
  steady on any machine.

Build size (`futa05`, files over 1 KB): JavaScript 3,095,859 → 3,167,433 bytes (+2.3%), but 55,512
of the 71,574 are the bot's worker, which now carries the coach (it loads in the worker, off the main
thread, during the opening ritual). Main-thread chunks +5 KB (main +2.2 KB, sound +1.4 KB, strings
+1.1 KB, offline worker +0.8 KB). CSS unchanged in size.

`web/e2e/tap-budget.ts` (two runs, both pass; redraws / page changes):

| tap | before the pass | after (run 1 / run 2) | ceiling |
| --- | --- | --- | --- |
| Draw | 4 / 434 | 3 / 359, 3 / 359 | 3 / 420 |
| Pick a card | — | 1 / 206, 1 / 198 | 1 / 250 |
| Grow | 7 / ~800 | 5 / 615, 5 / 611 | 5 / 720 |
| Throw + their turn | 23 / ~2,430 | 18 / 2,070, 18 / 2,122 | 18 / 2,450 |
| Settings open / close | — | 0 / 54, 0 / 24 (both runs) | 0 / 65, 0 / 30 |

`web/e2e/motion-cost.ts` (`futa04`, 390×844, 4x CPU), 8 interleaved runs per build (4 with each
build first), median main-thread ms summed over Blast + Bomb + Huge cut + Bloom; before `034d504c`,
after `648bc2a3` (everything above except the wording pass):

| | before | after |
| --- | --- | --- |
| all four effects (task ms) | 5,768 (5,070–6,305) | 5,519 (5,175–5,850), −4.3% |
| style / layout / script | 1,497 / 204 / 502 | 1,394 / 193 / 484 |
| longest task (median) | 227 ms | 201 ms |
| worst p95 frame gap | 50 ms | 50 ms |
| Blast / Bomb / Huge cut / Bloom | 1,395 / 1,532 / 1,891 / 843 | 1,294 / 1,497 / 1,896 / 802 |

Better, mostly in style work, but inside this machine's spread (pass 3 above); the steady readings
are the counts in the tap table and the restyled-element count.

`web/e2e/performance-lifecycle.ts` (`futa05`, two runs per build, alternating; median task ms per
second):

| | before | after |
| --- | --- | --- |
| board idle, 390 / 1440 (task ms, rAF) | 6.0 / 5.1, 0 | 8.7 / 5.7, 0 |
| menu asleep, 390 / 1440 (task ms, rAF) | 3.6 / 4.2, 0 | 4.8 / 4.3, 0 |
| planet at rest, 390 (task ms, rAF) | 9.0, 0 | 9.2, 0 |
| planet, 3,000 owned tiles, 390 (task ms, rAF) | 11.9, 0 | 10.0, 0 |
| planet drag + zoom, 390 / 1440 | 813 / 984 | 822 / 996 |
| planet 3,000 tiles drag, 390 | 663 | 631 |
| hidden, 390 / 1440 (task ms, rAF) | 47.9 / 88.7, 0 | 68.4 / 30.5, 0 |
| 10 navigations, 390 / 1440 (`/v1/` requests) | 107.5 / 115 | 107 / 116 |

Level. No frame at rest or while hidden on either build. The hidden row moves both ways (worse at
390, better at 1440) and the board-idle row's first window is always the high one: timing noise at
a few ms per second. Listeners +5 to +10 at the menu and the board, fixed, not growing: the app-size
memo (4), the speed recorder's visibility and page-hide listeners, and the sound's visibility pair
now added at the menu instead of the first tap.

`web/e2e/performance-offline-soak.ts` (3 games, forced collection): no errors; heap after game 1 / 2
/ 3 12.97 / 13.76 / 14.02 MB before, 12.82 / 13.53 / 13.74 MB after; nodes 3,569 / 3,744 / 3,746 →
3,580 / 3,755 / 3,757 and listeners 599 / 614 / 624 → 605 / 620 / 630 (the same fixed offset, the
same growth per game).

The wording pass (`b7dcc3a6`) was measured by count only: `web/tests/bomb-text.test.ts` checks that
the quick path gives the same text as the full rewrite for every string in the game, and the
browser suites below pass on it.

Not re-run: the online soak, `territory-smooth` (nothing on the Planet changed), and anything on a
real phone.

### The room's light without a whole-page restyle (2026-12-05)

**Found** with Chrome's style-invalidation trace of a Grow (`futa05`, 390, 4x CPU): the biggest
style passes were 652 and 687 elements, 37–52 ms each, caused by "inline CSS style declaration was
mutated" on `<html>`. The display's tone (amber at rest, green for a Grow's beat, red for a Bomb's)
was published as four custom properties on `<html>`; custom properties are inherited, so every
change restyled every element. Twice per Grow, four times per throw and the bot's turn.

**Fix** (`28beba3e`, `player/light.ts`). The tone goes on `<html>` as `data-light-tone`; one
generated rule gives its values only to the parts that read the light (`LIGHT_SCOPES`: the display's
bloom, the chat and Match Intel keys, the board's target and painting layers, the outcome wash, the
lesson pointer, the pause keys, the Planet's keys). Amber stays on `:root`. The same tone change now
restyles 10–13 elements. `web/tests/light-scope.test.ts` reads every stylesheet and the CSS inside
the modules and fails if a rule that reads `--light-*` is outside those parts. In the browser, every
lit part shows each tone's exact values through a Grow, a Bomb and the bot's turn; `room-light`'s
measured light is the same before and after (its seam check fails on both builds, as before).

`web/e2e/motion-cost.ts` (`futa04`, 390×844, 4x CPU), 8 interleaved runs per build, before
`29bb4856`, after `28beba3e`, median main-thread ms over Blast + Bomb + Huge cut + Bloom:

| | before | after |
| --- | --- | --- |
| all four effects (task ms) | 5,978 (5,470–6,943) | 5,683 (5,487–6,296), −4.9% |
| style / layout / script | 1,482 / 221 / 546 | 1,317 / 211 / 504 (style −11%) |
| longest task (median) | 175 ms | 152 ms |
| Blast / Bomb / Huge cut / Bloom | 1,509 / 1,668 / 1,919 / 921 | 1,383 / 1,630 / 1,854 / 859 |

`web/e2e/tap-budget.ts` passes with the same counts (draw 3 / 359, grow 5 / 619, throw 18 / 2,144).

**Checked, not a regression: `cold-start-slow` on CI.** The work branch's CI run of `29bb4856` failed
it once ("after 12 s on the main menu: achievements took 2,576 ms, limit 2,500"); the same commit
passed on `futa0.5-online`. The Planet's part of that visit read 383–819 ms in the 18 CI runs before
it (722 and 751 ms on commits before this pass), and 1,207 ms in the failing run. Locally, 6 visits on
each of 6 commits across the pass (4 cores): 608–703 ms, the same on every commit. Pinned to 2 cores
(`taskset`), 15 visits each: median 717 ms before the pass and 742 ms after, ranges overlapping
(519–851 and 365–891). One slow CI run, recorded rather than retried away: the limit stays.

### Opening PLAY: the stars are drawn on screen, never copied (2026-12-05)

**Found** with a CPU profile of the PLAY tap (`futa05`, 390, 4x CPU): 192 ms of script, 166 ms of it
`drawImage`. Opening PLAY freezes the menu's planet, which hands the sky back to the star backdrop
(`player/space-backdrop.ts`), and the backdrop redraws both star layers. Each layer was drawn on one
hidden graphics canvas and then copied into a picture canvas on screen: two screen-sized copies out
of the graphics context. The same redraw runs every 20 s slide while a menu or a game is open.

**Fix** (`8c00d727`). Each layer has its own graphics canvas, the one on screen
(`SpaceRenderer(canvas, { keep: true })`): the drawing buffer is preserved, so the picture survives
being hidden and shown with no new drawing, and a lost graphics context is restored and drawn again.
Nothing is copied. Same shader, same values: the stars shown on screen read 61–99 bright points before
and after on Chromium (screenshot count, three runs each).

New suite `web/e2e/space-backdrop.ts` (+ `space-backdrop-ios`, WebKit), in CI: opening PLAY copies no
screen-sized picture; both layers are painted and cover the screen; the stars show in a screenshot
after PLAY opens, after the backdrop is hidden and shown with no redraw, and on a second visit (a
screenshot with the backdrop hidden is the blank control: 0 bright points).

PLAY tap, 4x CPU, software GPU, six runs per build (before `790072a5`, after `8c00d727`):

| | before | after |
| --- | --- | --- |
| longest frame after the tap | 188–275 ms | 0–77 ms |
| script in the second after the tap | 282–351 ms | 150–249 ms |
| main-thread task in that second | 1,074–1,321 ms | 936–1,112 ms |

`performance-lifecycle` (2 runs per build, same two builds): level on every screen; the settled
planet, the asleep menu, the hidden page and the idle board request no frames on either build
(menu asleep 4.2 → 4.0 ms/s, board idle 6.6 / 10.1 → 5.7 / 7.4 ms/s at 390 / 1440).
`performance-offline-soak` (3 games): no errors; nodes 3,582 / 3,757 at the ends of games 1 / 2 on
both builds; listeners +4 (the two star canvases' context-lost and context-restored listeners),
fixed; the first idle window of each game 120–137 → 50–77 ms of task (the stars' first paint).

### The in-game menu: one whole-page restyle to open, not two (2026-12-05)

**Found** with Chrome's style-invalidation trace and a log of page-wide class changes and forced
reads (`futa05`, 390, 4x CPU). Opening the pause plate set `body.paused` and `html.game-veiled`, then
the veil gate read the veils' boxes (a forced layout) BEFORE the plate itself was shown: a whole-page
pass in the middle of the change. The gate's edge then re-rendered the whole match only to quiet the
board's ambient life, and the HUD's name fit read layout again: a second whole-page pass. Removing the
`backdrop-held` pause rule alone changed nothing (`body.paused` restyles the same elements), so the
rule stays.

**Fix** (`d3b90fad`). The sheet code tells the gate when it is showing a sheet (opening, or one still
fading out) and the gate holds without reading layout; it can only hold on that word, and whether any
veil is left is always read (`web/tests/render-gate.test.ts`). A veil covering the match redraws only
the ambient life (`syncAmbient`); when it lifts, the match still re-renders in full, so changes made
under the sheet (Settings) show.

Whole-page style passes (Chrome trace, elements per pass; three runs each, before `8c00d727`, after
`d3b90fad`):

| | before | after |
| --- | --- | --- |
| open the in-game menu | 2 (661 + 718 el, 93–97 ms) | 1 (682–714 el, 58–83 ms) |
| close it | 3 (713 + 112 + 658 el, 131–151 ms) | 2 (681–713 + 636–658 el, 95–156 ms) |

Opening is one pass shorter every time. Closing loses its middle pass, but the times overlap: that
part is fewer passes, not a measured saving. Total style time in the 0.8 s after the tap is too noisy
at this size to show either (89–204 ms open on both builds). `web/e2e/tap-budget.ts` gains the two taps: opening the menu 0 whole-match redraws and
69 page changes (ceiling 85), closing it 1 and 104 (ceiling 125).

**Also fixed: the admin dashboard check** (extra regressions, `c631fa9d`). It failed on
`futa0.5-online` since the speed reports landed: the Ops screen reads `/v1/admin/speed`, the suite's
in-process server had no speed store, and the 404 was logged as two failed loads. The suite's server
now has one, as the deployed server does, and checks the empty speed summary.

Not re-run for these two: `motion-cost` (`futa04` has no star backdrop and its effects do not open a
sheet), the online soak, `territory-smooth`, and anything on a real phone.

### A first visit on a slow phone: the menu arrives with its globe, ~5 s sooner (2026-12-06)

**Measured how** (`futa05`, 390×844, Slow 4G = 1.6 Mbps and 150 ms, 4x CPU, software GPU, no service
worker, the build served gzipped as the host does): the moments the page reaches, read in the page
(the app's ready signal, the globe's first paint, the dark cover starting to fade and gone), plus a
filmstrip and every request with what asked for it. The main thread was idle ~73% of the visit: on a
slow link the first visit is decided by WHEN bytes are asked for, not by the phone's processor.

**Found.**
- The six card faces (~560 kB) downloaded from 3.8 s to 7.4 s, beside the in-game parts the app's
  ready signal waits for. The cold-start pass had moved them after ready (`player/cards.ts`,
  `warmCardArtWhenReady`), but `mountCards()`, which boot runs early, started them again.
- The player's in-game parts were fetched as a chain: the teaching panel, then the camera, then the
  styles, the thumb and the fonts, then the cockpit, the glass and the guides.
- The menu's globe is drawn by the online lobby, whose code came as a second chain (the lobby, then the
  online index, the server client, the endpoint config), started only after all of the above. The
  globe painted at ~11 s; the cover had already lifted at ~9 s on its time limit, so the menu showed
  without its globe and the globe appeared 2.4 s later.
- `player/cards.ts` (the cards' stylesheet and four suit inks inlined as pictures, ~39 kB compressed)
  was in the first download because the starter ritual imported one function from it.

**Fix.**
- `mountCards()` no longer asks for a picture (`web/tests/card-art-after-menu.test.ts`); the faces
  start at the ready signal, and a match still awaits them before it deals.
- Every in-game part is asked for at once at the top of `mountPlayerEnhancements`; the mounts keep
  their order.
- `app/online-code.ts` asks for the lobby's four modules together, before boot waits for anything; the
  lobby's install awaits the same promise (`web/tests/online-code.test.ts`, which also checks those
  modules do no work when they load).
- The faces' loader moved to `player/card-art-load.ts`; no module of the app imports the card styling
  directly any more (same test file), so it is no longer in the first download.

Same probe, before (`c1e08d0a`) and after alternating, three runs each, with the unit tests running on
the same machine (so both are slower than on a quiet one):

| | before | after |
| --- | --- | --- |
| app ready | 7.47–7.54 s | 4.97–5.46 s |
| globe painted | 11.29–11.49 s | 5.96–6.97 s |
| cover starts to fade | 8.91–8.94 s, globe not there yet | 6.15–7.15 s, with the globe |
| cover gone, menu complete | ~11.3 s (globe pops in) | 7.11–8.12 s |

On a quiet machine the after build measured: ready 4.95–5.01 s, globe 5.97–6.02 s, cover fading
6.09–6.14 s (3 runs). Nothing changes on a fast link or for a returning player (the service worker
serves the saved build); first paint and the first dark frame are unchanged (~1.2–1.8 s).

**Tried and not kept (measured).**
- Not waiting for the in-game parts before the ready signal: no change (ready ~5.0 s), because the
  link, not those parts, was the limit by then.
- Asking for the boot's second wave of code from the page itself (`modulepreload` links for the 37
  chunks boot imports): the cover faded ~0.3 s sooner (5.80–5.99 s). A candidate for later; it needs
  a build step to list the chunks.
- Starting the board's pictures after the globe instead of at ready: the board's pictures and the
  globe barely overlap now; the instant-Continue reason in `ui/defaultArtBoard.ts` stands.

**Noted for later.** The boot's code compresses ~13% smaller with Brotli than gzip (681 → 592 kB over
the 92 files a first visit loads), which the host can only serve through a proxy such as Cloudflare.
On a first visit with no service worker the fresh-page check (`logic/fresh-shell.ts`) downloads
`index.html` again during boot (14 kB), for a page that just came from the network.

**Two faults the earlier globe exposed (CI, `f181624c`), fixed before it reached /test.**
- *The globe sat 12 px above the logo group* (`sphere-test`, every route, and on the iPhone engine).
  The menu column re-centres by itself when the wordmark's font arrives or a key appears, with no
  change of window size. A turning globe re-reads the group every frame; a globe at rest (reduced
  motion, asleep, behind the start-up cover) kept the frame it took before the column settled. Once
  the globe mounted sooner, CI caught it before the font. This was already true for reduced motion
  before this pass. Fix: the group announces each re-fit (`LOCKUP_MOVED`, `player/planet-lockup.ts`)
  and the globe frames on it again (`reframe`, `sphere/planet.ts`): one draw, and only when the frame
  really changed, so the settled planet still requests no frames. `sphere-test` now moves the column
  on purpose (a bigger wordmark) on every route and with reduced motion; with reduced motion it failed
  (globe 55 px off, then 12 px off after the column moved back) and now passes.
- *"ResizeObserver loop completed with undelivered notifications"* (`art-lab-ios`, a page error in
  WebKit, on every CI run after the loading fixes and never before). Bisected locally, 4 runs per
  build: `c1e08d0a` 0 of 4 failed, the card step 4 of 4; that step with the faces loading during boot
  again 0 of 4. When the faces finish decoding they switch on classes on `<html>` (a whole-page
  restyle). Added in the decode's continuation, which WebKit can run inside a rendering step while
  resize observers are being delivered, the restyle resized the hand and the HUD where the browser
  could not report them. The classes now land in a task of their own, and a match still waits for them
  (`web/tests/card-art-after-menu.test.ts`): 0 of 4 failed. Also tidied while tracing it: the logo
  group's observer fits the logo in the next frame instead of inside its callback, since the fit
  resizes the column the same observer watches (`web/tests/planet-lockup-observer.test.ts`); a window
  resize still fits at once.

**The planet re-measured for these fixes** (`performance-lifecycle`, `futa05` built as CI's planet
suites build it, two runs per build alternated, before `c1e08d0a`, after `f6d76e00`). Level on every
screen. The settled planet, the asleep menu, the hidden page and the idle board request no frames on
either build (menu asleep 5.0 / 6.2 → 3.7 / 3.3 ms of task, board idle 5.5 / 5.7 → 4.6 / 4.8 ms, at
390 / 1440). Ten menu ↔ window round trips: the same draws (458–474 → 464–484 at 390, 298–316 → 316 at
1440), layout reads, long tasks and frame gaps; ~35 more animation-frame callbacks that draw nothing,
which are the logo group's fit moved to the next frame (one per menu shown or hidden).

**Then fixed at its cause: the beta line moved the whole menu after it showed** (CI, `sphere-test`
on b9722d46: "/3/: the globe is centred on the logo group", 641.0,321.8 vs 641.0,333.6). The globe was
12 px off the group for a moment after start-up: locally 4 of 24 route loads at the check (probe
`menu-centre`, 8 rounds of `/`, `/2/`, `/3/`). Logging the column every frame showed what moved: the
beta line under the wordmark went from 28 px to 18 px tall ~0.7 s in, the column shrank 23.6 px and,
centred, moved 11.8 px. The built page paints that line from the first frame (vite.config.ts) so the
column's height is final, but its look lived in `feedback/mount.ts`, a module that loads after the
menu: until it came, the link was a grey system button (14.4 px type, a 2 px border) and the line had
the plain tagline's 14 px margin. A person saw that too, the menu and its logo shifting 12 px.
The line's rules now live in `style.css`, the sheet of the first frame. Measured with the app's script
held back (so the page is as it paints before any module) and again once the feedback module owns the
line, at 390×844, 1280×720, 844×390 and 320×568: the line is 18 px with its 44 px link in both, its
type, colour and margins identical, and the settled menu is exactly what it was (column heights 396.5,
461.9, 296.6, 356.5 px; wordmark tops 275.5, 209.7, 80, 148 px, before and after). The short-screen
size the stylesheet gave the line (0.7rem) had never shown once the module's sheet arrived, so it is
gone and the line keeps the size it always settled at. After: 24 of 24 route loads centred.
`sphere-test` now holds the app's script back and checks the line's look on the first frame
(Chromium and WebKit); `menu-beta.test.ts` keeps its rules out of the late module.

**Also fixed: a cut name in Your matches** (extra regression checks, `your-matches-grid`). The server's
widest name, WillowBadger, needs 114 px and the name column had 108 px on a 360 px phone; the run that
drew it failed, the others passed. The suite now tries that name on every run. On screens 380 px or
narrower the gaps between the columns (10 → 7 px) and the row's left inset (16 → 12 px) give the name
10 px; the state column keeps its width, because "Their turn" fills it (a narrower one cut it).

### Match chat: Enter is never swallowed while the chat catches up (2026-12-06)

Extra regression checks failed in `match-chat` on 2026-12-04 and 2026-12-06 ("Sent on my own turn"
never reached the opponent); locally 1 run in 3. The cause was in the page, not the test or the
server: opening the chat, and every message that arrives, reads the history again, and the Send key
was disabled for that read. A browser ignores Enter in a form whose submit key is disabled, so a
message typed and sent at once (or while an opponent's message was arriving) was silently kept back in
the box; a tap on Send did nothing either. Logging in the page hid it (the logging's own delay let the
read finish first), so the suite now holds the opening read until Enter is pressed: before the fix the
message was never posted, after it it goes out at once (3 of 3 runs). Send is still closed until the
chat's first read (the composer is too), and the controller already ordered a send against a read in
flight: `match-chat.test.ts` now pins that a read begun before a send cannot undo it.

## Performance pass, part 4: idle sleep and one long sitting (2026-12-06)

**Asked** (owner, 2026-12-05, plan question 2: "yeah"): a phone left on the table with the game open
kept its endless decoration going for ever. Plus one long sitting, to see that nothing grows.

**Idle sleep** (`web/src/ui/idle-sleep.ts`, mounted once in `main.ts` beside the hidden-tab pause).
After 20 s with no touch, key, wheel or mouse move, each endless decorative loop that has itself run
20 s finishes the beat it is on and holds that beat's end pose; a loop with more than 6 s of its beat
left (the background dust, 46–72 s beats) holds still where it is. The first touch brings each loop
back at the moment its old rhythm would begin a beat, so the hand's staggered breathing wave stays
staggered. The star background (a chain of 20 s slides, a redraw per slide) stops and slides on with
it. Loops that carry information never rest: the LED's scrolling text, the Bloom key's recipe slides,
waiting dots, a working key, the live clock's last five seconds, a recording dot, the duel bar's lane.
`web/tests/idle-sleep.test.ts` sorts every endless loop in `web/src` into one list or the other, so a
new loop is classified on purpose. The Planet keeps its own 45 s rest; the hidden-tab pause still owns
hidden pages (idle sleep decides nothing while the page is hidden).

Endless animations running with nobody touching (`futa05` built as CI builds it, 390×844, software
GPU): board on my turn 25 → 0 (every animation 27 → 0 by 27 s), menu 7 → 0, Planet 7 → 0. Engine facts
probed in Chromium and WebKit: a loop given finite iterations finishes and holds its end with
`fill: forwards`; given `Infinity` back it would jump to its old timeline time, so the wake puts the
held time back itself.

**The wind-down, measured and cut.** Ending 13 loops' beats is work of its own, and the lifecycle
measurement showed it. Traced on the board (4x CPU): Chromium draws every frame for ~40 ms before a
finite animation ends, and each of those frames restyles every animated element on the page (62 at
first), so each loop's end cost 4–6 frames. Each beat is now ended with one `finish()` 60 ms before
its end (`FINISH_LEAD_MS`: the last few frames of a beat that eases to rest; the eased loops move ~0.1% of
their range there, the few linear ones stop at that moment anyway): 2 frames per loop. The early end
reads only `startTime`, `currentTime` and `getComputedTiming()`, because on a CSS animation `playState`
and `getTiming()` make Chromium restyle every animated element first (probed: 40 of 40). A hidden
page, or a loop someone else paused, removed or retimed, ends its beat by itself.

Main-thread work after the last touch, board on my turn, 4x CPU, 2 s windows, two runs per build:

| | before idle sleep (`41335f7f`) | idle sleep as first built (`b3de3da5`) | with the one-step end |
| --- | --- | --- | --- |
| 20–24 s | ~85 ms | ~375 ms | ~280 ms |
| 18–28 s | ~590 ms | ~750 ms | ~605 ms |
| every 2 s from 28 s on | ~30 ms, for ever | ~3 ms | ~3 ms |

**A loop that began late got less than its 20 s.** The same measurement caught a second fault: every
loop that started while the page rested shared the first one's 20 s count, so a board that came up
without a touch (back from another app, an opponent's move) rested 7 s after it opened. Each loop now
waits until it has run 20 s itself (its `startTime` against the document timeline), and the page comes
back when the next one comes of age.

**The lifecycle measurement** (`performance-lifecycle`, `futa05` built as CI builds it, 4x CPU, two
runs per build alternated, before `41335f7f`, after `0ddbe177`). Level on every screen: the settled
planet, the asleep menu, the hidden page and the idle board request no frames on either build (menu
asleep 2.8 / 3.4 → 2.5 / 3.6 ms of task per second at 390 / 1440; ten menu ↔ window round trips 992 /
1006 → 998 / 1006 with the same draws). Two differences, both understood:

- *The idle board* (three 4 s samples, 6–18 s after a board that opened without a touch): median
  5.5 / 4.8 → 11.1 / 11.3 ms per second. One sample of the three holds idle sleep's check at the
  20 s mark: listing the page's animations makes the browser restyle every animated element once
  (probed: `document.getAnimations()` itself does it), and here every loop was too young to rest, so
  the check only re-arms. The other samples match the before build's (at 390, first run: 11.9 and
  2.8 vs 13.6 and 2.5). Before the second fix
  the window also held the wind-down of loops resting 7 s after they began. On a real phone the check
  is a few milliseconds, once per quiet spell; the longer view is the table above (from 28 s on, a
  tenth of the work).
- *Event listeners*: +7 on every screen, constant (idle sleep's own: four kinds of input,
  `animationstart`, `visibilitychange`, `pageshow`).

**The offline soak** (`performance-offline-soak`, three games each, no touches at all, so idle sleep
is live throughout): level. Game lengths 83.0 / 77.9 / 81.7 → 82.7 / 78.1 / 81.7 s, frames drawn
during play 1292 / 1170 / 1464 → 1279 / 1165 / 1472, layout reads identical, heap at the end 13.77 →
13.83 MB, DOM nodes identical, no page errors. Its 4 s idle windows swing between ~10 and ~150 ms on
both builds (and on earlier runs), so they are not compared.

**One long sitting** (`web/e2e/long-session.ts`, new, by hand: complete offline games through the
real resume handler, each followed by a Planet visit, in one document with no reloads; collected and
measured after every round). Twenty games on `2baee7fa`:

| round | 1 | 2 | 5 | 10 | 12 | 15 | 20 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| JS heap (MB) | 13.59 | 14.33 | 14.99 | 16.08 | 16.41 | 16.35 | 16.83 |
| DOM nodes | 3790 | 3796 | 3861 | 3844 | 3914 | 3557 | 3846 |
| event listeners | 672 | 682 | 679 | 672 | 699 | 662 | 687 |

Documents 4 and canvases 6 in every round; no browser errors. The heap grew 2.2 MB from rounds 2–4 to
rounds 18–20, almost all of it in the first eleven games; rounds 12–20 stay within 16.28–16.83 MB,
which reads as caches filling rather than a leak. Nodes and listeners do not grow. Then, left alone on
the board: nothing running at 27 s, no frames asked for, and a mouse move brings the loops back. Six
games on `0ddbe177` (both fixes): heap +0.41 MB, nodes +9, listeners −3, the same idle result (0
running, 22 endless loops back after a move), no errors.

**Not measured.** A real phone; WebKit for the one-step end (Safari has `finish()`, and a loop
that cannot end early ends by itself, so the fallback is the first build's behaviour).

## 0.9 release: skins live at the live address (2026-12-08)

What changed in or near the protected areas: no rendering code. One route test moved
(`web/src/switches.ts`, `SKINS_LIVE`): the live address now gets what /test has had since
2026-12-03, the eight-set planet atlas (`planet-all-8.webp`, 2048 x 1024, 241 kB, in place of the
four-set 1024 px one, 153 kB), the overhang pass (`planet-spill-8.webp`, 7 kB) and the homes pass
(`planet-homes-8.webp`, 84 kB). They are still asked for only when a claim on screen wears a set (the
menu) or the Planet is opened, at low priority on the menu, decoded off the main thread and uploaded
once.

Three builds, the same machine, one after another, each built the way CI builds `futa05`: **live**
`c500d65c` (Beta 0.87 as players have it), **/test** `9dd86444`, **release** `d23a0243`.

**The lifecycle measurement** (`performance-lifecycle`, Chromium software GPU, 4x CPU, three 4 s
samples per screen, median main-thread task ms per second; the fixture is the live address):

| screen (390 x 844) | live | /test | release |
| --- | --- | --- | --- |
| planet at rest | 9.6 | 11.7 | 11.3 |
| planet at rest, 3,000 owned tiles | 10.4 | 14.0 | 41.8 |
| menu asleep (47 s) | 5.4 | 2.2 | 3.3 |
| page hidden | 56.7 | 76.2 | 73.6 |
| idle board | 8.0 | 11.4 | 9.4 |
| ten menu ↔ Planet round trips | 998.5 | 990.9 | 993.0 |

No frame is requested by the settled planet, the asleep menu, the hidden page or the idle board on any
of the three (0 animation frames in every such sample). The 3,000-tile row is one-off timers landing
in a 4 s window, not drawing: its three samples are 9.1 / 10.4 / 56.1 on live, 9.8 / 14.0 / 42.7 on
/test and 14.3 / 41.8 / 59.7 on the release, with 0 frames in all nine. At 1440 x 900 the planet is
still inside its opening seconds when sampled on this machine (about 2.5 slow software frames a
second on all three builds alike: 1,035 / 1,097 / 1,137 ms); asleep it is 4.9 / 4.3 / 3.0 and the
idle board 6.4 / 9.1 / 12.6. No browser errors on any build.

**The settled planet with skins, at the live address.** `web/e2e/planet-skins.ts` proved this on
/test/ only. It now takes the address (`PLANET_ROUTE`), and `web/e2e/planet-skins-live.ts` runs it at
`/` in CI. On the release build, both addresses alike: 7 skinned tiles with no owner colour, 3 tiles
laying their overhang over the tiles above, and at rest **0 frames and 0 texture uploads in 2 s**.

**A first visit on a slow phone** (the built files served gzipped, Slow 4G 1.6 Mbps / 150 ms, 4x CPU,
no cache, no worker, five runs, medians):

| | live | /test | release |
| --- | --- | --- | --- |
| first paint | 1,332 ms | 1,300 ms | 1,352 ms |
| first content | 1,772 ms | 1,772 ms | 1,784 ms |
| the game says ready | 8,130 ms | 5,344 ms | 5,382 ms |
| transferred before ready + 4 s | 1,733 kB | 1,149 kB | 1,149 kB |
| requests | 150 | 149 | 149 |
| longest single task | 834 ms | 749 ms | 756 ms |

The release is ready 2.7 s sooner than what is live today and moves a third less data; /test and the
release are level, as they should be (the same code at that address until the Planet opens).

**A returning player's update** (new probe, by hand: one https origin, one browser profile, the
live build's files replaced by the release's underneath it, exactly as a deploy does; the offline
worker only exists at the live address, so /test never exercises this). Chromium and WebKit alike:
the first launch after the deploy shows Open Beta 0.9 with no page error, no missing file and no
broken picture (the old worker's one `HEAD` for the old entry file answers 404 and it hands over the
deployed page); saved data is kept; the next launch is the same. Offline after the update the saved
page is 0.9 (Chromium; Playwright's WebKit cannot go offline for a navigation, so that one is not
checked there). An app that is left OPEN across the deploy: on the release build a later release's
worker takes over within 3 s. On today's live build (`c500d65c`) the new worker was still waiting
after 90 s, so a player who has the game open during this release keeps 0.87 until they open it
again; that is the build already on players' devices and nothing shipped now can change it. A
minimal worker pair in the same harness hands over at once, so it is the old build, not the harness.

**Not re-run:** `motion-cost` and the offline soak (no board, effect or timer code changed; the
skin effects an account now gets at the live address were measured when they were added on /test),
the online soak, and anything on a real phone. `sphere-test` fails four timing checks ("no jump"
at both sizes and two desktop zoom checks) on this container for the release AND for `9dd86444`,
which passed them in CI; CI on the pushed commit is the arbiter.

## 0.9 live: soak pass (2026-12-09)

**Asked** (owner, 2026-12-09: "run the soak tests why not"), the day after 0.9 went live. Every soak
this doc relies on, re-run on the live build, **0.9** `7864993e`, beside the previous live build,
**0.87** `c500d65c`, where a soak has two sides. The same machine, one suite at a time, each build
made the way CI makes it. No code changed for this; it is a check, not a pass.

**Offline soak** (`performance-offline-soak`, six games against the bot, heap read after a forced
collection at the end of each game):

| | game 1 | 2 | 3 | 4 | 5 | 6 | growth 1 → 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0.9 heap (MB) | 13.54 | 14.29 | 14.50 | 14.66 | 14.86 | 15.04 | 1.50 |
| 0.87 heap (MB) | 13.11 | 13.89 | 14.15 | 14.32 | 14.61 | 14.75 | 1.64 |

0.9 sits a steady 0.3–0.4 MB above 0.87 from the first game and grows a little less over the six
games (the offset is fixed, so it is something 0.9 holds from the start, not a leak; not traced). Page nodes are identical game by
game; listeners a constant +23 (fixed, not traced). No browser error on either build.

**Sound soak** (`audio-soak`): 240 cues, 14 audio nodes kept, level from the first cue to the last,
as recorded before.

**Online soak** (`online-soak-teardown`, 15 matches of 10 turns, every exit route): all PASS. After
every exit 0 intervals, 0 animation frames and 0 sockets left; listener drift −4 to 22; page nodes
grow 7.8 per match at the tail; a hidden tab makes 0 requests; the retained heap's tail drift is about
157 kB per match (guard 1,024 kB; earlier records 134–271 kB). Heap 9.07 MB at start, 14.49 in the
middle, 15.97 / 16.04 at the end; a reload gives back 9.17 MB. 10 storage keys. (The rising
"detached" listener count is the probe's own bookkeeping: docs/history/ONLINE-POLISH.md.)

**Effect cost** (`motion-cost`, 4x CPU, eight runs per build, the two builds alternating): summed
main-thread median **5,791 ms on 0.9 against 6,031 ms on 0.87** (ranges 5,045–6,845 and
5,530–6,675), level. Per move, 0.9 / 0.87 task ms: Blast 1,409.5 / 1,398, Bomb 1,585.5 / 1,668.5, the
huge cut 1,848.5 / 1,997, Bloom 862.5 / 909.5.

**One long sitting on 0.9** (`long-session`, 20 games without a reload, 390 x 844, software WebGL,
sound off, idle sleep live): heap 13.64 MB after game 1, then 16.04 at game 9 and a plateau of
16.38–16.92 MB from game 11 on (growth 2.24 MB, most of it in the first ten games). Page nodes
3,558–4,061 with no trend (−80 from first to last), listeners 660–712 (−5), always 4 documents and 6
canvases. After 27 s on the board with nobody touching, **0 animations running** (45 before); a mouse
move brings the endless loops back. No browser error. The record of 2026-12-06 (`2baee7fa`): 13.59 →
16.83 MB, plateau 16.28–16.83 from game 12, nodes about 3.5–3.9k, listeners about 660–700. Level.

**Not checked:** a real phone, WebKit, and a sitting longer than 20 games.

## The game's music, on /test only (2026-12-12)

**Asked** (owner, 2026-12-12: "Music engine expansion and implementing it in game as well as
clips"; later "have slightly different mode for music in game, leaving space for fx sounds ... The
music shouldn't be too loud too, background"). The plan and the design are in
[`docs/look/MUSIC-ENGINE.md`](look/MUSIC-ENGINE.md). What matters here: the music is offered on the /test
route only and is off until the player turns it on; with it off there is no worker, no audio node
and no download. With it on:

- **No timer and no frame is added.** A worker (`web/src/music/music.worker.ts`) writes one
  32-second section at a time; the audio clock starts each one, and a section's own ending is what
  asks for the one after next (`web/src/music/player.ts`). Making room for a game sound (a small dip,
  or a step back under a big moment) is two scheduled changes of one gain, set when the sound plays.
- **Hidden means asleep.** The sound engine suspends the audio clock when the page is hidden, so no
  section ends and none is asked for.
- Never more than two sections are held (about 21 MB of sound at 32 kHz), never more than one is
  being written.

**Music on, measured** the way `performance-lifecycle` measures (same fixture and probe, 4x CPU,
390 x 844, the CI-style futa05 build, the game's own sounds off, on /test with Settings open; a
separate probe, not a CI suite). Median main-thread task ms per second, three 4-second windows
unless one is given:

| State | Task ms / s | Frames | Sections asked |
| --- | --- | --- | --- |
| Music off (before) | 2.3 | 0 | 0 |
| The first 4 s after switching on (first section written, in the worker) | 21.8 (one window; no long task) | 0 | 2 |
| Playing, nothing being written | 2.2 (2.2 / 4.8 / 1.1) | 0 | 2 |
| Page hidden, Music on | 1.2 (1.2 / 1.0 / 1.2), 0 timers | 0 | 2 |
| Hidden for 45 s more | | | 2 → 2 (nothing written while hidden) |
| Shown again, playing | 0.9 | 0 | 2 |
| Music off again | 0.6 | 0 | 2 |

No page error. A first run of the same probe earlier that day, before the in-game mode and the dip
under sounds were added, read 1.2 / 21.0 / 1.3 / 0.7 / 0.8 / 0.6: level. (One or two of the app's own
timers fired in the windows that follow a click; the player has none. Not traced.) In real time,
unthrottled, over 112 s the page's thread used 66 ms per 20 s with music on against 84 ms with it
off, both polled the same way: no measurable cost while it plays. Sections started exactly 32.000 s
apart; the longest page pause when a section arrived was 21 ms.

**The standard lifecycle run** (`web/e2e/performance-lifecycle.ts`, same build, Music off as every
player starts): no browser error, 0 frames at rest everywhere. 390 x 844, median task ms per second,
this run / the run earlier the same day / the 0.9 release record: Planet at rest 8.6 / 7.6 / 11.3;
3,000 owned tiles 10.1 / 8.7 / 41.8; menu asleep 2.8 / 2.3 / 3.3; page hidden 38.3 / 35.1 / 73.6; ten
round trips 994.2 / 993.2 / 993.0; idle board 10.8 / 12.2 / 9.4 (windows 10.8, 4.7, 10.9 and 13.5,
12.2, 5.1: 0 frames, 0 recalcs in the low windows, the same timers as before; the music adds nothing
on this route, so this is read as the spread between windows, not as a change). 1440 x 900: Planet
"at rest" 1,049 (inside its opening seconds, as recorded), menu asleep 2.6, page hidden 34.7, idle
board 10.0.

**Browser suites** `music` (Chromium) and `music-ios` (WebKit), 28 checks each, are in CI: live has
no switch, no player and no worker; on /test the row is 44 px and off; switched on, a 41-second
stereo section at 32 kHz arrives, the longest page pause under 200 ms, the second section starts
exactly 32 s after the first, two are held, a hidden page puts the engine to sleep, and a reload
writes nothing before the player's first touch.

**Not checked:** a real phone (speed of writing a section there, battery), and the app's stray
timers named above.

## 2026-12-12: the game's sounds varied by a hand (re-measured)

The ten sound fixes (`docs/look/MUSIC-ENGINE.md`, "The ten, fixed") changed sound files and one thing in
the sound engine: the nine most frequent voices are played a little under their level and a touch
brighter or softer from play to play (`VARY` in `web/src/ui/recorded.ts`). Brighter and softer are
TWO SHARED filters for the whole engine, built once on first use; no sound gets a filter of its
own, nothing ticks, nothing is random. No timer, socket, rendering or lifecycle code was touched.

`web/e2e/audio-resource-soak.ts` (sound on, 240 cues, CI-style futa05 build): **16 audio nodes
retained and level across the run** (120, 160, 200 and 240 cues all read 16), 499 created / 483
destroyed. Last recorded: 14 retained, 497 / 483. The two more are the two shared shelves, exactly
as designed; the count does not grow with play.

`web/e2e/sound-bank.ts`: passed (167 buffers baked once, 0 during play, 30 cues at 4x CPU with no
long task). The palette is 57 files, 431 kB (was 55, 417; limit 64, 440); nothing is fetched while
sound is off, as before.

Not measured: a whole match with sound on, on a real phone.

## 2026-12-13: eight details of feel (re-measured)

**Asked** (owner, 2026-12-13: "Do all 8 of the ideas"). The eight are listed in
[`docs/VISUAL-CONVENTIONS.md`](VISUAL-CONVENTIONS.md), "Eight details". What they touch here: the
board's turn rim, the Blitz clock, the film grain, the Planet's status line and wallet, and every
sheet's arrival. No timer, socket, heartbeat or render loop was added. Each effect is a CSS
transition, a counted CSS animation or a short script animation that ends by itself.

**What each costs, and when**

- **Turn lamp** (the only one on the board). Twelve turn changes on an idle practice board, 4x CPU,
  390 x 844 at 3x, software drawing, three rounds (a one-off probe, not a CI suite):

  | | Draw tasks / total | Frames in 700 ms | Frame gaps over 20 ms |
  | --- | --- | --- | --- |
  | Before: the rim switches in one frame | 72 / 430 ms | 42-44 | 0 |
  | First cut: the haloed line fades | 324 / 1,275 ms | 42-44 | 0-2 |
  | As shipped: the halo is off while the line fades | 324 / 1,035 ms | 42-44 | 0 |

  So a turn change now draws the board's edge for about 28 frames instead of one: roughly 50 ms more
  drawing per turn change on this software renderer, spread over the 460 ms fade, with the frame
  rate held. The first cut animated a filtered element, which the visual conventions forbid; taking
  the halo off for the fade removed a fifth of the cost and the rule is now pinned
  (`web/tests/turn-rim.test.ts`, `web/e2e/eight-details.ts`). Rounds 2 and 3 are quoted; round 1 ran
  while the match was still dealing and is noisier in all three rows.
- **Blitz clock**: one 330 ms opacity animation of one element per final-second tick (three a turn).
  No scale, so the clock's box is never re-laid-out. Segments fade 110 ms when they go out.
- **Film grain**: one new background position per arriving surface, at most four a second. The
  layer is never animated and its opacity never moves.
- **Dealt keys**: at most six 150 ms opacity/translate animations per arriving sheet.
- **Planet status**: one small canvas drawn once per change of state. SCANNING blinks through a CSS
  animation counted to 24, so it ends by itself; NO MAP does not blink.
- **Seeds balance**: nothing at rest; one transform animation per changed digit, then plain text.
- **Settings switch and selector plate**: transitions of the control's own pseudo-elements.

**The standard lifecycle run** (`web/e2e/performance-lifecycle.ts`, CI-style futa05 build, 4x CPU):
no browser error, 0 frames at rest in every phone window. 390 x 844, median task ms per second, this
run / the 2026-12-12 record: Planet at rest 7.1 / 8.6; 3,000 owned tiles 40.3 / 10.1 (windows 9.4,
40.3, 42.7; the 0.9 release recorded 41.8 for the same row, so this is the spread already on
record); menu asleep 2.0 / 2.8; page hidden 51.6 / 38.3 (0.9 release: 73.6); ten round trips 997.9
/ 994.2; idle board 10.9 / 10.8 (windows 11.4, 3.5, 10.9; 0 frames). 1440 x 900: Planet "at rest"
1,197 (inside its opening seconds, as recorded before: 1,049), menu asleep 3.6, page hidden 55.5,
idle board 9.3.

**Tap budget** (`web/e2e/tap-budget.ts`, same build): passed, 8 taps. Opening Settings 0 redraws,
2 layouts; opening the in-game menu 0 redraws, 4 layouts.

**Browser suites** `eight-details` (Chromium) and `eight-details-ios` (WebKit), 77 checks each, are
in CI: each detail in the built game, nothing left running after it arrives, and none of them moves
with Reduce motion on.

**Effect cost** (`web/e2e/motion-cost.ts`, futa04 build, 4x CPU, one run): main-thread task ms
Blast 1,377, Bomb 1,638, the huge cut 1,944, Bloom 773; summed 5,732 against the 0.9 record's median
5,791 (range 5,045-6,845). Level: the lamp's fade is drawing, not script, and these effects do not
change whose turn it is while they play.

**Not measured:** a real phone (the lamp's drawing cost on a phone's graphics chip is expected to
be far lower than on the software renderer used here, but that is an expectation, not a number).

**On this machine, not in CI:** `sphere-test` (Chromium), `planet-login` and `practice-streaks`
fail here, and fail identically on the commit before this work (`bb4b1978`, where CI ran them
green): the first on a software-renderer timing check, the other two because accounts never switch
on in this container. They are read from CI for this change, not from this machine.

## 2026-12-13: the shadow and light pass (measured)

Owner: "shadow and light pass ... Smart cheap". `web/src/ui/light-kit.css` gives every matte key a lit
top edge, a shaded bottom edge and two cast shadows, text fields an inner shade, and key words and
titles a 1px shade. It is CSS only: no element, picture, pseudo-element, filter, blur layer, animation
or transition is added (`web/tests/light-kit.test.ts`). What it can cost is paint and raster time
when a screen with keys is drawn, so that is what was measured.

**Paint cost, the pass against the old key finish.** Same build, same page, the old finish restored
by overriding the kit's tokens. Chromium, software raster, 390x844 at 3x, CPU slowed 4x, four rounds
each, means (range):

| Taps per round | Finish | Frames | Frames over 34 ms | Paints | Paint ms | Raster tasks | Raster ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Menu: open and close Play and Settings, 4 times (16 windows) | old | 489 | 80 | 249 | 120 (107-133) | 321 | 303 (273-363) |
| | light kit | 487 | 73 | 248 | 111 (101-118) | 320 | 340 (330-358) |
| Match: open and close the pause window, 6 times | old | 418 | 46 | 662 | 404 (363-454) | 1,459 | 2,944 (2,655-3,142) |
| | light kit | 410 | 51 | 649 | 424 (402-454) | 1,455 | 3,035 (2,842-3,349) |

The number of paints and raster tasks is the same, so the pass causes no extra drawing. Time is inside
the spread between rounds everywhere except the menu's raster time, whose mean is about 12% higher
(37 ms over 16 window openings on a 4x-slowed CPU, about 2 ms per opening there).

**How it was kept cheap.** The first cut gave a key its body with two blurred inner shadows (six
shadow layers). The body is now the key's existing gradient (`--lk-sheen`), which costs no blur, and
a raised part has no blurred inner shadow at all (four layers on a key, three on a small part; the
test pins this). The look is the same.

**Unchanged, re-run on this build.**

- Tap budget (`web/e2e/tap-budget.ts`): open Settings 0 renders / 2 layouts; open the in-game menu
  0 renders / 4 layouts; the same counts as before the pass on all eight taps.
- Lifecycle (`web/e2e/performance-lifecycle.ts`, 390x844, median task ms/s): Planet at rest 9.5
  (windows 24.3 / 6.9 / 9.5; 7.1 before) with 0 frames, 3,000 owned tiles 43.5 (9.5 / 43.5 / 59.7; 40.3
  before) with 0 frames, menu asleep 2.5 (2.0), idle board 9.2 (10.9) with 0 frames, ten round trips
  996.0 (997.9). At 1440x900: menu asleep 4.0 (3.6), idle board 9.6 (9.3). Every rest state still
  requests zero frames. The single-sample "page hidden" reading moved both ways (390: 51.6 to 34.2;
  1440: 55.5 to 104.7, one frame in the window) and is noise: nothing in the pass can run.

**Not measured.** A real phone. `web/e2e/motion-cost.ts` was not re-run: it runs on the 0.4 channel
build, which does not load the kit.


## 2026-12-13: waiting screens cost nothing (performance pass, measured)

Owner: "Perf optimisation pass ... everything is smooth and cheap to run". The taps, the first load
and the rest states were already measured and cut (parts 1-4 above). What had never been measured is
the board while the player is only LOOKING at it: their turn, cards in hand, nothing pressed.

**What was found.** `futa05` built as CI builds it, 390x844, CPU slowed 4x, per second of waiting:
the page restyled 48-60 times and spent 540-960 ms of every second working, on the draw, grow and
throw waits alike, for as long as the player waited (measured to 22 s; idle sleep could not rest it).
Chromium restyles every animated element on the page (about 70 on a board) in each frame in which
ANY animation has to be drawn by the page instead of by the graphics layer. Three things kept one on
the page:

1. *The joined-territory effects* (`drawTerritoryPulses`): each branch's heartbeat animated a dash
   offset, and the travelling light was an SVG `animateMotion`. Neither can run off the page, and the
   SVG one is invisible to idle sleep, so it never rested.
2. *The hand's pulse after each deal*: a card's endless CSS pulse cannot start on the graphics layer
   while a script animation of the same kind is on that card, and Chromium counts a FINISHED script
   animation as still there until it happens to clean up. The settle slide (`anim()`) left one on
   every card, so the pulse was page-drawn for about four seconds after every deal, sometimes longer.
3. *The weakest-link ring* (0.4 information look): hidden with `display: none`, still animating.
   From the turn it appears, about 36 style passes and 850 ms of work a second, for nothing on screen.

**What was changed** (the picture is the same; compared below).

- Branch heartbeat: a fixed dash moved with `transform` inside a group that carries the branch's
  position, angle and length; the light: one script animation of `transform` + `opacity`
  (`web/src/ui/territory-pulse.ts`, id `territory-light`, sorted into idle sleep's resting list).
- `web/src/ui/loop-handback.ts`: a finished one-shot that holds nothing gives up its element
  (`letGoWhenDone`, inside `anim()`), and one frame after the hand has settled each endless loop
  under it is set to the time it already has, which starts it again on the graphics layer. Everything
  is read first and written afterwards (a write between two reads is a restyle each time).
- The hidden ring no longer animates; `breathe` and `weak-pulse` animate `opacity`, not
  `stroke-opacity`.
- `web/tests/loop-cost.test.ts` lists every endless loop that is still page-drawn, each with its
  reason (13: the Planet's lamps, lessons and the coach, the live clock's last seconds, the older
  board looks' flowing strokes, two skin effects), so a new one is added on purpose.

**Waiting, before and after** (same conditions; style passes per second / ms of main-thread work per
second; before `de5e96b6`):

| Waiting to | before | after |
| --- | --- | --- |
| grow (1.5 s after the tap) | 60 / 542-922 | 9 / 124-151 |
| throw | 48 / 964 | 0 / 2-5 |
| draw, second turn | 59 / 902 | 7 / 158-180 |
| discard | 53 / 782 | 3-6 / 53-121 |
| any of them, 4-22 s in | 688-940 ms, never resting | 1-35 ms (0-12 passes); one 363 ms sample |
| weakest-link ring shown (turn 3 of seed 219682080, 0.4 look) | 36 / 845-867 | 0 / 13 |

"Their turn, right after my throw" is unchanged at 55-60 passes: the opponent is playing. The menu is
unchanged (the globe draws until its 45 s rest, by design). What is left on a waiting board is short
bursts averaging about 4 passes a second.

**Now a gate.** `web/e2e/tap-budget.ts` (in CI) counts style passes in two 2 s waits, budget 50, and
fails if anything animates under a `display: none` element. The build before the pass fails it with
159; this build reads 15 and 16 (14-20 over three runs). The eight tap counts are unchanged (draw 3
renders, pick 1, grow 5, throw 18, Settings 0, in-game menu 0, close 1).

**Same picture.** Heartbeat dashes: frozen frames of both builds match in Chromium and WebKit (a
12-pixel difference in the volcano crop). The light: position and brightness equal at 13 sampled
moments in Chromium (one 0.1 px rounding) and 7 in WebKit.

**Effect cost** (`web/e2e/motion-cost.ts`, futa04 build, 4x CPU, both builds run in turn on this
machine, which is slower today than when the 0.9 record was taken; task ms, median and range of seven
runs each):

| | before `de5e96b6` | after |
| --- | --- | --- |
| Blast | 1,605 (1,492-1,647) | 1,663 (1,445-2,237) |
| Bomb | 1,810 (1,694-1,981) | 1,813 (1,668-2,047) |
| Huge cut | 2,237 (2,118-2,370) | 2,122 (1,798-2,520) |
| Bloom | 1,019 (953-1,046) | 1,068 (952-1,109) |
| Sum | 6,590 (6,433-6,984) | 6,766 (5,983-7,597) |

Level within the spread. The first comparison (four runs each, before the hand-back read everything
first) had the Bomb 8% higher on the new build in all four; after that change the Bomb is level, and
switching the hand-back or the let-go off in the page (three runs per variant) moved nothing beyond
the spread, so the earlier 8% is not explained with certainty. Style passes per frame are the same or
lower on the new build (Bomb 1.17-1.19 both; Bloom 1.14-1.16 before, 1.12-1.14 after). Bloom alone,
18 plays per build in turn: median 916 (780-1,064) before, 955 (776-1,198) after, 87 and 85 passes.

**Unchanged, re-run on this build.**

- Lifecycle (`performance-lifecycle`, median task ms/s at 390x844; earlier record in brackets):
  Planet at rest 12.3 (9.5) with 0 frames, 3,000 owned tiles 52.2 (43.5) with 0 frames, menu asleep
  2.7 (2.5), idle board 11.6 (9.2) with 0 frames, ten round trips 988.1 (996.0), hidden 59.1 (one
  sample; 34-64 on earlier builds). At 1440x900: menu asleep 2.8 (4.0), idle board 10.5 (9.6). The
  three-sample medians move with which sample holds a timer; no rest state requests a frame.
- Offline soak (three games, no touches): 82.9 / 77.9 / 81.5 s (82.7 / 78.3 / 81.5 on the
  5 December build as measured on this machine), heap at the end 14.55 MB (14.73), no page errors.
- Long sitting (`long-session`, four games): passes; heap 14.76 and 14.87 MB after games 3 and 4;
  on the board at 27 s nothing is running, and a mouse move brings 23 endless loops back.
- Browser suites on this build: `tap-budget`, `pwa-launch`, `eight-details`, `eight-details-ios`
  (sphere build); `futa04-motion`, `living-territory`, `living-territory-ios`, `undo-nudge`,
  `card-tip`, `cockpit-wait`, `cockpit-wait-ios`, `futa04-smart-cockpit` (0.4 build).

**Left alone, on purpose.** The skins' butterflies and falling leaf (`SkinBoardView.drawLife`) are
still SVG motion and the skins' flowing lines (`skin-flow`) still animate a dash offset; the first
exist only where a tile is 40 px or more across and the second at 64 px or more, larger than the
phone board measured here. A skinned board on a large screen was not measured in this pass. Loading
was not changed.

**Found, not caused by this pass.** The by-hand suite `hand-life` fails "speed off: the hand does not
breathe" on this build and identically on the build before it.
*Resolved 2026-12-17:* not a game fault. Speed left the player's Settings on 2026-10-23 (owner:
"settings is just essentials"), so a saved Speed Off is ignored on these channels and the hand
breathes as at normal speed; the check expected the removed option. It now pins that rule (52 checks
pass). Reduce motion, the setting players have, still leaves the hand completely still.

**Not measured.** A real phone (the saving is in page work, which a phone pays in battery and heat as
well as in frames; the size of it there is an expectation). WebKit's own cost: Safari was checked for
the same picture and behaviour, not for work per second.

## 2026-12-13: tile cues and the heartbeat as light (measured)

Owner: the flat outline on a tile a Bomb is about to be used on "looks too cheap", and the Territory
heartbeat "looks like a 2d snake painted in paint ms". The look is described in
`docs/VISUAL-CONVENTIONS.md` ("Light, not ink"). What it may cost is recorded here, because it
touches the two things the pass above had just made free: the board while waiting, and the heartbeat.

**What changed in the drawing.** Tile cues take their fill and rim from gradients built once per
board (66 more nodes in the board's `<defs>`, 269 instead of 203; the same count after any number of
redraws, so nothing is rebuilt). The chosen tile gains three halo strokes, and corner brackets when
the move destroys. Each heartbeat branch is still ONE element in the same frame group, moved by the
same shared `transform` + `opacity` keyframes; it is now a filled ellipse with a gradient instead of
a dashed stroke, and it also stretches (`scaleX`) as it travels. The idle glint and ember keep their
elements and keyframes and take a gradient fill. No filter, blur or shadow was added anywhere.

**Waiting is still free.** `web/e2e/tap-budget.ts` (sphere build, the CI gate, budget 50 style passes
in each 2 s wait): "my turn, territory joined" 13, "after the deal" 18 (12 and 18, 13 and 13 on two
earlier runs of this work; 15 and 16, range 14-20, before it). Nothing animates under a hidden
element. So the gradient-filled heartbeat still runs off the page.

**Taps.** Whole-match redraws are unchanged: draw 3, pick 1, grow 5, throw 18, Settings 0, in-game
menu 0, close 1. Page changes: draw 359 (359), pick 206, grow 632 (619), throw and their turn 2,197
(2,144): the halo's strokes and the brackets on the chosen tile.

**Effects** (`web/e2e/motion-cost.ts`, futa04 build, 4x CPU, the build before this work and this one
run in turn; ms of page work while the effect plays, median):

| Effect | before | after | plays each |
| --- | --- | --- | --- |
| Bloom | 762 | 762 | 24 |
| Huge cut | 1,606 (1,539-1,682) | 1,636 (1,576-1,719) | 18 |
| Blast | 1,370 | 1,328 | 6 |
| Bomb | 1,396 (1,333-1,575) | 1,414 (1,324-1,576) | 18 |

Style passes are the same on both builds (Bloom 87 and 87, cut 135 and 135). The cut reads about 2%
dearer (30 ms over a 2.5 s effect at 4x) and the Bomb 1%, both with the per-run medians overlapping
(cut 1,574-1,636 before, 1,628-1,650 after; Bomb 1,384-1,446 and 1,364-1,432). The Blast's six plays
were taken while the machine drifted by 25% between rounds (the same build read 1,153 and 1,709);
that row is recorded for completeness and is not evidence either way.

**Unchanged, re-run on this build.**

- Lifecycle (`performance-lifecycle`, median task ms/s at 390x844; the record above in brackets):
  Planet at rest 7.9 (12.3) with 0 frames, 3,000 owned tiles 11.3 (52.2) with 0 frames, menu asleep
  2.8 (2.7), idle board 10.1 (11.6) with 0 frames, ten round trips 997.4 (988.1), hidden 35.3
  (59.1). At 1440x900: menu asleep 2.7 (2.8), idle board 8.6 (10.5). No rest state requests a frame.
- Long sitting (`long-session`): passes; heap 14.78 and 14.89 MB after games 3 and 4 (14.76 and
  14.87), 17.05 MB after round 20, growth over the sitting 2.27 MB, nodes and listeners not growing.
- Browser suites: `tap-budget`, `blast-input`, `blast-input-ios` (sphere build); `living-territory`,
  `living-territory-ios`, `futa04-motion`, `cockpit-wait`, `cockpit-wait-ios`,
  `futa04-smart-cockpit`, `mega-bomb`, `bloom-order` (0.4 build). The pictures were compared by eye
  in Chromium and in WebKit (the iPhone engine).

**Found, not caused by this work.** The by-hand suite `futa04-board-turn-polish` fails at every
size with "getComputedStyle: parameter 1 is not of type 'Element'", identically on the build before.

**Not measured.** A real phone. WebKit's cost per second (Safari was checked for the same picture
and behaviour). A skinned board on a large screen.

## 2026-12-13: the game's music in chapters (on /test only; measured)

Owner: "it's still repetitive ... maybe every 2 mins it changes key? ... Still cheap to run tho,
generative, random, changing moods a bit more than now". The design is in
[`docs/look/MUSIC-ENGINE.md`](look/MUSIC-ENGINE.md) ("CHAPTERS", "MOODS"). For this record: **nothing on the
page changed.** The player, its timing, the worker's messages, what is held and what sleeps are the
same code as measured on 2026-12-12 above; the change is inside what the worker writes
(`src/music/keys.ts`, `score.ts`, `render.ts`).

- **A section costs the same to write** in every mood (Node on the build machine, 32 kHz, 84
  sections of three sittings): median 1,047 ms in the mood that is the music as it was, 923 / 929 /
  1,190 / 915 in the other four; slowest section 1,352 ms against 1,349. Still one section per 32
  seconds, in the worker.
- **No new timer, frame, node or download.** A chapter and its mood are worked out from the seed
  and the section's number when the section is written; nothing counts time.
- Clips and the full score are note-for-note unchanged (108 of 108 compared), so the Content
  Studio's cost is unchanged.
- Browser suites `music` (Chromium) and `music-ios` (WebKit), 28 checks each, pass on this build:
  sections arrive, start exactly 32 s apart, two are held, a hidden page sleeps.

**Not measured again:** the music-on lifecycle table above (the page code is unchanged), and a real
phone.

## 2026-12-13: Sound and Music faders (measured)

Owner: "Sound and music should be faders in settings in style of toggles, so people can adjust
levels of music and sound fx." The Sound switch is a fader on every channel; the Music switch (on
/test only) is the same fader. The control is `web/src/ui/fader.ts` and `fader.css`.

**What it adds, and what it does not.**

- Per fader: one range input, one slot and two small parts (4 elements). No animation, no timer, no
  blur, no `:has()`; the only easing is the lamp's opacity as it goes dark. Nothing in it is running
  once it rests (`eight-details`, both engines: 0 running).
- Audio: no new node. A level only sets the volume of a bus that already exists (the effects bus for
  Sound, the music bus for Music), with the same 50 ms glide the old slider used. The Music fader's
  level is kept by the sound engine (`Sound.setMusicLevel`), so the settings' fixed music volume can
  never move it back (`web/tests/music-mount.test.ts`). With the Music fader down nothing is built:
  no worker, no section (`music`, both engines).
- Storage: the level is saved once, when the player lets go, never on each step of a drag.

**Measured on this build** (futa05, 4x CPU, main-thread work in ms per second; the tile-cue build
above in brackets):

- `performance-lifecycle` passes. At 390x844: Planet at rest 7.2 (7.9) with 0 frames, 3,000 owned
  tiles 11.1 (11.3) with 0 frames, menu asleep 2.6 (2.8), idle board 7.5 (10.1) with 0 frames, ten
  round trips 995.3 (997.4), hidden 50.5 (35.3; one sample each, 34-64 on earlier builds). At
  1440x900: menu asleep 3.6 (2.7), idle board 10.8 (8.6); both inside the spread of earlier runs
  (2.7-4.0 and 8.6-10.5). No rest state requests a frame.
- `tap-budget` passes its gates: opening Settings is not one of its taps, and the taps it counts
  are unchanged in kind (grow on a tile 5 renders, a throw 18).
- `music` and `music-ios` (31 checks each; three more than before, for the fader): sections arrive,
  start exactly 32 s apart, two are held, a hidden page sleeps, the level is saved and remembered.

**Found by the new browser check and fixed before it shipped:** a cap dragged down to "off" passes
every quiet level on its way, and the last one (10) was remembered instead of the level sound had
before the drag (55), so the menu's speaker key would have brought sound back almost silent. The
level from before the drag is kept now (`chooseSoundLevel`, `web/tests/fader.test.ts`).

**Not measured:** a real phone. An iPhone lets a page start sound only as a touch ends, so both
faders wake the audio engine again when they are let go; that rule is in the unit tests, and the
iPhone engine in CI cannot prove it the way a real iPhone can.


## 2026-12-13: the menu's sound key switches everything; soak before the release (measured)

Owner: "The sound toggle in main menu top left corner should switch off both fx and music. Check
additional issues, quick improvements, quick soak test, and then promote."

**What the key adds.** One click handler, as before. A press reads what plays (the game's sounds,
and the music where it exists), silences or restores both through their own paths (`setSound`, the
Music fader's `setOn`), and saves one short word of what it silenced (`audio.held`). No timer, no
listener outside its own button, no audio node, nothing running at rest
(`web/src/player/menu-sound-key.ts`, `web/tests/menu-sound-key.test.ts`).

**Soak on this build** (CI-style futa05 build, 390 x 844 unless said):

- `audio-resource-soak` (sound on, 240 cues): **16 audio nodes retained**, 499 created and 483
  destroyed. The same 16 as the last record.
- `performance-offline-soak` (four games against the bot, heap after a forced collection at the end
  of each game): 13.65 / 14.45 / 14.72 / 14.90 MB, no page errors. 0.9 read 13.54 / 14.29 / 14.50 /
  14.66; the 5 December build read 14.73 after game 3 on this machine. The page has gained modules
  since 0.9 (the fader, the light kit, the eight details); growth from game 1 to game 4 is 1.25 MB
  (1.12 on 0.9).
- `long-session` (six games, no reload): passes. Heap 13.83 / 14.59 / 14.91 / 14.99 / 15.28 /
  15.48 MB; nodes 3,870 to 3,996 and listeners 679 to 695 with no steady climb; 4 documents and 6
  canvases throughout; the suite's own leak gate reads heap growth 0.42 MB, nodes +9, listeners -3.
- `tap-budget` passes its gates (8 taps).

**`performance-lifecycle`, live build and this build back to back.** The first run on this build
read higher rest numbers than the fader record above (Planet at rest 14.0 against 7.2; 3,000 owned
tiles 50.6 against 11.1), with 0 frames and no repeating timer behind them: script time was 2 to 4
ms/s and the rest was unattributed task time. So the live build (`7864993e`) and this build were
measured alternately on the same quiet machine, twice each (ms of main-thread work per second, 4x
CPU, median of three samples; live / live / this build / this build):

| 390 x 844 | live | live | this | this |
| --- | --- | --- | --- | --- |
| Planet at rest | 9.8 | 9.8 | 8.6 | 10.7 |
| 3,000 owned tiles | 9.8 | 34.3 | 11.2 | 49.6 |
| menu asleep | 2.7 | 2.8 | 1.9 | 2.9 |
| idle board | 12.2 | 12.1 | 9.1 | 13.7 |
| ten round trips | 988.9 | 995.8 | 999.4 | 994.6 |
| hidden | 60.2 | 76.7 | 40.0 | 94.8 |

At 1440 x 900: menu asleep 2.1 / 4.6 (live) and 3.1 / 3.5 (this build); idle board 10.6 / 10.3 and
11.9 / 11.2. Every rest state requests **0 frames** on both builds. Single samples of 33 to 53 ms/s
turn up in "3,000 owned tiles" and "idle board" on the live build and on this one alike (live:
33.1, 34.3, 45.9, 24.6; this build: 48.5, 49.6, 52.7, 45.8, 47.1), so they belong to this machine
on this day, not to the change. No regression against the live build.

**Found and fixed in this pass:** settings that arrive from the player's account on another device
turned sound on or off without the menu's key showing it until it was next pressed. The key is
refreshed when synced settings are applied (`web/tests/menu-sound-key.test.ts`).

**Found, not changed in this pass:** `web/e2e/menu-profile.ts` (by hand, not in CI) fails 34 checks
on the live build and on this one alike. It was written while skins were off the live address: with
the Skin line (live since 0.9) the profile has seven rows, and on a 320 x 568 phone it scrolls by
12px (31px with Large text), and by 28px on a phone held sideways. Nothing is unreachable, but the
profile no longer fits one screen there, and the suite needs to follow the Skin line.

**Not measured:** a real phone, and the online soak (no server change in this release).

## 2026-12-13: the game's Music goes live (measured)

Owner, after the release above left it out: "No music tho on live .com", then "Yes put music
live". One switch, `MUSIC_LIVE` in `web/src/switches.ts`: the Music fader is offered wherever
the game is, down (off) until the player raises it.

**What it costs a player who never raises it: nothing.** No worker, no section, no audio node, no
timer (`web/tests/music-player.test.ts`; `music` and `music-ios` at the live address: no music
worker and nothing played while the fader is down, 42 checks each). With it raised, the numbers
are the ones recorded for /test above (it is the same build): one worker, one 32-second section
written at a time, two held, a hidden page sleeps.

**Measured at the live address with the Music row there** (CI-style futa05 build, 4x CPU, ms of
main-thread work per second, median of three; the live build as measured earlier the same day in
brackets):

- `performance-lifecycle` passes. At 390x844: Planet at rest 10.5 (9.8 / 9.8) with 0 frames, menu
  asleep 2.5 (2.7 / 2.8), idle board 11.7 (12.2 / 12.1) with 0 frames, ten round trips 995.9
  (988.9 / 995.8). "3,000 owned tiles" read 48.1 with samples of 13.2, 54.8 and 48.1 and 0 frames:
  the same scattered single samples the live build showed that day (9.8 / 34.3). At 1440x900: menu
  asleep 3.8, idle board 7.0.
- `audio-resource-soak` (240 cues): 16 audio nodes retained, as before.
- `eight-details` and `eight-details-ios` (90 checks each), `menu-audit`: pass.

**Settings on the two shortest screens.** One more row pushed the Hand side pair under the plate's
bottom edge (`settings-visual`: by 38px at 844x390, by 32px at 320x568 with Large text). Fixed
without taking from any touch target: on a phone held sideways Sound and Music share one line; on
a short upright phone the "Phone" heading goes and the other headings sit closer
(`web/tests/settings-short-screens.test.ts`). `settings-visual` passes at all six sizes; the same
layout was measured on the iPhone engine.

**Found and fixed: the hand's pulse was sometimes still drawn by the page after a deal.**
`tap-budget` failed twice in four full runs on this build ("waiting: after the deal": 89 and 92
style passes in 2 s, budget 50; the other runs read 12 to 19). It was not the music: the fader was
down, and the build that was live (`2e4e0e48`) did the same, 2 deals of 6 (55 and 65).

Recorded with a probe that logs every animation on the hand (390x844, 4x CPU, busy machine): the
cards' slides end, the hand-back of that morning (`handBackLoopsAfter`) runs once in the next
frame and finds no loop, and the pulse (`futa04-card-breathe`) begins 60 to 125 ms later, drawn by
the page. In the fast deals the pulse had begun before the hand-back looked, or happened to start
on the graphics layer by itself. Doing the hand-back by hand after a slow deal cured every one:

| Deal after a throw, style passes in 2 s | slow deals | slow | after a hand-back by hand |
| --- | --- | --- | --- |
| live build `2e4e0e48` (6 deals) | 2 | 55, 65 | 14, 14 |
| Music build before the fix (6 deals) | 4 | 37, 38, 45, 53 | 5, 7, 11, 14 |
| with the fix (10 deals) | 0 | 13 to 25 | not needed |

The fix (`handBackLoopsThatBegin` in `web/src/ui/loop-handback.ts`, asked for by the hand): a loop
that begins under the hand is handed back in the frame after it begins, after any one-shot still
moving there. One listener on the hand, called by the browser only when an animation begins
there; loops that begin together share one frame and one look (seven writes per deal, counted:
70 in 10 deals). No timer and nothing while the hand waits. Pinned by
`web/tests/loop-handback.test.ts`; the budget stays at 50. `tap-budget` then passed three times in
a row on the final build (after the deal: 20, 16, 18).

## 2026-12-13: music on quietly by default (measured)

**Asked** (owner, 2026-12-13: "On quietly by default yeah"). Until now the music cost nothing for
most players because hardly anyone had it on. A player who has never chosen now hears it at level
45 from their first touch, as long as the game's own sounds are on (docs/look/MUSIC-ENGINE.md). So the
music's cost, measured on 2026-12-12 for a player who switched it on, is now every new player's.

**The same probe, music taken down against music on by default** (`performance-lifecycle`'s
fixture and steps with the game's sounds on in both, CI-style futa05 build of `db3556e8`, 4x CPU,
two runs each, alternated). A separate probe confirmed the music really plays in these steps (two
sections held four seconds after the first click, none with it down). Median main-thread task ms
per second over three 4-second windows, frames in brackets:

| State (390x844) | music down | music on (default) |
| --- | --- | --- |
| Planet at rest | 11.3, 7.7 (0 frames) | 10.2, 12.7 (0 frames) |
| The first 4 s after the first touch | 14.4, 7.7 | 87.9, 58.4 (script 65, 41) |
| Menu asleep | 2.6, 2.8 (0) | 2.2, 2.9 (0) |
| Left through pagehide | 5.1, 2.6 (0) | 2.6, 3.5 (0) |
| Page hidden | 57.6, 59.9 (1 frame, 3 timers) | 75.5, 77.2 (1 frame, 3 timers) |
| Idle board | 11.4, 9.7 (0) | 8.3, 12.0 (0) |
| Ten menu and Planet round trips | 993, 998 (291, 289 frames) | 997, 998 (276, 275 frames) |

At 1440x900: menu asleep 2.9, 2.5 against 2.0, 2.6; idle board 14.0, 10.3 against 8.8, 8.6; page
hidden 47.7, 86.4 against 39.6, 31.5; 0 frames at rest in all of them.

Read: nothing new runs while the game rests. No frame and no timer is added in any state (the
timers counted are the app's own, the same on both sides). What the default adds is one-time work:
the first window after the first touch (the audio engine waking, the worker starting, the first
section arriving), and the first of the three idle-board windows, which read 49.2 and 66.9 with
music on against 12.4 and 16.5 with it down, almost none of it script (probably a section arriving
or the memory of the one before being freed; not traced. The next two windows are level). The hidden page reads about
17 ms/s higher at 390 with music on in both runs and lower at 1440 in both, with the same single
frame and the same three timers: not explained, and inside the spread this row has shown before
(38 to 74 in earlier records). The first run with music down shared the machine with another
browser job for part of its time; its counts are unaffected and its times agree with the second.

**Other measurements on the same build, music on by default as a new player has it:**
- `tap-budget`: all budgets hold. Open Settings 60 page changes, draw 359, pick 206, grow 632,
  throw and their turn 2,141 with 18 whole-page redraws; waiting 12 and 16 style passes in 2 s
  (budget 50).
- `audio-resource-soak`: 21 audio nodes held, flat at 40, 80, 120, 160, 200 and 240 cues (16 before:
  the music's own five, one of them the shared room).
- Sound held by default: at most two 32-second sections, about 21 MB, as recorded on 2026-12-12.
- `performance-lifecycle` itself keeps the game's sounds off in its fixture, so the music stays off
  there and it measures what it always did.

**Also in this pass, with no cost at rest:**
- *The music steps aside for the player's own* (owner, 2026-12-13). Only an app shell can say that
  the phone is already playing something; on the website nothing is asked and no listener is added
  (`web/src/music/other-audio.ts`, `web/tests/music-other-audio.test.ts`: no timer, no frame). In a
  shell: one question at the start and one each time the player comes back.
- *The menu's globe dims behind the open profile* (`web/src/online/world-planet.ts`): one opacity on
  the globe's container while the profile is open over the menu. No layer or filter is added and
  the globe is asked for no frame; the settled Planet's rule (zero frames, zero uploads) is
  untouched. It brought the ground behind "MATCHES WON" from 11.4/255 of unevenness to 4.0 (limit
  8, `web/e2e/menu-profile.ts`, which is now in CI's extra regression checks).

**Not checked:** a real phone. In particular how long the first section takes to write on a slow
one, while the player's first tap is also opening a screen; here the worker is not slowed by the
4x CPU setting, only the page is.


## 2026-12-13: first visit, the lobby asked for early again (measured)

**Found while measuring.** The page asks early for the planet and the lobby, so the menu's globe does
not wait for a second round of downloads (the `planet-launch-preload` step of the build). Since a
bundler change that step had been naming a 75-byte file that only points at the lobby's real code
(215 kB, 66 kB over the wire). The real code came with the second round, after the main script had
arrived and run.

**Fixed** in `web/build/launch-preload.ts` (pure, `web/tests/launch-preload.test.ts`): the step now
names the lobby's file and every file it imports at once. `scripts/check-channel-assets.mjs` reads
the built page and fails when a file asked for early leaves one of its own imports for later, or
when the lobby's early file is only a pointer (shown to fail on a page with the lobby's real file
taken out of the list).

**Measured** as on 2026-12-08 (the built files gzipped, Slow 4G 1.6 Mbps / 150 ms, 4x CPU, no cache,
no worker, 390×844; three runs each, same machine, same hour):

| | before | after |
| --- | --- | --- |
| first paint | 1,184 / 1,208 / 1,276 ms | 1,168 / 1,352 / 1,356 ms |
| first content | 1,728 / 1,744 / 1,764 ms | 1,748 / 1,764 / 1,764 ms |
| the game says ready | 5,292 / 5,308 / 5,335 ms | **4,991 / 5,080 / 5,096 ms** |
| transferred, requests | 1,161 kB, 150 | 1,161 kB, 150 |
| longest single task | 717–755 ms | 689–735 ms |

Ready about a quarter of a second sooner for the same bytes. First content is level. First paint
read 1.35 s in two of the three runs after and in none before; the 2026-12-08 table has 1.30–1.35 s
for the same page, so this is taken as the spread of the measurement, not as a cost. It is the one
number here to look at again if the first picture ever seems late.

**Tried and taken back:** asking early for the match screen's parts as well (cards, cockpit, camera,
guide, styles, fonts: the sixteen lazy files `mountPlayerEnhancements` waits for). Five runs: ready
5,183–5,380 ms, slower than before the repair, because they share the line with the main script and
push it back. Not kept.

**Looked at, not done:**

- *A menu-first split of the main script* (190 kB over the wire; it carries the lessons, the step
  player, the match renderer, the starter ritual and the chat, none of which the menu needs). The
  largest win left on a first visit, and the riskiest change: those parts are wired together in
  `main.ts` and reach each other at once. Not a change to make at the end of a pass without its own
  measurements and a full walk of every screen.
- *The page fetching itself a second time on a first visit* (the fresh-shell check, 13.7 kB). It
  shares the line with the second round for about 70 ms. Left alone.

## 2026-12-14: a lesson waits for nothing while the player reads (measured)

**The weakest spot found by walking every screen as a player** (both engines, three phone sizes):
the first lesson. A new player's first minute is spent reading a lesson's sentence, and that was the
one waiting screen that kept a slow phone busy for almost the whole of every second.

**Cause.** The lesson's highlight (`web/src/player/glass-surface.ts`) kept its glow and pointer on
their target by measuring the target on every frame for as long as the lesson stood. A frame asked
for on every frame makes the page restyle every animation on the screen, and the measuring forces
it to. So the dust, the breathing hand and the pile glow, each cheap on its own, cost a style pass
sixty times a second.

**Change.** The loop rests once what it measures and what it has drawn have both held still for 20
frames (`web/src/player/focus-rest.ts`, pure, `web/tests/focus-rest.test.ts`). While it rests the
page itself says when to look again: a new step, any change outside the highlight's own elements,
a touch, a key, a scroll, a transition or an animation starting or ending, a picture or a font
arriving, a resize, the page coming back from hidden. For what moves without saying so (a flight run
by the browser's own animation engine) it looks three more times after coming to rest, 0.4, 1.2 and
2.8 seconds in, and then asks for nothing at all. Nothing is watched while the loop runs, outside a
lesson, or while the page is hidden.

**Measured** on the first lesson's opening step, 390×844, 4x slower CPU (`Performance.getMetrics`
over five seconds, and frames asked for counted second by second):

| | before | after |
| --- | --- | --- |
| frames the highlight asks for, per second, while the player reads | 60 | **0** |
| style passes in five seconds, right after the lesson arrives | 266 | 23–32 |
| style passes in five seconds after that | 266 | **0** |
| page work per second, right after the lesson arrives | 820–952 ms | 85–91 ms |
| page work per second after that | 820–952 ms | **2–3 ms** |
| of that, restyling | 643 ms | 0 ms |

`tap-budget` now reads this screen too ("waiting: the first lesson, reading", budget 50 style passes
in two seconds, measured 0; about 106 before), so the loop cannot come back unnoticed.

**The hand-over to the idle sleep (fixed the same day).** Twenty seconds without a touch, the
decorative loops go to sleep one by one as each finishes its turn (idle sleep, 2026-12-05). Each
ending, and the star background stopping its slide, woke the highlight for a third of a second:
126 frames asked for and 176 style passes, once, over about seven seconds. A decorative loop only
ever ends because the idle sleep ended it, and it ran the whole time the highlight rested, so its
end says nothing about the target; the highlight now sleeps through those (`wakesFocus`,
`focus-rest.ts`) and through the star background's own mark. Measured after (first lesson, 390x844):
**0 frames asked for**, 50–55 style passes (the idle sleep's own work: a pass or two for each of the
20 loops it ends). `tap-budget` gates it ("the first lesson, falling asleep": at most 6 frames and
110 style passes in the twelve seconds around the mark, and the loops must really have gone to
sleep inside the window, or the check fails as "nothing was measured").

**The limit, stated plainly.** A target moved by the browser's own animation engine, with no change
in the page, more than about three seconds after the screen last stirred, is not followed until the
next stir. Probe: such a move 0.7 s and 1.8 s after a stir was followed within a second on both
engines; the same move eleven seconds after was not, until a key was pressed. Nothing in the lessons
does this today: every flight the game starts also changes the page. All ten lessons were played
through on the resting highlight (`lessons-3`, `campaign-levels`: no wrong taps, every caption clear
of its target).

**The iPhone engine** (WebKit on this machine): at rest the highlight asks for 0 frames in three
seconds, and follows a silent move inside the three looks. Style passes cannot be counted there from
outside the page, so the table above is Chromium's.

**Swept for the same fault elsewhere** (who asks for frames or timers on a screen at rest, three
seconds each): the PLAY list 0, Settings 0, Paused 0, Play online with no server 0, a practice match
on the player's turn 16 frames and 18 style passes (the known 0–21). The menu's Planet turns on its
50 ms timer for its first 45 seconds and then rests, as recorded on 2026-11-13; unchanged.


## 2026-12-14: first visit, the menu-first split looked at properly (measured)

**The question.** The 2026-12-13 pass left "a menu-first split of the main script" as the largest
win left on a first visit. This pass measured what such a split is made of before cutting anything.
Same method as before (the built files gzipped, Slow 4G 1.6 Mbps / 150 ms, 4x CPU, no cache, no
worker, 390×844), plus two moments read in the page: the globe's first paint and the dark cover
starting to fade, because that, not the ready signal, is when a first-time player sees the menu.

**Where a first visit goes today** (medians of three): first paint 1.34 s; the main script and the
62 files beside it arrive by 3.9 s (650 kB, the link is the limit); boot then WAITS 0.95 s for the
in-game parts (cards, cockpit, camera, guides: 105 kB in 16 files); ready 4.96 s; only then is the
lobby installed and the globe built (1.3 s of processor at 4x, with the software graphics of this
machine); the globe paints at 6.31 s and the cover starts to fade at 6.45 s.

**Kept: two things the menu was carrying for nothing (27 kB of the first download).**
- *Seven board pictures baked into a script as text.* The bundler turns any file under 4 kB into
  text inside the script that names it; seven of the eighteen ground pictures are 3.8–4.0 kB, so
  they rode in a script the menu waits for, while the other eleven were files. The board's pictures
  are now always files (`web/build/inline-assets.ts`, `web/tests/inline-assets.test.ts`); the board
  asks for them with the rest when it needs them.
- *The whole lesson highlight, for one rule of its stylesheet.* The lobby's windows, sign-in and
  Report a problem wear the highlight's dark glass and took it by importing one function from the
  highlight's module (63 kB, 17 kB over the wire). The function now lives beside the stylesheet
  (`player/glass-base.ts`, `web/tests/glass-base.test.ts`); the highlight itself arrives with the
  in-game parts, where it is used.
- `scripts/check-channel-assets.mjs` now fails a build whose first download carries pictures baked
  in as text or the lesson highlight (shown to fail on the build before this change).

Measured, alternating old and new on the same machine (two rounds of three, medians): before the
ready signal 789 → 762 kB; ready 5,139 / 5,028 → 5,040 / 4,947 ms; the globe 6,742 / 6,815 →
6,460 / 6,394 ms. About a tenth of a second on ready, as 27 kB at this speed should give; the
globe's larger gain is partly the spread of its one long task (0.8–1.2 s between runs) and is not
claimed.

**Tried and not kept: composing the menu before the in-game parts arrive** (no code split, only
the order: the lobby installs at once, the parts mount once the globe has painted). Three variants,
three runs each, at 4x processor and again at 1x (a good phone on a bad link):

| | globe paints (4x) | ready (4x) | globe paints (1x) | ready (1x) |
| --- | --- | --- | --- | --- |
| today | 6,312 ms | 4,955 ms | 5,341 ms | 4,738 ms |
| parts fetched after the globe | 5,590 | 6,586 | 4,723 | 5,612 |
| parts fetched at once, mounted after the menu | 6,071 | 6,473 | 4,774 | 5,171 |
| the same, mounted after the globe | 5,985 | 6,387 | 4,749 | 5,032 |

The menu comes 0.3–0.7 s sooner and the ready signal 0.3–1.6 s later, because the processor is one
queue: the globe's build and the parts' mounting take the same two seconds in either order, and the
only real saving is the 0.3–0.6 s in which the parts download while the globe builds. The board's
pictures and the card faces start at ready, so a first match would wait longer for them. Not kept.

**Not done, and why: the split itself.** What a real menu-first split would buy, from the numbers
above: about 145 kB less before the menu can be composed (the match half of the main script, the
board, the effects: 0.7 s of this link) and about 0.3 s less to run at 4x, plus the 0.3–0.6 s above
once the menu no longer waits for anything in-game. An estimate, not a measurement: **the menu
1 to 1.5 s sooner on a slow first visit**, and less to run on every launch. It carries the same
trade as the table above: the menu's work goes first, so the ready signal, and with it the first
match's pictures, come later than today (0.3–0.9 s by the same sums). That trade is the owner's to
make. What it costs:
`main.ts` is one closure of 2,400 lines that mounts some thirty-five parts in an order where the
menu's and the match's are interleaved and share state (the board is built at line 455 and handed
to the look, the layout and the screens); the menu's own keys call straight into the match's
functions. A split means two halves with a narrow, explicit seam between them, the match half
loaded after the menu is up, and every start of a game (a level, a lesson, Continue, a duel, a
replay, the test hook) waiting for it. That is a restructuring of the game's composition with its
own walk of every screen and suite, not a change to slip in beside others. A second route to most
of the same gain was found and not taken for the same reason: building the globe WHILE the game's
code downloads (the processor is idle for most of that time), which means mounting the Planet
before the lobby that owns it, inside the protected Planet code.

## 2026-12-14: first visit, the planet's ground worked out while the game downloads (on /test only; measured)

**The question.** The pass above ended on a second route that was not taken: use the seconds in
which a slow connection is still delivering the game's code, and the processor has nothing to do,
for the globe. The owner asked for it as a trial on /test, to be kept only if the cover lifts
sooner and nothing else gets slower. Same method as above (the built files gzipped, Slow 4G
1.6 Mbps / 150 ms, 4x CPU and 1x, no cache, no service worker, 390×844, software graphics);
every comparison below alternates the two builds on the same machine (A B B A), medians of five
visits per cell, the mean of the cells shown.

**Where the time between "ready" and the globe goes** (a processor profile of that second, 4x):
mounting the Planet is 0.98 s, and 0.52 s of it is `buildSphere()`, the layout of the 5,762 tiles
(forty rounds of springs over the whole sphere), in one stall of the page's own thread; the
renderer's set-up is 0.39 s. `buildSphere()` needs no page, no network and no player, only its own
number, and its answer crosses between threads unchanged (188 ms to build in Node on this machine,
14 ms to unpack a copy, 1.6 MB packed).

**What is on /test now.** A few lines at the very end of the document (4.1 kB, 2.1 kB over the
wire; `web/src/sphere/warm-entry.ts`, `warm-slot.ts`) look once, 0.4 s after they run: has the
game's main script arrived? If it has (a fast connection, a return visit with the files saved),
nothing is started and nothing differs from before. If it has not, one worker lays out the ground
and leaves its answer, still packed, in one named place; the worker is ended at once. When the
globe mounts, `takeWarmedSphere()` (`web/src/sphere/sphere-warm.ts`) unpacks it into the same
memory `buildSphere()` reads (`adoptSphere`, `web/src/sphere/geometry.ts`), and the globe's own
`buildSphere()` then costs nothing. The server is built from the same geometry file, so the
hand-over lives on the page's side: that file only exports the memory `buildSphere()` already
kept, and the server's bundle (`supabase/functions/duel/bundle.ts`) rebuilds byte for byte the
same, so nothing is redeployed. Nothing waits for the worker: no answer yet, a browser that
starts no workers, or an answer that is not this build's ground, and the globe builds its ground
exactly as before; an answer that arrives late is dropped unread, and one that no globe ever takes
is let go after five minutes. Only the live game's channel carries the starter; the locked 0.4
line has none.

**Measured, this design against the build before it:**

| Slow 4G, first visit | globe paints | cover starts to fade | cover gone | ready | first paint |
| --- | --- | --- | --- | --- | --- |
| slow phone (4x), files in priority order | 6,794 → 6,321 ms | 6,902 → 6,513 | 7,961 → 7,617 | 5,084 → 5,117 | 1,380 → 1,372 |
| normal phone (1x), files in priority order | 5,198 → 5,116 | 5,348 → 5,283 | 6,422 → 6,298 | 4,626 → 4,631 | 1,144 → 1,146 |
| slow phone (4x), one connection, link shared evenly | 6,813 → 6,537 | 6,982 → 6,740 | 8,042 → 7,768 | 5,382 → 5,432 | 3,117 → 2,874 |
| normal phone (1x), one connection, link shared evenly | 5,644 → 5,413 | 5,793 → 5,555 | 6,808 → 6,599 | 4,991 → 4,952 | 3,038 → 2,872 |

- The menu's globe paints 0.08–0.47 s sooner and the cover is gone 0.12–0.34 s sooner; the longest
  single stall of the page on the way to the menu falls from 959 to 543 ms (4x).
- Ready and first paint do not move beyond the spread between cells (ready ±0.1 s at 4x; first
  paint in the last two rows lands at either 2.6 or 3.1 s in BOTH builds, see the second model
  below). The document is 2.1 kB longer, which is 0.01 s of this link.
- **A fast connection** (no throttling, 1x, seven visits per cell): no worker was started in any
  visit; ready 370 → 372 ms, cover gone 393 → 393, globe 962 → 958. Nothing differs.
- **The code as committed**, measured once more after the hand-over moved to the page's side (the
  page's starter is byte for byte the measured one; first row's set-up, old new new old, five
  visits a cell): globe 6,823 → 6,286 ms, cover starts to fade 6,933 → 6,482, cover gone
  8,059 → 7,577, ready 5,161 → 5,073, first paint 1,372 → 1,376, longest stall 976 → 529.
- "Files in priority order" is the local server over HTTP/1.1, where the browser's six connections
  deliver the stylesheet first. "One connection, link shared evenly" is the same files over HTTP/2
  from a server that ignores the browser's priorities (`H2=<cert dir>` in the probe): the real
  site speaks HTTP/2 from a host that is reported to honour priorities, so it should sit near the
  first model, with the second as the unfavourable case. Neither is the real site.

**Four designs tried before this one, and what each taught:**

1. *Worker started by the game's own code, as a file of its own.* The globe 0.5 s sooner at 4x, but
   the worker's file queued behind the game's downloads: in one visit of five it started at 5.2 s.
   So the worker's code rides inside the starter.
2. *A starter that shares the geometry file with the game.* It could not run until that file and
   its neighbours had arrived (3.7 s), and handed its answer over in the busiest moment of
   start-up: ready 0.1 s later. So the starter imports nothing and leaves its answer in a named
   place.
3. *The same, started on every visit, the answer unpacked on arrival.* On a fast connection the
   worker ran beside the game starting and the game was ready 0.05 s LATER (402 / 385 / 351 →
   437 / 461 / 415 ms). So it starts only while the page is still waiting for the main script, and
   the answer stays packed until the globe mounts.
4. *The same as a 2 kB file of its own, asked for first.* With files in priority order: ready
   0.03 s later at 1x and 0.07 s at 4x (one more request in the queue). With the link shared
   evenly: the stylesheet arrived 0.5 s later (2,502 → 3,006 ms; the lobby's 66 kB script was now
   delivered ahead of it) and first paint went from 2,596 to 3,046 ms at 1x and 2,680 to 3,164 ms
   at 4x, in every cell. One more early download changes the order of all the others. So the
   starter is written into the END of the document: no file, and no byte or download before it
   moves.

**What holds it in place.**
- `web/tests/sphere-warm.test.ts` (30 tests): the ground that crosses threads is exactly
  `buildSphere()`'s; once taken it is the page's ground (the same object for every caller); a late,
  wrong-sized or unreadable answer is never taken; the answer is unpacked once, where the globe
  mounts, and not at all when the page already has its ground; no worker when the main script has
  arrived; the worker is always ended; an untaken answer is let go; the game's code never starts
  the worker and shares no file with the starter. Shown to fail with each of the three behaviours
  broken.
- `web/tests/launch-preload.test.ts`: the starter goes last in the body, changes no byte before
  it, and the build refuses one that imports, exports or could end its own tag.
- `scripts/check-channel-assets.mjs`: the live game's page carries the starter exactly once, as the
  last thing in the body, with the worker's code inside it and under 12 kB; no starter or worker
  file exists; the page still has exactly one module script (how the page, the offline worker and
  the build check name the build); the 0.4 line carries none of it. Shown to fail with the starter
  missing, no longer last in the body, back as a file, beside a second module script, or not closed
  in a function of its own.
- `web/e2e/sphere-warm.ts` and `sphere-warm-ios.ts` (30 checks each, Chromium and WebKit, in CI): a
  slow connection (the main script held until the answer is in): the globe is drawn from the
  worker's ground, one worker, ended; a fast connection (the stylesheet held until the main script
  is listed): no worker ever; a browser that refuses workers; the globe mounting before the answer
  (the answer held back by the test, then let through late): drawn as before, the late answer not
  taken. Nothing in it depends on the machine's speed.

**The protected numbers, this build and the one before it back to back** (`performance-lifecycle`
passes on both; median task ms/s at 390x844, the build before in brackets): Planet at rest 8.5
(12.2) with 0 frames, 3,000 owned tiles 12.3 (14.1) with 0 frames, menu asleep 4.0 (2.7), idle
board 10.9 (12.5) with 0 frames, ten round trips 995.8 (995.2). At 1440x900: menu asleep 2.0 (5.7),
idle board 13.6 (12.4). On a fast connection, which is how every suite loads the game, no worker
exists at any point, so nothing new can tick, hold a frame or keep a socket; on a slow one the
worker is ended when it answers (checked in both engines by `sphere-warm`).

**Not known.** No real phone and no real network: the gain on a device is the 0.5 s of
`buildSphere()` at that device's speed, less 14 ms to unpack. The probe slows only the page's own
thread, so its worker ran at full speed (0.15 s); on a phone four times slower it would need about
0.6 s, and the globe does not ask for its ground until the game is ready, three seconds later on
this link. A connection of middling speed, where the main script lands just after the starter's one look, runs the worker
beside the game starting: design 3 measured that case as about even (ready 0.05 s later, globe
0.06 s sooner).

## 2026-12-15: the Planet's crop rounds with its frame (measured)

**What changed in the protected area.** The planet canvas's crop (`paintFrame`, `sphere/planet.ts`)
rounded its corners by a fixed 14px. The wide stage's frame rounds at 20px, so a crescent of planet
showed outside each of its corners (owner's Planet audit, item 15). The crop string now says
`round var(--world-frame-radius, 14px)`, and `.world-grid` names that variable beside its own
`border-radius` (14px phone, 20px wide stage; pinned equal by `web/tests/planet-polish.test.ts`).
The browser resolves it: no read, no frame, no texture, no change to the scissor, the viewport or
when the string is written (still only when it changes). On a phone 14 = 14, so nothing moves there;
the finish card's pane declares no variable and keeps 14px. The same pass adds CSS only around the
Planet (labels under the MENU row keys, the dot display centred): nothing that ticks or draws.

**`performance-lifecycle`, this build and the one before it, alternating (before, after, before,
after), futa05 as CI builds it, 4x CPU; median task ms/s at 390x844, the two runs of the build
before in brackets:** Planet at rest 7.8, 7.7 (6.4, 7.8) with 0 frames and the same 3,577,362 bytes
in every sample (no upload), 3,000 owned tiles 8.5, 14.8 (9.7, 9.6) with 0 frames and no upload,
menu asleep 2.4, 3.5 (2.7, 1.9), idle board 10.9, 11.5 (11.5, 10.0) with 0 frames, ten round trips
995.3, 998.4 (998.2, 995.8), recalcs per second level (0.25 / 0.5 at rest in both). At 1440x900:
menu asleep 3.6, 2.2 (2.5, 2.6), idle board 9.9, 6.7 (9.3, 9.8). All inside the spread of the
builds before (the 14.8 is one window on a shared machine; the other run of the same build is 8.5,
and earlier records sit at 11-14). Measured on a machine other sessions were also using.
The 1440 Planet "at rest" row is still inside its opening seconds on this machine, as recorded
before: 1,031, 1,118 (1,020, 1,210).

**Final build** (the same, plus the dot display centring only in an empty frame, so that over a
remembered map its TRY AGAIN key no longer catches taps in the middle of the land; `sphere-test`
found that): one more run, 390x844: Planet at rest 6.8 with 0 frames and 3,577,362 bytes in every
sample, 3,000 owned tiles 10.2, menu asleep 2.6, idle board 10.4, ten round trips 995.8; 1440x900:
menu asleep 2.3, idle board 10.9, Planet in its opening seconds 1,129.

## 2026-12-15: the juice pass, test path only (measured)

**What changed.** Fifteen small feel additions (docs/look/JUICE-PLUS.md), all behind `juicePlusOn()`: on for
/test, off on the live path. Each is finite (one Web Animation, one timeout or one sound) and starts
only from a player action or a turn change. Nothing ticks at rest, and nothing runs while hidden
(the opponent's breath is a one-shot timer that checks `document.hidden` before it plays). The
suites below load the root path, where every addition is off, so the build was ALSO made with
`VITE_JUICE_PLUS=1` (every addition on everywhere) and measured against the plain build.

**`performance-lifecycle`, plain build then juice-on build, futa05 as CI builds it, 4x CPU; median
task ms/s at 390x844, plain in brackets:** Planet at rest 11.7 (9.0) with 0 frames, 3,000 owned tiles
10.8 (39.9) with 0 frames, menu asleep 2.1 (2.8), idle board 8.1 (9.8) with 0 frames, ten round trips
993.2 (998.1), hidden 62.6 (57.6). At 1440x900: menu asleep 4.2 (5.2), idle board 10.8 (9.7), hidden
87.7 (46.1). Every rest state requests 0 frames on both builds. The 1440 hidden row is not the juice:
its window caught the Planet's last frame as the page went hidden (one rAF, 2 draws, the same one
both 390 runs show), with the same three timers as the plain run; the plain 1440 window missed it.
All other rows sit inside the spread of earlier records. Measured on a machine other sessions also used.

**Not measured.** `motion-cost` was not re-run: it plays effects on the futa04 root path, where all of
this is off, and the additions run beside existing effects rather than inside them. A real phone.

## 2026-12-15: battery and CPU over time (measured)

**How it was measured.** A new probe counts CPU seconds per minute of wall time over EVERY browser
process (page, GPU, audio service), read from `/proc`, on the futa05 suite build at 390x844, DPR 2,
software GL (so GPU work shows up as CPU; a phone's GPU does it for less, but the ranking holds).
Each screen was held 30 s, before and after the 20 s idle sleep, with sound off and with sound and
music on. It also listed every running animation and, on the expensive screens, hid one layer at a
time to see what each frame was paying for.

**What it found (before this work, CPU-s per minute).**

| Screen | Sound off | Sound + music |
| --- | ---: | ---: |
| Menu, first minute (planet drifting) | 76 | 75 |
| Menu asleep | 0.1 | 0.1 |
| Match, my turn, awake | 47 to 55 | 48 |
| Match, my turn, asleep | 0 | 6.9 |
| Result card | 0.2 | 8.5 |
| Result card asleep | 0.04 | 6.2 |
| Hidden | 0.1 | n/a |

- **Asleep and hidden cost nothing.** The idle sleep, the veil gate and the hidden-page rules hold.
- **Awake, the cost is "is anything moving", not "how much".** In a match, pausing any one decorative
  loop saved nothing, and pausing all of them but the star slide saved nothing either. Only pausing
  everything brought the GPU to 0. So the bill is what EACH FRAME costs, and the fix is to make
  each frame cheaper, not to remove motion.
- **Music is the only steady cost while asleep:** about 6 CPU-s per minute (the worker writing a
  32 s section in about 1.5 s on this machine, plus the audio service at 0.6). No other cost
  remained once the screen was asleep.
- **A finished online match kept polling.** The result card is never "my turn", so `setWaiting(true)`
  kept the waiting cadence: a request every 0.9 s (3 s with the channel joined) for as long as the
  player looked at the result. On a phone this keeps the radio awake.

**What changed (each measured; no visual change).**

1. **In-game dimming without a full-screen filter.** `#texture` holds the page background and the
   sliding star canvases, and in a match it wore `filter: brightness(.92)`. On every frame anything
   moved, the compositor drew the whole background into an extra screen-sized picture and dimmed it.
   It is now the same 8% as an inset black layer on `#texture::after` (the vignette under it is black
   too, so it multiplies exactly as the filter did). Pixel check, animations paused: no channel moved
   by more than 2 of 255.
2. **A finished match rests its poll** at 30 s (`POLL_FINISHED_MS`), like a hidden tab, whatever
   the page says about waiting (`web/src/online/sync.ts`).
3. **The record wobble works out its delay curve once** for both channels (`src/music/vinyl.ts`).
   Output is bit-identical (sha256 of four sections before and after), and it costs about 60 ms less
   per 32 s section (wobble 150-170 ms to 97-99 ms).

**Before and after, the old and new styles alternated three times each in one browser**
(`.tmp-probe/frame-ab.ts`; awake, CPU-s per minute, mean of three 15 s windows):

| Screen | Before | After |
| --- | ---: | ---: |
| Match, my turn | 55.1 | 35.1 (-36%) |

**Measured, then held back for the owner: keys on a glass panel blurring once.** On the PLAY menu
and the practice levels, the keys sit on a glass panel with the stars sliding behind both, so each
key re-blurs the panel's already blurred glass on every frame. Taking the key blur off (the panel
keeps its own) measured PLAY menu 45.6 to 32.2 CPU-s per minute (-29%) and practice levels 37.1 to
18.7 (-50%), with almost no visible change (PLAY max 3/255; levels max 16/255 on 6 edge pixels).
It breaks the owner's rule "the same material on every key" (2026-11-11), which `planet-matte`
pins, and CI failed on it. So it was taken back out and waits for the owner's yes.

**Looked at and left alone.**
- *The main menu's keys over the planet:* hiding their blur saved about 3 CPU-s per minute out of 82
  (inside the noise) and changes pixels. The planet's 20 fps drift is the menu's cost, and it is
  already capped and rests after 45 s.
- *The film grain* (about 7 CPU-s per minute on top of each frame) is the owner's look.
- *The live duel ring* runs a 60 fps loop with a layout read for the whole live duel. It follows its
  tile, so resting it needs care in a protected area. It is listed for a later pass.
- *The challenge centre's 20 s presence beat* is tied to the server's 45 s staleness window, so it
  stays.
- *Music:* the rest of its cost is spread over the voices, the echo and the room. Cheaper versions
  (a lower sample rate, or letting it rest after a long time without a touch) change what is heard,
  so they wait for the owner.

**The protected suites on this build** (futa05 suite build, 4x CPU where the suite sets it):
- `performance-lifecycle` passes. Median task ms/s at 390x844: Planet at rest 7.6 with 0 frames,
  3,000 owned tiles 38.2 with 0 frames, menu asleep 2.0, idle board 10.4 with 0 frames, hidden 35.8.
  At 1440x900: menu asleep 2.1, idle board 11.0 with 0 frames, hidden 87.0 (the Planet's last frame
  as the page hid, one rAF, as in the previous record). All inside the spread of earlier records.
- `performance-offline-soak` (six games): heap 13.04 / 13.85 / 14.05 / 14.22 / 14.42 / 14.59 MB,
  no page errors.
- `long-session` (six games): passes. Heap 13.84 / 14.63 / 14.92 / 15.02 / 15.33 / 15.52 MB (record:
  13.83 / 14.59 / 14.91 / 14.99 / 15.28 / 15.48); leak gate: heap growth 0.43 MB, nodes +9,
  listeners -3, 4 documents and 6 canvases throughout. A first run at the suite's default 20 games
  was cut by the runner's time limit at game 17 (heap 16.93 MB, still a gentle slope).
- `audio-resource-soak` (240 cues): 21 audio nodes held, flat from 40 to 240 cues, as before.
- `online-rematch-key` passes. `online-finish-parity` (manual, not in CI) stops at "finish Back to
  menu" waiting for `#menu`. A checkout from before this work stops at the same step, so the suite
  is out of date, not broken by this.
- `motion-cost` (report only), the build from before this pass (db9ea05e) against this one, run in
  turn three times on the same machine. Main-thread task ms per effect, before | after:
  Blast 1,318 / 1,197 / 1,336 | 1,193 / 1,162 / 1,328; Bomb 1,403 / 1,284 / 1,365 | 1,354 / 1,460 /
  1,483; huge cut 2,011 / 1,594 / 1,690 | 1,715 / 1,780 / 2,013; Bloom 764 / 783 / 734 | 717 / 805 /
  926. The two sets overlap on every effect, and frame p95 is 33-50 ms in both, so the pass did not
  make effects dearer. Both sides sit above the 0.9 record because this machine is slower today. That
  is why the comparison was made in turn and not against the old numbers.
- Asset isolation: futa04 (217 files) and futa05 (229 files) pass.

## 2026-12-16: leaving the page is not a failed load (measured)

Found by the desktop suite `desktop-input-ios`, which leaves the menu for a seeded match. WebKit
cancels a page's loads the moment the player navigates away and reports each cancelled lazy part
(`vite:preloadError`, "Importing a module script failed.") BEFORE the page is hidden. Both recoveries
(index.html's startup recovery and `logic/stale-build.ts`) reloaded at once through `?_fresh=`, and
that reload took the player's navigation over: Safari's Back, or a link out, could land on the game
again. Measured with a WebKit probe, six menu -> match navigations per timing, the cancelled load
reported every time:

| leave after ready | before: navigation taken over | after |
| --- | --- | --- |
| 0 ms | 0 of 6 | 0 of 6 |
| 300 ms | 3 of 6 | 0 of 6 |
| 700 ms | 2 of 6 | 0 of 6 |

Now both recoveries wait `LEAVE_GRACE_MS` (600 ms) and reload only if the page is still here; a page
left meanwhile and brought back from the back-forward cache recovers on `pageshow`. The listeners
exist only after a failure and remove themselves; nothing runs on a healthy page, and the page's own
pagehide/pageshow pause ownership is untouched. A real stale build still reloads once, 0.6 s later.
Pinned by `web/tests/stale-build.test.ts`.

## 2026-12-16: computer screens, 4K, 5K-class and 144 Hz (desktop pass D7, measured)

**How it was measured.** `web/e2e/performance-lifecycle.ts` takes a new `VIEWPORTS=` option
(`1440x900@2,2560x1440@1,3840x2160@1`): those sizes with a mouse and no touch, so the page wears its
computer layout. Unset, it measures the two recorded sizes exactly as before. Same conditions as the
rows above: futa05 suite build, Chromium, software GL, 4x slower CPU, 4 s windows. Two probes in
`.tmp-probe/`: `planet-settle.ts` (how long the Planet takes to ask for no frame at all, normal CPU)
and `cpu-over-time.ts` with `VIEWPORT=` and `PLANET=1` (CPU seconds per minute over every browser
process; on software GL the GPU's work shows up as CPU).

**Rest states ask for nothing at any size** (median task ms per second; 0 animation frames in every
window listed):

| | 1440x900 @2 | 2560x1440 @1 | 3840x2160 @1 | 2560x1440 @2 (5K-class) |
| --- | ---: | ---: | ---: | ---: |
| menu asleep | 3.4 | 2.8 | 4.2 | 6.7 |
| after `pagehide` | 3.7 | 5.5 | 4.1 | 4.1 |
| page hidden | 98.8 (1 frame, see below) | 34.0 | 49.7 | 155.8 |
| idle board (3 windows) | 15.5 / 15.0 / 4.5 | 14.0 / 13.1 / 2.7 | 11.5 / 26.5 / 3.8 | 18.0 / 16.1 / 4.6 |

The single "page hidden" window moves both ways between runs, as recorded before (1440: 55.5 and
104.7 on earlier days); the 1440 one caught the one frame already queued when the page hid, and the
5K-class one ran no frame at all. No browser error at any size.

**The Planet rests fully, after its idle sleep.** At every computer size the Planet window shows
space around the globe, so the stars keep their slow slide on the deliberate 20 fps budget
(`sphere/planet.ts`, `IDLE_DRIFT_MS`) until the 45 s idle sleep; on a phone the globe usually fills
the window and it rests at once. `planet-settle.ts`, normal CPU: the Planet stopped asking for frames
46.2-46.6 s after opening at 1440x900 @2, 2560x1440, 4K and 5K-class, then drew 0 frames in the next
5 s on all four. The rows called "planet at rest" above are therefore still inside the slide at these
sizes, as the 1440 rows always were.

**The Planet never draws more pixels than a 4K screen has** (`sphere/pixel-budget.ts`,
`web/tests/planet-pixel-budget.test.ts`). Its canvas is the whole window and is redrawn every frame
while it turns, glides or its stars slide. Phones, laptops, 1080p, 1440p and 4K keep their canvas
exactly as before; a 2560x1440 window at 2x (5120x2880, 14.7 million pixels) now draws 3840x2160 (8.3
million) and the browser scales it up. Tile picking does not read pixels, and a click in the middle
still selects the home tile at both sizes (`planet-look.ts`). 5K-class, before / after:

| 2560x1440 @2 | before | after |
| --- | ---: | ---: |
| Planet canvas | 5120x2880 | 3840x2160 |
| Planet drag + zoom (the same moves), wall time | 88.8 s | 56.5 s |
| median gap between Planet frames while dragging | 850 ms | 533 ms |
| ten menu ↔ Planet round trips, wall time | 90.3 s | 56.2 s |
| 3,000-tile drag, wall time | 29.6 s | 18.1 s |
| Planet frames drawn in its first 20 s (`cpu-over-time`, same CPU, 100 / 100 CPU-s per minute) | 33 | 58 |
| menu asleep / Planet asleep / match asleep / hidden (CPU-s per minute) | 0.27 / 2.13 / 1.77 / 0.12 | 0.24 / 1.83 / 1.77 / 0.06 |

The software renderer is slow at every size, so these are a ratio, not real frame rates: a real GPU
draws the same frames many times faster. Side by side at true pixel size the two Planet pictures are
hard to tell apart.

**144 Hz.** Headless Chromium runs animation frames at 60 a second whatever the flags (61 and 59 a
second with and without `--disable-frame-rate-limit --disable-gpu-vsync`), so a 144 Hz monitor could
not be simulated. Every animation that runs from code was read instead. Already timed by the clock:
the Planet (flight, spin, coast, zoom, star slide), the board camera, card drag, the turn banner, the
frame scheduler's jobs, the LED and the opening emblem. Two counted frames and would have run 2.4x
faster on a 144 Hz screen, now timed by the clock: the lesson glow's glide toward its target (a fixed
share per frame, now `glideShare`) and its rest after 20 still frames (now `STILL_MS`, 333 ms, at least
3 frames) in `player/focus-rest.ts`; and the opening deck's follow of the middle tile, which stopped
after 8 still frames (now 8 frames' worth of time). Pinned by `focus-rest.test.ts` and
`starter-ritual.test.ts`.

**Found and fixed: a silent sound engine left running after the first touch (every size, phones
too).** Over time the rest states above looked clean in frames but not in CPU: after a Planet visit
(the online layer loads with it), the asleep Planet, an asleep match and the asleep menu cost about
1.7-2.0 CPU seconds a minute instead of about 0.2-0.3, with Sound and Music off. Per thread, the cost
was the renderer's `ThreadPoolSingleThread` and `ThreadPoolServiceThread`, which is Chromium feeding a
running AudioContext that plays silence. Cause: the live-duel layer (`online/live/mount.ts`) builds its
own sound engine, which counts as wanted until it is told the player's Sound switch, and its
first-touch listener unlocked it before reading that switch. So the player's first touch opened and
woke a second engine that then ran silent for the whole visit. Now the listener reads the switch
first (`syncSound(); sound.unlock();`), so Sound off builds no engine at all; pinned by
`web/tests/live-sound-gate.test.ts`. `after-planet.ts` (a probe that records every AudioContext)
shows no context after a Planet visit with Sound off at 390x844 and 1440x900 @2; with Sound on, both
engines still open on the first touch as before.

CPU seconds per minute (`cpu-over-time.ts`, `PLANET=1`, Sound and Music off, normal CPU, software GL,
30 s windows), before / after the fix:

| | 1440x900 @2 | 2560x1440 @2 | 3840x2160 @1 |
| --- | ---: | ---: | ---: |
| menu, first 30 s (opening, stars sliding) | 99.3 / 90.0 | 108.9 / 95.7 | 105.7 / 97.4 |
| menu asleep | 0.21 / 0.28 | 0.24 / 0.26 | 0.18 / 0.30 |
| Planet, first 30 s | 80.4 / 74.6 | 99.9 / 87.9 | 105.0 / 94.1 |
| **Planet asleep** | **2.01 / 0.38** | **1.83 / 0.38** | **1.77 / 0.44** |
| match, my turn (first 30 s) | 64.5 / 49.2 | 63.0 / 48.7 | 67.2 / 50.5 |
| **match asleep** | **1.74 / 0.34** | **1.77 / 0.22** | **1.62 / 0.24** |
| page hidden | 0.06 / 0.08 | 0.06 / 0.06 | 0.03 / 0.04 |

At phone size (390x844 @2) the asleep menu after a Planet visit measured 0.26 with the fix. The busy
first-30-second rows move with the software renderer and are not a comparison; the asleep rows are.
No browser error in any run.

**Not changed (a question for the owner):** with Sound on, both engines stay running after the first
touch, so a player with Sound on and Music off still pays about 1.7 CPU seconds a minute of silence
while nothing plays. Letting an idle engine sleep and wake on the next sound needs care on iPhones
(waking may need a touch there) and a first sound that is not late; it is left for a decision.

**Not measured.** A real GPU, a real 144 Hz display, WebKit at these sizes.

## 2026-12-16: the sound engine sleeps after a quiet spell (measured)

**The question left open above, answered by the owner: "yes sleep it".** With Sound on, an
AudioContext that runs costs CPU even in silence (the audio service renders silence for it). Now,
when nothing has sounded for `QUIET_SLEEP_MS` (15 s, `web/src/ui/sound.ts`), no voice, accent or
recorded take is still ringing (plus 2 s for the longest echo, the 1.5 s hall) and Music is not
playing, the engine suspends. The next sound wakes it (every cue passes the one gate, `allowed()`,
which now stirs it), and so does the next touch (the main `pointerdown` already unlocked on every
touch; the live duel's engine did so only on the first touch and now does on every touch too,
`web/tests/live-sound-gate.test.ts` rewritten for this rule change). A cue asked for while asleep is
scheduled on the stopped audio clock and plays the moment the clock runs again, so nothing is lost.

**What keeps the protected rules.** One timer at most, never an interval; armed only by a sound,
a touch or the page coming back; cleared when the page hides (nothing ticks while hidden). A page
that comes back to an engine that was asleep for quiet leaves it asleep (the next sound wakes it).
Music playing arms nothing at all. Unit tests (`web/tests/sound.test.ts`, fake timers) pin each of
these: asleep with no timer left; the next sound wakes it and still plays; a tap wakes it; every
sound postpones the sleep with at most one timer; a ringing win is never cut; Music on keeps it
awake with no timer; hidden runs no timer.

**In a real browser.** `web/e2e/sound-bank.ts` now waits out a quiet spell (the context reads
`suspended`), plays a cue (it wakes and the cue is logged), waits again, and taps (it wakes). The
suite had gone out of date when Music became on by default (its first two sections were counted as
two stray buffers); it now switches Music off through Music's own switch, as it meant to. On the
iPhone engine (WebKit, `.tmp-probe/sleep-webkit.ts`): asleep 15.1 s after the last sound, woken in
18 ms by a sound with no tap (an opponent's move is such a sound), and by a tap; no page error. The
same no-gesture resume is what already brings the engine back when a hidden page returns.

CPU seconds per minute (`cpu-over-time.ts`, 1440x900 @2, `PLANET=1`, Sound on, normal CPU,
software GL, 30 s windows), before / after:

| | Music off | Music on |
| --- | ---: | ---: |
| menu asleep | 0.32 / 0.32 | 0.28 / 0.32 |
| **Planet asleep** | **2.24 / 0.30** | 6.60 / 6.62 |
| **match, my turn, asleep** | **2.50 / 0.20** | 6.06 / 5.44 |
| page hidden | 0.12 / 0.04 | 0.12 / 0.04 |

Music on is unchanged on purpose (Music keeps the engine awake; a first "after" hidden window read
0.38 and the re-measure read 0.04, against 0.12 before). The menu asleep row was already low: the
menu's engine had not been woken in that window. No browser error in any run.

**The protected suites on this build** (futa05 suite build, 4x CPU where the suite sets it):
`performance-lifecycle` passes. Median task ms per second, 390x844: menu asleep 3.5, after
`pagehide` 2.8, idle board 13.2 / 4.7 / 12.1 with 0 frames, hidden 52.8 (the one frame already
queued as the page hid, as in earlier records); 1440x900: menu asleep 2.9, after `pagehide` 2.4,
idle board 14.1 / 14.8 / 3.4 with 0 frames, hidden 84.4 (one queued frame). All inside the spread of
the D7 record above. `audio-resource-soak` (240 cues): 20-21 audio nodes held, flat, as before.
`sound-bank`, `music` (53 checks) and `tap-budget` pass on the futa04 build.

## 2026-12-17: the cards under the one lamp (AAA items 3-5, measured)

**What changed for the browser.** Each card in the hand carries one more element, `span.card-light`
(`web/src/ui/card-light.ts`, made once when the card is made). Its `::before` is the picked card's
far shadow, painted once; only its opacity changes, on the lift's own curve. Its `::after` is the
mouse sheen, and it is built only for a real mouse (`(hover: hover) and (pointer: fine)`): a touch
screen's hand has one pseudo-element per card, not two. The resting light is the same box-shadow
the card already had, re-aimed (no sideways layer). No animation, loop, filter, blend mode or
box-shadow transition. The 0.4 line is untouched (`html.v075` only; its build has no `card-light`).

**Style work.** Forcing a full style pass of the hand 150 times in a row (an inherited custom property
changed on `#hand`), layers attached against the same game with the layers taken out, alternating 16
times: +18% to +44% at 1440x900, +18% to +27% at 390x844. Most of it is the extra element, not its
light (the same pass with both pseudo-elements turned off: +13% to +32%). That is the worst case:
every element of the hand recalculated. In real picks it does not show: 6 picks with layers, 6
without, alternating 8 times in one game, style ms per pick (median): 390x844 28.7 / 27.8 and 38.8 /
45.0; 1440x900 21.7 / 22.1 and 33.6 / 31.4 (with / without), both directions, inside the noise.
`tap-budget` passes with its counts unchanged.

**Protected suites on this build.** `performance-lifecycle` passes. Median task ms per second,
390x844: menu asleep 2.6-2.8, after `pagehide` 2.6-4.9, hidden 52-56 (the one queued frame), idle
board windows 2 and 3: 4.6-5.5 and 10.2-13.4 with 0 frames; 1440x900: menu asleep 2.2-2.8, after
`pagehide` 2.9-3.4, hidden 31-33, idle board 13.1-16.1 / 9.8-12.3 / 3.0-3.3 with 0 frames.

**Found on the way, not caused by this change: the first idle-board window at 390x844 is two-valued.**
It reads either about 11 or about 46-54 ms/s, with 0 frames, flat heap (no garbage collection) and
script and style no higher than the low reading, so it is one piece of other main-thread work (about
150-200 ms) landing inside the window or just before it. It does this on every build measured
today, alternating runs: this change 46.3 / 51.4 / 50.6 / 54.5; the build before it (stereo) 11.6 /
45.7 / 45.6; 7a5df42c (never lose a tap) 51.8 / 11.3; and 0b1c92a5, the very build the 13.2 above
was recorded on, 51.1 / 47.5. In one 0b1c92a5 run the same piece landed in window 2 instead (47.5 /
11.0 / 4.3). So the earlier records caught the low value; it is not a regression from today's work,
and windows 2 and 3 agree with every earlier record. What that piece of work is stays open.

## 2026-12-17: the plant home's single sway (AAA item 8, measured)

**What changed for the browser.** Each home on the board has one more group, `g.lm-sway`, between
the hand-off beat and the art (`web/src/ui/landmarks.ts`). When a Grow lands right beside a tree,
blossom or mushroom home, that group plays one Web Animation: a `skewX` of 2.4 degrees at most,
220 ms, pivoting on the home's base (`web/src/logic/home-sway.ts`, `ui/flourish-fx.ts homeSway`).
One run per home per step; a new one cancels the old. No loop, filter, shadow or layout property.
Off under Reduce motion and Speed off. Only the live look (`html.v075`) plays it; the 0.4 build
carries the empty group and a few-microsecond distance check per grow, nothing else.

**Cost of one sway** (CDP TaskDuration over the sway's window, median of 12, the home's existing
lead lift `homePerk` alongside for scale): 390x844 @3: nothing 8.2 ms, sway 28.0, lift 107.5;
1440x900 @2: nothing 6.6, sway 30.7, lift 45.7. So a sway is about 20 ms of work once, less than
the lift the same home already does.

**The effects that run around it** (`motion-cost`, 0.4 build, before / after, alternating, ms task):
13 runs each, Bloom 984 / 984 and the huge cut 2010 / 2063 (+2.6%). Blast and Bomb, 9 runs each in
the second round: 1516 / 1538 and 1677 / 1824; in the first round (4 each) they read 1618 / 1564
and 1783 / 1666. The direction flips from one round to the next, which is noise: the 0.4 build
never runs a sway.

**Protected suites on this build** (futa05 suite build). `performance-lifecycle` passes. Median
task ms per second, 390x844: menu asleep 3.1, after `pagehide` 3.2, hidden 68.4 (the one queued
frame), idle board 52.1 / 12.9 / 3.3 with 0 frames (the first window is the two-valued one
recorded above); 1440x900: menu asleep 3.5, after `pagehide` 4.5, hidden 34.6, idle board 14.6 /
13.1 / 3.7 with 0 frames. `tap-budget` passes with its counts unchanged; `board-impact-motion`
passes (18 checks). In a real practice match the sway ran 4 moving frames over about 200 ms and
left 0 animations behind; with Reduce motion, 5 grows beside the tree moved it 0 frames.

## 2026-12-17: the Planet's sun follows the clock (AAA item 6, measured)

**What changed for the browser.** The Planet's light used to be a constant inside the shaders. Now
it is one `uSun` direction, sent with each frame the Planet already draws (`web/src/sphere/sun.ts`,
`planet.ts sunView`). The hour is read from the clock once a minute at most, and only inside a
frame that is being drawn anyway: no timer, no listener, no extra frame. The ground, the overhang
and the homes light with the same `sunlight()`: the old grey ramp by day, gold near the horizon,
moonlight on the night side. Browser checks get the old fixed light unless they ask (`?sun=HH`).

**A regression found and fixed before shipping.** The first version worked the light out for
every pixel. `performance-lifecycle` (futa05 suite build, software graphics) caught it: median gap
between frames while the menu globe drifts at 390x844 went from 100 to 133 ms, the Planet window at
1440x900 from about 417 to 483-583 ms, dragging 3,000 owned tiles at 390 from 117 to 150 ms. The
light changes too slowly across one tile to need per-pixel work, so it moved into the vertex
shaders (once per tile corner, carried across the tile), and the chamfer's sun direction across
the screen is worked out once per frame on the CPU (`sunFlat`, the `uSunFlat` uniform, looked up
with the others at build time). Side by side with per-pixel light the picture differs by a few
shades at the far dusk edge only (at most 12 levels, mean 0.5).

**After the fix**, alternating runs (before: three runs of the build without the sun; after: two
runs of the final build), mean median frame gap in ms, before / after:

| row | 390x844 | 1440x900 |
| --- | --- | --- |
| menu globe drifting (3 windows) | 101.9 / 100.0 | 253.7 / 252.8 |
| Planet window, drag and zoom | 116.7 / 116.7 | 416.6 / 416.6 |
| ten round trips menu - Planet | 111.2 / 116.7 | 377.8 / 333.3 |
| 3,000 owned tiles, dragging | 116.7 / 116.7 | 416.7 / 416.6 |
| 3,000 owned tiles, settling (3 windows) | 0 frames / 0 frames | 418.5 / 411.1 |
| Planet settling (3 windows) | 0 frames / 0 frames | 418.5 / 436.1 |
| menu after coming back | 105.6 / 100.0 | 261.1 / 266.6 |

Every row sits inside the spread of the before runs (1440 Planet settling: before 400-450, after
417-450; 1440 3,000 owned: before 400-433, after 400-433). Main-thread task ms per second agrees
(1440 Planet settling 1056 / 1042, 390 drag and zoom 842 / 848). Every rest state still requests 0
frames: Planet at rest, 3,000 owned tiles at rest, menu asleep, idle board, after `pagehide`. The
1440 "hidden" window caught the Planet's last frame in one of the two after runs (95.1, one rAF),
the known two-valued window recorded above; the other read 35.3 with no frame.

**On the iPhone engine** (WebKit, 390x844 @2) the shaders compile and draw at noon, 18:00 and 22:00
with no fallback.

## 2026-12-18: PACT on /test (Phase 3, measured)

**What changed for the browser.** Every visit loads only PACT's doorway (`web/src/pact-mode/index.ts`:
the PLAY key and a few "is this a PACT match?" answers, inside the main chunk). The mode itself
(`mode` chunk, 10.2 kB gzip, plus 3.4 kB of styles) and the rules with the PACT bots (`pact` chunk,
17.3 kB gzip) are dynamic imports, fetched only when a PACT match starts or resumes: a normal match
downloads none of it. In a PACT match the plates are plain DOM; each moment (punch, break, call, the
reveal) is a finite Web Animation, or a fade with Reduce motion, and nothing runs while the match
waits (the browser suite checks `document.getAnimations()` inside the plates at the player's second
turn). Holding their plate while a move lands waits for it with a few animation frames, at most 4 s,
then stops. `placeOppSeat` reads the rectangle of any `[data-seat-clear]` element; outside a PACT
match on an upright phone there is none.

**Protected suites on this build** (futa05 suite build, one run). `performance-lifecycle` passes.
Median task ms per second, 390x844: menu asleep 3.2, after `pagehide` 3.1, hidden 68.5 (the one
queued frame), idle board 13.3 / 12.9 / 3.5 with 0 frames; 1440x900: menu asleep 2.2, after
`pagehide` 2.9, hidden 83.2 (the one queued frame; 31-87 on earlier builds), idle board 11.1 / 9.3 /
2.5 with 0 frames. Median frame gap, menu globe drifting: 100 ms at 390, 233-250 at 1440; Planet
window drag and zoom: 116.6 / 366.7. All inside the spread recorded above.

## 2026-12-18: the desk window above the cockpit (measured)

**What changed for the browser.** On a computer the match plate is gone and one window sits above the
cockpit (`web/src/app/desk-window.ts`, rules in `web/src/logic/desk-window-plan.ts`): the PACT table,
the match chat, the Planet and the global chat, one pane at a time. It is placed by one read when the
screen, the cockpit or the match changes (`resize`, `futasaku:cockpit-moved`, a `ResizeObserver` on
the dock; the draw pile's swell is read from its layout height, so the Draw step never moves it).
No timer, no `MutationObserver`, no animation at rest, and no blur of its own (one flat glass,
`rgba(10,13,11,.74)`); a pane change is one short fade, none with Reduce motion. A pane is built the
first time it shows, so a match that never opens the Planet never loads it. The chats are the real
ones, lent: they go back home whenever their pane hides. The Planet pane is the finish card's Planet
(`online/endgame-planet.ts`, `inMatch`) with `drift: false` and `wholeOpen: true`: it opens on the
whole globe, a tap still flies in, and with nothing moving it asks for no frame.

**Rest states** (`desktop-input`, futa05 suite build, 1920x1080): with the Planet pane showing, the
resting match asked for **0 animation frames in 3 s**. A probe (`.tmp-probe/desk-finish.ts`, 1440x900,
practice from a winning position, stubbed world): in the match one Planet canvas in the window and 0
frames in 3 s at rest; at the finish the window is hidden, its Planet is disposed (0 canvases left in
the window) and exactly one Planet canvas exists, the finish card's. WebGL contexts made over the whole
run: 5 (one more than without the window). No page error.

**`performance-lifecycle`** (same build, one run each; median task ms per second, 0 frames in every
rest window):

| | 390x844 @3 | 1440x900 @3 (touch) | 1440x900 @2 (mouse) | 2560x1440 @1 (mouse) |
| --- | ---: | ---: | ---: | ---: |
| menu asleep | 2.2 | 2.6 | 2.4 | 2.7 |
| after `pagehide` | 2.8 | 3.0 | 2.6 | 4.6 |
| page hidden | 59.0 | 76.7 | 26.9 | 22.1 |
| idle board (3 windows) | 59.3 / 4.4 / 12.3 | 7.8 / 14.6 / 3.2 | 10.5 / 10.6 / 4.4 | 13.8 / 5.4 / 9.6 |

Against the D7 record (1440 @2: menu asleep 3.4, after `pagehide` 3.7, idle board 15.5 / 15.0 / 4.5;
2560: 2.8, 5.5, 14.0 / 13.1 / 2.7) every row is the same or lower. The 390 first idle-board window
(59.3) is the known first-window reading tracked separately (records 46-54 earlier). Median frame gap,
menu globe drifting: 83-100 ms at 390, 233-250 at 1440 @3, 217-233 at 1440 @2, 167 at 2560; Planet
window drag and zoom: 100.1 / 383.3 / 350.0 / 200.0. All inside the spread recorded above.

## 2026-12-19: PACT leaves the board for the cockpit key and a window (measured)

**What changed for the browser.** A PACT match puts nothing on the board any more (owner: "covers
the board"): no plates' row, and `placeOppSeat` no longer reads `[data-seat-clear]`. The cockpit's
Match Intel bulb is lent to PACT for the match (`help.ts` `lend`), its face the word PACT with a
lamp lit by your pact's state; pressing it opens `#pact-window`, which takes Match Intel's place and
its one glass (`#pact-window` is on polish-075's ONE GLASS list, the same 9 px blur; Match Intel
cannot open while the key is lent, so there is still one blur layer at most). The lamp changes only
when your pact does: one 900 ms brightness strike, none with Reduce motion. Nothing ticks; the
window is built on the first press and placed by one read when it opens. On a computer the key
brings the desk window's PACT pane forward instead and `#pact-window` is never built. The fixed
`-webkit-backdrop-filter` order (a guard test, `web/tests/css-blur-order.test.ts`, fails any bundled
rule that writes the standard line first, which the minifier drops) also gave `#tutorial-chapter-menu`
the blur it was meant to have.

**Rest states** (probe `.tmp-probe/pact-rest.ts`, futa05 suite build, Chromium, the key lit gold;
`requestAnimationFrame` counted for 3 s): 390x844 window shut 2 frames, window open 0; 1440x900 window
shut 1, PACT pane forward 0. Running animations in PACT (`#pact-window`, the key, `#dw-pane-pact`): 0
in every case; the 27 others running are the board's own ambient set (hand breath, dust, piles, LED),
the same with or without PACT, and they hand over to the 45 s idle sleep as before. No page error.
`pact-mode` and `pact-mode-ios` check the same at the player's turns (`noIdleMotion`).
`notch-clearance`, `desktop-input`, `futa04-information`, `turn-guide` and `futa04-tutorial-intel`
pass on this code.

## 2026-12-20: a breathing hand restyled every card on every frame (measured)

**What was wrong.** On your turn the hand breathes (a compositor `scale` on `#hand`). Each card's
inner layers (`::before`, the press shade, the card light, the art) took their corner from the card
with `border-radius: inherit`. A child that inherits a box property by name makes the browser mark its
parent "a child inherits from me explicitly"; from then on any box change on that parent, even a
compositor tick the page never sees, recomputes the style of every child. With five cards that was 76
elements restyled on every main frame of a turn, for corners that never change.

**What changed.** The card's corner is now one custom property, `--card-r`, set where the corner is
set and read by each layer (`border-radius: var(--card-r)`). Custom properties inherit by nature, so
no layer inherits a box property by name. `web/tests/card-corner.test.ts` pins it: no
`border-radius: inherit` under the hand, and every layer that had one reads `--card-r`.

**Per frame** (unminified futa05 builds, Chromium, 390x844, 4x CPU, my turn, 60 forced frames; trace
`devtools.timeline`, `UpdateLayoutTree`):

| | before | after |
| --- | ---: | ---: |
| elements restyled per frame | 76 | 39-41 |
| style time per frame | 7.8-12.2 ms | 2.3-2.9 ms |

`tap-budget` now carries the gate: "a frame on my turn (hand breathing)" may restyle at most 50
elements (39 on three deals).

**What the remaining 39-41 are** (same build and method, switching one thing off at a time). At rest
on my turn 27 animations run: seven dust motes, the warm pass, four ambient glints, the two piles'
breath and their two glows, the LED's alarm and bloom, the seven hand cards' breath and two canvas
drifts. With the cards' breath off the frame restyles 20 elements; with the piles' off, 39. Each
breathing card counts three, and hiding every child and pseudo-element of the cards leaves that
number where it is: it is the animated element itself, not anything inheriting from it. Switching
off every `border-radius` in the page with `!important` also leaves 41. So there is no second
inheritance cost hiding here: what is left is one small restyle per thing that is visibly alive, and
it goes only if the thing stops moving.

**Pixels.** Six states (rest, hover, pressed, selected, unplayable, art off) are byte-identical in
Chromium before and after. In WebKit the two builds differ no more than the same build differs from
itself run to run.

**Taps** (same builds, 4x CPU, three runs each, ms from press to the settled frame; old / new): Draw
360, 408, 400 / 328, 360, 456; pick a card 360, 376, 360 / 288, 336, 344; Grow 328, 352, 416 / 352,
328, 352; throw 216, 296, 216 / 216, 216, 248. Level inside the run-to-run spread: the gain is on
every frame of a turn, not on the tap itself. The three whole-page renders a Draw still makes are the
remaining cost of that tap and belong to the larger render refactor, not to this pass. (Done since: see
"a Draw redraws the page twice, not three times" below.)

**Looked at and left alone.** Spreading the `:is()` selector lists into plain selectors moved style
time by about 3% and made the sheet longer; removing the dock's `:has()` rules showed no gain outside
the noise. Neither was kept.

**The PLAY grow, re-measured** (the 5 December doorway; PLAY tap at 4x CPU, eight runs per build, this
container): main-thread task time 1,206-1,809 ms on the build before the grow's last change (3f3c3eb4)
and 1,296-1,655 ms on b8c0910d; script 173-275 / 195-263 ms; longest frame 64-129 / 0-127 ms. The two
builds are level. Both read higher than the 5 December record (936-1,112 ms) on the same probe, so
the difference is this container's day, not the code: compare builds measured side by side, not
against that row.

**The two-valued first idle-board window, looked into** (the open question from 17 December: the
first idle window at 390x844 reads either about 11 or about 46-54 ms/s). Same build (futa05,
Chromium, 390x844, 4x CPU), the board idle on my turn, 4 s windows read the way the lifecycle suite
reads them (`Performance.getMetrics`, `TaskDuration`), each with a trace beside it:

| window | task ms/s | script | style | layout | what the trace holds |
| --- | ---: | ---: | ---: | ---: | --- |
| timeline trace, +6 s | 66.1 | 0.2 | 2.9 | 0.0 | 1 style pass (5 ms), 1 timer (1 ms): about 10 ms of work in 4 s |
| timeline trace, +11 s | 56.4 | 0.0 | 1.8 | 0.0 | 1 hit test: about 2 ms of work in 4 s |
| timeline trace, +15 s (idle rest hands over) | 73.9 | 1.7 | 6.7 | 0.0 | 15 style passes (21 ms), 5 timers (16 ms) |
| every-task trace, +10 s | 4.1 | 0.0 | 0.0 | 0.0 | 254 tasks, 8 ms in 4 s; 242 of them the browser's own note that a frame was shown |
| every-task trace, +19 s (idle rest hands over) | 34.9 | 2.1 | 8.7 | 1.0 | 14 main frames, 118 ms; 11 timers, 14 ms |
| no trace, +24 s (asleep, 4 animations left) | 44.5 | 0.3 | 1.4 | 0.0 | - |
| every-task trace, +28 s (asleep) | 1.0 | 0.5 | 0.0 | 0.0 | 8 tasks, 5 ms in 4 s |

So the high reading is not a piece of the page's work. In every high window the page's own script,
style and layout add up to 2-3 ms/s, there are 0 frames and no garbage collection, and a window that
is traced task by task holds nothing but the browser's per-frame bookkeeping (about 60 tiny tasks a
second while a compositor animation runs, 6 ms in 4 s). The likeliest reading (not proven: tracing
every task makes it go away) is that `TaskDuration` over-counts those tiny tasks under CPU throttling
on some runs. It comes and goes with the run, not with the build: a further probe of 28 two-second windows, alternating 4x and no throttling, read 0.9-10.4 ms/s
throughout and never caught it. The one window that does carry real work is the hand-over to idle
rest (14 frames, about 120 ms, once), which is the recorded cost of going to sleep. Nothing to fix in
the game. For the records: judge idle by frames (0), script and style, and by windows 2 and 3; a
first window of 46-54 with script and style at the low reading is this measuring effect.

**The offline soak on this work** (`performance-offline-soak`, six games against the bot, 390x844,
heap after a forced collection at the end of each game): 13.30 / 14.12 / 14.31 / 14.47 / 14.71 /
14.87 MB, no page errors (15 December record: 13.04 / 13.85 / 14.05 / 14.22 / 14.42 / 14.59). The
slope from game 2 to game 6 is 0.19 MB a game, as it was (0.185). Nodes at the ends of the games
3,954 / 4,147 / 4,157 / 4,331 / 4,162 / 4,145 and listeners 665 / 680 / 690 / 701 / 668 / 678: both
come back down, so nothing in the page's tree piles up; 4 documents throughout.

**The big effects, the build on /test against this work** (`motion-cost`, futa04 builds, 390x844, 4x
CPU; b8c0910d and this branch run in turn, three suite runs each, three plays of each effect per run,
so nine readings a side; range, median in brackets). Other measurements were running on the same
machine during these runs, so the spread is wide; the comparison is the point, not the level.

| effect | task ms, before | task ms, this work | style ms, before | style ms, this work | p95 frame, before / this work |
| --- | ---: | ---: | ---: | ---: | ---: |
| Blast | 1,121-2,244 (1,531) | 1,195-2,158 (1,401) | 265-445 (330) | 250-447 (321) | 67 / 67 |
| Bomb | 1,234-2,776 (1,585) | 1,324-2,508 (1,788) | 318-694 (419) | 276-548 (395) | 50 / 67 |
| huge cut | 1,473-2,707 (2,140) | 1,568-2,888 (1,949) | 264-547 (375) | 288-505 (344) | 50 / 50 |
| Bloom | 528-1,537 (834) | 705-1,748 (1,017) | 116-226 (170) | 144-254 (179) | 33 / 33 |

The two sets overlap on every effect and on both measures; style time, which is what the card-corner
change above could have moved, is level or a little lower on three of four. Nothing in this work
changed what an effect costs. The suite's own gates pass on all six runs. A quiet-machine reading of
the same table is owed with the next change to an effect.

**`performance-lifecycle` on this work** (futa05 suite build, one run, default sizes; ms per second,
0 frames in every phone rest window): 390x844: Planet at rest 9.4 / 2.6 / 6.5, menu asleep 2.5, after
`pagehide` 2.3, page hidden 29.2, idle board 38.9 / 8.2 / 3.9. 1440x900 @3 (touch): menu asleep 3.3,
after `pagehide` 3.6, page hidden 74.6, idle board 8.2 / 8.3 / 2.0. Against the 18 December table
(2.2, 2.8, 59.0, 59.3 / 4.4 / 12.3; 2.6, 3.0, 76.7, 7.8 / 14.6 / 3.2) the rest rows are level. Median
frame gap, menu globe drifting: 117 ms at 390 and 283-317 at 1440 @3 (record 83-100 and 233-250);
Planet window drag and zoom 116.7 / 449.9 (record 100.1 / 383.3). Those moving rows read about a sixth
slower than the record; the run shared the machine with other probes and nothing in this work touches
the globe's drawing, so it is recorded as a reading to repeat on a quiet machine, not as a pass.

## 2026-12-20: what the resting board costs on my turn (measured)

The question: 29 animations run while the player thinks (the hand's breath, the pile's breath and
glow, dust, glints, the joined territory's heartbeat), and a frame drawn in that state restyles
about 39 elements. Is that paid on every frame of the wait?

**No. At rest the page does no style or layout work at all.** `.tmp-probe/rest-trace.ts` (390x844,
4x CPU, software graphics, the second turn of seed 219682080 with territory joined) traced two
2-second windows on my turn, with a MutationObserver over the whole document beside the trace:

| Window | Style passes | Layouts | DOM changes | Animations running |
|---|---:|---:|---:|---:|
| 1.5 s after the turn opens | 18 | 18 | 32 | 27 |
| 9.5 s after the turn opens | 0 | 0 | 0 | 29 |

Every one of the 18 early passes belongs to the dot display changing its message twice as the turn
opens (`#smart-led-window`, its text and its three cell canvases; about 50 elements a pass). That is
the 15 to 21 "style passes in 2 s" `tap-budget` has always printed for its waiting windows: the
window opens 1.5 s into the turn, while the display is still speaking. Once the display has said
its piece nothing on the page changes and no frame is styled: all 29 animations run on the
compositor (the hand's breath has been `scale` only since the entry above), and after the idle
sleep they stop as well. The 39 elements are paid only on a frame drawn for another reason, a
message change or a tap, and those frames are already counted in the taps table.

**Nothing was changed.** Cutting animations here would take life from the board and win back no
frame. The measurement stays as the proof; `tap-budget`'s two waiting gates (50 passes) keep
guarding the display's share.

## 2026-12-20: a Draw redraws the page twice, not three times (measured)

A tap on the deck used to redraw the whole page three times: once when the tap landed, once when the
card's flight began and once when it settled. The first told the player nothing the second did not
(`logic/redraw-follows.ts` names the taps whose next step certainly redraws; the tap's own redraw is
skipped for exactly those and for nothing else). The page was also measured in the middle of each
redraw, which made the browser work out the layout seven times in one tap; it is now written first
and measured once at the end.

| a Draw, futa05 build, 390x844, 4x CPU | before | this work |
| --- | ---: | ---: |
| whole-page redraws | 3 | 2 |
| forced style passes in the tap | 7 | 2 |
| first long task of the tap | about 200 ms | about 107 ms |
| `tap-budget` "game: draw a card" (redraws / DOM changes) | 3 / 361-362 | 2 / 284 |

The `tap-budget` gate for a Draw is now 2 redraws and 330 changes (it was 3 and 420): tightened, not
loosened. Checked on the change: `tap-budget`, `hand-life`, `futa04-critical`, `futa04-information`,
`futa04-motion`, `card-tip`, `cockpit-wait`, `undo-nudge` all pass.

## 2026-12-20: memory over a long sitting levels off (measured)

The six-game soak has always read about 0.19 MB more after each finished game, and six games cannot
say whether that ever stops. Sixteen games in one sitting can (the soak's own player, 390x844, heap
after a forced collection at the end of each game, MB):

| game | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| heap | 13.86 | 14.63 | 14.85 | 15.01 | 15.23 | 15.41 | 15.59 | 15.73 | 16.20 | 16.27 | 16.42 | 16.54 | 16.63 | 16.50 | 16.60 | 16.54 |

It climbs for about twelve games and then stands still: games 13 to 16 read 16.50-16.63 with no
trend. Page nodes at the ends of the games stay between 3,823 and 4,375 with no trend either.

What the climb is made of, from two heap snapshots (after game 2 and after game 5, +215 kB between
them): the browser's own compiled code for the game, +512 kB, as more of the game gets hot enough to
be compiled (and 323 kB of script source let go in exchange); and +42 kB of the animation log the
test hook reads (805 → 1,723 entries; it stops at 4,000, reached in game 11; the render-cost log was
at its 600 cap from game 2 on). No game object, board, card, listener or
detached page node is kept from a finished game. Nothing to let go: the growth is the browser warming
up plus two logs that end by design, and the long sitting shows the end.

For the records: read the six-game soak's slope as the early part of this curve, not as a leak. A
real leak would keep its slope past game 12; the sixteen-game run is the check for that
(`performance-offline-soak` with `GAMES=16`, about 80 minutes).

## 2026-12-20: the Planet's doorway grows from its key; the Planet's rest is unchanged (measured)

The Planet's title bar, its Seeds line and its corner key now arrive the way every other screen does:
each grows out of the key that was pressed (`online/world/panel-arrival.ts`, 150 ms, once). The
Planet's screen, its window, the globe and the map are never scaled or moved (owner: "tiles don't move
at all"); `doorways` asserts that on both engines. Nothing of the arrival stays behind: once it has
landed, the three parts carry no animation, no mark and no origin, so a resting Planet is exactly the
page it was.

`performance-lifecycle`, futa05 suite build, one run on a quiet machine, with this work and the file
split below in (ms of main-thread work per second; frames requested in the window):

| window | 390x844 @3 | 1440x900 @3 (touch) |
| --- | ---: | ---: |
| Planet at rest | 1.5, 0 frames | 285.0, 8 frames 533 ms apart |
| 3,000 owned tiles at rest | 3.3, 0 frames | 271.4, 10 frames 433 ms apart |
| Planet window, drag and zoom (median frame gap) | 133 ms | 467 ms |
| 3,000 owned tiles, dragging (median frame gap) | 133 ms | 433 ms |
| ten trips menu to Planet and back | 37.8 | 17.4 |
| menu asleep | 1.4, 0 frames | 0.6, 0 frames |
| after `pagehide` | 0.7 | 0.5 |
| idle board | 1.7, 0 frames | 1.8, 0 frames |

The phone rows are at or under every earlier record (Planet at rest 2.2 to 9.4, 0 frames). The 1440
rows are the wide window's slow settle on this machine's software graphics, recorded before this work
at 255 to 303 with frames 433 to 533 ms apart; they are level. One earlier run of this build read 365
for "3,000 owned tiles at rest" at 1440 while the unit tests were running on the same machine; the
quiet run above is the reading. Moving rows: 133 ms against a record of 100 to 117 at 390, and 433 to
467 against 383 to 450 at 1440; the globe's drawing is untouched by this work, and these rows have
read a sixth slow on this machine all day (see the reading above), so they stay marked as owed a
reading on real graphics, not as a pass.

**The file split changes no byte the player's browser runs differently.** `main.ts` went from 2,567
lines to 2,265 and the lobby file from 2,125 to 1,660, by moving whole parts into their own modules;
`style.css` is now 27 ordered parts under `web/src/styles/`. The built stylesheets are byte-identical
before and after (same sha256 for all five in the futa05 build), and the 27 parts joined in order
are the old file apart from one picture address that had to follow the move. The Planet's own file
(`world-view.ts`) was left whole: its unit tests reach into it directly and the rest is the protected
drawing path. Checked on the merged code: the full unit run, GitHub's 54 browser jobs, thirteen online and lobby suites
here, and the suites that read the styles straight from source through the dev server.

## 2026-12-20: nothing is built at the Planet tap (measured)

**What GitHub caught.** With the Planet's doorway in, `cold-start-slow` failed on the test line: a
visitor who waits on the menu and then taps the Planet got an answer after 2,066 ms against a limit
of 1,500. It was not a slow run. The same reading on GitHub before the doorway was 387 to 768 ms in
nine runs; with it, 1,015, 1,181 and 2,066, and six single-job re-runs side by side gave 434, 737 and
825 for the old build against 1,072 and 2,010 for the new.

**Why it did not show here at first.** GitHub's machines run the browser the suite pins (Chromium
141, Playwright 1.56.1) on two cores with no graphics chip. This machine's own browser is newer
(Chrome 158) and never showed it, on four cores, two or one. With the pinned browser on two cores
(`taskset -c 0,1`) it reproduces at once, and every number below is read that way: the time from the
Planet tap to the page's first answer, after 7 s on the menu, against the suite's slow server.

| build | first answer after the tap | slow opens (2 s or more) |
| --- | ---: | ---: |
| before the doorway (`1bb5eb15`) | 368 to 1,192 ms | 0 of 34 |
| with the doorway (`0035d403`) | 334 to 3,162 ms | 7 of 10, then 5 of 12 |
| the doorway's three files put back | 386 to 1,093 ms | 0 of 12 |
| first try: no arrival until the globe has painted | 371 to 3,223 ms | 5 of 12 |
| second try: the program started early, collected at the tap | 338 to 2,761 ms | 5 of 12 |
| **now: started and collected on the menu** | **326 to 365 ms** | **0 of 12** |

The whole suite on the final code, same browser and cores: passed 3 of 3, with 325, 333 and 337 ms
for that visit (limit 1,500), and once more with the new count below (335 ms).
GitHub's own machines, on the commit that carries the fix (`b20ea529`): 333 ms on the test line and
338 ms on the work branch, 0 waits after the tap on both; the build that failed read 2,066.

**Where the time went.** Not into the page's own work: script was 30 to 53 ms in every run, fast or
slow. The page was standing inside a question to the graphics system. The globe draws with three
programs; two are built when it mounts on the menu, and the third (the art that rises over a tile,
and the homes) was built when its first picture arrived. For a visitor whose world shows no skinned
land on the menu, that was the tap. Building asks how the build went, and asking makes the page wait
until the graphics system has an answer: one profile showed 2,424 ms inside that single question,
against 52 ms in a fast run. The old build had the same wait in a milder form (up to about half a
second). The doorway did not add work to the page; it added three moving parts to the same instant,
and on a machine with no graphics chip the answer then came four times later. With the doorway's
animation switched off the slow opens fell from 7 of 10 to 4 of 22, which is how it was traced.

Two tries did not hold, and are recorded so they are not tried again. Keeping the furniture still
until the globe had painted changed nothing, because in this flow the globe has painted long before
the tap; only its third program is missing. Starting the program early but still asking about it at
the tap changed nothing either: the program had been linked six seconds earlier, and the question
alone still took 1,559 to 1,941 ms in the slow runs. It is the asking at a busy instant that costs,
not the building.

**The fix** (`web/src/sphere/art-warm.ts`, `renderer.ts` `warmOverhang` / `collectOverhang`,
`web/tests/planet-art-warm.test.ts`). The third program gets a head start in two quiet steps on the
menu. About a second after the globe first paints, in the browser's idle time, it is sent off to be
built with nothing asked. A second and a half later, again in idle time, it is collected, and only
once the browser says the build is over (it can be asked that without waiting; where it cannot, the
build has had its time). The tap then finds all three programs standing and asks the graphics system
nothing. Five single timers at most, none repeating; a visitor who taps before both steps have run
gets the program built at the tap, exactly as before. The art itself is still fetched only when
there is skinned land to show: this builds a program, it downloads nothing.

**So it cannot come back unnoticed**, `cold-start-slow` now counts how many times the page waits on
the graphics system after the tap, on both engines. It is a count, so it reads the same on any
machine: 0 on the final code (Chromium and the iPhone engine), 3 on the code before the fix, where
the check now fails by name even on a run fast enough to pass the clock.

**What this does not show.** All of it is software graphics. A phone with a graphics chip builds a
program in a few milliseconds and was probably never two seconds late; what it gains is that the tap
no longer waits at all. That reading on a real phone is still owed.

**The globe's rest is unchanged.** `performance-lifecycle`, futa05 suite build, one run on a quiet
machine with the head start in (ms of main-thread work per second; frames requested in the window;
the reading from earlier the same day, before the head start, in brackets):

| window | 390x844 @3 | 1440x900 @3 (touch) |
| --- | ---: | ---: |
| Planet at rest | 1.8, 0 frames (1.5, 0) | 269.5, 9 frames 433 ms apart (285.0, 8, 533) |
| 3,000 owned tiles at rest | 2.7, 0 frames (3.3, 0) | 285.2, 9 frames 417 ms apart (271.4, 10, 433) |
| Planet window, drag and zoom (median frame gap) | 117 ms (133) | 433 ms (467) |
| 3,000 owned tiles, dragging (median frame gap) | 117 ms (133) | 450 ms (433) |
| ten trips menu to Planet and back | 39.8 (37.8) | 16.5 (17.4) |
| menu asleep | 1.2, 0 frames (1.4, 0) | 0.7, 0 frames (0.6, 0) |
| after `pagehide` | 1.0 (0.7) | 0.6 (0.5) |
| idle board | 2.0, 0 frames (1.7, 0) | 2.4, 0 frames (1.8, 0) |

Level in every row: the settled Planet and the sleeping menu still request no frame, and the head
start leaves nothing running (its timers are spent within a few seconds of the first paint). With
Reduce motion on, where the menu's globe draws one frame and stops, the tap still finds the program
standing (0 waits, 331 ms): the start is handed to the graphics system at once and does not depend
on a frame being drawn.

## 2026-12-20: checks that fail now and then, each one named (reliability)

Every browser check that failed at least once on GitHub between 14 and 20 December was read from its
log. A check that fails now and then is either a flaw in the game that only shows on a slow machine,
or a check that guesses how long something takes. Both get fixed at the cause; none is re-run until
it passes and left at that.

| check | what the log showed | cause | state |
| --- | --- | --- | --- |
| `desktop-input` (1 of 3 runs, 20 Dec) | after Enter, Esc, Enter, Esc by keyboard, focus was on nothing | **a flaw in the game**: Esc and then Enter within about a tenth of a second re-opens PLAY while it is still folding away; its `hidden` mark was never set, so nothing lifted, `app/screen-focus.ts` heard nothing and focus stayed lost for the rest of the visit | fixed: with no mark lifted, the screen left on show is the one that arrived (a screen on its way out is inert and not counted). Tests in `screen-focus.test.ts`; `desktop-input` now presses Enter the moment focus is back |
| `desktop-input` (1 run on GitHub, 21 Dec; the same commit passed on its work branch) | "Esc leaves PLAY for the menu": the check read both screens, and its own next read, a moment later, said "menu" | the check, not the game: it read the screens 600 ms after Esc, a pause that guesses how long PLAY takes to fold away; on a slow run the fold had not finished | fixed 21 Dec: both Esc checks wait for the screens to become what is expected (5 s limit, so a screen that never leaves still fails) |
| `sphere-test-ios` (1 run on GitHub, 21 Dec; the same commit passed on its work branch) | "the beta line wears its own look from the first frame": first reading a bare 16 px line, 28 px tall | the check, not the game: it read the line the moment it was in the page, before the page's stylesheets had arrived. A browser paints nothing until they do, so no player sees that bare line. Proved here: with the stylesheets held back 400 ms the old reading is 29 px and 16 px text, every time | fixed 21 Dec: the reading waits for each stylesheet's own arrival (the app's script is still held back, so a look that came only with a module would still fail). `sphere-test` 173 pass, `sphere-test-ios` 67 pass |
| `bomb-card-whole` at 1280 (by hand, 2 of 6 runs, 21 Dec; kept out of CI since 22 Nov as "fails under load") | "the landed card holds one size until it leaves (1 of 8 frames differ)" | the check, not the game: it timed "landed" with a stopwatch started at the card's first frame, and the flight's animation starts one to three frames later, so a card still settling (125.6 → 118.8 → 114.1 → 109.9 px, a frame at a time) was called landed | fixed 21 Dec: it reads the flight's own clock. 7 of 7 runs since, three on two cores with GitHub's Chromium. Still by hand; a candidate to join CI |
| `hand-window` (by hand, about 1 run in 3, 22 Dec) | "the opponent sees my move": the tap on a lit tile grew nothing | **a flaw in the game**, on the live site too: with a card of a possible Bloom lifted, the first tap on a lit tile only selected the card | fixed in `app/bloom-paint.ts`: the first tap plays; `blast-input` holds it at 390 and 1440, and the suite then passed 3 of 3 |
| `hand-window-ios` (1 run, 23 Dec) | "and you can play at once": the cockpit read 0.15 lit, in the middle of coming back | the suite: it waited half a second, then looked for moves that had not begun. On a loaded machine one tap took 4.4 s to reach the page; the window shuts 25 ms after the tap lands | its waits now follow the page: the window says it is shut, then three painted frames with nothing moving. Every check is as strict as before |
| `win-scene` on the iPhone engine (2026-12-22) | "Page crashed" while waiting for the result card, 3 of about 38 full runs, mostly with other suites beside it; the page logs no error. | Linux WebKit draws with Skia on the graphics path (software here); the kernel log shows its web process stopping on Skia's own check, where its resource cache takes an entry out of its queue. Not reachable from page code, and Safari on iPhone draws with Core Graphics, not Skia. The build before the real final board ran 18 of 18 in the same loop, too few to tell the two apart. | Nothing changed in the game and no automatic retry added. If it comes back in CI: check for `Page crashed` with no page error, and re-run that job. |
| `doorways`, `doorways-ios` (20 Dec) | "open and at rest": one animation still on Settings, PLAY ONLINE, the report sheet 450 ms after they appeared; on a busy machine here, the Settings key read 16 px early | the check paused a fixed 450 ms and assumed the arrival was over; a slow machine draws the first frame late, and a menu still arriving carries its keys with it | the check waits for the surface's own arrival to end (six seconds at most, so a stuck animation still fails) and measures a key once it has stopped moving; same helpers in `menu-profile` and `accounts-email` |
| `back-gesture-ios`, `territory-gestures-ios`, `eight-details-ios` | the iPhone engine never installed (apt exit 100) | a third-party package list on the runner was unreachable | the install sets those lists aside and retries (`scripts/install-browser.sh`) |
| `back-gesture-ios` (1 run here, 20 Dec) | "no history move: no page errors": the iPhone engine reported `Fetch API cannot load …/index.html due to access control checks` | the step leaves the menu on purpose while it opens; the menu's one read of its own `index.html` (is a newer build deployed?) was cut off by leaving, and the iPhone engine reports a cut-off request in those words. The game already treats a failed read as "no news" | the check now names that one line, for the page's own address and the iPhone engine only, next to the two cut-off cases recorded on 6 and 14 Dec; any other error still fails |
| `living-territory-ios` | a fade read at the wrong moment | the check timed the fade with its own pause | fixed 20 Dec: it reads the fade's own clock |
| `living-territory-ios` | the tiles' fade read as never rising, 27 Dec | the recorder stopped at 1.6 s while the engine still held the fade at its first instant; the same run had the map at full light one check earlier | fixed 27 Dec: it follows the fade to its own end, capped at 5 s |
| `back-gesture` (1 of 5 runs beside a build, 22 Dec) | "Escape: the next Back leaves at once" read the page 0.6 s after one Back | a sheet closed by its own key leaves a step that Back skips by itself, so leaving is two history moves; a busy machine was between them | the suite waits up to 5 s for the page to leave after that ONE press; no second press is made |
| `depth-board-ios` (1 of 3 runs beside another suite, 22 Dec) | "the homes came to rest" after a fixed 3.2 s | a home's reaction started late and ended at 3.56 s | the suite times the settling on the page's own clock (limit 6 s), names what still moves, and asks for 0.7 s of stillness |
| `planet-matte` at 1440 (4 runs, last 19 Dec) | the star backdrop standing still when it should slide | not known; not reproduced in 61 local runs. Candidates: a lost graphics context on the runner | the backdrop's test snapshot now names why it stands still (`still`), and the suite prints it with the layers and veils: the next failure names its cause |
| `accounts-google` on the iPhone engine (1 run on GitHub, 1 here, 21 Dec) | a tap on Continue with Google that led nowhere: no hand-over at all | the iPhone engine dropped the page it was opening ("WebKit encountered an internal error"; caught 1 time in 90 repeats) and the game waited for ever on a dead key reading "Opening Google…". The drop is the engine's; the dead key was **a fault of the game** | still here after 5 s, it opens Google once more; after 12 s the key comes back with a plain line; Back from Google frees it too (`accounts/leaving.ts`). Found on the way: a browser that wrongly calls itself offline was refused without asking; now one short request to our server decides (`accounts/reachable.ts`) |
| `desktop-input-ios`, `match-chat`, `menu-profile`, `pwa-viewport-layout`, `futa04-critical`, `futa04-information` | one failure each, 14-18 Dec | each traced at the time to a cause since fixed (hover on the pause key, a chat line sent on the sender's own turn, a broken run, reference pictures re-blessed) | no failure since its fix |
| `desktop-input-ios` | "no page error", 27 Dec, both branches | the suite left a page while the sign-in part was still downloading; WebKit reports the cancelled part as an error (same on the build before) | fixed 27 Dec: the suite counts the downloads in progress and leaves when there are none |
| `desktop-input` | "Esc leaves PLAY for the menu", 27 Dec, once | both screens still up 5 s after Esc on a GitHub machine that took 8 s for that step. Not the game as far as we can see: Esc at 19 moments of the opening, full speed, a sixth of it, and /test, went back 57 of 57 times | open: the limit stays 5 s; the check now prints the fold's own clock |
| `beta-feedback`, `activity-count` (here only, 22 Dec) | "the report reaches the server", "one batch reaches the server" | the way it was run: in a network of its own with no way out, the browser says it is offline and the game rightly keeps the report or the batch for later | run on the normal network; both pass |
| `notch-clearance` (here, 22 Dec, before it was published) | Report a problem, filled past the screen, put its cross under the corner wordmark | **a fault of the new shared window**: it was capped by the notch, not by the mark | fixed the same day in `ui/window-head.ts`: a tall window keeps below the mark |
| `descent` at 1440 (both GitHub runs of 22 Dec) | "at the board's size: 119.7 vs 128.0" | **a real fault on very slow machines**, and a check that read it badly: out of time, the globe was ordered onto the tile and let go in the same breath, before that frame was drawn. The check also looked once a frame, so it could miss a good last frame | `descent/mount.ts` waits for the frame to be drawn (at most `lastFrameMs`); the check reads at the moment the page says it has landed. On one starved core: before, 1 run in 3 right; after, 3 of 3 exact |
| `sphere-test` (both GitHub runs of 22 Dec) | "behind PLAY the same one globe waits and draws nothing (frames 276->276)" | no frame was drawn; PLAY was pressed while the globe's camera was still moving, and a frozen globe counted that held move as a frame to come | `pendingFrame` counts a move only when the globe is not frozen; the check prints it |
| `depth-board` (1 GitHub run, 22 Dec) | "the homes came to rest" | probably the check: it began to wait between two of the opponent's moves, and the next move may make a home react again. Not reproduced in five runs at once here | waits for my turn first, and names whatever still moves if it ever fails again |
| `eight-details-ios` (1 GitHub run, 22 Dec) | "the plate has arrived under Left (x 71.1, plate 67.4)" | the check: a fixed 450 ms on a machine that started the slide late | waits for the plate's own slide to end |
| `accounts-google`, callback part (both GitHub runs of 22 Dec) | "wake starts before token exchange (/v1/health)" | the check waited 4 s and the second call left after 5.9 s. On GitHub sign-in starts at 0.4-0.7 s up to 93e853cb and at 1-6 s from 2bb17713, the commit that gave this suite's browser the software-globe switch. **The test's browser, not the game**: without the switch GitHub reads 0.52 and 0.63 s again (269e3753). Here the switch changes nothing (0.5-0.8 s either way) | the timing part runs without the switch; the order check waits 15 s, since order is what it is about |
| `card-objects` and `-ios` (2 GitHub runs, 22 Dec) | "a tilt carries it: 22..78 -> 22..78"; "and rests when the phone rests" | the check: it read the foil before the frame that draws the last reading | waits for that frame |
| `descent` at 1440 (1 of 2 GitHub runs of the same code, 22 Dec) | "my land lies on the home hex": 39 px off | **a fault of the game**: out of time, it asked the browser for one more frame and let go of the globe when none came within 1.5 s. With no frames at all it stopped 569 px off, at a seventh of the size | the landing is drawn at once, not in the next frame. The suite now takes the frames away in mid-flight: 0.0 px off, both engines |
| `accounts-google` on the iPhone engine (2 GitHub runs, 22 and 27 Dec) | "callback retry starts a new sign-in" | not proven. The tap took about 27 s to go through on that machine; and the check waited 6 s where the game opens Google again after 5 s if the engine drops the page | the check waits 14 s, past the game's own second try; since 27 Dec (tap 16 s, then 14 s without an answer; 3 of 3 pass here) it also prints every page the browser asked for. Third time later on 27 Dec, and the trace narrows it: Google's answer was back on the page 0.4 s after the tap and the page never exchanged it. 40 of 40 pass here with the processor kept busy; the check now also prints what that page was doing |
| `win-scene` (1 of 2 GitHub runs of the same code, 22 Dec) | "the numbers come after" | the check: it asked about the card in a second trip to the page, and on a slow machine the scene (1.8 s) was over by then | the page notes, as the scene goes up, whether the card is there |
| `descent`, the touch (1 GitHub run, 22 Dec) | no landing within 5 s of the touch | the check: it looked for the landing itself (0.4 s), and a slow machine was past it by the next look | the state after it counts too |
| `descent` at 1440 (1 GitHub run, 22 Dec) | the board not fully lit within 5 s of the landing | **a fault of the game on slow machines**: the landed globe went on drawing every frame while it faded, and the desktop window built its Planet before the board was lit (up to about 8 s dark here on one starved core) | once landed the globe draws nothing more (0 frames in 250 ms), and the window is told only when the board is fully lit (at most `litMs`, 4 s). The suite reads both; passes on GitHub in both engines |
| `descent-ios` at 1440 (1 GitHub run, 23 Dec) | the board 0.999 lit, not 1, when the desktop window was told | **the game's own order**: it listed the board's running fade at the landing, and WebKit had not started it yet, so only the fixed 420 ms were waited for | the fade is asked for when those 420 ms are over (still at most `litMs`) |
| `accounts-google` on the iPhone engine, second failure (1 GitHub run, 22 Dec) | "Home Screen app: signed in, in the app itself (no identity)" | **a fault of the game, found while looking**: leaving for Google cancels what the page was still loading, the iPhone engine reports that as failed loads, and the stale-build rescue then reloaded the page over the trip whenever Google took more than 0.6 s to answer. Reproduced on demand (old code: 2 reloads, never signed in). Whether it is what happened in that run is likely, not proven: its log did not show the reload | the trip is announced (`data-leaving`, `futasaku:leaving` in `accounts/leaving.ts`) and every rescue keeps out of its way; new step in the suite; the Home Screen step prints the whole trip if it ever fails again |
| `card-objects` at 1440 (1 GitHub run, 22 Dec) | "in shade" | probably the check: it poses the opponent's turn by hand, and any redraw of the hand puts my turn back. Not reproduced here (four starved runs) | the pose is held while the shade is read, and a failure names the colour and the pose |
| `territory-gestures-ios` (1 GitHub run, 22 Dec) | "WebKit system dependencies could not be installed" | GitHub's machine, before any of our code ran | run again |
| `online-soak-teardown`, `cold-start-slow` | one failure each (heap guard; 3,096 ms against 2,500) | a single slow run; not repeated | left as measured; a second failure re-opens it |
| `cold-start-slow` (20 Dec, the test line) | "after 12 s on the main menu: planet took 2066 ms (limit 1500 ms)" | **a real slowdown, not a slow run**: the globe built its third program at the Planet tap and the page waited for the graphics system, four times longer once the Planet's doorway animated at the same instant (section above) | fixed 20 Dec: the program is built and collected on the menu; the check also counts waits on the graphics system after the tap (0) |
| `doorways` at 1440 (1 run here, 20 Dec) | "Settings: it grows out of the key that was pressed (key 720.0, 730.5; still point 720.0, 747.0)" | the check, again: the menu coming back from PLAY grows from 0.94 of its size, the browser drew no frame for 150 ms, and three equal reads of the Settings key caught it at its small first frame, 16.5 px high. The grow itself started from the right place | fixed 20 Dec: `settledBox` first waits out, by its own clock, every arrival on the key and on whatever holds it |
| `content-studio` (GitHub, 29 Dec) | the clip's cover was read while the game's dot display was still up | the check: it took the cover a fixed moment after the clip opened, and a slow machine had not cleared the display yet | waits, up to 15 s, for the clip's own display to be gone |
| `face-down` (1 GitHub run, 29 Dec) | the "How to play" window had not appeared 40 s after a reload | not known. 16 runs here pass (five at once; the page slowed 4 and 10 times; the glass-window script held back 12 s) | open: a failure now prints which windows are up, where the focus is and whose turn it is |
| `campaign-random-deals` (by hand, 29 Dec) | a won level's Seeds never asked for | the suite: its stand-in server did not name the newest bot, and the game rightly keeps the proof until the server knows it. No Seeds are lost | the stand-in server names it, and the suite waits for the request itself |

The pattern worth keeping: a check never pauses "long enough". It waits for the thing itself (the
animation's own end, a box that has stopped moving, the fade's own clock), with an upper limit that
still fails when the thing never comes.


## 2026-12-21: the big moments break as what they are (test path only, measured)

**What changed.** Behind `momentsOn()` (on for /test, off on the live path; docs/look/MOMENTS.md): a Bomb
throws 12 pieces of the struck tile's own material where it used to throw 12 of its 18 sparks, a
Blast throws each destroyed tile's material (18 pieces at most) in place of one grey mote a tile, and
the winning finish lifts one piece from each of the winner's tiles (24 at most) in place of 36 sparks.
An emptied hex keeps one soft glow (a circle, opacity only; six at most for a Blast). Every piece is
one SVG path with one Web Animation, removed when it ends and counted against the board's shared
60-particle budget. No loop, timer, frame callback, blur or filter; nothing is left at rest.

**How it was measured.** `motion-cost` plays its effects on the root path, where the switch is off,
so it gained `MOTION_ROUTE=/test/` (the preview serves the same build at that address and the page
then runs its test-only code). The build before this work (7c217753) and this one, futa04 builds,
390x844, 4x CPU, one run each in turn. Both builds have the juice pass on at that address, so the
difference between them is this work alone. Huge Cut and Bloom are untouched by it and show how far
two runs of the same code sit apart.

| reading (rounds) | Blast | Bomb | Huge Cut (untouched) | Bloom (untouched) |
| --- | --- | --- | --- | --- |
| 1 (5), with 12 glows a Blast | 1216 → 1294 | 1308 → 1352 | 1697 → 1655 | 754 → 773 |
| 2 (6), 6 glows | 1102 → 1195 | 1201 → 1287 | 1490 → 1496 | 697 → 641 |
| 3 (5), 6 glows | 1162 → 1171 | 1260 → 1313 | 1529 → 1673 | 717 → 730 |

Median task ms over the whole move, before → after. Frames drawn: Blast 94-107 → 99-108, Bomb
117-127 → 114-127. 95th-percentile frame 33-50 ms on both. Longest frame: Blast 100-150 → 117-150 ms,
Bomb 67-133 → 83-100 ms. Move length unchanged (Blast 2,182 → 2,199 ms, Bomb 2,450 → 2,477 ms).

**Reading.** The Bomb and the Blast cost a little more with the switch on: +1 to +8% task time in
every reading, where the untouched moves move both ways by up to 9%. Call it about 4-5%, some 50 ms
of a 2.3 s move at 4x CPU. It is the price of drawing more for longer (a leaf flutters for a second;
a spark was gone in two thirds of one), not of a loop or a layout: layout is level (33-37 ms), script is
level (97-108 ms), style is +20 ms. A fourth reading with the parts taken out one at a time placed
it: without the pieces the moves cost less than before (Blast 1101, Bomb 1199 against 1162 and 1260),
without the glows about the same as with them. The Blast's glows were still halved from 12 to 6
after reading 1, because twelve lit hexes was louder than the moment needs.

**State.** A known, small cost, on the test path only. Live is untouched: the switch is off there and
nothing of this runs. Before this goes live the reading is repeated on the release build, and if the
cost should come down first, the lever is the pieces' lifetime (`BREAK_NATURE[set].ms`), not their
number.

**Loading.** The futa05 build's main script, zipped: 207,506 bytes before this work, 209,939 with it
(+2.4 kB, about 1%); all scripts together 847,815 → 850,360. The same 336 files: no picture, no
sound, no request added. A Bloom's closing flash in its land's ink (added the same day) colours the
flash the Bloom already had and adds no node.

**Not measured.** The finish wave (motion-cost does not play a finish). The iPhone engine. A real phone.

## 2026-12-21: the build-up, the winning card and the Cut (test path only, measured)

**What changed.** Three more moments behind `momentsOn()` (docs/look/MOMENTS.md): the two seconds before
a Surround finish (one veil over the board's hexes, 12 pieces poured into the surrounded home, one
glow), the result card on a win (the card's glow in the winner's ink, the winner's land lit ring by
ring on the final board, 10 pieces from the title), and the Cut (each cut-off tile lets go of its own
material, 10 pieces at most, in place of the grey motes). Same rules as before: one SVG path and one
Web Animation a piece, removed when it ends, counted against the shared 60-particle budget; no loop,
timer, blur or filter; nothing left at rest. Not behind the switch: a surrounded home stays fallen
through the finish wave (it used to be redrawn alive for 0.8 s).

**The tool.** `motion-cost` gained three things: a fifth move, `finish` (a Surround finish, measured
through its result card: 2.5 s after the board goes quiet); `FUTA_DIST=<dir>` to measure another
build folder; `MOTION_ONLY=finish,cut` to measure chosen moves; and each result now names its three
longest tasks and when they fell (`top: [ms after the move, ms long]`).

**Why turn about.** The first comparison ran the old build five times, then the new one five times,
minutes apart: everything read 7-15% higher on the new build, the untouched Bomb, Blast and Bloom
included. That was the machine, not the code. Every reading below is the two builds turn about
(b8a75f7e's futa04 build and this one, /test/ address, 390x844, 4x CPU), which put the untouched
moves level: Blast 1537/1487 → 1438/1325 ms task, Bomb 1587/1659 → 1467/1422, Bloom 745/778 → 739/825.

| final reading, 12 runs a side | Huge Cut, before → after | Surround finish, before → after |
| --- | --- | --- |
| task, median (range) | 1773 (1578-1981) → 1829 (1576-1959) | 2592 (2308-3203) → 2837 (2457-3210) |
| script | 164 → 166 | 227 → 258 |
| style | 319 → 337 | 499 → 546 |
| layout | 68 → 70 | 147 → 162 |
| 95th-percentile frame | 33 → 33 | 50 → 50 |
| longest frame gap, median (range) | 133 (117-200) → 133 (117-183) | 175 (133-383) → 183 (150-250) |
| longest task, median (range) | 109 (96-187) → 117 (101-156) | 162 (135-343) → 170 (146-234) |

**What was fixed on the way (each measured turn about).**

- The Cut first threw up to 14 pieces living as long as a Bomb's (0.7-1.0 s) where it had 9 motes
  living a third of that: +5 to +13% task on a Huge Cut. Now 10 at most, one a tile on a wide cut
  (the motes' own number), living 0.7 of a Bomb's piece. Level: +3% on the median, inside the range
  the same build reads on two runs.
- The finish's longest task is the result card's arrival (at 3.95-4.03 s in every run, both
  builds). The card's extras were first built inside it (title measured, ten nodes made, 15-30
  animations started): 136-198 ms before, 161-231 after. One `requestAnimationFrame` did not help: it
  runs inside the same frame. Now everything the card adds is handed to the page's `later` (two frame
  steps), so it is built after that frame has been drawn; the card is still fading in, so nothing is
  seen to change. Level: 162 → 170 ms on the median, ranges overlapping.
- The Cut's pieces are made the same way, after the cut's first frame.

**Reading.** The Cut is level. The Surround finish does about 9% more main-thread work over its 6.7
seconds (some 250 ms at 4x CPU, about 60 ms on the phone that stands for): that is the build-up and
the card being drawn at all, where there was a still board and a plain card. Frame pacing is level:
the same 95th-percentile frame, the longest gap and the longest task inside each other's ranges.
The move is no longer (6,651 → 6,709 ms to the end of the measured window, which is the tool's own
50 ms polling).

**Loading.** futa05 main script, zipped: 209,939 → 212,279 bytes (+2.3 kB, 1.1%); all scripts
850,360 → 852,748; styles 46,740 → 46,891. No file, picture, sound or request added.

**State.** A known cost on the test path only; the live path runs none of it except the one
correction named above (a class kept on one element). Before it goes live the reading is repeated
on the release build.

**Checked on the iPhone engine (WebKit, 390x844, by a probe script, not a suite).** 14 checks, all
passed: the veil and its 12 poured pieces are drawn and gone before the finish wave ends; the card
takes the winner's ink, lights the 16 tiles of the winner's land and throws 10 pieces; nothing is
left at rest; a Cut throws 7 pieces (10 at most) and leaves none; the live address shows none of it;
no page errors.

**A by-hand suite found out of date.** `online-finish-parity` (not in the automatic checks) passes
its 13 result-card checks and then waits for the main menu after the card's fourth key. On the
planet card that key has been Back to matches since 2026-11-11, so the wait can never end. It stops
at the same step on b8a75f7e: not this work. Owed: the suite follows the key to Your matches.

**Not measured.** The iPhone engine's cost (only the look and the clean-up, above). A real phone. A
quiet machine: this one's own runs sit up to 25% apart, which is why 12 turn-about runs were taken.


## 2026-12-21 (evening): one sky on every screen, bigger Cut pieces, a voice for the win

**What changed.** The star field and its charcoal ground now stand behind Practice and the online
screens too (they had lost the stars; `space-backdrop.ts` SCREENS, `.on-sky`). A big Cut (5 tiles or
more) draws the same ten pieces 1.35 times larger; the winning card throws 12 pieces, not 10, drawn
at 1.75 instead of 1.4; the Cut and the card each play one or two of the set's own baked accents.
No new picture, download, loop or timer.

**At rest** (futa05, /test/, 390x844 at 2x, 5 s on each screen, builds turn about, two runs a side):

| screen | before | after |
| --- | --- | --- |
| Practice, main-thread work | 3.1, 2.9 ms/s | 2.9, 3.1 ms/s |
| Play online, main-thread work | 1.8, 1.5 ms/s | 2.0, 1.5 ms/s |
| layouts and style passes, both | 0 | 0 |

**The finish and the Cut** (`motion-cost`, `/test/`, 4x CPU, turn about, 6 runs of each move a side,
both moves together): 95th-percentile frame 50 → 50 ms, longest gap 200 (150-300) → 208 (133-283),
longest task 188 (130-270) → 184 (109-266). Level.

**The suite owed above is fixed:** `online-finish-parity` follows the fourth key to Your matches.
**A note for whoever runs suites side by side:** three at once on four processors made
`eight-details` read "map never arrived" (8 checks); alone it passes 92 of 92.

### The Planet's news line and chat writers (2026-12-21)

Both are worked out when the bar or the chat paints anyway: no request, timer or loop was added.
Measured with the line showing, three seconds at rest: 0 globe frames at 320 and 390 (Chromium) and
390 (the iPhone engine); with the chat open and a message picked, 0 at every size. At 1440 the star
field's own 20 fps drift runs until its 45 s rest, the same before and after (8-10 frames a second here
on both builds, two runs each, turn about).

## 2026-12-22: the board gets thickness, the homes get character (test path only, measured)

Tiles, rocks and homes have a side and a soft foot shadow; the homes hold a pose. Every one of them is
still a flat picture that is drawn once and then rests: no loop, timer or filter on anything that moves.
`motion-cost` at `/test/`, 390x844, CPU x4, before | after, four runs turn about, main-thread ms:

| move | before | after |
| --- | --- | --- |
| Blast | 1674, 1928, 1605, 1654 | 1841, 1589, 1449, 1502 |
| Bomb | 1866, 2029, 1838, 1716 | 1954, 1583, 1781, 1830 |
| huge Cut | 2155, 2057, 2221, 1939 | 2439, 1835, 2234, 2041 |
| Bloom | 1198, 925, 923, 952 | 1198, 1066, 1109, 990 |
| finish | 3952, 3014, 2969, 2950 | 3455, 3186, 3110, 3051 |

Longest frame, before | after: Blast 167-300 | 133-183, Bomb 133-217 | 83-117, huge Cut 150-183 | 133-267,
Bloom 133-200 | 183-217, finish 167-417 | 183-267 ms. Level, within one machine's noise.

`futa04-board-turn-polish` (by hand, in no workflow) fails before and after this work alike: it looks for
a glow filter that was removed earlier.

## 2026-12-22 (evening): the flight, the win scene, solid cards, edge light and one land (test path only, measured)

`motion-cost` at `/test/`, 390x844, CPU x4, what `/test/` serves today (10a1f5e2) | all of this week's
work, three runs turn about on a quiet machine, main-thread ms:

| move | before | after |
| --- | --- | --- |
| Blast | 1802, 1808, 1509 | 1648, 1702, 1586 |
| Bomb | 1778, 1575, 1627 | 1768, 1915, 1724 |
| huge Cut | 2025, 2463, 1853 | 2259, 2144, 2120 |
| Bloom | 1030, 1055, 932 | 937, 1035, 879 |
| finish | 3394, 3406, 3019 | 4703, 4459, 4452 |

Longest frame, before | after: Blast 167-283 | 183-200, Bomb 100-133 | 100-133, huge Cut 150-217 |
150-233, Bloom 133-200 | 133-150, finish 250-317 | 317-350 ms. The four moves are level.

**The finish costs more, and that is the win scene.** It is a new 1.1 s picture between the last tile and
the card, so the window measured is 8.0 s instead of 6.9 s. Of the extra ~1,250 ms (at x4), 160 ms is
script (the canvas painter); the rest is the match's own resting cost over 1.1 more seconds and the
software canvas of this machine. The 95th percentile frame is 50 ms, against 50-67 before: the scene
drops no frame the old finish kept. Every look of the land is put together once and then copied; the
canvas is painted only while land is arriving and rests as one still picture. A tap or a key ends it.

`performance-lifecycle` with `ROUTE=/test/` (new: the suite could only open the live address, where this
work is off), CPU x4, before | after, task ms per second:

| window | 390 | 1440 |
| --- | --- | --- |
| menu asleep | 3.0 \| 5.6, 0 frames | 2.3 \| 3.4, 0 frames |
| page left, hidden | 3.4, 69.0 \| 3.3, 53.8 | 3.1, 84.4 \| 1.7, 98.1 |
| the Planet at rest | 10.7, 11.1 \| 8.8, 8.7, 0 frames | 1137, 1143 \| 1064, 1082 (7 \| 9 frames: software graphics still settling) |
| the Planet with 3,000 tiles | 11.8, 12.5 \| 10.4, 49.5, 0 frames | 1078, 1160 \| 1057, 1042 |
| ten trips Planet and back | 996 \| 999 | 1000 \| 1010 |
| resting board, first and second window | 44.8, 10.5 \| 37.8, 11.6, 0 frames | 6.4, 9.8 \| **511.9**, 11.0 |

The one high reading is the desktop window's own globe: it used to be built before the board was shown,
and now opens after the landing, so its nine frames fall inside the first four seconds of a match on a
computer. Then it rests: the second window requests no frame. The same work, later; nothing new at rest.

## 2026-12-22 (night): the new look (`/test/`) against the live game, as a phone meets it

Live `5cb6ac97` at `/` | `15506379` at `/test/`. 390x844 at 3x, CPU x4, 9 Mbit/s with 100 ms, first visit,
nothing saved; five runs each, turn about, nothing else running. Median (range). Graphics are software here,
so whatever the globe draws costs far more than on a phone.

| | live | new |
| --- | --- | --- |
| menu usable: ready and painted (HTTP/2, 4 and 5 runs) | 2.15 s (2.05-2.34) | 2.23 s (2.12-2.46) |
| downloaded with the menu at rest | 2.77 MB | 2.88 MB |
| downloaded once a game is open | 2.77 MB | 3.66 MB (3.40-3.66) |
| tap to a board that can be played (HTTP/2) | 0.8 s (0.7-1.1) | 0.9 s (0.8-1.0) |
| tap to a fully lit board (HTTP/2) | 1.25 s (1.2-1.6) | 2.6 s (2.4-2.8): the flight |
| waiting board, main thread | 9.7 ms/s (9-12) | 2.0 ms/s (1-5) |
| three turns: main thread | 631 ms/s (607-682) | 634 ms/s (598-713) |
| three turns: 95th percentile and longest frame | 50, 217 ms | 50, 167 ms |
| three turns: blocked time | 63 ms/s (52-70) | 41 ms/s (32-63) |
| memory in a game | 14.1 MB | 15.5 MB |

Play is level or better, and a waiting board costs less. Two things cost more: about 0.9 MB of art the first
time a game opens, and the board's light, which waits for the globe to land. The hand and every key are live
from the start of the flight, and a touch lands it at once.

A first pass over HTTP/1.1 read the menu 0.35 s later on the new build. That was the stand-in server: it sends
many small files one after another, and futasaku.com answers over HTTP/2.

## 2026-12-23: one land, the lamp over the hand, the phone's window, the real final board (test path only, measured)

Same phone, network and method as the night before. Live `5cb6ac97` | this work; three runs each, turn about.

| | live | new |
| --- | --- | --- |
| menu ready (cold loads only, HTTP/2, 7 runs) | 2.22 s (1.86-2.39) | 2.44 s (2.37-2.49); the build before 2.49 (2.27-2.70) |
| downloaded with a game open | 2.77 MB | 3.66 MB (3.66 before) |
| waiting board, main thread | 12.7 ms/s (10-15) | 2.2 ms/s (2-4) |
| three turns: main thread | 682 ms/s (672-700) | 737 ms/s (689-757) |
| three turns: blocked time, longest frame | 81 ms/s, 267 ms | 78 ms/s, 217 ms |
| memory in a game | 14.1 MB | 15.1 MB |

The menu is about 0.2 s later than live on this phone and has been since `15506379`: the match-only features
(about 32 kB of script, packed) load with the menu. Loading them after it is the next thing to take back.

`performance-lifecycle` at `/test/`, the build before | this work, three samples each, median main thread:
Planet at rest 390: 9.8 | 7.8 ms/s, 0 frames in both. Waiting board 390: 9.4 | 10.3, at 1440: 8.2 | 7.3, 0
frames. Menu asleep 3.0 | 2.4 and 2.7 | 5.1. Hidden 55 | 61 and 34 | 31 (one second of going to sleep). Drag
and ten walks between screens: level at both sizes. No record moved.

## 2026-12-23: PACT with powers (test path only, measured)

At rest in a PACT match, Chromium, the futa05 suite build, frames asked for in 3 s (probe: the old PACT rest probe,
with the pick and the aim added):

| | the pick | key lit, strip shut | strip open | choosing a tile |
| --- | --- | --- | --- | --- |
| 390x844 | 0 | 1 | 1 | 0 |
| 1440x900 | 0 | 1 | 0 | 0 |

Nothing of PACT's own is animating in any of them (the points PACT read 2 and 0, 1 and 0). A PACT match now
fetches 23.7 kB packed (script 12.5, styles 4.7, the plates' wear 6.5) where it fetched 34.4; the script every
visit loads grew by 0.3 kB. An ordinary match fetches none of it.

## 2026-12-23: the board could stay dark after the landing (found by the checks, fixed in the game)

The `descent` suite failed once on GitHub at 1440x900: "the board is fully lit before anything else is built".
The machine was starved, the landing's own 4 s limit let go while the board was still fading in, and the board
stayed at opacity 0. `descent/mount.ts` now ends the fade at once when it lets go, so a slow machine sees the
board late and lit, never dark. The check was not changed.

`pact-mode` failed at "bridge 390x844: no move was made" (GitHub once, here twice of three): the suite read its
start inside the 250 ms before the page's automatic step to the throw. The suite now waits for that step when the
game's own rule (`skipPlan`) says it is coming. The game did what it should. "A: two turns played before the pick"
(here once, under full load): the suite read the table and the match in two calls and a turn passed between them;
it now reads both at once.

## 2026-12-23: tiles laid beside each other, powers as cards, a slighter lamp (test path only, measured)

`motion-cost` at `/test/`, 390x844, CPU x4, before (c801ba27) | after (ae84f7d9), three runs turn about, main-thread ms:
Blast 1675-1758 | 1705-1822, Bomb 1812-1942 | 1875-1922, huge Cut 2211-2429 | 2255-2380, Bloom 1006-1085 |
998-1026, finish 4628-4779 | 4563-4869. Level. One more small picture lies on each tile; it is still.
`performance-lifecycle` at `/test/`, 390, CPU x4, one 3 s sample a side: resting board 12.7 | 8.5 ms/s, 0 frames
in both; Planet at rest 11.5 | 7.6, 0 frames; menu asleep 6.4 | 4.4; hidden 80 | 72; drag 877 | 871. The 1440
half was cut off by the time limit here; GitHub's own lifecycle check at both sizes passed.
Downloads: the repainted grounds are gone (each skin loads its own tiles again) and one 5.3 kB edge is shared by all.

## 2026-12-23 (evening): the home tile travels (test path only, measured)

The home rides down from the Planet onto the board's home hex, and the board folds back into it on the way out
(`web/src/descent/`). Two builds turn about, five runs each, 390x844, software graphics, nothing else running;
middle value (range), ms unless said:

| | before (1f486c2d) | now |
|---|---|---|
| into a match, 2.2 s: work on the main thread | 1,417 (1,283-1,427) | 1,359 (1,290-1,413) |
| script / style / layout | 133 / 142 / 20 | 152 / 144 / 16 |
| longest frame | 100 (83-117) | 100 (100-200) |
| back to the menu, 2.6 s: work on the main thread | 2,107 (2,076-2,201) | 2,172 (2,123-2,189) |
| script / style / layout | 43 / 44 / 2 | 88 / 55 / 4 |
| longest frame | 233 (200-250) | 200 (183-217) |

- **The one long frame of the way back is the globe being built** (its first upload and first draw). In the first
  version it fell 0.33 s into the fold and swallowed a third of it. The globe's code still loads at once, but it
  is now built when the board has become a tile and lies still (`boardIsHome` in `descent/pad.ts`): no frame of the
  0.56 s fold was longer than 40 ms in either run looked at, and nothing on screen moves while the page is held.
- **The board's size at the landing** was read while the board was still on its way in, so it changed by a few
  px after landing. `app/camera-fit.ts` now measures it as it will rest. That was true without the flight too.
- Nothing is added at rest: the carried tile, the fold's canvas and their layer are gone when they arrive
  (`web/e2e/descent.ts` and `win-scene.ts` look for what is left).
- `performance-lifecycle` at `/test/`, 390, CPU x4, one sample a side, before | now: Planet at rest 0 | 0 frames
  (2.4 | 13.8 ms/s), 3,000 owned tiles at rest 0 | 0 frames (10.9 | 8.4), menu asleep 0 | 0 (0.6 | 0.7), hidden
  0 | 0 (10.4 | 10.6), dragging 127 | 129. Single short samples; the frame counts are the rule and they are zero.
  The resting board and the 1440 half were cut off by the time limit here and are left to GitHub's own check.
- **Two checks failed on GitHub on the way.** `pact-mode` "the strip covers no tile": real. The board is framed at its
  resting size now, and the PACT strip still measured it while it was arriving; it measures it at rest too.
  `descent` "the board folds first": the suite read the first state one frame late, which on a starved machine was
  already half way in; it now notes the state the moment the fold appears.
- `endgame-planet`'s four guest sign-in checks fail in the cloud container on the older build as well (no way out to
  the sign-in service there); GitHub runs them.
- `descent` "it never leaves my land: 368 px" (GitHub, once): the home's picture was ready before the globe's first
  frame, and the tile waited in the screen's corner, fully transparent. It now joins the page only once it has its
  place. The suite notes every placement as it is made instead of looking once a frame (five runs at once here, 10
  flights: all pass, 0.01 px off at most), and says so when a machine ran out of time and was landed in one step.

## 2026-12-24: the long debugging and speed pass (`/test/`, measured)

**First visit.** 390x844, CPU x4, 9 Mbit, gzip, middle of five runs; live = `5cb6ac97`, before = `d811edc4`.

| | first paint | ready | blocking | longest task | downloaded | requests |
|---|---|---|---|---|---|---|
| `/test/` live | 1,856 ms | 2,227 | 1,491 | 756 | 2,699 KB | 152 |
| `/test/` before | 1,812 | 2,302 | 1,427 | 722 | 2,820 | 167 |
| `/test/` now | 1,804 | 2,337 | 1,434 | 717 | **2,465** | 167 |
| `/` live | 1,832 | 2,122 | 1,469 | 771 | 2,699 | 152 |
| `/` before | 1,868 | 2,447 | 1,604 | 754 | 2,820 | 167 |
| `/` now | 1,832 | 2,373 | 1,571 | 746 | **2,465** | 167 |

355 KB less than before: the stones are the same pictures packed better (515 to 160 KB). Lighter than live; "ready"
is 0.1-0.25 s behind live, and most of that is the longest task, which was not shortened in this pass.

**Big moments.** `motion-cost`, nine rounds each, turn about; longest frame / longest task, middle value, ms:
Blast 133/131 then 133/131; Bomb 83/95 then 83/100; Huge Cut 133/115 then 133/118; Bloom 133/103 then 117/99;
finish 200/181 then 217/183. Level.

**At rest.** `performance-lifecycle`, 390, CPU x4, main-thread ms/s before | now: Planet 11.9 | 10.9, 3,000 owned
tiles 12.7 | 11.9, menu asleep 3.8 | 3.7, page hidden 36.5 | 33.2, resting board 11.0 | 9.5. The settled Planet draws
0 frames and uploads nothing in both.

**Memory over a sitting.** `performance-offline-soak`, eight finished games, CPU x4, page memory after each, MB, before |
now: 14.23 | 14.23, 15.03 | 15.07, 15.28 | 15.26, 15.46 | 15.38, 15.71 | 15.64, 15.90 | 15.89, 16.08 | 16.08, 16.26 |
16.26. The same slope as recorded on 2026-12-20 (under 0.2 MB a game), page nodes and listeners level (4,253 / 713).

**A server that is unwell** (every answer a 503, one new visitor): everyone who waited for the one shared guest
creation started their own, and its retry, the moment it failed. Seven POSTs in five seconds, five within 60 ms.
They now share the failure as they share the success (`online/identity.ts`; ten requests to two in the test). Over 70 s
an account asks 62 times and a guest 25, all on widening gaps; nothing loops.

**The globe's empty picture slot** made WebGL warn on every frame drawn before the tile pictures were in (206 lines in
the phone's log). It holds one dark pixel now, uploaded once and only while there is no picture. The Android check and
`wander` fail on such a warning.

**Found by turning the screen and by random play, and fixed in the game:** the globe kept its old size when the screen
turned mid-flight; the desk dock was placed while the hand was still moving; the menu was centred on a logo measured
while hidden, so it jumped after the Planet; the first lesson's light shone on empty space before the board landed; the
"no answer" message moved the Online keys by 29.5 px; Undo's fading copy could stay on a machine without frames.

**Checks that failed on GitHub, each with its cause:**

- `wander` "7 tiles, the match has 6": Undo's fading copy, 431 ms a frame. The copy goes on a timer now.
- `rotation-tablet-ios`: a starved WebKit held a window at 98-99% of its size, and two looks with no frame between them
  agreed. Two looks count only with a frame between them.
- `doorways`: the menu's jump above. Real.
- Android: the emulator itself dying when turned on its side, or "Pixel Launcher isn't responding" swallowing Back.
  The check closes such a box first; the second start uses another software renderer.
- Android "turned back: exactly what it was": the first reading was taken 4 s into a lesson while the board was still
  arriving on a phone that paints in software. The check reads at rest now (three equal looks).
- `doorways` "the menu comes back where it stands" with nothing seen: no frame in half a second. It waits for frames.

**Back that did nothing** (found by the Android check, real, app and website): a window closed by its own key, or a
lesson left by the match menu, leaves its step in the page history, and the next Back on the main menu was spent on it.
In the app the button now goes by what is on screen (`platform/app-back.ts`); on the website the player's Back is
finished for them (`app/lesson-back.ts`). `app-back` checks that one press leaves.
A lesson left by the match menu stays saved to be continued; Back on the main menu used to end it silently, and no
longer does.

**Not the game:** Linux WebKit locks up (its own compositor and Skia threads waiting on each other) when a page is left
the instant it has loaded: 2 of 4 tries, the live build too, and the same with the globe, the worker or the sound
switched off; never after 1.5 s. The iPhone's WebKit has another compositor.

**The menu that came back invisible.** PLANET then Back within ~120 ms left the main menu up, open and at opacity 0 for
good: 16 of 16 in Chromium, 15 of 16 in WebKit, the live build (5cb6ac97) too; 0 of 16 in both after the fix.
`enterSurface`/`exitSurface` jumped the interrupted motion to its end and forgot it, and a goodbye holds its last frame.
They cancel it now (`interface-motion-interrupted.test.ts`, `app-back`). Found by `wander`, seed 3, once in 22 walks.

**An empty hex is lit by its colour.** `filter: brightness(1.15)` on each empty cell (up to 19 effect layers per board
repaint) is now `--c-hexFillLit`. No pixel differs by more than 1 of 255, both engines. `motion-cost`, `/`, 390x844, 4x
slowdown, five runs each turn about, median long-task ms old | new: Blast 304 | 282, Bomb 260 | 271, Huge Cut 342 | 343,
Bloom 106 | 90, finish 323 | 277. The ranges overlap: level, not a gain.

**Flaky, named:** `desktop-input` "no tooltip before the pointer rests": an earlier key's tip arrived late on a stalled
runner; the check now starts from 700 ms without a tip on the page's clock. Still open: `wander` seed 3 once "never got
ready" after a double reload with a slow server (CI 159520348040), not seen again; it writes down the page's state now.

**An entrance that never starts.** The invisible menu came back once on GitHub (`wander` seed 4, CI 159593338989) after the
fix above, and this time the page's state was written down: `ixState: opening`, animation "running", `currentTime` 0, for
30 s. The browser took the animation and never started it, and its first frame is opacity 0. The exit already had a limit
for that; the entrance has one now: looked at 250 ms after its time is up and again 250 ms later, a clock that moves is
left to play, one that stands still is let go and the surface is simply there. `neverStranded` gives dealt keys and the
result card's picture the same. The same day `achievements-collect` measured a sheet still at 99.6% of its size more than
300 ms after opening: it waits for `ixState: open` now. Nothing new ticks: `performance-lifecycle`, `/test/`, 390, CPU x4:
0 frames on the resting Planet, the resting board (13.3, 10.5, 6.7 ms/s) and the sleeping menu (3.7 ms/s). The resting
Planet's one sample read 17.7 ms/s against 10.9 to 11.9 recorded, with 0 frames, 0 layouts and 2.3 ms/s of script.

**The result card's Planet on a big monitor.** "Turn the phone" (d38aad81, this pass, never published) measured the pane
without the card's zoom: at 2560x1440 the Planet filled the top left corner of its pane. `layoutBox` measures at rest AND
zoomed. Found by `endgame-planet` on GitHub before it was published. Here that suite, `finish-fit` and `finish-altview`
had been testing whatever lay in `web/dist` whatever FUTA_DIST said; they honour it now, and the four guest sign-in
checks that "always fail in this container" pass (149 of 149): they had been run on a build without sign-in.

**Still open:** WebKit lost the help window's page by itself once (`rotation-tablet-ios`, CI 159593338933); 11 runs here
pass. The suite says now whether the page's process died.

**A cut entrance left its marks behind.** The limit above did its work on GitHub's slowest machine (1440, software
graphics: no entrance had started 650 ms after it was asked for) and the Planet's head, Seeds line and corner key kept the
marks of their grow, because those were taken off only when an entrance ENDED, never when it was cut (`doorways` on both
engines, CI 159617122135, 159617186431, 159617122136). `key-grow.ts` treats both as over. `doorways` now holds every
entrance at time 0 on purpose: the build before fails it with GitHub's own numbers, this one passes (90 of 90, Chromium).
Eight busy loops beside it did not reproduce it here. `territory-final-polish` failed once on `ECONNRESET` (CI
159617166148): the suite re-used a connection its own local server had just closed; it asks again now.

## The end of a match on a plane (2026-12-24, owner's report)

"Music cuts off after a match or when closing the game weirdly." "End of game screens are broken and act weird."

**Cause.** Every result card fetches the replay's code. Offline, and never fetched before for that build, that failed, and
TWO rescues took it for a page from an old deploy and reloaded: `logic/stale-build.ts` 0.6 s into the result, and the
start-up rescue inside `index.html`, which kept listening after the game was running. No score, the music cut, the menu.
The live build (5cb6ac97) has both.

**Now.** The start-up rescue ends when the game runs. The other one asks the site first (`siteRunsNewerBuild`): no answer
or the same build, and the page stays; a newer build waits for the menu while a result is on screen. Offline a win shows
the final board, never the Planet; a Planet that has not come after 4 s hands its window to the board. WATCH REPLAY is
not offered when its code cannot be had. Leaving the game fades the sound over 60 ms before the engine sleeps, where it
used to stop in the middle of a wave.

**The whole game stays on the phone.** The build writes `offline.json`: 422 files, 9.5 MB, about 7.6 MB over the wire,
once; after that only what a new build changed. The page asks for it 6 s after it has registered its worker, three files at
a time at low priority, never with data-saver on. This build and the one before are kept, older ones go. A network-first
file falls back to its saved copy after 2.5 s on a line that leads nowhere, and an icon asked for with a `?v=` stamp to
its plain copy.

**Held by** `offline-finish` and `offline-finish-ios`: a real https site whose line is cut or goes dead; a loss as a guest,
a win with Seeds, a phone that never got the replay's file, the fade on leaving. The build before cannot even start there.
What these suites cannot hear is an iPhone's own loudspeaker.

**Resting costs**, `performance-lifecycle`, `/test/`, 390, CPU x4, task ms/s: resting Planet 2.4, 1.6, 2.4 (0 frames, 0
layouts); with 3,000 tiles 3.1, 11.2, 9.2; resting board 11.9, 1.0, 2.6; sleeping menu 0.9. At or under the records.

**Open: the Linux iPhone engine loses the page in a won match on `/test/`.** Wins played to the result card and judged,
three builds side by side: `/test/` 2 lost of 78; this build at the root address 0 of 90; the live build 0 of 90. This
build's offline work runs at both addresses, so one of the test-only looks is the likely trigger; which one is not known.
The engine is stopped by a check of its own (`trap invalid opcode`, two addresses in libWPEWebKit) or a fault in its
drawing thread; turning those threads off did not help (2 of 5 runs). Not known: whether a real iPhone can do it. The
suite plays such a match once more, says so, and fails on a second death.

**A probe that lied.** The first count of the above read "0 of 22" for the root address and meant nothing: it left the
first page the moment it was ready, which cut off files on their way, and most matches were never played. It counts
only matches that reached the result card now, and waits 3 s before it moves on: 0 of 258 unjudged.

**Flaky, named.** `doorways` "entrances that never start" waited a fixed 1.5 s on a slow runner (CI 159635479755): it waits
for the entrance itself, 12 s at most. `eight-details-ios` read a switch's style one frame early (CI 159635479432): two
more frames.

**What the background copy costs while it runs** (Chromium, https, CPU x6, 20 s, six runs each turn about, 379 files
fetched in every "with" run): 95% of 50 ms ticks came within 26 to 44 ms of their time with it, 26 to 35 without; the
worst 49 to 68 against 43 to 61. Total long-task time swung from 0.2 to 7.3 s in both and says nothing. On the published
`/test/` (read only): worker active, 428 files saved, the list complete inside 45 s.

**The hunt for the lost page, not decided.** `/test/` builds with one look off each: no winning scene 0 of 87, no depth
0 of 88, no moments 0 of 86. At 2 in 78 a clean run of 87 happens by luck about once in ten, so none is named or cleared.

**Red on GitHub for 108d5531, and what is known.** The published branch's CI, Extra and Slow checks passed. The same commit
on the work branch, and Android on both:
- `rotation` "match-settings ... sheet-settings is gone" (CI 159698845162): the PAUSE menu was still on screen after Settings
  was tapped. **Unexplained, and a lost tap would break the owner's rule.** Here: Settings opened 25 of 25 times on this build
  and the one before on a busy machine, and 360 of 360 taps counted at ten moments of the menu's opening, mouse and finger,
  up to CPU x6. The suite writes down the open window and every tap now.
- `eight-details` "0 running" (CI 159698844917): looked for a slide 60 ms after the tap; the switch was on. It listens for the
  slide starting now.
- Android "Settings opens, and Android Back closes it" (159698631496): unexplained; it says now which half failed. The other
  Android run (159704432184) passed every check, then on its second round Android's own share window stopped answering and
  was killed, and the app's page with it.
- `accounts-google` on the iPhone engine, "no answer at all" (159698702039): came back from Google without the note that a
  sign-in was under way. Took 8 s where its neighbours take 4. A LEAD, not proven: `leaving.ts` opens Google once more
  after 5 s, and two arrivals would use the note up twice. 3 of 3 runs pass here.
- "Deploy the server" is red since 67eca76d: the packed server file still holds a leftover of PACT. Nothing was deployed.
None of these pages runs the offline copy (it needs https, and is never used in the app).

**An unseen board, found by the Android check.** The same check was run again and again, the build before the airplane work
(67eca76d) turn about with the builds after it: 7 of 8 runs passed before, 4 of 11 after. The work done is level, counted here step by
step at CPU x4 (menu at rest 7,517 to 7,694 ms of task time in 8 s before, 7,519 to 7,582 after; lesson 6,892 to 7,956 against 6,875 to
7,956; three runs each), and most of the red runs were on the slower machines (Android started in 32.5 to 41.6 s; the green ones 29.2 to
35.8, where noted). So the difference is put down to the machines, which 19 runs suggest and do not prove. What failed:
- **Five times (four after, one before) Android's own share window stopped answering** ("ANR in com.android.intentresolver"), Android shut
  it, and our page went with it. `emulator-run.sh` names that now and tries the app once more; frozen twice is red, and so
  is any freeze of ours.
- **Twice (both after) the board was not there: a real fault of the game.** It measured 0.957 of its size: the first frame of its rise
  (`v075-board-rise`, scale .955, opacity 0), held for seven seconds and more after the lesson opened. The menus' limit
  (`neverStranded`) did not reach it, being written in CSS. `seenAfter` gives it the same one, about a second. `doorways` holds the
  rise at time 0 on purpose: unseen for good on the build before, seen on this one, both engines, phone and computer. If a phone draws
  no frame at all, nothing can show the board sooner; the limit is for a rise the browser took and never started.
- Once (after) the Settings check, with no detail; not seen again in 18 runs.
Measured again with the limit in (`performance-lifecycle`, /test/, 390, CPU x4): the settled Planet, 3,000 tiles and the resting board
still ask for no frame and draw nothing.

**On `/test/` with the limit in (ac8876df).** CI, Extra and Slow checks passed on the published branch, CI on the work branch, and Android on
the published branch. Android on the work branch (159786743813) went through both rounds, board and share window in order, and was red
over half a pixel: positions were rounded before they were compared (248 and 249). They are compared to a pixel now.
**The Google lead above does not hold**: opening Google again cancels the first trip, so it cannot arrive twice that way. What could use the
note up twice is the start-up rescue in `index.html` reloading a page that is just coming back from Google. Not seen, not changed.

**Face Down against the computer (2026-12-27, `/test/` only; `docs/game/FACE-DOWN.md`).** Against the build before (ac8876df), turn about,
two runs each of `performance-lifecycle` (/test/, 390, CPU x4): the menu's turning globe 60 frames in 4 s in both; the settled Planet,
3,000 tiles, the sleeping menu, the hidden page and the resting board ask for no frame in either. The first download grows by 5.5 kB
packed (592.5 to 598.0 kB: the rules and the key); the fights, the rules window and the back of the stone (11 kB) come with the first
Face Down match. One fight at CPU x4: median frame 17 ms, 95th 50 ms, longest 105 ms; nothing asks for a frame afterwards, in either
engine. The opponent answers in 110 ms at the median and 456 ms at most (in Node), in the bot's own worker.
CI on 6d0ba958 (published branch) was red twice, green on the work branch with the same code:
- `face-down-ios`, "bloom: the display says 6<8" (160886112740): **a real fault of the game.** Every message holds the display for a
  second; the second fight's line waited behind the first, and the Bloom's own "+2" emptied the queue. A quick machine got the line on
  with about a tenth of a second to spare, a slow phone never would. A fight's line now keeps its place (`DisplayEvent.keep`), and "+2" follows it.
- `rotation-ios`, "390x844 card: reached" (160886112817): WebKit's own page process died with a card window open. The second such loss
  (the first: `rotation-tablet-ios`, 159593338933); 1 of 1 passes here, 1 of 2 on GitHub. Still open, cause not known.
a66dedfa: published; CI green on the published branch. On the work branch `wander` seed 3 was red (160897696879): the walk had pressed
FACE DOWN and read a hidden number (0, by design) as a broken tile. It judges such a tile with a number now, and only a face-down tile
of theirs; `FACE=1` opens every /test/ walk in a Face Down match. Seeds 1-6 pass here, and six walks inside Face Down.

## 2026-12-27: one beat for the decoration (battery and heat, measured)

Owner: "lightweight pass, battery performance, so it doesn't drain battery, make it hot". Sleeping and hidden screens
already cost nothing, so this is about the AWAKE screen while a player thinks. All browser processes together, processor
seconds per minute, 390x844, the same Grow step, builds turn about:

| Waiting Grow step | before | after |
| --- | --- | --- |
| Chromium, 2x | 42-47 | 17-22 |
| WebKit, 1x (at 2x this machine cannot keep up, so nothing can be read) | 133-135, 30 frames/s | 90-91, 46-52 frames/s |
| Menu, Chromium 2x | 81-86 | 69-71 |

**Cause.** The price is per FRAME, not per moving thing. The star slide alone (5 px a second) cost 35 of the 45: one thing
gliding asks for the whole screen 60 times a second. Switching off any group of loops while another still glided saved
nothing.

**Fix.** `web/src/ui/decor-beat.ts`: every endless decorative loop and the star slide move in steps on one common grid,
20 a second for what moves, 10 for slow drifts. Lengths, curves and staggers stay (a card's breath: 1 to 1.055 before and
after). Nothing ticks: one pass 400 ms after loops begin or wake. Loops that carry information (the display's scroll, the
Blitz clock, waiting dots) are not touched. Idle sleep still rests everything at 20 s (0 running) and wakes it on the grid.

**Tried, not kept.** The menu globe's drift at 15 frames a second instead of 20: no gain on this machine, and a test guards
its smoothness. Stepping only the board's loops in WebKit: worse (154), the hand still asked for every frame. An earlier
rest than 20 s: it is tied to the hints at 6, 12 and 20 s.

**Not measured:** a real phone's battery or temperature.

**Protected measurements, the build before against this one:** `performance-lifecycle` at 390 (`/test/`): settled Planet and
resting board 0 frames in every window, both builds. `motion-cost` (`/test/`, turn about, two runs each, CPU x4), its five
moves in order: p95 50/33/33/17/33 -> 33/33/33/17/33 ms; main-thread work 1383-1644 / 1529-1605 / 1734-1897 / 810-817 /
3959-3979 -> 1366-1420 / 1413-1542 / 1760-1874 / 755-819 / 3565-4018 ms: level.

**The gate (`tap-budget`).** Its sample of the breathing hand was thirty frames, which no longer hold the 20 passes its median
needs: it now looks for two seconds, and also fails above 30 style passes a second. Before the beat: 57. With it: 21. The first
version of the pass read and wrote loop by loop, about 20 forced style passes in a row each time loops began; it now reads all,
then writes all (`decor-beat.test.ts`).

### Two reds that were looked into on 2026-12-27

- `face-down-ios`, "the display says 7<9": a real fault, not a slow machine. A growth's "+2" outranked a fight's line, so a
  fight that came while the sum was on the sign was thrown away: in a Bloom that begins on free ground its first fight, and on a slow phone a later one.
  The fight's line now ranks with the sum and waits its turn; the suite asks for every fight, not only the last.
  Beside it: the first fight of a match waits 3 s (was 1.5) for its code, which is fetched at the press; without it the display
  still says the result.
- `accounts-google` on the iPhone engine, 2 of GitHub's 4 runs that day: "callback retry" once, "expired" with no hand-over
  call once. Not reproduced and the cause is not known: 4 of 4 here, and with the machine kept busy 4 of 4 on the new build
  and 3 of 4 on the one before (the fourth was stopped by the time limit, nothing failed). The sign-in code had not changed.
  Both checks now print every page the browser asked for.
- `face-down-ios`, "end runs to its end": the page was closed in the middle of the match in 3 of 4 GitHub runs of fa58ac6e, then
  in 0 of 2 runs of a61c10e3 (the same game code). `descent`, the first lesson's light not on 3 s after landing: 2 of 4, then 0 of
  2. **Neither cause is known.** On GitHub's own build here: face-down-ios 8 of 8, descent 8 of 8, half of them with the machine
  overloaded; the "end" part alone 7 of 7 on the build before and 7 of 7 on this one. The machines that failed were not slower.
  Nothing was loosened and nothing is retried: both checks now write down what the page was doing when they fail.

### Ranked, 2026-12-27 (docs/game/RANKED.md)

**What ticks.** Only an open Ranked window that is looking: one request every 3 seconds, no socket. Closing the window, Stop,
hiding the page or finding a game ends it (`ranked-search.test.ts`; `web/e2e/ranked.ts` counts the requests: 2 in 7 s
while looking, 0 after). Find Opponent, its table, its lock and its sockets are unchanged.

**Measured, the build before against this one** (`performance-lifecycle`, 390 at `/test/`, CPU x4, one run each): 0 frames in every
window of the settled Planet, the resting board, the sleeping menu and the hidden page, both builds. Menu drift 60 -> 60-61
frames in 4 s. Main-thread work at rest, ms/s: Planet 6.0/4.4/7.0 -> 6.5/4.2/7.7; board 8.3/2.3/6.8 -> 35.6/2.1/7.1 (the first
idle-board window varies like this by itself, see the entry on it); ten Planet cycles 16.5 -> 16.3 s.

**Online soak.** A short run (3 matches, 4 turns): 34 checks pass on both builds, and on both the page-element slope fails (305
-> 277 a match): three matches only show the first building of things. GitHub's run is 15 matches.

**By-hand suites that stop, before and after alike:** `online-find-opponent-states` (43 pass, then line 212) and
`online-finish-parity` (15 pass, then the desktop finish). They expect older screens and are in no automatic list.

### The iPhone engine's lost page, again (2c6bde3d, 2026-12-28): open, and a release must answer it

The published branch was green in every workflow. The same commit on the work branch lost two suites on the Linux iPhone engine:

- `offline-finish-ios` (161393071961): the page's process died in the won match on `/test/`, **twice running**, so the one allowed
  repeat did not hide it. Both times about 49 s after the match before it; the passing run (161393112773) has its result card
  at 20 s. So the page probably hung before it died.
- `short-course-ios` (161393068817): game 2 was over, but its result card was not seen within 20 s, and the 20 s wait itself took
  33. The passing run (161393108202) took 8 s for the card of game 1. No death was logged; whether it is the same fault is not known.

Here, the same page code, three whole `offline-finish-ios` runs side by side: 60 of 60 checks, no death. The known facts stay: seen at
wins on `/test/` (2 of 78), never at the root address (0 of 90) or on the live build (0 of 90), so a test-only look is the likely trigger.
**None of those looks goes live, and into the iPhone app, before wins on a real iPhone have been watched**: there it would
show as the game reloading by itself around a win. Nothing was loosened or re-run.

**Hunted again on 2026-12-28** (`ONLY=win`, `/test/`, four lanes; two wins a run). 2c6bde3d's page: 1 death in 28 runs. With
`WEBKIT_SKIA_GPU_PAINTING_THREADS=0`: that page 0 of 8 runs, without the winning scene 0 of 7, without depth 0 of 7, without moments 1 of 7.
So **moments is cleared** (it died without them); depth and the winning scene are neither named nor cleared, and the setting does not raise the rate.
Both deaths are `trap invalid opcode` in WPEWebProcess, at 56c8169 and 56c79c9 of libWPEWebKit 1.7.0 (webkit-2215). The first is an `ud2` in a
routine that takes an entry out of an array and compares bytes with a budget: it reads like Skia's GPU resource cache, as the 2026-12-22
entry says (the library has no names to prove it). Safari on iPhone does not draw with Skia. The owner's iPhone on `/test/`, asked about
reloads on 2026-12-28: "it's loading all good". Release gate: many wins on Apple's own WebKit on a Mac runner, which has no Skia either.

### The release of 2026-12-29 at the live address: the lost page answered, and the protected numbers

**Apple's own engine** (`.github/workflows/apple-engine.yml`, GitHub's Mac, 390 at 3x, `web/e2e/long-sitting.ts`: game after game on one page, never
reloading). No page was lost: a new player's 12 games, 5 games and 10 games on this code, 12 on the live one. MB held after each card:

| Sitting | This code | Live (5cb6ac97) |
| --- | --- | --- |
| A new player | 397 406 513 554 595 701 800 908 904 973 998 1030; again 411 449 448 557 636 720 836 917 914 990 | 426 462 484 507 531 546 562 581 610 658 695 753 |
| Level 11 on, the same games on both | 417 504 572 649 722 788 872 940 1005 | 397 485 529 612 682 745 777 791 828 |
| The same on Linux's WebKit | 1647 1881 | 1717 1880 |

So over the first six equal games **the look costs 4-8% more memory** (788 against 745 MB), and over nine 21% (1005 against 828): the live game flattens
after the sixth and this one keeps about 70 MB a game. The first row compares whole matches (games 4 on) with the live game's short lessons. The page itself does
not grow (elements, listeners, heap and canvases are level after each game: about 4,000 elements here, 3,400 live; 161 MB of screen layers against 216), so
the engine holds it, on a Mac with memory to spare. **Open: what it holds.** No page was lost in any sitting.

**Half of it named and released (2026-12-30).** Two holders were ours to fix:
- *Every browser:* a new card's tap listener was made inside the hand's redraw, so it kept that redraw's list of the cards it replaced, whose listeners
  kept theirs: nine thrown cards a game, for good. Cards are made outside the redraw now (`newCard`, `app/hand.ts`).
- *Apple's engine:* it keeps every script animation ever played while it belongs to the page's timeline, about 12 KB each (an empty page, 2,400
  animations: 118 to 227 MB; with the timeline taken away: level at 100). A game plays 1,640. Finished ones leave the timeline a little later
  (`letGoWhenDone`, `ui/loop-handback.ts`; the newest 32 to 64 stay readable). Use it for any `element.animate` that repeats. CSS animations and
  transitions do not have the fault.
- Objects still alive after a forced clean-up fell from about 1,800 a game to 350. On GitHub's Mac, nine games: **877 MB** with the fix, 938 before
  it, 912 for the live game in the same run (menu 356 / 356 / 336).
- What is left, about 50 MB a game in WebKit's own heap, the live game has too. Ruled out by switching each off for five games (Linux): the bot's
  worker, blur/filters/masks and all CSS motion, canvas drawing, Reduce motion, screen density. **Still open.**

**Three reds on b6b0ccc8 (2026-12-30), each in one of that commit's two CI runs and green in the other.**
- `wander`, walk 3: the opening ritual lay over a Face Down match for 30 s. The ritual waited for `Animation.finished` with no limit, and a
  browser can leave that open for good (`interface-motion.ts` bounds its windows for that reason). Every movement now has a deadline, its own
  length and 400 ms (`player/ritual-wait.ts`). Proved with a page whose animations never report: stuck before, 7 to 8 s after; the normal
  ritual keeps its 4.6 to 5.3 s. **What left the promise open that once is not known**; it did not come back in 30 more walks and 50 rituals.
- `rotation`, ritual turned at 2.8 s: the dock 3 px to the left of where it should be. Not seen again in 14 runs. **Open.**
- `win-scene-ios`: the page was closed under the eleventh board of the suite: Linux's WebKit losing a page, below. Two local runs passed.
The commit had also let go of the ritual's animations. A build that exaggerated it passed all of the above, so it was not the cause, but it had
no measured gain either and is out again.

**The moves and the rest, 2026-12-30** (against d9d72fbb, turn about, `/`; longest task in ms, two runs each): Blast 154/266 against 137/212, Bomb
115/143 against 103/170, Huge Cut 119/120 against 135/117, Bloom 93/100 against 104/157, finish 192/249 against 214/183: level. At rest: 0 frames and
0 uploads on the Planet (also with 3,000 tiles), the board, the sleeping menu and the hidden page.

**Linux's WebKit does lose a page** near 1.5 GB (once at the card of game 6, once at game 7; game 2 alone, 13 runs, never). It is the same trap in the
library as before, in a drawing library Apple does not use. Kept as a known fault of that test browser; the gate for a release is the Mac.

**The protected numbers** (`performance-lifecycle`, 390 at `/`, CPU x4): 0 frames and 0 uploads in every window of the settled Planet (also with 3,000 tiles),
the resting board, the sleeping menu and the hidden page. Main-thread work at rest, ms/s: Planet 2.3/1.4/3.0, board 13.7/1.0/2.7 (the first window is the
known high one). Menu drift 60-62 frames in 4 s.

**The moves** (`motion-cost`, this code at `/` against 2c6bde3d at `/test/`, turn about, two runs each; longest task in ms): Blast 129/127 against 119/123,
Bomb 99/96 against 101/100, Huge Cut 120/123 against 119/114, Bloom 94/92 against 92/104, finish 178/182 against 178/177. (A first single run read 245 for the
Blast; it did not come back in four.)

**Reds on the way to this release, each with its cause** (all in the suites; the page was right): `course-robust`: its robot made a sentence's move after
0.6 s, which skips the sentence, so two were never "read"; it reads first now, and lets a hand that cannot grow step on to the Throw before the refresh.
`desktop-input`: on a slow machine the tooltip check began before the opening ritual had gone, so its "quiet" point lay over the menu key; it waits for the turn
lamp, and prints what the pointer met. `descent`: the first light's 3 s ran from the landing, not from when it was lit.

**One red on ecf61049 (2026-12-30), in the third of that commit's three CI runs:** `tap-budget`, "open the menu: 87 page changes, budget 85". The menu makes
76 page changes on every run; the rest were the turn sign's last fading frames (it leaves about 1.4 s after the turn opens, the suite tapped at 1.2 s: 76 with
no frame of it, 82 with one, 130 when tapped at 0.9 s). The suite now waits until the sign has gone: 76 in four runs of four. Budget unchanged. The rotation
suite's 3 px (above) was looked for in twelve more runs, six at a time on four CPUs, and not seen.

### The five-hour pass, 2026-12-30: harder tests, and the second refresh

**The second refresh: a frozen page on the iPhone's engine (fixed; the live game of that day, 5cb6ac97, has it too).** `main.ts` waits for its
parts in the middle of its start (`await` outside any function). When the page was refreshed or left in that moment, WebKit asked the stopped
file to go on, got nothing back and asked again, for ever, on the main thread: the NEXT page never opened. Refreshed twice in a row, iPhone engine:

| build | frozen |
| --- | --- |
| live, 5cb6ac97 | 2 of 151 |
| this line before the fix | about one in five |
| the same code with its start-up parts in one file (an experiment; it widens the moment) | 8 of 8 |
| that same experiment with the fix | 0 of 144 |
| this line with the fix | 0 of 160 |

The build now moves everything below the imports of such a file into one async function (`web/build/no-paused-module.ts`; +15 bytes). Guards:
`check-channel-assets.mjs` fails any file that waits outside a function, and `back-gesture` (both engines) refreshes twice in a row 24 times.
Cold start is level (390 px, processor slowed four times, ten runs each, turn about): ready at 1,188 ms (1,082 to 1,305) with the fix, 1,221 ms
(1,122 to 1,404) before.
How it was found, for the next one: a copy of the build in which every function and loop reports in, over a synchronous request (a frozen page
can still send one). Its last word named the start-up routine.

**A fault that is WebKit's alone (open, nothing to fix here).** On a page with one button and no game: `history.pushState`, a reload, then any
other page, and Playwright's WebKit 2215 loses the page (4 of 4; its own check on an empty `optional<unsigned long>`). Every window that Back can
close adds such a step. The browser loads the next page again by itself. `practice-streaks` no longer reloads before it loads.

**Reds of the pass that were the suites', not the game's:** `back-gesture` looked 0.4 s after Back, too soon on a busy machine (it waits for the
screen now); `face-down` tapped a Practice key with a match unfinished and did not expect the question;
`online-bloom-multiround` (by hand) named a request `[object Object]`, which the server has refused since its fair-play pass.

On GitHub (2976e318), three more, each forced on purpose here until it failed with the same words, then fixed in the suite: `futa04-turn-rim` read the
turn light before the opening ceremony had begun; `face-down` played a fight before its drawing had arrived (the game then shows the outcome
only, by design, after 3 s); `living-territory` showed the menu again while the menu's last pass still waited for the Seeds wallet, and one pass
runs at a time.
`online-find-opponent-states` (2ec1b5b7) looked at the server in the instant Back was pressed; Back cancels behind the hub, so it waits now.

**The lost page once more (806edd83, 163636518840).** `short-course-ios` lost the page at the end of game 2, and again on its one repeat. The same commit
passed on the release branch, and the same page code twice before that. Not the processor: here it passes with the drawing library held to AVX, to AVX2, and
free. **Apple's own engine on this commit (52862653066): no page lost** in 10 games of a new player, the three lesson games by taps, and 9 games from level 11
(13 wins in all). Nine equal games held 765 MB, the live build 856 in the same run. So it stays Linux's drawing library, as above.

**Is the referee itself awake?** Eight faults were planted in the rules. Six were caught at once. The seventh cannot happen (no move ever costs its own
player a tile: 290,604 moves). The eighth, rock beside a home in a Surround, exists on one board only, level 89; the engine's own tests catch it (5 of them)
and the referee now plays that level too.

**Simulated, on this machine:** the rules against a second, separately written referee, 15,581 games, no difference; Face Down 2,114 games, no fault; page
against server 65 whole games and 729 slices, no difference, 65 of 65 altered wins refused; two players on a bad line 600 matches; the levels, bot against bot, 662 games on 97 levels, no fault; local server and
database: 25 matches at once with p95 of 97 to 122 ms and no error, and a soak of 120 of 120 (`server/scripts/load-test.ts`, `online-soak.ts`
with a `DATABASE_URL` on this machine). A sale racing an edit or a deletion could be undone by the database as a deadlock; it is
tried again now (`server/src/storage/deadlock.ts`).

## The new start, small surprises and the planet after a win (2026-12-31, /test only)

390 x 844, processor slowed twice, two runs each, one build after the other on a quiet machine. "Before" is the live build at `/test/`.

| | before | this work |
| --- | --- | --- |
| board at rest, ms of work a second | 46.7, 44.9 | 45.0, 45.4 |
| a won match to 1.3 s after the card, ms of work | 1,662, 1,694 | 2,412, 2,554 |
| its longest frames, ms | 83/83/67, 83/83/50 | 100/100/83, 117/83/83 |
| frames drawn in that time | 351, 373 | 344, 369 |
| under the card, at rest, ms a second | 0.3, 0.2 | 0.3, 0.2 |

The extra work is the planet being painted for about 1.3 s; the card comes at the same moment (1.76 s), and then nothing draws.
The live address (`/`) paints no planet: 1,723 and 1,808 ms against 1,627 and 1,632, longest frames alike.
Tap budget passes unchanged. Lifecycle passes: no frame on an idle board, a sleeping menu or a hidden page.
Six finished games kept 15.1, 16.1, 16.2, 16.4, 16.8, 17.0 MB, the slope recorded before (under 0.2 MB a game). The surprises load after a match has begun, the first time one is due: 0.35 kB of styles and
about 1.4 kB of script, zipped; each is a few of the browser's own animations of opacity and place and removes itself.

**Two reds on GitHub (60c01127), neither the game's.** `wander` opened the game half a second after its own Back, while the browser was still leaving
(leaving takes 0.6 s in the middle and 2 s at most on a machine slowed four times; the live code reads the same); it now follows where Back led.
`short-course-ios` lost the page at a win twice, at `/`, where nothing of this work is painted, and passed on the same commit's other run: Linux's
drawing library, as above.

## Lights, words and the hand in the first games (2026-12-31, /test only)

390 x 844, processor slowed twice, nobody touching, one build after the other on a quiet machine; milliseconds of work a second in two-second windows.

| | 60c01127 (black and white) | this work |
| --- | --- | --- |
| level 1, the light and the hand showing | 230 to 359 | 233 to 307 |
| level 4, the hint showing | 254 to 297 | 251 to 373 |
| about 20 s without a touch, both levels | - | 0 to 4, then nothing |

The old lesson arrow went on moving while hidden by the new hand, and kept the page drawing (level 4 read 289 to 419 with it): it is still now.
Lifecycle at `/test/`: no frame and no picture upload on the idle board, the sleeping menu, the settled Planet or a hidden page at 390; the board at 1440 likewise.

**A wrong pile, found on the way, in every build since the piles began to swell (the live one too).** When your Draw step starts, the two piles slide
about 50 px left in 300 ms. A tap aimed at the Draw pile in that moment landed on the Throw pile, and drew from it. `web/src/app/pile-aim.ts` gives a tap in the
first 400 ms to the pile that stood under the finger when the step began: two boxes read once, no timers at rest. `desktop-input` presses it at 1440 x 900 and 844 x 390.

**Two reds on GitHub (722978a1).** One was the game's: in the first three games, a menu opened over the board while a line of words was up left the words
nowhere to stand, and the page threw an error (`wander` found it at 320 x 568). The line now keeps its place until the board is back
(`first-games.test.ts`). The other was the check's: `ritual-centering` looked for the opening ring's spin frame by frame, and on GitHub at 1024 x 768 one
frame was longer than the whole 440 ms spin; it now reads the spin the page asks for.

## The dot display's faces and shorter lines (2026-12-31, /test only)

390 x 844 at 3x, processor slowed twice, 45 s of a practice game played by the test hook, one build after the other, two runs each. The games are not
move for move the same, so the work is read against the turns played.

| | 722978a1 | this work |
| --- | --- | --- |
| page work, ms a second (turns reached) | 422 (11), 333 (7) | 468 (12), 288 (6) |
| ms a second for each turn | 38, 48 | 39, 48 |
| canvas resizes in the glass | 96, 69 | 93, 81 |

At rest (`performance-lifecycle`, 390 x 844 at 3x, processor slowed four times): no frame on an idle board, the settled Planet, a sleeping menu or a hidden page,
before and after. A face is at most eight pictures, played once; the sprite cache holds them like any word.

### Two reds on GitHub (0999fd4f, 2026-12-31)

- `desktop-input` at 844 x 390, "a press on the Draw pile as the piles slide aside draws from it" gave the Throw pile's card. **The game was wrong**, on
  slow phones only: the finger landed 0.24 s after the piles moved, but `app/pile-aim.ts` read the clock when the busy page got round to the tap (0.47 s, past
  its 0.4 s). Reproduced with the processor slowed six times (2 of 3 runs). It goes by the tap's own time now (`sinceMoved`): 3 of 3 right, handled as late as
  0.48 s. It failed once more (13529b95), a second way in: on a starved browser the finger comes down while the Draw pile is still there and the piles
  slide away before it lifts, so the lift counted for the Throw pile. Reproduced on one core shared with two busy programs (1 of 4 runs). The pile is
  settled as the finger comes down, for the whole tap, and the 0.4 s run from the first picture of the move (one frame asked for, once a turn): 12 of 12
  right on the same starved core. `web/tests/pile-aim.test.ts` plays both orders.
- `desktop-input-ios`, "no page error": the menu's read of its own `index.html`, cut off as the suite leaves the page (the cause recorded for
  `back-gesture-ios` on 20 Dec). The suite names that one line too, on the iPhone engine and only while it leaves on purpose.

### Three more on GitHub (170a7397, 2026-12-31), none of them the page

- `first-games-ios` and `short-course-ios`, each red in one of the version's two runs and green in the other: a match had just been won and its card never
  came. short-course says "Target crashed"; first-games only timed out. Here, the same build, two lanes side by side: three deaths over four runs, all
  `trap invalid opcode` at 56c8169 of libWPEWebKit 1.7.0, the address recorded above for Linux's drawing library, which an iPhone does not have. first-games
  asks the page before it gives up now, so a page that froze and then died is named, and played again once like the others. Apple's own engine stays the
  judge and runs before any release.
- `accounts-google` on the iPhone engine, two of the version's three runs: **a fault of the game, and the lead of 24 Dec proven**. The engine loses
  the first trip to Google; the game opens Google again after 5 s, as built; but the one-time note "a sign-in is under way" was written once, before the
  first trip, and was used up with it, so the player came back from Google to "This sign-in started in another browser or expired". On demand (first
  trip lost, its note lost): the old code fails with those words, the new one signs in, on both engines (section 5d of the suite). Each trip writes
  its own note now (`accounts/mount.ts`). Who used the first note up inside the engine is not known.

### Two more on GitHub (7d49c704, 2026-12-31) and one fault of the game

- `face-down-ios` and `back-gesture-ios`: Linux's build of the iPhone engine died again. face-down's own system log names it (`trap invalid opcode` at
  56c79c9 of libWPEWebKit 1.7.0, a few hundred bytes from the address above) and says "the engine's page process died"; back-gesture was told "WebKit
  encountered an internal error" while it reloads pages on purpose. `helpers/iphone-engine.ts` knows both sentences now, and only those: a page that is
  merely "closed", or silent, still fails at once. `first-games-ios` was silent for 5 s at its win: `lastWord` now reads the system's own word on the
  engine's page process (being written to a crash file, or not) and waits up to 45 s for the crash to be reported.
- `practice-streaks-ios`, "a double click still leaves the question open": **the game was wrong.** The second half of a double click on a Practice key
  could answer "New Hard game" and end an unfinished one, when a slow machine brought it later than 0.45 s. The browser says itself which click is a
  second half (`detail`); the question asks it now. The old code fails the new step on both engines, the new one passes.

### The band without percussion (2026-12-31, /test only)

| | Before | After |
| --- | --- | --- |
| Writing one section (in its own worker) | 0.73 to 1.44 s | 0.7 to 1.2 s, plus 0.05 to 0.1 s for the answers |
| Audio parts held (`audio-resource-soak` at /test/, 0 / 40 to 200 / 240 cues) | 11 / 21 / 20 | 13 / 23 / 21, flat |
| Timers, frames | none | none |

The two more are one volume for each section held, so that a section can leave early. Arriving in a match or on the Planet writes one more section, at
most once in 20 s, never on the page's own thread.

### Four on GitHub (64420c6f, 2026-12-31), one fault of the game

- `online-presence-journey`: the desktop match window shut by itself. **The game was wrong**: every fresh answer from the server makes a new session object,
  and the window took it for a new match. It goes by the online match itself now (`app/lessons.ts`).
- `first-games-ios`, "words touch something": a slow machine was still flying the board into place 2.4 s after a line came, when the line had taken its
  last look. It looks on every half second for as long as a look still moves it, then rests; the check waits until both stand still.
- `futa04-critical` and `futa04-lesson-9-free`: the check read the coached card, first in the hand since it is sorted by number. `desktop-input` measured
  the match window while it was still opening.

### Ten boards (2026-12-31, /test only)

The board's picture is 31 to 65 kB (250 to 445 before), 49 to 96 kB on a dense computer screen. One is fetched for the menu and one for the match, decoded
before the deal. Drawing is unchanged: one baked picture, no filter.

### The room: one lamp and dust (2026-12-31, /test only)

One more still full-screen layer (`#futasaku-dust`), one 1.9 s movement of it when something heavy lands, warmer frames (+1.8 kB in all).
Two builds turn about, 390x844@3, processor slowed four times, main thread in ms per second:

| `performance-lifecycle` | Before | After |
| --- | --- | --- |
| Menu, globe turning (4 windows) | 923 to 935 | 925 to 975 |
| Planet at rest | 3.5 to 8.2 | 3.3 to 9.5 |
| Menu asleep | 3.0 | 2.9 |
| Board at rest, four windows in a row | 43.6 / 8.6 / 3.0 / 21.8 | 38.3 / 6.0 / 2.5 / 18.4 |

A single window on the resting board read 9 before and 35 after, twice each. Followed for 65 s it is the known bump of about 30 ms/s, 20 to 30 s
after the last touch, when the board's animations hand over to sleep: it is there in both builds, and with the dust switched off. It falls inside or outside
one 4 s window by chance of timing, so **read four windows, never one**. After it both rest at 0.1 to 0.5.

`motion-cost`, two runs each, main thread in ms for the whole moment: Blast 1124 to 1180 before, 1200 to 1253 after; Bomb 1205 to 1235, 1171 to 1547; Huge Cut
1476 to 1501, 1368 to 1532; Bloom 621 to 631, 625 to 698; finish 3811 to 3836, 3681 to 3950. Blast reads about 6% higher in both runs; the other ranges overlap.

### The bulb, two keys, games from an empty board, the Blast that waits, the tile that lands (2026-12-31, /test only)

e32a6dba against 648afa2e, turn about, 390x844@3, processor slowed four times, two runs of four windows each; main thread in ms per window of four seconds
(this line said "per second" until 2027-01-01; the numbers were always per window):

| `performance-lifecycle` | Before | After |
| --- | --- | --- |
| Menu, globe turning (8 windows) | 912 to 954 | 912 to 936 |
| Planet at rest | 2 to 9 | 3 to 9 (one of 30, garbage collection: script 0.6) |
| Planet, 3,000 tiles of mine, at rest | 3 to 52 | 4 to 52 |
| Menu asleep / page hidden | 2 / 2 to 3 | 2 / 2 |
| Board at rest, four windows in a row | 38 7 3 18 and 10 3 8 19 | 9 7 3 18 and 44 2 9 16 |

Zero frames and zero uploads at rest, as before. The one high window on the board is the known bump (above).

`motion-cost`, two runs of two, main thread in ms for the whole moment: Bomb 1265 to 1470 before, 1311 to 1390 after; Huge Cut 1543 to 1675, 1502 to
1682; Bloom 587 to 748, 659 to 780; finish 3806 to 3989, 3839 to 4077. **Blast 1127 to 1341, 1478 to 1504 on purpose**: the owner asked for a wait and a drop, so
it lasts 2.85 s and not 2.2 s, and costs less per second than before (its first run read 2665 while a type check ran beside it).

### Three on GitHub (9770be8d, 2027-01-01), none of them the page

- `menu-family`, all four runs: SIGN IN now stays on the menu with no server to ask, and shares its row with SETTINGS. The suite measured every key as if it
  had a row of its own; it measures by the row now.
- `win-scene-ios`, one of two runs: a match was won and its card never came. 112 wins here on a loaded machine, two at a time, all brought it, and Apple's own
  engine passed its long sitting on the same commit. It is the silence `first-games-ios` had (above), so the suite asks the page for its last word now: a dead
  engine is named and played again once; a page that answers fails at once and says where the game stood.
- `bulb-ios`, one of two runs: "covers nothing", read while a slow machine was still sliding the board into its place, as in `first-games-ios` (64420c6f). It reads
  once the board and the line both stand still.
- `first-games-ios`, here: two deaths over four plays (about one win in twelve), at 56c8169 and 56c79c9 of libWPEWebKit 1.7.0, the two addresses above, with
  no page error. The suite plays six wins, and one death played all six again, so it could go red by chance alone. Only the game that died is played
  again now, once, and the suite as a whole no longer is (`gameAgain`). A failed check, a silent page or a second death still fails at once.

### The death of a page at a win, found (3b7066bf, 2027-01-01)

`win-scene-ios`, `first-games-ios` and `short-course-ios` went red on one commit, each while a win was drawn and with no page error, two of them again on
their second try. The code of a win had not changed since the commit before, which was green. Won again and again here, on `/test/`:

| Wins, Linux build of the iPhone engine | Deaths |
| --- | --- |
| four lanes at once, every shape | 0 in 811 |
| two lanes, phone on its side, as it comes | 6 in 203 |
| two lanes at the same time, every 2D canvas in plain memory | 0 in 203 |

So it dies when the machine is **less** busy and frames come fast, which is GitHub's case with one suite to a machine, and why earlier loaded loops here
found next to nothing. The crash files (`trap invalid opcode`, 56c8169 and 56c79c9) show the main thread letting go of a picture while drawing, and the
library's store of pictures on the graphics card finding that picture where its own list says it cannot be. That build keeps every 2D canvas as such a picture,
on an emulated card; the win draws into several large ones per frame. Most likely two of its threads touch the store at once; that part is read from
the shape of the crash, not seen. The engine's own switch for drawing on the processor (`WEBKIT_SKIA_ENABLE_CPU_RENDERING`) was tried first and does **not** help: it
moves the page's drawing and leaves the canvases where they are (2 deaths in 65).

An iPhone has neither the library nor the emulated card, and Apple's own engine plays the same wins in `apple-engine.yml`. So the page is unchanged, and
the suites that play to a win open the engine through `launchIphoneEngine` (`web/e2e/helpers/iphone-engine.ts`), which on Linux asks for canvases in plain
memory in the web's own words (`willReadFrequently`). The try-again rule stays, for one win at a time in `win-scene` as in `first-games`, and it knows the death's
third name now: a page "closed" under a suite while its browser runs on. Every suite on that engine ends with the system's own line about a process that died.

Two more on that commit, neither the page: `accounts-google` gave the whole trip to Google and the page's start 3 seconds on a slow machine (15 now; the token is
held until the label has been seen, so nothing is missed), and `desktop-input` read a key's 90 ms warm-up by the clock while the page had hardly drawn a
frame (it counts frames now, sixty at most, and says how many it took).

On the same version one sound reading failed on one of GitHub's two runs (`offline-finish-ios`, "and coming back brings it
back": on, 0.0008 against a bar of 0.002). It listened once, 2.5 s after the return, and the music without drums has rests.
It now listens until it hears the music, for at most 8 s; the bar is the same. `wander` also reloaded twice in a row, so the
second reload cut off the first page's parts ("Importing a module script failed"): it reloads once.

### The last round of fixes measured (c2099419 against 9770be8d, 2027-01-01, `/test/`)

`performance-lifecycle`, 390x844@3, processor slowed four times, turn about, two runs each; main thread in ms per **second**:

| | 9770be8d | c2099419 |
| --- | --- | --- |
| Menu, globe turning (8 windows) | 225 to 238 | 228 to 238 |
| Planet at rest (8) | 1 to 8 | 1 to 2 |
| Planet, 3,000 tiles of mine, at rest (8) | 1 to 12 | 1 to 15 |
| Planet dragged / with 3,000 tiles | 97, 99 / 183, 187 | 92, 99 / 181, 185 |
| Ten trips between menu and Planet | 41, 42 | 41, 41 |
| Menu asleep / page hidden | 1 / 12 | 1 / 7 to 13 |
| Board at rest, four windows in a row | 2 2 1 4 and 10 1 2 4 | 10 2 3 5 and 9 2 1 4 |

**Correction (same day):** the script already gives ms per second, and this table divided by the window's length a second time. Its two columns
compare fairly, but the figures are too small: by 4 for the four-second rows, by about 10 for the drag and 26 for the ten trips.

Level. Zero draws at rest on the Planet, the sleeping menu, the hidden page and the board, in both. No moment, sound loop, timer or socket changed, so
`motion-cost` and the soaks were not run again.

### Light, waits, one win card and the wide table measured (c2099419 against 340c8cd1, 2027-01-01, `/test/`)

`performance-lifecycle`, 390x844@3, processor slowed four times, turn about, two runs each; main thread in ms per **second**:

| | c2099419 | 340c8cd1 |
| --- | --- | --- |
| Menu, globe turning (8 windows) | 938 to 1004 | 941 to 1009 |
| Planet at rest (8) | 2 to 10 | 2 to 9 |
| Planet, 3,000 tiles of mine, at rest (8) | 4 to 40 | 3 to 48 |
| Planet dragged / with 3,000 tiles | 874, 888 / 701, 671 | 830, 871 / 728, 679 |
| Ten trips between menu and Planet | 995, 992 | 994, 992 |
| Menu asleep / page hidden (made up) | 3, 2 / 73, 62 | 4, 2 / 69, 54 |
| Board at rest, four windows in a row | 40 7 2 18 and 39 9 3 23 | 50 10 3 22 and 46 9 3 17 |

These are the script's own figures (the globe is drawn by the processor here, so a turning globe fills it; on a phone the graphics chip does that work).
Level. Zero draws at rest on the Planet, the sleeping menu and the board, in both.

On a wide screen (1440x900@2, one run each, the new table against the old): board at rest 11, 11 against 12, 7 with no frames in either; menu asleep 3
against 2; page hidden 35 against 35. The Planet's row at this size is still its opening seconds on this machine, as recorded before, and level.

`motion-cost`, 390x844, processor slowed four times, `/test/`, turn about, four plays each; the older build is from between 3b7066bf and 4c3ae0fd:

| | Longest frame, before | now | Longest task, before | now |
| --- | --- | --- | --- | --- |
| Blast | 100 to 133 | 100 to 150 | 85 to 131 | 89 to 164 |
| Bomb | 67 to 167 | 67 to 117 | 87 to 176 | 81 to 158 |
| Huge Cut | 117 to 233 | 117 to 150 | 103 to 188 | 95 to 122 |
| Bloom | 100 to 117 | 100 | 87 to 109 | 80 to 88 |
| Finish | 217 to 367 | 217 to 267 | 219 to 358 | 227 to 258 |

Every range overlaps. Nineteen frames in twenty stay within the same 17, 33 or 50 ms as before.

Checks whose cause was found on the way: `rotation-tablet-ios` set the desk window's size and the game, measuring its own window again on a slow machine,
put its own size back; the suite now sets it with a style the page cannot overwrite. `endgame-planet` needs a connection: in a private network the browser
says it is offline and the card shows the board, as it should.

Two more on GitHub's first run of it, neither the page. `bulb-ios` counted frames for one 1.5 s window while an answer rested and got 9: every one was asked for by
the dot display changing its message (two changes in 20 s, about twenty frames each, then still). It now takes up to four windows and needs one that is quiet; anything
that keeps asking fills them all. `offline-finish-ios` listened once after a loss and met a rest in the music (0.00048 against 0.0005); it listens until it hears
it, for at most 8 s, as its other check does. Both bars are unchanged.

GitHub's second run passed those and stopped at three others, all green the time before; each was looked into before anything was changed.

- `win-scene` waited 15 s for the board on its way home to leave the menu. The globe had taken the tile and drew so slowly that it had not finished (9 s here without a
  graphics chip). **This one is the page's too:** a globe that lost its graphics at that moment would never have said it was done, and the tile would have stayed. It now
  goes by itself 6 s after the globe took it (`RIDE.rideMs`; an ordinary ride is under 3.5 s), and lost graphics end the ride at once (`web/tests/home-fold-limit.test.ts`).
- `light-fit-ios` read the page between a change of the window's size and the page being told of it, twice running (20 and 30 px: half of the 40 by 60 it had been resized by).
  It watches the size itself now. Found beside it: on a starved machine a reading comes 80 to 200 ms after its frame, and a breathing card has gone on by up to 2.4 px. The
  light is compared with where the thing stood at that very frame as well (a first try took off a fixed drift, and met a pile sliding aside on the fourth run). Same limits as before.
- `wander` played a match to its end and pressed RESULT for the first time, and called the win card under it a second window. Only the upper one answers and Tab stays in it, before
  this work as after it. It now counts the windows that answer a press, and the match's own tiles without the replay's.

The third run passed all of those and stopped at two more. `desktop-input-ios` measured the window above the cockpit while the cockpit was still sliding down to make room for it (12 px
to go; the window itself stood where it always does): it waits for both to rest now. `music-ios` lost its page to the engine (`ThreadedCompositor: segfault` in the machine's own log): it
asks the page for its last word like the suites that play to a win, and is played once more only when the engine's process died.

The fifth run: `online-turn-gate` draws a new match until the right seat starts, and eight tries miss once in 256, in each of its scenarios: it has forty now. `first-games-ios` looked once,
0.7 s after the hand was ready, for the light on the lit card: it may take up to 6 s on a slow machine now, and must then stay there. Same distances as before.

### The release of 2027-01-01 measured (328cdaef against the live 806edd83, route `/`)

`performance-lifecycle`, 390x844 at 3x, 4x slower processor, the two builds turn about, two runs each, ms of work per second:

| | live | release |
|---|---|---|
| Menu, the Planet turning | 884 to 945 | 919 to 957 |
| Menu asleep | 2, 2 | 2, 2 |
| Planet at rest | 2 to 8 | 2 to 8 |
| Planet, drag and zoom | 825, 829 | 823, 826 |
| 3,000 tiles owned, drag | 644, 659 | 650, 670 |
| Ten trips between menu and match | 991, 994 | 996, 997 |
| Board at rest, four windows each (the dot display's new order of messages included) | 33 7 2 16, 34 6 2 16 | 33 3 6 15, 36 2 6 15 |
| Page left | 2, 3 | 2, 3 |

Level everywhere. Music: the longest near-silence measured was 12 s and is under 1.5 s (`music`, `music-ios`); it is composed by the same worker in the same pieces.

**The first lesson never went to sleep, and now does.** The first three games are played at `/` for the first time in this release, so `tap-budget` met them there for the
first time: 288 frames asked for and 856 style passes in the 12 s in which a new player reads (budgets 6 and 110). Three causes, all the page's:

- the light round the Draw pile was scaled about a point 10 px off (the pile itself stands lower in its step), so it crept a third of a pixel with every breath
  (`pivotAt` in `web/src/player/outline.ts`);
- an edge at 658.65 was written 658.6 and 658.7 in turn, and never counted as still (`sameReading` in `web/src/player/focus-rest.ts`);
- the lesson's breath was ADDED to the pile's own, and its light, a drawing, breathed by `scale`. Chromium gives neither to the graphics chip: each was 20 style passes a second,
  71 with the hand's. The pile's own breath is now put away while the lesson's stands on its size, and the light breathes by `transform`: one a second.

Now 0 frames and 27 style passes in the same 12 s.

GitHub's first run of it stopped at four more:

- `descent`: on a machine too slow to light the ground before the camera left, the match's tile was still laid over a Planet that was already turning away. However slow the
  phone, it is gone by a tenth of the ride now (`homeSunk` in `web/src/descent/ride.ts`).
- `rotation-tablet-ios`: turned with a lesson's words up, a tablet had its cockpit 14 px too high for up to a second: it was placed by a hand that had stepped down 24 px to make
  room for the words. It is placed by where the hand lies (`web/src/app/layout.ts`).
- `finish-fit` on 320x568: the board's window had 48% of the card once "what's next" stood there as well. Two small lines are closer together; it has its half again.
- `endgame-planet` opened a saved game one move from its end and looked for the Planet on the card, which is settled before the last scene from the balance read in a match's last
  turns. The suite seeds that balance now, as a whole game would.

And the second run at one more: `tap-budget` again, 108 frames in those 12 s on GitHub's slower machine (0 here, and 100 and more here too once the machine was loaded). A breath left to
the graphics chip is drawn a step behind its own clock on a slow machine (40 ms), and the light divided the CLOCK's size out of the DRAWN box: a third of a pixel off, by a different amount
each time it looked. It reads the drawn size now (`breathOf` in `web/src/player/lesson-breath.ts`). One wake was left: the key under the mark wrote its unchanged label over itself as the page
fell asleep (`web/src/accounts/corner-key.ts`). Both gone: 0 frames in 50 s at 4x and at 8x slower, on a loaded machine.
`light-fit-ios` read the same thing in the iPhone engine on the largest screen: 1.28 px (allowed: 1.2) round a card 261 px tall, half a per cent of its size. Same cure.

The third run stopped at four, for two reasons:

- `rotation`, `rotation-tablet` and `-ios`: a Draw pile up to 2.5% too large in the first lesson, by chance. **The page's:** the lesson's breath put the pile's own away and stood on the size it had
  been caught at, anywhere in its breath, for the whole lesson. It now takes the pile over at its true size and comes in at the moment of its own breath that has the size the pile was caught at, going
  the same way: no jump, and no size left behind (`breathFrom` in `web/src/player/lesson-breath.ts`).
- `light-fit-ios`, 390x844: 1.56 px. **The check's:** the iPhone engine answers for two things on ONE clock up to 140 ms apart (both at 647 ms: the light's size was of about 760, the pile's of 620),
  though it draws them together. Where pile and light run the same breath on the same clock, the pile is now taken at the light's own moment. Same limit, 1.2 px.

### 2 January: the last two red checks of the release, both the iPhone engine telling of an older frame

The page itself is unchanged by this note; both checks read two different moments of it.

- `first-games-ios`, 390x844: the words "over" a card. The words were at 674 to 701 px, their right place for a hand that has stepped down 35 px; the hand still read `0 -4px`, its place before the step.
  Measured with the processor kept busy: the step is over by its own clock (`finished`, 657 ms of 420) while the page goes on telling where the hand stood at its last drawn frame, for half a second and more.
  The check now takes each look just after a frame has been drawn, and the hand must have come to rest as well.
- `light-fit-ios`, 2560x1440: 1.69 px (allowed: 1.2) round a card 264 px tall. Card and light were read at two moments. Share by which they differ, busy processor: both at one frame, 0.18% at most; the card of
  the frame against the light a moment later, 0.41% here and 0.9% on GitHub. The check now keeps the light of the frame beside the card of the same frame.

Both limits stand as they were. Each check was run against a page made wrong on purpose (the light 2% too big; the hand forbidden to step down) and fails on it, at 4.85 px and on four lines.

### 2 January: `win-finish`, "never two boards": this time the page was wrong

The check passed on 19bee466 and failed on the next run of the same commit (1440x900, 2 frames). The slow computer had pressed BACK TO MENU while the board was still on its 560 ms way into the card. The end of
that way showed the card's board again, beside the one that folds. Anybody quick could see it; held in mid-flight the old page shows two boards in 3 of 18 frames at 390x844.

- The board now turns round in the air: it folds from where it is, and its way into the card ends there (`final-board/mount.ts`, `taken`).
- Beside it: a phone turned during those 560 ms left the card's board hidden for good. The way ends when the picture is painted again for the new shape.

`win-finish` plays both on purpose now, holding the flight by hand so speed cannot decide. Nothing new is drawn and no timer is added.

### 2 January: `rotation-tablet`, the board 44 px too far right: the page again

On 8bbe1eb9 a tablet turned on its side in the first lesson had its board at 82 where a tablet opened on its side has it at 38, for good (CI 165074958404).

- The table (board, cockpit, hand) is set from where the board stands, at once and then 80, 250, 600 and 1200 ms after a turn. The camera puts a turned board straight in place, but only for 1.5 s after the
  turn: a device that is busy for longer has it GLIDE there (300 ms), and its late timers all fall into that glide. The table was set round a board on its way, and no later look came.
- The camera now says when it glides (`gliding`) and when it has landed (`landed`); nothing is measured in between, and the table is set once on landing (`app/layout.ts`, `placeCockpit`).

It never came by itself here (15 turns under load, 64 more at four times slower). `rotation` now makes it happen on tablets by moving the page's own clock: the old page ends 142 px off, 3 of 3 runs; the new one in
place, 3 of 3. No timer and no frame is added: an ordinary turn and an ordinary move do not glide on a wide table.

Seen beside it, on the new working machine only: `light-fit` reads 1.1 to 1.6 px at 1440x900 or 1800x1125 for one card, mostly in the very frame its light comes on (0 to 1 ms). The build before reads the same numbers
(2 runs each, turn about); GitHub's run passes. Cause not found; the limit stands.

`ranked`, "it asks every three seconds (4)" (CI 165101571145): the check, not the page. Its 3.5 s of waiting took GitHub's machine 7.7 s by its own log; four asks fit in that. It now reads the time between two asks
(never under 2.5 s) and allows as many as the time that really passed.

**Two reds on GitHub for the inbox (d9040eb4).** `planet-matte` was right: THE PLANET's letters had been made smaller beside a running clock, and the
menu's keys share one lettering. A narrow phone (400 px and less) now shows the clock's hours alone and the label keeps its size; the check measures the
room between them from 320 to 412 px (23 to 49 px). `wander`, walk 2 (Close, Settings, Escape, turn, Back): "after Back the game never got ready". Not
reproduced: the same walk passes three times here, and that ending 21 times of 21 at eight times slower (the browser leaves in 0.8 to 1.7 s). The likely
cause, not proven, is a browser that left after the walker had stopped waiting: it now writes down where the page is, and opens the game once more only if the
browser had really left.
