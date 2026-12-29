# The Middle and The Edge — tested with bots (2026-12-25)

> The tool was removed on 2026-12-29, after the owner's answer. It is in git history: `git show c064b8ab:src/sim/goals.ts`.

Two mode ideas from the owner ("surrounding the middle tile to win, or having more tiles on the outskirts
of the board"), played by bots before anything is drawn. **Nothing here is in the game**, and the normal
rules and the game's bots are untouched. The code is `src/sim/goals.ts`; its rules are pinned in
`tests/sim/goals.test.ts`.

```sh
npx tsx src/sim/goals.ts --mode=wake12hold2 --from=0 --games=10 > <folder>/a.jsonl   # one line per match
npx tsx src/sim/goals.ts --mode=plain --slip=0.85 --games=10 > <folder>/b.jsonl      # one sloppy player
npx tsx src/sim/goals.ts --report=<folder>
```

3,240 matches. Both seats play level 9's scoring and search with the goal added to both. "Turns" counts
both players' turns. The Surround of a home still wins in every version.

## Even players (100 matches a row; surround from the start: 300)

| Version | Turns (short / middle / long) | Ended by the goal | First player wins | Lead changes | Behind at half and won |
| --- | --- | --- | --- | --- | --- |
| Normal game | 16 / 20 / 22 | - | 47% | 3.9 | 40% |
| Hold the middle 2 turns in a row | 3 / 4 / 9 | 100% | 49% | 1.4 | 14% |
| Hold it 3 turns | 5 / 8 / 17 | 94% | 55% | 2.3 | 20% |
| Hold it 4 turns | 7 / 13 / 20 | 73% | 49% | 3.0 | 23% |
| Hold it 7 turns in all, not in a row | 13 / 16 / 20 | 75% | 47% | 3.9 | 23% |
| Surround it, 6 sides | 4 / 9 / 20 | 85% | 54% | 2.2 | 34% |
| Surround it, 5 sides | 2 / 5 / 10 | 99% | 48% | 1.4 | 24% |
| Wakes after 4 turns each, hold 3 | 13 / 14 / 20 | 79% | 47% | 3.4 | 25% |
| **Wakes after 6 turns each, hold 2** | **15 / 16 / 18** | **83%** | **54%** | **3.3** | **46%** |
| Wakes after 6 turns each, surround 6 | 13 / 18 / 22 | 51% | 49% | 3.4 | 28% |
| Edge: 8 gold on the rim, stone middle | 18 / 20 / 22 | - | 42% | 2.8 | 35% |
| Edge: 8 gold on the rim, open middle | 16 / 20 / 22 | - | 45% | 3.1 | 35% |
| Edge: gold in two far corners | 16 / 20 / 22 | - | 48% | 4.2 | 37% |

With 100 matches a percentage can be off by about 10 points either way.

## Does the better player still win? (100 matches a row)

A careful bot against the same bot taking a second-best move 85% of the time:

| Normal | Surround from the start | Wakes, surround | Wakes, hold 2 | Edge, two corners |
| --- | --- | --- | --- | --- |
| 57 | 66 | 71 | **69** | 61 |

With smaller slips (35%) no version, the normal game included, told the two apart (43 to 58).
Playing for the goal against level 9 ignoring it: surround from the start 58 of 80, wakes + surround
46 of 80, wakes + hold 45 of 80. So a player who only knows the normal game is not lost in either
waking version, and the bots gain only a little from aiming at the middle.

## What it says

1. **From the first turn, the middle is a rush.** It lies two steps from both homes. Half of the matches
   end before the board has a shape. This is true of holding and of surrounding.
2. **Letting it sleep first cures that.** Six ordinary turns each to build, then the middle wakes and the
   match comes to a point.
3. **Holding two turns beats surrounding on two counts:** it decides the match more often (83% against 51%),
   and more matches turn round (46% against 28%). Surrounding is fair and rewards good play too, and
   it uses a rule players already know, so it is the runner-up, not a failure.
4. **The Edge is a different board, not a different game.** Fair, but on every count level with or below the
   normal game. Good as a board to pick, not as a mode of its own.

**Not shown by any of this:** whether it is fun, or how a person feels when the middle is lost on the last
turn. Nearly every waking match ends within a few turns of the waking, so those turns must feel earned.

**A bot fault found on the way:** equal moves were taken in the engine's listing order, which leans to
one side of the board (one seat won 38% of 200 surround matches; 47% of 200 once ties were mixed). The rows
measured before that fix are: hold 2, 3, 4 and 7 turns, surround 5 sides, wakes + hold 3, normal and the
first Edge.
