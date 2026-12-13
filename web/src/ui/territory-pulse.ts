/**
 * THE LIVING TERRITORY, ON THE GRAPHICS LAYER (performance pass, 2026-12-13).
 *
 * Two endless effects live on joined territory: a faint heartbeat that travels each branch outward
 * from home, and one pool of light that walks the whole territory. Both used to be things only the
 * page itself can draw: the heartbeat animated a dash offset and a stroke opacity, the light was an
 * SVG motion element. A browser restyles EVERY animated element on each frame the page has to
 * draw, so from the second turn on (once any territory is joined) every waiting screen cost 45-110
 * style passes and 40-60 layouts a second: 780-1,030 ms of work per second at 4x CPU slowdown, on a
 * board where nothing was happening (docs/PERFORMANCE-RELIABILITY-2026-11.md, 2026-12-13).
 *
 * Here both move with `transform` and `opacity` only, which the browser's compositor runs alone:
 *  - a branch is a short dash inside a frame laid along the branch (start at the first tile, x axis
 *    toward the second, 100 units long), so ONE set of constant keyframes slides every dash, however
 *    long its branch (a keyframe that reads a custom property cannot leave the page: style.css,
 *    "FIVE BAKED AMPLITUDES");
 *  - the light is one script animation, so idle sleep rests it like any other loop (the SVG motion
 *    element never rested).
 * Pure helpers plus one start function; the board (ui/board.ts) owns the elements.
 */

export type Point = { x: number; y: number };

/** The light's name for idle sleep (ui/idle-sleep.ts RESTING_LOOPS). */
export const TERRITORY_LIGHT_ID = 'territory-light';

/** A branch is this long in its own frame, whatever its length on the board. */
export const BRANCH_UNITS = 100;
/** The heartbeat's dash, in the same units: 13% of the branch, as the dash pattern was. */
export const BRANCH_DASH = 13;

/** The frame of one branch: `transform` goes on its group, `scale` tells the stroke how much thinner
 *  to be drawn so it is the same width on the board. */
export const branchFrame = (a: Point, b: Point): { scale: number; transform: string } => {
  const scale = Math.max(Math.hypot(b.x - a.x, b.y - a.y), 0.01) / BRANCH_UNITS;
  const degrees = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return { scale, transform: `translate(${a.x.toFixed(2)},${a.y.toFixed(2)}) rotate(${degrees.toFixed(2)}) scale(${scale.toFixed(4)})` };
};

/** The light's glow over one walk: [moment 0..1, opacity]. Faint on the home tile where the walk
 *  begins, full for most of it, gone as it ends. */
export const LIGHT_GLOW: readonly (readonly [number, number])[] = [[0, 0.12], [0.08, 0.53], [0.88, 0.53], [1, 0]];

/** One walk of the light: every stop of the route at a steady speed, and the glow on top. */
export const lightKeyframes = (route: readonly Point[]): Keyframe[] => {
  const travelled = [0];
  for (let i = 1; i < route.length; i++) travelled.push(travelled[i - 1]! + Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.y - route[i - 1]!.y));
  const total = travelled[travelled.length - 1] ?? 0;
  const last = Math.max(1, route.length - 1);
  const stops: Keyframe[] = route.map((point, i) => ({
    offset: i === route.length - 1 ? 1 : total > 0 ? travelled[i]! / total : i / last,
    transform: `translate(${point.x.toFixed(2)}px, ${point.y.toFixed(2)}px)`,
  }));
  for (const [offset, opacity] of LIGHT_GLOW) {
    const same = stops.find((stop) => stop.offset === offset && stop.opacity === undefined);
    if (same) same.opacity = opacity;
    else stops.push({ offset, opacity });
  }
  // A stable sort: stops that share a moment keep the order of the route.
  return stops.map((stop, i) => ({ stop, i })).sort((p, q) => (p.stop.offset as number) - (q.stop.offset as number) || p.i - q.i).map(({ stop }) => stop);
};

/** How far into its walk a light is at this page time, so a rebuilt light carries on instead of
 *  starting over. The volcano's light runs 3.2 s ahead of the tree's, as it always has. */
export const lightLeadMs = (clockMs: number, durationMs: number, owner: 0 | 1): number => {
  const at = (Number.isFinite(clockMs) ? clockMs : 0) + (owner ? 3200 : 0);
  return ((at % durationMs) + durationMs) % durationMs;
};

/** Start the walk. Null where the browser cannot animate this element from script: the light then
 *  simply stays off (its own opacity is 0). */
export const startTerritoryLight = (light: SVGElement, route: readonly Point[], durationMs: number, owner: 0 | 1, clockMs: number): Animation | null => {
  if (typeof light.animate !== 'function' || route.length < 2) return null;
  try {
    const animation = light.animate(lightKeyframes(route), { duration: durationMs, iterations: Infinity, delay: -lightLeadMs(clockMs, durationMs, owner) });
    animation.id = TERRITORY_LIGHT_ID;
    return animation;
  } catch {
    return null;
  }
};
