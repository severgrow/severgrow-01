# PACT — tried, and taken out (2026-12-24)

PACT was an extra layer on an ordinary match, only ever on `/test/`. It went through three shapes
(points for secret goals, then vows, then three secret one-use powers) and never earned its place.

- **Why it went** (owner, 2026-12-23, of the powers): "It's lowkey just an extra move for free. Pacts
  were adding some depth of poker style play ... not just noise. Needs a rework or be abandoned as an
  extension idea." The bots' numbers agreed: a power decided few matches, and guessing one was mostly
  a guess.
- **The last commit with the code:** `d811edc4` (rules, bots, balance tables, the screen, the browser
  suites). To look at it: `git show d811edc4:src/pact/powers.ts`, `web/src/pact-mode/`.
- **What it taught us:** a hidden thing is only poker if hiding it changes what the OTHER player does
  before it comes out; free extras on top of a match read as noise; plates over the board cost more
  than they give on a phone.
- **What came after:** the raise, tested with bots first ([`RAISE.md`](RAISE.md)).

Everything below is history: section A is the last rules (the powers), section B the earlier shapes.
Paths in it no longer exist.

---

# A. The last rules: three secret powers

Version **pact-2.0** (`PACT_RULES_VERSION`, owner: "Build the powers", 2026-12-23). PACT is an ordinary
match ([`SPEC.md`](../SPEC.md)) with one secret on each side. Earlier versions, and why they went, are in
[`PACT-HISTORY.md`](PACT-HISTORY.md).

**In one breath:** three powers lie on the table. After two turns each player secretly takes one. You
can use yours once. Once per match you can guess theirs: right, it is gone; wrong, you lose yours.
There are no bonus points: the score is the board, as always.

## 1. The deal and the pick

- Three of the six powers, the same three for both players, from the match seed alone (`dealOffer`).
  They always lie in the same order.
- You pick at the start of **your own turn 3**, with two turns played. The pick is secret and final.
  Both players may hold the same power.
- **Why three** (the owner asked: 3, 4 or 5?): with three, a guess is a real read (one in three blind,
  better once you have watched them), and three plates with a picture and a few words fit over the
  hand on the smallest phone. With five the guess is a lottery and nobody remembers what is out there.

## 2. The six powers

| Power | What it does | In detail |
|---|---|---|
| DOUBLE | Grow twice this turn | One more Grow this turn, under the ordinary rules |
| BRIDGE | Grow on a rock | A rock touching your land becomes your tile, strength 9 |
| WALL | Turn a tile into rock | An empty tile, or an enemy tile of any strength, becomes rock. Never beside a home, never your own tile |
| STEAL | Take a tile of 5 or less | An enemy tile (not a home) of strength 5 or less that touches yours becomes yours, at its strength |
| HOLD | Stops the first cut | Works by itself: the first time a move cuts your land, the cut fails |
| FRESH HAND | Swap your whole hand | Your hand goes under the Draw pile and you draw as many new cards |

A power costs no card and is not your Grow for the turn. What a power takes away can cut land or
surround a home, exactly as a move can.

## 3. When, and what follows

- You may use yours **once, on your own turn, after the draw and before the throw** (`canUse`).
- **HOLD** (`applyHold`): when the other player's move would cut you, everything of yours that move
  took or cut off stands as it stood, the attacker's new tile is gone, and the card is spent. HOLD is
  used up. It never undoes a move that ends the match: a surrounded home is still lost.
- After a power the match goes on from that position. Nothing said or used at the table can be undone.

## 4. The guess

- **Once per match, on your own turn, while both of you still hold a power** (`canGuess`).
- Right: theirs is gone, unused. Wrong: yours is gone, and the power you named is ruled out.

## 5. How a match ends

As in any match: points on the board, or a surrounded home. A power held to the end is worth nothing.
The finish card says what they held if it was never shown.

## 6. Kept apart from the game

`src/pact/` is a pure layer over an unchanged engine. `usePower`, `guess` and `pick` turn one plain
position into another; `afterMove` lets HOLD answer an engine move. The normal game's rules, bots and
history are untouched. Six powers at the most are ever in play in one version; a new one goes through
section 8 first.

## 7. The bots at the table

The bot plays every ordinary move as the bot it already is (`src/bots/pact/`). It only
- **picks** (`pactPick`): what each power promises on this board, plus a little of its own taste, so it
  cannot be read from the deal alone;
- **uses** (`pactUse`): each tile power is tried on every tile it may go on and scored for land, cuts,
  reach and safety round both homes; it is spent when that beats what waiting is worth (`NEED`), a bar
  that falls as the pile runs out;
- **guesses** (`pactGuess`): from what is on the table, what the board made tempting at the pick and
  which powers would have been used by now. It never sees your power.

Its numbers live in `src/bots/pact/tuning.ts`.

## 8. Balance

Bot 7 against itself, the same 240 deals each time (2026-12-23). **Alone**: one player holds the power and
the other has none. **Both**: the real mode, with the final picks and guesses.

| power | alone: wins | average lead | used | surround | both: picked when offered | wins |
| --- | --- | --- | --- | --- | --- | --- |
| no power | 48% | 0.5 | - | 6% | - | - |
| DOUBLE | 56% | 2.7 | 93% | 6% | 33% | 54% |
| BRIDGE | 55% | 1.4 | 76% | 6% | 36% | 49% |
| WALL | 60% | 2.5 | 95% | 5% | 29% | 44% |
| STEAL | 59% | 2.8 | 98% | 7% | 30% | 46% |
| HOLD | 63% | 3.9 | 91% | 10% | 44% | 53% |
| FRESH HAND | 53% | 0.4 | 90% | 8% | 28% | 51% |

With 240 games a win rate is good to about 6 points either way.

- Both holding one: 4% of matches end by surround and 9.7 own turns each; the lead changes hands 3.5 times,
  as in a normal match. A power is spent in 93% of matches.
- Guesses: 16% of players make one, and 57% of those are right.

Bot 9, the strongest ordinary bot, against itself (200 matches a row, DOUBLE alone 125 and BRIDGE alone 175):

| power | alone: wins | average lead | surround | both: picked when offered | wins |
| --- | --- | --- | --- | --- | --- |
| no power | 52% | 0.0 | 11% | - | - |
| DOUBLE | 53% | 1.5 | 11% | 33% | 48% |
| BRIDGE | 53% | 0.4 | 9% | 37% | 46% |
| WALL | 65% | 2.5 | 12% | 31% | 58% |
| STEAL | 53% | 1.0 | 10% | 26% | 58% |
| HOLD | 67% | 4.5 | 15% | 36% | 56% |
| FRESH HAND | 51% | 0.5 | 12% | 35% | 40% |

- Both holding one: 13% of matches end by surround against 11% normally, 9.3 own turns each, and the lead
  changes hands 3.8 times against 3.7. Guesses: 14% of players, 61% right.
- To watch: HOLD and WALL are the strongest and FRESH HAND the weakest in strong play. In the real mode
  (both hold one) the "wins" column rests on about 50 to 80 picks a power, so it is good to about 12 points.

## 9. Changed while it was being balanced

- **WALL** began as "a rock on an empty tile" and was worth nothing (50% wins with it, against 48%
  with no power). It now also crushes an enemy tile.
- **HOLD** began as "your next cut-off tiles stay alive until your next turn" and was worth nothing
  either: the land fell a turn later. Now the first cut simply fails.
- BRIDGE on gold, STEAL up to 9 and a FRESH HAND with one more card were tried; none helped.

## 13. The playable mode on /test

PACT can be played on futasaku.com/test/ offline. It is not on the live address: one switch,
`PACT_LIVE` in `web/src/test-route.ts` (false; turning it on needs the owner's word). Code:
`web/src/pact-mode/`.

- **The key.** PLAY has a PACT key with a small gold dot. It opens after **level 20** (owner,
  2026-12-23; `PACT_UNLOCK_LEVEL`). Pressing it again while a PACT match is unfinished resumes it.
- **The opponent** is one of the top four bots (9, Ironwood, Strangler Fig, Night Bloom), by the seed.
- **The strip.** Everything PACT asks is asked in one place: a strip over the cockpit with the three
  plates side by side, each a picture, a name and a few words. It stands between the board and the
  hand (`strip-box.ts`), so both stay in view. It asks for the pick (TAKE), the use (USE) and the guess
  (choose a plate, press GUESS, and the key asks SURE?). While it asks for the pick no
  move can be made and it cannot be shut; pausing still works.
- **A power is a card** (owner, 2026-12-23: "make the texture very close to cards. do same frames as
  well"): the game's own blank card for paper and frame (`cards/back-frame.webp`, cut in nine, already
  fetched), the hand's thickness and lamp, the name in the face of the card numbers. Each power is
  handled a little in its own places, never on the rim or the words. A used one has its print nearly
  rubbed off. That wear is one still picture (`scripts/build-plate-wear.py`), 6 kB, fetched with the mode.
- **Taking one** drops the plate into the PACT key, and the key's lamp lights as it lands.
- **The PACT key** sits in the cockpit bulb's seat (owner, 2026-12-19) and opens the strip. Its lamp
  shows your own power: out before the pick, ivory while you hold it, green when you can use it now,
  dim once used, red once lost (`keyLight`). An ordinary match gives the bulb back.
- **Choosing a tile** (`aim.ts`): the tiles the power may go on take a soft light on the board itself.
  A tap picks one, a second tap on it does it; a tap anywhere else, Escape or the key lets go.
- **The moments.** Their power, a HOLD and both guesses are staged in the strip's place long enough to
  read. A right guess snaps the plate in two. Your own power just happens on the board. With Reduce
  motion they fade. Nothing moves while you wait.
- **On a computer** the same strip lives in the desk window's PACT pane, always on show.
- **Three things to know** show once, before the first pick, and on the "?" key.
- **Saved like any match.** A power is not an engine move, so when one is used (or a word is said) the
  match's log starts again from that position (`Session.rebase`) and the table is stored with it
  (`severgrow.pact.run.v1`). The finish card offers no replay for a PACT match for the same reason.
- **Test links.** `?pactseed=123` gives the same deal and bot every time.

Browser suite: `web/e2e/pact-mode.ts` (Chromium) and `pact-mode-ios.ts` (WebKit), in CI: its header
lists what it checks.

---

# B. PACT — history (pact-0.6 to pact-1.0)

This is the rules file as it stood at pact-0.9
(2026-12-19): the earlier pools, the decisions behind them, every balance table and the pacts cut on
the way. Nothing here is a rule any more; it is kept so a cut pact or a tried idea is not tried twice.

PACT is a separate duel mode played on top of an unchanged FUTASAKU match. `docs/SPEC.md` still
decides every move, every score and every normal ending; this file only adds the pact layer. Code:
`src/pact/` (pure, deterministic, no clocks or randomness; checked by `tests/hygiene-pure.test.ts`).
Tests: `tests/pact/`. Rules version: `pact-0.9` (`PACT_RULES_VERSION`). The pool was tuned by the
balance pass (Phase 1b, section 11) and reworked on the owner's decisions of 2026-12-17,
2026-12-18 and 2026-12-19 (pacts pay 3-6, plates stay shut until the end, a call pays the plain
value, two counting vows replaced).

## 0. pact-1.0, the last version with points (2026-12-23, never on /test)

Nine pacts with a picture each, picked at your own turn 3, a call worth the pact's value and a late
raise that doubled it. It was built and measured, and it answered the wrong question: with the pact
bots a pact changed the move on only **34% of turns**, so most of a match was the ordinary game with a
bonus at the end. The owner was not convinced either ("fresher not only visually but rules gameplay
wise too so it's actually adding to the game"). It was replaced the same day by pact-2.0, secret
one-use powers with no points (section A). Kept from it: three on the table, the secret pick
at turn 3, the strip over the cockpit, the desk pane, the PACT key and its lamp. Code: commit
`381fcd3a`.

## 1. The deal

- During the Who-starts ritual both players see the same **three pacts**: one GOAL, one END and one
  VOW, drawn from this week's active pool. The three **look different on the board** as often as
  fairness allows: a pair the bots' reader tells apart less than 60% of the time from the other
  player's play (`LOOK_ALIKE` in `src/pact/lookalike.ts`, measured in section 11) shares a table
  only when needed to give every active pact its even share of deals. About two deals in three
  (65%) have no such pair (a plain even draw: about half). In pact-0.7 it was three in four; more
  pacts now attack the other player, and attacks look alike on the board, so no fair deal passes 66%.
  PACIFIST looks like five of the six goals (an attack held back reads like one still building), so
  a strict "never" would never deal it; the fair deal keeps it in play. pact-0.9 made look-alike
  tables rarer still within the fair shares (`ALIKE_PENALTY` 1/256), to keep 65% with the new vows.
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

V is the pact's value, **3 to 6**, printed on the plate (owner, 2026-12-19: "16 points can change
the game too obviously"; it was 6 to 9). A player's base score is about 9 at a score ending and the
middle base margin is 7, so a pact is now a strong nudge, not the match: re-scoring the 1,000
recorded pact-0.8 bot matches at these values, the pacts would have decided 15% of score endings
(was 25%), pact points per player about 3 (was 7), the biggest swing 17 (was 42).

**Only a GOAL or an END pact can be gold** (owner, 2026-12-17). A vow is kept by doing nothing, so
a gold vow was close to free points: when the bots committed to one they kept it 83-100% of the
time.

## 3. The three kinds

- **GOAL** — something to do. It punches (+V) **the moment** it is met. If the match reaches a
  score ending without it, it fails.
- **END** — something to hold on the final board. Judged only at a **score ending**: kept or failed.
- **VOW** — something never to do. It breaks **the moment** it is broken. A vow not broken by a
  score ending is kept.

**A plate stays face down to the other player until the match ends** or a right call burns it
(owner, 2026-12-19: "sometimes 2 of 3 pacts are ruled out so it's obvious which one to pick to
call"). Its owner sees it punch or break at once (their own lamp and points); the other player sees
nothing turn and their score does not move until the reveal. A goal met or a vow broken in plain
sight is a clue to read, never proof. Until pact-0.8 the plate turned face up the moment it settled,
so the other player could cross pacts off the table: in 240 bot matches one seat in 25 was down to a
single pact while still sealed, and by own turn 9 seven views in ten had only two left.

## 4. Call It

Once per match, on your own turn, as a free action (before or between your moves), you may name the
pact you think is on the other player's face-down plate, whether or not it has already settled in
secret. You name one of the three on the table.

- **Right**: their plate burns (it scores and costs nothing, even if it had already punched or
  broken) and you gain its V.
- **Wrong**: you lose the V of the pact you named.

A call always pays the **plain value** of the pact named, gold or not (owner, 2026-12-19; until
pact-0.8 a call against a gold plate was doubled).

Guessing blind does not pay. Against a normal plate a blind guess is right one time in three: at
equal values (1/3)·V − (2/3)·V = −V/3. A gold plate is never a vow, so it is one of two and a blind
guess about breaks even on the call itself, but a right call also burns their 2V: gold invites a
call, which is its risk. Reading the board is what makes a call pay.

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

- The full pool has 15 pacts: 6 GOAL, 4 END, 5 VOW (`pact-0.9`). Owner, 2026-12-18: "PACT feels
  flat". At least half the goal and end pacts point at the other player and can be blocked by them
  (6 of 10: ONSLAUGHT, INVADER, TOPPLE, BREACH, DOORSTEP, CROWN): "being denied by a player who has
  read you is a feature, not a reason to cut". Five vows, the most tempting ones, each a clean "never"
  (owner, 2026-12-19: GENTLE and LOW HAND, which counted takes and 9s, were "not really fun"). Only
  two pacts are about walling up your own home (HEARTH, BASTION; there were four).
- Each ISO week (Monday to Sunday, e.g. `2026-W51`) has up to 4 of each kind active, and every kind
  always rests at least one: with 6 / 4 / 5 that is 4 goals, 3 end pacts and 4 vows (11 active), a
  seeded shuffle by the week key (`activePacts(week)`). Over a year every pact comes round.
- Plates say it in plain player words (owner, 2026-12-17: "NO 1s OR 2s", not "MIN CARD 3"), short
  enough for one plate (at most 24 characters).
- No pact depends on luck alone: every one has a plan a player can steer towards.

## 8. Pool in pact-0.9

Own-turn numbers; "home ring" = the open, non-rock cells next to a home; "gold" = rich hexes (the
centre and two pairs); "their side" = nearer their home than yours (the centre is no one's). The
numbers live in one place (`PACT_NUMBERS`, `src/pact/pool.ts`), so a plate and its rule cannot
disagree. V is set from the balance pass (section 11). "Points at them": the other player can see it
coming and stop it.

| Tree       | Name         | Plate says               | Kind | V  | Points at them | Done when |
| ---------- | ------------ | ------------------------ | ---- | -- | -------------- | --------- |
| Blackthorn | ONSLAUGHT    | TAKE 4 TURNS IN A ROW    | GOAL | 4  | yes | you take a tile on 4 of your turns in a row |
| Acacia     | INVADER      | 6 ON THEIR SIDE          | GOAL | 5  | yes | 6 of your tiles at once nearer their home than yours |
| Spruce     | TOPPLE       | TAKE THEIR HIGHEST TWICE | GOAL | 4  | yes | twice, you take a tile that was their strongest on the board (ties count; a 9 cannot be taken, so their 9s guard the rest) |
| Hawthorn   | BREACH       | FOUR BY THEIR HOME       | GOAL | 4  | yes | 4 of your tiles at once in their home ring |
| Larch      | HEARTH       | SURROUND HOME BY TURN 5  | GOAL | 4  |     | every open cell next to your home is yours at once, by your turn 5 |
| Chestnut   | HARDEN       | STRENGTHEN 4 TIMES       | GOAL | 4  |     | four Strengthens |
| Alder      | DOORSTEP     | A TILE BY THEIR HOME     | END  | 5  | yes | a tile of yours in their home ring |
| Maple      | CROWN        | CENTRE AND 3 AROUND IT   | END  | 5  | yes | the centre and 3 of the 6 cells around it |
| Redwood    | BASTION      | FOUR 8s OR 9s BY HOME    | END  | 4  |     | four tiles of strength 8+ next to your home |
| Teak       | HARDWOOD     | NO TILE UNDER 4          | END  | 3  |     | 5+ tiles, none below strength 4 |
| Olive      | PACIFIST     | NO BOMBS                 | VOW  | 4  |     | no Bomb or Blast |
| Sycamore   | TRUCE        | NO ATTACK BEFORE TURN 6  | VOW  | 4  |     | no take, Bomb, Blast or cut before your turn 6 |
| Yew        | PATIENCE     | NO BLOOM BEFORE TURN 5   | VOW  | 4  |     | no Bloom before your turn 5 |
| Beech      | HOMEBODY     | STAY ON YOUR SIDE        | VOW  | 3  |     | never a tile nearer their home than yours |
| Lime       | MODEST       | NO GOLD TILES            | VOW  | 4  |     | never hold a gold tile (the centre is gold) |

Every value is three less than in pact-0.8, so the order and the gaps between pacts are the same.
HOMEBODY and MODEST are new in pact-0.9 (section 9).

## 9. Decisions behind the rules (and why)

- **One GOAL, one END and one VOW per deal, looking different on the board** (owner, 2026-12-17):
  three different shapes of plan, and a caller has real tells to read (does their play look like a
  hunt, a hold or a restraint?). Earlier deals only had to share a tag; that often put two pacts on
  the table that play the same way, which made Call It a coin toss.
- **Pacts that point at the other player** (owner, 2026-12-18: "PACT feels flat ... at least half
  the GOAL/END pacts must point at the opponent and be blockable"). A plate the other player can see
  coming and stop makes them play to the table too: reading a plate now changes how you play, not
  only whether you call. Being stopped by someone who has read you is part of the game, not a reason
  to cut. Such a pact is still cut if going for it does not help against a player who has NOT read
  it (the balance games): then it is luck. The new ones were sized so a bot makes them only about a
  tenth to a third of the time without trying: the centre alone (42%) and one take of their
  strongest tile (61%) were too common, so CROWN asks for three around the centre and TOPPLE for two
  takes; three tiles by their home was made 31% of the time without trying and 72% on gold, so
  BREACH asks for four.
- **Five vows, the tempting ones** (owner, 2026-12-18: "Keep 4-5 vows, the most tempting ones (NO
  BOMBS style)"). A vow is worth having when keeping it costs something you want to do: no Bombs, no
  early attack, no early Bloom, not crossing to their side, no gold. HUMBLE, HIGH HAND and MERCY
  went: they asked for little a player wanted (kept 73-84% of the time in pact-0.7).
- **Pacts pay 3 to 6** (owner, 2026-12-19: "pacts especially gold can be paying too much now - 16
  points can change the game too obviously"). Every V dropped by three; gold still pays +2V kept and
  −V lost, so a gold plate swings at most +12 / −6 (was +18 / −9). The bots weigh their plate as
  hard as before (`COMMIT` in `src/bots/pact/play.ts`), so a person still has a plan to read.
- **Plates stay shut until the end** (owner, 2026-12-19: "sometimes 2 of 3 pacts are ruled out so
  it's obvious which one to pick to call"). See section 3. A call may now name a plate that has
  already settled in secret; a right call burns it, punched or not.
- **A call pays the plain value** (owner, 2026-12-19). A doubled call against gold made one call
  worth up to 18 points; now a call moves the score by the named pact's V, 3 to 6.
- **GENTLE and LOW HAND went: counting is not fun** (owner, 2026-12-19: "some of them are not really
  fun"). "Take 4 at most" and "two 9s at most" asked a player to keep a tally, and broke on a move
  that looked like any other. Nine "never do X" vows were screened (bots 9-12, 50 games each, chased
  against plain play); a keeper had to be tempting to break (rarely kept by accident) and fair to
  keep (kept 40-65% of the time when going for it):

  | Vow tried | Kept without trying | Kept going for it | Verdict |
  | --------- | ------------------- | ----------------- | ------- |
  | STAY ON YOUR SIDE | 4% | 61% | **in, as HOMEBODY** |
  | NO GOLD TILES | 0% | 45% | **in, as MODEST** |
  | STAY OFF THE CENTRE | 5% | 87% | too easy |
  | NEVER TAKE THEIR GOLD | 11% | 76% | too easy |
  | NEVER TAKE THEIR HIGHEST | 0% | 94% | too easy |
  | NEVER CUT THEM OFF | 0% | 77% | too easy, and cost 5 base points |
  | NO 9s | 1% | 16% | too hard |
  | ONE BLOOM AT MOST | 2% | 14% | too hard, and trying did not help |

  The first try at the centre vow read the centre at the end of a turn, so the bots could not see a
  break coming one move ahead; it now counts the move that takes the centre (`centreTaken`).
- **Fewer pacts about walling up your own home** (owner, 2026-12-18). STRONGHOLD and TIGHT KNOT went;
  HEARTH (a race, by turn 5) and BASTION (strong guards) keep that plan in the pool.
- **Thresholds rescaled to the real match length.** The brief's examples ("turn 12", "lose no
  tile", "5 of 6 around their home") assumed longer games; measured games are ~10 own turns each and
  a player loses ~14 tiles on average, so those would be near-impossible.
- **Every pact must cost something.** A pact is cut when the bots made it as often without trying
  as when going for it (nothing to steer), when going for it cost nothing (free points), when it cost
  more than it paid, or when it was never made. Section 11 lists each cut and its numbers.
- **A pact must be steerable.** If going for it does not change how often it is made, it is luck,
  not a plan, and it goes (SPRINT, CANOPY, SANCTUARY, ROOT CUTTER, GRAND BLOOM …).
- **"Never" vows that a player can afford.** NO TAKING cost about 13 points of base-score margin
  when kept, far more than any V could pay, so pact-0.6 to 0.8 used "at most N" vows (TAKE MAX 5
  cost about 3). pact-0.9 drops the counting (above): each vow is a clean "never" whose cost a V of
  3 to 6 can pay.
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
  stake); a vow's from its normal rate. Bands (pact-0.9): V3 50-60%, V4 40-50%, V5 30-40%, V6 20-30%
  (until pact-0.8 the same bands were V6 to V9). V3 is the floor: an easy vow still costs base
  points to keep; V6 is the ceiling.
- **The deal keeps look-alikes apart but stays fair** (owner, 2026-12-17: "deal three pacts that look
  different on the board"). Look-alike = the bots' reader is right less than 60% of the time between
  the two. A strict "never two alike" would have quietly removed PACIFIST (in pact-0.9 it looks
  like five of the six goals; in pact-0.8 it was GENTLE) and, in some weeks, CROWN and DOORSTEP, so
  each active pact keeps its even share and look-alike tables are only as common as that needs
  (`tableWeights`, `src/pact/rotation.ts`).

## 10. Records and replays

A PACT match is the engine's seed plus the week, both picks and the log of moves and calls
(`PactMatchRecord`). `replayPactMatch` rebuilds it exactly; a record from an unknown pact-rules
version is refused.

## 11. Balance (Phase 1b, re-run in 1c, for pact-0.8 and pact-0.9)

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

### Results (pact-0.9; bots 9-12, 500 games per pact, 200 gold games per goal or end pact)

The owner's changes of 2026-12-19 (pacts pay 3-6, plates shut until the end, a call pays the plain
value, GENTLE and LOW HAND replaced). The bots weigh their plate exactly as in pact-0.8 (`COMMIT`,
section 9), so the 13 pacts kept from pact-0.8 keep their 9,000 chased games; HOMEBODY and MODEST
were played on the same deals (500 chased games each, and the 1,000 plain games again so both have
their twins): `PACT_JOBS=plain,chase bash src/sim/pact-balance-run.sh .tmp-probe/pact-09 9,10,11,12
125 0 25 1000 1000` (about half an hour on four cores, with the pact-0.8 files copied in first).

| Pact | Plate | Kind | V | Points at them | Free | Chase | Gold | Normal EV | Gold EV | Lift |
| ---- | ----- | ---- | - | -------------- | ---- | ----- | ---- | --------- | ------- | ---- |
| ONSLAUGHT | TAKE 4 TURNS IN A ROW | GOAL | 4 | yes | 26% | 41% | 45% | +1.2 | +0.4 | +6 |
| INVADER | 6 ON THEIR SIDE | GOAL | 5 | yes | 15% | 29% | 32% | +0.8 | −1.6 | +3 |
| TOPPLE | TAKE THEIR HIGHEST TWICE | GOAL | 4 | yes | 34% | 46% | 48% | +1.2 | +0.7 | +7 |
| BREACH | FOUR BY THEIR HOME | GOAL | 4 | yes | 10% | 34% | 42% | +0.5 | −0.5 | +3 |
| HEARTH | SURROUND HOME BY TURN 5 | GOAL | 4 | | 3% | 35% | 61% | +1.7 | +4.2 | +7 |
| HARDEN | STRENGTHEN 4 TIMES | GOAL | 4 | | 1% | 14% | 77% | +0.5 | +4.5 | +2 |
| DOORSTEP | A TILE BY THEIR HOME | END | 5 | yes | 25% | 32% | 32% | +0.5 | −1.2 | −3 |
| CROWN | CENTRE AND 3 AROUND IT | END | 5 | yes | 22% | 35% | 37% | +2.0 | +0.9 | +6 |
| BASTION | FOUR 8s OR 9s BY HOME | END | 4 | | 1% | 31% | 71% | +0.4 | +4.3 | +5 |
| HARDWOOD | NO TILE UNDER 4 | END | 3 | | 13% | 45% | 53% | +2.1 | +0.2 | +11 |
| PACIFIST | NO BOMBS | VOW | 4 | | 10% | 53% | – | +0.1 | – | +2 |
| TRUCE | NO ATTACK BEFORE TURN 6 | VOW | 4 | | 6% | 53% | – | +1.7 | – | +8 |
| PATIENCE | NO BLOOM BEFORE TURN 5 | VOW | 4 | | 14% | 51% | – | +1.1 | – | +7 |
| HOMEBODY | STAY ON YOUR SIDE | VOW | 3 | | 4% | 51% | – | +0.8 | – | −1 |
| MODEST | NO GOLD TILES | VOW | 4 | | 0% | 46% | – | +2.3 | – | +7 |

- **Every value sits in its band** (section 9; PACIFIST on the top edge of V4, as it sat on V7).
  The made rates of the kept pacts are pact-0.8's: only the points moved, three less per pact, so
  every expected value shrank by about the same 3 points times the made rate.
- **HOMEBODY** is almost never kept by accident (4%: every bot crosses the middle sooner or later)
  and kept half the time when going for it, by every bot alike (50-54%). Keeping it costs about a
  point of base margin and pays +0.8 a match: a fair trade, not free points. **MODEST** is never kept
  by accident (no bot leaves every gold tile alone) and kept 46% of the time when going for it;
  giving the centre and the gold up cost the bots nothing measurable (+0.4 margin, inside the
  noise of 500 games), so its points come from how hard it is to keep, like HARDWOOD's.
- **Gold** still pays on HEARTH, HARDEN and BASTION (+4.2 to +4.5), about even on ONSLAUGHT, TOPPLE,
  HARDWOOD and CROWN, and loses on INVADER, BREACH and DOORSTEP: the choice still matters.
- **Call It** (judged on 4,680 games the reader never trained on; the reader now reads every own turn,
  settled or not, as a person must): a blind guess loses 1.2 points a call. The reading caller calls
  in 69% of matches and is right 69% of the time (+1.5 a call, +3.9 counting the plate it burns); on
  tables that look different, 80% and 72%. Calls now pay V (3 to 6), so a call is a solid swing,
  never a match on its own. The bots call far less often than this table: section 12.

### Results (pact-0.8; bots 9-12, 500 games per pact, 200 gold games per goal or end pact)

The owner's pool change (2026-12-18: "PACT feels flat ... then re-run balance"). 1,000 plain games
and 9,500 chased games on new deals (`bash src/sim/pact-balance-run.sh .tmp-probe/pact-08 9,10,11,12
125 50 25 1000 1000`, about two hours on four cores), then `npx tsx src/sim/pact-balance.ts
--job=report --dir=.tmp-probe/pact-08`. Columns as below; "Points at them": the other player can see
it coming and stop it.

| Pact | Plate | Kind | V | Points at them | Free | Chase | Gold | Normal EV | Gold EV | Lift |
| ---- | ----- | ---- | - | -------------- | ---- | ----- | ---- | --------- | ------- | ---- |
| ONSLAUGHT | TAKE 4 TURNS IN A ROW | GOAL | 7 | yes | 26% | 41% | 45% | +2.4 | +1.5 | +6 |
| INVADER | 6 ON THEIR SIDE | GOAL | 8 | yes | 15% | 29% | 32% | +1.7 | −1.7 | +3 |
| TOPPLE | TAKE THEIR HIGHEST TWICE | GOAL | 7 | yes | 34% | 46% | 48% | +2.5 | +2.0 | +7 |
| BREACH | FOUR BY THEIR HOME | GOAL | 7 | yes | 10% | 34% | 42% | +1.5 | +0.3 | +3 |
| HEARTH | SURROUND HOME BY TURN 5 | GOAL | 7 | | 3% | 35% | 61% | +2.8 | +6.7 | +7 |
| HARDEN | STRENGTHEN 4 TIMES | GOAL | 7 | | 1% | 14% | 77% | +1.0 | +8.5 | +2 |
| DOORSTEP | A TILE BY THEIR HOME | END | 8 | yes | 25% | 32% | 32% | +1.4 | −1.3 | −3 |
| CROWN | CENTRE AND 3 AROUND IT | END | 8 | yes | 22% | 35% | 37% | +3.1 | +1.2 | +6 |
| BASTION | FOUR 8s OR 9s BY HOME | END | 7 | | 1% | 31% | 71% | +1.3 | +7.7 | +5 |
| HARDWOOD | NO TILE UNDER 4 | END | 6 | | 13% | 45% | 53% | +3.5 | +2.0 | +11 |
| PACIFIST | NO BOMBS | VOW | 7 | | 10% | 53% | – | +1.8 | – | +2 |
| TRUCE | NO ATTACK BEFORE TURN 6 | VOW | 7 | | 6% | 53% | – | +3.3 | – | +8 |
| PATIENCE | NO BLOOM BEFORE TURN 5 | VOW | 7 | | 14% | 51% | – | +2.6 | – | +7 |
| LOW HAND | TWO 9s AT MOST | VOW | 7 | | 20% | 45% | – | +3.4 | – | +11 |
| GENTLE | TAKE 4 AT MOST | VOW | 6 | | 11% | 58% | – | +1.4 | – | +2 |

- **Every value sits in its band** (within 3 points, section 9). PACIFIST and TRUCE sit on the top
  edge of V7 (53%); at V6 both fell to 41-47% (a lower stake makes the bots give a vow up sooner),
  so V7 is where they settle. BREACH, BASTION and HARDWOOD sit on a band edge the same way.
- **The pacts that point at the other player all answer to trying**: going for them adds 7 to 24
  points over plain play (BREACH +24, ONSLAUGHT +15, INVADER +14, CROWN +13, TOPPLE +12). DOORSTEP
  is the weakest: +7 (the cut line is 8) and a 3-point lower win rate when chased. It stays because it
  is the owner's own example and the simplest threat on the table (one tile by their home at the
  end, so the other player must watch their door all match); a person who plans for it should do
  better than the bots, which drift there late. It is the first to rework if players find it flat
  (for example two tiles by their home).
- **Two vows got harder** in this run. GENTLE (take 5 at most) was kept 70% of the time and TRUCE (no
  attack before turn 5) 64%, both above V6's 60%. GENTLE now allows 4 takes (58%) and TRUCE runs to
  turn 6 (47% at V6, so V7: 53%). HUMBLE, HIGH HAND and MERCY, kept 73-84%, went (section 9).
- **Gold** pays on HEARTH, HARDEN and BASTION (gold EV +6.7 to +8.5), about even on ONSLAUGHT,
  TOPPLE, HARDWOOD, CROWN and BREACH, and loses on INVADER and DOORSTEP: the choice still matters.
- **Call It** (judged on 4,680 games the reader never trained on): a blind guess loses 1.9 points a
  call. The reading caller calls in 69% of matches and is right 65% of the time (+3.1 a call, +5.0
  counting the plate it burns); on tables that look different, 76% and 67%. That is a little lower
  than pact-0.7 (right 70%): attacks look alike on the board, which is also why fewer tables look
  different (section 1). The bots call far less often than this table: section 12.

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
| STRONGHOLD (home surrounded at the end), TIGHT KNOT (all within 2 of home) | owner, 2026-12-18: fewer pacts about walling up your own home |
| HUMBLE (one gold at most), HIGH HAND (no 1s or 2s), MERCY (cut off 2 at most) | owner, 2026-12-18: keep the 4-5 most tempting vows; these were kept 73-84% of the time and asked for little |
| ROOT CUTTER (cut off 4 at once, pact-0.8 try) | 29% without trying, 34% going for it, 31% on gold (100 games each, after the bot was taught to aim at the base of their long arms): weak steer |
| DROUGHT (they hold no gold at the end) | 27% without trying, 22% going for it: no steer |
| GENTLE (take 4 at most), LOW HAND (two 9s at most) | owner, 2026-12-19: "not really fun": a tally to keep, broken by a move that looks like any other; replaced by two clean "never" vows (section 9). The name HOMEBODY came back for STAY ON YOUR SIDE, a different rule from the cut "range 3" one |

Softened instead of cut (the "never" version cost far more than any V could pay):
NO TAKING → TAKE MAX 5, NO CUTS → CUT MAX 2, NO GOLD → GOLD MAX 1 (held at once),
MAX CARD 8 → NINES MAX 2.
pact-0.9 dropped the last two of these (GENTLE, LOW HAND): NO GOLD came back as a "never" vow
(MODEST), which bots 9-12 now keep 45% of the time when going for it.

## 12. PACT bots (Phase 2)

The pact bots are the normal bots 9-12 with three small additions, all pure and seeded (`src/bots/pact/`):

- **Pick** (`pick.ts`; owner, 2026-12-18: "varied picks (not the same four)"). Each bot weighs the
  three pacts by what each would be worth to it (how often it made it in the balance games, normal
  and gold, against the base points it gave up; `ODDS` in the generated `model.ts`), adds a little
  of its character, and then draws its pick from those worths: the best is likeliest but never
  certain. A pact `SPREAD` (1.25) points behind the best is taken half as often, 2.5 points behind a
  quarter as often, and so on (it was 2 when pacts paid 6-9; both it and the leaning shrank with the
  values, so the picks spread as before). Each rival leans to its style: Ironwood (10) to its home,
  strong tiles and the centre, and away from MODEST (the centre is gold); Strangler Fig (11) to the
  attacking pacts, away from the promises not to attack (TRUCE, HOMEBODY, PACIFIST); Night Bloom
  (12) to the patient vows, HOMEBODY and HARDWOOD.
- **Gold** (owner: "gold about 40%"). Each bot has a temper (`TEMPER`): it goes gold on a goal or end
  pick 40% of the time (level 9), 35% (Ironwood), 50% (Strangler Fig, the bold one) or 30% (Night
  Bloom, the careful one), a little more on a pact it makes often and less on one it seldom makes
  (1 point of chance per point gold is worth over a normal plate; at 5 the bots went gold on half
  their goal and end picks, because the pacts where gold pays most are also the ones they pick
  most), always between 10% and 80%. Never on a vow.
- **Bluff** (owner: "an occasional bluff"). In some matches (level 9: 15%, Ironwood 10%, Strangler
  Fig 5%, Night Bloom 30%) the bot opens playing like a different pact on the table, until its own
  turn 3 or 4, when a reader starts to call: it plays for the decoy in full and for its own goal or
  end pact at about a third. Its own vow keeps its full weight, a move that meets its own goal is
  still taken, a decoy goal is shown but never finished (a bluff is a few turns of looking like it,
  not points spent on a plate the bot does not hold), and a gold plate never fakes a vow (a gold
  plate is never a vow, so that would fool no one).
- **Play** (`play.ts`): the bot's normal move search with the pact's points added to how it scores a
  move, from a View only (it never sees the other plate).
- **Call It** (`read.ts`, `call.ts`): a small reading table (`READER`, trained by
  `src/sim/pact-reader-train.ts`) turns the public play into odds for each of the three pacts; the
  bot calls once those odds pass a line. Strangler Fig calls a turn earlier and less surely, Night
  Bloom a turn later and more surely.
- **When it calls** (`CALL_SCHEDULE` in `call.ts`; owner, 2026-12-18: "Call It in about half of
  matches, only on a strong read, so a call feels like an event"). From its own turn 5, and only when
  one pact on the table is 97% likely; the bar never falls. Strangler Fig: from turn 4 at 92%.
  Night Bloom: from turn 6 at 98%. Earlier the same day the bar started at turn 3 and fell to 55%
  ("the bot never calls"); that made a call nearly every match and a third of them wrong, because the
  reader is often 90% sure early and mistaken. Measured on the pact-0.8 pool
  (`.tmp-probe/call-policy.ts`, 40 matches per bot against itself, 60 against a pact-blind player):

  | Line | Calls (vs itself) | Right (vs itself) | Calls (vs pact-blind) | Right (vs pact-blind) |
  | ---- | ----------------- | ----------------- | --------------------- | --------------------- |
  | falling: turn 3, 85%, −6 a turn, floor 55% | 88-98% | 58-71% | 72-87% | 31-44% |
  | now: turn 5, 97% | 38-73% | 66-79% | 22-43% | 29-44% |

  By bot, against itself: 9 calls in 60% of matches (right 79%), Ironwood 55% (77%), Strangler Fig
  73% (66%), Night Bloom 38% (67%). Against a person who plays to their plate the bots call in about
  half their matches; against one who ignores it, in about a quarter, and then they are often wrong:
  there is little to read.

  **pact-0.9** (plates shut until the end): the reader now reads every own turn, settled or not, and
  the same line was measured again (40 matches per bot against itself, 60 against a pact-blind
  player). It stays:

  | Line | Calls (vs itself) | Right (vs itself) | Calls (vs pact-blind) | Right (vs pact-blind) |
  | ---- | ----------------- | ----------------- | --------------------- | --------------------- |
  | turn 5, 97% (kept) | 30-70% (half on average) | 75-100% | 8-42% | 25-80% |
  | turn 5, 93% | 30-80% | 74-100% | 15-58% | 24-67% |
  | turn 4, 95% | 33-83% | 72-100% | 13-65% | 26-51% |

  By bot, against itself: 9 calls in 70% of matches (right 75%), Ironwood 30% (92%), Strangler Fig
  70% (93%), Night Bloom 30% (100%). A goal met in plain sight is a strong clue, so a call that comes
  is usually right; a lower bar mostly adds wrong calls against a player with little to read.

Only a gold plate's vow is ruled out (a gold plate is never a vow). A goal met or a vow broken in
plain sight is a clue the reader weighs, never proof: plates stay shut until the end (section 3), and
until pact-0.8 a settled plate turned face up and was crossed off.

### Bot results (pact-0.9; 250 matches per bot against itself, 125 against a naive player)

Runner: `bash src/sim/pact-bots-run.sh .tmp-probe/pact-bots-09 9,10,11,12 250 25 125` (about 25
minutes on four cores). The owner's changes of 2026-12-19: pacts pay 3-6, plates shut until the end,
a call pays the plain value, HOMEBODY and MODEST in for GENTLE and LOW HAND.

| Bot | Picks goal / end / vow | Gold | Most taken | Top four | Bluffs | Call It (bot vs bot) | Pacts decided |
| --- | ---------------------- | ---- | ---------- | -------- | ------ | -------------------- | ------------- |
| 9 | 24 / 32 / 44% | 41% | HARDWOOD, MODEST, TRUCE, PATIENCE | 48% | 17% | 49% of matches, right 87%, +2.9 a call | 8% |
| 10 Ironwood | 45 / 32 / 23% | 34% | TOPPLE, HARDWOOD, CROWN, HEARTH | 44% | 9% | 40%, right 89%, +3.0 | 7% |
| 11 Strangler Fig | 36 / 36 / 28% | 52% | CROWN, TOPPLE, BASTION, MODEST | 47% | 5% | 65%, right 76%, +2.0 | 10% |
| 12 Night Bloom | 28 / 39 / 33% | 36% | HARDWOOD, BASTION, HEARTH, TRUCE | 50% | 31% | 34%, right 93%, +3.3 | 9% |

- **Pacts decide 7-10% of score endings** between bots (pact-0.8: 19-29%): about one in eleven,
  where it was one in four. Pacts now add about 2 points a player per match (pact-0.8: 4-5) and
  make a fifth to a third of a final score (pact-0.8: about half). The re-score of pact-0.8's matches (section
  2) expected 15%; the real matches land lower because a call that comes is now usually right and
  burns the plate. If the owner wants a little more pull, values 4-7 are the next step.
- **Gold** on 41% of goal and end picks across the four, each bot by its temper, as before.
- **Varied picks**: every bot used all 15 pacts against itself; its four favourites are 44-50% of
  its picks. The two new vows are taken: MODEST by bot 9 and Strangler Fig (10-15%), HOMEBODY by
  Night Bloom and bot 9 (6-9%).
- **Call It** in 47% of matches between bots on average (pact-0.8: 47%), right 76-93% (66-80%),
  worth +2.0 to +3.3 a call. A goal met in plain sight is a strong clue even face down, so the call
  that comes is usually right. Against a naive player the bots call in 9-47% of matches and are
  often wrong (right 25-55%): someone who ignores their plate gives little to read.
- **Bluffs** in 5-31% of matches by bot. A call against a bluffing plate named the decoy 9-29% of
  the time (pact-0.8: 24-35%): a bluff fools a reader less now that every turn is read.
- **Against a naive player** the pact bot wins 47-48% of matches (41-45% on the board alone).
- **Strangles**: 7-15% of matches.

### Bot results (pact-0.8; 250 matches per bot against itself, 125 against a naive player)

Runner: `bash src/sim/pact-bots-run.sh .tmp-probe/pact-bots-08b 9,10,11,12 250 25 125` (about 45
minutes on four cores). Owner, 2026-12-18: "gold about 40%, varied picks (not the same four), an
occasional bluff, and Call It in about half of matches, only on a strong read".

| Bot | Picks goal / end / vow | Gold | Most taken | Top four | Bluffs | Call It (bot vs bot) | Pacts decided |
| --- | ---------------------- | ---- | ---------- | -------- | ------ | -------------------- | ------------- |
| 9 | 26 / 36 / 38% | 44% | HARDWOOD, LOW HAND, TRUCE, PATIENCE | 42% | 17% | 44% of matches, right 80%, +5.8 a call | 23% |
| 10 Ironwood | 41 / 31 / 27% | 35% | TOPPLE, HARDWOOD, BASTION, HEARTH | 41% | 9% | 42%, right 76%, +5.1 | 23% |
| 11 Strangler Fig | 36 / 39 / 25% | 52% | CROWN, TOPPLE, BASTION, HARDWOOD | 47% | 5% | 68%, right 66%, +3.5 | 29% |
| 12 Night Bloom | 28 / 34 / 38% | 36% | BASTION, LOW HAND, HARDWOOD, PATIENCE | 46% | 31% | 33%, right 75%, +5.1 | 19% |

"Gold": of goal and end picks. "Top four": the share of picks that went to the bot's four most
taken pacts; every bot took all 15.

- **Gold** on 42% of goal and end picks across the four (pact-0.7: 78-95%), each bot by its temper.
- **Varied picks**: every bot used all 15 pacts and its four favourites are under half its picks
  (pact-0.7: mostly HARDEN, BASTION, STRONGHOLD and HEARTH). Vows are now 25-38% of picks (11-14%).
- **Bluffs** in 5-31% of matches by bot. A call against a bluffing plate was right 59-68% of the
  time and named the decoy 24-35% of the time: a bluff works about one call in three.
- **Call It** in 47% of matches between bots on average (pact-0.7: 74-90%), right 66-80%, worth
  +3.5 to +5.8 a call. Against a naive player the bots call in 25-48% of matches and are often wrong
  (right 33-61%): someone who ignores their plate gives little to read.
- **Pacts decide 19-29% of score endings** between bots (pact-0.7: 16-17%; the owner's earlier aim
  was about 15%). Picks are no longer the same plates on both sides, so plate points cancel less.
  Open for the owner: if a pact should swing fewer matches, all values can come down a step.
- **Against a naive player** the pact bot wins 46-55% of matches (37-44% on the board alone).
- **Strangles**: 7-17% of matches (Strangler Fig the most).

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
- **Nothing of PACT on the board; the PACT key** (owner, 2026-12-19, over a picture of the plates
  hanging over the board's top cells: "this doesn't look elegant, covers the board etc. Make the
  pacts menu be a dark glass window that opens at the bulb icon while being lit different colors for
  different statuses. Exchange bulb with pact logo too, etc etc no more icons in the game"). For the
  match the cockpit's bulb key (Match Intel) is lent to PACT: same seat, size and keyboard key ('I'),
  its face the word PACT under one small lamp. The lamp shows your own pact: out before the pacts
  are sealed, ivory while yours is live, gold for a gold pact, green once kept or punched, red once
  broken, failed or burned (`keyLight` in `web/src/pact-mode/look.ts`). When the light changes the
  lamp strikes once and settles; nothing moves at rest. An ordinary match gives the bulb back.
- **The window.** The key opens the game's dark glass where Match Intel opens, in its glass and its
  place (over the cockpit, rising up to 112 px, clear of the logo; `web/src/player/reading-box.ts`
  is the one rule for both). It reads top to bottom: YOUR PACT (its state in its own light, GOLD),
  your pact as a row (its nameplate, its goal, what it pays), how far along, and the call made on it;
  then THEIR PACT. While theirs is face down (until the end, or a right call burns it) that is the
  table (below); once face up, the same row as yours. Where the window is wide (a tablet) the two sit side by side. Close, Escape, Back or a tap
  outside shuts it and focus returns to the key. No pictures in it: words, nameplates and light only.
  The pick and the reveal keep the plates with their engraved leaves.
- **The plate under its lamp** (owner, 2026-12-18: "make it quietly special. Like light and glow or
  shadows but matt and flattish ... Memorable simplicity"). A plate (the pick, the reveal, a
  nameplate in the window) is a matte slab, no grain and no bevel, under the game's one lamp above:
  the light pools at its top centre, its top edge catches the light and fades out to the corners, and
  it casts a short shadow straight down. The engraving is itself a soft light: lit while the pact is
  live, out when the plate is face down to you, broken, failed or burned. A punched plate lets the
  lamp through its hole. A burned plate goes dark under a clean red line. A gold pact is the same
  dark plate inlaid with gold, never a bright gold bar (owner, 2026-12-18: "not a fan of the gold
  buttons"). Nothing moves at rest (web/tests/pact-plate-light.test.ts).
- **The table** (2026-12-18; owner: "there is no way to look up what the pact options are"). While
  their pact is face down the window's lower half lists the three pacts that were dealt, each as its
  nameplate with its goal in words and what it pays ("GOAL +4"). Since pact-0.9 nothing they do in
  plain sight rules a pact out (section 3): only a gold plate's vow is dimmed with RULED OUT (gold is
  never a vow). On your turn, with your call unused, the rows can be chosen and the key below says
  CALL ±4: the named pact's plain value, never doubled. That is Call It. On a short phone or a phone on its side the rows scroll and CALL stays in view at the
  window's foot. After your call the table says YOUR CALL IS USED and marks the pact you named.
- **On a computer the table is always on show** (2026-12-18; owner: "in the space above the cockpit
  design a window ... same with PACTS in all aspect"). The desk window above the cockpit
  (docs/look/DESKTOP-STEAM.md, D1) opens on a PACTS pane once the pacts are sealed, saying the same as the
  window: yours on the left, their three possible pacts on the right as plain rows (no contour, a
  quiet fill for the chosen one), CALL under them. Pointing at a row puts its goal and what it pays on
  the line beside CALL. On a short window the rows sit three across as plates. There the PACT key
  brings the pane forward instead of opening the window.
- **The moments.** PUNCH (a goal met) and BREAK (a vow broken) of your own pact are one sound, the
  LED's words and the key's lamp striking its new colour. Theirs settles in secret (owner,
  2026-12-19): no sound, no words, and their score does not move until the reveal. The CALL, whoever calls, is staged in the window for long
  enough to read: YOU CALL or THEY CALL, the nameplate named, then the verdict (RIGHT +7, or WRONG ·
  THEM −7). Right: the named pact is BURNED and the caller gains its points. Wrong: MISS, the caller
  loses them. The window opens for the bot's call and shuts after it (it stays open if you had it
  open); after your own call it shuts. Each call stays written in the window under the pact it was
  made on ("THEY CALLED PATIENCE WRONG −7"). With Reduce motion the call fades instead of sliding.
  Nothing moves while you wait.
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
the PLAY key, the pick and gold rules, then the PACT key and its window at seven screen sizes:
nothing of PACT on the board, the key's face and gold light on a 44px target, the window over the
cockpit, on screen, clear of the logo, with no pictures in it, the three pacts readable and CALL
inside it, Escape handing focus back to the key; on a computer the key brings the desk pane forward
instead. Then it plays two whole matches against the bot at phone size: one with a right call, a
punch, a reload (the key comes back lit as it was) and a score ending; one with a wrong call, a broken
vow, Reduce motion and a Strangle, after which an ordinary match gives the bulb back. Along the way a
tap on the key opens the table (each goal whole, 44px rows), the key's lamp follows my pact, each
turned pact says its state and points in its own light, my call and the bot's call are each staged
and read, and the bot calls in at least one match.
