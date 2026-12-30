/**
 * Plays what homes/character.ts plans. One `mountHomes` per page, wired in main.ts; the board's render
 * calls `show` with how both sides are doing, the step player calls `startle`.
 *
 * It works on two empty wrappers the painted board puts round a home's own picture (ui/defaultArtBoard.ts
 * `drawHome`): `.hm-pose` holds the pose (one CSS transition), `.hm-beat` takes the reactions (one Web
 * Animation each). Only a board with depth has them, because only there the ground is not part of the
 * home; everywhere else every call here does nothing.
 */
import type { Player } from '../../../src/engine/index.js';
import { blastPieces } from '../moments/break.js';
import { centerOf, el, S } from '../ui/geom.js';
import { faSides } from '../ui/forestAsh.js';
import type { TerritoryId } from '../ui/forestAsh.js';
import { accentFor } from '../ui/skin-accent.js';
import { ensureFeelStyle, paintFeelGradients } from '../ui/skin-feel.js';
import { liesFlat, natureOfVoice, poseOf, poseTransform, proud, sigh, smoulder, startle } from './character.js';
import type { Beat, Nature, Spirit } from './character.js';
import './homes.css';
import { letGoWhenDone } from '../ui/loop-handback.js';

export type HomeView = { key: string; spirit: Spirit; side: number };
export type HomesHooks = {
  home: (p: Player) => SVGGElement | null | undefined;
  /** The board's two sides: [yours, the opponent's]. */
  sides?: () => readonly [TerritoryId, TerritoryId];
  motion: () => number;
  timeScale: () => number;
  /** Effects above Low: only then does anything leave the home. */
  lively: () => boolean;
  budget: { take(n: number): number; free(n: number): void };
};

const SMOKE = 'home-smoke';
const EMBER = 'home-ember';
/** Where the volcano's smoke leaves the picture's own plume, and where its light falls (board units from the hex's centre). */
const PLUME = { x: 2, y: -26 };
const GLOW = { x: 0, y: -16 };

export const mountHomes = (h: HomesHooks) => {
  const sides = h.sides ?? faSides;
  type Seen = { pose: SVGGElement; transform: string; spirit: Spirit; turn: Player | null };
  const seen: [Seen | null, Seen | null] = [null, null];
  const running = new WeakMap<Element, Animation>();
  const natureAt = (p: Player): Nature => natureOfVoice(accentFor(sides()[p]));

  const play = (p: Player, b: Beat, delay = 0): void => {
    const node = h.home(p)?.querySelector('.hm-beat');
    if (!node || !(h.motion() > 0)) return;
    running.get(node)?.cancel();
    try { running.set(node, letGoWhenDone(node.animate(b.frames, { duration: b.ms * h.timeScale(), delay }), 'none')); } catch { /* it stays as it stands */ }
  };
  const fly = (node: Element, frames: Keyframe[], options: KeyframeAnimationOptions): void => {
    const end = () => { node.remove(); h.budget.free(1); };
    try { letGoWhenDone(node.animate(frames, { ...options, fill: 'both' }), 'both').finished.then(end, end); } catch { end(); }
  };
  const define = (fx: Element): void => {
    const svg = (fx as SVGElement).ownerSVGElement;
    if (!svg || svg.querySelector(`#${SMOKE}`)) return;
    const g = el('radialGradient', { id: SMOKE }, svg.querySelector('defs') ?? el('defs', {}, svg));
    el('stop', { offset: 0, 'stop-color': '#8d807a', 'stop-opacity': 0.95 }, g);
    el('stop', { offset: 0.55, 'stop-color': '#5f5551', 'stop-opacity': 0.55 }, g);
    el('stop', { offset: 1, 'stop-color': '#2c2827', 'stop-opacity': 0 }, g);
  };
  /** What a home lets go of: the volcano smokes; any other gives up to three pieces of what it is made of. */
  const breathe = (p: Player, up: boolean): void => {
    // inside the home itself, whose own middle is (0, 0): the board's effects lie under the homes
    const fx = h.home(p);
    if (!fx || !h.lively() || !(h.motion() > 0)) return;
    const f = h.timeScale(), set = sides()[p], nature = natureAt(p);
    if (nature === 'mountain' && !up) {
      define(fx);
      const plan = smoulder(f);
      for (const puff of plan.slice(0, h.budget.take(plan.length))) {
        fly(el('circle', { cx: PLUME.x + puff.x, cy: PLUME.y, r: puff.r, class: 'hm-puff', fill: `url(#${SMOKE})` }, fx), puff.frames, { duration: puff.ms, delay: puff.delay, easing: 'linear' });
      }
      return;
    }
    ensureFeelStyle();
    paintFeelGradients(fx, set);
    const from = liesFlat(nature) ? 0 : -S * 0.6;
    const plan = [-0.55, 0.6, 0.05].flatMap((dx, i) => blastPieces(set, dx * S * 0.7, from, { x: dx * S * (up ? 0.9 : 0.5), y: up ? -S * 0.9 : -S * 0.1 }, f * 1.25, 1, 0.72).map((q) => ({ ...q, delay: q.delay + i * 130 * f })));
    for (const q of plan.slice(0, h.budget.take(plan.length))) {
      fly(el('path', { d: q.d, class: 'skin-feel', fill: q.fill }, fx), q.frames, { duration: q.ms, delay: q.delay, easing: q.easing });
    }
  };

  return {
    /**
     * How both sides are doing, each time the board is painted at rest. `turn`: whose turn it is, or
     * null when the game is over. Writes only what changed; reacts once to a change.
     */
    show(views: readonly [HomeView, HomeView], turn: Player | null): void {
      for (const p of [0, 1] as const) {
        const root = h.home(p), pose = root?.querySelector<SVGGElement>('.hm-pose');
        if (!root || !pose) { seen[p] = null; continue; }
        const v = views[p], nature = natureAt(p), transform = poseTransform(poseOf(nature, v.spirit, v.side));
        const was = seen[p]?.pose === pose ? seen[p] : null;
        if (was?.transform !== transform) pose.style.transform = transform;
        if (was?.spirit !== v.spirit) {
          root.dataset.spirit = v.spirit;
          if (nature === 'mountain' && v.spirit === 'low' && !pose.querySelector('.hm-ember')) ember(pose);
        }
        seen[p] = { pose, transform, spirit: v.spirit, turn };
        if (!was) continue;       // the first look at a board is not a change
        if (v.spirit === 'proud' && was.spirit !== 'proud') { play(p, proud(nature)); breathe(p, true); }
        else if (v.spirit === 'low' && turn !== null && (was.spirit !== 'low' || (turn === p && was.turn !== p))) { play(p, sigh(nature)); breathe(p, false); }
      }
    },
    /**
     * Something struck `p`'s side at `from`: its home starts back from it. False where homes have no
     * character (the caller then does what it did before).
     */
    startle(p: Player, home: string, from: string, k = 1, delay = 0): boolean {
      if (!h.home(p)?.querySelector('.hm-beat')) return false;
      play(p, startle(natureAt(p), Math.sign(Math.round(centerOf(home).x - centerOf(from).x)), k), delay);
      return true;
    },
  };
};
export type Homes = ReturnType<typeof mountHomes>;

/** The crater's glow, held (never pulsing) while the volcano's side trails. */
function ember(pose: SVGGElement): void {
  const svg = pose.ownerSVGElement;
  if (!svg) return;
  if (!svg.querySelector(`#${EMBER}`)) {
    const g = el('radialGradient', { id: EMBER }, svg.querySelector('defs') ?? el('defs', {}, svg));
    el('stop', { offset: 0, 'stop-color': '#ff8a3a', 'stop-opacity': 0.5 }, g);
    el('stop', { offset: 0.4, 'stop-color': '#ff5a18', 'stop-opacity': 0.26 }, g);
    el('stop', { offset: 1, 'stop-color': '#c22f08', 'stop-opacity': 0 }, g);
  }
  el('ellipse', { cx: GLOW.x, cy: GLOW.y, rx: 28, ry: 24, class: 'hm-ember', fill: `url(#${EMBER})` }, pose);
}
