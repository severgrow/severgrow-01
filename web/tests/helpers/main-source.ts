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

// ---------- one function, wherever it lives ----------
//
// A test that pins what ONE function does (it calls X, it checks Y before Z) must not depend on
// where that function sits: before or after another one in the same file, or in which file. A slice
// from one name to the next, or a regex that runs from a name to the first match after it, keeps
// working only while both stay put; once code moves it silently widens to cover other code. These
// helpers cut out exactly one function, by its own name, from whichever file of `mainSource()`
// holds it.

/** For each character of `text`: 1 = code, 0 = inside a comment, a string, a template's text or a regex. */
const codeMask = (text: string): Uint8Array => {
  const mask = new Uint8Array(text.length);
  // A stack of open template literals: for each, the brace depth of the `${…}` it is inside of.
  const templates: number[] = [];
  let depth = 0;
  let i = 0;
  const KEYWORD_BEFORE_REGEX = /(?:^|[^\w$])(?:return|typeof|case|do|else|in|of|new|delete|void|throw|instanceof|yield|await)$/;
  const prevCode = (at: number): number => {
    let j = at - 1;
    while (j >= 0 && (mask[j] === 0 || /\s/.test(text[j]!))) j--;
    return j;
  };
  const readTemplateText = (): void => {
    // inside a template's text: until the closing backtick, or a `${`
    while (i < text.length) {
      const c = text[i]!;
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { i++; templates.pop(); return; }
      if (c === '$' && text[i + 1] === '{') { i += 2; depth++; return; }
      i++;
    }
  };
  while (i < text.length) {
    const c = text[i]!;
    const n = text[i + 1];
    if (c === '/' && n === '/') {
      const end = text.indexOf('\n', i);
      i = end < 0 ? text.length : end;
      continue;
    }
    if (c === '/' && n === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      continue;
    }
    if (c === '\'' || c === '"') {
      i++;
      while (i < text.length && text[i] !== c && text[i] !== '\n') i += text[i] === '\\' ? 2 : 1;
      i++;
      continue;
    }
    if (c === '`') {
      templates.push(depth);
      i++;
      readTemplateText();
      continue;
    }
    if (c === '}' && templates.length && depth === templates[templates.length - 1]! + 1) {
      // the end of a `${…}`: back to the template's text
      depth--;
      i++;
      readTemplateText();
      continue;
    }
    if (c === '/') {
      const p = prevCode(i);
      const before = p < 0 ? '' : text[p]!;
      const word = text.slice(Math.max(0, p - 11), p + 1);
      if (p < 0 || '(,=:[!&|?{};+-*%<>~^'.includes(before) || KEYWORD_BEFORE_REGEX.test(word)) {
        // a regex literal
        i++;
        let inClass = false;
        while (i < text.length && text[i] !== '\n') {
          const r = text[i]!;
          if (r === '\\') { i += 2; continue; }
          if (r === '[') inClass = true;
          else if (r === ']') inClass = false;
          else if (r === '/' && !inClass) break;
          i++;
        }
        i++;
        while (i < text.length && /[a-z]/.test(text[i]!)) i++;
        continue;
      }
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    mask[i] = 1;
    i++;
  }
  return mask;
};

/** The index just past the bracket that closes the one at `open` (code characters only). */
const closeOf = (text: string, mask: Uint8Array, open: number): number => {
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  const stack: string[] = [];
  for (let i = open; i < text.length; i++) {
    if (!mask[i]) continue;
    const c = text[i]!;
    if (c in pairs) stack.push(pairs[c]!);
    else if (c === ')' || c === ']' || c === '}') {
      if (stack.pop() !== c) throw new Error(`unbalanced ${c} at ${i}`);
      if (!stack.length) return i + 1;
    }
  }
  throw new Error(`no close for the bracket at ${open}`);
};

/** The first code index at or after `from` holding `ch` at bracket depth 0 (relative to `from`). */
const findAtDepth0 = (text: string, mask: Uint8Array, from: number, test: (i: number) => boolean): number => {
  for (let i = from; i < text.length; i++) {
    if (!mask[i]) continue;
    if (test(i)) return i;
    const c = text[i]!;
    if (c === '(' || c === '[' || c === '{') i = closeOf(text, mask, i) - 1;
  }
  return -1;
};

/** The end of the function whose parameter list opens at `paren`: its body's closing brace. */
const functionEnd = (text: string, mask: Uint8Array, paren: number): number => {
  const afterParams = closeOf(text, mask, paren);
  // The body is the first `{` (at depth 0) that is not part of a return type annotation.
  for (let i = afterParams; i < text.length; i++) {
    if (!mask[i] || /\s/.test(text[i]!)) continue;
    const c = text[i]!;
    if (c === '{') {
      let p = i - 1;
      while (p >= afterParams && /\s/.test(text[p]!)) p--;
      const prev = p >= afterParams ? text[p]! : ')';
      const arrowType = prev === '>' && text[p - 1] === '=';
      if (!':|&,(<='.includes(prev) && !arrowType) return closeOf(text, mask, i);
      i = closeOf(text, mask, i) - 1;
      continue;
    }
    if (c === '(' || c === '[') i = closeOf(text, mask, i) - 1;
  }
  throw new Error('no function body');
};

/** The end of an arrow function whose `=>` is at `arrow`: its block, or its expression up to `;`. */
const arrowEnd = (text: string, mask: Uint8Array, arrow: number): number => {
  let i = arrow + 2;
  while (i < text.length && /\s/.test(text[i]!)) i++;
  if (text[i] === '{') return closeOf(text, mask, i);
  const semi = findAtDepth0(text, mask, i, (k) => text[k] === ';' || text[k] === ',');
  return semi < 0 ? text.length : semi;
};

const declarations = (name: string): { file: string; source: string }[] => {
  const id = name.replace(/[$]/g, '\\$');
  const fn = new RegExp(`(?:async\\s+)?function\\s*\\*?\\s*${id}\\s*[(<]`, 'g');
  const variable = new RegExp(`(?:const|let|var)\\s+${id}\\s*(?::(?:[^=;]|=>)*?)?=(?!=)\\s*`, 'g');
  const found: { file: string; source: string }[] = [];
  for (const file of mainSourceFiles()) {
    const text = readFileSync(file, 'utf8');
    const mask = codeMask(text);
    const boundary = (at: number) => at === 0 || !/[\w$.]/.test(text[at - 1]!);
    for (const m of text.matchAll(fn)) {
      if (!mask[m.index] || !boundary(m.index)) continue;
      const paren = text.indexOf('(', m.index + m[0].length - 1);
      found.push({ file, source: text.slice(m.index, functionEnd(text, mask, paren)) });
    }
    for (const m of text.matchAll(variable)) {
      if (!mask[m.index] || !boundary(m.index)) continue;
      const value = m.index + m[0].length;
      const rest = text.slice(value, value + 40);
      let end: number;
      if (/^(?:async\s+)?function\b/.test(rest)) end = functionEnd(text, mask, text.indexOf('(', value));
      else {
        // an arrow function: its `=>` comes after the parameters (a list or one name)
        const arrow = findAtDepth0(text, mask, value, (k) => text[k] === '=' && text[k + 1] === '>');
        const stop = findAtDepth0(text, mask, value, (k) => text[k] === ';');
        if (arrow < 0 || (stop >= 0 && stop < arrow)) continue; // not a function
        end = arrowEnd(text, mask, arrow);
      }
      found.push({ file, source: text.slice(m.index, end) });
    }
  }
  return found;
};

/**
 * The source of ONE function of the app's wiring (main.ts and web/src/app/*.ts), cut out by its own
 * name from whichever file holds it: `function name(…) {…}` (async too) or `const name = (…) => …`,
 * from the declaration to its own closing brace (or to the end of an expression body). Throws when
 * nothing, or more than one thing, by that name is declared, so a test can never read the wrong one.
 */
export const functionSource = (name: string): string => {
  const found = declarations(name);
  if (found.length === 0) throw new Error(`no function named ${name} in main.ts or web/src/app/`);
  if (found.length > 1) throw new Error(`${found.length} functions named ${name}: ${found.map((f) => f.file).join(', ')}`);
  return found[0]!.source;
};
