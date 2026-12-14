import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { poolFromUrl } from '../src/storage/pg-pool.js';
import { postgresStorage } from '../src/storage/postgres.js';
import { postgresWorldEconomyStore } from '../src/seeds/postgres.js';
import { WORLD_CELLS, worldNeighbours } from '../src/world.js';
import { LAUNCH_BONUS_MULTIPLIER, SEED_ECONOMY, campaignSeedReward } from '../src/seeds/config.js';
import type { PgPool } from '../src/storage/postgres.js';
import type { WorldSnapshot } from '../src/seeds/types.js';

const url = process.env.DATABASE_URL;
const enabled = process.env.REQUIRE_DATABASE === '1' && !!url;

describe.skipIf(!enabled)('Seeds and claims on real Postgres', () => {
  let pool: PgPool;
  let world: ReturnType<typeof postgresWorldEconomyStore>;
  let a: string;
  let b: string;
  let contestedCell: string;
  let adjacentCell: string;
  beforeAll(async () => {
    pool = poolFromUrl(url!);
    world = postgresWorldEconomyStore(pool);
    const players = postgresStorage(pool);
    a = crypto.randomUUID(); b = crypto.randomUUID();
    for (const id of [a, b]) await players.createPlayer({ id, kind: 'guest', displayName: `Test ${id.slice(0, 4)}`, createdAt: Date.now(), upgradedAt: null });
  });
  afterAll(async () => { await (pool as PgPool & { end?: () => Promise<void> }).end?.(); });

  const credit = async (playerId: string, key: string) => world.settle({
    playerId, sourceKey: key, mode: 'campaign', outcome: 'win', opponentId: null, campaignLevel: 1, now: Date.now(),
  });
  /**
   * What one Campaign level-1 first clear pays. RULE CHANGE (owner, 2026-10-26): the beta doubles
   * every payout, so this is 100 while `LAUNCH_BONUS_MULTIPLIER` is 2 and 50 once it is reverted to 1.
   */
  const levelOne = campaignSeedReward(1)!;
  const LEVEL_ONE_PAYS = (levelOne.firstWin + levelOne.chapter) * LAUNCH_BONUS_MULTIPLIER;
  /**
   * Credit level-1 clears until the wallet holds one tile's price, and prove it holds EXACTLY that,
   * whatever the payout per clear is (one clear during the beta doubling, two without it).
   */
  const fundOneTile = async (playerId: string) => {
    while ((await world.wallet(playerId)).balance < SEED_ECONOMY.tileCost) await credit(playerId, `campaign:${crypto.randomUUID()}`);
    expect((await world.wallet(playerId)).balance).toBe(SEED_ECONOMY.tileCost);
  };
  const freePair = async (): Promise<[string, string]> => {
    const held = new Set((await world.world()).claims.map((claim) => claim.cellId));
    for (const cell of WORLD_CELLS) {
      if (held.has(cell.id)) continue;
      const neighbour = worldNeighbours(cell.id).find((id) => !held.has(id));
      if (neighbour) return [cell.id, neighbour];
    }
    throw new Error('No adjacent free world tiles remain in the test database.');
  };

  it('settles duplicates once and keeps a balanced auditable ledger', async () => {
    const key = `campaign:${crypto.randomUUID()}`;
    const [first, second] = await Promise.all([credit(a, key), credit(a, key)]);
    expect([first.awarded, second.awarded].sort()).toEqual([LEVEL_ONE_PAYS, LEVEL_ONE_PAYS]);
    expect([first.replayed, second.replayed].sort()).toEqual([false, true]);
    const { rows } = await pool.query('select count(*)::int as n from seed_ledger where player_id=$1 and source_key=$2', [a, key]);
    expect(Number(rows[0]?.n)).toBe(1);
  });

  it('serializes competing owners and never debits a rejected claim', async () => {
    await credit(a, `campaign:${crypto.randomUUID()}`);
    await credit(b, `campaign:${crypto.randomUUID()}`);
    await credit(b, `campaign:${crypto.randomUUID()}`);
    const beforeA = await world.wallet(a), beforeB = await world.wallet(b);
    const [cell, adjacent] = await freePair();
    contestedCell = cell;
    adjacentCell = adjacent;
    const [one, two] = await Promise.all([
      world.claim(a, cell, `req-${crypto.randomUUID()}`, Date.now()),
      world.claim(b, cell, `req-${crypto.randomUUID()}`, Date.now()),
    ]);
    expect([one.ok, two.ok].filter(Boolean)).toHaveLength(1);
    expect((await world.wallet(a)).balance + (await world.wallet(b)).balance).toBe(beforeA.balance + beforeB.balance - 100);
    expect((await world.world()).claims.filter((claim) => claim.cellId === cell)).toHaveLength(1);
  });

  it('a purchase request replays without a second charge', async () => {
    const buyer = (await world.world()).claims.find((claim) => claim.cellId === contestedCell)!.ownerId;
    const requestId = `req-${crypto.randomUUID()}`;
    await credit(buyer, `campaign:${crypto.randomUUID()}`);
    await credit(buyer, `campaign:${crypto.randomUUID()}`);
    const first = await world.claim(buyer, adjacentCell, requestId, Date.now());
    expect(first.ok).toBe(true);
    const again = await world.claim(buyer, adjacentCell, requestId, Date.now());
    expect(again).toMatchObject({ ok: true, replayed: true });
    expect((await world.wallet(buyer)).balance).toBe(first.wallet.balance);
  });

  it('two simultaneous purchases from one 100-Seed wallet cannot overspend', async () => {
    const playerId = crypto.randomUUID();
    await postgresStorage(pool).createPlayer({ id: playerId, kind: 'guest', displayName: 'Concurrent', createdAt: Date.now(), upgradedAt: null });
    // Exactly one tile's price, however much a clear pays (two credits make two tiles' price during
    // the beta doubling, which would let both purchases succeed honestly).
    await fundOneTile(playerId);
    const [firstCell, secondCell] = await freePair();
    const [left, right] = await Promise.all([
      world.claim(playerId, firstCell, `req-${crypto.randomUUID()}`, Date.now()),
      world.claim(playerId, secondCell, `req-${crypto.randomUUID()}`, Date.now()),
    ]);
    expect([left.ok, right.ok].filter(Boolean)).toHaveLength(1);
    expect((await world.wallet(playerId)).balance).toBe(0);
    expect((await world.world()).claims.filter((claim) => claim.ownerId === playerId)).toHaveLength(1);
  });

  it('publishes a renamed owner without changing cell ownership', async () => {
    const before = (await world.world()).claims.find((claim) => claim.cellId === contestedCell)!;
    await pool.query('update players set display_name=$2 where id=$1', [before.ownerId, 'Willow Name']);
    const after = (await world.world()).claims.find((claim) => claim.cellId === contestedCell)!;
    expect(after.ownerId).toBe(before.ownerId);
    expect(after.ownerName).toBe('Willow Name');
  });

  it('never pairs a new revision with an old ownership list during concurrent reads', async () => {
    const playerId = crypto.randomUUID();
    await postgresStorage(pool).createPlayer({ id: playerId, kind: 'guest', displayName: 'Reader', createdAt: Date.now(), upgradedAt: null });
    await fundOneTile(playerId);
    const [cell] = await freePair();
    // The revision is NOT the number of claims (selling a tile since 2026-10-27, admin moves and
    // challenge transfers all bump it without adding a claim). The promise is the pairing: every
    // snapshot is the state before this claim (r0 with the old list) or after it (r0 + 1 with the old
    // list plus the new cell), never a new revision with an old list or the reverse.
    const ownership = (snapshot: WorldSnapshot) => snapshot.claims.map((claim) => `${claim.cellId}=${claim.ownerId}`).sort();
    const before = await world.world();
    const beforeList = ownership(before);
    const afterList = [...beforeList, `${cell}=${playerId}`].sort();
    const [reads, claimed] = await Promise.all([
      Promise.all(Array.from({ length: 24 }, () => world.world())),
      world.claim(playerId, cell, `req-${crypto.randomUUID()}`, Date.now())
        .then(async (result) => ({ result, snapshot: await world.world() })),
    ]);
    expect(claimed.result).toMatchObject({ ok: true, revision: before.revision + 1 });
    for (const snapshot of [...reads, claimed.snapshot]) {
      if (snapshot.revision === before.revision) expect(ownership(snapshot)).toEqual(beforeList);
      else {
        expect(snapshot.revision).toBe(before.revision + 1);
        expect(ownership(snapshot)).toEqual(afterList);
      }
    }
    expect(claimed.snapshot.revision).toBe(before.revision + 1);
  });

  it('keeps wallet and territory when a guest becomes an account', async () => {
    const ownerId = (await world.world()).claims.find((claim) => claim.cellId === contestedCell)!.ownerId;
    const before = await world.wallet(ownerId);
    await pool.query("update players set kind='account', upgraded_at=$2 where id=$1", [ownerId, Date.now()]);
    expect(await world.wallet(ownerId)).toEqual(before);
    expect((await world.world()).claims.find((claim) => claim.cellId === contestedCell)?.ownerId).toBe(ownerId);
  });

  it('records a free Territory challenge without creating or destroying a Seed', async () => {
    const challenger = crypto.randomUUID();
    const defender = crypto.randomUUID();
    const players = postgresStorage(pool);
    for (const id of [challenger, defender]) {
      await players.createPlayer({ id, kind: 'guest', displayName: `Challenge ${id.slice(0, 4)}`, createdAt: Date.now(), upgradedAt: null });
    }
    // One tile's price each: enough to grow one tile, and not a Seed more is needed to challenge.
    await fundOneTile(challenger);
    await fundOneTile(defender);
    const [held, target] = await freePair();
    expect((await world.claim(challenger, held, `req-${crypto.randomUUID()}`, Date.now())).ok).toBe(true);
    expect((await world.claim(defender, target, `req-${crypto.randomUUID()}`, Date.now())).ok).toBe(true);
    const beforeChallenger = (await world.wallet(challenger)).balance;
    const beforeDefender = (await world.wallet(defender)).balance;
    const before = beforeChallenger + beforeDefender;

    const sent = await world.sendChallenge({ challengerId: challenger, cellId: target, requestId: `req-${crypto.randomUUID()}`, now: Date.now() });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    // RULE CHANGE (owner, 2026-10-29): challenging is free. The challenger's own tile is the stake.
    expect((await world.wallet(challenger)).balance).toBe(beforeChallenger);
    expect((await world.wallet(defender)).balance).toBe(beforeDefender);
    expect(sent.challenge.stake).toBe(0);
    expect(sent.challenge.stakeCellId).toBe(held);
    const { rows } = await pool.query(
      "select count(*)::int as n from world_challenges where cell_id=$1 and status in ('pending','accepted')", [target],
    );
    expect(Number(rows[0]?.n)).toBe(1);

    const declined = await world.respondChallenge({ id: sent.challenge.id, defenderId: defender, accept: false, matchId: null, now: Date.now() });
    expect(declined.ok && declined.challenge.status).toBe('declined');
    expect((await world.wallet(challenger)).balance + (await world.wallet(defender)).balance).toBe(before);
    const ledger = await pool.query(
      "select coalesce(sum(delta),0)::int as n from seed_ledger where source_key like $1",
      [`world-challenge:${sent.challenge.id}:%`],
    );
    expect(Number(ledger.rows[0]?.n)).toBe(0);
  });
});
