// The admin dashboard API (docs/online/ADMIN.md). ONE router, one rule: every `/v1/admin/*` request is
// authorized SERVER-SIDE against the authenticated player's id before anything is read or written.
//
// What this file is careful about:
//   * there is no client-supplied flag, header, path segment, query parameter or email anywhere in
//     the authorization decision — only `config.adminPlayerIds` and the caller's own player id;
//   * a missing/invalid token is 401, a valid token whose player is not on the allow-list is 403,
//     and BOTH are refused before the store is touched, so no data can leak through an error shape;
//   * the response shapes live in `./types.ts`; this router never widens them, and the CSV export
//     uses the SAME field list as the JSON path (never "because CSV makes it easy");
//   * the only writes are report triage, the admin's own "last looked" cursor, adding Seeds to a
//     player (owner, 2026-10-24: amount 1-1000, a reason, idempotent by request id), the owner's two
//     test edits (Seeds and tiles, docs/online/ADMIN.md §3a), and the audit row that records each of them.
import { ALERT_GAP_MS, decideAlerts, type AlertFacts, type AlertKind, type SendEmail } from './alerts.js';
import { shapeToday } from './today.js';
import type { ServerFlags } from '../flags.js';
import { ApiError } from '../errors.js';
import { newId } from '../ids.js';
import type { ServerConfig } from '../config.js';
import type { PlayerRecord, Storage } from '../storage/types.js';
import type { WorldEconomyStore } from '../seeds/types.js';
import { ADMIN_SEED_ADJUST_MAX, FREE_SKIN_IDS, isWorldSkinId } from '../seeds/types.js';
import { PLAYER_TAG_PATTERN, playerTag } from '../../../src/player-tag.js';
import type {
  AdminLedgerFilter,
  AdminMatchFilter,
  AdminPlayerQuery,
  AdminReportFilter,
  AdminReportRow,
  AdminStore,
  AdminTriageStatus,
} from './types.js';
import { ADMIN_GRANT_MAX, ADMIN_GRANT_REASON_MAX, CSV_MAX_ROWS, MAX_PAGE, TAG_SCAN_LIMIT, normalizeBuild } from './types.js';
import { clampLimit } from './util.js';
import { natureName } from '../nature-names.js';
import { SILENCE_FOREVER } from '../chat/silence.js';
import { inboxAdmin } from '../inbox/admin.js';
import { InboxService } from '../inbox/service.js';
import type { InboxStore } from '../inbox/types.js';
import { SKIN_NAMES, TEAM } from '../inbox/words.js';
import { statusChecks } from './status.js';
import { CURRENT_BOT_VERSION } from '../../../src/bots/versions.js';
import { SPEED_SUMMARY_DAYS, shapeSpeed, type SpeedStore } from '../speed/speed.js';

export type AdminOutcome = {
  status: number;
  body?: unknown;
  /** A non-JSON response (the CSV export). `fetch-app.ts` writes it verbatim. */
  raw?: { contentType: string; text: string };
};

export type AdminRouter = (req: Request, path: string) => Promise<AdminOutcome | null>;

const bearer = (req: Request): string | null => {
  const value = req.headers.get('authorization');
  return value && /^bearer /i.test(value) ? value.slice(7).trim() : null;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const intParam = (url: URL, name: string): number | undefined => {
  const raw = url.searchParams.get(name);
  if (raw === null || raw.trim() === '') return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new ApiError('INVALID_REQUEST', `${name} must be a number.`);
  return Math.floor(value);
};

const strParam = (url: URL, name: string, max = 200): string | undefined => {
  const raw = url.searchParams.get(name)?.trim();
  return raw ? raw.slice(0, max) : undefined;
};

/**
 * Read an optional integer query parameter ONCE, so a filter object can be built without ever
 * writing an explicitly-`undefined` property (`exactOptionalPropertyTypes` is on).
 */
const optionalInts = (url: URL, names: readonly string[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const name of names) {
    const value = intParam(url, name);
    if (value !== undefined) out[name] = value;
  }
  return out;
};

const TRIAGE_STATUSES: readonly AdminTriageStatus[] = ['new', 'reviewing', 'resolved'];
export const ADMIN_NOTE_MAX = 2000;

/** A pasted player id. Only the SHAPE is checked; the store does the lookup. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One CSV cell: RFC 4180 quoting, plus a guard against a spreadsheet formula in player text. */
export const csvCell = (value: unknown): string => {
  const text = value === null || value === undefined ? '' : String(value);
  // A report message is player-authored. Excel/Sheets would EXECUTE a leading `=`, `+`, `-` or `@`,
  // so such a cell is prefixed with an apostrophe (the JSON path is untouched; this is a CSV-only
  // hardening and is stated in the docs).
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
};

/** The CSV columns are EXACTLY the fields the JSON path returns — no extra column is added. */
const CSV_COLUMNS = ['id', 'created_at', 'kind', 'status', 'build', 'player_id', 'player_tag', 'player_name', 'message', 'context', 'user_agent', 'note'] as const;

export const reportsToCsv = (rows: readonly AdminReportRow[]): string => {
  const lines = [CSV_COLUMNS.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        new Date(row.createdAt).toISOString(),
        row.kind,
        row.status,
        row.build ?? '',
        row.playerId ?? '',
        row.playerTag ?? '',
        row.playerName ?? '',
        row.message,
        JSON.stringify(row.context ?? {}),
        row.userAgent ?? '',
        row.note,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
};

export type AdminRouterDeps = {
  store: AdminStore;
  /** Authenticates a bearer token; throws `UNAUTHORIZED` for a missing or bad token. */
  authenticate: (token: string | null) => Promise<PlayerRecord>;
  config: ServerConfig;
  now: () => number;
  rulesVersion: string;
  /** Storage, only for the rate limiter. Optional so a test can run without one. */
  storage?: Pick<Storage, 'hitRateLimit'> | null;
  /** A real database round trip for the health line, or null when there is nothing to ping. */
  pingDb?: (() => Promise<unknown>) | null;
  log?: (line: string) => void;
  /** Admin reads per hour, per admin. A runaway client can never turn into a database flood. */
  readsPerHour?: number;
  /** The Seeds/world store, for the owner's edits. Absent → those two routes answer 404. */
  economy?: WorldEconomyStore | null;
  /** Sends one owner alert email; absent -> the alert check logs what it would have sent. */
  sendEmail?: SendEmail | null;
  /** Owner switches (flags.ts); absent -> the global-chat switch answers 404. */
  flags?: ServerFlags | null;
  /** The players' inbox (inbox/types.ts); absent -> no message is sent, and its page answers 404. */
  inbox?: InboxStore | null;
  /** Anonymous speed reports (speed/speed.ts); absent -> the speed summary answers 404. */
  speed?: SpeedStore | null;
};

/** True when `playerId` is on the allow-list. Compared case-insensitively as a uuid. */
export const isAdminPlayer = (playerId: string, allowlist: readonly string[]): boolean =>
  allowlist.includes(playerId.trim().toLowerCase());

export const createAdminRouter = (deps: AdminRouterDeps): AdminRouter => {
  const log = deps.log ?? (() => undefined);
  const readsPerHour = deps.readsPerHour ?? 1200;
  // What the team does for a player, or about them, is told in their inbox: best effort, once per event.
  const inbox = deps.inbox ? new InboxService(deps.inbox, deps.now, log) : null;

  /**
   * The one place authorization happens. Returns the authenticated player, or throws.
   * The allow-list is read from the CONFIG (the `ADMIN_PLAYER_IDS` env var), never from the request.
   */
  const authorized = async (req: Request, path: string): Promise<PlayerRecord> => {
    const player = await deps.authenticate(bearer(req)); // 401 UNAUTHORIZED when missing/bad
    if (!isAdminPlayer(player.id, deps.config.adminPlayerIds)) {
      // No detail about WHO is allowed and nothing read from the store: an unauthorized caller
      // learns only that they are not an admin.
      log(`ADMIN_DENIED ${path} player:${player.id}`);
      throw new ApiError('FORBIDDEN', 'Access denied.');
    }
    if (deps.storage) {
      const hour = 60 * 60 * 1000;
      const now = deps.now();
      const hit = await deps.storage.hitRateLimit(`admin:reads:${player.id}`, Math.floor(now / hour) * hour, readsPerHour);
      if (!hit.ok) throw new ApiError('RATE_LIMITED', 'Too many dashboard requests. Wait a moment.');
    }
    return player;
  };

  const audit = async (entry: { actorId: string; action: string; targetType: string; targetId: string; detail: Record<string, unknown>; now: number }): Promise<void> => {
    await deps.store.audit({
      id: newId(),
      actorId: entry.actorId,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      detail: entry.detail,
      createdAt: entry.now,
    });
  };

  // ALERTS (launch readiness): called every 5 minutes by the database's own job (migration 0034),
  // with no secret, like the sweep. Harmless to call: it only reads a few counts and emails the
  // OWNER at most once per kind per hour. Rate-limited globally so it can never become a flood.
  const alertCheck = async (): Promise<{ status: number; body: unknown }> => {
    const now = deps.now();
    if (deps.storage) {
      const hit = await deps.storage.hitRateLimit('alerts:check', Math.floor(now / 3_600_000) * 3_600_000, 60);
      if (!hit.ok) throw new ApiError('RATE_LIMITED', 'Too many alert checks.');
    }
    let dbMs: number | null = 0;
    if (deps.pingDb) {
      const started = Date.now();
      try { await deps.pingDb(); dbMs = Date.now() - started; } catch { dbMs = null; }
    }
    // With the database down, the facts cannot be read either: only the db_down alert can go out,
    // and its hourly gate falls back to this instance's memory.
    const last = dbMs === null ? {} : await deps.store.alertLastSent().catch(() => ({}) as Partial<Record<AlertKind, number>>);
    const since = (kind: AlertKind) => Math.max(last[kind] ?? 0, now - 3_600_000);
    const facts: AlertFacts = dbMs === null
      ? { dbMs, crashesLastHour: 0, crashesLastWeek: 0, topCrash: null, chatReports: [], feedback: [] }
      : { dbMs, ...(await deps.store.alertFacts({ now, chatSince: since('player_report'), feedbackSince: since('feedback') })) };
    const sent: AlertKind[] = [];
    const held: AlertKind[] = [];
    for (const alert of decideAlerts(facts)) {
      const claimed = dbMs === null
        ? (dbDownSentAt === null || dbDownSentAt <= now - ALERT_GAP_MS)
        : await deps.store.claimAlert(alert.kind, now, ALERT_GAP_MS, alert.subject).catch(() => false);
      if (!claimed) { held.push(alert.kind); continue; }
      if (dbMs === null) dbDownSentAt = now;
      const to = deps.config.alertEmail?.to;
      if (deps.sendEmail && to) {
        try {
          await deps.sendEmail({ to, from: deps.config.alertEmail?.from ?? 'FUTASAKU alerts <onboarding@resend.dev>', subject: alert.subject, text: alert.text });
          sent.push(alert.kind);
        } catch (error) {
          log(`ALERT_EMAIL_FAILED ${alert.kind} ${error instanceof Error ? error.message : 'error'}`);
        }
      } else {
        log(`ALERT ${alert.kind} (no email configured): ${alert.subject}`);
      }
    }
    return { status: 200, body: { ok: true, sent, held } };
  };
  let dbDownSentAt: number | null = null;

  return async (req, path) => {
    if (req.method === 'POST' && path === '/v1/alerts/check') return alertCheck();
    if (!path.startsWith('/v1/admin')) return null;
    const url = new URL(req.url, 'http://admin.local');
    const player = await authorized(req, path);
    const now = deps.now();

    // ---------------------------------------------------------------- identity / what's new
    if (req.method === 'GET' && path === '/v1/admin/session') {
      return {
        status: 200,
        body: {
          ok: true,
          admin: { id: player.id, displayName: player.displayName, tag: playerTag(player.id) },
          rulesVersion: deps.rulesVersion,
          limits: { maxPage: MAX_PAGE, csvMaxRows: CSV_MAX_ROWS, tagScanLimit: TAG_SCAN_LIMIT, readsPerHour },
          serverNow: now,
        },
      };
    }

    if (req.method === 'GET' && path === '/v1/admin/whats-new') {
      const seenAt = await deps.store.readSeen(player.id);
      const counters = await deps.store.countsSince(seenAt ?? 0, now);
      return { status: 200, body: { ok: true, seenAt, counters, serverNow: now } };
    }

    if (req.method === 'POST' && path === '/v1/admin/seen') {
      let body: Record<string, unknown> = {};
      try {
        body = asRecord(await req.json());
      } catch {
        body = {};
      }
      const requested = typeof body.at === 'number' && Number.isFinite(body.at) ? Math.floor(body.at) : now;
      // Never in the future, never before the value already stored (the store takes the max).
      const at = Math.max(0, Math.min(requested, now));
      const previous = await deps.store.readSeen(player.id);
      await deps.store.writeSeen(player.id, at);
      await audit({ actorId: player.id, action: 'whats_new.seen', targetType: 'admin_seen', targetId: player.id, detail: { from: previous, to: at }, now });
      return { status: 200, body: { ok: true, seenAt: Math.max(previous ?? 0, at), serverNow: now } };
    }

    // ---------------------------------------------------------------- overview + operations
    if (req.method === 'GET' && path === '/v1/admin/overview') {
      const overview = await deps.store.overview(now);
      let health = overview.health;
      if (deps.pingDb) {
        const started = Date.now();
        try {
          await deps.pingDb();
          health = { dbOk: true, dbMs: Date.now() - started };
        } catch {
          health = { dbOk: false, dbMs: null };
        }
      }
      return { status: 200, body: { ok: true, ...overview, rulesVersion: deps.rulesVersion, health } };
    }

    // ---------------------------------------------------------- live status (launch readiness, 2026-11-12)
    if (req.method === 'GET' && path === '/v1/admin/status') {
      let db: { ok: boolean; ms: number | null } = { ok: true, ms: null };
      if (deps.pingDb) {
        const started = Date.now();
        try {
          await deps.pingDb();
          db = { ok: true, ms: Date.now() - started };
        } catch {
          db = { ok: false, ms: null };
        }
      }
      const facts = { db, ...(await deps.store.statusFacts(now)) };
      return {
        status: 200,
        body: { ok: true, checks: statusChecks(facts, now), server: { botVersion: CURRENT_BOT_VERSION, rulesVersion: deps.rulesVersion }, serverNow: now },
      };
    }

    // TODAY (launch readiness, 2026-11-23): the owner's home page in ONE request (admin/today.ts).
    if (req.method === 'GET' && path === '/v1/admin/today') {
      let dbMs: number | null = 0;
      if (deps.pingDb) {
        const started = Date.now();
        try {
          await deps.pingDb();
          dbMs = Date.now() - started;
        } catch {
          dbMs = null;
        }
      }
      const facts = await deps.store.todayFacts(now);
      return { status: 200, body: { ok: true, serverNow: now, ...shapeToday({ ...facts, dbMs }, now) } };
    }

    // PROBLEMS (launch readiness, 2026-11-23): player reports about chat messages, and every error type
    // of the last 7 days grouped with its count. Problem reports and server health come from
    // /v1/admin/reports and /v1/admin/status, which the page asks for in the same breath.
    if (req.method === 'GET' && path === '/v1/admin/problems') {
      const [chatReports, facts] = await Promise.all([deps.store.chatReports(now), deps.store.todayFacts(now)]);
      const groups = new Map<string, { id: string; line: string; count: number; firstAt: number; lastAt: number; builds: Set<string> }>();
      for (const c of facts.crashes) {
        const line = (c.message.split('\n')[0] ?? '').trim().slice(0, 140) || '(no message)';
        const g = groups.get(line) ?? { id: c.id, line, count: 0, firstAt: c.at, lastAt: c.at, builds: new Set<string>() };
        g.count += 1;
        if (c.at < g.firstAt) g.firstAt = c.at;
        if (c.at >= g.lastAt) { g.lastAt = c.at; g.id = c.id; }
        if (c.build) g.builds.add(c.build);
        groups.set(line, g);
      }
      const errors = [...groups.values()]
        .sort((a, b) => b.lastAt - a.lastAt)
        .map((g) => ({ id: g.id, line: g.line, count: g.count, firstAt: g.firstAt, lastAt: g.lastAt, builds: [...g.builds].slice(0, 4) }));
      return { status: 200, body: { ok: true, serverNow: now, chatReports, errors } };
    }

    // GLOBAL CHAT OFF (launch readiness): one switch for the whole Planet chat. Audited.
    if (path === '/v1/admin/flags') {
      if (!deps.flags) throw new ApiError('NOT_FOUND', 'Switches are not available on this server.');
      if (req.method === 'GET') return { status: 200, body: { ok: true, globalChatOff: await deps.flags.globalChatOff(now) } };
      if (req.method === 'POST') {
        const body = asRecord(await req.json().catch(() => ({})));
        if (typeof body.globalChatOff !== 'boolean') throw new ApiError('INVALID_REQUEST', 'Say on or off.');
        await deps.flags.setGlobalChatOff(body.globalChatOff, player.id, now);
        await audit({ actorId: player.id, action: body.globalChatOff ? 'global_chat.off' : 'global_chat.on', targetType: 'flag', targetId: 'global_chat_off', detail: {}, now });
        log(`ADMIN global chat ${body.globalChatOff ? 'OFF' : 'ON'} by ${player.id}`);
        return { status: 200, body: { ok: true, globalChatOff: body.globalChatOff } };
      }
    }

    if (req.method === 'POST' && path === '/v1/admin/chat-reports/handle') {
      const body = asRecord(await req.json().catch(() => ({})));
      const kind = body.kind === 'planet' || body.kind === 'duel' ? body.kind : null;
      const messageId = typeof body.messageId === 'string' && /^[0-9a-f-]{36}$/i.test(body.messageId) ? body.messageId : null;
      if (!kind || !messageId) throw new ApiError('INVALID_REQUEST', 'A report kind and message id are required.');
      const changed = await deps.store.handleChatReport({ kind, messageId, actorId: player.id, now });
      if (changed) await audit({ actorId: player.id, action: 'chat_report.handled', targetType: `${kind}_message`, targetId: messageId, detail: {}, now });
      return { status: 200, body: { ok: true, changed } };
    }

    if (req.method === 'GET' && path === '/v1/admin/analytics') {
      const analytics = await deps.store.analytics(now);
      return { status: 200, body: { ok: true, ...analytics } };
    }

    // ANONYMOUS SPEED REPORTS (owner, 2026-12-05): how the game felt on real phones, per release.
    if (req.method === 'GET' && path === '/v1/admin/speed') {
      if (!deps.speed) throw new ApiError('NOT_FOUND', 'Speed reports are not stored here.');
      const rows = await deps.speed.since(now - SPEED_SUMMARY_DAYS * 86_400_000, 5000);
      return { status: 200, body: { ok: true, ...shapeSpeed(rows, now), serverNow: now } };
    }

    if (req.method === 'GET' && path === '/v1/admin/ops') {
      // SEQUENTIAL, not Promise.all: two store methods in flight at once is the same parallel batch
      // that hangs the deployed Edge runtime (postgres.js + the transaction pooler) for the other
      // admin screens — see the `sequential` note in admin/postgres.ts. The Ops screen is the only
      // route that aggregates four store reads, so it is the only one that needs this here.
      const stuck = await deps.store.stuck(now, {
        guestMaxAgeMs: 30 * 24 * 60 * 60 * 1000,
        waitingExpireMs: deps.config.waitingExpireMs,
        turnTimeoutMs: deps.config.turnTimeoutMs,
      });
      const rulesDrift = await deps.store.rulesVersionCounts();
      const builds = await deps.store.overview(now);
      const funnel = await deps.store.funnel(now);
      return {
        status: 200,
        body: {
          ok: true,
          stuck,
          rulesDrift: { current: deps.rulesVersion, versions: rulesDrift },
          builds: builds.reports.byBuild,
          funnel,
          serverNow: now,
        },
      };
    }

    // ---------------------------------------------------------------- reports
    if (req.method === 'GET' && (path === '/v1/admin/reports' || path === '/v1/admin/reports.csv')) {
      const kind = strParam(url, 'kind', 10);
      if (kind && kind !== 'report' && kind !== 'crash') throw new ApiError('INVALID_REQUEST', 'kind must be "report" or "crash".');
      const status = strParam(url, 'status', 12);
      if (status && !TRIAGE_STATUSES.includes(status as AdminTriageStatus)) throw new ApiError('INVALID_REQUEST', 'status must be new, reviewing or resolved.');
      // A build in the URL may be a raw stored string or a normalised key; normalise it, so the
      // filter matches the same rows the Builds panel groups.
      const buildParam = strParam(url, 'build', 200);
      const times = optionalInts(url, ['since', 'until']);
      const cursor = strParam(url, 'cursor', 120);
      const filter: AdminReportFilter = {
        limit: clampLimit(intParam(url, 'limit') ?? 25),
        ...(kind ? { kind: kind as 'report' | 'crash' } : {}),
        ...(status ? { status: status as AdminTriageStatus } : {}),
        ...(buildParam ? { build: normalizeBuild(buildParam).key } : {}),
        ...(cursor ? { cursor } : {}),
        ...(times.since !== undefined ? { since: times.since } : {}),
        ...(times.until !== undefined ? { until: times.until } : {}),
      };
      if (path === '/v1/admin/reports.csv') {
        // The CSV is capped; the cap is in the session payload and in docs/online/ADMIN.md.
        const page = await deps.store.reports({ ...filter, limit: CSV_MAX_ROWS });
        const rows = page.rows.slice(0, CSV_MAX_ROWS);
        log(`ADMIN_CSV player:${player.id} rows:${rows.length} of:${page.total}`);
        return { status: 200, raw: { contentType: 'text/csv; charset=utf-8', text: reportsToCsv(rows) } };
      }
      const page = await deps.store.reports(filter);
      return { status: 200, body: { ok: true, ...page, serverNow: now } };
    }

    const triageRoute = /^\/v1\/admin\/reports\/([^/]+)\/triage$/.exec(path);
    if (triageRoute && req.method === 'POST') {
      const reportId = decodeURIComponent(triageRoute[1]!);
      const body = asRecord(await req.json().catch(() => ({})));
      const status = body.status;
      if (typeof status !== 'string' || !TRIAGE_STATUSES.includes(status as AdminTriageStatus)) {
        throw new ApiError('INVALID_REQUEST', 'status must be new, reviewing or resolved.');
      }
      const note = typeof body.note === 'string' ? body.note.slice(0, ADMIN_NOTE_MAX) : '';
      const result = await deps.store.triage({ reportId, status: status as AdminTriageStatus, note, actorId: player.id, now });
      if (result === null) throw new ApiError('NOT_FOUND', 'That report does not exist.');
      // The audit row records the change itself. `note` is NOT copied into the detail: the note is
      // already on the report, and duplicating player-adjacent text into a second table is how
      // private text ends up somewhere nobody expected.
      await audit({
        actorId: player.id,
        action: 'report.triage',
        targetType: 'feedback_report',
        targetId: reportId,
        detail: { from: result.previous, to: status, changed: result.changed, noteLength: note.length },
        now,
      });
      if (status === 'resolved' && result.changed && deps.inbox) {
        const from = await deps.inbox.reporter(reportId).catch(() => null);
        if (from) await inbox?.tell(from, `report:${reportId}`, 'report', TEAM.report);
      }
      return { status: 200, body: { ok: true, reportId, status, noteLength: note.length, previous: result.previous, changed: result.changed, serverNow: now } };
    }

    // ---------------------------------------------------------------- the players' inbox (owner, 2027-01-01)
    const mail = await inboxAdmin(req, path, {
      store: deps.inbox, actorId: player.id, now,
      player: async (id) => (await deps.store.playerLookup({ id }))?.player ?? null,
      audit: (action, targetId, detail) => audit({ actorId: player.id, action, targetType: targetId === 'everyone' ? 'everyone' : 'player', targetId, detail, now }),
    });
    if (mail) return mail;

    // ---------------------------------------------------------------- add Seeds (owner, 2026-10-24)
    const grantRoute = /^\/v1\/admin\/players\/([^/]+)\/seeds$/.exec(path);
    if (grantRoute && req.method === 'POST') {
      const playerId = decodeURIComponent(grantRoute[1]!);
      if (!UUID_PATTERN.test(playerId)) throw new ApiError('INVALID_REQUEST', 'That is not a player id.');
      const body = asRecord(await req.json().catch(() => ({})));
      const amount = body.amount;
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > ADMIN_GRANT_MAX) {
        throw new ApiError('INVALID_REQUEST', `Seeds must be a whole number from 1 to ${ADMIN_GRANT_MAX}.`);
      }
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, ADMIN_GRANT_REASON_MAX) : '';
      if (reason.length < 3) throw new ApiError('INVALID_REQUEST', 'Write a short reason (it goes in the ledger).');
      const requestId = typeof body.requestId === 'string' ? body.requestId : '';
      if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) throw new ApiError('INVALID_REQUEST', 'A request id is required.');
      const result = await deps.store.grantSeeds({ playerId: playerId.toLowerCase(), amount, reason, actorId: player.id, requestId, now });
      if (result === null) throw new ApiError('NOT_FOUND', 'That player does not exist.');
      // grantSeeds owns the payment and audit in one transaction, including idempotent retries.
      if (!result.replayed) await inbox?.tell(playerId.toLowerCase(), `seeds:${requestId}`, 'gift', TEAM.seeds(amount));
      log(`ADMIN_GRANT player:${player.id} to:${playerId} amount:${amount} replayed:${result.replayed}`);
      return { status: 200, body: { ok: true, playerId: playerId.toLowerCase(), amount, balance: result.balance, replayed: result.replayed, serverNow: now } };
    }

    // ------------------------------------------- grant a skin set (owner, 2026-12-03; docs/game/SKINS.md)
    // Until payments exist this is the only way a paid set becomes owned. Admin-only (above), audited,
    // idempotent: a second grant of the same set changes nothing and writes no second audit row.
    const skinGrantRoute = /^\/v1\/admin\/players\/([^/]+)\/skins$/.exec(path);
    if (skinGrantRoute && req.method === 'POST') {
      if (!deps.economy?.grantSkin) throw new ApiError('NOT_FOUND', 'Skin grants are not available on this server.');
      const playerId = decodeURIComponent(skinGrantRoute[1]!);
      if (!UUID_PATTERN.test(playerId)) throw new ApiError('INVALID_REQUEST', 'That is not a player id.');
      const body = asRecord(await req.json().catch(() => ({})));
      const skin = body.skin;
      if (!isWorldSkinId(skin)) throw new ApiError('INVALID_REQUEST', 'Choose a skin set.');
      if ((FREE_SKIN_IDS as readonly string[]).includes(skin)) throw new ApiError('INVALID_REQUEST', 'Garden and Volcano are free for everyone.');
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, ADMIN_GRANT_REASON_MAX) : '';
      if (reason.length < 3) throw new ApiError('INVALID_REQUEST', 'Write a short reason (it goes in the audit log).');
      const found = await deps.store.playerLookup({ id: playerId.toLowerCase() });
      if (!found) throw new ApiError('NOT_FOUND', 'That player does not exist.');
      const target = found.player.id;
      let result: { granted: boolean };
      try {
        result = await deps.economy.grantSkin({ playerId: target, skinId: skin, source: 'grant', now });
      } catch (error) {
        if ((error as { code?: unknown } | null)?.code === 'SKIN_MIGRATION_PENDING') throw new ApiError('SKIN_MIGRATION_PENDING', 'Skin ownership is being set up (migration 0037).');
        throw error;
      }
      if (result.granted) {
        await audit({ actorId: player.id, action: 'skin.grant', targetType: 'player', targetId: target, detail: { skin, reason }, now });
        await inbox?.tell(target, `skin:${target}:${skin}`, 'gift', TEAM.skin(SKIN_NAMES[skin]));
      }
      log(`ADMIN_SKIN_GRANT player:${player.id} to:${target} skin:${skin} granted:${result.granted}`);
      return { status: 200, body: { ok: true, playerId: target, skin, granted: result.granted, serverNow: now } };
    }

    // ------------------------------------------------- human/bot correction (owner, 2026-10-24)
    // "This is a real person, always show them" — and its reverse. Stored on the player row, so it
    // survives a reload, and audited inside the same write (never a change without its record).
    const visibilityRoute = /^\/v1\/admin\/players\/([^/]+)\/visibility$/.exec(path);
    if (visibilityRoute && req.method === 'POST') {
      const playerId = decodeURIComponent(visibilityRoute[1]!);
      if (!UUID_PATTERN.test(playerId)) throw new ApiError('INVALID_REQUEST', 'That is not a player id.');
      const body = asRecord(await req.json().catch(() => ({})));
      const value = body.override;
      if (value !== 'human' && value !== 'bot' && value !== 'auto') {
        throw new ApiError('INVALID_REQUEST', 'override must be human, bot or auto.');
      }
      const override = value === 'human' ? false : value === 'bot' ? true : null;
      const result = await deps.store.setPlayerVisibility({ playerId: playerId.toLowerCase(), override, actorId: player.id, now });
      if (result === null) throw new ApiError('NOT_FOUND', 'That player does not exist.');
      log(`ADMIN_VISIBILITY player:${player.id} target:${playerId} override:${value}`);
      return { status: 200, body: { ok: true, playerId: playerId.toLowerCase(), ...result, serverNow: now } };
    }

    // ---------------------------------------------------------- moderation (launch readiness, 2026-11-12)
    // Pause a player's chat (24 h, 7 days, for good, or lift it) and/or reset a bad name to a generated
    // nature name. Play is never touched. Each change is its own audit row.
    const moderationRoute = /^\/v1\/admin\/players\/([^/]+)\/moderation$/.exec(path);
    if (moderationRoute && req.method === 'POST') {
      const playerId = decodeURIComponent(moderationRoute[1]!).toLowerCase();
      if (!UUID_PATTERN.test(playerId)) throw new ApiError('INVALID_REQUEST', 'That is not a player id.');
      const body = asRecord(await req.json().catch(() => ({})));
      const SILENCES: Record<string, number | null> = {
        'silence-24h': now + 24 * 3_600_000,
        'silence-7d': now + 7 * 86_400_000,
        'silence-forever': SILENCE_FOREVER,
        lift: null,
      };
      const chat = body.chat;
      if (chat !== undefined && (typeof chat !== 'string' || !Object.hasOwn(SILENCES, chat))) {
        throw new ApiError('INVALID_REQUEST', 'chat must be silence-24h, silence-7d, silence-forever or lift.');
      }
      if (body.name !== undefined && body.name !== 'reset') throw new ApiError('INVALID_REQUEST', 'name can only be reset.');
      if (chat === undefined && body.name === undefined) throw new ApiError('INVALID_REQUEST', 'Choose a moderation action.');
      const result = await deps.store.moderatePlayer({
        playerId,
        now,
        ...(chat !== undefined ? { chatSilencedUntil: SILENCES[chat as string]! } : {}),
        ...(body.name === 'reset' ? { displayName: natureName(`${playerId}:${now}`) } : {}),
      });
      if (result === null) throw new ApiError('NOT_FOUND', 'That player does not exist.');
      if (chat !== undefined) {
        await audit({ actorId: player.id, action: 'player.chat', targetType: 'player', targetId: playerId, detail: { action: chat, from: result.previousSilencedUntil, until: result.chatSilencedUntil }, now });
      }
      if (body.name === 'reset') {
        await audit({ actorId: player.id, action: 'player.name', targetType: 'player', targetId: playerId, detail: { from: result.previousName, to: result.displayName }, now });
      }
      if (chat !== undefined && result.chatSilencedUntil !== result.previousSilencedUntil) {
        const left = chat === 'silence-24h' ? '24 hours' : chat === 'silence-7d' ? '7 days' : null;
        await inbox?.tell(playerId, `chat:${playerId}:${now}`, 'care', chat === 'lift' ? TEAM.chatBack : TEAM.chatPaused(left));
      }
      if (body.name === 'reset' && result.displayName) await inbox?.tell(playerId, `name:${playerId}:${now}`, 'care', TEAM.name(result.displayName));
      log(`ADMIN_MODERATE player:${player.id} target:${playerId} chat:${String(chat ?? '-')} name:${String(body.name ?? '-')}`);
      return { status: 200, body: { ok: true, playerId, displayName: result.displayName, chatSilencedUntil: result.chatSilencedUntil, serverNow: now } };
    }

    // ---------------------------------------------------------------- player lookup
    if (req.method === 'GET' && path === '/v1/admin/player') {
      const q = strParam(url, 'q', 120);
      if (!q) throw new ApiError('INVALID_REQUEST', 'Enter a nickname, a tag or a player id.');
      // "MapleFox #7QK2" and plain "7QK2" are both tag searches; a pasted uuid is an id search;
      // anything else is a display-name search. A four-character NAME is therefore read as a tag —
      // stated in the UI, because the tag is a hash of the id and cannot be told apart from a name.
      const tagged = /^(.*?)\s*#\s*([0-9A-HJKMNP-TV-Z]{4})$/.exec(q);
      const bare = q.replace(/^#/, '').toUpperCase();
      const query: AdminPlayerQuery = UUID_PATTERN.test(q)
        ? { id: q.toLowerCase() }
        : tagged
          ? { tag: tagged[2]! }
          : PLAYER_TAG_PATTERN.test(bare)
            ? { tag: bare }
            : { name: q };
      const found = await deps.store.playerLookup(query);
      if (!found) return { status: 200, body: { ok: true, player: null, query, serverNow: now } };
      return { status: 200, body: { ok: true, ...found, serverNow: now } };
    }

    // ---------------------------------------------------------------- matches
    if (req.method === 'GET' && path === '/v1/admin/matches') {
      const mode = strParam(url, 'mode', 10);
      if (mode && mode !== 'queue' && mode !== 'friend' && mode !== 'live') throw new ApiError('INVALID_REQUEST', 'mode must be queue, friend or live.');
      const status = strParam(url, 'status', 10);
      if (status && status !== 'waiting' && status !== 'active' && status !== 'finished') throw new ApiError('INVALID_REQUEST', 'status must be waiting, active or finished.');
      const playerId = strParam(url, 'playerId', 60);
      const cursor = strParam(url, 'cursor', 120);
      const times = optionalInts(url, ['since', 'until']);
      const filter: AdminMatchFilter = {
        limit: clampLimit(intParam(url, 'limit') ?? 25),
        ...(mode ? { mode: mode as 'queue' | 'friend' | 'live' } : {}),
        ...(status ? { status: status as 'waiting' | 'active' | 'finished' } : {}),
        ...(playerId ? { playerId } : {}),
        ...(cursor ? { cursor } : {}),
        ...(times.since !== undefined ? { since: times.since } : {}),
        ...(times.until !== undefined ? { until: times.until } : {}),
      };
      return { status: 200, body: { ok: true, ...(await deps.store.matches(filter)), serverNow: now } };
    }

    const matchRoute = /^\/v1\/admin\/matches\/([^/]+)$/.exec(path);
    if (matchRoute && req.method === 'GET') {
      const detail = await deps.store.matchDetail(decodeURIComponent(matchRoute[1]!), 200);
      if (!detail) throw new ApiError('NOT_FOUND', 'That match does not exist.');
      return { status: 200, body: { ok: true, ...detail, serverNow: now } };
    }

    // ---------------------------------------------------------------- seeds, world, campaign
    if (req.method === 'GET' && path === '/v1/admin/ledger') {
      const playerId = strParam(url, 'playerId', 60);
      const category = strParam(url, 'category', 40);
      const cursor = strParam(url, 'cursor', 120);
      const times = optionalInts(url, ['since', 'until']);
      const filter: AdminLedgerFilter = {
        limit: clampLimit(intParam(url, 'limit') ?? 50),
        ...(playerId ? { playerId } : {}),
        ...(category ? { category } : {}),
        ...(cursor ? { cursor } : {}),
        ...(times.since !== undefined ? { since: times.since } : {}),
        ...(times.until !== undefined ? { until: times.until } : {}),
      };
      return { status: 200, body: { ok: true, ...(await deps.store.ledger(filter)), serverNow: now } };
    }

    if (req.method === 'GET' && path === '/v1/admin/economy') {
      return { status: 200, body: { ok: true, economy: await deps.store.economy(now), serverNow: now } };
    }

    if (req.method === 'GET' && path === '/v1/admin/world') {
      return { status: 200, body: { ok: true, world: await deps.store.world(now), serverNow: now } };
    }

    if (req.method === 'GET' && path === '/v1/admin/campaign') {
      return { status: 200, body: { ok: true, campaign: await deps.store.campaign(), serverNow: now } };
    }

    // ---------------------------------------------------------------- owner edits (§3a)
    if (req.method === 'POST' && (path === '/v1/admin/seeds/adjust' || path === '/v1/admin/world/cell')) {
      if (!deps.economy) throw new ApiError('NOT_FOUND', 'Editing is not available on this server.');
      const body = asRecord(await req.json().catch(() => ({})));
      const knownPlayer = async (id: unknown): Promise<string> => {
        if (typeof id !== 'string' || !UUID_PATTERN.test(id)) throw new ApiError('INVALID_REQUEST', 'Choose a player.');
        const found = await deps.store.playerLookup({ id: id.toLowerCase() });
        if (!found) throw new ApiError('NOT_FOUND', 'That player does not exist.');
        return found.player.id;
      };

      if (path === '/v1/admin/seeds/adjust') {
        const delta = body.delta;
        if (typeof delta !== 'number' || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > ADMIN_SEED_ADJUST_MAX) {
          throw new ApiError('INVALID_REQUEST', `The amount must be a whole number between -${ADMIN_SEED_ADJUST_MAX} and ${ADMIN_SEED_ADJUST_MAX}, and not 0.`);
        }
        const requestId = body.requestId;
        if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) throw new ApiError('INVALID_REQUEST', 'A request id is required.');
        const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 200) : '';
        const playerId = await knownPlayer(body.playerId);
        const result = await deps.economy.adminAdjustSeeds({ playerId, delta, requestId, actorId: player.id, reason, now });
        if (!result.ok) {
          throw new ApiError('INVALID_REQUEST', `That would take the balance below zero (it is ${result.wallet.balance}).`);
        }
        if (!result.replayed) {
          await audit({ actorId: player.id, action: 'seeds.adjust', targetType: 'player', targetId: playerId, detail: { delta, balanceAfter: result.wallet.balance, reason, requestId }, now });
          if (delta > 0) await inbox?.tell(playerId, `seeds:${requestId}`, 'gift', TEAM.seeds(delta));
        }
        return { status: 200, body: { ok: true, playerId, delta: result.delta, balance: result.wallet.balance, replayed: result.replayed, serverNow: now } };
      }

      const cellId = typeof body.cellId === 'string' ? body.cellId.slice(0, 20) : '';
      const ownerId = body.ownerId === null ? null : await knownPlayer(body.ownerId);
      const result = await deps.economy.adminSetCell({ cellId, ownerId, now });
      if (!result.ok) throw new ApiError('INVALID_REQUEST', 'That is not a cell on the map.');
      if (result.changed) {
        await audit({
          actorId: player.id, action: 'world.cell', targetType: 'world_cell', targetId: cellId,
          detail: { from: result.previousOwnerId, to: result.ownerId, challengesClosed: result.challengesClosed, revision: result.revision }, now,
        });
      }
      const { cellId: edited, previousOwnerId, ownerId: newOwner, changed, revision, challengesClosed } = result;
      return { status: 200, body: { ok: true, cellId: edited, previousOwnerId, ownerId: newOwner, changed, revision, challengesClosed, serverNow: now } };
    }

    if (req.method === 'GET' && path === '/v1/admin/players') {
      return { status: 200, body: { ok: true, ...(await deps.store.players(now)), serverNow: now } };
    }

    throw new ApiError('NOT_FOUND', 'Unknown endpoint.');
  };
};
