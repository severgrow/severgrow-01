// THE PLANET NEVER DRAWS MORE PIXELS THAN A 4K SCREEN HAS (desktop pass D7, 2026-12-16).
//
// The Planet's canvas covers the whole window and is redrawn on every frame while the planet turns,
// glides, or its stars drift where space shows around it (sphere/planet.ts). That work grows with
// the canvas. Phones, laptops, 1080p, 1440p and 4K screens keep their full sharpness (the screen's
// own pixel ratio, at most 2, as before). Only bigger canvases, such as a 2560 x 1440 window at 2x
// on a 5K-class monitor (5120 x 2880), draw at a 4K screen's pixel count and the browser scales the
// picture up: 1.5 device pixels per CSS pixel there instead of 2. Pure: web/tests/planet-pixel-budget.test.ts.

/** The most device pixels the Planet's canvas draws: a 4K screen (3840 x 2160). */
export const PLANET_MAX_PIXELS = 3840 * 2160;

/** Device pixels per CSS pixel for a Planet canvas `width` x `height` CSS px on a `dpr` screen. */
export const planetPixelRatio = (width: number, height: number, dpr: number): number => {
  const base = Math.min(Number.isFinite(dpr) && dpr > 0 ? dpr : 1, 2);
  const area = Math.max(1, width) * Math.max(1, height);
  return Math.min(base, Math.sqrt(PLANET_MAX_PIXELS / area));
};

/** The same, as the renderer's `quality` (a share of the capped device ratio; 1 = unchanged). */
export const planetQuality = (width: number, height: number, dpr: number): number => {
  const base = Math.min(Number.isFinite(dpr) && dpr > 0 ? dpr : 1, 2);
  return planetPixelRatio(width, height, dpr) / base;
};
