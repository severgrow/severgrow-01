// THE STUDIO FOR STRANGERS (owner, 2026-12-09, ideas 4, 7 and 8): a profile-grid preview of the next
// nine covers, and a showcase reel that opens on How to Play. Pure choices, held here.
import { describe, expect, it } from 'vitest';
import { FORMATS } from '../../src/studio/script.js';
import { GRID_CELLS, PLAY_URL, SHOWCASE_FORMATS, profileOrder, reelOrder } from '../../src/studio/showcase.js';

describe('profile-grid preview', () => {
  it('shows the next nine clips as a profile does: the last one posted first, top-left', () => {
    expect(GRID_CELLS).toBe(9);
    expect(profileOrder(['a', 'b', 'c'])).toEqual(['c', 'b', 'a']);
    const twelve = Array.from({ length: 12 }, (_, i) => i);
    expect(profileOrder(twelve)).toEqual([8, 7, 6, 5, 4, 3, 2, 1, 0]);
    expect(profileOrder([])).toEqual([]);
  });
});

describe('showcase reel', () => {
  it('opens on How to Play, then shows what the game looks like at its best, all real formats', () => {
    expect(SHOWCASE_FORMATS[0]).toBe('howto');
    expect(SHOWCASE_FORMATS.length).toBeGreaterThanOrEqual(3);
    for (const f of SHOWCASE_FORMATS) expect(FORMATS).toContain(f);
    expect(new Set(SHOWCASE_FORMATS).size).toBe(SHOWCASE_FORMATS.length);
  });

  it('plays the clips on the page after How to Play, never How to Play twice', () => {
    expect(reelOrder(['flip', 'howto', 'spot'])).toEqual([1, 0, 2]);
    expect(reelOrder(['flip', 'spot'])).toEqual([-1, 0, 1]);
    expect(reelOrder([])).toEqual([-1]);
  });

  it('sends a stranger to the game, tagged so the admin page counts where they came from', () => {
    expect(PLAY_URL).toBe('https://futasaku.com/?from=studio');
  });
});
