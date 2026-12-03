// THE APP's two native projects (android/, ios/) and the page must agree on a handful of names. A
// mismatch is silent until a phone is in hand (a sign-in that never returns, a store upload refused),
// so each agreement is pinned here. docs/NATIVE-APPS.md is the guide.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_ID, SIGN_IN_RETURN } from '../src/native/shell.js';
import { FEEDBACK } from '../../src/strings.js';

const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const capacitor = JSON.parse(read('capacitor.config.json')) as { appId: string; appName: string; webDir: string; server?: unknown };
const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string>; devDependencies: Record<string, string>; scripts: Record<string, string> };

describe('the app has one identity everywhere', () => {
  it('the shell, Android and iOS all carry the same app id', () => {
    expect(capacitor.appId).toBe(APP_ID);
    const gradle = read('android/app/build.gradle');
    expect(gradle).toContain(`applicationId "${APP_ID}"`);
    expect(gradle).toContain(`namespace = "${APP_ID}"`);
    const ids = [...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(id).toBe(APP_ID);
  });

  it('is called FUTASAKU on the phone', () => {
    expect(capacitor.appName).toBe('FUTASAKU');
    expect(read('android/app/src/main/res/values/strings.xml')).toContain('<string name="app_name">FUTASAKU</string>');
    expect(read('ios/App/App/Info.plist')).toMatch(/<key>CFBundleDisplayName<\/key>\s*<string>FUTASAKU<\/string>/);
  });

  it('shows players the version the menu shows', () => {
    expect(read('android/app/build.gradle')).toContain(`versionName(project.findProperty('versionName') ?: '${FEEDBACK.betaVersion}')`);
    const versions = [...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1]);
    expect(versions.length).toBeGreaterThan(0);
    for (const v of versions) expect(v).toBe(FEEDBACK.betaVersion);
  });
});

describe('the app packs the app build, served from the phone', () => {
  it('packs web/dist-native, the folder `npm run native:build` makes', () => {
    expect(capacitor.webDir).toBe('web/dist-native');
    expect(pkg.scripts['native:build']).toBe('node scripts/native-build.mjs');
    expect(read('scripts/native-build.mjs')).toContain("'--outDir', 'dist-native'");
    expect(read('.gitignore')).toContain('web/dist-native/');
  });

  it('never loads the game from a web address (the stores refuse a bare website wrapper)', () => {
    expect(capacitor.server).toBeUndefined();
  });
});

describe('sign-in comes back to the app', () => {
  it('Android and iOS both claim the return link', () => {
    expect(SIGN_IN_RETURN).toBe(`${APP_ID}://signin`);
    expect(read('android/app/src/main/res/values/strings.xml')).toContain(`<string name="custom_url_scheme">${APP_ID}</string>`);
    expect(read('android/app/src/main/AndroidManifest.xml')).toContain('<data android:scheme="@string/custom_url_scheme" android:host="signin" />');
    expect(read('ios/App/App/Info.plist')).toMatch(new RegExp(`<key>CFBundleURLSchemes</key>\\s*<array>\\s*<string>${APP_ID.replace(/\./g, '\\.')}</string>`));
  });
});

describe('the shell\'s packages', () => {
  const all = { ...pkg.dependencies, ...pkg.devDependencies };
  const capacitorPackages = Object.keys(all).filter((name) => name.startsWith('@capacitor/'));

  it('are pinned exactly: a native project is generated for one version, not a range', () => {
    expect(capacitorPackages.length).toBeGreaterThan(3);
    for (const name of capacitorPackages) expect(all[name], name).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('core, the tool and both platforms are one version', () => {
    const core = all['@capacitor/core'];
    for (const name of ['@capacitor/cli', '@capacitor/android', '@capacitor/ios']) expect(all[name], name).toBe(core);
    expect(read('ios/App/CapApp-SPM/Package.swift')).toContain(`capacitor-swift-pm.git", exact: "${core}"`);
  });

  it('every plugin the page loads is in the iOS project too (run `npx cap sync` after adding one)', () => {
    const swift = read('ios/App/CapApp-SPM/Package.swift');
    const mount = read('web/src/native/mount.ts');
    const loaded = [...mount.matchAll(/import\('(@capacitor\/[a-z-]+)'\)/g)].map((m) => m[1]!);
    expect(new Set(loaded).size).toBeGreaterThan(3);
    for (const name of new Set(loaded)) {
      expect(pkg.dependencies[name], `${name} must be a dependency`).toBeDefined();
      expect(swift, name).toContain(`node_modules/${name}"`);
    }
  });
});

describe('what Apple asks every upload to declare', () => {
  it('the iPhone app carries a privacy file naming why it reads file dates (App Store upload rule)', () => {
    // Since May 2024 an upload is refused unless the app says why it uses certain system calls. The
    // file-saving plugin (sharing a card or a video) reads file dates; its own guide names the
    // reason code C617.1. The file must also be IN the project, or Xcode never packs it.
    const manifest = read('ios/App/App/PrivacyInfo.xcprivacy');
    expect(manifest).toContain('<string>NSPrivacyAccessedAPICategoryFileTimestamp</string>');
    expect(manifest).toContain('<string>C617.1</string>');
    expect(manifest).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>/);
    expect(pkg.dependencies).toHaveProperty('@capacitor/filesystem');
    const project = read('ios/App/App.xcodeproj/project.pbxproj');
    expect(project).toContain('PrivacyInfo.xcprivacy in Resources */,');
    expect(project).toMatch(/PrivacyInfo\.xcprivacy \*\/ = \{isa = PBXFileReference;/);
  });
});
