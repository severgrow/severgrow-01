// THE GAME'S OWN SPEED RECORDER (performance pass, 2026-12-05) — the pure part.
//
// The browser already times every tap (Event Timing: from the finger to the next drawn frame) and
// every frame held for a long time (Long Animation Frames, Chromium only). platform/speed-watch.ts
// feeds those entries in here; this keeps a small, bounded summary of them:
//   * taps: how many, the typical worst one (the p98, exactly as the web's INP picks it: the worst,
//     skipping one outlier per 50 taps), the worst one split into waiting / the game's own work /
//     drawing, how many took over 200 ms and what they were on;
//   * freezes: frames held over 200 ms, and the longest with the script that held it;
//   * start-up: when the app was ready, the Planet painted and the menu shown.
// Memory stays bounded however long a session runs: nothing here grows with the number of taps.
// A "stretch" is the part since the last anonymous speed report, so each report is a fresh sample.

export type InteractionSample = {
  /** The browser's interactionId: one tap reports pointerdown, pointerup and click under one id. */
  id: number;
  name: string;
  start: number;
  duration: number;
  processingStart: number;
  processingEnd: number;
  /** labelFromParts() of what was tapped. */
  target: string;
};
export type FrameSample = { start: number; duration: number; blocking: number; script: string | null };
export type StartupName = 'ready' | 'painted' | 'visible';
export type WorstTap = { ms: number; name: string; target: string; delay: number; work: number; paint: number };
export type WorstFreeze = { ms: number; blocking: number; script: string | null };
export type SpeedSummary = {
  inputs: number;
  /** The typical worst tap (p98), ms. Null before any tap. */
  inp: number | null;
  worst: WorstTap | null;
  slowInputs: number;
  slowTargets: string[];
  /** Null where the browser cannot time frames (Safari, Firefox). */
  freezes: number | null;
  worstFreeze: WorstFreeze | null;
  startup: Partial<Record<StartupName, number>>;
};

/** A tap slower than this is "slow" (the web's own "needs improvement" line for INP). */
export const SLOW_TAP_MS = 200;
/** A frame held longer than this is a freeze. */
export const FREEZE_MS = 200;
const TOP = 10;
const RECENT = 24;
const TARGETS = 8;

type Kept = { id: number; ms: number; sample: InteractionSample };

const tally = () => ({
  inputs: 0,
  slow: 0,
  top: [] as Kept[],
  targets: new Map<string, number>(),
  freezes: 0,
  worstFrame: null as FrameSample | null,
  startup: {} as Partial<Record<StartupName, number>>,
});
type Tally = ReturnType<typeof tally>;

const round = (n: number): number => Math.round(n);

const keep = (t: Tally, id: number, sample: InteractionSample): void => {
  const at = t.top.findIndex((k) => k.id === id);
  if (at >= 0) {
    if (sample.duration <= t.top[at]!.ms) return;
    t.top[at] = { id, ms: sample.duration, sample };
  } else {
    if (t.top.length >= TOP && sample.duration <= t.top[t.top.length - 1]!.ms) return;
    t.top.push({ id, ms: sample.duration, sample });
  }
  t.top.sort((a, b) => b.ms - a.ms);
  if (t.top.length > TOP) t.top.length = TOP;
};

const slowTap = (t: Tally, target: string): void => {
  t.slow++;
  const n = t.targets.get(target);
  if (n !== undefined) t.targets.set(target, n + 1);
  else if (t.targets.size < TARGETS) t.targets.set(target, 1);
};

const summarise = (t: Tally, framesKnown: boolean): SpeedSummary => {
  const worst = t.top[0];
  const s = worst?.sample;
  return {
    inputs: t.inputs,
    inp: t.top.length ? t.top[Math.min(Math.floor(t.inputs / 50), t.top.length - 1)]!.ms : null,
    worst: s
      ? {
          ms: round(s.duration),
          name: s.name,
          target: s.target,
          delay: Math.max(0, round(s.processingStart - s.start)),
          work: Math.max(0, round(s.processingEnd - s.processingStart)),
          paint: Math.max(0, round(s.start + s.duration - s.processingEnd)),
        }
      : null,
    slowInputs: t.slow,
    slowTargets: [...t.targets.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k),
    freezes: framesKnown ? t.freezes : null,
    worstFreeze: t.worstFrame
      ? { ms: round(t.worstFrame.duration), blocking: round(t.worstFrame.blocking), script: t.worstFrame.script }
      : null,
    startup: { ...t.startup },
  };
};

export type SpeedLog = ReturnType<typeof createSpeedLog>;

export const createSpeedLog = () => {
  let all = tally();
  let stretch = tally();
  let stretchNo = 0;
  let framesKnown = false;
  /** The latest taps by id: their longest event so far and the stretch they began in. */
  const recent = new Map<number, { ms: number; stretch: number }>();

  return {
    interaction(e: InteractionSample): void {
      if (!Number.isFinite(e.duration) || e.id <= 0) return;
      const seen = recent.get(e.id);
      if (!seen) {
        recent.set(e.id, { ms: e.duration, stretch: stretchNo });
        if (recent.size > RECENT) recent.delete(recent.keys().next().value!);
        for (const t of [all, stretch]) {
          t.inputs++;
          keep(t, e.id, e);
          if (e.duration > SLOW_TAP_MS) slowTap(t, e.target);
        }
        return;
      }
      if (e.duration <= seen.ms) return;
      const wasSlow = seen.ms > SLOW_TAP_MS;
      seen.ms = e.duration;
      const owners = seen.stretch === stretchNo ? [all, stretch] : [all];
      for (const t of owners) {
        keep(t, e.id, e);
        if (!wasSlow && e.duration > SLOW_TAP_MS) slowTap(t, e.target);
      }
    },
    /** The browser can time frames (call once the observer is accepted). */
    framesSupported(): void {
      framesKnown = true;
    },
    frame(f: FrameSample): void {
      framesKnown = true;
      for (const t of [all, stretch]) {
        if (f.duration > FREEZE_MS) t.freezes++;
        if (!t.worstFrame || f.duration > t.worstFrame.duration) t.worstFrame = f;
      }
    },
    startup(name: StartupName, ms: number): void {
      if (!Number.isFinite(ms) || all.startup[name] !== undefined) return;
      all.startup[name] = round(ms);
      stretch.startup[name] = round(ms);
    },
    summary: (): SpeedSummary => summarise(all, framesKnown),
    /** The stretch since the last call, then a fresh one begins. */
    takeStretch(): SpeedSummary {
      const out = summarise(stretch, framesKnown);
      stretch = tally();
      stretchNo++;
      return out;
    },
    /** How many things this holds in memory (tests: it must stay bounded). */
    size: (): number => recent.size + all.top.length + all.targets.size + stretch.top.length + stretch.targets.size,
    /** Tests only. */
    reset(): void {
      all = tally();
      stretch = tally();
      recent.clear();
    },
  };
};

export type LabelPart = { id: string; tag: string; cls: string; card: boolean };

const MAX_LABEL = 40;
/** Strip anything that could be an id (a run of hex holding a digit) and anything but plain letters. */
const clean = (raw: string): string =>
  raw
    .replace(/[0-9a-f]*\d[0-9a-f]*/gi, (run) => (run.length >= 4 ? 'N' : run))
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9_-]/g, '');

/**
 * What was tapped, from the tapped element outwards: the first id, else "card" for a hand card, else
 * the tapped element and its first class. Never text, never a name, never a long number.
 */
export const labelFromParts = (parts: readonly LabelPart[]): string => {
  for (const p of parts) {
    if (p.id) return `#${clean(p.id)}`.slice(0, MAX_LABEL);
    if (p.card) return 'card';
  }
  const first = parts[0];
  if (!first) return '?';
  const cls = clean(first.cls.trim().split(/\s+/)[0] ?? '');
  return `${clean(first.tag.toLowerCase())}${cls ? `.${cls}` : ''}`.slice(0, MAX_LABEL) || '?';
};

/** The script that held a frame: its file and function, never the page address. */
export const scriptLabel = (url: string | null | undefined, fn: string | null | undefined, invoker: string | null | undefined): string | null => {
  const file = (url ?? '').split(/[?#]/)[0]!.split('/').pop()!.replace(/[^A-Za-z0-9_.-]/g, '');
  const name = (fn ?? '').replace(/[^A-Za-z0-9_$.]/g, '');
  const out = file ? (name ? `${file} ${name}` : file) : name || (invoker ?? '').replace(/[^A-Za-z0-9_.-]/g, '');
  return out ? out.slice(0, 60) : null;
};
