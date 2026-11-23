// THE SKINS GATE ON THE LIVE ROOT. OWNER RULE CHANGED 2026-11-23: "leave skins disabled on live and
// keep them in /test only ... so this and skins don't get promoted at all". The live root and /test/
// are built from the same source, so the ROUTE decides: on the live path ('/' on futasaku.com) the
// picker never offers a skin, to a guest or to any signed-in account, and every board wears the
// product look. (2026-11-20 to 11-23 this pinned the opposite: accounts got the picker on live.)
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
  it('is invisible to a guest, who wears the product defaults', async () => {
    data.clear();
    data.set('severgrow.board-skin.v1', JSON.stringify({ mine: 'water', theirs: 'toxic', background: 'cocoa' }));
    const { mountSkinSwitch } = await import('../src/online/skin-switch.js');
    const { skinChoice, skinPickerVisible, DEFAULT_SKIN } = await import('../src/ui/skinChoice.js');
    const box = document.createElement('div');
    mountSkinSwitch(box as unknown as HTMLElement);
    expect(skinPickerVisible()).toBe(false);
    const section = box.querySelector('#world-skin-switch');
    expect(section, 'the Colour tile is still reachable').not.toBeNull();
    expect(section!.querySelector('[data-group="planet"]')!.querySelectorAll<HTMLButtonElement>('.world-skin-tile')).toBeDefined();
    expect([...(section!.querySelector('[data-group="planet"]')!.querySelectorAll<HTMLButtonElement>('.world-skin-tile'))].filter((t) => !t.hidden), 'no skin unlocked').toHaveLength(1);
    expect((section!.querySelector('[data-group="game"]') as HTMLElement).hidden).toBe(true);
    expect(skinChoice()).toMatchObject({ mine: DEFAULT_SKIN.mine, theirs: DEFAULT_SKIN.theirs, mineGame: 'forest', theirsGame: 'ash' });
  });

  it('offers no skin to a signed-in account either: the Colour tile only, the product board', async () => {
    data.clear();
    signInAs('Cedar');
    data.set('severgrow.board-skin.v1', JSON.stringify({ mine: 'carrara', theirs: 'nero', mineGame: 'carrara', theirsGame: 'nero', background: 'slate' }));
    const { mountSkinSwitch } = await import('../src/online/skin-switch.js');
    const { skinPickerVisible, skinChoice } = await import('../src/ui/skinChoice.js');
    const { tileSkinFor } = await import('../src/ui/tileSkins.js');
    const box = document.createElement('div');
    mountSkinSwitch(box as unknown as HTMLElement);
    expect(skinPickerVisible(), 'skins are /test only').toBe(false);
    const section = box.querySelector('#world-skin-switch');
    expect(section, 'the Colour tile is still reachable').not.toBeNull();
    expect([...(section!.querySelector('[data-group="planet"]')!.querySelectorAll<HTMLButtonElement>('.world-skin-tile'))].filter((t) => !t.hidden), 'only Colour').toHaveLength(1);
    expect((section!.querySelector('[data-group="game"]') as HTMLElement).hidden, 'no match skins').toBe(true);
    expect(skinChoice(), 'a stored /test choice never paints on live').toMatchObject({ mineGame: 'forest', theirsGame: 'ash' });
    expect(tileSkinFor(0)).toBeNull();
    expect(tileSkinFor(1)).toBeNull();
  });

  it('the old admin account gets no skins on live either', async () => {
    data.clear();
    signInAs('RYK');
    const { mountSkinSwitch } = await import('../src/online/skin-switch.js');
    const { skinPickerVisible } = await import('../src/ui/skinChoice.js');
    const box = document.createElement('div');
    mountSkinSwitch(box as unknown as HTMLElement);
    expect(skinPickerVisible()).toBe(false);
  });
});
