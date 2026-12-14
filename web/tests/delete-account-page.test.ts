// THE DELETE-ACCOUNT PAGE (official launch, owner 2026-12-14: "do all" to the launch plan). Google
// Play asks every app with accounts for a web address where a player can ask for deletion without
// the app; Apple asks for the same inside the app (Settings → Delete my account). One source:
// DELETE_ACCOUNT in src/strings.ts, rendered like /privacy and /terms (web/build/privacy-page.ts).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ACCOUNT, DELETE_ACCOUNT, PRIVACY } from '../../src/strings.js';
import { DELETE_ACCOUNT_PAGE_PATH, renderDeleteAccountPage, writeDeleteAccountPage } from '../build/privacy-page.js';

const dist = mkdtempSync(join(tmpdir(), 'futasaku-delete-'));
const file = writeDeleteAccountPage(DELETE_ACCOUNT, dist);
afterAll(() => rmSync(dist, { recursive: true, force: true }));
const html = readFileSync(file, 'utf8');
const all = DELETE_ACCOUNT.sections.flatMap((s) => [s.heading, ...s.lines]).join('\n');

describe('/delete-account static page', () => {
  it('is emitted at delete-account/index.html with its own canonical address, and no script', () => {
    expect(DELETE_ACCOUNT_PAGE_PATH).toBe('delete-account/index.html');
    expect(file.endsWith(join('delete-account', 'index.html'))).toBe(true);
    expect(html).toContain('<link rel="canonical" href="https://www.futasaku.com/delete-account/" />');
    expect(html).not.toMatch(/<script/i);
    for (const section of DELETE_ACCOUNT.sections) {
      expect(html).toContain(section.heading);
      for (const line of section.lines) expect(html).toContain(line.replace(/&/g, '&amp;'));
    }
  });

  it('is derived from DELETE_ACCOUNT', () => {
    expect(renderDeleteAccountPage({ ...DELETE_ACCOUNT, updated: 'Last updated 1 January 2099' })).toContain('1 January 2099');
  });

  it('says how to delete in the game, how to ask without it, what goes and what stays', () => {
    expect(all).toContain(ACCOUNT.deleteAccount);
    expect(all).toContain(ACCOUNT.deleteGuestData);
    expect(all).toContain('info@futasaku.com');
    expect(all).toMatch(/30 days/);
    expect(all).toContain('Finished matches stay in your opponents’ history, under the name “Deleted”.');
    expect(all).toMatch(/12 months/);
  });

  it('agrees with the privacy policy, which points here', () => {
    expect(PRIVACY.sections.flatMap((s) => s.lines).join(' ')).toContain('futasaku.com/delete-account');
    expect(DELETE_ACCOUNT.updated).toBe(PRIVACY.updated);
  });
});
