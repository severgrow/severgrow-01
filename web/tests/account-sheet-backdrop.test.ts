// THE SIGN-IN SHEET'S BACKDROP FADES (0.9 polish pass, 2026-12-04).
//
// Every other sheet in the game dims the screen behind it with a 150 ms fade and lifts it again as
// the sheet leaves (main.ts's scrim, the rematch confirm, the Planet's challenge sheet). The account
// sheets (sign in, name, profile) switched their dark backdrop on and off in one frame, so the screen
// blinked dark before the sheet had risen, and blinked back while it was still fading out. The
// backdrop now uses the same surface motion as a backdrop: no travel, no growth; it is hidden only
// once its fade has finished, and a sheet reopened mid-fade keeps it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const mount = readFileSync(new URL('../src/accounts/mount.ts', import.meta.url), 'utf8');

/** The `sheet()` factory's own body, from its declaration to the next top-level declaration. */
const sheetBody = (): string => {
  const from = mount.indexOf('const sheet = (id: string, label: string) => {');
  expect(from).toBeGreaterThan(-1);
  const to = mount.indexOf('\n};\n', from);
  expect(to).toBeGreaterThan(from);
  return mount.slice(from, to);
};
const between = (body: string, start: string, end: string): string => {
  const a = body.indexOf(start);
  expect(a, start).toBeGreaterThan(-1);
  const b = body.indexOf(end, a + start.length);
  expect(b, end).toBeGreaterThan(a);
  return body.slice(a, b);
};

describe('the account sheets\' backdrop fades with the sheet', () => {
  it('opening fades the backdrop in as a backdrop (no travel, no growth, 150 ms) before the sheet rises', () => {
    const open = between(sheetBody(), 'open: (', '\n    close,');
    const fade = open.indexOf('enterSurface(scrim, { travel: 0, scale: 1, duration: 150 })');
    expect(fade).toBeGreaterThan(-1);
    expect(fade).toBeGreaterThan(open.indexOf('scrim.hidden = panel.hidden = false'));
    expect(fade).toBeLessThan(open.indexOf('enterSurface(panel)'));
  });

  it('closing fades it out and hides it only when the fade is done', () => {
    const close = between(sheetBody(), 'const close = () => {', '\n  };');
    expect(close).toContain('exitSurface(scrim, { travel: 0, scale: 1, onDone: () => { scrim.hidden = true; } })');
    // no instant hide left behind: the only `scrim.hidden = true` is inside the fade's onDone
    expect(close.match(/scrim\.hidden = true/g)).toHaveLength(1);
  });
});

describe('the player profile sheet\'s backdrop fades with it too', () => {
  const profile = readFileSync(new URL('../src/accounts/profile.ts', import.meta.url), 'utf8');

  it('reveal fades the backdrop in before the sheet rises', () => {
    const reveal = between(profile, 'const reveal = (opener?: HTMLElement | null) => {', '\n  };');
    const fade = reveal.indexOf('enterSurface(scrim!, { travel: 0, scale: 1, duration: 150 })');
    expect(fade).toBeGreaterThan(reveal.indexOf('scrim!.hidden = false'));
    expect(fade).toBeLessThan(reveal.indexOf('enterSurface(sheet!)'));
  });

  it('close fades it out, and a reopen mid-fade keeps it', () => {
    const close = between(profile, '  const close = () => {\n    if (!opened) return;', '\n  };');
    expect(close).toContain('exitSurface(scrim!, { travel: 0, scale: 1, onDone: () => { if (!opened) scrim!.hidden = true; } })');
  });
});
