# Sound audit — Phase 1 (2026-12-01)

Phase 1 of the full sound design brief: an audit, no code changes. Nothing here is built yet.
Owner's answers for this job (2026-12-01): key A minor pentatonic; the opponent's sounds are the same
sound, duller and 3 dB softer; sound stays OFF by default while he tests; haptics Android only, light,
only with sound on; **no synth stabs, his or generated**; no velcro or other long, annoying takes.

**How this was measured.** The 174 takes were decoded and measured by a script (length, loudness,
peak, strongest pitch, brightness, number of separate bursts). **Nobody listened to them in this
pass**: the notes below are read from those numbers, and "KEEP" means "short, single, clean by the
numbers", to be confirmed by ear in the sound lab (Phase 3). Counts per match come from 60 bot-vs-bot
games (the simple bot, which finishes in about 19 turns; the doc's own figure for stronger bots is
44-58 turns, so real matches run about 2.5 times these counts).

## a + c) Every moment, and what it should do

Layers: **Touch** (fingers; under 80 ms; quietest; one sound per kind of control), **Growth** (the
board; 80-250 ms; in key), **Moment** (rare; up to 1.5 s; loudest). "Today" is what the switched-off
engine has wired. REUSE = a take as it is; RESHAPE = a take trimmed/retuned; GENERATE = made by the
foundry as a struck wood, glass or metal tone (not a synth stab); SILENT = decided silence.

### In a match

| Moment | Where | Lands with | Layer | Per match | Today | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| Pick a card | `main.ts` `onCardTap` (`sound.cardSelect`) | the card lifts | Touch | 40-100 | `ui_key_01` | REUSE `ui_key_01`, on finger-down |
| Pick a hex | `main.ts` board tap (`sound.hexSelect`) | hex highlight | Touch | 20-50 | `rock_click_03` | REUSE `rock_click_03` |
| Any in-game key (sort, hint, undo, skip, menu) | `main.ts` `bind` (`sound.press`/`click`) | key press | Touch | 5-20 | `ui_press_04` | REUSE `ui_press_04`, the one key sound everywhere |
| Undo | `main.ts` (`sound.undo`) | move taken back | Touch | 0-3 | `ui_flick_02` | REUSE `ui_flick_02` |
| Not allowed | `main.ts` (`sound.illegal`, 3 places) | the deny shake | Touch | 0-5 | `metal_dull_03` | RESHAPE `metal_dull_03` softer and shorter; the only "no" sound |
| Draw from the deck | `playStep` `draw` | card flies to hand | Growth | 19-50 | `card_flick_01` | RESHAPE `card_flick_01` (trim, soften top) |
| Draw from the Throw pile | `playStep` `draw` | flatter flight | Growth | 1-4 | `card_fan_cards_01` | same sound as the deck draw, a third lower: one family |
| Opponent draws | `playStep` `draw` (`sound.rustle`) | card back to their seat | - | 19-50 | synth rustle | SILENT: it happens every turn and tells the player nothing |
| Throw (ends the turn) | `playStep` `discard` (`sound.throw`) | card lands on the pile, pile thud | Growth | 19-50 | `wood_drop_04` | RESHAPE `wood_drop_04` (trim to the hit) |
| Opponent throws | `playStep` `discard` | their card lands | Growth | 19-50 | same | same sound, duller, -3 dB |
| A tile lands (Grow) | `playStep` `grow` (`sound.place`) | tile pop + ring | Growth | 15-40 | `tile_land_01` | GENERATE a wood-bar tap in key, pitched by card value 1-9 (nine rising notes), with the first 15 ms of `tile_land_01` as its attack |
| A top-rank tile lands | `playStep` `grow` (`sound.placeTop`) | heavy ring, stone glint | Growth | 1-4 | same | the ninth note, with a short glass overtone |
| Opponent's tile lands | same | same | Growth | 15-40 | `tile_land_opp_low_03` | same notes, duller, -3 dB |
| Overgrow (take their tile) | `playStep` `grow` (`sound.sparks`) | sparks, the shove | Growth | 14-35 | synth sparks | the tile's own note plus a short dry knock (first 20 ms of `wood_drop_heavy_03`); no velcro |
| Gold hex taken | `playStep` `grow` (`sound.chime`) | gold glint | Growth | 2-5 | synth chime | a small glass tap an octave above the tile's note |
| Strengthen | `playStep` `strengthen` | number ticks up, pulse home | Growth | 2-6 | `wood_stack_02` | REUSE `wood_stack_02`, pitched to the new value |
| Bloom, each tile | `playStep` `grow` (`sound.bloomTile`) | crescendo pops | Growth | 27-70 tiles in 9-22 Blooms | `wood_stack_10` stepping up | GENERATE the Grow note stepping up the scale per tile |
| Bloom complete | `playStep` `grow` (`sound.bloom`) | the bow, stones glint | Moment | 9-22 | `wood_block_drop_01` | GENERATE a two-note glass ring resolving the run (0.4 s). One of the three "must feel great" moments |
| Cut, small (1-2 tiles) | `playCut` `snap` | link flash | Growth | 3-9 | `wood_drop_heavy_03` | a single dry wood snap (first 25 ms of `wood_drop_heavy_03`) |
| Cut, Severe / Big / Huge | `playCut` `snap` | hit-stop, shake, the count | Moment | 1-3 | same take for all | the snap plus a falling metal-tine tone; lower and longer by tier (0.3 / 0.5 / 0.8 s) |
| Cut: each ring falling | `playCut` pops (`sound.cascadePop`) | the running count ticks | Growth | 2-6 per big cut | synth pop | a soft glass tap stepping DOWN the scale per tick (it is a loss for them) |
| I am cut | `playCut` (`sound.cutMe`) | calmer variant | Moment | 1-4 | `metal_dull_03` | one low, dull wood knock; no drama |
| Bomb | `playStep` `fruit` | card strike, dust, pressure | Moment | 1-3 | `wood_drop_heavy_04` | GENERATE a dense low wood thump with a short metal ring (0.5 s) |
| Blast | `playStep` `megaBomb` | heavy impact, edge light | Moment | 1-3 | `wood_drop_heavy_03` pitched down | GENERATE the Bomb an octave lower with a plate ring (1.0 s). Must feel great |
| Strangle closing | `playStep` `strangle` (`sound.snap`, `sigh`, `grind`) | six tiles close | Moment | 0-1 | synth | six rising taps, then the win or loss motif |
| Your turn | `main.ts` (`sound.turnFor`) | YOUR TURN on the display | Moment | 19-50 | `glass_ring_01` warm | RESHAPE `glass_ring_01`: retuned to the key, 0.35 s, very soft. Heard most of all Moments, so the quietest of them |
| Opponent's turn starts | same | display | - | 19-50 | silent | SILENT (kept) |
| Final turns | `main.ts` (`sound.finalTurns`) | endgame shade | Moment | 1 | `glass_tap_soft_01` | two soft glass taps, a fifth apart |
| Blitz clock, last seconds | `online/live/mount.ts` (`sound.timerTick`) | countdown | Growth | 0-10 per turn | `glass_tap_soft_02` | REUSE `glass_tap_soft_02`, last 5 s only, the final second a note higher |
| Win / draw / loss | `main.ts` (`sound.win`/`lose`) | result plate | Moment | 1 | coins / `metal_dull_01` | GENERATE the motif "fu-ta-sa-ku" on glass bars: resolved (win), hanging (draw), softly falling (loss). No coins. Must feel great |
| Result scores counting | result plate | the race | - | 1 | silent | SILENT (the motif owns that second) |
| Seeds awarded | `ui/seed-reveal.ts` (`sound.seedTick`) | count, seed flies to wallet | Growth | 0-1 | `glass_tap_03` stepping up | REUSE `glass_tap_03` stepping up the scale, at most 8 ticks; the last one rings |
| Match start (deal) | `main.ts` (`sound.shuffle`) | starter ritual | Growth | 1 | synth shuffle | three quick card taps (`card_fan_01` as transient); the 1.2 s shuffle take is dropped |

### Outside a match

| Moment | Where | Layer | Per session | Decision |
| --- | --- | --- | --- | --- |
| Any menu key, PLAY, Back, tabs, sheets' buttons | `main.ts` `bind`, `player/menu-key.ts` | Touch | 20-100 | REUSE `ui_press_04` for every key. PLAY and other primary keys: the same take, 2 dB up, nothing else |
| A switch | Settings (`sound.toggle`) | Touch | 0-10 | REUSE `ui_flick_01` on, `ui_flick_02` off |
| A sheet or panel closes | sheets, panes | Touch | 5-30 | REUSE `ui_tape_close_04` trimmed under 0.15 s (the owner's favourite) |
| Sheet opens, screen changes | navigation | - | many | SILENT: the key that opened it already sounded |
| Lesson tip appears on the display | `lessons/lessons.ts` | - | 10-40 | SILENT |
| Lesson step done right | `lessons/answer.ts` | Growth | 5-20 | the Grow note for that step, nothing extra |
| Level cleared / chapter cleared | result plate | Moment | 0-3 | the win motif; a chapter adds one higher closing note |
| Campaign rest sheet | `logic/campaign-deals.ts` | - | 0-2 | SILENT |
| Practice streak grows / breaks | `menu/practice-streak-keys.ts` | Growth | 0-3 | one glass tap a step higher than last time; a break is silent |
| Achievement earned | `player/achievement-toast.ts` `mountAchievementToast` | Moment | 0-2 | two-note glass ring (the Bloom ring, softer) |
| Achievement collected (Seeds) | Territory achievements list | Growth | 0-5 | the Seeds tick |
| Opponent found (queue / Blitz) | `online/live/mount.ts` (`sound.matchFound`) | Moment | 0-5 | the motif's first two notes, rising |
| Async: it is your turn / a challenge arrived (app open) | `online/live/mount.ts` (`sound.notify`), lobby | Growth | 0-10 | REUSE `glass_tap_03`, once, never repeated |
| Web push notification (app closed) | not built | - | - | the phone's own sound; nothing to design |
| Invite link copied, share saved | `logic/share.ts` | Touch | 0-3 | REUSE `wood_click_01` trimmed ("done") |
| Chat: send | `online/chat/view.ts` `mountMatchChat` | Touch | 0-20 | the key sound |
| Chat: message arrives | same | Growth | 0-20 | one very soft `glass_tap_soft_02`, at most one per 3 s; silent while the chat is open |
| Planet: spin, zoom, fly-to | `online/world-view.ts`, `sphere/planet.ts` | - | constant | SILENT: continuous gestures were the "rubbing" sounds |
| Planet: pick a tile | `online/world-view.ts` | Touch | 5-50 | the hex pick sound |
| Planet: grow (buy) a tile | `online/world-view.ts` | Growth | 0-10 | the Grow note plus one Seeds tick down |
| Planet: sell a tile | same | Growth | 0-3 | the same two, in reverse order |
| Planet: challenge sent / won / lost | Territory challenges | Moment | 0-3 | sent: key sound. Result: the win or loss motif, softer |
| Planet: colour or skin picked | colour pane | Touch | 0-10 | the key sound |
| Sign-in succeeded, account saved | `accounts/mount.ts` | Touch | 0-1 | "done" (`wood_click_01` trimmed) |
| Sign-in failed, connection lost, move not sent | accounts, `online/driver.ts` | Touch | 0-3 | the soft "no" sound once; never an alarm |
| Reconnected | driver | - | 0-3 | SILENT |
| Clip studio | `clip/sound-map.ts` | - | - | follows the same table; end card plays the motif |

Roughly 60 moments: 9 distinct Touch sounds, about 12 Growth sounds (most of them one tuned note at
different pitches), 9 Moments, and 13 decided silences.

## b) The 174 takes

By set (the decision is per set; every take is listed below):

| Set | Takes | Audible length (s) | Verdict | Why |
| --- | --- | --- | --- | --- |
| `card_fan` | 2 | 0.03-0.04 | RESHAPE | usable as a transient only |
| `card_fan_cards` | 2 | 0.03-0.13 | RESHAPE | usable as a transient only |
| `card_flick` | 5 | 0.11-0.22 | RESHAPE | trim, soften the top |
| `card_shuffle` | 1 | 1.23-1.23 | DROP | 1.2 s shuffle, 20 bursts |
| `chalk` | 3 | 0.44-0.85 | DROP | chalk drag, up to 0.85 s |
| `close_slide` | 3 | 0.66-1.50 | DROP | slides of 0.7-1.5 s with many bursts |
| `coins` | 4 | 0.34-0.45 | DROP | coin sounds are ruled out by the brief |
| `glass_ring` | 3 | 0.21-0.68 | RESHAPE | retune to the key, shorten the tail under 0.5 s |
| `glass_tap` | 8 | 0.03-0.17 | KEEP | short and clean |
| `glass_tap_soft` | 10 | 0.04-0.20 | KEEP | short and clean |
| `gritty` | 2 | 0.63-3.01 | DROP | long gritty scrape (up to 3 s) |
| `metal_big` | 4 | 0.05-0.10 | DROP | big metal hits with long ring |
| `metal_dull` | 3 | 0.05-0.09 | RESHAPE | soften; the only "no" sound |
| `metal_error` | 3 | 0.07-0.63 | DROP | long metal error tone |
| `rock_click` | 8 | 0.04-0.20 | KEEP | short and clean |
| `rock_rub` | 5 | 0.21-1.77 | DROP | rubbing, up to 1.8 s |
| `shaky` | 2 | 0.63-0.95 | DROP | rattle, about 1 s |
| `tile_land` | 3 | 0.30-0.51 | RESHAPE | loudest set and many bursts: keep the first hit only |
| `tile_land_opp` | 12 | 0.02-0.04 | KEEP | short and clean |
| `tile_land_opp_low` | 14 | 0.02-0.08 | KEEP | short and clean |
| `ui_clack` | 4 | 0.18-0.37 | RESHAPE | trim to the first click (takes run 0.18-0.37 s) |
| `ui_dull_click` | 2 | 0.07-0.08 | KEEP | short and clean |
| `ui_flick` | 3 | 0.04-0.06 | KEEP | short and clean |
| `ui_flick_back` | 2 | 0.05-0.05 | KEEP | short and clean |
| `ui_key` | 20 | 0.04-0.17 | KEEP | short and clean |
| `ui_press` | 4 | 0.04-0.08 | KEEP | short and clean |
| `ui_release` | 3 | 0.05-0.05 | KEEP | short and clean |
| `ui_tape_close` | 4 | 0.19-0.49 | RESHAPE | trim to under 0.2 s |
| `velcro` | 2 | 1.31-1.62 | DROP | velcro: the owner named it; 1.3-1.6 s of tearing |
| `water_drop` | 1 | 0.27-0.27 | RESHAPE | retune to the key |
| `wood_block_drop` | 1 | 0.03-0.03 | KEEP | short and clean |
| `wood_click` | 4 | 0.11-0.26 | KEEP | short and clean |
| `wood_drop` | 5 | 0.04-0.85 | RESHAPE | trim: some takes run 0.85 s |
| `wood_drop_heavy` | 5 | 0.09-0.29 | RESHAPE | keep the first 20 ms, add a tuned body |
| `wood_stack` | 11 | 0.05-0.16 | KEEP | short and clean |
| `zip` | 6 | 0.07-1.30 | DROP | zips: up to 1.3 s, many bursts, "too real" |

Totals: 102 KEEP, 37 RESHAPE, 35 DROP. Only a handful of the KEEP takes are needed: each kind of
control uses ONE take (the owner's rule: no variety), so about 12 takes are used as they are and about
8 more as raw material.

<details><summary>Every take (measured, not listened to)</summary>

| File | Length (s) | Loudness (dB RMS) | Peak (dB) | Pitch (Hz) | Brightness (Hz) | Note | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `card_fan_01.mp3` | 0.28 | -32 | -3 | - | 4869 | 28 ms, one hit, bright | RESHAPE |
| `card_fan_02.mp3` | 0.41 | -34 | -3 | - | 3920 | 35 ms, one hit, mid | RESHAPE |
| `card_fan_cards_01.mp3` | 0.24 | -32 | -3 | - | 4542 | 29 ms, one hit, bright | RESHAPE |
| `card_fan_cards_02.mp3` | 0.49 | -36 | -4 | - | 3441 | 134 ms, one hit, mid | RESHAPE |
| `card_flick_01.mp3` | 0.18 | -32 | -15 | - | 1315 | 138 ms, one hit, dark | RESHAPE |
| `card_flick_02.mp3` | 0.45 | -36 | -16 | - | 2878 | 223 ms, 2 bursts, mid | RESHAPE |
| `card_flick_03.mp3` | 0.45 | -36 | -15 | - | 3195 | 154 ms, one hit, mid | RESHAPE |
| `card_flick_04.mp3` | 0.39 | -34 | -14 | - | 3053 | 157 ms, 3 bursts, mid | RESHAPE |
| `card_flick_05.mp3` | 0.40 | -35 | -16 | - | 3142 | 107 ms, one hit, mid | RESHAPE |
| `card_shuffle_01.mp3` | 1.99 | -31 | -14 | - | 1017 | 1230 ms, 20 bursts, dark | DROP |
| `chalk_01.mp3` | 1.12 | -30 | -3 | - | 2752 | 854 ms, 2 bursts, mid | DROP |
| `chalk_02.mp3` | 0.60 | -28 | -10 | - | 5085 | 439 ms, one hit, bright | DROP |
| `chalk_03.mp3` | 0.75 | -30 | -11 | - | 3258 | 542 ms, 2 bursts, mid | DROP |
| `close_slide_01.mp3` | 1.00 | -28 | -14 | - | 3219 | 655 ms, 7 bursts, mid | DROP |
| `close_slide_02.mp3` | 0.93 | -28 | -11 | - | 3489 | 780 ms, 10 bursts, mid | DROP |
| `close_slide_03.mp3` | 1.58 | -30 | -14 | - | 2792 | 1496 ms, 11 bursts, mid | DROP |
| `coins_01.mp3` | 0.60 | -29 | -2 | - | 10718 | 413 ms, 5 bursts, bright | DROP |
| `coins_02.mp3` | 0.64 | -29 | -0 | - | 10147 | 402 ms, 4 bursts, bright | DROP |
| `coins_03.mp3` | 0.58 | -29 | -3 | - | 10497 | 454 ms, 6 bursts, bright | DROP |
| `coins_04.mp3` | 0.43 | -25 | -1 | - | 11236 | 341 ms, 3 bursts, bright | DROP |
| `glass_ring_01.mp3` | 1.60 | -32 | -2 | 2048 | 9145 | 253 ms, one hit, bright, clear pitch near 2048 Hz | RESHAPE |
| `glass_ring_02.mp3` | 1.76 | -32 | -3 | 2048 | 9176 | 675 ms, one hit, bright, clear pitch near 2048 Hz | RESHAPE |
| `glass_ring_03.mp3` | 3.01 | -35 | -3 | 2048 | 10459 | 215 ms, one hit, bright, clear pitch near 2048 Hz | RESHAPE |
| `glass_tap_01.mp3` | 0.14 | -30 | -8 | 1819 | 8216 | 34 ms, one hit, bright, clear pitch near 1819 Hz | KEEP |
| `glass_tap_02.mp3` | 0.15 | -31 | -8 | 3418 | 7423 | 71 ms, one hit, bright, clear pitch near 3418 Hz | KEEP |
| `glass_tap_03.mp3` | 0.13 | -31 | -6 | - | 8497 | 48 ms, one hit, bright | KEEP |
| `glass_tap_04.mp3` | 0.34 | -35 | -11 | 2013 | 7250 | 165 ms, one hit, bright, clear pitch near 2013 Hz | KEEP |
| `glass_tap_05.mp3` | 0.45 | -36 | -15 | 2013 | 6644 | 174 ms, one hit, bright, clear pitch near 2013 Hz | KEEP |
| `glass_tap_06.mp3` | 0.29 | -34 | -12 | 2010 | 6944 | 102 ms, 2 bursts, bright, clear pitch near 2010 Hz | KEEP |
| `glass_tap_07.mp3` | 0.45 | -36 | -11 | 2016 | 6667 | 147 ms, one hit, bright, clear pitch near 2016 Hz | KEEP |
| `glass_tap_08.mp3` | 0.38 | -35 | -10 | 2010 | 7242 | 124 ms, one hit, bright, clear pitch near 2010 Hz | KEEP |
| `glass_tap_soft_01.mp3` | 0.12 | -30 | -7 | - | 7182 | 38 ms, one hit, bright | KEEP |
| `glass_tap_soft_02.mp3` | 0.12 | -30 | -7 | 3838 | 6763 | 44 ms, one hit, bright, clear pitch near 3838 Hz | KEEP |
| `glass_tap_soft_03.mp3` | 0.12 | -32 | -7 | - | 4367 | 38 ms, one hit, mid | KEEP |
| `glass_tap_soft_04.mp3` | 0.14 | -31 | -15 | - | 4445 | 69 ms, one hit, mid | KEEP |
| `glass_tap_soft_05.mp3` | 0.15 | -31 | -12 | - | 5056 | 60 ms, one hit, bright | KEEP |
| `glass_tap_soft_06.mp3` | 0.12 | -30 | -10 | - | 3904 | 37 ms, one hit, mid | KEEP |
| `glass_tap_soft_07.mp3` | 0.14 | -31 | -7 | - | 4912 | 37 ms, one hit, bright | KEEP |
| `glass_tap_soft_08.mp3` | 0.12 | -30 | -7 | - | 5173 | 36 ms, one hit, bright | KEEP |
| `glass_tap_soft_09.mp3` | 0.28 | -36 | -6 | - | 5351 | 197 ms, one hit, bright | KEEP |
| `glass_tap_soft_10.mp3` | 0.12 | -30 | -8 | - | 4508 | 50 ms, one hit, bright | KEEP |
| `gritty_01.mp3` | 1.31 | -32 | -9 | - | 6296 | 626 ms, 2 bursts, bright | DROP |
| `gritty_02.mp3` | 4.11 | -38 | -9 | - | 5758 | 3011 ms, 3 bursts, bright | DROP |
| `metal_big_01.mp3` | 1.61 | -36 | -1 | - | 5381 | 70 ms, 2 bursts, bright | DROP |
| `metal_big_02.mp3` | 1.42 | -32 | -1 | 1760 | 5205 | 104 ms, one hit, bright, clear pitch near 1760 Hz | DROP |
| `metal_big_03.mp3` | 1.42 | -33 | -3 | - | 6322 | 51 ms, one hit, bright | DROP |
| `metal_big_04.mp3` | 1.61 | -34 | -1 | - | 5823 | 76 ms, one hit, bright | DROP |
| `metal_dull_01.mp3` | 0.52 | -32 | -7 | - | 1814 | 67 ms, 3 bursts, mid | RESHAPE |
| `metal_dull_02.mp3` | 0.65 | -33 | -7 | - | 2347 | 54 ms, 2 bursts, mid | RESHAPE |
| `metal_dull_03.mp3` | 0.49 | -31 | -10 | - | 1851 | 85 ms, 2 bursts, mid | RESHAPE |
| `metal_error_01.mp3` | 1.61 | -37 | -6 | - | 3797 | 633 ms, one hit, mid | DROP |
| `metal_error_02.mp3` | 1.60 | -36 | -5 | - | 4778 | 65 ms, one hit, bright | DROP |
| `metal_error_03.mp3` | 1.60 | -40 | -3 | - | 5265 | 84 ms, one hit, bright | DROP |
| `rock_click_01.mp3` | 0.26 | -32 | -7 | - | 2528 | 202 ms, 4 bursts, mid | KEEP |
| `rock_click_02.mp3` | 0.23 | -33 | -7 | - | 2819 | 51 ms, one hit, mid | KEEP |
| `rock_click_03.mp3` | 0.17 | -32 | -10 | - | 2501 | 49 ms, one hit, mid | KEEP |
| `rock_click_04.mp3` | 0.24 | -33 | -14 | - | 2810 | 41 ms, one hit, mid | KEEP |
| `rock_click_05.mp3` | 0.40 | -35 | -10 | - | 2523 | 36 ms, one hit, mid | KEEP |
| `rock_click_06.mp3` | 0.26 | -34 | -13 | - | 2933 | 56 ms, one hit, mid | KEEP |
| `rock_click_07.mp3` | 0.27 | -34 | -14 | - | 2798 | 35 ms, one hit, mid | KEEP |
| `rock_click_08.mp3` | 0.23 | -33 | -11 | - | 2893 | 54 ms, 2 bursts, mid | KEEP |
| `rock_rub_01.mp3` | 0.55 | -31 | -10 | - | 4901 | 210 ms, 2 bursts, bright | DROP |
| `rock_rub_02.mp3` | 0.50 | -30 | -5 | - | 3085 | 338 ms, 4 bursts, mid | DROP |
| `rock_rub_03.mp3` | 0.79 | -32 | -8 | - | 3288 | 265 ms, 2 bursts, mid | DROP |
| `rock_rub_04.mp3` | 2.03 | -34 | -9 | - | 4079 | 1769 ms, 4 bursts, mid | DROP |
| `rock_rub_05.mp3` | 0.49 | -29 | -3 | - | 5041 | 422 ms, 7 bursts, bright | DROP |
| `shaky_01.mp3` | 1.78 | -35 | -10 | - | 3653 | 631 ms, 5 bursts, mid | DROP |
| `shaky_02.mp3` | 1.89 | -30 | -12 | - | 2920 | 951 ms, 16 bursts, mid | DROP |
| `tile_land_01.mp3` | 0.37 | -25 | -4 | - | 7423 | 301 ms, 9 bursts, bright | RESHAPE |
| `tile_land_02.mp3` | 0.72 | -28 | -6 | - | 7000 | 509 ms, 6 bursts, bright | RESHAPE |
| `tile_land_03.mp3` | 0.47 | -26 | -6 | - | 7681 | 406 ms, 17 bursts, bright | RESHAPE |
| `tile_land_opp_01.mp3` | 0.20 | -38 | -7 | - | 5493 | 32 ms, one hit, bright | KEEP |
| `tile_land_opp_02.mp3` | 0.12 | -35 | -6 | - | 5921 | 30 ms, one hit, bright | KEEP |
| `tile_land_opp_03.mp3` | 0.12 | -34 | -6 | - | 4345 | 27 ms, one hit, mid | KEEP |
| `tile_land_opp_04.mp3` | 0.13 | -31 | -6 | - | 5661 | 36 ms, one hit, bright | KEEP |
| `tile_land_opp_05.mp3` | 0.12 | -31 | -6 | - | 4413 | 20 ms, one hit, mid | KEEP |
| `tile_land_opp_06.mp3` | 0.12 | -34 | -6 | - | 5069 | 26 ms, one hit, bright | KEEP |
| `tile_land_opp_07.mp3` | 0.12 | -30 | -8 | - | 4926 | 26 ms, one hit, bright | KEEP |
| `tile_land_opp_08.mp3` | 0.12 | -32 | -7 | - | 4824 | 23 ms, one hit, bright | KEEP |
| `tile_land_opp_09.mp3` | 0.12 | -30 | -8 | - | 4949 | 28 ms, one hit, bright | KEEP |
| `tile_land_opp_10.mp3` | 0.14 | -31 | -9 | - | 5462 | 35 ms, one hit, bright | KEEP |
| `tile_land_opp_11.mp3` | 0.16 | -32 | -6 | - | 4814 | 29 ms, one hit, bright | KEEP |
| `tile_land_opp_12.mp3` | 0.14 | -31 | -6 | - | 2406 | 32 ms, one hit, mid | KEEP |
| `tile_land_opp_low_01.mp3` | 0.12 | -33 | -6 | - | 2746 | 42 ms, one hit, mid | KEEP |
| `tile_land_opp_low_02.mp3` | 0.12 | -32 | -6 | - | 2835 | 44 ms, one hit, mid | KEEP |
| `tile_land_opp_low_03.mp3` | 0.12 | -31 | -6 | - | 2782 | 29 ms, one hit, mid | KEEP |
| `tile_land_opp_low_04.mp3` | 0.12 | -33 | -6 | - | 3803 | 48 ms, one hit, mid | KEEP |
| `tile_land_opp_low_05.mp3` | 0.12 | -32 | -6 | - | 2432 | 24 ms, one hit, mid | KEEP |
| `tile_land_opp_low_06.mp3` | 0.17 | -32 | -8 | - | 3386 | 39 ms, one hit, mid | KEEP |
| `tile_land_opp_low_07.mp3` | 0.21 | -34 | -6 | - | 3124 | 45 ms, 2 bursts, mid | KEEP |
| `tile_land_opp_low_08.mp3` | 0.12 | -30 | -7 | - | 1137 | 32 ms, one hit, dark | KEEP |
| `tile_land_opp_low_09.mp3` | 0.14 | -32 | -6 | - | 1808 | 62 ms, one hit, mid | KEEP |
| `tile_land_opp_low_10.mp3` | 0.13 | -31 | -6 | - | 2200 | 43 ms, one hit, mid | KEEP |
| `tile_land_opp_low_11.mp3` | 0.14 | -33 | -6 | - | 2973 | 25 ms, one hit, mid | KEEP |
| `tile_land_opp_low_12.mp3` | 0.13 | -33 | -6 | - | 3856 | 57 ms, 2 bursts, mid | KEEP |
| `tile_land_opp_low_13.mp3` | 0.13 | -31 | -8 | - | 2838 | 34 ms, one hit, mid | KEEP |
| `tile_land_opp_low_14.mp3` | 0.27 | -34 | -8 | - | 3126 | 81 ms, one hit, mid | KEEP |
| `ui_clack_01.mp3` | 1.40 | -35 | -7 | - | 6994 | 371 ms, 2 bursts, bright | RESHAPE |
| `ui_clack_02.mp3` | 0.58 | -31 | -7 | - | 6418 | 254 ms, 2 bursts, bright | RESHAPE |
| `ui_clack_03.mp3` | 0.49 | -31 | -6 | - | 6907 | 184 ms, one hit, bright | RESHAPE |
| `ui_clack_04.mp3` | 0.39 | -30 | -6 | - | 7424 | 212 ms, 2 bursts, bright | RESHAPE |
| `ui_dull_click_01.mp3` | 0.56 | -35 | -4 | - | 5251 | 65 ms, one hit, bright | KEEP |
| `ui_dull_click_02.mp3` | 0.66 | -36 | -3 | - | 4400 | 80 ms, one hit, mid | KEEP |
| `ui_flick_01.mp3` | 0.14 | -32 | -6 | - | 1768 | 44 ms, one hit, mid | KEEP |
| `ui_flick_02.mp3` | 0.12 | -31 | -6 | - | 1909 | 38 ms, one hit, mid | KEEP |
| `ui_flick_03.mp3` | 0.34 | -35 | -7 | - | 4377 | 57 ms, one hit, mid | KEEP |
| `ui_flick_back_01.mp3` | 0.33 | -35 | -11 | - | 808 | 49 ms, one hit, dark | KEEP |
| `ui_flick_back_02.mp3` | 0.45 | -36 | -11 | - | 705 | 52 ms, one hit, dark | KEEP |
| `ui_key_01.mp3` | 0.12 | -30 | -9 | - | 4328 | 40 ms, one hit, mid | KEEP |
| `ui_key_02.mp3` | 0.13 | -32 | -6 | - | 4885 | 41 ms, one hit, bright | KEEP |
| `ui_key_03.mp3` | 0.20 | -30 | -10 | - | 3174 | 169 ms, 3 bursts, mid | KEEP |
| `ui_key_04.mp3` | 0.26 | -33 | -7 | - | 2093 | 134 ms, one hit, mid | KEEP |
| `ui_key_05.mp3` | 0.24 | -33 | -7 | - | 2207 | 117 ms, one hit, mid | KEEP |
| `ui_key_06.mp3` | 0.17 | -33 | -6 | - | 2969 | 111 ms, one hit, mid | KEEP |
| `ui_key_07.mp3` | 0.20 | -34 | -6 | - | 2139 | 143 ms, one hit, mid | KEEP |
| `ui_key_08.mp3` | 0.20 | -36 | -6 | - | 2893 | 131 ms, 2 bursts, mid | KEEP |
| `ui_key_09.mp3` | 0.24 | -36 | -6 | - | 2471 | 166 ms, 2 bursts, mid | KEEP |
| `ui_key_10.mp3` | 0.27 | -35 | -6 | - | 2343 | 163 ms, 2 bursts, mid | KEEP |
| `ui_key_11.mp3` | 0.21 | -36 | -6 | - | 2285 | 153 ms, one hit, mid | KEEP |
| `ui_key_12.mp3` | 0.33 | -35 | -6 | - | 2036 | 149 ms, one hit, mid | KEEP |
| `ui_key_13.mp3` | 0.21 | -33 | -6 | - | 1974 | 150 ms, one hit, mid | KEEP |
| `ui_key_14.mp3` | 0.23 | -34 | -6 | - | 2221 | 154 ms, 2 bursts, mid | KEEP |
| `ui_key_15.mp3` | 0.27 | -34 | -6 | - | 2068 | 170 ms, 3 bursts, mid | KEEP |
| `ui_key_16.mp3` | 0.34 | -35 | -6 | - | 2173 | 149 ms, 2 bursts, mid | KEEP |
| `ui_key_17.mp3` | 0.34 | -36 | -6 | - | 2189 | 131 ms, one hit, mid | KEEP |
| `ui_key_18.mp3` | 0.30 | -36 | -6 | - | 2329 | 139 ms, one hit, mid | KEEP |
| `ui_key_19.mp3` | 0.23 | -34 | -6 | - | 2633 | 133 ms, one hit, mid | KEEP |
| `ui_key_20.mp3` | 0.22 | -33 | -6 | - | 2557 | 126 ms, one hit, mid | KEEP |
| `ui_press_01.mp3` | 0.23 | -36 | -6 | - | 4767 | 80 ms, one hit, bright | KEEP |
| `ui_press_02.mp3` | 0.45 | -37 | -6 | - | 1764 | 35 ms, 2 bursts, mid | KEEP |
| `ui_press_03.mp3` | 0.38 | -36 | -6 | - | 1709 | 38 ms, one hit, mid | KEEP |
| `ui_press_04.mp3` | 0.15 | -32 | -6 | - | 1699 | 39 ms, one hit, mid | KEEP |
| `ui_release_01.mp3` | 0.45 | -36 | -11 | - | 868 | 49 ms, one hit, dark | KEEP |
| `ui_release_02.mp3` | 0.45 | -36 | -11 | - | 843 | 49 ms, one hit, dark | KEEP |
| `ui_release_03.mp3` | 0.44 | -36 | -11 | - | 734 | 49 ms, one hit, dark | KEEP |
| `ui_tape_close_01.mp3` | 0.59 | -30 | -4 | - | 2012 | 230 ms, 2 bursts, mid | RESHAPE |
| `ui_tape_close_02.mp3` | 0.81 | -33 | -4 | - | 1849 | 205 ms, 2 bursts, mid | RESHAPE |
| `ui_tape_close_03.mp3` | 0.80 | -33 | -4 | - | 1782 | 490 ms, 3 bursts, mid | RESHAPE |
| `ui_tape_close_04.mp3` | 0.38 | -29 | -4 | - | 2103 | 188 ms, 2 bursts, mid | RESHAPE |
| `velcro_01.mp3` | 2.17 | -32 | -8 | - | 4245 | 1619 ms, 9 bursts, mid | DROP |
| `velcro_02.mp3` | 1.55 | -34 | -3 | - | 5052 | 1313 ms, 6 bursts, bright | DROP |
| `water_drop_01.mp3` | 0.86 | -33 | -6 | - | 2952 | 265 ms, 3 bursts, mid | RESHAPE |
| `wood_block_drop_01.mp3` | 0.25 | -27 | -2 | - | 5605 | 29 ms, one hit, bright | KEEP |
| `wood_click_01.mp3` | 0.75 | -30 | -11 | - | 1620 | 258 ms, 3 bursts, mid | KEEP |
| `wood_click_02.mp3` | 0.57 | -29 | -8 | - | 1840 | 227 ms, 5 bursts, mid | KEEP |
| `wood_click_03.mp3` | 1.28 | -35 | -3 | - | 4429 | 107 ms, one hit, mid | KEEP |
| `wood_click_04.mp3` | 0.45 | -33 | -4 | - | 3849 | 131 ms, one hit, mid | KEEP |
| `wood_drop_01.mp3` | 0.53 | -27 | -12 | - | 1547 | 354 ms, 4 bursts, mid | RESHAPE |
| `wood_drop_02.mp3` | 1.40 | -30 | -13 | - | 775 | 473 ms, 4 bursts, dark | RESHAPE |
| `wood_drop_03.mp3` | 1.26 | -27 | -14 | - | 1771 | 848 ms, 19 bursts, mid | RESHAPE |
| `wood_drop_04.mp3` | 0.30 | -29 | -4 | - | 3218 | 38 ms, one hit, mid | RESHAPE |
| `wood_drop_05.mp3` | 0.49 | -34 | -3 | - | 2920 | 57 ms, one hit, mid | RESHAPE |
| `wood_drop_heavy_01.mp3` | 0.92 | -30 | -4 | 99 | 1289 | 290 ms, one hit, dark, clear pitch near 99 Hz | RESHAPE |
| `wood_drop_heavy_02.mp3` | 0.54 | -28 | -4 | - | 1079 | 190 ms, one hit, dark | RESHAPE |
| `wood_drop_heavy_03.mp3` | 0.34 | -26 | -3 | - | 2046 | 87 ms, one hit, mid | RESHAPE |
| `wood_drop_heavy_04.mp3` | 0.36 | -26 | -7 | - | 1608 | 104 ms, 2 bursts, mid | RESHAPE |
| `wood_drop_heavy_05.mp3` | 0.65 | -28 | -6 | - | 1045 | 157 ms, one hit, dark | RESHAPE |
| `wood_stack_01.mp3` | 0.20 | -32 | -14 | - | 3768 | 118 ms, 2 bursts, mid | KEEP |
| `wood_stack_02.mp3` | 0.15 | -31 | -11 | - | 3209 | 73 ms, 2 bursts, mid | KEEP |
| `wood_stack_03.mp3` | 0.20 | -32 | -12 | - | 3454 | 124 ms, 2 bursts, mid | KEEP |
| `wood_stack_04.mp3` | 0.23 | -33 | -8 | - | 2056 | 141 ms, 4 bursts, mid | KEEP |
| `wood_stack_05.mp3` | 0.13 | -31 | -9 | - | 2631 | 52 ms, one hit, mid | KEEP |
| `wood_stack_06.mp3` | 0.21 | -33 | -11 | - | 2108 | 90 ms, 2 bursts, mid | KEEP |
| `wood_stack_07.mp3` | 0.15 | -31 | -10 | - | 2015 | 59 ms, 2 bursts, mid | KEEP |
| `wood_stack_08.mp3` | 0.30 | -34 | -8 | - | 2557 | 158 ms, 3 bursts, mid | KEEP |
| `wood_stack_09.mp3` | 0.16 | -32 | -13 | - | 2743 | 93 ms, one hit, mid | KEEP |
| `wood_stack_10.mp3` | 0.14 | -31 | -7 | - | 3355 | 86 ms, one hit, mid | KEEP |
| `wood_stack_11.mp3` | 0.16 | -31 | -8 | - | 3655 | 110 ms, one hit, mid | KEEP |
| `zip_01.mp3` | 0.14 | -26 | -6 | - | 5185 | 68 ms, one hit, bright | DROP |
| `zip_02.mp3` | 0.65 | -32 | -4 | - | 3350 | 390 ms, one hit, mid | DROP |
| `zip_03.mp3` | 0.21 | -27 | -12 | - | 4045 | 133 ms, one hit, mid | DROP |
| `zip_04.mp3` | 0.52 | -30 | -12 | - | 3949 | 133 ms, one hit, mid | DROP |
| `zip_05.mp3` | 2.17 | -32 | -8 | - | 3314 | 881 ms, 4 bursts, mid | DROP |
| `zip_06.mp3` | 2.16 | -28 | -10 | - | 2709 | 1297 ms, 16 bursts, mid | DROP |

</details>

## d) Why sound was switched off, and what changes

From the commits and the code comments, in order:

1. **5 Nov, morning** (`0575d5e4`): all 174 recordings went in, on by default, a random take per
   event with pitch wobble. Then synth stabs were stacked on Cut, Bloom, Bomb and Blast (`b86f0ec2`).
2. **5 Nov, later** (`3c871ab0`), the owner: "The sounds sound too real ... narrow down all to nice
   click and taps ... There is too much going on now ... never play 2 at once ... certain type of
   buttons should always make a similar sound ... not variety." The game went down to a fixed palette
   of 29 sounds from 24 takes, one at a time, sound off by default.
3. **18 Nov** (`1776fe3d`), the owner: "hide the sound button for now -- and sound is disabled in
   total for now -- needs a rework." `SOUND_REMOVED` was set.

What the numbers say went wrong:
- The palette was picked from foley, so the important moments had no identity: Bloom complete, Cut,
  Bomb and Blast were all a wood drop, three of them the same take at different pitches.
- Nothing was in tune with anything else: the takes' own pitches are unrelated.
- "One at a time" cut the tails of the sounds players most want to hear, because a tile landing
  and its Bloom card fired in the same instant.
- The loudest set was the most frequent one (`tile_land`, -26 dB, against -33 to -35 for keys).
- The synth stabs were a second, unrelated instrument on top.

What this plan does differently:
- One instrument: struck wood, glass and metal, every pitched sound in A minor pentatonic.
- Pitch means something (card value, a count) and is never random.
- Loudness by layer: Touch about 12 dB under Moments, Growth between; the most frequent sounds are
  the quietest.
- A cue may be built from two parts (a real attack from a take plus a tuned body), but two separate
  cues still never overlap.
- 13 moments are silent on purpose, including everything continuous (Planet spin and zoom) and
  everything the opponent does that carries no information.
- No stabs, no velcro, no zips, no slides, no coins, no shuffle.

## e) Download budget

| | Today (engine switched off) | Plan |
| --- | --- | --- |
| Files the game may fetch | 24 (138 kB) | at most 36 (target under 300 kB) |
| Decoded before the first tap | 5 Touch takes (16 kB) | at most 6 Touch files (under 25 kB), as AAC |
| Fetched while sound is off | 0 | 0 (kept) |
| In the site's `audio/sfx/` folder | all 174 takes (1.66 MB), 150 never requested | only the files the table names; the rest leave the build (they stay in git history and in the owner's masters) |

Tuned notes are not one file per pitch: one rendered note is played at nine rates, so the nine card
values cost one file.

## Open points for the owner

1. **"Generate" means struck objects, not synth chords.** The big moments would be made by a script
   that models a mallet on wood, glass or a metal tine. If that still sounds "synth" to you in the lab,
   the fallback is your own takes only, retuned and layered.
2. **The opponent's draw and turn start are silent** in this plan. Say if you want them audible.
3. **Removing the 150 unused takes from the site build** saves 1.5 MB of deploy size. They would stay
   in git history. Say if you would rather keep them published.
4. **Coins are out** (the brief rules out coin sounds), so a Seeds payout is glass ticks only.

---

# Phase 2 — the engine rework (2026-12-01)

The owner's answers after the audit: struck tones are OK to try; the opponent's draw and turn start
"have sound too"; the takes stay in the repo; "maybe use coins".

## What was built

- **One data table.** `PALETTE` in `web/src/ui/recorded.ts` is every sound the game can make: file,
  layer (touch / growth / moment), volume, pitch rule, priority, cooldown. Change a sound by editing
  its row. `web/src/ui/sound-moments.ts` lists every moment in the game with its sound or its decided
  silence (57 moments; 13 silent; 7 have a sound waiting for a screen to call it).
- **The key in one place.** `SOUND_KEY` (A minor pentatonic). A tile's note is its card value (nine
  rising notes); a Bloom's tiles and the Seeds count step up; a cut's falling rings step down. Nothing
  wobbles or is random.
- **The opponent.** Every one of their moves is the same sound through one low-pass, 3 dB softer,
  never another pitch. Their draw and their turn start now sound.
- **Still one sound at a time**, the same gate, voice cap and limiter. A sound inside its own
  cooldown is skipped (the "no" sound, notifications, chat).
- **New sounds wired:** overgrow knock, gold tap, the cut's ticks, the Strangle's six closing taps (on
  the audio clock), a chat message arriving, "done".
- **iPhone:** the audio session is set to `ambient` (mixes with the player's music, follows the silent
  switch).
- **Settings:** the sound volume now follows the account with the sound switch.
- **Haptics:** follow the sound switch once sound is part of the page (see below). While sound is
  removed for players, haptics behave as before.

## Sound is still OFF for players

`SOUND_REMOVED` is unchanged. To hear it:

1. Open **futasaku.com/test/?sound=on** (the /test copy only; the live address ignores it).
2. The speaker key appears in the menu's top-left corner. Tap it to switch sound on.
3. **futasaku.com/test/?sound=debug** does the same and shows a small list of each sound as it fires.
4. **?sound=off** ends it. The choice lasts for that browser tab.

Every sound is still one of the existing recordings: Phase 3 makes the new ones. So it will not
sound finished yet. What can be judged now: how busy it is, whether the right moments sound, and
whether the opponent's duller version reads.

## Checked / not checked

Checked: typecheck; the sound unit tests (table, recorded palette, engine, menu key, bank, mix);
`web/e2e/sound-bank.ts` in Chromium with the switch on; a real key press in Chromium (the five Touch
takes are fetched before the first tap, the press plays a recording, 23 files after it); the debug
list. Not checked: by ear (nobody has listened); WebKit / a real iPhone (the `ambient` session, the
silent switch, the MP3 start gap); Android haptics; `web/e2e/audio-resource-soak.ts` (it needs its own
futa05 build and was not run).

---

# Phase 3 — the sounds (2026-12-01)

The owner after hearing Phase 2: "The growing still uses the awful velcro sound bro I hate it. Also
cards dealing should have sounds etc. ... think very ambitiously ... complete, premium, and
satisfying. Beautiful sounds only." (The "velcro" was the tile recording, `tile_land_01`: ten bursts
in half a second. It is gone.)

## The design

The game now plays nothing raw. Every file is rendered by the **sound foundry**
(`scripts/sound-foundry/foundry.py`) into `web/public/audio/fx/`: 28 files, 230 kB.

One instrument, three materials, all in A minor pentatonic:

| Material | How it is made | Where it is heard |
| --- | --- | --- |
| **Wood bar** | a soft mallet on a short hardwood bar (modelled: four decaying partials, marimba tuning, a felt contact, a tiny dark room) | every tile (nine notes for card values 1-9), a Bloom's run, the Strangle's closing taps |
| **Glass** | a small glass bar tapped with a fingernail | counts (Seeds up, a cut's falling rings down), gold, Strengthen, the clock, notify, chat, the Bloom's ring, the turn, the motif |
| **Hits** | a dry wood snap; dense low thumps with a short metal-plate ring | cut, Big cut, being cut, Bomb, Blast |
| **Touch** | the owner's own key, card and stone clicks, trimmed to under 0.15 s, rumble out, edge off | keys, card pick, hex pick, switches, close, done |

Designed cues:

- **A tile** is its card's value as a note. **Taking an enemy tile** is the same note with a dry
  knock under it (one sound, not two).
- **A Bloom** is the wood bar stepping up the key, one tile at a time, and resolves on a two-note
  glass ring as the tiles bow.
- **A cut** is a dry snap, then one glass tap per falling ring, stepping DOWN. Big and Huge cuts land
  on a low wooden body.
- **Bomb** is a dense low thump with a mid body a phone can play and a short metal ring. **Blast**
  is lower, longer and wider, with a plate that rings about a second.
- **The motif "fu-ta-sa-ku"**: four glass notes over wood. A minor pentatonic is the same five notes
  as C major pentatonic, so the motif lands bright on C for a win, stops early and hangs for a draw,
  and falls to the low A for a loss. Its first two notes are "opponent found".
- **Cards**: a draw, a soft pat on the pile, and the deal as seven cards laid down in one run.
- **Seeds**: the owner's coins (shortened), then glass ticks climbing the key.
- **The one "no"**: a dull, soft double knock.

Each pitched sound is its own recording: a note-set file holds nine notes, 0.4 s apart, and the
engine plays the note it needs (`notes` in `PALETTE`). Nothing is sped up or slowed to reach a note,
so the high notes do not thin out.

## How to change a sound

- Volume, which file, cooldown: its row in `PALETTE` (`web/src/ui/recorded.ts`).
- The sound itself: its recipe in `foundry.py`, then
  `python3 scripts/sound-foundry/foundry.py --masters /some/folder/outside/the/repo`
  (WAV masters go there and are never committed; the game files and `fx-manifest.json` are rewritten).
- The key of the whole game: `KEY` in `foundry.py` and `SOUND_KEY` in `recorded.ts`.

## How to listen

- **futasaku.com/test/?sound=lab** — the sound lab: every sound with Play and Old (the recording it
  replaced), tile notes 1-9, a "my move / opponent's move" switch, a Bloom / a Big cut / a payout,
  three real bot matches at game pace, a volume and a pitch slider per sound, and Copy settings.
- **futasaku.com/test/?sound=on** — the game itself with sound (speaker key, top left).
- Two files sent to the owner (outside the repo): every sound once in order (39 s) and a whole bot
  game (57 s). `foundry.py --match-file` with `match-timeline.ts` rebuilds the second.
- The brief asked for `/sound` and `/test/sound` pages; the lab is `?sound=lab` on /test instead (one
  build, no new route to publish). Say if a separate address matters.
- Files are MP3, not AAC: the engine already skips MP3's silent lead-in when it decodes a file, and
  the test browser cannot decode AAC. Worth revisiting only if taps feel late on a real iPhone.

## Checked / not checked

Checked by measurement and test: all 27 notes within 2 cents of the key; loudness by layer (Touch
about 12 dB under Moments); nothing clips; lengths (Touch under 0.2 s, Moments under 1.5 s); 28 files,
230 kB; every file loads and decodes in Chromium; the lab opens and plays; no raw take is requested.
Browser suites: `sound-bank`, `futa04-critical`, `futa04-motion`, `cut-severe`.

**Not checked: how any of it sounds.** These sounds were designed and measured, never heard. The
recipes are standard struck-bar and plate models, but only ears can say whether they are beautiful.
Also not checked: a real phone speaker, WebKit, the clip exporter's video output with the new files.

## Tuning (2026-12-01, the owner after hearing the set: "I do like the direction, all sounds good.
Can you pitch every sound -1")

`SOUND_TUNE = -1` in `web/src/ui/recorded.ts`: every sound the engine plays is one semitone lower
(keys and hits included, so the set moves together). One number; 0 is the foundry's own pitch. The
clip studio's exporter follows it. The two listening files were re-sent a semitone down.

**2026-12-03, the owner: "take every sound in game, in replays, in studio, and pitch everything down
by -2 semitones".** `SOUND_TUNE = -3` (two more than the −1 above). The game, the replay clips
(`web/src/clip/sound-map.ts`) and the Content Studio (`web/src/studio/audio.ts`, through the game's
own `RecordedFx`) all read that one number, so they moved together. A sound played lower is also a
little longer (about 12%). Not checked: how it sounds; nobody has heard it yet.

## The deal, rotation and special sounds (2026-12-01)

The owner: "Make sure card dealing and all that is in too. Card dealing should resonate with how many
cards are being dealt and sound smooth etc. Expand the library if needed to make sure there's rotation
of similar sounds for actions that are used often, there's some surprise ones for very special
moments". This reverses his rule of 2026-11-05 ("don't rotate ... not variety") for frequent sounds.

- **The deal is card by card.** `dealIn` (main.ts) schedules one soft card for each card of the hand,
  on the audio clock, at the moment that card lands (80 ms apart at Normal speed), swelling slightly
  to a firmer last card. A hand of four sounds like four; a hand of seven like seven. With no deal
  animation (Eye candy off, Reduce motion, Speed off) the hand arrives as one three-card cue. The
  starter ritual's two cards, the deck landing on the pile and the emblem's lock also sound.
- **Rotation.** Keys (3), card picks (2), hex picks (3), draws (3), throws (3), deal cards (4), the
  wood bar's nine notes (3 mallets) and the capture notes (2) are families of near-twins played in
  turn: never the same recording twice running, never random, the same pitch and loudness (within
  1 dB by test). `also` in `PALETTE`. A twin still downloading gives its turn to one that has arrived.
- **Special sounds**, each one recording, each rare by its trigger:
  top-rank tile lands (`landTop`), a Bloom of five or six (`bloomGrand`), a Huge cut (`cutHuge`),
  taking the lead (`lead`, at most once in 8 s), a home surrounded or a chapter's last level won
  (`winGrand`).
- **Budget:** 49 files, 354 kB (was 28 / 230). The test ceiling moved to 56 files / 420 kB on the
  owner's "expand the library if needed". Nothing is fetched while sound is off; six small Touch files
  before the first tap.

Not checked: by ear; that the deal's sound lands exactly with each card on a real phone (it is timed
from the same numbers as the animation, not measured against it); the starter ritual's sounds by eye.

## Measured in the real game: the ceremony, the room, phones first (2026-12-02)

The owner, after playing the new set on /test: "the ritual still have to have sound of shuffling etc.
every small movement of it and other things should have a sound making it feel real. the note sounds
on growing and blooming - a short reverb so they sound more natural. review all the sounds ... close
alignment with movements on screen, so it feels like an organic real life board".

Until now the set had been judged from the lab and from rendered files. This pass recorded the REAL
game instead (a practice match from the menu, one turn each, a Bloom painted by finger; the page's
own audio output captured in Chromium, every cue logged with its time). What that showed:

| Found in the recording | What it was | Now |
| --- | --- | --- |
| The ceremony was silent for 4 of its 5 seconds | only two deal ticks, a tick at the lock, one pat | a sound for every movement (below) |
| Painting a Bloom replayed the tile's landing note on every hex | `drawTick` called `sound.grow` (the same low note 5 times, then 5 more as it landed) | `paint`: a light glass tap, one step of the key up per hex; the wood is the landing |
| My own throw was silent | only the opponent's branch of the discard step called `sound.throw` | a light flick as my card leaves, the pile pat on the catch |
| "Take the lead" chimed on the first tile of every match | 1-0 counted as taking the lead | only when the lead is taken FROM them (they have scored) |
| The first turn's ring played on top of the deal | announced as the deal started | scheduled after the last card; none when they start (the ceremony said so) |
| On a phone speaker the low sounds were mostly their attack | measured through a small-speaker model (nothing much below 420 Hz): tile notes 1-4 lost 6-10 dB, the pile pat 12-14, the Bomb 12, the cut on me 17 | re-voiced: every sound loses at most 6 dB, any single note at most 5 (a test holds it) |

**The ceremony.** `player/starter-ritual.ts` now announces each physical movement as it starts
(`onBeat(beat, ms)`, with that movement's own length at the current Speed). The page hands the beat to
`sound.ritual`, which places the sound inside the movement on the audio clock, where the eye sees the
contact. So the sounds stay with the motion at slow, normal and fast.

| Movement | Sound | Placed |
| --- | --- | --- |
| the deck arrives | `deck-down`: the pack set down on felt | as it settles (46% of the flight) |
| the cut | `deck-cut`: a short slide of card on card | at once |
| the riffle | `riffle`: nine cards let go, alternating packets, 13 ms apart like the cards on screen, then their soft landings | as the first card lifts |
| the square-up | `deck-square`: two soft taps | as the stack closes |
| two cards dealt | the draw sound, mine then theirs (duller) | as each leaves the deck |
| the cards turn over | `flip`: edge lift, turn, face pats down (the pair) | as the faces come round |
| the higher card lifts | `start`: the first two notes of the motif, asked as a question; the win answers with all four. Theirs: duller | at once |
| the cards are gathered | `deck-cut`, then `deck-square` | slide, then the pat as they arrive |
| the mark rises | `rise`: a soft swell with no attack | at once; the lock ends it |
| the hex seats | `lock`: a small wood click with one glass note | on the ceremony's own lock |
| the deck files to the pile | `stream`: nine soft edges closing up | as the first card leaves |
| it lands | `deck-down` again, a touch heavier | on arrival, with the pile's thud |

The shuffle is made from the owner's own card flicks (real cards), a few ms each, never the long
shuffle take he ruled out. None is longer than 0.45 s. The reduced and the skipped ceremony announce
no beats (nothing moves, nothing sounds).

**The room.** `ROOM` in `web/src/ui/recorded.ts`: one short dark room (0.42 s, five early reflections,
stereo, low-passed at 3.6 kHz, high-passed at 260 Hz) shared by everything on the table. It is a SEND
beside the dry sound (`room` on a voice: tiles and Bloom notes 0.45-0.5, glass 0.3-0.4, cards 0.12,
keys and picks 0 because they are the device, not the table). The tail rings on under the next sound,
so a run of tiles overlaps the way a played instrument does instead of each note being cut dead. One
convolver, built on first use; nothing runs while nothing plays.

**Phones first.** The foundry measures every sound through `phone()` and writes `phone_loss_db` (and
`phone_loss_notes` for the note sets) into the manifest; `web/tests/sound-table.test.ts` holds the
limits. The wood bar carries more of its octave and twelfth the lower the note is (the ear still hears
the low note; the phone has something to play) and its mallet is softer on low notes, so a phone plays
the note, never a scratch. The pile pat, the cuts, the Bomb, the Blast and the "no" got a body above
400 Hz the same way.

**Alignment checked against the motion.** A landing tile reaches full size about 55 ms into its
animation (the easing is steep), so its note at the start of the animation is on the tile once a
device's own output delay is added: not moved. The deal's cards sound at 82% of each card's flight
(the landing). The ceremony is on its own beats.

**Budget:** 58 files, 394 kB. The test ceiling moved to 64 files / 440 kB on the owner's "every small
movement ... should have a sound".

Checked: the recordings above (every cue's name and time read from the real page; the three scenes
were cut into one file for the owner); unit tests for every item in the table. Not checked: by ear
(the agent cannot hear); on a real iPhone or Android phone (the phone figures come from a model, not
a phone); the ceremony at Slow and Fast speed by eye (it is driven by the same lengths as the motion).
Still silent on purpose or not yet done: the board rising into place at the start of a match, the
hand re-sorting, the result plate's count, the planet (Territory) beyond its keys.

## The final pass: less at once, real cards, tails (2026-12-02)

The owner, after playing the pass above: "direction is good but a bit chaotic. shuffling should sound
more like shuffling, cards more like cards etc. on ritual there is a lot going on, simplify a bit, and
make sure big sounds have a nice tail."

**Why it was chaotic, and what changed.**

- *Every new sound chopped the last one.* The engine held one sound at a time and cut it in 8 ms, so a
  Bloom's ring was cut by the lead chime, a cut's body by its own count, a win by the first coin. Now
  there is ONE SOUND PER LAYER (`RELEASE` in `web/src/ui/recorded.ts`): a new sound takes over from the
  one ringing on its own layer or a quieter one, with a release (70 ms; 220 ms from one Moment to the
  next) instead of a chop, and it never stops a louder layer. A key or a tile under a win leaves the
  win ringing.
- *Small extras talked over big sounds.* The lead chime now `yields`: it stays silent while a big
  Moment (a Bloom's ring, a win, the Bomb) is less than 1.6 s old. The extra flick at the start of my
  throw is gone; the pat on the catch stays.
- *The ceremony had fourteen sounds in five seconds.* It has six kinds now: the deck set down; ONE
  shuffle; a card to each player; the turn-over; who starts; the mark rising into its lock (and the
  deck landing on the pile). The riffle and the square-up are inside the shuffle; the gather and the
  stream to the pile are decided silences (`sound-moments.ts`).

**Shuffling sounds like shuffling.** `shuffle.mp3` is 0.70 s of the owner's own riffle-shuffle
recording (`card_shuffle_01`). 96% of that take's energy was hand rumble under 300 Hz; with it removed
what is left is the cards: the riffle swelling as the packets weave, then the taps of the deck being
squared. It starts on the ceremony's cut and is played faster or slower with the ceremony's speed, so
it stays on the cards at Slow and Fast. The whole two-second take is still unused, as he asked on
2026-12-01; this is a short piece of it, used once per match.

**Cards sound like cards.** Every card sound (pick, draw, deal, throw, turn-over) is now one of the
owner's real card flicks from the instant the card really moves, at its natural length (a card takes
60 to 100 ms to speak). The earlier set used 28 ms slices under generated noise, and one of its four
sources was almost all rumble. Four different real flicks make the near-twins.

**Big sounds have a tail.** Two things: the big sounds' own rings are longer (a Bloom's ring 0.8 →
1.3 s, the grand ring 1.2 → 1.5 s, the Bomb's plate 0.6 → 1.1 s, the lock and the top-rank tile ring
on), and they are sent to THE TAIL (`HALL`): a second, longer, darker space (1.5 s, no early
reflections, a slow start, darker as it fades, stereo) that only the big sounds reach (`tail` on a
voice). With the layer rule above nothing small cuts it off. Measured in the real game's output: the
Blast, a win and the grand Bloom ring now take about 1.4 to 1.6 s to fall 40 dB.

**Budget:** 55 files, 417 kB (ceiling 64 / 440).

Checked: recorded from the real page again (two match starts, a turn each, a painted five-tile Bloom,
and the Blast, Bomb, Huge cut and win through the real sound gate); the ceremony's sound list read
from the page (nine events, was fourteen); tail lengths measured from that recording; unit tests
rewritten for the owner's rule changes (one sound per layer replaces "new one cuts the old"; the
ceremony's quiet movements; the real shuffle). Not checked: by ear; on a real phone; the ceremony at
Slow and Fast by eye.

## Playful sound, and the generated sounds quieter (2026-12-02)

The owner: "make the bloom sounds more unpredictable: 50% of times how it is, but 50% the notes are
randomised so they're creating different melodies. find another 3 tricks how to make the whole sound
system a bit more creative and fun and apply" and "all the synth sounds you creating are good - but
all of them have to be quieter".

All of it is in `web/src/logic/sound-play.ts`: pure, and decided by the game itself (the match's seed,
the turn, the player), never by the browser's dice. To the player it is a surprise; the same Bloom
always replays with the same tune, and every result is a step of the key, so it is always in tune.
This replaces his rule of 2026-11-05 that a Bloom's tiles only ever count up the key.

- **A Bloom's tune.** Half of all Blooms climb the key as before (0 1 2 3 4). The other half play a
  tune of their own: a short walk through the key that falls as well as rises, never repeats a note,
  and always ends on its highest note so the ring resolves upward (for example 2 5 6 5 7, or
  5 4 2 1 6). The opponent's Blooms have tunes too, duller.
- **Trick 1: the sketch hums the tune.** While a Bloom is being painted, each hex's light glass tap is
  that Bloom's own note, so the tune is heard once as a sketch and then again in wood as it lands.
- **Trick 2: a count is a little figure.** Seeds are counted two notes up, one back (0 2 1 3 2 4 ...)
  instead of up a ladder.
- **Trick 3: a gold hex answers with one of three figures, in turn:** one tap, two rising notes, three
  rising notes, each ending on the top note. The sparkle now rides over the tile's own note (`over`
  on a voice) instead of taking it over.

**The generated sounds are 5 dB quieter.** `SYNTH_TRIM = -5.0` in the foundry: everything made in code
(wood, glass, metal, the hits, the motifs) comes down together; the owner's own recordings (keys,
picks, cards, the shuffle, the coins) stay where they were. The big moments now sit about 5 dB over a
key click (they were about 12). One number to move if it should be more or less.

Checked: unit tests for each (the tune's shape over 400 keys, about half plain; the figures; the
levels in the manifest); a plain Bloom and a Bloom with a tune recorded from the real page, its paint
taps and its tiles playing the same notes. Not checked: by ear; on a real phone.

## Sound is ON for players (2026-12-02)

The owner, after the final pass: "Cool promote", and asked what players should hear: "Sound on for
players". This ends the rule in "Sound is still OFF for players" above.

- `SOUND_REMOVED = false` (`web/src/ui/sound.ts`): the menu's sound key and the Settings sound rows are
  back on every address. `?sound=debug` and `?sound=lab` stay test-copy only.
- **On by default** (`DEFAULT_SETTINGS.sound = true`). Sound had been off by default since 2026-11-05
  and removed since 2026-11-18, so a saved "off" from before today was the default of its day, never a
  choice. Only a choice made SINCE counts: the sound key and the Settings switch stamp the moment
  (`soundChosenAt`, `chooseSound`), and `parseSettings` keeps a saved choice only when its stamp is on
  or after `SOUND_SINCE`. Everyone else gets the new default.
- **Accounts.** The same rule in `web/src/accounts/prefs-sync.ts`: an account's stored sound value
  from before the rework does not switch a device off, a device never sends the default as if it were
  a choice, and a choice made since follows the account to the other devices with its time. No server
  change: the server already stores a time with every setting.
- **Haptics follow sound for everyone** (the owner's rule of 2026-12-01: "only when sound is on"). A
  player who turns sound off no longer gets vibration.
- **The warm-up waits for the first reveal.** With sound on, every visit decodes the six small key
  takes before the first tap. That now starts after the page's own `futasaku:startup-visible`, never
  during it (Safari has no idle callback and used to start it at 1.2 s, while the planet and the menu
  are composed). The rest of the set (55 files, 417 kB) is fetched after the first tap, as before.
- **iPhone:** the audio session is still `ambient`: the phone's silent switch mutes the game, and it
  does not stop the player's own music. Unchanged; the owner has not asked for otherwise.

Checked: unit tests for the default, the saved choice, the Lab recipes and the account sync (old
"off" ignored, a new "off" crossing devices); a real page at the plain address with nothing saved.
Not checked: by ear; on a real phone; an existing player's real saved settings on a real device.

## Ten fixes after the full audit (2026-12-12)

The owner, after reading the ten findings of the audit made with the music work: "Fix all 10. Find
the best solutions." The findings, the measurements and what was done to each are in
[`docs/look/MUSIC-ENGINE.md`](../MUSIC-ENGINE.md) ("The game's sound effects: ten improvements" and "The
ten, fixed"). What changes for the rules written in this file:

- **Rotation is now also a hand.** The owner's rule of 2026-12-01 (near-twins in turn for the
  sounds used often) stands. On top of it the nine most frequent voices vary a little in level and
  brightness from play to play (`VARY`), by play count: never the pitch, never a random pick, and a
  replay is identical to the first play.
- **The phone rule is measured as played** (three semitones down): `phone_loss_played_db`.
- **The "no"** is still the one dull double knock, never a buzzer; it is as loud as a key now and
  its second knock is a third lower.
- **Close, done and the online "no" are wired**; the palette has no sound without a caller.
- **57 files, 431 kB** (was 55 and 417; the limit of 2026-12-02 is 64 and 440).
