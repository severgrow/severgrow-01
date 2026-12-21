# The big moments, in the game's own language

Owner, 2026-12-20: "improve the generic moments into something special and unique to Futasaku".

Bomb, Blast and the winning finish were the same in every tile set: the same star sparks in the two
fixed side colours, the same amber room light, the same sounds. Only a tile LANDING was set-specific
(`web/src/ui/skin-feel.ts`). The rule this work follows:

> **Each thing breaks as what it is.** A set has one material (Garden leaves, Volcano embers, Ocean
> droplets, Toxic bubbles, Cap spores, Dune sand, Sakura petals, Void stars). You see a little of it
> when a tile lands and all of it when a tile is destroyed.

Everything here is behind one test-only switch, `momentsOn()` in `web/src/moments/switch.ts`
(`MOMENTS_LIVE = false`, pinned by `web/tests/test-only-route.test.ts`). Live keeps today's moments
until the owner says otherwise.

## What is built (on /test)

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
its sound accent; `docs/SKINS.md`). A set with no line in `BREAK_NATURE` breaks by its landing feel
(`natureFromFeel`): what rises on landing rises, what falls falls. The table above is polish.

**Reduce motion:** nothing flies and the room light does not pulse. The emptied hex's glow alone
plays (opacity only). **Effects Low:** the same, glow only.

**Guests see it too.** A set's landing particles are for signed-in accounts; the break is the Bomb
itself, replaces sparks every player already had, and needs no download. This is a choice for the
owner to confirm before it goes live.

## Rules it keeps

- Download: the whole of this adds 2.4 kB to the game's script (209.9 kB against 207.5 kB zipped,
  about 1%), no picture, no sound file, no request. Everything is drawn from shapes the landings
  already had.

- No more nodes than before: the Bomb's pieces plus its remaining sparks equal the old spark count;
  every piece is one SVG path with one Web Animation, removed when it ends, and counted against the
  board's shared 60-particle budget (`web/src/ui/effects.ts`).
- No loop, blur, filter, timer or frame callback; nothing left at rest. Pure plan, fixed output
  (`web/tests/moments-break.test.ts`).
- No pinned duration grows: the pieces fly inside the Bomb's and the Blast's existing holds.
- The room light keeps its strength and length; only the colour can change, and only to a
  bloom-strength ink (`web/tests/ambient-light.test.ts`).
- The older guards still pass untouched: `impact`, `motion`, `live-strike`, `skin-feel`, `flourish`,
  `juice`.

## Seeing it

`web/e2e/moments-film.ts` films the moments in every set and writes contact sheets to
`docs/screens/moments/` (ignored by git): a row is a tile set, a column a time after the move. It
needs a futa05 build (`FUTA_DIST=<dir>` films another build folder).

- `bomb`, `blast`, `bloom`, `finish`: the player's move, at the live address (the switch is off:
  today's moments).
- `struck`: the opponent's Bomb on the player's tile, so every row breaks its OWN material.
- `--test`: the same at the /test address, where the switch is on. `--zoom`: a close-up of the
  struck hex. `--sets=`, `--times=`, `--sheet`, `--out=`: see the file's header.

## Next

- **The seconds before the finish.** After the last tile lands the board is nearly still for about
  two seconds (the Surround's closing beats are small at phone size) before the wave and the result
  card. Worth its own look.
- **The result card.** A proper winning moment on the card itself is still open.
- Going live needs the owner's word, a decision on guests, and the cost readings in
  `docs/PERFORMANCE-RELIABILITY-2026-11.md` ("the big moments break as what they are").
