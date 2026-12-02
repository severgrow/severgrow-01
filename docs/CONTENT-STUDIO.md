# Content Studio — real games as finished vertical videos

A hidden, owner-only tool at **`/content/`** (futasaku.com/content once promoted; futasaku.com/test/content
on the test copy). Open it, press **Generate**, download MP4s that can be posted as they are: no
editing, no extra music, no text to add. It is a marketing tool, not a game mode. The older
single-format [Clip Studio](CLIP-STUDIO.md) (`/clip/`) is left as it was.

## The one rule

Every clip shows real gameplay: a real position reached by legal moves, the game's own board,
cards, LED lettering and sounds, and the correct answer. It is louder than the game (camera, timing,
effects) but never fake. No move that cannot happen, no feature the game does not have, nothing that
is only on /test (no skins, no experimental modes), no ranking or review claims.

Three owner directions from 2026-12-02 are part of that rule and are held by tests:

- **No "puzzle".** The game has no puzzle mode, so no clip, caption or page text promises one. The
  series is numbered on the small display ("NO.014").
- **A stranger's words.** Viewers do not know what a Bloom or a Blast is. The display never names a
  move; it counts what was just watched ("3 PLACED. 9 WIPED OUT."). The how-to clip teaches the game
  in plain words (match cards, place tiles, bomb theirs).
- **FUTASAKU.COM covers nothing.** The site's name has a row of its own under the board. The frame is
  built on one centre line; the score and the series number are twin displays mirrored about it.

## How it is built

| Part | Where | What it is |
| --- | --- | --- |
| Moments | `src/studio/moments.ts`, `finder.ts` | Hard bots (8 and 9) play each other on the Practice board and campaign boards 11-70. Every position is scored; the kinds are: one clear best move, big Blast / Bloom / Bomb, gold chain, comeback, last-card finish, near miss, full flip, and "a Bloom and a Blast in one turn" (the explainer). Each has a satisfaction score (swing, tiles changed, gold, readability, surprise, run-up) and a difficulty (how many wrong moves look plausible). |
| Library | `web/studio-data/moments.json` | The best of each kind, as seed + action log + key move. Only the studio's own build reads it. |
| Scripts | `src/studio/script.ts` | One timeline per format, at millisecond times, on real engine states only. Pure. |
| Planner, post kit | `src/studio/planner.ts`, `postkit.ts`, `extras.ts` | Generate a week, the posting log, "what's working", captions, hashtags, tracked links, the posting calendar, the runway. Pure. |
| Sound maths | `src/studio/loudness.ts`, `zip.ts` | BS.1770 loudness, a look-ahead limiter, WAV and ZIP writers. Pure. |
| Board capture | `web/src/studio/capture.ts`, `raster.ts` | The game's own `BoardView`, with the live 0.75 finish and the `#board` rules, is drawn off-screen and photographed. The capture is pixel-identical to the live board. A clip animates between photographs of real states; it never draws a tile itself. |
| Painter | `web/src/studio/render.ts` | `drawFrame(script, art, t)`: one 1080 x 1920 frame for one time. No clock, no state between calls. |
| Sound | `web/src/studio/audio.ts` | The game's own takes, played by the game's own `RecordedFx` into an OfflineAudioContext at exact cue times, then brought to about -14 LUFS with no sample over -1.5 dBFS. |
| Export | `web/src/studio/export.ts` | Frame by frame on a virtual clock into the browser's H.264 encoder (WebCodecs), muxed by `mp4-muxer` (a dev dependency loaded only on this page). |
| Page | `web/src/studio/main.ts`, `web/content/` | Gallery, detail view, export, post kit, planner. |

## The lock

`web/content/gate.ts` makes the same check the admin dashboard makes, with the dashboard's own code:
it finds the owner's token on the device (his `/admin/` sign-in, or the game's identity) and asks the
server (`/v1/admin/session`). Only a 200 opens the studio; nothing of it is drawn or downloaded
before that. Sign in on the admin page first, then open `/content/`. The page is `noindex`, is not
linked from the game, and ships no manifest or service worker.

A local preview (`localhost`) opens without the check, for development and for the command-line
exporter. The page holds no secret: the lock hides a tool, it does not guard data.

## Separate from the game

The studio is its own Vite build (`web/vite.studio.config.ts`, run by `scripts/build-studio.mjs` at
the end of `npm run web:build`, live-game channel only) into `web/dist/content/`, the same way the
Art Lab is built. The game's bundle never imports it (`web/tests/studio-route.test.ts`,
`scripts/check-channel-assets.mjs`). Two small game-side changes were needed:

- `web/src/logic/activity-queue.ts`: a clip link `?from=tiktok&c=p014` is stored as one source tag,
  `tiktok-p014`, so the admin page's "New-player sources" shows which clip a new player came from.
- `web/public/futa04-sw.js`: the game's offline worker steps aside for `/content/` and `/clip/`, as it
  already does for `/art/`. If a device that already has the game installed shows the game at
  `/content/` once, reload: its worker updates on that visit.

## The formats

Each is 8 to 20 seconds, 9:16, hook lit on the first frame, six words or fewer on screen at once,
with two or three hook lines to test.

| Format | Id | What it does |
| --- | --- | --- |
| Spot the Move | `p014` | Freeze, question, wordless hint (the answer's cards glow), 3 · 2 · 1 on the display, the move in slow motion, the score rolls and locks, end card. |
| Satisfying Flip | `f003` | No question. A big move in slow motion, tiles turning one by one with rising pitch. Rewinds into its own first frame, so it loops. |
| Comeback | `c002` | "DOWN 11. LAST TURN." Then the move that wins it. |
| Easy / Medium / Hard | `e001` | Three positions, then their three answers. |
| Would You Play It? | `w001` | Two real moves, A and B, then the result of each. |
| 30-Second Blitz | `b001` | The real 30-second turn clock, run fast, ending on the move. Only positions on boards Blitz plays (campaign 30-70). |
| How to Play in 15 Seconds | `h001` | Exactly 15 s: match cards, place tiles, bomb theirs. The one to pin. |
| So Close | `s001` | One card short of a huge move, shown only as outlines, then what was really played. |

## Extras

- **Pre-flight check** on every clip: hook on frame one, six words, length, safe zones, the engine
  re-checks the answer, the loop closes, the sound level. Shown as green ticks before export.
- **Answer clip**: a short follow-up for any Spot the Move, to post as a reply when people ask.
- **Who finds it**: the Easy, Medium and Hard bots are shown the position; a true line for a caption.
- **Posting calendar**: the batch ZIP holds an `.ics` with one reminder per clip, caption inside.
- **Runway**: how many unused positions are left, and "Find fresh moments" plays new games in the
  background (a Web Worker) when it runs low.

## Commands

```sh
npm run studio:dev                               # the page at http://localhost:5173/
npx tsx scripts/studio-find.ts --games=1500 --jobs=3   # rebuild the library (about 17 minutes)
npx tsx scripts/studio-export.ts --week=7        # a week of clips, covers, captions, calendar
npx tsx scripts/studio-export.ts --week=14 --fps=60 --silent --answers
npx tsx scripts/studio-export.ts --examples      # one of each of five formats
```

The command-line exporter drives the same page in headless Chromium. That browser build cannot
write AAC, so the page hands back the H.264 video and the mixed sound as WAV, and `ffmpeg` joins them
without re-encoding the picture. Output goes outside the repository (`../futasaku-content-output`, or
`STUDIO_OUT`). `studio-plan.json` there carries the series numbers and used moments on to the next
run, and the page's Planner can import it.

## Where the plan is kept

The plan and the posting log live in the browser's storage on the owner's device, under one key
shared by `/content/` and `/test/content/`, with JSON export and import. No server table: nothing
about posting is stored anywhere else.

## Tests

```sh
npx vitest run tests/studio web/tests/studio-route.test.ts web/tests/activity-queue.test.ts
node --import tsx web/e2e/content-studio.ts      # the lock, the page, a real export
```

Every saved moment rebuilds twice to the same position and passes the full re-check; every answer is
the best move by a clear margin; the finder is deterministic and reads no clock, randomness or I/O;
every format builds on real states, stays inside the safe zones and the centred column, and uses only
the game's sounds and LED alphabet; the loop's last frame equals its first.

## Boundaries

No engine, rule or bot change. No change to how the game looks or plays. No new dependency in the
game bundle. Videos, pictures and build output are never committed.
