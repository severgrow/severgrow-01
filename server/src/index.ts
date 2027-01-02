// Server entry point.
//
//   npm run server:dev                          # in-memory storage (dev only)
//   DATABASE_URL=postgres://… npm run server:dev # Postgres/Supabase
//
// A `.env` file (git-ignored) is read automatically by the npm scripts. The rules version is
// pinned in server/src/config.ts.
import { MemoryInboxStore } from './inbox/memory.js';
import { postgresInboxStore } from './inbox/postgres.js';
import { createInboxRouter } from './inbox/router.js';
import { InboxService } from './inbox/service.js';
import { pathToFileURL } from 'node:url';
import { DEFAULT_SERVER_CONFIG, corsOriginsFromEnv, adminPlayerIdsFromEnv, skinOwnershipEnforcedFromEnv } from './config.js';
import { createHttpServer } from './http.js';
import { MatchService } from './service.js';
import { MemoryStorage } from './storage/memory.js';
import { databaseUrlFromEnv, poolFromUrl, redactUrl } from './storage/pg-pool.js';
import { postgresStorage } from './storage/postgres.js';
import type { Storage } from './storage/types.js';
import { wireLiveNode } from './live/node.js';
import { chainRouters } from './feedback/feedback.js';
import { MemoryFeedbackStore } from './feedback/feedback.js';
import { feedbackRouterNode } from './feedback/node.js';
import { MemoryIdentityLinkStore } from './accounts/accounts.js';
import { memoryCountryStore, postgresCountryStore } from './accounts/country.js';
import { accountsRouterNode } from './accounts/node.js';
import { WorldEconomyService } from './seeds/service.js';
import { createWorldEconomyRouter } from './seeds/router.js';
import { MemoryWorldEconomyStore } from './seeds/memory.js';
import { postgresWorldEconomyStore } from './seeds/postgres.js';
import { createRankedRouter } from './ranked/router.js';
import { RankedService } from './ranked/service.js';
import { MemoryRankedStore } from './ranked/memory.js';
import { postgresRankedStore } from './ranked/postgres.js';
import { DEFAULT_LIVE_CONFIG } from './live/config.js';
import { chatNotifier } from './chat/notifier.js';
import { createChatRouter } from './chat/router.js';
import { createTerritoryChatRouter, memoryTerritoryChatStore, postgresTerritoryChatStore } from './chat/territory.js';
import { achievementsCount, createStreakRouter } from './streaks/router.js';
import { memoryBlitzResults, memoryStreakStore } from './streaks/store.js';
import { postgresStreakStore } from './streaks/postgres.js';
import { memoryChatStore } from './chat/memory.js';
import { postgresChatStore } from './chat/postgres.js';
import { adminRouterNode } from './admin/node.js';
import { MemorySpeedStore, createSpeedRouter, postgresSpeedStore } from './speed/speed.js';

const buildStorage = (): { storage: Storage; description: string } => {
  const url = databaseUrlFromEnv();
  if (!url) return { storage: new MemoryStorage(), description: 'in-memory (dev only: nothing is persisted)' };
  return { storage: postgresStorage(poolFromUrl(url)), description: `postgres (${redactUrl(url)})` };
};

export const startServer = async (options: { port?: number } = {}): Promise<{ port: number; storage: string; close: () => Promise<void> }> => {
  const config = {
    ...DEFAULT_SERVER_CONFIG,
    ...corsOriginsFromEnv(),
    // The dev/prod Node server reads the same allow-list the Edge entry does, so a second admin
    // needs only the env var set (docs/online/ADMIN.md) — never a code change.
    adminPlayerIds: Object.freeze(adminPlayerIdsFromEnv()),
  };
  const { storage, description } = buildStorage();
  const live = await wireLiveNode(storage, config, databaseUrlFromEnv()); // live duels: docs/online/LIVE.md
  const isMemory = storage instanceof MemoryStorage;
  const memoryFeedback = isMemory ? new MemoryFeedbackStore() : null;
  // Anonymous speed reports (speed/speed.ts): one store shared by the route and the admin summary.
  const speedStore = isMemory ? new MemorySpeedStore() : postgresSpeedStore(poolFromUrl(databaseUrlFromEnv()!));
  const memoryLinks = isMemory ? new MemoryIdentityLinkStore((p, k, n) => (storage as MemoryStorage).revokeTokensOfPlayer(p, k, n)) : null;
  // The memory store also serves the public profile's name + online-record halves, so it is given
  // the same storage the server uses (the Postgres store reads them in its one SQL statement).
  const economyStore = isMemory ? new MemoryWorldEconomyStore(live.storage) : postgresWorldEconomyStore(poolFromUrl(databaseUrlFromEnv()!));
  // A dev server signs sliced-proof tokens with a per-process secret unless one is configured.
  const economy = new WorldEconomyService(economyStore, live.storage, () => Date.now(), {
    resumeSecret: process.env.SEED_PROOF_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? crypto.randomUUID() + crypto.randomUUID(),
    skinOwnershipEnforced: skinOwnershipEnforcedFromEnv(),
  });
  // Practice streaks (0028) and the stored country (0031): read by every profile, written at sign-in.
  // ONE instance of each is shared with the routers below, so the dev server stores and reads the
  // same rows (two memory stores would silently disagree).
  const streakStore = isMemory
    ? memoryStreakStore({ blitzResults: memoryBlitzResults(live.storage) })
    : postgresStreakStore(poolFromUrl(databaseUrlFromEnv()!));
  const countryStore = isMemory ? memoryCountryStore() : postgresCountryStore(poolFromUrl(databaseUrlFromEnv()!));
  const achievementsOf = achievementsCount(live.storage, economy);
  const service = new MatchService({ storage: live.storage, config, economy, streaks: streakStore, country: countryStore });
  // The inbox (docs/online/INBOX.md): one store for the players' route and the admin page.
  const inboxStore = isMemory
    ? new MemoryInboxStore({ storage: storage as MemoryStorage, economy: economyStore as MemoryWorldEconomyStore, feedback: memoryFeedback })
    : postgresInboxStore(poolFromUrl(databaseUrlFromEnv()!));
  // The admin router (docs/online/ADMIN.md) shares the dev server's OWN in-memory stores, so the dashboard
  // shows the same reports/matches the running server serves. Postgres deployments get the SQL store.
  const admin = await adminRouterNode({
    storage,
    service,
    config,
    databaseUrl: databaseUrlFromEnv(),
    memory: { feedback: memoryFeedback, economy: economyStore instanceof MemoryWorldEconomyStore ? economyStore : null, links: memoryLinks },
    economyStore,
    speedStore,
    inbox: inboxStore,
    note: description,
  });
  const chatNotifications = chatNotifier(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_ANON_KEY ?? '');
  const ranked = new RankedService({
    store: isMemory ? new MemoryRankedStore(storage, live.store) : postgresRankedStore(poolFromUrl(databaseUrlFromEnv()!)),
    storage: live.storage, live: live.service, server: config, liveConfig: DEFAULT_LIVE_CONFIG, now: () => service.serverNow(),
    ...(live.notifier ? { notifier: live.notifier } : {}),
  });
  const server = createHttpServer({
    service,
    config,
    logger: (line) => console.log(line),
    live: chainRouters(
      live.router(service),
      createRankedRouter({ ranked, authenticate: (t) => service.authenticate(t), now: () => service.serverNow() }),
      createChatRouter({ service, storage: live.storage, ...(chatNotifications ? { notifier: chatNotifications } : {}), store: isMemory
        ? memoryChatStore(storage as MemoryStorage, memoryFeedback!)
        : postgresChatStore(poolFromUrl(databaseUrlFromEnv()!)) }),
      createTerritoryChatRouter({ service, storage: live.storage, flags: admin.flags, store: isMemory
        ? memoryTerritoryChatStore(storage)
        : postgresTerritoryChatStore(poolFromUrl(databaseUrlFromEnv()!)) }),
      createWorldEconomyRouter({ economy, authenticate: (t) => service.authenticate(t), worldReadsPerIpPerHour: config.rateLimits.worldPerIpPerHour }),
      createStreakRouter({ authenticate: (t) => service.authenticate(t), now: () => service.serverNow(), achievementsOf, store: streakStore }),
      await feedbackRouterNode(storage, service, databaseUrlFromEnv(), memoryFeedback),
      await accountsRouterNode(storage, service, databaseUrlFromEnv(), process.env, memoryLinks, countryStore, live.service),
      createInboxRouter({ inbox: new InboxService(inboxStore, () => service.serverNow()), authenticate: (t) => service.authenticate(t), now: () => service.serverNow() }),
      createSpeedRouter({ store: speedStore, storage: live.storage, now: () => service.serverNow() }),
      admin.router,
    ),
    country: countryStore,
    card: {
      achievementsOf,
      onlineBlitzBest: async (id) => (await streakStore.onlineBlitz(id, service.serverNow())).best,
    },
  });

  const port = options.port ?? Number(process.env.PORT ?? 8787);
  await new Promise<void>((resolve) => server.listen(port, resolve));
  const address = server.address();
  const actualPort = address !== null && typeof address === 'object' ? address.port : port;
  console.log(`futasaku duel server listening on http://localhost:${actualPort}`);
  console.log(`  rules version: ${service.rulesVersion}`);
  console.log(`  storage: ${description}`);
  console.log(`  admin allow-list (ADMIN_PLAYER_IDS): ${config.adminPlayerIds.join(', ') || '(empty — all admin routes locked)'}`);
  console.log(`  admin data source: ${admin.kind}`);

  return {
    port: actualPort,
    storage: description,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

/** A convenience for the CLI entry point: start, then stop on SIGINT/SIGTERM. */
const startAndWait = async (): Promise<void> => {
  const started = await startServer();
  const shutdown = () => void started.close().then(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
};

export { createHttpServer } from './http.js';
export { MatchService } from './service.js';
export type { Storage } from './storage/types.js';

/** True only when this file is the process entry point (never when imported by a test). */
const isEntryPoint = (): boolean => {
  const entry = process.argv[1];
  return entry !== undefined && import.meta.url === pathToFileURL(entry).href;
};

if (isEntryPoint()) {
  void startAndWait().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
