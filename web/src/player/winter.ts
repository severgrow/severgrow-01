// THE WINTER TOUCH (owner, 2026-12-16: "very subtle and stylish and modern"). From 1 December to
// 6 January, local date: one light snowfall the first time the menu opens, and a faint frost light
// along the top of the menu. The snowfall runs once (every flake ends within 15 s, then the layer
// is removed), animates only transform, and is skipped under reduced motion. After
// 6 January the date turns it off by itself; nothing needs removing.
//
// Browser checks (navigator.webdriver) do not get it unless they ask with ?winter=1, so suites that
// count running animations on the menu read the same in December as in June. ?winter=0 turns it off.
import './winter.css';

export const winterOn = (d: Date): boolean => {
  const m = d.getMonth();
  return m === 11 || (m === 0 && d.getDate() <= 6);
};

export const winterWanted = (d: Date, params: URLSearchParams, automated: boolean): boolean => {
  const ask = params.get('winter');
  if (ask === '0') return false;
  if (ask === '1') return true;
  return !automated && winterOn(d);
};

/** THE AIR HAS DEPTH (owner, 2026-12-22: "the snow looks cheap and 2d"). It was one row of equal hard
 *  dots, each easing down its own way. Now there are three distances, and what makes a distance is
 *  everything at once, as through a lens: FAR flakes are pinpoints, dim and slow; MID ones are in focus;
 *  NEAR ones pass quickly, large, out of focus and almost clear. One wind carries them all the same way,
 *  the near ones further; each flake swings on its own little pendulum as it falls at a steady speed. */
export type Plane = 'far' | 'mid' | 'near';
export type Flake = { plane: Plane; x: number; size: number; alpha: number; delay: number; dur: number; drift: number; sway: number; beat: number };

const PLANES: readonly { plane: Plane; count: number; size: [number, number]; alpha: [number, number]; dur: [number, number]; wind: number; sway: number }[] = [
  { plane: 'far', count: 13, size: [1.6, 2.4], alpha: [0.26, 0.42], dur: [10.6, 11.8], wind: 16, sway: 5 },
  { plane: 'mid', count: 11, size: [3.4, 5.2], alpha: [0.55, 0.75], dur: [7.6, 9], wind: 34, sway: 11 },
  { plane: 'near', count: 4, size: [11, 18], alpha: [0.13, 0.19], dur: [4.8, 6], wind: 72, sway: 20 },
];
/** An even, never-repeating spread (the golden ratio), so the same calm fall every time needs no chance. */
const spread = (i: number, salt: number) => (i * 0.618034 + salt) % 1;
const between = ([a, b]: readonly [number, number], t: number) => a + (b - a) * t;
const round = (v: number) => Math.round(v * 100) / 100;

export const SNOW: readonly Flake[] = PLANES.flatMap((p, k) => Array.from({ length: p.count }, (_, i): Flake => {
  const t = spread(i, 0.21 * k + 0.13), u = spread(i * 3 + 1, 0.37 * k);
  const dur = between(p.dur, u);
  return {
    plane: p.plane, x: round(-6 + 104 * spread(i, 0.29 * k)), size: round(between(p.size, t)), alpha: round(between(p.alpha, 1 - u)),
    dur: round(dur), delay: round((14.8 - dur) * spread(i * 2 + 1, 0.11 * k)), drift: round(p.wind * (0.8 + 0.4 * t)),
    sway: round(p.sway * (i % 2 ? -1 : 1) * (0.7 + 0.5 * u)), beat: round(1.9 + 1.1 * t),
  };
}));

const reduced = () =>
  document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

export const mountWinter = (params: URLSearchParams, now = new Date()): void => {
  if (!winterWanted(now, params, !!navigator.webdriver)) return;
  document.documentElement.classList.add('winter');
  const menu = document.getElementById('menu');
  if (!menu || reduced()) return;
  const layer = document.createElement('div');
  layer.id = 'winter-snow';
  layer.setAttribute('aria-hidden', 'true');
  for (const f of SNOW) {
    // The flake falls; the light in it swings. Two elements, so both stay plain transforms.
    const flake = document.createElement('i');
    flake.className = f.plane;
    flake.style.cssText = `--x:${f.x}%;--drift:${f.drift}px;--size:${f.size}px;--alpha:${f.alpha};--sway:${f.sway}px;--beat:${f.beat}s;--beats:${Math.ceil(f.dur / f.beat)};--delay:${f.delay}s;--dur:${f.dur}s`;
    flake.append(document.createElement('b'));
    layer.append(flake);
  }
  let left = SNOW.length;
  layer.addEventListener('animationend', (e) => { if ((e as AnimationEvent).animationName === 'winter-fall' && --left === 0) layer.remove(); });
  menu.prepend(layer);
};
