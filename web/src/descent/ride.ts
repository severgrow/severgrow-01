// HOW THE HOME TILE RIDES (owner, 2026-12-23): the numbers of the flight between the Planet and a match.
// Pure: no page, no clock. `t` is the way down, 0 on the whole globe and 1 on the board; the way up reads
// the same numbers backwards.

export const RIDE = Object.freeze({
  /** THERE IS ONE TILE, AND IT LIES ON THE GROUND (owner, 2026-12-31: "the perspective of it when planet zooms out is
   *  off and cheap"). Far away it is the globe's own, in the globe's own perspective and light; the match's tile is laid
   *  over it only on the last of the way down, where the ground already lies flat under the eye. */
  overFrom: .56, overTo: .74,
  /** The board begins to show when the ground under it is this much of its own size, and is whole at that. */
  boardFrom: .3, boardFull: .84,
  /** A chapter of the campaign wears its own two sets: on the way down my land turns into the set I play. */
  turnFrom: .64, turnTo: .84,
  /** No globe came (offline, a slow start): the tile waits this long and then goes. */
  waitMs: 2600,
  /** A globe took the tile and never said it was done (its graphics were lost, or it hardly draws): longer than any ride, then it goes. */
  rideMs: 6000,
});
export const FOLD = Object.freeze({ ms: 560, /** When the name comes back. */ nameAt: .62, /** The ground comes up under the tile, */ restMs: 460, /** ...is whole in this long (descent.css), */ groundMs: 200, /** the tile sinks into it (it becomes the globe's own), and only then the camera leaves. */ sinkMs: 260, /** How high over the ground it lies until then. */ over: .07 });

const smooth = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

/** How much of the match's own tile is laid over the globe's on the way down. */
export const homeLight = (t: number): number => smooth((t - RIDE.overFrom) / (RIDE.overTo - RIDE.overFrom));
/** The way home, `rest` ms before the camera leaves: how far the tile has sunk into its land. No land of mine there: it stays
 *  until the camera is moving, and is gone before the ground leans away. */
export const homeSunk = (rest: number, t: number, mine: boolean, shown = Infinity): number =>
  // (`shown`: how long the ground has been coming up. A slow phone skips frames: the tile never thins out over ground still dark.)
  // (...and a phone too slow for even that has the camera leave first: then the ground turns away, and no tile may ride over it.)
  (mine ? Math.max(Math.min(smooth(1 - rest / FOLD.sinkMs), smooth((shown - FOLD.groundMs) / 160)), smooth(t / .1)) : smooth(t / .3));
/** ...and how much larger it is until then: it lifts a little as the ground comes up, and is laid down. */
export const homeLift = (rest: number, sunk: number): number => 1 + FOLD.over * smooth((FOLD.restMs - rest) / (FOLD.restMs - FOLD.sinkMs)) * (1 - sunk);
/** How far my land's own set has turned into the one worn in the match. */
export const homeTurn = (t: number): number => smooth((t - RIDE.turnFrom) / (RIDE.turnTo - RIDE.turnFrom));
/** The board on that ground: its size (1 = its own) and how much of it is lit. */
export const boardPose = (scale: number): { scale: number; light: number } => ({ scale, light: smooth((scale - RIDE.boardFrom) / (RIDE.boardFull - RIDE.boardFrom)) });

/** The fold at `u` (0-1): how far it has gone, its edge has melted, its picture has turned into land, its home has stood up. */
export const foldAt = (u: number): { go: number; melt: number; turn: number; stand: number } => ({
  go: smooth(u), melt: smooth((u - .06) / .56), turn: smooth((u - .4) / .42), stand: smooth((u - .62) / .38),
});
