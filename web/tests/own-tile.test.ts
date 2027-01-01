// Owner, 2027-01-01: the finished board flies to the Planet "only when player has tiles on the planet and the animation shows his
// actual tiles". `ownTile` is that question; `homeTile` beside it always has an answer, which is how a made-up place got in.
import { describe, expect, it } from 'vitest';
import { homeTile, ownTile } from '../src/online/world/home-tile.js';

const claim = (q: number, r: number, ownerId: string) => ({ cellId: `${q},${r}`, ownerId });

describe('the tile a finished board may fly to', () => {
  const land = [claim(3, 1, 'me'), claim(4, 1, 'me'), claim(9, 2, 'moss')];

  it('is one of my own', () => {
    expect(['3,1', '4,1']).toContain(ownTile(land, 'me'));
    expect(ownTile(land, 'me')).toBe(homeTile(land, 'me'));
  });

  it('is nowhere while I have none, or am nobody', () => {
    expect(ownTile(land, 'fern')).toBeNull();
    expect(ownTile([], 'me')).toBeNull();
    expect(ownTile(land, null)).toBeNull();
  });
});
