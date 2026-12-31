// BLOOM BY HAND AND BLOOM'S OWN COLOUR (owner, 2026-10-23). A card that can bloom is first only
// picked; the same card again is a one-tile Grow; another card that blooms with it is held with it,
// and the moment the picked cards are a Bloom it is painted. On the board a Bloom is aqua, never the
// cream of a one-tile Grow (nor the green of Strengthen); a Blast reads as its target first.
// Verified end to end in a real browser game; these lock the source that produces it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mainSource } from './helpers/main-source.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const main = mainSource();
const cockpit = read('../src/player/smart-cockpit.ts') + read('../src/player/smart-cockpit.css') + read('../src/player/smart-cockpit-2.css');
const info = read('../src/player/information.css');

describe('bloom by hand', () => {
  it('the first tap only picks; the same card again is a plain Grow', () => {
    // (`bloomPick` and `session` are main.ts's live state; code moved to web/src/app/ reads and writes
    // them as `app.bloomPick` / `app.session`)
    expect(main).toMatch(/if \((?:app\.)?bloomPick\.length === 1 && (?:app\.)?bloomPick\[0\] === id\) \{[\s\S]{0,200}bloomPick = \[\];\s*\}/);
  });
  it('picked cards that ARE a Bloom start painting it; copies of a face are interchangeable', () => {
    expect(main).toMatch(/const exact = fits\.length && next\.length >= 3 \? fits\.find\(\(k\) => kindCards\(k\.kind\)\.length === next\.length\) : undefined;/);
    expect(main).toMatch(/beginBloomKind\(exact\.kind, sameFaceIn\(exact\.kind, next\[0\]!\)\)/);
    expect(main).toMatch(/const faceOf = \(id: number\): string =>/);
  });
  it('while painting: a card that makes it longer extends it, a card of it puts it down', () => {
    expect(main).toMatch(/const longer = bloomKindsWith\(\[\.\.\.group, id\]\)\.find\(\(k\) => kindCards\(k\.kind\)\.length === group\.length \+ 1\);/);
    expect(main).toMatch(/if \(group\.includes\(id\)\) \{\s*clearPaint\(\);/);
  });
  it('the display counts what is left to pick', () => {
    expect(main).toMatch(/smartCockpit\?\.hint\(`PICK \$\{left\} MORE`\)/);
  });
  it('nothing stays held after a move, a new game, the Bloom button, a cancel, or outside my Grow step', () => {
    // The signature gained `opts` on 2026-10-24 so the app's own end-of-Grow EndAct is not treated as
    // an undo stop; what this pins is unchanged — the held pick is dropped the moment a move is made.
    expect(main).toMatch(/function humanPlay\(a: Action(?:, opts: \{[^}]*\} = \{\})?\)(?:: boolean)? \{\s*(?:app\.)?bloomPick = \[\];/);
    expect(main).toMatch(/session = new Session\(state, HUMAN, log, base\);\s*(?:app\.)?bloomPick = \[\];/);
    expect(main).toMatch(/bloomMenu = false;\s*(?:app\.)?bloomPick = \[\];/);
    expect(main).toMatch(/function cancelSel\(\) \{\s*(?:app\.)?bloomPick = \[\];/);
    // Beta 0.8 (owner, 2026-11-06, play through): 'outside my Grow step' now also means 'while an animation I
    // must watch plays' (blocking()), not any animation: my own move playing keeps the pick.
    // (`bloomPick` is main.ts's live state; code moved to web/src/app/ reads and writes it as
    // `app.bloomPick`)
    expect(main).toMatch(/if \((?:app\.)?bloomPick\.length && !\(IS_FUTA04 && myTurn\(\) && !blocking\(\) && v\.phase === 'ACT' && bloomKindsWith\((?:app\.)?bloomPick\)\.length\)\) (?:app\.)?bloomPick = \[\];/);
  });
  it('after a grow, tapping a picked card twice still goes to Throw', () => {
    expect(main).toMatch(/const sameAgain = (?:app\.)?session\.sel\.card === id \|\| \((?:app\.)?bloomPick\.length === 1 && (?:app\.)?bloomPick\[0\] === id\);/);
  });
});

describe('Bloom has its own colour', () => {
  it('aqua on the board: targets, their breath, the shape painted, the preview', () => {
    expect(cockpit).toMatch(/\.target\.kind-bloom \{ fill:#9adbd2;/);
    expect(cockpit).toMatch(/\.target-invite\.kind-bloom \{ fill:#9adbd2; \}/);
    expect(cockpit).toMatch(/\.receptive-well\.kind-bloom \{ fill:rgba\(120,204,194,\.12\); \}/);
    expect(cockpit).toMatch(/:is\(\.selected,\.ghost-tile\)\.kind-bloom \{\s*fill:#9adbd2;/);
    expect(cockpit).toMatch(/\.l-draw \.ghost-tile \{\s*fill:#9adbd2;/);
    // never the green of Strengthen, never the cream of a one-tile Grow
    expect(cockpit).not.toMatch(/:is\(\.kind-strengthen,\.kind-bloom\)/);
  });
  it('the cards picked for it glow the same aqua in the hand', () => {
    // The id is load-bearing: the lifted-card cream (cards.ts, injected later) and the generic Grow
    // edge light are more specific, and both overrode a class-only rule — so a selected Bloom was
    // painted cream/green and looked like any other playable card. 2026-10-24.
    // Owner, 2026-11-14 ("never do the contour frame when selected"): the aqua is the GLOW only; the
    // 2026-10-24 aqua border is gone, so the pick never draws a line round the printed card.
    const pick = /html\.futa04-information #hand \.card\.futa04-bloom-pick \{([^}]*)\}/.exec(info)?.[1] ?? '';
    expect(pick).toMatch(/border-color:\s*transparent;/);
    expect(pick).toMatch(/box-shadow:\s*0 0 3px rgba\(143, 211, 201, 0\.48\), 0 0 12px 2px rgba\(143, 211, 201, 0\.28\)/);
    expect(pick).not.toMatch(/inset|0 0 0 1px/);
    // The card's class list is now built once per render (main.ts renderHand); the rule is the same.
    expect(main).toMatch(/IS_FUTA04 && inBloom && 'futa04-bloom-pick',/);
  });
  it('no generic Grow edge light repaints a picked card green', () => {
    for (const source of [info, cockpit]) {
      const rules = [...source.matchAll(/html\.futa04-information[^{]*\[data-step='grow'\][^{]*\.card\.playable[^{]*\{[^}]*\}/g)].map((m) => m[0]);
      const shadows = rules.filter((rule) => rule.includes('box-shadow'));
      expect(shadows.length).toBeGreaterThan(0);
      for (const rule of shadows) expect(rule).toContain(':not(.futa04-bloom-pick)');
    }
  });
  it('every card of the Bloom is lifted, all by the same height (owner, 2026-10-24)', () => {
    // (`bloomPick` is main.ts's live state, read as `app.bloomPick` from code moved to web/src/app/)
    expect(main).toMatch(/const lifted = sel\.card === c\.id \|\| picked\.has\(c\.id\) \|\| (?:app\.)?bloomPick\.includes\(c\.id\) \|\| inBloom;/);
    expect(main).toMatch(/const liftWeight = inBloom \? BLOOM_LIFT_WEIGHT : weight;/);
    expect(main).toMatch(/b\.style\.setProperty\('--lift', `\$\{liftOf\(liftWeight\)\.toFixed\(1\)\}px`\);/);
    expect(main).toMatch(/const lift = THUMB\.lift \* \(liftOf\(liftWeight\) \/ 22\);/);
  });
});

describe('a Blast reads as its target first', () => {
  it('the neighbours it destroys are clearly fainter than the tile it lands on', () => {
    // OWNER, 2026-12-31 (the outlines "look too cheap 2d"): no line round either any more. The target is the one lit tile;
    // the ground round it has lost the lamp's light and breaks open (ui/doom-cue.ts), a step fainter still.
    expect(Number(/\.selected\.blast-selected \{[^}]*fill-opacity:([\d.]+);/.exec(cockpit)![1])).toBeGreaterThanOrEqual(0.8);
    expect(Number(/\.blast-affected \{ opacity:([\d.]+); \}/.exec(cockpit)![1])).toBeLessThan(0.9);
    const shade = /\.doom-shade \{ fill:#([0-9a-f]{6})/.exec(cockpit)![1]!;
    expect(Math.max(...[0, 2, 4].map((i) => parseInt(shade.slice(i, i + 2), 16)))).toBeLessThan(16); // dark, not a tint
  });
});
