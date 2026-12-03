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
- **Four things on one centre line, nothing else.** The display with the words; the board; the
  site's name; the hand. There is no score display and no number display on screen. The score is
  told by the count over each move and by the result line. Each clip's number lives in its caption
  and its file name.
- **The same air between all four** (44 px): display to board, board to site name, site name to
  cards. A test holds the three gaps equal.
- **The count is the game's own number.** One number a side per move ("+4" for what the player
  gains, "−7" for what the opponent loses), counting up as the tiles change. It is drawn the way
  the game draws the number over a cut (`CUT_NUMBER_CSS` in `web/src/ui/effects.ts`): the game's
  numerals in the board's ivory with a soft dark edge, no box, no bounce; a count of three or more
  is a size larger and draws a hairline rule when it is complete; what costs the player is the
  game's muted warm red.
- **FUTASAKU.COM covers nothing** and is set in the game menu's own title face (Besley 800, upper
  case) everywhere it appears: under the board, and bigger on the end card (never in the display's
  dots). It has a row of its own.
- **Use the screen.** The platforms draw their buttons and caption over the picture, so the picture
  may run under them; only what must be read stays clear. The words and the site name sit clear of
  the top bar, the caption and the button rail. The board is 75% of the frame wide (the tips of its
  right-hand hexes run under the rail). The hand starts above the caption line, so every card's
  number is in the clear, and the rest of the cards runs under the caption, the way the hand sits
  at the bottom of the game.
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
own middle dot; no dash, no hairline, no "free, no download"). The foot stands just above where the
platforms draw the caption.

It stands on the planet (owner, 2026-12-02: "in the background of that screen place the planet from
the planet view, with simulated taken around 65% of the planet by 40 players total ... Similar style
as main menu in game", and then "lower opacity ... so it's a bit quieter"):

- **The game's own planet, behind the card.** `web/src/studio/planet.ts` stands the game's
  `PlanetRenderer` (the one behind the menu and in the Planet window, with its own sky, tiles,
  borders and halo) on a canvas of its own, in the menu's pose and zoom, turning slowly, at a little
  over half the menu's light (`PLANET_LIGHT`), with a soft shade under the words, so the words lead.
- **A simulated world, and it says so.** `src/studio/world.ts` grows forty players' lands outward
  from forty starting tiles until 65% of the planet's hexagons are taken, on the planet's real
  tiles and neighbours. About 35% of the taken tiles wear a picture set (owner, 2026-12-02: "use
  more skins, roughly 35% of taken tiles, the rest different colors"): Forest, Ash, Water and Toxic
  in turn. Not Kingdom and not Dungeon (owner, 2026-12-03: "don't use the pixel art skins with
  castles, I don't like those 2"). The rest are plain colours of
  the game's palette, and two plain lands that touch never share one. It is the one thing in a clip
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
  4.4 seconds and without a word: the display, cards and name step back; the board draws itself
  together into one six-sided tile (a full second, "slowly") while the planet comes up under it;
  the tile flies down and seats itself on a free tile at the frontier, among other players' land,
  and the game's own ring for a chosen tile marks it; the view pulls back to the whole planet, which
  quietens; the card's words arrive over it. Then it lifts onto the clip's first frame like every
  other card, so the clip still loops to the pixel.
- **What is real in it.** The board that gathers is the position the game ended on. The planet, the
  tile's picture, its ring and its place are drawn by the game's renderer (the flying tile is the
  renderer's own picture of the landing tile, so what lands is what is then there). The sounds are
  the game's: its swell, its tile landing, its lock. The world it lands in is the simulated one.
- **Never too long.** The ending may start up to 0.9 s sooner, out of the still hold on the result,
  to keep a clip inside its format's length; where that is not enough the clip keeps the plain card.
- **Making more of them.** On the page, tick **Won games first** before Generate (a week then has
  four or more of them; an ordinary week has fewer), or on the command line add `--won`. A won clip
  says "won, ends on the planet" on its card, and its detail view has one button,
  **Ending: tile to the planet / Ending: plain card**, to take the ending off or put it back.
  `--plain-ending` exports everything with the plain card.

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
| Moments | `src/studio/moments.ts`, `finder.ts` | Hard bots (8 and 9) play each other on the Practice board and campaign boards 11-70. Every position is scored; the kinds are: one clear best move, big Blast / Bloom / Bomb, gold chain, comeback, last-card finish, near miss, full flip, "a Bloom and a Blast in one turn" (the explainer), and the story of two or three turns (every pair and every three turns in a row are read; one is kept when the lead really changes hands each time, or when a good turn is cut down and the game is lost). Each has a satisfaction score (swing, tiles changed, gold, readability, surprise, run-up) and a difficulty (how many wrong moves look plausible). |
| Library | `web/studio-data/moments.json` | The best of each kind, as seed + action log + key move. Only the studio's own build reads it. |
| Scripts | `src/studio/script.ts` | One timeline per format, at millisecond times, on real engine states only. Pure. |
| Planner, post kit | `src/studio/planner.ts`, `postkit.ts`, `extras.ts` | Generate a week, the posting log, "what's working", captions, hashtags, tracked links, the posting calendar, the runway. Pure. |
| Sound maths | `src/studio/loudness.ts`, `zip.ts` | BS.1770 loudness, a look-ahead limiter, WAV and ZIP writers. Pure. |
| Board capture | `web/src/studio/capture.ts`, `raster.ts` | The game's own `BoardView`, with the live 0.75 finish and the `#board` rules, is drawn off-screen and photographed. The capture is pixel-identical to the live board. A clip animates between photographs of real states; it never draws a tile itself. |
| Painter | `web/src/studio/render.ts` | `drawFrame(script, art, t)`: one 1080 x 1920 frame for one time. No clock, no state between calls. |
| Sound | `web/src/studio/audio.ts` | The game's own takes, played by the game's own `RecordedFx` into an OfflineAudioContext at exact cue times, then brought to about -14 LUFS with no sample over -1.5 dBFS. |
| Background notes | `src/studio/ambience.ts`, `audio.ts` | The game's glass notes (its one key), an octave down, one every two beats at about 90 bpm, in a phrase that returns every four bars, played into a six-second dark room and laid well under the clip (about 13 dB under on a loudness meter, and more than 20 dB under between notes; `BED.lufs` is the one number to turn). The room's tail is folded back onto the start, so a looping clip's bed loops too. A switch on the page ("Background notes") and `--no-bed` leave it out. |
| Export | `web/src/studio/export.ts` | Frame by frame on a virtual clock into the browser's H.264 encoder (WebCodecs), muxed by `mp4-muxer` (a dev dependency loaded only on this page). |
| Page | `web/src/studio/main.ts`, `web/content/` | Gallery, detail view, export, post kit, planner. |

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

## The formats

Each is 8 to 20 seconds (Two Turns: 12 to 32; Three Turns: 16 to 42), 9:16, hook lit on the first frame, six words or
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

## Share to TikTok

"Share to TikTok" sits at the foot of every clip's detail view, and stays there while the panel
scrolls. A web page cannot post into a TikTok account by itself (that needs an app TikTok has
approved and a server holding the sign-in), so the button does the most a page can:

- **On a phone** (any browser with a share sheet for files): two taps. The first makes the video;
  the second opens the phone's share sheet with it, where TikTok is one tap away. It has to be two:
  a browser only opens its share sheet straight from a tap, and making the video takes longer than
  a tap lasts. The caption and hashtags are copied at the same moment, to paste in TikTok.
- **On a computer** without a share sheet: the video is saved, the caption copied, and TikTok's
  upload page opened in a new tab.
- Either way the clip is kept in the plan and **logged as posted on TikTok today**, once, so the
  Planner only needs its numbers later. It never overwrites numbers already typed in.

In multi-turn clips the opponent's moves use the game's own duller, softer version of each sound
(the game plays the opponent that way), and a ring marks the home of the side about to move.

## Extras

- **Pre-flight check** on every clip: hook on frame one, six words, length, safe zones, the engine
  re-checks the answer, the loop closes, the sound level. Shown as green ticks before export.
- **Answer clip**: a short follow-up for any Spot the Move, to post as a reply when people ask.
- **Who finds it**: the Easy, Medium and Hard bots are shown the position; a true line for a caption.
- **Posting calendar**: the batch ZIP holds an `.ics` with one reminder per clip, caption inside.
- **Runway**: how many unused positions are left, and "Find fresh moments" plays new games in the
  background (a Web Worker) when it runs low.

## Commands

```sh
npm run studio:dev                               # the page at http://localhost:5173/
npx tsx scripts/studio-find.ts --games=1500 --jobs=3   # rebuild the library (about 17 minutes)
npx tsx scripts/studio-export.ts --week=7        # a week of clips, covers, captions, calendar
npx tsx scripts/studio-export.ts --week=14 --fps=60 --silent --answers
npx tsx scripts/studio-export.ts --examples      # one of each of seven formats
npx tsx scripts/studio-export.ts --week=7 --no-bed    # without the background notes
npx tsx scripts/studio-export.ts --week=7 --won       # won games first: more clips that end on the planet
npx tsx scripts/studio-export.ts --week=7 --plain-ending   # every clip ends on the plain card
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
npx vitest run tests/studio web/tests/studio-route.test.ts web/tests/activity-queue.test.ts
node --import tsx web/e2e/content-studio.ts      # open access, the page, a real export
```

On GitHub, a push that changes only the studio's files runs the unit tests, the builds and the
studio's own job (this browser suite), and skips the game's browser suites: see "A push that changes
only Content Studio files" in [`RELEASE-FLOW.md`](RELEASE-FLOW.md).

Every saved moment rebuilds twice to the same position and passes the full re-check; every answer is
the best move by a clear margin; the finder is deterministic and reads no clock, randomness or I/O;
every format builds on real states, stays inside the safe zones and the centred column, and uses only
the game's sounds and LED alphabet; the loop's last frame equals its first; every two-turn story is
replayed action by action and each action is legal where it is played.

## Boundaries

No engine, rule or bot change. No change to how the game looks or plays. No new dependency in the
game bundle. Videos, pictures and build output are never committed.
