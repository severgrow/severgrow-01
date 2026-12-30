// TWO PLAYERS ON A TERRIBLE LINE (2026-12-30). The page's own online code (driver, sync, retries, draft) plays
// whole matches against the real server code, over a line that loses requests, loses ANSWERS after the server
// has acted, sends things twice, answers late, says 503 and sometimes never answers at all. What must hold:
// the match always ends, both players see exactly the server's board, and each sees every move of the other
// once, in order, and never their own again.
//   BAD_LINE_GAMES=200 BAD_LINE_FROM=1000 npx vitest run web/tests/online-bad-line.test.ts
import { afterEach, expect, it, vi } from 'vitest';
import { mulberry32, viewFor } from '../../src/engine/index.js';
import type { Action, Event, Player } from '../../src/engine/index.js';
import { DuelClient } from '../../server/src/client.js';
import type { FetchLike, KeyValue } from '../../server/src/client.js';
import { createFetchApp } from '../../server/src/fetch-app.js';
import { MatchService } from '../../server/src/service.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import { serverTestConfig } from '../../server/tests/live-harness.js';
import { createFakeChannel, createOnlineDriver } from '../src/online/index.js';

afterEach(() => vi.useRealTimers());
const GAMES = Number(process.env.BAD_LINE_GAMES ?? 24), FROM = Number(process.env.BAD_LINE_FROM ?? 1);
const mem = (): KeyValue => { const m = new Map<string, string>(); return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) }; };
/** What one player did, as the other is shown it. */
const moves = (events: readonly Event[], by: Player) =>
  events.filter((e) => 'player' in e && e.player === by && ['Draw', 'Bloom', 'Sprout', 'FruitCard', 'MegaBomb', 'Discard'].includes(e.t)).map((e) => JSON.stringify(e));

const playOne = async (seed: number, trouble: number, reloads: boolean) => {
  const rnd = mulberry32(seed), chance = (p: number) => rnd() < p, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const storage = new MemoryStorage(), channels = [createFakeChannel(), createFakeChannel()];
  const broadcaster = { publish: async (matchId: string, ping: { revision: number; status: string }) => {
    for (const c of channels) if (!chance(trouble)) setTimeout(() => c.emitPing(matchId, ping), rnd() * 800);
  } };
  const config = serverTestConfig();
  const service = new MatchService({ storage, config, broadcaster, now: () => Date.now() });
  const app = createFetchApp({ service, config });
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
    const blitz = chance(0.5);
    for (let step = 0; step < 4000; step++) {
      // the page shows what arrived, then lets the player move
      if (driver.pendingEvents().length) { show(driver.pendingEvents()); driver.skipCatchUp(); }
      const s = driver.snapshot();
      if (s.status === 'finished') break;
      if (reloads && chance(0.02)) { driver.stop(); driver = await open(); continue; }
      const mine = s.view.actor === s.seat && s.serverPhase !== 'GAME_OVER';
      if (!mine || !s.legal.length) { await wait(150 + rnd() * 400); continue; }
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
  return { a, b, truth, all, counted };
};

it.each([['ordinary phones', 0.03, false], ['a train in a tunnel', 0.25, false], ['and pages reloaded in the middle', 0.15, true]] as const)('%s', async (_name, trouble, reloads) => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  const total: Record<string, number> = {};
  for (let g = 0; g < Math.max(1, Math.round(GAMES / 3)); g++) {
    const seed = FROM + g, run = playOne(seed, trouble, reloads);
    let done = false; void run.finally(() => { done = true; }).catch(() => undefined);
    for (let i = 0; i < 200_000 && !done; i++) await vi.advanceTimersByTimeAsync(250);
    expect(done, `game ${seed} never ended`).toBe(true);
    const { a, b, truth, all, counted } = await run;
    for (const [k, n] of Object.entries(counted)) total[k] = (total[k] ?? 0) + n;
    for (const [i, me] of [a, b].entries()) {
      const s = i as Player, them = (1 - i) as Player;
      expect(me.last.status, `game ${seed} seat ${s}`).toBe('finished');
      expect(me.last.view, `game ${seed} seat ${s}: the board`).toEqual(viewFor(truth.state, s));
      if (reloads) continue; // a page opened again shows the last turn once more, on purpose
      const from = moves(me.shown, them), all2 = moves(all[s]!, them);
      expect(from, `game ${seed} seat ${s}: the other's moves`).toEqual(all2);
      expect(me.again, `game ${seed} seat ${s}: my own moves again`).toBeLessThanOrEqual(me.refused);
    }
  }
  if (process.env.BAD_LINE_GAMES) console.log(_name, JSON.stringify(total));
}, 600_000);
