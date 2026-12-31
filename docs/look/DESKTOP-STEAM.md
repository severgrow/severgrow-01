# The desktop pass: "almost Steam-ready" (owner, 2026-12-16)

> "We plan a big pass for desktop - using what we have we make the desktop version be almost Steam
> ready ---- super properly, stylish, elegant, modern, FUTASAKU - so it's ready for Steam and people
> would happily pay $30 for it (it'll be free, but im just setting the bar really high u get me)"
> Later: "you can plan it all ... doing the big screens have steam and super high standards in mind".

The bar: a player on a laptop or a desktop monitor should feel the game was **made** for a mouse, a
keyboard and a big screen, not carried over from a phone. Nothing on screen is empty by accident,
nothing is tiny, every control answers the mouse, every screen answers the keyboard, and the art is
sharp on a 4K monitor. All of it within the rules that already bind the game: the dark-glass look,
`INTERFACE_MOTION`, 44px targets, reduced motion, no idle loops, the performance doc, phones first
(nothing here may change a phone).

Everything below is **desktop only**: it applies where the pointer is a mouse
(`(hover: hover) and (pointer: fine)`) or the window is the laptop/monitor layout (`isQuad`). Phones
and tablets held upright look and behave exactly as today.

## What was measured (2026-12-16, futa05 build, Chromium)

Sizes: 1440x900 at 2x (a 14" laptop), 1920x1080 at 1x (a common monitor), 2560x1440 and
2560x1300 at 1x, 3840x2160 at 1x (a 4K monitor with no OS scaling). Probes: `.tmp-probe/big-walk.ts`
(every view fits), `.tmp-probe/desk-audit.ts` (mouse, keys, art), pictures in the owner's report.

Already good (the Final-20 work):
- Every view fits at all five sizes: menu, Settings, PLAY, Play online, levels, match, pause menu,
  Match Intel, history, the Planet, the result card. Menus, sheets and the result card grow with the
  screen (`big-ui.ts`, up to 1.5x).
- The match board keeps even air and stays on screen; the cockpit grows with the screen.
- Keys in a match: 1-9 cards, D draw, T throw, U/Z undo, S sort, I intel; Esc clears a pick, then
  opens the match menu, and closes it again. The pause menu shows the keys.
- Cards lift on hover with a pointer cursor. A visible focus ring follows Tab.
- No page errors at any size.

What falls short of the bar:

| # | Finding | Evidence |
| --- | --- | --- |
| 1 | **The match's top-right quarter is empty** at every desktop size, and the score is not on screen during a match (only in the pause menu). | Pictures 1440, 1920, 2560; the only score-like text visible is the LED's "DRAW!". |
| 2 | **Menu keys do not answer the mouse**: no change on hover. Only 35 `:hover` rules exist in the whole game, each for one control. | Computed style of `#menu-play` identical before and after hover, all sizes. |
| 3 | **Right-click opens the browser's menu** on the board, the hand and the rest of the match. | `contextmenu` not prevented on `#board`, `#hand`, `#game`. |
| 4 | **Text can be selected** by dragging or double-clicking across the menu and the match. | `user-select: auto` on `body` and `.menu-inner`. |
| 5 | **Esc does nothing outside a match**: PLAY, the levels and Play online stay open. | Esc on `#play-menu` and `#levels`: still open. |
| 6 | **Arrow keys do nothing** on the menus; only Tab moves. | ArrowDown twice: focus stays on `BODY`. |
| 7 | **Icon keys explain themselves only with the browser's plain tooltip** (a grey box after a second): Sort, Hint, Undo, How to play, Match Intel. The Intel key's `I` is not announced (labelled before the key exists). | `title` set, `aria-keyshortcuts` missing on `#futa04-help-button`. |
| 8 | **Settings shows phone rows on a computer**: Vibration (a desktop browser says it can vibrate) and the PHONE group with Hand side. There is no Display group (full screen) and no list of keys. | Settings picture, 1920. |
| 9 | **The match header stays phone-sized**: the menu key, the logo and the full-screen key are 44px at every size, top-left at (6, 0) even on a 4K monitor. | `#hud-menu` 44x44 at 1440, 1920 and 3840. |
| 10 | **Tile art is drawn bigger than it was made** on Retina laptops and 4K monitors, so it is a little soft there. | Ground 1100x1213 source drawn at 1282-1365 device px (1440@2x) and 1721-1832 (4K); rocks 199x186 drawn at 219 (1440@2x) and 293-300 (4K); gold frames up to 533 px from about 250 px cells. At 1920@1x they are drawn at or below their size. |

## The plan

Each step is its own module where it adds code (`mountX(hooks)`), tests first, desktop-only by a
media query or `isQuad`, and checked on the phone sizes to prove nothing moved there.

**D1. The match plate (top-right).** One dark-glass plate in the empty quarter: the mode and level
in small caps, the two scores as big numerals with YOU / the opponent's name under them, and whose
turn it is in the turn colour. It reads the same numbers the pause menu's score row already paints
(no second source of truth), updates on the same render, and counts the change on the LED drum
(`Detail 7`). No animation at rest. It replaces nothing on the phone. *(Replaced on 2026-12-18 by
the desk window, below: the LED carries the score and the turn.)*

**D2. The mouse.** One hover language for every key in the game (menu keys, sheet keys, cockpit
keys, rows): the glass warms a step and its rim catches light, in `INTERFACE_MOTION`'s quick
duration, only on hover-capable pointers. Right-click cancels a pick or a drawn path (as Esc
does) and never opens the browser's menu inside the game; text fields and the chat keep it.
`user-select: none` on the game's chrome (chat, codes and fields stay selectable). A FUTASAKU
tooltip for icon keys: the key's name and its key cap (`Sort  S`), dark glass, shown after a short
hover delay, gone on leave, one element reused.

**D3. The keyboard everywhere.** Esc is Back on every screen: it closes the top sheet, else presses
the screen's own back key (the same rule the Android Back button already uses, `app-back.ts`),
else in a match opens the match menu. Arrow keys move between the keys of a menu, a sheet and the
level grid; Enter presses. Missing match keys: H (or ?) How to play, the Intel key announced.
F toggles full screen where the browser allows it. The pause menu's key legend gains Esc.

**D4. Settings for a computer.** On a mouse-and-keyboard computer: no Vibration row and no PHONE
group. A DISPLAY group with a Full screen switch (the existing full-screen key's logic). A KEYS row
that opens a small sheet listing every key, in the same key caps as the pause legend.

**D5. Sharp at any size.** The match header (menu key, logo, full-screen key) scales with the same
big-screen factor as the menus. The tile art: find the highest-resolution source each sprite was
cut from (the art sheets) and cut a 2x set used only where it would be upscaled (Retina and 4K),
so phones download nothing more. If a source is no larger than what ships, that sprite is listed
for the owner instead of being upscaled by a program.

**D6. Quieter details.** Focus ring in the game's own light instead of the browser blue where it
still shows; the cursor is a pointer on everything that can be pressed and the default arrow on
everything that cannot; scroll wheels scroll lists and never zoom the board by accident.

**D7. Performance at desktop sizes.** Re-run `performance-lifecycle` and the CPU-over-time probe at
1440x900@2, 2560x1440 and 3840x2160, and at a 144 Hz frame rate. Record in the performance doc. The
rest states must still request 0 frames; a regression is fixed, not accepted.

## Done so far

**D2 + D3 (2026-12-16).** `app/desk-mouse.ts` (+ `desk-mouse.css`) and `app/desk-keys.ts`, wired in
`main.ts`; checked by `web/tests/desk-mouse.test.ts`, `desk-keys.test.ts`, `play-keys.test.ts` and
the browser suite `desktop-input(-ios)`.
- Every matte key warms under the mouse: one more wash of the lamp's light over the key (7%, one
  inset layer with no blur), gliding in on the key's own 90ms box-shadow transition. No frame, no
  new fill; a pressed or chosen key stays as it is. Icon keys bring their glyph up to ivory.
- No text selection on the game's chrome; fields, chat messages and the invite code stay selectable.
- Right-click: never the browser's menu in the game (fields and links keep it). In a match it
  cancels a drawn path or what is picked, as Esc does, and never opens the match menu.
- The tooltip: the key's own words (with "Tap" read as "Click") and its key caps, on solid dark
  glass with no blur layer, after the pointer rests 450ms (at once when moving along a row), gone on
  leave, a press, a key, a wheel or a scroll. The browser's grey title box is held back while it
  shows, and taken back if the game rewrites the title meanwhile.
- Esc is Back on every screen (the Android Back button's own rule); arrows walk the keys of the
  open window or screen by where they sit; F full screen; H (or ?) How to play in a match; the pause
  legend shows H and Esc.

**Shut until asked for (owner, 2026-12-31: "closable and closed by default - its too distracting").** Every match starts
with one planet mark in the corner, beside the full-screen mark. It opens the window described below and shuts it; so do
the window's close key and Escape inside it. The chat's key opens it on the chat, and an unread message lights the mark.
Nothing of it is built until then, and it is not remembered from match to match.

**D1, replaced (2026-12-18): the desk window.** The D1 score plate (2026-12-16) is gone (owner: "i
dont love the score board and your turn thing --- led display was supposed to do that ... in the
space above the cockpit design a window similar to the window in the planet view"). The LED keeps
the score and the turn. `app/desk-window.ts` (+ `desk-window.css`), its pure rules in
`logic/desk-window-plan.ts`, wired in `main.ts` (`deskPanesForMatch`) and painted by `renderHud`
(lessons.ts). Checked by `web/tests/desk-window-plan.test.ts`, `web/tests/desk-window.test.ts` and
the browser suites `desktop-input(-ios)`, `match-chat`, `online-presence-journey` and `pact-mode(-ios)`.
- In the desktop quarters layout only (never on a phone, a sideways phone or in the tutorial): one
  window between the header and the cockpit, its edges on the cockpit's inner edges (the LED's left,
  the throw pile's right), 8 px under the header and 8 px above the draw piles at their biggest
  (the Draw step swells them upward) or anything the dock carries above them. Hidden where the band
  is under 180 px.
- Its keys are tabs (click, the arrow keys, Home / End): **Match chat** in an online duel, **The Planet** (read-only, no drift, zero
  frames at rest) and **Global chat**. It opens on this match's own pane (the chat in a duel),
  else on the pane the player last chose; a pane that arrives later only takes the window if the player has not picked one this match.
- One glass (owner, same day: "not too many frames or contours, dark glass view, across the game the
  same language visually -- everything aligned"): the Planet window's dark, its 15 px corner and one
  soft shadow; no contour, no divider, no blur of its own; one 12 px gutter for every pane and one
  label voice (the instrument's) for every heading. The Planet's space fades into the glass at top
  and bottom with a still mask, and so do both chats' messages where they scroll under the title.
- The Planet opens on the whole globe, your land turned to you; a tap on a tile flies in and says
  whose it is. Until the world has arrived (or when it cannot load) its foot stays quiet, and the
  note says so in the label voice: never "pick a tile" over a globe with nothing to pick.
- The chats are the real ones, lent: the match chat and the global chat move into their pane while
  it shows and go home whenever it hides (another pane, a narrower window, the match's end). The
  cockpit's chat key brings the chat pane forward and puts the cursor in the message line; it is
  put away while the chat shows, and an unread message lights a lamp on the window's chat key.
  Escape in the message line only lets go of it; Escape again is the game's Back.
- No observer of its own beyond the dock's size, no timer: it measures on a resize, a cockpit move,
  a dock resize or a paint, and builds at once if the window is widened mid-match.

**D4 (2026-12-16): Settings for a computer.** `app/desk-settings.ts` (+ `desk-settings.css`), wired
in `main.ts`; checked by `web/tests/desk-settings.test.ts` and `desktop-input(-ios)`.
- With a mouse and a keyboard: no Vibration row and no PHONE group (neither does anything on a
  computer). A DISPLAY group instead: **Full screen**, a switch over the window's real state with
  the header key's own logic (F and the browser's Esc move it too; not saved, since the browser
  decides each visit), and **Keys**, a sheet listing every key the game answers in the pause
  legend's key caps. It opens from Settings and Esc returns to Settings on the Keys row.
- Decided by the pointer alone in CSS (two complementary media queries, no `:has()`): a phone,
  a tablet or a pen sees exactly the sheet it had.
- The key list lives in `src/strings.ts` (`KEYS_SHEET`); a test fails if a match key is added to
  `play-keys.ts` without a line here.

**D5 (2026-12-16): sharp at any size.** Checked by `web/tests/big-ui.test.ts`, `branding.test.ts`,
`sharp-art.test.ts` and `desktop-input(-ios)`.
- **The header grows, and mirrors** (owner: "on desktop logo, menu button, etc could be bigger ...
  a lot of amazing alignment and symmetry wherever possible, everything looks intentional"). One
  factor, `--head-k`: the screen's big-screen factor in every engine (`big-ui.ts` publishes
  `--big-size` even where Safari keeps the zoom off), a quarter more on a computer. The menu key is
  55 px on a laptop, 66 px at 1920 x 1080 and 82 px at 2560 x 1440 and 4K (44 px before); the logo
  follows the menu glyph's ink (27, 33 and 41 px tall) and the full-screen key grows with them.
  On a computer the two corners mirror: the logo's INK ends as far from the right edge as the menu
  glyph's ink starts from the left, both share one centre line, and the full-screen glyph under the
  logo ends on the same line as the logo. `desktop-input` measures all three on the picture itself
  (within 1.5 px) at 1920 and 2560, in Chromium and WebKit, and checks that the bigger keys sit clear
  of the board. A phone's header is unchanged: every rule is behind the desktop layout.
- **The mark stays put between the menus and a match.** On the menus the match header is hidden, so
  its glyph could not be measured and the corner mark kept the phone's 22 px until a first match,
  then jumped to 33 px (1920 x 1080). On a computer the menus now take the header's own numbers from
  the same factor (`branding.ts`, `HEADER_MARK`: per unit of `--head-k`, as the match measures them).
  `desktop-input` compares the mark on PLAY with the mark in the match (within 1 px).
- **The home's two corner keys are one pair.** The sound key (top left) and the full-screen key
  (top right) now match: no ring on either, the same quiet rest and the same warmer hover, the same
  14 px insets, and on a computer both grow by the header's factor (55, 66 and 83 px at laptop, 1920
  and 2560; 44 px on a phone). `desktop-input` checks that the two keys mirror each other.
- **A sheet's close key sits on its title's line.** The head keeps 6 px of air above its title, and
  the key was centred on the whole head, so it sat 3 px high on every phone and 3.6 px high on a
  1920 monitor (Settings, Keys, Tutorial, How to play...). It now centres on the title: 0.0 px in
  Chromium, 0.5 px in WebKit (`centred-menus.test.ts`, `desktop-input`).
- **No dark band across a sheet's title row (every Chromium: Chrome, Edge, Android, a desktop
  build).** The title row blurred what scrolls under it, but a blur inside the sheet's own blur sees
  only the sheet, so at rest it laid the sheet's tint over itself again: a hard-edged darker band
  wherever the board behind was bright, up to 118 of 255 per channel under the pause title
  (measured by photographing the row with and without its blur). WebKit drew none. The row now
  blurs only once rows have scrolled under it (`ui/sheet-head-glass.ts`, one passive listener;
  `sheet-head-glass.test.ts`, `desktop-input`); at rest it is the sheet's own glass, 0 difference.
- **Sharper tile art on sharp screens.** `scripts/build-forest-ash.py --sharp` cuts a second set of
  every sprite (tiles, homes, stones) at 1.5x from the same source art, never past the source (Water
  is 1.44x), and the five grounds up to 1.5x where the source has the pixels (Cocoa's source allows
  only 1.06x). 90 files, 1.9 MB, used only when the SCREEN has at least 1600 device pixels on its
  short side (a Retina laptop, a 1440p or 4K monitor): `ui/sharp-art.ts` picks once per page. A
  phone and a 1080p monitor load exactly the files they loaded before. The board places them in the
  same boxes (`preserveAspectRatio: 'none'`), so nothing moves; only the detail improves.

**Found on the way: in Safari, leaving the game could bounce back to it.** WebKit reports the
downloads it cancels when the player navigates away as failed loads, and the game's "reload once onto
the current build" recovery then took the navigation over (2 or 3 of 6 times in a probe). The recovery
now waits 0.6 s and only reloads if the page is still here (`logic/stale-build.ts`, index.html;
measured in the performance doc, 2026-12-16).

**Found on the way: Safari measures zoomed boxes differently.** WebKit reports a box inside a
CSS-zoomed surface divided by the zoom (a 44px key in a 1.2 column reads 44px, drawn 53px), where
Chromium and Firefox report it as drawn. The big-screen zoom (`big-ui.ts`, Final-20) measures and
hit-tests inside those surfaces, so in WebKit it is now off: Safari on a big monitor keeps the menus
it had before. Chrome, Edge, Firefox and a desktop (Steam) build, which runs Chromium, keep the
zoom. The check is made by measuring, so it switches on by itself when WebKit changes.

**D6 (2026-12-16): the quieter details, audited at 1920 x 1080** (a browser walk over the menu,
PLAY, Settings, a match and the pause menu, every key reached with Tab):
- **Focus rings:** none is the browser's blue. Keys take the game's cream double ring; the switches
  and the Sound and Music faders light their own knob (1,711 pixels change on focus). Nothing to fix.
- **Cursors:** every pressable thing shows the hand (0 of 59 without it), and no game text shows the
  text cursor (0 selectable). Nothing to fix.
- **The wheel:** over the board it is the board camera's own zoom (it snaps back to the whole view on
  the next turn), and a trackpad pinch there zooms the board, never the page; the menu refuses page
  zoom (`menu-zoom-lock.ts`). Lists scroll. Kept as designed.
- **Fixed: Tab walked out of an open window.** With Settings open, Tab went past the last row onto the
  home menu's keys behind it. Every window that says it is modal now keeps Tab inside: past its last
  key back to its first, Shift+Tab the other way (`desk-keys.ts tabWrap`, after every other listener,
  so a window with its own ring keeps it; `desk-keys.test.ts`, `desktop-input`).
- **Fixed (2026-12-20): focus fell off the game between screens.** Walking the game with the keyboard
  alone, Enter on PLAY opened PLAY and left focus on the page body: the next Enter did nothing until
  an arrow was pressed, and Esc came back to the menu with focus on nothing. Focus now follows the
  player (`app/screen-focus.ts`): a screen opened with Enter or Space hands focus to its main key, so
  Enter, Enter, Enter walks straight into a game; going back returns focus to the key that opened the
  screen just left. A mouse or a finger is never given a ring it did not ask for; a screen that
  places focus itself (the Planet) keeps it; a match keeps the keyboard for the match. It watches
  only each screen's own `hidden` mark, and only acts within two seconds of Enter, Space or Esc
  (`screen-focus.test.ts`, `desktop-input` in both engines).
  The same walk checked the rest: Tab visits every row of Settings and wraps; both faders show
  their ring on the well; Esc returns focus to the key that opened a sheet; in a match Tab walks the menu key, the board,
  the piles, the two hand keys, every card, the window's tab and its Planet, and the full-screen
  key, each with its ring. One more find, fixed: before the Planet's map had loaded, the foot of
  the window's Planet (and of the result card's) held a blank key that Tab could land on; the key
  is now born hidden and appears with the first painted foot (`finish-card.test.ts`).

**D7 (2026-12-16): speed and battery on computer screens, measured.** Numbers and method are in
`docs/PERFORMANCE-RELIABILITY-2026-11.md` ("computer screens"). In short:
- **Resting costs nothing at any size.** Menu asleep, page hidden, the board waiting for a move and
  the Planet after its sleep ask for 0 frames at 1440x900 (2x), 2560x1440, 4K and a 5K-class screen.
  `performance-lifecycle` now takes `VIEWPORTS=` (computer sizes, with a mouse) to show it.
- **The Planet never draws more pixels than a 4K screen has** (queued item 2, done here). 4K and
  everything smaller is untouched; a 5K-class screen draws the Planet at 3840x2160 instead of
  5120x2880 and the browser scales it up (`sphere/pixel-budget.ts`). On the test machine the same
  Planet drag took 56 s instead of 89 s; side by side at true pixel size the two pictures are hard
  to tell apart.
- **144 Hz monitors.** The test browser cannot run faster than 60 frames a second, so every
  animation that runs from code was read instead: the Planet, the board camera, card drag, the
  turn banner and the LED already go by the clock. Two lesson details counted frames and would have
  run 2.4x faster on a 144 Hz monitor: the lesson glow's glide and its rest (`focus-rest.ts
  glideShare`, `STILL_MS`), and the opening deck's follow of the middle tile. Both now go by the clock.
- **Found and fixed while measuring: a silent sound engine (all sizes, phones too).** With Sound
  off, the live-duel part of the game still started its own sound engine on the first touch, and it
  ran silent for the whole visit. The resting Planet and a waiting match now cost about 0.2-0.4
  CPU seconds a minute instead of about 1.7-2.0 (`online/live/mount.ts`, `live-sound-gate.test.ts`).
- **Kept as designed:** on a wide window, stars show around the Planet, so they keep their slow
  20-frames-a-second slide until the 45-second idle sleep (on a phone the planet usually fills the
  window and rests at once).

**D-END (2026-12-16): what the full /test checks found.** The checks that only run on a /test push
(release gate, extra regressions) found four things the desktop pass had changed:
- **Esc on the Planet left it.** Esc puts down the selected tile; in the same press, Esc = Back saw
  no window close and pressed the Planet's Back key too. Since the "did anything answer Esc?" check
  stopped watching every page change (8bb0f263, so decoration never counts), a step that changes no
  window must say so itself: the Planet's step back and its chat now mark the key answered
  (`world-view.ts`, `territory-chat.ts`; `desk-keys.test.ts`). The check also compares the parts
  themselves now, not just how many there are, so one part hiding while another shows still counts.
- **Profile: Close sat 3 px below Share.** The D5 rule that lowers a window's close key to its
  title's middle also caught the Profile, whose nameplate has no air above the title. Both keys now
  share one row (`style.css`, `centred-menus.test.ts`, `menu-profile`).
- **Two checks pinned the old behaviour** (owner-approved changes, Final-20): the installed-app
  layout check expected the big-screen keys to jump to 72 px, and the online soak sent a spare Esc
  that now opens the match menu. Both were rewritten to the new rules (`pwa-viewport-layout`,
  `online-soak-teardown`).
- **The idle sound engine sleeps** (owner, 2026-12-16: "yes sleep it"). With Sound on and Music
  off, after 15 s with nothing sounding the engine suspends, and the next sound or tap wakes it with
  nothing lost (checked on Chromium and the iPhone engine). Planet asleep 2.24 to 0.30 and a match
  asleep 2.5 to 0.2 CPU seconds a minute; Music on keeps it awake as before. Numbers in
  `PERFORMANCE-RELIABILITY-2026-11.md`.

## For the owner to decide (not started)

- **Controller and Steam Deck.** A game pad needs its own focus model (move between keys with the
  stick, A to press, B to go back) and the Deck's 1280x800 screen. It is a project of its own,
  worth doing before a real Steam release. Say if you want it.
- **The Steam build itself.** The game would run inside a desktop shell (Electron or Tauri),
  with Steam's overlay, achievements (the game already has them) and cloud saves wired to
  Steamworks. That needs a Steamworks account (USD 100 per game) and decisions on price and
  store page. Nothing here does that yet; everything above makes the game ready for it.
- **A soft hover sound** on keys, as many PC games have. Off unless you want it.

## Queued after this pass (owner, 2026-12-16: "queue those yeah")

Twelve finishing touches, to start once D6, D7 and the final checks are done:

1. Stereo sound: a sound comes from where it happens on the board. **Done** (below).
2. Smooth on 4K and 144 Hz: the Planet's drawing pixels get a cap. **Done in D7.**
3. One light for everything: shadows and highlights agree on one direction. **Done** (below).
4. A card lifts with a real shadow when picked. **Done** (below).
5. Light moving over a card under the mouse (foil sheen; hover only). **Done** (below).
6. The Planet's sun follows the real clock. **Done** (below).
7. Never lose a tap: check what already exists, Blitz first. **Done** (below).
8. A small move before and after: card dip, tile bounce, a tree's single sway. **Done** (below).
9. Hand-drawn Bomb and Blast frames: needs new art, the owner's call.
10. One colour grade across all eight sets. **Tried, not shipped** (below; the owner's call).
11. Readability check in greyscale, on a phone and at 4K, with the colour-blind board. **Done** (below).
12. Optional evening warmth. **Done** (below).

### Item 1, stereo sound (done 2026-12-17)

A sound now comes from where it happens. A tile growing on the left of the board is heard a little
to the left; Bomb and Blast come from their target; a Bloom's ring comes from the middle of its
shape; each hex you paint is heard from that hex; your draw comes from the pile you took it from,
and your throw lands on the discard pile's side. The opponent's throw uses the same place. Keys,
menus, cards in the hand and the music stay in the middle.

How (`web/src/ui/stereo.ts`, `Sound.from`, `RecordedFx.play`): the position on the board, or on
the screen for the piles, becomes a pan of at most 0.35 either way, so it is a hint rather than a
jump, and on a phone held close it never pulls a sound fully into one ear. The board position comes
from the board's own sums, so no layout is read. A centred sound builds nothing extra; a placed one
adds one small stereo node in front of its usual path, released when the sound ends. Where a browser
has no stereo node, sounds simply play centred.

Checked: a practice match with sound on (`.tmp-probe/stereo-probe.ts`, 13 turns): 121 placed
sounds, spread from -0.35 to +0.35 over 22 positions; menu sounds made none. Audio nodes left after
each quiet moment: 32 to 34, the same as before stereo (33), and every stereo node was released. The
iPhone engine (WebKit) made them the same way. `audio-resource-soak` stays flat at 20 to 21 nodes;
`sound-bank`, `music`, `tap-budget` and the full unit run pass.

### Items 3, 4 and 5, one light, the lifted card's shadow, the foil sheen (done 2026-12-17)

What we found first (`.tmp-probe/light-census.ts`, every shadow on screen read from the built game):
keys, piles, the match plate and the light kit all cast straight down, but the cards in the hand
were lit from the top left (light on the top and left edges, a shadow thrown down and to the right),
and so were the lesson's target card and a ready Bomb card. A playable card cast straight down, so
one hand mixed two lamps. The Bloom recipe's glow was nudged a quarter pixel sideways too.

What it does now (`web/src/ui/card-light.css`, `web/src/ui/card-light.ts`; the rules are in
`docs/VISUAL-CONVENTIONS.md`, "Cards under the same lamp"):

- Every card has its light on the top edge, shade on the bottom lip, and a short shadow straight
  down, like every key. The recipe's glow is centred.
- A picked card leaves a real shadow on the table: wider and softer the higher it rises, so a
  light card (22px lift) throws a bigger shadow than a heavy one (16px), and the phone fan's small
  lift a small one. It fades in with the lift itself and nothing else moves.
- With a mouse, a faint band of light sits where the mouse is on a card and travels with it, like
  foil under a lamp. Touch screens never show it; reduced motion turns it off.

Cost: one extra element per hand card, made once with the card; a touch screen does not even build
the band. The shadow and the band are painted once; only their opacity changes. No loop, no filter,
no blend mode, no box-shadow animation. Picking cards costs the same style work with and without it
(measured in `docs/PERFORMANCE-RELIABILITY-2026-11.md`, 2026-12-17).

Checked: the built game (Chromium, 1440x900 and 390x844): 0 sideways shadow layers on the hand at
rest and with a card picked; one layer per card. The picked card's far shadow fades from 0 to 1 in
about 0.15 s with the lift (desktop: shadow 15.4px down for a 22px lift; phone: 5.8px for the fan's
lift). The band sat at 22%, 47% and 80% across the card with the mouse at 20%, 50% and 80%, brightening
the art of a resting card by about 12 levels at most on average (26 at its brightest pixel). On the iPhone engine
(WebKit, 390x844) a tap picks a card and its shadow reaches full strength. `card-light.test.ts`
pins all of it.

### Item 6, the Planet's sun follows your clock (done 2026-12-17)

Before, the Planet was lit by one fixed lamp in front of the camera: wherever you looked, it was late
morning. Now the sun belongs to the world and follows your own clock (`web/src/sphere/sun.ts`):

- **Your land at your hour.** The sun rises at six from the east (the right of the map), stands
  where the old lamp was at noon, and sets at six in the west. At noon your land looks as it always
  did. At night your side faces away from the sun.
- **The world turns with it.** Drag the planet and the day and the night stay on the ground: other
  lands are at other hours, and you can see the line where evening falls.
- **Golden evenings.** As the sun nears the horizon its light warms to gold (late afternoon, from
  about half past four), then cools into dusk.
- **Moonlit nights.** The night side gets a cool moonlight instead of the old near-black, so every
  tile, colour and picture stays readable; owned land keeps its faint glow there.
- **Behind the menu** the globe is lit the way your land is lit right now. Opening the Planet hands
  the light over to the world during the flight in, so nothing jumps.

Cost: none at rest. The light is one number the Planet already sends with each frame it draws; no
new frame, timer or listener. A resting planet stays asleep and picks up the new hour on its next
frame. While it moves, the light is worked out once per tile corner rather than once per pixel: the
first version lit every pixel and measured about one frame step slower on the slow graphics path,
so it was moved before shipping (numbers in `docs/PERFORMANCE-RELIABILITY-2026-11.md`).

Browser checks keep the old fixed light (so pixel checks read the same at any hour) unless they add
`?sun=21` (any hour) or `?sun=clock`. You can use the same to look at any hour yourself, for example
futasaku.com/test/?sun=18.

Checked: 19 unit tests (`web/tests/planet-sun.test.ts`: noon is the old light, the sun rises in the
east at six and sets in the west at six, golden evenings, readable moonlit nights, no bright line at
dusk, one sun shared by every shader, looked up once, no timer). Pictures at noon, 9:00, 16:30,
17:30, 18:30, 21:00 and midnight in Chromium, and noon, 18:00 and 22:00 on the iPhone engine (no
fallback). `performance-lifecycle` before and after, alternating runs: same frame times, every rest
state 0 frames. Planet suites on the same CI build with and without the sun: `planet-matte`,
`planet-skins`, `sphere-warm`, `sphere-test-ios`, `globe-camera`, `planet-login` (both engines)
pass; `sphere-test` and `dynamic-globe`'s throttled-drag frame check fail the same way with and
without the sun on this machine's slow software graphics (CI runs `sphere-test` on faster
hardware and passed it on the last two builds; `dynamic-globe` is not a CI suite).

### Item 8, a small move before and after (done 2026-12-17)

What we found first: two of the three were already in the game and tuned by you.

- **Card dip.** A card already sinks under your finger as you press it (1.5 to 3px, deeper for a
  heavier card). The throw is a flick that is fastest as it leaves the hand, as you asked ("snappy");
  a wind-up in front of it would only make it slower, so nothing was added there.
- **Tile bounce.** A grown tile already lands a touch over size and gives one pixel before it rests,
  a Bloom's tiles land a little bigger one after another and bow together, and the hand closes the
  gap after a card leaves with a small overshoot by the card's weight. Nothing was added.
- **A tree's sway** was missing: a tile landing right next to a home moved nothing at the home.

What it does now (`web/src/logic/home-sway.ts`, `web/src/ui/flourish-fx.ts` `homeSway`,
`web/src/ui/home-sway.css`): when a tile lands right next to a home that is a plant (the Garden and
Sakura trees, the Cap mushrooms), the plant leans once away from it, gives a hair back and is still.
It is a lean from the base, like the grass, so the ground stays put and only the top moves: at most
2.4 degrees (about 2 to 3px at the top of the tree), over 220 ms, starting as the tile arrives and
ending inside the grow step, so no move is a millisecond longer. Your tiles and the opponent's both
do it; a Bloom sways a home once, not once per tile. The volcano, whirlpool, reactor, dune and void
do not sway. It is the live game's look only (not the locked 0.4 copy). Reduce motion and Speed off
turn it off; on Effects Low it stays, like the tile's own landing.

Cost: one short animation of one picture, only when a tile lands beside a plant home (a handful of
times a game). Measured on a quiet board it costs about 20 ms of page work over its 220 ms, less than
the existing lift a home gets when its side takes the lead (`docs/PERFORMANCE-RELIABILITY-2026-11.md`,
2026-12-17). Nothing runs at rest.

Checked: practice matches on the built game (Chromium 1440x900): a grow beside the Garden tree swayed
it once, away from the tile, for about 200 ms, and left no animation behind; a Strengthen on a tile
already there did not; with Reduce motion five grows beside the tree swayed nothing. The pivot sits
on the picture's base (the art ends 25.8 units below the hex centre; the pivot is at 26).
`home-sway.test.ts` and `landmark.test.ts` pin it.

### Item 7, never lose a tap (done 2026-12-17)

What we found first (practice Blitz, 390x844, `.tmp-probe/tap-audit.ts`): a tap on the Draw pile
while the opponent's turn was still on screen did nothing at all, with no sign it was heard. The
worst moment was the hand-over: for about 1.2 s the turn is already yours but the board is still
showing their last move, and the pile ignored you. Online it is the same while their turn is
revealed, and in a live Blitz duel that time is on your own clock.

What it does now (`web/src/logic/held-tap.ts`, `web/src/app/held-tap.ts`): a tap on either pile in
that window is kept for 1.5 s. The pile lights softly to say "heard you" (the Draw step's own light,
fading by itself), and the draw plays the instant your turn opens. Their turn is never cut short. A
tap made earlier than that is let go and the turn waits for you as before. The D and T keys work the
same way. Lessons, watching a game, an open sheet, a pause and the opening ritual are left alone.

Checked: practice Blitz, a tap in the hand-over drew exactly one card at the moment the clock started
(4 of 4 turns, touch and the D key); early taps lit the pile and drew nothing; online, an async duel
and a live Blitz duel each drew once from a tap made during the reveal. A permanent check is in the
`blitz` browser suite. No timers or loops were added: the tap is settled at the next redraw of the
piles and the light is a one-shot CSS fade.

### Item 10, one colour grade (tried 2026-12-17, not shipped)

What was tried (`.tmp-probe/grade.py`, git-ignored, run on a copy of a build, never on the source
pictures): one adjustment for all eight sets' tiles and homes, in CIE Lab. Deep shadows lean toward
one shared warm charcoal (the table's), the brightest tones roll off and lean toward the one warm
light (item 3), and the loudest colours are eased by a soft knee on colour strength. Mid-tone
lightness is untouched, so black and white reads exactly as before.

What it did: little you can see. Garden's green and Void's purple calm down a little (colour
strength 59 to 53 and 47 to 38); the other six barely move, because the sets already share one
painter, one light and one frame. And it costs colour separation: yours against theirs dropped from
60 to 54 (Garden against Volcano), 91 to 79 (Void against Garden), 71 to 65 (Sakura against
Garden). A small gain in unity for a measurable loss in readability, across about 160 approved
pictures and the Planet's atlases, so it is not baked. Pictures went to the owner. If it is wanted
after all, the grade moves into `scripts/build-forest-ash.py` and the Planet's atlases are rebuilt
with `scripts/build-planet-tiles.py`.

### Item 11, the readability check (done 2026-12-17)

How it was looked at (`.tmp-probe/readability.ts` and `.tmp-probe/readability.py`, both git-ignored):
a signed-in player's mid-game board for every set as "mine" and every non-Void set as "theirs", at a
phone (390x844 at 3x) and at 4K (3840x2160), each photographed three times: as dealt, with a Grow
card picked (targets lit), and after the opponent's reply. Every tile was measured in its ring (the
part around the number stone) as colour difference (CIE76), under the three kinds of colour
blindness (Machado 2009, full strength) and in black and white (lightness L* only).

What it found:

- **Yours against theirs**: clear in every pairing, in colour (at least 27 apart, Garden against
  Volcano 60) and under red-green colour blindness (at least 20). In black and white the common
  board (Garden against Volcano, every guest's) is far apart (30); three rare pairings of bought or
  earned sets are close in black and white only (Toxic against Cap 8, Dune against Sakura 12, Ocean
  against Toxic 15). Phone and 4K read the same.
- **Targets**: clear. A picked card dims every other cell and the targets keep a lit rim.
- **Empty cells against dark sets: the weak spot.** An opponent's Volcano tile and an empty cell were
  only about 4 apart in black and white (Void about 6), so only the number stone told them apart.
  On the Clay board the empty cells were even lighter than Volcano.
- **The last move**: it is shown while it happens (the landing) and by the "Replay their last turn"
  key; the board keeps no lasting mark. Left as it is (a lasting mark would be a new look on the
  board; the owner's call).
- On the way, the check found that a bought set was not worn in matches (fixed, below).

What changed: **every board ground now sits at one depth.** The five painted boards and Classic are
each scaled (in their pixels, `scripts/build-forest-ash.py --grounds`, `GROUND_TONE` = L* 9) so empty
cells read as a recess below the darkest set. Slate, the default, is about 40% darker; Clay about
64%; Classic about 15%. Each painting keeps its hue and grain, and the chooser still shows the
paintings themselves. It is baked, so it costs nothing while playing. Classic's original is kept in
`art/board/source/` so the bake can be run again from it.

Checked: `board-readability` (new, in CI) reads the built pictures in a real browser: every ground at
L* 9.0, every set at least 9 above the lightest ground, Volcano 12.9. On screen, Volcano against an
empty cell went from 4 to 12 apart in black and white.

### Found by item 11: a bought set was not worn in matches (fixed 2026-12-17)

A signed-in player who bought Sakura, Toxic or Cap and chose it got Garden in practice matches. The
menu's Planet reads what the account owns; closing it (which starting a match does) forgot it, so
the board fell back to the free set. The same code is on the live site. Two smaller faults were in
the same place: a board drew its homes from one choice and later tiles from another (a Dune home
with Garden tiles), and an online duel could keep the last practice opponent's set.

Now closing the Planet keeps what the account owns (only a different account or a sign-out clears
it), a board keeps the pair of sets it was set up with for every tile it draws, and an online duel
clears the practice choice first (`web/src/online/skin-switch.ts`, `web/src/ui/defaultArtBoard.ts`,
`web/src/app/online-boot.ts`). Checked by `skin-locks` and `board-one-set` (unit) and the new
`owned-set-match` browser suite (in CI): a Sakura owner's home and every tile are Sakura, the
opponent's tiles match its home, a guest still gets Garden.

### Item 12, evening warmth (done 2026-12-17)

In the evening the match's table (the darker felt behind the board) takes a faint amber, by the
player's own clock: none by day, rising from five, full from half past seven, gone again by midnight.
Only the felt warms; the board, the cards and the interface do not. The Ink theme stays plain.

How (`web/src/ui/evening.ts`, `evening.css`): one CSS number, `--evening` (0 to 1), on the page,
written when the page opens, when it comes back, and on a tap when it has moved. The tint is a still
background colour on the felt layer that already exists, at most 4% amber: no animation, no extra
layer, no timer. Browser checks keep it off unless they ask, with the Planet sun's own switch
(`?sun=20` shows the evening at any time, `?sun=clock` follows the clock), so pictures never change
with the time of day. To switch it off for good, set `--evening-alpha` to 0 in `evening.css`.

