// The generated /privacy page must carry the whole policy, or Google's OAuth branding verification
// rejects the app again ("does not have sufficient content"). This asserts the bytes the build writes
// (web/vite.config.ts calls writePrivacyPage), generated from PRIVACY in src/strings.ts — so a change
// to the policy that never reaches the page, or a section that gets dropped, fails here.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ACCOUNT, PRIVACY } from '../../src/strings.js';
import { PRIVACY_PAGE_PATH, renderPrivacyPage, writePrivacyPage } from '../src/privacy-page.js';

// Write the page exactly as the build does, into a throwaway dist, and read the real file back.
const dist = mkdtempSync(join(tmpdir(), 'futasaku-privacy-'));
const file = writePrivacyPage(PRIVACY, dist);
afterAll(() => rmSync(dist, { recursive: true, force: true }));

const html = readFileSync(file, 'utf8');

describe('/privacy static page', () => {
  it('is emitted at the crawlable path privacy/index.html', () => {
    expect(PRIVACY_PAGE_PATH).toBe('privacy/index.html');
    expect(file.endsWith(join('privacy', 'index.html'))).toBe(true);
    expect(html.startsWith('<!doctype html>')).toBe(true);
  });

  it('carries every section heading and line of the policy', () => {
    for (const section of PRIVACY.sections) {
      expect(html, `missing heading: ${section.heading}`).toContain(section.heading);
      for (const line of section.lines) expect(html, `missing line under ${section.heading}: ${line}`).toContain(line);
    }
  });

  it('names the operator and the contact email, and the update date, in the text', () => {
    expect(html).toContain('Patryk Socha');
    expect(html).toContain('info@futasaku.com');
    expect(html).toContain(PRIVACY.updated);
  });

  it('makes the same match-history disclosure in the privacy page and deletion confirmation', () => {
    const disclosure = 'Finished matches stay in your opponents’ history and may still show the name you used in the game.';
    expect(html).toContain(disclosure);
    expect(ACCOUNT.deleteLines.join(' ')).toContain(disclosure);
  });

  it('has a real title and meta description', () => {
    expect(html).toMatch(/<title>[^<]*Privacy[^<]*<\/title>/);
    expect(html).toMatch(/<meta name="description" content="[^"]+"/);
    expect(html).toContain(PRIVACY.intro);
  });

  it('renders with no JavaScript and no external asset (styling is inline)', () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/rel=["']?stylesheet/i);
    expect(html).not.toMatch(/<img|<iframe|<source|<video|<audio|\ssrc=/i);
    expect(html).toMatch(/<style>[\s\S]*<\/style>/);
  });

  it('is fully derived from PRIVACY: changing the policy changes the page', () => {
    const changed = renderPrivacyPage({ ...PRIVACY, updated: 'Last updated 1 January 2099' });
    expect(changed).toContain('Last updated 1 January 2099');
    expect(changed).not.toContain(PRIVACY.updated);
  });
});

describe('what the policy says about the apps and the country flag (store readiness, 2026-12-03)', () => {
  const lines = PRIVACY.sections.flatMap((s) => s.lines).join('\n');

  it('says the country kept at sign-in and shown as a flag (server/src/geo.ts, migration 0031)', () => {
    // The store forms ask what is collected; a flag on a public profile that the policy never
    // mentions is the kind of gap a reviewer finds.
    expect(lines).toMatch(/sign in[^.]*country/i);
    expect(lines).toMatch(/flag/i);
    expect(lines).toMatch(/profile/i);
  });

  it('covers the Android and iPhone apps, where the saved game is on the phone, not in a browser', () => {
    expect(PRIVACY.intro).toMatch(/Android and iPhone apps/);
    expect(lines).toMatch(/kept in your browser, or in the app on your phone/);
  });
});
