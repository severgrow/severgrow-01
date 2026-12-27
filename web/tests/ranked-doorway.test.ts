// RANKED — the doorway (web/src/ranked/index.ts): the key opens after five finished online games, the count is
// this player's own and is asked for no longer than it has to be, and the result card's corner is one short line.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { IDENTITY_STORAGE_KEY } from '../src/online/identity.js';
import { RANKED_COPY } from '../../src/strings.js';
import { ONLINE_GAMES_KEY, mountRanked, readOnlineGames } from '../src/ranked/index.js';
import type { RankedMatchWire } from '../../server/src/ranked/service.js';
import { RANKED_LIVE, rankedOnRoute } from '../src/test-route.js';

// The doorway makes one button; the window it opens has its own browser suite (web/e2e/ranked.ts).
vi.stubGlobal('document', { createElement: () => ({ addEventListener() {} }) });
afterAll(() => vi.unstubAllGlobals());

const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const rig = (online: number | Error, o: { signedIn?: boolean; match?: RankedMatchWire; stored?: string } = {}) => {
  const m = new Map<string, string>();
  if (o.signedIn !== false) m.set(IDENTITY_STORAGE_KEY, JSON.stringify({ token: 't', playerId: 'me', kind: 'account' }));
  if (o.stored) m.set(ONLINE_GAMES_KEY, o.stored);
  const storage = { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => { m.set(k, v); } };
  const me = vi.fn(async () => { if (online instanceof Error) throw online; return { rank: null, games: 0, left: 5, online }; });
  const match = vi.fn(async () => o.match ?? { ranked: false as const });
  const repaint = vi.fn();
  const ranked = mountRanked({ on: true, storage, repaint, closePlayMenu: () => {}, api: async () => ({ me, match, search: vi.fn(), stop: vi.fn() }) as never })!;
  return { ranked, me, match, repaint, storage };
};

describe('the switch', () => {
  it('is on /test only', () => {
    expect(RANKED_LIVE).toBe(false);
    expect(rankedOnRoute('/test/')).toBe(true);
    expect(rankedOnRoute('/')).toBe(false);
    expect(mountRanked({ storage: null, repaint: () => {}, closePlayMenu: () => {}, on: false })).toBeNull();
  });
});

describe('when Ranked opens', () => {
  it('asks once, remembers the answer, and paints the menu when five are finished', async () => {
    const r = rig(5);
    expect(r.ranked.duels()).toBe(0);
    r.ranked.online(() => {});
    await flush();
    expect(r.ranked.duels()).toBe(5);
    expect(r.repaint).toHaveBeenCalledTimes(1);
    r.ranked.online(() => {});
    await flush();
    expect(r.me).toHaveBeenCalledTimes(1);
  });
  it('four are not enough; the fifth, just finished, says so on its card', async () => {
    const r = rig(4);
    r.ranked.online(() => {});
    await flush();
    expect(r.repaint).not.toHaveBeenCalled();
    r.me.mockResolvedValue({ rank: null, games: 0, left: 5, online: 5 });
    expect(r.ranked.corner('m5')).toBe('');
    await flush();
    expect(r.repaint).toHaveBeenCalledTimes(1);
    expect(r.ranked.corner('m5')).toBe('Ranked is open.');
  });
  it('the count belongs to one player: somebody else on this device starts from nothing', () => {
    expect(readOnlineGames(rig(0, { stored: 'me:7' }).storage)).toBe(7);
    expect(readOnlineGames(rig(0, { stored: 'other:7' }).storage)).toBe(0);
    expect(readOnlineGames(rig(0, { stored: 'junk' }).storage)).toBe(0);
    expect(readOnlineGames(null)).toBe(0);
  });
  it('nobody signed in, or a server from before Ranked: nothing opens, nothing breaks', async () => {
    const guestless = rig(9, { signedIn: false });
    guestless.ranked.online(() => {});
    await flush();
    expect(guestless.me).not.toHaveBeenCalled();
    const old = rig(new Error('404'));
    old.ranked.online(() => {});
    await flush();
    expect(old.ranked.duels()).toBe(0);
  });
});

describe('the result card', () => {
  const played = (result: Extract<RankedMatchWire, { ranked: true }>['result']): RankedMatchWire => ({ ranked: true, rank: null, theirRank: null, result });
  it('names the rank once the server has said what the game did, and asks once per match', async () => {
    const r = rig(0, { stored: 'me:9', match: played({ rated: true, won: true, before: 4, after: 5, left: 0 }) });
    expect(r.ranked.corner('m')).toBe('');
    expect(r.ranked.corner('m')).toBe('');
    await flush();
    expect(r.ranked.corner('m')).toBe('Rank 5, up from 4');
    expect(r.match).toHaveBeenCalledTimes(1);
  });
  it('an ordinary online match says nothing', async () => {
    const r = rig(0, { stored: 'me:9' });
    r.ranked.corner('m');
    await flush();
    expect(r.ranked.corner('m')).toBe('');
    expect(r.repaint).not.toHaveBeenCalled();
  });
  it('in words a player would use', () => {
    const line = (o: Partial<Parameters<typeof RANKED_COPY.result>[0]>) => RANKED_COPY.result({ rated: true, before: null, after: null, left: 0, ...o });
    expect(line({ left: 3 })).toBe('Ranked: 3 to go');
    expect(line({ after: 5 })).toBe('Rank 5');
    expect(line({ before: 5, after: 5 })).toBe('Rank 5');
    expect(line({ before: 5, after: 4 })).toBe('Rank 4, down from 5');
    expect(line({ rated: false, after: 4 })).toBe('Ranked: not counted');
    expect(RANKED_COPY.toGo(1)).toBe('1 game until your rank');
    expect(RANKED_COPY.looking(72)).toBe('Looking for a player 1:12');
  });
});
