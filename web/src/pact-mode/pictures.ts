// PACT pictures (docs/PACT.md section 13): one small drawing per pact that shows what it asks (owner,
// 2026-12-23: "cut 15 pacts to the best 9, each with a picture and a few words"). They replaced the
// tree leaves, which were pretty and told you nothing. Line art in the plate's own engraving: a lit
// hex is yours, a hollow hex is open ground, the little peak is their home, the little tree is yours,
// gold is the gold hexes, a bar through it says never. Pure strings, built once from a few shapes.

const f = (n: number) => String(Math.round(n * 100) / 100);
const S = 5.4; // a hex's side, on a 48 x 40 drawing
const DX = S * Math.sqrt(3);
const DY = S * 1.5;

/** The centre of the hex `q` right and `r` down from the drawing's own middle hex. */
const at = (q: number, r: number, cx = 24, cy = 20): [number, number] => [cx + DX * (q + r / 2), cy + DY * r];
const corners = (x: number, y: number, s: number): string =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 90);
    return `${f(x + s * Math.cos(a))} ${f(y + s * Math.sin(a))}`;
  }).join('L');
type Ink = 'mine' | 'open' | 'gold' | 'goldopen';
const hex = ([x, y]: [number, number], ink: Ink, s = S - 0.7): string => `<path class="px-${ink}" d="M${corners(x, y, s)}Z"/>`;
/** Their home: a small peak on its hex. */
const peak = ([x, y]: [number, number]): string => hex([x, y], 'open') + `<path class="px-line" d="M${f(x - 3)} ${f(y + 2.2)}L${f(x - 0.9)} ${f(y - 2.2)}H${f(x + 0.9)}L${f(x + 3)} ${f(y + 2.2)}Z"/>`;
/** Your home: a small tree on its hex. */
const tree = ([x, y]: [number, number]): string => hex([x, y], 'open') + `<path class="px-line" d="M${f(x)} ${f(y + 3)}V${f(y)}"/><circle class="px-line" cx="${f(x)}" cy="${f(y - 1)}" r="2.1"/>`;
const word = (x: number, y: number, t: string, size = 9): string => `<text class="px-word" x="${f(x)}" y="${f(y)}" font-size="${size}">${t}</text>`;
/** The line between the two halves of the board. */
const border = (y: number): string => `<path class="px-line px-dash" d="M4 ${f(y)}H44"/>`;
/** Never: a bar through the drawing, cut clear of what is under it. */
const never = '<path class="px-gap" d="M9 35L39 5"/><path class="px-bar" d="M9 35L39 5"/>';

const RING: [number, number][] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];

export const PICTURES: Readonly<Record<string, string>> = {
  // five of yours past the middle line, under their peak
  invader: peak(at(0, 0, 24, 6)) + ([[-1, 1], [0, 1], [-2, 2], [-1, 2], [0, 2]] as [number, number][]).map(([q, r]) => hex(at(q, r, 24, 6), 'mine')).join('') + border(31.5),
  // their tallest tile, tipped over, two times
  topple: `<g transform="rotate(24 20 22)">${hex([20, 20], 'open', 11)}${word(20, 24.6, '9', 13)}</g>` + `<path class="px-line" d="M33 9q6 3 5.6 10M36 16.4l2.7 3.1 2.8-2.9"/>` + word(39.5, 34, '×2', 8.5),
  // your home with every hex around it lit
  hearth: tree(at(0, 0)) + RING.map(([q, r]) => hex(at(q, r), 'mine')).join(''),
  // their home with one of yours at the door
  doorstep: peak(at(0, 0, 24, 14)) + hex(at(0, 1, 24, 14), 'mine') + ([[1, 0], [-1, 1], [-1, 0]] as [number, number][]).map(([q, r]) => hex(at(q, r, 24, 14), 'open')).join(''),
  // the gold centre and three around it
  crown: hex(at(0, 0), 'gold') + RING.map(([q, r], i) => hex(at(q, r), i === 1 || i === 2 || i === 4 ? 'mine' : 'open')).join(''),
  // a wall of high tiles
  hardwood: ([[-1, 0], [0, 0], [1, 0]] as [number, number][]).map(([q]) => hex([24 + q * 14.4, 20], 'open', 8)).join('') + word(9.6, 23.1, '4') + word(24, 23.1, '7') + word(38.4, 23.1, '5'),
  // a bomb, struck through
  pacifist: '<circle class="px-line" cx="22" cy="23" r="9"/><path class="px-line" d="M28.6 16.4l3-3M31.6 13.4q3-3.4 6-.6"/><path class="px-line" d="M16.6 21.4a6 6 0 0 1 4-4.4"/>' + never,
  // yours below the middle line, nothing above it
  homebody: border(13) + ([[-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1]] as [number, number][]).map(([q, r]) => hex(at(q, r, 24, 21), 'mine')).join('') + '<path class="px-line" d="M21 5l6 5M27 5l-6 5"/>',
  // a gold hex, struck through
  modest: hex([24, 20], 'goldopen', 12) + hex([24, 20], 'goldopen', 8.6) + never,
};

/** One pact's drawing as a complete, decorative SVG (the plate's words name it). */
export const pictureSvg = (pact: string, cls = 'pact-pic'): string =>
  `<svg class="${cls}" viewBox="0 0 48 40" aria-hidden="true" focusable="false">${PICTURES[pact] ?? ''}</svg>`;
