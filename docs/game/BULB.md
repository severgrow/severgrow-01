# The bulb and the two keys

Owner, 2026-12-31: "it has to show what player needs to see so it has to be smart, on levels 1-10 should explain moves clearly, easily,
act smart and be 2027 level … ultra ambitious in its simplicity", then "Build bulb and two keys". Switch: `BULB_LIVE`
(live since 2027-01-01).

## What a player meets

1. **Tap.** The room dims as in the first games. The one thing that matters is lit: the cards, where they go, and what falls. One cream
   line says why: "Three 4s. Bloom here", "Take the 7. It cuts one", "Your home has two sides left". No window. Touch anything and it
   is gone, and that touch still does what it was for. The move is always the player's.
2. **Tap again:** the second idea, when it is a real one. Then off.
3. **Hold (right-click on a computer):** the rules and the match so far.
4. **Its light.** Dark: nothing special. Soft: something good is there. Warm: the home or a tile that holds many is in danger. It never
   flashes and never says what.
5. **Levels 1 to 10:** always lit. When a level shows the move after a pause, its reason comes along, once for each idea.
6. **It learns the player,** on the device only (`severgrow.bulb.v1`): an idea used alone four times stops lighting it; one left lying
   lights it again. Asking for help is not learning.
7. **A card in the fingers:** the answer is about that card.
8. **On their turn** it only speaks: what is in danger, or "Their turn".

**Fair.** It reads only what the player can see. Levels and practice: full answers. Online and Face Down: dangers and rules, never a move.
Blitz and Ranked: off; a tap opens the rules.

## The keys

The cockpit has the bulb and undo (replay when there is nothing to undo). Skip, Full map and the like stand beside the display only while
there is something for them to do. "?" is gone: the bulb does what it did.
The sorting key stands under that place, in every mode (owner, 2027-01-01: it "shouldn't have dissappered - bring it back"). Every game
starts sorted by number; a tap sorts by suit for that game.

## How it is made

| Part | File |
|---|---|
| The move (level 8's own, asked in the bot's worker once a step) | `web/src/logic/bulb-moves.ts` |
| Dangers, reasons, order, light | `web/src/logic/bulb.ts` (pure) |
| What it has learned | `web/src/logic/bulb-memory.ts` (pure) |
| Tap, hold, light, words | `web/src/bulb/mount.ts`, `bulb.css` |
| The lines | `BULB` in `src/strings.ts` |

Level 8 is the brain because it is the strongest that answers at once: against level 5 it won 20 of 24, level 7 won 19 of 24 (about 6 ms a
step, 34 ms at the 95th percentile, in the worker). Reading the position takes 0.1 ms. Nothing runs while it waits.

**Held to:** never worse than the level 5 bot; every line names a card, a tile, a pile or a home; words an eight-year-old reads; no frame at
rest; the board never covered. Tests: `web/tests/bulb.test.ts` (28 simulated games), `bulb-memory`, `bulb-key`; browser: `web/e2e/bulb.ts`.

## After it: three ideas, not built

1. **The last match, understood.** After a match one button plays the moment that decided it: ten seconds on your own board, "here you
   could have cut five". You then play that moment again from there.
2. **An opponent that grows with you.** One bot that finds the level where you win about half, and has a manner of its own on the display.
3. **The Dot remembers.** "Last time you forgot the Bloom. Not today." Display, bulb and opponent are one character, all on the phone.

Never: daily tasks, countdowns, streak guilt, random prizes.
