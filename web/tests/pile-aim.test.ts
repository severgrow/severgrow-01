import { describe, expect, it } from 'vitest';
import { AIM_MS, aimedAt } from '../src/logic/pile-aim.js';

// Measured at 1440x900: at rest, and where they stand 300 ms into my Draw step.
const stood = { deck: { left: 1233, right: 1305, top: 510, bottom: 630 }, discard: { left: 1313, right: 1385, top: 510, bottom: 630 } };

describe('a tap on the piles as they slide aside', () => {
  it('counts for the pile that stood there when the finger set off', () => {
    // the middle of the Draw pile: the Throw pile has just slid under the finger
    expect(aimedAt({ x: 1269, y: 570, under: 'discard', stood, since: 160 })).toBe('deck');
    // the Throw pile's far side: nothing is there any more
    expect(aimedAt({ x: 1378, y: 570, under: null, stood, since: 160 })).toBe('discard');
  });
  it('leaves every other tap alone', () => {
    expect(aimedAt({ x: 1269, y: 570, under: 'deck', stood, since: 160 })).toBeNull();        // already the right one
    expect(aimedAt({ x: 1269, y: 570, under: 'discard', stood, since: AIM_MS + 1 })).toBeNull(); // seen, and aimed at
    expect(aimedAt({ x: 1180, y: 570, under: 'deck', stood, since: 160 })).toBeNull();         // new ground
    expect(aimedAt({ x: 1269, y: 570, under: 'discard', stood: null, since: 160 })).toBeNull(); // never seen at rest
  });
});
