/**
 * Which pin a press at `x` is meant for: the one whose centre is nearest (the earlier one on a
 * tie), or -1 when there is none. The pins are 44px keys that may overlap; without this the key
 * built last would answer for its neighbour.
 */
export const nearestPin = (x: number, centres: readonly number[]): number => {
  let best = -1;
  let gap = Infinity;
  centres.forEach((centre, i) => {
    const d = Math.abs(centre - x);
    if (d < gap) {
      gap = d;
      best = i;
    }
  });
  return best;
};
