// "AN 8", NOT "A 8" (0.9 polish pass, 2026-12-04).
//
// Card ranks and suits are said out loud in the game's sentences: "They threw a 5", "The opponent
// grew a Moss 3". Eight and the suits Ash and Ember start with a vowel sound, so those read "an 8",
// "an Ash 4", "an Ember 7". One helper picks the article; every sentence that puts a card or a tile
// strength after "a" goes through it.
import { describe, expect, it } from 'vitest';
import { aOrAn, INTEL, SPROUT } from '../src/strings.js';

describe('a or an before a spoken card', () => {
  it('picks "an" for a vowel sound', () => {
    expect(aOrAn('8')).toBe('an 8');
    expect(aOrAn('Ash 4')).toBe('an Ash 4');
    expect(aOrAn('Ember 7')).toBe('an Ember 7');
    expect(aOrAn('11')).toBe('an 11');
    expect(aOrAn('18')).toBe('an 18');
    expect(aOrAn('81')).toBe('an 81'); // eighty-one
    expect(aOrAn(8)).toBe('an 8');
  });

  it('keeps "a" otherwise', () => {
    for (const word of ['1', '2', '5', '9', '10', '110', 'Moss 8', 'Dew 1', 'Bomb', 'Grow', 'Bloom']) {
      expect(aOrAn(word)).toBe(`a ${word}`);
    }
    expect(aOrAn(1)).toBe('a 1');
  });

  it('the match log says "an 8"', () => {
    expect(INTEL.move(false, 'THREW', '8')).toBe('They threw an 8.');
    expect(INTEL.move(true, 'TOOK', '8')).toBe('You took an 8 from the Throw pile.');
    expect(INTEL.move(true, 'DREW', '8')).toBe('You drew an 8 from the Draw pile.');
    expect(INTEL.move(false, 'GREW', '8')).toBe('They grew an 8.');
    expect(INTEL.move(false, 'THREW', '5')).toBe('They threw a 5.');
    expect(INTEL.move(false, 'CUT', '1')).toBe('They cut off 1 tile.');
    expect(INTEL.move(true, 'CUT', '4')).toBe('You cut off 4 tiles.');
    expect(INTEL.move(true, 'BLAST', '1')).toBe('You blasted 1 tile.');
    expect(INTEL.move(false, 'THREW', 'BOMB')).toBe('They threw a Bomb.');
    expect(INTEL.move(false, 'DREW', null)).toBe('They drew a card from the Draw pile.');
  });

  it('a Throw-pile card the log could not name reads "a card", not "a PILE"', () => {
    expect(INTEL.move(false, 'TOOK', 'PILE')).toBe('They took a card from the Throw pile.');
  });

  it('the opponent\'s Grow names the suit with the right article', () => {
    expect(SPROUT.oppDid('Ash 4', 'B3')).toMatch(/ grew an Ash 4 at B3$/);
    expect(SPROUT.oppDid('Ember 8', 'C1')).toMatch(/ grew an Ember 8 at C1$/);
    expect(SPROUT.oppDid('Moss 8', 'C1')).toMatch(/ grew a Moss 8 at C1$/);
  });
});

describe('in-game sentences with a tile strength', () => {
  it('the opponent strengthening to an 8 reads "to an 8"', async () => {
    const { captionFor } = await import('../web/src/logic/anim.js');
    expect(captionFor({ k: 'strengthen', player: 1, key: '0,0', from: 7, to: 8 }, 0)).toMatch(/ strengthened a 7 to an 8$/);
    expect(captionFor({ k: 'strengthen', player: 1, key: '0,0', from: 8, to: 9 }, 0)).toMatch(/ strengthened an 8 to a 9$/);
  });
});
