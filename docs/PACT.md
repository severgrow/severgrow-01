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

- The full pool has 16 pacts: 4 GOAL, 4 END, 8 VOW (`pact-0.7`). Owner, 2026-12-17: cut or redo
  every pact that barely answers to trying, same rule as SIEGE; "a pool of 18 is fine". The six the
  owner named went, and two of the pacts that came in for them (CROWN, OUTPOST) failed the same test
  in the re-run and went too (section 11), so the pool is 16 rather than 18.
- Each ISO week (Monday to Sunday, e.g. `2026-W51`) has up to 4 of each kind active, and every kind
  always rests at least one: with 4 / 4 / 8 that is 3 goals, 3 end pacts and 4 vows (10 active), a
  seeded shuffle by the week key (`activePacts(week)`). Over a year every pact comes round.
- Plates say it in plain player words (owner, 2026-12-17: "NO 1s OR 2s", not "MIN CARD 3"), short
  enough for one plate (at most 24 characters).
- No pact depends on luck alone: every one has a plan a player can steer towards.

## 8. Pool in pact-0.7

Own-turn numbers; "home ring" = the open, non-rock cells next to a home; "gold" = rich hexes (the
centre and two pairs). The numbers live in one place (`PACT_NUMBERS`, `src/pact/pool.ts`), so a
plate and its rule cannot disagree. V is set from the balance pass (section 11).

| Tree       | Name         | Plate says               | Kind | V  | Done when |
| ---------- | ------------ | ------------------------ | ---- | -- | --------- |
| Chestnut   | HARDEN       | STRENGTHEN 4 TIMES       | GOAL | 6  | four Strengthens |
| Blackthorn | ONSLAUGHT    | TAKE 4 TURNS IN A ROW    | GOAL | 7  | you take a tile on 4 of your turns in a row |
| Acacia     | INVADER      | 6 ON THEIR SIDE          | GOAL | 8  | 6 of your tiles at once nearer their home than yours |
| Larch      | HEARTH       | SURROUND HOME BY TURN 5  | GOAL | 7  | every open cell next to your home is yours at once, by your turn 5 |
| Alder      | STRONGHOLD   | HOME SURROUNDED          | END  | 7  | every open cell next to your home is yours |
| Juniper    | TIGHT KNOT   | ALL WITHIN 2 OF HOME     | END  | 7  | 6+ tiles, all within 2 of your home |
| Redwood    | BASTION      | FOUR 8s OR 9s BY HOME    | END  | 7  | four tiles of strength 8+ next to your home |
| Teak       | HARDWOOD     | NO TILE UNDER 4          | END  | 6  | 5+ tiles, none below strength 4 |
| Yew        | PATIENCE     | NO BLOOM BEFORE TURN 5   | VOW  | 6  | no Bloom before your turn 5 |
| Olive      | PACIFIST     | NO BOMBS                 | VOW  | 6  | no Bomb or Blast |
| Lime       | GENTLE       | TAKE 5 AT MOST           | VOW  | 6  | never more than 5 takes |
| Sycamore   | TRUCE        | NO ATTACK BEFORE TURN 5  | VOW  | 6  | no take, Bomb, Blast or cut before your turn 5 |
| Beech      | LOW HAND     | TWO 9s AT MOST           | VOW  | 7  | never more than two 9s put on the board (a Strengthen to 9 counts) |
| Maple      | HUMBLE       | ONE GOLD AT MOST         | VOW  | 6  | never hold more than one gold hex at once |
| Spruce     | HIGH HAND    | NO 1s OR 2s              | VOW  | 6  | never put a 1 or a 2 on the board |
| Birch      | MERCY        | CUT OFF 2 AT MOST        | VOW  | 6  | never cut off more than 2 of their tiles from their home |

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
- **No gold vows** (owner, 2026-12-17): committed vows were kept 83-100% of the time, close to free.
- **Every pact must answer to trying** (owner, 2026-12-17: same rule as SIEGE). THIEF, TWIN BLOOM,
  GOLD VEIN, HEARTWOOD, HOARD and COMPASS went; CROWN and OUTPOST (the NINE LIVES redo) failed the
  same test in the re-run and went too. HEARTH got a deadline (by your turn 5) so it stops being made
  by accident late in a match; HARDEN, BASTION, PATIENCE and TRUCE got stiffer numbers.
- **Values follow the committed rate.** A goal or end pact's V comes from the midpoint of its normal
  and gold "going for it" rates (a person who plans commits more than the bots do at the normal
  stake); a vow's from its normal rate. Bands: V6 50-60%, V7 40-50%, V8 30-40%, V9 20-30%,
  V10 15-20%. V6 is the floor: an easy vow still costs base points to keep.
- **The deal keeps look-alikes apart but stays fair** (owner, 2026-12-17: "deal three pacts that look
  different on the board"). Look-alike = the bots' reader is right less than 60% of the time between
  the two. A strict "never two alike" would have quietly removed GENTLE (it looks like every goal)
  and, with a longer list, STRONGHOLD, BASTION and MERCY, so each active pact keeps its even share
  and look-alike tables are only as common as that needs (`tableWeights`, `src/pact/rotation.ts`).

## 10. Records and replays

A PACT match is the engine's seed plus the week, both picks and the log of moves and calls
(`PactMatchRecord`). `replayPactMatch` rebuilds it exactly; a record from an unknown pact-rules
version is refused.

## 11. Balance (Phase 1b, re-run in 1c)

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

### Results (pact-0.7; bots 9-12, 500 games per pact, 200 gold games per goal or end pact)

The owner's re-run (2026-12-17: "about 500 games per pact before final values"): 1,000 plain games
and 9,600 chased games, each pact on its own deals. Runner: `bash src/sim/pact-balance-run.sh`,
then `npx tsx src/sim/pact-report.ts`. "Free": made without trying. "Chase": made going for it.
"Gold": made going for it on a gold plate. EV: plate points minus the base points given up, per
match. "Lift": the chasing seat's win rate against plain play (49%).

| Pact | Plate | Kind | V | Free | Chase | Gold | Normal EV | Gold EV | Lift |
| ---- | ----- | ---- | - | ---- | ----- | ---- | --------- | ------- | ---- |
| HARDEN | STRENGTHEN 4 TIMES | GOAL | 6 | 1% | 19% | 82% | +0.7 | +7.7 | +3 |
| ONSLAUGHT | TAKE 4 TURNS IN A ROW | GOAL | 7 | 26% | 41% | 47% | +2.4 | +2.3 | +6 |
| INVADER | 6 ON THEIR SIDE | GOAL | 8 | 15% | 29% | 32% | +1.7 | −1.7 | +3 |
| HEARTH | SURROUND HOME BY TURN 5 | GOAL | 7 | 3% | 34% | 62% | +2.7 | +6.3 | +7 |
| STRONGHOLD | HOME SURROUNDED | END | 7 | 4% | 38% | 55% | +3.0 | +4.5 | +7 |
| TIGHT KNOT | ALL WITHIN 2 OF HOME | END | 7 | 6% | 33% | 59% | +0.7 | −1.7 | +6 |
| BASTION | FOUR 8s OR 9s BY HOME | END | 7 | 1% | 30% | 69% | +1.7 | +6.7 | +5 |
| HARDWOOD | NO TILE UNDER 4 | END | 6 | 13% | 49% | 55% | +3.5 | +0.7 | +13 |
| PATIENCE | NO BLOOM BEFORE TURN 5 | VOW | 6 | 14% | 62% | – | +3.0 | – | +12 |
| PACIFIST | NO BOMBS | VOW | 6 | 10% | 57% | – | +1.0 | – | +4 |
| GENTLE | TAKE 5 AT MOST | VOW | 6 | 22% | 70% | – | +2.3 | – | +5 |
| TRUCE | NO ATTACK BEFORE TURN 5 | VOW | 6 | 13% | 64% | – | +4.1 | – | +12 |
| LOW HAND | TWO 9s AT MOST | VOW | 7 | 20% | 45% | – | +3.5 | – | +8 |
| HUMBLE | ONE GOLD AT MOST | VOW | 6 | 6% | 76% | – | +4.3 | – | +18 |
| HIGH HAND | NO 1s OR 2s | VOW | 6 | 4% | 73% | – | +1.2 | – | +2 |
| MERCY | CUT OFF 2 AT MOST | VOW | 6 | 20% | 84% | – | +2.0 | – | +2 |

- **Every pact now answers to trying**: going for it adds 14 to 64 points over plain play (lowest
  INVADER +14, +17 on gold, and ONSLAUGHT +15). Without trying, every pact is made at most 26%.
- **All values sit in their band** by the committed rate (section 9). GENTLE, TRUCE, HUMBLE, HIGH HAND
  and MERCY are easier than V6 asks, but V6 is the floor and keeping them costs base points (HIGH
  HAND and MERCY cost 3 points of margin each), so their EV stays modest (+1.2 to +4.3).
- **Gold** is worth it on HARDEN, HEARTH, BASTION and STRONGHOLD (gold EV +4.5 to +7.7), about even on
  ONSLAUGHT and HARDWOOD, and a loss on INVADER and TIGHT KNOT: the choice matters.
- **Call It** (judged on 4,736 games the reader never trained on): a blind guess loses 1.9 points a
  call. The reading caller calls in 74% of matches and is right 70% of the time: +3.75 a call (+6.4
  counting the plate it burns), +2.8 a match. On tables that look different it calls in 79%, is right
  72%, +3.96 a call, +3.1 a match. It read from its own turn 4 and called when 90% sure (the bots' line has changed since: section 12).

Round 1 of the re-run (same size) found HARDEN (3 Strengthens) kept 96% on gold, HEARTH (no deadline)
90% on gold and the vows kept 70-84%; HARDEN went to 4, HEARTH got its turn-5 deadline, BASTION went
to four guards and PATIENCE and TRUCE to turn 5. The numbers above are round 2.

### Earlier results (pact-0.6, values then 3-5; bots 9-12, 96 deals per pact, 32 gold games)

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
| THIEF, TWIN BLOOM, GOLD VEIN, HEARTWOOD, HOARD, COMPASS | owner, 2026-12-17: going for them barely helped (pact-0.6 table above) |
| CROWN (centre for 5 / 7 turns) | 21% without trying, 28% going for it at 7 turns: weak steer |
| NINE LIVES (three 9s) → OUTPOST (hold 4 on their side) | NINE LIVES 22% → 29%, OUTPOST 12% → 18%: weak steer |

Softened instead of cut (the "never" version cost far more than any V could pay):
NO TAKING → TAKE MAX 5, NO CUTS → CUT MAX 2, NO GOLD → GOLD MAX 1 (held at once),
MAX CARD 8 → NINES MAX 2.

## 12. PACT bots (Phase 2)

The pact bots are the normal bots 9-12 with three small additions, all pure and seeded (`src/bots/pact/`):

- **Pick** (`pick.ts`): each bot weighs the three pacts by what they were worth to it in the balance
  games (how often it made each, normal and gold, against the base points it gave up; `ODDS` in the
  generated `model.ts`) and takes the best. Gold only when clearly worth more, never on a vow. Each
  rival leans to its style: Ironwood (10) to home and defence pacts, Strangler Fig (11) to ONSLAUGHT
  and INVADER, Night Bloom (12) to the patient vows and HARDWOOD.
- **Play** (`play.ts`): the bot's normal move search with the pact's points added to how it scores a
  move, from a View only (it never sees the other plate).
- **Call It** (`read.ts`, `call.ts`): a small reading table (`READER`, trained by
  `src/sim/pact-reader-train.ts`) turns the public play into odds for each of the three pacts; the
  bot calls once those odds pass a line. Strangler Fig calls a turn earlier and less surely, Night
  Bloom a turn later and more surely.
- **When it calls** (`CALL_SCHEDULE` in `call.ts`, 2026-12-18; owner: "the bot never calls"). The
  first line (from its own turn 4, 90% sure, still `CALL` in the trainer) waited for a certainty a
  person's play rarely gives, so in real matches the bot hardly ever called. Now it may call from its
  own turn 3 at 85% sure, and the bar falls 6 points a turn after that, never under 55%: a slow
  reader still calls before the end, a vague read never does (a 50/50 read is never called). Strangler
  Fig: from turn 2, 80% falling to 50%. Night Bloom: from turn 4, 88% falling to 60%. Measured
  (`.tmp-probe/call-policy.ts`, 60 matches per bot against a naive player, 40 against itself):

  | Line | Calls (vs naive) | Right (vs naive) | Calls (vs itself) | Right (vs itself) | Points a match (vs itself) |
  | ---- | ---------------- | ---------------- | ----------------- | ----------------- | -------------------------- |
  | old: turn 4, 90% | 52-63% | 39-53% | 75-90% | 69-85% | +3.7 to +7.8 |
  | now: turn 3, 85%, −6 a turn, floor 55% | 78-85% | 41-45% | 93-100% | 73-81% | +4.7 to +7.3 |

  Against someone who plays their pact the bot now nearly always calls and is right about three
  times in four. Against someone who ignores theirs it calls about as often but is right less than
  half the time (about −1 point a call): there is little to read, and a wrong call costs it.

A pact ruled out by the board (a goal or vow already face up, a vow the other player has broken, a
gold plate's vow) is never named.

### Bot results (pact-0.7; 250 matches per bot against itself, 125 against a naive player)

Runner: `bash src/sim/pact-bots-run.sh .tmp-probe/pact-bots 9,10,11,12 250 25 125` (about 45 minutes
on four cores). A naive player takes a pact at random and plays as if it had none.

| Bot | Picks goal / end / vow | Gold | Most taken | Call It (bot vs bot) | Pacts decided |
| --- | ---------------------- | ---- | ---------- | -------------------- | ------------- |
| 9 | 38 / 27 / 35% | 78% | BASTION, HARDEN, HEARTH, TRUCE | 74% of matches, right 83%, +6.9 a call | 17% |
| 10 Ironwood | 33 / 56 / 11% | 83% | STRONGHOLD, BASTION, HEARTH, HARDEN | 82%, right 83%, +8.3 | 16% |
| 11 Strangler Fig | 41 / 46 / 13% | 79% | BASTION, HARDEN, STRONGHOLD, ONSLAUGHT | 90%, right 76%, +6.1 | 17% |
| 12 Night Bloom | 37 / 51 / 12% | 95% | BASTION, HARDEN, STRONGHOLD, HEARTH | 76%, right 87%, +9.0 | 16% |

- **Pacts decide 16-17% of score endings** between bots (all four together: 16.6% of 904), the
  owner's aim of about 15%, so the values stay as section 8 has them. Scaling every pact point after
  the fact would move it only slowly (x1.5: 18.5%, x2: 19.2%): both players usually make their plate,
  so pact points mostly cancel.
- **Against a naive player** the pact bot wins 52-59% of matches (43-50% on the board alone), and
  pacts decide 20-28% of score endings. Its calls there are about break-even (right 45-52%, −0.6 to
  +0.2 a call): someone who ignores their pact gives nothing to read.
- **Strangles**: 6-9% of matches, 16% for Strangler Fig (its siege style).
- **Speed**: a move takes 40-50 ms on average (95% under 210 ms), the same as the normal bots; a
  pick or a call takes under 1 ms.

What the owner should look at (open, not changed): the bots take gold on 78-95% of goal and end
picks and mostly the same four pacts (HARDEN, BASTION, STRONGHOLD, HEARTH: gold EV +4.5 to +7.7), and
pick a vow only 11-14% of the time (bot 9: 35%). Call It is the counter (right 76-87% between bots),
but the bots' picks do not yet expect to be read.

## 13. The playable mode on /test (Phase 3)

PACT can be played on futasaku.com/test/ offline, against the PACT bots. It is not on the live
address: one switch, `PACT_LIVE` in `web/src/test-route.ts` (false; turning it on needs the owner's
word). Code: `web/src/pact-mode/`.

- **The key.** PLAY has a PACT key with a small gold dot. It stays locked (with "after lesson 10")
  until the last lesson is done (`PACT_UNLOCK_LESSON`). Pressing it again while a PACT match is
  unfinished resumes that match.
- **The opponent** is one of the top four bots (9, Ironwood, Strangler Fig, Night Bloom), chosen by
  the match seed. A normal match downloads none of the mode: it is fetched only when a PACT match
  starts or resumes.
- **The pick.** After Who-starts, three plates slide out: one goal, one end, one vow. Tap one, then
  GOLD (refused on a vow: "NOT ON VOWS") and SEAL. The LED says PICK A PACT, GOLD?, SEALED. The "?"
  explains PACT; it opens by itself only on the first visit.
- **The plates.** One metal plate per player: yours on the left, theirs on the right. On an upright
  phone they hang under the menu key and the logo, in the space beside the board, a matched pair
  lined up with the header; on wider screens they sit above the score display. A plate says at most
  two words. Tap yours for its goal and progress. The opponent's drawn cards land below their plate.
  A gold pact is the same dark plate inlaid with gold (a fine gold edge, gold lettering, a ring round
  its mark), never a bright gold bar (owner, 2026-12-18: "not a fan of the gold buttons").
- **The plate under its lamp** (owner, 2026-12-18: "make it quietly special. Like light and glow or
  shadows but matt and flattish ... Memorable simplicity"). A plate is a matte slab, no grain and no
  bevel, under the game's one lamp above: the light pools at its top centre, its top edge catches the
  light and fades out to the corners, and it casts a short shadow straight down. The engraving is
  itself a soft light: lit while the pact is live, out when the plate is face down to you, broken,
  failed or burned. A punched plate lets the lamp through its hole, so a met goal shows a small point
  of light. A burned plate goes dark under a clean red line. A hover brings the lamp a little closer;
  a press sinks the plate 1px. Nothing moves at rest (web/tests/pact-plate-light.test.ts).
- **The table** (2026-12-18; owner: "there is no way to look up what the pact options are"). Tap
  their sealed plate at any time: ON THE TABLE lists the three pacts that were dealt, each as a plate
  with its goal in words and what it pays ("GOAL +7"). A pact the board has already ruled out (a goal
  met, a vow broken) is dimmed with RULED OUT, so the table also helps the reading. On your turn,
  with your call unused, the rows can be chosen and the key below says CALL ±7: that is Call It. A
  press and hold opens the same table (the press's own length decides, so a busy phone never turns a
  hold into a tap). After your call the table says YOUR CALL IS USED and marks the pact you named.
- **On a computer the table is always on show** (2026-12-18; owner: "in the space above the cockpit
  design a window ... same with PACTS in all aspect"). The desk window above the cockpit
  (docs/DESKTOP-STEAM.md, D1) opens on a PACTS pane once the pacts are sealed: your pact and its
  meter on the left, their three possible pacts on the right as plain rows (no contour, a quiet fill
  for the chosen one), CALL under them. Pointing at a row puts its goal and what it pays on the
  line beside CALL. On a short window the rows sit three across as plates. Tapping their plate
  brings the pane forward instead of opening the sheet.
- **The moments.** PUNCH (a goal met), BREAK (a vow broken), and the CALL: whoever calls, the call is
  staged between the plates for long enough to read: YOU CALL or THEY CALL, the plate they named,
  then the verdict (RIGHT +7, or WRONG · THEM −7). Right: the named plate is BURNED and the caller
  gains its points. Wrong: MISS, the caller loses them. Each used call stays marked under its
  caller's plate ("CALL +7"), and your plate's panel says what they called. Each moment is one sound
  and one movement; with Reduce motion it is a fade. Nothing moves while you wait.
- **The reveal.** At a score ending the title says REVEAL, the sealed plates turn over and the pact
  points are counted into the totals on the finish card. At a Strangle the title says STRANGLE, the
  plates turn over and no points are counted (section 5). The score display says the match's result
  (WIN, LOSS, DRAW) only once the reveal has counted it, never the board's result alone: pacts can
  turn a lost board into a win.
- **Saved like any match.** Only the run (seed, week, bot, the table, both picks, the calls) is
  stored (`severgrow.pact.run.v1`); the plates are rebuilt from the match's own moves, so undo, a
  reload and the finish card agree with the rules. A reload mid-match comes back with the same
  plates, calls and points.
- **Test links.** `?pactseed=123&pactweek=2026-W51` gives the same deal and bot every time.

Browser suite: `web/e2e/pact-mode.ts` (Chromium) and `pact-mode-ios.ts` (WebKit), in CI. It checks
the key, the pick and gold rules and where the plates sit at seven screen sizes (clear of the board,
the header and the cockpit), then plays two whole matches against the bot at phone size: one with a
right call, a punch, a reload and a score ending; one with a wrong call, a broken vow, Reduce motion
and a Strangle. Along the way a tap opens the table (each goal whole, 44px rows), my call and the
bot's call are each staged and read, and the bot calls in at least one match.
