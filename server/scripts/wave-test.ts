/**
 * WAVE TEST (launch readiness, 2026-11-23): what a Reddit wave does to the REAL server.
 *
 * Simulates N fresh visitors at a steady rate, all from THIS machine (one network, one IP, like a
 * campus or a mobile carrier's shared address). Each visitor does what a fresh page does on arrival:
 * create a guest (marked as test traffic, `players.is_test`), say it is here (presence), read its
 * challenges, the Planet map and the global chat. Nothing is written beyond the guest itself.
 *
 * Prints per-request latency (median / p95 / max), every non-2xx answer by status and code, and the
 * ids of every guest it created, to a JSON file, so they can be deleted afterwards.
 *
 *   FUTASAKU_REAL_PROJECT=1 npx tsx server/scripts/wave-test.ts   # 300 visitors over 15 minutes
 *   FUTASAKU_REAL_PROJECT=1 WAVE_N=60 WAVE_MINUTES=2 WAVE_BURST=10 npx tsx server/scripts/wave-test.ts
 *
 * WAVE_BURST: visitors arriving at the same instant each step (default 1 = an even trickle).
 */
import { writeFileSync } from 'node:fs';
import { requireLocalOrRealProjectOptIn } from './real-project-guard.js';

const BASE = process.env.WAVE_API ?? 'https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel';
const N = Number(process.env.WAVE_N ?? 300);
const MINUTES = Number(process.env.WAVE_MINUTES ?? 15);
const BURST = Math.max(1, Number(process.env.WAVE_BURST ?? 1));
const OUT = process.env.WAVE_OUT ?? 'wave-result.json';
// Real traffic against the real project: only on purpose (FUTASAKU_REAL_PROJECT=1).
requireLocalOrRealProjectOptIn('server/scripts/wave-test.ts', BASE);
const Q = '?forceFunctionRegion=eu-west-1';
const HEADERS = { 'content-type': 'application/json', origin: 'https://www.futasaku.com', 'x-futasaku-client-version': '0.5.0' };

type Hit = { path: string; status: number; ms: number; code?: string };
const hits: Hit[] = [];
const guests: string[] = [];

const call = async (method: string, path: string, token?: string, body?: unknown, extra: Record<string, string> = {}): Promise<{ status: number; json: Record<string, unknown> | null }> => {
  const started = performance.now();
  let status = 0;
  let json: Record<string, unknown> | null = null;
  try {
    const res = await fetch(`${BASE}${path}${Q}`, {
      method,
      headers: { ...HEADERS, ...extra, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
    status = res.status;
    json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  } catch {
    status = 0; // timeout or network failure
  }
  hits.push({ path: `${method} ${path}`, status, ms: Math.round(performance.now() - started), ...(json && typeof json.code === 'string' ? { code: json.code } : {}) });
  return { status, json };
};

const visitor = async (): Promise<void> => {
  const g = await call('POST', '/v1/guests', undefined, {}, { 'x-futasaku-traffic': 'test' });
  const player = g.json?.player as { id?: string } | undefined;
  const token = g.json?.token as string | undefined;
  if (player?.id) guests.push(player.id);
  if (!token) return;
  await Promise.all([
    call('POST', '/v1/players/me/presence', token, { status: 'idle' }),
    call('GET', '/v1/players/me/challenges', token),
    call('GET', '/v1/world', token),
    call('GET', '/v1/territory/chat', token),
  ]);
};

const pct = (xs: number[], p: number) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))]! : 0);
const summary = () => {
  const by = new Map<string, Hit[]>();
  for (const h of hits) by.set(h.path, [...(by.get(h.path) ?? []), h]);
  const rows = [...by].map(([path, hs]) => {
    const ok = hs.filter((h) => h.status >= 200 && h.status < 300).map((h) => h.ms).sort((a, b) => a - b);
    const bad = new Map<string, number>();
    for (const h of hs) if (!(h.status >= 200 && h.status < 300)) bad.set(`${h.status}${h.code ? ` ${h.code}` : ''}`, (bad.get(`${h.status}${h.code ? ` ${h.code}` : ''}`) ?? 0) + 1);
    return { path, n: hs.length, ok: ok.length, median: pct(ok, 50), p95: pct(ok, 95), max: ok.at(-1) ?? 0, failures: Object.fromEntries(bad) };
  });
  return rows;
};

const steps = Math.ceil(N / BURST);
const gapMs = (MINUTES * 60_000) / steps;
const started = Date.now();
const running: Promise<void>[] = [];
let firstRefusal: number | null = null;
for (let i = 0; i < steps; i++) {
  const due = started + i * gapMs;
  const wait = due - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  for (let k = 0; k < BURST && i * BURST + k < N; k++) running.push(visitor());
  if (firstRefusal === null) {
    const refused = hits.findIndex((h) => h.path === 'POST /v1/guests' && h.status === 429);
    if (refused >= 0) firstRefusal = hits.slice(0, refused + 1).filter((h) => h.path === 'POST /v1/guests').length;
  }
  if ((i + 1) % 20 === 0) console.log(`${new Date().toISOString().slice(11, 19)} visitors started: ${Math.min(N, (i + 1) * BURST)}, guests created: ${guests.length}`);
}
await Promise.all(running);
const result = { base: BASE, n: N, minutes: MINUTES, burst: BURST, tookS: Math.round((Date.now() - started) / 1000), guestsCreated: guests.length, firstGuestRefusalAt: firstRefusal, rows: summary(), guests };
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.table(result.rows.map((r) => ({ ...r, failures: JSON.stringify(r.failures) })));
console.log(`guests created: ${guests.length} of ${N}; first guest refused at visitor #${firstRefusal ?? '-'}; ids in ${OUT}`);
