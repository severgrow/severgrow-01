# The score: FUTASAKU's generative music

Owner, 2026-12-12: "Add more variations to the generative music engine we have. Never too busy, but
once in 30s or so the key changes, there is another 2 different sounding instruments inspired by
different analog synthesisors etc. Music engine expansion and implementing it in game as well as
clips. Find best 10 ideas how to do it and plan it all. How in game, etc etc, musical but lowkey,
intruiguing but relaxing, creating signature unique FUTASAKU sound. Slight retro color style vinyl
crack and very slight wobble on the master of the whole music."

Owner, later the same day, after the first demos: "Include very occasional arp very tasteful all
rhythmical in jazzy way almost. I like that. Make sure it never/rarely repeats, keeps it fresh, /
have slightly different mode for music in game, leaving space for fx sounds and going very well
with it. The music shouldn't be too loud too, background. Look at the sound fx and see what to
improve too. 10 things". That is ideas 11 to 13 and the last section of this page.

**Nobody has heard the newest parts but a measuring script.** Every rule below is checked with
numbers; whether it sounds good is the owner's ear to say. Demos sent on 2026-12-12: first round
(three minutes of the endless score twice, each new instrument alone, the same piece without the
record finish, a looping clip; the owner: "I like that"); second round (the arp in the full score,
the in-game mode twice, and a recording of the real game on /test with Music on and its own sounds
playing).

## What there was

- **Clips** (Content Studio): the bed (the game's glass notes an octave down, one every two beats
  at about 90 a minute, in a six-second room) and, behind a switch, one melody on a ladder-filter
  voice with a tape echo. One key, for ever: F sharp minor pentatonic (F# A B C# E).
- **The game**: no music at all. Its sound engine had a music channel and the hooks for "final
  turns" and "a cut is happening", but nothing played into it; the Music switch was hidden.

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
| 8 | **In the game: written ahead, never computed while you play.** Each 32-second section is worked out on a background thread and handed to the sound engine as one finished recording; sections overlap so tails ring across. Nothing runs when Music is off or the page is hidden. | A phone must never spend frame time on music. This is the same way the game already plays its effects. | Built, on /test only |
| 9 | **Music that listens to the match.** It steps back under a cut or a Blast, warms in the final turns, and settles on the home note at the end of a match. | Makes it the game's music and not a radio. The hooks for the first two already exist in the game. | Step back and warm: built. The ending: proposed |
| 10 | **The board follows the key.** The game's own glass taps (placing, Bloom, counting) are tuned to F# minor. They could move with the music, so the whole table changes key every 32 seconds. | The strongest "signature" idea, and it removes the last way a tap can sound slightly against the music. | **Proposed only: needs the owner's word**, it changes how the game's own sounds are pitched |

| 11 | **The arp.** About one section in six (never two running, never the first, never a breath) the pluck's voice plays a figure of two bars, now and then four: the key's notes stacked in fourths and thirds, walked up and down, on a syncopated rhythm with the off-beats late (swing, 0.24 of an eighth) and louder than the beats, a ghost note here and there, ending on a note of the key's chord and left to ring. It takes the place of the melody and the pluck for those bars; it is never added on top. Quieter than the pluck, with a short echo of its own. | The asked-for "very occasional, tasteful, rhythmical, almost jazzy" colour: it arrives about every three minutes, lasts five seconds, and is gone. | Built, counted by tests |
| 12 | **It does not come back.** Every line is written from the piece's seed and the section's number: over 1,600 sections (40 pieces of 20 sections, in each mode) no bed line, melody, arp or whole section is the same as another. The pad lays its chords out four ways and colours them differently; the signature returns only about every other time the music is home. Every visit to the game is another piece. | "Make sure it never/rarely repeats, keeps it fresh." | Built, counted by tests |
| 13 | **An in-game mode** (see "In the game"): only the five notes the game's own sounds play, sparser, the tune further back, quieter, and it makes room for every sound. | "Leaving space for fx sounds and going very well with it ... background." | Built, on /test only |

On the bench, not planned: both players in an online duel hearing the same music (the match as the
seed); a palette per place (menu, match, Planet); a tint per skin; a tint by time of day.

## How it is built

All of it is plain maths in `src/music/` (pure: no clock, no randomness, no browser). The melody's
composer and voice, the room and the bed's notes were the Content Studio's; they moved here
(`melody.ts`, `synth.ts`, `room.ts`, `bed.ts`) because the game's music is built from them and the
game never imports the studio's files. The same seed gives the same samples in Node, in Chromium
and on the iPhone's engine.

| File | What it is |
|---|---|
| `src/music/keys.ts` | The keys and the journey. |
| `src/music/score.ts` | The conductor: sections, scenes, and every note of every voice (`planClip`, `planStream`, `partsOf`). |
| `src/music/voices.ts` | The pad, the pluck, and the bed's glass note rebuilt from measurement of the game's `glass.mp3` (a pure tone, one overtone 2.76 times above it about 21 dB down, 20 dB quieter after 0.6 s). |
| `src/music/vinyl.ts` | The record: `wobble`, `colour`, `crackle`. |
| `src/music/render.ts` | Everything played together: `clipScore` (a clip, looped without a seam) and `streamSection` (one section of the endless score). |

Numbers to turn, one place each: the balance (`MIX` in `render.ts`; the melody 4 dB, the pluck 6 dB
and the pad 7 dB under the bed, the arp 7.5 dB under it while it plays), the arp (`SCORE.arpChance`,
`arpSwing` and `ARP_CELLS`, its twelve one-bar rhythms, in `score.ts`), the in-game mix (`GAME` in
`render.ts`), the record (`VINYL` in `vinyl.ts`: `wowCents`, `tick`,
`ticksPerSecond`, `hiss`), the instruments (`PAD`, `PLUCK` in `voices.ts`), how far the music
travels (`FARTHEST` in `keys.ts`), the section length (`SCORE.sectionNotes` in `score.ts`).

Cost, measured on the test machine: one 32-second section takes about 2 seconds to work out at
the clips' 48 kHz and 0.9 to 1.6 seconds at the game's 32 kHz (the room 0.3 s, the wobble 0.2 s, the
voices the rest).

## In clips (Content Studio)

Options has a **Full music** switch after "Melody": off until switched on, remembered, carried in a
recipe link (`score=1`) and on the command line (`--score`). On, it replaces the bed and the melody
(there is one music, never two). A clip of about 19 seconds or more changes key once, at the bar
line nearest its middle, and a looping clip leads back to its first key. The music sits at
`SCORE_LUFS` (-26.5) under the clip's -14. It is worked out in a worker
(`web/src/studio/score.worker.ts`); the samples are the same in Chromium and on the iPhone engine.

## In the game

**Live since 2026-12-13** (owner: "Yes put music live"; `MUSIC_LIVE` in `web/src/switches.ts`).
From 2026-12-12 until then it was on /test only, like the trials, so a promote could not bring it to
futasaku.com before the owner had heard it. Settings has a **Music** row under Sound, remembered in
its own key.

**On quietly by default** (owner, 2026-12-13: "On quietly by default yeah"; for the few hours before
that it was down until the player raised it). A player who has never chosen hears it at level 45
(`MUSIC_FIRST_LEVEL` in `web/src/music/mount.ts`; the fader's curve is squared, so that is about
5 dB under the 60 it played at as a switch). The rules, all in `mount.ts` and its tests:

- It starts with the player's first touch, like every sound; nothing is built before it.
- A player who keeps the game's own sounds off is not given music. If they switch the sounds on
  (the menu's key, or the Sound fader), the music they never chose comes with them.
- A default is not a choice: nothing is saved for it. Taking the music down (the fader, or the
  menu's key) is a choice, is saved, and is kept on every later visit.

**It steps aside for the player's own music, where the phone can say so** (owner, 2026-12-13: "If
possible detect if device is playing music from different apps and then auto turn off the music--
smart"). What is possible, plainly:

- **On the website (a browser tab or the Home Screen app): not possible.** No browser tells a page
  what other apps are playing; that is deliberate (privacy), on iPhone and Android alike. What the
  page does instead is play *with* the player's music rather than over it: on iPhone the game's
  audio is an "ambient" session (`web/src/ui/sound.ts`), which mixes with other apps and follows the
  silent switch; on Android a page's Web Audio does not take the phone's audio focus. So a player
  with their own music on hears the game's quiet music under it until they take it down once (the
  menu's key or the Music fader), which is then kept. Neither phone behaviour has been checked on a
  real phone from here.
- **In the iPhone and Android apps (docs/publish/APPS.md; not built yet): possible, and the game's side is
  done.** Each phone answers the question directly. The page asks through
  `otherAudioPlaying()` (`web/src/platform/platform.ts`; null means "cannot know") when there is a
  reason to (`web/src/music/other-audio.ts`): at the start, when the player comes back to the game,
  and when the shell fires `futasaku:audio`. Never on a timer; on the website nothing is asked and
  no listener is added.
- The rules (`mount.ts`, pinned in `web/tests/music-mount.test.ts`): while the phone plays, the
  game's music waits. Nothing is switched or saved, the fader stays where the player left it, and
  the game's own sound effects carry on. When theirs has stopped, the music comes back by itself.
  The player's own hand on the Music fader outranks the phone: raised while it waits, both play,
  until theirs has stopped once. Music the player took down stays down whatever the phone says.

- **The in-game mode** (`style: 'game'`), so the music and the game's sounds are one thing:
  - *It starts on the five notes the game's sounds play* (F# A B C# E: the tiles, the glass taps,
    the turn, win, lose, Bloom and match-found sounds were all measured on those notes), and inside
    a chapter it moves between the five homes those notes have: F# minor, A major, B suspended,
    C# dusk, E open. The home still changes every 32 seconds and the change is still prepared.
  - *CHAPTERS: every two minutes the key moves* (owner, 2026-12-13: "it's still repetitive ...
    maybe every 2 mins it changes key? And we have few keys that work for Futasaku?"). Five notes
    for a whole sitting was the sameness. A chapter is four sections (2 min 8 s). Every chapter
    moves the whole key one fifth, between three key areas: home (F# A B C# E), one fifth down
    (B D E F# A) and two fifths down (E G A B D). They are the keys that work for FUTASAKU by a
    rule, not by taste: in none of them does a note of the music lie a semitone below a note the
    taps play (`tapRubs`), so a tap is always a soft colour over the music and never a clash. All
    three, with the taps, are the seven notes of one scale (D major). One step the other way puts
    a G sharp under the taps' A, so the music never goes there. One fifth at a time means four of
    the five notes stay and one turns: heard as a lift or a settling, never a jump. The route is
    random per sitting: home first, never staying, home again at least every fourth chapter
    (`areas` in `src/music/keys.ts`). A chapter opens by naming its key (F# minor at home;
    B minor or D major; E minor or G major).
  - *MOODS: every chapter leans another way* ("changing moods a bit more than now"). Five moods,
    never the same twice running nor the one before last (`MOODS`, `moods` in
    `src/music/score.ts`):

    | Mood | What it is | Written | Played |
    | --- | --- | --- | --- |
    | drift | the music as it was; always the first chapter | as before | as before |
    | mist | held chords and air | more pad and breath sections, fewer arps, the bed rests more, the melody sings one phrase in three | pad forward, more room, top at 4.2 kHz |
    | rain | the pluck and the arp | more pluck sections, arps twice as often, the bed rests less | pluck forward, less room, top at 6 kHz |
    | song | the melody leads | more melody and duet sections | melody forward, top at 5.6 kHz |
    | night | the least of everything | mostly breath and held chords, the bed rests three times as often | everything back, top at 3.6 kHz |

    A mood changes numbers, not the work: a section costs the same to write in every mood
    (measured below), and the limits hold in all of them (under 0.6 of a note a second in any
    mood, under half over all; no voice more than a tenth louder than written; never brighter
    than 6 kHz; no mood more than 2 LU from another on the same notes).
  - *What did not change:* clips and the full score are note-for-note the same (108 of 108
    compared), and so are the game's first three sections; the fourth now leads into the new key.
  - *Sparser:* the melody rests for a third of its section, the pluck plays fewer groups, and more
    sections are held chords or a breath. Under half a note a second, all speaking voices together.
  - *Further back:* the melody, the pluck and the arp are 2 to 2.5 dB lower against the bed, the
    band the taps sound in is dipped 3 dB around 900 Hz, and the top is rolled off at 5.2 kHz.
  - *It makes room:* every game sound makes the music dip about 2 dB as the sound begins and come
    back within a second (`nudge`); under a win, a loss, a draw, a Bloom of five and a Blast it
    steps back to half for as long as they sound, as it already did under a cut.
- `web/src/music/music.worker.ts` writes one section (`streamSection`, in-game mode) at 32 kHz: the record's
  finish leaves nothing above 7.2 kHz, and measured band by band it is the same sound as at 48 kHz
  for a little over half the work and two thirds of the memory.
- `web/src/music/player.ts` hands each section to the audio clock, which starts it exactly 32
  seconds after the one before; a section's tail (9 s) rings under the next. **It has no timers:**
  a section's own ending asks for the one after next. So with the page hidden (the sound engine is
  put to sleep) nothing runs, and with Music off there is no worker and no audio node. Never more
  than two sections are held (about 21 MB of sound), never more than one is being written.
- Every visit is another piece (a random seed); switching off and on carries on with the same piece.
- It plays everywhere on the page once on (menu, a match, the Planet), also with the game's own
  sounds switched off; it starts with the player's first touch, like every sound.
- **It listens to the match:** in the final turns its filter closes to 1.5 kHz (warm and far), and
  under a cut it steps back to half for as long as the cut lasts (`MUSIC` in `player.ts`; the hooks
  are the sound engine's `setCalm` and `duck`, which were already called by the game).
- **Background level.** Measured at the game's own output on 2026-12-12 (recorded through its
  limiter, default volumes): the music about -37 dB with peaks at -25 in the stretch measured,
  against a placed tile's peak of -19, a drawn card's -13 and a key press's -8. (The first trial
  sat at -32 dB with peaks at -17, above a tile.)
- Numbers to turn: `MUSIC.trim` (its level; 0.85 now, was 1.25), `nudgeTo` (the dip under a sound),
  `calmHz`, `duckTo`, `fadeIn`; and `STEP_BACK` in `web/src/ui/sound.ts` (which sounds the music
  steps back under, and for how long).

- **Cost of a section** (Node on the build machine, 32 kHz, 84 sections of three sittings,
  2026-12-13): median 1,047 ms in drift, 923 mist, 929 rain, 1,190 song, 915 night; the slowest
  1,352 ms against 1,349 in drift. Written in the worker, one per 32 seconds, as before.

It is live (2026-12-13): `MUSIC_LIVE` is true, and the tests that pinned "/test only" were rewritten
with the owner's word. Not done yet for the game: the ending on the home note (idea 9), a Music
volume slider. Idea 10 (the taps following the key) is no longer needed for the game: the in-game
mode goes the other way and keeps the music in keys the taps' notes belong to.

## The band (live since 2027-01-01)

Owner, 2026-12-22: "If you feel like adding some other instruments, live sounding percussions - go for it." Owner,
2026-12-31, having lived with it: "remove percussion from the music, find ways to make music less repetitive and more
alligned with the game and games fx sounds etc, 2027 level big studio sound." The hand drum, shaker, block, bamboo and
bowl are gone. `BAND_LIVE` in `web/src/switches.ts` is its switch; without
it the score is what it was, sample for sample.

**Less repetitive.** What tired the ear was one glass note every 2.7 s, in every section, for as long as the music played.

| What changes | How | Where |
| --- | --- | --- |
| Who plays | Six casts of three: who walks underneath (glass, a felt piano, a bowed string), who sings (lead, flute, string, felt), who holds the chords (strings, electric piano). Another cast every chapter, never one of the last two. | `CASTS`, `src/music/band.ts` |
| The walk underneath | It walks, plays only the bars, plays in pairs, or stays away and leaves the chords alone. Never three running alike. | `forms`, `bedPlays` |
| Tempo and length | Each mood has its own: 74 to 94 beats a minute, sections of 28 to 37 s (they were all 90 and 32 s). | `MoodSpec`, `src/music/score.ts` |
| A tune to remember | Each sitting makes one theme of four or five notes. It returns plain, higher, upside down, backwards, slower or shortened, always inside the key of the moment. | `src/music/theme.ts` |
| The record | Dust only. The pops and the scratch that came round every 1.8 s were a beat too. | `src/music/vinyl.ts` |

**No holes** (owner, 2027-01-01: "Music sometimes stops for long time"). It did: where the walk stayed away or played only the
bars, up to twelve seconds held next to nothing. Wherever no chord is held for a bar or more, the strings now hold two notes of
the key, far back, each breath begun 0.7 s before the last one has gone (`AIR`, `src/music/band.ts`). Measured since: no
near-silence of 1.5 s or longer in any section rendered (`tests/music/band.test.ts` keeps it), at the same cost to play.

**It belongs to the game.**

| What | How | Where |
| --- | --- | --- |
| It knows where you are | The menu sings, a match leaves room, Blitz moves, the Planet is wide and slow. Arriving somewhere starts a new chapter on the next beat: the new one is there in 0.9 s while the old one leaves over 2.2 s (2.6 s both until 2027-01-01), at most every 20 s. The old music plays on until the new section is written, however slow the phone. | `src/music/place.ts`, `to()` in `web/src/music/player.ts` |
| Your taps are notes of it | The music visits three neighbouring keys; the game's taps move one semitone where they must, so a card landing is a note of the chord ringing. | `followSemis`, `follow` in `web/src/ui/recorded.ts` |
| It answers | After a Bloom, a Bomb, a Blast, a Huge Cut or a new lead: three or four rising notes on the beat. When your tiles are cut, or the moment is the opponent's: falling. At most one in 14 s. | `answerOf`, `ANSWERS` in `web/src/ui/sound.ts` |
| It ducks its head | A Bomb, a Blast or a Huge Cut closes the music to its lowest notes for a moment, then it opens again. | `swallow()` |

The players are handed notes the score had already written, so the rules above still hold (never busy, prepared keys, one
speaker at a time). There is still no timer: every one of these is the audio clock's, and never more than two sections are
held. Levels (four sittings of sixteen sections, LUFS): glass walk -26.3, felt -27.6, bowed -27.6; voices -32.4 to -33.8;
chords -32.9; the low -33.2; an answer -31.5; whole sections -26.4 to -28.4 by mood.

## The plan

1. **The engine** (`src/music/`), with tests. Done.
2. **Demos for the owner's ear.** Sent.
3. **Clips**: a switch in the Content Studio's Options, off until switched on, like Melody. Done.
4. **The game**: a Music fader plays the endless score, off by default. Done; live since 2026-12-13.
   (A fader since 2026-12-13: its level is the music's volume, and all the way down is off.)
5. **The arp, freshness, the in-game mode, quieter** (the owner's second message). Done.
6. **After the owner has listened**: turn the numbers; decide idea 9's ending; decide which of the
   sound improvements below to make; decide when the game's music goes live.

## The game's sound effects: ten improvements (audit, 2026-12-12)

Every one of the 55 recordings was measured (peak, loudness the way the ear weighs it, pitch of its
strongest tones, how much is lost on a phone speaker) and every cue was followed from the game to
the output. Two things were plain defects or part of the music work and were done at once; the owner
then said "Fix all 10. Find the best solutions" (2026-12-12), and **all ten are done**: see
"The ten, fixed" below the table.

| # | What | Evidence | State |
|---|---|---|---|
| 1 | **Two skin accents were out of the game's key.** Sakura's pluck played a C and Void's chime G-D-G; nothing else in the game plays those notes. They were written before the game's sounds were tuned down three semitones and were left behind. Now A, and E-B-E. | `web/src/ui/skin-accent.ts`; the game's key is F# A B C# E. | **Done** (test: `skin-feel.test.ts`) |
| 2 | **Sounds and music share the air.** The music dips under every sound and steps back under the big moments (above), and plays only the sounds' own five notes. | Win, lose, draw, turn, Bloom, lead, notify, match found, the tiles and the glass all measured on those five notes. | **Done** (/test only, with the music) |
| 3 | **"Not allowed" is the quietest touch sound**, 7 dB under a key press, and its body is a low E (164 Hz): a phone speaker loses another 7 dB of it. On a phone a refused move is close to silent. Raise it about 4 dB and give it a higher overtone. | Loudest 60 ms: -35.6 against a key's -28.5. | **Done**: as loud as a key (it was 7 dB under), its upper wood notes lifted and tuned so a phone plays it (phone loss 6.7 → 3.3 dB), and the second knock falls a third, the shape of "uh-uh". |
| 4 | **The biggest moments are the weakest on a phone.** Bomb, Blast, the big and huge cuts and "my tiles are cut" carry their weight at 40 to 95 Hz, which a phone speaker does not play: they lose 6 to 8 dB there, so a Blast comes out no louder than a drawn card. Add body between 300 and 800 Hz when they are next rendered. | Phone loss 6.2 to 7.9 dB against 0.2 to 0.4 for a draw. | **Done**: each hit keeps its low end and gains its own overtones between 400 and 1,050 Hz as played (`thump(speak=)`), plus more of its wooden body. Phone loss as played: Bomb 6.2 → 3.9, Blast 6.2 → 3.0, big cut 6.8 → 4.0, huge cut 6.3 → 3.8, cut on me 7.9 → 3.8. |
| 5 | **A draw is the loudest sound in the game**, louder than a grand win and 1.5 to 3 dB louder than a win; a loss is 5.5 dB quieter than a win. Bring the draw down about 3 dB. | Loudest 400 ms: draw -22.3, grand win -23.2, win -25.3, loss -30.4. | **Done, at the root**: the draw's file is named `draw-game`, and the foundry kept every file whose name starts with "draw" at full level, taking it for a recording of a card. It is generated, so it now comes down 5 dB with every other generated sound: 3 dB under a win, 1 dB over a loss. |
| 6 | **The first beat of a Seeds payout has the hottest peak in the game**: -4.3 dB, 13 dB above a placed tile and 2.5 above the next loudest. Lower it or soften its front. | `coins.mp3` peaks at -2.4 dB in the file. | **Done**: the front of the take is rounded by a look-ahead limiter (`tame_peaks`); the file's peak is -10 dB (was -1.5), under every key press, and its loudness is where it was. |
| 7 | **Bomb, Blast and the huge cut ring a semitone off the key** (strong tones at D and G, against the key's C# and F#); the small cut is 30 cents flat; the big cut and "my tiles are cut" are 33 to 40 cents sharp at the bottom. With music in the same key these are the only sounds that rub. It may be wanted for a bomb; the cuts read as mistuned. | Tones at 588 Hz (-4 dB) and 792 Hz (-7 dB); cut at C#5 -30 cents. | **Done**: the plate's seven tones moved to the nearest notes of the key (A E C D E G A), each a close pair so it still shimmers like metal; the small cut's body is E; every low thump lands on a note (C under the Bomb, G under the Blast, A and E under the cuts) and reaches it in 16 ms, not 45. Measured: every ringing tone within 4 cents of a note of the key. |
| 8 | **Two warnings are quiet**: the Blitz clock's last five ticks (-33.3) and "your turn" (-30.4, and it loses 3.5 dB more on a phone). Raise each 2 to 3 dB. | Against a key press at -28.5. | **Done**: the clock's tick 0.6 → 0.8 (+2.5 dB); the turn ring +2.5 dB in the file, with a little more of its octave for phones. |
| 9 | **The takes that are meant to vary hardly do.** The three wood takes (and the two capture takes, and the three keys) are 96 to 99 percent the same waveform, and "your turn" is one take played up to fifty times a match. A small change of level and brightness from play to play (never of pitch) would keep them alive. | Correlation 0.96 to 0.99 between takes. | **Done, two ways**. The foundry's takes now differ like strikes on different spots of the same bar (2 to 3.5 dB in one octave band; they were 0.1 dB apart), and "your turn" is three strikes of the same bowl. And the engine plays the frequent sounds like a hand (`VARY` in `web/src/ui/recorded.ts`): each play up to 1 dB under its level and a touch brighter or softer, by play count, never pitch, never random. |
| 10 | **Three finished sounds never play**: closing a sheet, "done" (saved, copied, signed in) and the online-error sound have no caller anywhere in the game. Use them (closing a sheet is the obvious one) or drop the two files. | No call to `close()`, `done()` or `onlineError()` in `web/src`. | **Done**: a Close key plays the close sound in place of the key click, and so do the backdrop, Escape and the phone's Back; "copied" plays the done sound (invite link or code); a live action the server refuses plays the "no". |

Smaller: the ritual's "rise" started 52 ms late (**done**: the swell begins where it is first
heard); every recording is mono and plays in the middle, so a landing could lean a little toward
its side of the board, with the stereo music around it (**not done**: it needs a pan control on
every sound played, and nobody has asked for stereo effects).

### The ten, fixed (owner, 2026-12-12: "Fix all 10. Find the best solutions")

Where the work is, for the next person:

- **The foundry** (`scripts/sound-foundry/foundry.py`) made 15 files again and two new ones
  (`turn-b`, `turn-c`); the other 40 came out bit for bit the same. New tools in it: `PLAYED_TUNE`
  and `phone_loss_played` (below), `tame_peaks` (a look-ahead limiter for a recording with a spike),
  `thump(speak=, drop=)` (a low hit's own overtones for small speakers; how fast it falls to its
  note), a tuned `plate`, `knock(tuned=, top=)`, `wood(spot=)` (where the mallet lands), `is_real`
  (which files are the owner's recordings, by exact family and never by a shared prefix).
- **The phone is measured as the game plays.** The game slows every file three semitones, so a
  phone loses what is under 499 Hz *in the file*, not 420. The old measure passed the Bomb at 5.5 dB;
  as played it lost 6.2. The manifest now carries `phone_loss_played_db` for every sound and the
  tests hold all 57 files to 6 dB and the big hits to 4.5. The lowest tile notes sit at 5.9 (they
  were not part of this work and are unchanged).
- **The manifest** (`web/src/ui/fx-manifest.json`) also records, for the tuned hits, the notes they
  ring on (`ring_hz`) and land on (`low_hz`), and for every near-twin how far it is from the first
  take (`twin_diff_db`). `web/tests/sound-table.test.ts` ("the ten sound fixes") reads them.
- **The hand** (`VARY`, `varyOf`, `vary: true` on nine palette rows in `web/src/ui/recorded.ts`):
  seven levels (0 to -1 dB) and five brightness steps (a shared high shelf, 1.5 dB up or down above
  2.6 kHz) by the voice's own play count. Two filters for the whole engine, none per sound. `reset()`
  restarts it, so a replay sounds exactly like the first play. Theirs keeps its one dull filter.
- **The wiring**: `web/src/logic/close-key.ts` (what a Close key is), `web/src/app/menu-keys.ts`
  and `match-keys.ts` (close), `web/src/online/lobby-ui.ts` (copied), `web/src/online/live/mount.ts`
  (a refused live action). `web/src/ui/sound-moments.ts` lists them as wired.
- **Budget**: 57 files, 431 kB (the limit is 64 files and 440 kB).

These files are the live game's palette too: the change reaches live at the next promote.
Not checked: by ear (the owner has before/after files); on a real phone.
