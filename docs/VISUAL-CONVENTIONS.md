# FUTASAKU visual conventions

Current shared finish, 28 October 2026. Applies to future UI work and to the five changes in this pass.

- **Logo:** use the owner-approved primary vector through the shared branding helpers. Preserve
  its proportions and the existing surface alignment. See [BRAND.md](look/BRAND.md) for the master,
  generated app icons, card stamp, email and replay/export usage.

- **Controls:** use the existing native button/hardware classes. A press uses the delegated native depth
  (`logic/press.ts`); the shared surface finish answers over `--ix-press` (90ms). Keep 44px hit
  areas, visible keyboard focus and existing disabled-state behavior. Account and chat keys share
  this response through `web/src/ui/instrument.css`.
- **Panels:** use `enterSurface`/`exitSurface` from `web/src/ui/interface-motion.ts`. Shared open/close
  durations are 150/100ms with 4px entrance travel, .996 start scale and only .05% settling overshoot.
  Inputs become available immediately; exiting surfaces become inert immediately. Reopen interrupts
  the existing exit. Match chat uses the same duration constants. Do not animate gameplay with these.
- **Glass:** reuse `--dark-glass` and `--dark-glass-blur`, preserving documented feature-specific
  readability adjustments (such as the weaker match-chat blur). Do not add blur layers for decoration.
- **Timer:** the seven-segment counter shares the LED's smoked glass and ink palette, with no
  dot-matrix background. Keep the time separator. The display's reflected light fades across the
  timer's upper lip; it must not wash over the whole timer face.
- **Type:** use existing display/UI fonts. Small transcript metadata and quiet status text use
  `--instrument-label-size` (.6875rem), `--instrument-tracking` (.08em) and `--instrument-muted`.
  Keep body text/board digits in their existing hierarchy and support Large Text.
- **Selection:** preserve the existing card fan/lift and legal/illegal states. The selected card's
  single ivory outline uses `--instrument-selection`; other playable cards step back to .82 opacity.
  Disabled cards and tutorial targets keep their existing stronger meanings. No new render loop.
- **Territory:** player hues still identify the same players. Existing halos have a lower opacity
  range, the glow filter is narrower and the ownership edge is slightly stronger. No new SVG nodes,
  timers, animations or server changes are introduced by this lighting adjustment.
- **Accessibility/performance:** both OS and in-game reduced motion suppress spatial movement.
  Prefer opacity/transform on finite transitions; never add permanent animation loops or a new
  dependency/subscription for visual polish. Check phone, landscape and desktop screenshots.

## Validation and release

The consistency contract is referenced by AGENTS.md. The existing motion test pins JS/CSS duration
constants; update both deliberately when the owner changes the motion direction. Verify actual
controls and screenshots, including reduced motion and an interrupted close/reopen. Preserve the
Territory v3.4 single-menu layout and existing rules. Daily, engine rules and server deployment are out of scope.

Implementation complete: unified key response, quieter Territory lighting, metadata rhythm,
shared snappy panel timing and selected-card hierarchy. Test/build/release evidence is appended
below after verification. Push through the existing futa0.5-online release workflow; a successful
push alone does not prove the Pages deployment has finished.


## Verification — this pass

- Full `npm run check`: 322 files / 3,257 tests passed; 1 expected failure and 66 optional skips.
- Motion vocabulary contract: 7 checks passed, pinning the revised shared JS/CSS values.
- Territory growth browser suite: 51 checks passed, including the final panel timing and corner alignment.
- Account nickname browser suite passed; Settings visual suite passed 6 viewport/Large Text cases.
- Current lesson layout suite passed 51 checks. Selected-card phone and desktop screenshots were
  inspected: selected outline is ivory at 1px, other playable cards .82 opacity, illegal cards .62.
- Idle-hand performance checks passed geometry, no extra frame-loop, hidden-tab and reduced-motion
  cases. Its final Speed Off assertion fails on both this build and the unchanged `25b683f7` baseline;
  no claim that existing behavior was fixed by this visual pass. No additional animation loop was added.
- Physical phones and hosted production were not tested. GitHub Actions completion requires access
  unavailable in this environment; the normal release workflow runs after the release-branch push.

Images: selected card / phone,
selected card / desktop,
Territory lighting.


## Territory navigation update in this release

One MENU control replaces the four visible corner controls. The drawer contains labelled My land,
Fit map and Chat controls, existing Challenges/Ranking tabs, and contextual grow/sell actions after
a tile is tapped. Chat has a visible Menu return button. Fit resets the whole-map view; pinch and
wheel zoom can continue directly from it. Pinch release cannot select a tile. Horizontal-only wheel
input is ignored. Own land has a stronger ivory perimeter independent of player hue.

The new `territory-menu` browser suite is included in CI. It verifies one map key, labelled utilities,
My land, Fit, wheel zoom, real two-finger CDP touch zoom, tap safety, chat return, 320px fit and landscape
keyboard behavior. Earlier four-corner/Fit-toggle screenshot expectations are superseded by v3.4.


Final single-menu release verification: full check again passed 322 files / 3,257 tests (1 expected
failure, 66 optional skips). Single-menu/gesture suite: 22 checks passed; Territory flow: 52 checks;
Territory resilience passed after the structural update. Pinch was driven through Chromium CDP touch,
not just synthetic DOM events. Narrow 320px and landscape keyboard viewport checks passed. Physical
phone testing remains unverified. All requested implementation is complete; publication is through
normal CI/Pages and its completion is not inferred solely from the git push.

Latest screenshots: one menu and your land,
phone drawer,
desktop drawer.

Final TypeScript, futa04/futa05 production builds and asset-isolation checks passed (102/103 files). No server source, migration or Daily code changed in this pass.

## Quiet interaction contract — 31 October 2026

- The delegated native press (`logic/press.ts`, `data-pressed`) owns physical depth. A CSS `:active`
  fallback must exclude `[data-pressed="true"]`; prefer omitting a local spatial fallback entirely.
  Stacking transform scale and the native scale
  makes apparently identical keys compress differently. Keep existing base positioning transforms.
- A turn handoff uses the existing cockpit pulse and readout; do not restore a second screen overlay.
- Keyboard-facing centred sheets reuse `ui/sheet-viewport.ts`; full game layout continues to use
  `ui/app-viewport.ts`. Safe-area padding and a reduced visual viewport must be accounted for together.
- Decorative acknowledgements belong to an explicit interaction, run once, then release their effect.
  Use the existing shared open/press durations. Reduced motion keeps the settled selected state.
- Navigation memory stores presentation only. Never restore membership, wallet balance, legal moves,
  turn deadlines or any other authoritative gameplay state from it.
- Prefer an existing status lane, an accessible control label, shape/weight or brief light feedback
  over new captions, banners, badges or permanent instructions.

## Piles and strike vocabulary — 1 November 2026

- Bloom-completing Throw piles keep the existing soft cream/gold shadows, with no hard border or
  spread-only contour. Empty Throw sockets use the same `.075 × card width` corner radius as cards.
- Opponent Bomb/Blast cues reuse `replay/strike.ts`: one Bomb card means Bomb, two mean Blast.
  Keep them in the existing effects layer, finite, pointer-transparent and static under reduced
  motion. Fast-forward and abandoned turns must not leave or recreate a cue.
- Draw-pile alignment reserves the settled grid slot and the scaled/breathing pile width before
  approaching the cockpit. Do not cache a smaller, transitioning Grow slot as Draw's final width.
- Replay Close reuses `ICONS.close` and a 44px target; an active video action row replaces its idle
  Share key. Paused boards keep full contrast for reading. Prefer typography and spacing over nested
  panel frames; preserve the Territory YOU highlight and keyboard focus indicators.
- Replay names align to the rendered hex map's outer edges, using the existing board sizing pass.
  When a very short landscape map cannot fit the names and score together, keep the names directly
  outside those same edges. The score stays centred; resize/export layout updates share this rule.

## Windows, and what may not be drawn in them — 2 November 2026

The owner, looking at two windows side by side: *"territory and profile windows dont match really
- we should never use frame contour ... but BOTH (and any other similar) should be using our classic
dark glass window style"*, and *"i also dont like the hairline divisions in profile (and if shows up
anywhere else) - id remove and not add in new windoows iin future"*.

- **One material per window.** Every dialog, sheet and panel uses the game's classic dark glass:
  `--dark-glass` and `--dark-glass-blur` (defined once at the top of `web/src/style.css`, surfaced as
  `web/src/player/glass-surface.ts`). A window that needs a feature-specific readability adjustment
  keeps it and says why in a comment — the match-chat blur is the documented example. There is no
  third material and no per-window tint.
- **Where the browser cannot blur (2026-12-14).** The glass is a 42% tint over a blur and the veil
  darkens the page through the same filter, so a browser with no backdrop blur drew windows whose
  words sat on a sharp, undimmed game. One `@supports not (...)` block beside the tokens in
  `web/src/style.css` gives such a browser nearly solid glass (`--dark-glass` .88) and veils as dark
  as the filtered ones (`--veil-shade`, `--invite-shade`). Use the tokens and a new window gets
  this for nothing (`web/tests/glass-without-blur.test.ts`). It cannot help a browser that says it
  can blur and then does not draw it (headless WebKit on the test machine).
- **Never let a blur be a frame.** A blurring element also becomes the box its absolutely placed
  children are placed in, and stops being one where there is no blur: the Paused window's Close key
  landed beside RESUME. Give the framing element `position: relative` itself.
  `web/e2e/notch-clearance.ts` checks every window (`helpers/blur-frame.ts`).
- **One family of menus (2026-12-22).** Every full-width menu key keeps the main menu's own left and
  right edges, its 50px and its letters, so nothing jumps sideways from one menu to the next: the
  glass is `--menu-glass-w` wide with `--menu-glass-pad` either side. Every window's title is
  `--window-title`, in normal case, on its window's centre line. A grid of tiles fills its rows. A
  two-way selector is made of the slide switch's own slot and cap. `web/e2e/menu-family.ts` measures
  it at 320, 390 and 1440 on both engines: a new menu joins its list.
- **One window head (2026-12-22).** A new window takes its title, its cross and its keys from
  `web/src/ui/window-head.ts` (`windowCss`, `windowHead`): title in the middle in normal case, the cross
  on the right, glass keys at the menu key's height, the page behind veiled (`.scrim`), and never under
  the corner mark. A window that must be answered has no cross. Google's own key keeps its brand look.
- **One name per place (2026-12-22).** A window's title is the word on the key that opens it: Duels,
  Medals, Skins, Ranking. Every window closes from a cross in its top right corner, and its one action
  is a full-width glass key. A chosen tile has one mark, never a frame round a frame.
- **No frame contour.** Do not stroke an outline, inner border or ring around a window to define it.
  A window is separated from the board by its material (blur, depth, shadow) and its position, never
  by a drawn frame. This includes a 1px "instrument" border that follows the window's own edge.
- **No interior hairline dividers.** Do not draw a line between rows or blocks inside a window. Use
  space, type weight and a muted label to show where one block ends and the next begins. This
  applies to list rows, record rows, settings groups and any future list. Replacing a hairline with
  a 1px shadow, a gradient rule or a dotted line is the same divider in a different coat — not a
  fix. If a divider is ever genuinely unavoidable (a dense numeric table where a misread is a
  gameplay error), mark it with a `/* divider-ok: <reason> */` comment at that rule and keep it to
  that one place — that exact marker is what `tests/window-dividers.test.ts` looks for, so prose
  explaining the reason is not enough on its own. The same rule, the marker and the guard are
  stated in `docs/look/UX.md` and `docs/DECISIONS.md`.
- **Buttons wear the game's button, not a frame.** A window's actions reuse the existing ghost /
  primary classes. No border ring of their own, no new button shape per dialog. A window action and
  a menu key of the same rank must look like siblings.
- **Keep the readable exceptions.** A feature-specific opacity change made to fix a real reported
  defect (the Profile plate at `alpha 0.982`, chosen because a bright key bled a band across a row
  through the glass) survives this rule; re-measure that defect before making such a surface
  translucent again.

## The way out is never hidden — 12 December 2026

Owner: "Make sure x button that closes current window is visible on all phones, on iPhone 15 pro it
could be behind the notch and not visible - player is stuck can't go back - should never happen."

- Never cap a window with a bare `100dvh - Npx`. Use `--window-max-h` (a plate that stands on the
  bottom edge) or `--dialog-max-h` (a plate centred on the screen), both in `style.css`. They give
  up the notch, the home bar and, while the corner logo shows, the logo's corner
  (`--window-top-clear`, `player/branding.css`). Without a notch they equal the old 20px / 32px.
- A window that can scroll keeps its Close key in a sticky title bar, or keeps its action row in
  view (the report form on a phone held sideways).
- The corner logo is drawn above every window and takes no taps. Nothing a player must press may sit
  under it.
- A window PLACED BY SCRIPT (the in-match Rules sheet, `player/glass-surface.ts`) asks
  `belowTheMark()` (`player/clear-of-mark.ts`) where to stand: with the phone on its side that sheet
  shared the logo's corner and its Close key was drawn under the logo.
- Proof: `web/e2e/notch-clearance.ts` gives Chromium an iPhone 15 Pro notch (upright: 59px above,
  34px below; on its side: 59px each side, 21px below) and also runs a small phone with no notch
  (360x640). It opens every window the offline game can reach, overfills it, and requires a Close or
  Back key that is inside the safe area, hittable and not under the logo.
  `web/tests/window-safe-area.test.ts` keeps the bare cap out of every stylesheet and
  `web/tests/clear-of-mark.test.ts` pins the script-placed rule. A new window joins that suite.

## Eight details — 13 December 2026

Owner: "Do all 8 of the ideas" (the "Eight details" demo). Each is a small piece of feel with a rule
that keeps it cheap. Proof for all eight, in the built game, on Chromium and the iPhone engine:
`web/e2e/eight-details.ts` and `eight-details-ios.ts` (CI).

1. **A Settings switch is a slide switch** (`style.css`, `.row input[type='checkbox']`): a 52x28 slot,
   a ridged cap that slides 22px, and an amber lamp that lights 110ms after the cap starts and fades
   out slowly. The slot does not change colour: the lamp and the cap's side say on or off.
2. **A two-way selector moves one plate** (`ui/seg.ts`, `.seg[data-plate]`). The buttons are painted
   in place, never rebuilt, so focus stays on the pressed side. Selectors with three or more choices
   keep the old per-button fill.
3. **The turn lamp strikes and leaves an afterglow** (`polish-075.css`): 90ms on when the turn becomes
   mine, the glow a little later (300ms), 460ms off. Opacity only, and nothing with a filter fades:
   the line's halo (a drop-shadow) is off for the whole fade and returns 90ms after the strike.
4. **The Blitz clock ticks with light** (`blitz/timer.ts`, `BLITZ_TICK_GLOW`): a glow behind the digits
   rises and falls in 330ms; the clock never changes size. A segment that goes out fades for 110ms.
5. **Keys are dealt onto a sheet** (`ui/dealt-keys.ts`): a surface names its keys with
   `data-ix-deal="<selector>"` and they arrive one after another, 45ms apart, six at most. Paint only:
   every key is tappable from the first frame.
6. **The Planet's status is on the dot display** (`online/world/status-led.ts`): SCANNING while the
   map loads, NO MAP in red when it cannot be read, with a real 44px Try again key. The sentence is
   still the notice's only text. The blink is a counted CSS animation, so it stops by itself.
7. **One counter for the whole game** (`ui/counter-drum.ts`): a Seeds balance rolls from the old
   number to the new on the pile counter's drum (same beat: `DRUM`). Only wheels whose digit changed
   turn, one face each. `paintSeedBalance` (`online/seed-icon.ts`) is the way to write a balance; the
   host element must be kept between paints.
8. **The grain steps one frame per cut** (`player/atmosphere.ts`, `grainFrameOffset`): when a surface
   arrives the grain's tile moves to a new offset, at most four times a second. It is never animated.

A moving PART of a control (the switch cap, the selector plate) may seat with one small overshoot;
that is a part clicking home, not a surface bouncing. Surfaces (sheets, screens, cards) still never
bounce. With Reduce motion on, none of the eight moves: the new state is simply there.

## Shadow and light — 13 December 2026

Owner: "shadow and light pass ... slight shadow to quite a lot things, slight light on some elements
to make it feel more hardware like and modern ... Smart cheap".

**What the audit found.** The match controls, the Planet's keys, the cards, the piles and the new
Settings switches already read as hardware: they wear the supplied bezel or their own bevels. The
menus and windows did not: a key was a flat patch of glass with a 6% hairline, words sat on it with
no depth, text fields were lighter rectangles, and a few bars ("Your matches", the invite code) had
no finish at all. The whole game also had no single statement of where the light comes from.

**The rule: one lamp, above.** `web/src/ui/light-kit.css` (loaded by `polish-075.css`) says how a
part sits in that light, and a part is one of five things:

- **Raised** (`--lk-raise-1` small parts, `--lk-raise-2` full keys): the top edge catches the light,
  the bottom edge is in shade, the part casts downwards. Every matte key takes it through the one
  existing token `--matte-key-shadow`, so every menu, window, dialog and chat key changed at once.
  A key's body (light spilling down from the top, shade gathering at the bottom) is the gradient
  `--lk-sheen`, not a blurred inner shadow.
- **Pressed** (`--lk-pressed`): only shade, inside. The pressed key and the chosen difficulty.
- **Well** (`--lk-well`): everything you type into is a slot: shade under the top edge, a catch of
  light on the lower lip. Invite code, account fields, both chats, feedback.
- **Ink** (`--lk-ink`, `--lk-ink-title`): the word on a key and the title of a window or screen are
  printed: a hair of shade below them.
- **Lamp** (`--lk-lamp`): words that are a light already (whose turn it is, on the pause window)
  glow in their own colour; the "something is waiting" dot is a small lit lens.

**What may not be done with it.**

- **A window gets nothing.** The glass keeps its one soft shadow and no edge ("No frame contour",
  above). The kit never names a window; the test checks that.
- **Only the off-white, and only slightly.** An edge catches at most 12% of the lamp's `250, 231, 200`; the
  sheen starts at no more than 9%.
- **Still pictures only.** No filter, no blur layer, no animation or transition, no `:has()`, no new
  element, picture or pseudo-element, nothing softer than 12px, no blurred inner shadow on a raised
  part. It sets `box-shadow` and `text-shadow` and nothing else, so nothing moves or changes size.
- **New parts take a token.** A new key, field or title uses one of the five; it does not write its
  own shadow. The match controls and the Planet's keys keep their supplied hardware and are the
  reference, not a target.

Proof: `web/tests/light-kit.test.ts` (the kit's own text) and `web/e2e/light-kit.ts` (the built
game, CI; also run on the iPhone engine with `PW_ENGINE=webkit`). Paint cost against the old finish
is recorded in `docs/PERFORMANCE-RELIABILITY-2026-11.md`.

### Cards under the same lamp (17 December 2026, AAA items 3-5)

Before this the hand's cards were lit from the top left (a rim on the top and left edges, a shadow
thrown down and to the right) while the playable and throw-step cards, every key and every pile cast
straight down: two lamps in one picture. `web/src/ui/card-light.css` (loaded by `polish-075.css`, so
the live game only) puts the cards under the one lamp:

- **At rest** a card's top edge catches the off-white (`inset 0 1px 0`, as strong as the material's
  own rim token), its bottom lip is in shade (`inset 0 -1.5px 0`) and it casts a short shadow
  straight down. Same for the picked card, the lesson's target card and a Bomb card that is ready;
  their own glows stay, centred. No layer of any card's shadow moves sideways.
- **A picked card leaves a shadow on the table.** Each hand card carries one quiet layer,
  `span.card-light` (made once, when the card is made: `addCardLight` in `web/src/ui/card-light.ts`).
  Its `::before` is a far shadow sized from the card's own lift (`--lift`: a light card rises 22px and
  throws a wider, softer shadow than a heavy one at 16px; the phone fan's 10px lift scales it by
  10/22). It is painted once and only its OPACITY moves, on the card's own lift curve (.18s; the
  phone fan's `--ix-open`). Box-shadow is never transitioned.
- **The foil catches the mouse.** The layer's `::after` is a faint diagonal band (never more than 14%
  of the off-white) that sits where the mouse is on the card. It is built and shown only for a
  real mouse (`(hover: hover) and (pointer: fine)`; a touch screen's hand never carries it), follows the hand's existing mouse-only tilt handler
  (`--sheen-x`/`--sheen-y` in `web/src/app/menu-keys.ts`), fades by opacity, and is gone under
  reduced motion. No blend mode, no filter.

Proof: `web/tests/card-light.test.ts` (the file's own rules, the layer's one call site, the sheen's
mouse-only handler) and the light census in the built game: 0 sideways shadow layers on the hand at
rest and with a card picked, desktop and phone, Chromium and the iPhone engine.

### A plant home sways once (17 December 2026, AAA item 8)

When a tile lands right next to a home that is a plant (Garden and Sakura trees, Cap mushrooms), the
plant leans once away from it, gives a hair back and is still (`web/src/logic/home-sway.ts`). Rules
for anything that joins it:

- **A lean from the base, never a turn.** The sway is a `skewX` about the bottom of the home's hex,
  the same gesture as the grass (`amb-sway`) and the terrarium moss (`tr-sway`): the ground stays
  planted and only the top moves. A rotation would tip the hex ground with it.
- **Its own wrapper.** The landmark is `g.landmark > g.lm-handoff > g.lm-sway > g.lm-art`. The sway
  animates only `.lm-sway`; the turn beat keeps `.lm-handoff`, the tremble `.lm-art`, the joined
  breath the picture. None of them shares a transform or a pivot.
- **Inside the beat.** It starts as the tile arrives and ends before the grow step does; it never
  lengthens a move. Once per home per step, a new sway replaces one still running, nothing loops.
- **Rigid homes stay still.** Volcano, whirlpool, reactor, dune and void do not sway.

### The Planet's sun is the player's clock (17 December 2026, AAA item 6)

The Planet is lit by one sun, and it belongs to the ground: when the camera looks straight down at
your land (the pose the window lands on), the sun stands where your local hour puts it
(`web/src/sphere/sun.ts`). Rules for anything that draws on the Planet:

- **One sun, one place.** Shaders read it from the `uSun` uniform and light with the shared
  `sunlight()` (`SUN_GLSL`). No shader keeps a sun direction of its own; the ground, the overhang
  and the homes light the same way, so the art carries on across a tile's edge.
- **Lit once per corner, not per pixel.** `sunlight()` runs in the vertex shaders (ground, overhang,
  homes) and the result is carried across the tile; the light barely changes over one tile, so the
  picture is the same. The chamfer's sun direction across the screen is worked out once per frame
  (`sunFlat`, the `uSunFlat` uniform). Lighting every pixel was measured first and cost about one
  frame step on the slow (software) graphics path; do not move it back into the pixel shader.
- **Noon is the old light.** At noon over your land the sun stands exactly where the old fixed light
  stood (the picture matches it to within a few shades at the far dusk edge, from the per-corner
  lighting). Full day (the sun well up) is the old grey ramp, unchanged; only the evening gold and
  the night's moonlight are new.
- **Night stays readable.** The night side is moonlit (cool, at least about 0.3 of full light), never
  the old near-black, and owned ground keeps its faint glow there. Brightness never rises toward the
  dark: no bright line at dusk.
- **Behind the menu it is a backdrop.** The menu's globe is lit as your land is lit right now, from
  the view; in the window the light stays on the ground. The flight between them hands one over to
  the other over its own length, so nothing jumps.
- **It never asks for a frame.** The hour is read on frames the planet already draws. A resting
  planet stays at rest; the light catches up on the next frame anything else asks for.
- **Browser checks see the old light** unless they ask (`?sun=HH`, `?sun=clock`), so pixel checks
  read the same at any time of day. The Content Studio and the Art Lab keep the fixed light.

## Faders — 13 December 2026

Owner: "Sound and music should be faders in settings in style of toggles, so people can adjust
levels of music and sound fx."

- **A fader is the slide switch made long** (`web/src/ui/fader.ts`, `fader.css`): the same dark slot
  (28px high, 148px long), the same ridged 24x22 cap, the same amber lamp. The lamp is one strip from
  the slot's left end to the middle of the cap, so its length is the level. All the way down is off,
  and the lamp goes dark. `web/tests/fader.test.ts` keeps the two controls alike.
- **The cap is a real range input's thumb.** Dragging, the arrow keys (steps of 5) and what a screen
  reader says ("60%", "Off") are the browser's own. The input is 44px tall for a thumb, taller than
  the slot it draws in, and takes sideways drags only (`touch-action: pan-y`), so the sheet still
  scrolls under a finger that starts on it.
- **Sound** (every channel): the fader replaces the Sound switch and the old effects slider. The
  level is heard while it moves and saved when the player lets go, with one click at that level.
  Down is off; the menu's speaker key turns sound back on at the level it had.
- **Music** (live since 2026-12-13, `web/src/music/mount.ts`): the same fader, with its own remembered level.
  A player who had the old Music switch on finds it at 60, the loudness it played at. A player who
  has never chosen finds it at 45 and playing (owner, 2026-12-13: "On quietly by default yeah"),
  unless they keep the game's sounds off; one who took it down finds it down.
- **The menu's sound key switches both** (owner, 2026-12-13: "should switch off both fx and music";
  `web/src/player/menu-sound-key.ts`). While anything plays, a press silences the game's sounds and
  the music and both faders go down. Pressed again, it brings back exactly what it silenced, at the
  levels they had. If the player took a fader down themselves in Settings, the key leaves that one
  off.
- **Two faders on the shortest screens** (2026-12-13, when Music went live): on a phone held
  sideways Sound and Music share one line; on a short upright phone (320x568) the "Phone" heading
  goes and the other headings sit closer. Hand side stays in view when Settings opens, and no row
  gives up its touch target (`web/tests/settings-short-screens.test.ts`, `web/e2e/settings-visual.ts`).
- **It rests for free:** no animation, no timer, no blur, no `:has()`. The one easing is the lamp's
  opacity as it goes dark. To add a fader: `mountFader(row, { id, label, level, moved, released })`
  on a `label.row.fader-row` that already holds its name.
- A switch and a fader end on the same line: the switch's right margin is named (3px) because the
  engines' own checkbox margins differ.

Proof in the built game, on Chromium and the iPhone engine: `web/e2e/eight-details.ts` (Sound) and
`web/e2e/music.ts` (Music), with their `-ios` twins.

## Light, not ink — 13 December 2026

Owner: "Red outline around a tile that bomb is about to be used for - and any similar 2d lines ---
looks to cheap - has to be more modern, more elegant", and of the Territory heartbeat: "looks like a
2d snake painted in paint ms".

**The rule.** Nothing on the board is drawn as a flat line of one colour and one width. What the
board points at, and what moves across it, is light: it has a bright side and a quiet side, and it
fades out instead of ending.

**A tile the board points at** (`web/src/ui/tile-cue.ts`, styles in the "TILE CUES" block of
`web/src/player/smart-cockpit-2.css`) wears, in the colour its meaning already had (cream grow,
green strengthen, aqua Bloom, ember take, cut, Bomb and Blast):

- a **well**: colour pooled at the tile's edge and empty in the middle, so the picture and the
  number stay clear;
- a **rim lit from above**: brightest at the top, deeper at the foot, the same lamp as every key
  (Shadow and light, above);
- on the one chosen tile, a **halo** behind it and, when the move destroys what is there, **corner
  brackets** that close in once. "This will be destroyed" is a shape as well as a colour.

The same light is used by: legal tiles, the tile a card is held over, previews, the tiles a cut or a
Blast would take, a Bloom while it is being painted, the Blast's own target (ember, never the
Bloom's aqua, whether it is hovered or carried) and the keyboard's place on the board (a lit rim
with a halo, no dashes).

**What moves** (`web/src/ui/territory-pulse.ts`, `web/src/style.css`): the Territory heartbeat is a
small seed of light with a bright head and a tail that fades to nothing, stretching as it travels
and gathering as it arrives. The idle glint on a tile is a fine four-point sparkle; the Bomb's
ember is a soft mote. None of them has an outline.

**How it stays cheap.**

- The gradients are built once per board (`mountCueDefs`, and one per owner for the heartbeat) and
  handed to the styles by name. A cue is a fill and a stroke on a path that was there already.
- A halo is three stacked strokes. **No filter, no blur, no shadow** on anything on the board.
- Motion is `transform` and `opacity` only, with the same keyframes for every element, so it runs
  off the page; a moving light's colour never changes while it moves.
- New cues take a kind from `tile-cue.ts`; they do not write their own colour or dash.

Dashes are left only where they mean "not yet": the loss badge's ring in the base look and the
first-lesson ring were not restyled in this pass.

Proof: `web/tests/tile-cue.test.ts`, `web/tests/territory-pulse.test.ts`. Cost while waiting is
recorded in `docs/PERFORMANCE-RELIABILITY-2026-11.md`.

## Motion — what the numbers are now

The earlier note in this file (150/100ms, 4px travel, .996 start scale) describes a SHEET's arrival
and is still true for sheets. Screens have their own, larger beat, and the direction carries meaning.
Source of truth is `web/src/ui/interface-motion.ts`:

- `open: 150`, `close: 100`, `travel: 4` (a sheet), `screen: 10` (a whole screen),
  `stagger: 50` (the beat between a screen's body and its own head row), `colourIn: 1000` /
  `colourOut: 300` (the living map's tiles coming up to, and going back down from, their colours),
  `easeOpen` `cubic-bezier(0.22, 1, 0.36, 1)`, `easeClose` `cubic-bezier(0.4, 0, 1, 1)`.
- Depth decides direction: a forward move (menu → PLAY → picker) rises from below, a back move drops
  from above, the board itself never moves, and a boot screen is simply there. A sheet keeps its own
  smaller travel.
- **A surface grows out of the key that opened it** (20 December 2026). PLAY, PLAY ONLINE, Settings
  and every other sheet, the Profile, the sign-in sheets and the report sheet start at `SCREEN_GROW`
  (0.94) of their size, anchored on the centre of the key that was pressed, and fold back into the
  same point when they close. A surface no key on screen opened (the Escape key, a shortcut, the game
  itself, the way back to the sheet below) keeps the rise described above. New surface: after
  `hidden = false` call `if (!growFromKey(el, pressedKey())) enterSurface(el)`, and close it with
  `leaveToKey(el, { onDone })` (`web/src/ui/key-grow.ts`). Never scale the Planet's screen: its tiles
  do not move. `web/e2e/doorways.ts` measures the still point of each grow in both engines (the sign-in sheet and
  the Profile, which need a build with accounts, in `web/e2e/menu-profile.ts`).
- Every arrival is paint only: the screen accepts input on its first frame. Reduced motion skips
  spatial movement entirely — including CSS transitions, which the JS cancels rather than trusting
  a cascade race.
- **Never a filter on an animating element.** A `filter` on a node whose ancestor is animating (or
  on the animating node itself) re-rasterises every frame; that cost was measured and removed twice
  already (the Territory fog, and the surrounded-home glow). Paint the effect instead — a radial
  gradient, a second stroke, a heavier line — or let it live where nothing animates.

## One glass window — 2 November 2026

- **The material.** The classic dark glass is `--dark-glass` (`rgba(8, 10, 10, .42)`) with
  `--dark-glass-blur` (`blur(9px) saturate(1.05)`) from `web/src/style.css` `:root` — the recipe the
  pause plate (`#sheet-menu`) and the Match Intel / lesson window
  (`web/src/player/glass-surface.ts`, `#futasaku-glass`) already share. Its complete finish is that
  file's "NO FRAME AROUND THE GLASS" rule: `border: 0`, the 15px corner and the one soft shadow
  `0 10px 28px rgba(0, 0, 0, .22)`. No outline, no edge highlight, no inset hairline anywhere.
- **Every floating window wears it.** The Territory challenge card — and the 100-Seeds invitation
  that shares `.world-invitation-card` — used to be a material of its own (`#1c211edb`,
  `blur(10px)`, a 1px outline, a 20/80px shadow); the profile sheet's plate was alpha 0.982 with a
  32px corner. Both now read the shared values. `.sheet`'s floating rule no longer declares a corner
  (it was `calc(var(--radius) * 2)` and, on specificity, beat the family rule for every sheet except
  the pause plate).
- **Documented exceptions are density only.** Settings and Tutorial (0.88) and Match Intel (0.86 +
  `blur(16px)`) are READING surfaces: at 42% a lit menu key or the hand's card faces read through
  the words. They keep that density; corner, shadow and edge are the family's, and Match Intel's old
  1px inset hairline is gone.
- **The profile's band is measured, not pinned.** The 0.982 plate existed to stop a bright menu key
  washing the MATCHES WON row. On the rendered pixels at 390x844 the ground now varies 5.96/255
  across that row (0.59 on the opaque plate; 51 in the owner's screenshot). `web/e2e/menu-profile.ts`
  fails above 8/255 and also samples the row's muted label contrast (7.4:1).
- **Action keys draw no ring.** A filled lead key (amber on the challenge card) and a quiet
  transparent second, 10px corner, 44px floor, the delegated press and a 2px ivory
  `:focus-visible` ring. Before this pass those two keys had no app focus style at all — the
  browser's own 3px ring — and a 1px border each.

## Smoothness + efficiency pass — 2 November 2026

Owner: *"run couple extra smoothness checks and smoothness pack … making sure everything appears as
quickly as possible … focus on efficiency and reliability of everything."*

**The product menu paints its finished column before the module runs.** The menu's shape is static
(logo, wordmark, beta line, PLAY, TERRITORY's slot, Settings), so it is now in the built HTML:
`vite.config.ts` fills the beta line from `src/strings.ts`, drops PLAY's `hidden`, and adds
`world-reserved` only when the build has an online endpoint; `style.css` shows the product keys
behind `html.test-typography-v2` and holds TERRITORY's exact 50px slot invisible until
`layoutMenu`. The emblem paints from the same silhouette as a CSS mask (`:has(> svg)` steps the
mask aside when the SVG logo replaces it). Measured at 390x844: PLAY's y is **568.06px before and
after layout** (0.00px shift), and PLAY is visible from the first CSS paint instead of after the
module. A tap that lands in that window is delivered once the module attaches its listener (input
events queue on the busy main thread). No skeleton: the beta line, logo and PLAY are the real ones.
The numerals font and the emblem are preloaded; the two boot modules (branding, board art) now start
their imports together instead of one after the other.

**Never a filter on an animating node — enforced in the four places this pass found.** The idle
hint animated `filter: brightness()` on the hand; the Throw step put `grayscale(.54)` on every card
while the whole hand breathed; the Bloom recipe animated a `drop-shadow` on the always-drifting
combination; and a primary key brightened with `filter` on press/hover. All four now move
opacity/colour/background only. The hand's dimmed cards keep their 0.62 opacity and drop the extra
`filter: saturate(.6)`. The territory heartbeat branch loses its permanent `filter: blur(.8px)`.
Measured on the Throw step at DPR 3: compositor raster **186.9 → 168.6ms per 2.5s** with the
grayscale filter gone (the breathe itself is the larger cost and is kept; it is the owner's cue).

**One animation, one name.** `futa04-hardware-reflect` was defined twice (a key-bezel filter and the
display bloom's opacity); the later definition won, so a major event ran the bloom's opacity on the
key bezel. The key-bezel animation is now `futa04-hardware-reflect-key`.

**Cheap transitions use the shared tokens, not literals.** 150ms states use `--ix-open`, 140ms
uses `--ix-open`, 200/220ms lifts use `--dur-quick`, 300ms cross-fades use `--dur-consequence`, and
120ms proximity uses `--ix-press`. The card lift's private `cubic-bezier(…1.2/1.3)` curves are now
`--ease-settle`; the bespoke curves that remain belong to the board's own choreography (the
starter ritual, the cut, the tutorial curtain), not to a control's lift. Board cut choreography (withering fills, the 2.5s end-game
vignette) keeps its designed timings and is called out here as deliberately not tokenised.

**Two interaction reads moved off the hot path.** A Bloom paint reads the board's screen transform
**once per gesture** (`pointerdown`) instead of once per `pointermove`; the drag ghost uses its
written size instead of `getBoundingClientRect()` on every move, sampling the box only during the
180ms mini/full morph. Both are read-after-write removals in the two loops a finger drives.

**One obvious missing transition.** The finish card's `More` disclosure now fades its extras in on
`--ix-open` (opacity only; the plate's height change is layout and is not animated). Reduced motion
shows them at once.

**Left alone, and why.** `online-css.ts`'s `world-glint` (an 11s infinite filter brightness on every
owned tile) and `world-lamp`'s box-shadow breath are on the Territory map, which a concurrent change
is editing; they are reported, not touched. The race bar's `--share` transition (0.6s, registered
custom property) paints each frame but is the score's only read-out; the hand's 1.35s Throw breath
and the step cue's 260/320/900ms choreography are designed beats. `perf-phone` stays green
(idle: 0 game rAF frames, no paint-property animation; a turn: p95 16.8ms at 4x CPU).

## Connected Territory — November 2026

- Ranking counts the largest side-connected holding, never summed islands. Reuse the server's
  `territory-ranking.ts` calculation and authoritative standings. Profiles show CONNECTED TILES
  and TOTAL TILES; do not add chase sentences or instructional filler to the map's submenus.
- The colour key is one solid droplet in the player's resolved ground colour. Preserve the existing
  podium/swords/chat/medal vocabulary, 44px keys and shared motion tokens.
- Whole-map zoom fits the actual panel crop, independently of the readable default and zoom-in
  floor. Deliberate input after rotation starts from the drawn camera; ordinary menu navigation
  preserves the shared camera. Sea taps never select a nearest distant tile.
- Build atmosphere from existing light, vignette, panel lip, ownership tint and the global grain.
  Do not add decorative blur layers or idle loops. Selection never flies the camera to a tile.
- The software-browser 3,000-cell overview remains a measured performance limit; the current
  renderer is not certified for 60fps at that density. See `TERRITORY-FINAL-POLISH.md` for evidence.

## Isolated /test/ experiments

The first-experience refinement and Sphere Test use the existing `FEATURES` route/channel gates.
Keep them exclusive to `/test/`; do not change production defaults or the approved real map.
`futa05-test:` saves are separate and experimental campaign results never sync real rewards/progress.
Keep the existing caption, legality, feedback and three-second deliberate-dismissal floor. Legal
gameplay never waits for prose; random taps never acknowledge it. See `FIRST-EXPERIENCE-TEST.md`.

The spherical prototype reuses the real palette, typography, grain and shared micro-motion. It has
only Back, the planet and the existing-colour home key. No toolbar, floating labels, glossy bloom,
idle render loop or backend feature. Reduced motion stays static; raster detail returns at rest.
Treat WebGL fallback, cleanup and device limitations as part of the experience. See `SPHERE-TEST.md`.

## v0.75 refinement

- v0.75 remains the reference. Turn lights follow confirmed turn ownership, independently of
  queued presentation. Amber is `LIGHT_TONES.amber.core`, not a near-white replacement.
- The four experimental worlds were rejected and removed. Classic FUTASAKU art is the only active
  material. The pure owner/environment identity model remains dormant for future work; never revive
  rejected assets or let a saved cosmetic id change ownership or gameplay.
- Menu suggestions, difficulty keys and ordinary menu actions share one matte material in
  `polish-075.css`. Suggestions add only a restrained amber shadow, never a different fill or weight. Full menu,
  footer and difficulty labels share the same 1rem size, regular weight and .14em tracking.
- An active Planet key sits inward; no amber indicator stripe. Keep the existing focus outline.
- Global chat warms one identity-scoped, bounded in-memory page before opening; never poll while
  closed or flash an empty transcript before a warmed page. Backend compatibility ids stay unchanged.
- Planet dragging stays geographically north-up during input, with soft pole limits and wrapped
  longitude. No inertia, roll correction, zoom easing or recentering may move it after release.
  Keep wheel/pinch anchored where possible without violating that orientation.
- Planet status readouts float in the existing stage; changing their text must never resize
  the map or move the camera. Keep the menu and selection controls clear and pointer events through.
- Planet challenge → duel uses one finite 700ms dark veil, with the existing grain above it. Prepare
  the board at the opaque midpoint; no overlapping screens. Reduced motion bypasses the doorway.
- The board shadow and turn glow follow one closed perimeter. Keep the indicator crisp and feather
  only its underlay with faint painted strokes; never blur tile art, digits or an animated board container.
- `/test/` first startup waits for app, fonts and a real planet paint, then reveals once. Keep a
  bounded fail-open, direct-game links and reduced motion; never replay it on navigation or resume.
- A window keeps its own reading position; switching windows must not steal another page's offset
  or discard a chat draft. Retain the shared glass, native press and interruptible surface motion.
- Reuse the existing atmosphere/grain. Mote loops fade outside the view; new material details are
  static. Measure performance, batch geometry reads before animation writes, and do not scan or
  measure a hidden/unchanged presentation just to restart an effect.

## Matte action refinement — 5 November 2026

- Shared matte menu/dialog/chat keys use the existing dark-glass backdrop blur. Reuse that pair;
  do not add decorative blur wrappers. PLAY keeps its static, visible amber recommendation after
  lesson graduation; the LEVEL key retains its progress-based guidance. No new progress rules.
- Challenge/invitation actions and Global chat Send/report/block use the shared matte finish,
  ivory type and native press. The selected colour sits inward rather than wearing an amber frame.
- PLAY's background leaves in 650ms. Returning reveals the world over 650ms after its real first
  paint; menu controls are immediate. Retained planets interrupt at their current opacity, new
  navigation cancels stale completion, reduced motion is instant, and readiness has a bounded fallback.

Player-facing punctuation: use a plain hyphen, never an em dash. Preserve text supplied by players.

## 0.84 final polish — 11 November 2026

- **Menu keys wear no frame.** Every menu key (main menu, Play, Practice, levels, campaign, Play
  online, waiting, join, pause, the Your matches bar and its row keys) keeps the matte key material
  but no line. The ONE suggested key keeps its line and its quiet glow, so the eye lands on it.
  The 1px border stays as `transparent` so no key moves. Rule: `polish-075.css`, "Menu keys wear
  no frame". Focus rings are untouched. (31 December 2026: a ring shows only while somebody walks the keys
  with Tab or the arrows, `web/src/app/key-mark.ts`; a window opened with Esc, a click or a tap draws none.)
- **One highlight look.** The turn guide ("?") and levels 1–9 use the same exact-shape glow from
  behind (`glass-surface.ts` `tutorial()`, `tier:'guide'`): no stroke, no gap, never reshaping the
  tile, card, pile or key it lights.
- **The turn guide's "?" waits its turn on the context key.** On the player's own turn it is there in
  Draw and Throw; in Grow the key is Skip (one key, one action: "Calm and alive" below). (With the two keys of 31 December 2026 the bulb answers instead and there is no "?".) No other new
  buttons for the guide, and no window.
- **Screenshots never go in git.** `docs/screens/` is ignored; share pictures outside the repo.

## Depth on the board (owner, 2026-12-22)

"Maybe kinda 2.5d ... less tilt (barely noticeable), but some thickness to the tiles." Live since
2026-12-29 (`DEPTH_LIVE`). The rules every board picture follows:

- A tile's face never moves or scales for depth: thickness is 5.5 board units under the three sides
  that face the player, and the board itself is a 9-unit slab (thinner since 22 December: "a bit
  smaller, so it's more lowkey").
- One lamp, from the upper left. It is painted into the pictures (`scripts/build-depth.py`): no
  filter, shadow or gradient is computed while the game runs.
- Nothing may reach the number of the tile behind it: 7 units round its centre stay clear
  (`web/tests/depth-board.test.ts` measures every home and rock).
- A home reacts once and rests. It never loops, blinks or asks for attention while nothing happens.
- **The turn light is part of the board, not a line round it.** One strip is set into the slab's own
  side where it faces the player, and the same light glows softly round the back. No outline is drawn
  on the ground (`web/src/ui/depth/edge-light.ts`).
- **Every tile is its own piece, laid beside the next** (owner, 23 December: "leave the feeling of
  separate tiles without fake blur"). This replaces the one repainted land per set of 22 December, which
  looked smeared, on Sand most of all. A tile shows its own painting, whole and untouched. One small
  picture shared by every set lies on every tile (`lip`, made by `scripts/build-depth.py`): a soft shade
  along the foot, where the next tile lies over it, and a breath of the lamp along the top. No drawn
  line, no gap, no blur, no outline round a territory. **A new set needs nothing made for its joins.**
  Two neighbours never show the same picture. The same on the board, in replays, clips and the win scene.

## One dark room, one lamp, seen from above (owner, 2026-12-31)

"Cockpit, cards and board set in a very dark room and you see it from above ... a physical mini world."

- **One lamp:** above, up on the left, warm off-white `#fae7c8` (`LAMP_HEX` in `web/src/logic/room.ts`; `--fa-light` and
  `--lk-light` are the same colour, `web/tests/light-kit.test.ts` keeps them so). It lights the board, the hand, the keys and the
  cockpit's metal alike. It stays near white: the owner's word on the hand's glow (2026-11-15) stands. The Planet has its own sun.
- **The cockpit's metal is a picture.** The supplied frames live in `art/hardware/`; `scripts/build-room.py` warms them and lights them
  from the lamp's side. Change the original and run it again; never tint with a filter.
- **Dust** (`web/src/player/room-dust.ts`): one still layer over every screen, under the film grain, brightest near the lamp. It takes no
  taps and never moves by itself. When something heavy lands it stirs once and is still again. Off for more contrast and in the ink
  theme; Reduce motion keeps it still.

## Cards are objects (owner, 2026-12-22)

- **Shade, never glass.** A card that steps back gets darker (`.card-light`'s own colour); it is never
  given an `opacity`, which let the card behind it read through its face. One exception: the fan lying
  over the map still lets the map through.
- **Thickness** is the cut edge of the card, under it, in the card's own cream. **Bow** is light only:
  it falls away to both sides of the face, a little more on a picked card. No shape is bent.
- **Foil** is the printed ink (a mask of the card's own picture), under the one lamp. The light lies on
  the middle of the hand and follows a tilt, a mouse or a finger; at rest it is still. It never lies on
  a card in shade.
- An iPhone is asked for its motion sensor only from the switch in Settings.

## Calm and alive (owner, 2026-12-22)

The owner: "the light on cards in hand looks unnatural if it's the same on each card", "make the whole
screen look organic natural alive but calm", "the black thin frames around tiles now look off".

- **No drawn line between tiles** and no outline round a territory at /test/: a soft shade where one tile
  meets the next is all (see "Every tile is its own piece" above).
- **One lamp over the hand** (`card-objects/plan.ts`). Each card is lit by where it lies under that lamp,
  so no two are lit alike and nothing moves at rest. The lamp is slight: it never washes the print (owner,
  2026-12-23: "maybe too strong? ... more subtle a bit"), and the glow of a card you can grow stays under it. The thrown pile lies as it fell.
- **The hand opens for a picked card**: its two neighbours give way 5px, nobody else moves.
- **Small life, never a loop** (`calm/`): each touch of life happens once, because a turn began or a
  heavy blow landed, shares the 60-particle budget, and rests. Off with Reduce motion or low effects.
- **The final board is the board** (`win-scene/final-board.ts`): the result card shows one still picture
  of the real land. The diagram stays under it for screen readers, and is what shows if a picture fails.
- **A lit tile always plays.** If a tile is lit, the first tap on it does what it says, whatever card is
  lifted (`app/bloom-paint.ts`; `web/e2e/blast-input.ts` keeps it).

- **One key, one action** (owner: "context button should always have 1 action and don't have submenu").
  The round key beside the display does whatever the moment needs, in one tap: put back what is held,
  else Skip, else the whole map, else "?". Nothing ever opens over the display. It is dark glass and
  round, as tall as the display's case; the square keys keep their analog frame. A Bloom of a run is
  reversed by tapping the card it should start with on the Bloom key.
- **Two keys** (owner, 2026-12-31: "Build bulb and two keys"; `web/src/bulb/`, `docs/game/BULB.md`; live since
  2027-01-01). Under the display: Undo and the bulb; the sorting key under the round key's place (owner, 2027-01-01:
  "bring it back"). Every game starts in number order, left to right, whichever side the tools are on; the round key never shows "?". A tap on the bulb
  dims the room and the board answers: what to look at is lit by the lamp, one short line says why. In Blitz the clock is
  the display's second line and stands exactly under it.
- **A card always looks like a card** (owner, 2027-01-01: a squeezed Bloom icon "looks terrible"). The Bloom key keeps card
  proportions; what has no room side by side stands in two centred rows. On phones the cockpit's row runs to 4 px from both
  edges, and under 375 px the display, keys and piles are drawn smaller while a key still answers over 44 px (`--key-inset`).
- **Lit means lit by the lamp.** What a lesson or the bulb points at is left out of the dark AND catches the lamp's
  warm light (`#first-lamp`), because a dark volcano tile that is only "not dimmed" cannot be told from its dimmed
  neighbour. Nothing goes black and white: a card picked for the Throw steps out of the light in its own colour.
- **A tile about to be cut has no outline** (owner, 2026-12-31: the red one "looks to cheap 2d"; `web/src/ui/doom-cue.ts`). It
  loses the lamp's light, cracks from its rim to its number and glows faintly from beneath. The cost is a plain numeral.

### The Planet's voices, and the phone's match window

- The Planet's global chat sits at the map's foot on thin glass and never covers more than half the map.
  A name and its words share a line; a second message from the same person drops the name. No header bar.
- On phones, an online match has the desktop window's equivalent (`app/hand-window.ts`): it covers the
  cockpit and the hand, the board steps back a little and stays fully readable (Blitz too), and both
  return together. Only `scale`, `translate` and `opacity` move. Pull down, the key, or Esc closes it.

## Lists that can grow

The Bloom combinations stand in centred rows, longest first, on one pane of dark glass above
everything beside the cockpit; they scroll down, never sideways (owner, 2026-12-22).

## One middle line for the header (owner, 2026-12-31)

"Symmetry, alignment, intentional design, across any game, any menu, any open window."

- The menu key and the kanji mark share one middle line on every screen: menu, match, Planet, windows. The mark's right edge
  is as far from the screen's right edge as the key's drawing is from the left one, and it does not move between screens.
  `player/branding.ts align()` measures it once; everything else reads its variables. `web/e2e/menu-family.ts` checks both.
- An empty list says so in the middle of its window ("Moves show here"). A fact we do not have is a quiet dash, never lit gold.

## The dot display: opponent, referee, spectator (owner, 2026-12-31)

- **Referee.** Facts, first and for a full second. A number stands on its owner's side, as in the score: yours left, the
  opponent's right. Green is good for you, red is not. `CUT 6` and `BOOM4` are yours, `-6` is what you lost; LEAD, BEHIND.
- **Reads at once.** Up to nine letters stand still, a little smaller; only longer words scroll. A line is said in beats of
  at most eight letters, one second each, so nothing is taken off half read.
- **The Dot.** Its voice is ivory: two eyes (`player/led-face.ts`) or a short line, never both, about twice a game, only
  after the fact. Offline from level 10 it is your opponent; online and in levels 4 to 9 it is on your side. Three times a
  game at most it looks up at the table while the opponent thinks.
- Nothing moves at rest, in Reduce motion, or in the first three games. New faces are a few pictures built once.
