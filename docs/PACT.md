# PACT — rules (source of truth for the mode)

Version **pact-2.0** (`PACT_RULES_VERSION`, owner: "Build the powers", 2026-12-23). PACT is an ordinary
match ([`SPEC.md`](SPEC.md)) with one secret on each side. Earlier versions, and why they went, are in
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
