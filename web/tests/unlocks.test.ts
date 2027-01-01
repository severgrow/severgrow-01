// Modes open as you play (owner, 2026-12-27); web/src/logic/unlocks.ts and web/src/menu/unlocks.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEW_START_DOORS, modeOpen, openedBy, playGoesStraightIn, shutUntil } from '../src/logic/unlocks.js';
import type { Mode, UnlockFacts } from '../src/logic/unlocks.js';
import { UNLOCK_KEY, mountUnlocks, readVeteran, unlockFacts } from '../src/menu/unlocks.js';
import { markDuelMet } from '../src/online/lobby/first-duel.js';
import { UNLOCKS } from '../../src/strings.js';
import { mountReviewDoor } from '../src/menu/review-door.js';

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

describe('what just opened', () => {
  it('says so once, on the win that did it', () => {
    expect(openedBy(3, NEW)).toEqual(['practice', 'online']);
    expect(openedBy(4, NEW)).toEqual([]);
    expect(openedBy(20, NEW)).toEqual(['face-down']);
    expect(openedBy(20, { ...NEW, veteran: true })).toEqual([]);
  });
  it('never announces a mode this player already had', () => {
    expect(openedBy(3, { ...NEW, metOnline: true, level: 3 })).toEqual([]);
    expect(openedBy(10, { ...NEW, account: true, level: 10 })).toEqual([]);
    expect(openedBy(20, { ...NEW, account: true, level: 20 })).toEqual(['face-down']);
  });
  it('in words a player would use', () => {
    expect(UNLOCKS.opened(['practice', 'online'])).toBe('Practice and Play online are open.');
    expect(UNLOCKS.opened(['face-down'])).toBe('Face Down is open.');
    expect(UNLOCKS.opened(['ranked'])).toBe('Ranked is open.');
    expect(UNLOCKS.opened([])).toBe('');
  });
  // Owner, 2026-12-27: "We don't need to say the planet and face down open after x level - player shouldn't
  // see it until reaching that level".
  it('and nothing ever says what will open later', () => {
    expect(Object.keys(UNLOCKS)).toEqual(['opened', 'finishLevel']);
  });
});

const kv = (start: Record<string, string> = {}) => {
  const m = new Map(Object.entries(start));
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => { m.set(k, v); return true; }, remove: (k: string) => { m.delete(k); }, m };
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
    // someone who only ever played friends through their links, before this existed: no level, no game of their own,
    // no mark of the new kind; only the player the server gave this device (found rehearsing the release, 2026-12-30)
    expect(readVeteran(kv({ 'severgrow.duel.identity.v1': '{"token":"t","playerId":"p","kind":"guest"}' }), 0)).toBe(true);
  });
  it('blocked storage opens everything: a player is never shut out by a browser setting', () => {
    expect(readVeteran(null, 0)).toBe(true);
    expect(readVeteran({ get: () => { throw new Error('no'); }, set: () => false }, 0)).toBe(true);
    expect(readVeteran({ get: () => null, set: () => false }, 0)).toBe(true);
  });
  // 2026-12-29: someone new joined a friend's match by link, closed the page and came back to a menu with PLAY alone,
  // which started lesson 1. The match could not be reached.
  it('a match opened by a friend\'s link keeps the way back to it on the menu', () => {
    const phone = kv({ [UNLOCK_KEY]: 'new' });
    const facts = () => unlockFacts({ storage: phone, completed: [], account: null, signedIn: false, duels: 0 });
    expect(playGoesStraightIn(facts())).toBe(true);
    markDuelMet(phone);
    expect(modeOpen('online', facts())).toBe(true);
    expect(playGoesStraightIn(facts())).toBe(false);
    const lobby = readFileSync(new URL('../src/online/lobby-ui.ts', import.meta.url), 'utf8');
    expect(lobby).toMatch(/if \(hooks\.openDuel\) \{\s*markDuelMet\(browserStorage\(\)\);/);
  });
  it('counts the account and this device alike', () => {
    const f = unlockFacts({ storage: kv({ [UNLOCK_KEY]: 'new' }), completed: ['c1-01', 'c1-02'], account: [1, 2, 3], signedIn: false, duels: 0 });
    expect(f.level).toBe(3);
  });
});

// OWNER CHANGED THE RULE for the new start (2026-12-31: "Practice match unlocks only after 3 level is finished,
// online only when 10 levels are finished ... buttons are like unavailable rather than explaining. After tapping it
// says that you need to finish x level"). Live since 2027-01-01 (NEW_START_LIVE).
describe('the new start: doors you can see', () => {
  const at = (f: Partial<UnlockFacts>) => ({ ...NEW, ...f });
  it('practice after level 3, online after level 10', () => {
    for (const [level, practice, online] of [[0, false, false], [2, false, false], [3, true, false], [9, true, false], [10, true, true]] as const) {
      expect(modeOpen('practice', at({ level }), NEW_START_DOORS), `practice at ${level}`).toBe(practice);
      expect(modeOpen('online', at({ level }), NEW_START_DOORS), `online at ${level}`).toBe(online);
    }
  });
  // Going live, 2027-01-01: the version before opened Play online after level 3. Whoever had it keeps it.
  it('somebody who already had Play online keeps it; somebody who had not waits for level 10', () => {
    const C = ['c1-01', 'c1-02', 'c1-03', 'c1-04', 'c1-05', 'c1-06', 'c1-07', 'c1-08', 'c1-09', 'c1-10'];
    for (const [had, keeps] of [[0, false], [2, false], [3, true], [7, true]] as [number, boolean][]) {
      const storage = kv({ [UNLOCK_KEY]: 'new' }); let won = had;
      const visit = () => mountUnlocks({ storage, completed: () => C.slice(0, won), account: () => null, offers: () => true, on: true, newStart: true });
      expect(visit().open('online'), `${had} levels won before this version`).toBe(keeps);
      expect(visit().shut('online'), `${had}: the next visit says the same`).toBe(keeps || !had ? null : 10);
      won = 9;
      expect(visit().open('online'), `${had}, then level 9`).toBe(keeps);
    }
  });
  // Owner, 2026-12-31: "i think the planet should unlock by level 5 ... show the depth early to get hooked on but without
  // being too noisy". (It was level 10.)
  it('the Planet after level 5: said once by the win, and the one light on its key until it is opened', () => {
    expect(modeOpen('planet', at({ level: 4 }), NEW_START_DOORS)).toBe(false);
    expect(modeOpen('planet', at({ level: 5 }), NEW_START_DOORS)).toBe(true);
    const C = ['c1-01', 'c1-02', 'c1-03', 'c1-04', 'c1-05', 'c1-06', 'c1-07', 'c1-08', 'c1-09', 'c1-10'];
    const phone = (won: number, newStart = true, start: Record<string, string> = { [UNLOCK_KEY]: 'new' }) => mountUnlocks({
      storage: kv(start), completed: () => C.slice(0, won), account: () => null, offers: () => true, on: true, newStart });
    const five = phone(5);
    expect(five.opened(5)).toBe('The Planet is open.');
    expect(five.freshPlanet()).toBe(true);
    five.planetOpened();
    expect(five.freshPlanet(), 'opened once: the light goes back to PLAY').toBe(false);
    expect(phone(4).freshPlanet()).toBe(false);
    expect(phone(10).freshPlanet(), 'the menu has no light after ten levels').toBe(false);
    expect(phone(5, true, { [UNLOCK_KEY]: 'all' }).freshPlanet(), 'somebody who had it before').toBe(false);
    expect(phone(5, false).freshPlanet(), 'the live game').toBe(false);
    expect(phone(5, false).opened(5)).toBe('');
  });
  it('a shut key shows from the first win on, and names the level that opens it', () => {
    expect(shutUntil('practice', at({ level: 0 }))).toBeNull();
    expect(shutUntil('practice', at({ level: 1 }))).toBe(3);
    expect(shutUntil('online', at({ level: 1 }))).toBe(10);
    expect(shutUntil('practice', at({ level: 3 }))).toBeNull();
    expect(shutUntil('online', at({ level: 9 }))).toBe(10);
    expect(shutUntil('online', at({ level: 10 }))).toBeNull();
    expect(UNLOCKS.finishLevel(10)).toBe('Finish level 10');
  });
  it('nobody who had them loses them: a player from before, an account, a friend\'s link', () => {
    for (const f of [{ veteran: true }, { account: true }, { metOnline: true }]) {
      expect(shutUntil('practice', at({ level: 1, ...f }))).toBeNull();
      expect(shutUntil('online', at({ level: 1, ...f }))).toBeNull();
    }
  });
  it('the menu: straight in until level 1 is won, then the keys; the live game as before', () => {
    const menu = (completed: string[], newStart: boolean) => mountUnlocks({
      // (a device that met the new start before level 3)
      storage: kv({ [UNLOCK_KEY]: 'new', 'severgrow.unlocks.online.v1': '0' }), completed: () => completed, account: () => null, offers: () => true, on: true, newStart });
    expect(menu([], true).straightIn()).toBe(true);
    expect(menu(['c1-01'], true).straightIn()).toBe(false);
    expect(menu(['c1-01'], true).shut('online')).toBe(10);
    expect(menu(['c1-01'], false).straightIn()).toBe(true);
    expect(menu(['c1-01'], false).shut('online')).toBeNull();
    expect(menu(['c1-01', 'c1-02', 'c1-03'], true).opened(3)).toBe('Practice is open.');
    expect(menu(['c1-01', 'c1-02', 'c1-03'], false).opened(3)).toBe('Practice and Play online are open.');
  });
});

describe('the store reviewers\' door', () => {
  const door = (inApp: boolean) => {
    let tap: (() => void) | null = null, t = 0, opened = 0;
    const kept = new Map<string, string>([[UNLOCK_KEY, 'new']]);
    mountReviewDoor({
      title: { addEventListener: (_: string, f: () => void) => { tap = f; } } as never,
      storage: { set: (k, v) => kept.set(k, v) }, inApp, opened: () => { opened += 1; }, now: () => t,
    });
    return { tap: (after: number) => { t += after; tap?.(); }, all: () => kept.get(UNLOCK_KEY) === 'all', opened: () => opened };
  };
  it('seven quick taps on the Settings title open every mode in the app', () => {
    const d = door(true);
    for (let i = 0; i < 6; i++) d.tap(200);
    expect(d.all()).toBe(false);
    d.tap(200);
    expect(d.all()).toBe(true);
    expect(d.opened()).toBe(1);
  });
  it('slow taps never add up, and the website has no such door', () => {
    const slow = door(true), web = door(false);
    for (let i = 0; i < 20; i++) { slow.tap(1000); web.tap(100); }
    expect(slow.all()).toBe(false);
    expect(web.all()).toBe(false);
  });
});
