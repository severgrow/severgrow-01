// The match camera (player/camera.ts): a map that all but fits is shown whole, never zoomed by a sliver with a key to undo it.
import { describe, expect, it } from 'vitest';
import { showsWhole } from '../src/player/camera';

describe('the whole map stays on screen', () => {
  it('when its tiles are big enough, or miss by a hair (a phone on its side: 1.010 against 1.017)', () => {
    expect(showsWhole(1.2, 1)).toBe(true);
    expect(showsWhole(1, 1)).toBe(true);
    expect(showsWhole(1.01, 1.017)).toBe(true);
  });
  it('but a map whose tiles would be truly too small is still framed on the play', () => {
    expect(showsWhole(0.94, 1)).toBe(false);
    expect(showsWhole(0.5, 1)).toBe(false);
  });
});
