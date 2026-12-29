// The platform seam (0.9, docs/publish/APPS.md): the website answers exactly as before; an app shell is
// recognised from the global it injects, shares public links and never registers a service worker.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OTHER_AUDIO_EVENT, PUBLIC_ORIGIN, googleSignInAllowed, isAppShell, otherAudioPlaying, platformKind, serviceWorkerAllowed, shareBase } from '../src/platform/platform.js';

const web = (href: string) => {
  const url = new URL(href);
  return { location: { origin: url.origin, pathname: url.pathname, protocol: url.protocol }, navigator: { serviceWorker: {} } };
};
const app = (platform: string, href = 'capacitor://localhost/') => ({
  ...web(href),
  location: { origin: href.startsWith('capacitor') ? 'capacitor://localhost' : new URL(href).origin, pathname: '/', protocol: new URL(href).protocol },
  Capacitor: { isNativePlatform: () => true, getPlatform: () => platform },
});

describe('the platform seam', () => {
  it('the website is the website', () => {
    expect(platformKind(web('https://www.futasaku.com/test/'))).toBe('web');
    expect(isAppShell(web('https://www.futasaku.com/'))).toBe(false);
    // A Capacitor global that says it is not native (the web build of a Capacitor project) is web.
    expect(platformKind({ Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' } })).toBe('web');
  });

  it('recognises the iPhone and Android shells', () => {
    expect(platformKind(app('ios'))).toBe('ios');
    expect(platformKind(app('android', 'https://localhost/'))).toBe('android');
    expect(platformKind({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'electron' } })).toBe('web');
  });

  it('website links keep their own route; app links always point at the public site', () => {
    expect(shareBase(web('https://www.futasaku.com/test/'))).toBe('https://www.futasaku.com/test');
    expect(shareBase(web('https://www.futasaku.com/'))).toBe('https://www.futasaku.com');
    expect(shareBase(app('ios'))).toBe(PUBLIC_ORIGIN);
    expect(shareBase(app('android', 'https://localhost/'))).toBe(PUBLIC_ORIGIN);
    expect(shareBase({})).toBe(PUBLIC_ORIGIN);
  });

  it('inside the apps sign-in is by email code only; the website keeps Google (owner 2026-12-14)', () => {
    expect(googleSignInAllowed(web('https://www.futasaku.com/'))).toBe(true);
    expect(googleSignInAllowed(app('ios'))).toBe(false);
    expect(googleSignInAllowed(app('android', 'https://localhost/'))).toBe(false);
    const mount = readFileSync(join(__dirname, '../src/accounts/mount.ts'), 'utf8');
    expect(mount).toMatch(/const available = googleOn && googleSignInAllowed\(\);/);
  });

  it('an app from the store never invites itself onto the Home Screen', () => {
    const install = readFileSync(join(__dirname, '../src/logic/install.ts'), 'utf8');
    expect(install).toMatch(/export const isStandalone = \(\): boolean => \{[\s\S]{0,200}if \(isAppShell\(\)\) return true;/);
  });

  it('only the website over https registers the service worker', () => {
    expect(serviceWorkerAllowed(web('https://www.futasaku.com/'))).toBe(true);
    expect(serviceWorkerAllowed(web('http://127.0.0.1:5173/'))).toBe(false);
    expect(serviceWorkerAllowed(app('ios'))).toBe(false);
    expect(serviceWorkerAllowed(app('android', 'https://localhost/'))).toBe(false);
    expect(serviceWorkerAllowed({ location: { origin: 'https://x', pathname: '/', protocol: 'https:' } })).toBe(false);
  });
});

describe('the boot asks the platform before it registers the offline worker', () => {
  it('main.ts registers only where serviceWorkerAllowed() says so (never inside an app shell)', () => {
    // Until 2026-12-13 the boot had its own copy of the rule (https and a browser that has workers),
    // which an Android app shell also satisfies: its pages are served from https://localhost.
    const main = readFileSync(join(__dirname, '../src/main.ts'), 'utf8');
    expect(main).toMatch(/if \(!IS_TEST && serviceWorkerAllowed\(\)\) \{\n  const registerOffline = /);
    expect(main).not.toMatch(/'serviceWorker' in navigator && location\.protocol/);
    expect(main).toMatch(/import \{ askForNewerWorker, serviceWorkerAllowed \} from '\.\/platform\/platform\.js';/);
  });
});

describe('asking for a newer offline worker never throws', () => {
  it('asks once on a normal registration', async () => {
    const { askForNewerWorker } = await import('../src/platform/platform.js');
    let asked = 0;
    askForNewerWorker({ update: () => { asked++; return Promise.resolve(); } });
    expect(asked).toBe(1);
  });

  it('an engine that throws from update() instead of rejecting only skips the check', async () => {
    const { askForNewerWorker } = await import('../src/platform/platform.js');
    expect(() => askForNewerWorker({ update: () => { throw new DOMException('uninstalling', 'InvalidStateError'); } })).not.toThrow();
  });

  it('a rejected update is handled (no unhandled rejection), and a missing one is fine', async () => {
    const { askForNewerWorker } = await import('../src/platform/platform.js');
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    askForNewerWorker({ update: () => Promise.reject(new Error('offline')) });
    askForNewerWorker({});
    askForNewerWorker(null);
    await new Promise((done) => setTimeout(done, 20));
    process.off('unhandledRejection', onUnhandled);
    expect(unhandled).toEqual([]);
  });
});

// IS THE PHONE ALREADY PLAYING SOMETHING? (owner, 2026-12-13: "If possible detect if device is
// playing music from different apps and then auto turn off the music"). A browser never tells a
// page what other apps are doing, so on the website the honest answer is "cannot know" (null). An
// app shell can ask the phone itself, through its own small plugin.
describe('whether the phone is already playing something of the player\'s own', () => {
  const shell = (plugin: unknown, name = 'ios') => ({
    Capacitor: { isNativePlatform: () => true, getPlatform: () => name, Plugins: plugin === undefined ? {} : { FutasakuAudio: plugin } },
  });
  it('the website cannot know, and asks nobody', async () => {
    let asked = 0;
    const web = { Capacitor: { isNativePlatform: () => false, Plugins: { FutasakuAudio: { otherAudioPlaying: async () => { asked++; return { playing: true }; } } } } };
    expect(await otherAudioPlaying(web)).toBeNull();
    expect(await otherAudioPlaying({})).toBeNull();
    expect(asked).toBe(0);
  });
  it('an app shell answers yes or no', async () => {
    expect(await otherAudioPlaying(shell({ otherAudioPlaying: async () => ({ playing: true }) }))).toBe(true);
    expect(await otherAudioPlaying(shell({ otherAudioPlaying: async () => ({ playing: false }) }, 'android'))).toBe(false);
  });
  it('a shell without the plugin, a plugin that fails, or a strange answer: cannot know', async () => {
    expect(await otherAudioPlaying(shell(undefined))).toBeNull();
    expect(await otherAudioPlaying(shell({}))).toBeNull();
    expect(await otherAudioPlaying(shell({ otherAudioPlaying: async () => { throw new Error('no session'); } }))).toBeNull();
    expect(await otherAudioPlaying(shell({ otherAudioPlaying: () => { throw new Error('not built'); } }))).toBeNull();
    expect(await otherAudioPlaying(shell({ otherAudioPlaying: async () => ({ playing: 'yes' }) }))).toBeNull();
    expect(await otherAudioPlaying(shell({ otherAudioPlaying: async () => undefined }))).toBeNull();
  });
  it('the shell\'s "ask me again" event has one name', () => {
    expect(OTHER_AUDIO_EVENT).toBe('futasaku:audio');
  });
});
