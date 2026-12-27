// The page asks Face Down's own opponent, and only for a Face Down match (ui/botClient.ts and bot.worker.ts share the rule).
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { chooseFace } from '../../src/bots/facedown.js';
import { newMatch, viewFor } from '../../src/engine/index.js';
import { openFaceDown, viewFace } from '../../src/facedown/index.js';
import { askBot } from '../src/ui/botClient.js';

describe('a fight whose stage never arrives (no connection)', () => {
  it('still says who beat whom, once the board shows it', async () => {
    const order: string[] = [];
    vi.resetModules();
    vi.doMock('../src/face-down/stage.js', () => { throw new Error('no connection'); });
    vi.doMock('../src/test-route.js', async (real) => ({ ...(await real<object>()), faceDownOnRoute: () => true }));
    vi.stubGlobal('location', { search: '' });
    vi.stubGlobal('document', { createElement: () => ({ addEventListener() {} }) });
    const { mountFaceDown } = await import('../src/face-down/index.js');
    const face = mountFaceDown({ led: (e: { message: string }) => order.push(e.message), session: () => null } as never)!;
    const step = { k: 'fight', player: 0, key: '0,0', card: { rank: 7 }, stood: 5, won: true } as never;
    await face.play(step, 1, 1, () => { order.push('board'); return true; });
    await face.play(step, 1, 1, () => false); // the match has moved on: nothing is said about it
    expect(order).toEqual(['board', '7>5']);
    vi.doUnmock('../src/face-down/stage.js'); vi.doUnmock('../src/test-route.js'); vi.unstubAllGlobals();
  });
});

describe('Face Down on the page', () => {
  it('its opponent answers where there is no worker', async () => {
    const v = viewFace(openFaceDown(11), 0), plain = viewFor(newMatch(11), 0);
    expect(await askBot(v, 9, 5)).toEqual(chooseFace(v, 5));
    expect((await askBot(plain, 1, 5)).t).toBeTruthy();
  });
  it('the part every visit loads never pulls in the fights or the opponent', () => {
    const read = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    expect(read('face-down/index.ts')).not.toMatch(/^import (?!type).*(stage|bots\/)/m);
    expect(read('ui/botClient.ts')).not.toMatch(/^import (?!type).*bots\/facedown/m);
  });
});
