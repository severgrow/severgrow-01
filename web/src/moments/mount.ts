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
 * Volcano need no download for it. Its switch: MOMENTS_LIVE in switches.ts.
 */
import { parseKey } from '../../../src/engine/index.js';
import { centerOf, cornerPts, el, latticeCentre, S } from '../ui/geom.js';
import { faSides } from '../ui/forestAsh.js';
import type { TerritoryId } from '../ui/forestAsh.js';
import { accentFor } from '../ui/skin-accent.js';
import type { AccentKind } from '../ui/skin-accent.js';
import { ensureFeelStyle, paintFeelGradients } from '../ui/skin-feel.js';
import { SKIN_INK } from '../ui/skin-ink.js';
import { BLAST_GLOWS, BLAST_PIECES, CUT_BIG, CUT_PIECES, CUT_PIECES_MINE, FINISH_PIECES, blastPieces, breakGlow, breakGlowId, breakPieces, breakTint, cutPieces } from './break.js';
import type { Direction } from './break.js';
import { CLOSING_PIECES, closingPieces, closingVeil, VEIL_INK, veilPath, veilStops } from './closing.js';
import type { ClosingBeats } from './closing.js';
import { CARD_BURST_AT_MS, cardBurst, cardWave } from './card.js';
import type { CardCell } from './card.js';
import { momentsOn } from '../switches.js';
import './moments.css';
import { letGoWhenDone } from '../ui/loop-handback.js';

type Budget = { take(n: number): number; free(n: number): void };
type Attrs = Record<string, string | number>;
export type MomentsHooks = {
  /** Is the rebuilt moment on for this page? (switches.ts) */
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
  /** The sound engine's accent (ui/sound.ts), `delay` in seconds; `low` is its deeper second voice. */
  accent: (kind: AccentKind, delay: number, low?: boolean) => void;
  /** The board's shared particle budget (ui/effects.ts). */
  budget: Budget;
  /** Defines what the pieces and the glow are filled with (tests pass a stand-in). */
  paint?: (fx: Element, set: TerritoryId) => void;
  /** Makes one SVG node (tests pass a stand-in). */
  make?: (tag: 'path' | 'circle', attrs: Attrs, parent: Element) => Element;
  /** A cell's six corners on the board as it is drawn now (the veil is made of the board's cells). */
  corners?: (key: string) => readonly (readonly [number, number])[];
  /** Defines the veil's light around `mid` (tests pass a stand-in). */
  paintVeil?: (fx: Element, mid: { x: number; y: number }, step: number) => void;
  /**
   * Runs `fn` once the frame now being prepared has been drawn. This file keeps no clock and asks for
   * no frames itself: the page passes two animation-frame steps (one still runs inside that same
   * frame). Left out: at once.
   */
  later?: (fn: () => void) => void;
  /** The result card's parts (tests pass stand-ins): its ink, my tiles on its stamp, its burst layer. */
  card?: Partial<CardParts>;
  /** The page's root, which wears `data-moments` where the moments are on (moments.css reads it). */
  root?: () => { dataset: Record<string, string | undefined> } | null;
};

type Lit = { animate(frames: Keyframe[], options: KeyframeAnimationOptions): unknown };
type CardParts = {
  /** Gives the card's glow the winner's ink. */
  ink: (card: HTMLElement, ink: string) => void;
  /** My joined tiles on the card's final-board stamp, in the order it draws them. */
  cells: (card: HTMLElement) => readonly Lit[];
  /** One layer over the card for the title's burst (the title's centre on it), or nothing. */
  layer: (card: HTMLElement) => { fx: Element; x: number; y: number; clear: () => void } | null;
};
/** The burst's pieces are drawn this much bigger than on the board: the card is read from further off. */
const CARD_SCALE = 1.75;
const CARD: CardParts = {
  ink: (card, ink) => card.style.setProperty('--go-ink', ink),
  cells: (card) => [...card.querySelectorAll<SVGPathElement>('.go-harvest-svg .hv-you > path')],
  layer: (card) => {
    const title = card.querySelector('.go-title');
    if (!title) return null;
    const box = card.getBoundingClientRect(), at = title.getBoundingClientRect();
    if (!(box.width > 0) || !(at.width > 0)) return null;
    const svg = el('svg', { class: 'go-moment', 'aria-hidden': 'true', viewBox: `0 0 ${box.width / CARD_SCALE} ${box.height / CARD_SCALE}` });
    const fx = el('g', {}, svg);
    card.append(svg);
    return { fx, x: (at.left - box.left + at.width / 2) / CARD_SCALE, y: (at.top - box.top + at.height / 2) / CARD_SCALE, clear: () => svg.remove() };
  },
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

/** The veil's light: clear over the surrounded home, the board's dark beyond it. One gradient, re-aimed. */
const VEIL_ID = 'moment-veil';
const paintVeilLight = (fx: Element, mid: { x: number; y: number }, step: number): void => {
  const svg = (fx as SVGElement).ownerSVGElement;
  if (!svg || typeof svg.querySelector !== 'function') return;
  const defs = svg.querySelector('defs') ?? el('defs', {}, svg);
  const stops = veilStops(step);
  let grad = svg.querySelector(`#${VEIL_ID}`);
  if (!grad) {
    grad = el('radialGradient', { id: VEIL_ID, gradientUnits: 'userSpaceOnUse' }, defs);
    for (const s of stops) el('stop', { offset: s.offset, 'stop-color': VEIL_INK, 'stop-opacity': s.opacity }, grad);
  }
  grad.setAttribute('cx', String(mid.x));
  grad.setAttribute('cy', String(mid.y));
  grad.setAttribute('r', String(stops.reach));
};

export const mountMoments = (hooks: MomentsHooks) => {
  const on = hooks.on ?? (() => momentsOn());
  const corners = hooks.corners ?? ((key: string) => cornerPts(key, S * 1.02));
  const paintVeil = hooks.paintVeil ?? paintVeilLight;
  const cardParts: CardParts = { ...CARD, ...hooks.card };
  /** After the frame now being prepared has been drawn; at once where nobody says how (the unit tests). */
  const later = hooks.later ?? ((fn: () => void) => fn());
  {
    const root = hooks.root ? hooks.root() : typeof document === 'undefined' ? null : document.documentElement;
    if (root && on()) root.dataset.moments = '1';
  }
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
    try { a = letGoWhenDone(node.animate(frames, { ...options, fill: 'both' }), 'both'); } catch { a = null; }
    if (a) a.finished.then(end, end);
    else end();
  };
  /** My land on a painted final board lights up from my home outward (card.ts `cardWave`). */
  const lightStamp = (within: HTMLElement, cells: readonly CardCell[], f: number): void => {
    const wave = cardWave(cells, f);
    const lit = cardParts.cells(within);
    // only a stamp that shows exactly these tiles (a card can hold it more than once, each in this
    // order); a board painted from other data is left alone
    const n = wave.delays.length;
    if (!n || lit.length % n !== 0) return;
    lit.forEach((node, i) => {
      try { node.animate(wave.frames, { duration: wave.ms, delay: wave.delays[i % n]!, easing: 'ease-out', fill: 'backwards' }); } catch { /* the stamp stays as painted */ }
    });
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
     * THE BUILD-UP BEFORE A SURROUND FINISH (closing.ts). `home` is the surrounded home; the winner is
     * me when `byMe`; `ring` the winner's tiles beside it, in the order they close; `cells` every cell
     * of the board; `beats` the Surround's own beats at the game's speed. One veil dims the rest of
     * the board for exactly those beats; on the smother beat the winner's land pours in, and the home
     * keeps a glow in the winner's ink. `draw` false or Reduce motion: the veil and the glow alone.
     */
    closeIn(o: { home: string; byMe: boolean; ring: readonly string[]; cells: readonly string[]; beats: ClosingBeats; draw: boolean }): boolean {
      if (!on()) return false;
      const set = sides()[o.byMe ? 0 : 1];
      const pour = o.beats.pulse + o.beats.hold;
      hooks.accent(accentFor(set), pour / 1000);
      const fx = hooks.fx();
      if (!fx) return true;
      const mid = centre(o.home);
      const step = Math.hypot(directions(o.home)[0]!.x, directions(o.home)[0]!.y) || 1;
      paintVeil(fx, mid, step);
      const veil = closingVeil(o.beats);
      play(make('path', { d: veilPath(o.cells.map(corners)), class: 'moment-veil', fill: `url(#${VEIL_ID})` }, fx),
        veil.frames, { duration: veil.ms, easing: 'linear' }, () => undefined);
      paint(fx, set);
      const glow = breakGlow(set, hooks.timeScale());
      play(make('circle', { cx: mid.x, cy: mid.y, r: S * 0.96, class: 'moment-glow', fill: `url(#${breakGlowId(set)})` }, fx),
        glow.frames, { duration: glow.ms, delay: pour + o.beats.smother * 0.5, easing: 'ease-out' }, () => undefined);
      if (!o.draw || !(hooks.motion() > 0)) return true;
      const plan = o.ring.slice(0, CLOSING_PIECES / 2).flatMap((key, i) => {
        const at = centre(key);
        return closingPieces(set, at.x, at.y, { x: mid.x - at.x, y: mid.y - at.y }, o.beats.smother, i);
      });
      const k = hooks.budget.take(plan.length);
      for (let i = 0; i < k; i++) {
        const p = plan[i]!;
        play(make('path', { d: p.d, class: 'skin-feel', fill: p.fill }, fx),
          p.frames, { duration: p.ms, delay: pour + p.delay, easing: p.easing }, () => hooks.budget.free(1));
      }
      return true;
    },
    /**
     * THE CUT, EACH TILE AS WHAT IT IS (break.ts `cutPieces`). `origin` is where the cut was made,
     * `tiles` the cut-off tiles with the moment each falls, `mine` whether they were MY tiles. Each
     * lets go of its set's material, thrown away from the cut. Answers true when it drew (the caller
     * then leaves its grey motes out: this takes their place, it is not added to them); false where
     * the switch is off, with Reduce motion, or with `draw` false (Effects Low).
     *
     * It is heard as what it is too: under the cut's own snap the set speaks once as its first tile
     * falls, and a big cut (CUT_BIG) once more, lower, halfway through. My own loss is only the low
     * voice: calm, never a reward.
     */
    cutBreak(origin: string, tiles: readonly { key: string; delayMs: number }[], mine: boolean, draw = true): boolean {
      if (!on() || !draw || !tiles.length || !(hooks.motion() > 0)) return false;
      const fx = hooks.fx();
      if (!fx) return false;
      const set = sides()[mine ? 0 : 1];
      const from = centre(origin);
      const step = Math.hypot(directions(origin)[0]!.x, directions(origin)[0]!.y) || 1;
      const plan = cutPieces(set, tiles.map((t) => {
        const { x, y } = centre(t.key);
        const far = Math.hypot(x - from.x, y - from.y) || 1;
        return { x, y, away: { x: ((x - from.x) / far) * step, y: ((y - from.y) / far) * step }, delay: t.delayMs };
      }), hooks.timeScale(), mine ? CUT_PIECES_MINE : CUT_PIECES);
      const falls = tiles.map((t) => t.delayMs).sort((p, q) => p - q);
      hooks.accent(accentFor(set), falls[0]! / 1000, mine);
      if (!mine && falls.length >= CUT_BIG) hooks.accent(accentFor(set), falls[falls.length >> 1]! / 1000 + 0.09, true);
      // made after the cut's own first frame (its heaviest); no piece is due before its tile falls
      later(() => {
        paint(fx, set);
        const k = hooks.budget.take(plan.length);
        for (let i = 0; i < k; i++) {
          const p = plan[i]!;
          play(make('path', { d: p.d, class: 'skin-feel', fill: p.fill }, fx),
            p.frames, { duration: p.ms, delay: p.delay, easing: p.easing }, () => hooks.budget.free(1));
        }
      });
      return true;
    },
    /**
     * THE RESULT CARD TAKES THE WIN (card.ts). `card` is the result card as it first appears, `won`
     * whether I won, `cells` the final board's tiles as the card's stamp knows them. For a win the
     * card's glow takes my set's ink, my land on the stamp lights up from my home outward, and one
     * burst of my set's material leaves the title (its layer is removed with its last piece). A loss
     * or a draw: nothing. Reduce motion: the ink alone. `draw` false (Effects Low): no burst.
     */
    cardWin(card: HTMLElement, won: boolean, cells: readonly CardCell[], draw = true): boolean {
      if (!on() || !won) return false;
      const set = sides()[0];
      // All of it waits for the card's first frame to be drawn: that frame is the heaviest of the
      // whole finish, and work added inside it made the longest task of the match longer
      // (motion-cost, 2026-12-21). The card is still fading in then, so nothing is seen to change.
      later(() => {
        if (card.hidden) return;
        cardParts.ink(card, SKIN_INK[set]);
        if (!(hooks.motion() > 0)) return;
        const f = hooks.timeScale();
        lightStamp(card, cells, f);
        if (!draw) return;
        const layer = cardParts.layer(card);
        if (!layer) return;
        paint(layer.fx, set);
        const plan = cardBurst(set, layer.x, layer.y, f);
        let alive = hooks.budget.take(plan.length);
        if (!alive) { layer.clear(); return; }
        // the set signs the win: its own voice as the burst leaves the title, then lower as it opens
        hooks.accent(accentFor(set), (CARD_BURST_AT_MS * f) / 1000);
        hooks.accent(accentFor(set), (CARD_BURST_AT_MS * f) / 1000 + 0.16, true);
        for (const p of plan.slice(0, alive)) {
          play(make('path', { d: p.d, class: 'skin-feel', fill: p.fill }, layer.fx),
            p.frames, { duration: p.ms, delay: CARD_BURST_AT_MS * f + p.delay, easing: p.easing }, () => {
              hooks.budget.free(1);
              if (--alive === 0) layer.clear();
            });
        }
      });
      return true;
    },
    /**
     * The card's final-board WINDOW arrives later than the card (it waits for the Seeds balance, then
     * shows the board or the planet): when it is the board and I won, my land lights up there, the
     * same wave. `board` is the window's freshly painted board.
     */
    stampWin(board: HTMLElement, cells: readonly CardCell[]): boolean {
      if (!on() || !(hooks.motion() > 0)) return false;
      later(() => lightStamp(board, cells, hooks.timeScale()));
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
