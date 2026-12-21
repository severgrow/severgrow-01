/**
 * THE BIG MOMENTS ON THE BOARD (moments/break.ts plans them; this draws them). One `mountMoments`
 * per page, wired in main.ts beside the set particles it shares its material with.
 *
 * The Bomb's break: the struck tile's material as a handful of SVG paths in the board's effects
 * layer, one Web Animation each, removed when it ends, counted against the board's shared particle
 * budget (ui/effects.ts); one soft glow in the set's ink on the emptied hex; the set's own quiet
 * accent under the Bomb's thud. No loop, no blur, no filter, no timer, nothing left at rest.
 *
 * EVERYONE SEES IT, guests too: this is the Bomb itself, not a set's extra, and a guest's Garden and
 * Volcano need no download for it. It is behind the test-only switch (moments/switch.ts).
 */
import { parseKey } from '../../../src/engine/index.js';
import { centerOf, el, latticeCentre, S } from '../ui/geom.js';
import { faSides } from '../ui/forestAsh.js';
import type { TerritoryId } from '../ui/forestAsh.js';
import { accentFor } from '../ui/skin-accent.js';
import type { AccentKind } from '../ui/skin-accent.js';
import { ensureFeelStyle, paintFeelGradients } from '../ui/skin-feel.js';
import { SKIN_INK } from '../ui/skin-ink.js';
import { BLAST_GLOWS, BLAST_PIECES, FINISH_PIECES, blastPieces, breakGlow, breakGlowId, breakPieces, breakTint } from './break.js';
import type { Direction } from './break.js';
import { momentsOn } from './switch.js';

type Budget = { take(n: number): number; free(n: number): void };
type Attrs = Record<string, string | number>;
export type MomentsHooks = {
  /** Is the rebuilt moment on for this page? (moments/switch.ts) */
  on?: () => boolean;
  /** The board's effects layer. */
  fx: () => Element | null;
  /** Board coordinates of a cell's centre. */
  centre?: (key: string) => { x: number; y: number };
  /** From a cell to its six neighbours, in board units (the board may be turned). */
  directions?: (key: string) => readonly Direction[];
  /** How much things move: 0 with motion off (Reduce motion), when no piece flies. */
  motion: () => number;
  /** The game's time scale (2 = half speed). */
  timeScale: () => number;
  /** The board's two sides: [yours, the opponent's]. */
  sides?: () => readonly [TerritoryId, TerritoryId];
  /** The sound engine's accent (ui/sound.ts), `delay` in seconds. */
  accent: (kind: AccentKind, delay: number) => void;
  /** The board's shared particle budget (ui/effects.ts). */
  budget: Budget;
  /** Defines what the pieces and the glow are filled with (tests pass a stand-in). */
  paint?: (fx: Element, set: TerritoryId) => void;
  /** Makes one SVG node (tests pass a stand-in). */
  make?: (tag: 'path' | 'circle', attrs: Attrs, parent: Element) => Element;
};

const AXIAL = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]] as const;
/** The six neighbours' directions on the board as it is drawn now. */
const neighbourDirections = (key: string): Direction[] => {
  const c = parseKey(key);
  const here = latticeCentre(c.q, c.r);
  return AXIAL.map(([dq, dr]) => {
    const there = latticeCentre(c.q + dq, c.r + dr);
    return { x: there.x - here.x, y: there.y - here.y };
  });
};

/** The pieces' gradients (the set's own) and the glow's, once per board. */
const paintBreak = (fx: Element, set: TerritoryId): void => {
  ensureFeelStyle();
  paintFeelGradients(fx, set);
  const svg = (fx as SVGElement).ownerSVGElement;
  if (!svg || typeof svg.querySelector !== 'function' || svg.querySelector(`#${breakGlowId(set)}`)) return;
  const defs = svg.querySelector('defs') ?? el('defs', {}, svg);
  const colour = breakGlow(set, 1).colour;
  const grad = el('radialGradient', { id: breakGlowId(set), cx: 0.5, cy: 0.5, r: 0.5 }, defs);
  // no edge at all: the light is brightest where the tile stood and is gone before the hex's rim
  el('stop', { offset: 0, 'stop-color': colour, 'stop-opacity': 0.85 }, grad);
  el('stop', { offset: 0.55, 'stop-color': colour, 'stop-opacity': 0.34 }, grad);
  el('stop', { offset: 1, 'stop-color': colour, 'stop-opacity': 0 }, grad);
};

export const mountMoments = (hooks: MomentsHooks) => {
  const on = hooks.on ?? (() => momentsOn());
  const centre = hooks.centre ?? centerOf;
  const directions = hooks.directions ?? neighbourDirections;
  const sides = hooks.sides ?? faSides;
  const paint = hooks.paint ?? paintBreak;
  const make = hooks.make ?? ((tag, attrs, parent) => el(tag, attrs, parent));
  /** The set of the tile a Bomb lands on: mine lands on the opponent's side, theirs on mine. */
  const struck = (byMe: boolean): TerritoryId => sides()[byMe ? 1 : 0];
  /** One node, one animation, gone when it ends. */
  const play = (node: Element, frames: Keyframe[], options: KeyframeAnimationOptions, done: () => void) => {
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      node.remove();
      done();
    };
    let a: Animation | null = null;
    try { a = node.animate(frames, { ...options, fill: 'both' }); } catch { a = null; }
    if (a) a.finished.then(end, end);
    else end();
  };
  return {
    on,
    /**
     * A Bomb thrown by me (`byMe`) or by the opponent breaks the tile on `key`, `delayMs` from now,
     * into at most `n` pieces. `draw` false (the board's fade-only budget) keeps the glow and the
     * accent and throws nothing. Returns whether the rebuilt moment played, so the caller knows not
     * to add the old sparks.
     */
    bombBreak(key: string, byMe: boolean, n: number, draw = true, delayMs = 0): boolean {
      if (!on()) return false;
      const set = struck(byMe);
      hooks.accent(accentFor(set), delayMs / 1000);
      const fx = hooks.fx();
      if (!fx) return true;
      paint(fx, set);
      const { x, y } = centre(key);
      const f = hooks.timeScale();
      const glow = breakGlow(set, f);
      play(make('circle', { cx: x, cy: y, r: S * 0.96, class: 'moment-glow', fill: `url(#${breakGlowId(set)})` }, fx),
        glow.frames, { duration: glow.ms, delay: delayMs, easing: 'ease-out' }, () => undefined);
      if (!draw || !(hooks.motion() > 0)) return true;
      const plan = breakPieces(set, x, y, f, n, directions(key));
      const k = hooks.budget.take(plan.length);
      for (let i = 0; i < k; i++) {
        const p = plan[i]!;
        play(make('path', { d: p.d, class: 'skin-feel', fill: p.fill }, fx),
          p.frames, { duration: p.ms, delay: delayMs + p.delay, easing: p.easing }, () => hooks.budget.free(1));
      }
      return true;
    },
    /**
     * A Blast centred on `target` destroys these tiles (`mine`: the tile was mine; `delayMs`: when
     * its ring falls). Nearest first, each tile throws its own material away from the Blast and its
     * emptied hex keeps a glow, up to the Blast's caps. One accent for the whole Blast: the set that
     * lost the most. Returns whether the rebuilt moment played.
     */
    blastBreak(target: string, tiles: readonly { key: string; mine: boolean; delayMs: number }[], draw = true): boolean {
      if (!on() || !tiles.length) return false;
      const [yours, theirs] = sides();
      const lost = tiles.filter((t) => t.mine).length;
      const first = Math.min(...tiles.map((t) => t.delayMs));
      hooks.accent(accentFor(lost * 2 > tiles.length ? yours : theirs), first / 1000);
      const fx = hooks.fx();
      if (!fx) return true;
      const f = hooks.timeScale();
      const mid = centre(target);
      const step = Math.hypot(directions(target)[0]!.x, directions(target)[0]!.y) || 1;
      const flying = draw && hooks.motion() > 0;
      // two pieces a tile while the caps allow it, one for a wide Blast
      const per = tiles.length * 2 <= BLAST_PIECES ? 2 : 1;
      let thrown = 0;
      const order = [...tiles].sort((a, b) => a.delayMs - b.delayMs);
      order.forEach((t, i) => {
        const set = t.mine ? yours : theirs;
        const { x, y } = centre(t.key);
        if (i < BLAST_GLOWS) {
          paint(fx, set);
          const glow = breakGlow(set, f);
          play(make('circle', { cx: x, cy: y, r: S * 0.96, class: 'moment-glow', fill: `url(#${breakGlowId(set)})` }, fx),
            glow.frames, { duration: glow.ms, delay: t.delayMs, easing: 'ease-out' }, () => undefined);
        }
        if (!flying || thrown >= BLAST_PIECES) return;
        paint(fx, set);
        // away from the Blast; the tile under it goes straight up
        const dx = x - mid.x, dy = y - mid.y, far = Math.hypot(dx, dy);
        const away = far > 1 ? { x: (dx / far) * step, y: (dy / far) * step } : { x: 0, y: -step };
        const plan = blastPieces(set, x, y, away, f, Math.min(per, BLAST_PIECES - thrown));
        const k = hooks.budget.take(plan.length);
        thrown += k;
        for (let j = 0; j < k; j++) {
          const p = plan[j]!;
          play(make('path', { d: p.d, class: 'skin-feel', fill: p.fill }, fx),
            p.frames, { duration: p.ms, delay: t.delayMs + p.delay, easing: p.easing }, () => hooks.budget.free(1));
        }
      });
      return true;
    },
    /**
     * The game is over and the winner's land takes the board: `home` is the winner's home (mine when
     * `byMe`), `tiles` the winner's other tiles with the beat their ring lifts on. The home bursts to
     * its six neighbours and keeps a glow in the set's ink; then, nearest first, each tile throws one
     * piece of its material away from the home, up to the finish's cap. Returns whether it played.
     */
    finishWave(home: string, byMe: boolean, tiles: readonly { key: string; delayMs: number }[], draw = true): boolean {
      if (!on()) return false;
      const set = sides()[byMe ? 0 : 1];
      hooks.accent(accentFor(set), 0);
      const fx = hooks.fx();
      if (!fx) return true;
      paint(fx, set);
      const f = hooks.timeScale();
      const mid = centre(home);
      const glow = breakGlow(set, f);
      play(make('circle', { cx: mid.x, cy: mid.y, r: S * 0.96, class: 'moment-glow', fill: `url(#${breakGlowId(set)})` }, fx),
        glow.frames, { duration: glow.ms * 1.3, easing: 'ease-out' }, () => undefined);
      if (!draw || !(hooks.motion() > 0)) return true;
      const around = directions(home);
      const step = Math.hypot(around[0]!.x, around[0]!.y) || 1;
      const plan: { p: ReturnType<typeof blastPieces>[number]; at: number }[] =
        breakPieces(set, mid.x, mid.y, f, 6, around).map((p) => ({ p, at: p.delay }));
      for (const t of [...tiles].sort((a, b) => a.delayMs - b.delayMs).slice(0, FINISH_PIECES - plan.length)) {
        const { x, y } = centre(t.key);
        const dx = x - mid.x, dy = y - mid.y, far = Math.hypot(dx, dy);
        const away = far > 1 ? { x: (dx / far) * step, y: (dy / far) * step } : { x: 0, y: -step };
        for (const p of blastPieces(set, x, y, away, f, 1)) plan.push({ p, at: t.delayMs + p.delay });
      }
      const k = hooks.budget.take(plan.length);
      for (let i = 0; i < k; i++) {
        const { p, at } = plan[i]!;
        play(make('path', { d: p.d, class: 'skin-feel', fill: p.fill }, fx),
          p.frames, { duration: p.ms, delay: at, easing: p.easing }, () => hooks.budget.free(1));
      }
      return true;
    },
    /**
     * The colour a Bloom closes in: the ink of the land that grew (mine, or the opponent's), or
     * nothing where the moment is off (the house flash). No node of its own: it colours the flash
     * the Bloom already had.
     */
    ink(byMe: boolean): string | undefined {
      return on() ? SKIN_INK[sides()[byMe ? 0 : 1]] : undefined;
    },
    /** The room light's colour for that break, or nothing where the moment is off (the house amber). */
    tint(byMe: boolean): string | undefined {
      return on() ? breakTint(struck(byMe)) : undefined;
    },
  };
};
export type Moments = ReturnType<typeof mountMoments>;
