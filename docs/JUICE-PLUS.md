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
