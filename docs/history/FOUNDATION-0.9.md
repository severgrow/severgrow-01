# FUTASAKU 0.9: the foundation pass (2026-12-04)

The owner, 2026-12-03: "Make the current repo the most solid foundation we can. Rock solid. Super
optimal, efficient, 2027 level coding ... focus on future proof, modern tech ... See the backbone for
iOS and android app." This pass cleans, splits and measures; it does not change a game rule.

## The way back (if 0.9 is not right)

`/test/` before 0.9 was commit **`515fbc6c`** (in `futa0.5-online`'s own history, so it can never be
lost). The live site (`futasaku.com`) was **`c500d65c`** and is NOT changed by this pass: only a
promote moves live.

To put `/test/` back exactly as it was, without rewriting history (never force-push `futa0.5-online`):

```sh
git fetch origin futa0.5-online
git checkout -B restore-pre-0.9 origin/futa0.5-online
git read-tree -u --reset 515fbc6c      # the whole tree as it was, as one new commit
git commit -m "Back to /test as it was before 0.9 (515fbc6c)"
git push origin restore-pre-0.9:futa0.5-online
```

To show what live (`.com`) shows on `/test/` instead, use `c500d65c` in the `read-tree` line.
Single pieces can be taken back the same way, for example one file:
`git checkout 515fbc6c -- web/e2e/<suite>.ts`. Every file 0.9 removed is in `515fbc6c`.

**Only the art back** (keep the rest of 0.9): the art commit `78f13f59` also carries most of the
removals by mistake, so do not revert that commit; restore the pictures and their data instead:

```sh
git checkout 515fbc6c -- scripts/build-forest-ash.py web/src/ui/forestAshData.ts web/src/ui/planetSpillData.ts \
  web/src/assets/forest-ash/{void-02,dune-01,dune-02,dune-08,home-dune,planet-all-8,planet-dune,planet-void,planet-homes-8,planet-spill-8}.webp
```

(and put the Void holding back in `web/e2e/planet-skins.ts`, which now uses Sakura for its overhang check).

**Only the test speed back:** set `maxWorkers: 2` in `vitest.config.ts`.

Server note: `/test/` shares the LIVE server. 0.9 changes two server functions without changing what
they do (reading environment variables; the CORS list can now hold the iPhone app's origin, which it
does not today), so the push redeploys the same behaviour. Going back with the recipe above puts the
old bundle back, and the deploy workflow redeploys it on its own.

## What changed

### 1. Art: Void and Dune

- **Void's cloud tile** (`void-02`) is now cut to its hexagon like every other tile. Its cloud no
  longer spills over neighbouring tiles on the board or on the Planet. The black-hole home keeps its
  spill on purpose (it reads as the home, and it is the only one).
- **Dune's sandstorm home** was rebuilt. The old cut-out showed the rectangle it came from and a hard
  edge. Now the storm rises from the top edge of the home tile as one soft cloud that fades out, with
  nothing hanging below the tile. Dune's dust and wind tiles (`dune-01`, `dune-02`, `dune-08`) are cut
  to the hexagon, so the board no longer has stray wisps.
- How: `scripts/build-forest-ash.py` gained `CROP_TO_HEX` (tiles cut exactly to the hex, no spill) and
  `RISE_ONLY` (a home that may only rise above its tile, fading out). The Planet atlases were rebuilt
  from the same pictures (`scripts/build-planet-tiles.py`). The Planet now has four overhang tiles
  instead of six.

### 2. Dead weight removed (167 files, about 31,000 lines)

Everything removed is still in git at `515fbc6c`.

- **89 browser suites** that nothing ran: 64 were referenced nowhere, 24 only in old notes, plus one
  helper. Every suite CI runs, and every suite a doc tells you to run, is kept.
- **Source nothing loaded:** an old skins file (`forestVolcanoV3.ts`), a level picker that was never
  shown, the worlds list, challenge reminders that were never wired in, a build-time "deployed at"
  stamp nobody read, a stray `bot.ts`, and three one-off design simulators in `src/sim/`.
- **One-off scripts:** probes of the live site from earlier passes (grain, menu, settings, Territory,
  playtest walk), an old card-art builder and a 0.55 playtest checker.
- **Two workflows:** `pages.yml` (the old Main build; it would have overwritten the site if it ever
  ran on the wrong branch) and `test-copy.yml` (replaced by the publish workflow long ago).
- **Old notes:** `docs/history/` (43 files), QA and evidence dumps, version handoffs. `docs/README.md`
  is the new index of what is current. Links to retired notes now name the git command that shows them.

### 3. Builds, CI and configuration

- `package.json` says **0.9.0** and Node **22.12+** (what Vite 8 needs). CI and the server deploy run
  on **Node 24**. The publish workflow was deliberately left alone: it rebuilds old published commits
  and must keep producing the same bytes.
- **A wrong `CHANNEL` stops the build** instead of silently building the default game.
- **Page code is checked without Node:** `web/tsconfig.browser.json` type-checks the game's own code
  with browser types only, so a stray `process` or `Buffer` fails the check instead of failing on a phone.
- Build-only helpers (the privacy page and splash-screen generators) moved from `web/src/` to
  `web/build/`, so nothing in `web/src` is build tooling.
- `.gitignore` covers agent worktrees and Python caches.

### 4. Guard rails and test speed

- **Tests run in about half the time:** one worker per core, 2 to 4 (`vitest.config.ts`). The full run
  went from 513 s to 284 s on a 4-core machine, 6,164 tests green both ways.
- **No orphan modules** (`web/tests/no-orphan-modules.test.ts`): every file in `web/src` must be
  loaded by a page (the game, art lab, Content Studio or clip maker). A file kept alive only by its own
  test now fails the run. Four palette and audit reference files are allowed, each with its reason.

### 5. main.ts split (13,059 → 7,501 lines)

`web/src/main.ts` was the file every change touched. Eleven whole areas moved, unchanged, into
`web/src/app/`: the look, the campaign screen, Settings, the lessons, the match layout, drawing the
board, Bloom painting, the match's keys, the menus' keys, the finish card and shared helpers. Each is
mounted at the exact spot its code used to run, so the order things start, their listeners and their
styles are the same. Live state stays in main.ts and is lent out through getters, so nothing holds a
stale copy. `docs/ARCHITECTURE.md` shows the pattern and what each module holds.

Tests that read main.ts as text now read main.ts plus `app/*.ts` through one helper
(`web/tests/helpers/main-source.ts`), so code can keep moving without rewriting tests. Two tests
accept an `app.` prefix on a name that moved; no assertion was loosened.

Not moved yet, and why: the reveal and step player, input, `render()`, screens and the menu, the
animation player and the boot sequence. Tests pin their exact lines, or they run before anything is
mounted. They can move once those tests check behaviour instead of source text.
`web/src/online/world-view.ts` (Territory) was not split this pass: it is protected by the
performance rules and needs its own measured pass.

### 6. Stylesheets are real CSS files

19 feature stylesheets that lived as long strings inside TypeScript are now `.css` files beside their
feature (`online/online.css`, `player/player.css`, `replay/replay.css` …). Each feature still injects
exactly the same text at the same moment; every file was checked byte for byte against the old string.
A small build plugin (`web/build/inline-css.ts`) serves them: the exact text in development and
tests, and in the build only comments and spaces removed. Vite's own CSS minifier was measured and
not used, because it adds `-webkit-backdrop-filter`, which would switch blur on for older iPhones.

The game's JavaScript is about 6% smaller (futa04: 2,061,151 → 1,936,276 bytes; gzip 748,902 →
700,031). Stylesheets that build themselves from shared values (`${…}`) stay in TypeScript.

### 7. The app backbone

- `web/src/platform/platform.ts` is the one place where the website and a future app differ: it knows
  web / iPhone / Android, which address to share invites from, and whether the offline cache may run.
  The invite links already go through it.
- The server accepts the iPhone app's origin (`capacitor://localhost`) when it is listed in
  `CORS_ORIGINS`. It is not listed by default, so nothing changes on the live server.
- [`APPS.md`](../publish/APPS.md) is the plan for the iPhone and Android apps: what is ready, the nine steps,
  and the decisions that are the owner's.

## Measurements (before = `515fbc6c`, after = 0.9; same machine, one probe at a time)

Full numbers are in `docs/PERFORMANCE-RELIABILITY-2026-11.md`, "0.9 foundation pass re-measure".

| | before | after |
| --- | --- | --- |
| Game JavaScript (futa05) | 2,079,278 bytes | 1,982,706 bytes (−4.6%) |
| Game JavaScript (futa04), gzip | 748,902 bytes | 700,031 bytes (−6.5%) |
| Board at rest, menu asleep, Planet at rest | no frames | no frames |
| Three offline games: memory after game 3 | 14.26 MB | 14.22 MB |
| Effects (Blast + Bomb + Huge cut + Bloom), main-thread work, median of 8 | 6,700 ms | 6,582 ms |
| Full unit test run (4 cores) | 513 s | 284 s |
| Tests | 6,164 passing | 6,164 passing |

Level everywhere it matters, smaller download, faster tests. Two numbers looked worse on the first run
and were chased down (the Planet's wake-up frame landing inside a "hidden" window, and uncollected
DOM nodes); both were timing, and both appear on the before build too.

## Checks run

- `npm run check` (typecheck incl. the new browser-only check, 596 test files, 6,164 tests): green,
  on the merged branch and again with 4 workers.
- CI on the work branch (`claude/friendly-hawking-bl1bj8`, 32 jobs): the unit tests, the futa04 and
  three futa05 builds with their asset checks, the 23 preview browser suites (Chromium and iPhone
  WebKit), Google sign-in on both engines, the guest/account online journey: green.
- The release gate's 21 browser suites only run on `futa0.5-online` itself, so the 19 Chromium ones
  were run here by hand first, on the same builds CI uses (the two iPhone ones are left to CI): 17
  passed first time; `card-tip` (a hover that found the card still moving) and `pwa-launch` (the
  start-up cover took over 30 s once) failed once each in the long serial run, then passed 4 of 4
  re-runs each, and both pass on the pre-0.9 build too.
- The three binding performance probes, before and after (above).

## Not done, and why

- **`world-view.ts` (Territory) not split:** it is inside the protected performance area; it needs
  its own pass with the Planet measurements around it.
- **The rest of `main.ts`** (input, render, screens, boot): tests pin exact source lines there. The way
  forward is to rewrite those tests to check behaviour, then move the code.
- **Tests that read source text** (about 60 files) were not converted to behaviour tests this pass.
- **`Storage.prototype` prefixing** (`channel.ts`) stays: every player's saves live under it, and
  replacing it safely is its own careful pass.
- **A real-database CI job:** this container has no Postgres server to prove it on, and a job that
  cannot be proven would risk the publish gate.
- **The publish workflow** was not touched: it rebuilds old published commits byte for byte.
- **Real phones:** nothing here was checked on a physical iPhone or Android phone.

## Pass 2 (2026-12-04): finishing what pass 1 left, then quiet polish

The owner, after pass 1: "Do it" (the proposed next pass: finish the splits, the database checks),
and "did you find any polish and improvements things that are actually visible or you can feel in
game? ... while not being loud? If so, implement those too".

### The way back from pass 2 only

`/test/` with pass 1 and without pass 2 is commit **`f0e3d131`**. Use the same recipe as above with
`f0e3d131` in the `read-tree` line. Live (`.com`) is still `c500d65c` and is not changed by this pass.

Single pieces of pass 2 can be taken back on their own: each polish item is one commit, listed below.

### What changed

1. **The rest of `main.ts` moved** (7,501 → 2,375 lines). Eighteen more areas moved unchanged into
   `web/src/app/` (29 modules in all): the animation and step players, `render()`, the hand, input,
   screens and the menu, the session and the deal, continuing a game, the tutorial, starting a game,
   the camera fit, playing moves, the result, Restart, starting a Bloom, the online start-up, the
   browser-test hook and the player enhancements. Before each move, the tests that pinned exact
   source lines were rewritten to find the same code by name, with the same promise (32 test files).
   What stays in main.ts, and why, is in `docs/ARCHITECTURE.md`.
2. **The Planet's view split** (`world-view.ts` 4,754 → 1,859 lines) into seven parts under
   `web/src/online/world/` (map paint, gestures, tile bar, key row and window, challenge layer,
   challenge sheet, geometry). Code moved line for line; a script confirmed every original line
   landed exactly once. Measured before and after (below).
3. **Real-database checks in CI.** The 14 real-Postgres test files now run on two throwaway databases
   with no internet access (`scripts/throwaway-db.sh`, `.github/workflows/database.yml`), so they can
   never touch the live server. Seven tests were out of date against the owner's rule changes (beta
   doubled payouts on 26 Oct; free challenges with a tile at stake on 29 Oct) and were rewritten to
   the current rules; 81 of 81 pass.
4. **Saves stay in their own channel.** Instead of replacing the storage prefixing (risky for every
   player's saves), a test now guards it: no shipped file can reach storage except through the
   prefixed methods (`web/tests/storage-access-guard.test.ts`).
5. **Quiet polish** (one commit each, all with tests):
   - Keys no longer stay lit after a tap on phones: hover looks only apply under a real mouse
     (`fc5cf4e9`, `9c0ef5c2`).
   - Sentences say "an 8", "an Ash 4", "an Ember 7" (`18d630db`).
   - The Log in and profile sheets' dark backdrop fades in and out with the sheet (`ce24a333`).
   - The Planet's tile bar fades out instead of cutting out (`6b723b95`).
   - A Settings switch stays beside its label on a 320px phone (`0e9c4568`).
   - Pressed keys no longer dim with a filter, which cost a repaint on every press (`3211f324`).
   - The final board fits the finish card's window; WATCH REPLAY keeps one line (`39f7b9d2`).
   - Asking for a newer offline worker can never show up as an error (`60d64f9c`).

### Measurements

Before = `f0e3d131` (pass 1), after = `60d64f9c`; same machine, one probe at a time. Full numbers and
how each was checked are in `docs/PERFORMANCE-RELIABILITY-2026-11.md`, "0.9 pass 2 re-measure".

| | before | after |
| --- | --- | --- |
| Game JavaScript (futa05), gzip | 714,886 bytes | 727,924 bytes (+1.8%) |
| Board at rest, menu asleep, Planet at rest (also with 3,000 tiles) | no frames | no frames |
| Memory at the menu, after a forced collection | 9.71 MB | 10.01 MB (fixed, does not grow) |
| Three offline games: memory after game 3 | 14.26 MB | 14.65 MB (same growth per game) |
| Effects (Blast + Bomb + Huge cut + Bloom), main-thread work, median of 16 | 7,404 ms | 7,508 ms |
| Planet pan and pinch (CPU profile, 6 runs) | 6,066 ms sampled | 5,858 ms sampled |

Level where the player feels it: nothing new runs at rest, nothing grows, the Planet's gestures do
the same work. The split has a small, measured price: 1.8% more to download, 0.3 MB more memory from
start-up (the code itself: about 1,200 more small functions that read shared state), and about 2% more
main-thread work during the big effects at 4x CPU. Two readings that first looked worse were chased
down: the Planet's long tasks depended on which build ran first (reversed, the new build was level or
better), and the higher memory with 3,000 tiles was uncollected garbage (equal after a collection).

### Checks run

- `npm run check` (typecheck and every unit test: 601 test files, 6,193 tests): green.
- Builds and asset checks for `futa04`, `futa05` and `futa-test`: green.
- The release gate's 21 browser suites (they only run in CI on `futa0.5-online`), by hand, one at a
  time, on the same builds CI uses, including the two iPhone-engine (WebKit) ones: 21 of 21 passed.
- CI on the work branch (the preview browser suites on Chromium and WebKit, Google sign-in, the
  online journey): green on the merged code. Two checks there had failed intermittently and are now
  steady: the tile bar's new fade check sampled its midpoint by time (now held exactly at the
  midpoint), and the Google sign-in suite raced the online hub opening after sign-in (it failed 4 of
  the last 25 runs, also before this pass; now 3 of 3 Chromium and 2 of 2 WebKit runs).
- The database suites: 81 of 81 on the throwaway databases, in their own CI workflow.
- The four binding performance probes before and after, plus a CPU profile and heap snapshots
  where a first reading looked worse (above).
- The polish items each have their own test and browser check (`territory-menu`, `settings-visual`,
  `finish-fit`, `accounts-email`, `menu-profile`, `territory-challenges`).

### Not done, and why

- **The split's small price** (above: +1.8% download, +0.3 MB, about +2% effect work at 4x CPU) was
  not won back. The moved modules read shared state through named accessors (`app.settings`), which
  the minifier cannot shorten and the engine runs a little slower than local names. Hot animation
  paths can read fixed references once at mount instead; not done here, because it changes moved
  code, which this pass kept identical on purpose. *(Pass 3: the effects part was not the split but a
  `:has()` rule from the polish; fixed. The download and memory parts stand.)*
- **The boot sequence** stays in main.ts: two tests pin its order by position, on purpose.
- **Phone Back gesture** leaves the game instead of closing a sheet, and BACK TO MATCHES wraps at
  320px: both are wording or behaviour calls for the owner (listed in the report). *(Pass 3: both
  done.)*
- **Real phones:** nothing here was checked on a physical iPhone or Android phone.

## Pass 3 (2026-12-04): the owner's five answers

The owner, on the five questions after pass 2: "1 yeah 2 yeah 3 yeah you choose 4 yeah go for it 5
yeah".

### The way back from pass 3 only

`/test/` before pass 3 is commit **`f183eaff`** (pass 2 plus another session's readable moves, which
pass 3 keeps). Use the recipe at the top with `f183eaff` in the `read-tree` line. Live (`.com`) is
still `c500d65c` and is not changed by this pass. Each item below is one commit and can be reverted on
its own.

### What changed

1. **BACK TO MATCHES fits one line** (`0135d7d2`). The Planet finish card's way-out key says
   MATCHES; its spoken name is still "Back to matches". `finish-fit` checks that every key's label
   takes one line at every size.
2. **The phone's Back closes the open sheet first** (`11b0689f`, `5644cb5c`). While a sheet that can
   be closed is open (Settings, the menu, Profile, Sign in, How to play, history, the replay, the
   Planet's panel and challenges, feedback, rematch and the other plain sheets), Back closes it the
   way the Escape key does, and the game stays. With nothing open, Back leaves as before. Left as
   before, on purpose or for later: the finish card, the match intro and the who-goes-first draw, a
   new account's name, the in-match chat panel and the one-time 100-Seeds Planet invitation. A sheet
   that opened by itself (a link to `#privacy`) is covered from the player's first tap, because
   Chrome skips history entries a page adds before any tap. Module:
   `web/src/platform/back-closes-sheet.ts`; tests: `web/tests/back-closes-sheet.test.ts` and
   `web/e2e/back-gesture.ts` (+ `-ios` on WebKit), both now in CI.
   **Fixed before release** (`1a794335`): the first version stepped back in history by itself when a
   sheet closed by its own key, to tidy its extra entry away. The release gate caught that step
   cancelling a page load that had just started (1 in 4 in a probe). The module now never moves
   history by itself: the extra entry stays and is reused, and one Back still leaves at once.
3. **One sign-in word** (`477dcedd`). The menu key said LOG IN while every sheet said Sign in. It
   now says SIGN IN everywhere; the tests that pinned LOG IN were rewritten to the new word.
4. **"placed an 8"** (`f3967d6e`). The Planet's activity feed (server code, `src/server-core/
   world.ts`) said "placed a 8". It is not in the live server's bundle yet, so no player saw it and
   no server release is needed.
5. **The effects cost won back** (`974113d9`). Pass 2 blamed the `main.ts` split for about 2% more
   work during the big effects. Measured again, the cause was one `:has()` rule from the Settings
   switch polish, which made every card redraw re-check the spans on the board. The switch rows now
   carry a plain class; same look. Details below.

### Measurements

Full numbers are in `docs/PERFORMANCE-RELIABILITY-2026-11.md`, "0.9 pass 3".

- **Effects** (Blast + Bomb + Huge cut + Bloom, 4x CPU): elements restyled per run 18,308 (pass 1)
  → 21,163 (with the rule) → 17,540 (fixed). Main-thread work after the fix is level with pass 1 in
  two runs of 12 rotated rounds (6,538 vs 6,422 ms and 6,732 vs 6,794 ms), within this machine's
  noise. One reading stays open and is recorded there: in unminified traces, style time per element
  is still a little above pass 1, with no single rule behind it.
- **At rest, hidden, and over three games** (the Back module listens for taps and keys): no frames
  at rest or while hidden, the same idle cost, the same memory per game (13.63 / 14.45 / 14.73 MB
  after games 1 / 2 / 3, against 13.62 / 14.41 / 14.71 before). The page has six more listeners,
  the module's own, added once.
- **Server bundle:** rebuilt and byte-identical to the committed one (item 4 does not reach it).

### Checks run

- `npm run check` (typecheck and every unit test: 604 test files, 6,228 tests): green.
- Builds and asset checks for `futa04`, `futa05` and `futa-test`: green.
- Browser suites on the same builds CI uses: `back-gesture` (32 checks) and its WebKit twin
  `back-gesture-ios` (32), `settings-visual` (six sizes), `finish-fit` (432 checks), `menu-profile`
  and `accounts-email` (30): all pass. `accounts-email` (it runs only in the scheduled extra
  workflow, not on each push) first failed one check: it counted every history step as a reload, and
  closing a sheet now takes one same-address step to drop its Back guard. The check now counts what
  it promises: no new page loads, the same page survives, no account is stored.
  `accounts-google` runs in CI.
- CI on the work branch, both browser tiers. Two checks failed once and passed on the next run with
  no change (the Google sign-in callback on WebKit, and the cold-start timing at 2,650 ms against
  2,500); two jobs could not start because the runner failed to install WebKit (one stuck for 30
  minutes, re-run green).
- **The first push to `/test` was held back by its own release gate** (nothing reached players: the
  publish waits for CI). `futa04-tutorial-intel` hit the Back module's history step (item 2, fixed
  and covered by new checks). `cold-start-slow-ios` read 1,744 ms against its 1,500 ms limit once.
  The 21 release-gate suites and `cold-start-slow-ios` were then run by hand on the fixed code, one
  at a time on CI's three builds: 22 of 22 passed (cold start after 12 s on the menu: 349 ms here).
- `match-chat` (scheduled extra workflow, not a release gate) timed out once on `/test`'s branch and
  once in 6 local runs of the new code, waiting for a chat message to arrive; 4 of 4 runs of the old
  code passed. The suite has failed in that workflow on most pushes since 2 December, at other
  steps. Not settled whether today's step is new; recorded, not dismissed.
- The performance probes for this pass's changes, before and after (above), and the server bundle
  rebuilt byte-identical.

### Not done, and why

- **The in-match chat panel and the 100-Seeds invitation** are not closed by Back yet (above).
  Both would need their own Escape behaviour checked first.
- **Real phones:** nothing here was checked on a physical iPhone or Android phone. Back was checked
  in Chromium and in WebKit (the iPhone's engine) in the browser suites, not with a real gesture.
