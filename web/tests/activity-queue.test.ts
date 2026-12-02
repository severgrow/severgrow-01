// COUNTING EVERY NEW PLAYER, the device half (launch readiness, 2026-11-23). The page keeps a small
// queue of what to tell the server: today's visit, first-session milestones (once ever), and the first
// visit's source. It survives being offline, is sent in batches, and stops entirely when the player
// switches "Share anonymous usage stats" off.
import { describe, expect, it } from 'vitest';
import { ACTIVITY_KEY, clearActivity, confirmActivity, noteMilestone, noteVisit, stripFromParam, takeActivity } from '../src/logic/activity-queue.js';

const memory = () => {
  const m = new Map<string, string>();
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v), remove: (k: string) => void m.delete(k), map: m };
};
const T = Date.UTC(2026, 10, 27, 13, 0, 0);
const DAY = 86_400_000;

describe('the activity queue on this device', () => {
  it('a first visit queues today, "opened" and its source; the source is never replaced', () => {
    const kv = memory();
    noteVisit(kv, T, { search: '?from=PlayMyGame&x=1', referrer: 'https://www.reddit.com/r/playmygame/comments/1/' });
    noteMilestone(kv, 'opened', T);
    expect(takeActivity(kv)).toEqual({ days: ['2026-11-27'], milestones: [{ name: 'opened', at: T }], source: 'PlayMyGame', referrer: 'https://reddit.com/' });
    noteVisit(kv, T + DAY, { search: '?from=tiktok', referrer: 'https://tiktok.com/x' });
    expect(takeActivity(kv)!.source, 'the first source stays').toBe('PlayMyGame');
  });

  it('sends only the referring DOMAIN, never the address that was visited', () => {
    const kv = memory();
    noteVisit(kv, T, { search: '', referrer: 'https://old.reddit.com/r/WebGames/comments/abc/secret_title/?u=me' });
    expect(JSON.stringify(takeActivity(kv))).not.toContain('secret');
    expect(takeActivity(kv)!.referrer).toBe('https://old.reddit.com/');
  });

  it('a milestone is queued once ever, even after it was sent', () => {
    const kv = memory();
    noteMilestone(kv, 'lesson1_done', T);
    const batch = takeActivity(kv)!;
    confirmActivity(kv, batch);
    noteMilestone(kv, 'lesson1_done', T + 5);
    expect(takeActivity(kv)).toBeNull();
  });

  it('keeps what was not confirmed (offline), and drops only what was sent', () => {
    const kv = memory();
    noteVisit(kv, T, { search: '', referrer: '' });
    const first = takeActivity(kv)!; // the send fails: nothing is confirmed
    noteVisit(kv, T + DAY, { search: '', referrer: '' });
    noteMilestone(kv, 'practice_done', T + DAY);
    const second = takeActivity(kv)!;
    expect(second.days).toEqual(['2026-11-27', '2026-11-28']);
    confirmActivity(kv, first); // a late answer for the first batch only
    expect(takeActivity(kv)).toEqual({ days: ['2026-11-28'], milestones: [{ name: 'practice_done', at: T + DAY }], source: null, referrer: null });
  });

  it('keeps at most two weeks of days', () => {
    const kv = memory();
    for (let d = 0; d < 20; d++) noteVisit(kv, T + d * DAY, { search: '', referrer: '' });
    expect(takeActivity(kv)!.days).toHaveLength(14);
  });

  it('switching stats off clears the queue', () => {
    const kv = memory();
    noteVisit(kv, T, { search: '?from=x', referrer: '' });
    noteMilestone(kv, 'opened', T);
    clearActivity(kv);
    expect(takeActivity(kv)).toBeNull();
    expect(kv.map.has(ACTIVITY_KEY)).toBe(true); // the "already counted" marks stay, so nothing re-counts
  });

  it('a clip link (?from=tiktok&c=p014) is stored as one tag, so each clip shows as its own source', () => {
    const kv = memory();
    noteVisit(kv, T, { search: '?from=tiktok&c=p014', referrer: '' });
    expect(takeActivity(kv)!.source).toBe('tiktok-p014');
    // the clip id is only ever letters and digits: anything else in the link is dropped
    const odd = memory();
    noteVisit(odd, T, { search: '?from=yt&c=P0<1>4%20x&x=1', referrer: '' });
    expect(takeActivity(odd)!.source).toBe('yt-p014x');
    // a long id is cut, an empty one adds nothing, and a clip id without a source is not a source
    const long = memory();
    noteVisit(long, T, { search: `?from=ig&c=${'a'.repeat(40)}`, referrer: '' });
    expect(takeActivity(long)!.source).toBe(`ig-${'a'.repeat(12)}`);
    const empty = memory();
    noteVisit(empty, T, { search: '?from=ig&c=', referrer: '' });
    expect(takeActivity(empty)!.source).toBe('ig');
    const alone = memory();
    noteVisit(alone, T, { search: '?c=p014', referrer: '' });
    expect(takeActivity(alone)!.source).toBeNull();
  });

  it('takes ?from= out of the address and leaves the rest', () => {
    expect(stripFromParam('?from=tiktok&c=p014')).toBe('');
    expect(stripFromParam('?seed=7&from=yt&c=p014&x=1')).toBe('?seed=7&x=1');
    expect(stripFromParam('?c=p014&seed=7'), 'without a source, c is not ours to remove').toBe('?c=p014&seed=7');
    expect(stripFromParam('?from=playmygame')).toBe('');
    expect(stripFromParam('?seed=7&from=webgames&x=1')).toBe('?seed=7&x=1');
    expect(stripFromParam('?seed=7')).toBe('?seed=7');
  });
});
