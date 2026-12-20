// THE GROW RECORDER (shared by `doorways.ts` and `menu-profile.ts`): measures where a surface grows
// from, out of the game's own animation, instead of trusting the arithmetic that set it up.
//
// It wraps `Element.prototype.animate`. For every animation that starts or ends below 0.97 of its size
// it reads the surface's box at the small end and at the full end, then lets the animation run from
// its start as if nothing had happened. `stillPoint` solves the one point that is in the same place
// in both boxes: that is where the surface grows from (or folds into), whatever its transform
// origin, its own centring transform or its ancestors did to get it there.
import type { Page } from 'playwright-core';

export type Box = { x: number; y: number; w: number; h: number };
export type Grow = { id: string; cls: string; entering: boolean; small: Box; full: Box; mark: string | null };

/** Records every grow the game starts: the surface's box at the small end and at the full end. */
export const RECORDER = `(() => {
  const animate = Element.prototype.animate;
  window.__grows = [];
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  Element.prototype.animate = function (keyframes, options) {
    const a = animate.call(this, keyframes, options);
    try {
      const scales = Array.isArray(keyframes) ? keyframes.map((k) => (k.scale === undefined ? 1 : Number(k.scale))) : [];
      const entering = scales.length > 0 && scales[0] < 0.97;
      const leaving = scales.length > 0 && scales[scales.length - 1] < 0.97;
      if (entering || leaving) {
        const end = Number(a.effect.getComputedTiming().endTime);
        a.pause();
        a.currentTime = entering ? 0 : end;
        const small = box(this);
        a.currentTime = entering ? end : 0;
        const full = box(this);
        a.currentTime = 0;
        a.play();
        window.__grows.push({ id: this.id, cls: String(this.className ?? ''), entering, small, full, mark: this.dataset.grow ?? null });
      }
    } catch (e) { window.__growError = String(e); }
    return a;
  };
})()`;

/** The one point that is in the same place in both boxes: where the surface grows from. */
export const stillPoint = (g: Grow): { x: number; y: number; scale: number } => {
  const sx = g.small.w / g.full.w, sy = g.small.h / g.full.h;
  return { x: (g.small.x - sx * g.full.x) / (1 - sx), y: (g.small.y - sy * g.full.y) / (1 - sy), scale: (sx + sy) / 2 };
};
export const centre = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** The grows recorded since the last call. */
export const takeGrows = (p: Page): Promise<Grow[]> => p.evaluate('window.__grows.splice(0)') as Promise<Grow[]>;
