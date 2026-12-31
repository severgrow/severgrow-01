# Architecture — where things live and how to add to them

A short map for anyone (human or agent) adding to Futasaku. Rules of play are in `docs/SPEC.md`;
branch and deploy rules are in `AGENTS.md` and `CLAUDE.md`. This file is about **code layout**.
Updated for 0.9 (2026-12-04).

## The map

| Layer | Folder | What belongs there |
| --- | --- | --- |
| **Engine** | `src/engine/` | The rules: legal actions, `apply`, score, results, Sever/Strangle, deal. Pure and deterministic — no `Math.random`, clocks, DOM or I/O. Anything a player can be rewarded or punished for is decided here (see `docs/game/ENGINE-UI-BOUNDARY.md`). |
| Bots, campaign | `src/bots/`, `src/campaign/` | Computer opponents; the campaign's levels and openings. |
| Shared server logic | `src/server-core/`, `server/src/` | Match service, storage adapters, the duel client the web app also imports (`server/src/client.ts`). |
| Edge deploy | `supabase/` | The bundled Edge function (`supabase/functions/duel/bundle.ts` is generated — rebuild, don't hand-edit). |
| Tools | `src/cli/`, `src/sim/`, `src/playtest/` | Command-line tools and simulations (npm scripts). Not part of the web app. |
| **App wiring** | `web/src/main.ts`, `web/src/app/` | Boots the page, owns the match's session state, wires screens and features together. See "main.ts and web/src/app/" below. |
| Platform | `web/src/platform/` | The one place where the website and the phone apps differ (`docs/publish/APPS.md`). |
| Build helpers | `web/build/` | Run by the build, not shipped: page generators, the stylesheet plugin. |
| Release channel | `web/src/channel.ts` | Which build this is (`futa04`, `futa05`, `futa-test`, `live`, `test`), its feature flags, and the storage prefix (see "Storage"). |
| App logic | `web/src/logic/` | Non-visual app behaviour: session, input, saves, settings, guidance, layout maths, motion values (`PINNED` in `motion.ts`). |
| **Presentation** | `web/src/ui/` | Drawing the board, cards, effects, sound. |
| | `web/src/player/` | The Futa04 product look: cockpit, glass surfaces, information, cards, branding. |
| Features | `web/src/replay/`, `web/src/online/` (+ `chat/`, `live/`), `web/src/accounts/`, `web/src/lessons/`, `web/src/feedback/`, `web/src/lab-mode/` | Each is a self-contained feature with its own state, markup and styles. |
| On /test only | `web/src/readable/` | Three cues that make a match easier to read (owner, 2026-12-04): a red ring on a tile the opponent is about to wipe out, one ring on each home as a match opens, and the won board flying to the tile grown from the finish card. One switch, `readableMoves()` in `switch.ts`: on under `/test/` only, off with `?plain` in the address. To remove them, delete the folder, the `readable` lines in `main.ts`, `app/start-game.ts`, `app/online-boot.ts` and `app/step-player.ts`, and the flight lines in `online/endgame-planet.ts` (`web/tests/readable-moves.test.ts` lists them). |
| In the build, hidden on the live address | `web/src/face-down/` | Face Down against the computer (owner, 2026-12-25; `docs/game/FACE-DOWN.md`): `index.ts` is the key and the doorway every visit loads, `stage.ts` (the fights, the last wave, the rules window) is fetched with the first match. The rules are pure in `src/facedown/`; `logic/match-rules.ts` picks them for a match that carries the `faceDown` note, so the engine knows nothing of it. One switch, `FACE_DOWN_LIVE` in `switches.ts`. |
| Live since 2026-12-29 | `web/src/lessons/course.ts`, `web/src/menu/unlocks.ts` | A new player's path (owner, 2026-12-27; `docs/game/SHORT-COURSE.md`): three guided games in place of the ten lessons, and modes that open as you play. The rules of what opens when are pure in `web/src/logic/unlocks.ts`. Switches `SHORT_COURSE_LIVE` and `GRADUAL_MODES_LIVE` in `switches.ts`. |
| In the build, hidden on the live address | `src/ranked/`, `server/src/ranked.ts`, `web/src/ranked/` | Ranked play (`docs/game/RANKED.md`): the rating rules are pure in `src/ranked/`, the server part is deployed, the page part shows on /test only. One switch, `RANKED_LIVE` in `switches.ts`. |
| Live since 2026-12-29 | `web/src/ui/depth/` | The 2.5D board (owner, 2026-12-22): thick tiles, sculpted rocks, homes that stand, one slab under it all. THE TOPS NEVER MOVE: a tile's face stays on its cell and the thickness hangs under it, so taps, targets and effects know nothing about depth. `pieces.ts` says which picture goes where, `data.ts` is generated with the 22 pictures in `web/src/assets/depth/` by `scripts/build-depth.py` (about 15 s; needs numpy, scipy, Pillow). `ui/defaultArtBoard.ts` and the replay's painter (`replay/board-canvas.ts`) draw them. One switch, `DEPTH_LIVE` in `switches.ts`. |
| Live since 2026-12-29 | `web/src/homes/` | The homes' characters (owner, 2026-12-22). `character.ts` plans, pure: a held pose (it leans toward enemy land close by, stands taller in front, sinks behind) and single reactions (a start, a proud stretch, a sigh; the volcano smoulders). `mount.ts` plays them on two wrappers round the home's picture, which only a board with depth has. A home's nature comes from its set's voice (`ui/skin-accent.ts`), so a new set needs nothing here. Nothing loops. |
| Live since 2026-12-29 | `web/src/win-scene/` | A win fills the whole screen with my land before the result card (`plan.ts` pure, `mount.ts` one canvas, drawn once). Switch: `WIN_SCENE_LIVE` in `switches.ts` |
| `/test/` since 2026-12-31 | `web/src/first-games/`, `web/src/lessons/staged.ts`, `web/src/surprises/`, `web/src/menu/shut-door.ts` | The first three games without words, quick hints after them, small surprises, keys that say which level opens them (`docs/game/FIRST-GAMES.md`). Switch: `NEW_START_LIVE` |
| `/test/` since 2026-12-31 | `web/src/win-scene/globe.ts`, `my-land.ts` | The land of a win curls into a planet, with your real tiles when you have some. Switch: `WIN_GLOBE_LIVE` |
| Live since 2026-12-29 | `web/src/descent/` | The menu's globe waits behind PLAY, lands on the board's home hex and is let go of; leaving a match, the globe rises from there (`pad.ts` hands the globe over, `mount.ts` flies it; the flight itself is `dive` in `sphere/planet.ts`). Switch: `DESCENT_LIVE` in `switches.ts` |
| Live since 2026-12-29 | `web/src/card-objects/` | Solid, thick, bowed cards with foil ink (`plan.ts` where the light lies, `mount.ts` tilt / mouse / finger, `tilt-switch.ts` the iPhone's permission; masks from `scripts/build-card-foil.py`). Switch: `CARD_OBJECTS_LIVE` in `switches.ts` |
| Live since 2026-12-29 | `web/src/moments/` | The big moments in the game's own language (owner, 2026-12-20; [`MOMENTS.md`](look/MOMENTS.md)): a Bomb, a Blast and the winning finish throw the tile set's own material, where they used to throw the same sparks in every set. Pure plans (`break.ts`: a Bomb's, a Blast's, a Cut's and the finish's pieces; `closing.ts`: the seconds before a Surround finish; `card.ts`: the result card on a win) and the drawing (`mount.ts`, `mountMoments(hooks)`: one SVG path and one Web Animation a piece, inside the board's shared particle budget). The step player (`app/step-player.ts`) and the finish screen (`app/finish.ts`, through two hooks) call it. Its styles are `moments.css`, every rule under `:root[data-moments]`. One switch, `MOMENTS_LIVE` in `switch.ts`. |
| Live since 2026-12-13 | `web/src/music/` | The game's music (owner, 2026-12-12; [`MUSIC-ENGINE.md`](look/MUSIC-ENGINE.md)): a Music fader in Settings (`mount.ts`; the control is `web/src/ui/fader.ts`), a worker that writes the endless score one 32-second section at a time (`music.worker.ts`), and the player that hands sections to the audio clock with no timers of its own (`player.ts`). One switch, `MUSIC_LIVE` in `switch.ts`. The sound engine (`ui/sound.ts`) only knows it as a `MusicLayer`. |
| Music maths | `src/music/` | Pure, like the engine: keys, the conductor, the synth voices, the room, the record's finish. Used by the game's music and by the Content Studio's clips; the game never imports `src/studio/`. |
| Player-facing words | `src/strings.ts` | Every sentence a player reads. Change copy here, not inline. |

## Adding a feature: the mount pattern

Most features already follow one shape — copy it:

```ts
// web/src/<feature>/mount.ts
export const mountThing = (hooks: { onDone: () => void; reduceMotion: () => boolean }) => {
  // inject this feature's styles once, build its markup, own its state
  return { open, close, isOpen };          // the handle main.ts keeps
};
```

`main.ts` imports `mountThing`, calls it once (lazily if the feature is rarely used), and passes
**callbacks** for whatever it needs from the app. The feature never imports `main.ts`, so there is
no cycle and no hidden coupling. Good examples: `replay/player.ts` (`mountReplay`),
`online/chat/view.ts` (`mountMatchChat`), `online/live/mount.ts` (`mountLive`),
`logic/tutorial-gate.ts` (`mountTutorialGate`).

Put new code in the feature's module, not in `main.ts`. Add to `main.ts` only the lines that wire
the feature in.

## main.ts and web/src/app/

`main.ts` boots the page and owns the match's shared state (session, settings, the live board, the
screen it is on). In 0.9 (2026-12-04) it was split from 13,059 to ~2,400 lines: whole areas moved
unchanged into `web/src/app/`, each mounted at the exact spot its code used to run, so boot order,
listeners and styles did not change.

| Module | What it holds |
| --- | --- |
| `app/shared.ts` | Stateless helpers and types both sides use (`$`, `store`, `HUMAN`/`BOT`, `Ptr`, `DrawUi`). |
| `app/look.ts` | Theme and materials on the page, background spores, splash, logo. |
| `app/campaign-screen.ts` | The campaign map screen. |
| `app/settings-sheet.ts` | The Settings sheet and the Lab entry. |
| `app/lessons.ts` | Levels 1-10, the lessons. |
| `app/layout.ts` | The match layout: safe-area insets, the Draw piles' anchor, side dock, opponent seat, `applyLayout`. |
| `app/match-render.ts` | Drawing the board, controls, tooltip and the Tutorial overlay. |
| `app/bloom-paint.ts` | Painting a Bloom and the board's taps. |
| `app/match-keys.ts` | The match's keys: drag layer, tools, finish keys, share, keyboard. |
| `app/menu-keys.ts` | The menus' keys and the pause menu. |
| `app/finish.ts` | The finish card. |
| `app/anim-player.ts` | The animation player: waits, the pause gate, fast-forward, the juice budget, `pump()`. |
| `app/step-player.ts` | The reveal watchdog and `playStep` (one animation step: draws, grows, throws, cuts). |
| `app/render.ts` | `busy` / `myTurn` / `blocking`, the online session sync, the turn hand-off cue, `render()`. |
| `app/hand.ts` | The hand, the piles and the coach line. |
| `app/input.ts` | The history list, `undoMove`, `cancelSel`, `maybeAutoPlay`, `onCardTap`. |
| `app/bloom-start.ts` | Starting a Bloom: `drawCombo`, `beginBloomKind`. |
| `app/screens.ts` | Screens and the menu: `showScreen`, the Play menu, `layoutMenu`, the sheets. |
| `app/session.ts` | `beginSession`, the deal, the pause read-out. |
| `app/continue-game.ts` | Continuing a saved match. |
| `app/tutorial.ts` | The tutorial, the free-play bulb nudge, entering the campaign. |
| `app/start-game.ts` | The starter ritual and `startGame`. |
| `app/camera-fit.ts` | The test copy's smart camera and the thumb overlap. |
| `app/play.ts` | The coach and playing moves: `afterPlay`, `humanPlay`, the bot. |
| `app/result.ts` | The finish card's Seeds and presenting the result. |
| `app/restart.ts` | Restart. |
| `app/enhancements.ts` | `mountPlayerEnhancements`, the async player modules boot awaits. |
| `app/online-boot.ts` | The online lobby and opening a duel. |
| `app/test-hook.ts` | The read-only browser-test hook, `window.__severgrow`. |
| `app/settings-boot.ts` | The Lab's saved setup and the two one-time settings restores boot runs (`bootLabSettings`). |
| `app/anim-log.ts` | The animation pump's timeline (`animLog`) and the two window listeners that feed it. |
| `app/reveal-gate.ts` | The online reveal gate (`onlineReveal`, `onlineGateShut`) and its "why did my tap do nothing" notice. |
| `app/turn-gate.ts` | Would a tap play my move right now (`tapAvailability`), and the one publication of the turn rim (`syncTurnRim`). |
| `app/home-beat.ts` | One heartbeat on the active home (`beatHome`). |
| `app/account-level.ts` | The account's campaign place: the one read, the foreground re-check, random deals. |
| `app/timing-readout.ts` | The `?debug=timing` readout. |

How an app module is wired:

```ts
// web/src/app/thing.ts
export type ThingHooks = { readonly board: BoardView; readonly settings: Settings; lastBoard: unknown };
export function mountThing(app: ThingHooks) { /* functions only; listeners added here */ return { a, b }; }

// main.ts, where the code used to be:
const { a, b } = mountThing({ board, get settings() { return settings; },
  get lastBoard() { return lastBoard; }, set lastBoard(v) { lastBoard = v; } });
```

- State main.ts reassigns is passed as a **getter** (and a setter where the module writes it), never
  as a value, so the module always sees the live value and keeps no copy.
- An app module never imports `main.ts` (no cycles: `web/tests/import-cycles.test.ts`).
- Tests that read main.ts as text read `mainSource()` (`web/tests/helpers/main-source.ts`): main.ts
  followed by every `app/*.ts`, so a function can move between them without breaking a test.

Still in main.ts (about 2,270 lines since 2026-12-20): the live state two or more modules borrow, the
imports and the mount calls, the lesson state, the account's cached answer (read before the first
menu paint), `save`, `bind`, the sound switch, and the boot sequence around its first `await` (the
menu's first paint, the URL routing, the end-of-game prompts, the quiet prompts). Tests pin the
boot's order by position in main.ts (`menu-first-paint`, `account-clears`, `install-prompt`,
`keep-progress`), so that part stays where its order can be read. State and constants that only one
module used live in that module (2026-12-20), not in main.ts.

Rules that still hold:

- **Don't add new module-level state to `main.ts`.** Keep a feature's state inside its own module.
- **Don't grow `main.ts` with feature code** — use the mount pattern above, or an `app/` module.

## Styles

- `web/src/style.css` is the global and legacy stylesheet; `fonts-futa04.css` the product type.
  Since 2026-12-20 style.css only lists its parts: 27 ordered files under `web/src/styles/`
  (`01-tokens-and-base.css` … `27-stats-glass-and-centred-menus.css`), the former single file cut at
  its section headings and pulled in with `@import` in the same order, so the built stylesheet is the
  same bytes. The order of the parts is the cascade: put a rule in the part it belongs to, and never
  reorder the list. Tests that read the sheet as text use `styleSource()`
  (`web/tests/helpers/style-source.ts`), which is style.css with every part written back in place.
- A feature's styles live **with the feature**, as a CSS string the feature injects once when it
  mounts (e.g. `replay/replay.css` through `replay/replay-css.ts`, `online/online.css`). Scope every
  rule under the feature's own root id (`#replay …`) so it cannot leak to other screens.
- A static stylesheet is a real `.css` file beside its module (`replay/replay.css`), imported as a
  string: `import css from './replay.css?inline'`, then `export const REPLAY_CSS = css`.
  `web/build/inline-css.ts` serves it: the file's exact text in dev and tests, and in the build only
  comments and whitespace removed (no added or dropped vendor prefixes, values unchanged). Source
  tests read the `.css` file. CSS that interpolates a shared value (`${LIGHT_CAPS.alarmMs}`) stays a
  template literal in TypeScript. A module that a `web/e2e/` suite imports directly under tsx
  (e.g. `online/world-planet.ts`) cannot use `?inline`, because tsx has no CSS loader.
- The order styles are injected decides which rule wins a tie. Don't move rules between files, or
  merge two rules for the same selector, without checking the result on screen.
- Beware descendant selectors on SVG: the board nests small `<svg>` windows (strength stones, gold
  frames) inside its own `<svg>`. `.board svg { width: 100% }` reaches those too and breaks them —
  target the outer one with `> svg` (this exact bug shipped in the replay on 2026-10-26).
- Feel and motion values that must not drift are in `PINNED` (`web/src/logic/motion.ts`).

## Storage

`channel.ts` patches `Storage.prototype` when it loads: every `getItem`/`setItem`/`removeItem` on
`localStorage` and `sessionStorage` gets the channel's prefix (`futa05:`, `main2:`, `futa-test:` …).
That is how the live game, its previews and test copies keep separate saves on one domain — every
player's progress is stored under those names.

- Keep save keys as they are (`severgrow.*` and the rest); the prefix is added for you.
- `channel.ts` must be loaded **once**: a second copy would prefix twice and "lose" every save.
- Only the three item methods are prefixed; `key()`, `length` and `clear()` see raw names. Nothing
  uses them today — don't start without reading the contract tests.
- For new code, prefer the `KeyValue` interface (`browserStorage()` from `server/src/client.ts`) over
  calling `localStorage` directly; it makes a later move away from the global patch possible.
- The full contract is pinned by `web/tests/channel-policy.test.ts` and
  `web/tests/storage-prefix-contract.test.ts`.

## 0.81 presentation boundaries

`BoardView` retains tile SVG nodes by key and visual signature (owner, strength, home and material
readiness). Gold frames, owner contours and top-rank halos have separate invalidation. `setup()`
clears these caches when geometry/materials change. Never cache authoritative rules in a renderer.
`WorldLayer.dispose()` cancels queued work and invalidates asynchronous image publication; call it
before replacing the layer. Old canvases and texture URLs must not survive a replacement board.

Small shared parts to reuse rather than rebuild (owner, 2026-12-13): `ui/seg.ts` (`syncSeg`) paints a
row of choice buttons in place; `ui/counter-drum.ts` (`renderCounterDrum`) rolls any number in running
text; `ui/dealt-keys.ts` deals a sheet's keys (`data-ix-deal`); `onSurfaceEnter` in
`ui/interface-motion.ts` tells a module that a surface has arrived.

How a part sits in the light is one small kit, `ui/light-kit.css` (owner, 2026-12-13; loaded by
`polish-075.css`, so the live game only): `--lk-raise-1/2` (raised), `--lk-pressed`, `--lk-well`
(recessed), `--lk-ink` / `--lk-ink-title` (printed words), `--lk-lamp` (words that glow) and
`--lk-sheen` (a key's body). A new key, field or title takes one of these; it does not write its own
shadow. `web/tests/light-kit.test.ts` keeps the kit a still picture with one light, above.

Use `ui/dom-update.ts` for frequently published root data/style values: unchanged root attributes
wake observers and can invalidate inherited styles across the game. Keep layout reads out of
intermediate board writes. The product cockpit does not consume the legacy `.corner` measurements.

Match Intel's paired counts and move attribution are relative to `view.player`. Its public model
never shows the other seat's private deck draw. The online adapter already normalises seats, but
direct model callers must be safe too. Compatibility copy conversion must exclude player content.
`git show 515fbc6c:docs/history/FOUNDATION-0.81.md` (retired in 0.9) records that pass's checkpoint and evidence.

## The Planet (Territory): world-view.ts and web/src/online/world/

`online/world-view.ts` is THE PLANET's view: it owns the view's live state (camera, selection, the
world it last painted, timers) and the order things happen in. In 0.9 pass 2 (2026-12-04) its larger
areas moved unchanged into parts under `online/world/`:

| Part | What it holds |
| --- | --- |
| `world/geometry.ts` | Pure maths: the hex grid in world units, the camera box and its rules, screen mapping, the panel crop. No state. |
| `world/map-paint.ts` | Painting: hands the map to the globe on the Planet build; builds the flat SVG world otherwise. |
| `world/map-gestures.ts` | Pan, pinch, wheel, tap and double tap on the flat SVG map (the globe owns its own input). |
| `world/tile-bar.ts` | Selecting a tile and the keys under it (grow, sell, challenge, profile, sign in). |
| `world/panes.ts` | MENU's key row and its one window (ranking, achievements). |
| `world/challenges.ts` | The challenge layer on the map and the rail of challenge chips. |
| `world/challenge-sheet.ts` | The one challenge dialog and its once-a-second clock while it is up. |

A part keeps its own code and state and borrows everything else through the view's `lend` accessors
(getters, so it never holds a copy). Tests that read the view as text use `worldViewSource()`, which
reads world-view.ts followed by every part. The performance rules in
`docs/PERFORMANCE-RELIABILITY-2026-11.md` apply to the parts exactly as to the view.

## The online lobby: lobby-ui.ts and web/src/online/lobby/

`online/lobby-ui.ts` is the online lobby's mount (`installOnlineLobby(hooks)`): it owns the lobby's
live state (identity, the match list, the waiting invite, the parked search) and the order things
happen in: showing a screen, the menu pass, search, join, polling. On 2026-12-20 its self-contained
areas moved unchanged into parts under `online/lobby/`:

| Part | What it holds |
| --- | --- |
| `lobby/copy.ts` | The online screens' words, written on every open. |
| `lobby/menu-key.ts` | The main menu's PLAY ONLINE key: its words and the count of matches waiting for my move. |
| `lobby/match-list.ts` | "Your matches": the disclosure and its rows. |
| `lobby/pending-key.ts` | The pending face of the key a find / create / join came from. |
| `lobby/looking.ts` | The "Looking for opponent" line on the board, and its CSS. |
| `lobby/matched-prompt.ts` | The "Opponent found" prompt inside a computer game. |
| `lobby/invite-share.ts` | Share, copy link ("Copied" on the key) and copy code on the waiting screen. |
| `lobby/world-invitation.ts` | The one invitation to the Planet at the first 100 Seeds. |

A part is a `mountX(lobby)` / `createX()` function that keeps only its own state; what the lobby
reassigns (`matches`, `waiting`, `pendingMatched`, …) is lent through getters, never copied. Tests
that read the lobby as text use `lobbyUiSource()` (`web/tests/helpers/lobby-source.ts`): lobby-ui.ts
followed by every part.

## Working in parallel

- One branch per piece of work, ideally in its own `git worktree`; never work in another agent's
  checkout or discard its uncommitted changes.
- Keep diffs small and focused; avoid reformatting or renaming as a side effect.
- No runtime import cycles: `web/tests/import-cycles.test.ts` fails if two modules import each
  other (type-only imports are fine).
- `main.ts`, `src/strings.ts` and `style.css` are the shared hot spots — touch them as little as
  possible and mention it in your commit message.

## Tests to run

- Always: `npm run check` (typecheck + every unit test).
- Product build: `CHANNEL=futa04 npm run web:build && node scripts/check-channel-assets.mjs`.
- UI changes: the matching `web/e2e/*.ts` browser suite(s). CI runs the browser matrix in
  `.github/workflows/ci.yml` (including `course-robust`, `cut-severe`, `futa04-motion`); the live deploy
  waits for it.
- Server changes that touch the database: the real-Postgres suites
  (`server/tests/*postgres*.integration.test.ts`) run on two throwaway, offline databases:
  `bash scripts/throwaway-db.sh up` (needs Docker), then `down`. CI runs them in
  `.github/workflows/database.yml`. Never point them at the real project.
- Engine changes: `tests/engine/`, `tests/determinism/` and the bot/campaign simulations in `tests/`
  must give identical results for the same seeds — never regenerate an expected result to make a
  test pass.
