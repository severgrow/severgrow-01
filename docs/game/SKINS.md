# Skins: eight picture sets, the contrast rule, no owner frame

Owner decisions, 2026-11-20, rewritten 2026-12-03 ("SKINS. we finish skins"). **Live since 0.9**
(owner, 2026-12-08: "promote /test (including skins but NOT the experiments)"): futasaku.com and
/test/ show the same picker, boards and eight-set planet. They were /test only from 2026-11-23 until
then; `SKINS_LIVE` in `web/src/switches.ts` is the one switch that takes them back.

## The eight skins, plus Colour

| Picker name | Id (wire value) | Sheet | Home |
| --- | --- | --- | --- |
| Colour (Slab) | `colour` | plain owner colour, planet only | — |
| Garden | `forest` | `art/forest-ash/source/forest.webp` | `home-tree` |
| Volcano | `ash` | `ash.webp` | `home-volcano` |
| Ocean | `water` | `water.webp` | `home-whirlpool` |
| Toxic | `toxic` | `toxic.webp` | `home-reactor` |
| Cap | `cap` | `cap.webp` (glowing mushrooms) | `home-cap` |
| Dune | `dune` | `dune.webp` (desert) | `home-dune` |
| Sakura | `sakura` | `sakura.webp` (blossom) | `home-sakura` |
| Void | `void` | `void.webp` (cosmic) | `home-void` |

The first four ids keep their old names on the wire (saves, the account column, old answers); only the
player-facing names changed (owner: "change forest to Garden, ash to Volcano, Water to Ocean, and keep
Toxic toxic"). Ids, names and base colours live in `web/src/ui/skin-ids.ts` (`SKIN_IDS`, `SKIN_NAMES`,
`SKIN_BASE_COLOUR`), which is `TERRITORY_IDS` from `web/src/ui/forestAsh.ts`. Do not add a second list.

**Removed (2026-12-03):** Kingdom, Dungeon and the six CSS recipes (Console, Voxel, Brushed, Carrara,
Nero, Hypnosis), with their painter (`tileSkins.ts`, `tileSkinArt.ts`). A stored choice naming one falls
back to the product look through `normaliseSkinChoice`. Migration 0036 maps a stored kingdom to forest
and dungeon to ash.

## One kind of skin: a picture set

Every skin is nine grounds and a home, cut from a 2 × 5 sheet by `scripts/build-forest-ash.py`
(`python3 scripts/build-forest-ash.py`, about 5 minutes; afterwards run
`git checkout web/src/assets/forest-ash/bg-*-ground.webp`, which it re-encodes byte-differently).
The board paints every set through `setFaSides` with the same rules as the first four: all nine
grounds used, never two alike next door, home over everything.

**The board with depth** (owner, 2026-12-22; live since 2026-12-29) is sculpted from those same pictures by
`scripts/build-depth.py` (about 15 s): one wall and one home a set. For a new set add its home to
`HOME`; if the home stands on its tile, trace it once in `STANDS`; then run the script and
`web/tests/depth-board.test.ts`, which checks that nothing reaches a neighbour's number. The sand
storm's crown is painted by `scripts/storm_crown.py` (owner: "the top of the storm looks fractured").

The four new sheets are painted on a dark background, so they are cut differently (`DARK_SHEETS`):

- **Keyed, not thresholded** (`key_dark`): alpha from the distance to the measured background colour,
  the colour un-mixed from it, enclosed holes kept solid — no black fringe on a tile's top.
- **Stretched to a regular hex** (`body_squash`, `stretch_v`): the painted hexes are slightly squashed;
  each tile is stretched vertically until its body is a true hex (owner: "stretch it if needed").
- **Fitted per tile** on its lower part (`fit_iou(lower=True)`), falling back to the sheet's median
  size when a fit is off by more than 6%.
- **Solid body** (`solid_body`): the hex interior is solid from 2.5 px inside the edge; slivers that
  poke < 8% of R past the edge are trimmed, so they are not mistaken for overhang.
- **Overhang traced** (`spill`, `reach`): art that rises above the hex (mushroom caps, a sand plume,
  a nebula, every home) gets an outline, and the legal-tile highlights of the cells above are masked
  by it. It only ever reaches the three cells ABOVE (`n`, `ne`, `nw`). Pinned by
  `web/tests/skin-sets.test.ts`.

## The contrast rule

`web/src/ui/skin-contrast.ts` is the whole rule. It is a fixed table of four mutual pairs:

```
forest ↔ ash      (Garden ↔ Volcano)
water  ↔ toxic    (Ocean  ↔ Toxic)
cap    ↔ sakura
dune   ↔ void
```

`contrastPartner(skin)` returns the partner. `resolveSeatSkins(mine, theirs)` returns
`{ mine, theirs }` unchanged when the two differ, and `{ mine, theirs: contrastPartner(theirs) }`
when they collide. Only a collision changes the opponent's appearance; your own tiles never change.
The exhaustive proof is `web/tests/skin-contrast.test.ts` (all 8 × 8 combinations, plus totality,
involution and symmetry).

## The practice opponent: a random set

Owner, 2026-12-03: "have the practice give opponent a random skin (except for void - that's a special
one)". A practice game's computer opponent wears one of the other sets, never Void and never yours
(`web/src/ui/practice-skin.ts`). The game's seed decides, so a resumed game keeps its opponent and
nothing reads a clock. `main.ts` hands the seed over in `beginSession` for a practice game only;
campaign, tutorials and watched games keep the rival rule. Only where skins are on (a signed-in
account, on either address since 0.9); guests keep Garden against Volcano. Pinned by
`web/tests/practice-skin.test.ts`.

## The choice model (two axes)

`web/src/ui/skinChoice.ts`:

```ts
type SkinChoice = {
  mine: PlanetSkin;            // SkinId | 'colour'
  theirs: PlanetSkin;
  mineGame: GameSkin | null;   // SkinId only; null = a colour planet with no match skin yet
  theirsGame: GameSkin | null;
  background: BackgroundId;    // independent backdrop
};
```

- **A real skin is one tap for both.** `chooseSkin({ mine: 'sakura' })` sets the planet and the
  match. `chooseSkin({ mineGame: 'dune' })` (the picker's MATCH row) sets only the match.
- **Colour is planet-only.** `chooseSkin({ mine: 'colour' })` keeps the existing match skin; the
  picker's Done passes an explicit `mineGame: null` so a fresh match skin must be chosen. With no
  match skin, `mineGame` is `null` and the picker keeps the required second step visible. Painting
  still resolves a valid board skin through `gameSkinFor()`.
- **One normaliser.** `normaliseSkinChoice(input, base)` is the only code that coerces: unknown
  values fall back, a real planet with a missing game follows the planet (old saves), a valid game
  is kept (match row), `game` is never `'colour'`, and a corrupt background falls back.
- **Back-compat.** The old stored shape `{ mine, theirs, background }` loads with the game
  appearance derived from the planet, so a saved Water/Toxic board looks exactly as it did.
- **Default unchanged.** With nothing stored, `DEFAULT_SKIN` is Forest against Ash on slate —
  the board this game ships. Pinned by `web/tests/skin-choice-model.test.ts`.

## The planet: the pictures alone, joined, overhang included

Owner, 2026-12-03: "make them work on the planet - but without using the colour frame we use now. so
just the plain tiles, no home tiles on the planet"; then "try to respect the tiles spills even on the
planet", "don't have the black contour between tiles if possible - make them all connect" and "the
planet always have a orentation so the tiles are flat side up ... they be like in the provided art".
For **every** skin:

- a skinned planet tile is its ground picture alone: no tint, no inner rim, no outline (the 2026-11-20
  rim and `ui/owner-rim.ts` are gone);
- skinned tiles JOIN: no dark seam, no edge chamfer and no per-tile tone between them, so pictures run
  into each other as on the board (this replaces the 2026-11-16 frontier groove). Plain ground keeps
  its seams;
- each TERRITORY is contoured in thin black (owner, 2026-12-03: "connected tiles connect, but add a
  small black outline to each territory - so each player is contoured slightly. just black"): only
  along a side where the ground changes (another player, even one wearing the same skin, free land,
  the unknown), a fixed slight width on screen at any zoom, never the owner's colour. A rising
  overhang is drawn over it, as on the board. It is measured to whole sides with rounded ends in the
  picture's own hexagon (`sideDistance` in `renderer.ts`; each vertex carries its tile's border
  sides in picture order, `tile-face.ts pictureSides`), so it turns every corner in one piece
  (owner, same day: "the sharp edges could be connected better");
- the sheets' own edge shading is LIFTED in the planet pictures (`EDGE_LIFT` in
  `scripts/build-planet-tiles.py`): the art darkens toward its sides (Garden, Volcano, Ocean 10-15%,
  Toxic nearly 40%), which framed each tile on the board but read as a faint seam inside one territory
  on the planet. Measured after: every set's edge within 1-4% of just inside it. The board is
  untouched;
- the overhang wears the ground's own grain at the same points, so the art carries on from its tile
  with no change of texture; it all but steps aside over the SELECTED tile, so the tile you tapped
  shows whole; and it is not drawn at all when tiles are tiny on screen (`OVERHANG_MIN_TILE_PX`);
- the selection ring on a skinned tile has a soft dark band inside it, so it reads on a light
  picture (Dune, Sakura);
- the planet never shows a home picture;
- **every picture fits its tile exactly, on the flat map's lattice** (owner, 2026-12-03, after a
  screenshot of checkered edges: "everything has to look beautiful"). Planet hexagons are irregular
  (about two in three poke up to 2 board units past a regular hex), so a picture laid on a fixed
  north frame sampled past its own art. Now `latticePicture` (`web/src/sphere/tile-face.ts`) pins the
  picture's six corners to the tile's six real corners, chosen by the flat map
  (`geometry.ts latticeMap`): picture corner k is the corner the tile shares with its flat neighbours
  k and k+1. The picture is warped one sector at a time, so neighbouring pictures meet corner to
  corner and every tile, however irregular, shows its full picture and nothing else. Pentagons keep
  the old frame (they are never skinned);
- the ground pictures in the atlas are FILLED: the hex art is grown outward into the whole cell and
  saved opaque, so even a filtered sample at the very edge reads picture, never a transparent or
  black margin;
- every tile wears its picture as drawn, flat side up: the view lands with the tile's picture-up
  (its flat north-west neighbour, `latticeUp`) straight up, with reduced motion too (`landingRoll` in
  `web/src/sphere/planet.ts`). Measured: lean under 0.002 rad at home and on a far tile;
- the planet reads the 4 × 2 atlas `planet-all-8.webp` (2048 × 1024, `scripts/build-planet-tiles.py`)
  on both addresses since 0.9. The 2 × 2 `planet-all.webp` (frozen: the script rewrites it only with
  `--live`) is what a build with `SKINS_LIVE` off reads on the live address, where `planetSkinFor`
  never hands it a newer id.

**The overhang** (wherever skins are on). The ground tiles whose art rises over their hex (today Cap 02, Dune 01,
02, 08, Sakura 02, 05, 07, Void 02) get a slot in `planet-spill-8.webp` (1024 × 512, slots listed in
the generated `web/src/ui/planetSpillData.ts`): the art outside the hex, plus a thin strip of the
tile's own edge where real art crosses it, so it joins seamlessly. Only real rising art counts: a
piece must rise at least `PLANET_SPILL_MIN_RISE` (3) board units and be 50 pixels or more, so
hairlines and specks of the dark sheet are dropped (that is why Void 04 no longer has a slot).
`web/src/sphere/overhang.ts` lays it over the tiles above, after the ground, with the SAME
sector-by-sector fit as the ground picture (each of the three upper sectors extended outward), so the
art above a side lines up with the art below it on any tile, at exactly the ground's scale. Lower
tiles cover upper ones (the board's rule): tiles are drawn in order of their height on the flat map
along the picture's up, which holds everywhere except along the map's seams round the 12 pentagons
(under 2% of neighbouring pairs, pinned by the tests). It is built only when that atlas arrives (never where skins are off), a
quad without an overhang is dropped before any pixel is shaded, and the settled planet still draws no
frame and uploads no texture.

Pinned by `web/tests/planet-skin.test.ts`, `web/tests/planet-overhang.test.ts` and
`web/e2e/planet-skins.ts` (pixels, overhang count, rest).

## The picker

- The key and window title are **SKINS** (`ONLINE.worldSkins`).
- Two tile rows make the two appearances distinct:
  - **On the planet** — the eight real skins; the current one is marked, and the
    row states its value (`Land: Sakura`).
  - **In a match** — the eight real skins; its value (`Tiles: Dune`) and its own mark.
- A guest sees only the **Colour** tile and a “Sign in to choose a skin.” line.
- Choosing **Colour** opens the twenty-colour picker in a dark-glass sheet over the pane (the
  established sheet material and `enterSurface`/`exitSurface` motion). **Done** commits the colour
  planet AND clears the match skin, so the MATCH row becomes a real required next step: the group
  glows, the line “Now pick how your tiles look in a match.” appears, no match tile is marked, and
  focus moves to the first one. That state is stored, so it survives a reload. A cancel (scrim,
  close, Escape) restores the previous planet AND match appearance exactly.
- The board backdrop keeps its own small row. Targets are 44 px+, every tile is a native button
  with `aria-pressed`, the sheet is a labelled `role="dialog"`, Escape closes the sheet first, and
  Tab is trapped inside it.

## Unlock

`skinPickerVisible()` in `web/src/ui/skinChoice.ts` is now **signed-in account**, not the owner's
nickname. To narrow it again, replace the body with `signedInNickname() === SKIN_PICKER_ADMIN`.
Guests are pinned to the product board and never spend a server request on a skin.

**A guest still gets the Colour tile.** The twenty owner colours are not skins and were always
everyone's; the pane is built for every player, the Colour tile opens the colour sheet for everyone,
and every real skin (the match row and the board row) is hidden until an account signs in, with one
quiet line saying why.

## The server's `skin` column

Migration `server/migrations/0036_cap_dune_sakura_void_skins.sql` widens the column's check to the
eight ids (`WORLD_SKIN_IDS` in `server/src/seeds/types.ts`); the edge bundle
`supabase/functions/duel/bundle.ts` is rebuilt with it. **The owner deploys both**
(docs/DEPLOY-ONLINE.md). Until then the live server refuses Cap, Dune, Sakura and Void, and the page
copes:

- a refused save of a new id keeps the choice on this device (`isNewSkinId`, `savePlanetSkin`);
- `adoptServerSkin` never overwrites a local new-set choice with the server's older answer.

**Online follow-up (not in this change):** carry both seats' game skins into a live duel so the
contrast rule can run online.

## Ownership (server)

Owner, 2026-12-03: **"Build now, switch on with payments."** The server knows which sets each player
owns, but nothing is refused until the switch is turned on. This covers the **online + Planet** skin
only (the saved Planet/claim skin, `POST /v1/world/skin`). Campaign and practice skin use is client
side and not covered here.

**Who owns what** (`WorldEconomyService.ownedSkins`, `server/src/seeds/service.ts`):

- **Garden (`forest`) and Volcano (`ash`) are free for everyone**, always, with no row
  (`FREE_SKIN_IDS` in `server/src/seeds/types.ts`).
- **Earned sets (owner, 2026-12-03): Dune at level 30, Ocean at 60, Void at 100.** Owned once the
  server's OWN verified campaign record (`campaignHighestLevel`, the first-clear receipts) reaches
  that level (`CAMPAIGN_SKIN_LEVELS`). The client is never trusted for this. **Void is never sold.**
- **Sold sets: Sakura, Toxic, Cap, £5.99 each** (`SKINS_FOR_SALE`; owner, 2026-12-03; seller of record: Paddle; draft terms in `docs/game/SKINS-SALES-TERMS-DRAFT.md`). Owned through a row in
  `player_skin_ownership` (migration `server/migrations/0037_skin_ownership.sql`): `player_id`,
  `skin_id`, `source` (`purchase` | `campaign` | `grant`), `granted_at`; primary key
  `(player_id, skin_id)`; RLS on, `anon` and `authenticated` revoked. There is no checkout yet
  (next step: Paddle), so today rows only come from the owner's grant. A row also opens an earned
  set early.
- **A guest's sets follow them into an account** (`server/src/accounts/merge.ts`): the merge copies
  the guest's rows to the account, then deletes them, inside the same transaction. Before 0037 it
  does nothing. Buying will need an account.

**The switch:** Edge secret / env var `SKIN_OWNERSHIP_ENFORCED`. Unset (the default) or anything but
`1` / `true` / `on` / `yes` = **off**.

- **Off (today):** every save behaves exactly as before. A save of a set the player does not own is
  accepted and only logged as `SKIN_NOT_OWNED_ACCEPTED player:<id> skin:<id>` in the Edge logs (and
  counted). If the ownership read fails, the save still goes through.
- **On:** a save of an unowned set is refused with `SKIN_NOT_OWNED` (HTTP 403, "You do not own this
  skin yet."); the old choice stays. An unknown id is still `INVALID_REQUEST` first.

**Read endpoint** (signed-in token, the token's own player only):

```
GET /v1/world/skins/owned
→ 200 { "ok": true, "owned": ["forest", "ash", ...], "enforced": false }
```

`owned` is in catalogue order. A server without the route answers 404; the page must treat that as
"not enforced" (`DuelClient.ownedWorldSkins` returns `null` for it). A database without 0037 reads as
"free sets (+ the earned sets the campaign record reaches) only", never an error.

**Granting a set (owner).** Admin API, same admin check as every `/v1/admin/*` route
(`ADMIN_PLAYER_IDS`), audited as `skin.grant`, idempotent:

```
POST /v1/admin/players/<player uuid>/skins
{ "skin": "sakura", "reason": "launch thank-you" }
→ 200 { "ok": true, "playerId": "…", "skin": "sakura", "granted": true, "serverNow": … }
```

`granted: false` means they already owned it (nothing written, no second audit row). Garden/Volcano
and unknown ids are refused (400); an unknown player is 404; before 0037 it answers
`SKIN_MIGRATION_PENDING`. Or by hand in the SQL editor:

```sql
insert into player_skin_ownership (player_id, skin_id, source, granted_at)
values ('<player uuid>', 'sakura', 'grant', (extract(epoch from now()) * 1000)::bigint)
on conflict do nothing;
-- take one back:
delete from player_skin_ownership where player_id = '<player uuid>' and skin_id = 'sakura';
```

**Before switching on (with payments):**

- Players who already saved a paid set keep showing it on the Planet; only a NEW save is checked.
  Decide whether to grant those sets, or reset those choices, before flipping the switch.
- The picker reads `/v1/world/skins/owned` (`connectSkinSwitch`) and locks every set you do not
  own, enforced or not. The switch only decides whether the SERVER refuses a save. To switch it
  on: set `SKIN_OWNERSHIP_ENFORCED=1` and redeploy so a fresh isolate reads it.
- Online matches do not yet check ownership of the match set; add that with payments.

Tests: `server/tests/skin-ownership-server.test.ts`.

## Campaign sets, locks, unlock moment and feel (owner, 2026-12-03)

**Which sets you wear in the campaign** (`web/src/player/opponent-skin.ts`, `CAMPAIGN_SKIN_CHAPTERS`).
The chapter pair wins over the picker while a campaign level is played:

| Levels | You | Opponent | Earned at the chapter's last level |
| --- | --- | --- | --- |
| 1–10 | Garden | Volcano | (Volcano is free) |
| 11–20 | Volcano | Garden | — |
| 21–30 | Sakura | Dune | **Dune** |
| 31–40 | Dune | Sakura | — (Sakura is sold) |
| 41–50 | Ocean | Toxic | — (Toxic is sold) |
| 51–60 | Toxic | Ocean | **Ocean** |
| 61–70 | Cap | random | — |
| 71–80 | random | Cap | — (Cap is sold) |
| 81–90 | Dune | Void | — |
| 91–100 | random | Void | **Void** |

"Random" is fixed per level (a hash of the level number), never Void and never the other side.

**The rule (owner, 2026-12-03: "I wanna give 2 or 3 for progression and the rest to be sold").**
Free: Garden and Volcano. Earned in the campaign: Dune (level 30), Ocean (60), Void (100, never sold).
Sold: Sakura, Toxic and Cap. A sold set is still worn inside its campaign chapters; playing it there
does not unlock it. The single list is `FREE_SKINS` / `EARNED_SKIN_LEVEL` / `SKINS_FOR_SALE` in
`web/src/ui/skin-ids.ts`, mirrored by `server/src/seeds/types.ts`; a test keeps the two equal.

**Who may wear what** (`ownsSkin` in `web/src/ui/skinChoice.ts`): a free set, an earned set whose
level you cleared (this device's clears, or the server's verified record), or a set the server lists
as owned. The same rule holds on the planet and in a match. Locked tiles in the picker are dimmed
with a padlock, `aria-disabled`, and ignore taps (`data-lock="campaign"` or `"paid"`); the tile's
small line says how to get it: "Level 60" or "Coming soon". A stored pick that is locked shows as
Garden. The old "everyone owns every set" switch (`setSkinsAllOwned`) is off and kept only for tests.

**The unlock moment** (`web/src/player/skin-unlock.ts`): after the finish card of the level that earns
a set, its home picture rises on a dark veil with an amber glow and a soft sound, then fades after
2.4 s or on any tap or key. No words. Reduced motion shows it still.

**Profile:** a "Skin" row shows the set you wear (accounts with skins on only).

**Planet homes:** each skinned player's home picture stands on the middle of their largest
holding (`homesOf` in `web/src/sphere/ground.ts`, atlas `planet-homes-8.webp`, drawn with the
overhang program at every zoom). Plain-colour land has none.

**Board edge in a match:** the same as the live address, skins or not (owner, 2026-12-03: "make it
the same - no outline"): the live recessed territory edge (polish-075.css), under the board's spill
mask wherever an overhang (a Sakura canopy, an Ocean crest) lies over it. The crisp black territory
contour is the planet's alone.

**Feel** (`web/src/ui/skin-feel.ts`, `skin-accent.ts`; owner, 2026-12-03: "a bit smaller and lower
the capacity so it's not trying to be too loud"): each set's own landing particles (at most 5, three
quarters of their first size, reaching 80% as far, never fully opaque; one Web Animation each,
removed when done; lit by shared gradients, no blur or filter), a very quiet seeded sound accent
(gain 0.2), and both sides' pictures decoded before the deal (capped at 600 ms).

**Final board:** the finish card's small board wears the two sets that were played
(`web/src/ui/skin-ink.ts`): Garden against Ocean ends green against blue. Garden and Volcano are the
board's own colours, so the live look is unchanged.

**The cut's number:** one form for the game and the Content Studio (`web/src/ui/cut-number.ts`):
the game's numerals, small (15 px, 18 px for a Big/Huge cut), never a line under them.

**Content Studio clips:** you are always Garden; each clip's opponent is a random set (never Void),
fixed by the clip's seed (`clipOpponentSkin`).

## A new set's feel: three lines, and the big moments come free (owner, 2026-12-21)

Owner: "i want to be able to easily add new skins". For how a set FEELS, a new set says three things
about itself, each one line in a table the type checker will name if it is missing:

| What | Where | For example |
| --- | --- | --- |
| its material: a shape, three colours, how it moves when a tile lands | `SKIN_FEEL` in `web/src/ui/skin-feel.ts` (reuse one of the drawn shapes, or add one to `SHAPES`) | snowflakes that drift down |
| its ink: the one colour it is remembered by | `SKIN_INK` in `web/src/ui/skin-ink.ts` | `#cfe8ff` |
| its quiet sound accent | `BY_SET` in `web/src/ui/skin-accent.ts` (one of `ACCENT_KINDS`) | `chime` |

Nothing else. The big moments ([`MOMENTS.md`](../look/MOMENTS.md): Bomb, Blast, the winning finish, a Bloom's
closing flash) read a set only through those three tables and keep no table of their own that a new
set must fill in (pinned by `web/tests/moments-break.test.ts`). A new set's break is worked out from
how its tiles land: what rises on landing rises, what falls falls. `BREAK_NATURE` in
`web/src/moments/break.ts` holds the eight breaks tuned by eye and is optional polish.

## Verifying

```sh
npm run typecheck
npx vitest run web/tests/skin-sets.test.ts web/tests/skin-catalogue.test.ts \
  web/tests/skin-contrast.test.ts web/tests/skin-choice-model.test.ts web/tests/planet-skin.test.ts \
  web/tests/planet-overhang.test.ts \
  web/tests/skin-picker-gate.test.ts web/tests/skin-picker-gate-live.test.ts \
  web/tests/opponent-skin.test.ts web/tests/skin-locks.test.ts web/tests/skin-unlock.test.ts \
  web/tests/planet-homes.test.ts web/tests/board-skin-contour.test.ts web/tests/skin-feel.test.ts web/tests/skin-ink.test.ts web/tests/cut-number.test.ts \
  server/tests/tile-skins-server.test.ts server/tests/skin-ownership-server.test.ts
CHANNEL=futa04 npm run web:build && CHANNEL=futa04 node scripts/check-channel-assets.mjs
```

Browser proof: `node --import tsx web/e2e/futa04-skins-picker.ts` (retired; in git history), `web/e2e/planet-skins.ts` and
`web/e2e/live-leak.ts`.
