import css from './hud-rail.css?inline';

// The in-game corner rail (owner, 2026-10-15): a row of icon-only controls tucked UNDER the
// wordmark at the top right, its right edge on the wordmark's right edge. Today it holds the
// full-screen icon (computers only). The real-time bolt used to share this rail; it moved into the
// HUD header beside the hamburger (owner, 2026-10-26) so it could never crowd the chat controls.
// One rail, positioned from the wordmark's real box (re-measured whenever the wordmark settles), so
// the controls never cover the logo whatever header the screen shows.

const CSS = css;

let rail: HTMLElement | null = null;

/** True when the rail carries a control that is not hidden. */
export const railBusy = (el: HTMLElement): boolean => [...el.children].some((c) => !(c as HTMLElement).hidden);

/** The rail, created once (in the game screen's container, so it shows only with the game). */
export const hudRail = (): HTMLElement => {
  if (rail) return rail;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  rail = document.createElement('div');
  rail.id = 'hud-rail';
  const game = document.getElementById('game');
  (game?.parentElement ?? document.body).append(rail);
  const place = () => {
    const brand = document.getElementById('hud-brand')?.getBoundingClientRect();
    if (!brand || brand.width === 0) return;
    const root = document.documentElement.style;
    root.setProperty('--hud-rail-right', `${Math.max(0, Math.round(innerWidth - brand.right))}px`);
    root.setProperty('--hud-rail-top', `${Math.round(brand.bottom + 4)}px`);
  };
  // The root class that stands in for :has(): set only when the rail holds a visible control.
  const busy = () => document.documentElement.classList.toggle('hud-rail-busy', railBusy(rail!));
  new MutationObserver(busy).observe(rail, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  busy();
  const brandEl = document.getElementById('hud-brand');
  if (brandEl && typeof ResizeObserver === 'function') new ResizeObserver(place).observe(brandEl);
  window.addEventListener('resize', place);
  if (game) new MutationObserver(() => requestAnimationFrame(place)).observe(game, { attributes: true, attributeFilter: ['hidden'] });
  place();
  requestAnimationFrame(place);
  return rail;
};
