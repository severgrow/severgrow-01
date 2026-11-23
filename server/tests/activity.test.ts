// COUNTING EVERY NEW PLAYER (launch readiness, 2026-11-23). What a page may tell the server about a
// player's own visits: the UTC days they were here, a fixed set of first-session milestones, and where
// their first visit came from. Nothing else is accepted, and nothing personal is kept: the referrer
// is reduced to its domain, a source tag to a short slug.
import { describe, expect, it } from 'vitest';
import { ACTIVITY_MILESTONES, parseActivity, sourceTag, referrerDomain } from '../src/activity.js';

const NOW = Date.UTC(2026, 10, 27, 13, 0, 0); // Friday 27 Nov 2026, 13:00 UTC
const DAY = 86_400_000;

describe('what a page may report about a visit', () => {
  it('accepts the UTC days of the last two weeks, once each, and never a future day', () => {
    const parsed = parseActivity({ days: ['2026-11-27', '2026-11-26', '2026-11-26', '2026-11-13', '2026-11-12', '2026-11-28', 'nonsense'] }, NOW);
    expect(parsed.days).toEqual(['2026-11-13', '2026-11-26', '2026-11-27']);
  });

  it('keeps only the known milestones, each with a sane time', () => {
    const parsed = parseActivity({
      milestones: [
        { name: 'opened', at: NOW - 5_000 },
        { name: 'lesson1_done', at: NOW + 10 * DAY }, // a clock far ahead is clamped to now
        { name: 'bought_skin', at: NOW },
        { name: 'opened', at: NOW - 1_000 }, // the earlier one wins
        { name: 'signed_in' },
      ],
    }, NOW);
    expect(parsed.milestones).toEqual([
      { name: 'opened', at: NOW - 5_000 },
      { name: 'lesson1_done', at: NOW },
      { name: 'signed_in', at: NOW },
    ]);
    expect(ACTIVITY_MILESTONES).toEqual([
      'opened', 'stayed_60s', 'lesson1_started', 'lesson1_done', 'lesson3_done', 'lesson10_done',
      'practice_done', 'online_done', 'signed_in',
    ]);
  });

  it('reduces the source to a short slug and the referrer to its domain only', () => {
    expect(sourceTag('PlayMyGame')).toBe('playmygame');
    expect(sourceTag('r/WebGames')).toBe('r-webgames');
    expect(sourceTag('')).toBeNull();
    expect(sourceTag('x'.repeat(80))).toHaveLength(32);
    expect(referrerDomain('https://www.reddit.com/r/playmygame/comments/abc/futasaku/?utm=1')).toBe('reddit.com');
    expect(referrerDomain('android-app://com.discord/')).toBe('com.discord');
    expect(referrerDomain('not a url')).toBeNull();
    expect(referrerDomain('https://futasaku.com/test/')).toBeNull(); // our own pages are not a source
    const parsed = parseActivity({ source: 'TikTok', referrer: 'https://old.reddit.com/r/WebGames/x' }, NOW);
    expect(parsed.source).toBe('tiktok');
    expect(parsed.referrer).toBe('old.reddit.com');
  });

  it('treats anything malformed as nothing rather than an error', () => {
    expect(parseActivity(null, NOW)).toEqual({ days: [], milestones: [], source: null, referrer: null });
    expect(parseActivity({ days: 'x', milestones: 7, source: 5, referrer: {} }, NOW)).toEqual({ days: [], milestones: [], source: null, referrer: null });
  });
});

import { DEFAULT_SERVER_CONFIG } from '../src/config.js';
import { createFetchApp } from '../src/fetch-app.js';
import { MatchService } from '../src/service.js';
import { MemoryStorage } from '../src/storage/memory.js';

const route = () => {
  let now = NOW;
  const storage = new MemoryStorage();
  const service = new MatchService({ storage, config: DEFAULT_SERVER_CONFIG, now: () => now });
  const app = createFetchApp({ service, config: DEFAULT_SERVER_CONFIG });
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await app(new Request(`http://x${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }));
    return { status: res.status, json: await res.json() as Record<string, unknown> };
  };
  return { storage, call, guest: () => service.createGuest(), tick: (ms: number) => { now += ms; } };
};

describe('POST /v1/players/me/activity', () => {
  it('records today (the server\'s day) plus the reported days, milestones once, and the first source', async () => {
    const { storage, call, guest } = route();
    const g = await guest();
    const r = await call('POST', '/v1/players/me/activity', { days: ['2026-11-25'], milestones: [{ name: 'opened', at: NOW - 1000 }], source: 'PlayMyGame', referrer: 'https://www.reddit.com/r/playmygame/x' }, g.token);
    expect(r.status).toBe(200);
    expect([...storage.activityDays.get(g.player.id)!].sort()).toEqual(['2026-11-25', '2026-11-27']);
    expect(storage.activityMilestones.get(g.player.id)!.get('opened')).toBe(NOW - 1000);
    expect(storage.activitySources.get(g.player.id)).toEqual({ source: 'playmygame', referrer: 'reddit.com', firstAt: NOW });
    // a later visit cannot overwrite the first source or a milestone's first time
    await call('POST', '/v1/players/me/activity', { milestones: [{ name: 'opened', at: NOW - 500 }], source: 'tiktok' }, g.token);
    expect(storage.activityMilestones.get(g.player.id)!.get('opened')).toBe(NOW - 1000);
    expect(storage.activitySources.get(g.player.id)!.source).toBe('playmygame');
  });

  it('needs a token and refuses a body that is not an object', async () => {
    const { call, guest } = route();
    const g = await guest();
    expect((await call('POST', '/v1/players/me/activity', { days: [] })).status).toBe(401);
    expect((await call('POST', '/v1/players/me/activity', [1, 2], g.token)).status).toBe(400);
  });
});
