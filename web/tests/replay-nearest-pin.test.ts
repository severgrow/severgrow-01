// THE REPLAY'S PINS ARE 44px KEYS, AND THE NEAREST ONE ANSWERS.
//
// The pins above the Replay's bar (the two to four biggest moments and the turning point) were
// 24x29px keys: under the 44px a finger needs (docs/VISUAL-CONVENTIONS.md), though the code's own
// note promised 44. Making them 44px wide makes two neighbours overlap, and the one built later
// would then answer a press meant for the other. So a press goes to the pin whose ink is nearest
// to the finger, whichever key the browser handed it to.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nearestPin } from '../src/replay/nearest-pin.js';

describe('the pin nearest the finger', () => {
  it('is the one whose centre is closest', () => {
    expect(nearestPin(100, [40, 96, 110])).toBe(1);
    expect(nearestPin(106, [40, 96, 110])).toBe(2);
    expect(nearestPin(0, [40, 96, 110])).toBe(0);
  });
  it('is the earlier one when the finger is exactly between two', () => {
    expect(nearestPin(103, [96, 110])).toBe(0);
  });
  it('is none when there are no pins', () => {
    expect(nearestPin(10, [])).toBe(-1);
  });
  it('ignores a pin that has no place', () => {
    expect(nearestPin(10, [Number.NaN, 30])).toBe(1);
  });
});

describe('the pins as keys', () => {
  const css = readFileSync(new URL('../src/replay/replay.css', import.meta.url), 'utf8');
  const lane = css.match(/#replay \.rp-notch,\s*#replay \.rp-moment \{([^}]*)\}/)?.[1] ?? '';
  it('are 44px wide and 44px tall', () => {
    expect(lane).toMatch(/width: 44px;/);
    expect(lane).toMatch(/height: 44px;/);
  });
  it('still end 7px above the centre of the bar, so the line below stays the bar', () => {
    // The bar's own box is 44px tall: its centre line is 22px down. top + height = 15.
    expect(lane).toMatch(/top: -29px;/);
  });
  it('the player asks the nearest pin, for the moments and for the turning point', () => {
    const player = readFileSync(new URL('../src/replay/player.ts', import.meta.url), 'utf8');
    expect(player.match(/pinForPress\(event, /g)?.length).toBe(2);
  });
});
