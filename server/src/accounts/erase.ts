// DELETE MY ACCOUNT / DELETE MY DATA (official launch, owner 2026-12-14: "Yes please do all").
//
// Before this, "Delete my account" removed only the sign-in (the Supabase user and the Google/email
// link) and signed the other devices out; the player, with its name, Seeds, land and progress, stayed
// on the device as a guest. Store rules (and the privacy policy, src/strings.ts PRIVACY) need the
// data itself gone. This erases it in ONE transaction, so either all of it goes or none of it does:
//
//   sign-in         identity links, every token (this device too), device link codes
//   profile         country, settings, lesson/tip progress, colour and skin choices, owned sets
//   progress        campaign clears and progress, offline stats, Practice and Blitz streaks,
//                   visit counts (days, milestones, source)
//   Seeds           wallet, ledger, receipts, Practice tickets
//   Planet          every tile released (the world revision moves so every map refreshes), open
//                   challenges closed — another player's escrowed Seeds are handed back — and old
//                   match tiles
//   Ranked          the rank and its record, a search in progress, the numbers in past results
//   chat            every message sent (duel and Territory), blocks either way, own reports
//   matches         waiting lobbies and pending invitations deleted; merge records
//   reports         problem reports kept WITHOUT the player id (deleted after 12 months by the sweeper)
//
// What stays: the players row itself, renamed "Deleted", and the finished matches it played, so an
// opponent's history is never rewritten. A game still being played was already ended by the route,
// just before this runs (forfeit.ts: the opponent wins at once). Copies of chat
// lines OTHER players reported stay with their report until the 12-month sweep (moderation).
import { creditWallet } from '../seeds/postgres.js';
import { againIfDeadlocked } from '../storage/deadlock.js';
import type { PgClient, PgPool } from '../storage/postgres.js';
import { ERASED_PLAYER_NAME } from './erase-name.js';

export { ERASED_PLAYER_NAME };

/** Tables keyed by `player_id` whose rows are simply deleted. Order does not matter: none references another. */
export const ERASED_PLAYER_TABLES: readonly string[] = Object.freeze([
  'player_identities',
  'device_link_codes',
  'player_countries',
  'account_prefs',
  'account_guide',
  'account_campaign_progress',
  'campaign_clears',
  'offline_stats',
  'practice_streaks',
  'practice_streak_games',
  'online_blitz_streaks',
  'player_days',
  'player_milestones',
  'player_sources',
  'player_tile_colours',
  'player_tile_skins',
  'player_skin_ownership',
  'match_chat_preferences',
  'seed_wallets',
  'seed_ledger',
  'seed_reward_receipts',
  'training_seed_tickets',
  'ranked_searches',
  'ranked_players',
  'inbox_messages',
  'inbox_reads',
  'player_tokens',
]);

export type EraseSummary = { tiles: number };

const erasePlayerDataOnce = async (pool: PgPool, input: { playerId: string; now: number }): Promise<EraseSummary | null> => {
  const { playerId: id, now } = input;
  const c: PgClient = await pool.connect();
  const q = (text: string, values: unknown[] = []) => c.query(text, values);
  try {
    await q('begin');
    // The world's serialization point first (every claim and settlement takes it first), then the player.
    await q('select revision from world_meta where version = 1 for update');
    const found = (await q('select id from players where id = $1 for update', [id])).rows[0];
    if (!found) {
      await q('rollback');
      return null;
    }

    // ---- Planet: close every open challenge this player is part of, then release the land ----------
    const open = (await q(
      `select * from world_challenges
        where status in ('pending','accepted')
          and (challenger_id = $1 or defender_id = $1 or cell_id in (select cell_id from world_claims where owner_id = $1))
        for update`, [id])).rows;
    for (const row of open) {
      const challenger = String(row.challenger_id);
      const stake = Number(row.stake ?? 0);
      // A legacy Seed escrow goes back to a challenger who is not the one leaving. A staked TILE was
      // never escrowed, so nothing else moves.
      if (row.stake_cell_id == null && stake > 0 && challenger !== id) {
        await creditWallet(c, challenger, stake, `world-challenge:${String(row.id)}:refund`, now);
      }
      await q("update world_challenges set status = 'stale', resolved_at = $2 where id = $1", [row.id, now]);
    }
    const tiles = (await q('delete from world_claims where owner_id = $1 returning cell_id', [id])).rows.length;
    if (tiles > 0) await q('update world_meta set revision = revision + 1 where version = 1');
    await q('delete from world_tiles where owner_id = $1', [id]);

    // ---- Matches nobody has joined yet, and invitations ---------------------------------------------
    await q(`delete from matches where status = 'waiting' and id in (select match_id from match_participants where player_id = $1)`, [id]);
    await q('delete from live_challenges where from_player = $1 or to_player = $1', [id]);

    // ---- Chat -------------------------------------------------------------------------------------
    await q('delete from match_messages where sender_id = $1', [id]);
    await q('delete from territory_messages where sender_id = $1', [id]);
    await q('delete from match_chat_blocks where blocker_id = $1 or blocked_id = $1', [id]);
    await q('delete from match_chat_reports where reporter_id = $1', [id]);
    await q('delete from territory_chat_reports where reporter_id = $1', [id]);

    // ---- Ranked: the results stay (they are the opponent's too), this player's numbers in them go ----
    await q('update ranked_results set seat0 = null where player0 = $1', [id]);
    await q('update ranked_results set seat1 = null where player1 = $1', [id]);

    // ---- Everything else held for the player ------------------------------------------------------
    for (const table of ERASED_PLAYER_TABLES) await q(`delete from ${table} where player_id = $1`, [id]);
    await q('delete from player_merges where guest_id = $1 or account_id = $1', [id]);
    await q('delete from admin_seen where admin_player_id = $1', [id]);
    await q('update feedback_reports set player_id = null where player_id = $1', [id]);
    await q(`update players set display_name = $2, kind = 'guest', upgraded_at = null where id = $1`, [id, ERASED_PLAYER_NAME]);

    await q('commit');
    return { tiles };
  } catch (error) {
    await q('rollback').catch(() => undefined);
    throw error;
  } finally {
    c.release?.();
  }
};

export const erasePlayerData: typeof erasePlayerDataOnce = (pool, input) => againIfDeadlocked(() => erasePlayerDataOnce(pool, input));
