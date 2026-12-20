// THE KEY GROWS INTO THE SCREEN (Final-20 item 4, "screens that flow into each other"; built
// 2026-12-20). A screen opened from a key the player can see grows out of that key: it starts at
// SCREEN_GROW of its size, anchored on the key's centre, and comes up to full size in the same breath
// and curve as every other arrival (INTERFACE_MOTION.open, easeOpen). Going back, it folds into the
// same key. A screen opened from nowhere visible (a deep link, the end of a mode) keeps its rise.
//
// WHY NOT THE BROWSER'S VIEW TRANSITIONS (the idea as first listed): measured 2026-12-20 in Chromium
// and WebKit, a tap made while a View Transition runs lands on no key at all — it hits the page root,
// and the key under the finger never hears it. The game never loses a tap (AAA-7). The grow is the
// game's own surface motion instead: one transform + opacity animation on the compositor, the live
// screen under the finger the whole time, Reduce motion honoured by the same primitive, nothing left
// running at rest. Pure: no DOM here, so the arithmetic is pinned by `screen-grow.test.ts`.

/** How small a screen starts when it grows out of its key (and ends when it folds back in). */
export const SCREEN_GROW = 0.94;

type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };

/**
 * The transform origin that makes a screen grow out of `key`: the key's centre, in the screen's own
 * box. A `.screen` is fixed to the viewport (inset 0), so by default its box starts at 0,0.
 */
export const growOrigin = (key: Box, screen: { readonly left: number; readonly top: number } = { left: 0, top: 0 }): string =>
  `${Math.round(key.left + key.width / 2 - screen.left)}px ${Math.round(key.top + key.height / 2 - screen.top)}px`;

/** A key the player can see: it has a box on screen. A hidden or collapsed key grows nothing. */
export const growsFrom = (key: Box | null): key is Box => !!key && key.width > 0 && key.height > 0;
