// A STEP CHANGE NEVER RESTYLES THE WHOLE PAGE (performance pass, 2026-12-05). The page marks the
// player's step on <html> (`data-step`: draw / grow / throw) and a few play-time flags as classes.
// When one of those changes, Chrome re-checks only the elements the dependent rules can match, which
// it reads from each rule's last part. A rule whose last part is `*` ("every element") gives it
// nothing to go on, so it re-checks EVERY element on the page: measured on a Draw tap at 4x CPU, one
// rule (`... > .moves > *`) cost a 674-element restyle each time the step changed. Rules keyed on
// these flags name what they style instead.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The flags on <html> that change during play (each change re-checks the rules that read them). */
const PLAY_FLAGS = ["[data-step", '.futa04-move-active', '.idle-urgency', '.gd-tired'];

const cssFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? cssFiles(path) : name.endsWith('.css') ? [path] : [];
  });

/** Every selector in a stylesheet (comments, declarations and @-rule preludes left out). */
const selectors = (css: string): string[] => {
  const out: string[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const head = /([^{}]+)\{/g;
  for (let m = head.exec(text); m; m = head.exec(text)) {
    const prelude = m[1]!.trim();
    if (!prelude || prelude.startsWith('@')) continue;
    // Split on top-level commas only (not those inside :is(...) / :not(...)).
    let depth = 0, start = 0;
    for (let i = 0; i < prelude.length; i++) {
      const c = prelude[i];
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === ',' && depth === 0) { out.push(prelude.slice(start, i).trim()); start = i + 1; }
    }
    out.push(prelude.slice(start).trim());
  }
  return out;
};

const root = new URL('../src/', import.meta.url).pathname;
const all = cssFiles(root).flatMap((file) => selectors(readFileSync(file, 'utf8')).map((selector) => ({ file: file.slice(root.length), selector })));

describe('play-time page flags', () => {
  it('the stylesheets were read', () => {
    expect(all.length).toBeGreaterThan(1000);
    expect(all.some((s) => s.selector.includes("[data-step='draw']"))).toBe(true);
  });

  it('no rule that reads one of them ends in "every element"', () => {
    const offenders = all.filter(({ selector }) =>
      PLAY_FLAGS.some((flag) => selector.includes(flag)) && /(^|[\s>+~])\*(::?[a-z-]+)*$/.test(selector));
    expect(offenders.map((o) => `${o.file}: ${o.selector}`)).toEqual([]);
  });
});

describe('the move bar', () => {
  // The Draw rule above lets taps through to the move bar's children by name: buttons (.btn, all made
  // by `button(...)`), the empty-step note (.note), the Bloom panel (.bloom-options) and the placement
  // list's counter (.list-pos). Anything new appended there must be one of those, or the rule must
  // name it too.
  it('holds only the children the Draw rule names', () => {
    const src = readFileSync(new URL('../src/app/match-render.ts', import.meta.url), 'utf8');
    // Each call's whole argument list, brackets balanced (arguments hold arrow functions and calls).
    const appended = [...src.matchAll(/\bmoves\.(?:append|replaceChild)\(/g)].map((m) => {
      let depth = 1, i = m.index! + m[0].length;
      const from = i;
      for (; i < src.length && depth > 0; i++) {
        if (src[i] === '(') depth++;
        else if (src[i] === ')') depth--;
      }
      return src.slice(from, i - 1);
    });
    expect(appended.length).toBeGreaterThan(5);
    const args = appended.flatMap((list) => {
      // top-level comma split, keeping each argument's head (a call name or an identifier)
      const out: string[] = [];
      let depth = 0, start = 0;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c === '(' || c === '[' || c === '{') depth++;
        else if (c === ')' || c === ']' || c === '}') depth--;
        else if (c === ',' && depth === 0) { out.push(list.slice(start, i).trim()); start = i + 1; }
      }
      out.push(list.slice(start).trim());
      return out.filter(Boolean).map((a) => a.match(/^[A-Za-z_$][\w$]*/)?.[0] ?? a);
    });
    expect([...new Set(args)].sort()).toEqual(['b', 'button', 'chosenButton', 'lab', 'note', 'panel', 'toggle']);
    expect(src).toMatch(/const b = button\(/);
    expect(src).toMatch(/lab\.className = 'list-pos'/);
    expect(src).toMatch(/note\.className = 'note empty-reason'/);
    expect(src).toMatch(/panel\.className = 'bloom-options'/);
    expect(src).toMatch(/const toggle = button\(/);
    expect(src).toMatch(/b\.className = `btn \$\{cls\}`/);
    const css = readFileSync(new URL('../src/player/information.css', import.meta.url), 'utf8');
    expect(css).toContain("[data-step='draw'] .dock #futa04-box > .moves > :where(.btn, .note, .bloom-options, .list-pos) { pointer-events: auto; }");
  });
});
