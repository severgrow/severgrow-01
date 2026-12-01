// `?sound=debug` (sound rework, Phase 2): a small live list of the sounds as they fire, for the owner
// and for whoever is mixing. Test copy only (ui/sound.ts `soundTestMode`); never loaded otherwise.
// It listens to the engine's own cue hook: no timer, no frame loop, nothing while nothing plays.
import type { Sound } from './sound.js';
import { PALETTE } from './recorded.js';
import type { PaletteName } from './recorded.js';

const ROWS = 8;

export const debugLine = (e: { cue: string; name?: string; theirs?: boolean; gain: number }): string => {
  const voice = e.name && e.name in PALETTE ? PALETTE[e.name as PaletteName] : null;
  return `${e.name ?? e.cue}${e.theirs ? ' (theirs)' : ''} · ${voice ? `${voice.layer} · ${voice.file}` : e.cue}`;
};

export const mountSoundDebug = (sound: Sound): void => {
  if (typeof document === 'undefined' || document.getElementById('sound-debug')) return;
  const box = document.createElement('ol');
  box.id = 'sound-debug';
  box.setAttribute('aria-hidden', 'true');
  Object.assign(box.style, {
    position: 'fixed', left: '8px', bottom: '8px', zIndex: '9999', margin: '0', padding: '6px 8px', listStyle: 'none',
    font: '11px/1.35 ui-monospace, monospace', color: '#e8ddc5', background: 'rgba(12,13,14,.82)', borderRadius: '6px',
    pointerEvents: 'none', maxWidth: '86vw', whiteSpace: 'nowrap', overflow: 'hidden',
  });
  document.body.append(box);
  sound.onCue = (entry) => {
    const li = document.createElement('li');
    li.textContent = debugLine(entry);
    box.append(li);
    while (box.children.length > ROWS) box.firstElementChild?.remove();
  };
};
