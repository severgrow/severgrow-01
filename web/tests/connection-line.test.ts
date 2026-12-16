// Play online without a connection (2026-12-16, "final 20" item 8).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ONLINE } from '../../src/strings';
import { connectionLine } from '../src/online/connection-line';

describe('Play online connection line', () => {
  it('no network says so, whatever the error was', () => {
    expect(connectionLine(ONLINE.errNoAnswer, false)).toBe(ONLINE.hubOffline);
    expect(connectionLine(ONLINE.errGeneric, false)).toBe(ONLINE.hubOffline);
  });
  it('a silent server says the hub is already trying again (both wordings of no answer)', () => {
    expect(connectionLine(ONLINE.errNoAnswer, true)).toBe(ONLINE.hubRetrying);
    expect(connectionLine('The FUTASAKU server did not answer just now. Tap again in a moment.', true)).toBe(ONLINE.hubRetrying);
  });
  it('any other answer is passed through unchanged', () => {
    expect(connectionLine(ONLINE.errClientTooOld, true)).toBe(ONLINE.errClientTooOld);
  });
  it('the hub uses it, and reloads the moment the browser is back online', () => {
    const src = readFileSync(new URL('../src/online/lobby-ui.ts', import.meta.url), 'utf8');
    expect(src).toContain("connectionLine(errorMessage(error), navigator.onLine)");
    expect(src).toMatch(/addEventListener\('online', \(\) => \{ if \(!hub\.hidden\) void reloadMatches\(\); \}\)/);
  });
});
