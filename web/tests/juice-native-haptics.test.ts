// JUICE PASS 1: THE APPS TAP WITH THE PHONE'S OWN HAPTICS (owner, 2026-12-15; docs/JUICE-PLUS.md).
// A browser buzz is a blunt motor pulse, and an iPhone gives a web page none at all. Inside the
// iPhone and Android apps the one buzz door (`vibrate`, ui/sound.ts) now plays the phone's own taps
// through Capacitor's Haptics plugin: light, medium or heavy by the pulse's length, one tap per pulse.
// Juice is /test only; an app has no /test path, so a TEST app build turns it on with VITE_JUICE_PLUS=1.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canBuzz, impactPlan, impactStyle, playNative } from '../src/juice-plus/native-haptics.js';
import { juicePlusOn } from '../src/juice-plus/switch.js';
import { shellHaptics } from '../src/platform/platform.js';
import { setHapticsGate, vibrate } from '../src/ui/sound.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');

type Tap = { style: string };
const appScope = (taps: Tap[], platform = 'ios') => ({
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => platform,
    Plugins: { Haptics: { impact: (o: Tap) => { taps.push(o); return Promise.resolve(); } } },
  },
});

describe('a buzz pattern becomes taps', () => {
  it('the pulse length picks the weight', () => {
    expect(impactStyle(4)).toBe('LIGHT');
    expect(impactStyle(8)).toBe('LIGHT');
    expect(impactStyle(12)).toBe('MEDIUM');
    expect(impactStyle(16)).toBe('MEDIUM');
    expect(impactStyle(22)).toBe('HEAVY');
  });

  it('one tap per pulse, at the pulse\'s own moment; pauses are only gaps', () => {
    expect(impactPlan(8)).toEqual([{ at: 0, style: 'LIGHT' }]);
    expect(impactPlan([24, 40, 24])).toEqual([{ at: 0, style: 'HEAVY' }, { at: 64, style: 'HEAVY' }]);
    expect(impactPlan([14, 60, 14, 60, 22]).map((t) => t.at)).toEqual([0, 74, 148]);
  });

  it('a zero pulse plays nothing', () => {
    expect(impactPlan(0)).toEqual([]);
  });
});

describe('the plugin is found only inside an app', () => {
  it('the website has none', () => {
    expect(shellHaptics({})).toBeNull();
    expect(shellHaptics({ Capacitor: { isNativePlatform: () => false, Plugins: { Haptics: {} } } })).toBeNull();
  });
  it('an app shell hands over its Haptics plugin', () => {
    expect(shellHaptics(appScope([]))).not.toBeNull();
  });
  it('an app without the plugin installed has none', () => {
    expect(shellHaptics({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {} } })).toBeNull();
  });
});

describe('playing natively', () => {
  it('the first tap is at once, the rest follow on time, and a failure is quiet', async () => {
    vi.useFakeTimers();
    const taps: Tap[] = [];
    expect(playNative([24, 40, 8], appScope(taps))).toBe(true);
    expect(taps).toEqual([{ style: 'HEAVY' }]);
    vi.advanceTimersByTime(64);
    expect(taps).toEqual([{ style: 'HEAVY' }, { style: 'LIGHT' }]);
    vi.useRealTimers();
    const broken = { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { Haptics: { impact: () => Promise.reject(new Error('no motor')) } } } };
    expect(() => playNative(10, broken)).not.toThrow();
  });
  it('outside an app it does nothing and says so', () => {
    expect(playNative(10, {})).toBe(false);
  });
});

describe('the one door uses it', () => {
  const sent: unknown[] = [];
  const g = globalThis as Record<string, unknown>;
  afterEach(() => {
    sent.length = 0;
    setHapticsGate(null);
    delete g.Capacitor;
    vi.unstubAllEnvs();
    Object.defineProperty(globalThis, 'location', { value: { pathname: '/' }, configurable: true });
  });
  Object.defineProperty(globalThis, 'navigator', { value: { vibrate: (p: unknown) => { sent.push(p); return true; } }, configurable: true });

  it('in a test app build, a buzz is the phone\'s own tap, not the motor', () => {
    vi.stubEnv('VITE_JUICE_PLUS', '1');
    const taps: Tap[] = [];
    Object.assign(g, appScope(taps, 'android'));
    vibrate(true, 12);
    expect(taps).toEqual([{ style: 'MEDIUM' }]);
    expect(sent).toEqual([]);
  });

  it('in a store app build (no flag) nothing changes', () => {
    const taps: Tap[] = [];
    Object.assign(g, appScope(taps, 'android'));
    vibrate(true, 12);
    expect(taps).toEqual([]);
    expect(sent).toEqual([12]);
  });

  it('Vibration off, or the sound gate closed, stays silent in an app too', () => {
    vi.stubEnv('VITE_JUICE_PLUS', '1');
    const taps: Tap[] = [];
    Object.assign(g, appScope(taps));
    vibrate(false, 12);
    setHapticsGate(() => false);
    vibrate(true, 12);
    expect(taps).toEqual([]);
  });
});

describe('the switch and the Settings row', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('VITE_JUICE_PLUS=1 turns the juice on for a whole build; without it only /test has it', () => {
    expect(juicePlusOn('/')).toBe(false);
    vi.stubEnv('VITE_JUICE_PLUS', '1');
    expect(juicePlusOn('/')).toBe(true);
  });

  it('an iPhone app with the plugin can buzz (so Vibration shows); an iPhone browser cannot', () => {
    vi.stubEnv('VITE_JUICE_PLUS', '1');
    expect(canBuzz(appScope([]))).toBe(true);
    expect(canBuzz({ navigator: {} })).toBe(false);
    expect(canBuzz({ navigator: { vibrate: () => true } })).toBe(true);
  });

  it('Settings and the vibration test key ask canBuzz', () => {
    expect(read('web/src/app/settings-sheet.ts')).toMatch(/vib\.disabled = !canBuzz\(\)/);
    expect(read('web/src/app/match-keys.ts')).toMatch(/canVibrate = canBuzz\(\)/);
  });
});

describe('the app projects carry the plugin', () => {
  const shell = JSON.parse(read('apps/shell/package.json')) as { dependencies: Record<string, string> };
  it('pinned on Capacitor 9, in both native projects', () => {
    expect(shell.dependencies['@capacitor/haptics']).toMatch(/^9\.\d+\.\d+$/);
    expect(read('apps/shell/android/capacitor.settings.gradle')).toContain(":capacitor-haptics");
    expect(read('apps/shell/android/app/capacitor.build.gradle')).toContain("implementation project(':capacitor-haptics')");
    expect(read('apps/shell/ios/App/CapApp-SPM/Package.swift')).toContain('CapacitorHaptics');
  });
  it('the app build passes the test flag through, and the README says how', () => {
    expect(read('apps/shell/README.md')).toContain('VITE_JUICE_PLUS=1');
  });
});
