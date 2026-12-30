// Plays what calm/plan.ts plans (CALM_LIVE in switches.ts). One per page, wired in main.ts:
// the board's render calls `turn` when it is at rest, a heavy blow calls `gust`.
import './calm.css';
import { calmOnRoute } from '../switches.js';
import type { TerritoryId } from '../ui/forestAsh.js';
import { feelGradientId, feelShapePath, paintFeelGradients, SKIN_FEEL } from '../ui/skin-feel.js';
import { breathFrames, CALM, cloudOn, cloudPath, gustFrames, pick } from './plan.js';
import { letGoWhenDone } from '../ui/loop-handback.js';

const ON = typeof location !== 'undefined' && calmOnRoute();

export type CalmHooks = {
  wrap: () => HTMLElement;
  fx: () => Element | null;
  sides: () => readonly [TerritoryId, TerritoryId];
  /** Where a hex is, in the board wrapper's own px. */
  at: (key: string) => { x: number; y: number };
  motion: () => number;
  /** Effects above Low. */
  lively: () => boolean;
  budget: { take(n: number): number; free(n: number): void };
};
export type CalmTurn = { match: number; turn: number; player: 0 | 1; mine: boolean; tiles: readonly string[] };

export const mountCalm = (h: CalmHooks) => {
  let seen = '';
  const moves = (): boolean => ON && h.motion() > 0 && !document.hidden;
  /** A layer that lives for one animation. */
  const once = (node: Element, frames: Keyframe[], options: KeyframeAnimationOptions, done?: () => void): void => {
    const end = (): void => { node.remove(); done?.(); };
    h.wrap().append(node);
    try { letGoWhenDone(node.animate(frames, { ...options, fill: 'both' }), 'both').finished.then(end, end); } catch { end(); }
  };
  const light = (): void => {
    document.querySelectorAll('#hand .card > .card-light').forEach((layer, i) => {
      letGoWhenDone(layer.animate?.([{ backgroundColor: 'rgb(13 14 15 / .52)' }, {}], { duration: CALM.lightMs, delay: Math.min(i, 9) * CALM.lightStepMs, fill: 'backwards', easing: 'ease-out' }) ?? null, 'backwards');
    });
  };
  const cloud = (turn: number): void => {
    const wrap = h.wrap(), node = document.createElement('i');
    if (wrap.querySelector(':scope > .calm-cloud')) return;
    node.className = 'calm-cloud';
    once(node, cloudPath(wrap.offsetWidth, wrap.offsetHeight, turn), { duration: CALM.cloudMs, easing: 'linear' });
  };
  const breathe = (t: CalmTurn): void => {
    const fx = h.fx(), key = t.tiles[pick(t.match + t.turn * 31, t.tiles.length)];
    if (!fx || !key || !h.budget.take(1)) return;
    const set = h.sides()[t.player], p = h.at(key);
    paintFeelGradients(fx, set);
    const bit = document.createElement('i');
    bit.className = 'calm-bit';
    bit.style.left = `${p.x}px`;
    bit.style.top = `${p.y}px`;
    bit.innerHTML = `<svg viewBox="-9 -9 18 18" aria-hidden="true"><path d="${feelShapePath(set, 0, 0)}" fill="url(#${feelGradientId(set, t.turn % SKIN_FEEL[set].colours.length)})"/></svg>`;
    once(bit, breathFrames(set, t.turn), { duration: CALM.breathMs, delay: CALM.breathAfterMs, easing: 'linear' }, () => h.budget.free(1));
  };
  return {
    /** The board is at rest and it is this turn. Answers a turn once; the first one seen is no change. */
    turn(t: CalmTurn | null): void {
      const key = t ? `${t.match}:${t.turn}` : '', was = seen;
      if (key === was) return;
      seen = key;
      if (!t || !was || !moves()) return;
      if (t.mine) light();
      if (!h.lively()) return;
      if (cloudOn(t.turn)) cloud(t.turn); else breathe(t);
    },
    /** A blow landed at `key`: the dust in the air gives way. `strength` 0 to 1. */
    gust(key: string, strength: number): void {
      if (!moves() || !h.lively()) return;
      const motes = document.querySelectorAll<HTMLElement>('#spores > i');
      if (!motes.length) return;
      const box = h.wrap().getBoundingClientRect(), p = h.at(key);
      const plans = [...motes].map((m) => {
        const r = m.getBoundingClientRect();
        return gustFrames(r.left - box.left - p.x, r.top - box.top - p.y, strength);
      });
      plans.forEach((frames, i) => { if (frames) motes[i]!.animate(frames, { duration: CALM.gustMs }); });
    },
  };
};
export type Calm = ReturnType<typeof mountCalm>;
