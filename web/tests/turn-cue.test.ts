// Quiet-polish brief (owner, 2026-10-31): the existing YOUR TURN word gets one cockpit pulse,
// replacing the former screen-wide edge effect — once per hand-off, never in lessons or the
// tutorial, and with reduced motion the display word alone. The display also names a held move
// (GROW 1 / BLOOM 3 / BOMB) instead of CANCEL.
import { COURSE } from '../src/lessons/course.js';
import { LESSONS, isTeaching } from '../src/lessons/lessons.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { functionSource, mainSource } from './helpers/main-source.js';
import { styleSource } from './helpers/style-source.js';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const main = mainSource();
const css = styleSource();
const cockpit = read('../src/player/smart-cockpit.ts');

describe('the turn hand-off cue', () => {
  const fn = main.slice(main.indexOf('function cueTurnHandOff'), main.indexOf('function render() {'));
  it('fires only on the change from their turn to mine, after their turn has been shown', () => {
    expect(fn).toMatch(/if \(busy\(\)\) return;/);
    // (`turnWasMine` and `coach` are main.ts's live state; code moved to web/src/app/ reads them as
    // `app.turnWasMine` / `app.coach`)
    expect(fn).toMatch(/was === false && (?:app\.)?turnWasMine/);
    expect(cockpit).toContain("const begins = lastPhase === 'opp' && phase === 'draw' && !options.teaching?.();");
    // beginSession's first statement, read from its own source (one line after the opening brace, at
    // whatever indent the file it lives in gives its body)
    expect(functionSource('beginSession')).toMatch(/^function beginSession\([^)]*\) \{\n *(?:app\.)?turnWasMine = null;/);
    // render() calls it right after syncFreePlayBulbNudge(), at the top level of its own body. Read
    // from render's own source, one indent step in from its closing brace (two spaces in main.ts,
    // four inside an app/ mount), so the promise does not depend on which file render lives in.
    const render = functionSource('render');
    const body = `${/\n( *)\}$/.exec(render)?.[1] ?? ''}  `;
    expect(render).toContain(`syncFreePlayBulbNudge();\n${body}cueTurnHandOff(v);`);
  });
  it('stays out of lessons and the tutorial, and reduced motion keeps only the display word', () => {
    expect(read('../src/app/enhancements.ts')).toContain('teaching: () => isTeaching(lessonActive()) || !!app.coach.tutorial,');
    // Every one of the ten lessons teaches; from game 3 of the short course on it is the player's own match.
    expect(LESSONS.every(isTeaching)).toBe(true);
    expect(COURSE.map(isTeaching)).toEqual([true, true, ...Array(8).fill(false)]);
    expect(cockpit).toContain('if (begins) machine.turn();'); // (what it says and when it goes: display-machine.test.ts)
    expect(fn).not.toContain("createElement");
  });
  it('uses the display without a second screen overlay',()=>{expect(fn).not.toContain("id = 'turn-cue'");expect(css).not.toContain('#turn-cue');});
});

describe('the display names the held move', () => {
  it('asks main for the word in the Grow step, and keeps CANCEL only as the fallback', () => {
    expect(cockpit).toMatch(/first\?\.icon === 'cancel' \? heldMoveHint\(phase, options\.heldMove\)/);
    // …and never in another step: the held move answers "what will the next board tap do", which is
    // only true in Grow (the Throw step's picked card is about to be thrown).
    expect(cockpit).toMatch(/export const heldMoveHint = \(step: string, held\?: \(\) => string \| null\): string =>\n  step === 'grow' \? held\?\.\(\) \?\? 'CANCEL' : '';/);
    // 2026-11-23: main asks through the GAME's phase too (heldMoveSign), so a card tapped while the
    // step flag still says grow (the half second after a Grow) cannot put GROW 1 on the throw.
    // (`session` is main.ts's live state; code moved to web/src/app/ reads it as `app.session`)
    expect(main).toMatch(/heldMove: \(\) => (?:app\.)?session \? heldMoveSign\((?:app\.)?session\.view\.phase, (?:app\.)?session\.sel,/);
  });
});
