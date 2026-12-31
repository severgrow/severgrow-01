// WHO MAY WEAR WHAT (owner, 2026-12-03). The first rules: "skins are used in campaign and practice,
// but to use them in online games and on the planet people will have to pay"; Garden and Volcano are
// free; the picker's locks are "very straight forward".
// OWNER CHANGED THE RULE (2026-12-03): "give 2 or 3 for progression and the rest to be sold", then
// "Ok do it" to this plan (ui/skin-ids.ts):
//   - Garden and Volcano are everyone's; Dune, Ocean and Void are earned at campaign level 30, 60 and
//     100; Sakura, Toxic and Cap are sold (until the shop opens: a padlock and "Coming soon");
//   - the same rule on your board and on your planet land; the opponent is never limited;
//   - the server's ownership answer opens what the account owns, whether or not it enforces yet.
// This replaces "every player owns every set on /test for now" (the old first block here) and
// "beating a chapter opens its set" for Sakura, Toxic and Cap (the old "chapter 4 opens Sakura").
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fake-dom.js';
import type { FakeEl } from './helpers/fake-dom.js';
import { mainSource } from './helpers/main-source.js';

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

const locks = (box: FakeEl) => Object.fromEntries(
  box.querySelectorAll('.world-skin-tile')
    .map((t) => [t.dataset.value!, t.dataset.lock ?? null]));

describe('the rule, on a brand-new account', () => {
  it('Garden and Volcano only; nothing is owned by default any more', async () => {
    const { model, art } = await load(true); // nothing switched: the module's own default
    expect(model.skinsAllOwned()).toBe(false);
    for (const id of art.TERRITORY_IDS) expect(model.gameSkinOpen(id), id).toBe(id === 'forest' || id === 'ash');
    expect(model.planetSkinOpen('colour'), 'plain colour is always open on the planet').toBe(true);
  });
  it('the unlock moment shows again (it was quiet while everything was owned)', () => {
    const main = mainSource();
    // (`skinUnlock` is main.ts's live state, read as `app.skinUnlock` from code moved to web/src/app/)
    expect(main).toMatch(/if \(won && !skinsAllOwned\(\)\) (?:app\.)?skinUnlock\?\.offer\(won\);/);
  });
});

describe('your own side wears what is yours', () => {
  it('a stored pick of a set not yours paints Garden', async () => {
    const { model, art } = await load();
    expect(model.unlockedGameSkins()).toEqual(['forest', 'ash']);
    model.chooseSkin({ mine: 'sakura' });
    expect(art.faSides()[0]).toBe('forest');
    model.chooseSkin({ mine: 'ash' });
    expect(art.faSides()).toEqual(['ash', 'forest']);
  });
  it('clearing level 30 opens Dune; clearing chapter 4 no longer opens Sakura', async () => {
    const { model, art } = await load();
    const clears: string[] = [];
    model.provideCampaignClears(() => clears);
    clears.push('c3-30', 'c4-40');
    model.chooseSkin({ mine: 'dune' });
    expect(art.faSides()[0]).toBe('dune');
    model.chooseSkin({ mine: 'sakura' });
    expect(art.faSides()[0], 'Sakura is sold, not earned').toBe('forest');
  });
  it('a set the account owns opens at once, on the board and the planet, enforced or not', async () => {
    const { model, art } = await load();
    model.chooseSkin({ mine: 'sakura' });
    expect(art.faSides()[0]).toBe('forest');
    model.setSkinOwnership({ owned: ['forest', 'ash', 'sakura'], enforced: false });
    expect(art.faSides()[0], 'repainted without another tap').toBe('sakura');
    expect(model.planetSkinOpen('sakura')).toBe(true);
    expect(model.planetSkinOpen('toxic')).toBe(false);
  });
  it('the server\'s verified campaign sets count too (a new device with an empty local record)', async () => {
    const { model } = await load();
    model.setSkinOwnership({ owned: ['forest', 'ash', 'dune', 'water'], enforced: false });
    expect(model.gameSkinOpen('water')).toBe(true);
    expect(model.gameSkinOpen('void')).toBe(false);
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

describe('the picker shows the locks, and says how to get each set', () => {
  const tags = (box: FakeEl) => Object.fromEntries(
    box.querySelectorAll('.world-skin-tile')
      .map((t) => [t.dataset.value!, t.querySelector('.world-skin-tag')!.textContent]));
  it('one row (owner, 2026-12-31): earned ones locked by level, sold ones "Coming soon"', async () => {
    const { switchModule, model } = await load();
    const clears: string[] = ['c3-30'];
    model.provideCampaignClears(() => clears);
    model.chooseSkin({ mine: 'void' });
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    const expected = { forest: null, ash: null, water: 'campaign', toxic: 'paid', cap: 'paid', dune: null, sakura: 'paid', void: 'campaign' };
    expect(locks(box)).toEqual(expected);
    expect(tags(box)).toMatchObject({ water: 'Level 60', void: 'Level 100', sakura: 'Coming soon', toxic: 'Coming soon', cap: 'Coming soon' });
    const sakura = box.querySelector('.world-skins')!.querySelector('[data-value="sakura"]')!;
    expect(sakura.getAttribute('aria-label')).toBe('Sakura. Coming soon');
    expect(sakura.getAttribute('aria-disabled')).toBe('true');
    expect(sakura.querySelector('.world-skin-lock'), 'one padlock picture').not.toBeNull();
    const on = box.querySelector('.world-skins')!.querySelectorAll('.world-skin-tile.skin-on').map((t) => t.dataset.value);
    expect(on, 'the board wears Garden, so Garden is marked').toEqual(['forest']);
    // Level 60 cleared since: the next open opens Ocean and gives it back its own line.
    clears.push('c6-60');
    switchModule.refreshSkinPickerVisibility();
    expect(locks(box).water).toBeNull();
    expect(tags(box).water, 'yours: its name is enough').toBe('');
    expect(tags(box).forest).toBe('');
  });
  it('a touched locked set says how to get it, one at a time, and is never worn (owner, 2026-12-31)', async () => {
    const { switchModule, art } = await load();
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    const tileOf = (id: string) => box.querySelector('.world-skins')!.querySelector(`[data-value="${id}"]`)!;
    const asked = () => box.querySelectorAll('.world-skin-tile.skin-asked').map((t) => t.dataset.value);
    expect(asked(), 'quiet until touched').toEqual([]);
    tileOf('water').fire('click');
    expect(asked()).toEqual(['water']);
    tileOf('sakura').fire('click');
    expect(asked()).toEqual(['sakura']);
    expect(art.faSides()[0]).toBe('forest');
    tileOf('ash').fire('click');
    expect(asked(), 'a choice puts the answer away').toEqual([]);
    expect(art.faSides()[0]).toBe('ash');
  });
  // OFFICIAL LAUNCH, THE APPS (owner, 2026-12-14: "do all" to the launch plan). Nothing can be bought
  // yet, and a store reviewer reads "Coming soon" as an unfinished app: inside the iPhone and Android
  // apps a set that only the shop will sell is not shown at all. The website keeps its padlock.
  it('inside an app, a set only the shop sells is not shown; one the account owns is', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, getPlatform: () => 'ios' });
    try {
      const { switchModule, model } = await load();
      const box = pane();
      switchModule.mountSkinSwitch(box as unknown as HTMLElement);
      const shown = () => box.querySelectorAll('.world-skin-tile').filter((t) => !t.hidden).map((t) => t.dataset.value);
      expect(shown()).not.toContain('sakura');
      expect(shown()).not.toContain('cap');
      expect(shown(), 'an earned set keeps its padlock and level').toContain('water');
      model.setSkinOwnership({ owned: ['forest', 'ash', 'cap'], enforced: false });
      expect(shown()).toContain('cap');
      expect(shown()).not.toContain('sakura');
    } finally {
      vi.unstubAllGlobals();
      vi.stubGlobal('location', { pathname: '/test/', hostname: 'futasaku.com', search: '', href: 'https://futasaku.com/test/' });
      vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } });
    }
  });
  it('on the website, the sold sets keep their padlock and "Coming soon" (not hidden)', async () => {
    const { switchModule } = await load();
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    const sakura = box.querySelector('.world-skins')!.querySelector('[data-value="sakura"]')!;
    expect(sakura.hidden).toBeFalsy();
  });
  it('an owned set opens when the server says so', async () => {
    const { switchModule, model } = await load();
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    model.setSkinOwnership({ owned: ['forest', 'ash', 'cap'], enforced: false });
    expect(locks(box).cap).toBeNull();
    expect(locks(box).sakura).toBe('paid');
  });
  it('a set not yours stays off your own planet land', async () => {
    const { model } = await load();
    model.chooseSkin({ mine: 'water' });
    expect(model.planetOwnSkin()).toBeUndefined();
    model.provideCampaignClears(() => ['c6-60']);
    model.setSkinOwnership({ owned: ['forest', 'ash'], enforced: false });
    expect(model.planetOwnSkin()).toBe('water');
  });
  it('the picker reads ownership on connect; signing out forgets it', async () => {
    const { switchModule, model } = await load();
    const client = { worldSkin: vi.fn(async () => null), ownedWorldSkins: vi.fn(async () => null) };
    await switchModule.connectSkinSwitch(client as unknown as Parameters<typeof switchModule.connectSkinSwitch>[0], 'tok');
    expect(client.ownedWorldSkins).toHaveBeenCalledWith('tok');
    expect(model.planetSkinOpen('cap'), 'a server without the route: only the free and earned sets').toBe(false);
    client.ownedWorldSkins.mockResolvedValueOnce({ owned: ['forest', 'ash', 'cap'], enforced: false } as never);
    await switchModule.connectSkinSwitch(client as unknown as Parameters<typeof switchModule.connectSkinSwitch>[0], 'tok');
    expect(model.planetSkinOpen('cap')).toBe(true);
    switchModule.disconnectSkinSwitch();
    expect(model.planetSkinOpen('cap'), 'signed out: the account\'s sets are not known here').toBe(false);
  });
  // FOUND BY THE READABILITY CHECK (AAA item 11, 2026-12-17): leaving the Planet used to sign the
  // switch out, which forgot what the account owns, so a player who bought Sakura started every match
  // on Garden. Ownership belongs to the account, not to the Planet being open.
  it('closing the Planet keeps the account\'s sets: the next match wears them', async () => {
    const { switchModule, model } = await load();
    const client = { worldSkin: vi.fn(async () => null), ownedWorldSkins: vi.fn(async () => ({ owned: ['forest', 'ash', 'sakura'], enforced: false })) };
    model.chooseSkin({ mine: 'sakura' });
    await switchModule.connectSkinSwitch(client as unknown as Parameters<typeof switchModule.connectSkinSwitch>[0], 'tok');
    expect(model.gameSkinOpen('sakura')).toBe(true);
    switchModule.releaseSkinSwitch();
    expect(model.gameSkinOpen('sakura'), 'the Planet closed, the account did not change').toBe(true);
    expect(model.boardSidesFor(null)[0], 'the board wears the bought set').toBe('sakura');
    switchModule.disconnectSkinSwitch();
    expect(model.gameSkinOpen('sakura'), 'signed out: forgotten').toBe(false);
  });
  it('another account never wears the previous account\'s sets, even before its own answer', async () => {
    const { switchModule, model } = await load();
    const owner = { worldSkin: vi.fn(async () => null), ownedWorldSkins: vi.fn(async () => ({ owned: ['forest', 'ash', 'cap'], enforced: false })) };
    await switchModule.connectSkinSwitch(owner as unknown as Parameters<typeof switchModule.connectSkinSwitch>[0], 'tok');
    switchModule.releaseSkinSwitch();
    expect(model.gameSkinOpen('cap')).toBe(true);
    // The next account's answers never arrive: what it owns is unknown, so nothing paid is open.
    const pending = { worldSkin: vi.fn(() => new Promise<null>(() => {})), ownedWorldSkins: vi.fn(() => new Promise<null>(() => {})) };
    void switchModule.connectSkinSwitch(pending as unknown as Parameters<typeof switchModule.connectSkinSwitch>[0], 'other-tok');
    expect(model.gameSkinOpen('cap')).toBe(false);
  });
  it('the Planet closing releases the switch; only a sign-out forgets ownership', async () => {
    const { readFileSync } = await import('node:fs');
    const view = readFileSync(new URL('../src/online/world-view.ts', import.meta.url), 'utf8');
    const close = view.slice(view.indexOf('  close(instant = false) {'), view.indexOf('  close(instant = false) {') + 400);
    expect(close).toContain('releaseSkinSwitch();');
    expect(close).not.toContain('disconnectSkinSwitch();');
  });
});

describe('the profile says "Skin: Sakura"', () => {
  it('names the set you wear: the Planet set, else the board\'s', async () => {
    const { model } = await load();
    model.setSkinOwnership({ owned: ['forest', 'ash', 'sakura'], enforced: false });
    model.chooseSkin({ mine: 'sakura' });
    expect(model.ownSkinName()).toBe('Sakura');
    model.setSkinOwnership({ owned: ['forest', 'ash'], enforced: false });
    expect(model.ownSkinName(), 'a set no longer yours falls back to Garden').toBe('Garden');
  });
  it('profiles.ts fills it only where skins are on; a visitor\'s sheet has no line', async () => {
    const { readFileSync } = await import('node:fs');
    const profiles = readFileSync(new URL('../src/accounts/profiles.ts', import.meta.url), 'utf8');
    expect(profiles).toContain('skin: skinPickerVisible() ? ownSkinName() : null,');
    const profile = readFileSync(new URL('../src/accounts/profile.ts', import.meta.url), 'utf8');
    expect(profile).toContain('paintSkinLine(null); // a visitor\'s sheet has no skin line');
  });
});
