// THE ROOM'S LIGHT CHANGES WITHOUT RESTYLING THE WHOLE PAGE (performance pass, 2026-12-05).
//
// The display's tone (amber, and green or red for an outcome's beat) used to be four custom
// properties written on <html>. Custom properties are inherited, so each change made Chrome
// recompute the style of every element on the page: measured on a Grow at 4x CPU, a 652-element
// style pass of 37-52 ms, twice per Grow (the green beat and its hand-back) and four times per
// throw and the opponent's turn. Only a few small parts of the page read the light, so the tone now
// goes on <html> as `data-light-tone`, and one generated rule hands its values to those parts only
// (`LIGHT_SCOPES`). Amber, the resting tone, stays on :root.
//
// The price of that is a list to keep: a rule that reads the light outside the listed parts would
// show amber during a beat. This test reads every stylesheet (and the CSS written inside the
// TypeScript modules) and fails if any rule that reads `--light-*` is not inside one of the parts.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIGHT_ANGLE, LIGHT_SCOPES, LIGHT_TONES, lightToneCss, publishLight, resetLightForTests } from '../src/player/light.js';

const ROOT = new URL('../src/', import.meta.url).pathname;
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(css|ts)$/.test(name) ? [path] : [];
  });

/** The CSS in a file: the whole file for a stylesheet, the template strings for a module. */
const cssOf = (path: string, text: string): string[] => {
  if (path.endsWith('.css')) return [text];
  const out: string[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '`') continue;
    let s = '';
    for (i++; i < text.length && text[i] !== '`'; i++) {
      if (text[i] === '\\') { s += text[i + 1] ?? ''; i++; continue; }
      if (text[i] === '$' && text[i + 1] === '{') {
        let depth = 1;
        for (i += 2; i < text.length && depth > 0; i++) {
          if (text[i] === '{') depth++;
          else if (text[i] === '}') depth--;
        }
        i--;
        s += '0';
        continue;
      }
      s += text[i];
    }
    out.push(s);
  }
  return out;
};

/** Top-level comma split of a selector list. */
const split = (list: string): string[] => {
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) { out.push(list.slice(start, i).trim()); start = i + 1; }
  }
  out.push(list.slice(start).trim());
  return out.filter(Boolean);
};

/** The prelude of the block that holds `at` (a selector, a keyframe step or an @-rule). */
const blockAt = (css: string, at: number): { prelude: string; open: number } | null => {
  let depth = 0;
  for (let i = at; i >= 0; i--) {
    if (css[i] === '}') depth++;
    else if (css[i] === '{') {
      if (depth === 0) {
        let j = i - 1;
        while (j >= 0 && !'{};'.includes(css[j]!)) j--;
        return { prelude: css.slice(j + 1, i).trim(), open: i };
      }
      depth--;
    }
  }
  return null;
};

type Use = { file: string; selectors: string[] };
const uses: Use[] = [];
const keyframes = new Map<string, string>(); // keyframe name -> file
const sheets: { file: string; css: string }[] = [];
for (const path of files(ROOT)) {
  const text = readFileSync(path, 'utf8');
  const file = path.slice(ROOT.length);
  if (file === 'player/light.ts') continue; // the generated rule itself
  for (const css of cssOf(path, text).map((c) => c.replace(/\/\*[\s\S]*?\*\//g, ''))) {
    sheets.push({ file, css });
    for (const m of css.matchAll(/var\(\s*--light-/g)) {
      const block = blockAt(css, m.index!);
      if (!block) continue;
      if (/^(from|to|[\d.\s%,]+)$/.test(block.prelude)) {
        const outer = blockAt(css, block.open - 1);
        const name = /^@(?:-webkit-)?keyframes\s+([\w-]+)/.exec(outer?.prelude ?? '')?.[1];
        if (name) keyframes.set(name, file);
        else uses.push({ file, selectors: [`(a step with no keyframes: ${block.prelude})`] });
        continue;
      }
      uses.push({ file, selectors: split(block.prelude) });
    }
  }
}
// The rules that play a keyframe reading the light are consumers too.
for (const [name] of keyframes) {
  for (const { file, css } of sheets) {
    for (const m of css.matchAll(new RegExp(`animation(?:-name)?\\s*:[^;{}]*(?<![\\w-])${name}(?![\\w-])`, 'g'))) {
      const block = blockAt(css, m.index!);
      if (block && !block.prelude.startsWith('@')) uses.push({ file, selectors: split(block.prelude) });
    }
  }
}

/** A selector is lit when it styles one of the scopes or something inside one. */
const anchor = (scope: string) => new RegExp(`${scope.replace(/[.#-]/g, (c) => `\\${c}`)}(?![\\w-])`);
const lit = (selector: string): boolean => {
  const outsideNot = selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '');
  return LIGHT_SCOPES.some((scope) => anchor(scope).test(outsideNot));
};

describe('every rule that reads the light is inside a lit part of the page', () => {
  it('the stylesheets and the modules were read', () => {
    expect(sheets.length).toBeGreaterThan(50);
    // the LED's bloom, the outcome wash, the lesson pointer, the keys, the experimental boards.
    // (19 on 2026-12-13: the legal tiles left the list when they became lit gradients of their own,
    // ui/tile-cue.ts. This floor only proves the scanner still finds the readers.)
    expect(uses.length).toBeGreaterThanOrEqual(15);
    expect([...keyframes.keys()].sort()).toEqual(['futa04-hardware-reflect', 'smart-led-alarm-bloom']);
  });

  it('none is outside', () => {
    const outside = uses.flatMap(({ file, selectors }) => selectors.filter((s) => !lit(s)).map((s) => `${file}: ${s}`));
    expect(outside).toEqual([]);
  });

  it('each scope still exists in a stylesheet (a renamed part would drop out of the light)', () => {
    for (const scope of LIGHT_SCOPES) {
      expect(sheets.some(({ css }) => anchor(scope).test(css)), scope).toBe(true);
    }
  });
});

describe('the generated rule', () => {
  const declared = (block: string) => Object.fromEntries(block.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const i = d.indexOf(':');
    return [d.slice(0, i).trim(), d.slice(i + 1).trim()];
  }));
  const rules = () => [...lightToneCss().matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), values: declared(m[2]!) }));

  it('rests on amber at the root, exactly as published before', () => {
    const root = rules().find((r) => r.selector === ':root');
    expect(root?.values).toEqual({
      '--light-core': LIGHT_TONES.amber.core,
      '--light-bloom': LIGHT_TONES.amber.bloom,
      '--light-angle': `${LIGHT_ANGLE}deg`,
      '--light-bloom-op': String(LIGHT_TONES.amber.peak),
    });
  });

  it('gives every other tone to the lit parts only, with its exact values', () => {
    const others = rules().filter((r) => r.selector !== ':root');
    expect(others.map((r) => r.selector)).toEqual(
      (Object.keys(LIGHT_TONES) as (keyof typeof LIGHT_TONES)[]).filter((t) => t !== 'amber')
        .map((t) => `html[data-light-tone='${t}'] :is(${LIGHT_SCOPES.join(',')})`),
    );
    for (const r of others) {
      const tone = /data-light-tone='(\w+)'/.exec(r.selector)![1] as keyof typeof LIGHT_TONES;
      expect(r.values).toEqual({
        '--light-core': LIGHT_TONES[tone].core,
        '--light-bloom': LIGHT_TONES[tone].bloom,
        '--light-angle': `${LIGHT_ANGLE}deg`,
        '--light-bloom-op': String(LIGHT_TONES[tone].peak),
      });
    }
  });

  it('the rule\'s last part names its parts, never "every element"', () => {
    for (const scope of LIGHT_SCOPES) expect(scope).toMatch(/^[#.][\w-]+$/);
  });
});

describe('publishing a tone', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetLightForTests();
  });

  const fakeDocument = () => {
    const attrs = new Map<string, string>();
    const setAttribute = vi.fn((name: string, value: string) => { attrs.set(name, value); });
    const styles: { id: string; textContent: string }[] = [];
    const head = { append: vi.fn((el: { id: string; textContent: string }) => { styles.push(el); }) };
    const setProperty = vi.fn();
    vi.stubGlobal('document', {
      documentElement: { setAttribute, style: { setProperty } },
      head,
      getElementById: (id: string) => styles.find((s) => s.id === id) ?? null,
      createElement: () => ({ id: '', textContent: '' }),
    });
    return { attrs, setAttribute, styles, setProperty };
  };

  it('names the tone on <html> and writes no variable on it', () => {
    const doc = fakeDocument();
    publishLight('green');
    expect(doc.attrs.get('data-light-tone')).toBe('green');
    expect(doc.setProperty).not.toHaveBeenCalled();
  });

  it('adds the generated rule once', () => {
    const doc = fakeDocument();
    publishLight('green');
    publishLight('red');
    publishLight('amber');
    expect(doc.styles).toHaveLength(1);
    expect(doc.styles[0]!.textContent).toBe(lightToneCss());
  });

  it('writes only when the tone changes, so the bloom cannot re-bake every frame', () => {
    const doc = fakeDocument();
    publishLight('amber');
    publishLight('amber');
    publishLight('score'); // score is the same room colour as amber
    expect(doc.setAttribute).toHaveBeenCalledTimes(1);
    publishLight('red');
    expect(doc.setAttribute).toHaveBeenCalledTimes(2);
    expect(doc.attrs.get('data-light-tone')).toBe('red');
  });
});
