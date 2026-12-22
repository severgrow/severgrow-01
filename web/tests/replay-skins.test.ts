// A SHARED PICTURE WEARS THE SKINS OF THE MATCH (2026-12-22). The replay's painter decoded only the two
// first sets, so a picture or a video of a match in any other skin showed flat coloured tiles.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../../src/engine/index.js';
import { faSetUrls, faSides, setFaSides } from '../src/ui/forestAsh.js';
import type { TerritoryId } from '../src/ui/forestAsh.js';

const asked: string[] = [];
class FakeImage {
  naturalWidth = 8; naturalHeight = 8; decoding = ''; onload: (() => void) | null = null; onerror: (() => void) | null = null;
  #src = '';
  get src() { return this.#src; }
  set src(v: string) { this.#src = v; asked.push(v); queueMicrotask(() => this.onload?.()); }
}
vi.stubGlobal('Image', FakeImage);
const { layoutBoard, loadBoardArtUrls, paintBoard, warmBoardArt, decodedPicture, screenCoordsOf } = await import('../src/replay/board-canvas.js');

const before = faSides();
afterEach(() => { setFaSides(...before); asked.length = 0; });

describe('the replay painter', () => {
  const PAIRS: [TerritoryId, TerritoryId][] = [['sakura', 'water'], ['cap', 'dune'], ['void', 'toxic'], ['forest', 'ash']];
  for (const pair of PAIRS) it(`has every picture of ${pair.join(' and ')} before it paints`, async () => {
    setFaSides(...pair);
    await warmBoardArt(await loadBoardArtUrls());
    for (const set of pair) for (const url of faSetUrls(set)) expect(decodedPicture(url), url).not.toBeNull();
  });

  it('draws the match\'s own land on its tiles', async () => {
    setFaSides('sakura', 'water');
    await warmBoardArt(await loadBoardArtUrls());
    const drawn: string[] = [];
    const g = new Proxy({} as Record<string, unknown>, {
      get: (t, k) => (k === 'drawImage' ? (img: { src: string }) => drawn.push(img.src) : k in t ? t[k as string] : () => ({ setTransform() {}, addColorStop() {} })),
      set: (t, k, v) => { t[k as string] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    vi.stubGlobal('DOMMatrix', class { scale() { return this; } });
    const s = newGame(5);
    const board = { ...s.board, '0,0': { owner: 0 as const, strength: 3 }, '1,-1': { owner: 1 as const, strength: 2 } } as typeof s.board;
    paintBoard(g, layoutBoard({ board, coords: screenCoordsOf({ me: 0, config: s.config }), terrain: s.terrain, me: 0 }, { w: 300, h: 300, cx: 150, cy: 150 }), { me: 0, line: '#000', font: 'serif' });
    expect(drawn.some((u) => faSetUrls('sakura').includes(u))).toBe(true);
    expect(drawn.some((u) => faSetUrls('water').includes(u))).toBe(true);
  });
});
