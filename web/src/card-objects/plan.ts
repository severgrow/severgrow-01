// Where the light lies on a card, worked out from how the card and the phone are turned. Pure.
import { cardStackPose, type CardStackPose } from '../ui/card-stack.js';

/** One lamp, above the table. `perDeg`: how far a degree of a card's own turn in the fan moves the
 *  light over its face, so it lies on the middle of the hand and runs off to its sides; `perTilt`: the
 *  same for a degree of the phone (15 degrees carry it from one end of the hand to the other). */
export const FOIL = Object.freeze({ mid: 50, perDeg: 4.6, perTilt: 4.2, step: 1.5, everyMs: 34, follow: .02, reach: 20 });

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The light's place on a card turned `rot` degrees while the table is tilted `tilt` degrees: 0 to 100. */
export const foilAt = (rot: number, tilt: number): number => Math.round(clamp(FOIL.mid + rot * FOIL.perDeg + tilt * FOIL.perTilt, 0, 100));

/** A hand is never held flat or still. The way the phone is held becomes the level it is read from
 *  (slowly), and a change smaller than `step` degrees is a trembling hand, not a tilt. */
export type Tilt = { level: number | null; at: number };
export const readTilt = (was: Tilt, degrees: number): Tilt => {
  if (!Number.isFinite(degrees)) return was;
  if (was.level === null) return { level: degrees, at: 0 };
  let off = degrees - was.level;
  if (off > 180) off -= 360; else if (off < -180) off += 360;
  const level = was.level + off * FOIL.follow;
  const at = clamp(off, -FOIL.reach, FOIL.reach);
  return { level, at: Math.abs(at - was.at) >= FOIL.step ? at : was.at };
};
/** Left-right lean as the player sees it: `gamma` upright, `beta` when the phone lies on its side. */
export const leanOf = (o: { beta: number | null; gamma: number | null }, angle: number): number =>
  angle === 90 ? o.beta ?? NaN : angle === 270 || angle === -90 ? -(o.beta ?? NaN) : o.gamma ?? NaN;

/**
 * ONE LAMP OVER THE WHOLE HAND (owner, 2026-12-22: "the light on cards in hand looks unnatural if it's
 * the same on each card"). It hangs above and to the left of the middle card, in card widths; every card
 * is lit from there, so each catches it by its own place and its own turn in the fan: the ones under it
 * along their top, the ones to either side from the side that faces it, the far ones less.
 *
 * And no two cards have been played with alike: each has its own bow (`crest`: where its face stands
 * highest, 0 to 100 across; `lean`: how the bow runs, degrees; `bow`: how strong). Fixed by the card.
 */
export const LAMP = Object.freeze({ x: -1.15, y: -1.75, gap: 0.64, tall: 1.42 });
export type CardLight = { x: number; y: number; crest: number; lean: number; bow: number };
/** Three numbers from 0 to 1 that belong to a card. */
const wear = (id: number, k: number): number => {
  const h = Math.imul((id + 1) * 0x9e3779b1 ^ k * 0x85ebca6b, 0xc2b2ae35);
  return ((h ^ (h >>> 15)) >>> 0) % 1000 / 999;
};
export const lightOn = (index: number, cards: number, rot: number, id: number): CardLight => {
  const dx = LAMP.x - (index - (cards - 1) / 2) * LAMP.gap, dy = LAMP.y, a = -rot * Math.PI / 180;
  const x = 50 + 100 * (dx * Math.cos(a) - dy * Math.sin(a)), y = 50 + 100 / LAMP.tall * (dx * Math.sin(a) + dy * Math.cos(a));
  // the face stands highest toward the lamp, give or take the card's own wear
  const crest = clamp(46 + clamp(dx, -2, 2) * 13 + (wear(id, 1) - 0.5) * 26, 14, 80);
  return { x: Math.round(x), y: Math.round(y), crest: Math.round(crest), lean: Math.round(97 - rot + (wear(id, 2) - 0.5) * 16), bow: Math.round((0.6 + wear(id, 3) * 0.6) * 100) / 100 };
};

/**
 * THE THROW PILE IS ONE TIDY STACK, the same object as the Draw pile beside it (ui/card-stack.ts), top card up.
 * (Owner, 2026-12-27: "the discard pile looks messy sometimes": its two under cards used to lie as they fell, each at
 * its own angle, and the angles changed with every throw.) How the cards under the top one lie, the lowest first, in
 * per cent of the card; the same for every pile of three or more, so the stack never shifts under a landing card.
 */
export const thrownUnder = (n: number): readonly CardStackPose[] => (n < 2 ? [] : n < 3 ? [cardStackPose(3, 1)] : [cardStackPose(3, 2), cardStackPose(3, 1)]);
