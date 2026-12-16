// BIG MONITORS (owner, 2026-12-16, "Final 20" item 2). The match's instrument already grows with a
// big screen (desktopInstrument); the menus, the sheets and the result card did not, so on a
// 2560x1440 monitor they were a laptop-sized column in a sea of black. One factor, published as
// `--big-ui` on <html>, zooms those surfaces (big-ui.css). It is exactly 1 up to a 1440x900 laptop,
// grows with the SMALLER of the two ratios (so an ultrawide is decided by its height), moves in 0.02
// steps and stops at 1.5. Set on resize only: no loop, no observer, nothing while the window rests.
import './big-ui.css';

export const BIG_UI_BASE = { w: 1440, h: 900 } as const;
export const BIG_UI_MAX = 1.5;

export const bigUiScale = (w: number, h: number): number => {
  const k = Math.min(w / BIG_UI_BASE.w, h / BIG_UI_BASE.h, BIG_UI_MAX);
  return k <= 1 ? 1 : Math.floor(k * 50 + 1e-9) / 50;
};

/** The surfaces big-ui.css zooms. */
export const BIG_UI_SURFACES = '.menu-inner, .levels-inner, .sheet, #gameover .go-card';

/**
 * How much `el` is zoomed by the big-monitor factor: 1 everywhere else. Code that MEASURES on screen
 * (getBoundingClientRect: screen pixels) and WRITES a length back inside a zoomed surface must divide
 * by this, or the zoom is applied twice (the menu's logo came out 1.44x too wide and the column sat
 * low on a 2560x1300 window). `currentCSSZoom` where the browser has it, else the published factor.
 */
export const zoomOf = (el: Element): number => {
  const own = (el as Element & { currentCSSZoom?: number }).currentCSSZoom;
  if (typeof own === 'number' && own > 0) return own;
  if (typeof el.closest !== 'function' || !el.closest(BIG_UI_SURFACES)) return 1;
  return Number(document.documentElement.style.getPropertyValue('--big-ui')) || 1;
};

export const mountBigUi = (): void => {
  const root = document.documentElement;
  let last = 0;
  const apply = () => {
    const k = bigUiScale(innerWidth, innerHeight);
    if (k === last) return;
    last = k;
    if (k > 1) {
      root.style.setProperty('--big-ui', String(k));
      root.dataset.bigUi = '';
    } else {
      root.style.removeProperty('--big-ui');
      delete root.dataset.bigUi;
    }
  };
  apply();
  addEventListener('resize', apply, { passive: true });
};
