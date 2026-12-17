// A MATCH BOARD WEARS ONE CHOICE AT A TIME (found by the readability check, AAA item 11, 2026-12-17).
// The homes are drawn when the board is set up and the ground tiles as they are placed. When the
// sides changed in between (an account's owned sets arriving, another tab's choice, the Planet
// closing), the board mixed two choices: a Dune home on Garden ground, a Volcano home on Ocean tiles.
// The board now takes its two sides once, at setup, and draws every home, tile and base colour from
// them until its next setup, so a board is always one consistent pair.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coordKey } from '../../src/engine/index.js';
import { faBaseColour, faSides, faTileSprite, faVariants, setFaSides, TERRITORY_BASE_COLOUR } from '../src/ui/forestAsh.js';

const art = readFileSync(new URL('../src/ui/defaultArtBoard.ts', import.meta.url), 'utf8');
const online = readFileSync(new URL('../src/app/online-boot.ts', import.meta.url), 'utf8');

describe('a board draws from the sides it was set up with', () => {
  it('a tile picture and its base colour can be asked for a given pair, whatever the current one is', () => {
    const keys = ['0,0', '1,0', '0,1'];
    const v = faVariants(keys);
    setFaSides('forest', 'ash');
    const pair = ['sakura', 'water'] as const;
    expect(faTileSprite(v, keys[1]!, 0, false, pair).name).toMatch(/^sakura-0\d$/);
    expect(faTileSprite(v, keys[1]!, 1, false, pair).name).toMatch(/^water-0\d$/);
    expect(faTileSprite(v, keys[0]!, 0, true, pair).name).toBe('home-sakura');
    expect(faBaseColour(1, pair)).toBe(TERRITORY_BASE_COLOUR.water);
    // Without a pair: the current sides, as before.
    expect(faTileSprite(v, coordKey({ q: 0, r: 0 }), 0, false).name).toMatch(/^forest-0\d$/);
    expect(faBaseColour(0)).toBe(TERRITORY_BASE_COLOUR.forest);
    expect(faSides()).toEqual(['forest', 'ash']);
  });

  it('the board takes its pair once, at setup, and every picture it draws reads that pair', () => {
    const order = art.slice(art.indexOf('protected override orderKeys('), art.indexOf('/** One upright sprite'));
    expect(order).toContain('this.sides = faSides();');
    // Every tile, home and base colour the board draws names the board's own pair.
    const sprites = art.match(/faTileSprite\([^;]*\)/g) ?? [];
    expect(sprites.length).toBeGreaterThanOrEqual(4);
    for (const call of sprites) expect(call, call).toContain('this.sides');
    const bases = art.match(/faBaseColour\([^)]*\)/g) ?? [];
    expect(bases.length).toBeGreaterThanOrEqual(2);
    for (const call of bases) expect(call, call).toContain('this.sides');
    // Its pictures to fetch and warm are the same pair's.
    expect(art).not.toMatch(/faSetUrls\(faSides\(\)/);
    expect(art).not.toMatch(/requestSet\(faSides\(\)/);
  });

  // Found the same day: an online duel set its board up with whatever sides the last match left, so
  // after a practice game the online opponent wore that game's random set. Practice is the only match
  // whose opponent wears a random set (ui/practice-skin.ts); every other match keeps the rival rule.
  it('an online duel clears the practice and campaign pairs before its board is set up', () => {
    const at = online.indexOf('board.setup(app.session.state.config');
    const before = online.slice(online.lastIndexOf('setOnlineSession(os);', at), at);
    expect(before).toContain('setPracticeOpponent(null);');
    expect(before).toContain('setCampaignSkins(null);');
  });
});
