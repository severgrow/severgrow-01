// Physical strength counters, kept separate from tile artwork so a changing value
// can swap its stone without repainting the terrain. The atlas holds light 1-9 in
// rows 0-2 and charcoal 1-9 in rows 3-5. The source and cropped viewport stay in
// SVG, so mobile uses one decoded image for all counters.
import atlasUrl from '../assets/futasaku-stone-atlas.webp?url';
import backUrl from '../assets/futasaku-stone-back.webp?url';
import type { Player } from '../../../src/engine/index.js';
import { el } from './geom.js';

/** The atlas in its own units, which every crop below is in. The file is 640 x 960: a stone is 150 pixels wide
 *  there and at most about 75 on any screen (it was 1024 x 1536 and the heaviest download of a first visit). */
export const STONE_UNITS = { width: 1024, height: 1536 } as const;
const BOUNDS: readonly [number, number, number, number][] = [
  [96,36,324,264], [399,36,642,266], [696,35,930,267],
  [95,287,325,521], [400,292,638,520], [707,281,932,530],
  [101,548,326,774], [399,545,637,770], [700,541,932,774],
  [86,784,327,1024], [386,777,646,1026], [700,780,947,1025],
  [93,1038,329,1274], [393,1036,647,1277], [700,1033,945,1277],
  [90,1280,331,1512], [397,1281,642,1515], [697,1285,949,1508],
];

/** The atlas and the square crop of one strength stone, shared with the replay's canvas pictures. */
export const SEED_STONE_ATLAS = atlasUrl;
export const STONE_CONTACT = { x: 1.2, y: 8, rx: 8.2, ry: 2.1 } as const;
export const seedStoneCrop = (owner: Player, strength: number) => {
  const index = (owner === 0 ? 0 : 9) + Math.max(1, Math.min(9, strength)) - 1;
  const [x0,y0,x1,y1] = BOUNDS[index]!;
  const size = Math.max(x1-x0,y1-y0) + 12;
  const top = (y0+y1-size)/2;
  // Some stones are wider than their row. Clip the square's padding before it reaches
  // the stone above or below, keeping the original scale and centre in both renderers.
  const previous = BOUNDS[index - 3];
  const next = BOUNDS[index + 3];
  const y = Math.max(top, previous ? (previous[3] + y0) / 2 : 0);
  const bottom = Math.min(top + size, next ? (y1 + next[1]) / 2 : 1536);
  return { x: (x0+x1-size)/2, y, size, height: bottom - y, offsetY: y - top };
};

/** The back of a stone (Face Down): one picture for every number, so its shape gives nothing away. */
export const STONE_BACK = backUrl;
const fitStoneArt = (art: SVGSVGElement, owner: Player, strength: number) => {
  const image = art.querySelector('image'), back = strength === 0;
  if (image && (image.getAttribute('href') === backUrl) !== back) {
    image.setAttribute('href', back ? backUrl : atlasUrl);
    for (const side of ['width', 'height'] as const) image.setAttribute(side, String(back ? 160 : STONE_UNITS[side]));
  }
  if (back) {
    art.setAttribute('viewBox', '0 0 160 160');
    art.setAttribute('y', '-10.5');
    art.setAttribute('height', '21');
    return;
  }
  const { x, y, size, height, offsetY } = seedStoneCrop(owner, strength);
  art.setAttribute('viewBox', `${x} ${y} ${size} ${height}`);
  art.setAttribute('y', String(-10.5 + 21 * offsetY / size));
  art.setAttribute('height', String(21 * height / size));
};

export function setSeedStoneStrength(stone: SVGGElement | null, strength: number) {
  if (!stone) return;
  const owner: Player = stone.dataset.owner === '1' ? 1 : 0;
  stone.dataset.strength = String(strength);
  const art = stone.querySelector<SVGSVGElement>('.seed-stone-art');
  if (art) fitStoneArt(art, owner, strength);
  const value = stone.querySelector('.tile-num');
  if (value) value.textContent = strength ? String(strength) : '';
}

/** The part of a stone that turns over: its picture, without its contact shadow. */
const turning = (stone: SVGGElement): SVGGElement | null => {
  const art = stone.querySelector<SVGSVGElement>('.seed-stone-art'), had = stone.querySelector<SVGGElement>('.seed-stone-turn');
  if (had || !art) return had;
  const face = el('g', { class: 'seed-stone-turn' });
  art.before(face);
  const under = stone.querySelector('.seed-stone-under');
  if (under) face.append(under);
  face.append(art);
  return face;
};
const EDGE = 'scale(.04, 1.1)';

/** Turns a stone over on its spot, showing `strength` (0: its back) from the moment it stands on edge. `big`: it stays this large. */
export function turnStone(stone: SVGGElement | null, strength: number, ms: number, delay = 0, big = 1): void {
  if (!stone) return;
  const over = () => { stone.classList.remove('facedown'); setSeedStoneStrength(stone, strength); };
  const face = ms > 0 ? turning(stone) : null;
  if (!face) return over();
  const away = face.animate([{ transform: 'scale(1, 1)' }, { transform: EDGE }], { duration: ms / 2, delay, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' });
  away.onfinish = () => {
    over();
    settleStone(stone, ms / 2, big);
    away.cancel();
  };
}

/** The second half of a turn: from its edge to lying flat. */
export function settleStone(stone: SVGGElement | null, ms: number, big = 1): void {
  if (!stone || ms <= 0) return;
  turning(stone)?.animate([{ transform: EDGE }, { transform: `scale(${1.06 * big}, ${1.06 * big})`, offset: 0.7 }, { transform: `scale(${big}, ${big})` }], { duration: ms, easing: 'cubic-bezier(.1,.5,.3,1)', fill: big === 1 ? 'none' : 'forwards' });
}

/** A glancing edge reflection when the mechanical stone settles on its new value. */
export function glintSeedStone(stone: SVGGElement | null) {
  if (!stone || document.documentElement.classList.contains('reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  stone.querySelector('.seed-stone-glint')?.remove();
  const glint = el('path', { class: 'seed-stone-glint', d: 'M-6.5-4.8 Q-5.4-6.5-3.8-6.9',
    fill: 'none', stroke: '#fff2c9', 'stroke-width': .7, 'stroke-linecap': 'round',
    'pointer-events': 'none', opacity: 0 }, stone);
  const light = glint.animate([{ opacity: 0 }, { opacity: .83, offset: .26 }, { opacity: 0 }],
    { duration: 370, easing: 'ease-out' });
  light.onfinish = () => glint.remove();
}

export function drawSeedStone(parent: SVGGElement, key: string, x: number, y: number, strength: number, owner: Player, down = false) {
  const stone = el('g', { class: down && strength ? 'seed-stone facedown' : 'seed-stone', transform: `translate(${x.toFixed(2)},${y.toFixed(2)}) scale(0.66)`,
    'data-key': key, 'data-owner': owner, 'data-strength': strength }, parent);
  el('ellipse', { cx: STONE_CONTACT.x, cy: STONE_CONTACT.y, rx: STONE_CONTACT.rx, ry: STONE_CONTACT.ry, class: 'seed-stone-shadow' }, stone);
  const art = el('svg', { x: -10.5, width: 21, class: 'seed-stone-art', overflow: 'hidden', 'aria-hidden': 'true' }, stone);
  el('image', { href: atlasUrl, x: 0, y: 0, ...STONE_UNITS }, art);
  fitStoneArt(art, owner, strength);
  // This live value is the source for the existing Strengthen tick and board checks.
  // Mine, face down: the back every hidden stone shows, with its number still there for me to read.
  if (down && strength) {
    const under = el('svg', { x: -10.5, y: -10.5, width: 21, height: 21, viewBox: '0 0 160 160', class: 'seed-stone-under', 'aria-hidden': 'true' });
    el('image', { href: backUrl, width: 160, height: 160 }, under);
    art.before(under);
  }
  el('text', { class: 'tile-num seed-stone-value', 'aria-hidden': 'true' }, stone).textContent = strength ? String(strength) : '';
  return stone;
}
