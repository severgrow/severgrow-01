// PACT pictures (docs/PACT.md section 13): one small drawing per power that shows what it does (owner,
// 2026-12-23: "each with a picture and a few words"). Line art in the plate's own engraving: a lit hex
// is yours, a hollow hex is open ground or theirs, facets are rock. Pure strings from a few shapes.
import { POWER_NUMBERS } from '../../../src/pact/index.js';
import type { PowerId } from '../../../src/pact/index.js';

const f = (n: number) => String(Math.round(n * 100) / 100);
const corners = (x: number, y: number, s: number): [number, number][] =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 90);
    return [x + s * Math.cos(a), y + s * Math.sin(a)];
  });
const path = (pts: [number, number][]) => pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L');
const hex = (x: number, y: number, ink: 'mine' | 'open', s = 8): string => `<path class="px-${ink}" d="M${path(corners(x, y, s))}Z"/>`;
const word = (x: number, y: number, t: string, size: number): string => `<text class="px-word" x="${f(x)}" y="${f(y)}" font-size="${size}">${t}</text>`;
const line = (d: string): string => `<path class="px-line" d="${d}"/>`;
/** A rock: a hex cut into facets. */
const rock = (x: number, y: number, s = 8): string => {
  const c = corners(x, y, s);
  const top: [number, number] = [x - s * 0.12, y - s * 0.18];
  return `<path class="px-rock" d="M${path(c)}Z"/>` + line([0, 2, 4].map((i) => `M${path([c[i]!, top])}`).join(''));
};
const card = (x: number, y: number, turn: number) => `<rect class="px-card" x="${f(x - 6)}" y="${f(y - 8.6)}" width="12" height="17.2" rx="2" transform="rotate(${turn} ${f(x)} ${f(y + 12)})"/>`;

export const PICTURES: Readonly<Record<PowerId, string>> = {
  // two of yours in one turn
  double: hex(16.6, 20, 'mine', 9) + hex(32.6, 20, 'mine', 9),
  // a tile of yours on top of a rock, between two of yours
  bridge: hex(9, 23, 'mine', 7.4) + hex(39, 23, 'mine', 7.4) + rock(24, 23, 7.4) + '<circle class="px-mine" cx="24" cy="10.2" r="3.1"/>' + line('M24 13.4V18'),
  // a rock dropped into the row
  wall: hex(8.4, 25, 'open', 7) + hex(39.6, 25, 'open', 7) + rock(24, 25, 9) + line('M24 4V11.6M20.8 8.8L24 12L27.2 8.8'),
  // their weak tile comes over to your side
  steal: hex(37, 20, 'open', 8.4) + word(37, 23.4, String(POWER_NUMBERS.stealMax), 10) + line('M27.6 20H21.2M24 17.4L21.2 20L24 22.6') + hex(11, 20, 'mine', 8.4),
  // the cut stops at the shield
  hold: line('M24 5.5L37 9.6V19.4Q37 29.4 24 35Q11 29.4 11 19.4V9.6Z') + hex(24, 19.4, 'mine', 7),
  // a whole hand, turned over
  fresh: card(24, 21, -24) + card(24, 21, 0) + card(24, 21, 24),
};
/** One power's drawing as a complete, decorative SVG (the plate's words name it). */
export const pictureSvg = (power: PowerId, cls = 'pact-pic'): string =>
  `<svg class="${cls}" viewBox="0 0 48 40" aria-hidden="true" focusable="false">${PICTURES[power]}</svg>`;
