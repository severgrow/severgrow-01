// THE ONLINE LOBBY, as the source-reading tests see it: `web/src/online/lobby-ui.ts` followed by
// every module that was moved out of it into `web/src/online/lobby/` (sorted by file name, joined
// with newlines) — the same shape as `mainSource()` and `worldViewSource()`.
//
// Many tests read the lobby as text and pin that a line, a guard or a call is there (or is NOT
// there). The lobby is split into `lobby/` parts by moving code without changing it, so a test that
// reads this concatenation keeps exactly the promise it made about lobby-ui.ts: the code just lives
// in more than one file now. lobby-ui.ts comes first, so a test that cuts a slice out of it by
// position still cuts the same text.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ONLINE = fileURLToPath(new URL('../../src/online/', import.meta.url));

/** The files `lobbyUiSource()` joins, in order: lobby-ui.ts first, then web/src/online/lobby/*.ts sorted. */
export const lobbyUiSourceFiles = (): string[] => {
  const folder = join(ONLINE, 'lobby');
  const parts = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.ts')).sort() : [];
  return [join(ONLINE, 'lobby-ui.ts'), ...parts.map((name) => join(folder, name))];
};

/** The text of lobby-ui.ts followed by every .ts file in web/src/online/lobby/ (sorted), joined with newlines. */
export const lobbyUiSource = (): string => lobbyUiSourceFiles().map((path) => readFileSync(path, 'utf8')).join('\n');
