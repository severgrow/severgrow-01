// THE APP PROJECTS STAY IN STEP WITH THE GAME (official launch, owner 2026-12-14; docs/publish/APPS.md).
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
    // Google Play needs a higher versionCode on every upload: it follows the version.
    const [major, minor, patch] = game.version.split('.').map(Number) as [number, number, number];
    expect(read('apps/shell/android/app/build.gradle')).toContain(`versionCode ${major * 10000 + minor * 100 + patch}\n`);
  });

  it('sign a Play upload with a key that never enters git', () => {
    const gradle = read('apps/shell/android/app/build.gradle');
    expect(gradle).toContain("rootProject.file('keystore.properties')");
    expect(gradle).toContain('if (uploadStore) signingConfig signingConfigs.upload');
    expect(read('apps/shell/android/.gitignore')).toMatch(/^keystore\.properties$[^]*^\*\.jks$/m);
  });

  it('pin one Capacitor version everywhere, and include the music plugin', () => {
    const all = { ...shell.dependencies, ...shell.devDependencies };
    const runtime = ['@capacitor/android', '@capacitor/core', '@capacitor/ios', '@capacitor/cli'];
    expect(runtime.map((name) => all[name])).toEqual(runtime.map(() => '9.2.0'));
    // Official plugins carry their own numbers; each is pinned exactly, on Capacitor 9's major.
    for (const [name, version] of Object.entries(all).filter(([name]) => name.startsWith('@capacitor/') && !runtime.includes(name))) {
      expect(version, name).toMatch(/^9\.\d+\.\d+$/);
    }
    expect(shell.dependencies['futasaku-audio']).toBe('file:../futasaku-audio');
  });

  it("carry the Android Back button's plugin (web/src/platform/app-back.ts listens to it)", () => {
    expect(shell.dependencies['@capacitor/app']).toBe('9.0.2');
    expect(read('apps/shell/android/capacitor.settings.gradle')).toContain(':capacitor-app');
  });

  it("carry the phone's share sheet on Android, whose WebView has none (web/src/platform/shell-share.ts)", () => {
    for (const plugin of ['share', 'filesystem']) {
      expect(shell.dependencies[`@capacitor/${plugin}`], plugin).toMatch(/^9\./);
      expect(read('apps/shell/android/app/capacitor.build.gradle')).toContain(`implementation project(':capacitor-${plugin}')`);
      // the iPhone's WebView shares by itself: nothing extra is shipped there
      expect(read('apps/shell/ios/App/CapApp-SPM/Package.swift')).not.toMatch(new RegExp(`Capacitor${plugin}`, 'i'));
    }
  });

  it('answer what Apple asks: saving a picture, encryption, privacy', () => {
    const plist = read('apps/shell/ios/App/App/Info.plist');
    // without this line an iPhone app is closed by the system when the player picks "Save Image"
    expect(plist).toMatch(/<key>NSPhotoLibraryAddUsageDescription<\/key>\s*<string>[^<]{20,}<\/string>/);
    expect(plist).toMatch(/<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/);
    const privacy = read('apps/shell/ios/App/App/PrivacyInfo.xcprivacy');
    expect(privacy).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>/);
    expect(read('apps/shell/ios/App/App.xcodeproj/project.pbxproj')).toContain('PrivacyInfo.xcprivacy in Resources');
    // one answer in two places: the table in the listing and the file inside the app
    const table = read('docs/publish/STORE-LISTING.md').split('## Apple: App Privacy')[1]!.split('## Age rating')[0]!;
    expect(privacy.match(/NSPrivacyCollectedDataType[A-Z]\w+<\/string>/g)!.filter((x) => !x.includes('Purpose'))).toHaveLength(table.match(/^\| [A-Z][\w ]+ → /gm)!.length);
  });

  it('take the dark backdrop of the game, so launch hands over without a flash', () => {
    const manifest = read('web/public/manifest.webmanifest');
    expect(config.backgroundColor).toBe('#0e0f10');
    expect(manifest.toLowerCase()).toContain('#0e0f10');
  });

  it("draw the phone's top and bottom strips in the game's dark, with light icons", () => {
    // The Android emulator check (2026-12-15) showed WHITE strips above and below the game: on a
    // WebView older than 140 Capacitor pads the window instead of drawing under the bars, and the
    // padding showed the theme's light window colour. The window is the game's dark now, and the
    // bars' icons are light (Capacitor's SystemBars style DARK: light content on a dark background).
    expect((config.plugins as Record<string, Record<string, unknown>> | undefined)?.SystemBars?.style).toBe('DARK');
    const styles = read('apps/shell/android/app/src/main/res/values/styles.xml');
    const theme = styles.slice(styles.indexOf('name="AppTheme.NoActionBar"'));
    expect(theme.slice(0, theme.indexOf('</style>'))).toContain('<item name="android:windowBackground">@color/futasaku_window</item>');
    expect(read('apps/shell/android/app/src/main/res/values/futasaku_colors.xml')).toContain('<color name="futasaku_window">#0E0F10</color>');
  });
});
