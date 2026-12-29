// The app shells' audio plugin (apps/futasaku-audio, docs/publish/APPS.md step 7) and the page must agree on
// four names, and nothing compiles them together: the plugin is Java and Swift, the page is this
// repo's TypeScript. So this test reads the native sources as text and holds them to the page's own
// code. Rename one side without the other and it fails here, not silently on a phone (where a
// missing plugin just means "cannot know" and the music never steps aside).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OTHER_AUDIO_EVENT, otherAudioPlaying } from '../src/platform/platform.js';

const plugin = (path: string) => new URL(`../../apps/futasaku-audio/${path}`, import.meta.url);
const read = (path: string) => readFileSync(plugin(path), 'utf8');
/** The one capture of `pattern` in `source`; a miss fails with the pattern, not with "undefined". */
const found = (source: string, pattern: RegExp): string => {
  const match = pattern.exec(source);
  if (!match?.[1]) throw new Error(`not found: ${pattern}`);
  return match[1];
};

const ANDROID = 'android/src/main/java/com/futasaku/audio';
const IOS = 'ios/Sources/FutasakuAudioPlugin';

const android = () => {
  const source = read(`${ANDROID}/FutasakuAudioPlugin.java`);
  return {
    source,
    name: found(source, /^@CapacitorPlugin\(name = "([^"]+)"\)/m),
    method: found(source, /@PluginMethod\s+public void (\w+)\(PluginCall call\)/),
    key: found(source, /ANSWER_KEY = "([^"]+)"/),
    event: found(source, /CHANGED_EVENT = "([^"]+)"/),
  };
};

const ios = () => {
  const source = read(`${IOS}/FutasakuAudioPlugin.swift`);
  const pure = read(`${IOS}/OtherAudio.swift`);
  return {
    source,
    pure,
    name: found(source, /let jsName = "([^"]+)"/),
    method: found(source, /CAPPluginMethod\(name: "([^"]+)", returnType: CAPPluginReturnPromise\)/),
    key: found(pure, /static let answerKey = "([^"]+)"/),
    event: found(pure, /static let changedEvent = "([^"]+)"/),
  };
};

/** A shell whose plugin has exactly the names a native source declares, answering `playing`. */
const shell = (platform: 'ios' | 'android', names: { name: string; method: string; key: string }, playing: boolean) => ({
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => platform,
    Plugins: { [names.name]: { [names.method]: async () => ({ [names.key]: playing }) } },
  },
});

describe('the app shells\' audio plugin keeps the page\'s contract', () => {
  it('Android: the plugin, its method and its answer are the ones the page calls', async () => {
    const a = android();
    expect(a.name).toBe('FutasakuAudio');
    expect(a.method).toBe('otherAudioPlaying');
    expect(a.key).toBe('playing');
    expect(a.source).toContain('answer.put(ANSWER_KEY, playing.booleanValue())');
    // (the page's own code, given a plugin with the names read from the Java source)
    expect(await otherAudioPlaying(shell('android', a, true))).toBe(true);
    expect(await otherAudioPlaying(shell('android', a, false))).toBe(false);
  });

  it('iPhone: the plugin, its method and its answer are the ones the page calls', async () => {
    const i = ios();
    expect(i.name).toBe('FutasakuAudio');
    expect(i.method).toBe('otherAudioPlaying');
    expect(i.key).toBe('playing');
    expect(i.source).toContain('@objc func otherAudioPlaying(_ call: CAPPluginCall)');
    expect(i.source).toContain('call.resolve(otherAudio.answer())');
    expect(i.pure).toContain('[OtherAudio.answerKey: silenceHint()]');
    expect(await otherAudioPlaying(shell('ios', i, true))).toBe(true);
    expect(await otherAudioPlaying(shell('ios', i, false))).toBe(false);
  });

  it('a plugin under any other name would leave the page unable to know', async () => {
    // (what this test protects against, shown once so the checks above are known to bite)
    const a = android();
    expect(await otherAudioPlaying(shell('android', { ...a, name: 'FutasakuSound' }, true))).toBe(null);
    expect(await otherAudioPlaying(shell('android', { ...a, method: 'isOtherAudioPlaying' }, true))).toBe(null);
    expect(await otherAudioPlaying(shell('android', { ...a, key: 'active' }, true))).toBe(null);
  });

  it('both phones fire the page\'s event, on window', () => {
    const a = android();
    const i = ios();
    expect(a.event).toBe(OTHER_AUDIO_EVENT);
    expect(i.event).toBe(OTHER_AUDIO_EVENT);
    expect(a.source).toContain('bridge.triggerWindowJSEvent(CHANGED_EVENT)');
    expect(i.source).toContain('triggerWindowJSEvent(eventName: OtherAudio.changedEvent)');
  });

  it('each phone asks the question docs/publish/APPS.md names', () => {
    const a = android();
    const i = ios();
    expect(a.source).toContain('audio.isMusicActive()');
    expect(i.source).toContain('AVAudioSession.sharedInstance().secondaryAudioShouldBeSilencedHint');
    expect(i.source).toContain('AVAudioSession.silenceSecondaryAudioHintNotification');
  });

  it('Android only asks the phone at launch and on the way back, never when the page asks', () => {
    // isMusicActive() also hears the game's own sound, so the plugin answers from memory
    // (OtherAudio.java states the rule; its own unit tests in the plugin folder pin it).
    const a = android();
    expect(a.source.split('isMusicActive').length - 1).toBe(1);
    const asked = a.source.slice(a.source.indexOf('public void otherAudioPlaying'));
    expect(asked).toContain('otherAudio.playing()');
    expect(asked).not.toContain('isMusicActive');
    expect(read(`${ANDROID}/OtherAudio.java`)).not.toMatch(/^import android\./m);
  });

  it('is a package the Capacitor command line can install by path', () => {
    const manifest = JSON.parse(read('package.json')) as {
      name: string; private: boolean; capacitor: { ios: { src: string }; android: { src: string } };
      peerDependencies: Record<string, string>;
    };
    expect(manifest.private).toBe(true);
    expect(manifest.capacitor).toEqual({ ios: { src: 'ios' }, android: { src: 'android' } });
    expect(manifest.peerDependencies['@capacitor/core']).toMatch(/^\^\d+\.\d+\.\d+$/);
    // The command line derives the Swift package and pod name from the npm name: futasaku-audio
    // becomes FutasakuAudio. A different name here and the iPhone project cannot find the plugin.
    expect(manifest.name).toBe('futasaku-audio');
    expect(read('Package.swift')).toMatch(/let package = Package\(\s*name: "FutasakuAudio"/);
    expect(read('Package.swift')).toContain('.library(\n            name: "FutasakuAudio"');
    expect(read('FutasakuAudio.podspec')).toContain("s.name = 'FutasakuAudio'");
    expect(existsSync(plugin('android/build.gradle'))).toBe(true);
    // It also finds the iPhone class by the first `@objc(...)` in each Swift file, and the Android
    // class by a line starting with the annotation.
    const i = ios();
    expect(found(i.source, /@objc\(([A-Za-z0-9_-]+)\)/)).toBe('FutasakuAudioPlugin');
    expect(i.pure).not.toMatch(/@objc\(/);
    expect(found(android().source, /^@CapacitorPlugin[\s\S]+?class ([\w]+)/m)).toBe('FutasakuAudioPlugin');
  });

  it('can never commit what it builds or downloads', () => {
    const ignored = read('.gitignore').split('\n').map((line) => line.trim());
    for (const entry of ['node_modules/', 'build/', '.gradle/', '*.iml', 'local.properties', '.build/', 'Pods/']) {
      expect(ignored, entry).toContain(entry);
    }
  });
});
