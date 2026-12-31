// WHICH PILE A FINGER WAS GOING FOR. When my Draw step starts the two piles grow and slide to the side
// (player/information.css): on a computer, and on a phone held sideways, the Throw pile then stands where the Draw pile
// stood. A tap already on its way landed on the wrong one and took a card nobody wanted (found 2026-12-31; it cannot be
// undone, a drawn card has been seen). So for as long as an eye needs to see the move, a tap counts for the pile that
// stood there when the finger set off. Pure.
export type Pile = 'deck' | 'discard';
export type Box = { left: number; right: number; top: number; bottom: number };
export type Piles = Readonly<Record<Pile, Box>>;

/** The slide (300 ms, most of it in the first half) and the eye that has to follow it. */
export const AIM_MS = 400;

/** How long after the piles moved the finger landed. A busy page can handle a tap a quarter of a second late, so it goes by
 *  the tap's own time; a stamp that is missing, or on another clock, falls back to now. */
export const sinceMoved = (o: { landed: number; now: number; moved: number }): number =>
  Math.max(0, (o.landed > 0 && o.landed <= o.now ? o.landed : o.now) - o.moved);

const inside = (b: Box, x: number, y: number): boolean => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;

/** The pile the finger set off for: the one that stood there before the slide. Null: nothing to settle, the tap is what it is. */
export const aimedAt = (o: { x: number; y: number; stood: Piles | null; since: number }): Pile | null => {
  if (!o.stood || o.since > AIM_MS) return null;
  return inside(o.stood.deck, o.x, o.y) ? 'deck' : inside(o.stood.discard, o.x, o.y) ? 'discard' : null;
};
