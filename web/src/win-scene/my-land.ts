// MY REAL LAND ON THE PLANET, for the winning scene (owner, 2026-12-31: "if player has tiles it's his actual tiles
// map from the planet"). The Planet belongs to the online layer and the win to the match; neither may import the
// other, so they meet here, as the camera does in descent/pad.ts. Read once, when a win is painted.

/** Tiles by their place seen from my home there, `q,r`: mine, and everybody else's with their colour. */
export type MyLand = { mine: ReadonlySet<string>; others: ReadonlyMap<string, string> };

let ask: (() => MyLand | null) | null = null;
export const offerLand = (from: () => MyLand | null): void => { ask = from; };
/** Null for a guest, offline, or before the first tile: then the planet wears the land just won. */
export const landOnPlanet = (): MyLand | null => { const land = ask?.() ?? null; return land?.mine.size ? land : null; };

/** The planet's claims as seen from one of my tiles, no farther than `reach` tiles: the ball shows no more. */
export const landFrom = (claims: readonly { cellId: string; ownerId: string; colour: string }[], me: string | null, home: string | null, reach: number): MyLand | null => {
  if (!me || !home) return null;
  const at = (id: string): [number, number] => id.split(',').map(Number) as [number, number];
  const [hq, hr] = at(home);
  const mine = new Set<string>(), others = new Map<string, string>();
  for (const c of claims) {
    const [cq, cr] = at(c.cellId), q = cq - hq, r = cr - hr;
    if (!((Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2 <= reach)) continue;
    if (c.ownerId === me) mine.add(`${q},${r}`); else others.set(`${q},${r}`, c.colour);
  }
  return { mine, others };
};
