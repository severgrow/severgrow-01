// THE PLANET'S STATUS IS ON THE DOT DISPLAY (owner, 2026-12-13, detail 6 of the "Eight details").
//
// Loading and "could not load" were plain sentences on an empty panel. Now the match's own dot
// display carries them: SCANNING while the map loads, NO MAP in red if it fails, with a real key to
// try again. Every other notice (an empty map, the pentagon line) stays a sentence.
//
// The sentence is still the notice's ONLY text: a screen reader hears "Could not read the map. Try
// again." exactly as before, and the checks that read the notice still find it. The display is a
// picture of it (aria-hidden) and the key is named by its label and drawn by CSS.
//
// Cost: one small canvas drawn once per change of state. The blink is a CSS animation with a count
// (online.css), so it stops by itself and never runs while the notice is not on screen.
import { ONLINE } from '../../../../src/strings.js';
import { drawLedCells } from '../../player/led-cells.js';
import type { LedTone } from '../../player/led-cells.js';

export type WorldStatusKind = 'scanning' | 'nomap';

export const WORLD_STATUS: Readonly<Record<WorldStatusKind, { word: string; tone: LedTone; retry: boolean }>> = Object.freeze({
  scanning: { word: ONLINE.worldLedLoading, tone: 'amber', retry: false },
  nomap: { word: ONLINE.worldLedError, tone: 'red', retry: true },
});

/** Which of the two states a notice is, from its sentence; null for every other notice. */
export const worldStatusKind = (text: string): WorldStatusKind | null =>
  text === ONLINE.worldLoading ? 'scanning' : text === ONLINE.worldError ? 'nomap' : null;

/**
 * Write `text` into the Planet's notice. Loading and failure are drawn on the dot display; `retry` runs
 * from the key. `mapShown`: a map (a remembered one, say) is drawn in the frame behind the notice.
 *
 * ALONE IN AN EMPTY FRAME, THE DISPLAY STANDS IN ITS MIDDLE (owner, 2026-12-15: NO MAP and its key were
 * "crammed at the top-left"). `data-frame="empty"` is what centres it (world-planet.ts, online.css).
 * Over a map it keeps its corner: in the middle its key would sit on the player's own land, which the
 * window opens centred on, and catch the taps meant for it.
 */
export function paintWorldNotice(notice: HTMLElement, text: string, retry: () => void, mapShown = true): void {
  const kind = worldStatusKind(text);
  if (kind && !mapShown) notice.dataset.frame = 'empty';
  else delete notice.dataset.frame;
  if (!kind) {
    delete notice.dataset.led;
    if (notice.textContent !== text || notice.childElementCount) notice.textContent = text;
    return;
  }
  // The same state again (a poll that fails a fourth time): leave the display and its blink alone.
  if (notice.dataset.led === kind && notice.querySelector('.world-notice-led')) return;
  const status = WORLD_STATUS[kind];
  const words = document.createElement('span');
  words.className = 'world-notice-words';
  words.textContent = text;
  const led = document.createElement('span');
  led.className = 'world-notice-led';
  led.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  led.append(canvas);
  const parts: HTMLElement[] = [words, led];
  if (status.retry) {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'world-notice-retry';
    key.setAttribute('aria-label', ONLINE.worldRetry);
    key.dataset.label = ONLINE.worldRetry;
    key.onclick = retry;
    parts.push(key);
  }
  notice.dataset.led = kind;
  notice.replaceChildren(...parts);
  drawLedCells(canvas, status.word, false, status.tone, 0.8);
}
