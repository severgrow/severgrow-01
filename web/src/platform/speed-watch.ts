// THE GAME'S OWN SPEED RECORDER (performance pass, 2026-12-05) — the browser side.
//
// Listens to what the browser measures anyway: every tap's time from the finger to the next drawn
// frame (Event Timing), frames held over 50 ms with the script that held them (Long Animation Frames,
// Chromium only) and the three start-up moments the page announces. logic/speed.ts keeps the summary.
// It costs nothing while nothing happens: no timer, no frame loop, no polling. Read by a problem
// report, the `?debug=timing` readout and `__severgrow.speed()`.
//
// ANONYMOUS SPEED REPORTS (owner, 2026-12-05): startSpeedReports() sends one small report when the
// game goes out of view (logic/speed-report.ts says what is in it), with the "Share anonymous usage
// stats" switch on.
import { createSpeedLog, labelFromParts, scriptLabel, type LabelPart, type SpeedSummary } from '../logic/speed.js';
import { deviceFacts, shouldSendSpeed, siteOf, speedReport } from '../logic/speed-report.js';
import { runningEntry } from '../logic/fresh-shell.js';

const log = createSpeedLog();
const observers: PerformanceObserver[] = [];
let mounted = false;

/** How the session has felt so far. */
export const speedSummary = (): SpeedSummary => {
  flush();
  return log.summary();
};

/** One line for the `?debug=timing` readout. */
export const speedLine = (): string => {
  const s = log.summary();
  const st = s.startup;
  const parts = [
    `taps ${s.inputs}`,
    s.inp === null ? '' : `typical worst ${s.inp} ms`,
    s.worst ? `worst ${s.worst.ms} ms (${s.worst.target}: wait ${s.worst.delay} + work ${s.worst.work} + draw ${s.worst.paint})` : '',
    s.slowInputs ? `slow ${s.slowInputs}` : '',
    s.freezes === null ? '' : `freezes ${s.freezes}${s.worstFreeze ? ` (worst ${s.worstFreeze.ms} ms${s.worstFreeze.script ? ` ${s.worstFreeze.script}` : ''})` : ''}`,
    st.visible === undefined ? '' : `shown at ${st.visible} ms`,
  ];
  return parts.filter(Boolean).join(' · ');
};

/** Deliver whatever the observers are still holding (a report is about to read the summary). */
const flush = (): void => {
  for (const o of observers) {
    try {
      const pending = o.takeRecords();
      if (pending.length) handlers.get(o)?.(pending);
    } catch { /* an observer that cannot be read is simply skipped */ }
  }
};

const handlers = new Map<PerformanceObserver, (entries: PerformanceEntryList) => void>();

const partsOf = (node: Node | null | undefined): LabelPart[] => {
  const out: LabelPart[] = [];
  let el: Element | null = node instanceof Element ? node : node?.parentElement ?? null;
  for (let i = 0; el && i < 5; i++, el = el.parentElement) {
    out.push({ id: el.id, tag: el.tagName, cls: el.getAttribute('class') ?? '', card: el.hasAttribute('data-card') });
  }
  return out;
};

type EventEntry = PerformanceEntry & { interactionId?: number; processingStart: number; processingEnd: number; target?: Node | null };
type ScriptEntry = { duration: number; sourceURL?: string; sourceFunctionName?: string; invokerType?: string; invoker?: string };
type FrameEntry = PerformanceEntry & { blockingDuration?: number; scripts?: ScriptEntry[] };

const onEvents = (entries: PerformanceEntryList): void => {
  for (const raw of entries) {
    const e = raw as EventEntry;
    if (!e.interactionId) continue;
    log.interaction({
      id: e.interactionId, name: e.name, start: e.startTime, duration: e.duration,
      processingStart: e.processingStart, processingEnd: e.processingEnd, target: labelFromParts(partsOf(e.target)),
    });
  }
};

const onFrames = (entries: PerformanceEntryList): void => {
  for (const raw of entries) {
    const f = raw as FrameEntry;
    let main: ScriptEntry | null = null;
    for (const s of f.scripts ?? []) if (!main || s.duration > main.duration) main = s;
    log.frame({
      start: f.startTime, duration: f.duration, blocking: f.blockingDuration ?? 0,
      script: main ? scriptLabel(main.sourceURL, main.sourceFunctionName, main.invokerType ?? main.invoker) : null,
    });
  }
};

const observe = (type: string, extra: Record<string, unknown>, fn: (entries: PerformanceEntryList) => void): boolean => {
  if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes(type)) return false;
  try {
    const o = new PerformanceObserver((list) => fn(list.getEntries()));
    o.observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
    observers.push(o);
    handlers.set(o, fn);
    return true;
  } catch {
    return false;
  }
};

/** Start listening. Safe to call more than once; harmless where the browser measures nothing. */
export const mountSpeedWatch = (): void => {
  if (mounted || typeof window === 'undefined') return;
  mounted = true;
  // 16 ms is the finest the browser allows: every tap that took longer than one frame.
  observe('event', { durationThreshold: 16 }, onEvents);
  if (observe('long-animation-frame', {}, onFrames)) log.framesSupported();
  const at = (name: 'ready' | 'painted' | 'visible') => () => log.startup(name, performance.now());
  window.addEventListener('severor-ready', at('ready'), { once: true });
  window.addEventListener('futasaku:planet-painted', at('painted'), { once: true });
  window.addEventListener('futasaku:startup-visible', at('visible'), { once: true });
};

/**
 * Send one anonymous report each time the game goes out of view (at most a few per page). `allowed`
 * reads the "Share anonymous usage stats" switch at that moment.
 */
export const startSpeedReports = (o: { url: string | null; channel: string; allowed: () => boolean }): void => {
  if (typeof document === 'undefined') return;
  let sent = 0;
  let since = performance.now();
  const send = () => {
    const ok = shouldSendSpeed({
      allowed: o.allowed(),
      automated: navigator.webdriver === true,
      canBeacon: typeof navigator.sendBeacon === 'function',
      sent,
      hasUrl: !!o.url,
    });
    if (!ok) return;
    flush();
    const now = performance.now();
    const report = speedReport({
      stretch: log.takeStretch(),
      build: runningEntry(),
      channel: o.channel,
      site: siteOf(location.pathname),
      part: sent + 1,
      seconds: (now - since) / 1000,
      device: deviceFacts(navigator as Navigator & { deviceMemory?: number }, { width: innerWidth, dpr: devicePixelRatio || 1 },
        matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true),
    });
    since = now;
    if (!report) return;
    try {
      // A plain-text body: no preflight, and the browser delivers it even as the page closes.
      if (navigator.sendBeacon(`${o.url}/v1/speed`, JSON.stringify(report))) sent++;
    } catch { /* a report is a nicety; it never disturbs the game */ }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') send();
  });
  window.addEventListener('pagehide', send);
};

/** Tests only. */
export const resetSpeedWatch = (): void => log.reset();
