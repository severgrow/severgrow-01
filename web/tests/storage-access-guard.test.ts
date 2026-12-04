// SAVES STAY BEHIND THE CHANNEL PREFIX (0.9 foundation, pass 2, 2026-12-04).
//
// `web/src/channel.ts` prefixes localStorage / sessionStorage per channel by patching the three item
// methods (`getItem`, `setItem`, `removeItem`); `storage-prefix-contract.test.ts` pins that contract
// and notes that `key()`, `length`, `clear()` and property access still see the RAW store. So any
// code that reads or writes saves any other way would silently use another channel's saves, or wipe
// them all (`clear()` would empty the live game's AND the test copy's saves on the same origin).
// Nothing does today; this guard keeps it that way for every file that ships to a player.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SHIPPED = ['web/src', 'src', 'server/src/client.ts'];

const files = (path: string): string[] => {
  const full = join(ROOT, path);
  if (statSync(full).isFile()) return [full];
  return readdirSync(full, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(path, entry.name)) : entry.name.endsWith('.ts') ? [join(full, entry.name)] : [],
  );
};

/** Every way to touch a Storage that does NOT go through the three prefixed item methods. */
const BYPASS = [
  { name: 'property access (storage[key] / storage.someKey = …)', re: /\b(?:localStorage|sessionStorage)\s*(?:\[|\.(?!getItem\b|setItem\b|removeItem\b)[A-Za-z_$][\w$]*\s*=(?!=))/ },
  { name: 'key(i) / length (enumerates every channel’s keys)', re: /\b(?:localStorage|sessionStorage)\s*\.\s*(?:key\s*\(|length\b)/ },
  { name: 'clear() (wipes every channel’s saves)', re: /\b(?:localStorage|sessionStorage)\s*\.\s*clear\s*\(/ },
  { name: 'Object.keys/entries/values over a Storage', re: /Object\s*\.\s*(?:keys|entries|values)\s*\(\s*(?:window\s*\.\s*)?(?:localStorage|sessionStorage)\b/ },
  { name: 'for…in over a Storage', re: /for\s*\(\s*(?:const|let|var)\s+\w+\s+in\s+(?:window\s*\.\s*)?(?:localStorage|sessionStorage)\b/ },
  { name: 'a raw Storage method saved before the patch', re: /Storage\s*\.\s*prototype\s*\.\s*(?:getItem|setItem|removeItem)\s*\.\s*(?:call|apply|bind)\b/ },
];

describe('shipped code reaches saves only through the prefixed item methods', () => {
  const sources = SHIPPED.flatMap(files).map((file) => ({ file: relative(ROOT, file), text: readFileSync(file, 'utf8') }));

  it('reads every shipped source file', () => {
    expect(sources.length).toBeGreaterThan(200);
    expect(sources.some((s) => s.file === 'web/src/channel.ts')).toBe(true);
  });

  it.each(BYPASS)('no $name', ({ re }) => {
    // channel.ts itself is the one place allowed to hold the raw methods (it installs the prefix).
    const offenders = sources
      .filter((s) => s.file !== 'web/src/channel.ts')
      .flatMap((s) => s.text.split('\n').map((line, i) => ({ where: `${s.file}:${i + 1}`, line })))
      .filter(({ line }) => !/^\s*(?:\/\/|\*)/.test(line) && re.test(line))
      .map(({ where, line }) => `${where}: ${line.trim()}`);
    expect(offenders).toEqual([]);
  });

  it('the guard itself catches each bypass', () => {
    const samples = [
      "localStorage['severgrow.save.v1'] = x;",
      'sessionStorage.resume = "1";',
      'for (let i = 0; i < localStorage.length; i++) {}',
      'const k = localStorage.key(0);',
      'localStorage.clear();',
      'Object.keys(window.localStorage)',
      'for (const k in sessionStorage) {}',
      'Storage.prototype.getItem.call(localStorage, k)',
    ];
    for (const sample of samples) expect(BYPASS.some(({ re }) => re.test(sample)), sample).toBe(true);
    for (const fine of ["localStorage.getItem('k')", "sessionStorage.setItem('k', v)", "localStorage.removeItem('k')", 'x === localStorage.getItem(k)']) {
      expect(BYPASS.some(({ re }) => re.test(fine)), fine).toBe(false);
    }
  });
});
