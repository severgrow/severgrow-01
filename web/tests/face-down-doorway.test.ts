// The page asks Face Down's own opponent, and only for a Face Down match (ui/botClient.ts and bot.worker.ts share the rule).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chooseFace } from '../../src/bots/facedown.js';
import { newMatch, viewFor } from '../../src/engine/index.js';
import { openFaceDown, viewFace } from '../../src/facedown/index.js';
import { askBot } from '../src/ui/botClient.js';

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
