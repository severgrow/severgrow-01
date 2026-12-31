import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DESK, ONLINE } from '../../src/strings.js';

/** Owner, 2026-12-31: "everything has to be easy to understand by 10 year old". */
describe('words a ten-year-old knows', () => {
  it('says "1 connected tile", not "1 connected tiles"', () => {
    expect(ONLINE.worldConnectedTiles(1)).toBe('1 CONNECTED TILE');
    expect(ONLINE.worldConnectedTiles(2)).toBe('2 CONNECTED TILES');
  });

  it('calls a tile nobody owns empty, everywhere', () => {
    for (const line of [ONLINE.worldUnclaimed(100, 'x'), ONLINE.worldUnclaimedShort(100, 'x'), ONLINE.worldUnclaimedFar, DESK.freeTile]) {
      expect(line).toMatch(/^EMPTY · /);
    }
  });

  it('names the online keys by what they do, the same in the page as in the words file', () => {
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(page).toContain(`type="button">${ONLINE.create}</button>`);
    expect(page).toContain(`<h2 id="online-join-title">${ONLINE.joinTitle}</h2>`);
    for (const line of [ONLINE.create, ONLINE.joinTitle, ONLINE.joinConfirmUnknown, ONLINE.waitingBody, ONLINE.findOpponentHint, ONLINE.graceYouUsed, ONLINE.graceOpponentUsed]) {
      expect(line).not.toMatch(/\bduel\b|\bgrace\b|matched with/i);
    }
  });
});
