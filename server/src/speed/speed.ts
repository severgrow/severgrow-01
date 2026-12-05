// ANONYMOUS SPEED REPORTS (owner, 2026-12-05): how the game feels on real phones.
//
// A phone posts one small note when the game goes out of view (web/src/logic/speed-report.ts): how a
// stretch of play felt (taps, the typical worst tap, freezes, start-up), the release and a coarse
// kind of device. It arrives as plain text from navigator.sendBeacon, without a token. The server:
//   * keeps ONLY the fields it knows, each in the range it can have, every label reduced to plain
//     letters — never a player, never the IP address (used for the hourly flood limit only, like
//     every other counter), never the browser string;
//   * refuses junk with stable codes, and floods per address;
//   * deletes rows after 90 days (migration 0038, a nightly job);
//   * gives the admin page a summary per release (shapeSpeed).
// Its own router and store, like feedback: nothing in the match pipeline changes.
import { pickClientIp } from '../client-ip.js';
import { ApiError } from '../errors.js';
import { newId } from '../ids.js';
import type { PgPool } from '../storage/postgres.js';
import type { Storage } from '../storage/types.js';

export const SPEED_LIMITS = { perIpPerHour: 30, maxBytes: 8 * 1024 } as const;
export const SPEED_SUMMARY_DAYS = 7;
const DAY_MS = 86_400_000;

type Os = 'ios' | 'android' | 'mac' | 'windows' | 'linux' | 'other';
type Engine = 'webkit' | 'blink' | 'gecko' | 'other';
type Form = 'phone' | 'tablet' | 'desktop' | 'other';
type Site = 'live' | 'test' | 'other';

export type SpeedReport = {
  v: 1;
  build: string | null;
  channel: string;
  site: Site;
  part: number;
  seconds: number;
  device: { os: Os; osVersion: number | null; engine: Engine; form: Form; dpr: number | null; cores: number | null; memory: number | null; homeApp: boolean };
  inputs: number;
  inp: number | null;
  worst: { ms: number; name: string; target: string; delay: number; work: number; paint: number } | null;
  slowInputs: number;
  slowTargets: string[];
  freezes: number | null;
  worstFreeze: { ms: number; blocking: number; script: string | null } | null;
  startup: Partial<Record<'ready' | 'painted' | 'visible', number>>;
};

export type SpeedRow = { id: string; createdAt: number; site: Site; build: string | null; report: SpeedReport };

export type SpeedStore = {
  insert(row: SpeedRow): Promise<void>;
  /** Rows created at or after `since`, newest first, at most `limit`. */
  since(since: number, limit: number): Promise<SpeedRow[]>;
};

export class MemorySpeedStore implements SpeedStore {
  readonly rows: SpeedRow[] = [];
  async insert(row: SpeedRow): Promise<void> {
    this.rows.push(structuredClone(row));
  }
  async since(since: number, limit: number): Promise<SpeedRow[]> {
    return this.rows.filter((r) => r.createdAt >= since).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit).map((r) => structuredClone(r));
  }
}

export const postgresSpeedStore = (pool: PgPool): SpeedStore => ({
  async insert(r) {
    await pool.query('insert into speed_reports (id, created_at, site, build, report) values ($1,$2,$3,$4,$5)', [
      r.id, r.createdAt, r.site, r.build, JSON.stringify(r.report),
    ]);
  },
  async since(since, limit) {
    const { rows } = await pool.query(
      'select id, created_at, site, build, report from speed_reports where created_at >= $1 order by created_at desc limit $2',
      [since, limit],
    );
    return rows.map((row) => ({
      id: String(row.id),
      createdAt: Number(row.created_at),
      site: String(row.site) as Site,
      build: row.build == null ? null : String(row.build),
      report: (typeof row.report === 'string' ? JSON.parse(row.report) : row.report) as SpeedReport,
    }));
  },
});

// ---------------------------------------------------------------- cleaning

const rec = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const int = (v: unknown, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0);
const intOrNull = (v: unknown, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? int(v, max) : null);
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
/** A label as the phone builds it: `#id`, `card`, `tag.class` — reduced to those characters. */
const label = (v: unknown, max = 40): string => (typeof v === 'string' ? v.replace(/[^A-Za-z0-9_#.-]/g, '').slice(0, max) : '');
const MS = 60_000;

export const cleanSpeedReport = (body: unknown): SpeedReport | null => {
  const b = rec(body);
  if (!b || b.v !== 1) return null;
  const d = rec(b.device) ?? {};
  const w = rec(b.worst);
  const f = rec(b.worstFreeze);
  const st = rec(b.startup) ?? {};
  const startup: SpeedReport['startup'] = {};
  for (const k of ['ready', 'painted', 'visible'] as const) if (typeof st[k] === 'number') startup[k] = int(st[k], 120_000);
  const dpr = typeof d.dpr === 'number' && Number.isFinite(d.dpr) ? Math.min(5, Math.max(0.5, Math.round(d.dpr * 10) / 10)) : null;
  const osVersion = typeof d.osVersion === 'number' && Number.isFinite(d.osVersion) && d.osVersion >= 0 && d.osVersion < 100 ? Math.round(d.osVersion) : null;
  return {
    v: 1,
    build: typeof b.build === 'string' ? b.build.replace(/[^A-Za-z0-9_./-]/g, '').slice(0, 120) || null : null,
    channel: typeof b.channel === 'string' ? b.channel.replace(/[^a-z0-9-]/g, '').slice(0, 20) : '',
    site: pick(b.site, ['live', 'test', 'other'] as const, 'other'),
    part: Math.max(1, int(b.part, 20)),
    seconds: int(b.seconds, 86_400),
    device: {
      os: pick(d.os, ['ios', 'android', 'mac', 'windows', 'linux', 'other'] as const, 'other'),
      osVersion,
      engine: pick(d.engine, ['webkit', 'blink', 'gecko'] as const, 'other'),
      form: pick(d.form, ['phone', 'tablet', 'desktop'] as const, 'other'),
      dpr,
      cores: typeof d.cores === 'number' ? Math.max(1, int(d.cores, 16)) : null,
      memory: typeof d.memory === 'number' && Number.isFinite(d.memory) ? Math.min(64, Math.max(0, d.memory)) : null,
      homeApp: d.homeApp === true,
    },
    inputs: int(b.inputs, 100_000),
    inp: intOrNull(b.inp, MS),
    worst: w ? { ms: int(w.ms, MS), name: typeof w.name === 'string' ? w.name.replace(/[^a-z]/g, '').slice(0, 20) : '', target: label(w.target), delay: int(w.delay, MS), work: int(w.work, MS), paint: int(w.paint, MS) } : null,
    slowInputs: int(b.slowInputs, 100_000),
    slowTargets: Array.isArray(b.slowTargets) ? b.slowTargets.slice(0, 3).map((t) => label(t)).filter(Boolean) : [],
    freezes: intOrNull(b.freezes, 100_000),
    worstFreeze: f ? { ms: int(f.ms, MS), blocking: int(f.blocking, MS), script: typeof f.script === 'string' ? f.script.replace(/[^A-Za-z0-9_.$ -]/g, '').slice(0, 60) || null : null } : null,
    startup,
  };
};

// ---------------------------------------------------------------- the route

export type SpeedRouter = (req: Request, path: string) => Promise<{ status: number; body: unknown } | null>;

export const createSpeedRouter = (deps: { store: SpeedStore; storage: Storage; now: () => number; perIpPerHour?: number }): SpeedRouter => {
  const perHour = deps.perIpPerHour ?? SPEED_LIMITS.perIpPerHour;
  return async (req, path) => {
    if (req.method !== 'POST' || path !== '/v1/speed') return null;
    const raw = await req.arrayBuffer();
    if (raw.byteLength > SPEED_LIMITS.maxBytes) throw new ApiError('INVALID_REQUEST', 'Speed report is too large.');
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      throw new ApiError('INVALID_REQUEST', 'Speed report is not valid JSON.');
    }
    const report = cleanSpeedReport(parsed);
    if (!report) throw new ApiError('INVALID_REQUEST', 'Not a speed report.');
    const now = deps.now();
    const hour = 60 * 60 * 1000;
    const hit = await deps.storage.hitRateLimit(`speed:ip:${pickClientIp(req.headers) ?? 'unknown'}`, Math.floor(now / hour) * hour, perHour);
    if (!hit.ok) throw new ApiError('RATE_LIMITED', 'Too many speed reports.');
    await deps.store.insert({ id: newId(), createdAt: now, site: report.site, build: report.build, report });
    return { status: 202, body: { ok: true } };
  };
};

// ---------------------------------------------------------------- the admin summary

export type SpeedGroup = {
  site: Site;
  build: string | null;
  newest: number;
  reports: number;
  taps: number;
  /** The 75th percentile of each report's typical worst tap (the web's own way to judge INP). */
  inpP75: number | null;
  /** Share of reports whose typical worst tap was over 200 ms. */
  slowShare: number | null;
  worstTap: number | null;
  freezes: number;
  worstFreeze: { ms: number; script: string | null } | null;
  /** 75th percentile of when the menu was shown (first report of a page only). */
  visibleP75: number | null;
  slowTargets: { target: string; n: number }[];
  devices: { os: Os; engine: Engine; reports: number; inpP75: number | null; visibleP75: number | null }[];
};
export type SpeedSummary = { days: number; reports: number; groups: SpeedGroup[] };

const p75 = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.75) - 1)]!;
};

export const shapeSpeed = (rows: readonly SpeedRow[], now: number): SpeedSummary => {
  const recent = rows.filter((r) => r.createdAt >= now - SPEED_SUMMARY_DAYS * DAY_MS);
  const groups = new Map<string, SpeedRow[]>();
  for (const r of recent) {
    const key = `${r.site} ${r.build ?? ''}`;
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }
  const shaped = [...groups.values()].map((list): SpeedGroup => {
    const reps = list.map((r) => r.report);
    const inps = reps.map((r) => r.inp).filter((n): n is number => n !== null);
    const visible = reps.map((r) => r.startup.visible).filter((n): n is number => n !== undefined);
    const targets = new Map<string, number>();
    for (const r of reps) for (const t of r.slowTargets) targets.set(t, (targets.get(t) ?? 0) + Math.max(1, r.slowInputs / Math.max(1, r.slowTargets.length)));
    const freezeReps = reps.filter((r) => r.worstFreeze);
    const worstFreeze = freezeReps.length ? freezeReps.reduce((a, b) => (b.worstFreeze!.ms > a.worstFreeze!.ms ? b : a)).worstFreeze! : null;
    const byDevice = new Map<string, SpeedReport[]>();
    for (const r of reps) {
      const k = `${r.device.os} ${r.device.engine}`;
      const l = byDevice.get(k);
      if (l) l.push(r);
      else byDevice.set(k, [r]);
    }
    return {
      site: list[0]!.site,
      build: list[0]!.build,
      newest: Math.max(...list.map((r) => r.createdAt)),
      reports: list.length,
      taps: reps.reduce((s, r) => s + r.inputs, 0),
      inpP75: p75(inps),
      slowShare: inps.length ? Math.round((inps.filter((n) => n > 200).length / inps.length) * 1000) / 1000 : null,
      worstTap: reps.reduce<number | null>((m, r) => (r.worst && (m === null || r.worst.ms > m) ? r.worst.ms : m), null),
      freezes: reps.reduce((s, r) => s + (r.freezes ?? 0), 0),
      worstFreeze: worstFreeze ? { ms: worstFreeze.ms, script: worstFreeze.script } : null,
      visibleP75: p75(visible),
      slowTargets: [...targets.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([target, n]) => ({ target, n: Math.round(n) })),
      devices: [...byDevice.values()]
        .map((l) => ({
          os: l[0]!.device.os,
          engine: l[0]!.device.engine,
          reports: l.length,
          inpP75: p75(l.map((r) => r.inp).filter((n): n is number => n !== null)),
          visibleP75: p75(l.map((r) => r.startup.visible).filter((n): n is number => n !== undefined)),
        }))
        .sort((a, b) => b.reports - a.reports),
    };
  });
  shaped.sort((a, b) => b.newest - a.newest);
  return { days: SPEED_SUMMARY_DAYS, reports: recent.length, groups: shaped.slice(0, 8) };
};
