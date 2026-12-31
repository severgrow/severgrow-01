// THE SMALL SURPRISES, shown (plan.ts decides). Loaded the first time one is due, never before a match has begun.
// Everything here is a handful of elements moved by the browser's own animations (opacity and place only): no frame
// loop, no timer, gone when the last one ends.
import './surprises.css';
import { kanjiFor, landWalk, onTheBeat, strokes } from './plan.js';

export type Stage = {
  game: HTMLElement;
  wrap: HTMLElement;
  /** A tile's middle on the screen. */
  point: (key: string) => { x: number; y: number };
  /** No hex of the board is under this point of the screen. */
  open: (x: number, y: number) => boolean;
  notes: (n: number) => number[] | null;
};
const SVG = 'http://www.w3.org/2000/svg';

const layer = (game: HTMLElement, kind: string): HTMLElement => {
  game.querySelector('.surprise')?.remove();
  const el = document.createElement('div');
  el.className = `surprise surprise-${kind}`;
  el.setAttribute('aria-hidden', 'true');
  game.append(el);
  return el;
};
const goneAfter = (el: HTMLElement, last: Animation): void => { last.onfinish = last.oncancel = () => el.remove(); };

/** An empty corner of the sky beside the board, big enough for a character, or null. */
const corner = (s: Stage, size: number, seed: number): { x: number; y: number } | null => {
  const r = s.wrap.getBoundingClientRect(), pad = 12;
  const at = [[r.left + pad, r.top + pad], [r.right - pad - size, r.top + pad], [r.left + pad, r.bottom - pad - size], [r.right - pad - size, r.bottom - pad - size]] as const;
  for (let i = 0; i < 4; i++) {
    const [x, y] = at[(i + seed) % 4]!;
    let free = x >= 0 && y >= 0 && x + size <= innerWidth && y + size <= innerHeight;
    for (let a = 0; free && a <= 2; a++) for (let b = 0; free && b <= 2; b++) {
      const px = x + (a * size) / 2, py = y + (b * size) / 2;
      free = s.open(px, py) && !document.elementFromPoint(px, py)?.closest('button, .hud, #futa04-box, #hand, .card');
    }
    if (free) return { x, y };
  }
  return null;
};

/** THE SKY WRITES: stars drift together into a character, one stroke a note, stay a breath, and drift apart. */
export const sky = (s: Stage, seed: number, level = 0): boolean => {
  const size = Math.min(76, Math.max(54, innerWidth * .16)), at = corner(s, size, seed % 4);
  if (!at) return false;
  const el = layer(s.game, 'sky'), svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '-1 -1 17 17');
  Object.assign(svg.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${size}px`, height: `${size}px` });
  el.append(svg);
  const [char, rows] = kanjiFor(seed, level), parts = strokes(rows, 7), beats = onTheBeat(s.notes(24), parts.length);
  el.dataset.char = char;
  const hold = beats.at(-1)! * 1000 + 2300, end = hold + 1500;
  let last: Animation | null = null;
  parts.forEach((dots, i) => {
    const g = document.createElementNS(SVG, 'g'), d = dots.map((p) => `M${p.x} ${p.y}h0`).join('');
    for (const cls of ['halo', 'dot']) { const path = document.createElementNS(SVG, 'path'); path.setAttribute('d', d); path.setAttribute('class', cls); g.append(path); }
    svg.append(g);
    const turn = (i * 2.4 + seed) % 6.28, away = `${(Math.cos(turn) * 2.6).toFixed(2)}px ${(Math.sin(turn) * 2.6).toFixed(2)}px`, on = beats[i]! * 1000;
    last = g.animate([
      { opacity: 0, translate: away, offset: 0 },
      { opacity: 0, translate: away, offset: on / end, easing: 'cubic-bezier(.2,.7,.2,1)' },
      { opacity: 1, translate: '0px 0px', offset: Math.min(1, (on + 620) / end) },
      { opacity: .82, translate: '0px 0px', offset: hold / end, easing: 'ease-in' },
      { opacity: 0, translate: away, offset: 1 },
    ], { duration: end, fill: 'both' });
  });
  goneAfter(el, last!);
  return true;
};

/** THE LAND HUMS: a soft light walks over my land from home to its far end, a tile a note. */
export const hum = (s: Stage, home: string, mine: ReadonlySet<string>): boolean => {
  const way = landWalk(home, mine);
  if (way.length < 3) return false;
  const el = layer(s.game, 'hum'), a = s.point(way[0]!), b = s.point(way[1]!), size = Math.hypot(a.x - b.x, a.y - b.y) * 1.5;
  const beats = onTheBeat(s.notes(24), way.length);
  let last: Animation | null = null;
  way.forEach((key, i) => {
    const p = s.point(key), light = document.createElement('i');
    Object.assign(light.style, { width: `${size}px`, height: `${size}px`, left: `${p.x - size / 2}px`, top: `${p.y - size / 2}px` });
    el.append(light);
    last = light.animate([{ opacity: 0, scale: .7 }, { opacity: 1, scale: 1, offset: .22 }, { opacity: 0, scale: 1.08 }], { duration: 1100, delay: beats[i]! * 1000, easing: 'ease-out', fill: 'both' });
  });
  goneAfter(el, last!);
  return true;
};

/** THE PICTURE SLIPS: for a fifth of a second the screen loses its hold, once, like an old display. */
export const slip = (s: Stage): boolean => {
  const el = layer(s.game, 'slip'), r = s.wrap.getBoundingClientRect();
  Object.assign(el.style, { top: `${r.top}px`, height: `${r.height}px` });
  for (const [top, tall] of [[16, 2.4], [22, .7], [46, 4.2], [53, .7], [74, 1.6]] as const) {
    const bar = document.createElement('i');
    Object.assign(bar.style, { top: `${top}%`, height: `${tall}%` });
    el.append(bar);
  }
  const o = { duration: 210, easing: 'steps(1, end)' } as const;
  s.wrap.animate({ translate: ['0 0', '-5px 0', '6px 1px', '-2px 0', '0 0'] }, o);
  goneAfter(el, el.animate({ opacity: [1, .5, 1, .4, 0], translate: ['0 0', '9px 0', '-7px 0', '4px 0', '0 0'] }, o));
  return true;
};
