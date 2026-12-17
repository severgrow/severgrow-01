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
import { FLOURISH, JUICE, bloomPeak, closingOrder, fuseSegments, groupClick, nearestEdge, pulseHome, recoilOffset, surgePlan, wavePlan } from '../logic/flourish.js';
import type { ParticleBudget } from '../logic/juice.js';
import { EASE, MOTION } from '../logic/motion.js';
import { HOME_SWAY, swayFrames, swayLean, swaysFor } from '../logic/home-sway.js';
import { faSides } from './forestAsh.js';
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

  /** The sway now running on each home's sway wrapper, so a new one replaces it instead of stacking. */
  const swaying = new WeakMap<Element, Animation>();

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

    // ---- Juice pass 2 (plans: logic/flourish.ts, JUICE) ------------------------------------------

    /** 1. THE CLOSING: the tiles around a strangled home close in one after another. `pull` 0..1. */
    closing(home: string, around: readonly string[], beatMs: number, pull: number) {
      if (!on()) return false;
      const c = centerOf(home);
      for (const t of closingOrder(home, around, beatMs)) {
        const p = centerOf(t.key);
        anim(h.board.tile(t.key), [
          { translate: '0 0' },
          { translate: `${((c.x - p.x) * 0.14 * pull).toFixed(2)}px ${((c.y - p.y) * 0.14 * pull).toFixed(2)}px`, offset: 0.45 },
          { translate: '0 0' },
        ], { duration: beatMs * (1 - JUICE.closingShare) + 120, delay: t.delay, easing: 'ease-in-out' });
      }
      return true;
    },

    /** 2. THE VICTORY WAVE: the winner's whole network rises once, from home outward. */
    victory(home: string, who: Player, f: number) {
      if (!on()) return;
      const mine = Object.entries(h.tiles()).filter(([, t]) => t && t.owner === who && !t.root).map(([key]) => key);
      const ms = JUICE.victoryTileMs * speed(f);
      for (const t of wavePlan(home, mine, JUICE.victoryStepMs, JUICE.victoryCapMs, JUICE.victoryMaxTiles)) {
        anim(h.board.tile(t.key), [
          { translate: '0 0' },
          { translate: `0 ${-JUICE.victoryRisePx}px`, offset: 0.4 },
          { translate: '0 0' },
        ], { duration: ms, delay: t.delay * speed(f), easing: EASE.out });
      }
    },

    /** 6 / 9. Cards that just became a playable group hop together once. */
    cardsClick(ids: readonly number[], f: number) {
      if (!on() || !ids.length) return;
      for (const id of ids) {
        anim(document.querySelector(`#hand [data-card="${id}"]`), [
          { translate: '0 0' },
          { translate: `0 ${-JUICE.clickRisePx}px`, offset: 0.35 },
          { translate: '0 0' },
        ], { duration: JUICE.clickMs * speed(f), easing: EASE.settle });
      }
    },
    /** The "became playable" memory for a Bloom pick and for a Blast pair (one each). */
    bloomReady: groupClick(),
    blastReady: groupClick(),

    /** 8. THE LINK: a thin line from where the played card was to the hex it claimed. */
    link(from: { x: number; y: number }, key: string, f: number) {
      if (!on()) return;
      const to = h.board.screenPoint(key);
      const len = Math.hypot(to.x - from.x, to.y - from.y);
      if (len < 24) return;
      const d = document.createElement('i');
      d.className = 'fx-link';
      Object.assign(d.style, {
        position: 'fixed', left: `${from.x}px`, top: `${from.y}px`, width: `${len.toFixed(1)}px`, height: '2px', zIndex: '3',
        pointerEvents: 'none', transformOrigin: '0 50%', borderRadius: '1px', opacity: '0',
        background: 'linear-gradient(90deg, rgba(255,242,210,0), rgba(255,242,210,1))',
        rotate: `${Math.atan2(to.y - from.y, to.x - from.x)}rad`,
      });
      document.body.appendChild(d);
      const ms = JUICE.linkMs * speed(f);
      removeAfter(anim(d, [
        { scale: '0 1', opacity: JUICE.linkAlpha },
        { scale: '1 1', opacity: JUICE.linkAlpha, offset: 0.55 },
        { scale: '1 1', opacity: 0 },
      ], { duration: ms, easing: EASE.out, fill: 'forwards' }), d, ms + 60);
    },

    /** 11. THE HOME REACTS: a shiver when a tile beside it is lost, a small lift when its side takes the lead. */
    homeShiver(home: Element | null | undefined, f: number) {
      if (!on()) return;
      const a = JUICE.shiverPx;
      anim(home, [
        { translate: '0 0' }, { translate: `${-a}px 0` , offset: 0.2 }, { translate: `${a}px 0`, offset: 0.45 },
        { translate: `${-a * 0.5}px 0`, offset: 0.7 }, { translate: '0 0' },
      ], { duration: JUICE.shiverMs * speed(f), easing: EASE.out });
    },
    homePerk(home: Element | null | undefined, f: number, px = 2.4) {
      if (!on()) return;
      anim(home, [{ translate: '0 0' }, { translate: `0 ${-px}px`, offset: 0.4 }, { translate: '0 0' }], { duration: JUICE.shiverMs * speed(f), easing: EASE.settle });
    },

    /** 12. GOLD ANTICIPATES: gold hexes I can take this turn glint once as the turn starts. */
    goldHint(keys: readonly string[], f: number) {
      if (!on()) return;
      keys.slice(0, JUICE.goldHintMax).forEach((key, i) => setTimeout(() => h.ring(key, f, true), i * 70 * speed(f)));
    },

    /** 14. THE PULSE HOME: a strengthened tile sends one pulse home along its owner's network. */
    homePulse(from: string, home: string, who: Player, f: number) {
      if (!on()) return;
      const mine = new Set(Object.entries(h.tiles()).filter(([, t]) => t && t.owner === who).map(([key]) => key));
      const ms = FLOURISH.fuseMs * speed(f);
      for (const s of pulseHome(from, home, mine)) {
        const a = centerOf(s.from);
        const b = centerOf(s.to);
        const line = el('path', {
          d: `M${a.x.toFixed(2)},${a.y.toFixed(2)}L${b.x.toFixed(2)},${b.y.toFixed(2)}`, class: 'fx-home-pulse', fill: 'none',
          stroke: '#fff2d2', 'stroke-width': 1.8, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': 1, 'pointer-events': 'none', opacity: 0,
        }, h.board.fx);
        removeAfter(anim(line, [
          { opacity: 0, strokeDashoffset: '1' },
          { opacity: 0.42, strokeDashoffset: '0', offset: 0.45 },
          { opacity: 0, strokeDashoffset: '0' },
        ], { duration: ms, delay: s.at * speed(f), easing: EASE.out, fill: 'both' }), line, s.at * speed(f) + ms + 60);
      }
    },

    /** 15. THE EDGE ANSWERS: the side of the board nearest a Blast takes one soft light. */
    edge(target: string, f: number) {
      if (!on()) return;
      const wrap = document.getElementById('board-wrap');
      if (!wrap) return;
      const box = wrap.getBoundingClientRect();
      const p = h.board.screenPoint(target);
      const side = nearestEdge({ x: p.x - box.left, y: p.y - box.top }, box);
      const d = document.createElement('i');
      d.className = 'fx-edge';
      const across = side === 'top' || side === 'bottom';
      Object.assign(d.style, {
        position: 'fixed', pointerEvents: 'none', zIndex: '2', opacity: '0',
        left: `${side === 'right' ? box.right - 36 : box.left}px`, top: `${side === 'bottom' ? box.bottom - 36 : box.top}px`,
        width: `${across ? box.width : 36}px`, height: `${across ? 36 : box.height}px`,
        background: `linear-gradient(to ${side === 'top' ? 'bottom' : side === 'bottom' ? 'top' : side === 'left' ? 'right' : 'left'}, rgba(255,214,150,1), rgba(255,214,150,0))`,
      });
      document.body.appendChild(d);
      const ms = JUICE.edgeMs * speed(f);
      removeAfter(anim(d, [{ opacity: 0 }, { opacity: JUICE.edgeAlpha, offset: 0.2 }, { opacity: 0 }], { duration: ms, easing: EASE.out, fill: 'forwards' }), d, ms + 60);
    },

    /** 16. THE LEAD CHANGES HANDS: the display rises for a lead taken, dips for one lost. */
    lead(kind: 'taken' | 'lost', f: number) {
      if (!on()) return;
      const led = document.getElementById('smart-led');
      const up = kind === 'taken';
      anim(led, up
        ? [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-2px) scale(1.035)', offset: 0.3 }, { transform: 'translateY(0.5px) scale(0.997)', offset: 0.7 }, { transform: 'translateY(0) scale(1)' }]
        : [{ transform: 'translateY(0) scale(1)', opacity: 1 }, { transform: 'translateY(2px) scale(0.985)', opacity: 0.82, offset: 0.35 }, { transform: 'translateY(0) scale(1)', opacity: 1 }],
      { duration: JUICE.leadMs * speed(f), easing: up ? EASE.settle : EASE.out });
    },

    /**
     * AAA 8. THE TREE'S SINGLE SWAY (logic/home-sway.ts): a plant home leans once away from a tile
     * that lands right beside it, gives a hair back, and is still. The live game's look only; a
     * rigid home (volcano, whirlpool, reactor, dune, void) stays as it is.
     */
    homeSway(side: Player, tile: string, f: number, delay = 0) {
      if (!on() || typeof document === 'undefined' || !document.documentElement.classList.contains('v075')) return;
      if (!swaysFor(faSides()[side])) return;
      const wrap = h.board.homeEls[side]?.querySelector('.lm-sway');
      if (!wrap) return;
      const home = centerOf(h.board.rootKey(side));
      const at = centerOf(tile);
      const lean = swayLean(at.x - home.x, at.y - home.y, tile);
      if (!lean) return;
      swaying.get(wrap)?.cancel();
      const run = anim(wrap, swayFrames(lean), { duration: HOME_SWAY.ms * speed(f), delay, easing: 'linear' });
      if (run) swaying.set(wrap, run);
    },

    /** 18. THE TELL: the opponent's home lifts a hair as its move starts. */
    tell(home: Element | null | undefined, f: number) {
      if (!on()) return;
      anim(home, [{ translate: '0 0' }, { translate: `0 ${-JUICE.tellPx}px`, offset: 0.4 }, { translate: '0 0' }], { duration: JUICE.tellMs * speed(f), easing: EASE.out });
    },
  };
};
