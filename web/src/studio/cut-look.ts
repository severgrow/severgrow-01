// CONTENT STUDIO — the count over a cut is spaced and edged as the game's own number over a cut.
//
// The game sets that number in a stylesheet (ui/cut-number.ts `CUT_NUMBER_CSS`): its tracking, and
// two dark edges (a hard one a pixel below, a soft one all round) that let it read on grass and on
// stone. A clip draws its count on a canvas and used to carry its own copies of those numbers, which
// had drifted from the game's. They are READ from the game's rule here instead, the way the game
// reads its film grain from its own stylesheet (player/atmosphere.ts), so the rule is the one place.
//
// (The count's two colours are the owner's choice for clips and stay the clip's: render.ts `COUNT_INK`.)

/** One dark edge: how far it is offset and how soft, in the game's pixels, and its ink. */
export type CutEdge = { dx: number; dy: number; blur: number; ink: string };
export type CutNumberLook = { tracking: number; edges: CutEdge[] };

/** The tracking (in em) and the dark edges of the game's number over a cut, from its own rule. */
export const cutNumberLook = (css: string): CutNumberLook => {
  const rule = /#cut-float \.float \{([^}]*)\}/.exec(css)?.[1] ?? '';
  const tracking = Number(/letter-spacing:\s*([\d.]+)em/.exec(rule)?.[1]);
  const shadow = /text-shadow:\s*([^;]+);/.exec(rule)?.[1] ?? '';
  // (each edge is "x y blur colour"; a comma inside rgba(...) does not end one)
  const edges = shadow.split(/,(?![^(]*\))/).map((part): CutEdge | null => {
    const m = /^\s*(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+(\S.*?)\s*$/.exec(part);
    return m ? { dx: Number(m[1]), dy: Number(m[2]), blur: Number(m[3]), ink: m[4]! } : null;
  });
  if (!Number.isFinite(tracking) || edges.length === 0 || edges.some((edge) => !edge)) throw new Error("the game's rule for the number over a cut could not be read");
  return { tracking, edges: edges as CutEdge[] };
};
