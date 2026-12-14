// The generated /privacy page must carry the whole policy, or Google's OAuth branding verification
// rejects the app again ("does not have sufficient content"). This asserts the bytes the build writes
// (web/vite.config.ts calls writePrivacyPage), generated from PRIVACY in src/strings.ts — so a change
// to the policy that never reaches the page, or a section that gets dropped, fails here.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ACCOUNT, PRIVACY } from '../../src/strings.js';
import { PRIVACY_PAGE_PATH, renderPrivacyPage, writePrivacyPage } from '../build/privacy-page.js';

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
    // Launch (2026-12-14): deletion now erases the name too; the match stays under "Deleted".
    const disclosure = 'Finished matches stay in your opponents’ history, under the name “Deleted”.';
    expect(html).toContain(disclosure);
    expect(ACCOUNT.deleteLines.join(' ')).toContain(disclosure);
  });

  // OFFICIAL LAUNCH (owner, 2026-12-14: "do all" to the launch plan). The store privacy forms are
  // filled from this policy, so it must name everything the server keeps (audit of server/src,
  // 2026-12-14): the country noted at sign-in and shown on profiles, a name the player chose,
  // progress and settings saved with the account, wallet (the player's currency, named only in the economy's own wording), Planet land, and what a problem report
  // carries, with how long reports are kept. Deletion says what goes and where to ask without the game.
  it('names everything the server keeps about a player, and for how long', () => {
    const all = PRIVACY.sections.flatMap((s) => s.lines).join(' ');
    expect(all).toMatch(/country[^.]*profile/i);
    expect(all).toMatch(/name[^.]*you choose/i);
    expect(all).toMatch(/settings, lesson and tip progress/i);
    expect(all).toMatch(/wallet[^.]*earned and spent/i);
    expect(all).toMatch(/Planet land/);
    expect(all).toMatch(/user agent/i);
    expect(all).toMatch(/deleted after 12 months/);
    expect(all).toContain('futasaku.com/delete-account');
    expect(all).toMatch(/inside the app/i);
  });

  it('says what Delete my account deletes, the same in the policy and the confirmation', () => {
    const deleting = PRIVACY.sections.find((s) => s.heading === 'Deleting your data')!.lines.join(' ');
    for (const word of ['email', 'name', 'country', 'chat messages', 'progress', 'wallet', 'Planet land']) {
      expect(deleting, word).toContain(word);
      expect(ACCOUNT.deleteLines.join(' '), word).toContain(word);
    }
    expect(deleting).toMatch(/Delete my data/);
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
