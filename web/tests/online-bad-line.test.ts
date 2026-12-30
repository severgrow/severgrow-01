// TWO PLAYERS ON A TERRIBLE LINE (2026-12-30). The page's own online code (driver, sync, retries, draft) plays
// whole matches against the real server code, over a line that loses requests, loses ANSWERS after the server
// has acted, sends things twice, answers late, says 503 and sometimes never answers at all. What must hold:
// the match always ends, both players see exactly the server's board, and each sees every move of the other
// once, in order, and never their own again.
//   BAD_LINE_GAMES=200 BAD_LINE_FROM=1000 npx vitest run web/tests/online-bad-line.test.ts
import { writeSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { mulberry32, viewFor } from '../../src/engine/index.js';
import type { Action, Event, Player } from '../../src/engine/index.js';
import { DuelClient } from '../../server/src/client.js';
import type { FetchLike, KeyValue } from '../../server/src/client.js';
import { createFetchApp } from '../../server/src/fetch-app.js';
import { MatchService } from '../../server/src/service.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import { createLiveRuntime } from '../../server/src/live/runtime.js';
import { DEFAULT_LIVE_CONFIG } from '../../server/src/live/config.js';
import { MemoryLiveStore } from '../../server/src/live/memory.js';
import { RecordingNotifier } from '../../server/src/live/notifier.js';
import { serverTestConfig } from '../../server/tests/live-harness.js';
import { createFakeChannel, createOnlineDriver } from '../src/online/index.js';
import { createLiveApi } from '../src/online/live/api.js';

afterEach(() => vi.useRealTimers());
const GAMES = Number(process.env.BAD_LINE_GAMES ?? 24), FROM = Number(process.env.BAD_LINE_FROM ?? 1);
const mem = (): KeyValue => { const m = new Map<string, string>(); return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) }; };
/** What one player did, as the other is shown it. */
const moves = (events: readonly Event[], by: Player) =>
  events.filter((e) => 'player' in e && e.player === by && ['Draw', 'Bloom', 'Sprout', 'FruitCard', 'MegaBomb', 'Discard'].includes(e.t)).map((e) => JSON.stringify(e));

const playOne = async (seed: number, trouble: number, reloads: boolean, realTime: boolean) => {
  const rnd = mulberry32(seed), chance = (p: number) => rnd() < p, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const storage = new MemoryStorage(), channels = [createFakeChannel(), createFakeChannel()];
  const broadcaster = { publish: async (matchId: string, ping: { revision: number; status: string }) => {
    for (const c of channels) if (!chance(trouble)) setTimeout(() => c.emitPing(matchId, ping), rnd() * 800);
  } };
  const config = serverTestConfig();
  const now = () => Date.now();
  const rt = createLiveRuntime({ storage, live: new MemoryLiveStore(storage), server: config, config: DEFAULT_LIVE_CONFIG, now, notifier: new RecordingNotifier(), broadcaster });
  const service = new MatchService({ storage: rt.storage, config, broadcaster, now });
  const app = createFetchApp({ service, config, live: rt.router(service) });
  const counted: Record<string, number> = {};
  const line = (bad: () => boolean): FetchLike => async (url, init) => {
    const ask = async () => { const r = await app(new Request(url, { method: init.method, headers: init.headers, ...(init.body ? { body: init.body } : {}) })); const body = await r.json(); return { status: r.status, ok: r.ok, json: async () => body }; };
    const hit = (what: string) => { counted[what] = (counted[what] ?? 0) + 1; };
    await wait(20 + rnd() * (bad() ? 1500 : 150));
    if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (!bad()) return ask();
    const kind = Math.floor(rnd() * 6);
    if (kind === 0) { hit('lost'); throw new TypeError('Failed to fetch'); }
    if (kind === 1) { hit('answer lost'); await ask(); throw new TypeError('Failed to fetch'); }
    if (kind === 2) { hit('sent twice'); const [first] = await Promise.all([ask(), wait(rnd() * 400).then(ask)]); return first; }
    if (kind === 3) { hit('503'); return { status: 503, ok: false, json: async () => ({ ok: false, code: 'HTTP_ERROR', message: '' }) }; }
    if (kind === 4) { hit('late'); const r = await ask(); await wait(2000 + rnd() * 4000); return r; }
    hit('never'); await ask();
    return new Promise((_ok, no) => { if (init.signal) init.signal.addEventListener('abort', () => no(new DOMException('Aborted', 'AbortError'))); else setTimeout(() => no(new TypeError('gone')), 60_000); });
  };
  let troubled = false;
  const guests = await Promise.all([service.createGuest(), service.createGuest()].map(async (g) => { const { token, player } = await g; return { token, player: (await storage.playerById(player.id))! }; }));
  const made = await service.createMatch(guests[0]!.player);
  await service.joinMatch(guests[1]!.player, made.match.inviteCode!);
  const matchId = made.match.matchId;
  if (realTime) {
    for (const g of guests) await rt.service.presence(g.player, 'idle', null);
    await rt.service.accept(guests[1]!.player, (await rt.service.challenge(guests[0]!.player, matchId, 'live')).challenge.id);
  }
  troubled = true;

  const seat = async (i: 0 | 1) => {
    const client = new DuelClient({ baseUrl: 'http://api', storage: mem(), fetch: line(() => troubled && chance(trouble)), retryDelaysMs: [0, 0] });
    const token = guests[i]!.token, shown: Event[] = [];
    let refused = 0; // moves the page was told had not gone through; one of them may have landed all the same
    let again = 0; // how often moves of my own were shown to me
    const show = (events: readonly Event[]) => { shown.push(...events); if (moves(events, i).some((m) => !m.includes('"Discard"'))) again++; };
    const open = async () => {
      let initial; while (!initial) initial = await client.openView(token, matchId).then((r) => r.player, () => wait(500).then(() => undefined));
      const d = createOnlineDriver({ client, token, matchId, channel: channels[i]!.channel, initial, isVisible: () => true, isOnline: () => true });
      void d.start(); return d;
    };
    let driver = await open();
    const blitz = realTime || chance(0.5);
    if (realTime) void (async () => {
      // The page's own heartbeat and its once-a-second read of the clock (web/src/online/live/mount.ts).
      const live = createLiveApi({ baseUrl: 'http://api', token: () => token, fetch: line(() => chance(trouble)) });
      for (let n = 0; driver.snapshot().status !== 'finished' && n < 5000; n++) {
        if (n % 15 === 0) void live.presence('in_live', matchId).catch(() => undefined);
        await live.status(matchId).catch(() => undefined);
        await wait(1000);
      }
    })();
    for (let step = 0; step < 4000; step++) {
      // the page shows what arrived, then lets the player move
      if (driver.pendingEvents().length) { show(driver.pendingEvents()); driver.skipCatchUp(); }
      const s = driver.snapshot();
      if (s.status === 'finished') break;
      if (reloads && chance(0.02)) { driver.stop(); driver = await open(); continue; }
      const mine = s.view.actor === s.seat && s.serverPhase !== 'GAME_OVER';
      if (!mine || !s.legal.length) { await wait(150 + rnd() * 400); continue; }
      if (realTime && chance(0.02)) await wait(rnd() * 60_000); // looked away: the clock may play for them
      const draw = s.legal.filter((a) => a.t === 'Draw');
      if (draw.length) { if (!(await driver.draw(draw[Math.floor(rnd() * draw.length)]!)).ok) refused++; await wait(rnd() * 200); continue; }
      const end = s.legal.filter((a) => a.t === 'EndAct' || a.t === 'Discard'), grow = s.legal.filter((a) => !(end as Action[]).includes(a));
      if (grow.length && (chance(0.6) || !end.length)) {
        const a = grow[Math.floor(rnd() * grow.length)]!;
        if (blitz) { if (!(await driver.commitNow(a)).ok) refused++; } else driver.draftPlay(a);
      } else if (blitz) { if (!(await driver.commitNow(end[Math.floor(rnd() * end.length)]!)).ok) refused++; }
      else { const last = end[Math.floor(rnd() * end.length)]!; if (!(await driver.throwTurn(last)).ok) refused++; }
      await wait(rnd() * 300);
    }
    show(driver.pendingEvents());
    const last = driver.snapshot(); driver.stop();
    return { shown, last, refused, again };
  };
  const [a, b] = await Promise.all([seat(0), seat(1)]);
  const truth = (await storage.matchById(matchId))!;
  // Each player's own history: a card the other drew face down stays secret in it.
  const all = [(await service.viewPayload(guests[0]!.player, matchId)).events, (await service.viewPayload(guests[1]!.player, matchId)).events];
  // Turns the server played for someone whose clock ran out are news to them as well.
  const played = [0, 0], seen = new Set<string>();
  for (const m of await storage.movesOf(matchId, 0)) { const id = m.requestId.split('#')[0]!; if (id.startsWith('live-auto-') && !seen.has(id)) { seen.add(id); played[m.seat]!++; } }
  return { a, b, truth, all, counted, played };
};

it.each([['ordinary phones', 0.03, false, false], ['a train in a tunnel', 0.25, false, false], ['and pages reloaded in the middle', 0.15, true, false], ['real time, the clock running', 0.1, false, true]] as const)('%s', async (_name, trouble, reloads, realTime) => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  const total: Record<string, number> = {};
  for (let g = 0; g < Math.max(1, Math.round(GAMES / 4)); g++) {
    const seed = FROM + g, run = playOne(seed, trouble, reloads, realTime);
    let done = false; void run.finally(() => { done = true; }).catch(() => undefined);
    for (let i = 0; i < 200_000 && !done; i++) await vi.advanceTimersByTimeAsync(250);
    expect(done, `game ${seed} never ended`).toBe(true);
    const { a, b, truth, all, counted, played } = await run;
    if (realTime) { total.played = (total.played ?? 0) + played[0]! + played[1]!; const why = String(truth.result?.reason); total[why] = (total[why] ?? 0) + 1; }
    for (const [k, n] of Object.entries(counted)) total[k] = (total[k] ?? 0) + n;
    for (const [i, me] of [a, b].entries()) {
      const s = i as Player, them = (1 - i) as Player;
      expect(me.last.status, `game ${seed} seat ${s}`).toBe('finished');
      expect(me.last.view, `game ${seed} seat ${s}: the board`).toEqual(viewFor(truth.state, s));
      if (reloads) continue; // a page opened again shows the last turn once more, on purpose
      const from = moves(me.shown, them), all2 = moves(all[s]!, them);
      expect(from, `game ${seed} seat ${s}: the other's moves`).toEqual(all2);
      expect(me.again, `game ${seed} seat ${s}: my own moves again`).toBeLessThanOrEqual(me.refused + played[s]!);
    }
  }
  if (process.env.BAD_LINE_GAMES) writeSync(2, `${_name} ${JSON.stringify(total)}\n`);
}, 600_000);
