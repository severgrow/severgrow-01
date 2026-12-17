# PACT — rules (source of truth for the mode)

PACT is a separate duel mode played on top of an unchanged FUTASAKU match. `docs/SPEC.md` still
decides every move, every score and every normal ending; this file only adds the pact layer. Code:
`src/pact/` (pure, deterministic, no clocks or randomness; checked by `tests/hygiene-pure.test.ts`).
Tests: `tests/pact/`. Rules version: `pact-0.1` (`PACT_RULES_VERSION`), the pool numbers are
provisional until the balance pass (Phase 1b) is done and the owner has seen the table.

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

- The full pool has 24–25 pacts (8 GOAL, 9 END, 8 VOW in `pact-0.1`).
- Each ISO week (Monday to Sunday, e.g. `2026-W51`) has **12 active**: 4 of each kind, a seeded
  shuffle of the pool by the week key (`activePacts(week)`). Over a year every pact comes round.
- Plates read at most two words plus a number (`CUT 6`, `NO BOMBS`, `4 TILES 8+`).
- No pact depends on luck alone: every one has a plan a player can steer towards.

## 8. Pool in pact-0.1 (before balance)

Own-turn numbers; "ring" = the open, non-rock cells next to a home; "gold" = rich hexes.

| Tree     | Plate         | Says              | Kind | V | Done when |
| -------- | ------------- | ----------------- | ---- | - | --------- |
| Ash      | ROOT CUTTER   | CUT 6             | GOAL | 4 | one move cuts off 6+ of their tiles |
| Elm      | THIEF         | TAKE A 7+         | GOAL | 4 | you take (overgrow) a tile of strength 7+ |
| Pine     | GRAND BLOOM   | BLOOM 5           | GOAL | 5 | one Bloom of 5 cards |
| Spruce   | FOUR KIND     | SET OF 4          | GOAL | 4 | one Bloom of four cards of a rank |
| Walnut   | TWIN BLOOM    | 2 PER TURN        | GOAL | 4 | two Blooms in one turn |
| Chestnut | HARDEN        | STRENGTHEN 3      | GOAL | 3 | three Strengthens |
| Hawthorn | FIRST STRIKE  | HIT BY 3          | GOAL | 3 | you take, Bomb, Blast or cut their tiles by your turn 3 |
| Magnolia | GOLD RUSH     | 2 GOLD ONCE       | GOAL | 4 | one move claims 2 gold hexes |
| Oak      | HEARTWOOD     | CENTRE            | END  | 3 | you own the centre |
| Birch    | LOW ROAD      | MAX 5             | END  | 4 | 5+ tiles, none above strength 5 |
| Holly    | HIGH GROUND   | 4 TILES 8+        | END  | 4 | four tiles of strength 8+ |
| Willow   | SIEGE         | THEIR RING 3      | END  | 4 | three tiles in their ring |
| Alder    | STRONGHOLD    | FULL RING         | END  | 4 | every ring cell of your home is yours |
| Cedar    | GOLD VEIN     | 3 GOLD            | END  | 4 | three gold hexes |
| Larch    | FAR REACH     | REACH 5           | END  | 3 | a tile 5 steps from your home |
| Fig      | COMEBACK      | BEHIND AT 5       | END  | 5 | behind after your turn 5, ahead on base score at the end |
| Juniper  | TIGHT KNOT    | ALL WITHIN 2      | END  | 4 | 6+ tiles, all within 2 of your home |
| Yew      | PATIENCE      | BLOOM AFTER 6     | VOW  | 3 | no Bloom before your turn 6 |
| Olive    | PACIFIST      | NO BOMBS          | VOW  | 3 | no Bomb or Blast |
| Lime     | GENTLE        | NO TAKING         | VOW  | 5 | never take a tile |
| Rowan    | WARD          | HOME CLEAR        | VOW  | 4 | their tile never stands in your ring |
| Baobab   | UNTOUCHED     | MAX LOSS 4        | VOW  | 5 | lose at most 4 tiles |
| Beech    | LOW HAND      | MAX CARD 6        | VOW  | 4 | never play a card above 6 |
| Plane    | DECK ONLY     | NO PILE           | VOW  | 3 | never draw from the throw pile |
| Aspen    | QUIET ROOTS   | NO STRENGTHEN     | VOW  | 3 | never Strengthen |

## 9. Decisions behind the rules (and why)

- **One GOAL, one END and one VOW per deal**, sharing a tag: three different shapes of plan, and a
  caller has real tells to read (does their play look like a hunt, a hold or a restraint?).
- **Thresholds rescaled to the real match length.** The brief's examples ("turn 12", "lose no
  tile", "5 of 6 around their home") assumed longer games; measured games are ~10 own turns each and
  a player loses ~14 tiles on average, so those would be near-impossible.
- **"None next to your home" was dropped from GOLD VEIN**: there is never gold next to a home.
- **Strangle stays absolute**: pacts never undo a Strangle.
- **Tie-break unchanged**: tile strengths, as in the normal game.
- **Gold failure costs V (not 2V)**: so gold is worth it exactly when you complete more than half
  the time (2V·p − V·(1−p) > V·p ⇔ p > ½).

## 10. Records and replays

A PACT match is the engine's seed plus the week, both picks and the log of moves and calls
(`PactMatchRecord`). `replayPactMatch` rebuilds it exactly; a record from an unknown pact-rules
version is refused.
