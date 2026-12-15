# The juice pass after 1.0 (owner, 2026-12-15)

Owner: "Is there 15 points you'd do to improve juice and interaction levels?" → "Make sure everything
what we have is locked in as 1.0 etc etc and work on those 15 on /test --- take your time, take each
as a big project, it's okay if this pass takes 2 days in total".

- **1.0 is locked**: branch `release/futasaku-1.0` (docs/RELEASE-FLOW.md).
- **One switch**: `juicePlusOn()` in `web/src/juice-plus/switch.ts`. It is on for /test and off on live
  (`JUICE_PLUS_LIVE = false`), pinned by `web/tests/test-only-route.test.ts`. Every addition below asks
  it, so live keeps the 1.0 feel until the owner says otherwise.
- **The same contract as the two passes before it** (`FLOURISH` and `JUICE` in
  `web/src/logic/flourish.ts`; docs/PERFORMANCE-RELIABILITY-2026-11.md):
  - Every effect is finite and changes only transform and opacity.
  - Nothing plays with Reduce motion or with Speed off.
  - No pinned duration (`PINNED`) grows, and nothing new runs while the game is at rest.
  - Haptics stay LIGHT AND RARE (owner, 2026-11-05): each pulse lasts at most 24 ms, and each pattern
    is under a quarter second.
  - Sounds are rows in `PALETTE` (`web/src/ui/recorded.ts`) plus `SOUND_MOMENTS`.

## What the audit found before building

The 15 ideas came from memory of the game. Before building, a code audit checked each one against
what is already there. Six were largely built already by Juice pass 2 or the Flourish pass:

- the result count-up and winner pop
- the cut ripple ring by ring
- the hit-stop beat
- the turn glow across the hand
- the home's tremble when it is in danger
- the seed flight to the wallet

Two of those are owner decisions that must not be undone:

- The danger ring was removed on 2026-11-14 and only the tremble was kept, so no new danger warning
  is added.
- "Selection never flies the camera" (owner, 2026-11-02), so the Planet gets no camera nudge.

So those slots go to real gaps found by the same audit. Each one is a project of its own: tests first,
then before-and-after video on the phone sizes, then a motion-cost measurement.

| # | Project | What is there today | What this pass adds |
| --- | --- | --- | --- |
| 1 | **iPhone and Android app haptics** | iPhone browsers cannot vibrate; `@capacitor/haptics` is not installed | the app routes `vibrate()` to the native engine, mapped to impact styles (light / medium / heavy, selection, success / warning) |
| 2 | **Haptics obey their rules everywhere** | online invitations buzz around the sound gate (`online/live/mount.ts`); the juice budget's big pattern has a 30 ms pulse | both go through the one gate and the 24 ms rule; the new moments below get their own rows in the table |
| 3 | **Cards and piles answer the touch with sound** | they press down visually, silently | a soft card "pick" on touch-down; the Draw and Throw piles tap |
| 4 | **A wrong drop answers back** | the card flies home with no sound, buzz or shake | releasing on an illegal hex gives a small shake of the card, the "no" sound and a light buzz; releasing off the board stays silent, because it is a cancel |
| 5 | **Preview while dragging** | during a drag only legal targets light; the cut preview shows only for a tapped card | hovering a legal hex shows the same ghosts and cut marks a tap would |
| 6 | **The drop lands from the finger** | a dragged Grow drops its ghost and the stone appears in place | the card flies the last bit from the finger into the hex and settles with the landing already there |
| 7 | **Good moves in a row build up** | no combo across moves; `pitchLadder` is written and never called | consecutive scoring moves of yours raise the landing and cut sounds a step, capped, reset by a quiet move |
| 8 | **Bloom painting plays a scale** | each painted hex buzzes 6 ms in silence | each hex of a Bloom shape plays the next note up; finishing the shape resolves it |
| 9 | **The score count-up ticks** | the finish count runs silently | soft ticks under the count, thinned out, with the winner's number landing on the existing sting |
| 10 | **The opponent's turn breathes** | the LED shows WAIT and the seat lifts once (`tell`) | while a bot or a remote player takes longer than a beat, the opponent's card backs settle once (finite, no loop) |
| 11 | **Your turn arrives in the hand** | a glow wave runs across the fan | the playable cards also rise a hair in the same wave; unplayable ones stay down |
| 12 | **Planet growth is felt** | rings and a CSS spark, with no sound and no buzz | a growth sound and a light buzz on your own grow (no camera move) |
| 13 | **Lead change lands harder** | the display flourish and the `lead` sound | the score that takes the lead pops on the scoreboard at the same beat |
| 14 | **Last cards of the deck build tension** | the last 3 draws land heavier, plus the `finalTurns` tap | the pile meter's last numbers tick louder and the final draw gives a small buzz |
| 15 | **Seeds land where you can see them** | the seed flies only when the wallet is on screen | when it is not on screen, the Seeds line itself catches the seed with a pop |

The record of each project (what changed, the tests, the measured cost) is added under its row
heading below as it lands.

## Records

### 5. Preview while dragging (done)
- `web/src/juice-plus/drag-preview.ts`: the hovered move comes from `resolveDrag`, the same function a
  release commits through, then `previewMove` draws its ghosts and cut marks
  (`web/src/app/match-render.ts`, only when `juicePlusOn()`).
- Test `web/tests/juice-drag-preview.test.ts`: over every hex of four mid-game positions and every
  hand card, the preview equals the preview of the move a release would commit, or is empty when the
  release would not play a Grow. It also checks the view is never changed.
- Cost: one simulation when the finger enters a new hex, at most 4.2 ms on this machine
  (`.tmp-probe/pv-bench.ts`, 381 hovers). It is remembered for the same hex, so repaints during one
  hover cost nothing. Nothing runs per pointer move.
- Seen: holding a card over a legal hex on /test shows its ghost tile with its new strength; the live
  path shows no ghost (`.tmp-probe/juice-drag.ts`, 390×844).

### 1. iPhone and Android app haptics (done)
- `web/src/juice-plus/native-haptics.ts`: in the app shells, `vibrate()` plays the pattern on
  Capacitor Haptics, one tap per pulse at its offset (≤ 8 ms light, ≤ 16 ms medium, longer heavy).
  `canBuzz()` lets the Vibration switch and the match keys offer it there, where browsers can't.
- `apps/shell`: `@capacitor/haptics` 9.0.0 added and synced (Android Gradle and the iOS package). A
  test app build needs `VITE_JUICE_PLUS=1` (apps/shell/README.md).
- Test `web/tests/juice-native-haptics.test.ts`.

### 2. Haptics obey their rules everywhere (done)
- `web/src/juice-plus/haptic-rules.ts`: on /test every pattern goes through `lightPattern` (pulses ≤ 24 ms,
  whole pattern < 250 ms, never ending on a pause). The Big cut's `[30, 40, 60]` becomes `[24, 40, 24]`.
- Live duel invitations (`online/live/mount.ts`) now buzz through the one `vibrate()` door on /test.
- Test `web/tests/juice-haptic-rules.test.ts`.

### 3. Cards and piles answer the touch with sound (done)
- `web/src/juice-plus/touch-sound.ts`: a soft card pick on touch-down (cards that can move now), a
  quieter tap for your piles; the select sound right after is skipped (450 ms), so one touch is one sound.
- Rows `card.touch`, `pile.touch`. Test `web/tests/juice-touch-sound.test.ts`.
- Seen: touching a card plays one sound on /test; the live path stays silent as before.

### 4. A wrong drop answers back (done)
- `web/src/juice-plus/refused-drop.ts`: a release on a hex that takes nothing shakes the card (5 px,
  150 ms), plays the existing "no" sound and one 12 ms buzz, then flies home. Off the board stays silent.
- Seen: /test logs `snap` (the "no" cue) and one flyer; the live path logs neither
  (`.tmp-probe/juice-drag.ts MODE=refuse`). Test `web/tests/juice-refused-drop.test.ts`.

### 6. The drop lands from the finger (done)
- `web/src/juice-plus/drop-landing.ts`: when a dragged single-card Grow commits, a copy of the released
  ghost flies the last 140 ms into its hex, sized to the hex about the ghost's own origin (corrected
  so it lands centred) and fading while the tile's landing plays. Moves that still ask to confirm,
  Reduce motion and Speed off keep today's behaviour. `ui/drag-layer.ts` offers it through `land`.
- Seen: on /test one landing flight right after the drop, gone by 450 ms; on the live path none.
  Test `web/tests/juice-drop-landing.test.ts`.

### 7. Good moves in a row build up (done)
- `web/src/juice-plus/combo.ts`: your consecutive scoring turns add a separate rising note after the
  landing or cut (level 2 to 4). DECISION: a separate note, so the landing's own pitch still equals the
  card value (the sound rule). A quiet move resets it. Row `combo.step`. Test `web/tests/juice-combo.test.ts`.

### 8. Bloom painting plays a scale (done)
- The per-hex notes already existed. This adds the resolve: finishing the shape plays a note two steps
  above the last and the Bloom-finish buzz (`web/src/juice-plus/paint-resolve.ts`). Row
  `bloom.paint-done`. Test `web/tests/juice-paint-resolve.test.ts`.

### 9. The score count-up ticks (done)
- `web/src/juice-plus/count-ticks.ts`: soft ticks (gain 0.45) under the finish count, at least 80 ms
  apart, at most 9, pitched by the shown total. DECISION: live keeps its decided silence
  (`result.score-count`, "the motif owns that second"); the ticks are /test only, for the owner's ear.
- Seen: a full practice match on /test logged `count` ticks at 0.45; the live path logged none
  (`.tmp-probe/juice-count.ts`). Test `web/tests/juice-count-ticks.test.ts`.

### 10. The opponent's turn breathes (done)
- The opponent's cards are never on screen, so the sign of life is their home tile. DECISION: when
  their turn runs past 1.4 s, their home settles once (1.5 px down and back over 1 s). One one-shot timer
  per turn, never a loop, nothing with motion off or the page hidden (`juice-plus/opponent-breath.ts`,
  fed by the turn rim's one answer). Test `web/tests/juice-opponent-breath.test.ts`.
- Seen: one breath on a slow bot turn on /test, none on the live path.

### 11. Your turn arrives in the hand (done)
- `web/src/juice-plus/hand-rise.ts`: the first time a turn shows playable cards (after the draw, so
  `app/hand.ts`, not the turn glow: at the glow the turn is still drawing and nothing is playable,
  measured), they rise 3 px on the glow wave's beats inside its 900 ms; the rest stay down. A Web Animation on `translate`, added on top of a press, because
  a CSS animation would replace the idle breath. Test `web/tests/juice-hand-rise.test.ts`.
- Seen: 8 cards rose after the first draw on /test, none on the live path (`.tmp-probe/juice-feel.ts`).

### 12. Planet growth is felt (done)
- Your own grow (tile bar, and the finish card's planet when its flight lands) plays the landing wood
  at a bright note and a 12 ms buzz. The Planet code has no Vibration setting, so the page's cue hook
  pairs the buzz (`CUE_BUZZ`). The `planet.grow` row is wired. No camera move.
  Test `web/tests/juice-planet-grow.test.ts`.

### 13. Lead change lands harder (done)
- The score that takes the lead pops bigger (1.22, 280 ms) on the existing score click, in the same beat
  as the display's flourish (`juice-plus/lead-pop.ts`). Test `web/tests/juice-lead-pop.test.ts`.

### 14. Last cards of the deck build tension (done)
- The pile meter's last numbers tick louder and higher (3, 2, then the empty deck), with a 10 ms buzz
  on the final draw. DECISION: the `closing` voice, because the `timer` voice ignores pitch steps.
  Row `deck.last-ticks`. Test `web/tests/juice-deck-tension.test.ts`.

### 15. Seeds land where you can see them (done)
- With no wallet in sight (absent, hidden or off screen), one seed drops into the Seeds line's emblem
  and the line pops once (`juice-plus/seed-catch.ts`). With a visible wallet the flight is unchanged.
  Test `web/tests/juice-seed-catch.test.ts`.
