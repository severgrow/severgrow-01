// THE SKINS ON THE LIVE ROOT. OWNER CHANGED THE RULE (2026-12-08, the 0.9 release: "promote /test
// (including skins but NOT the experiments)"): SKINS ARE LIVE. On the live path ('/' on futasaku.com)
// a signed-in account gets the same picker as on /test, a guest gets the sign-in prompt, and a stored
// choice paints. (2026-11-23 to 12-08 this file pinned the opposite: nobody got a skin on live, and
// the pane said "Skins are unavailable in this build.")
// `SKIN_SWITCH` is read when the modules load, so each case imports a fresh copy (vi.resetModules).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fake-dom.js';

vi.stubGlobal('location', { pathname: '/', hostname: 'www.futasaku.com', search: '', href: 'https://www.futasaku.com/' });
const data = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => { data.set(k, v); },
  removeItem: (k: string) => { data.delete(k); },
});
installFakeDom();

const ME = '11111111-1111-4111-8111-111111111111';
const signInAs = (displayName: string) => data.set('severgrow.duel.identity.v1', JSON.stringify({
  token: 'tok', playerId: ME, displayName, kind: 'account',
}));

afterEach(() => vi.resetModules());

describe('the skins picker on the live root', () => {
  it('asks a guest to sign in, and the guest wears the product defaults', async () => {
    data.clear();
    data.set('severgrow.board-skin.v1', JSON.stringify({ mine: 'water', theirs: 'toxic', background: 'cocoa' }));
    const { mountSkinSwitch } = await import('../src/online/skin-switch.js');
    const { skinChoice, skinPickerVisible, DEFAULT_SKIN } = await import('../src/ui/skinChoice.js');
    const box = document.createElement('div');
    mountSkinSwitch(box as unknown as HTMLElement);
    expect(skinPickerVisible(), 'a guest may not use skins').toBe(false);
    const section = box.querySelector('#world-skin-switch');
    expect(section!.querySelector('.world-skin-locked')!.textContent).toBe('Sign in to choose a skin.');
    expect(section!.querySelector<HTMLElement>('.world-skin-locked')!.hidden).toBe(false);
    expect(section!.querySelector<HTMLElement>('[data-group="planet"]')!.hidden, 'no choices for a guest').toBe(true);
    expect(section!.querySelector<HTMLElement>('[data-group="game"]')!.hidden).toBe(true);
    expect(skinChoice()).toMatchObject({ mine: DEFAULT_SKIN.mine, theirs: DEFAULT_SKIN.theirs, mineGame: 'forest', theirsGame: 'ash' });
  });

  it('gives a signed-in account the whole picker, and its stored choice paints', async () => {
    data.clear();
    signInAs('Cedar');
    data.set('severgrow.board-skin.v1', JSON.stringify({ mine: 'dune', theirs: 'ash', mineGame: 'dune', theirsGame: 'ash', background: 'slate' }));
    const { mountSkinSwitch } = await import('../src/online/skin-switch.js');
    const { skinPickerVisible, skinChoice, provideCampaignClears } = await import('../src/ui/skinChoice.js');
    const { CAMPAIGN_SKIN_CHAPTERS, chapterFinaleId } = await import('../src/player/opponent-skin.js');
    provideCampaignClears(() => CAMPAIGN_SKIN_CHAPTERS.map((_, i) => chapterFinaleId(i + 1)!)); // has won the campaign: Dune is theirs
    const { SKIN_IDS } = await import('../src/ui/skin-ids.js');
    const { faSides } = await import('../src/ui/forestAsh.js');
    const box = document.createElement('div');
    mountSkinSwitch(box as unknown as HTMLElement);
    expect(skinPickerVisible(), 'skins are live').toBe(true);
    const section = box.querySelector('#world-skin-switch');
    expect(section!.querySelector<HTMLElement>('.world-skin-locked')!.hidden, 'no prompt for an account').toBe(true);
    expect(section!.querySelector('[data-group="planet"]')!.querySelectorAll('.world-skin-tile'), 'the full catalogue').toHaveLength(SKIN_IDS.length);
    expect(section!.querySelector('[data-group="game"]')!.querySelectorAll('.world-skin-tile')).toHaveLength(SKIN_IDS.length);
    expect(skinChoice(), 'a set the account earned').toMatchObject({ mineGame: 'dune', theirsGame: 'ash' });
    expect(faSides()[0], 'the live board wears the choice').toBe('dune');
  });

  it('keeps the sets a player has not earned or bought locked on live', async () => {
    data.clear();
    signInAs('Cedar');
    const { mountSkinSwitch } = await import('../src/online/skin-switch.js');
    const { skinLockFor } = await import('../src/ui/skinChoice.js');
    const box = document.createElement('div');
    mountSkinSwitch(box as unknown as HTMLElement);
    expect(skinLockFor('forest'), 'Garden is free').toBeNull();
    expect(skinLockFor('dune'), 'Dune is earned in the campaign').not.toBeNull();
    expect(skinLockFor('sakura'), 'Sakura is coming soon').not.toBeNull();
  });

  it('paints every set on the live planet, the newer four included', async () => {
    data.clear();
    const { planetSkinFor } = await import('../src/ui/skinChoice.js');
    const { faPlanetAllUrl, faPlanetHomes, faPlanetSpill } = await import('../src/ui/forestAsh.js');
    expect(planetSkinFor('someone', null, 'sakura')).toBe('sakura');
    expect(planetSkinFor('someone', null, 'void')).toBe('void');
    expect(planetSkinFor('someone', null, 'water')).toBe('water');
    expect(faPlanetAllUrl('/'), 'one atlas of eight sets on both addresses').toBe(faPlanetAllUrl('/test/'));
    expect(faPlanetSpill('/')).not.toBeNull();
    expect(faPlanetHomes('/')).not.toBeNull();
  });
});
