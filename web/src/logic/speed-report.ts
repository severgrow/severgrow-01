// ANONYMOUS SPEED REPORTS (owner, 2026-12-05) — the pure part: what one report carries and when a
// phone sends one. platform/speed-watch.ts sends it; server/src/speed/ receives and checks it again.
//
// A report says how one stretch of play felt (the speed recorder's numbers, logic/speed.ts), which
// release it was and a coarse kind of device. Never a player id, a name, an address, settings, the
// game position or anything typed. The privacy policy's "Speed reports" lines describe exactly this.
import type { SpeedSummary } from './speed.js';

/** At most this many reports per page load, however often the game is hidden and shown again. */
export const SPEED_REPORTS_PER_PAGE = 6;

export type DeviceFacts = {
  os: 'ios' | 'android' | 'mac' | 'windows' | 'linux' | 'other';
  /** iOS and Android major version only. */
  osVersion: number | null;
  engine: 'webkit' | 'blink' | 'gecko';
  form: 'phone' | 'tablet' | 'desktop';
  dpr: number;
  /** Processor cores, capped at 16. */
  cores: number | null;
  /** The browser's own rough memory figure (GB, already rounded by the browser). */
  memory: number | null;
  homeApp: boolean;
};

type NavigatorLike = { userAgent: string; maxTouchPoints?: number; hardwareConcurrency?: number; deviceMemory?: number };

export const deviceFacts = (nav: NavigatorLike, view: { width: number; dpr: number }, homeApp: boolean): DeviceFacts => {
  const ua = nav.userAgent;
  const touch = (nav.maxTouchPoints ?? 0) > 1;
  const iPadAsMac = /Macintosh/.test(ua) && touch;
  const os: DeviceFacts['os'] = /iPhone|iPad|iPod/.test(ua) || iPadAsMac ? 'ios'
    : /Android/.test(ua) ? 'android'
    : /Macintosh|Mac OS X/.test(ua) ? 'mac'
    : /Windows/.test(ua) ? 'windows'
    : /Linux|X11/.test(ua) ? 'linux'
    : 'other';
  const major = os === 'ios' && !iPadAsMac ? /\bOS (\d+)[_.]/.exec(ua) : os === 'android' ? /Android (\d+)/.exec(ua) : null;
  const engine: DeviceFacts['engine'] = os === 'ios' ? 'webkit'
    : /Firefox\//.test(ua) ? 'gecko'
    : /Chrome\/|Chromium\/|Edg\//.test(ua) ? 'blink'
    : /AppleWebKit/.test(ua) ? 'webkit'
    : 'blink';
  const w = view.width;
  return {
    os,
    osVersion: major ? Number(major[1]) : null,
    engine,
    form: w < 600 ? 'phone' : w < 1100 ? 'tablet' : 'desktop',
    dpr: Math.round((view.dpr || 1) * 10) / 10,
    cores: nav.hardwareConcurrency ? Math.min(16, Math.round(nav.hardwareConcurrency)) : null,
    memory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    homeApp,
  };
};

/** The live game, its /test/ copy, or anywhere else (0.4, a preview). */
export const siteOf = (pathname: string): 'live' | 'test' | 'other' => {
  if (/^\/test(\/|$)/.test(pathname)) return 'test';
  if (/^\/(index\.html)?$/.test(pathname)) return 'live';
  return 'other';
};

export type SpeedReport = {
  v: 1;
  build: string | null;
  channel: string;
  site: 'live' | 'test' | 'other';
  /** 1 for the first report of a page load (it carries start-up), then 2, 3... */
  part: number;
  /** How long the stretch lasted. */
  seconds: number;
  device: DeviceFacts;
} & Pick<SpeedSummary, 'inputs' | 'inp' | 'worst' | 'slowInputs' | 'slowTargets' | 'freezes' | 'worstFreeze' | 'startup'>;

export const speedReport = (o: {
  stretch: SpeedSummary;
  build: string | null;
  channel: string;
  site: SpeedReport['site'];
  part: number;
  seconds: number;
  device: DeviceFacts;
}): SpeedReport | null => {
  const s = o.stretch;
  const worth = s.inputs > 0 || (s.freezes ?? 0) > 0 || (o.part === 1 && Object.keys(s.startup).length > 0);
  if (!worth) return null;
  return {
    v: 1,
    build: o.build,
    channel: o.channel,
    site: o.site,
    part: o.part,
    seconds: Math.round(o.seconds),
    device: o.device,
    inputs: s.inputs,
    inp: s.inp,
    worst: s.worst,
    slowInputs: s.slowInputs,
    slowTargets: s.slowTargets,
    freezes: s.freezes,
    worstFreeze: s.worstFreeze,
    startup: s.startup,
  };
};

export const shouldSendSpeed = (o: { allowed: boolean; automated: boolean; canBeacon: boolean; sent: number; hasUrl: boolean }): boolean =>
  o.allowed && o.hasUrl && o.canBeacon && !o.automated && o.sent < SPEED_REPORTS_PER_PAGE;
