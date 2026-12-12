# The score: FUTASAKU's generative music

Owner, 2026-12-12: "Add more variations to the generative music engine we have. Never too busy, but
once in 30s or so the key changes, there is another 2 different sounding instruments inspired by
different analog synthesisors etc. Music engine expansion and implementing it in game as well as
clips. Find best 10 ideas how to do it and plan it all. How in game, etc etc, musical but lowkey,
intruiguing but relaxing, creating signature unique FUTASAKU sound. Slight retro color style vinyl
crack and very slight wobble on the master of the whole music."

**Nobody has heard any of this but a measuring script.** Every rule below is checked with numbers;
whether it sounds good is the owner's ear to say. Demos were sent on 2026-12-12 (three minutes of
the endless score twice, each new instrument alone, the same piece without the record finish, and
a looping clip).

## What there was

- **Clips** (Content Studio): the bed (the game's glass notes an octave down, one every two beats
  at about 90 a minute, in a six-second room) and, behind a switch, one melody on a ladder-filter
  voice with a tape echo. One key, for ever: F sharp minor pentatonic (F# A B C# E).
- **The game**: no music at all. Its Music switch and volume slider exist and its sound engine has
  a music channel, but nothing plays into it.

## The ten ideas

| # | Idea | Why it is worth having | State |
|---|---|---|---|
| 1 | **A journey through keys.** Every section (twelve bars, 32 s) the key moves one fifth: four of its five notes stay, one turns. Home (F# minor) at least every fourth section; two fifths out is the furthest and is rare. Each key is heard dark (minor) or bright (major). | It is what was asked for, and a fifth is the one move that sounds like going somewhere without a lurch. | Built |
| 2 | **Key changes are prepared.** For the last bar before and the first bar after, the pad holds two notes both keys share; the bed and the melody keep to shared notes around the change; then the pad names the new key. | The room rings for six seconds. Unprepared, the old key's one different note would smear against the new one. | Built |
| 3 | **Three families of analog synthesizer, one each.** The melody is already the East-coast voice (sawtooths into a transistor ladder, the Minimoog's shape). New: a **string machine** (Roland Juno / Solina: sawtooth and moving pulse, slow filter, and the two-delay chorus that makes that wide shimmer) for held chords; and a **West-coast pluck** (Buchla Music Easel: a sine folded back on itself through a low-pass gate) that sounds like wood or a drop of water. | The three are as unlike each other as analog synths get, so each is recognised at once and none masks another: low wash, middle line, high drops. | Built |
| 4 | **A conductor, and "never busy" as a rule.** Each section has a scene: melody alone, melody and pluck taking turns, pluck alone, pad chords, or a breath (bed and one chord). No scene follows itself. The melody and the pluck never speak in the same two bars; together under 0.75 notes a second; the pad only holds. | More instruments would otherwise mean more notes. Here they mean more colours, one at a time. | Built, counted by tests |
| 5 | **The record.** On the music only: a wobble once per turn of a 33 1/3 record (about 2 cents), a slower wander and a tiny fast shiver; the top rolled off and the rumble out; dust (4 to 5 small ticks a second, most barely there, a pop now and then) and scratches that come round again on the next turns, as on a real record. | The asked-for retro colour. Tying both the wobble and the scratches to the turn of the record is what makes it sound like a record and not like an effect. The game's own taps stay clean and on time. | Built |
| 6 | **The signature.** Four notes on the pluck: home, up a fourth, back to the third, up to the fifth (FU-TA-SA-KU). It opens the music and returns, in the key of the moment, when the music comes home; about one clip in four with the pluck opens with it. | A sound people can recognise the game by in two seconds. | Built |
| 7 | **One room, and an echo of its own for each voice.** Everything is played into the bed's six-second room; the melody echoes on a dotted eighth, the pluck on a whole beat, further to the sides; the bed breathes (its filter opens and closes once every four bars). | One space makes separate synths one piece of music. | Built |
| 8 | **In the game: written ahead, never computed while you play.** Each 32-second section is worked out on a background thread and handed to the sound engine as one finished recording; sections overlap so tails ring across. Nothing runs when Music is off or the page is hidden. | A phone must never spend frame time on music. This is the same way the game already plays its effects. | Stage 5 |
| 9 | **Music that listens to the match.** It steps back under a cut or a Blast, warms in the final turns, and settles on the home note at the end of a match. | Makes it the game's music and not a radio. The hooks for the first two already exist in the game. | Stage 5 (step back, warm); the ending is proposed |
| 10 | **The board follows the key.** The game's own glass taps (placing, Bloom, counting) are tuned to F# minor. They could move with the music, so the whole table changes key every 32 seconds. | The strongest "signature" idea, and it removes the last way a tap can sound slightly against the music. | **Proposed only: needs the owner's word**, it changes how the game's own sounds are pitched |

On the bench, not planned: both players in an online duel hearing the same music (the match as the
seed); a palette per place (menu, match, Planet); a tint per skin; a tint by time of day.

## How it is built

All of it is plain maths in `src/music/` (pure: no clock, no randomness, no browser), on top of the
melody's composer and voice in `src/studio/`. The same seed gives the same samples in Node, in
Chromium and on the iPhone's engine.

| File | What it is |
|---|---|
| `src/music/keys.ts` | The keys and the journey. |
| `src/music/score.ts` | The conductor: sections, scenes, and every note of every voice (`planClip`, `planStream`, `partsOf`). |
| `src/music/voices.ts` | The pad, the pluck, and the bed's glass note rebuilt from measurement of the game's `glass.mp3` (a pure tone, one overtone 2.76 times above it about 21 dB down, 20 dB quieter after 0.6 s). |
| `src/music/vinyl.ts` | The record: `wobble`, `colour`, `crackle`. |
| `src/music/render.ts` | Everything played together: `clipScore` (a clip, looped without a seam) and `streamSection` (one section of the endless score). |

Numbers to turn, one place each: the balance (`MIX` in `render.ts`; the melody 4 dB, the pluck 6 dB
and the pad 7 dB under the bed), the record (`VINYL` in `vinyl.ts`: `wowCents`, `tick`,
`ticksPerSecond`, `hiss`), the instruments (`PAD`, `PLUCK` in `voices.ts`), how far the music
travels (`FARTHEST` in `keys.ts`), the section length (`SCORE.sectionNotes` in `score.ts`).

Cost, measured on the test machine: one 32-second section takes about 1.9 seconds to work out.

## The plan

1. **The engine** (`src/music/`), with tests. Done.
2. **Demos for the owner's ear.** Sent.
3. **Clips**: a switch in the Content Studio's Options, off until switched on, like Melody.
4. **The game**: the Music switch plays the endless score. Off by default, as it is today.
5. **After the owner has listened**: turn the numbers; decide ideas 9 (the ending) and 10.

{{STATE}}
