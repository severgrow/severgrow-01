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

Server note: `/test/` shares the LIVE server. 0.9's server change is one function written a new way with
the same behaviour (reading an environment variable), so going back needs nothing on the server.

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

### 4. Guard rails added

- **No orphan modules** (`web/tests/no-orphan-modules.test.ts`): every file in `web/src` must be
  loaded by a page (the game, art lab, Content Studio or clip maker). A file kept alive only by its own
  test now fails the run. Four palette and audit reference files are allowed, each with its reason.

### 6. The app backbone

- `web/src/platform/platform.ts` is the one place where the website and a future app differ: it knows
  web / iPhone / Android, which address to share invites from, and whether the offline cache may run.
  The invite links already go through it.
- The server accepts the iPhone app's origin (`capacitor://localhost`) when it is listed in
  `CORS_ORIGINS`. It is not listed by default, so nothing changes on the live server.
- [`APPS.md`](APPS.md) is the plan for the iPhone and Android apps: what is ready, the nine steps,
  and the decisions that are the owner's.
