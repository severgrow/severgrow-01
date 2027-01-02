// THE INBOX — Postgres adapter. Every list is bounded; nothing of a match but its result and its two names is read.
import { ERASED_PLAYER_NAME } from '../accounts/erase-name.js';
import { EFFECTIVE_TEST } from '../admin/postgres.js';
import type { WorldChallengeStatus } from '../seeds/types.js';
import type { PgPool, PgRow } from '../storage/postgres.js';
import { INBOX_KEEP_MS } from './types.js';
import type { InboxRow, InboxStore } from './types.js';
import type { InboxKind } from './words.js';

const num = (v: unknown): number => Number(v);
const maybe = (v: unknown): number | null => (v == null ? null : Number(v));
const text = (v: unknown): string | null => (v == null ? null : String(v));
const name = (v: unknown): string | null => (v == null || v === ERASED_PLAYER_NAME ? null : String(v));
const toRow = (r: PgRow): InboxRow => ({
  id: String(r.id), playerId: text(r.player_id), kind: String(r.kind) as InboxKind, title: String(r.title), body: String(r.body),
  dedupeKey: String(r.dedupe_key), sentBy: text(r.sent_by), createdAt: num(r.created_at),
});

export const postgresInboxStore = (pool: PgPool): InboxStore => ({
  async add(m) {
    // What nobody is shown any more goes as new things come: no sweep of its own.
    await pool.query('delete from inbox_messages where created_at < $1', [m.createdAt - INBOX_KEEP_MS * 2]);
    const { rows } = await pool.query(
      `insert into inbox_messages (id, player_id, kind, title, body, dedupe_key, sent_by, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (dedupe_key) do nothing returning id`,
      [m.id, m.playerId, m.kind, m.title, m.body, m.dedupeKey, m.sentBy, m.createdAt]);
    return rows.length > 0;
  },
  async messages(playerId, since, limit) {
    const { rows } = await pool.query(
      `select * from inbox_messages where (player_id = $1 or player_id is null) and created_at >= $2
        order by created_at desc, id limit $3`, [playerId, since, limit]);
    return rows.map(toRow);
  },
  async seenAt(playerId) {
    const { rows } = await pool.query('select seen_at from inbox_reads where player_id = $1', [playerId]);
    return maybe(rows[0]?.seen_at);
  },
  async see(playerId, at) {
    await pool.query(
      `insert into inbox_reads (player_id, seen_at) values ($1,$2)
       on conflict (player_id) do update set seen_at = greatest(inbox_reads.seen_at, excluded.seen_at)`, [playerId, at]);
  },
  async tiles(playerId, since, limit) {
    const { rows } = await pool.query(
      `select c.id, c.status, c.defender_id, c.winner_id, c.stake_cell_id, c.match_id, c.created_at, c.expires_at, c.responded_at, c.resolved_at,
              o.display_name as other_name
         from world_challenges c join players o on o.id = case when c.defender_id = $1 then c.challenger_id else c.defender_id end
        where (c.defender_id = $1 or c.challenger_id = $1) and c.created_at >= $2
        order by c.created_at desc limit $3`, [playerId, since, limit]);
    return rows.map((r) => ({
      id: String(r.id), status: String(r.status) as WorldChallengeStatus, mine: String(r.defender_id) === playerId ? 'defender' as const : 'challenger' as const,
      other: name(r.other_name), won: r.winner_id == null ? null : String(r.winner_id) === playerId, staked: r.stake_cell_id != null, matchId: text(r.match_id),
      createdAt: num(r.created_at), expiresAt: num(r.expires_at), respondedAt: maybe(r.responded_at), resolvedAt: maybe(r.resolved_at),
    }));
  },
  async matches(playerId, since, limit) {
    const { rows } = await pool.query(
      `select m.id, m.finished_at, m.result ->> 'winner' as winner, m.result ->> 'reason' as reason, me.seat, o.display_name as other_name
         from match_participants me
         join matches m on m.id = me.match_id
         left join match_participants them on them.match_id = m.id and them.player_id <> me.player_id
         left join players o on o.id = them.player_id
        where me.player_id = $1 and m.status = 'finished' and m.kind = 'duel' and m.result is not null
          and m.finished_at >= $2 and m.finished_at > me.last_seen_at
          and m.live_since is null and m.live_tail_rev is null and m.live_autoplay_rev is null
        order by m.finished_at desc limit $3`, [playerId, since, limit]);
    return rows.map((r) => ({
      id: String(r.id), other: name(r.other_name), won: r.winner == null ? null : num(r.winner) === num(r.seat), reason: String(r.reason ?? ''), at: num(r.finished_at),
    }));
  },
  async reporter(reportId) {
    const { rows } = await pool.query("select player_id from feedback_reports where id = $1 and kind = 'report'", [reportId]);
    return text(rows[0]?.player_id);
  },
  async sent(limit) {
    const { rows } = await pool.query(
      `select i.*, p.display_name as player_name,
              case when i.player_id is null
                then (select count(*) from players a where a.kind = 'account' and coalesce(a.upgraded_at, a.created_at) <= i.created_at and not ${EFFECTIVE_TEST('a')})
                else 1 end as reach,
              (select count(*) from inbox_reads r join players a on a.id = r.player_id
                where r.seen_at >= i.created_at and (i.player_id = r.player_id or (i.player_id is null and a.kind = 'account'
                  and coalesce(a.upgraded_at, a.created_at) <= i.created_at and not ${EFFECTIVE_TEST('a')}))) as read_by
         from (select * from inbox_messages order by created_at desc, id limit $1) i
         left join players p on p.id = i.player_id
        order by i.created_at desc, i.id`, [limit]);
    return rows.map((r) => ({ ...toRow(r), playerName: text(r.player_name), read: num(r.read_by), of: num(r.reach) }));
  },
  async remove(id) {
    const { rows } = await pool.query('delete from inbox_messages where id = $1 returning *', [id]);
    return rows[0] ? toRow(rows[0]) : null;
  },
});
