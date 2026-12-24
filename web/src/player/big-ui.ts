// BIG MONITORS (owner, 2026-12-16, "Final 20" item 2). The match's instrument already grows with a
// big screen (desktopInstrument); the menus, the sheets and the result card did not, so on a
// 2560x1440 monitor they were a laptop-sized column in a sea of black. One factor, published as
// `--big-ui` on <html>, zooms those surfaces (big-ui.css). It is exactly 1 up to a 1440x900 laptop,
// grows with the SMALLER of the two ratios (so an ultrawide is decided by its height), moves in 0.02
// steps and stops at 1.5. Set on resize only: no loop, no observer, nothing while the window rests.
// Off in an engine that measures zoomed boxes unzoomed (WebKit, see zoomMeasuredAsDrawn).
import './big-ui.css';

export const BIG_UI_BASE = { w: 1440, h: 900 } as const;
export const BIG_UI_MAX = 1.5;

export const bigUiScale = (w: number, h: number): number => {
  const k = Math.min(w / BIG_UI_BASE.w, h / BIG_UI_BASE.h, BIG_UI_MAX);
  return k <= 1 ? 1 : Math.floor(k * 50 + 1e-9) / 50;
};

/** The factor to use: the screen's, where the engine measures zoomed boxes as drawn; else 1. */
export const bigUiFactor = (w: number, h: number, measuredAsDrawn: boolean): number => (measuredAsDrawn ? bigUiScale(w, h) : 1);

/**
 * Whether getBoundingClientRect reports a box inside a CSS-zoomed surface as it is drawn. Chromium
 * and Firefox do (standardized zoom); WebKit, the engine of Safari, reports it divided by the zoom
 * (measured 2026-12-16: a 44px key in a zoom 1.2 column reads 44px, drawn 53px, and its reported
 * middle hits the column, not the key). Code here measures boxes and writes lengths back (the menu
 * lockup, the streak column) and hit-tests keys (the screen's Back key, desktop arrows and
 * tooltips), so where boxes are not measured as drawn the zoom stays off. Asked once.
 */
let asDrawn: boolean | null = null;
export const zoomMeasuredAsDrawn = (): boolean => {
  if (asDrawn !== null) return asDrawn;
  const outer = document.createElement('div');
  outer.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;zoom:2';
  const inner = document.createElement('div');
  inner.style.cssText = 'width:10px;height:10px';
  outer.append(inner);
  document.body.append(outer);
  asDrawn = inner.getBoundingClientRect().width > 15;
  outer.remove();
  return asDrawn;
};

/** The surfaces big-ui.css zooms. */
export const BIG_UI_SURFACES = '.menu-inner, .levels-inner, .sheet, #gameover .go-card, .online-hub .online-inner, .online-waiting .online-inner, .online-join .online-inner';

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

/** Where `el` is on the screen, at the size it has AT REST: zoomed like the big monitors' cards, but not by an opening
 *  that still scales it. For a canvas sized once from its box (the result card's Planet). */
export const layoutBox = (el: HTMLElement): { left: number; top: number; width: number; height: number } => {
  const r = el.getBoundingClientRect(), z = zoomOf(el);
  return { left: r.left, top: r.top, width: el.offsetWidth * z || r.width, height: el.offsetHeight * z || r.height };
};

export const mountBigUi = (): void => {
  const root = document.documentElement;
  let last = 0;
  let lastSize = 0;
  const apply = () => {
    // THE SIZE FACTOR (Steam pass D5): the same number, published in every engine, for things sized
    // in pixels rather than zoomed (the match header, big-ui.css). Sizes are measured as drawn
    // everywhere, Safari included, so this one needs no engine check.
    const size = bigUiScale(innerWidth, innerHeight);
    if (size !== lastSize) {
      lastSize = size;
      if (size > 1) {
        root.style.setProperty('--big-size', String(size));
        root.dataset.bigSize = '';
      } else {
        root.style.removeProperty('--big-size');
        delete root.dataset.bigSize;
      }
    }
    const k = bigUiFactor(innerWidth, innerHeight, zoomMeasuredAsDrawn());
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
