// THE APP PROJECTS STAY IN STEP WITH THE GAME (official launch, owner 2026-12-14; docs/APPS.md).
// apps/shell is the Capacitor project for the iPhone and Android apps. Nothing here runs a phone; it
// keeps the facts the stores and the game rely on from drifting apart.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '../..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const game = JSON.parse(read('package.json')) as { version: string };
const shell = JSON.parse(read('apps/shell/package.json')) as { version: string; dependencies: Record<string, string>; devDependencies: Record<string, string> };
const config = JSON.parse(read('apps/shell/capacitor.config.json')) as Record<string, unknown>;

describe('the app projects (apps/shell)', () => {
  it('are FUTASAKU, com.futasaku.app, built from the app copy of the game', () => {
    expect(config).toMatchObject({ appId: 'com.futasaku.app', appName: 'FUTASAKU', webDir: 'www' });
    expect(read('scripts/build-app.mjs')).toContain("'../apps/shell/www'");
  });

  it('carry the game version on both stores', () => {
    expect(shell.version).toBe(game.version);
    expect(read('apps/shell/android/app/build.gradle')).toContain(`versionName "${game.version}"`);
    expect(read('apps/shell/ios/App/App.xcodeproj/project.pbxproj')).toContain(`MARKETING_VERSION = ${game.version};`);
  });

  it('pin one Capacitor version everywhere, and include the music plugin', () => {
    const versions = new Set(Object.entries({ ...shell.dependencies, ...shell.devDependencies }).filter(([name]) => name.startsWith('@capacitor/')).map(([, v]) => v));
    expect([...versions]).toEqual(['9.2.0']);
    expect(shell.dependencies['futasaku-audio']).toBe('file:../futasaku-audio');
  });

  it('take the dark backdrop of the game, so launch hands over without a flash', () => {
    const manifest = read('web/public/manifest.webmanifest');
    expect(config.backgroundColor).toBe('#0e0f10');
    expect(manifest.toLowerCase()).toContain('#0e0f10');
  });
});
