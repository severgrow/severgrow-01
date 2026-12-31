// READABLE MOVES on the board: cues 1 and 3 (the reasons and the switch: ./switch.ts).
//
// One mounted handle, following the feature pattern (docs/ARCHITECTURE.md): main.ts calls it at two
// beats that already exist, a match opening and a step about to play. Every ring is one painted
// stroke in the board's own effects layer, moved by transform and opacity only, finite, and gone
// with a skipped turn (which empties that layer). Nothing plays under Reduce motion or Speed off,
// and nothing plays while a lesson or the tutorial is teaching: they have their own one highlight.
import type { Player } from '../../../src/engine/index.js';
import type { Step } from '../logic/anim.js';
import { blastBeat } from '../logic/blast-beat.js';
import { EASE, MOTION } from '../logic/motion.js';
import type { BoardView } from '../ui/board.js';
import { anim, removeAfter } from '../ui/effects.js';
import { drawDoom } from '../ui/doom-cue.js';
import { S, centerOf, el } from '../ui/geom.js';
import { ensureReadableCss } from './css.js';
import { doomedKeys } from './doomed.js';
import { readableMoves } from '../switches.js';

export type ReadableDeps = {
  board: BoardView;
  /** 0 with Reduce motion / Speed off: nothing here plays. */
  motion: () => number;
  timeScale: () => number;
  /** A lesson or the tutorial owns the board's highlights right now. */
  teaching: () => unknown;
  /** Display seats: `me` is always the local player. */
  me: Player;
  opponent: Player;
};

export type ReadableMoves = {
  /** A match has just opened: one ring on each home says who is who. */
  matchOpened(): void;
  /** `step` is about to play, with `upcoming` waiting behind it, at time scale `f`. */
  step(step: Step, upcoming: readonly Step[], f: number): void;
};

export const CUES = Object.freeze({
  /** A home's ring: two pulses, each this long (ms). */
  homePulse: 700,
  homePulses: 2,
  /** How far a home's ring opens, as a share of its own size. */
  homeReach: 1.54,
  /** The warning draws in over this long (ms), then holds until its tile goes. */
  warnIn: 180,
  /** A warning never outlives this (ms), whatever happens to the move it belongs to. */
  warnCap: 2600,
});

type Warning = { node: SVGElement; hold: Animation };

export const mountReadableMoves = (deps: ReadableDeps): ReadableMoves | null => {
  if (!readableMoves()) return null;
  ensureReadableCss();
  const warned = new Map<string, Warning>();
  const speed = (f: number) => Math.max(f, 0.3);

  /** `falling`: its tile is going right now, so the ring stays on it a beat and fades as it falls. */
  const release = (key: string, f: number, falling = false): void => {
    const w = warned.get(key);
    if (!w) return;
    warned.delete(key);
    if (!w.node.isConnected) return;
    const ms = (falling ? MOTION.move : MOTION.quick) * speed(f);
    const delay = falling ? MOTION.quick * speed(f) : 0;
    w.hold.pause();
    removeAfter(anim(w.node, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, delay, easing: falling ? 'ease-in' : EASE.out, fill: 'both' }), w.node, delay + ms + 60);
  };

  /**
   * `delay`: a cut caused by the opponent's new tile waits for that tile to start landing.
   * `life`: a Blast's tiles fall during its own step, so their ring has its own short life (through
   * the Blast's impact and into the fall); every other warning holds until its tiles' step comes.
   */
  const warn = (key: string, f: number, delay: number, life?: number): void => {
    const node = drawDoom(key, deps.board.fx);
    node.classList.add('rm-doom');
    const cap = life ?? CUES.warnCap * speed(f);
    const hold = anim(node, [
      { opacity: 0 },
      { opacity: 1, offset: Math.min(0.4, (CUES.warnIn * speed(f)) / cap) },
      { opacity: 1 },
    ], { duration: cap, delay, easing: 'linear', fill: 'both' });
    if (!hold) { node.remove(); return; }
    warned.set(key, { node, hold });
    // The cap: a warning whose move never arrives (a dropped connection, a skipped turn) still ends.
    hold.finished.then(() => { if (warned.get(key)?.node === node) release(key, f); }, () => node.remove());
  };

  const clear = (f: number): void => { for (const key of [...warned.keys()]) release(key, f); };

  return {
    matchOpened() {
      if (deps.teaching()) return;
      if (deps.motion() === 0) return;
      deps.board.fx.querySelectorAll('.rm-home').forEach((node) => node.remove());
      const ms = CUES.homePulse * Math.max(deps.timeScale(), 0.5);
      for (const [seat, whose] of [[deps.me, 'rm-me'], [deps.opponent, 'rm-them']] as const) {
const at = centerOf(deps.board.rootKey(seat));
        const node = el('circle', { cx: at.x, cy: at.y, r: S * 1.02, class: `rm-ring rm-home ${whose}`, 'aria-hidden': 'true' }, deps.board.fx);
        const a = anim(node, [
          { transform: 'scale(0.96)', opacity: 1 },
          { transform: 'scale(1.12)', opacity: 0.9, offset: 0.4 },
          { transform: `scale(${CUES.homeReach})`, opacity: 0 },
        ], { duration: ms, iterations: CUES.homePulses, easing: 'ease-out', fill: 'forwards' });
        removeAfter(a, node, ms * CUES.homePulses + 60);
      }
    },
    step(step, upcoming, f) {
      if (deps.teaching()) return;
      if (deps.motion() === 0) { clear(f); return; }
      const doomed = doomedKeys(step, upcoming, deps.opponent);
      // The tiles this very step removes: their warning (drawn a step earlier) lets go as they do.
      const going = step.k === 'sever' || step.k === 'remove' ? step.keys : step.k === 'megaBomb' ? step.destroyed : [];
      for (const [key, w] of [...warned]) if (!w.node.isConnected || !doomed.includes(key) || going.includes(key)) release(key, f, going.includes(key));
      // A cut is warned as the opponent's new tile comes down (half way into its landing), so the
      // cause reads first and the warning still has about half a second before the tiles fall.
      const delay = step.k === 'grow' ? MOTION.move * 0.5 * speed(f) : 0;
      const blast = step.k === 'megaBomb' && step.player === deps.opponent ? step.destroyed : [];
      const life = (blastBeat(1).fallAt(0) + MOTION.move) * speed(f); // while the Bombs hang over them, and into the fall
      for (const key of doomed) {
        if (warned.has(key) || (going.includes(key) && !blast.includes(key))) continue;
        warn(key, f, delay, blast.includes(key) ? life : undefined);
      }
    },
  };
};
