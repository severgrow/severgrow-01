// Where the light lies on a card, worked out from how the card and the phone are turned. Pure.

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
