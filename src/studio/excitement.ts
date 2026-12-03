// CONTENT STUDIO — WHICH MOMENTS ARE EXCITING ENOUGH TO FILM (pure: no I/O, no clocks).
//
// Owner, 2026-12-03: "some of the clips are unflattering action wise, add a filter that will narrow
// clips down to most exciting ones, so there's no wack weak moves on it -- unless they're followed by
// a game changing move in either way".
//
// Nothing here changes a clip: a clip still replays the real game move for move. This only chooses
// WHICH real games are filmed. Every move a clip would show is measured by the engine (how far it
// moves the lead, how many tiles it changes, whether it ends the game), and a moment is "exciting"
// when none of its moves is weak, unless the very next move is a game-changing one, whoever plays it.
import { apply, score } from '../engine/index.js';
import { boardChange, rebuildMoment } from './moments.js';
import type { Moment } from './moments.js';
import type { FormatId } from './script.js';

/** One move a clip shows, as the engine measures it. */
export type Beat = {
  who: 0 | 1;
  /** How far it moves the lead (the player's points minus the opponent's): up is good for the player. */
  lead: number;
  /** Tiles that appear, vanish or change hands. */
  tiles: number;
  /** The game is over after it. */
  ends: boolean;
  /** The lead changes sides with it (or a tie is broken). */
  turnsOver: boolean;
};

export const EXCITING = Object.freeze({
  /** A WEAK move moves the lead by less than this many points AND changes fewer than `weakTiles` tiles. */
  weakLead: 4,
  weakTiles: 3,
  /** A GAME-CHANGING move moves the lead by at least this, */
  bigLead: 8,
  /** or turns the lead over with at least this, or ends the game. For either side. */
  turnLead: 4,
});

export const weakMove = (b: Beat): boolean => !b.ends && Math.abs(b.lead) < EXCITING.weakLead && b.tiles < EXCITING.weakTiles;

export const gameChanging = (b: Beat): boolean => b.ends || Math.abs(b.lead) >= EXCITING.bigLead || (b.turnsOver && Math.abs(b.lead) >= EXCITING.turnLead);

const made = new WeakMap<Moment, Beat[]>();

/**
 * The moves a clip of this moment shows, in order: the key move (and the explainer's second), or
 * every move of every turn of a story. A near miss filmed as "So close" also counts the move the
 * missing card would have made, which is what that clip is about.
 */
export const beatsOf = (m: Moment, format?: FormatId): Beat[] => {
  let beats = made.get(m);
  if (!beats) {
    beats = [];
    const lead = (s: Parameters<typeof score>[0]): number => score(s, 0) - score(s, 1);
    let s = rebuildMoment(m);
    for (const a of m.story ? m.story.line : [m.key, ...(m.then ? [m.then] : [])]) {
      const next = apply(s, a);
      const change = boardChange(s, next);
      const tiles = change.added.length + change.removed.length + change.changed.length;
      if (tiles > 0) {
        const before = lead(s);
        const after = lead(next);
        beats.push({ who: s.actor, lead: after - before, tiles, ends: next.phase === 'GAME_OVER', turnsOver: after !== 0 && Math.sign(after) !== Math.sign(before) });
      }
      s = next;
    }
    made.set(m, beats);
  }
  if (format === 'close' && m.missing) return [...beats, { who: 0, lead: m.missing.swing, tiles: m.missing.changed, ends: false, turnsOver: false }];
  return beats;
};

/** No weak move, unless the very next move is a game-changing one (so the last move is never weak). */
export const exciting = (m: Moment, format?: FormatId): boolean => {
  const beats = beatsOf(m, format);
  return beats.length > 0 && beats.every((b, i) => !weakMove(b) || (i + 1 < beats.length && gameChanging(beats[i + 1]!)));
};
