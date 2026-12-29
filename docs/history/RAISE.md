# The raise and Seeds stakes — tested on paper (2026-12-24)

> The tool was removed on 2026-12-29, after the owner's answer. It is in git history: `git show c064b8ab:src/sim/raise.ts`.

Two ideas tested with bots and arithmetic before anything was built (owner, 2026-12-23: PACT "were
adding some depth of poker style play"; "players put a stake meaning they can play for any 1-10000
seeds"). **Nothing here is in the game.** Repeat them:

```sh
npx tsx src/sim/raise.ts --job=play --bot=9 --from=0 --games=100 > .tmp-probe/raise/p-9-0.jsonl
npx tsx src/sim/raise.ts --job=report --bots=9
npx tsx src/sim/stakes.ts
```

## 1. The raise

**The idea.** After your Draw you may say "this match counts double". The other player accepts, or
folds and loses the match at its old value.

**The test.** 548 matches between the strongest bots (level 9: 356, the attacking rival: 192), looked
at after every Draw: 9,702 moments. From them, how likely each side is to win, judged from (a) the
board alone, (b) the board and your own hand, (c) both hands. Folding is right below a 25% chance.

| Question | Answer |
| --- | --- |
| Is there a real accept-or-fold decision? | **Yes.** With sensible raising, a raise comes in about 7-8 of 10 matches, with 5-7 turns left, and about half of the answers are close calls |
| Does your hand matter to it? | **Barely.** Your cards move your chance by about 6 points. They change the board's own answer at **2%** of moments |
| Do bluffs work? | **No.** 213 bluffs from behind: **none got a fold**. A bluff costs about a quarter of a match on average, because the board shows both players who is ahead |

**So:** the raise would be a good backgammon doubling cube. It would not be poker: in FUTASAKU almost
everything that decides a match is on the table for both to see. For bluffing to work, a large part of
the score would have to be hidden, and that is a different game.

**Decision: not built as a mode.** It adds a moment of nerve, not a new way to play, and it does not
carry a mode by itself. If stakes ever come, it is the first thing to add on top of them, since
"double or fold" means something when there is something to lose. The effort goes to levels and bots.

What the test does not know: people misread a board more than these bots do, so people would fold a
little more often. The bots also play each match without knowing the stake.

## 2. Playing for Seeds

3,000 pretend players over 120 days with today's rewards (a win pays 60, a loss 16, a tile costs 100).
They differ in skill, in matches a day and in how bold they are.

| Rules | Ever empty | Lost over half in one day | Weakest fifth: tiles (today: 44) |
| --- | --- | --- | --- |
| No stakes, any opponent (today) | 0% | 0% | 44 |
| Any stake to 10,000, any opponent | 7% | **30%** | 34 |
| The same, and no ordinary win Seeds | 12% | 29% | 24 |
| Opponents of your own level | 7% | 29% | 61 |
| + at most a quarter of what you own | 0% | 5% | 61 |
| + stop after losing 30% in a day | 0% | **0%** | 63 |

- **It can be healthy, with three rules together:** opponents of your level, at most a quarter of your
  Seeds on one match, and a day's stop after losing 30%. Then nobody goes broke and land spreads as it
  does today. Playing by level alone helps the weakest players more than anything else in the table.
- **Never only stakes.** Taking away the ordinary win Seeds makes the weakest players' land shrink by
  nearly half. A stake must sit beside them.
- **The hole is helper accounts.** One person with five extra accounts could hand their main account
  about 18 tiles a day even under these rules (60 without them), if the helpers really earn a full
  day's Seeds. It needs accounts only (no guests), a new account barred from stakes for its first
  days, and at most one staked match a day against the same person.
- **1-10,000 is wider than it needs to be.** With a quarter as the limit, a top of 500 changed nothing
  in the table.
- Seeds must never be sold or cashed out. App stores also ask about "simulated gambling": staking an
  in-game currency on a match of skill has to be declared there and can raise the age rating.

**If the owner wants it**, the first step is friend matches only, free play as the default, with the
three rules above. That changes the server and the live database, so it waits for an explicit yes.

The model is a sketch: how bold people are and how often they would stake is assumed, not measured.
The order of the rows is solid; the exact percentages are not.
