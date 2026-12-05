// ANONYMOUS SPEED REPORTS (owner, 2026-12-05: "yes"). When the game goes out of view, a phone sends
// one small note of how the last stretch of play felt: the tap and freeze numbers from the speed
// recorder, the release, and a coarse kind of device. No player id, no name, no address, no settings,
// no game position, nothing typed. Off with Settings > "Share anonymous usage stats", like the visit
// counting. These tests pin what may be in it.
import { describe, expect, it } from 'vitest';
import { deviceFacts, siteOf, speedReport, shouldSendSpeed, SPEED_REPORTS_PER_PAGE } from '../src/logic/speed-report.js';
import type { SpeedSummary } from '../src/logic/speed.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const PIXEL = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15';
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';
const IOS_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0 Mobile/15E148 Safari/604.1';

const summary = (over: Partial<SpeedSummary> = {}): SpeedSummary => ({
  inputs: 12, inp: 96, worst: { ms: 180, name: 'pointerup', target: 'card', delay: 8, work: 120, paint: 52 },
  slowInputs: 0, slowTargets: [], freezes: 1, worstFreeze: { ms: 240, blocking: 190, script: 'main-AB12.js render' },
  startup: { ready: 800, painted: 1200, visible: 1300 },
  ...over,
});

describe('the device, coarsely', () => {
  it('says the system, its major version and the browser engine, nothing finer', () => {
    expect(deviceFacts({ userAgent: IPHONE, maxTouchPoints: 5, hardwareConcurrency: 6 }, { width: 393, dpr: 3 }, true))
      .toEqual({ os: 'ios', osVersion: 18, engine: 'webkit', form: 'phone', dpr: 3, cores: 6, memory: null, homeApp: true });
    expect(deviceFacts({ userAgent: PIXEL, maxTouchPoints: 5, hardwareConcurrency: 8, deviceMemory: 8 }, { width: 412, dpr: 2.625 }, false))
      .toEqual({ os: 'android', osVersion: 15, engine: 'blink', form: 'phone', dpr: 2.6, cores: 8, memory: 8, homeApp: false });
  });

  it('an iPad that calls itself a Mac is an iPad, and every iPhone browser is WebKit', () => {
    expect(deviceFacts({ userAgent: IPAD, maxTouchPoints: 5 }, { width: 820, dpr: 2 }, false)).toMatchObject({ os: 'ios', engine: 'webkit', form: 'tablet' });
    expect(deviceFacts({ userAgent: IOS_CHROME, maxTouchPoints: 5 }, { width: 402, dpr: 3 }, false)).toMatchObject({ os: 'ios', osVersion: 26, engine: 'webkit' });
  });

  it('computers', () => {
    expect(deviceFacts({ userAgent: MAC_CHROME, maxTouchPoints: 0, hardwareConcurrency: 64 }, { width: 1440, dpr: 2 }, false))
      .toMatchObject({ os: 'mac', osVersion: null, engine: 'blink', form: 'desktop', cores: 16 });
    expect(deviceFacts({ userAgent: FIREFOX }, { width: 1280, dpr: 1 }, false)).toMatchObject({ os: 'windows', engine: 'gecko' });
  });
});

describe('which site', () => {
  it('the live game, the /test/ copy, or elsewhere', () => {
    expect(siteOf('/')).toBe('live');
    expect(siteOf('/index.html')).toBe('live');
    expect(siteOf('/test/')).toBe('test');
    expect(siteOf('/test/index.html')).toBe('test');
    expect(siteOf('/futa0.4/')).toBe('other');
  });
});

describe('the report', () => {
  const device = deviceFacts({ userAgent: IPHONE, maxTouchPoints: 5 }, { width: 393, dpr: 3 }, false);
  const base = { build: 'assets/main-AB12.js', channel: 'futa05', site: 'test' as const, part: 1, seconds: 312.4, device };

  it('carries the numbers, the release and the device, and nothing else', () => {
    const r = speedReport({ ...base, stretch: summary() })!;
    expect(Object.keys(r).sort()).toEqual([
      'build', 'channel', 'device', 'freezes', 'inp', 'inputs', 'part', 'seconds', 'site', 'slowInputs', 'slowTargets',
      'startup', 'v', 'worst', 'worstFreeze',
    ]);
    expect(r).toMatchObject({ v: 1, part: 1, seconds: 312, inputs: 12, inp: 96 });
    expect(JSON.stringify(r).length).toBeLessThan(1500);
  });

  it('a stretch with nothing in it is not worth a report', () => {
    const empty = summary({ inputs: 0, inp: null, worst: null, freezes: 0, worstFreeze: null, startup: {} });
    expect(speedReport({ ...base, part: 2, stretch: empty })).toBeNull();
    expect(speedReport({ ...base, part: 1, stretch: { ...empty, startup: { visible: 1300 } } }), 'the first one still says how start-up went').not.toBeNull();
    expect(speedReport({ ...base, part: 2, stretch: { ...empty, freezes: 1, worstFreeze: { ms: 300, blocking: 250, script: null } } })).not.toBeNull();
  });
});

describe('when a phone sends one', () => {
  const ok = { allowed: true, automated: false, canBeacon: true, sent: 0, hasUrl: true };
  it('only with the stats switch on, a server to send to, and a real person playing', () => {
    expect(shouldSendSpeed(ok)).toBe(true);
    expect(shouldSendSpeed({ ...ok, allowed: false }), 'Settings > Share anonymous usage stats is off').toBe(false);
    expect(shouldSendSpeed({ ...ok, hasUrl: false }), 'an offline-only build').toBe(false);
    expect(shouldSendSpeed({ ...ok, automated: true }), 'a test robot').toBe(false);
    expect(shouldSendSpeed({ ...ok, canBeacon: false })).toBe(false);
  });
  it('a few per page at most, however often the game is hidden and shown', () => {
    expect(shouldSendSpeed({ ...ok, sent: SPEED_REPORTS_PER_PAGE - 1 })).toBe(true);
    expect(shouldSendSpeed({ ...ok, sent: SPEED_REPORTS_PER_PAGE })).toBe(false);
  });
});
