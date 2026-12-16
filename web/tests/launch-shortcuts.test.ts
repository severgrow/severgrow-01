// "Final 20" item 7 (2026-12-16): a long press on the installed app's icon offers Practice, Play
// online and The Planet. Each opens the game at its normal menu entry (?open=...), then the address is
// cleaned so a reload starts at the menu as usual.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LAUNCH_TARGETS, launchTarget } from '../src/app/launch-shortcuts';

const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));

describe('app icon shortcuts', () => {
  it('the manifest lists the three shortcuts, each with a name, a relative url and an icon', () => {
    expect(manifest.shortcuts.map((s: { name: string }) => s.name)).toEqual(['Practice', 'Play online', 'The Planet']);
    for (const s of manifest.shortcuts) {
      expect(s.url).toMatch(/^\.\/\?open=[a-z]+$/);
      expect(launchTarget(new URLSearchParams(s.url.slice(2)))).not.toBeNull();
      expect(s.icons?.[0]?.src).toBe('icon-192.png');
    }
  });

  it('reads only known targets', () => {
    expect(launchTarget(new URLSearchParams('open=practice'))).toBe('practice');
    expect(launchTarget(new URLSearchParams('open=online'))).toBe('online');
    expect(launchTarget(new URLSearchParams('open=planet'))).toBe('planet');
    expect(launchTarget(new URLSearchParams('open=../evil'))).toBeNull();
    expect(launchTarget(new URLSearchParams(''))).toBeNull();
  });

  it('each target presses existing menu keys, nothing new', () => {
    for (const steps of Object.values(LAUNCH_TARGETS)) for (const id of steps) expect(id).toMatch(/^menu-[a-z]+$/);
    expect(LAUNCH_TARGETS.planet).toEqual(['menu-world']);
  });

  it('main wires it after the first screen is shown', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toContain('mountLaunchShortcuts(');
  });
});
