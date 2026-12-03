// LOCKED SETS (owner, 2026-12-03): "skins are used in campaign and practice, but to use them in
// online games and on the planet people will have to pay"; "beating a chapter unlocks the set";
// Garden and Volcano are free; the picker's locks are "very straight forward". Guard:
//   - your own side in a match may wear Garden, Volcano and the sets the campaign gave you; a stored
//     pick of a set not won yet paints Garden; the opponent is never limited;
//   - in the picker the match row shows a lock on each set not won yet, and marks what the board
//     wears; winning a chapter opens its set the next time the pane opens;
//   - the Planet row shows locks only once the server says ownership is enforced (payments); until
//     then (or on a server without the route) every set stays open, exactly as today;
//   - a lock is a picture: a dimmed thumb and one padlock, no words.
// OWNER CHANGED THE RULE FOR NOW (2026-12-03): "on /test make it so player owns all of the tiles, and
// can change in planet menu view --- when we promote we'll remove from them and do unlocking/buying
// skins thing". So today every set is open on /test (`skinsAllOwned()`), pinned in the first block.
// The locks above are kept, switched off, for the promote: the blocks after it run with the switch
// off (`setSkinsAllOwned(false)`), so the machinery stays proven.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fake-dom.js';
import type { FakeEl } from './helpers/fake-dom.js';

vi.stubGlobal('location', { pathname: '/test/', hostname: 'futasaku.com', search: '', href: 'https://futasaku.com/test/' });
const data = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => { data.set(k, v); },
  removeItem: (k: string) => { data.delete(k); },
});
const { pane } = installFakeDom();
const signIn = () => data.set('severgrow.duel.identity.v1', JSON.stringify({
  token: 'tok', playerId: '11111111-1111-4111-8111-111111111111', displayName: 'Cedar', kind: 'account',
}));

const load = async (allOwned = false) => {
  vi.resetModules();
  const switchModule = await import('../src/online/skin-switch.js');
  const model = await import('../src/ui/skinChoice.js');
  const art = await import('../src/ui/forestAsh.js');
  if (!allOwned) model.setSkinsAllOwned(false);
  return { switchModule, model, art };
};
beforeEach(() => { data.clear(); signIn(); });

const locks = (box: FakeEl, group: 'planet' | 'game') => Object.fromEntries(
  box.querySelector(`[data-group="${group}"]`)!.querySelectorAll('.world-skin-tile')
    .map((t) => [t.dataset.value!, t.dataset.lock ?? null]));

describe('today on /test every player owns every set (owner, 2026-12-03)', () => {
  it('a brand-new account wears any set in a match and on the planet; no tile is locked', async () => {
    const { switchModule, model, art } = await load(true);
    expect(model.skinsAllOwned()).toBe(true);
    for (const id of art.TERRITORY_IDS) {
      expect(model.gameSkinOpen(id), id).toBe(true);
      expect(model.planetSkinOpen(id), id).toBe(true);
    }
    model.setSkinOwnership({ owned: [], enforced: true });
    expect(model.planetSkinOpen('void')).toBe(true);
    model.chooseSkin({ mine: 'void' });
    expect(art.faSides()[0]).toBe('void');
    const box = pane();
    switchModule.mountSkinSwitch(box as never);
    expect(Object.values(locks(box, 'game')).every((v) => v === null)).toBe(true);
    expect(Object.values(locks(box, 'planet')).every((v) => v === null)).toBe(true);
  });
  it('the unlock moment stays quiet while everything is owned (nothing new to give)', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toContain('if (won && !skinsAllOwned()) skinUnlock?.offer(won);');
  });
});

describe('your own side wears what the campaign gave you', () => {
  it('a new player: Garden and Volcano; a stored pick of a set not won yet paints Garden', async () => {
    const { model, art } = await load();
    expect(model.unlockedGameSkins()).toEqual(['forest', 'ash']);
    model.chooseSkin({ mine: 'sakura' });
    expect(art.faSides()[0]).toBe('forest');
    model.chooseSkin({ mine: 'ash' });
    expect(art.faSides()).toEqual(['ash', 'forest']);
  });
  it('winning chapter 4 opens Sakura, live', async () => {
    const { model, art } = await load();
    const clears: string[] = [];
    model.provideCampaignClears(() => clears);
    model.chooseSkin({ mine: 'sakura' });
    expect(art.faSides()[0]).toBe('forest');
    clears.push('c4-40');
    model.chooseSkin({ mine: 'sakura' });
    expect(art.faSides()).toEqual(['sakura', 'cap']);
  });
  it('the opponent is never limited: a campaign level wears its pair, practice its random set', async () => {
    const { model, art } = await load();
    model.setCampaignSkins(85);
    expect(art.faSides()).toEqual(['dune', 'void']);
    model.setCampaignSkins(null);
    model.setPracticeOpponent(5);
    expect(art.faSides()[0]).toBe('forest');
    expect(art.faSides()[1]).not.toBe('void');
  });
});

describe('the picker shows the locks', () => {
  it('the match row locks every set not won yet and marks what the board wears', async () => {
    const { switchModule, model } = await load();
    const clears: string[] = ['c3-30'];
    model.provideCampaignClears(() => clears);
    model.chooseSkin({ mine: 'void' });
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    expect(locks(box, 'game')).toEqual({
      forest: null, ash: null, water: 'campaign', toxic: 'campaign', cap: 'campaign', dune: null, sakura: 'campaign', void: 'campaign',
    });
    const on = box.querySelector('[data-group="game"]')!.querySelectorAll('.world-skin-tile.skin-on').map((t) => t.dataset.value);
    expect(on, 'the board wears Garden, so Garden is marked').toEqual(['forest']);
    const locked = box.querySelector('[data-group="game"]')!.querySelector('[data-lock]')!;
    expect(locked.getAttribute('aria-disabled')).toBe('true');
    expect(locked.querySelector('.world-skin-lock'), 'one padlock picture').not.toBeNull();
    // A chapter won since: the next open opens its set.
    clears.push('c6-60');
    switchModule.refreshSkinPickerVisibility();
    expect(locks(box, 'game').water).toBeNull();
  });
  it('the Planet row stays open until the server enforces ownership, then locks what is not owned', async () => {
    const { switchModule, model } = await load();
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    expect(Object.values(locks(box, 'planet')).every((v) => v === null), 'no ownership answer: all open').toBe(true);
    model.setSkinOwnership({ owned: ['forest', 'ash', 'cap'], enforced: false });
    expect(Object.values(locks(box, 'planet')).every((v) => v === null), 'switched off: all open').toBe(true);
    model.setSkinOwnership({ owned: ['forest', 'ash', 'cap'], enforced: true });
    expect(locks(box, 'planet')).toEqual({
      forest: null, ash: null, water: 'paid', toxic: 'paid', cap: null, dune: 'paid', sakura: 'paid', void: 'paid',
    });
  });
  it('enforced ownership keeps an unowned stored set off your own planet land', async () => {
    const { model } = await load();
    model.chooseSkin({ mine: 'water' });
    expect(model.planetOwnSkin()).toBe('water');
    model.setSkinOwnership({ owned: ['forest', 'ash'], enforced: true });
    expect(model.planetOwnSkin()).toBeUndefined();
  });
  it('the picker reads ownership on connect; a server without the route leaves everything open', async () => {
    const { switchModule, model } = await load();
    const client = { worldSkin: vi.fn(async () => null), ownedWorldSkins: vi.fn(async () => null) };
    await switchModule.connectSkinSwitch(client as unknown as Parameters<typeof switchModule.connectSkinSwitch>[0], 'tok');
    expect(client.ownedWorldSkins).toHaveBeenCalledWith('tok');
    expect(model.planetSkinOpen('void')).toBe(true);
    client.ownedWorldSkins.mockResolvedValueOnce({ owned: ['forest', 'ash'], enforced: true } as never);
    await switchModule.connectSkinSwitch(client as unknown as Parameters<typeof switchModule.connectSkinSwitch>[0], 'tok');
    expect(model.planetSkinOpen('void')).toBe(false);
    switchModule.disconnectSkinSwitch();
    expect(model.planetSkinOpen('void'), 'signed out: nothing is known, nothing is locked').toBe(true);
  });
});

describe('the profile says "Skin: Sakura"', () => {
  it('names the set you wear: the Planet set, else the board\'s', async () => {
    const { model } = await load();
    model.provideCampaignClears(() => ['c4-40']);
    model.chooseSkin({ mine: 'sakura' });
    expect(model.ownSkinName()).toBe('Sakura');
    model.setSkinOwnership({ owned: ['forest', 'ash'], enforced: true });
    expect(model.ownSkinName(), 'an unowned Planet set falls back to the board\'s').toBe('Sakura');
    model.provideCampaignClears(() => []);
    expect(model.ownSkinName()).toBe('Garden');
  });
  it('mount.ts fills it only where skins are on; a visitor\'s sheet has no line', async () => {
    const { readFileSync } = await import('node:fs');
    const mount = readFileSync(new URL('../src/accounts/mount.ts', import.meta.url), 'utf8');
    expect(mount).toContain('skin: skinPickerVisible() ? ownSkinName() : null,');
    const profile = readFileSync(new URL('../src/accounts/profile.ts', import.meta.url), 'utf8');
    expect(profile).toContain('paintSkinLine(null); // a visitor\'s sheet has no skin line');
  });
});
