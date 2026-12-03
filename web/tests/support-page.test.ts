// THE HELP PAGE, futasaku.com/support (store readiness, 2026-12-03; docs/NATIVE-APPS.md).
//
// Both stores ask for a public address before an app can be listed: the App Store a "Support URL"
// that leads to a way of reaching the maker, Google Play an address where a player can learn how to
// delete their account WITHOUT installing the app. This page is both. Like the privacy policy and
// the terms it is real HTML with no script, written from one source (web/src/support.ts SUPPORT).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ACCOUNT, FEEDBACK, PRIVACY } from '../../src/strings.js';
import { SUPPORT } from '../src/support.js';
import { SUPPORT_PAGE_PATH, renderSupportPage, writeSupportPage } from '../src/privacy-page.js';

const dist = mkdtempSync(join(tmpdir(), 'futasaku-support-'));
const file = writeSupportPage(SUPPORT, dist);
afterAll(() => rmSync(dist, { recursive: true, force: true }));
const html = readFileSync(file, 'utf8');
const all = SUPPORT.sections.flatMap((s) => [s.heading, ...s.lines]).join('\n');
const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('/support static page', () => {
  it('is emitted at support/index.html with its own canonical address', () => {
    expect(SUPPORT_PAGE_PATH).toBe('support/index.html');
    expect(file.endsWith(join('support', 'index.html'))).toBe(true);
    expect(html).toContain('<link rel="canonical" href="https://www.futasaku.com/support/" />');
    expect(html).toMatch(/<title>Help - Futasaku<\/title>/);
  });

  it('carries every line and the date, with no script (a store reviewer reads it as plain HTML)', () => {
    for (const section of SUPPORT.sections) {
      expect(html).toContain(section.heading);
      for (const line of section.lines) expect(html).toContain(line.replace(/&/g, '&amp;'));
    }
    expect(html).toContain(SUPPORT.updated);
    expect(html).not.toMatch(/<script/i);
  });

  it('is derived from SUPPORT', () => {
    expect(renderSupportPage({ ...SUPPORT, updated: 'Last updated 1 January 2099' })).toContain('1 January 2099');
  });

  it('every build writes it, beside the privacy policy and the terms', () => {
    const config = read('../vite.config.ts');
    expect(config).toContain('writeSupportPage(SUPPORT, output);');
    expect(config).toContain("'support/index.html'");
  });
});

describe('what the help page says', () => {
  it('names a way to reach the maker (the App Store asks for one)', () => {
    expect(all).toContain('info@futasaku.com');
    expect(all).toContain(FEEDBACK.open); // the in-game key, by its own name
  });

  it('says how to delete an account, in the game and without it (Google Play asks for both)', () => {
    expect(all).toContain(`Settings → ${ACCOUNT.deleteAccount}`);
    expect(all).toMatch(/without opening the game[^.]*info@futasaku\.com/);
    // What stays after a deletion is said in the policy's own words, not a second version of them.
    const kept = PRIVACY.sections.find((s) => s.heading === 'Deleting your data')!.lines[1]!;
    expect(all).toContain(kept);
  });

  it('says how to report and block (both stores ask this of a game with chat)', () => {
    expect(all).toMatch(/report/i);
    expect(all).toMatch(/block/i);
  });

  it('points at the terms and the privacy policy, and agrees with them on who runs the game', () => {
    expect(all).toContain('futasaku.com/terms');
    expect(all).toContain('futasaku.com/privacy');
    expect(all).toContain('Patryk Socha');
  });
});
