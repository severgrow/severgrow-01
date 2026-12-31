# Release flow: preview and clean promotion

Owner decision, 2026-10-29: "let's do futasaku.com/test and use promote word".

| Address | Shows | Moves when |
| --- | --- | --- |
| **futasaku.com/test/** | the head of `futa0.5-online` | every push to `futa0.5-online`, once CI passed on it |
| **futasaku.com** (live) | the `live` branch | only when someone **promotes** |
| **futasaku.com/content/** | the Content Studio from the head of `futa0.5-online` | every push to `futa0.5-online`: it is a tool, not the game, so it never waits for a promote and is never under /test/ ([`CONTENT-STUDIO.md`](tools/CONTENT-STUDIO.md)) |

Both are rebuilt by one workflow, `.github/workflows/futasaku04-preview.yml` ("Publish futasaku.com
(live + /test)"), on every push to either branch, so a push to one never moves the other.

## The server ships first, automatically (2026-11-12)

`.github/workflows/deploy-server.yml` deploys the Supabase Edge function (`duel`) as soon as CI is
green on a push to `futa0.5-online` (the job is triggered by the push and waits for CI itself, since a `workflow_run` trigger only fires from the default branch `main`), and proves it with `/v1/health` (it must list this commit's
`CURRENT_BOT_VERSION`). So by the time /test/ shows a build, its server is already live, and a promote
never ships a page ahead of its server. It needs the repository secret `SUPABASE_ACCESS_TOKEN`;
without it the job warns and skips (then deploy by hand: `npx supabase functions deploy duel
--project-ref wbfrbeedlvjercrukngn --no-verify-jwt --use-api`). The server always keeps accepting older
pages' bot versions, so the live site keeps working while /test/ runs ahead of it.

**Database migrations (2026-11-12).** Before deploying, the same job runs `npm run server:migrate`
(each pending migration once, in its own transaction, with a checksum) when the repository secret
`DATABASE_URL` exists (Supabase → Connect → Session pooler URI, with the database password). Without
it the job warns and skips; run `npm run server:migrate` by hand. Server code must stay safe before its
migration lands (0025 is: a missing `chat_silenced_until` column reads as "chat open").

## FUTASAKU 1.0 is locked (owner, 2026-12-15)

"Make sure everything what we have is locked in as 1.0." The official launch build is the branch
**`release/futasaku-1.0`** = `fe36cbb7a4b5f7bca9a6a404136230902742aa37`, the exact commit futasaku.com
served that day (`BUILD_SHA`), with its server deployed and no database migration pending. Nobody
moves that branch. To put 1.0 back on the site: `npm run promote -- fe36cbb7a4b5f7bca9a6a404136230902742aa37`,
then the publish run (see HOTFIX below). Work after 1.0 ships to /test first as always; the juice pass
that followed (2026-12-15 onwards) is behind its own switch so a promote cannot carry it live by
accident. (A git tag was the first choice; this environment may not create tags, so the lock is a
branch, like the earlier `release/*` anchors.)

## HOTFIX: something is broken on the live site (2026-11-23)

Check the admin page first. The frontend rollback starts from a checkout with the GitHub remote.

1. **Is it the page or the server?** Open the admin page **Today** (futasaku.com/admin/). The top line
   says "Everything OK" or exactly what is wrong. **Problems** lists the errors grouped by type, newest
   first, with the build (`index-XXXX.js`) each came from.
2. **The page broke after a promote → roll back first, fix second.** Check the site's `BUILD_SHA`
   and use `npm run promote -- <previous sha>` to select the last good public commit. In GitHub Actions,
   run "Publish futasaku.com (live + /test)" from `futa0.5-online` with the promote field empty.
   If the staging tip is failing CI, select **Rebuild the published /test SHA**. The workflow uses the
   already deployed test SHA and still requires green CI on both exact commits. Confirm the site's
   `BUILD_SHA` after publication. This rollback moves the frontend only and shares the current
   database. As of 2026-11-25 the soft-launch anchor is `acc2a59d479c6ef1cf3eb3da959d772604ed4747`.
3. **Players are being abusive in chat** → admin **Problems → "Turn global chat off"** (one switch:
   within 15 seconds the Planet's global chat shows nothing and refuses messages, and players read
   "Global chat is paused for now."; duel chat keeps its own mute and block). Turn it back on the
   same way. Every switch is in the audit log.
4. **The server broke** (both /test/ and live fail the same way, or Today says the database is not
   answering): check the Supabase dashboard (project status page) first. If a server deploy caused it,
   ask an agent to check out the previous good commit and deploy its server with the command at the
   top of this file (`npx supabase functions deploy duel ...`). Migrations are only ever additive, so an older server keeps working on a newer
   database.
5. **Urgent code fix.** Make the smallest change on `futa0.5-online` with its test, run the required
   checks, push, check /test/, then promote. Never push to `main`/`live` by hand, never force-push.

**What tells the owner something is wrong (email, owner decision 2026-11-23):**

- Every 5 minutes the database asks the server to check (migration 0034): the database not answering,
  an error spike (10+ errors in an hour and over 5x usual), a chat message reported by a player, a new
  "Report a problem". Each kind is emailed **at most once an hour**. It needs two Supabase Edge secrets
  (Supabase → Edge Functions → Secrets): `ALERT_EMAIL_KEY` (an API key from resend.com: sign up with
  the address the alerts should go to) and `ALERT_EMAIL_TO` (that address). Without them nothing is
  sent; the function log shows `ALERT ... (no email configured)` instead.
- **The whole server being down cannot email from inside itself.** For that, one free outside
  monitor (for example UptimeRobot, an HTTP check every 5 minutes, alerts by email) on
  `https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel/v1/health?db=1`. It answers 200 with
  `"ok":true` when the server and the database are up.

**Keep experimental modes out of the live release.** Preview-route gating in
`web/src/switches.ts` controls what players see. It does not remove experimental assets, server
code or migrations from a commit. Audit those as well as the visible UI when choosing a release.
The readable-moves trial (`web/src/readable/`) is behind the same gate.

**Tile skins are live since 0.9** (owner, 2026-12-08: "promote /test (including skins but NOT the
experiments)"). From 2026-11-23 until then they were /test only. One constant, `SKINS_LIVE` in
`web/src/switches.ts`, takes them back to /test only (picker, stored choices, and the planet's
eight-set atlas, overhang and homes); `web/tests/switches.test.ts` pins it.

**The game's Music is live since 2026-12-13** (owner, after the release that left it out: "No music
tho on live .com", then "Yes put music live"). From 2026-12-12 until then it was /test only. One
constant, `MUSIC_LIVE` in `web/src/switches.ts`, takes it back to /test only; the same test file
pins it. It is a fader under Sound in Settings, on quietly for a player who has never chosen
(owner, 2026-12-13: "On quietly by default yeah"; `docs/look/MUSIC-ENGINE.md`).

**The new look and the new player's path are live since 2026-12-29** (owner: "Include but hidden, do the
rest"): the board with depth, the homes' characters, the solid cards, the big moments, the winning scene, the
flight between the Planet and the board, the juice pass, the match window, the three lesson games and the
modes that open as you play. Each has one constant in `web/src/switches.ts`.

**In the build but hidden on the live address:** Face Down and Ranked (`FACE_DOWN_LIVE`, `RANKED_LIVE`), the
band in the music (`BAND_LIVE`), the readable-moves trial and the Experimental modes. They show on /test.

## The words

- **"push"** (to `futa0.5-online`): the change goes to **/test/** in about 20 minutes (CI first; a red
  CI publishes nothing). The live site does not change.
- **"Promote"** (owner decision, 2026-11-26): release approved work to **live**, always excluding
  experiments until the owner explicitly says otherwise (skins are live since 0.9, owner
  2026-12-08; the game's Music since 2026-12-13). Start from `live`, apply only
  the approved changes, audit the diff and run CI on the exact clean SHA. Keep that SHA in the
  `futa0.5-online` history and select it with `npm run promote -- <clean-sha>`. Avoid the bare
  command and the workflow's `promote` field, which select the published `/test/` commit.
- **"status"**: `npm run promote -- --status` shows what is live, what is on /test/, and whether a push is
  still on its way.
- **"roll back"**: `npm run promote -- <sha>` puts an older tested commit back live.

Agents: only promote when the owner says so. Pushing to `futa0.5-online` is the normal end of a task
(it reaches /test/ only); promoting is the owner's call.

## Timing trap: promote after the publish run has read the branches (2026-11-01)

The publish run reads the `live` and `futa0.5-online` heads in its first job (`resolve`), seconds
after a push. If the run has already read the old `live` SHA, it will still publish that SHA. Run
the approved-branch workflow after selecting the clean release SHA, following the section below.

## Two traps found on 2026-11-12 (releasing the 0.84 polish + end screen)

**`npm run promote` is not usable in every checkout on a developer machine.** `scripts/promote.mjs`
hardcodes the remote `origin`. Several local worktrees on this machine have `origin` pointed at a
LOCAL directory (e.g. `/Users/patryk/sg-lesson-preview`), not GitHub, so the script reads the wrong
refs, prints wrong live/test SHAs, and then tries to push `live` into that folder. Release from a
checkout whose remote is GitHub, or do the two steps by hand with the GitHub remote:

```sh
git push gh <sha>:refs/heads/futa0.5-online    # reaches /test/ once CI on that commit is green
git push gh <sha>:refs/heads/live             # selects it for the root (fast-forward, never forced)
```

`git ls-remote <remote> live` is the cheap check before trusting either step.

**`extra-regressions` never runs on a feature branch.** Its triggers are `futa0.5-online`,
`fix/**`, `release/**` and a `pull_request` path filter for `admin/**` and `server/**`. A whole
suite (`online-opponent-discard`) was red on a feature branch at desk size and nobody could see it;
it surfaced the first time that work reached `futa0.5-online`. It does not gate the publish — the
publish's `ci-gate` reads `ci.yml` only for the pushed SHA — so it ships red and is discovered
later. Run the affected `extra-regressions` suite by hand before asking for a merge of a layout
change.

**A moved branch ref is not a deployed site.** The root sat three builds stale for hours on
2026-11-12 while `live` pointed at the right commit: the publication had failed at the environment
step and nothing reported it to a human. Always confirm the deployed number, not the ref:

```sh
curl -fsSL -H 'Cache-Control: no-cache' https://futasaku.com/BUILD_SHA
curl -fsSL -H 'Cache-Control: no-cache' https://futasaku.com/test/BUILD_SHA
```

**A failed server deploy does not gate the publish (2026-11-20).** `deploy-server.yml` can fail on an
invalid `SUPABASE_ACCESS_TOKEN` while the page publish stays green: /test/ advances, the site looks
healthy, and the Edge function silently stops updating. Observed 2026-11-20 — three consecutive
failures with `401 Invalid access token`, and the same failure again on `292ff029`; the live server
stayed on `ddf8ec17` while /test advanced.
The fix is to refresh the repository secret `SUPABASE_ACCESS_TOKEN`, then re-run the job (or deploy by
hand, above). Check the server job's own result: a green publish says nothing about it, and
`/v1/health` reports the version the function is actually running.

## Production environment branch policy

Observed 31 October 2026: the `github-pages` environment accepts publications triggered from
`futa0.5-online`, but rejects a deploy job triggered directly from `live`. The root build and CI
can both pass before that final environment rejection. A moved `live` ref alone is therefore not
proof that the site deployed.

After selecting the clean SHA with `npm run promote -- <clean-sha>`, run **Publish futasaku.com
(live + /test)** from `futa0.5-online` with the promote field empty. The workflow uses the already
selected `live` SHA. Select **Rebuild the published /test SHA** if the staging tip is blocked, so a
verified preview stays available. All exact-SHA CI gates and build checks still apply. Verify
`https://futasaku.com/BUILD_SHA` after deployment. Leave `main` on its separate product line.

The combined `baa26bf1` release passed CI and staging. Its direct-live attempt
[41223279871](https://github.com/severgrow/severgrow-01/actions/runs/41223279871) passed resolve,
CI and build, then the environment rejected its trigger branch. The `live` ref already selects the
tested release; the approved release-branch publisher can complete publication without changing
that selection or the environment's allowed branches.

## What /test/ is

The same `futa05` channel, with a small **TEST · <sha>** badge, `noindex`, `TEST ·` in the tab title,
and its own service-worker cache (`futa05test-`), so it can never purge the live game's cache.

**3 November experiments:** `/test/` has separate `futa05-test:` local/session storage. It never
migrates or deletes live `futa05:` or `/3/`'s `futa05-3:` saves. Experimental campaign results do
not upload account progress or reward proofs. Normal online entries still use the same backend;
Sphere Test is a separate mock surface without economy/ownership calls. See
FIRST-EXPERIENCE-TEST.md and SPHERE-TEST.md (retired in 0.9: `git show 515fbc6c:docs/history/SPHERE-TEST.md`).
Do not promote these experiments.

**It shares the live server.** /test/ is the web page only. Server code (`server/`, the Supabase `duel`
Edge Function) and database migrations still roll out on their own (docs/DEPLOY-ONLINE.md). A page
change that needs a new endpoint must cope with the old server until that rollout (see Achievements in
docs/online/WORLD-MAP.md: the key stays hidden until the endpoint answers).

## How it is wired

- `scripts/compose-test-route.mjs` places the test build at /test/ (badge, noindex, release.json); it runs
  last, after the parity guard. Test: `tests/compose-test-route.test.ts`.
- `scripts/check-pages-parity-root.mjs` no longer freezes /test/ (it used to hold the retired dev copy of
  Main); Main (/firststep/) and /test2/ are still byte-checked.
- `scripts/promote.mjs` moves the `live` branch: a fast-forward for a promote, `--force-with-lease` for a
  rollback. It refuses any commit that is not on `futa0.5-online`.
- The CI gate waits for CI on BOTH commits. `live` is excluded from `ci.yml` (it only ever points at a
  commit that already passed there).
- Only CI-tested commits can go live. A clean commit that was merged into staging still needs its
  own successful CI run before the publisher can use it for live.

## Checks that run on a push (and what was removed, 2026-10-29; preview speedup 2026-11-07)

- `ci.yml` `check`: typecheck + every unit test + the futa04 and futa-test builds.
- `ci.yml` shared builds: **one futa04** plus **two futa05 env variants** (sphere /
  challenges — different VITE stubs), downloaded by the browser suites (was: each matrix job
  rebuilt — ~2–4 min × ~18). Measured saving: on the order of **30–50 minutes** of redundant
  build time per CI run, without deleting any suite.
- `ci.yml` browser jobs — two tiers (owner, 2026-11-07: fast preview path + full promote/release
  gates; implemented as separate `browser` / `browser-release` jobs because GHA rejects `matrix` in
  a job-level `if`):
  - **`browser` (always):** futa04-critical, futa04-information, futa04-motion,
    first-games(-ios) (/test only: the first three games without words, by touching what is lit, a wrong tap at
    every step),
    short-course and course-robust (the three lesson games played well, and played badly: random taps, a
    refresh, hints off, the smallest phone),
    territory-menu, territory-gestures, territory-gestures-ios, sphere-test, sphere-test-ios,
    planet-matte, planet-login(-ios), cold-start-slow, cold-start-slow-ios, back-gesture(-ios),
    space-backdrop(-ios) (performance pass, 2026-12-05: opening PLAY copies no screen-sized picture,
    and the stars show on screen), notch-clearance (owner, 2026-12-12: with a simulated iPhone 15 Pro
    notch, upright and on its side, and on a small phone with no notch, every window keeps a Close
    or Back key inside the safe area and out from under the corner logo, even when the window is
    far fuller than it will ever be), eight-details(-ios) (owner, 2026-12-13: the Settings slide switch, the Sound fader and
    travelling selector plate, the turn lamp's strike and afterglow, the Blitz clock's light-only tick,
    keys dealt onto a sheet, the Planet's SCANNING / NO MAP display with its Try again key, the rolling
    Seeds balance and the grain's one frame per cut; and that none of them moves under Reduce motion),
    sphere-warm(-ios) (first-visit pass, 2026-12-14: on a slow connection the planet's ground is
    worked out in a worker while the game downloads, the globe is drawn from it and the worker is
    ended; on a fast connection no worker is started; and the globe is drawn exactly as before when
    the worker's file cannot be fetched or answers late),
    light-kit (owner, 2026-12-13: every menu and window key is lit on its top edge, shaded below and
    casts downwards; a pressed key is only shade; key words and titles are printed; text fields are
    slots; a window still has its one soft shadow and no edge; none of it is a filter or an animation),
    desktop-input(-ios) (desktop pass, 2026-12-16, docs/look/DESKTOP-STEAM.md: at 1920x1080 with a mouse
    every key warms under the pointer with no frame, nothing is text-selected, a right-click never
    opens the browser's menu and cancels a pick in a match without opening the match menu, icon keys
    and the piles show the FUTASAKU tooltip with their key cap, Esc leaves PLAY and the levels, the
    arrows walk the menu, H opens How to play, the pause legend shows H and Esc; on WebKit the
    big-screen zoom stays off; on a phone none of it applies),
    doorways(-ios) (2026-12-20: PLAY, PLAY ONLINE, Settings and the report sheet start at 0.94 of
    their size and grow out of the centre of the key that was pressed, within 1.5 px, measured from
    the surface's own boxes on a phone and on a computer; each folds back into the same point and
    leaves nothing behind; Enter on a focused key grows from that key; the H key and Reduce motion
    grow nothing. The sign-in sheet and the Profile need a build with accounts, so the same
    measurement of them lives in `menu-profile`, in the Extra workflow).
  - **`browser-release` (`futa0.5-online` push, PRs into it, or workflow_dispatch):** also
    futa04-tutorial-intel, futa04-tutorial-lock, futa04-lesson-9-free, cut-severe,
    territory-challenges, living-territory, living-territory-ios, territory-final-polish, and
    (wired 2026-11-22, owner OK) undo-nudge, futa04-turn-rim, card-tip, cockpit-wait,
    cockpit-wait-ios, tab-icon, futa04-pile-back, profile-card, finish-altview, pile-spacing,
    achievements-collect, pwa-launch, activity-count, and (performance pass, 2026-12-05) tap-budget:
    whole-page redraws and page changes per everyday tap, counted, with ceilings the pass lowers;
    and (2026-12-14) online-no-answer: with the server failing, every way into an online game
    leaves a plain sentence on the screen the player is looking at, never a status code.
  The `-ios` suites use WebKit (the Safari engine), not physical-device automation. Promote still
  waits for CI on the `futa0.5-online` commit, which runs the **full** browser set.
- `extra-regressions.yml`: admin-dashboard, online-stale-token-recovery, online-soak-teardown,
  settings-visual, accounts-email, pwa-viewport-layout, and (2026-12-13) menu-profile: the profile
  sheet at eight sizes. It was run by hand only, and had gone out of date without anyone noticing
  (it still expected six lines after the Skin line made seven, while the sheet had started to scroll
  on the smallest phones). Since 2026-12-30 also seven two-player suites that were run by hand only: online-invite-flow,
  online-find-opponent-states, online-finish-parity, online-turn-gate, online-turn-gate-repeat, online-polish-edge, live-reconnect.

### By hand, before a big release (2026-12-30)

On a throwaway Postgres on your own machine, never the real one. Set `DATABASE_URL` to it first.

- Many matches at once: `node --import tsx server/scripts/load-test.ts --mode=local --matches=25 --duration=60 --edge-probe=0`
- Many matches to their end: `node --import tsx server/scripts/online-soak.ts --total=120 --edge=0 --concurrency=3`
- The rules against the second rulebook, as long as you like: `REFEREE_GAMES=2000 npx vitest run tests/properties/referee.test.ts`
- A person pressing everything: `web/e2e/wander.ts` with `TROUBLE=full`, `blocked` or `clock`, on both engines

Last results: [`PERFORMANCE-RELIABILITY-2026-11.md`](PERFORMANCE-RELIABILITY-2026-11.md), "The five-hour pass".

### A push that changes only Content Studio files runs only the studio's checks (owner, 2026-12-03)

A push to staging cost about 260 machine-minutes whatever it changed (measured 2026-12-03: CI 158,
extra regressions 62, the server deploy's wait 18, the publish 21), and the Actions budget ran out
on a day of Content Studio work. The studio (futasaku.com/content) is a separate page the game never
imports, so for a push that changes **only** its files:

- `ci.yml` runs `check` (every unit test and the default builds, as always) and `studio` (the
  futa05 build as it is published, its asset check, and `web/e2e/content-studio.ts`). The game's
  shared builds, both browser tiers, the Google callback and the online journey are skipped.
- `extra-regressions.yml` and `deploy-server.yml` step aside.
- The publish runs as always; its gate reads the same `ci.yml` result.

`scripts/ci-scope.mjs` decides, in a first job called "what changed", and writes its reason as a
notice on the run. **In doubt everything runs:** a pull request, a manual run, a new branch, a
rewritten history, a file list it cannot read, one file that is not the studio's, or a commit before
the push that has not passed CI (a studio push made after a failed game push therefore checks
everything for both). The studio's files are listed in that script (`STUDIO_PATHS`);
`tests/ci-scope.test.ts` holds the list, the rule, the workflows' wiring, and that nothing outside
the studio imports a studio file. No suite was removed. A push that touches a studio file and
anything else runs everything plus the `studio` job. Do not add a path to the list unless the game,
the server and the admin page cannot see it.

**Suites that exist but no workflow runs (updated 2026-11-22).** card-tip, tab-icon and cockpit-wait
(+ `-ios`) are now in the release gate (above). Still hand-run only: `room-light.ts` (+ `-ios`), whose
phone "no seam along the bottom strip" check is intermittent (a step of 6-9 against a limit of 5 on
some runs), and `bomb-card-whole.ts`, whose frame-size check fails when the machine is under load.
Wire them once those are reliable; never by loosening the checks.

**Slow checks (2026-12-20).** The suites that were only ever run by hand now run by themselves, in
their own workflow (`.github/workflows/slow-checks.yml`), on every push to `futa0.5-online` and to a
`release/**` branch: the result card's fit (`finish-fit`, campaign and classic), the result card's
Planet (`endgame-planet`), `performance-lifecycle`, `performance-offline-soak` (six games), `motion-cost`
`screen-motion`, and (2026-12-30) `sound-bank`. They take up to an hour, so they do **not** hold /test back: Publish still waits
for CI alone. Read them before a promote: a red Slow check on the release commit is looked into
first, and the measurements they upload (`slow-*` artifacts: the lifecycle, soak and effect-cost
numbers) are what gets compared with `docs/PERFORMANCE-RELIABILITY-2026-11.md`. GitHub's machines
are slower and noisier than a phone, so the numbers are compared build against build, never against
a figure taken on another machine. `finish-fit`'s third mode (`online`, a real duel on a local
server) is still by hand.

## Cold start on the real /test (2026-11-18)

Two checks, because the real server can be slow or silent in ways a mock is not:

- **`cold-start-slow` / `cold-start-slow-ios` (CI, every push).** The built page against an API
  that behaves like the real server on a bad minute (answers in under 3 s or never): the first guest
  creation, map read and chat read never answer, the next take 1.5 s; the first two wallet reads
  never answer; the first achievements read fails. A fresh visitor must see the Planet within 7 s,
  chat messages within 11 s and the achievements list within 11 s of tapping the Planet, and no
  loading line may stay for more than 10 s in a row. A second visitor first spends 12 s on the main
  menu: then the Planet and chat must show within 1.5 s of the tap and achievements within 2.5 s. WebKit talks to a real local HTTP server;
  Chromium gets the same answers through request interception (over a local HTTP/1.1 server,
  Chrome's six connections per host fill with the silent requests; the real API is HTTP/2).
- **`web/e2e/real-test-smoke.ts` (by hand, after a push has published /test).** Read-only against the
  REAL site and server: a fresh phone visitor (no identity, no cache) opens the Planet, Global chat and
  achievements, and each must show content within 45 s. It creates only the guest every fresh visitor
  gets, marked as test traffic. Run it on /test and on live to compare:

  ```sh
  node --import tsx web/e2e/real-test-smoke.ts
  SMOKE_URL=https://futasaku.com/ node --import tsx web/e2e/real-test-smoke.ts
  ```

  A FAIL prints what was on screen and every request that failed or never answered. When the
  server itself never answers (both sites fail the same way), that is a server matter
  (docs/DEPLOY-ONLINE.md), not a reason to change the page.

Removed as redundant: the seven suites that tested the old `live` (Main) channel this branch never
ships (smoke, painting, overhaul, monkey, emptyturn, fruitcards, propass), the `futa05-preview-build`
workflow (it re-checked and re-built the same commit and nobody used its artifact), and the full
`npm run check` of the locked `futa0.4` branch inside every deploy (~9 minutes, re-testing an unchanged
commit). Stale browser suites written for removed UI were deleted (territory-growth,
territory-resilience, territory-challenge-tap, world-pan); timing probes that are too noisy to gate a
deploy stay as hand-run tools (territory-smooth). On 2026-12-30 every by-hand suite was run: the ones still
about today's game were repaired, and 47 written for screens or rules since changed were removed (they are
in git history).

**The by-hand suites worth running** when you touch their subject: `menu-fit` (every menu size), `pause-panel`,
`replay-offline`, `territory-smooth`, `long-sitting` (memory; `DPR=`, `GAMES=`).
The online ones (`online-invite-flow`, `online-find-opponent-states`, `online-finish-parity`,
`online-turn-gate`, `online-turn-gate-repeat`, `online-polish-edge`, `live-reconnect`) run in Extra.

## Launch checks against the real site (2026-11-23, by hand)

- **`web/e2e/first-two-minutes.ts`**: a stranger's first two minutes on a fresh private phone
  browser (Chromium as a Pixel 7, WebKit as an iPhone 13): no blank screen, the first tap answers within
  2 s, LEVEL 1 is offered within 10 s, no sign-in wall or popup, the lesson says what to do, rotating and
  backgrounding keep the lesson, a reload offers it again, and no console errors.
  `FUTASAKU_REAL_PROJECT=1 FIRST_URL=https://futasaku.com/ node --import tsx web/e2e/first-two-minutes.ts`
  for live (both scripts refuse to touch the real project without `FUTASAKU_REAL_PROJECT=1`).
- **`server/scripts/wave-test.ts`**: N fresh visitors at a steady rate from one network against the
  REAL server (guest, presence, challenges, map, chat), with latency and every failure by status.
  Every guest it creates is test traffic and its ids are written to the result file for deleting.
- Both, and `real-test-smoke.ts`, print or record every guest they create. **WebKit in a cloud
  sandbox does not route requests, so its guest cannot be marked as test traffic from the browser:**
  mark the printed ids afterwards (`update players set is_test = true where id in (...)`).

