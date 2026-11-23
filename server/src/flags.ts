// OWNER SWITCHES the server reads at run time (launch readiness, 2026-11-23), stored in `server_flags`
// (migration 0033). First and only switch so far: GLOBAL CHAT OFF, from the admin's More page. When it
// is on, the Planet's global chat shows no messages and refuses new ones; duel chat is untouched (it
// has its own per-player mute and block).
//
// Each Edge isolate remembers the value for CACHE_MS, so the chat's few-second polls do not each read
// the database; a change reaches every player within that time. A server without the table (0033 not
// applied) reads "chat on", never an error.
import type { PgPool } from './storage/postgres.js';

export const FLAGS_CACHE_MS = 15_000;
/** The refusal a send gets while global chat is off; the page recognises it by this text. */
export const GLOBAL_CHAT_PAUSED = 'Global chat is paused for now.';
const GLOBAL_CHAT_OFF = 'global_chat_off';

export type ServerFlags = {
  globalChatOff(now: number): Promise<boolean>;
  setGlobalChatOff(off: boolean, by: string, now: number): Promise<void>;
};

const cached = (read: () => Promise<boolean>) => {
  let value = false;
  let readAt = -Infinity;
  return {
    get: async (now: number): Promise<boolean> => {
      if (now - readAt < FLAGS_CACHE_MS) return value;
      try { value = await read(); } catch { /* keep the last known value */ }
      readAt = now;
      return value;
    },
    set: (v: boolean, now: number) => { value = v; readAt = now; },
  };
};

export const memoryServerFlags = (): ServerFlags => {
  let off = false;
  return {
    async globalChatOff() { return off; },
    async setGlobalChatOff(v) { off = v; },
  };
};

export const postgresServerFlags = (pool: PgPool): ServerFlags => {
  const chat = cached(async () => {
    const res = await pool.query(`select value from server_flags where key = $1`, [GLOBAL_CHAT_OFF]);
    return res.rows[0]?.value === true;
  });
  return {
    globalChatOff: (now) => chat.get(now),
    async setGlobalChatOff(v, by, now) {
      await pool.query(
        `insert into server_flags (key, value, updated_at, updated_by) values ($1, $2::jsonb, $3, $4)
         on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
        [GLOBAL_CHAT_OFF, JSON.stringify(v), now, by]);
      chat.set(v, now);
    },
  };
};
