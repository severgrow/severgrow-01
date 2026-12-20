// `?debug=timing`: a small on-screen readout of the same trace the harness reads from `window`.
// It is the only UI the trace has; it never touches the game and never renders without the flag.
// Moved out of main.ts unchanged and mounted where it used to run.
import { timingEnabled, timingLog } from '../logic/timing.js';
import { speedLine } from '../platform/speed-watch.js';

export function mountTimingReadout(): void {
  if (timingEnabled()) {
    const box = document.createElement('pre');
    box.id = 'timing-readout';
    box.style.cssText = [
      'position:fixed', 'left:6px', 'bottom:6px', 'z-index:80', 'margin:0', 'padding:6px 8px',
      'max-width:min(94vw,560px)', 'max-height:38vh', 'overflow:hidden', 'pointer-events:none',
      'font:11px/1.35 ui-monospace,monospace', 'color:#d9f2c8', 'background:rgba(4,8,6,.82)',
      'border-radius:8px', 'white-space:pre-wrap',
    ].join(';');
    document.body.appendChild(box);
    const renderReadout = () => {
      const all = timingLog();
      const lines = all.slice(-16).map((m) => `${m.t.toFixed(0).padStart(7)}ms  ${m.ev}${m.d ? '  ' + JSON.stringify(m.d) : ''}`);
      box.textContent = `${speedLine()}\ntiming (${all.length} marks)\n${lines.join('\n')}`;
      window.setTimeout(renderReadout, 250);
    };
    renderReadout();
  }
}
