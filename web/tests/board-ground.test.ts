// THE TEN BOARDS (owner, 2026-12-31): nobody chooses one. Every ten levels have their own; practice and online get one by
// chance, and the match itself is the chance.
import { describe, expect, it, vi } from 'vitest';
import { BACKGROUND_NAMES } from '../src/ui/forestAshData.js';
import { FIRST_GROUND, groundForLevel, groundForMatch } from '../src/ui/board-ground.js';
import { faBackground, faGroundUrlOf } from '../src/ui/forestAsh.js';
import { boardGroundFor, setCampaignSkins, setOnlineBoard, setPracticeOpponent } from '../src/ui/skinChoice.js';
import { preloadSets } from '../src/ui/skin-feel.js';

const DUEL = '026f449d-7e48-4e61-adcb-be5decaf90c7';

describe('which board a match is played on', () => {
  it('there are ten, each with a picture of its own', () => {
    expect(BACKGROUND_NAMES).toHaveLength(10);
    expect(new Set(BACKGROUND_NAMES.map(faGroundUrlOf)).size).toBe(10);
  });
  it('every ten levels have their own, in order, the owner\'s slate first', () => {
    for (let level = 1; level <= 100; level++) expect(groundForLevel(level), `level ${level}`).toBe(BACKGROUND_NAMES[Math.floor((level - 1) / 10)]);
    expect(groundForLevel(1)).toBe('slate');
    expect(new Set(Array.from({ length: 100 }, (_, i) => groundForLevel(i + 1))).size).toBe(10);
  });
  it('any other match gets one by chance: all ten about equally often, the same one every time for the same match', () => {
    const seen = new Map<string, number>();
    for (let seed = 1; seed <= 5000; seed++) seen.set(groundForMatch(seed), (seen.get(groundForMatch(seed)) ?? 0) + 1);
    expect(seen.size).toBe(10);
    for (const [name, n] of seen) expect(n, name).toBeGreaterThan(400);
    expect(groundForMatch(DUEL)).toBe(groundForMatch(DUEL));
  });
  it('two games in a row are rarely the same board', () => {
    let same = 0;
    for (let seed = 1; seed < 2000; seed++) if (groundForMatch(seed) === groundForMatch(seed + 1)) same++;
    expect(same / 2000).toBeLessThan(0.14);
  });
  it('the table follows the match: a level, a practice game, a duel, and back to the first', () => {
    setPracticeOpponent(null); setCampaignSkins(null);
    expect(faBackground()).toBe(FIRST_GROUND);
    setCampaignSkins(25);
    expect(faBackground()).toBe(BACKGROUND_NAMES[2]);
    setCampaignSkins(null); setPracticeOpponent(77);
    expect(faBackground()).toBe(groundForMatch(77));
    setPracticeOpponent(null); setOnlineBoard(DUEL);
    expect(faBackground()).toBe(groundForMatch(DUEL));
    setPracticeOpponent(null); // a lesson, a watched game: the duel's board goes with the duel
    expect(faBackground()).toBe(FIRST_GROUND);
    expect(boardGroundFor(77, 25), 'a level is its chapter\'s board, whatever its seed').toBe(BACKGROUND_NAMES[2]);
  });
  it('the board is decoded before the deal for everyone, guests too', async () => {
    const decode = vi.fn(() => Promise.resolve());
    await preloadSets(['forest', 'ash'], { on: () => false, also: ['board.webp'], decode });
    expect(decode.mock.calls).toEqual([['board.webp']]);
  });
});
