# Ten ideas for a mode or more depth (2026-12-25)

> The tool was removed on 2026-12-29, after the owner's answer. It is in git history: `git show c064b8ab:src/sim/twists.ts`.

Owner: "explore another 10 ideas for a different mode, expansion, addition, or added depth, so we pick best 1-3
and build those. They must genuinely add interesting things to the game without making it much more confusing."
**Nothing here is in the game.** Code: `src/sim/twists.ts`, rules pinned in `tests/sim/twists.test.ts`. The Middle and The
Edge came before: [`BOARD-GOALS.md`](BOARD-GOALS.md).

## What PACT and the raise taught us (the filter)

1. It changes a decision you already make. A free extra is noise.
2. Both players see it. In FUTASAKU the board shows who is ahead, so secrets hardly matter.
3. One sentence explains it, and the board shows it.

## The ten

| # | Idea | In one sentence | Verdict |
| --- | --- | --- | --- |
| 1 | **Falling Edge** | After six turns each, the outer ring falls away | **Build first** |
| 2 | **Open Draw** | Three cards lie face up; take one | **Build second** |
| 3 | **Find the Move** | One turn, one win: find it | **Build third** |
| 4 | Second Home | Once a match, turn one of your tiles into a second home; lose either and you lose | No: seldom matters |
| 5 | Night | You only see the land next to yours | No: the first player wins more, the lead moves less |
| 6 | Moving Gold | Every three turns each, the gold moves; you see where next | No: chasing it lost |
| 7 | Lay the Ground | Each player places two rocks before the match | No: good placing did not win more |
| 8 | The Run | Five rivals in a row; one loss ends it | Later: good frame for 1 and 2, no new depth in a match |
| 9 | Both at Once | Both plan in secret, both turns happen together | Not now: real mind games, but a new engine, server and bots |
| 10 | The Wild | Weeds spread over empty land and fight you both | Not now: a third side to read on a 37-tile board |

8, 9 and 10 are judgement, not measurement: bots could not try them without new rules in the engine.

## Measured (both seats: level 9's scoring and search, with the twist added)

| | Even: turns (short / middle / long) | Even: ends in a Surround | Even: first player wins | Even: lead changes | Uses the twist v ignores it | Careful v sloppy |
| --- | --- | --- | --- | --- | --- | --- |
| Normal | 15 / 20 / 22 | 12% | 47% | 3.4 | - | 50 of 80 |
| **Falling Edge** | 10 / 17 / 24 | **58%** | 48% | 3.8 | 37 of 64 | **60 of 80** |
| Falling Edge in three steps | 11 / 18 / 24 | 47% | 45% | 3.4 | 38 of 64 | 56 of 80 |
| **Open Draw** | 12 / 18 / 20 | 15% | 53% | **4.4** | **46 of 64** | 55 of 80 |
| Second Home | 14 / 20 / 24 | 15% | 47% | 3.4 | 36 of 64 | 41 of 63 * |
| Night, 1 step | 18 / 22 / 24 | 5% | 62% | 3.2 | 45 of 64 (sees all v night) | 46 of 80 |
| Night, 2 steps | 16 / 20 / 22 | 15% | 53% | 3.1 | 40 of 64 (sees all v night) | - |
| Moving Gold | 16 / 20 / 22 | 10% | 53% | 3.2 | 26 of 64 | - |
| Lay the Ground | 14 / 20 / 22 | 17% | 42% | 4.0 | 29 of 64 | - |

Even: 60 matches a row, so a percentage can be off by about 13 points. Only two gaps are far outside chance:
Falling Edge's Surrounds, and choosing from the open cards. The rest are hints. "Careful v sloppy": the sloppy bot takes a second-best move 85% of the time.

\* 17 matches lost: a planted home breaks the engine's move log, which this layer only reads.

**Find the Move.** 60 ordinary bot matches held 13 turns that could win at once by a Surround: 8 in one move, 5 in
two, and 9 of the 13 with only one way to start. Bot 3 missed 11, bot 5 missed 4, bot 9 missed 3. So about one
match in five gives a true puzzle: some 2,500 bot matches would give 500, made once and shipped with the game.

## Why these three

- **Falling Edge** needs no new way to win. It makes the game's own best ending happen in most matches: three of the six
  sides of each home lie on the ring that falls, so both homes stand exposed at the same moment. It does the
  Middle's job (a slow build, then a climax) with a rule players already know, so it takes the Middle's place.
  **To watch:** losing land must never be a surprise. The ring has to look doomed from the first turn and
  crack for the last two turns.
- **Open Draw** makes the Draw, today mostly luck, a real choice every turn; you also see what you leave for the other
  player. The bots do not yet deny a card on purpose, so it may be deeper than measured. Part of its 46 of 64 is
  simply that one side chose and the other took the first card. **To watch:** a phone has little room for
  three open cards.
- **Find the Move** adds no rule at all. It teaches the Surround, the thing new players miss, works offline, and
  each puzzle takes under a minute. Never a daily (owner, 2026-10-30).

**Not shown:** whether any of them is fun, and Falling Edge with Open Draw together. Build them apart, against bots,
on `/test/`.
