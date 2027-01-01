// THE HAND THAT SHOWS THE MOVE, AND THE CARD IT CARRIES. The hand is one smooth shape: a finger and a palm in the mark's
// cream, a thumb, nothing else (owner, 2027-01-01: "I like it but could look a bit simpler better shape"; it was made of
// dots). The card it carries is still the display's own dots. Drawn once on a small canvas and only ever moved after
// that. No words, no pictures to download.
import { ledGlyph } from '../player/led-cells.js';

/** The hand, upright, its fingertip at 0,0: one line round a finger, a rounded fist and a thumb, every corner soft. */
export const HAND = 'M-6.5 6.5A6.5 6.5 0 0 1 6.5 6.5V18.5Q6.5 22 10 22H12.5A11.5 11.5 0 0 1 24 33.5V39A18 18 0 0 1 6 57H4.5C-3 57-7.5 53.5-10.5 48.5L-17.3 37.2C-20 32.6-14.6 28.4-10.8 31.8L-8.6 33.7Q-6.5 35.5-6.5 32.5Z';
/** It reaches in from the lower right, as a right hand does. */
export const LEAN = -16;
/** Its picture, in px, with room for the shadow; and the fingertip in it. */
export const PICTURE = Object.freeze({ w: 68, h: 74 });
export const TIP = Object.freeze({ x: 16, y: 5 });

const INK = '#f7f0e2';

const paint = (cols: number, rows: number, dot: number, at: (x: number, y: number) => string | null, back?: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  c.width = Math.ceil(cols * dot * dpr);
  c.height = Math.ceil(rows * dot * dpr);
  c.style.width = `${cols * dot}px`;
  c.style.height = `${rows * dot}px`;
  const g = c.getContext('2d');
  if (!g) return c;
  g.scale(dpr, dpr);
  back?.(g);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const ink = at(x, y);
    if (!ink) continue;
    g.fillStyle = ink;
    g.beginPath();
    g.arc((x + 0.5) * dot, (y + 0.5) * dot, dot * 0.46, 0, Math.PI * 2);
    g.fill();
  }
  return c;
};

export const handPicture = (): HTMLCanvasElement => paint(PICTURE.w, PICTURE.h, 1, () => null, (g) => {
  const shape = new Path2D(HAND);
  g.translate(TIP.x, TIP.y);
  g.rotate((LEAN * Math.PI) / 180);
  // its shadow first (the lamp is above), then a thin dark edge, so it stands off a card, grass and the dark alike
  g.save();
  g.shadowColor = 'rgba(0,0,0,.6)';
  g.shadowBlur = 7 * g.getTransform().a;
  g.shadowOffsetY = 2.5 * g.getTransform().a;
  g.fill(shape);
  g.restore();
  g.lineJoin = 'round';
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(20,18,14,.6)';
  g.stroke(shape);
  const light = g.createLinearGradient(-6, 0, 16, 58);
  light.addColorStop(0, '#fcf2dc');
  light.addColorStop(1, '#dccbab');
  g.fillStyle = light;
  g.fill(shape);
});

/** The colours of the four suits and the Bomb, as light (the hand's own card colours). */
const SUIT = Object.freeze(['#a4dd4f', '#c57be0', '#62c3ec', '#ff6a4a']);
/** The Bomb, seven dots wide. */
const BOMB: readonly string[] = ['...#...', '..###..', '.#####.', '.#####.', '.#####.', '..###..', '...#...'];

/** A card made of dots: its edge and its number, in its suit's light. */
export const cardPicture = (suit: number | null, rank: number): HTMLCanvasElement => {
  const cols = 11, rows = 15, dot = 3.6;
  const ink = suit === null ? '#f4b45a' : SUIT[suit] ?? INK;
  const glyph = suit === null ? BOMB : ledGlyph(String(rank));
  const gx = Math.floor((cols - glyph[0]!.length) / 2), gy = Math.floor((rows - glyph.length) / 2);
  const edge = (x: number, y: number): boolean => (x === 0 || x === cols - 1 || y === 0 || y === rows - 1)
    && !((x === 0 || x === cols - 1) && (y === 0 || y === rows - 1));
  const on = (x: number, y: number): boolean => { const v = glyph[y - gy]?.[x - gx]; return v === '1' || v === '#'; };
  return paint(cols, rows, dot, (x, y) => (edge(x, y) || on(x, y) ? ink : null), (g) => {
    g.fillStyle = 'rgba(10,11,10,.86)';
    g.beginPath();
    g.roundRect(0, 0, cols * dot, rows * dot, 6);
    g.fill();
  });
};
