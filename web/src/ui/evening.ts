// EVENING WARMTH (AAA item 12, owner 2026-12-16: "Optional: evening warmth. A slight warm tint on the
// table in the evening.")
//
// The match's table (the darker felt behind the board, `#texture::after`) takes a faint amber in the
// evening by the player's own clock: none by day, rising from five, full by half past seven, gone
// again by midnight. The board, the cards and the interface are untouched: only the felt warms.
//
// THE COST. One CSS number (`--evening`) on <html>, written when the page opens, when it comes back
// (visibilitychange, pageshow), and on a tap when the value has moved. No timer, no frame, no
// animation: a still colour on a layer that already exists.
//
// BROWSER CHECKS (navigator.webdriver) keep it off unless they ask with ?sun=HH or ?sun=clock, the
// Planet sun's own switch, so suites that read pixels read the same at any time of day.
import { sunPlanFrom, type SunPlan } from '../sphere/sun.js';
import './evening.css';

export const EVENING = {
  /** The warm light, as `r, g, b` for the CSS (kept in step with evening.css). */
  colour: '255, 172, 96',
  /** It rises from here (local hours)... */
  riseFrom: 17,
  /** ...is full from here... */
  fullAt: 19.5,
  /** ...starts to fade here... */
  fadeFrom: 22,
  /** ...and is gone at midnight. */
  goneAt: 24,
} as const;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much evening it is at this local hour (0-24): 0 by day, 1 through the evening. */
export const eveningWarmth = (hours: number): number => {
  const h = ((hours % 24) + 24) % 24;
  return smooth(EVENING.riseFrom, EVENING.fullAt, h) * (1 - smooth(EVENING.fadeFrom, EVENING.goneAt, h));
};

/** The warmth for a sun plan: 'still' (browser checks) is none, an asked hour is that hour. */
export const eveningFor = (plan: SunPlan, hours: number): number =>
  plan === 'still' ? 0 : eveningWarmth(plan === 'clock' ? hours : plan);

/** Keeps `--evening` on <html> in step with the clock. Wired once from main.ts. */
export function mountEveningWarmth(doc: Document = document, win: Window = window, now: () => Date = () => new Date()): void {
  const plan = sunPlanFrom(new URLSearchParams(win.location.search), !!win.navigator.webdriver);
  let written = '';
  const update = (): void => {
    const d = now();
    const value = String(Math.round(eveningFor(plan, d.getHours() + d.getMinutes() / 60) * 100) / 100);
    if (value === written) return;
    written = value;
    doc.documentElement.style.setProperty('--evening', value);
  };
  update();
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible') update(); });
  win.addEventListener('pageshow', update);
  win.addEventListener('pointerdown', update, { passive: true, capture: true });
}
