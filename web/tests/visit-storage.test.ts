// The browser forbids storage (web/src/platform/visit-storage.ts): the game must still start and play.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { standInForStorage, visitStorage } from '../src/platform/visit-storage.js';

const forbidden = () => Object.defineProperties({}, Object.fromEntries(['localStorage', 'sessionStorage'].map((k) => [k, { configurable: true, get: () => { throw new Error('Access is denied'); } }]))) as { localStorage: Storage; sessionStorage: Storage };

describe('a browser that forbids storage', () => {
  it('gets a memory for the visit, one for each storage', () => {
    const page = forbidden();
    expect(standInForStorage(page)).toEqual(['localStorage', 'sessionStorage']);
    page.localStorage.setItem('save', '1');
    expect(page.localStorage.getItem('save')).toBe('1');
    expect(page.sessionStorage.getItem('save')).toBeNull();
    page.localStorage.removeItem('save');
    expect(page.localStorage.getItem('save')).toBeNull();
  });

  it('never touches a storage that works, nor a page that has none', () => {
    const own = visitStorage(), page = { localStorage: own, sessionStorage: own };
    expect(standInForStorage(page)).toEqual([]);
    expect(page.localStorage).toBe(own);
    expect(standInForStorage({})).toEqual([]);
  });

  it("is in place before anything reads a save: the page's very first import", () => {
    const main = readFileSync(join(__dirname, '../src/main.ts'), 'utf8');
    expect(main.match(/^import .*$/m)![0]).toContain("import './platform/visit-storage.js';");
  });
});
