# Content Studio — real games as finished vertical videos

A tool at **futasaku.com/content/**, open to anyone who has the link (no sign-in), not linked from
the game and hidden from search engines. Open it, press **Generate**, download MP4s that can be posted as they are: no
editing, no extra music, no text to add. It is a marketing tool, not a game mode. The older
single-format [Clip Studio](CLIP-STUDIO.md) (`/clip/`) is left as it was.

## The one rule

Every clip shows real gameplay: a real position reached by legal moves, the game's own board,
cards, LED lettering and sounds, and the correct answer. It is louder than the game (camera, timing,
effects) but never fake. No move that cannot happen, no feature the game does not have, nothing that
is only on /test (no skins, no experimental modes), no ranking or review claims.

One thing is not play, asked for by the owner and kept off the board: the simulated planet behind
the end card (see below). The game on the board is always the released game.

The owner's directions from 2026-12-02 are part of that rule and are held by tests:

- **No "puzzle".** The game has no puzzle mode, so no clip, caption or page text promises one.
- **A stranger's words.** Viewers do not know what a Bloom or a Blast is. The display never names a
  move; it counts what was just watched ("3 PLACED. 9 WIPED OUT."), then gives the result ("YOU 9."
  in green over "THEM 6." in red). The how-to clip teaches the game in plain words (match cards,
  place tiles, bomb theirs).
- **Five things on one centre line, nothing else** (owner, 2026-12-03: "make the cards be below the
  board, and FUTASAKU.COM a bit bigger than now be under the cards", "there's a lot of space above
  the board. centered in that space vertically and horizontally place the kanji logo", "make the
  board bigger too - just with minimal margin on the sides"). From the top: **the mark** (双サク) in
  the very middle of a 156 px band; **the display** with the words; **the board**, 1008 px wide with
  36 px of air each side; **the hand** straight under the board; **FUTASAKU.COM** in the very middle
  of the same 156 px band at the bottom, its capitals 38 px tall (they were 30). The page is
  symmetric top to bottom, and the air between display, board and hand is the same 44 px. Tests
  hold all of it. There is no score display and no number display on screen: the score is told by
  the count over each move and by the result line. Each clip's number lives in its caption and its
  file name.
- **The rim of the board is lit only on the player's turn, as in the game** (owner, 2026-12-03: "the
  rim of the board during clips - follow behavior from game"). The studio photographs the rim apart
  from the board and draws it at the game's own two strengths (`.planet-turn-rim` in
  `web/src/polish-075.css`): full while the next thing in the shot is the player's own move, a faint
  trace once they have moved and while the opponent plays. The faint strength is not a number kept
  in the Studio: it is read from the game's styles each time a board is photographed (`rimRest` in
  `capture.ts`). When the turn comes back from the
  opponent the rim takes one breath of light (`turnAt` in `src/studio/script.ts`).
- **Cards that can Bloom show it before they are played** (owner, 2026-12-03: "make available blooms
  on hand be visible as bloom before they're being placed"). While it is the player's move, every
  card the engine says can go into a Bloom (`bloomChoices`) is lifted a little and wears the Bloom's
  own aqua light; the light is gone the moment the move is played.
- **The count is the game's own number.** One number a side per move ("+4" for what the player
  gains, "−7" for what the opponent loses), counting up as the tiles change. It is drawn the way
  the game draws the number over a cut (`CUT_NUMBER_CSS` in `web/src/ui/effects.ts`): the game's
  numerals with a soft dark edge, no box, no bounce; a count of three or more is a size larger.
  **Green is good for the player, red is good for the opponent** (owner, 2026-12-03: "different
  color green for players benefit points and red for opponent"): the player's gain and the
  opponent's loss are green, the opponent's gain and the player's loss are red. **Nothing is drawn
  under the figures** (owner, 2026-12-03: "no underscore under the -2 or -10 points"; a big count
  used to draw a hairline under itself).
- **FUTASAKU.COM covers nothing** and is set in the game menu's own title face (Besley 800, upper
  case) everywhere it appears: under the cards, and bigger on the end card (never in the display's
  dots). It has a band of its own.
- **Use the screen, and know the cost.** The page now fills the frame, so parts of it sit where a
  platform draws its own things: its top bar can cover the mark, its button rail the right-hand
  hexes of the board, its caption the lower part of the cards and the address under them. What must
  be read stays clear: the display's words are clear of all three, and the cards begin above the
  caption line. The end card repeats the mark and the address in the clear. The pre-flight line
  "Display clear of the caption and buttons" says this on every clip, and "Safe zones" on the page
  shows it. The cards always read from the smallest number to the biggest (owner, 2026-12-03);
  cards of one number keep their colours together.
- **A played card flies from where it sits** (owner, 2026-12-03: "the cards must travel from hand
  onto the board during action from the position they're in in hand ... natural flight from the hand
  onto the board"). Its flight starts on its own seat at the moment it is played, wherever the
  closing fan has carried it by then, still lifted if it was a Bloom card. No card changes places to
  be played (before, the second and third card of a move jumped back to an older place first). The
  fan's geometry is one pure file, `src/studio/fan.ts`, and a test holds every flight to its seat.
- **A close-up melts away, it is never cut.** When the camera pushes in, the board fades out softly
  behind the display above it and behind the cards below it (a smooth curve, no line). Because the
  board at rest is bigger now, the push-in itself is gentler (`PUSH_IN` in the painter). The cards a
  move plays cast a shadow that grows as they rise, and the counts have a crisp dark edge so they
  read over any tile.
- **One background, with a glow that nothing can cut.** The whole frame is one picture: the game's
  near-black, a few faint stars, and light coming from behind the board. The glow follows the
  board's own six-sided outline, is brightest at its edge and falls away on a bell curve, first
  close and warm, then as a wide faint haze that reaches the display and the cards. It is worked
  out for every pixel of the frame in fractions of a level and dithered, so there is no edge, no
  square and no banding. The board is drawn on its own clear layer over it, so the spotlight and a
  close-up's soft edges touch only the board.
- **Slow enough to follow.** Every move is stretched by one pace value (`PACE` in
  `src/studio/script.ts`); a tile never takes less than a quarter of a second, and a long run of
  tiles is fitted into its window so no clip drags.
- **Every clip loops.** The end card covers the frame, the first position is put back behind it,
  and the card lifts: the last frame is the first frame, pixel for pixel, in all ten formats.

The end card (owner, 2026-12-02: "delete free no download and put Futasaku.com under the kanji
logo. No em dash. No hairline divider.") reads, on the centre line, from the top: the kanji mark,
**FUTASAKU.COM** straight under it in the menu's face, the line "SMALL BOARD. BIG DECISIONS." in
the display's dots, and at the foot, in the menu's face, **OPEN BETA · SIGN UP NOW** (the menu's
own middle dot; no dash, no hairline, no "free, no download").

It is set as one designed column (owner, 2026-12-03: "make sure the end screen is always nicely
spaced out and aligned and look very designed", and: "group kanji logo, futasaku.com and small
board big decisions, have it centered in the planet, and then make the planet be in the centre of
the screen vertically too, and then open beta sign up now is centered vertically too in the space
that's left under the planet"). Three rules, the same on every clip (`END_BLOCK` in the painter):

- **One width.** The ink of the mark, of the address, of the line's longer row and of the foot is
  exactly the same width (756 px, the widest words may safely be), so the block has two straight
  edges. The line's shorter row sits centred over its longer one.
- **One gap.** The same 48 px of air between the mark, the address, and each row of the line.
- **One middle.** The planet's disc is in the very middle of the frame; the mark, the address and
  the line are one group whose middle is the middle of the disc; the foot's capitals stand in the
  middle of the space between the disc and the bottom of the frame.

Everything is measured from the ink itself (the mark's picture has a margin and letters have side
bearings), and the browser suite measures the painted card: five rows of ink, their widths, their
gaps and their middles. **Know this:** the foot now stands lower than the line the platforms keep
clear (about 1536 of 1920 px); on TikTok, Reels and Shorts the caption and the buttons are drawn
over that part of the picture, so the foot may be partly covered there. It was just above that line
before; the owner chose the centred place.

It stands on the planet (owner, 2026-12-02: "in the background of that screen place the planet from
the planet view, with simulated taken around 65% of the planet by 40 players total ... Similar style
as main menu in game", and then "lower opacity ... so it's a bit quieter"):

- **The game's own planet, behind the card.** `web/src/studio/planet.ts` stands the game's
  `PlanetRenderer` (the one behind the menu and in the Planet window, with its own sky, tiles,
  borders and halo) on a canvas of its own, in the menu's pose and zoom, turning slowly, at a little
  over half the menu's light (`PLANET_LIGHT`), with a soft shade under the words, so the words lead.
- **A simulated world, and it says so.** `src/studio/world.ts` grows forty players' lands outward
  from forty starting tiles until 65% of the planet's hexagons are taken, on the planet's real
  tiles and neighbours. **Colours only** (owner, 2026-12-03: "on the planet, don't show skins, just
  do the colours, it'll look cleaner"): every player wears one plain colour of the game's palette,
  two lands that touch never share one, and no picture set is loaded or drawn (for two days about
  35% of the tiles wore Forest, Ash, Water and Toxic; before that Kingdom and Dungeon too). One
  colour of the palette, Moss, is kept for the player of the clip, so the tile a won game puts on
  the planet is the only one of its colour. It is the one thing in a clip
  that did not happen: a backdrop, never shown as play. It is the same planet every time, made once
  for the page and reused by every clip.
- Where WebGL is not available the card has no planet and is otherwise the same. The looping flip
  has no end card; its last beat is the display and the site name.

**A won game's tile goes to the planet** (owner, 2026-12-02: "when it's 'you won' the board slowly
transforms into a tile and flies to the planet being placed there. And then the planet becomes the
background ... showing the depth of the game in 15 or 20 seconds: that winning game gives you a tile
on the planet. No extra words, explaining everything in this animation."):

- **When.** Only where the engine says the player won the game, and only in the formats that end on
  the result: Spot the Move, Comeback, Blitz, Close Call, Two Turns, Three Turns
  (`WIN_ENDING_FORMATS`). A lost or unfinished game keeps the plain card.
- **What happens** (`WIN_ENDING` in `src/studio/script.ts`, `drawWinEnding` in the painter), in
  5.6 seconds and without a word (owner, 2026-12-03: "polish the animation ... make it look even
  better", and: "make the transition from hex edges edge of the board into a smooth edges of the
  tile during the flight look great too"):
  1. *The board becomes a tile* (1.3 s). The display, cards and name step back. The board lifts off
     the page and draws itself together, and as it does **its own jagged edge melts into the six
     straight edges of one tile**: the outline is found from the board's own hexes (the edges only
     one hex has) and every point of it moves to the straight edge, and the picture of the game is
     drawn in with the edge (a fan of slices carried by it), so nothing is cut off. A hairline of
     light follows the edge. Then one light crosses the tile, and what it leaves behind is the
     tile's own face.
  2. *The planet comes up under it*, seen whole at first; the view then goes down to a free place at
     the frontier, among other players' land.
  3. *The tile flies there* (0.95 s) on a shallow arc, growing smaller as the ground comes up, with
     its shadow on the ground closing in under it.
  4. *It lands*: a blink of light, two rings from its own edge, the game's own ring for a chosen
     tile, and the view presses a hair and comes back.
  5. *The view pulls back* (1.3 s) to the whole planet, which quietens. The planet rests turned so
     the player's tile is in the open part of the disc under the words, **still lit**, with a ring
     going out from it now and then.
  6. *The card's words arrive* over it, the same designed column as every other clip. Then it lifts
     onto the clip's first frame, so the clip still loops to the pixel.
- **What is real in it.** The board that gathers is the position the game ended on. The planet, the
  tile's picture, its ring and its place are drawn by the game's renderer (the flying tile is the
  renderer's own picture of the landing tile, so what lands is what is then there). The sounds are
  the game's: its swell, its tile landing, its lock. The world it lands in is the simulated one.
- **Never too long.** The ending may start up to 0.9 s sooner, out of the still hold on the result,
  to keep a clip inside its format's length; where that is not enough the clip keeps the plain card.
- **A lost game ends there too, and the tile is taken** (owner, 2026-12-03: "when clip is lost, still
  make the transition into the planet background in end screen smooth - and make it loose a tile
  rather than grow ... reusing what we have, but make it loosing the tile on the planet"). The same
  telling, turned over, on the same timings: the player's tile is already on the planet, ringed and
  lit, as the view comes down; the board gathers into the tile of the land beside it (the one with
  the most sides on the player's tile: `takerOf` in `src/studio/world.ts`), flies down and lands ON
  the player's tile. Its light goes out, the place darkens for a moment, one ring goes out in the
  other side's red, and the view pulls back over a planet with nothing of the player's lit on it.
  The sounds are the game's: the same swell, low and quiet, the tile landing, and the game's own cut
  on the player's tile. Only where the engine says the game is lost (33 of the 81 stories today).
  Such a clip says "lost, a tile is taken on the planet" on its card, and the same one button takes
  the ending off (**Ending: tile lost on the planet / Ending: plain card**).
- **Making more of them.** On the page, tick **Won games first** before Generate (a week then has
  four or more of them; an ordinary week has fewer), or on the command line add `--won`. A won clip
  says "won, ends on the planet" on its card, and its detail view has one button,
  **Ending: tile to the planet / Ending: plain card**, to take the ending off or put it back.
  `--plain-ending` exports everything with the plain card.

**Exciting moves only** (owner, 2026-12-03: "some of the clips are unflattering action wise, add a
filter that will narrow clips down to most exciting ones, so there's no wack weak moves on it --
unless they're followed by a game changing move in either way"):

- **What it does.** It chooses which real games are filmed; it never changes a game. Every move a
  clip would show is measured by the engine (`src/studio/excitement.ts`). A **weak** move moves the
  lead by less than 4 points and changes fewer than 3 tiles. A **game-changing** move ends the game,
  moves the lead by 8 or more, or turns the lead over with 4 or more, whichever side plays it. A
  game is kept only when none of its moves is weak, unless the very next move is a game-changing
  one. So the last move of a clip is never a small one.
- **What it takes out.** One-move clips were nearly all strong already. It bites on the longer
  ones: 18 of 41 two-move stories and 11 of 40 three-move stories stay, and 4 of the 8 explainers.
  A near miss ("So close") counts the move the missing card would have made, which is the point of
  that clip, so all of those stay.
- **Where it is.** The box **Exciting moves only** beside "Won games first", on from the start; it
  also steers "Another moment" (it was "Re-roll the moment"). On the command line it is on unless you add `--any-moves`.
- **It runs out honestly.** When every exciting game of a format has been shown, the ones shown
  longest ago come round again and the page says so (see "New moments on every press"). When none is
  left at all (every one is kept in the plan), the page says so and makes fewer clips; it never fills
  the gap with a weaker one. (A week of nothing but 3-move clips can ask
  for more than the 11 there are: turn the box off, or find more moments.)

**How many moves, and how fast** (owner, 2026-12-03: "add an option in studio to generate 1, 2 or 3
moves clips and to be able to control the speed"):

- **Moves in a clip.** Beside "How many" the page asks *Any number of moves / 1 move / 2 moves /
  3 moves*. "2 moves" makes every clip of the week a Two Turns clip, "3 moves" a Three Turns clip,
  and "1 move" the usual mixed week without those two (`movesOf` and `weekRotation` in
  `src/studio/planner.ts`). Where one format is chosen instead of a week, the format already says
  how many moves it is. Command line: `--moves=1|2|3`.
- **Speed.** One setting for every clip, on the page and in the file: *Slower (0.75×), Normal
  speed, Faster (1.25×), Fastest (1.5×)*, in the row of options and as a **Speed** button in a
  clip's detail view. The script is not changed (`src/studio/speed.ts`): the same clip is simply
  played faster or slower, so the game shown is identical; each sound keeps its own pitch and
  length and is moved to its place; a clip still ends on its first frame at every speed (the
  browser suite checks all ten formats at all four). The pre-flight check gives the length as it
  will play. A slowed clip may run long, never past 42 s. Command line: `--speed=1.25`.

**The Planner learns which hooks win** (owner, 2026-12-06, clip idea 3). A format has two or three
opening lines for a moment (`HOOK_SETS` in `src/studio/script.ts`). They used to take turns for
ever. Now the posting log decides (`chooseHook` in `src/studio/planner.ts`), three rules in order:

1. A line nobody has numbers for cannot be judged. While any line of a set has fewer than two posts
   with views logged, the lines not yet judged take the next turns, the least tried first.
2. Once all are judged and one clearly wins (30% or more ahead of the others together, the same bar
   as "What's working"), it opens two of every three new clips of that format.
3. Every third clip still opens with one of the others, in turn: a line that lost on four posts may
   win on forty, and the log only stays honest while every line is tested.

"Wins" means visits to the game per view. Where no visit is logged for any line of a set, comments
and shares per view decide instead. A line is the same line whatever number it carries ("DOWN 11.
LAST TURN." and "DOWN 7. LAST TURN."). With nothing logged, nothing changes: lines take turns by
series number. The Planner's "What's working" says what it found, one line per winner; a clip's own
hook can still be changed by hand in its detail view.

A week carries a lost game (owner, 2026-12-02: "a bit more losing clips too"): the seventh day of a
week is a Two Turns clip, the first story a batch takes is one the player loses, and stories
alternate lost and won from there (a fortnight tells three: lost, won, lost).

The display has a character, and a colour (owner, 2026-12-02):

- **One line of the game's own voice per clip.** In free play the game's display is the opponent,
  commentator and judge in one, dry with a punchline ("OK. WAR.", "RECALCULATING", "YOINK", "ENJOY
  IT. BRIEFLY."). Each clip borrows exactly one of those lines, word for word, for the kind of
  moment the engine says it was (a cut, a Blast, a comeback, a win, their hit, a loss). The display
  thinks for a beat ("…"), then speaks, with the game's soft key tick. `src/studio/voice.ts` holds
  the lines; a test holds them equal to the game's own table (`web/src/player/led-flavour.ts`), so a
  clip can never say something the game does not.
- **Warm dots.** The neutral words are a deeper amber, and every dot is a little smaller with a
  softer glow: yellowish, not white.
- **The game's film grain, on top of everything.** The last thing painted in every frame is the
  game's one grain: the very tile and strength of `#futa04-film-grain`
  (`web/src/player/atmosphere.ts`), painted by the function the game's own replay videos use
  (`paintReplayFilm`, `web/src/replay/poster.ts`), over the board, the cards, the display, the site
  name and the end card alike. On export it is lifted by the amount the game's replay videos
  measure for the encoder (`matchReplayFilm`), so the finished file shows it as the game does; the
  preview and the cover carry the game's own strength.

How it moves (the "opposite of cringe" pass: elegant, tactile, quiet technology):

- **The display writes its words** from the left, the way a dot display does, with the newest
  column a little brighter. Nothing pops, scales or bounces.
- **An impact is felt, not flashed.** The board dips a hair, like a key going down, and comes back
  on one damped swing; the light behind it flares around its edge for a beat. No white frame over
  the picture, no sideways shake.
- **Tiles and cards have weight.** A tile that lands sends one hairline ring out from its own edge;
  a card in the air leaves two faint after-images behind it.
- **Light crosses the glass.** Once, just after the clip opens, a slow band of light crosses the
  display; on the end card one crosses the letters of FUTASAKU.COM, and only the letters.

What makes a move easy to read (all of it only in the studio, none of it in the game):

- **Who is who, without a word:** in the first second a green ring pulses on the player's home and
  a red one on the opponent's.
- **The count:** one number a side, in the game's own form (above).
- **The spotlight:** while a move plays, the rest of the board steps back, and a tile about to be
  wiped out is ringed in red just before it goes.
- **The result line:** after the move, the display gives both scores in plain words.

## How it is built

| Part | Where | What it is |
| --- | --- | --- |
| Moments | `src/studio/moments.ts`, `finder.ts` | Hard bots (8 and 9) play each other on the Practice board and campaign boards 11-70. Every position is scored; the kinds are: one clear best move, big Blast / Bloom / Bomb, gold chain, comeback, last-card finish, near miss, full flip, "a Bloom and a Blast in one turn" (the explainer, saved beside any other moment of the same position), and the story of two or three turns (every pair and every three turns in a row are read; one is kept when the lead really changes hands each time, or when a good turn is cut down and the game is lost). Each has a satisfaction score (swing, tiles changed, gold, readability, surprise, run-up) and a difficulty (how many wrong moves look plausible). |
| Library | `web/studio-data/moments.json` | The most extreme of each kind, as seed + action log + key move, with the moves its clip shows measured once (`beats`). Moments of an earlier library that were not chosen again are kept apart (`retired`): found by id, never dealt. Only the studio's own build reads it. |
| Scripts | `src/studio/script.ts` | One timeline per format, at millisecond times, on real engine states only. Pure. |
| Planner, post kit | `src/studio/planner.ts`, `postkit.ts`, `extras.ts` | Generate a week, the posting log, "what's working", captions, hashtags, tracked links, the posting calendar, the runway. Pure. |
| Sound maths | `src/studio/loudness.ts`, `zip.ts` | BS.1770 loudness, a look-ahead limiter, WAV and ZIP writers. Pure. |
| Board capture | `web/src/studio/capture.ts`, `raster.ts` | The game's own `BoardView`, with the live 0.75 finish, the `#board` rules and the game's board sheet (`smart-cockpit-2.css`), under the game's own page names (`futa04-information`, theme `soil`), is drawn off-screen and photographed. The tiles, their territory edge and the light on a chosen tile are the game's own drawing, so a change to them in the game reaches the next clip. Not in the photograph: the game's page atmosphere round the board (the lift of empty ground and the map's outer rim, `player/atmosphere.ts`) and anything that moves. A clip animates between photographs of real states; it never draws a tile itself. See "The game's look, shared and not copied". |
| Painter | `web/src/studio/render.ts` | `drawFrame(script, art, t)`: one 1080 x 1920 frame for one time. No clock, no state between calls. |
| Sound | `web/src/studio/audio.ts` | The game's own takes, played by the game's own `RecordedFx` into an OfflineAudioContext at exact cue times, then brought to about -14 LUFS with no sample over -1.5 dBFS. |
| Background notes | `src/studio/ambience.ts`, `audio.ts` | The game's glass notes (its one key), an octave down, one every two beats at about 90 bpm, in a phrase that returns every four bars, played into a six-second dark room and laid well under the clip (about 13 dB under on a loudness meter, and more than 20 dB under between notes; `BED.lufs` is the one number to turn). The room's tail is folded back onto the start, so a looping clip's bed loops too. A switch on the page ("Background notes") and `--no-bed` leave it out. |
| Melody | `src/music/melody.ts`, `src/music/synth.ts`, `src/music/room.ts` (the files of those names in `src/studio/` hand them on), `lead.worker.ts`, `audio.ts` | Off unless switched on. One quiet lead over the background notes, composed for each clip on the bed's grid and key, played on an analog-style voice (two oscillators, ladder filter, tape echo) written in plain maths, set in the bed's room at -31 LUFS. See "A melody over the background notes". |
| Full music | `src/music/` (`render.ts`: `clipScore`), `score.worker.ts`, `audio.ts` | Off unless switched on. The whole score in place of the bed and the melody: more instruments, a key change in a long clip, a record's crackle and wobble. [`MUSIC-ENGINE.md`](../look/MUSIC-ENGINE.md). |
| Export | `web/src/studio/export.ts` | Frame by frame on a virtual clock into the browser's H.264 encoder (WebCodecs), muxed by `mp4-muxer` (a dev dependency loaded only on this page). |
| Page | `web/src/studio/main.ts`, `web/content/` | Gallery, detail view, export, post kit, planner. |

## The game's look, shared and not copied

Owner, 2026-12-20: "the Content Studio (/content) always renders the latest game look". A clip is
painted on a canvas, and parts of that painter had been written as copies of the game's painters and
styles. A copy stays behind when the game changes. Each part below now takes the game's own code or
the game's own values, and `web/tests/studio-game-look.test.ts` holds it there.

| In a clip | Before | Now |
| --- | --- | --- |
| The mark on a tile (a move pointed at, a tile about to be cut) | A flat line in one colour, drawn by the Studio; a dashed line for "shown, not played". The game replaced its own lines with light on 2026-12-13 and the clips kept the lines. | A photograph of the game's own light (`web/src/ui/tile-cue.ts` and its rules), taken once per page from the game's board on one empty tile, in each kind a clip uses, and stamped on the tile (`web/src/studio/cue.ts`). "Shown, not played" is the game's preview look: the same mark without the halo. |
| The edge of a territory | Missing: the page did not carry the name the game's rules are written for (`futa04-information`), so the edge was never drawn. | The game's own edge, because the board is photographed under the game's names and with the game's board sheet. Empty ground also loses its per-tile lines, as in the game. |
| The rim's rest strength | Two numbers copied from the game's CSS. | Read from the game's styles at the photograph. |
| A Bomb's burst | A second version of the burst. | The game's own `paintStrike` (`web/src/replay/strike.ts`). |
| The count over a move | The cut number's face and size were the game's; its edge and letter spacing were the Studio's own. | Letter spacing and the soft edge are read from the game's `CUT_NUMBER_CSS`. The clip keeps one thin dark line of its own round the digits, for a phone video. |
| Cards (in a clip and in the picker on the page) | Lit from the top left, the look the game left. | The game's one lamp from above (`web/src/ui/card-light.css`): a light hairline on the top edge, a shaded one on the bottom, in the game's material colours (`web/src/studio/card-look.ts`); the picker's cards use the game's shadow recipe. |
| A lit card's colour | A table of colours in the Studio. | The game's LED colours (`LED_INK`, `web/src/player/light.ts`). |
| The display's unlit dots | Copied numbers. | `CELL_PITCH` and `UNLIT` from the game's `web/src/replay/led-plate.ts`. |
| Keys on the page | The game's shadows as copied values. | The game's own tokens (`--lk-raise-1`, `--lk-pressed`, `--matte-key`...), with the old values only as a fallback. |

What stays the Studio's own, on purpose: the colours of the count and of the words on the display
(`COUNT_INK`, `NEUTRAL_INK`) and the size and glow of a lit dot, all pinned by the owner in
`web/tests/studio-route.test.ts`; the display's frame (the game's is a small picture, a clip needs it
1080 wide); and the clip's own motion (flights, rings, the breath of a mark).

Known differences from the game that remain: the light on a tile is one photograph per kind, so it
does not follow the game's small per-tile adjustments (a neighbour's art spilling over the mark, the
board's bulge towards the middle); a tile about to be cut now wears the game's quiet ember light,
which is fainter in a small video than the red line it replaces.

## The page: the game's own finish, settings that stay

Owner, 2026-12-09: "clean up the interface of the content studio, reusing systems, buttons, dark
glass etc from the actual game ... if someone who doesn't know the game will check it out i want it
to look and feel good ... make the menu more flexible and more customisable - without changing the
engine that's actually building the clips". Only the page changed; `render.ts`, the scripts and the
export are untouched.

- **The game's keys and glass.** Every key is the game's `.btn` in the matte dark-glass finish
  (`polish-075.css`), engraved in Fragment Mono like the menu keys. The one key that makes something
  (Generate, the app keys in a clip) keeps the menu's "suggested" line and amber glow; a chosen key is
  pressed in, never ringed. Panels are the same dark glass, with no frame and no inner dividers. The
  head is the game's mark, the Besley wordmark and an engraved "Content Studio". Behind the page is
  a still night sky, painted once (no animation, no filter).
- **Choices are rows of keys, not dropdowns** (`web/src/studio/controls.ts`): the game's segmented
  control opened into a row, a radiogroup for the keyboard and screen readers. Switches are the
  Settings sheet's own rows. What to make, how many and the four switches are always on show;
  moves, difficulty, speed and frame rate sit under "More options". A choice that does not apply is
  shown but off.
- **The recipe in words.** The Generate key says how many clips it makes, and the line beside it,
  labelled "Making", says the rest of the recipe ("A week (sensible mix) · exciting moves only") in up
  to two lines.
- **Settings that stay, and presets** (`src/studio/prefs.ts`, pure; stored by `store.ts` under
  `futasaku.studio.prefs.v1`). The page opens on the settings last used on this device. Four starting
  recipes (A week of posts, Big moments, Spot the move, Whole stories) set what to make and keep the
  owner's own sound, speed, frame rate and sets. "Save preset" keeps up to eight named recipes on
  this device; each has its own remove key. A broken saved value falls back field by field to the
  default, never to an error. A first visit starts with "New sets" from the one switch, as before.
- **Clips in the gallery** carry the format's name in Besley and a quiet engraved line of tags; the
  ZIP tick is a round key in the phone's top corner, and a picked clip glows.

## Six ways the page feels like FUTASAKU

Owner, 2026-12-09: "do 2, 4, 5, 6, 7 and 8". Defaults the owner agreed: page sounds on, "Play
FUTASAKU" opens the game in a new tab, the showcase starts with How to Play. Again only the page
changed; the clip engine is untouched.

- **The formats are a hand of the game's cards** (`format-cards.ts`). Each format wears one card
  face from the game's own card art (`card-art.ts`), fanned like a hand; the chosen one lifts with
  the amber glow. On a phone the hand scrolls sideways inside its panel. Still a radiogroup, so the
  keyboard, screen readers and the suite's `choose()` work as before.
- **The game's sounds on the page** (`page-sound.ts`). The game's recorded takes (key, card, toggle,
  close, deal, done) at a quieter level. Nothing sounds until a person taps or presses a key, the
  sound sleeps after 4 s of quiet and whenever the tab is hidden, and the "Sound on/off" key in the
  head turns it off (stored as `futasaku.studio.sounds.v1`).
- **Recipe links** (`recipeQuery` / `recipeFromQuery` in `src/studio/prefs.ts`, pure). "Copy recipe
  link" copies an address that holds the current recipe (`?make=flip&n=3&speed=1.25`); opening it sets
  those choices, remembers them on that device, says "Opened with a shared recipe" and tidies the
  address. Only values that differ from the defaults are written.
- **Clips are dealt in** (`deal.ts`). After Generate the new clips fly in from the Generate key with
  the game's deal timing and deal sound (`dealIn` in `app/session.ts`); with reduced motion they just
  appear, with one deal sound. Every animation ends; nothing keeps running.
- **Profile grid** (`grid-preview.ts`; the key read "Grid preview" until 2026-12-11). Shows the kept clips as a TikTok/Instagram profile shows them
  once posted in order: newest top-left, each cover cut to the middle 3:4 (`GRID_WINDOW.threeFour`),
  up to nine, a short last row ending in dark places.
- **The showcase and "What is FUTASAKU?"** (`reel.ts`, order in `src/studio/showcase.ts`). One big
  phone plays real clips one after another with their sound, How to Play first, beside three short
  lines and "Play FUTASAKU" (`https://futasaku.com/?from=studio`, new tab). "What is FUTASAKU?" in the
  head opens it with starter clips; "Play all" in the gallery (it read "Showcase" until 2026-12-11)
  opens it with the gallery's formats; an
  address ending in `?show` opens straight into it. It paints from the page's one clock, stops its
  sound and closes its audio when closed, pauses while the tab is hidden; Escape and the arrow keys
  work. On a phone "Play FUTASAKU" sits on the first screen.

## The final page: one move, loaded first, then smooth

Owner, 2026-12-09: "when generating clip and previewing it's ultra laggy at first. Make it load
intentionally to load it up until smooth 60 video. Make 'generate clips' be the first visible thing,
but lowkey - so it's easy to just tap and see what the engine does. There's too much text. Simpler or
less, optimise, narrow down a bit. Final version."

**The vision.** The page is one move: tap **Generate**, real clips are dealt face down, turn over and
play; tap one; post it. Everything else is folded away until asked for. Nothing plays while anything
loads, what plays has been warmed first, and it plays at the rate the device actually holds. Only the
page changed: the clip engine (`render.ts` `drawFrame`, capture, export) is untouched apart from one
small export, `warmSharedArt`.

**Why it was laggy.** Previews started playing while the other clips' boards were still being
photographed on the same thread; an opened clip fetched its full-size art while it was already
playing the small one; the painters' caches were cold for the first frames; three bots were asked
about the clip on a timer just after it opened; and up to 28 kept clips were queued at page load.

**Loading is a state** (`src/studio/smooth.ts`, pure and unit-tested; `web/src/studio/warm.ts`).

- Generate deals every clip **face down** on the game's card back. Clips are then made one at a time,
  and each is *warmed*: ten of its moments (three inside the ending, the costly part) are drawn into a
  scratch canvas before it is shown. The key reads "Dealing 2 of 4" meanwhile. No preview moves until
  the loading is done.
- Only the clips **near the screen** are made; the rest are made when scrolled to, and the art of
  clips far away is released (twelve are kept).
- An opened clip shows its **cover** with a thin loading line, loads its full-size art, warms at the
  size it will play, asks the bots, mixes its sound, and only then plays, picture and sound together
  from the first frame.
- **The rate is measured, not hoped for.** The warm-up's own frame times choose 60 a second at 720
  wide, 30 at 720, or 30 at 540 (`bigPlan`), and how many previews move at once (`galleryPlan`). While
  playing, a governor watches the last 45 frames; if a quarter arrive late it steps down once
  (`fallingBehind`, `slowerBig`, `slowerGallery`). It never steps up mid-clip.
- **One clock, and it stops.** One animation-frame loop drives the gallery, the open clip and the
  showcase; it stops itself when nothing moves: paused clip, hidden tab, reduced motion, or 45 seconds
  without a touch (`REST_AFTER_MS`). A touch wakes it.

**Less on the page.**

- Generate is the first key, in the quiet dark-glass finish (not the lit key). Under it one line says
  what it will make, with "Options" ("Change" until 2026-12-11), which opens the whole recipe (formats,
  how many, switches, more options, presets). The page opens with about twenty-five words, three
  short steps among them.
- The head is one row: Clips / Planner, Sound, and "?" for "What is FUTASAKU?" on a phone. The page's
  message line sits under Generate, never above it.
- A clip card is its picture, its name and one line (`P001 · easy · won`).
- The open clip is the phone, Play / Sound / Safe zones, one line of facts, the share keys, and five
  folds: Edit this clip, the check ("Ready to post: all checks passed" in one line, opened by itself
  when something is red), Cover picture, Captions and links to copy, More files. The page remembers
  which folds were open. (Renamed on 2026-12-11; see "A clearer page".)
- The library tools ("Find fresh moments", how many moments are left) moved to the Planner.

**Ten more things, done on the way.**

1. Clips are dealt face down and turn over as each is ready.
2. An opened clip starts on its cover and plays in step with its sound once loaded.
3. Only clips near the screen are made; far ones give their memory back.
4. The 60 / 30 governor above.
5. Previews rest after 45 seconds untouched, and the clock stops.
6. The clip's panel is folded; the pre-flight check is one line when all is well.
7. Tap the clip or press Space to pause; previous / next keys and the arrow keys step through clips.
8. One Sound switch for the whole page (the clip's key and the head's key are the same switch).
9. A clip is a real button with a name; the open clip is a dialog; focus goes in to Play and comes
   back to the clip on Escape.
10. "Try again" on a preview that failed; stills under reduced motion; the shared art is warmed while
    the page is idle; the bots are asked inside the load, not on a timer after it.

**Measured** (this container draws in software with no GPU, so every number is pessimistic; phone
profile 390 x 844).

| | Before | After |
|---|---|---|
| 4x slower CPU: first preview ready | 11.6 s | 14.8 s (warmed) |
| 4x slower CPU: the page is settled | 121 s (all seven made at once) | 34 s (the four near the screen) |
| 4x slower CPU: frames while clips are made | 4 a second, median 200 ms, 459 long tasks | nothing animates; median frame 17 ms, 109 long tasks |
| Full speed: first preview, then the four near the screen | not measured | 4.1 s, 8.3 s |
| Full speed: gallery playing | not measured | 59 frames a second, median 17 ms, worst 33 ms, no long task in 6 s |
| Full speed: an opened clip's first 6 seconds | not measured | 57 frames a second, median 17 ms, worst 50 ms, one long task |
| Full speed: an opened clip's loading | none (it played at once, and stuttered) | 4 to 8 s |
| Idle page | clock always running | clock off |

Notes on these numbers. In software the ending's planet costs 60 to 90 ms a frame, so here the plan
settles on 30 a second at 540 wide; the 60-a-second plan needs a real GPU and has **not** been
measured on a real phone. On the 4x-slowed profile the clip itself still cannot hold its rate (5 to 9
frames a second): the loading removed the stalls, it cannot make the painter cheaper. Most of an
opened clip's loading is its sound, which `audio.ts` mixes on the page's own thread (3 to 5 s here);
its takes are fetched while the pictures load, and it is finished before the clip starts so that
nothing heavy runs under it. Moving that mix to a worker is the next step if the wait is too long on
a real phone.

**The iPhone engine (WebKit), 2026-12-09.** The Linux WebKit build on the development machine
aborts in its media library (GStreamer) as soon as the studio asks whether it can encode video; the
version before this one dies the same way, so it is the build, not the page. With the media doors
switched off in a throwaway script the page was walked by touch on the iPhone 13 profile: Generate,
dealing, previews playing, a clip loading then playing, tap to pause, next clip, a fold, the choices;
no sideways scroll anywhere and no page errors. That walk found one real fault, now fixed and held
by a check: where the browser refuses a sound context, an opened clip stayed on its loading line for
ever; it now plays silent. Sound, export and sharing have not been exercised on WebKit.

Tests rewritten for the owner's new layout: `web/e2e/content-studio.ts` (choices opened through
"Change", folds opened before their keys, previews scrolled to) plus a new block for the final page;
`tests/studio/smooth.test.ts`; one pinned line in `web/tests/studio-route.test.ts` ("New sets" hint
shortened).

## Every tile in every picture

Owner, 2026-12-10: "not all the skin tile actually load - sometimes the board is empty and only the
tiles that grew show up on clips - fix this and see if there's any similar issues. find 10 things that
will improve it and do it."

A clip does not draw its board; it photographs the game's real board on a hidden stage and plays the
photographs. Two things could leave tiles out of a photograph, and neither said a word.

**Cause 1, reproduced: two photographs at once.** There is one stage for the whole page, and nothing
made the photographs wait for each other. Whenever two were asked for together (a preview still
loading while a clip was opened, the grid preview opened during a deal, an export or the showcase
started early) the second took the stage from under the first. The first then photographed a board
with its tiles, stones and home tree gone, and its cells measured as size 0. Before the fix, two
boards asked for at once differed from the same boards asked for in turn by 47,000 to 71,000 pixels
per picture on Chromium and 8,000 to 33,000 on the iPhone engine. Asked for one at a time they were
always identical, on both.

**Cause 2, not reproducible here, closed anyway: a picture the browser has not painted yet.** A
photograph is handed to the browser as one picture with the tile sheets, stones and homes inside it.
A browser may paint that picture before the ones inside it are ready, and it reports nothing: the
cells keep their flat colour and the skin tiles are simply not there. Safari on a phone is known for
this with a freshly made picture; the Linux build of its engine used here does not do it, so this
could only be made to happen artificially (by swallowing the first paints). It matches "not all the
skin tile actually load" more closely than cause 1 does, so it was treated as real.

**The fix, in three parts.**

- **One photograph at a time** (`web/src/studio/lane.ts`, used by `captureBoard` in `capture.ts`).
  Every photograph waits its turn. The clip you opened goes ahead of previews that are waiting, never
  ahead of the one being taken. A photograph that makes no progress for 20 seconds is given up on and
  the next one starts, so one stuck board cannot hold the page. After this, four boards asked for at
  once (two clips, two sets, two sizes, one urgent) are the boards asked for alone: 0 differing
  colour values on this machine's Chromium and on the iPhone engine, 55 of 1.8 million on GitHub's
  Chrome (its picture decoder rounds differently from one decode to the next), no pixel an eye could
  tell apart on any of them. The browser check therefore asks that fewer than 1 pixel in 1000 looks
  different, and that two different boards are told apart by the same measure; a mix-up changes 18
  to 150 in 1000.
- **Every picture inside a photograph must have been painted** (`rasterizeSvg` in `raster.ts`,
  arithmetic in `src/studio/shots.ts`). Under the board, cut off afterwards, each photograph carries
  one 12-pixel cell per picture it is made of, painted from the very same picture the board uses. An
  empty cell means that picture was not painted: the photograph is painted again after 50, 100, 200
  and 400 ms, and if a picture is still missing it fails out loud ("8 of the board's 8 pictures were
  not painted") instead of going into a clip. The page asks once whether the browser can paint such
  cells at all; one that cannot is not held to them (`paintCheck()` is then `off` and photographs
  are made as before).
- **Every set of photographs is looked at before a clip may use it** (`checkShots` in `capture.ts`).
  Each cell must have a place and a size, and every tile on the board must differ from the bare
  board at one of three spots. A set that fails is taken once more; if it fails again the clip says
  so. Measured over 120 clips (10 formats, Garden plus the three earned sets, 3 picks each): the
  faintest real tile differs from the bare board by 16.3, a missing tile by 0, the line is at 6. This
  part alone does not see a tile whose picture is missing but whose flat colour is there; that is
  what the second part is for.

**Ten things made sturdier on the way** (the similar issues):

1. Photographs check themselves, twice over, and are painted or taken again (above).
2. A board picture whose download failed was remembered as broken until the page was reloaded, and an
   error page could be taken for a picture. It is now asked for a second time, a failed answer is
   never kept, and an answer that is not a picture is refused (`raster.ts`).
3. A card face or the wordmark that did not download was left out in silence and the gap was kept for
   the whole visit. They are tried twice; if one is still missing the clip says so and the next clip
   asks again (`render.ts`).
4. The planet behind a won clip's ending did not come back after a phone took the graphics memory
   away (the game's own planet does). It now rebuilds itself when the memory returns (`planet.ts`).
5. An opened clip that failed to load was marked ready anyway and played over whatever was left. It
   now stays on its cover, says why, and shows **Try again**.
6. The showcase stopped for good on a clip that failed. It now says which one did not load and moves
   to the next; if none load it says so. It also plays silent where the browser refuses sound.
7. A photograph waited for a screen frame, which a tab in the background never gets, so a deal begun
   before switching apps could hang. A hidden page is not waited for (`frame()` in `capture.ts`).
8. The opened clip is photographed first, and a stalled photograph is given up on (above).
9. The gallery and the grid preview asked for the same clip's pictures separately; they share one
   request. One failed cell of the grid preview no longer stops the cells after it.
10. The pre-flight check has a new line, **Every tile is in the picture**, with the count of tiles
    and pictures that were looked at.

**What it costs, measured 2026-12-10.** A board's photographs take about 10% longer on Chromium
(a 640-pixel preview 690 to 830 ms before, 780 to 950 ms after; a 1300-pixel clip 1.0 to 1.2 s
before, 1.1 to 1.4 s after) and no measurable amount on the iPhone engine (6.2 to 7.4 s either way
in this machine's slow build). On the 4x-slowed phone profile the first preview is ready after 14.0 s
(14.8 s before) and the page is settled after 33 s (34 s before), so the loading did not get longer.
The photographs themselves are the same pictures: against the
version before, a few hundred colour values in a picture of millions move by at most 8 in 255 (the
board now sits in a frame of its own inside the picture), which the eye cannot see. The very first
photograph a page takes differs from every later one by about 20 values of at most 2 in 255; that
was so before as well.

**Held by:** `web/tests/studio-lane.test.ts` (order, urgent, a failure does not block, a stall is
given up), `tests/studio/shots.test.ts` (the two verdicts), `web/tests/studio-route.test.ts` ("one
stage, one photograph at a time": no door round the queue or the checks) and a block in
`web/e2e/content-studio.ts` ("EVERY TILE IN EVERY PICTURE"): boards together look the same as boards alone; a
doctored set is refused; a photograph whose first three paints are swallowed is painted again and is
then the same picture; one that is never painted is refused in under a second; a hidden tab still
photographs; the planet returns after its context is taken; dropped downloads are asked for again; a
clip whose pictures are not painted offers "Try again" and then plays. Three pinned source lines were
updated for the new shape of the code, with the rule they hold unchanged: `captureBoard`'s signature
(one more argument), its call in `render.ts`, and the planet's renderer (`let`, since it is built
again).

**Not tested:** a real phone, and Safari itself. Cause 2 is closed by a check that was proven with a
made-up fault, not by seeing Safari do it. On Linux the iPhone engine cannot exercise sound, export
or sharing. The showcase moving past a failed clip and the grid preview skipping a failed cell are
held by reading the code and the type check, not by a browser check.

## New moments on every press, and a clearer page

Owner, 2026-12-11: "okay looking good, but the whole ui ux a bit confusing. make it more clear. also -
the clips generate the same moments all the time - make it very easy to refresh the moments for
completely new scenarios please".

### Why the clips were always the same

A press of Generate took the best-ranked moments that were not **kept in the plan**. A clip is kept
only by "Keep", a share or a save. So until one of those happened, every press dealt the identical
clips (P001, F001, P002 ... from the same seven games), on every visit.

### New moments on every press

- **The page remembers what it has shown** (`shown` in `main.ts`; stored by `store.ts` under
  `futasaku.studio.seen.v1`, ids only, oldest first, at most 12,000). It is about this device's screen:
  an exported plan does not carry it.
- **Every pick passes over shown moments as well as kept ones** (`freshMomentsFor`, and `seen` in
  `planWeek`, in `src/studio/planner.ts`; pure, tested in `tests/studio/fresh.test.ts`). With the
  library of 341 moments of that day, eight presses of a week showed 56 different moments (the
  library is several times that now: see "More moments, more extreme, a different deal on every
  press" below).
- **Other boards too.** A new press prefers boards the clips it replaces were not on (`avoid`).
- **When a kind runs out, the oldest comes round.** A format with few moments (that day: four
  exciting explainers, eleven exciting three-move stories) is exhausted first. Then the moment shown longest
  ago is dealt again, the press is never short, and the page says "2 were shown before: no other
  moment of that kind is left." A **kept** moment never comes back.
- **The key says it.** With clips on the page the key reads "Generate 7 new clips". The same key sits
  under the last clip (on a phone the first one is a long scroll away), beside "Every press uses
  moments you have not seen: 327 of 341 left." (the numbers of that day) and **Start over**, which
  forgets the list ("Every moment is back in the draw.").
- **One clip at a time.** In an open clip, "Another moment" (it was "Re-roll the moment") swaps that
  clip for a moment not shown before, by the same rule.
- **Keeping.** "Keep this clip" (it was "Keep in the plan") says what it does: the clip stays on the
  page when new ones are generated, and its moment is never dealt again.
- "Find fresh moments" in the Planner still plays new games for moments beyond the library.

### A clearer page

What was confusing, and what changed (all in `main.ts` and `studio.css`):

| Before | Now |
| --- | --- |
| An empty page with one key and a cut-off grey line | Three short steps where the clips will be: Generate, Tap a clip, Share or save. The line is labelled "Making" and wraps instead of being cut |
| "Change" | "Options" |
| "7 new clips. Tap one." | "7 new clips. Tap one to watch, share or save." |
| "Showcase", "Grid preview" | "Play all", "Profile grid" |
| An empty circle on every clip, unexplained | The circles show only after "Select". There a tap on a clip chooses it, the page says "Tap the clips you want in one ZIP file.", and "Done" leaves and clears the choice |
| The export bar: four rows on a small phone | Two keys, and the two rarer switches in a fold ("Also put in the ZIP") |
| Fold "Change it": three unlabelled lines, then keys | "Edit this clip", with labels: "Opening line"; "Moment, speed, ending" |
| "Check: all clear" | "Ready to post: all checks passed" (or "Before you post: look at the red line") |
| "Words to copy" | "Captions and links to copy" |
| "the Practice board · 5:17 → 9:6 · 18.7 s" | "... · score 5:17 → 9:6 · ..." |
| A second "Generate a week" key in the Planner | Removed: clips are made in one place |

The page still opens with under thirty words (the owner's rule of 2026-12-10), Generate is still the
first key and a quiet one, and nothing new animates or ticks.

### Checked

- `tests/studio/fresh.test.ts` (15 tests): the list; two presses share no moment; other boards; a
  kept moment never returns; a format goes through all its moments before any repeats; the oldest
  comes round; sixty presses in a row are each full and no two neighbours share a moment.
- `web/e2e/content-studio.ts`, block "NEW MOMENTS ON EVERY PRESS, AND A CLEARER PAGE": the steps,
  three presses with nothing in common, the key at the foot, keeping, "Another moment", Select mode,
  a reload, Start over, the Planner without a second key, and a kind that runs out.
- Three older checks were rewritten because the owner changed the page: the key after loading
  ("Generate 14 new clips"), the check fold's line, and the two renamed keys.

## A melody over the background notes

Owner, 2026-12-11: "research generative synth grooveboxes, inspect the low notes that are playing in
the background now, and see if we can have some melody on top of that, with a different sound. it
has to sound really good, same scale, moog quality synths, but organic sounding ... just 1 extra
layer quietly going well with the dropped down by octave sounds we have now - counter melody or lead
typa thing - not too busy - always different notes and rhythm --- do it only if can be done really
really well. for content for now, but might make it into the game if it isn't too repetitive.
consider some sound effects on both sounds etc so it sounds really finished designed composed but
lowkey and not distracting."

**It is a switch, "Melody", in Options beside "Background notes", and it is OFF until switched on.**
Nobody has heard it but a measuring script: everything below was checked with numbers and pictures
of the sound, and whether it sounds *really good* is the owner's ear to say. With the switch off,
nothing about a clip's sound has changed. A recipe link carries it as `melody=1`.

### What the background notes really are (measured)

The bed plays the game's `glass.mp3` note set through the game's own sound engine. The file's nine
notes were measured (decoded, then a spectrum of each): A4 440 Hz, C5, D5, E5, G5, A5, C6, D6, E6,
all exact, each with one inharmonic partial 2.76 times above it at about -23 dB (the "glass"). The
game plays everything three semitones down and the bed an octave more, so the bed sounds in
**F sharp minor pentatonic: F#3 (185 Hz), A3, B3, C#4, E4, F#4**, one note every two beats at about
90 a minute, almost all of it reverberation (a six-second room).

### What was taken from generative sequencers

| Idea | Where it comes from | What the melody does with it |
|---|---|---|
| A looping pattern that is copied with a small chance of change, instead of rolled again each time | The "Turing Machine" shift-register sequencer and its descendants; Mutable Instruments Marbles ("deja vu") | A two-bar figure is written once; the second phrase is that figure with a new ending (sometimes moved up or down the scale), the fourth is it again with a note taken out. |
| Random voltages forced onto a scale | Quantizers after any random source | Every note is a step of the game's one key; nothing else can be played. |
| Rhythm chosen from patterns that leave space, changed by shifting or dropping steps | Torso T-1 (Euclidean patterns, a fixed mask rather than a coin toss per step); Elektron conditional trigs | 16 one-bar figures, 8 ways to come to rest, a short form for an odd bar; an eighth-note push or a dropped note on the repeats. |
| Layers that never line up the same way twice | Brian Eno's unequal loops | Every fourth phrase is new, every eighth phrase is only a breath of one or two notes. In four minutes no phrase returns note for note more than twice (tested). |

### How it is written (`src/studio/melody.ts`)

- **On the bed's grid.** Four eighth-notes to each bed note, eight to the bar, at the bed's own
  tempo for that clip (the tempo bends so a clip holds a whole number of notes). The bed strikes on
  the first and fifth eighth; fewer than 40% of the melody's notes start there: it answers in
  between and holds across.
- **Never busy.** A phrase is two bars: a figure of two to four notes, one long note, a rest. Never
  more than four notes in a bar, about two a bar on average (well under one a second), silent for a
  good third of every clip. It comes in after the clip has started and leaves two eighths of rest
  before the end, so a loop never runs note into note.
- **An octave above the bed.** F#4 to F#5, with a rare reach to B5 (under 4% of notes).
- **Written like a tune.** Mostly by step (over 62% of moves), a leap turns back, never the same
  note three times running. Long notes are chosen against the bed note under them: thirds, sixths
  and fifths, a second under 10% of the time. Every clip's last note is F sharp or A (home); phrases
  in the middle stop on the open notes.
- **Different for every clip, the same for the same clip.** The seed is the clip's number and the
  sounds it plays (not when they fall, so the melody is the same at every playing speed). 120 test
  clips gave at least 114 different tunes and over 100 different rhythms.
- Clips shorter than 3.2 seconds have no room for a phrase and get the bed alone.

### The instrument (`src/studio/synth.ts`)

Plain maths, no samples and no Web Audio, so it is tested in Node and could run in the game.

- **Two sawtooth oscillators five cents apart and a triangle.** Each drifts in pitch on its own by a
  cent or three, every struck note lands a hair off, a held note gains vibrato after a third of a
  second. The second sawtooth is kept well under the first: two equal ones throb (the first version
  swung 6 dB twice a second); this one shimmers.
- **A ladder filter**: four saturating stages with feedback, the transistor-ladder shape (after
  Huovilainen's non-linear model). It opens on every note and closes again, further when the note is
  played harder, and follows the keyboard.
- **A player**: a soft attack (no click), a long release, a glide between slurred notes.
- **No digital fizz**: band-limited edges and twice the sample rate inside. Measured on the highest
  note: nothing between the harmonics above -70 dB. Tuning: every note within 2 cents.
- **A tape echo** on the bed's beat (a dotted eighth-note, about half a second): each repeat is
  quieter, darker and thinner, wanders a few cents like tape, and falls left, then right.

### The finish on both layers (`src/studio/room.ts`, `src/studio/ambience.ts`, `web/src/studio/audio.ts`)

- **One room.** The melody is set in the same six-second room as the bed (the very same numbers,
  `roomImpulse` in `room.ts`, which the bed's browser effect is now filled from; a test pins them),
  so the two are heard in one space. Its echoes and room tail are folded back onto the start like
  the bed's (no loop seam).
- **The melody's room is plain maths, not a browser effect.** First it was a second browser render
  beside the bed's. Measured on the iPhone's engine (WebKit), two such renders side by side did not
  give the same samples twice (the bed came out 6 dB different), and one after the other they doubled
  the wait. So the room is worked out directly: the melody's dark middle (under 3.2 kHz) is brought
  down to a quarter of the sample rate, multiplied with the room in one long transform, and brought
  back up. A test compares it with the slow sample-by-sample sum (within -40 dB). The same clip now
  gives the same melody, sample for sample, in Chromium and in WebKit (same fingerprint in both).
- **The bed breathes.** With the melody on, the bed's filter opens and closes a third of an octave,
  once every four bars or so (measured: about 2 dB darker at the start, 2 dB brighter half-way).
- **Both step back under the game's sounds.** The two layers lean back up to 3 dB while a hit plays
  and come forward again over half a second (`SCORE` in `ambience.ts`).
- **Levels.** The clip at -14 LUFS, the bed at -27, the melody at -31 (`LEAD.lufs`, one number to
  turn). It is set under the bed on the meter because it lives an octave higher, where the ear and a
  phone's speaker are far keener.
- **Cost, and where it runs.** The melody is worked out on its own thread
  (`web/src/studio/lead.worker.ts`), so the page never stands still for it (measured: longest pause
  17 ms while a 30-second clip's melody took 1.6 s; done on the page itself it stood still for a
  full second). It goes first, then the browser renders the game's sounds and the bed, one after
  another: on the iPhone's engine the browser's own room effect changes when anything else is
  working beside it (the same clip twice came out 18 dB apart with the melody's thread running
  alongside). On the test machine the melody itself takes about 0.9 s for a 10.5-second clip and
  1.5 s for a 27-second one; a clip's whole sound took 4.3 s with it against 2.6 s without, and
  7.8 s against 5.2 s (these runs vary by a second either way). A phone will take a few times longer,
  in the background.

### For the game, later

The composer and the instrument are pure functions of a seed and a length. A four-minute run was
tested for repetition (above). To play live in the game the instrument would run in an audio worklet
and the composer would hand it phrases as they come; neither exists yet, and the game is untouched.

### Checked

- **Unit tests** (Node): the composer (20: grid, range, density, steps and leaps, harmony against
  the bed, endings, sameness per clip, variety over 120 clips, no repetition in four minutes), the
  instrument (21: tuning, clean spectrum, soft attack, glide, vibrato, echo in time and decaying,
  determinism), the room (16: the bed's numbers pinned, the transform, the fast room against the
  slow sum, the melody set in it, a whole clip's layer, speed), the mix (6: levels, stepping back,
  loop), the switch and its recipe link, and the key held to the game's own (`web/tests/studio-lead-key.test.ts`).
- **In the browser** (Chromium, `web/e2e/content-studio.ts`, 16 checks in the block "A MELODY OVER
  THE BED" and one on a real export): the switch (off at first, 52px row, remembered), a mixed clip
  at -14.2 LUFS with its peak at -1.5, what the switch adds sitting 30 dB under the clip, the same
  clip twice giving the same samples, a held note within 2 cents, not busy, another clip getting
  other notes and rhythm, no loop seam, a too-short clip mixed exactly as before, the page staying
  free, no page errors; and a real exported clip with the melody on passing every file check.
- **On the iPhone's engine** (WebKit, by hand with the same block): the switch, loudness (-14.2),
  tuning, variety, seam and layout at 390 and 320 px all pass, and the melody layer is identical to
  Chromium's. Two checks do not hold there, and not because of the melody: WebKit's own room effect
  does not render the BED the same way twice (two renders of the bed alone, melody off, differed by
  anything from -156 dB to -6 dB). That was already so before the melody; giving the bed the
  melody's plain-maths room would end it, and is not done yet.
- **Measured again, 2026-12-13 (WebKit and Chromium, the bed alone, clips of 12 s and 30 s):** the
  bed rendered twice in a row, two renders side by side, and one render beside the full score's
  worker with the page's thread kept busy for 1.5 s. In every case the two came out at the same
  level (-43.3 and -42.4 dB) and differed by -134 dB at most, usually not at all: far below
  anything that can be heard. The 6 dB case came from the design that was dropped that week (a
  second browser render running beside the bed's). So the bed keeps the browser's room effect;
  the plain-maths room would change its sound a little in every browser for no audible gain. If a
  real iPhone ever shows a bed that is clearly louder or quieter from one clip to the next, that
  is the fix to make.
- **Not checked:** how it sounds to a person (nobody has listened); a real phone; Safari itself.

## The full music

Owner, 2026-12-12: "Add more variations to the generative music engine we have. Never too busy, but
once in 30s or so the key changes, there is another 2 different sounding instruments inspired by
different analog synthesisors ... Slight retro color style vinyl crack and very slight wobble on the
master of the whole music." The whole design, its ten ideas and the game's side are in
[`MUSIC-ENGINE.md`](../look/MUSIC-ENGINE.md); this is what the studio got.

**It is a switch, "Full music", in Options after "Melody", and it is OFF until switched on.** On, it
takes the place of the background notes and the melody (with all three on there is still one music).
It is remembered, shown in the line under the key ("full music"), carried by a recipe link as
`score=1` and by the command line as `--score`.

- **What a clip gets:** the bed's glass notes (rebuilt in plain maths from a measurement of the
  game's recording), and one scene of the score over it: the melody, the melody and the plucked
  voice taking turns, the pluck alone, or held string-machine chords. A clip of about 19 seconds or
  more has two scenes and changes key once, at the bar line nearest its middle; a looping clip
  leads back to the key it started in. Short clips stay in F sharp minor.
- **The record's finish** is on the music only, never on the game's own sounds: a wobble that fits
  the loop a whole number of times, the top rolled off, and crackle that loops with the clip.
- **Level:** the music is laid at -26.5 LUFS under the clip's -14 (`SCORE_LUFS`), and steps back
  under the clip's own sounds like the bed does.
- **Worked out in a worker** (`web/src/studio/score.worker.ts`), a couple of seconds for a long
  clip. All of it is plain maths, so it is the same sample for sample in Chromium and on the iPhone
  engine (measured: identical), and the same clip always gets the same music.

**Checked** (2026-12-12): `tests/music/` (43 tests: keys, the conductor's rules, each instrument, the
record, the mix) and the studio's browser suite (17 checks: the switch, 44 px, remembered, the clip
still at -14 LUFS under -1.5 dB, the same samples twice, one music with every switch on, another
clip another music, a 30-second clip changes key once, no seam in a loop, the page never stalls
over 300 ms, a real export with it on). **Not checked:** how it sounds to a person; a real phone.

## More moments, more extreme, a different deal on every press

Owner, 2026-12-11: "it's still doing the same scenarios over and over again on the /content --- they
should be more exciting, more extreme, and they always should be random, so there need to be more of
them --- rework".

### Why it still looked the same

Measured on the library as it was (341 moments from 1,500 games):

- **Too few of the rare kinds.** Four exciting explainers, 28 comebacks, 18 exciting two-turn
  stories. A week takes one of each, so the explainer came round again **on the fifth press**, and in
  thirty presses 40 clips were repeats.
- **One fixed order.** Every press was puzzle, flip, puzzle, comeback, puzzle, explainer, story, and
  every device walked the same list from the same first moment: best first, then steadily milder.
  In the first eight presses a flip changed 11 tiles on average; over thirty presses, 9.5.
- **The explainer could only be found where nothing else was.** A position was saved as one moment,
  and "a Bloom and a Blast in one turn" lost to any other kind at the same position.

### What changed

**More of them.** The finder played 9,000 games instead of 1,500 and found 60,937 moments (it
was 9,969). The library keeps 1,439 of them; it was 341.

**More extreme.** Each moment now has one number for how extreme its clip is (`extremeOf` in
`src/studio/excitement.ts`): 2 for every point the lead moves, 1.5 for every tile that appears,
vanishes or changes hands, 10 for a move that ends the game, 6 for one that turns the lead over, and
for a comeback 4 more for every point the player was behind ("DOWN 11. LAST TURN." is the clip). The library used to keep the most
"satisfying" of each kind. It now keeps **the most extreme end** of each kind, exciting ones first
(no weak move in the clip), still spread over the boards (`chooseLibrary`, `LIBRARY_QUOTA` and
`perBoardFor` in `src/studio/finder.ts`): for example the top 250 of 3,700 full flips, the top 120
of 2,757 exciting two-turn strike-backs, 110 of the 223 comebacks (the ones from furthest behind).

What each clip can draw from (exciting moments only, the same measure on both libraries):

| Clip | Moments before | Now | Average "extreme" before | Now |
| --- | --- | --- | --- | --- |
| Spot the Move | 168 | 479 | 34.1 | 42.8 |
| Satisfying Flip | 182 | 775 | 37.5 | 46.3 |
| Comeback | 28 | 114 | 46.6 | 61.4 |
| Easy / Medium / Hard | 168 | 479 | 34.1 | 42.8 |
| Would You Play It? | 161 | 478 | 34.4 | 42.8 |
| 30-Second Blitz | 120 | 337 | 32.8 | 42.0 |
| How to Play in 15 Seconds | 4 | 160 | 35.3 | 52.8 |
| So Close | 30 | 150 | 57.5 | 60.6 |
| Two Turns | 18 | 150 | 70.4 | 91.4 |
| Three Turns | 11 | 160 | 102.9 | 117.3 |

In the game's own terms: a flip now changes 8.1 tiles on average (6.4 before) and moves the lead by
14.4 (11.8); a comeback starts 6.8 behind on average (5.3), and the biggest is "DOWN 17".

What a press deals (average "extreme" of the clips, a week of seven, "Exciting moves only" on):

| Clip | Before: first 8 presses | Before: 30 presses | Now: first 30 presses | Now: 150 presses |
| --- | --- | --- | --- | --- |
| Spot the Move | 45.5 | 37.9 | 45.6 | 43.6 |
| Satisfying Flip | 52.8 (11.0 tiles) | 49.0 (9.5) | 54.6 (9.8) | 53.1 (9.5) |
| Comeback | 63.9 (down by 7.6) | 48.7 (5.5) | 80.4 (8.9) | 65.7 (7.3) |
| How to Play in 15 Seconds | 35.3 | 35.5 | 59.1 | 53.2 |
| Two Turns | 60.8 | 68.4 | 80.9 | 89.4 |
| Clips that had been shown before | 4 (from press 5) | 40 | none | 88 (from press 91: the comebacks) |

Read plainly: the old library dealt its best first and then faded and repeated. Now comebacks,
explainers and stories are well above the old library's best presses and stay there. **Puzzles and
flips are level with its best presses, not above** (45.6 against 45.5, 54.6 against 52.8; the old
first flips changed more tiles, 11.0 against 9.8), and they no longer fade (puzzles 43.6 over 150
presses, where the old library was at 37.9 after 30). Raising puzzles further needs more games: the
tooling for that is in place (`--from-raw`, below).

**Random, every press.** The page rolls a number for each press (`newRoll` in `main.ts`, from the
browser's `crypto.getRandomValues`) and hands it to the planner, which stays pure: the same number
gives the same week (`roller`, `rolled`, `planWeek(..., { roll })` in `src/studio/planner.ts`).

- **Every moment is drawn by chance, leaning to the most extreme**: the moments that fit are put
  most extreme first and the chance is squared, so half the picks come from the top quarter and the
  mildest still gets its turn.
- **The order of the week is shuffled**, never the same kind twice running where that can be helped.
- **One wild card.** A week with three or more Spot the Move clips turns one of them into another
  kind of clip, chosen by chance (by the posting log's weights): a second flip or comeback, a Blitz,
  So Close, Would You Play It?, Easy / Medium / Hard, Two Turns or Three Turns.
- A lost story or a won one is a coin toss each time; the walk through easy, medium and hard starts
  somewhere else each press.
- "Another moment" in an open clip and a batch of one format are rolled the same way.
- What does not change: a week is still puzzles, a flip, a comeback, exactly one explainer and a
  story; nothing shown before is dealt again until its kind runs out; a kept clip never comes back;
  "Exciting moves only" and "Won games first" still decide what may be drawn.
- **Still repeatable where that matters.** The command line prints the roll it used and takes it
  back (`--roll=<n>`); `--fixed` and `--examples` deal the old fixed order. The browser suite fixes
  the roll (`window.__studioRoll`), so its checks see the same clips on every run.

**The explainer is found beside other moments** (`momentsAt`, `explainerId` in
`src/studio/moments.ts`): a position that is a great flip and also shows a Bloom and a Blast in one
turn is saved as both. That is where the explainers came from: 1,006 found in 9,000 games, where the old
rule found 8 in 1,500.

**The library before is not lost.** Of its 341 moments 131 were chosen again on merit. The
other 210 are saved apart in the file (`retired`): a plan, a kept clip or a recipe link made
before today still opens, and no new press deals one.

**The page does no more work for it.** The moves of every saved moment are measured once when the
library is written (`beats`), so the page never replays a game to rank it. The file is 4.6 MB
(about 360 KB as sent; it was 0.9 MB and 80 KB) and is still loaded only by the studio's own page.
The list of moments already shown holds up to 12,000 (it was 3,000).

### Checked

On the final library (1,439 moments from 9,000 games), 2026-12-11:

- `npm run check`: typecheck clean; 636 test files passed, 6,623 tests passed (the studio's own are
  `tests/studio/random.test.ts`, `fresh.test.ts`, `excitement.test.ts`, `moments.test.ts`,
  `script.test.ts`).
- Both builds and their asset checks: `futa04` (202 files) and `futa05` (214 files, placeholder
  online variables). The library ships only with the studio's page.
- The whole browser suite, `web/e2e/content-studio.ts`: 336 checks passed. Its block "A NEW DEAL ON
  EVERY PRESS" checks, on the real page: two first presses share no moment; six presses in a row
  never repeat a moment and come in six different orders; every press is still a week (puzzles, a
  flip, a comeback, one explainer, a story); none of the retired moments is dealt; a clip kept from
  the library before is still on the page after a reload and through a new press.
- The same block on the iPhone engine (WebKit): 10 checks passed.
- Three dealt weeks were photographed and looked at: different boards, different order, different
  clips each time (one opened on "DOWN 15. LAST TURN.").
- Tests that pinned the small library were rewritten, because the owner changed the rule
  (2026-12-11, "more exciting, more extreme ... always random ... more of them"): sixty presses now
  recycle nothing; the library holds no weak moment in any format, so "the filter takes something
  out" is proven on the retired moments; the first puzzle sample can now be a winning last move.
  Each rewritten test says so where it stands.
- The picture checks of the suite (film grain and the like) are pinned to one named puzzle, so a new
  library cannot move them.

### Not checked

- Nobody has watched the new clips as videos: the numbers say they are more extreme, a person has
  to say whether they feel more exciting.
- A real phone, and Safari itself (only the WebKit engine on this machine).
- Puzzles and flips are level with the best presses of the library before, not above them: what
  changed there is that they no longer fade after the first week and no longer repeat.
- 15 kept moments (a last card and nothing else) fit no format and are never dealt, so the "left"
  counter cannot reach zero by itself. The library before had 4 of these.
- The melody was not listened to by a person either (see its own section).

## Where it lives, and who can open it

Owner, 2026-12-02: "it shouldn't even be on /test but separate page /content", and "make it
everyone can access it, no admin needed".

- **futasaku.com/content/, at the site root.** It is a tool, not the game, so it does not follow the
  game's two stages. It is built with the test copy and published at the root on every push to
  `futa0.5-online` (`scripts/compose-test-route.mjs` moves it out of the test build), so it never
  waits for a promote and is never under `/test/`. The live game beside it is not touched.
- **The root's offline worker steps aside for it.** The game that is live can be older than the
  studio, so the route is named in the guard the publisher writes into the root worker
  (`scripts/compose-futa05-preview.mjs`, the same guard that names `/admin/` and `/art/`). A device
  whose saved worker is older than that shows the game at `/content/` once; reload and it is right.
- **It carries everything it plays.** Its own bundle, card art and fonts, and its own copy of the
  game's sound takes (`audio/fx/`, copied by `scripts/build-studio.mjs`). It loads nothing from
  outside `/content/`, which the build check and a test hold.
- **No lock.** There is no sign-in and no question to any server before it opens
  (`web/content/entry.ts`). The page holds no secret; what a visitor plans or logs stays in their own
  browser. It stays `noindex`, is not linked from the game, and ships no manifest or service worker.
- **One optional extra for the owner.** If the device already holds an admin sign-in, the Planner
  offers "Fill in visits from the admin page" (`web/content/visits.ts`); only pressing it asks the
  server. Without a sign-in the button is not there and visits are typed in by hand.

## Separate from the game

The studio is its own Vite build (`web/vite.studio.config.ts`, run by `scripts/build-studio.mjs` at
the end of `npm run web:build`, live-game channel only) into `web/dist/content/`, the same way the
Art Lab is built. The game's bundle never imports it (`web/tests/studio-route.test.ts`,
`scripts/check-channel-assets.mjs`). Two small game-side changes were needed:

- `web/src/logic/activity-queue.ts`: a clip link `?from=tiktok&c=p014` is stored as one source tag,
  `tiktok-p014`, so the admin page's "New-player sources" shows which clip a new player came from.
- `web/public/futa04-sw.js`: the game's offline worker steps aside for `/content/` and `/clip/`, as it
  already does for `/art/` (the published root worker gets the same rule from the publisher, above).

The music maths the studio and the game both use (the bed's notes, the melody's composer and voice,
the room, and the full score) lives in `src/music/`, outside the studio's folders, since 2026-12-12:
the game's own music is built from it. A change there runs every check, the game's included
(`scripts/ci-scope.mjs`); `src/studio/melody.ts`, `synth.ts`, `room.ts` and `ambience.ts` hand the
moved parts on, so the studio's own code reads as before.

## The formats

Each is 8 to 24 seconds (Two Turns: 12 to 36; Three Turns: 16 to 42; owner, 2026-12-03: "it's okay
if some clips are 30-40s too"; the short formats stopped at 20 s before, Two Turns at 32), 9:16, hook lit on the first frame, six words or
fewer on screen at once, with two or three hook lines to test. Every one loops back into its own
first frame.

| Format | Id | What it does |
| --- | --- | --- |
| Spot the Move | `p014` | Freeze, question, wordless hint (the answer's cards glow), 3 · 2 · 1 on the display, the move in slow motion, what it did, the result, end card. |
| Satisfying Flip | `f003` | No question. A big move in slow motion, tiles turning one by one with rising pitch. Rewinds into its own first frame, so it loops. |
| Comeback | `c002` | "DOWN 11. LAST TURN." Then the move that wins it. |
| Easy / Medium / Hard | `e001` | Three positions, then their three answers. |
| Would You Play It? | `w001` | Two real moves, A and B, then the result of each. |
| 30-Second Blitz | `b001` | The real 30-second turn clock, run fast, ending on the move. Only positions on boards Blitz plays (campaign 30-70). |
| How to Play in 15 Seconds | `h001` | Exactly 15 s: match cards, place tiles, bomb theirs. The one to pin. |
| So Close | `s001` | One card short of a huge move, shown only as outlines, then what was really played. |
| Three Turns | `r001` | The longest clip (about 30 to 35 s): three turns in a row. Either the player goes ahead, the opponent takes the lead, and the player's next turn takes it back; or the opponent hits, the player answers and leads, and the opponent's next turn ends the game ("YOU LOST."). The real score is read after each of the first two turns, then whose turn it is, with a ring on that side's home. A week of nine or more includes one. |
| Two Turns | `t001` | The longer clip: two turns in a row, exactly as two Hard bots played them. Either the opponent hits first and the player's turn takes it back ("YOU 6. THEM 12." then "YOU 9. THEM 5."), or the player grows, the opponent cuts, and the game is lost ("YOU LOST."). The opponent's cards come down from above the board, a drawn card slides into the hand, a thrown one leaves it. Pick "Two Turns" in the format list; a week of 8 or more includes one. |

## Share to TikTok or Instagram

"Share to TikTok" and "Share to Instagram" sit side by side at the foot of every clip's detail view,
with "Save video" under them, and stay there while the panel scrolls. A web page cannot post into an
account by itself (that needs an app the platform has approved and a server holding the sign-in), so
the buttons do the most a page can (owner, 2026-12-06: "taping export mp4 or share to TikTok doesn't
do anything. We also need an instagram button please"):

- **One video per clip.** The first tap on any of the three buttons makes the clip's video; every
  button then uses that same file, so Instagram after TikTok is instant. It is kept per setting (frame
  rate, speed, background notes): change the speed and the next tap makes a new one.
- **Every step shows where you tapped.** The tapped button counts up ("Making the video… 42%") and
  the line under the buttons says what is happening. While a clip is open, every message of the page
  goes to that line: before 2026-12-06 they went to the page's own line, behind the open panel, so a
  tap that started a minute of work on a phone looked like it did nothing.
- **On a phone** (any browser with a share sheet for files): two taps. The first makes the video and
  copies the caption and hashtags (while the tap still counts: a browser lets a page write the
  clipboard only from a tap); the second opens the phone's share sheet with the video, where TikTok
  and Instagram are one tap away. It has to be two: a browser only opens its share sheet straight
  from a tap, and making the video takes longer than a tap lasts. The second tap asks for the share
  sheet before anything else, so nothing can use up the tap first.
- **On a computer** without a share sheet: the video is saved, the caption copied, and TikTok's
  upload page or Instagram's home page (it has no upload address: press Create) opened in a new tab.
- Either way the clip is kept in the plan and **logged as posted on that app today**, once per app,
  so the Planner only needs its numbers later. It never overwrites numbers already typed in.
- **The sound track's description is written by the page** (`aacSpecificConfig`,
  `src/studio/share.ts`): two bytes fixed by the format the exporter asks for (AAC-LC, 48 kHz,
  stereo). WebKit's AudioEncoder has been reported to describe its own AAC wrongly, which would
  leave an iPhone's video with a sound track the apps cannot read. Chrome's bytes are the same.

**Each app gets its own words** (owner, 2026-12-06, clip idea 2). A caption written for TikTok is
wrong on Instagram: an address in an Instagram caption cannot be tapped, and Instagram reads the
caption to decide who is shown a clip. So the post kit (`forApp` in `src/studio/postkit.ts`) writes:

- **TikTok:** the question and the hashtags; the address goes in a pinned first comment.
- **Instagram:** the question, one plain sentence on what the clip shows and what the game is (a free
  strategy game of cards and tiles on a small hex board, played in the browser), then **"Play free:
  link in bio."**, then the hashtags. Never an address.
- **YouTube Shorts:** the title, and a description with the question and the address in words.

A share button copies the words of the app that was tapped ("Save video" copies TikTok's), and the
line under the buttons names the app whose words are on the clipboard. The post kit lists each
app's words to paste by hand, and one **profile link** per app (`futasaku.com/?from=ig`), to put in
each profile once: the game records it as that app's source tag. The captions file and the CSV
carry all three.

**The cover picture is made for the profile grid** (owner, 2026-12-06, clip idea 1). TikTok's and
Instagram's profile grids show the middle of a 9:16 cover, full width: 3:4 of it (1080 x 1440; an
Instagram feed preview shows 4:5). The cover used to be the clip's first frame, whose display begins
156 px from the top: the grid cut the top row of the hook and the whole mark, and every cover was a
board on which nothing had happened yet.

The cover is now a picture of its own (`src/studio/cover.ts` for the layout, `drawCover` in
`web/src/studio/render.ts`), built from the clip's own parts:

- the **display**, a little taller, with the clip's hook in bigger dots;
- the **board** at its own size, at the clip's **biggest moment**: the instant its largest count has
  finished and still stands over its tiles. A clip that asks a question (Spot the Move, Would You
  Play It, Easy/Medium/Hard, Blitz) keeps its first position: a cover never gives the answer away;
- **No. 014**, the clip's place in its series, in the empty corner under the board on the left;
- the **mark**, mirrored in the corner on the right.

Everything the cover says is inside the 4:5 window, and the board is inside the 3:4 one; above and
below there is only the background. `tests/studio/cover.test.ts` holds the layout to those windows,
and the browser suite reads the finished JPEG and checks that nothing is lit in the parts a grid
cuts away.

**The video itself is unchanged**: its first frame is still the clip's first frame. The cover is a
separate picture, so it has to be chosen when posting: in TikTok under "Edit cover", then "Upload"
(before posting; TikTok does not let a cover be changed afterwards); in Instagram under "Edit cover",
from the camera roll. In the clip's panel, **Show the cover** puts it on the big preview (with "Safe
zones" on, the lines show what the grid keeps) and **Save cover picture** hands it to the phone's
share sheet ("Save Image" keeps it in the photos) or downloads it on a computer. An export ZIP and
the command line write `covers/<id>.jpg` (1080 x 1920) and `covers/<id>-3x4.jpg` (just the middle,
for an upload box that asks for 3:4).

**Clips that show off an earned set** (owner, 2026-12-06, clip idea 4). In a clip you wear Garden and
the opponent a random set. With **New sets** ticked on the Make tab (`--sets` on the command line),
every third clip of a series has YOU wear a set a player earns in the campaign instead: Dune, Ocean,
Void, in turn (`src/studio/sets.ts`). The foot of that clip's end card then reads **UNLOCK DUNE ·
LEVEL 30** (Ocean: level 60, Void: level 100) in place of "OPEN BETA · SIGN UP NOW", in the same
face at the same width; the loop's compact card says the same in dots. Only earned sets are shown:
a set that will be sold has no price yet, so a clip has nothing true to say about how to get it.
The plan keeps the choice with the clip, so a kept clip looks the same when the page is opened again.

**The box is ON by default** (`SETS_LIVE = true`) since the 0.9 release (2026-12-08), when the
skins went live at futasaku.com. It was off while they were on futasaku.com/test/ only: a clip must
not promise a new player something the live game does not give.

In multi-turn clips the opponent's moves use the game's own duller, softer version of each sound
(the game plays the opponent that way), and a ring marks the home of the side about to move.

## Extras

- **Pre-flight check** on every clip: hook on frame one, the cover inside the profile grid's window, six words, length, the display clear of the
  platforms' caption and buttons, the engine
  re-checks the answer, the loop closes, the sound level. Shown as green ticks before export.
- **Answer clip**: a short follow-up for any Spot the Move, to post as a reply when people ask.
- **Who finds it**: the Easy, Medium and Hard bots are shown the position; a true line for a caption.
- **Posting calendar**: the batch ZIP holds an `.ics` with one reminder per clip, caption inside.
- **Runway**: how many unused positions are left, and "Find fresh moments" plays new games in the
  background (a Web Worker) when it runs low. (The Planner's own "Generate a week" key is gone since
  2026-12-11: clips are made in one place, the Clips tab, where "Week mix" is the first choice.)

## Commands

```sh
npm run studio:dev                               # the page at http://localhost:5173/
npx tsx scripts/studio-find.ts --games=9000 --jobs=3   # rebuild the library (about 1 h 45 min on three cores)
npx tsx scripts/studio-find.ts --games=40 --dry         # play and report, write nothing
npx tsx scripts/studio-find.ts --from-raw=dir           # choose again from games already played (slice-*.json), no games
npx tsx scripts/studio-find.ts --fresh                  # forget the library in place (no retired moments)
npx tsx scripts/studio-export.ts --week=7        # a week of clips, covers, captions, calendar (a new roll each run; it is printed)
npx tsx scripts/studio-export.ts --week=7 --roll=12345   # that roll again: the same week
npx tsx scripts/studio-export.ts --week=7 --fixed        # the fixed order, no chance
npx tsx scripts/studio-export.ts --week=14 --fps=60 --silent --answers
npx tsx scripts/studio-export.ts --examples      # one of each of seven formats
npx tsx scripts/studio-export.ts --week=7 --no-bed    # without the background notes
npx tsx scripts/studio-export.ts --week=7 --melody    # with the melody over them
npx tsx scripts/studio-export.ts --week=7 --score     # with the full music instead (docs/look/MUSIC-ENGINE.md)
npx tsx scripts/studio-export.ts --week=7 --won       # won games first: more clips that end on the planet
npx tsx scripts/studio-export.ts --week=7 --plain-ending   # every clip ends on the plain card
npx tsx scripts/studio-export.ts --week=7 --moves=2   # every clip shows 2 moves (1, 2 or 3)
npx tsx scripts/studio-export.ts --week=7 --any-moves # also games with small moves (default: exciting moves only)
npx tsx scripts/studio-export.ts --week=7 --speed=1.25     # every clip plays faster (0.75, 1, 1.25 or 1.5)
```

The command-line exporter drives the same page in headless Chromium. That browser build cannot
write AAC, so the page hands back the H.264 video and the mixed sound as WAV, and `ffmpeg` joins them
without re-encoding the picture. Output goes outside the repository (`../futasaku-content-output`, or
`STUDIO_OUT`). `studio-plan.json` there carries the series numbers and used moments on to the next
run, and the page's Planner can import it.

## Where the plan is kept

The plan and the posting log live in the browser's storage on the device that made them, with JSON
export and import. No server table: nothing about posting is stored anywhere else, and one
visitor never sees another's plan.

## Tests

```sh
npx vitest run tests/studio web/tests/studio-route.test.ts web/tests/studio-game-look.test.ts web/tests/activity-queue.test.ts
node --import tsx web/e2e/content-studio.ts      # open access, the page, a real export
```

On GitHub, a push that changes only the studio's files runs the unit tests, the builds and the
studio's own job (this browser suite), and skips the game's browser suites: see "A push that changes
only Content Studio files" in [`RELEASE-FLOW.md`](../RELEASE-FLOW.md).

Every saved moment rebuilds twice to the same position and passes the full re-check; every answer is
the best move by a clear margin; the finder is deterministic and reads no clock, randomness or I/O;
every format builds on real states, keeps its words inside the centred column and clear of the
platforms' caption and buttons, and uses only
the game's sounds and LED alphabet; the loop's last frame equals its first; every two-turn story is
replayed action by action and each action is legal where it is played.

## Boundaries

No engine, rule or bot change. No change to how the game looks or plays. No new dependency in the
game bundle. Videos, pictures and build output are never committed.
