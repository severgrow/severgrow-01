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
