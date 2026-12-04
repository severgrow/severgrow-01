// Quiet-polish brief (owner, 2026-10-31): the existing YOUR TURN word gets one cockpit pulse,
// replacing the former screen-wide edge effect — once per hand-off, never in lessons or the
// tutorial, and with reduced motion the display word alone. The display also names a held move
// (GROW 1 / BLOOM 3 / BOMB) instead of CANCEL.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mainSource } from './helpers/main-source.js';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const main = mainSource();
const css = read('../src/style.css');
const cockpit = read('../src/player/smart-cockpit.ts');

describe('the turn hand-off cue', () => {
  const fn = main.slice(main.indexOf('function cueTurnHandOff'), main.indexOf('function render() {'));
  it('fires only on the change from their turn to mine, after their turn has been shown', () => {
    expect(fn).toMatch(/if \(busy\(\)\) return;/);
    expect(fn).toMatch(/if \(was !== false \|\| !turnWasMine/);
    expect(main).toMatch(/function beginSession\([^)]*\) \{\n  turnWasMine = null;/);
    expect(main).toMatch(/syncFreePlayBulbNudge\(\);\n  cueTurnHandOff\(v\);/);
  });
  it('stays out of lessons and the tutorial, and reduced motion keeps only the display word', () => {
    expect(fn).toMatch(/lessonActive\(\) \|\| coach\.tutorial\) return;/);
    expect(fn).toContain("message: 'YOUR TURN'");
    expect(fn).toContain('pulse: true');
    expect(fn).not.toContain("createElement");
  });
  it('uses the cockpit pulse without a second screen overlay',()=>{expect(fn).not.toContain("id = 'turn-cue'");expect(css).not.toContain('#turn-cue');});
});

describe('the display names the held move', () => {
  it('asks main for the word in the Grow step, and keeps CANCEL only as the fallback', () => {
    expect(cockpit).toMatch(/first\?\.icon === 'cancel' \? heldMoveHint\(phase, options\.heldMove\)/);
    // …and never in another step: the held move answers "what will the next board tap do", which is
    // only true in Grow (the Throw step's picked card is about to be thrown).
    expect(cockpit).toMatch(/export const heldMoveHint = \(step: string, held\?: \(\) => string \| null\): string =>\n  step === 'grow' \? held\?\.\(\) \?\? 'CANCEL' : '';/);
    // 2026-11-23: main asks through the GAME's phase too (heldMoveSign), so a card tapped while the
    // step flag still says grow (the half second after a Grow) cannot put GROW 1 on the throw.
    expect(main).toMatch(/heldMove: \(\) => session \? heldMoveSign\(session\.view\.phase, session\.sel,/);
  });
});
