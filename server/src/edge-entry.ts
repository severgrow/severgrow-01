// Deno Edge entry for the FUTASAKU duel API (Supabase Edge Functions).
// Built by `npm run server:build-edge` into supabase/functions/duel/bundle.ts.
//
// Auth is our own bearer tokens — Supabase JWT verification must stay OFF on this function.
/// <reference path="./edge-deno.d.ts" />
import { resendSender } from './admin/alerts.js';
import { postgresServerFlags } from './flags.js';
import postgres from 'postgres';
import { createRankedRouter } from './ranked/router.js';
import { RankedService } from './ranked/service.js';
import { postgresRankedStore } from './ranked/postgres.js';
import { DEFAULT_LIVE_CONFIG } from './live/config.js';
import { chatNotifier } from './chat/notifier.js';
import { createChatRouter } from './chat/router.js';
import { createTerritoryChatRouter, postgresTerritoryChatStore } from './chat/territory.js';
import { postgresChatStore } from './chat/postgres.js';
import { CURRENT_RULES_VERSION } from '../../src/engine/index.js';
import { DEFAULT_SERVER_CONFIG, adminPlayerIdsFromEnv, productionCorsOrigins, skinOwnershipEnforcedFromEnv } from './config.js';
import type { ServerConfig } from './config.js';
import { corsHeadersForRequest } from './cors.js';
import { ApiError } from './errors.js';
import { SERVER_FEATURES, createFetchApp } from './fetch-app.js';
import { MatchService } from './service.js';
import { createSupabaseBroadcaster } from './broadcast-supabase.js';
import type { MatchBroadcaster } from './broadcast.js';
import { postgresStorage } from './storage/postgres.js';
import { wireLiveEdge } from './live/runtime.js';
import { chainRouters, createFeedbackRouter, postgresFeedbackStore } from './feedback/feedback.js';
import { createSpeedRouter, postgresSpeedStore } from './speed/speed.js';
import type { PgPool } from './storage/postgres.js';
import { createAccountsRouter, postgresIdentityLinkStore, supabaseAuthProvider } from './accounts/accounts.js';
import { postgresCountryStore } from './accounts/country.js';
import { mergeGuestIntoAccount } from './accounts/merge.js';
import { erasePlayerData } from './accounts/erase.js';
import { forfeitOpenMatches } from './accounts/forfeit.js';
import { poolFromPostgresJs } from './storage/postgres-js-pool.js';
import { createRecyclingPool, queryStallMs } from './storage/stall-guard.js';
import { achievementsCount, createStreakRouter } from './streaks/router.js';
import { postgresStreakStore } from './streaks/postgres.js';
import { postgresWorldEconomyStore } from './seeds/postgres.js';
import { WorldEconomyService } from './seeds/service.js';
import { createWorldEconomyRouter } from './seeds/router.js';
import { postgresAdminStore } from './admin/postgres.js';
import { createAdminRouter } from './admin/router.js';
import { postgresInboxStore } from './inbox/postgres.js';
import { createInboxRouter } from './inbox/router.js';
import { InboxService } from './inbox/service.js';
import {
  classifyDatabaseUrl,
  edgePoolOptions,
  isConnectionAcquisitionError,
  safeErrorText,
  withSingleRetry,
} from './storage/pool-config.js';
import type { ConnectionDiagnostics } from './storage/pool-config.js';

// The production CORS allow-list: the built-in GitHub Pages origin plus any custom domain listed in
// the comma-separated `CORS_ORIGINS` Edge secret. Read once per isolate at boot, like every other
// Edge secret — setting the secret is a dashboard/CLI change, never a code rebuild.
const corsOrigins = productionCorsOrigins();

const edgeConfig: ServerConfig = {
  ...DEFAULT_SERVER_CONFIG,
  rulesVersion: CURRENT_RULES_VERSION,
  corsOrigins,
  // The admin allow-list, from the `ADMIN_PLAYER_IDS` Edge secret (comma-separated player ids).
  // Unset means the founding owner; a set-but-empty value locks every admin route.
  adminPlayerIds: Object.freeze(adminPlayerIdsFromEnv()),
};

// Preflight + early error/health responses must allow the client's custom headers, or the browser
// blocks every request (guest creation included). Resolved PER REQUEST so an allow-listed front-end
// origin (GitHub Pages or the custom domain) is echoed back while a foreign origin is not.
const corsFor = (req: Request): Record<string, string> => corsHeadersForRequest(corsOrigins, req);

const log = (line: string): void => console.log(line);
// Origins are public, never secrets — one boot line makes a mis-set CORS_ORIGINS visible in the
// Edge Function logs instead of showing up as a browser CORS error.
log(`CORS allow-list: ${corsOrigins.join(', ')}`);

type EdgeRuntime = {
  app: (req: Request) => Promise<Response>;
  service: MatchService;
  /** Which pooler the DATABASE_URL secret points at (host/port only — never the URL). */
  dbInfo: ConnectionDiagnostics;
};

let runtimePromise: Promise<EdgeRuntime> | null = null;

/**
 * Wrap the postgres.js pool so a transient failure to OPEN a connection is retried once, and a
 * persistent one becomes a clean `DB_UNAVAILABLE` (503) instead of an opaque 500.
 *
 * Only the two acquisition points are retried — a standalone `query` (autocommit, no statement has
 * been sent when the connection cannot be opened) and `connect`/`reserve` (nothing executed yet).
 * Queries already running on a reserved client are NOT retried, so a write can never be applied
 * twice. `isConnectionAcquisitionError` also excludes mid-statement errors like `ECONNRESET`.
 */
const withEdgeConnectionRetry = (pool: PgPool): PgPool => ({
  async query(text, values) {
    try {
      return await withSingleRetry(
        () => pool.query(text, values),
        (error) => log(`EDGE_DB_RETRY query ${safeErrorText(error)}`),
      );
    } catch (error) {
      return databaseUnavailable(error);
    }
  },
  async connect() {
    try {
      return await withSingleRetry(
        () => pool.connect(),
        (error) => log(`EDGE_DB_RETRY connect ${safeErrorText(error)}`),
      );
    } catch (error) {
      return databaseUnavailable(error);
    }
  },
});

/** A persistent connection-acquisition failure becomes a friendly 503; anything else is rethrown. */
const databaseUnavailable = (error: unknown): never => {
  if (isConnectionAcquisitionError(error)) {
    throw new ApiError('DB_UNAVAILABLE', 'The duel database is briefly busy. Please retry in a moment.');
  }
  throw error;
};

/** Realtime broadcast publisher, or undefined when the platform key is unavailable. */
const broadcaster = ((): MatchBroadcaster | undefined => {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  if (!url || !key) return undefined;
  return createSupabaseBroadcaster({ url, key, onError: (error) => log(`REALTIME_PING_ERROR ${safeErrorText(error)}`) });
})();

const buildRuntime = async (): Promise<EdgeRuntime> => {
  const databaseUrl = Deno.env.get('DATABASE_URL') ?? '';
  if (!databaseUrl) {
    throw new Error('DATABASE_URL secret is not set on the Edge Function.');
  }
  const openClient = () => {
    const sql = postgres(databaseUrl, {
      // `edgePoolOptions` holds `prepare: false` (required for the Transaction pooler, port 6543),
      // the bounded pool size and the idle/lifetime/connect-timeout values. Every value is
      // overridable with an Edge secret so the pool can be tuned without a code change.
      ...edgePoolOptions((name) => Deno.env.get(name)),
      ssl: 'require',
    });
    // One query per connection at a time: never pipelined through the transaction pooler.
    const max = edgePoolOptions((name) => Deno.env.get(name)).max;
    return { pool: poolFromPostgresJs(sql, { max }), end: () => sql.end({ timeout: 0 }) };
  };
  // A STUCK CONNECTION HEALS ITSELF (storage/stall-guard.ts): a database call that does not come back
  // within EDGE_QUERY_STALL_MS (10 s) fails as a 503 and this isolate opens fresh connections.
  const pool = withEdgeConnectionRetry(createRecyclingPool(openClient, {
    stallMs: queryStallMs((name) => Deno.env.get(name)),
    onRecycle: (reason) => log(`EDGE_DB_STALL_RECYCLE ${reason}`),
  }));
  const serverFlags = postgresServerFlags(pool);
  const live = wireLiveEdge({ storage: postgresStorage(pool), pool, server: edgeConfig, env: (n) => Deno.env.get(n), ...(broadcaster ? { broadcaster } : {}) });
  const economyStore = postgresWorldEconomyStore(pool);
  // Sliced proof checks sign their resume tokens with a server secret: SEED_PROOF_SECRET when set,
  // else the project's service-role key (it never leaves the server; a MAC does not reveal its key).
  const economy = new WorldEconomyService(economyStore, live.storage, () => Date.now(), {
    resumeSecret: Deno.env.get('SEED_PROOF_SECRET') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? null,
    // Skin ownership (docs/game/SKINS.md): off unless SKIN_OWNERSHIP_ENFORCED is set; switch on with payments.
    skinOwnershipEnforced: skinOwnershipEnforcedFromEnv(),
  });
  // Practice streaks (0028) and the stored country (0031): both read/written by the profile sheet.
  const streakStore = postgresStreakStore(pool);
  const countryStore = postgresCountryStore(pool);
  const achievementsOf = achievementsCount(live.storage, economy);
  const service = new MatchService({
    storage: live.storage,
    config: edgeConfig,
    economy,
    streaks: streakStore,
    country: countryStore,
    // Live pings: the platform exposes SUPABASE_URL / SUPABASE_ANON_KEY to every function.
    // Missing values just mean the browser falls back to polling (P-11); no failure either way.
    ...(broadcaster ? { broadcaster } : {}),
  });
  // Accounts (docs/online/ACCOUNTS.md): Supabase injects SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY.
  const supaUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supaKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const accounts = createAccountsRouter({
    emailEnabled: Deno.env.get('EMAIL_ACCOUNTS_ENABLED') === 'true',
    links: postgresIdentityLinkStore(pool),
    storage: live.storage,
    auth: supaUrl && supaKey ? supabaseAuthProvider({ url: supaUrl, anonKey: supaKey, serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? null }) : null,
    authenticate: (t) => service.authenticate(t),
    now: () => service.serverNow(),
    country: countryStore,
    merge: (guestId, accountId) => mergeGuestIntoAccount(pool, { guestId, accountId, now: service.serverNow() }),
    erase: (playerId) => erasePlayerData(pool, { playerId, now: service.serverNow() }),
    forfeit: forfeitOpenMatches({ service, storage: live.storage, live: live.service }),
  });
  // Anonymous speed reports (speed/speed.ts): one store for the route and the admin summary.
  const speedStore = postgresSpeedStore(pool);
  // The inbox (docs/online/INBOX.md): one store for the players' route and the admin page.
  const inboxStore = postgresInboxStore(pool);
  // Ranked (docs/game/RANKED.md): its own search and tables; the match it makes is an ordinary live duel.
  const ranked = new RankedService({ store: postgresRankedStore(pool), storage: live.storage, live: live.service, server: edgeConfig, liveConfig: DEFAULT_LIVE_CONFIG,
    now: () => service.serverNow(), ...(live.notifier ? { notifier: live.notifier } : {}) });
  const app = createFetchApp({ service, config: edgeConfig, logger: log, country: countryStore, card: {
    achievementsOf,
    onlineBlitzBest: async (id) => (await streakStore.onlineBlitz(id, service.serverNow())).best,
  }, live: chainRouters(live.router(service), createRankedRouter({ ranked, authenticate: (t) => service.authenticate(t), now: () => service.serverNow() }), createChatRouter({ store: postgresChatStore(pool), service, storage: live.storage,
    ...(supaUrl && supaKey ? { notifier: chatNotifier(supaUrl, supaKey)! } : {}) }), createTerritoryChatRouter({ store: postgresTerritoryChatStore(pool), service, storage: live.storage, flags: serverFlags }), createWorldEconomyRouter({ economy, authenticate: (t) => service.authenticate(t), worldReadsPerIpPerHour: edgeConfig.rateLimits.worldPerIpPerHour }), createStreakRouter({ store: streakStore, authenticate: (t) => service.authenticate(t), now: () => service.serverNow(), achievementsOf }), createFeedbackRouter({ store: postgresFeedbackStore(pool), storage: live.storage, authenticate: (t) => service.authenticate(t), now: () => service.serverNow() }), createSpeedRouter({ store: speedStore, storage: live.storage, now: () => service.serverNow() }), accounts,
    createInboxRouter({ inbox: new InboxService(inboxStore, () => service.serverNow()), authenticate: (t) => service.authenticate(t), now: () => service.serverNow() }),
    createAdminRouter({ store: postgresAdminStore(pool), economy: economyStore, authenticate: (t) => service.authenticate(t), config: edgeConfig, now: () => service.serverNow(), rulesVersion: service.rulesVersion, storage: live.storage, pingDb: () => service.pingStorage(), log, sendEmail: edgeConfig.alertEmail?.key ? resendSender(edgeConfig.alertEmail.key) : null, flags: serverFlags, speed: speedStore, inbox: inboxStore })) });
  return { app, service, dbInfo: classifyDatabaseUrl(databaseUrl) };
};

const getRuntime = (): Promise<EdgeRuntime> => {
  if (!runtimePromise) {
    runtimePromise = buildRuntime().catch((error: unknown) => {
      // Never cache a failed boot: a transient connection problem must not permanently wedge the
      // isolate (the previous promise would have stayed rejected forever, turning every later
      // request into a 500).
      runtimePromise = null;
      throw error;
    });
  }
  return runtimePromise;
};

const normalizePath = (pathname: string): string => {
  let path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  for (const mount of ['/functions/v1/duel', '/duel']) {
    if (path === mount) return '/';
    if (path.startsWith(`${mount}/`)) return path.slice(mount.length) || '/';
  }
  return path;
};

/** A start/connection failure the caller can read: 503 when retryable, 500 when something else broke. */
const failureResponse = (error: unknown, cors: Record<string, string>): Response => {
  const message = error instanceof Error ? error.message : String(error);
  const missingSecret = message.includes('DATABASE_URL');
  const unavailable = !missingSecret && isConnectionAcquisitionError(error);
  const code = missingSecret ? 'DB_SECRET_MISSING' : unavailable ? 'DB_UNAVAILABLE' : 'EDGE_BOOT_ERROR';
  const body = missingSecret
    ? 'Set the DATABASE_URL Edge secret to the Transaction pooler URI (port 6543). See docs/DEPLOY-ONLINE.md.'
    : unavailable
      ? 'The duel database is briefly busy. Please retry in a moment.'
      : 'The duel API failed to start. Check Edge Function logs.';
  log(`EDGE_BOOT_ERROR ${code} ${safeErrorText(error)}`);
  return new Response(
    JSON.stringify({ ok: false, code, message: body, rulesVersion: CURRENT_RULES_VERSION, serverNow: Date.now() }),
    { status: missingSecret || unavailable ? 503 : 500, headers: { ...cors, 'content-type': 'application/json; charset=utf-8' } },
  );
};

Deno.serve(async (req) => {
  // Resolve CORS for THIS request: the allow-list may hold several front-end origins.
  const cors = corsFor(req);
  const corsJson = { ...cors, 'content-type': 'application/json; charset=utf-8' };
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  const url = new URL(req.url);
  const path = normalizePath(url.pathname);
  // Health is answered by the Edge entry so `?db=1` doubles as a connection diagnostic: it reports
  // which pooler the DATABASE_URL secret points at (classification only — never the URL or secret).
  if (req.method === 'GET' && path === '/v1/health') {
    const dbConfigured = Boolean(Deno.env.get('DATABASE_URL'));
    if (url.searchParams.get('db') !== '1') {
      return new Response(
        JSON.stringify({ ok: true, rulesVersion: CURRENT_RULES_VERSION, serverNow: Date.now(), dbConfigured, features: SERVER_FEATURES }),
        { status: 200, headers: corsJson },
      );
    }
    try {
      const runtime = await getRuntime();
      const startedDb = Date.now();
      await runtime.service.pingStorage();
      const body = {
        ok: true,
        rulesVersion: runtime.service.rulesVersion,
        serverNow: runtime.service.serverNow(),
        features: SERVER_FEATURES,
        db: { ok: true, ms: Date.now() - startedDb, pooler: runtime.dbInfo.kind, port: runtime.dbInfo.port },
      };
      return new Response(JSON.stringify(body), { status: 200, headers: corsJson });
    } catch (error: unknown) {
      return failureResponse(error, cors);
    }
  }
  try {
    const runtime = await getRuntime();
    return await runtime.app(req);
  } catch (error: unknown) {
    return failureResponse(error, cors);
  }
});
