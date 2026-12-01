// 0.87 FLOURISH PASS: the ten additions, drawn (plans and reasons: logic/flourish.ts).
//
// One mounted handle, following the feature pattern (docs/ARCHITECTURE.md): main.ts only calls these
// at beats that already exist. Every one is finite, transform/opacity (or one short stroke) only,
// leaves no element behind, and does nothing with Reduce motion / Speed off (`motion() === 0`).
// No sparks are used: a cut and a Blast stay spark-free (pinned by the motion suite).
import { allNeighbors, coordKey, parseKey } from '../../../src/engine/index.js';
import type { Player, Tile } from '../../../src/engine/index.js';
import type { BoardView } from './board.js';
import { S, centerOf, el } from './board.js';
import { anim, removeAfter } from './effects.js';
import { FLOURISH, bloomPeak, fuseSegments, recoilOffset, surgePlan } from '../logic/flourish.js';
import type { ParticleBudget } from '../logic/juice.js';
import { EASE, MOTION } from '../logic/motion.js';
import { glintSeedStone } from './seedstone.js';

type BoardTiles = Readonly<Record<string, Tile | null | undefined>>;

export type FlourishHooks = {
  board: BoardView;
  /** The tiles as the animation currently shows them (the queue's board, not the settled state). */
  tiles: () => BoardTiles;
  /** 0 with Reduce motion / Speed off: nothing here plays. */
  motion: () => number;
  /** The shared quiet ring (ui/effects.ts), reused so a flourish never invents a second ring. */
  ring: (key: string, f: number, big: boolean) => void;
  particles: ParticleBudget;
};

const neighboursOf = (key: string): string[] => allNeighbors(parseKey(key)).map(coordKey);

export const mountFlourish = (h: FlourishHooks) => {
  const on = () => h.motion() > 0;
  const speed = (f: number) => Math.max(f, 0.3);

  /** One tile's small pop in place (the blade, the bow). */
  const pop = (key: string, scale: number, ms: number, delay = 0) => {
    anim(h.board.tile(key), [
      { transform: 'scale(1)' },
      { transform: `scale(${scale})`, offset: 0.34 },
      { transform: 'scale(0.997)', offset: 0.72 },
      { transform: 'scale(1)' },
    ], { duration: ms, delay, easing: EASE.settle, transformOrigin: 'center' } as KeyframeAnimationOptions);
  };

  /** One tile pushed `px` away from the hex `from`, then back (the shove, the pressure). */
  const recoil = (key: string, from: string, px: number, ms: number, delay = 0) => {
    const o = recoilOffset(centerOf(from), centerOf(key), px);
    if (!o.dx && !o.dy) return;
    // `translate`, not `transform`: it adds to a pop or a fall already playing on the same tile.
    anim(h.board.tile(key), [
      { translate: '0 0' },
      { translate: `${o.dx.toFixed(2)}px ${o.dy.toFixed(2)}px`, offset: 0.3 },
      { translate: '0 0' },
    ], { duration: ms, delay, easing: EASE.out });
  };

  const stoneOf = (key: string): SVGGElement | null => h.board.tile(key)?.querySelector<SVGGElement>('.seed-stone') ?? null;

  return {
    /** 1. THE FUSE: the tear runs through the falling branch, a link ahead of each tile. */
    fuse(origin: string, tiles: readonly { key: string; at: number }[], f: number) {
      if (!on()) return;
      const ms = FLOURISH.fuseMs * speed(f);
      for (const s of fuseSegments(origin, tiles)) {
        const a = centerOf(s.from);
        const b = centerOf(s.to);
        const line = el('path', {
          d: `M${a.x.toFixed(2)},${a.y.toFixed(2)}L${b.x.toFixed(2)},${b.y.toFixed(2)}`, class: 'fx-fuse', fill: 'none',
          stroke: '#fff2d2', 'stroke-width': FLOURISH.fuseWidth, 'stroke-linecap': 'round', pathLength: 1,
          'stroke-dasharray': 1, 'pointer-events': 'none', opacity: 0,
        }, h.board.fx);
        removeAfter(anim(line, [
          { opacity: 0, strokeDashoffset: '1' },
          { opacity: FLOURISH.fuseAlpha, strokeDashoffset: '0', offset: 0.45 },
          { opacity: 0, strokeDashoffset: '0' },
        ], { duration: ms, delay: s.at, easing: EASE.out, fill: 'both' }), line, s.at + ms + 60);
      }
    },

    /** 2. THE BLADE: the tile that made the cut answers it (a Bomb's cut has no tile there: nothing). */
    blade(origin: string, f: number) {
      if (!on() || !h.tiles()[origin]) return;
      pop(origin, FLOURISH.bladeScale, FLOURISH.bladeMs * speed(f));
      h.ring(origin, f, false);
    },

    /** 3. THE SURGE: `who`'s network rises once, ring by ring, away from the blade. */
    surge(blade: string, who: Player, f: number) {
      if (!on()) return;
      const mine = Object.entries(h.tiles()).filter(([, t]) => t && t.owner === who && !t.root).map(([key]) => key);
      const ms = FLOURISH.surgeTileMs * speed(f);
      for (const t of surgePlan(blade, mine)) {
        anim(h.board.tile(t.key), [
          { translate: '0 0' },
          { translate: `0 ${-FLOURISH.surgeRisePx}px`, offset: 0.38 },
          { translate: '0 0' },
        ], { duration: ms, delay: t.delay * speed(f), easing: EASE.out });
      }
    },

    /** 5. THE CRESCENDO: tile `index` of a `count`-tile Bloom lands this much over size. */
    bloomPeak,

    /** 6. THE BOW: the finished Bloom settles as one, and every stone on it catches the light. */
    bow(keys: readonly string[], f: number) {
      if (!on() || keys.length < 2) return;
      for (const key of keys) {
        pop(key, FLOURISH.bowScale, FLOURISH.bowMs * speed(f));
        glintSeedStone(stoneOf(key));
      }
    },

    /** 7. GOLD GLINT: a gold hex taken (double points): a gold ring a beat after the tile's own, and a few motes rising. */
    gold(key: string, f: number, delay = 0) {
      if (!on()) return;
      const { x, y } = centerOf(key);
      const ms = FLOURISH.goldMs * speed(f);
      setTimeout(() => h.ring(key, f, true), delay + MOTION.ack * speed(f));
      const n = h.particles.take(FLOURISH.goldMotes);
      for (let i = 0; i < n; i++) {
        // spread across the hex's width, each rising its own height with a slight lean
        const sx = x + S * (-0.42 + (0.84 * (i + 0.5)) / n);
        const lean = (i % 2 ? 1 : -1) * (1.5 + (i % 3));
        const mote = el('circle', { cx: sx.toFixed(2), cy: (y + S * 0.18).toFixed(2), r: 1.25 + (i % 2) * 0.45, class: 'fx-gold-mote', fill: '#ffe19a', 'pointer-events': 'none', opacity: 0 }, h.board.fx);
        const a = anim(mote, [
          { translate: '0 0', opacity: 0 },
          { translate: `${(lean * 0.4).toFixed(1)}px ${(-S * 0.3).toFixed(1)}px`, opacity: FLOURISH.goldAlpha, offset: 0.3 },
          { translate: `${lean.toFixed(1)}px ${(-S * (0.75 + (i % 3) * 0.12)).toFixed(1)}px`, opacity: 0 },
        ], { duration: ms, delay: delay + i * 36 * speed(f), easing: EASE.out, fill: 'both' });
        const done = () => { mote.remove(); h.particles.free(1); };
        if (a) a.finished.then(done, done);
        else setTimeout(done, delay + ms + 400);
      }
    },

    /** 8. THE SHOVE: an enemy tile overgrown by `by`: the loser's tiles beside it are pushed back. */
    shove(key: string, by: Player, f: number, delay = 0) {
      if (!on()) return;
      const tiles = h.tiles();
      for (const k of neighboursOf(key)) {
        const t = tiles[k];
        if (t && t.owner !== by && !t.root) recoil(k, key, FLOURISH.recoilPx, FLOURISH.recoilMs * speed(f), delay);
      }
    },

    /** 9. TOP RANK: a top-rank tile's stone glints as it lands. */
    topRank(key: string, delay = 0) {
      if (!on()) return;
      if (delay > 0) setTimeout(() => glintSeedStone(stoneOf(key)), delay);
      else glintSeedStone(stoneOf(key));
    },

    /** 10. PRESSURE: the tiles left standing around a Bomb or a Blast are pushed away from it. */
    pressure(target: string, destroyed: readonly string[], blast: boolean, f: number, delay = 0) {
      if (!on()) return;
      const gone = new Set(destroyed);
      const tiles = h.tiles();
      const pushed = new Set<string>();
      for (const d of gone) for (const k of neighboursOf(d)) {
        const t = tiles[k];
        if (t && !t.root && !gone.has(k) && k !== target) pushed.add(k);
      }
      for (const k of pushed) recoil(k, target, blast ? FLOURISH.recoilBlastPx : FLOURISH.recoilPx, FLOURISH.recoilMs * speed(f), delay);
    },
  };
};
