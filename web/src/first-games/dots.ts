// THE HAND THAT SHOWS THE MOVE, AND THE CARD IT CARRIES: pictures made of the display's own dots, so the help in
// the first games speaks the same language as the rest of the machine. Drawn once on a small canvas and only
// ever moved after that. No words, no pictures to download.
import { ledGlyph } from '../player/led-cells.js';

/** `#` light, `o` the dark dot that keeps it readable on any tile. The fingertip is the first row. */
export const HAND: readonly string[] = Object.freeze([
  '....ooo.......',
  '...o###o......',
  '...o###o......',
  '...o###o......',
  '...o###ooo....',
  '...o###o##oo..',
  '...o###o##o#oo',
  '.ooo###o##o##o',
  'o##o#########o',
  'o###o########o',
  'o############o',
  '.o###########o',
  '..o##########o',
  '..o#########o.',
  '...o########o.',
  '...oooooooooo.',
]);
/** Where the fingertip is, in dots from the top left. */
export const TIP = Object.freeze({ x: 5, y: 0 });
export const DOT = 3.4;

const INK = Object.freeze({ light: '#f7f0e2', dark: 'rgba(9,9,8,.92)' });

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
    // (the dark dots are fuller, so the hand stands off whatever it is over)
    g.arc((x + 0.5) * dot, (y + 0.5) * dot, dot * (ink === INK.dark ? 0.62 : 0.46), 0, Math.PI * 2);
    g.fill();
  }
  return c;
};

export const handPicture = (): HTMLCanvasElement => {
  const cols = Math.max(...HAND.map((r) => r.length));
  // the dark first, the light over it
  const c = paint(cols, HAND.length, DOT, (x, y) => (HAND[y]![x] === 'o' || HAND[y]![x] === '#' ? INK.dark : null));
  const g = c.getContext('2d');
  const light = paint(cols, HAND.length, DOT, (x, y) => (HAND[y]![x] === '#' ? INK.light : null));
  if (g) { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(light, 0, 0); }
  return c;
};

/** The colours of the four suits and the Bomb, as light (the hand's own card colours). */
const SUIT = Object.freeze(['#a4dd4f', '#c57be0', '#62c3ec', '#ff6a4a']);
/** The Bomb, seven dots wide. */
const BOMB: readonly string[] = ['...#...', '..###..', '.#####.', '.#####.', '.#####.', '..###..', '...#...'];

/** A card made of dots: its edge and its number, in its suit's light. */
export const cardPicture = (suit: number | null, rank: number): HTMLCanvasElement => {
  const cols = 11, rows = 15, dot = 3.6;
  const ink = suit === null ? '#f4b45a' : SUIT[suit] ?? INK.light;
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
