# The first three games: lights, a hand, a few words

Owner, 2026-12-31: "a 10 year old kid from any country should understand first 3 levels", for anyone from 8 to 80,
and still a serious game. The same day, after playing the black-and-white version: "use the lights turned off style",
"show text but in a pop up way over the screen no separate windows", "during bloom clickable should be the bloom icon".

Switch: `NEW_START_LIVE` in `web/src/switches.ts` (live since 2027-01-01). Whoever had Play online before it keeps it.

## The language

1. **The lights go down.** The table is dark. The one thing to touch is lit, and the place it goes to is half lit
   (`goesTo`, `first-games/plan.ts`), so the eye finds both ends of the move. On their turn, and while things land,
   the lights come up. Nothing turns grey; colours stay colours.
2. **The hand.** A small hand, one smooth cream shape, does the move first: it taps the pile, carries a ghost
   of the card to its tile, pushes a card to the Throw pile. If the table is still moving when it arrives, it
   follows (`follow`, `first-games/mount.ts`). With Reduce motion it stands still on the thing to touch.
3. **A few words.** One short line, never a window, never over anything, never catching a tap
   (`first-games/say.ts`): directly above the cards on a phone, directly above the cockpit on a computer. It arrives
   and leaves word by word, in the logo's cream at 80%, and once it has been read it breathes slowly, in time with
   the lit card. One idea a line, once a game, no full stop.
4. **The display does sums.** `8 > 3` when a card can take a tile, `3 < 6` when it cannot.
5. **No is a shake of the head.** A wrong tap shakes what was touched, with a dull knock, and the hand shows the
   right thing again.

A Bloom and a Blast are started from their key on the cockpit: the key is lit, its cards and tiles half lit. Then
the tiles are lit, and each one goes dark as it is laid. They may be laid in any order.

Screen readers get a sentence for every step.

## From scratch, and quick

Owner, the same evening: the games "should play off from start rather than jumping in into an existing board ...
finishing kinda quick, esp lvl1 and 2 --- all written, player just follows each draw grow and throw with less and less
supervision", and the text "sparingly and smart". So every game opens with two homes on an empty board.

Every move of both sides is written (`web/src/lessons/first-games.ts`, played by `staged.ts`), each one a legal move
of the real engine. Only the lit move can be played; a held card may be put back. The hand grows: 4 cards, 5, 7.

| Game | Turn | What happens | Words: at once **bold**, the rest only to a player who waits or taps wrong |
| --- | --- | --- | --- |
| **1 Grow** (small map) | 1 | Draw, put a card beside home, throw one | **Surround their home to win** · Grow from your home · Throw a card to end your turn |
| | 2 | The same again, reaching the middle | none: it is the player's to repeat |
| | 3 | The third 7 comes: a **Bloom** over all three open sides of their home. **Knock-out** | **Three of one number make a Bloom** |
| **2 Cut** (gold in the middle) | 1 | Grow beside home | none |
| | 2 | A 7 on the gold | **Gold is worth two points** |
| | 3 | They have Bloomed out of one tile. An 8 takes it and all behind it falls: **the first Cut** | A higher card takes the tile · **Tiles cut off from home fall** |
| | 4 | Their 9 no card beats. The **Bomb** does; three 3s **Bloom** in the same turn. The pile runs out: a win on points | **Last card, most points wins** · A Bomb beats any tile · A Bloom is extra, you can still grow |
| **3 Plan** (a rock wall, one gold gate) | 1 | Grow towards the gate | Nothing grows on rock |
| | 2 | Take the gate, two points | none |
| | 3 | A 9 on their own tile in the gate: nobody passes | **A higher card makes it stronger** |
| | 4 | They Bloom, then throw a 5. Take it: 5, 6, 7 **Bloom** | **You can take the card they threw** · **5, 6, 7 of one kind Bloom too** |
| | 5 | Two Bombs, a **Blast**. Then three 8s round their home. **Knock-out** | **Two Bombs make a Blast** · Your move, finish it |

Level 4 opens with one last line: *Your game now, play your way*.

## Less and less supervision

`supervise` in `first-games/plan.ts` (pure). A move met for the first time is shown at once: dark, light, hand. A move
the player knows is left to them: first the thing to touch glows with the lights still on, and only then the lights
go down and the hand does it. A wrong tap brings the show at once.

| | It glows after | The lights and the hand after |
| --- | --- | --- |
| Game 1, from turn 2 | at once | 2 s |
| Game 2, known moves | 0.6 s | 3.4 s |
| Game 3, known moves | 2.6 s | 5.4 s |

## Where the words stand

In one row, on every screen (`sayPlace`, `first-games/say.ts`).

**Cockpit beside the board (a computer, a tablet or phone on its side):** directly above the cockpit (owner, 2027-01-01: "on
desktop it should be above the cockpit ... rather than inside it, just directly above it"). Nothing moves for it. It clears the
Draw pile at its tallest, and the header above it.

**Cockpit under the board, or a window open over the cockpit:** directly above the cards (owner, 2027-01-01: a line at the top of a
phone was "almost invisible"). There is hardly ever a free row between the piles and the cards, so the hand makes room: it
steps down by exactly what the line needs and comes back up when the last word has gone. The gap above the cards grows with the
cards, because the lit one stands up. The place is counted from where each card belongs (`handAt`), never from where it is: one
still flying in from the pile would send the hand off the screen, and an iPhone asked halfway through the step gives two answers.
The board gives up no room. The bulb's answers use the same line.

**The breath** (`PULSE`): the words stand at 80%, sink to half of that and come back, 3.6 s a breath, two of the lit card's to one of theirs,
turning when the card is at its biggest. Opacity only, so the page itself does nothing. It starts once the line has been read,
rests after eight breaths, and stays still with Reduce motion.

## Levels 4-10: the light keeps your pace

Nothing points while the player is playing. After a pause the thing to touch glows, then the lights go down and the
hand shows the move (`paceSteps`, `lessons/idle.ts`). The pause grows and never passes 7 seconds. Three moves in a
row under 2.6 s give level 10's pause until the player slows down.

| Level | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| It glows after | 1.5 s | 2 s | 2.5 s | 3.2 s | 4 s | 4.5 s | 5 s |
| The hand shows it after | 3 s | 3.8 s | 4.6 s | 5.4 s | 6.2 s | 7 s | 7 s |

## The key under the mark

A player with an account is not made to play this again. Under the kanji mark stands a small dark-glass key
(`web/src/accounts/corner-key.ts`): **SIGN IN** in games 1-3 and on PLAY, the player's name on PLAY once signed in (it
opens the profile). It presses the menu's own sign-in key: there is one way to sign in. When the account has already
won the level being played, the player goes to PLAY, at their own level. On wide and low screens it stands beside
the mark. In every other match the header stays without words.

## Doors

| | Before | New |
| --- | --- | --- |
| Practice | hidden until level 3 | shown, unavailable, until level 3 |
| Play online | hidden until level 3 | shown, unavailable, until **level 10** |
| The Planet | hidden until level 10 | hidden until **level 5**; the win says "The Planet is open." and its key has the menu's one light until it is opened once |

A tap on an unavailable key says "Finish level 3" on the key itself, then it goes back. Players who already
have everything keep it; an account and a friend's invite link still open the door. Until level 1 is won,
PLAY goes straight into the first game.

## Small surprises (rare, everywhere)

`web/src/surprises/`: `plan.ts` says which and when (pure, the same match always the same), `show.ts` draws.

- **The sky writes.** Stars beside the board come together into one kanji, a stroke for each note the melody
  plays, stay a breath, and drift apart. Game 1 writes 芽 (sprout), on the turn that has no words.
- **The picture slips.** For a fifth of a second the screen loses its hold, like an old display: the first time
  something of yours falls in game 2, when the Blast lands in game 3, and later for about one in eight Cuts of six
  tiles or more.
- **The land hums.** A soft light walks along your land from home to its far end, a tile a note. Game 2.

After the first games about one match in three writes, one in three hums, one in three stays quiet: never two of
those in a match, never in Blitz, with a card held, a window open or six cards left in the pile. The melody's
note times come with each section of the music (`MusicPlayer.notes`); with music off they keep a calm beat.
Nothing changes faster than five times a second, and nothing plays with Reduce motion or Light effects off. No
timer and no frame loop: the browser's own animations of opacity and place, and the elements go when they end.

## Wrong taps

Every tap a player can make in every phase, legal or not, gets an answer (a test walks them all). A card too
small for a tile says so in numbers on the display, and comes back to the hand.

## Where a won board goes

Straight to what the card shows (owner, 2027-01-01). The card shows the board: the board flies into it. The card shows
the Planet and you own tiles there: the board folds into your real tile and your real land comes up round it. You own
none: the card simply opens. BACK TO MENU folds the board from the card into your tile on the menu's Planet. The planet
made only for that moment (December 2026) is gone. `web/e2e/win-finish.ts` keeps all of it.

## Checks

`web/tests/first-games.test.ts` (each game played to its end, only one move possible at any time, the words
short and once a game), `web/tests/course.test.ts`, `web/tests/unlocks.test.ts`, `web/tests/corner-key.test.ts`, `web/e2e/first-games.ts` (the hand's
fingertip is on the lit thing at every step, the words cover nothing, wrong taps play nothing), `web/e2e/accounts-email.ts`
(signing in from inside game 1), `web/e2e/short-course.ts` and
`course-robust.ts` on both engines, and the measurements in `docs/PERFORMANCE-RELIABILITY-2026-11.md`.
