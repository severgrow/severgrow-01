// Level 10, the final lesson, pays 100 Seeds once and its won card explains Seeds and Territory in
// two lines, with the way there (owner, 2026-10-24). The payment itself is the server's: the client
// only sends the replay (server/tests/lesson-seeds.test.ts proves the verifier).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DuelError, type DuelClient, type KeyValue } from '../../server/src/client.js';
import { flushSeedProofs, PENDING_SEED_PROOFS_KEY, queueSeedProof, SEED_SETTLE_TIMEOUT_MS } from '../src/online/seed-rewards.js';
import { SEED_RETRY_DELAYS_MS, settlePendingSeeds, settleQueuedProof, settleSeedProof } from '../src/online/seed-settle.js';
import { PLANET_TEACH } from '../src/online/seed-icon.js';
import { FINAL_LESSON } from '../src/lessons/final.js';
import { settledSeedsMessage } from '../src/ui/seed-reveal.js';
import { mainSource } from './helpers/main-source.js';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const main = mainSource();
const html = read('../index.html');

// The Seeds queue, driven for real: a memory store, a fake server, the product's own flush.
const storage = (): KeyValue => {
  const data = new Map<string, string>();
  return { get: (key) => data.get(key) ?? null, set: (key, value) => { data.set(key, value); }, remove: (key) => { data.delete(key); } };
};
const proof = (levelId: string) => ({ kind: 'campaign' as const, levelId, actions: [], botVersion: 'audit' });
const queued = (store: KeyValue) => (JSON.parse(store.get(PENDING_SEED_PROOFS_KEY) ?? '[]') as { levelId: string }[]).map((p) => p.levelId);
const clientOf = (submitSeedProof: (...args: never[]) => unknown) => ({ submitSeedProof }) as unknown as DuelClient;
const paid = (awarded: number) => ({
  awarded, reason: null, replayed: false,
  wallet: { balance: awarded, lifetimeEarned: awarded, lifetimeSpent: 0, worldInvitationSeen: false },
});
const refuse = (message: string, status = 400) => new DuelError('INVALID_REQUEST', message, status);

afterEach(() => { vi.useRealTimers(); });

describe('the final lesson pays Seeds', () => {
  it('a level 10 win sends its replay as `lesson-10`; levels 1-9 send nothing', () => {
    expect(FINAL_LESSON.id).toBe('lesson-10');
    // (`lessonNow`, `session`, `campaignLevel` and `tutorialReplay` are main.ts's live state; code
    // moved to web/src/app/ reads them as `app.<name>`)
    expect(main).toMatch(/const finalLessonWon = (?:app\.)?lessonNow\?\.level === FINAL_LESSON\.level && p\.after\.result\.winner === HUMAN;/);
    expect(main).toMatch(/levelId: FINAL_LESSON\.id, actions: \[\.\.\.(?:app\.)?session\.log\]/);
    expect(main).toMatch(/campaignLevel && !(?:app\.)?lessonNow && !(?:app\.)?tutorialReplay && p\.after\.result\.winner === HUMAN/);
    expect(main).toMatch(/if \(taught && taught\.level !== FINAL_LESSON\.level\) (?:app\.)?seedRewardMessage = '';/);
  });
  it('a proof sent before the server knows the lesson is kept, not thrown away', async () => {
    // A server not yet redeployed with the lesson's verifier answers 400 "not available". That
    // proof is KEPT (and not reported as refused), so the 100 Seeds land once the server knows it.
    const store = storage(); queueSeedProof(store, proof(FINAL_LESSON.id));
    const old = vi.fn(async () => { throw refuse('Lesson not available'); });
    const first = await flushSeedProofs(store, clientOf(old), 'account');
    expect(first).toEqual({ awards: [], refused: [] });
    expect(queued(store)).toEqual(['lesson-10']);
    // One ask per pass: a kept proof is not hammered at the same server.
    expect(old).toHaveBeenCalledTimes(1);
    // The redeployed server then pays the very same proof.
    const redeployed = vi.fn(async () => paid(100));
    const second = await flushSeedProofs(store, clientOf(redeployed), 'account');
    expect(second.awards.map((a) => [a.key, a.reward.awarded])).toEqual([['campaign:lesson-10', 100]]);
    expect(queued(store)).toEqual([]);
  });
  it('only that one answer keeps a proof: any other 400 is final, for lessons and levels alike', async () => {
    // The keep is narrow on all three counts: a `lesson-` proof, a 400, and "not available".
    const cases: { levelId: string; error: DuelError; kept: boolean }[] = [
      { levelId: 'lesson-10', error: refuse('LESSON NOT AVAILABLE on this server'), kept: true },
      { levelId: 'lesson-10', error: refuse('Invalid replay'), kept: false },
      { levelId: 'c1-1', error: refuse('Level not available'), kept: false },
    ];
    for (const c of cases) {
      const store = storage(); queueSeedProof(store, proof(c.levelId));
      const result = await flushSeedProofs(store, clientOf(async () => { throw c.error; }), 'account');
      expect(queued(store), `${c.levelId}: ${c.error.message}`).toEqual(c.kept ? [c.levelId] : []);
      expect(result.refused.map((r) => r.key)).toEqual(c.kept ? [] : [`campaign:${c.levelId}`]);
    }
  });
  it('a receipt paid before never shows a second +N', () => {
    expect(settledSeedsMessage({ awarded: 100, reason: null, replayed: true })).toBe('');
    expect(settledSeedsMessage({ awarded: 100, reason: null, replayed: false })).toBe('+100 Seeds');
    expect(main).toMatch(/seedRewardMessage = settledSeedsMessage\(report\.reward\);/);
  });
});

describe('the card never rests on "Seeds pending verification" (owner report, 2026-10-25)', () => {
  // OWNER RULE CHANGE (2026-11-17: Seeds "as instant as possible"): a queued proof no longer paints
  // nothing until it is answered. It paints the FORECAST — the server's own rule run on this device
  // (logic/seed-forecast.ts) — and the receipt confirms or corrects it. "Pending" stays banned.
  it('the string is gone from the product, and a queued proof paints its forecast, never "pending"', () => {
    expect(main).not.toContain('Seeds pending verification');
    expect(reveals()).not.toContain('Seeds pending verification');
    const queued = main.slice(main.indexOf('if (proof) {'), main.indexOf('if (proof) {') + 1400);
    expect(queued).toContain('queueSeedProof(store, proof);');
    expect(queued).toMatch(/seedRewardMessage = forecast > 0 \? `\+\$\{forecast\} Seeds` : '';/);
    expect(queued).toContain('settleSeedsForCard(key, forecast);');
  });

  it('the settle does not depend on the online lobby having mounted', async () => {
    // The old call was `onlineLobbyCtl?.syncSeedRewards()`. Optional chaining on a module that had
    // not loaded silently did NOTHING, and the card stayed on "pending" for the session.
    expect(main).not.toMatch(/onlineLobbyCtl\?\.syncSeedRewards/);
    // The settle owns its own client + identity, so it runs from the finish of a game regardless:
    // given only a connection (no lobby, no screen), it sends the queued proof as this device's player.
    expect(typeof settleSeedProof).toBe('function');
    const store = storage(); queueSeedProof(store, proof('lesson-10'));
    const submit = vi.fn(async (..._args: unknown[]) => paid(100));
    const player = { token: 'device-token', playerId: 'p1', displayName: null, kind: 'guest' as const };
    const identity = { ensure: async () => ({ ok: true, identity: player }), recover: vi.fn(), peek: () => player };
    const result = await settlePendingSeeds(undefined, () => ({
      api: 'https://duel.test/functions/v1/duel', storage: store, client: clientOf(submit), identity: identity as never,
    }));
    expect(submit.mock.calls.map((call) => [call[0], call[1]])).toEqual([['device-token', { levelId: 'lesson-10' }]]);
    expect(result.awards.map((a) => a.key)).toEqual(['campaign:lesson-10']);
    expect(queued(store)).toEqual([]);
  });

  it('a bounded deadline and retry exist, so a hung request is a retry, not a wedge', async () => {
    vi.useFakeTimers();
    expect(SEED_SETTLE_TIMEOUT_MS).toBe(5_000);
    const store = storage(); queueSeedProof(store, proof('lesson-10'));
    // A fetch that never settles: a backgrounded mobile tab, a captive connection.
    const hung = vi.fn((..._args: unknown[]) => new Promise<never>(() => undefined));
    let ended: unknown = null;
    const pass = flushSeedProofs(store, clientOf(hung), 'account').then((result) => { ended = result; return result; });
    const signal = () => (hung.mock.calls[0]![4] as { signal?: AbortSignal }).signal!;
    await vi.advanceTimersByTimeAsync(SEED_SETTLE_TIMEOUT_MS - 1);
    // One tick short of the deadline the request is still allowed to answer.
    expect(ended).toBeNull();
    expect(signal().aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    // At the deadline the transport is ABORTED (the connection is freed) and the pass ENDS.
    expect(signal().aborted).toBe(true);
    expect(await pass).toEqual({ awards: [], refused: [] });
    expect(vi.getTimerCount()).toBe(0);
    // Nothing was thrown away, and the next pass is a fresh one (no dead promise handed back).
    expect(queued(store)).toEqual(['lesson-10']);
    const back = vi.fn(async () => paid(100));
    expect((await flushSeedProofs(store, clientOf(back), 'account')).awards.map((a) => a.key)).toEqual(['campaign:lesson-10']);
    expect(queued(store)).toEqual([]);
  });

  it('the finish card retries a bounded number of times, then says "deferred" or "unverified"', async () => {
    // The product's own backoff, with the waits recorded instead of slept.
    const run = async (flush: () => Promise<{ awards: never[]; refused: never[]; unavailable?: { reason: 'identity'; message: string } }>) => {
      const sleeps: number[] = []; let attempts = 0;
      const report = await settleQueuedProof('campaign:lesson-10', {
        flush: () => { attempts += 1; return flush(); },
        sleep: async (ms) => { sleeps.push(ms); },
      });
      return { report, sleeps, attempts };
    };
    // A dead line: one attempt, then one more per backoff step, then the honest "deferred".
    const dead = await run(async () => ({ awards: [], refused: [] }));
    expect(dead.report).toEqual({ kind: 'deferred' });
    expect(dead.sleeps).toEqual([...SEED_RETRY_DELAYS_MS]);
    expect(dead.attempts).toBe(SEED_RETRY_DELAYS_MS.length + 1);
    expect(SEED_RETRY_DELAYS_MS.length).toBeGreaterThan(0);
    // A pass that throws is a retry too, never a rejection the card has to catch.
    const thrown = await run(async () => { throw new Error('offline'); });
    expect(thrown.report).toEqual({ kind: 'deferred' });
    expect(thrown.attempts).toBe(SEED_RETRY_DELAYS_MS.length + 1);
    // No identity on this device: said out loud, after the same bounded retries.
    const blocked = await run(async () => ({ awards: [], refused: [], unavailable: { reason: 'identity', message: 'No guest.' } }));
    expect(blocked.report).toEqual({ kind: 'unverified', message: 'No guest.' });
    expect(blocked.attempts).toBe(SEED_RETRY_DELAYS_MS.length + 1);
  });
});

/** The reveal module's own source, so "the string is gone" covers the paint path too. */
function reveals(): string {
  return read('../src/ui/seed-reveal.ts');
}

describe('the won level 10 card explains THE PLANET in situ', () => {
  it('keeps the two-line explanation on the card, over the live map (owner brief, 2026-11-11)', () => {
    expect(PLANET_TEACH.title).toBe('THE PLANET');
    expect(PLANET_TEACH.lines).toHaveLength(2);
    expect(PLANET_TEACH.lines.join(' ')).toMatch(/season/);
    expect(PLANET_TEACH.lines.join(' ')).toMatch(/prizes/);
    expect(html).toContain('<div id="go-world-teach" class="go-world-teach" hidden></div>');
    // (2026-11-12: through the card's window choice, which shows the planet on a win with a tile's price.)
    expect(main).toMatch(/syncFinishWindow\(planetCard, won && !lesson, !!taught && taught\.level === FINAL_LESSON\.level && won, finishResult\.harvest\);/);
    // The separate lesson window is gone: it covered the map it was describing.
    expect(html).not.toContain('go-territory');
    expect(main).not.toMatch(/go-territory|PLANET_INTRO|planetIntro/);
  });
});
