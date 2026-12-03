// SKIN OWNERSHIP ON THE SERVER (owner, 2026-12-03: "Build now, switch on with payments"; free sets are
// "Garden + Volcano"; "the rest will be paid for real money"; Void is never for sale, it is earned by
// finishing campaign level 100). Guard:
//   - Garden (forest) and Volcano (ash) are always owned, by every player, with or without rows;
//   - a granted row (purchase / campaign / grant) adds that set; Void is owned once the server's OWN
//     verified campaign receipts reach level 100 (never a client claim);
//   - with the switch OFF (the default) a save of an unowned set is accepted exactly as before and only
//     logged; with it ON the save is refused with SKIN_NOT_OWNED and nothing is stored;
//   - GET /v1/world/skins/owned answers { ok, owned, enforced } for the token's own player;
//   - the owner's admin grant is admin-only, audited and idempotent;
//   - an unmigrated database (no 0037) reads as "no rows", never an error, and a grant says "being updated".
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SERVER_CONFIG, skinOwnershipEnforcedFromEnv } from '../src/config.js';
import { hashToken, newId, newToken } from '../src/ids.js';
import { MatchService } from '../src/service.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { createFetchApp } from '../src/fetch-app.js';
import { chainRouters } from '../src/feedback/feedback.js';
import { MemoryWorldEconomyStore } from '../src/seeds/memory.js';
import { WorldEconomyService } from '../src/seeds/service.js';
import { createWorldEconomyRouter } from '../src/seeds/router.js';
import { postgresWorldEconomyStore } from '../src/seeds/postgres.js';
import { CAMPAIGN_SKIN_LEVELS, FREE_SKIN_IDS, SKINS_FOR_SALE, VOID_SKIN_CAMPAIGN_LEVEL, WORLD_SKIN_IDS } from '../src/seeds/types.js';
import { memoryAdminStore } from '../src/admin/memory.js';
import { createAdminRouter } from '../src/admin/router.js';
import type { AdminAuditEntry, AdminStore } from '../src/admin/types.js';
import type { PlayerRecord } from '../src/storage/types.js';
import type { PgPool, PgQueryResult } from '../src/storage/postgres.js';

const player = (id: string): PlayerRecord => ({ id, kind: 'account', displayName: id, createdAt: 1, upgradedAt: 1 });

const setup = (enforced?: boolean) => {
  const a = player('player-a');
  const store = new MemoryWorldEconomyStore();
  const lines: string[] = [];
  const service = new WorldEconomyService(store, new MemoryStorage(), () => 42, {
    ...(enforced === undefined ? {} : { skinOwnershipEnforced: enforced }),
    log: (line) => lines.push(line),
  });
  const router = createWorldEconomyRouter({ economy: service, authenticate: async (token) => {
    if (token === 'a') return a;
    throw new Error('Unauthorised');
  } });
  const call = (method: 'GET' | 'POST', path: string, body?: unknown) => router(
    new Request(`http://test.local${path}`, {
      method, headers: { authorization: 'Bearer a', 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }), path);
  return { a, store, service, lines, call };
};

/** Gives `playerId` verified first clears up to `level` (the server's own receipts). */
const clearUpTo = async (store: MemoryWorldEconomyStore, playerId: string, level: number) => {
  vi.spyOn(store, 'campaignHighestLevel').mockImplementation(async (id: string) => (id === playerId ? level : null));
};

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe('which sets a player owns', () => {
  it('Garden and Volcano are free for everyone, with no rows at all', async () => {
    expect([...FREE_SKIN_IDS]).toEqual(['forest', 'ash']);
    const h = setup();
    expect(await h.service.ownedSkins(h.a)).toEqual(['forest', 'ash']);
  });

  it('a granted row adds that set, listed in catalogue order', async () => {
    const h = setup();
    await h.store.grantSkin({ playerId: h.a.id, skinId: 'sakura', source: 'purchase', now: 7 });
    await h.store.grantSkin({ playerId: h.a.id, skinId: 'water', source: 'grant', now: 8 });
    expect(await h.service.ownedSkins(h.a)).toEqual(['forest', 'ash', 'water', 'sakura']);
    // Another player's rows never leak in.
    expect(await h.service.ownedSkins(player('player-b'))).toEqual(['forest', 'ash']);
  });

  // OWNER CHANGED THE RULE (2026-12-03, "give 2 or 3 for progression and the rest to be sold"): the
  // campaign gives Dune at 30 and Ocean at 60 as well as Void at 100 (was: Void only).
  it('the campaign sets are owned once the verified record reaches 30, 60 and 100', async () => {
    expect(VOID_SKIN_CAMPAIGN_LEVEL).toBe(100);
    expect(CAMPAIGN_SKIN_LEVELS).toEqual({ dune: 30, water: 60, void: 100 });
    const h = setup();
    await clearUpTo(h.store, h.a.id, 29);
    expect(await h.service.ownedSkins(h.a)).toEqual(['forest', 'ash']);
    await clearUpTo(h.store, h.a.id, 30);
    expect(await h.service.ownedSkins(h.a)).toEqual(['forest', 'ash', 'dune']);
    await clearUpTo(h.store, h.a.id, 99);
    expect(await h.service.ownedSkins(h.a)).toEqual(['forest', 'ash', 'water', 'dune']);
    await clearUpTo(h.store, h.a.id, 100);
    expect(await h.service.ownedSkins(h.a)).toEqual(['forest', 'ash', 'water', 'dune', 'void']);
  });
  it('the sold sets are never given by the campaign, only by a row', async () => {
    expect([...SKINS_FOR_SALE]).toEqual(['sakura', 'toxic', 'cap']);
    const h = setup();
    await clearUpTo(h.store, h.a.id, 100);
    for (const id of SKINS_FOR_SALE) expect(await h.service.ownedSkins(h.a)).not.toContain(id);
  });

  it('a second grant of the same set is a no-op that reports it was already owned', async () => {
    const h = setup();
    expect(await h.store.grantSkin({ playerId: h.a.id, skinId: 'cap', source: 'grant', now: 1 })).toEqual({ granted: true });
    expect(await h.store.grantSkin({ playerId: h.a.id, skinId: 'cap', source: 'purchase', now: 2 })).toEqual({ granted: false });
    expect(h.store.skinOwnership.get(h.a.id)?.get('cap')).toEqual({ source: 'grant', grantedAt: 1 });
  });
});

describe('saving a skin with the switch OFF (today)', () => {
  it('is off unless SKIN_OWNERSHIP_ENFORCED says so', () => {
    vi.stubEnv('SKIN_OWNERSHIP_ENFORCED', '');
    expect(skinOwnershipEnforcedFromEnv()).toBe(false);
    for (const off of ['0', 'false', 'off', 'no', 'maybe']) { vi.stubEnv('SKIN_OWNERSHIP_ENFORCED', off); expect(skinOwnershipEnforcedFromEnv()).toBe(false); }
    for (const on of ['1', 'true', 'TRUE', 'on', 'yes']) { vi.stubEnv('SKIN_OWNERSHIP_ENFORCED', on); expect(skinOwnershipEnforcedFromEnv()).toBe(true); }
    expect(setup().service.skinOwnershipEnforced).toBe(false);
  });

  it('accepts every one of the eight sets exactly as before, logging the unowned ones only', async () => {
    const h = setup();
    for (const skin of WORLD_SKIN_IDS) {
      expect((await h.call('POST', '/v1/world/skin', { skin }))?.body).toEqual({ ok: true, skin });
      expect(h.store.skins.get(h.a.id)).toBe(skin);
    }
    expect(h.lines).toHaveLength(WORLD_SKIN_IDS.length - FREE_SKIN_IDS.length);
    expect(h.lines.every((l) => l.startsWith('SKIN_NOT_OWNED_ACCEPTED player:player-a skin:'))).toBe(true);
    expect(h.service.unownedSkinSaves).toBe(6);
  });

  it('still accepts the save when the ownership read itself fails', async () => {
    const h = setup();
    vi.spyOn(h.store, 'ownedSkinRows').mockRejectedValue(new Error('db down'));
    expect(await h.service.chooseSkin(h.a, 'toxic')).toBe('toxic');
    expect(h.store.skins.get(h.a.id)).toBe('toxic');
  });
});

describe('saving a skin with the switch ON (when payments go live)', () => {
  it('refuses an unowned set with SKIN_NOT_OWNED and keeps the old choice', async () => {
    const h = setup(true);
    expect((await h.call('POST', '/v1/world/skin', { skin: 'ash' }))?.body).toEqual({ ok: true, skin: 'ash' });
    for (const skin of ['water', 'toxic', 'cap', 'dune', 'sakura', 'void']) {
      await expect(h.call('POST', '/v1/world/skin', { skin })).rejects.toMatchObject({ code: 'SKIN_NOT_OWNED', status: 403 });
    }
    expect(h.store.skins.get(h.a.id)).toBe('ash');
  });

  it('accepts a granted set and Void after level 100', async () => {
    const h = setup(true);
    await h.store.grantSkin({ playerId: h.a.id, skinId: 'dune', source: 'purchase', now: 1 });
    expect(await h.service.chooseSkin(h.a, 'dune')).toBe('dune');
    await clearUpTo(h.store, h.a.id, 100);
    expect(await h.service.chooseSkin(h.a, 'void')).toBe('void');
  });

  it('still validates the id first: an unknown set is INVALID_REQUEST, not SKIN_NOT_OWNED', async () => {
    const h = setup(true);
    await expect(h.service.chooseSkin(h.a, 'kingdom')).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
  });
});

describe('GET /v1/world/skins/owned', () => {
  it('answers { ok, owned, enforced } for the token owner', async () => {
    const off = setup();
    expect((await off.call('GET', '/v1/world/skins/owned'))?.body).toEqual({ ok: true, owned: ['forest', 'ash'], enforced: false });
    const on = setup(true);
    await on.store.grantSkin({ playerId: on.a.id, skinId: 'toxic', source: 'grant', now: 1 });
    expect((await on.call('GET', '/v1/world/skins/owned'))?.body).toEqual({ ok: true, owned: ['forest', 'ash', 'toxic'], enforced: true });
  });

  it('needs a signed-in caller', async () => {
    const h = setup();
    const router = createWorldEconomyRouter({ economy: h.service, authenticate: async () => { throw Object.assign(new Error('no'), { code: 'UNAUTHORIZED' }); } });
    await expect(router(new Request('http://test.local/v1/world/skins/owned'), '/v1/world/skins/owned')).rejects.toBeTruthy();
  });
});

describe('a database without migration 0037', () => {
  const pool = (migrated: boolean, rows: string[] = []): PgPool & { sql: string[] } => {
    const sql: string[] = [];
    return {
      sql,
      query: async (text: string, params?: unknown[]): Promise<PgQueryResult> => {
        sql.push(text);
        if (text.includes('information_schema.tables')) {
          const table = String(params?.[0] ?? text);
          if (text.includes('player_skin_ownership') || table === 'player_skin_ownership') return { rows: migrated ? [{ present: 1 }] : [] };
          return { rows: [{ present: 1 }] };
        }
        if (text.includes('from player_skin_ownership')) return { rows: rows.map((skin_id) => ({ skin_id })) };
        if (text.includes('insert into player_skin_ownership')) return { rows: [{ granted: 1 }] };
        return { rows: [] };
      },
      connect: async () => { throw new Error('no reserve'); },
    };
  };

  it('reads as "no rows": the free sets only, never an error', async () => {
    const p = pool(false);
    const service = new WorldEconomyService(postgresWorldEconomyStore(p), new MemoryStorage(), () => 42, { skinOwnershipEnforced: true });
    expect(await service.ownedSkins(player('p'))).toEqual(['forest', 'ash']);
    expect(p.sql.some((s) => s.includes('from player_skin_ownership'))).toBe(false);
  });

  it('reads the rows once migrated, ignoring an unknown stored id', async () => {
    const service = new WorldEconomyService(postgresWorldEconomyStore(pool(true, ['cap', 'kingdom'])), new MemoryStorage(), () => 42);
    expect(await service.ownedSkins(player('p'))).toEqual(['forest', 'ash', 'cap']);
  });

  it('a grant before 0037 says "being updated"', async () => {
    const store = postgresWorldEconomyStore(pool(false));
    await expect(store.grantSkin!({ playerId: 'p', skinId: 'cap', source: 'grant', now: 1 })).rejects.toMatchObject({ code: 'SKIN_MIGRATION_PENDING' });
  });

  it('migration 0037 makes the table with the agreed shape, sources and RLS', () => {
    const sql = readFileSync(new URL('../migrations/0037_skin_ownership.sql', import.meta.url), 'utf8');
    expect(sql).toContain('create table if not exists player_skin_ownership');
    expect(sql).toMatch(/primary key \(player_id, skin_id\)/);
    expect(sql).toContain("check (source in ('purchase', 'campaign', 'grant'))");
    expect(sql).toContain("check (skin_id in ('forest', 'ash', 'water', 'toxic', 'cap', 'dune', 'sakura', 'void'))");
    expect(sql).toContain('alter table player_skin_ownership enable row level security');
    expect(sql).toContain('revoke all on player_skin_ownership from anon');
    expect(sql).toContain('revoke all on player_skin_ownership from authenticated');
  });
});

describe('the owner grants a set from the admin API', () => {
  const ADMIN_ID = '37e3d4d0-a34c-45b3-bc61-992fcf392912';
  const NOW = 1_760_000_000_000;
  const adminSetup = () => {
    const storage = new MemoryStorage();
    const config = { ...DEFAULT_SERVER_CONFIG, corsOrigins: ['*'], adminPlayerIds: [ADMIN_ID] };
    const economy = new MemoryWorldEconomyStore();
    const service = new MatchService({ storage, config, now: () => NOW });
    const base = memoryAdminStore({ storage, feedback: null as never, economy, links: null as never });
    const audits: AdminAuditEntry[] = [];
    const store: AdminStore = { ...base, audit: async (entry) => { audits.push(entry); await base.audit(entry); } };
    const admin = createAdminRouter({
      store, economy, authenticate: (t) => service.authenticate(t), config, now: () => NOW,
      rulesVersion: service.rulesVersion, storage, log: () => undefined,
    });
    const app = createFetchApp({ service, config, live: chainRouters(async () => null, admin) });
    const makePlayer = async (id: string | null) => {
      const p: PlayerRecord = { id: id ?? newId(), kind: 'account', displayName: 'P', createdAt: NOW, upgradedAt: NOW };
      await storage.createPlayer(p);
      const token = newToken();
      await storage.issueToken({ id: newId(), playerId: p.id, tokenHash: hashToken(token), createdAt: NOW, revokedAt: null });
      return { player: p, token };
    };
    const post = async (path: string, token: string | null, body: unknown) => {
      const res = await app(new Request(`http://x${path}`, {
        method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
      }));
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    };
    return { economy, audits, makePlayer, post };
  };

  it('is admin-only: 401 without a token, 403 for a normal player, nothing stored', async () => {
    const t = adminSetup();
    const p = await t.makePlayer(null);
    const path = `/v1/admin/players/${p.player.id}/skins`;
    expect((await t.post(path, null, { skin: 'cap', reason: 'gift' })).status).toBe(401);
    expect((await t.post(path, p.token, { skin: 'cap', reason: 'gift' })).status).toBe(403);
    expect(t.economy.skinOwnership.size).toBe(0);
  });

  it('grants once, audits it, and a repeat reports already-owned', async () => {
    const t = adminSetup();
    const admin = await t.makePlayer(ADMIN_ID);
    const p = await t.makePlayer(null);
    const path = `/v1/admin/players/${p.player.id}/skins`;
    const first = await t.post(path, admin.token, { skin: 'sakura', reason: 'launch thank-you' });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ ok: true, playerId: p.player.id, skin: 'sakura', granted: true });
    expect(t.economy.skinOwnership.get(p.player.id)?.get('sakura')).toEqual({ source: 'grant', grantedAt: NOW });
    expect(t.audits.map((a) => [a.action, a.targetId, a.detail])).toEqual([['skin.grant', p.player.id, { skin: 'sakura', reason: 'launch thank-you' }]]);
    const again = await t.post(path, admin.token, { skin: 'sakura', reason: 'launch thank-you' });
    expect(again.body).toMatchObject({ ok: true, granted: false });
    expect(t.audits).toHaveLength(1);
  });

  it('refuses a free set, an unknown set, a missing reason and an unknown player', async () => {
    const t = adminSetup();
    const admin = await t.makePlayer(ADMIN_ID);
    const p = await t.makePlayer(null);
    const path = `/v1/admin/players/${p.player.id}/skins`;
    for (const body of [{ skin: 'forest', reason: 'free' }, { skin: 'ash', reason: 'free' }, { skin: 'kingdom', reason: 'gone' }, { skin: 'cap', reason: '' }]) {
      expect((await t.post(path, admin.token, body)).status).toBe(400);
    }
    expect((await t.post(`/v1/admin/players/${newId()}/skins`, admin.token, { skin: 'cap', reason: 'gift' })).status).toBe(404);
    expect((await t.post('/v1/admin/players/not-a-uuid/skins', admin.token, { skin: 'cap', reason: 'gift' })).status).toBe(400);
    expect(t.economy.skinOwnership.size).toBe(0);
  });
});
