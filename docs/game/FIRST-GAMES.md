# The first three games, without words (built 2026-12-31)

Owner: "see if levels 1-3 can be explain without text or super minimal text without a window that's
interrupting, but by guiding the game ... all staged ... 10 year old kid from any country should understand
first 3 levels with no text." Target: anyone from 8 to 80, and still a serious game.

Switch: `NEW_START_LIVE` in `web/src/switches.ts` (/test only until the owner says otherwise).

## What a newcomer gets today, filmed

Three windows of text before the first card can be touched (9 seconds), eight sentences in the first game,
80 seconds to the first win. The board is dimmed, but nothing shows HOW a card reaches a tile.

## The language: five signs, no words

1. **Colour means "touch me".** The table is black and white. The one thing to touch has its colour. When
   the move is made the colour floods back, and on their turn the whole table is in colour: it is theirs.
2. **The hand.** A small hand made of the display's own dots does the move first: it taps the pile, carries a
   ghost of the card to its tile, pushes a card to the Throw pile. It comes at once in game 1, later in
   game 2, last in game 3, and never while you are already moving.
3. **The display does sums.** `8 > 3` when a card can take a tile, `3 < 6` when it cannot. A number is the
   same in every country. No words.
4. **No is a shake of the head.** A wrong tap shakes the thing you touched, with a dull knock, and the hand
   shows the right thing again. No window, no sentence, never silence.
5. **The road.** In game 3 the plan is drawn once as a line of dots through the rocks to their home, and each
   move of yours fills one in.

Screen readers still get the sentence for every step; it is only never painted.

## The games

Every move of both sides is written (`web/src/lessons/first-games.ts`, played by `staged.ts`), each one a
legal move of the real engine. Only the lit move can be played. The hand grows with the player: 4 cards, 5, 7.

| Game | Turn | What happens | Land after it |
| --- | --- | --- | --- |
| **1 Grow** (small map) | 1 | Draw, put a card beside home, throw one. | 1:0 |
| | 2 | The same again: the road reaches the middle. They grow on two sides of their home. | 2:2 |
| | 3 | The card you draw is the third 7. Three cards jump together: **Bloom** over all three sides of their home, over both their tiles. **Knock-out.** | 5:0 |
| **2 Cut** (full board, they lead) | 1 | Grow on gold: it counts double. Then they take your weak 2 and **your gold falls off the board. The first loss.** | 6:7, then 3:8 |
| | 2 | `8 > 3`: take one tile in the middle of their road and everything behind it falls. **The first Cut.** | 4:5 |
| | 3 | A wall of 9 nothing beats. The **Bomb** does: four tiles fall. | 4:7, then 4:1 |
| | 4 | Three 3s **Bloom** back over the ground you lost, gold included. Win on points. | 8:3 |
| **3 Plan** (a rock wall with one gate) | 1 | The road is drawn through the gate. A 9 on the golden gate: nobody passes. | 3:6 |
| | 2 | They throw the 6 you were waiting for. Take it from the Throw pile: **Bloom** behind your own wall. | 6:7 |
| | 3 | Two Bombs make a **Blast**: eight tiles gone. Three 8s Bloom round their home in the same turn. **Knock-out.** | 6:8, then 9:0 |

Every idea of the game is in there: draw, grow, throw, take, cut, gold, rocks, Bloom, Bomb, Blast, the Throw
pile, both ways to win. Ten turns, no sentence.

## Levels 4-10: the light keeps your pace

Now a hint waits 6, 12 and 20 seconds. New: about 2, 4.5 and 8 seconds, and the wait follows the player:
three quick moves in a row and the hints step back, a pause and they return. The one-sentence windows go too:
the three games have already shown those ideas.

## Doors

| | Before | New |
| --- | --- | --- |
| Practice | hidden until level 3 | shown, unavailable, until level 3 |
| Play online | hidden until level 3 | shown, unavailable, until **level 10** |

A tap on an unavailable key says "Finish level 3" on the key itself, then it goes back. Players who already
have everything keep it; an account and a friend's invite link still open the door. Until level 1 is won,
PLAY goes straight into the first game.

## Small surprises (rare, everywhere)

`web/src/surprises/`: `plan.ts` says which and when (pure, the same match always the same), `show.ts` draws.

- **The sky writes.** Stars beside the board come together into one kanji, a stroke for each note the melody
  plays, stay a breath, and drift apart. Game 1 writes 芽 (sprout), game 3 writes 火 (fire) before its Blast.
- **The picture slips.** For a fifth of a second the screen loses its hold, like an old display: the first time
  something of yours falls in game 2, and later for about one in eight Cuts of six tiles or more.
- **The land hums.** A soft light walks along your land from home to its far end, a tile a note. Game 2.

After the first games about one match in three writes, one in three hums, one in three stays quiet: never two of
those in a match, never in Blitz, with a card held, a window open or six cards left in the pile. The melody's
note times come with each section of the music (`MusicPlayer.notes`); with music off they keep a calm beat.
Nothing changes faster than five times a second, and nothing plays with Reduce motion or Light effects off. No
timer and no frame loop: the browser's own animations of opacity and place, and the elements go when they end.

## Wrong taps

Every tap a player can make in every phase, legal or not, gets an answer (a test walks them all). A card too
small for a tile says so in numbers on the display, and comes back to the hand.

## The win lands on a planet

Switch `WIN_GLOBE_LIVE`. The land that fills the screen after a win curls into a small planet with the home on its
shoulder (`win-scene/globe.ts`, pure; painted in `win-scene/mount.ts`). It hangs in the room above the result
card and rests. When the card fills the screen (a full match on a phone) it goes down into the final board, which
opens out of it. A player with tiles on the real Planet sees their own (`win-scene/my-land.ts`): theirs are lit,
others show their owners' colours, the rest is night. A tap goes straight to the card; Reduce motion has no scene.

## Checks

`web/tests/first-games.test.ts` (each game played to its end, only one move possible at any time, no word on
the screen), `web/tests/course.test.ts`, `web/tests/unlocks.test.ts`, `web/e2e/short-course.ts` and
`course-robust.ts` on both engines, and the measurements in `docs/PERFORMANCE-RELIABILITY-2026-11.md`.
