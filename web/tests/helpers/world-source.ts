// THE PLANET's view, as the source-reading tests see it: `web/src/online/world-view.ts` followed by
// every module that was moved out of it into `web/src/online/world/` (sorted by file name, joined
// with newlines) — the same shape as `mainSource()`.
//
// Many tests read the view as text and pin that a line, a guard or a call is there (or is NOT
// there). The view is split into `world/` modules by moving code without changing it, so a test that
// reads this concatenation keeps exactly the promise it made about world-view.ts: the code just lives
// in more than one file now. A test that needs ONE method reads it by its own name (`classMember`),
// never by where it happens to sit in a file.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ONLINE = fileURLToPath(new URL('../../src/online/', import.meta.url));

/** The files `worldViewSource()` joins, in order: world-view.ts first, then web/src/online/world/*.ts sorted. */
export const worldViewSourceFiles = (): string[] => {
  const folder = join(ONLINE, 'world');
  const modules = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.ts')).sort() : [];
  return [join(ONLINE, 'world-view.ts'), ...modules.map((name) => join(folder, name))];
};

/** The text of world-view.ts followed by every .ts file in web/src/online/world/ (sorted), joined with newlines. */
export const worldViewSource = (): string => worldViewSourceFiles().map((path) => readFileSync(path, 'utf8')).join('\n');

const escape = (name: string): string => name.replace(/[$]/g, '\\$');

/**
 * ONE CLASS MEMBER, found by its own name: from its declaration line to the first line that closes at
 * the member's indent (`  }`) — exactly the text `/private name\([\s\S]*?\n  \}/` matched when the view
 * was one file. A one-line hand-off that only passes the call to the object that owns the code
 * (`{ return this.part.name(…); }`, `{ return this.view.name(…); }`) is not the member, so it is
 * skipped; of what remains, the member is the one definition with a body of its own. Throws unless
 * exactly one is found, so a test can never pass by reading an empty or wrong slice.
 */
export const classMember = (source: string, name: string): string => {
  const lines = source.split('\n');
  const head = new RegExp(
    `^  (?:(?:private|public|protected|readonly|static|async|override)\\s+)*(?:(?:get|set)\\s+)?${escape(name)}\\s*[(<]`,
  );
  const handOff = new RegExp(`\\{ return this\\.\\w+\\.${escape(name)}\\([^()]*\\); \\}\\s*$`);
  const found: { text: string; oneLine: boolean }[] = [];
  lines.forEach((line, at) => {
    if (!head.test(line)) return;
    const opens = (line.match(/\{/g) ?? []).length;
    const closes = (line.match(/\}/g) ?? []).length;
    if (opens > 0 && opens === closes && /\}\s*$/.test(line)) {
      if (!handOff.test(line)) found.push({ text: line, oneLine: true });
      return;
    }
    const end = lines.findIndex((next, index) => index > at && /^ {2}\}/.test(next));
    if (end === -1) return;
    found.push({ text: lines.slice(at, end + 1).join('\n'), oneLine: false });
  });
  const bodies = found.some((member) => !member.oneLine) ? found.filter((member) => !member.oneLine) : found;
  if (bodies.length !== 1) throw new Error(`classMember(${name}): expected one definition, found ${bodies.length}`);
  return bodies[0]!.text;
};

/**
 * ONE TOP-LEVEL `const`, found by its own name: from `export const name` (or `const name`) to the line
 * that ends the statement at column 0 (`};`, or the declaration line itself when it ends with `;`).
 */
export const topLevelConst = (source: string, name: string): string => {
  const lines = source.split('\n');
  const head = new RegExp(`^(?:export\\s+)?const\\s+${escape(name)}\\b`);
  const starts = lines.flatMap((line, at) => (head.test(line) ? [at] : []));
  if (starts.length !== 1) throw new Error(`topLevelConst(${name}): expected one declaration, found ${starts.length}`);
  const at = starts[0]!;
  if (/;\s*$/.test(lines[at]!)) return lines[at]!;
  const end = lines.findIndex((next, index) => index > at && /^\S.*;\s*$/.test(next));
  if (end === -1) throw new Error(`topLevelConst(${name}): no end`);
  return lines.slice(at, end + 1).join('\n');
};

/** The file (of `worldViewSourceFiles()`) that holds the code of `classMember(…, name)`. */
export const worldFileWithMember = (name: string): string => {
  const files = worldViewSourceFiles().filter((path) => {
    try {
      classMember(readFileSync(path, 'utf8'), name);
      return true;
    } catch {
      return false;
    }
  });
  if (files.length !== 1) throw new Error(`worldFileWithMember(${name}): expected one file, found ${files.length}`);
  return files[0]!;
};
