// HOW THE HOME TILE RIDES (owner, 2026-12-23): the numbers of the flight between the Planet and a match.
// Pure: no page, no clock. `t` is the way down, 0 on the whole globe and 1 on the board; the way up reads
// the same numbers backwards.

export const RIDE = Object.freeze({
  /** On the whole globe a tile is some 8 px. The home is held at least this high, so the eye has it from the start. */
  seen: 30,
  /** The board begins to show when the ground under it is this much of its own size, and is whole at that. */
  boardFrom: .3, boardFull: .84,
  /** How much of the way it takes to reach that size on the way down, and to let go of it (slower) on the way up. */
  wake: .16, settle: .4,
  /** A chapter of the campaign wears its own two sets: on the way down my land turns into the set I play. */
  turnFrom: .42, turnTo: .68,
  /** No globe came (offline, a slow start): the tile waits this long and then goes. */
  waitMs: 2600,
});
export const FOLD = Object.freeze({ ms: 560, /** When the name comes back. */ nameAt: .62, /** The tile rests while the ground comes up under it, then the camera leaves with it. */ restMs: 240 });

const smooth = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

/** The home's height on screen for a ground whose tile is `tilePx` high; `full` is its height on the board. */
export const homeSize = (tilePx: number, t: number, full: number, wake: number = RIDE.wake): number => {
  const held = Math.min(RIDE.seen, full * .6) * smooth(t / wake) * (1 - smooth((t - .45) / .5));
  return held <= 0 ? tilePx : (tilePx ** 4 + held ** 4) ** .25;
};
export const homeLight = (t: number): number => smooth(t / .1);
/** How far my land's own set has turned into the one worn in the match. */
export const homeTurn = (t: number): number => smooth((t - RIDE.turnFrom) / (RIDE.turnTo - RIDE.turnFrom));
/** The board on that ground: its size (1 = its own) and how much of it is lit. */
export const boardPose = (scale: number): { scale: number; light: number } => ({ scale, light: smooth((scale - RIDE.boardFrom) / (RIDE.boardFull - RIDE.boardFrom)) });

/** The fold at `u` (0-1): how far it has gone, its edge has melted, its picture has turned into land, its home has stood up. */
export const foldAt = (u: number): { go: number; melt: number; turn: number; stand: number } => ({
  go: smooth(u), melt: smooth((u - .06) / .56), turn: smooth((u - .4) / .42), stand: smooth((u - .62) / .38),
});
