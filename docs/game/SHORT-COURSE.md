# The short course and modes that open as you play (2026-12-27; live since 2026-12-29)

> **Replaced on 2027-01-01.** The three games are staged now, with a few words instead of a box; Practice opens after level 3
> and Play online after level 10: [FIRST-GAMES.md](FIRST-GAMES.md). This page is how it was from 2026-12-29 until then.

Owner: "see if lessons from 1-10 levels could be contained in 3 games instead ... the tutorial feels long.
Game should look very simple to start with, easy to learn and depth should be added as people go."

Two switches in `web/src/switches.ts`: `SHORT_COURSE_LIVE`, `GRADUAL_MODES_LIVE`.

## Three games

Data: `web/src/lessons/course.ts`. Engine of the lessons (what is said, what is lit): `web/src/lessons/lessons.ts`,
shared with the ten lessons, which are unchanged and stay in Settings → Tutorial.

| Game | Board | What it teaches, in order | How it ends |
| --- | --- | --- | --- |
| 1 | small, five turns | home, the aim, Draw, Grow, Throw, take a tile, land cut off withers, surround | you surround their home |
| 2 | full, five turns | points, gold, the first Bloom, the first Bomb (one new thing a turn) | on points |
| 3 | full, a normal shuffle | nothing: a real match against the gentlest bot, with the who-starts ceremony | however you play it |

They are campaign levels 1-3. Levels 4-10 become ordinary games on their own boards against their own bots
(level 10 keeps bot 1 and its exact opening: it is the match the server checks for the 100 Seeds). So no
number, save, account record, skin or Seeds rule changes, and nothing on the server does.

**Depth later.** What the three games leave out is one sentence each, once ever on the device, the first time
it can be used, at most one a turn (`firstsBeat`): Blast, the gold Throw pile, making your own tile stronger,
Undo. A Bloom or a Bomb is in that list too, for someone who skipped it. Something you have already done is
never explained.

A course game can never get stuck: its ideas are offered, not required.

Measured with a player who only follows the light (`COURSE_REPORT=1 npx vitest run web/tests/course.test.ts`):

| | Ten lessons | Three games |
| --- | --- | --- |
| Turns to play | 30 | 13 |
| Taps | 217 | 102 |
| Sentences to read | 24 (256 words) | 16 (173 words) |

## Modes open as you play

Rules: `web/src/logic/unlocks.ts` (pure). The menu's side: `web/src/menu/unlocks.ts`.

| When | What opens |
| --- | --- |
| a new device | PLAY, which starts game 1 directly |
| level 3 won | Practice, Play online |
| level 10 won | The Planet (level 5 in the new start) |
| level 20 won | Face Down (/test only for now) |
| 5 online games finished | Ranked (docs/game/RANKED.md; /test only) |

- A mode that is not open is not shown at all. Nothing says what will come (owner,
  2026-12-27: "player shouldn't see it until reaching that level"); the win that opens a mode says it once.
- A device that had played before keeps everything, for good. So does a browser without storage.
- A signed-in account opens Practice, Play online and the Planet; its levels count like the device's.
- An online game by invite opens Play online. App-icon shortcuts always work.
- To see the new player's path on a phone that has played before: a private tab on futasaku.com/test/.

## Checks

`web/tests/course.test.ts`, `web/tests/unlocks.test.ts`, and `web/e2e/short-course.ts` (an empty phone, real
taps on what is lit, both engines), and `web/e2e/course-robust.ts` (the same games played badly: taps
anywhere, a refresh, hints off, the smallest phone).

A browser suite about anything else starts with `playedBefore()` (`web/e2e/helpers/played-before.ts`): a new
device has no Practice, Play online or Planet key.
