// THE SKINS GATE (owner, 2026-11-20: "when this and 12 skins are done - we unlock the skins to all
// players"). The gate is now SIGNED-IN ACCOUNTS, not the owner alone, and guests still never get
// skins. Guard, not internals:
//   - a guest sees the account prompt, no controls, no server request, and the product board;
//   - a signed-in account gets the SKINS pane (all real skins) and keeps its
//     own stored choice;
//   - the old four-id stored shape still loads, and the default board is unchanged.
//
// The /test/ route is stubbed so the switch's plumbing exists regardless of the account: the gate
// under test is the ACCOUNT, not the route.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fake-dom.js';
import { SKIN_IDS } from '../src/ui/skin-ids.js';

vi.stubGlobal('location', {
  pathname: '/test/', hostname: 'futasaku.com', search: '', href: 'https://futasaku.com/test/',
});
const data = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => { data.set(k, v); },
  removeItem: (k: string) => { data.delete(k); },
});
const { pane } = installFakeDom();

const ME = '11111111-1111-4111-8111-111111111111';
const STORED = 'severgrow.board-skin.v1';
const signInAs = (displayName: string) => data.set('severgrow.duel.identity.v1', JSON.stringify({
  token: 'tok', playerId: ME, displayName, kind: 'account',
}));
const signOut = () => data.delete('severgrow.duel.identity.v1');

// The campaign now gives the sets (owner, 2026-12-03). These cases test the CHOICE, not the lock, so
// they play as a player who has won the whole campaign: every set is theirs (web/tests/skin-locks.test.ts
// pins the locks).
import { CAMPAIGN_SKIN_CHAPTERS, chapterFinaleId } from '../src/player/opponent-skin.js';
const EVERY_CLEAR = CAMPAIGN_SKIN_CHAPTERS.map((_, i) => chapterFinaleId(i + 1)!);
/** A fresh module graph for one case, so the module-level stored read runs exactly once. */
const load = async () => {
  vi.resetModules();
  const switchModule = await import('../src/online/skin-switch.js');
  const model = await import('../src/ui/skinChoice.js');
  model.provideCampaignClears(() => EVERY_CLEAR);
  model.setSkinsAllOwned(true); // and owns the sets the shop sells (2026-12-03): every set is theirs
  const art = await import('../src/ui/forestAsh.js');
  return { switchModule, model, art };
};

beforeEach(() => { vi.resetModules(); data.clear(); signOut(); });

describe('the skins picker is built when its pane opens, not at start-up', () => {
  // PART B (2026-11-22): mounted at start-up, the picker built all its tiles at once: ~1,130
  // elements (the Planet screen was 1,225 of /test's 2,402 on the menu; live had none of it). Inside
  // the Planet panel it now waits for its own pane, SKINS, and builds the first time that opens.
  it('builds nothing while the Planet panel shows another pane, and everything once SKINS opens', async () => {
    signInAs('Cedar');
    const { switchModule } = await load();
    const panel = document.createElement('section') as unknown as ReturnType<typeof pane>;
    panel.id = 'online-world-panel';
    panel.setAttribute('data-pane', 'ranking');
    const box = pane();
    panel.appendChild(box);
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    expect(box.querySelector('#world-skin-switch'), 'nothing is built at start-up').toBeNull();
    switchModule.refreshSkinPickerVisibility(); // a sign-in or a focus while another pane is up
    expect(box.querySelector('#world-skin-switch'), 'still nothing: SKINS is not open').toBeNull();
    panel.setAttribute('data-pane', 'colour'); // the SKINS key (its pane id is "colour")
    switchModule.refreshSkinPickerVisibility(); // what the panel's observer does when the pane changes
    const section = box.querySelector('#world-skin-switch');
    expect(section, 'built the first time SKINS opens').not.toBeNull();
    expect(section!.querySelectorAll('.world-skin-tile')).toHaveLength(SKIN_IDS.length);
    panel.setAttribute('data-pane', 'ranking');
    switchModule.refreshSkinPickerVisibility();
    expect(box.querySelector('#world-skin-switch'), 'once built, it stays').not.toBeNull();
  });
});

describe('the skins picker belongs to signed-in accounts', () => {
  it('keeps all cosmetic controls locked for guests', async () => {
    data.set(STORED, JSON.stringify({ mine: 'water', theirs: 'toxic', background: 'cocoa' }));
    const { switchModule, model, art } = await load();
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    expect(model.skinPickerVisible(), 'a guest may not use skins').toBe(false);
    const section = box.querySelector('#world-skin-switch');
    expect(section).not.toBeNull();
    expect(section!.querySelector('.world-skins')!.hidden, 'no skins for a guest').toBe(true);
    expect(section!.querySelector('.world-skin-locked')!.hidden).toBe(false);
    expect([...art.faSides()], 'a guest wears the product board').toEqual(['forest', 'ash']);
    expect(model.planetOwnSkin()).toBeUndefined();
    const worldSkin = vi.fn(async () => 'water');
    await switchModule.connectSkinSwitch({ worldSkin } as unknown as Parameters<typeof switchModule.connectSkinSwitch>[0], 'tok');
    expect(worldSkin, 'no request is spent on a guest').not.toHaveBeenCalled();
  });

  it('gives a signed-in account the SKINS pane: all real skins', async () => {
    signInAs('Cedar');
    const { switchModule, model } = await load();
    expect(model.skinPickerVisible()).toBe(true);
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    const section = box.querySelector('#world-skin-switch');
    expect(section, 'a signed-in account keeps the picker').not.toBeNull();
    expect(section!.getAttribute('aria-label')).toBe('Skins');
    const tiles = section!.querySelectorAll('.world-skin-tile');
    // OWNER CHANGED THE RULE (2026-12-31): one set of eight, for the Planet and the match; there was a row for each,
    // and one for the board, which nobody picks any more (ui/board-ground.ts).
    expect(tiles.map((t) => t.dataset.value), 'the full catalogue, once').toEqual(SKIN_IDS);
    expect(tiles.filter((t) => t.getAttribute('aria-pressed') === 'true').map((t) => t.dataset.value)).toEqual(['forest']);
  });

  it('one skin can set the planet and the match', async () => {
    signInAs('Cedar');
    const { switchModule, model, art } = await load();
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    model.chooseSkin({ mine: 'sakura' });
    expect(model.skinChoice().mine).toBe('sakura');
    expect(model.skinChoice().mineGame, 'one tap, both appearances').toBe('sakura');
    expect(pressed(box)).toEqual(['sakura']);
    // One painter (owner, 2026-12-03): the board wears the set and, opposite, its rival.
    expect([...art.faSides()]).toEqual(['sakura', 'cap']);
  });

  it('unlocks on the stored account kind even when a nickname has not arrived yet', async () => {
    signInAs('');
    const { switchModule, model } = await load();
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    expect(model.skinPickerVisible()).toBe(true);
    expect(box.querySelector('.world-skin-locked')!.hidden).toBe(true);
  });

  it('updates an open pane when the same browser signs in and out', async () => {
    const { switchModule } = await load();
    const { notifyIdentityChanged, storedOnlineIdentity } = await import('../src/online/identity.js');
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    const prompt = box.querySelector('.world-skin-locked')!;
    expect(prompt.hidden).toBe(false);
    signInAs('Cedar');
    notifyIdentityChanged(storedOnlineIdentity());
    expect(prompt.hidden).toBe(true);
    signOut();
    notifyIdentityChanged(null);
    expect(prompt.hidden).toBe(false);
  });

  it('a signed-in account keeps a stored six-id choice (the unlock must not pin it away)', async () => {
    data.set(STORED, JSON.stringify({ mine: 'sakura', theirs: 'ash', mineGame: 'sakura', theirsGame: 'ash' }));
    signInAs('Cedar');
    const { model } = await load();
    expect(model.skinChoice().mine).toBe('sakura');
    expect(model.skinChoice().mineGame).toBe('sakura');
  });

  it('still loads the old four-id choice, unchanged', async () => {
    data.set(STORED, JSON.stringify({ mine: 'water', theirs: 'toxic', background: 'cocoa' }));
    signInAs('Cedar');
    const { model, art } = await load();
    expect(model.skinChoice()).toEqual({
      mine: 'water', theirs: 'toxic', mineGame: 'water', theirsGame: 'toxic',
    });
    expect([...art.faSides()]).toEqual(['water', 'toxic']);
  });

  it('never pins a signed-in account back to Forest/Ash', async () => {
    data.set(STORED, JSON.stringify({ mine: 'toxic', theirs: 'water', background: 'cocoa' }));
    signInAs('Cedar');
    const { model, art } = await load();
    expect(model.skinChoice().mine).toBe('toxic');
    expect([...art.faSides()]).toEqual(['toxic', 'water']);
  });

  it('syncs the account\'s own four-id skin for any signed-in player', async () => {
    signInAs('Cedar');
    const { switchModule, model } = await load();
    const worldSkin = vi.fn(async () => 'water');
    await switchModule.connectSkinSwitch({ worldSkin } as unknown as Parameters<typeof switchModule.connectSkinSwitch>[0], 'tok');
    expect(worldSkin).toHaveBeenCalledTimes(1);
    expect(model.skinChoice().mine).toBe('water');
  });

  // OWNER RULE (2026-11-16: "random skins on all players tiles - should never happen"): the planet
  // shows each player's CHOSEN skin to every viewer, and plain colour for a player who chose none.
  it('paints every player\'s land in the skin THAT player chose, for every viewer', async () => {
    signInAs('Cedar');
    const { model } = await load();
    expect(model.planetSkinFor(ME, ME, 'water')).toBe('water');
    expect(model.planetSkinFor('other-owner', ME, 'toxic')).toBe('toxic');
    expect(model.planetSkinFor('other-owner', ME, undefined)).toBeNull();
    signOut();
    expect(model.planetSkinFor('other-owner', null, 'ash')).toBe('ash');
    expect(model.planetSkinFor('other-owner', null, undefined)).toBeNull();
  });

  it('fills only the signed-in viewer\'s own planet land, and only with a set the planet paints', async () => {
    signInAs('Cedar');
    const { model } = await load();
    model.chooseSkin({ mine: 'toxic' });
    expect(model.planetClaimSkin(ME, ME, 'water'), 'the pick wins over the stored Water').toBe('toxic');
    expect(model.planetClaimSkin('other-owner', ME, 'water')).toBe('water');
    // OWNER CHANGED THE RULE (2026-12-03): the new sets wear the planet too (plain tiles, /test atlas).
    model.chooseSkin({ mine: 'sakura' });
    expect(model.planetOwnSkin(), 'Sakura is in the /test planet atlas').toBe('sakura');
    signOut();
    expect(model.planetOwnSkin()).toBeUndefined();
  });

  it('is applied by the shared planet itself, so every planet view follows it', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/sphere/planet.ts', import.meta.url), 'utf8');
    expect(src, 'claims pass through the rule inside the planet').toMatch(/planetClaimSkin\(/);
    expect(src, 'a pick repaints the planet').toMatch(/onSkinChoice\(/);
    expect(src, 'the own-land fill comes from the rule').toMatch(/planetOwnSkin\(\)/);
  });

  it('announces a change to the pane so its marks can never lie', async () => {
    signInAs('Cedar');
    const { switchModule, model } = await load();
    const box = pane();
    switchModule.mountSkinSwitch(box as unknown as HTMLElement);
    model.chooseSkin({ mine: 'toxicon' as never }); // unknown value is coerced, never crashes
    expect(pressed(box)).toEqual(['forest']);
    model.chooseSkin({ mine: 'dune' });
    expect(pressed(box)).toEqual(['dune']);
  });
});

const pressed = (box: ReturnType<typeof pane>): (string | undefined)[] =>
  box.querySelector('#world-skin-switch')!.querySelectorAll('.world-skin-tile').filter((t) => t.getAttribute('aria-pressed') === 'true').map((t) => t.dataset.value);
