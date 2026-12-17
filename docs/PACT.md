# PACT — rules (source of truth for the mode)

PACT is a separate duel mode played on top of an unchanged FUTASAKU match. `docs/SPEC.md` still
decides every move, every score and every normal ending; this file only adds the pact layer. Code:
`src/pact/` (pure, deterministic, no clocks or randomness; checked by `tests/hygiene-pure.test.ts`).
Tests: `tests/pact/`. Rules version: `pact-0.7` (`PACT_RULES_VERSION`). The pool was tuned by the
balance pass (Phase 1b, section 11) and reworked on the owner's decisions of 2026-12-17.

## 1. The deal

- During the Who-starts ritual both players see the same **three pacts**: one GOAL, one END and one
  VOW, drawn from this week's active pool. The three **look different on the board** as often as
  fairness allows: a pair the bots' reader tells apart less than 60% of the time from the other
  player's play (`LOOK_ALIKE` in `src/pact/lookalike.ts`, measured in section 11) shares a table
  only when needed to give every active pact its even share of deals. About three deals in four have
  no such pair (a plain even draw: about three in five). GENTLE looks like every goal, so a strict
  "never" would never deal it; the fair deal keeps it in play.
- Each player **secretly picks one**. Both may pick the same pact.
- A GOAL or END pick can be made **gold** (never a VOW). The other player sees that a plate is
  gold, never which pact it is (a gold plate is a goal or an end pact, and that is all it tells).
- The deal comes from the week and the match seed only (`dealOffer(week, seed)`), so a replay or
  the server can rebuild it.

## 2. Plates and points

| Plate             | Normal | Gold |
| ----------------- | ------ | ---- |
| Completed / kept  | +V     | +2V  |
| Failed / broken   | 0      | −V   |
| Burned (Call It)  | 0      | 0    |

V is the pact's value, 6 to 10, printed on the plate.

**Only a GOAL or an END pact can be gold** (owner, 2026-12-17). A vow is kept by doing nothing, so
a gold vow was close to free points: when the bots committed to one they kept it 83-100% of the
time.

## 3. The three kinds

- **GOAL** — something to do. It punches (+V) **the moment** it is met, and turns face up. If the
  match reaches a score ending without it, it fails.
- **END** — something to hold on the final board. Judged only at a **score ending**: kept or failed.
- **VOW** — something never to do. It breaks **the moment** it is broken, and turns face up. A vow
  still sealed at a score ending is kept.

A plate stays face down to the other player until it punches, breaks, is burned, or the match ends.

## 4. Call It

Once per match, on your own turn, as a free action (before or between your moves), you may name the
pact you think is on the other player's **sealed** plate. You name one of the three on the table.

- **Right**: their plate burns (it can no longer score or cost anything) and you gain its V (2V if
  their plate is gold).
- **Wrong**: you lose the V of the pact you named (doubled if their plate is gold).

Guessing blind cannot pay. With three on the table a blind guess is right one time in three:
normal plate, equal values: (1/3)·V − (2/3)·V = −V/3; gold plate: −2V/3. Reading the board is what
makes a call pay.

## 5. How a match ends

- **Strangle** (or a double Strangle): the normal Strangle result stands. Pacts do not count. The
  plates are shown, nothing is added.
- **Score ending** (deck end or turn limit): final = base score + pact points (plates + calls). The
  higher final wins; if equal, the normal tie-break (tile strengths) decides; if that is equal too,
  it is a draw.

## 6. Turn numbers on plates

"Turn" on a plate always means **your own turn number** (your 1st, 2nd … turn), whoever started.
A FUTASAKU match is about 10 own turns each (measured: 19 player-turns, level 7 vs 7), so the
numbers on the plates are sized to that, not to longer games.

## 7. The weekly pool

- The full pool has 18 pacts: 5 GOAL, 5 END, 8 VOW (`pact-0.7`). Owner, 2026-12-17: the six pacts
  that barely answered to trying were cut, and "a pool of 18 is fine".
- Each ISO week (Monday to Sunday, e.g. `2026-W51`) has **12 active**: 4 of each kind, a seeded
  shuffle of the pool by the week key (`activePacts(week)`). Over a year every pact comes round.
- Plates say it in plain player words (owner, 2026-12-17: "NO 1s OR 2s", not "MIN CARD 3"), short
  enough for one plate (at most 24 characters).
- No pact depends on luck alone: every one has a plan a player can steer towards.

## 8. Pool in pact-0.7

Own-turn numbers; "home ring" = the open, non-rock cells next to a home; "gold" = rich hexes (the
centre and two pairs). The numbers live in one place (`PACT_NUMBERS`, `src/pact/pool.ts`), so a
plate and its rule cannot disagree. V is set from the balance pass (section 11); the values were
doubled in pact-0.7 (owner, 2026-12-17: pacts should decide more score endings).

| Tree       | Name         | Plate says              | Kind | V  | Done when |
| ---------- | ------------ | ----------------------- | ---- | -- | --------- |
| Chestnut   | HARDEN       | STRENGTHEN 3 TIMES      | GOAL | 8  | three Strengthens |
| Blackthorn | ONSLAUGHT    | TAKE 4 TURNS IN A ROW   | GOAL | 8  | you take a tile on 4 of your turns in a row |
| Rowan      | CROWN        | CENTRE FOR 5 TURNS      | GOAL | 6  | 5 of your turns in a row end with the centre yours |
| Acacia     | INVADER      | 6 ON THEIR SIDE         | GOAL | 8  | 6 of your tiles at once nearer their home than yours |
| Larch      | HEARTH       | SURROUND YOUR HOME      | GOAL | 6  | every open cell next to your home is yours at once |
| Alder      | STRONGHOLD   | HOME SURROUNDED         | END  | 8  | every open cell next to your home is yours |
| Juniper    | TIGHT KNOT   | ALL WITHIN 2 OF HOME    | END  | 10 | 6+ tiles, all within 2 of your home |
| Redwood    | BASTION      | THREE 8s OR 9s BY HOME  | END  | 6  | three tiles of strength 8+ next to your home |
| Teak       | HARDWOOD     | NO TILE UNDER 4         | END  | 8  | 5+ tiles, none below strength 4 |
| Hornbeam   | NINE LIVES   | HOLD THREE 9s           | END  | 8  | three of your tiles are 9s |
| Yew        | PATIENCE     | NO BLOOM BEFORE TURN 4  | VOW  | 8  | no Bloom before your turn 4 |
| Olive      | PACIFIST     | NO BOMBS                | VOW  | 8  | no Bomb or Blast |
| Lime       | GENTLE       | TAKE 5 AT MOST          | VOW  | 6  | never more than 5 takes |
| Sycamore   | TRUCE        | NO ATTACK BEFORE TURN 4 | VOW  | 6  | no take, Bomb, Blast or cut before your turn 4 |
| Beech      | LOW HAND     | TWO 9s AT MOST          | VOW  | 6  | never more than two 9s put on the board (a Strengthen to 9 counts) |
| Maple      | HUMBLE       | ONE GOLD AT MOST        | VOW  | 6  | never hold more than one gold hex at once |
| Spruce     | HIGH HAND    | NO 1s OR 2s             | VOW  | 6  | never put a 1 or a 2 on the board |
| Birch      | MERCY        | CUT OFF 2 AT MOST       | VOW  | 6  | never cut off more than 2 of their tiles from their home |

## 9. Decisions behind the rules (and why)

- **One GOAL, one END and one VOW per deal, looking different on the board** (owner, 2026-12-17):
  three different shapes of plan, and a caller has real tells to read (does their play look like a
  hunt, a hold or a restraint?). Earlier deals only had to share a tag; that often put two pacts on
  the table that play the same way, which made Call It a coin toss.
- **Thresholds rescaled to the real match length.** The brief's examples ("turn 12", "lose no
  tile", "5 of 6 around their home") assumed longer games; measured games are ~10 own turns each and
  a player loses ~14 tiles on average, so those would be near-impossible.
- **Every pact must cost something.** A pact is cut when the bots made it as often without trying
  as when going for it (nothing to steer), when going for it cost nothing (free points), when it cost
  more than it paid, or when it was never made. Section 11 lists each cut and its numbers.
- **A pact must be steerable.** If going for it does not change how often it is made, it is luck,
  not a plan, and it goes (SPRINT, CANOPY, SANCTUARY, ROOT CUTTER, GRAND BLOOM …).
- **"Max N" vows instead of "never"** where never cost far more than any V could pay (NO TAKING
  cost about 13 points of base-score margin when kept; TAKE MAX 5 costs about 3).
- **Strangle stays absolute**: pacts never undo a Strangle.
- **Tie-break unchanged**: tile strengths, as in the normal game.
- **Gold failure costs V (not 2V)**: so gold is worth it exactly when you complete more than half
  the time (2V·p − V·(1−p) > V·p ⇔ p > ½).

## 10. Records and replays

A PACT match is the engine's seed plus the week, both picks and the log of moves and calls
(`PactMatchRecord`). `replayPactMatch` rebuilds it exactly; a record from an unknown pact-rules
version is refused.

## 11. Balance (Phase 1b)

### How it was measured

- **Bots 9, 10 (Ironwood), 11 (Strangler Fig) and 12 (Night Bloom)**, the main offline opponents
  (owner, 2026-12-17). Each plays itself. Level 7 was only used for quick first passes.
- **Made without trying**: plain bot games; for every seat, which pacts it would have made.
- **Made when going for it**: one seat plays the same bot with the pact's points added to how it
  scores each move (the "chaser", `src/sim/pact-chaser.ts`; the bots themselves are unchanged). The
  same deal is also played plain, so every chased game has a twin: the difference is the pact's cost
  and its lift on the win rate.
- **Gold**: the same, with a gold plate (the stake is then 3V: +2V kept against −V lost).
- **Call It**: a blind caller (names one of the three at random) and a reading caller (a small
  model of what each pact looks like from the public play, trained on half the games and judged on
  the other half).
- **Duels**: both seats pick from a real weekly deal, a quarter of picks gold, both chase.
- Every pact was played on **96 different deals** (24 per bot, each bot its own deals), plus 32 gold
  games. An earlier run played the same 24 deals with all four bots; the same deal moves all four
  results together, so those numbers swung by up to 15 points between runs.
- Runner: `bash src/sim/pact-balance-run.sh <dir> 9,10,11,12 24 8 8 200 100` (about 90 minutes on
  four cores); the table prints at the end.

The bots are imperfect at going for a plan over many turns, so a person who plans will usually
complete END pacts and long goals more often than these numbers say. Vows are the other way round:
a person can simply keep one, so their numbers say how often keeping it was worth it to the bot.

### Results (pact-0.6; bots 9-12, 96 deals per pact, 32 gold games)

Bands: going for it should make a V3 pact 50-60% of the time, V4 30-40%, V5 15-20%; without
trying, under half. "Weak steer": going for it adds fewer than 8 points.

| Pact | Plate | Kind | V | Made without trying | Made going for it | Gold kept | Gold worth it? | Verdict |
| ---- | ----- | ---- | - | ------------------- | ----------------- | --------- | -------------- | ------- |
| THIEF | TAKE 10 | GOAL | 5 | 18% | 22% | 23% | yes | in band, weak steer |
| TWIN BLOOM | 2 PER TURN | GOAL | 5 | 18% | 21% | 22% | no | in band, weak steer |
| HARDEN | STRENGTHEN 3 | GOAL | 4 | 5% | 24% | 96% | yes | below band, kept at 4 (see below) |
| ONSLAUGHT | TAKE STREAK 4 | GOAL | 4 | 26% | 39% | 42% | yes | in band |
| GOLD VEIN | HOLD 4 GOLD | GOAL | 4 | 35% | 42% | 54% | even | in band, weak steer |
| CROWN | CENTRE 5 TURNS | GOAL | 3 | 37% | 51% | 55% | yes | in band |
| INVADER | THEIR SIDE 6 | GOAL | 4 | 12% | 22% | 36% | even | below band, kept at 4 (see below) |
| HEARTH | CLOSE RING | GOAL | 3 | 8% | 52% | 83% | yes | in band after 4 → 3 |
| HEARTWOOD | CENTRE | END | 3 | 41% | 47% | 52% | yes | near band, weak steer |
| HOARD | GOLD 3 | END | 4 | 26% | 31% | 31% | even | in band, weak steer |
| STRONGHOLD | FULL RING | END | 4 | 3% | 24% | 52% | yes | below band, kept at 4 (see below) |
| TIGHT KNOT | ALL WITHIN 2 | END | 5 | 5% | 20% | 41% | no | in band |
| COMPASS | 2 CORNERS | END | 5 | 4% | 11% | 36% | yes | below band at the top value, weak steer |
| BASTION | 3 GUARDS 8+ | END | 3 | 2% | 40% | 79% | yes | below band, kept at 3 (see below) |
| HARDWOOD | MIN 4 | END | 4 | 15% | 31% | 60% | yes | in band |
| NINE LIVES | 3 NINES | END | 4 | 19% | 29% | 38% | yes | near band |
| PATIENCE | BLOOM AFTER 4 | VOW | 4 | 17% | 26% | 100% | yes | near band |
| PACIFIST | NO BOMBS | VOW | 4 | 12% | 27% | 83% | even | near band |
| GENTLE | TAKE MAX 5 | VOW | 3 | 21% | 48% | 85% | yes | near band |
| TRUCE | HIT AFTER 4 | VOW | 3 | 26% | 46% | 92% | yes | near band |
| LOW HAND | NINES MAX 2 | VOW | 3 | 19% | 49% | 54% | no | near band |
| HUMBLE | GOLD MAX 1 | VOW | 3 | 8% | 54% | 93% | yes | in band |
| HIGH HAND | MIN CARD 3 | VOW | 3 | 5% | 51% | 92% | yes | in band |
| MERCY | CUT MAX 2 | VOW | 3 | 18% | 49% | 92% | yes | near band |

"Gold kept": made when going for it with a gold plate (the bot then plays for 3V). "Gold worth it":
the gold plate paid more than the normal one once the base points it gave up are counted.

- **Without trying**: every pact is under half (highest GOLD VEIN 35%, HEARTWOOD 41%).
- **Gold** paid more than a normal plate on 17 of 24 pacts, about even on 4, less on 3 (TWIN
  BLOOM, TIGHT KNOT, LOW HAND). A vow a player commits to is kept 83-100% of the time, so a gold
  vow is the safest gold; Call It is its counter (a vow shows as restraint).
- **Call It** (judged on 1,536 games the reader never trained on): a blind guess loses 1.6 points
  per call (1.3 on a normal plate, 2.5 on gold). A reading caller calls in 77% of matches, is right
  54% of the time and gains 0.4 points per call, 1.4 counting the plate it burns.
- **Duels** (96, both sides going for their pact, a quarter of plates gold; 8% ended in a
  Strangle): per player base 9.1, pacts +2.0, final 11.1; the winner 16.4, of which pacts +3.1.
  Pacts are **23% of a final score** and changed the winner in 7% of score endings.
- **Win lift**: going for a pact moved the win rate (45% plain) by at most 7 points for 23 of 24
  pacts. HUMBLE lifted it 14 points: kept off gold, the bots played better, so gold over-tempts
  them. For a person HUMBLE may be cheap; watch it once people play.
- **Values set below the band on purpose**: HARDEN, STRONGHOLD, BASTION and INVADER are hard for
  the bots at the normal stake but much easier when the bot really commits (gold kept 96%, 52%,
  79%, 36%). A person who plans will commit, so their V follows the committed number. COMPASS is
  already at the top value.
- **SIEGE cut** (THEIR RING 2: 12% without trying, 13% going for it). Tried for its place: THEIR
  RING 1 (25% / 25%), FOOTHOLD, 3 tiles on their side at the end (20% / 24%), HOARD, 3 gold hexes at
  the end (26% / 31%). Holding the other player's ground at the end is decided by the other
  player. HOARD steered best and keeps 24 in the pool; it is an earlier GOLD VEIN that the level-7
  pass cut for the same weak steer, so it is the first to go if a better END pact turns up.
- HOARD's numbers come from its own run on the same 96 deals (plain games, chased, gold); the Call
  It and duel numbers above were played with SIEGE still in the pool.

### Pacts cut on the way, and why

| Pact | Why it went |
| ---- | ----------- |
| UNTOUCHED (max loss 4) | never made |
| QUIET ROOTS (no Strengthen) | paid for doing nothing |
| COMEBACK (behind at 5, ahead at the end) | rewarded throwing the early game |
| WARD, GOLD VEIN (3 gold at the end), FOUR KIND | what the player did barely changed them |
| FIRST STRIKE (hit by turn 3) | made half the time anyway |
| GOLD THIEF (take a gold tile) | made 92% of the time without trying |
| MISER | forced, no choice in it |
| FAR REACH | going for it changed nothing |
| ROOT CUTTER (cut 6 in one move), GRAND BLOOM (Bloom 4) | made as often without trying as when going for it |
| LOW ROAD (max strength 6) | never made by bots 9-12 |
| HIGH GROUND (4 tiles 8+) | little change when going for it |
| DECK ONLY (never the throw pile) | cost more than it paid (−4 points of margin, −13 win rate) |
| HOMEBODY (range 3) | cost nothing: free points |
| FIRST LIGHT (centre by turn 2), GOLDEN NINE (a 9 on gold) | made 60% and 82% of the time without trying |
| GOLD RUSH (3 gold in one move) | made 2% of the time even when going for it |
| SANCTUARY (none of theirs within 2) | 47% with or without trying: up to the other player |
| SPRINT (7 tiles by turn 3), CANOPY (12 tiles) | going for them changed nothing (34→37%, 37→34%) |
| SIEGE (2 tiles next to their home at the end) | going for it changed nothing (12→13%); the other player decides |

Softened instead of cut (the "never" version cost far more than any V could pay):
NO TAKING → TAKE MAX 5, NO CUTS → CUT MAX 2, NO GOLD → GOLD MAX 1 (held at once),
MAX CARD 8 → NINES MAX 2.
