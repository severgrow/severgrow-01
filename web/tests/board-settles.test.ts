// THE BOARD GOES STRAIGHT INTO THE CARD (final-board/settle.ts; owner, 2027-01-01).
import { describe, expect, it } from 'vitest';
import { SETTLE, settleFrom } from '../src/final-board/settle.js';

describe('the board settles into the card', () => {
  it('begins exactly over the board on the table, whatever the sizes', () => {
    const from = { x: 12, y: 96, w: 366, h: 340 }, to = { x: 60, y: 420, w: 270, h: 251 }, at = { x: 40, y: 400 };
    const t = settleFrom(from, to, at);
    const place = (x: number, y: number) => [at.x + t.x + t.q * (x - at.x), at.y + t.y + t.q * (y - at.y)];
    expect(place(to.x, 0)[0]).toBeCloseTo(from.x, 6);
    expect(place(to.x + to.w, 0)[0]).toBeCloseTo(from.x + from.w, 6);
    expect(place(0, to.y + to.h / 2)[1]).toBeCloseTo(from.y + from.h / 2, 6);
  });
  it('is one short move', () => { expect(SETTLE.ms).toBeLessThanOrEqual(600); });
});
