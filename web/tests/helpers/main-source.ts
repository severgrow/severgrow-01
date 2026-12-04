// The app's wiring source, as the source-reading tests see it: `web/src/main.ts` followed by every
// module that was moved out of it into `web/src/app/` (sorted by file name, joined with newlines).
//
// Many tests read main.ts as text and pin that a line, a guard or a call is there (or is NOT there).
// main.ts is being split into `web/src/app/` modules by moving code without changing it, so a test
// that reads this concatenation keeps exactly the promise it made about main.ts: the code just lives
// in more than one file now.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));

/** The files `mainSource()` joins, in order: main.ts first, then web/src/app/*.ts sorted. */
export const mainSourceFiles = (): string[] => {
  const app = join(SRC, 'app');
  const modules = existsSync(app) ? readdirSync(app).filter((name) => name.endsWith('.ts')).sort() : [];
  return [join(SRC, 'main.ts'), ...modules.map((name) => join(app, name))];
};

/** The text of web/src/main.ts followed by every .ts file in web/src/app/ (sorted), joined with newlines. */
export const mainSource = (): string => mainSourceFiles().map((path) => readFileSync(path, 'utf8')).join('\n');
