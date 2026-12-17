# PACT — rules (source of truth for the mode)

PACT is a separate duel mode played on top of an unchanged FUTASAKU match. `docs/SPEC.md` still
decides every move, every score and every normal ending; this file only adds the pact layer. Code:
`src/pact/` (pure, deterministic, no clocks or randomness; checked by `tests/hygiene-pure.test.ts`).
Tests: `tests/pact/`. Rules version: `pact-0.4` (`PACT_RULES_VERSION`). The pool was tuned by the
balance pass (Phase 1b, section 11) and waits for the owner's look at the table.

## 1. The deal

- During the Who-starts ritual both players see the same **three pacts**: one GOAL, one END and one
  VOW, drawn from this week's active pool. The three always share at least one tag (attack, bloom,
  gold, home …), so the choice is between related plans.
- Each player **secretly picks one**. Both may pick the same pact.
- A pick can be made **gold**. The other player sees that a plate is gold, never which pact it is.
- The deal comes from the week and the match seed only (`dealOffer(week, seed)`), so a replay or
  the server can rebuild it.

## 2. Plates and points

| Plate             | Normal | Gold |
| ----------------- | ------ | ---- |
| Completed / kept  | +V     | +2V  |
| Failed / broken   | 0      | −V   |
| Burned (Call It)  | 0      | 0    |

V is the pact's value, 3 to 5, printed on the plate.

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

- The full pool has 24 pacts: 8 GOAL, 8 END, 8 VOW (`pact-0.4`).
- Each ISO week (Monday to Sunday, e.g. `2026-W51`) has **12 active**: 4 of each kind, a seeded
  shuffle of the pool by the week key (`activePacts(week)`). Over a year every pact comes round.
- Plates read at most two words plus a number (`TAKE 10`, `NO BOMBS`, `3 GUARDS 8+`).
- No pact depends on luck alone: every one has a plan a player can steer towards.

## 8. Pool in pact-0.4

Own-turn numbers; "ring" = the open, non-rock cells next to a home; "gold" = rich hexes (the centre
and two pairs). The numbers live in one place (`PACT_NUMBERS`, `src/pact/pool.ts`), so a plate and
its rule cannot disagree. V is set from the balance pass (section 11).

| Tree       | Plate        | Says            | Kind | V | Done when |
| ---------- | ------------ | --------------- | ---- | - | --------- |
| Elm        | THIEF        | TAKE 10         | GOAL | 4 | you have taken (overgrown) 10 of their tiles |
| Walnut     | TWIN BLOOM   | 2 PER TURN      | GOAL | 5 | two Blooms in one turn |
| Chestnut   | HARDEN       | STRENGTHEN 3    | GOAL | 4 | three Strengthens |
| Hazel      | SPRINT       | 7 TILES EARLY   | GOAL | 4 | 7 tiles by the end of your turn 3 |
| Blackthorn | ONSLAUGHT    | TAKE STREAK 4   | GOAL | 4 | you take a tile on 4 of your turns in a row |
| Cedar      | GOLD VEIN    | HOLD 4 GOLD     | GOAL | 4 | you hold 4 gold hexes at once |
| Rowan      | CROWN        | CENTRE 5 TURNS  | GOAL | 4 | 5 of your turns in a row end with the centre yours |
| Banyan     | CANOPY       | 12 TILES        | GOAL | 4 | you have 12 tiles at once |
| Oak        | HEARTWOOD    | CENTRE          | END  | 3 | you own the centre |
| Willow     | SIEGE        | THEIR RING 2    | END  | 5 | two of your tiles in their ring |
| Alder      | STRONGHOLD   | FULL RING       | END  | 4 | every ring cell of your home is yours |
| Juniper    | TIGHT KNOT   | ALL WITHIN 2    | END  | 5 | 6+ tiles, all within 2 of your home |
| Cypress    | COMPASS      | 2 CORNERS       | END  | 5 | two of the four side corners (not the two next to a home) |
| Redwood    | BASTION      | 3 GUARDS 8+     | END  | 3 | three tiles of strength 8+ in your ring |
| Teak       | HARDWOOD     | MIN 4           | END  | 4 | 5+ tiles, none below strength 4 |
| Hornbeam   | NINE LIVES   | 3 NINES         | END  | 4 | three of your tiles are 9s |
| Yew        | PATIENCE     | BLOOM AFTER 4   | VOW  | 4 | no Bloom before your turn 4 |
| Olive      | PACIFIST     | NO BOMBS        | VOW  | 4 | no Bomb or Blast |
| Lime       | GENTLE       | TAKE MAX 5      | VOW  | 4 | never more than 5 takes |
| Sycamore   | TRUCE        | HIT AFTER 4     | VOW  | 3 | no take, Bomb, Blast or cut before your turn 4 |
| Beech      | LOW HAND     | NINES MAX 2     | VOW  | 4 | never more than two 9s put on the board (a Strengthen to 9 counts) |
| Maple      | HUMBLE       | GOLD MAX 1      | VOW  | 4 | never hold more than one gold hex at once |
| Spruce     | HIGH HAND    | MIN CARD 3      | VOW  | 3 | never put a 1 or a 2 on the board |
| Birch      | MERCY        | CUT MAX 2       | VOW  | 4 | never cut off more than 2 of their tiles from their home |

## 9. Decisions behind the rules (and why)

- **One GOAL, one END and one VOW per deal**, sharing a tag: three different shapes of plan, and a
  caller has real tells to read (does their play look like a hunt, a hold or a restraint?).
- **Thresholds rescaled to the real match length.** The brief's examples ("turn 12", "lose no
  tile", "5 of 6 around their home") assumed longer games; measured games are ~10 own turns each and
  a player loses ~14 tiles on average, so those would be near-impossible.
- **Every pact must cost something.** A pact is cut when the bots made it as often without trying
  as when going for it (nothing to steer), when going for it cost nothing (free points), when it cost
  more than it paid, or when it was never made. Section 11 lists each cut and its numbers.
- **A goal tied to an early turn** (SPRINT, FIRST LIGHT) simply fails if it is not met by then; the
  plate stays face down until the end, so the other player cannot tell it is dead.
- **Strangle stays absolute**: pacts never undo a Strangle.
- **Tie-break unchanged**: tile strengths, as in the normal game.
- **Gold failure costs V (not 2V)**: so gold is worth it exactly when you complete more than half
  the time (2V·p − V·(1−p) > V·p ⇔ p > ½).

## 10. Records and replays

A PACT match is the engine's seed plus the week, both picks and the log of moves and calls
(`PactMatchRecord`). `replayPactMatch` rebuilds it exactly; a record from an unknown pact-rules
version is refused.
