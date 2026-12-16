// The live-duel layer builds its own sound engine (online/live/mount.ts). A fresh engine is "wanted"
// until told otherwise, so its first-touch unlock must read the player's Sound switch FIRST.
// Found in the desktop pass (D7, 2026-12-16): with Sound off, the first touch opened and woke an
// AudioContext anyway, and a running silent engine costs about 1.7 CPU-seconds a minute for the
// rest of the visit (Chromium keeps feeding the silent output). Sound off must build no engine.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const src = readFileSync(fileURLToPath(new URL('../src/online/live/mount.ts', import.meta.url)), 'utf8');

describe('the live sound engine follows the Sound switch from the first touch', () => {
  // Every touch, not only the first (owner, 2026-12-16: "yes sleep it"): an engine asleep after a
  // quiet spell wakes on a tap, inside the gesture an iPhone asks for, and a player who switches
  // Sound on later gets the live sounds from their next touch.
  it('the touch listener reads the settings before it unlocks, on every touch', () => {
    const listener = src.match(/document\.addEventListener\('pointerdown', ([\s\S]*?), \{ capture: true \}\);/);
    expect(listener, 'one touch listener').not.toBeNull();
    const body = listener?.[1] ?? '';
    const sync = body.indexOf('syncSound()');
    const unlock = body.indexOf('sound.unlock()');
    expect(sync, 'syncSound() in the listener').toBeGreaterThanOrEqual(0);
    expect(unlock, 'sound.unlock() in the listener').toBeGreaterThan(sync);
    expect(src).not.toMatch(/'pointerdown', [\s\S]{0,120}once: true/);
  });

  it('no other path unlocks the live engine before the settings are read', () => {
    const unlocks = src.match(/sound\.unlock\(\)/g) ?? [];
    expect(unlocks).toHaveLength(1);
  });
});
