// CONTENT STUDIO — a card in a clip sits under the game's one lamp.
//
// The game lights every card from above (ui/card-light.css, "3. ONE LIGHT"): a hairline of the
// material's rim light on the top edge and a hairline of shade on the bottom edge. A clip paints its
// cards on a canvas, so it cannot wear that stylesheet; it paints the same two hairlines from the
// same sources: the rim light's colour and strength are the game's materials (logic/materials.ts,
// ui/geom.ts), and the two numbers a stylesheet holds (how wide each hairline is, how much of the
// rim's strength it takes) are held to ui/card-light.css by web/tests/studio-game-look.test.ts.
import { materialsOf } from '../logic/materials.js';
import { DEFAULT_THEME } from '../logic/themes.js';
import { FULL_LOOK } from '../ui/geom.js';

/** ui/card-light.css: `inset 0 1px 0 var(--cl-rim)` at 60% of the rim's strength, `inset 0 -1.5px 0 var(--cl-lip)` at 90%. */
export const CARD_LIGHT = Object.freeze({ rim: { px: 1, share: 0.6 }, lip: { px: 1.5, share: 0.9 } });
/** How wide the game's hand card is on a phone, in its pixels (style.css `--cw`: 13.5vw of a 390-wide screen). */
export const GAME_CARD_WIDTH = 0.135 * 390;

const rgba = (hex: string, alpha: number): string => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${alpha.toFixed(3)})`;
/** The two inks: the board's rim light and plain shade, each at its share of the rim's strength. */
export const cardLightInks = (): { rim: string; lip: string } => ({
  rim: rgba(materialsOf(DEFAULT_THEME).colors.rimLight, FULL_LOOK.rim * CARD_LIGHT.rim.share),
  lip: rgba('#000000', FULL_LOOK.rim * CARD_LIGHT.lip.share),
});

const corner = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void => {
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
};

/**
 * Paint the lamp's two hairlines on a card `w` by `h` centred on the origin, with corner radius `r`:
 * light along the top edge, shade along the bottom edge, both following the corners (what an inset
 * shadow with no blur is: the card, less the same card moved a hairline down, or up).
 */
export const paintCardLight = (g: CanvasRenderingContext2D, w: number, h: number, r: number): void => {
  const px = w / GAME_CARD_WIDTH;
  const inks = cardLightInks();
  const hairline = (shift: number, ink: string): void => {
    g.save();
    g.beginPath();
    corner(g, -w / 2, -h / 2, w, h, r);
    g.clip();
    g.beginPath();
    corner(g, -w / 2, -h / 2, w, h, r);
    corner(g, -w / 2, -h / 2 + shift, w, h, r);
    g.fillStyle = ink;
    g.fill('evenodd');
    g.restore();
  };
  hairline(CARD_LIGHT.rim.px * px, inks.rim);
  hairline(-CARD_LIGHT.lip.px * px, inks.lip);
};
