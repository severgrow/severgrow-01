// The Content Studio's melody is tuned from its own two numbers (src/studio/melody.ts is pure and
// cannot read the game's sound engine). This pins them to the game's key and tuning and to the bed,
// so a change to either is a failing test here, not a melody quietly out of tune with the game.
import { describe, expect, it } from 'vitest';
import { SOUND_KEY, SOUND_TUNE, scaleSemis } from '../src/ui/recorded.js';
import { BED } from '../../src/studio/ambience.js';
import { LEAD, leadHz, leadSemis } from '../../src/studio/melody.js';

describe('the studio melody is in the game\'s key', () => {
  it('uses the game\'s scale, step for step', () => {
    expect([...LEAD.key]).toEqual([...SOUND_KEY.steps]);
    for (let n = -5; n <= 15; n++) expect(leadSemis(n)).toBe(scaleSemis(n));
  });

  it('is tuned to the bed: the glass note (A4 at the foundry\'s pitch) at the game\'s tuning, an octave down', () => {
    expect(LEAD.rootHz).toBeCloseTo(440 * 2 ** ((SOUND_TUNE + BED.semis) / 12), 9);
    // every step the bed can play, the lead plays exactly an octave (or two) above
    for (let step = 0; step <= 5; step++) expect(leadHz(step + 5) / (LEAD.rootHz * 2 ** (scaleSemis(step) / 12))).toBeCloseTo(2, 9);
  });
});
