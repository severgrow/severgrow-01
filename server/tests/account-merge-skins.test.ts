// A GUEST'S SETS FOLLOW THEM INTO THEIR ACCOUNT (owner, 2026-12-03, the shop plan step 2: "buying
// needs an account, and a guest's sets carry over when they sign up"). The merge copies every
// player_skin_ownership row of the guest to the account (keeping the account's own row when both own
// a set) and removes the guest's. A database without migration 0037 merges exactly as before.
import { describe, expect, it } from 'vitest';
import { mergeGuestIntoAccount } from '../src/accounts/merge.js';

const G = '00000000-0000-4000-8000-00000000000g'.replace('g', '1');
const A = '00000000-0000-4000-8000-00000000000a'.replace('a', '2');

const fakePool = (hasOwnership: boolean) => {
  const sql: { text: string; values: unknown[] }[] = [];
  const client = {
    query: async (text: string, values: unknown[] = []) => {
      sql.push({ text, values });
      if (text.includes('from players where id = any')) return { rows: [{ id: G, kind: 'guest' }, { id: A, kind: 'account' }] };
      if (text.includes('insert into player_merges')) return { rows: [{ guest_id: G }] };
      if (text.includes("to_regclass('public.player_skin_ownership')")) return { rows: [{ present: hasOwnership }] };
      if (text.includes('returning cell_id')) return { rows: [] };
      return { rows: [] };
    },
    release: () => undefined,
  };
  return { sql, pool: { connect: async () => client, query: client.query } };
};

describe('the guest\'s owned sets on sign-up', () => {
  it('are copied to the account, the account\'s own rows win, and the guest keeps none', async () => {
    const { sql, pool } = fakePool(true);
    expect(await mergeGuestIntoAccount(pool as never, { guestId: G, accountId: A, now: 5 })).not.toBeNull();
    const copy = sql.findIndex((s) => /insert into player_skin_ownership[\s\S]*select \$2, skin_id, source, granted_at from player_skin_ownership where player_id = \$1[\s\S]*on conflict \(player_id, skin_id\) do nothing/.test(s.text));
    expect(copy, 'the copy').toBeGreaterThan(-1);
    expect(sql[copy]!.values).toEqual([G, A]);
    const drop = sql.findIndex((s) => s.text.includes('delete from player_skin_ownership where player_id = $1'));
    expect(drop, 'then the guest\'s rows go').toBeGreaterThan(copy);
    expect(sql[drop]!.values).toEqual([G]);
    expect(sql.findIndex((s) => s.text === 'commit')).toBeGreaterThan(drop);
  });

  it('a database before migration 0037 merges as before, without touching the table', async () => {
    const { sql, pool } = fakePool(false);
    expect(await mergeGuestIntoAccount(pool as never, { guestId: G, accountId: A, now: 5 })).not.toBeNull();
    expect(sql.some((s) => /(insert into|delete from) player_skin_ownership/.test(s.text))).toBe(false);
    expect(sql.at(-1)!.text).toBe('commit');
  });
});
