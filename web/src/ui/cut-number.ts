/**
 * THE CUT'S NUMBER, ONE FORM FOR THE GAME AND FOR /content (owner, 2026-12-03: "they should never
 * have underscore, be smaller, and maybe use typeface font"; picked from the options sheet as B).
 * The game's own numerals, small, with a soft dark edge so they read on grass and on stone alike.
 * No box, no border, no bounce, and never a line under them. A Big/Huge cut is one step larger.
 * The game (effects.ts) and the Content Studio (studio/render.ts) both read these sizes, so a clip
 * always shows the number the way the game does.
 */
export const CUT_NUMBER_FACE = "'Futasaku Numerals'";
export const CUT_NUMBER_PX = Object.freeze({ minor: 15, major: 18 });

export const CUT_NUMBER_CSS = `
#cut-float .float {
  transform: translate(-50%, -100%);
  padding: 0; border: 0; border-radius: 0; background: none;
  font-family: ${CUT_NUMBER_FACE}, var(--font-display, serif);
  font-weight: 700; font-size: ${CUT_NUMBER_PX.minor}px; line-height: 1; letter-spacing: .04em;
  font-variant-numeric: lining-nums tabular-nums;
  text-decoration: none;
  color: #f1eadc;
  text-shadow: 0 1px 0 rgba(12, 13, 14, .72), 0 0 6px rgba(12, 13, 14, .55);
}
#cut-float .float.major { font-size: ${CUT_NUMBER_PX.major}px; }
#cut-float .float.bad { color: #e2a999; }
`;
