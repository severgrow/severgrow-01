// THE PRACTICE KEYS' STREAKS (owner, 2026-11-18): "The Practice keys EASY / MEDIUM / HARD / BLITZ each
// show two numbers on their sides, the same pattern as the Planet key (tiles and Seeds): LEFT =
// current streak (muted), RIGHT = best streak (slightly brighter)." Asked, the owner chose: a "0" when
// there is nothing yet, and the same sides in left-hand mode.
//
// The numbers wear the Planet key's read-out exactly (style.css `.menu-territory-side`: UI font,
// .95rem, medium weight, tabular lining figures, 1 line, .02em, the same three-cell grid with a 6px
// gap and a 3ch cell). Nothing else goes inside the key: no icon, no label. The label stays centred
// whatever the numbers are, so a 9 becoming a 10 never moves it. Values are updated in place.
import type { PracticeStreaks, PracticeTier } from '../../../server/src/streaks/rules.js';
import { isStreakTier } from '../../../server/src/streaks/rules.js';
import css from './practice-streak-keys.css?inline';
import { zoomOf } from '../player/big-ui.js';

const CSS = css;

/** The Blitz key's compatibility id is `pro` (blitz/practice.ts). */
export const tierOfKey = (key: HTMLElement): PracticeTier | null => {
  const id = key.dataset.difficulty;
  return id === 'easy' || id === 'medium' || id === 'hard' ? id : id === 'pro' ? 'blitz' : null;
};

const ensureCss = (doc: Document) => {
  if (doc.getElementById('practice-streak-keys-css')) return;
  const style = doc.createElement('style');
  style.id = 'practice-streak-keys-css';
  style.textContent = CSS;
  doc.head.append(style);
};

const spoken = (base: string, current: number, best: number): string =>
  `${base} Current streak ${current}, longest streak ${best}.`;

/** The legend's two words (owner, 2026-11-18). */
export const STREAK_LEGEND = Object.freeze({ current: 'Current streak', best: 'Longest streak' });

/** The keys that carry a streak (HARD and BLITZ; owner, 2026-11-20), in grid order. */
const streakKeys = (grid: HTMLElement): HTMLElement[] =>
  Array.from(grid.querySelectorAll<HTMLElement>('.difficulty-tile'))
    .filter((key) => { const tier = tierOfKey(key); return tier !== null && isStreakTier(tier); });

const legendOf = (grid: HTMLElement): HTMLElement | null =>
  grid.querySelector<HTMLElement>(':scope > .practice-streak-legend');

/**
 * The legend belongs to the HARD/BLITZ group, so it is the row immediately before the FIRST of those
 * keys — not the grid's first child any more. Re-positioned on every paint, so a grid rebuild (which
 * `replaceChildren`s every node) can never leave it above EASY.
 */
const placeLegend = (grid: HTMLElement, doc: Document): HTMLElement | null => {
  const anchor = streakKeys(grid)[0];
  if (!anchor) { legendOf(grid)?.remove(); return null; }
  let legend = legendOf(grid);
  if (!legend) {
    legend = doc.createElement('div');
    legend.className = 'practice-streak-legend';
    legend.setAttribute('aria-hidden', 'true');
    const current = doc.createElement('span');
    current.textContent = STREAK_LEGEND.current;
    const best = doc.createElement('span');
    best.textContent = STREAK_LEGEND.best;
    legend.append(current, best);
  }
  if (legend.nextElementSibling !== anchor) grid.insertBefore(legend, anchor);
  return legend;
};

/**
 * Put a key back exactly as the Practice screen built it: the numbers and legend are removed, the
 * original children return, and its class / inline layout / spoken label are restored. Used when a
 * guest (or an account with fewer than three completed games) must not see the streaks at all.
 */
const restoreKey = (key: HTMLElement): void => {
  if (!key.classList.contains('practice-streak-key')) return;
  const label = key.querySelector('.practice-streak-label');
  if (label) key.replaceChildren(...Array.from(label.childNodes));
  key.classList.remove('practice-streak-key');
  // Restore the key's own spoken name: it must not keep "Current streak…" while showing no numbers.
  const spoken = key.dataset.streakSpoken;
  if (spoken !== undefined) key.setAttribute('aria-label', spoken);
  key.removeAttribute('data-streak-spoken');
  const style = key.dataset.streakStyle;
  if (style !== undefined) key.setAttribute('style', style);
  delete key.dataset.streakStyle;
};

/**
 * Give every HARD and BLITZ key in `grid` its two numbers (once), or refresh them in place. The key's
 * own content becomes the centre cell untouched; its spoken label gains the two numbers. EASY and
 * MEDIUM are restored to their plain Practice keys (owner, 2026-11-20: no streak there at all).
 *
 * `revealed` is the owner's visibility rule (2026-11-20): guests never see the legend or the
 * numbers, and a signed-in account sees them only after three fully completed Practice matches
 * across the tiers. When false this is a no-op that also restores any key painted before, so an
 * account switch or a sign-out can never leave numbers behind.
 */
export const paintPracticeStreakKeys = (grid: HTMLElement, streaks: PracticeStreaks, options: { revealed?: boolean } = {}): void => {
  ensureCss(grid.ownerDocument);
  if (options.revealed === false) {
    legendOf(grid)?.remove();
    for (const key of grid.querySelectorAll<HTMLElement>('.difficulty-tile')) restoreKey(key);
    grid.style.removeProperty('--streak-col');
    return;
  }
  const legend = placeLegend(grid, grid.ownerDocument);
  if (!legend) {
    // No HARD/BLITZ key at all (a channel without the tier): nothing to paint and nothing to show.
    for (const key of grid.querySelectorAll<HTMLElement>('.difficulty-tile')) restoreKey(key);
    grid.style.removeProperty('--streak-col');
    return;
  }
  // The number cells take the legend words' exact width (the wider of the two, so both sides match).
  // Measured on every paint (the screen opening, a streak changing) and once the fonts settle.
  const fit = () => {
    const words = legend.querySelectorAll<HTMLElement>(':scope > span');
    // Screen pixels, written inside the (big-monitor zoomed) levels column: divide the zoom back out.
    const width = Math.max(0, ...Array.from(words, (w) => w.getBoundingClientRect().width)) / zoomOf(grid);
    if (width > 0) grid.style.setProperty('--streak-col', `${Math.ceil(width * 100) / 100}px`);
  };
  fit();
  void grid.ownerDocument.fonts?.ready.then(fit);
  for (const key of grid.querySelectorAll<HTMLElement>('.difficulty-tile')) {
    const tier = tierOfKey(key);
    // EASY and MEDIUM keep no streak (owner, 2026-11-20): they stay the plain Practice keys.
    if (!tier || !isStreakTier(tier)) { restoreKey(key); continue; }
    if (!key.classList.contains('practice-streak-key')) {
      const label = grid.ownerDocument.createElement('span');
      label.className = 'practice-streak-label';
      label.append(...Array.from(key.childNodes));
      const current = grid.ownerDocument.createElement('span');
      current.className = 'practice-streak-side practice-streak-current';
      current.setAttribute('aria-hidden', 'true');
      const best = grid.ownerDocument.createElement('span');
      best.className = 'practice-streak-side practice-streak-best';
      best.setAttribute('aria-hidden', 'true');
      key.dataset.streakSpoken = key.getAttribute('aria-label') ?? '';
      // Remember the original inline layout (the Blitz key sets one), so a hidden state can put the
      // key back byte-for-byte if the numbers are hidden again (a sign-out or another account).
      key.dataset.streakStyle = key.getAttribute('style') ?? '';
      // The key's own inline layout (the Blitz key sets one) yields to the shared three-cell grid.
      key.style.removeProperty('display');
      key.style.removeProperty('justify-content');
      key.style.removeProperty('gap');
      key.classList.add('practice-streak-key');
      key.replaceChildren(current, label, best);
    }
    const s = streaks[tier];
    const current = key.querySelector('.practice-streak-current');
    const best = key.querySelector('.practice-streak-best');
    if (current && current.textContent !== String(s.current)) current.textContent = String(s.current);
    if (best && best.textContent !== String(s.best)) best.textContent = String(s.best);
    key.setAttribute('aria-label', spoken(key.dataset.streakSpoken ?? '', s.current, s.best));
  }
};
