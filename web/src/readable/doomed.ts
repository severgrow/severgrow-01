// Which tiles the opponent's move is about to wipe out (cue 1). Pure: it reads the steps the page
// is about to play and never the rules, so it can only ever name tiles the game itself removes.
import type { Step } from '../logic/anim.js';

/**
 * `step` is the one about to play, `upcoming` the steps waiting behind it, `opponent` the display
 * seat across the table. A Bomb names its target and a Blast every tile it destroys. A cut is named
 * a step EARLY, during the move that causes it, because the cut itself is too quick to carry a
 * warning: the look-ahead runs over the removals that directly follow and stops at anything else.
 */
export const doomedKeys = (step: Step, upcoming: readonly Step[], opponent: number): string[] => {
  const out: string[] = [];
  const add = (keys: readonly string[]): void => { for (const key of keys) if (!out.includes(key)) out.push(key); };
  if (step.k === 'fruit' && step.player === opponent) add([step.target]);
  else if (step.k === 'megaBomb' && step.player === opponent) add(step.destroyed);
  else if (step.k === 'sever' && step.by === opponent) add(step.keys);
  else if (!(step.k === 'grow' && step.player === opponent)) return out;
  for (const next of upcoming) {
    if (next.k === 'sever' && next.by === opponent) add(next.keys);
    else if (next.k === 'remove') add(next.keys);
    else break;
  }
  return out;
};
