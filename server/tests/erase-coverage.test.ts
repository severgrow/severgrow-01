// DELETE MY ACCOUNT MUST NOT FORGET A TABLE (official launch, owner 2026-12-14). Every table the
// migrations point at `players` is either erased by server/src/accounts/erase.ts or listed below as
// deliberately kept, with the reason. A new migration that stores something per player fails here
// until erase.ts handles it (or the owner decides it is kept).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const KEPT: Readonly<Record<string, string>> = {
  players: 'the row stays, renamed "Deleted", so finished matches keep their opponent',
  match_participants: 'finished matches stay in the opponents’ history',
  match_moves: 'the moves of those finished matches',
  feedback_triage: 'who triaged a report: only the owner’s admin players',
  admin_audit: 'the admin log: only the owner’s admin players',
};

const migrations = fileURLToPath(new URL('../migrations', import.meta.url));
const tablesPointingAtPlayers = (): Set<string> => {
  const out = new Set<string>();
  for (const file of readdirSync(migrations).filter((f) => f.endsWith('.sql'))) {
    const sql = readFileSync(join(migrations, file), 'utf8');
    for (const m of sql.matchAll(/create table(?: if not exists)?\s+(\w+)\s*\(([\s\S]*?)\n\);/gi)) {
      if (/references\s+players\s*\(/i.test(m[2]!)) out.add(m[1]!);
    }
  }
  return out;
};
const eraseSource = readFileSync(fileURLToPath(new URL('../src/accounts/erase.ts', import.meta.url)), 'utf8');

describe('erase.ts covers every table that holds a player', () => {
  it('finds the tables (sanity)', () => {
    const tables = tablesPointingAtPlayers();
    expect(tables.size).toBeGreaterThan(30);
    expect(tables.has('seed_wallets')).toBe(true);
  });

  for (const table of [...tablesPointingAtPlayers()].sort()) {
    it(`${table}: erased, or kept on purpose`, () => {
      const handled = new RegExp(`(from|update)\\s+${table}\\b|'${table}'`).test(eraseSource);
      expect(handled || table in KEPT, `${table} is not erased by erase.ts and not listed as kept`).toBe(true);
    });
  }
});
