// PRACTICE WEARS A RANDOM OPPONENT (owner, 2026-12-03: "have the practice give opponent a random skin
// (except for void - that's a special one)"). Guard:
//   - the pick is never Void and never the player's own set, and every other set comes up;
//   - it is decided by the game's seed, so a resumed game keeps the same opponent (no clock, no
//     Math.random);
//   - on /test a signed-in account's practice board wears it; outside practice the opponent is your
//     set's rival again; a guest (and the live address) keeps the product Garden against Volcano;
//   - main.ts hands the seed over for a practice game only (not campaign, tutorial or a watched game).
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRACTICE_SKIN_POOL, practiceOpponentSkin } from '../src/ui/practice-skin.js';
import { SKIN_IDS } from '../src/ui/skin-ids.js';
import { functionSource } from './helpers/main-source.js';

vi.stubGlobal('location', { pathname: '/test/', hostname: 'futasaku.com', search: '', href: 'https://futasaku.com/test/' });
const data = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => { data.set(k, v); },
  removeItem: (k: string) => { data.delete(k); },
});
const signIn = () => data.set('severgrow.duel.identity.v1', JSON.stringify({
  token: 'tok', playerId: '11111111-1111-4111-8111-111111111111', displayName: 'Cedar', kind: 'account',
}));
const load = async () => {
  vi.resetModules();
  return { model: await import('../src/ui/skinChoice.js'), art: await import('../src/ui/forestAsh.js') };
};
beforeEach(() => { vi.resetModules(); data.clear(); });

describe('the practice opponent\'s skin', () => {
  it('is never Void and never your own set, and every other set comes up', () => {
    expect(PRACTICE_SKIN_POOL).not.toContain('void');
    for (const mine of SKIN_IDS) {
      const seen = new Set<string>();
      for (let seed = 0; seed < 600; seed++) {
        const theirs = practiceOpponentSkin(mine, seed * 7919 + 13);
        expect(theirs).not.toBe('void');
        expect(theirs).not.toBe(mine);
        seen.add(theirs);
      }
      expect(seen.size, mine).toBe(PRACTICE_SKIN_POOL.filter((id) => id !== mine).length);
    }
  });
  it('is fairly spread: no set far more often than another', () => {
    const counts = new Map<string, number>();
    for (let seed = 1; seed <= 6000; seed++) { const s = practiceOpponentSkin('forest', seed); counts.set(s, (counts.get(s) ?? 0) + 1); }
    for (const n of counts.values()) expect(n / 6000).toBeGreaterThan(.13); // 6 sets: 1/6 = .167
  });
  it('is the same for the same game: a resumed practice game keeps its opponent', () => {
    for (const seed of [1, 42, 123456789, 2 ** 31 - 1]) expect(practiceOpponentSkin('sakura', seed)).toBe(practiceOpponentSkin('sakura', seed));
  });
  it('uses no clock and no Math.random', () => {
    const source = readFileSync(new URL('../src/ui/practice-skin.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/Math\.random|Date\.now|performance\.now/);
  });
});

describe('the board wears it in practice only', () => {
  it('a signed-in account on /test: practice paints the pick, and leaving practice brings the rival back', async () => {
    signIn();
    const { model, art } = await load();
    // A player who has won the campaign, so every set of their own is open (skin-locks.test.ts)...
    model.provideCampaignClears(() => ['c1-10', 'c3-30', 'c4-40', 'c5-50', 'c6-60', 'c8-80', 'c10-100']);
    // ...and owns the sets the shop sells (owner, 2026-12-03: Sakura, Toxic and Cap are sold).
    model.setSkinsAllOwned(true);
    model.chooseSkin({ mine: 'sakura' });
    expect(art.faSides()).toEqual(['sakura', 'cap']);
    model.setPracticeOpponent(77);
    expect(art.faSides()).toEqual(['sakura', practiceOpponentSkin('sakura', 77)]);
    // Changing your own skin mid-game keeps the opponent's pick away from your new set.
    model.chooseSkin({ mine: practiceOpponentSkin('sakura', 77) });
    expect(art.faSides()[1]).not.toBe(art.faSides()[0]);
    model.setPracticeOpponent(null);
    expect(art.faSides()[1]).not.toBe('void');
    expect(art.faSides()).toEqual([art.faSides()[0], ({ forest: 'ash', ash: 'forest', water: 'toxic', toxic: 'water', cap: 'sakura', sakura: 'cap', dune: 'void', void: 'dune' } as const)[art.faSides()[0]]]);
  });
  it('a guest keeps the product Garden against Volcano, practice or not', async () => {
    const { model, art } = await load();
    model.setPracticeOpponent(77);
    expect(art.faSides()).toEqual(['forest', 'ash']);
  });
  it('main.ts hands over the seed for a practice game only', () => {
    // beginSession's own source, up to where it creates the session (cut out by name: a slice from
    // `function beginSession(` to the first `session = new Session(` in the joined source finds a
    // different one, `app.session = new Session(`, once an app/ module sorts before main.ts's).
    const fn = functionSource('beginSession');
    const begin = fn.slice(0, fn.indexOf('session = new Session('));
    // (`campaignLevel`, `tutorialReplay` and `watching` are main.ts's live state; code moved to
    // web/src/app/ reads them as `app.campaignLevel` / `app.tutorialReplay` / `app.watching`)
    expect(begin).toMatch(/setPracticeOpponent\(!(?:app\.)?campaignLevel && !(?:app\.)?tutorialReplay && !c\?\.tutorial && !(?:app\.)?watching \? state\.seed : null\);/);
  });
});
