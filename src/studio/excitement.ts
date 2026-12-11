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
import type { Beat, Moment } from './moments.js';
import type { FormatId } from './script.js';

export type { Beat } from './moments.js';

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
 * Replay the moves a clip of this moment shows and measure each one: the key move (and the
 * explainer's second), or every move of every turn of a story. The engine decides every number.
 */
export const measureBeats = (m: Moment): Beat[] => {
  const beats: Beat[] = [];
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
  return beats;
};

/**
 * The moves a clip of this moment shows, in order (see `measureBeats`); read from the moment where
 * the library saved them. A near miss filmed as "So close" also counts the move the missing card
 * would have made, which is what that clip is about.
 */
export const beatsOf = (m: Moment, format?: FormatId): Beat[] => {
  let beats = made.get(m);
  if (!beats) {
    beats = m.beats ? m.beats.map((b) => ({ ...b })) : measureBeats(m);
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

// ---- how extreme ------------------------------------------------------------------------------
//
// OWNER, 2026-12-11: "they should be more exciting, more extreme". One number for how much a clip of
// a moment shows, from the same measured moves: every point the lead moves, every tile that
// changes, a game ended, a lead turned over. The library keeps the top of it for each kind of clip
// (src/studio/finder.ts) and a rolled pick leans to the top of it (src/studio/planner.ts).

export const EXTREME = Object.freeze({
  /** For each point the lead moves, either way. */
  lead: 2,
  /** For each tile that appears, vanishes or changes hands. */
  tiles: 1.5,
  /** For a move that ends the game. */
  ends: 10,
  /** For a move that turns the lead over. */
  turnsOver: 6,
  /** A comeback also counts each point the player was behind: "DOWN 11. LAST TURN." is the clip. */
  deficit: 4,
});

/** How extreme a clip of this moment is, as `format` films it. Only compared within one format. */
export const extremeOf = (m: Moment, format?: FormatId): number => {
  let total = 0;
  for (const b of beatsOf(m, format)) total += Math.abs(b.lead) * EXTREME.lead + b.tiles * EXTREME.tiles + (b.ends ? EXTREME.ends : 0) + (b.turnsOver ? EXTREME.turnsOver : 0);
  if (format === 'comeback') total += Math.max(0, m.metrics.scoreBefore[1] - m.metrics.scoreBefore[0]) * EXTREME.deficit;
  return total;
};
