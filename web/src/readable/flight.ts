// The numbers of cue 2: the won board gathers into a tile and lands on the tile just grown. Pure.

export const FLIGHT = Object.freeze({
  /** The board picture draws in to a tile's shape (ms). */
  gather: 520,
  /** The tile crosses to The Planet (ms). */
  fly: 760,
  /** It sets down and is gone; the Planet's own rings take over (ms). */
  land: 240,
  /** The most the arc rises above a straight line (px). */
  maxLift: 56,
  /** The share of the distance the arc rises by, before `maxLift` caps it. */
  lift: 0.16,
  /** The smallest the picture ever gets, so it never lands as a dot. */
  minScale: 0.06,
  /** The hexagon's radius, in percent of the picture, loose (start) and tight (a tile). */
  loose: 64,
  tight: 50,
});

export type FlightPoint = { x: number; y: number; scale: number };
export type FlightPlan = { start: FlightPoint; mid: FlightPoint; land: FlightPoint };

/** `from`: the picture's centre and size on screen. `to`: the grown tile's centre and its width. */
export const flightPlan = (from: { x: number; y: number; size: number }, to: { x: number; y: number; tile: number }): FlightPlan => {
  const scale = Math.min(1, Math.max(FLIGHT.minScale, to.tile / Math.max(1, from.size)));
  const lift = Math.min(FLIGHT.maxLift, Math.hypot(to.x - from.x, to.y - from.y) * FLIGHT.lift);
  return {
    start: { x: from.x, y: from.y, scale: 1 },
    mid: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - lift, scale: (1 + scale) / 2 },
    land: { x: to.x, y: to.y, scale },
  };
};

/** The points of the arc, start to landing: one smooth curve through `mid` (a quadratic Bézier). */
export const flightPath = (plan: FlightPlan, steps = 8): FlightPoint[] => {
  const { start, mid, land } = plan;
  const cx = 2 * mid.x - (start.x + land.x) / 2, cy = 2 * mid.y - (start.y + land.y) / 2;
  const out: FlightPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    out.push({ x: u * u * start.x + 2 * u * t * cx + t * t * land.x, y: u * u * start.y + 2 * u * t * cy + t * t * land.y, scale: start.scale + (land.scale - start.scale) * t });
  }
  return out;
};

/** A flat-topped hexagon as a CSS clip, `radius` in percent of the box: always the same six points. */
export const hexClip = (radius: number): string => {
  const points: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    points.push(`${(50 + radius * Math.cos(a)).toFixed(2)}% ${(50 + radius * Math.sin(a)).toFixed(2)}%`);
  }
  return `polygon(${points.join(', ')})`;
};
