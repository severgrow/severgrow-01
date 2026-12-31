// The Android check's own eye (apps/shell/scripts/stones.mjs): it must see a missing strip of the board's
// ground, and must not call the ground missing because the room's lamp made the stones warmer.
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script, run by the emulator job
import { bareRows } from '../apps/shell/scripts/stones.mjs';

const W = 300, H = 500, BOX = [40, 100, 260, 400] as const;
const screen = (stone: readonly number[], gap?: readonly [number, number]) => {
  const data = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const inside = x >= BOX[0] && x < BOX[2] && y >= BOX[1] && y < BOX[3] && !(gap && y >= gap[0] && y < gap[1]);
    const c = inside ? stone : [23, 22, 22];
    data.set([c[0]!, c[1]!, c[2]!, 255], (y * W + x) * 4);
  }
  return { w: W, h: H, at: 0, data };
};

describe('the stones on the phone\'s screen', () => {
  it('are all there, cold blue or under the warm lamp', () => {
    expect(bareRows(screen([26, 31, 38]), BOX).bare).toEqual([]);
    expect(bareRows(screen([32, 34, 33]), BOX).bare).toEqual([]);
  });
  it('a missing strip is seen, and an empty board is bare in every row', () => {
    const { bare } = bareRows(screen([32, 34, 33], [220, 270]), BOX);
    expect(bare.length).toBeGreaterThan(5);
    expect(bare.length).toBeLessThan(20);
    expect(bareRows(screen([23, 22, 22]), BOX).bare).toHaveLength(30);
  });
});
