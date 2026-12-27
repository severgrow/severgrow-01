// Modes open as you play (owner, 2026-12-27); web/src/logic/unlocks.ts and web/src/menu/unlocks.ts.
import { describe, expect, it } from 'vitest';
import { modeOpen, nextByLevel, openedBy, playGoesStraightIn } from '../src/logic/unlocks.js';
import type { Mode, UnlockFacts } from '../src/logic/unlocks.js';
import { UNLOCK_KEY, readVeteran, unlockFacts } from '../src/menu/unlocks.js';
import { UNLOCKS } from '../../src/strings.js';
import { GRADUAL_MODES_LIVE, gradualModesOnRoute } from '../src/test-route.js';

const NEW: UnlockFacts = { veteran: false, account: false, level: 0, duels: 0, metOnline: false };
const open = (f: Partial<UnlockFacts>) => (['practice', 'online', 'planet', 'face-down', 'ranked'] as Mode[]).filter((m) => modeOpen(m, { ...NEW, ...f }));

describe('what is open', () => {
  it('a new device has one thing to do, and PLAY does it', () => {
    expect(open({})).toEqual([]);
    expect(playGoesStraightIn(NEW)).toBe(true);
    expect(playGoesStraightIn({ ...NEW, level: 2 })).toBe(true);
    expect(playGoesStraightIn({ ...NEW, level: 3 })).toBe(false);
  });
  it('opens one step at a time', () => {
    expect(open({ level: 3 })).toEqual(['practice', 'online']);
    expect(open({ level: 9 })).toEqual(['practice', 'online']);
    expect(open({ level: 10 })).toEqual(['practice', 'online', 'planet']);
    expect(open({ level: 20 })).toEqual(['practice', 'online', 'planet', 'face-down']);
    expect(open({ level: 20, duels: 5 })).toEqual(['practice', 'online', 'planet', 'face-down', 'ranked']);
  });
  it('nobody who played before loses anything', () => {
    expect(open({ veteran: true })).toEqual(['practice', 'online', 'planet', 'face-down']);
  });
  it('an account, or a first game by invite, opens the way online', () => {
    expect(open({ account: true })).toEqual(['practice', 'online', 'planet']);
    expect(open({ metOnline: true })).toEqual(['practice', 'online']);
  });
  it('ranked is earned by everyone the same way', () => {
    expect(modeOpen('ranked', { ...NEW, veteran: true, account: true, level: 99, duels: 4 })).toBe(false);
  });
});

describe('what is next, and what just opened', () => {
  it('names one thing at a time, and nothing a page does not offer', () => {
    expect(nextByLevel({ ...NEW, level: 3 })).toEqual({ mode: 'planet', level: 10 });
    expect(nextByLevel({ ...NEW, level: 10 })).toEqual({ mode: 'face-down', level: 20 });
    expect(nextByLevel({ ...NEW, level: 10 }, (m) => m !== 'face-down')).toBeNull();
    expect(nextByLevel({ ...NEW, level: 20 })).toBeNull();
    expect(nextByLevel({ ...NEW, veteran: true })).toBeNull();
  });
  it('says so once, on the win that did it', () => {
    expect(openedBy(3, NEW)).toEqual(['practice', 'online']);
    expect(openedBy(4, NEW)).toEqual([]);
    expect(openedBy(20, NEW)).toEqual(['face-down']);
    expect(openedBy(20, { ...NEW, veteran: true })).toEqual([]);
  });
  it('in words a player would use', () => {
    expect(UNLOCKS.next('planet', 10)).toBe('The Planet opens after Level 10.');
    expect(UNLOCKS.next('face-down', 20)).toBe('Face Down opens after Level 20.');
    expect(UNLOCKS.opened(['practice', 'online'])).toBe('Practice and Play online are open.');
    expect(UNLOCKS.opened(['face-down'])).toBe('Face Down is open.');
    expect(UNLOCKS.opened([])).toBe('');
  });
});

const kv = (start: Record<string, string> = {}) => {
  const m = new Map(Object.entries(start));
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => { m.set(k, v); return true; }, m };
};

describe('on the device', () => {
  it('decides once: a fresh device is new, one with any past is a veteran, and the answer stays', () => {
    const fresh = kv();
    expect(readVeteran(fresh, 0)).toBe(false);
    fresh.set('severgrow.seen', '1');
    expect(readVeteran(fresh, 12)).toBe(false);
    expect(fresh.get(UNLOCK_KEY)).toBe('new');
    expect(readVeteran(kv({ 'severgrow.seen': '1' }), 0)).toBe(true);
    expect(readVeteran(kv(), 4)).toBe(true);
    expect(readVeteran(kv({ 'severgrow.online.met.v1': '1' }), 0)).toBe(true);
  });
  it('blocked storage opens everything: a player is never shut out by a browser setting', () => {
    expect(readVeteran(null, 0)).toBe(true);
    expect(readVeteran({ get: () => { throw new Error('no'); }, set: () => false }, 0)).toBe(true);
    expect(readVeteran({ get: () => null, set: () => false }, 0)).toBe(true);
  });
  it('counts the account and this device alike', () => {
    const f = unlockFacts({ storage: kv({ [UNLOCK_KEY]: 'new' }), completed: ['c1-01', 'c1-02'], account: [1, 2, 3], signedIn: false, duels: 0 });
    expect(f.level).toBe(3);
  });
});

describe('the switch', () => {
  it('is on /test only', () => {
    expect(GRADUAL_MODES_LIVE).toBe(false);
    expect(gradualModesOnRoute('/test/')).toBe(true);
    expect(gradualModesOnRoute('/')).toBe(false);
  });
});
