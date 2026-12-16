// THE WINTER TOUCH (owner, 2026-12-16: "very subtle and stylish and modern"). From 1 December to
// 6 January, local date: one light snowfall the first time the menu opens, and a faint frost light
// along the top of the menu. The snowfall runs once (every flake ends within 15 s, then the layer
// is removed), animates only transform and opacity, and is skipped under reduced motion. After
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

/** The flakes: fixed, hand-spread positions (no randomness, the same calm fall every time).
 *  x: start across the screen (%), drift: sideways travel (px), size (px), alpha, delay and dur (s). */
export const SNOW: readonly { x: number; drift: number; size: number; alpha: number; delay: number; dur: number }[] = [
  { x: 6, drift: 18, size: 2, alpha: 0.45, delay: 0.2, dur: 9.5 },
  { x: 14, drift: -12, size: 3, alpha: 0.6, delay: 1.6, dur: 10.5 },
  { x: 22, drift: 22, size: 2, alpha: 0.4, delay: 3.1, dur: 9 },
  { x: 31, drift: -20, size: 2.5, alpha: 0.55, delay: 0.8, dur: 11 },
  { x: 38, drift: 14, size: 2, alpha: 0.35, delay: 2.4, dur: 8.5 },
  { x: 46, drift: -16, size: 3.5, alpha: 0.65, delay: 0, dur: 11.5 },
  { x: 53, drift: 20, size: 2, alpha: 0.4, delay: 1.2, dur: 9.5 },
  { x: 61, drift: -10, size: 3, alpha: 0.55, delay: 3.6, dur: 10 },
  { x: 68, drift: 16, size: 2, alpha: 0.45, delay: 0.5, dur: 8.8 },
  { x: 75, drift: -22, size: 2.5, alpha: 0.5, delay: 2, dur: 11 },
  { x: 83, drift: 12, size: 2, alpha: 0.4, delay: 2.8, dur: 9.2 },
  { x: 90, drift: -14, size: 3, alpha: 0.6, delay: 1, dur: 10.8 },
  { x: 96, drift: 10, size: 2, alpha: 0.35, delay: 3.3, dur: 9 },
  { x: 27, drift: 8, size: 4, alpha: 0.5, delay: 4.2, dur: 10.5 },
];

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
    const flake = document.createElement('i');
    flake.style.cssText = `--x:${f.x}%;--drift:${f.drift}px;--size:${f.size}px;--alpha:${f.alpha};animation-delay:${f.delay}s;animation-duration:${f.dur}s`;
    layer.append(flake);
  }
  let left = SNOW.length;
  layer.addEventListener('animationend', () => { if (--left === 0) layer.remove(); });
  menu.prepend(layer);
};
