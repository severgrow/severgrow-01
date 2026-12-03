// CONTENT STUDIO — THE HAND'S FAN (pure): where every card sits at a time, and where a played card
// flies from.
//
// The fan is symmetric about the centre line and wholly inside its slot. A played card leaves a gap
// and the rest slide together, so the hand is symmetric before, during and after a move.
//
// A PLAYED CARD FLIES FROM WHERE IT SITS (owner, 2026-12-03: "the cards must travel from hand onto
// the board during action from the position they're in in hand. right now the switch the position in
// hand in order to travel onto the board but this can't happen - natural flight from the hand onto
// the board"). Its flight starts on its seat at the moment it is played, wherever the closing fan
// has carried it by then. (Before: it flew from where it sat when the shot began, so the second and
// third card of a move jumped back to an old place first.)
import { COLUMN, LAYOUT, easeInOut, easeOut } from './script.js';
import type { HandCue } from './script.js';

/** A card's own proportions (the game's card art). */
export const CARD_ASPECT = 256 / 356;

export type Seat = { x: number; y: number; rot: number };

export type Fan = {
  /** A card's size in frame pixels. */
  w: number;
  h: number;
  /** How far each card has left the fan at a time (0 in it, 1 out of it). */
  gone: (t: number) => number[];
  /** How far a drawn card still has to come (1 not yet in the fan, 0 in it). */
  coming: (id: number, t: number) => number;
  /** How far a thrown card has gone (0 in the fan, 1 out of it). */
  going: (id: number, t: number) => number;
  /** How far the near miss's missing card is in the fan (0-1). */
  ghostIn: (t: number) => number;
  /** How many cards' worth of room the fan is laid out for at a time. */
  present: (t: number) => number;
  /** Where card `i` sits in the fan at a time. */
  seat: (i: number, t: number) => Seat;
  /** Where the place after the last card is (the near miss's missing card stands there). */
  seatAfter: (t: number) => Seat;
  /** Where card `i`'s flight to the board starts: its seat at the moment it is played. Null when it is not played. */
  flightFrom: (i: number) => Seat | null;
};

const made = new WeakMap<HandCue, Fan>();

export const fanOf = (hand: HandCue): Fan => {
  const known = made.get(hand);
  if (known) return known;
  const slot = LAYOUT.slots.hand;
  const n = hand.cards.length + (hand.ghost ? 1 : 0);
  // Each card's turned corners are measured, so the fan's highest point is the slot's top and its
  // lowest the slot's bottom, whatever the number of cards.
  const turn = (off: number): number => (off * Math.min(3.2, 20 / Math.max(1, n)) * Math.PI) / 180;
  const half = (w: number, h: number, rot: number): number => (h / 2) * Math.cos(rot) + (w / 2) * Math.abs(Math.sin(rot));
  const edge = turn((n - 1) / 2);
  const dip = (off: number): number => off * off * 1.3;
  // the tallest a card can be: a lit centre card must still clear the top, an edge card the bottom
  const fit = (h: number): boolean => {
    const w = h * CARD_ASPECT;
    const top = slot.y + half(w, h, 0);
    return top + dip((n - 1) / 2) + half(w, h, edge) <= slot.y + slot.h;
  };
  let h = slot.h;
  while (h > 40 && !fit(h)) h -= 1;
  const w = h * CARD_ASPECT;
  // the top of the centre card is the top of the slot (a lit card grows a few pixels past it)
  const cy = slot.y + half(w, h, 0);
  const span = slot.w - w * Math.cos(edge) - h * Math.abs(Math.sin(edge));
  const back = (t: number): number => (hand.resetAt !== undefined ? easeInOut((t - hand.resetAt) / 320) : 0);
  const coming = (id: number, t: number): number => (hand.fresh?.cards.includes(id) ? 1 - easeOut((t - hand.fresh.at) / 420) : 0);
  const going = (id: number, t: number): number => {
    const drop = hand.drops?.find((d) => d.card === id);
    return drop ? easeInOut((t - drop.at) / 420) : 0;
  };
  const gone = (t: number): number[] =>
    hand.cards.map((card) => {
      const play = hand.plays.find((p) => p.card === card.id);
      const played = play ? easeInOut((t - play.at - play.ms * 0.35) / 420) * (1 - back(t)) : 0;
      return Math.max(played, coming(card.id, t), going(card.id, t));
    });
  const ghostIn = (t: number): number => (hand.ghost ? Math.min(easeInOut((t - hand.ghost.from) / 320), 1 - easeInOut((t - hand.ghost.to) / 320)) : 0);
  const layout = (i: number, weights: readonly number[], count: number): Seat => {
    const gap = count > 1 ? Math.min(w * 0.94, span / (count - 1)) : 0;
    let before = 0;
    for (let k = 0; k < i && k < weights.length; k++) before += 1 - weights[k]!;
    const off = before - (count - 1) / 2;
    return { x: COLUMN.centre + off * gap, y: cy + dip(off), rot: (off * Math.min(3.2, 20 / Math.max(1, count)) * Math.PI) / 180 };
  };
  const present = (t: number): number => gone(t).reduce((sum, w0) => sum + (1 - w0), 0) + ghostIn(t);
  const seat = (i: number, t: number): Seat => layout(i, gone(t), present(t));
  const fan: Fan = {
    w, h, gone, coming, going, ghostIn, present, seat,
    seatAfter: (t) => layout(hand.cards.length, gone(t), present(t)),
    flightFrom: (i) => {
      const card = hand.cards[i];
      const play = card ? hand.plays.find((p) => p.card === card.id) : undefined;
      return play ? seat(i, play.at) : null;
    },
  };
  made.set(hand, fan);
  return fan;
};
