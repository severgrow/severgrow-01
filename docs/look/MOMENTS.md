# The big moments, in the game's own language

Owner, 2026-12-20: "improve the generic moments into something special and unique to Futasaku".

Bomb, Blast and the winning finish were the same in every tile set: the same star sparks in the two
fixed side colours, the same amber room light, the same sounds. Only a tile LANDING was set-specific
(`web/src/ui/skin-feel.ts`). The rule this work follows:

> **Each thing breaks as what it is.** A set has one material (Garden leaves, Volcano embers, Ocean
> droplets, Toxic bubbles, Cap spores, Dune sand, Sakura petals, Void stars). You see a little of it
> when a tile lands and all of it when a tile is destroyed.

Everything here is behind one switch, `momentsOn()` in `web/src/switches.ts` (`MOMENTS_LIVE`, pinned
by `web/tests/switches.test.ts`). It was on /test from 2026-12-20 and is live since 2026-12-29.

## What is built

| Moment | Before | Now, with the switch on |
|---|---|---|
| **Bomb** | 18 star sparks in the thrower's colour, amber room light, the tile swells and fades | 6 sparks stay with the strike. When the tile goes, 12 pieces of the STRUCK tile's material are thrown toward the six neighbouring hexes and then do what that material does. The emptied hex keeps a soft glow in the set's ink for about a second. The room light pulses in that ink instead of amber. The set's quiet sound accent plays under the thud. |
| **Blast** | One grey ash mote per destroyed tile, dust, amber room light | Each destroyed tile throws its own material AWAY from the Blast as its ring falls (two pieces a tile, one for a wide Blast, 18 at most), in place of the grey mote. The six emptied hexes nearest the Blast keep a glow in their own set's ink, so a Blast across both sides shows whose land went. One accent for the whole Blast. The room light stays amber: that is the explosive, not the land. |

| **Bloom** | Each tile lands with its set's own particles (already so on live), then one white flash closes it | The closing flash is in the ink of the land that grew. No new node: it colours the flash the Bloom already had. |

Third row of the same table, the **winning finish**: before, three soft rings and 36 sparks at the
winner's home (nothing on a loss). Now the winner's land takes the board: the home bursts to its six
neighbours and keeps a glow in the set's ink, then ring by ring outward each of the winner's tiles
lifts one piece of its material, 24 at most, quick enough to be up before the result card arrives.
A lost game shows the opponent's land doing it, in the opponent's set. The three soft rings stay.

Three more, built 2026-12-21 (owner: "Yeah so those 5"):

| Moment | Before | Now, with the switch on |
|---|---|---|
| **The seconds before a Surround finish** | The Surround's four beats played for about two seconds and, with picture homes, almost nothing showed it: the board looked still | The board holds its breath. Everything but the surrounded home dims (one veil over the board's hexes, clear over that home); the winner's land pours into it from the tiles around it, two pieces a tile, 12 at most, each as what it is; the home's own light goes out with one glow in the winner's ink. The veil lifts before the finish wave. No beat is longer than it was (`closing.ts`). |
| **The result card on a win** | A won card was a lost card with a warmer title | The card's one glow takes the winner's ink; the land on the final board lights up from the winner's home outward, ring by ring (the board's finish wave carried onto the card); the title throws one burst of the set's material, 10 pieces, wide and low, gone in about a second. A loss or a draw: nothing new. When a win shows the planet in place of the board, the title's burst still plays (`card.ts`). |
| **The Cut** | Every cut-off tile darkened, flattened and dropped the same way, with one grey mote a tile on the big cuts | Each cut-off tile lets go of its own material as it falls, thrown away from the cut: two pieces a tile for a small cut, one for a wide one, 10 at most (6 when it is my own land), living about as long as the mote they REPLACE. The tile's fold, the snap, the chain's pops and the count are untouched (`break.ts` `cutPieces`). |

Also fixed while filming the first of these, and NOT behind the switch (it is a correction, not a
moment): a surrounded home went dark for the Surround's beats and then came back to life for the 0.8 s
of the finish wave, because the board is redrawn when the beats end. It now stays fallen once it has
been shown to fall (`homeFallen` in `web/src/logic/landmark.ts`).

What each material does after the throw (`BREAK_NATURE` in `web/src/moments/break.ts`):

| Set | The break |
|---|---|
| Garden | leaves burst out and flutter down |
| Volcano | embers spit out, rise and die |
| Ocean | a splash: droplets jump out and fall |
| Toxic | bubbles wobble up, swelling |
| Cap | a cloud of spores drifts off |
| Dune | sand is blown low and wide |
| Sakura | petals scatter and tumble down |
| Void | stars fly out and fall back into the hole |

**A new tile set needs nothing here** (owner, 2026-12-21: "i want to be able to easily add new
skins"). The moments read a set through the three tables it already has (its landing feel, its ink,
its sound accent; `docs/game/SKINS.md`). A set with no line in `BREAK_NATURE` breaks by its landing feel
(`natureFromFeel`): what rises on landing rises, what falls falls. The table above is polish.

**Reduce motion:** nothing flies and the room light does not pulse. The emptied hex's glow alone
plays (opacity only). **Effects Low:** the same, glow only.

**Guests see it too.** A set's landing particles are for signed-in accounts; the break is the Bomb
itself, replaces sparks every player already had, and needs no download. This is a choice for the
owner to confirm before it goes live.

## Winning as a scene (owner, 2026-12-22)

"Your land takes over the whole screen first, and the numbers come after." (`WIN_SCENE_LIVE`),
`web/src/win-scene/`. When I win, my land spreads from my home on the board's own grid, over their land,
the cockpit and the header, until the whole screen is my set; then the card rises over it and the land
stays behind the glass. It replaces the finish wave for a win. A loss keeps the finish it had.

- About 1.7 s in all. One tap or key goes straight to the card, and nothing under it hears the tap.
- One canvas, painted with pictures the match already holds: no download. It draws only while the land
  spreads; after that it is one still picture, and it leaves with the card.
- Reduce motion, Speed Off, Effects Low: no scene.
- On `/test/` the land then becomes a small planet (`WIN_GLOBE_LIVE`, [FIRST-GAMES.md](../game/FIRST-GAMES.md)): the
  card comes at the same moment as before, the ball settles about half a second later, and then nothing draws.
- A new tile set needs nothing: it reads the set's ground, its home and its thick sides.

## Rules it keeps

- Download: the whole of this adds 4.8 kB to the game's script (212.3 kB against 207.5 kB zipped,
  about 2%; the first four moments 2.4 kB, the build-up, the card and the Cut 2.3 kB more) and
  0.15 kB of styles. No picture, no sound file, no request. Everything is drawn from shapes the
  landings already had.

- No more nodes than before: the Bomb's pieces plus its remaining sparks equal the old spark count;
  every piece is one SVG path with one Web Animation, removed when it ends, and counted against the
  board's shared 60-particle budget (`web/src/ui/effects.ts`).
- No loop, blur, filter, timer or frame callback in `web/src/moments/`; nothing left at rest. Pure
  plans, fixed output (`web/tests/moments-break.test.ts`, `moments-closing`, `moments-card`,
  `moments-cut`). The one thing that waits is handed in by the page (`later` in `mountMoments`): the
  result card's extras and the Cut's pieces are built after the heavy first frame of the card or the
  cut has been drawn, never inside it.
- Styles live in `web/src/moments/moments.css`, every rule under `:root[data-moments]` (the page's
  root wears that mark only where the switch is on), so nothing of it can reach the live game.
- No pinned duration grows: the pieces fly inside the Bomb's and the Blast's existing holds.
- The room light keeps its strength and length; only the colour can change, and only to a
  bloom-strength ink (`web/tests/ambient-light.test.ts`).
- The older guards still pass untouched: `impact`, `motion`, `live-strike`, `skin-feel`, `flourish`,
  `juice`.

## Seeing it

`web/e2e/moments-film.ts` films the moments in every set and writes contact sheets to
`docs/screens/moments/` (ignored by git): a row is a tile set, a column a time after the move. It
needs a futa05 build (`FUTA_DIST=<dir>` films another build folder).

- `bomb`, `blast`, `bloom`, `finish`, `cut`: the player's move, at the live address (the switch is
  off: today's moments). `finish` runs through the Surround's beats, the wave and the result card
  (`--times=4100,4300,...` for the card); `cut` severs seven of the opponent's tiles.
- `struck`: the opponent's Bomb on the player's tile, so every row breaks its OWN material.
- `--test`: the same at the /test address, where the switch is on. `--zoom`: a close-up of the
  struck hex. `--sets=`, `--times=`, `--sheet`, `--out=`: see the file's header.

## Next

- **Owner decisions (2026-12-22):** everyone sees the moments, guests too; the room light on a Bomb or a
  Blast stays amber. All of it went live on 2026-12-29, with the whole juice pass.
- **Other ways a game ends.** The build-up is for a Surround. A game that ends on points goes
  straight to the wave and the card (which now has its own moment).
- **A loss on the card.** Deliberately nothing new today. If it should carry the opponent's ink, it
  is one line in `cardWin`.
- Going live needs the owner's word and the cost readings in
  `docs/PERFORMANCE-RELIABILITY-2026-11.md` ("the big moments break as what they are" and "the
  build-up, the winning card and the Cut") repeated on the release build.
