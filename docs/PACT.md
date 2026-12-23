# PACT — rules (source of truth for the mode)

PACT is a separate duel mode played on top of an unchanged FUTASAKU match. `docs/SPEC.md` still
decides every move, every score and every normal ending; this file only adds the pact layer. Code:
`src/pact/` (pure, deterministic, no clocks or randomness; checked by `tests/hygiene-pure.test.ts`).
Tests: `tests/pact/`. Rules version: `pact-1.0` (`PACT_RULES_VERSION`), the owner's changes of
2026-12-23: a pact is picked after two turns, a pact can be RAISED late in the match in place of gold
at the start, and the pool is the best nine. Everything before that, with its tables and the pacts cut
on the way, is in [`PACT-HISTORY.md`](PACT-HISTORY.md).

## 1. The deal and the pick

- Three pacts lie on the table from the start, the same for both players: one GOAL, one END and one
  VOW. They come from the week and the match seed only (`dealOffer(week, seed)`), so a replay or a
  server can rebuild them.
- **You pick at the start of your own turn 3** (`pickTurn`), with two turns played and a board and a
  hand to decide from (owner, 2026-12-23: "you pick your pact after a turn or two, not before the
  first card"). It is picked in secret, before anything else that turn. Both may pick the same one.
- **A pact counts from the pick on.** What a player did in turns 1 and 2 neither helps a goal nor
  breaks a vow; tiles already on the board count for the pacts that look at the board.
- The three **look different on the board** more often than chance: a pair the bots' reader tells
  apart less than 60% of the time (`LOOK_ALIKE`, measured) is dealt together less often
  (`ALIKE_PENALTY` 1/4). Every pact keeps an even share and every one of the 27 tables is dealt.

## 2. What a pact pays

| Pact              | As picked | Raised |
| ----------------- | --------- | ------ |
| Done / kept       | +V        | +2V    |
| Not done / broken | 0         | −V     |
| Burned (Call It)  | 0         | 0      |

V is the pact's value, **3 to 5** (the scale runs 3 to 6; owner, 2026-12-19: "16 points can change the
game too obviously").

## 3. The three kinds

- **GOAL** — something to do. It is done **the moment** it is met. At a score ending without it, it
  fails.
- **END** — something to hold on the final board. Judged only at a **score ending**.
- **VOW** — something never to do. It breaks **the moment** it is broken; unbroken at a score ending
  it is kept.

**The other player's pact stays secret until the match ends** or a right call burns it (owner,
2026-12-19). You see your own turn at once; they see nothing turn and your score does not move until
the reveal. A goal met or a vow broken in plain sight is a clue to read, never proof.

## 4. Call It

Once per match, on your own turn, as a free action, you may name the pact you think the other player
holds: one of the three. They must have picked, and it must not be burned already. It may have settled
in secret; a call can still find it.

- **Right**: their pact burns (it pays and costs nothing) and you gain its V.
- **Wrong**: you lose the V of the pact you named, and that pact is off the table for you.

A call always pays the plain value, raised or not (owner, 2026-12-19). A blind guess loses: right one
time in three, it costs V/3 on average.

## 5. The raise

Owner, 2026-12-23: "late in the game you can double your own pact. The other player sees it and calls
it or lets it stand."

- **When**: once per match, on your own turn, as a free action, once the draw pile is down to **20
  cards** (`raiseAt`: about each player's last three turns), and only while the other player still has
  a turn to answer in.
- **What**: your pact pays **+2V done, −V not done**. The other player sees that you raised, never
  which pact it is.
- **Any pact that is not burned may be raised**: done, on its way, or already lost. Raising a lost pact
  is a bluff that costs V if it is left alone. That is the point: a raise says nothing but that you
  dare them.
- **A vow can be raised too.** Until pact-0.9 a vow could not be gold (owner, 2026-12-17: "No gold on
  vows") because it was gilded before the first card and then kept by doing nothing. A raise comes
  after most of the match, in front of a player who has watched it and may call. Section 8 has the
  numbers.
- **The answer**: at the start of their next turn, before anything else, the other player either
  **calls** (a right call burns it, as in section 4) or **passes**. Answering is a call even if they
  have used theirs. After a pass the raised pact can no longer be called.

## 6. How a match ends

- **Strangle** (or a double Strangle): the normal result stands. Pacts are shown, nothing is added.
- **Score ending** (deck end or turn limit): final = base score + pact points (pact + calls). The
  higher final wins; if equal, the normal tie-break (tile strengths) decides; then it is a draw.

## 7. The nine

Owner, 2026-12-23: "cut 15 pacts to the best 9, each with a picture and a few words". Three of each
kind, all of them on offer every week. "Turn" always means your own turn number; a match is about ten
own turns each. "Their side" = nearer their home than yours. "Gold tiles" = the rich hexes (the centre
and two pairs). The numbers live in one place (`PACT_NUMBERS`, `src/pact/pool.ts`), so the words and
the rule cannot disagree.

@@NINE@@

How they were chosen: twelve candidates were tried with the pick on turn 3 (bots 9-12), and a pact
stayed if going for it clearly helped, it was neither free nor hopeless, and it was not the same plan
as another. Four of the six goals and end pacts point at the other player and can be blocked (owner,
2026-12-18: at least half); only HEARTH is about your own home; the vows are clean "never"s.

| Cut | Why |
| --- | --- |
| ONSLAUGHT (take 4 turns in a row) | luck: done about as often without trying |
| BREACH (four by their home) | DOORSTEP again, only harder |
| BASTION (four 8s or 9s by home) | done one time in ten |
| HARDEN (strengthen 4 times) | a chore, and nothing for the other player to do about it |
| TRUCE, PATIENCE (nothing before turn 5 or 6) | with a pick on turn 3 they ask for two or three quiet turns |

INVADER asks for five tiles (was six) and HEARTH lost its deadline (was "by turn 5"): both now start
from the board you pick on.

## 8. Balance (pact-1.0)

@@BALANCE@@

## 9. Decisions behind the rules (and why)

- **The pick on turn 3** makes the board and the hand part of the choice, and gives the other player
  something to read it against. Both players know when it happens; neither sees what.
- **The raise in place of gold.** Gold at the start was a guess about a match nobody had seen yet. A
  raise is made when the match is nearly told, it is a question to the other player, and they must
  answer it. It pays the same as gold did (+2V / −V).
- **20 cards.** The draw pile holds a median of 20 at own turn 7 of about 10 (bots 9-12), so a raise
  can be made and answered in the last three turns, never in the opening.
- **A used call comes back to answer a raise**, so a raise is never safe just because the other player
  called early.
- **Values follow how often a pact is done when gone for**: V3 50-60%, V4 40-50%, V5 30-40%, V6
  20-30%. V3 is the floor: an easy vow still costs base points to keep.
- **Every pact must answer to trying** (owner, 2026-12-17). If going for it does not change how often
  it is done, it is luck, and it goes.
- **Pacts that point at the other player** (owner, 2026-12-18). "Being denied by a player who has read
  you is a feature, not a reason to cut."
- **Secret until the end** and **plain-value calls** (owner, 2026-12-19): sections 3 and 4.
- **Strangle stays absolute**: pacts never undo it. **The tie-break is unchanged.**
- **No weekly rest any more.** With nine pacts all nine are on offer; the week still salts the deal, so
  a record names it.

## 10. Records and replays

A PACT match is the engine's seed plus the week, the log of moves, and every word said at the table
with its place in that log: picks, calls, raises, passes (`PactMatchRecord`). `replayPactMatch`
rebuilds it exactly; a record from another pact-rules version is refused, and a match saved under an
older version is dropped, not guessed at.

## 11. How the balance is measured

- **Bots 9, 10 (Ironwood), 11 (Strangler Fig) and 12 (Night Bloom)**, the offline PACT opponents.
- **Done without trying**: plain bot games; which pacts each seat would have made from its turn 3 on.
- **Done when going for it**: one seat plays the same bot with the pact's points added to how it scores
  each move from turn 3 (`src/sim/pact-chaser.ts`). The same deal is also played plain, so every such
  game has a twin: the difference is what the pact cost and what it did to the win rate.
- **The reader** (the bots' Call It) is trained on half the games and judged on the other half.
- **Whole matches** between bots, with picks, calls, raises and answers: section 12.
- Runner: `PACT_JOBS=plain,chase bash src/sim/pact-balance-run.sh <dir> 9,10,11,12 48 8 0 1000`, then
  `npx tsx src/sim/pact-reader-train.ts --dir=<dir> --write=1`.

The bots are imperfect at a plan over many turns, so a person who plans will usually finish goals and
end pacts more often than these numbers say. Vows are the other way round: a person can simply keep
one, so their numbers say how often keeping it was worth it to the bot.

## 12. PACT bots

The pact bots are the normal bots 9-12 with small additions, all pure and seeded (`src/bots/pact/`).
They only ever see what a person sees.

- **Pick** (`pick.ts`), on their turn 3: each pact is weighed by how often the bot made it in the
  balance games against the base points it gave up (`ODDS` in the generated `model.ts`), by how far it
  already is on the board, and by the bot's character. The pick is drawn from those weights: the best
  is likeliest, never certain. Ironwood leans to its home, strong tiles and the centre; Strangler Fig
  to the attacking pacts; Night Bloom to the patient ones.
- **Play** (`play.ts`): the bot's normal move search with the pact's points added.
- **Bluff**: now and then (level 9 15%, Ironwood 10%, Strangler Fig 5%, Night Bloom 30%) it plays like
  another pact on the table for its first turn or two after the pick.
- **Call It** (`read.ts`, `call.ts`): a small reading table turns the public play into odds for the
  three pacts; the bot calls once one passes its line (`CALL_SCHEDULE`). Owner, 2026-12-18: "only on a
  strong read, so a call feels like an event".
- **Raise and answer** (`raise.ts`): how likely the pact is to be done from here (`CHANCE`, learned
  from the balance games) against how plainly it reads from the other side of the table. The one who
  answers reads the board the same way and leans to the pacts that look done. Each bot has its nerve
  (`NERVE`): Strangler Fig raises and calls on least, Ironwood on most.

@@BOTS@@

## 13. The playable mode on /test

PACT can be played on futasaku.com/test/ offline, against the PACT bots. It is not on the live
address: one switch, `PACT_LIVE` in `web/src/test-route.ts` (false; turning it on needs the owner's
word). Code: `web/src/pact-mode/`.

- **The key.** PLAY has a PACT key with a small gold dot. It stays locked (with "after lesson 10")
  until the last lesson is done (`PACT_UNLOCK_LESSON`). Pressing it again while a PACT match is
  unfinished resumes that match.
- **The opponent** is one of the top four bots (9, Ironwood, Strangler Fig, Night Bloom), chosen by
  the match seed. A normal match downloads none of the mode.
- **The strip.** Everything PACT asks is asked in one place: a strip of dark glass over the cockpit,
  with the three pacts side by side, each a picture, a name, a few words and what it pays. Its foot
  stands just above the cards and its head just under the board (`strip-box.ts`), so **the board and
  the whole hand stay in view and lit**: that is what you decide from. It asks for the pick (SEAL),
  the call (choose a pact, CALL ±V), the raise (RAISE, then +2V / −V to confirm; BLUFF on a lost pact)
  and the answer to theirs (CALL or PASS). While it asks for a pick or an answer no move can be made
  and it cannot be shut; pausing the game still works.
- **The pictures** (`pictures.ts`) show what the pact asks for: line drawings in the plate's own ink.
  A lit hex is yours, a hollow one is open ground, the small peak is their home, a bar through it says
  never.
- **The PACT key** sits in the cockpit bulb's seat for the match (owner, 2026-12-19) and opens the
  strip. Its lamp shows your own pact: out before the pick, ivory while live, gold once raised, green
  once done or kept, red once broken, failed or burned (`keyLight`, `look.ts`). An ordinary match gives
  the bulb back.
- **The cards under their lamp** (owner, 2026-12-18: "quietly special ... matt and flattish ...
  Memorable simplicity"): a matte slab lit from above, its top edge catching the light; no frames; a
  raised pact is the same dark card inlaid with gold, never a bright gold bar.
- **On a computer** the same strip lives in the desk window's PACT pane, always on show, and the key
  brings that pane forward. Nothing opens over the board.
- **The moments.** A call or a raise is staged in the strip's place long enough to read: who, the pact
  (theirs stays sealed when they raise), then what it came to. Your own pact done or broken is one
  sound, the LED's words and the lamp's new light; theirs settles in silence. With Reduce motion they
  fade. Nothing moves while you wait.
- **The reveal.** At a score ending both pacts turn over and are counted into the totals. At a Strangle
  they turn over and nothing is counted. The LED says the match's result only after that.
- **Three things to know** show once, before the first pick, and on the "?" key.
- **Saved like any match.** Only the run (seed, week, bot, the table, the words said) is stored
  (`severgrow.pact.run.v1`); everything else is rebuilt from the match's own moves, so undo, a reload
  and the finish card agree with the rules.
- **Test links.** `?pactseed=123&pactweek=2026-W51` gives the same deal and bot every time.

Browser suite: `web/e2e/pact-mode.ts` (Chromium) and `pact-mode-ios.ts` (WebKit), in CI: its header
lists what it checks.
