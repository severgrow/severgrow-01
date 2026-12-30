import { connectedCount } from '../territory-ranking.js';
import { againIfDeadlocked } from '../storage/deadlock.js';
import type { PgClient, PgPool } from '../storage/postgres.js';
import { newId } from '../ids.js';
import { canGrowOn, parseWorldCell, worldNeighbours } from '../world.js';
import {
  SEED_ECONOMY,
  WORLD_CHALLENGE_OPEN_LIMIT,
  WORLD_CHALLENGE_STALE_MS,
  WORLD_CHALLENGE_TTL_MS,
  utcDay,
} from './config.js';
import { planSeedReward } from './rewards.js';
import { stakedCellFor } from './stake.js';
import type {
  AdminCellResult,
  AdminSeedAdjustResult,
  CampaignClear,
  ChallengeRespondResult,
  ChallengeSendResult,
  ChallengeSettleResult,
  ClaimResult,
  SellResult,
  ReceiptRow,
  RewardInput,
  RewardResult,
  SeedWallet,
  TrainingTicket,
  WorldChallenge,
  WorldChallengeStatus,
  WorldDispute,
  WorldEconomyStore,
} from './types.js';
import { emptyWallet, isWorldSkinId } from './types.js';

const number = (v: unknown): number => Number(v ?? 0);
const walletFromRow = (r: Record<string, unknown>): SeedWallet => ({
  balance: number(r.balance),
  lifetimeEarned: number(r.lifetime_earned),
  lifetimeSpent: number(r.lifetime_spent),
  worldInvitationSeen: r.world_invitation_seen === true || r.world_invitation_seen === 't',
});
const lockedWallet = async (client: PgClient, playerId: string): Promise<SeedWallet> => {
  await client.query('insert into seed_wallets(player_id) values ($1) on conflict do nothing', [playerId]);
  const { rows } = await client.query('select * from seed_wallets where player_id = $1 for update', [playerId]);
  return walletFromRow(rows[0]!);
};
const transaction = <T>(pool: PgPool, work: (client: PgClient) => Promise<T>): Promise<T> => againIfDeadlocked(async () => {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release?.();
  }
});

const challengeFromRow = (r: Record<string, unknown>): WorldChallenge => ({
  id: String(r.id),
  cellId: String(r.cell_id),
  challengerId: String(r.challenger_id),
  defenderId: String(r.defender_id),
  status: String(r.status) as WorldChallengeStatus,
  stake: number(r.stake),
  // Absent when migration 0019 has not been applied yet: `select *` simply has no such key, and the
  // row then behaves as a legacy Seed-stake row. Sends are refused with a clear error in that state.
  stakeCellId: r.stake_cell_id == null ? null : String(r.stake_cell_id),
  createdAt: number(r.created_at),
  expiresAt: number(r.expires_at),
  respondedAt: r.responded_at == null ? null : number(r.responded_at),
  matchId: r.match_id == null ? null : String(r.match_id),
  winnerId: r.winner_id == null ? null : String(r.winner_id),
  resolvedAt: r.resolved_at == null ? null : number(r.resolved_at),
});

/**
 * Credit a wallet and record the matching positive ledger row in the caller's transaction. The
 * wallet row is created lazily, so a defender who has never earned Seeds can still be paid a stake.
 * Lifetime counters are deliberately untouched: this is a transfer, not an earning.
 */
/** Pays Seeds back inside a held transaction (also used by accounts/erase.ts for a refunded escrow). */
export const creditWallet = async (
  client: PgClient,
  playerId: string,
  amount: number,
  sourceKey: string,
  now: number,
): Promise<void> => {
  await client.query('insert into seed_wallets(player_id) values ($1) on conflict do nothing', [playerId]);
  const changed = await client.query('update seed_wallets set balance=balance+$2 where player_id=$1 returning *', [playerId, amount]);
  const wallet = walletFromRow(changed.rows[0]!);
  await client.query(
    `insert into seed_ledger(id,player_id,delta,balance_after,category,source_key,economy_version,created_at)
     values($1,$2,$3,$4,'world_challenge',$5,$6,$7)`,
    [newId(), playerId, amount, wallet.balance, sourceKey, SEED_ECONOMY.version, now],
  );
};

/**
 * Re-own a held cell, but ONLY while the expected holder still holds it. Returns true when the
 * ownership actually moved; that is the single condition that also bumps the world revision.
 */
const takeCell = async (
  client: PgClient,
  cellId: string,
  expectedOwnerId: string,
  toPlayerId: string,
  now: number,
): Promise<boolean> => {
  const updated = await client.query(
    `update world_claims
        set owner_id=$3, claimed_at=$4, source='challenge', purchase_request_key=null
      where cell_id=$1 and owner_id=$2
      returning cell_id`,
    [cellId, expectedOwnerId, toPlayerId, now],
  );
  return updated.rows.length > 0;
};

/** All debits, credits, caps and claims are checked and written inside Postgres transactions. */
export const postgresWorldEconomyStore = (pool: PgPool): WorldEconomyStore => {
  /**
   * Is `world_challenges.stake_cell_id` present (migration 0019)? Probed once per store. A missing
   * column must never make the game silently apply the WRONG rule: challenge sends are refused with
   * a clear error until the migration is applied, while rows written before it still settle under
   * their recorded Seed stake.
   */
  let stakeColumn: Promise<boolean> | null = null;
  const hasStakeColumn = (): Promise<boolean> => {
    stakeColumn ??= pool.query(
      `select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'world_challenges' and column_name = 'stake_cell_id'`,
    ).then((result) => result.rows.length > 0).catch(() => false);
    return stakeColumn;
  };
  /**
   * Is `player_tile_colours` present (migration 0020)? Probed once per store. An unmigrated database
   * must still serve the map — it simply has no stored choices, so every player keeps the colour
   * derived from their id — while a save is REFUSED with a clear code rather than lost.
   */
  let colourTable: Promise<boolean> | null = null;
  const hasColourTable = (): Promise<boolean> => {
    colourTable ??= pool.query(
      `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'player_tile_colours'`,
    ).then((result) => result.rows.length > 0).catch(() => false);
    return colourTable;
  };
  let skinTable: Promise<boolean> | null = null;
  const hasSkinTable = (): Promise<boolean> => {
    skinTable ??= pool.query(
      `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'player_tile_skins'`,
    ).then((result) => result.rows.length > 0).catch(() => false);
    return skinTable;
  };
  // Skin ownership (migration 0037): probed like the tables above, so an unmigrated database reads
  // as "no rows" (the free sets only) and never errors.
  let ownershipTable: Promise<boolean> | null = null;
  const hasOwnershipTable = (): Promise<boolean> => {
    ownershipTable ??= pool.query(
      `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'player_skin_ownership'`,
    ).then((result) => result.rows.length > 0).catch(() => false);
    return ownershipTable;
  };
  /**
   * Is `campaign_clears` present (migration 0021)? Probed once per store, exactly like the colour
   * table. An unmigrated database must keep serving the achievements page: the two clear-shape
   * achievements read zero, and recording a clear is a quiet no-op, never a lost campaign reward.
   */
  let campaignClearTable: Promise<boolean> | null = null;
  const hasCampaignClearTable = (): Promise<boolean> => {
    campaignClearTable ??= pool.query(
      `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'campaign_clears'`,
    ).then((result) => result.rows.length > 0).catch(() => false);
    return campaignClearTable;
  };
  return {
  async wallet(playerId) {
    const { rows } = await pool.query('select * from seed_wallets where player_id = $1', [playerId]);
    return rows[0] ? walletFromRow(rows[0]) : emptyWallet();
  },
  /**
   * The account's place, from its OWN verified clears: the same expression the public map's lateral
   * uses, scoped to one id. `campaign:c<chapter>-<level>` is the only key shape that counts; a
   * `lesson:10` receipt (which pays as a campaign mode) has no ordinal and correctly contributes
   * nothing. Null rather than 1 for a player who never cleared a level.
   */
  async campaignHighestLevel(playerId) {
    const { rows } = await pool.query(
      `select max((substring(source_key from '^campaign:c[0-9]+-([0-9]+)$'))::int) as level
         from seed_reward_receipts
        where player_id = $1 and mode = 'campaign'`,
      [playerId],
    );
    const level = rows[0]?.level;
    return level == null ? null : number(level);
  },
  async receiptKeys(playerId, prefix) {
    // `starts_with`, not LIKE: a prefix is data, never a pattern.
    const { rows } = await pool.query(
      'select source_key from seed_reward_receipts where player_id=$1 and starts_with(source_key, $2)',
      [playerId, prefix],
    );
    return rows.map((row) => String(row.source_key));
  },
  /**
   * ONE read for the whole board's ownership. `world_claims` is the finite, public set of held
   * cells (the seen world), never a player's history, so this stays bounded and needs no new
   * index: the read is a single scan and the achievements matcher does the counting in memory.
   */
  async claimedCells() {
    const { rows } = await pool.query('select cell_id, owner_id from world_claims order by cell_id');
    return rows.map((row) => ({ cellId: String(row.cell_id), ownerId: String(row.owner_id) }));
  },
  /**
   * The highest Campaign level for MANY players in ONE grouped statement (the receipts' primary
   * key is `(player_id, source_key)`), so "beat a higher branch" never costs one query per
   * opponent. A player with no matching receipt stays absent from the rows and reads `null`.
   */
  async campaignHighestLevels(playerIds) {
    const levels: Record<string, number | null> = {};
    for (const id of new Set(playerIds)) levels[id] = null;
    if (playerIds.length === 0) return levels;
    const { rows } = await pool.query(
      `select player_id, max((substring(source_key from '^campaign:c[0-9]+-([0-9]+)$'))::int) as level
         from seed_reward_receipts
        where player_id = any($1::uuid[]) and mode = 'campaign'
        group by player_id`,
      [playerIds],
    );
    for (const row of rows) {
      if (Object.hasOwn(levels, String(row.player_id))) levels[String(row.player_id)] = row.level == null ? null : number(row.level);
    }
    return levels;
  },
  async receiptRows(playerId) {
    const { rows } = await pool.query(
      `select source_key, mode, opponent_id, utc_day, awarded, created_at
         from seed_reward_receipts where player_id=$1 order by created_at asc`,
      [playerId],
    );
    return rows.map((row): ReceiptRow => ({
      sourceKey: String(row.source_key),
      mode: String(row.mode) as ReceiptRow['mode'],
      opponentId: row.opponent_id == null ? null : String(row.opponent_id),
      utcDay: String(row.utc_day),
      awarded: number(row.awarded),
      createdAt: number(row.created_at),
    }));
  },
  async campaignClears(playerId) {
    if (!(await hasCampaignClearTable())) return [];
    const { rows } = await pool.query('select * from campaign_clears where player_id=$1', [playerId]);
    return rows.map((row): CampaignClear => ({
      levelKey: String(row.level_key),
      levelNumber: number(row.level_number),
      turns: number(row.turns),
      throwDraws: number(row.throw_draws),
      blooms: number(row.blooms),
      grows: number(row.grows),
      finishedAt: number(row.finished_at),
    }));
  },
  async recordCampaignClear(playerId, clear) {
    if (!(await hasCampaignClearTable())) return;
    try {
      await pool.query(
        `insert into campaign_clears(player_id, level_key, level_number, turns, throw_draws, blooms, grows, finished_at)
         values($1,$2,$3,$4,$5,$6,$7,$8)
         on conflict (player_id, level_key) do update set
           level_number = excluded.level_number,
           turns = least(campaign_clears.turns, excluded.turns),
           throw_draws = least(campaign_clears.throw_draws, excluded.throw_draws),
           blooms = greatest(campaign_clears.blooms, excluded.blooms),
           grows = least(campaign_clears.grows, excluded.grows),
           finished_at = greatest(campaign_clears.finished_at, excluded.finished_at)`,
        [playerId, clear.levelKey, clear.levelNumber, clear.turns, clear.throwDraws, clear.blooms, clear.grows, clear.finishedAt],
      );
    } catch (error) {
      // A table that vanishes between the probe and the write is housekeeping, never a reason to
      // turn a verified campaign win into an error.
      if ((error as { code?: unknown } | null)?.code !== '42P01') throw error;
    }
  },
  async world() {
    // Probed once per store: catalogue reads.
    const colourTable = await hasColourTable();
    const skinTable = await hasSkinTable();
    // ONE STATEMENT, NO TRANSACTION (launch wave test, 2026-11-23). This is the read every Planet
    // viewer makes. It used to take a reserved connection for BEGIN / a FOR SHARE lock / the claims /
    // COMMIT; on the real server ten at once took 10-20 s or failed, and a stalled one recycled the
    // isolate's two connections under every other request (tests/world-read-one-statement.test.ts).
    // A single statement reads the revision and the claims from ONE snapshot (READ COMMITTED gives a
    // statement one snapshot), and a claim writer bumps the revision and inserts the claim in one
    // transaction, so the pair still always matches: both or neither. The revision rides on every row;
    // the left join keeps one row (with no claim) for an empty map. The owner's highest settled
    // Campaign level is the same lateral as before: the level id stays OPAQUE here (docs/online/ADMIN.md and
    // tests/campaign/isolation.test.ts), parsed from the recorded `campaign:c<chapter>-<level>` key.
    const result = await pool.query(`select (select revision from world_meta where version = 1) as revision,
                    c.cell_id, c.owner_id, c.claimed_at, c.owner_name, c.owner_level${colourTable ? ', c.colour_id' : ''}${skinTable ? ', c.skin_id' : ''}
               from (select 1) as one
               left join lateral (
                 select c.cell_id, c.owner_id, c.claimed_at, p.display_name as owner_name, lvl.level as owner_level${colourTable ? ', tc.colour_id' : ''}${skinTable ? ', ts.skin_id' : ''}
                   from world_claims c
                   join players p on p.id = c.owner_id${colourTable ? '\n                   left join player_tile_colours tc on tc.player_id = c.owner_id' : ''}${skinTable ? '\n                   left join player_tile_skins ts on ts.player_id = c.owner_id' : ''}
                   left join lateral (
                     select max((substring(r.source_key from '^campaign:c[0-9]+-([0-9]+)$'))::int) as level
                     from seed_reward_receipts r
                     where r.player_id = c.owner_id and r.mode = 'campaign'
                   ) lvl on true
               ) c on true
              order by c.cell_id`);
    const rows = result.rows;
    return {
      revision: number(rows[0]?.revision),
      claims: rows.filter((r) => r.cell_id != null).map((r) => ({
        cellId: String(r.cell_id), ownerId: String(r.owner_id),
        ownerName: r.owner_name == null ? null : String(r.owner_name),
        ownerLevel: r.owner_level == null ? null : number(r.owner_level),
        claimedAt: number(r.claimed_at),
        // No table (migration 0020 not applied yet) or no row for this owner: no choice, and the
        // service derives the player's default. The map never breaks on an unmigrated database.
        colourId: colourTable && r.colour_id != null ? number(r.colour_id) : null,
        skinId: skinTable && isWorldSkinId(r.skin_id) ? r.skin_id : null,
      })),
    };
  },
  /**
   * ONE PLAYER'S PUBLIC PROFILE — ONE statement, whatever the number of tiles or matches.
   *
   * WHY ONE. The Edge worker has a fixed compute budget per request. An earlier achievements
   * endpoint fanned out one query per fact and died at the budget (`WORKER_RESOURCE_LIMIT`, HTTP
   * 546). Everything below is therefore a single aggregate: scalar CTEs for name, tile count and
   * level, and one window-function pass over the player's FINISHED matches for games, wins and the
   * longest winning run. `publicProfile` in `server/tests/public-profile.test.ts` counts the
   * statements with a recording pool.
   *
   * WHAT IT MAY SELECT (the privacy allow-list, enforced here in the SQL, not by filtering after):
   * display name, campaign level, tile count, palette slot, and their online record. It never
   * touches `seed_wallets`, `player_tokens`, `player_identities`, `offline_stats`, device rows or
   * an email: those columns are not in this SELECT list, so they cannot leak from it.
   *
   * The colour-table probe is a cached catalogue read (no per-request cost after the first call).
   */
  async publicProfile(playerId) {
    const colourTable = await hasColourTable();
    const { rows } = await pool.query(
      `with me as (
         select p.display_name from players p where p.id = $1
       ), tiles as (
         select count(*)::int as tiles, coalesce(array_agg(c.cell_id), '{}'::text[]) as cell_ids from world_claims c where c.owner_id = $1
       ), level as (
         select max((substring(r.source_key from '^campaign:c[0-9]+-([0-9]+)$'))::int) as level
           from seed_reward_receipts r
          where r.player_id = $1 and r.mode = 'campaign'
       ), colour as (
         ${colourTable
           ? 'select colour_id from player_tile_colours where player_id = $1'
           : 'select null::smallint as colour_id'}
       ), played as (
         select coalesce((m.result->>'winner')::int = mp.seat, false) as won,
                coalesce(m.finished_at, m.updated_at) as ended_at,
                m.id
           from matches m
           join match_participants mp on mp.match_id = m.id and mp.player_id = $1
          where m.status = 'finished' and m.result is not null
       ), numbered as (
         select won, row_number() over (order by ended_at, id) as n from played
       ), runs as (
         select won, n - row_number() over (partition by won order by n) as grp from numbered
       )
       select me.display_name,
              level.level,
              tiles.tiles, tiles.cell_ids,
              colour.colour_id,
              (select count(*)::int from played) as games,
              (select count(*)::int from played where won) as wins,
              coalesce((select max(s.len) from (
                select won, count(*)::int as len from runs group by won, grp
              ) s where s.won), 0) as longest_streak
         from me
         cross join tiles
         cross join level
         left join colour on true`,
      [playerId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      displayName: row.display_name == null ? null : String(row.display_name),
      level: row.level == null ? null : number(row.level),
      tiles: number(row.tiles),
      connectedTiles: connectedCount(Array.isArray(row.cell_ids) ? row.cell_ids.filter((id): id is string => typeof id === 'string') : []),
      chosenColourId: row.colour_id == null ? null : number(row.colour_id),
      games: number(row.games),
      wins: number(row.wins),
      longestStreak: number(row.longest_streak),
    };
  },
  async colourChoice(playerId) {
    if (!(await hasColourTable())) return null;
    const { rows } = await pool.query('select colour_id, chosen_at from player_tile_colours where player_id = $1', [playerId]);
    const row = rows[0];
    return row ? { colourId: number(row.colour_id), chosenAt: number(row.chosen_at) } : null;
  },
  async setColourChoice(playerId, colourId, now) {
    // Refused, never silently dropped, when the table is missing: the picker says so instead of
    // pretending the choice was saved.
    if (!(await hasColourTable())) throw Object.assign(new Error('Colour migration pending.'), { code: 'COLOUR_MIGRATION_PENDING' });
    await pool.query(
      `insert into player_tile_colours(player_id, colour_id, chosen_at) values($1,$2,$3)
       on conflict (player_id) do update set colour_id = excluded.colour_id, chosen_at = excluded.chosen_at`,
      [playerId, colourId, now],
    );
  },
  async skinChoice(playerId) {
    if (!(await hasSkinTable())) return null;
    const { rows } = await pool.query('select skin_id from player_tile_skins where player_id = $1', [playerId]);
    const id = rows[0]?.skin_id;
    return isWorldSkinId(id) ? id : null;
  },
  async setSkinChoice(playerId, skinId, now) {
    if (!(await hasSkinTable())) throw Object.assign(new Error('Skin migration pending.'), { code: 'SKIN_MIGRATION_PENDING' });
    await pool.query(
      `insert into player_tile_skins(player_id, skin_id, chosen_at) values($1,$2,$3)
       on conflict (player_id) do update set skin_id = excluded.skin_id, chosen_at = excluded.chosen_at`,
      [playerId, skinId, now],
    ).catch((error: unknown) => {
      // A newer skin (Cap, Dune, Sakura, Void) on a database still checking an older list (before 0036):
      // "being updated", like a missing table, never a server error.
      if ((error as { code?: unknown } | null)?.code === '23514') throw Object.assign(new Error('Skin migration pending.'), { code: 'SKIN_MIGRATION_PENDING' });
      throw error;
    });
  },
  async ownedSkinRows(playerId) {
    if (!(await hasOwnershipTable())) return [];
    const { rows } = await pool.query('select skin_id from player_skin_ownership where player_id = $1', [playerId]);
    return rows.map((r) => r.skin_id).filter(isWorldSkinId);
  },
  async grantSkin({ playerId, skinId, source, now }) {
    if (!(await hasOwnershipTable())) throw Object.assign(new Error('Skin migration pending.'), { code: 'SKIN_MIGRATION_PENDING' });
    const { rows } = await pool.query(
      `insert into player_skin_ownership(player_id, skin_id, source, granted_at) values($1,$2,$3,$4)
       on conflict (player_id, skin_id) do nothing returning 1 as granted`,
      [playerId, skinId, source, now],
    );
    return { granted: rows.length > 0 };
  },
  async claim(playerId, cellId, requestId, now): Promise<ClaimResult> {
    return transaction(pool, async (client) => {
      const wallet = await lockedWallet(client, playerId);
      const prior = await client.query('select cell_id from world_claims where owner_id=$1 and purchase_request_key=$2', [playerId, requestId]);
      if (prior.rows[0]) {
        const meta = await client.query('select revision from world_meta where version=1');
        return { ok: true, cellId: String(prior.rows[0].cell_id), revision: number(meta.rows[0]?.revision), wallet, replayed: true };
      }
      // Serialize all claims before checking availability/adjacency and incrementing revision.
      const meta = await client.query('select revision from world_meta where version=1 for update');
      const revision = number(meta.rows[0]?.revision);
      const fail = (code: 'NO_FUNDS' | 'OCCUPIED' | 'NOT_ADJACENT' | 'INVALID_CELL'): ClaimResult =>
        ({ ok: false, code, revision, wallet });
      // Anywhere on the PLANET (owner, 2026-11-04: "Allow players to grow a tile anywhere in the
      // planet"; before that, anywhere on the seen map). `canGrowOn` owns the rule. Read under the
      // world lock above, so the claims it reads cannot move.
      if (!parseWorldCell(cellId)) return fail('INVALID_CELL');
      const all = await client.query('select cell_id from world_claims');
      if (!canGrowOn(cellId, all.rows.map((r) => String(r.cell_id)))) return fail('INVALID_CELL');
      if (all.rows.some((r) => String(r.cell_id) === cellId)) return fail('OCCUPIED');
      if (wallet.balance < SEED_ECONOMY.tileCost) return fail('NO_FUNDS');
      await client.query(
        `insert into world_claims(cell_id, owner_id, claimed_at, purchase_request_key, source)
         values($1,$2,$3,$4,'purchase')`, [cellId, playerId, now, requestId],
      );
      const updated = await client.query(
        `update seed_wallets set balance=balance-$2, lifetime_spent=lifetime_spent+$2
          where player_id=$1 and balance >= $2 returning *`, [playerId, SEED_ECONOMY.tileCost],
      );
      if (!updated.rows[0]) throw new Error('Wallet debit failed after locked balance check.');
      const next = walletFromRow(updated.rows[0]);
      await client.query(
        `insert into seed_ledger(id,player_id,delta,balance_after,category,source_key,economy_version,created_at)
         values($1,$2,$3,$4,'world_claim',$5,$6,$7)`,
        [newId(), playerId, -SEED_ECONOMY.tileCost, next.balance, `world:${requestId}`, SEED_ECONOMY.version, now],
      );
      await client.query('update world_meta set revision=revision+1 where version=1', []);
      return { ok: true, cellId, revision: revision + 1, wallet: next, replayed: false };
    });
  },
  async sell(playerId, cellId, requestId, now): Promise<SellResult> {
    return transaction(pool, async (client) => {
      const wallet = await lockedWallet(client, playerId);
      const sourceKey = `world-sale:${requestId}`;
      // Idempotent by request: the ledger row IS the receipt.
      const prior = await client.query('select 1 from seed_ledger where player_id=$1 and source_key=$2', [playerId, sourceKey]);
      if (prior.rows[0]) {
        const meta = await client.query('select revision from world_meta where version=1');
        return { ok: true, cellId, revision: number(meta.rows[0]?.revision), wallet, replayed: true };
      }
      // The tile's own lock comes first: a challenge being sent holds it, so the "busy" question below is
      // asked after that challenge is saved, never beside it (2026-12-30). Then the map's, as every claim takes
      // it. A settled duel takes the two in this same order.
      const held = await client.query('select owner_id from world_claims where cell_id=$1 for update', [cellId]);
      const meta = await client.query('select revision from world_meta where version=1 for update');
      const revision = number(meta.rows[0]?.revision);
      const fail = (code: 'NOT_OWNED' | 'CELL_BUSY' | 'INVALID_CELL'): SellResult => ({ ok: false, code, revision, wallet });
      if (!parseWorldCell(cellId)) return fail('INVALID_CELL');
      if (String(held.rows[0]?.owner_id ?? '') !== playerId) return fail('NOT_OWNED');
      const busySql = (await hasStakeColumn())
        ? "select 1 from world_challenges where (cell_id=$1 or stake_cell_id=$1) and status in ('pending','accepted')"
        : "select 1 from world_challenges where cell_id=$1 and status in ('pending','accepted')";
      const busy = await client.query(busySql, [cellId]);
      if (busy.rows.length) return fail('CELL_BUSY');
      await client.query('delete from world_claims where cell_id=$1 and owner_id=$2', [cellId, playerId]);
      const updated = await client.query(
        'update seed_wallets set balance=balance+$2 where player_id=$1 returning *', [playerId, SEED_ECONOMY.tileSaleReturn],
      );
      if (!updated.rows[0]) throw new Error('Wallet credit failed for a tile sale.');
      const next = walletFromRow(updated.rows[0]);
      await client.query(
        `insert into seed_ledger(id,player_id,delta,balance_after,category,source_key,economy_version,created_at)
         values($1,$2,$3,$4,'world_sale',$5,$6,$7)`,
        [newId(), playerId, SEED_ECONOMY.tileSaleReturn, next.balance, sourceKey, SEED_ECONOMY.version, now],
      );
      await client.query('update world_meta set revision=revision+1 where version=1', []);
      return { ok: true, cellId, revision: revision + 1, wallet: next, replayed: false };
    });
  },
  async settle(input: RewardInput): Promise<RewardResult> {
    return transaction(pool, async (client) => {
      const wallet = await lockedWallet(client, input.playerId);
      const old = await client.query('select awarded,denial from seed_reward_receipts where player_id=$1 and source_key=$2', [input.playerId, input.sourceKey]);
      if (old.rows[0]) {
        return { awarded: number(old.rows[0].awarded), reason: old.rows[0].denial == null ? null : String(old.rows[0].denial), wallet, replayed: true };
      }
      if (input.mode === 'training') {
        const ticket = await client.query('select * from training_seed_tickets where id=$1 for update', [input.trainingTicketId ?? '']);
        const t = ticket.rows[0];
        if (!t || String(t.player_id) !== input.playerId || t.used_at != null || number(t.expires_at) < input.now) {
          throw new Error('Invalid or expired Training ticket.');
        }
        await client.query('update training_seed_tickets set used_at=$2 where id=$1', [input.trainingTicketId, input.now]);
      }
      const day = utcDay(input.now);
      const totals = await client.query(
        `select
           count(*) filter (where mode=$3 and awarded>0) as mode_paid,
           count(*) filter (where mode=$3 and opponent_id=$4 and awarded>0) as pair_paid,
           coalesce(sum(awarded) filter (where mode <> 'campaign'),0) as total_earned
         from seed_reward_receipts where player_id=$1 and utc_day=$2`,
        [input.playerId, day, input.mode, input.opponentId],
      );
      const data = totals.rows[0]!;
      const decision = planSeedReward(input, {
        modePaid: number(data.mode_paid), pairPaid: number(data.pair_paid), totalEarned: number(data.total_earned),
      });
      await client.query(
        `insert into seed_reward_receipts(player_id,source_key,mode,opponent_id,utc_day,awarded,denial,economy_version,created_at)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [input.playerId, input.sourceKey, input.mode, input.opponentId, day, decision.amount, decision.reason, SEED_ECONOMY.version, input.now],
      );
      let next = wallet;
      if (decision.amount) {
        const changed = await client.query(
          `update seed_wallets set balance=balance+$2, lifetime_earned=lifetime_earned+$2
            where player_id=$1 returning *`, [input.playerId, decision.amount],
        );
        next = walletFromRow(changed.rows[0]!);
        await client.query(
          `insert into seed_ledger(id,player_id,delta,balance_after,category,source_key,economy_version,created_at,metadata)
           values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
          [newId(), input.playerId, decision.amount, next.balance, input.mode, input.sourceKey,
            SEED_ECONOMY.version, input.now, JSON.stringify({ outcome: input.outcome, campaignLevel: input.campaignLevel ?? null, lessonLevel: input.lessonLevel ?? null, achievementSeeds: input.achievementSeeds ?? null })],
        );
      }
      return { awarded: decision.amount, reason: decision.reason, wallet: next, replayed: false };
    });
  },
  async acknowledgeInvitation(playerId) {
    await pool.query(`insert into seed_wallets(player_id,world_invitation_seen) values($1,true)
      on conflict(player_id) do update set world_invitation_seen=true`, [playerId]);
  },
  async issueTrainingTicket(ticket: TrainingTicket) {
    await pool.query(
      `insert into training_seed_tickets(id,player_id,seed,bot_level,created_at,expires_at,used_at)
       values($1,$2,$3,$4,$5,$6,null)`,
      [ticket.id, ticket.playerId, ticket.seed, ticket.botLevel, ticket.createdAt, ticket.expiresAt],
    );
  },
  async trainingTicket(id) {
    const { rows } = await pool.query('select * from training_seed_tickets where id=$1', [id]);
    const r = rows[0];
    return r ? {
      id: String(r.id), playerId: String(r.player_id), seed: number(r.seed), botLevel: number(r.bot_level),
      createdAt: number(r.created_at), expiresAt: number(r.expires_at), usedAt: r.used_at == null ? null : number(r.used_at),
    } : null;
  },

  // ---- Territory challenges -------------------------------------------------
  //
  // The send path is the proven `claim()` shape: lock the wallet, then insert the escrow row, the
  // challenge row and the signed ledger entry in ONE transaction. Every settlement path locks the
  // challenge row first and moves the stake in that same transaction, so a retry can never pay
  // twice and the two players' balances always net to the value that existed before the challenge.

  async challenge(id) {
    const { rows } = await pool.query('select * from world_challenges where id=$1', [id]);
    return rows[0] ? challengeFromRow(rows[0]) : null;
  },

  async sendChallenge(input): Promise<ChallengeSendResult> {
    try {
      return await transaction(pool, async (client) => {
        const prior = await client.query('select * from world_challenges where challenger_id=$1 and request_key=$2', [input.challengerId, input.requestId]);
        if (prior.rows[0]) return { ok: true, challenge: challengeFromRow(prior.rows[0]), replayed: true };
        const fail = (code: Extract<ChallengeSendResult, { ok: false }>['code']): ChallengeSendResult => ({ ok: false, code });
        if (!parseWorldCell(input.cellId)) return fail('INVALID_CELL');
        const target = await client.query('select owner_id from world_claims where cell_id=$1', [input.cellId]);
        if (!target.rows[0]) return fail('NOT_OWNED');
        const defenderId = String(target.rows[0].owner_id);
        if (defenderId === input.challengerId) return fail('OWN_TILE');
        // Checked before the stake read below, which needs the column.
        if (!(await hasStakeColumn())) {
          // Never guess how a new challenge should settle. The send is refused until 0019 is applied.
          throw Object.assign(new Error('Apply server/migrations/0019_challenge_tile_stake.sql before challenging.'), { code: 'STAKE_COLUMN_MISSING' });
        }
        // `for update` serialises one player's sends: two at once could otherwise both pick the same
        // free tile as their stake (2026-10-29 abuse pass). The contested tile is locked with them, all in one
        // order, so neither side can sell a tile out from under the challenge (2026-12-30).
        const ground = await client.query(
          'select cell_id, owner_id from world_claims where owner_id=$1 or cell_id=$2 order by cell_id for update', [input.challengerId, input.cellId]);
        const contested = ground.rows.find((row) => String(row.cell_id) === input.cellId);
        if (String(contested?.owner_id ?? '') !== defenderId) return fail('NOT_OWNED');
        const own = { rows: ground.rows.filter((row) => String(row.owner_id) === input.challengerId) };
        // THE STAKE IS A TILE, NOT SEEDS (owner, 2026-10-29). The nearest own tile, deterministic on
        // ties; no wallet lock, no debit, no ledger row. A tile already staked in an open challenge,
        // or contested by one, backs nothing new (stake.ts).
        const riding = await client.query(
          `select cell_id, stake_cell_id, challenger_id from world_challenges where status in ('pending','accepted')
             and (challenger_id=$1 or cell_id = any($2::text[]))`,
          [input.challengerId, own.rows.map((row) => String(row.cell_id))],
        );
        const unavailable = new Set<string>();
        for (const row of riding.rows) {
          unavailable.add(String(row.cell_id));
          if (String(row.challenger_id) === input.challengerId && row.stake_cell_id != null) unavailable.add(String(row.stake_cell_id));
        }
        const stakeCellId = stakedCellFor(input.challengerId, input.cellId,
          own.rows.map((row) => ({ cellId: String(row.cell_id), ownerId: input.challengerId })), unavailable);
        if (stakeCellId === null) return fail('NO_TILE');
        if (!worldNeighbours(input.cellId).some((id) => own.rows.some((r) => String(r.cell_id) === id))) return fail('NOT_ADJACENT');
        const busy = await client.query("select 1 from world_challenges where cell_id=$1 and status in ('pending','accepted')", [input.cellId]);
        if (busy.rows.length) return fail('CELL_BUSY');
        const outgoing = await client.query("select count(*)::int as n from world_challenges where challenger_id=$1 and status in ('pending','accepted')", [input.challengerId]);
        if (number(outgoing.rows[0]?.n) >= WORLD_CHALLENGE_OPEN_LIMIT) return fail('TOO_MANY_OPEN');
        const incoming = await client.query("select count(*)::int as n from world_challenges where defender_id=$1 and status in ('pending','accepted')", [defenderId]);
        if (number(incoming.rows[0]?.n) >= WORLD_CHALLENGE_OPEN_LIMIT) return fail('DEFENDER_TOO_MANY');
        const id = newId();
        const inserted = await client.query(
          `insert into world_challenges(id,cell_id,challenger_id,defender_id,status,stake,stake_cell_id,request_key,created_at,expires_at)
           values($1,$2,$3,$4,'pending',0,$5,$6,$7,$8) returning *`,
          [id, input.cellId, input.challengerId, defenderId, stakeCellId, input.requestId, input.now, input.now + WORLD_CHALLENGE_TTL_MS],
        );
        return { ok: true, challenge: challengeFromRow(inserted.rows[0]!), replayed: false };
      });
    } catch (error) {
      // A genuine unique violation is one of the two database-enforced guarantees: the request key
      // (the send was already applied) or the one-open-per-cell index (somebody else got there
      // first). Both are normal outcomes, never a 500.
      const unique = typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505';
      if (!unique) throw error;
      const prior = await pool.query('select * from world_challenges where challenger_id=$1 and request_key=$2', [input.challengerId, input.requestId]);
      if (prior.rows[0]) return { ok: true, challenge: challengeFromRow(prior.rows[0]), replayed: true };
      return { ok: false, code: 'CELL_BUSY' };
    }
  },

  async respondChallenge(input): Promise<ChallengeRespondResult> {
    return transaction(pool, async (client) => {
      const locked = await client.query('select * from world_challenges where id=$1 for update', [input.id]);
      if (!locked.rows[0]) return { ok: false, code: 'CHALLENGE_NOT_FOUND' };
      const c = challengeFromRow(locked.rows[0]);
      if (c.defenderId !== input.defenderId) return { ok: false, code: 'CHALLENGE_NOT_FOUND' };
      if (c.status === 'accepted' && input.accept) return { ok: true, challenge: c, replayed: true };
      if (c.status === 'declined' && !input.accept) return { ok: true, challenge: c, replayed: true };
      if (c.status !== 'pending') return { ok: false, code: 'CHALLENGE_CLOSED' };
      if (input.accept && !input.matchId) return { ok: false, code: 'CHALLENGE_CLOSED' };
      if (input.accept) {
        const updated = await client.query(
          "update world_challenges set status='accepted', match_id=$2, responded_at=$3 where id=$1 returning *",
          [c.id, input.matchId, input.now],
        );
        return { ok: true, challenge: challengeFromRow(updated.rows[0]!), replayed: false };
      }
      const updated = await client.query(
        "update world_challenges set status='declined', responded_at=$2 where id=$1 returning *", [c.id, input.now],
      );
      // No refund for a tile-stake challenge: no Seeds were taken. Legacy Seed rows keep their refund.
      if (c.stakeCellId === null && c.stake > 0) {
        await creditWallet(client, c.challengerId, c.stake, `world-challenge:${c.id}:refund`, input.now);
      }
      return { ok: true, challenge: challengeFromRow(updated.rows[0]!), replayed: false };
    });
  },

  async settleChallenge(input): Promise<ChallengeSettleResult> {
    return transaction(pool, async (client) => {
      const locked = await client.query('select * from world_challenges where id=$1 for update', [input.id]);
      if (!locked.rows[0]) return { ok: false, code: 'CHALLENGE_NOT_FOUND' };
      const c = challengeFromRow(locked.rows[0]);
      if (c.challengerId !== input.playerId && c.defenderId !== input.playerId) {
        return { ok: false, code: 'NOT_PARTICIPANT' };
      }
      if (c.status === 'resolved') {
        return { ok: true, challenge: c, settled: false, winnerId: c.winnerId, cellId: c.cellId, replayed: true };
      }
      if (c.status !== 'accepted') return { ok: false, code: 'CHALLENGE_CLOSED' };
      // THE WINNER TAKES THE LOSER'S TILE (owner, 2026-10-29), and exactly ONE tile moves:
      //   challenger wins → the contested tile; the challenger keeps their stake tile.
      //   defender wins   → the challenger's stake tile; the defender keeps the contested tile.
      // A draw has no winner and nothing changes hands.
      // The row lock makes a concurrent second settlement wait, then see `resolved` above and replay
      // the stored result instead of transferring again.
      if (input.winnerId === c.challengerId) {
        if (await takeCell(client, c.cellId, c.defenderId, c.challengerId, input.now)) {
          await client.query('update world_meta set revision=revision+1 where version=1', []);
        }
      } else if (input.winnerId === c.defenderId) {
        if (c.stakeCellId !== null) {
          if (await takeCell(client, c.stakeCellId, c.challengerId, c.defenderId, input.now)) {
            await client.query('update world_meta set revision=revision+1 where version=1', []);
          }
        } else if (c.stake > 0) {
          // Legacy Seed-stake row: its recorded stake is the only thing the defender can still take.
          await creditWallet(client, c.defenderId, c.stake, `world-challenge:${c.id}:payout`, input.now);
        }
      } else if (c.stakeCellId === null && c.stake > 0) {
        await creditWallet(client, c.challengerId, c.stake, `world-challenge:${c.id}:refund`, input.now);
      }
      const updated = await client.query(
        "update world_challenges set status='resolved', winner_id=$2, resolved_at=$3 where id=$1 returning *",
        [c.id, input.winnerId, input.now],
      );
      const next = challengeFromRow(updated.rows[0]!);
      return { ok: true, challenge: next, settled: true, winnerId: next.winnerId, cellId: next.cellId, replayed: false };
    });
  },

  async challengesAwaitingSettlement() {
    const { rows } = await pool.query(
      `select c.* from world_challenges c join matches m on m.id = c.match_id
        where c.status='accepted' and m.status='finished' order by c.created_at asc limit 50`,
    );
    return rows.map(challengeFromRow);
  },

  /**
   * THE PUBLIC DISPUTE LIST — ONE statement for the whole map, whatever its size, on a read every
   * client performs. The predicate is exactly the partial index's (`world_challenges_one_open_idx`,
   * on `cell_id` where the status is open), so Postgres scans the open rows only; the same query
   * answers the map, the admin and the client marker layer, with no per-cell round trip.
   *
   * `live` is the phase, not a timestamp: a running linked duel has NOT resolved anything, so it is
   * still a dispute over the ground.
   */
  async disputedCells(): Promise<WorldDispute[]> {
    const { rows } = await pool.query(
      `select cell_id, challenger_id, defender_id, status
         from world_challenges
        where status in ('pending','accepted')
        order by cell_id`,
    );
    return rows.map((r) => ({
      cellId: String(r.cell_id),
      challengerId: String(r.challenger_id),
      defenderId: String(r.defender_id),
      live: String(r.status) === 'accepted',
    }));
  },

  async challengesInvolving(playerId, since) {
    const { rows } = await pool.query(
      `select * from world_challenges
        where (challenger_id=$1 and created_at >= $2)
           or (defender_id=$1 and (status in ('pending','accepted') or created_at >= $2))
        order by created_at desc limit 50`,
      [playerId, since],
    );
    return rows.map(challengeFromRow);
  },

  async expireChallenges(now) {
    // EVERY MAP READ CALLS THIS (service.world). Nothing is due on nearly every call, so a plain read
    // asks first and the locked transaction (a reserved connection: BEGIN, FOR UPDATE, COMMIT) is
    // opened only when something is (launch wave test, 2026-11-23: ten map reads at once took 10-20 s
    // on the real server while each held one of its isolate's two connections for this).
    const probe = await pool.query(
      `select exists (select 1 from world_challenges
          where (status='pending' and expires_at <= $1)
             or (status='accepted' and responded_at is not null and responded_at + $2 <= $1)) as due`,
      [now, WORLD_CHALLENGE_STALE_MS],
    );
    const due = probe.rows[0]?.due;
    if (due !== true && due !== 't') return 0;
    return transaction(pool, async (client) => {
      const due = await client.query(
        `select * from world_challenges
          where (status='pending' and expires_at <= $1)
             or (status='accepted' and responded_at is not null and responded_at + $2 <= $1)
          for update`,
        [now, WORLD_CHALLENGE_STALE_MS],
      );
      let changed = 0;
      let moved = 0;
      for (const row of due.rows) {
        const c = challengeFromRow(row);
        if (c.status === 'pending') {
          // Unanswered past this row's expires_at: the owner's decision is a forfeit. The challenger takes the
          // contested tile; their own staked tile was never escrowed, so it stays theirs. The
          // defender is never charged. (A legacy Seed row still gets its recorded stake back.)
          if (await takeCell(client, c.cellId, c.defenderId, c.challengerId, now)) moved += 1;
          if (c.stakeCellId === null && c.stake > 0) {
            await creditWallet(client, c.challengerId, c.stake, `world-challenge:${c.id}:payout`, now);
          }
          await client.query(
            "update world_challenges set status='expired', winner_id=$2, resolved_at=$3 where id=$1",
            [c.id, c.challengerId, now],
          );
        } else {
          // Accepted but unresolved for 7 days: close honestly. Nothing transfers.
          if (c.stakeCellId === null && c.stake > 0) {
            await creditWallet(client, c.challengerId, c.stake, `world-challenge:${c.id}:refund`, now);
          }
          await client.query("update world_challenges set status='stale', resolved_at=$2 where id=$1", [c.id, now]);
        }
        changed += 1;
      }
      // The map last, after every tile: the one order a settled duel and a sale use too.
      if (moved > 0) await client.query('update world_meta set revision=revision+$1 where version=1', [moved]);
      return changed;
    });
  },

  // ---- Owner edits from the admin dashboard ---------------------------------

  async adminAdjustSeeds(input): Promise<AdminSeedAdjustResult> {
    return transaction(pool, async (client) => {
      const wallet = await lockedWallet(client, input.playerId);
      const sourceKey = `admin:${input.requestId}`;
      // unique(player_id, source_key) makes the request id the idempotency key, under the wallet lock.
      const prior = await client.query('select delta from seed_ledger where player_id=$1 and source_key=$2', [input.playerId, sourceKey]);
      if (prior.rows[0]) return { ok: true, wallet, delta: number(prior.rows[0].delta), replayed: true };
      if (wallet.balance + input.delta < 0) return { ok: false, code: 'BELOW_ZERO', wallet };
      // Lifetime counters are untouched: an owner's test grant is neither earned nor spent by play.
      const changed = await client.query('update seed_wallets set balance=balance+$2 where player_id=$1 returning *', [input.playerId, input.delta]);
      const next = walletFromRow(changed.rows[0]!);
      await client.query(
        `insert into seed_ledger(id,player_id,delta,balance_after,category,source_key,economy_version,created_at,metadata)
         values($1,$2,$3,$4,'admin_adjust',$5,$6,$7,$8)`,
        [newId(), input.playerId, input.delta, next.balance, sourceKey, SEED_ECONOMY.version, input.now,
          JSON.stringify({ actorId: input.actorId, reason: input.reason })],
      );
      return { ok: true, wallet: next, delta: input.delta, replayed: false };
    });
  },

  async adminSetCell(input): Promise<AdminCellResult> {
    if (!parseWorldCell(input.cellId)) return { ok: false, code: 'INVALID_CELL' };
    return transaction(pool, async (client) => {
      // The same serialization point every claim takes, so an edit never interleaves with a purchase.
      const meta = await client.query('select revision from world_meta where version=1 for update');
      const revision = number(meta.rows[0]?.revision);
      const held = await client.query('select owner_id from world_claims where cell_id=$1 for update', [input.cellId]);
      const previousOwnerId = held.rows[0] ? String(held.rows[0].owner_id) : null;
      if (previousOwnerId === input.ownerId) {
        return { ok: true, cellId: input.cellId, previousOwnerId, ownerId: input.ownerId, changed: false, revision, challengesClosed: 0 };
      }
      // An open challenge on this cell — as the contested ground OR as the challenger's stake —
      // would otherwise settle against a tile that moved under it: close it as stale. Only a legacy
      // Seed escrow is handed back; nothing changes hands.
      const openSql = (await hasStakeColumn())
        ? "select * from world_challenges where (cell_id=$1 or stake_cell_id=$1) and status in ('pending','accepted') for update"
        : "select * from world_challenges where cell_id=$1 and status in ('pending','accepted') for update";
      const open = await client.query(openSql, [input.cellId]);
      for (const row of open.rows) {
        const c = challengeFromRow(row);
        if (c.stakeCellId === null && c.stake > 0) {
          await creditWallet(client, c.challengerId, c.stake, `world-challenge:${c.id}:refund`, input.now);
        }
        await client.query("update world_challenges set status='stale', resolved_at=$2 where id=$1", [c.id, input.now]);
      }
      if (input.ownerId === null) {
        // Cascades to this cell's (now all closed) challenge rows; their Seeds are already settled
        // in seed_ledger, which is never touched.
        await client.query('delete from world_claims where cell_id=$1', [input.cellId]);
      } else {
        await client.query(
          `insert into world_claims(cell_id, owner_id, claimed_at, purchase_request_key, source)
           values($1,$2,$3,null,'admin')
           on conflict (cell_id) do update set owner_id=excluded.owner_id, claimed_at=excluded.claimed_at,
             purchase_request_key=null, source='admin'`,
          [input.cellId, input.ownerId, input.now],
        );
      }
      await client.query('update world_meta set revision=revision+1 where version=1', []);
      return { ok: true, cellId: input.cellId, previousOwnerId, ownerId: input.ownerId, changed: true, revision: revision + 1, challengesClosed: open.rows.length };
    });
  },
  };
};
