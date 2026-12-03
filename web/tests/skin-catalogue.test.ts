// THE SKIN CATALOGUE — one table for the picker, the board, the planet and the server.
//
// OWNER CHANGED THE RULE (2026-12-03): the skins are eight picture sets — Garden, Volcano, Ocean,
// Toxic (ids forest/ash/water/toxic, unchanged on the wire), then Cap, Dune, Sakura and Void.
// Kingdom, Dungeon and the six CSS recipes are removed, and so is the owner-colour rim on the planet
// ("without using the colour frame we use now"). These tests replace the twelve-skin ones.
import { describe, expect, it } from 'vitest';
import {
  LEGACY_SKIN_IDS,
  PLACEHOLDER_SKIN_CSS,
  SERVER_SKIN_IDS,
  SKIN_COLOUR,
  SKIN_IDS,
  SKIN_NAMES,
  boardSkinFor,
  isNewSkinId,
  isSkinId,
  skinBaseColour,
  skinPreviewCss,
} from '../src/ui/skin-catalogue.js';
import { SKIN_BASE_COLOUR } from '../src/ui/skin-ids.js';
import { TERRITORY_IDS } from '../src/ui/forestAsh.js';
import { WORLD_SKIN_IDS } from '../../server/src/seeds/types.js';
import { PLANET_TILE_SETS } from '../src/sphere/ground.js';

describe('the eight skins, one table', () => {
  it('is the approved order: the first four sets, then Cap, Dune, Sakura and Void', () => {
    expect([...SKIN_IDS]).toEqual(['forest', 'ash', 'water', 'toxic', 'cap', 'dune', 'sakura', 'void']);
    expect([...SKIN_IDS]).toEqual([...TERRITORY_IDS]);
  });

  it('is the same list the server stores and the planet atlas holds, slot for slot', () => {
    expect([...WORLD_SKIN_IDS]).toEqual([...SKIN_IDS]);
    expect([...SERVER_SKIN_IDS]).toEqual([...SKIN_IDS]);
    expect([...PLANET_TILE_SETS]).toEqual([...SKIN_IDS]);
  });

  it('names every appearance with the owner\'s names, and nothing else', () => {
    expect(Object.keys(SKIN_NAMES).sort()).toEqual([...SKIN_IDS, SKIN_COLOUR].sort());
    expect(SKIN_NAMES).toEqual({
      colour: 'Colour',
      forest: 'Garden',
      ash: 'Volcano',
      water: 'Ocean',
      toxic: 'Toxic',
      cap: 'Cap',
      dune: 'Dune',
      sakura: 'Sakura',
      void: 'Void',
    });
  });

  it('knows nothing of the removed skins', () => {
    for (const gone of ['kingdom', 'dungeon', 'console', 'voxel', 'brushed', 'carrara', 'nero', 'hypnosis']) {
      expect(isSkinId(gone), gone).toBe(false);
      expect(boardSkinFor(gone as never, 'forest'), gone).toBe('forest');
    }
  });

  it('marks exactly Cap, Dune, Sakura and Void as new to the server', () => {
    expect([...LEGACY_SKIN_IDS]).toEqual(['forest', 'ash', 'water', 'toxic']);
    expect(SKIN_IDS.filter((id) => isNewSkinId(id))).toEqual(['cap', 'dune', 'sakura', 'void']);
    expect(isNewSkinId('colour')).toBe(false);
  });

  it('gives every skin its own base colour', () => {
    const bases = SKIN_IDS.map((id) => skinBaseColour(id));
    expect(new Set(bases).size).toBe(8);
    for (const id of SKIN_IDS) expect(skinBaseColour(id)).toBe(SKIN_BASE_COLOUR[id]);
    for (const base of bases) expect(base).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('gives each skin a non-empty, distinct fallback preview', () => {
    const previews = SKIN_IDS.map((id) => skinPreviewCss(id));
    expect(previews.every((css) => css.length > 20)).toBe(true);
    expect(new Set(previews).size).toBe(8);
    expect(skinPreviewCss(SKIN_COLOUR)).not.toBe(skinPreviewCss('forest'));
    for (const id of SKIN_IDS) expect(PLACEHOLDER_SKIN_CSS[id]).toBe(skinPreviewCss(id));
  });
});
