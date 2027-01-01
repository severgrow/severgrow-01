// THE MOUSE'S WORDS EVERYWHERE (owner's desktop pass D2; "Click" on a computer, 2026-12-20).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forMouse, forMouseHtml, mouseFirst, say, sayHtml } from '../src/logic/mouse-words';
import { howToReferenceHtml } from '../src/logic/howto-reference';
import { LESSON, ONLINE, TUTORIAL } from '../../src/strings';
import { TIPS } from '../src/logic/tips';
import { lobbyUiSource } from './helpers/lobby-source.js';

const src = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const pointer = (fine: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: fine && q === '(hover: hover) and (pointer: fine)', media: q }));

afterEach(() => { vi.unstubAllGlobals(); });

describe('a mouse says Click', () => {
  it('turns Tap in every case, and Swipe up to Drag up', () => {
    expect(forMouse('Tap a lit tile.')).toBe('Click a lit tile.');
    expect(forMouse('Confirm, or tap it again')).toBe('Confirm, or click it again');
    expect(forMouse(LESSON.tapTile)).toBe('CLICK LIT TILE');
    expect(forMouse(LESSON.tapDraw)).toBe('CLICK DRAW PILE');
    expect(forMouse('Swipe up, or tap the pile')).toBe('Drag up, or click the pile');
    expect(forMouse(TUTORIAL.locked[0])).toBe('Click the glowing one.');
    expect(forMouse(ONLINE.codeTapCopy)).toBe('Click to copy');
  });
  it('leaves other words alone', () => {
    expect(forMouse('Tapestry and taps')).toBe('Tapestry and taps');
    expect(forMouse('Draw: deck or throw pile')).toBe('Draw: deck or throw pile');
  });
  it('turns only the words of markup, never a class or a data name', () => {
    expect(forMouseHtml('<p class="lesson-tap-ring" data-tap="1">Tap a card</p>')).toBe('<p class="lesson-tap-ring" data-tap="1">Click a card</p>');
    const howto = forMouseHtml(howToReferenceHtml(undefined, true));
    expect(howto).toContain('Click a card to see where it can go. Click or hold a tile');
    expect(howto).not.toMatch(/>[^<]*\bTap\b/);
    expect(howto.replace(/>[^<]*</g, '><')).toBe(howToReferenceHtml(undefined, true).replace(/>[^<]*</g, '><'));
  });
  it('the tips say click on a computer', () => {
    expect(forMouse(TIPS.draw.text)).not.toMatch(/\btap\b/i);
  });
});

describe('the pointer decides', () => {
  it('a fine, hovering pointer is a mouse; a finger and no media query are not', () => {
    pointer(true);
    expect(mouseFirst()).toBe(true);
    expect(say('Tap a tile')).toBe('Click a tile');
    expect(sayHtml('<b>Tap</b> it')).toBe('<b>Click</b> it');
    pointer(false);
    expect(mouseFirst()).toBe(false);
    expect(say('Tap a tile')).toBe('Tap a tile');
    vi.unstubAllGlobals();
    vi.stubGlobal('matchMedia', undefined);
    expect(say('Tap a tile')).toBe('Tap a tile');
  });
});

describe('every line is turned where it is shown', () => {
  it('the hint line, the lesson box and the how-to', () => {
    const lessons = src('app/lessons.ts');
    expect(lessons).toContain(".textContent = say(hint.text);");
    expect(lessons).toContain('const said = say(text);');
    expect(lessons).toContain('if (copy && fresh) copy.textContent = said;');
    expect(lessons).toContain('howToHtml: sayHtml(howToReferenceHtml(');
    expect(src('app/screens.ts')).toContain("$('howto-body').innerHTML = sayHtml(howToReferenceHtml(");
  });
  it('the piles, the coach and the first tips', () => {
    const hand = src('app/hand.ts');
    expect(hand).toContain("$(`${id}-hint`).textContent = say(look.hint ?? '');");
    expect(hand).toContain("$('coach-why').textContent = say(");
    expect(hand).toContain('say(advice.tip.text)');
    expect(src('app/match-render.ts').match(/\$\('first-tip-text'\)\.textContent = say\(/g)).toHaveLength(2);
  });
  it('the tutorial window: its title, its lines and its key', () => {
    const glass = src('player/glass-surface.ts');
    expect(glass).toContain('const line = say(options.praise || options.status || instruction);');
    expect(glass).toContain('safe(say(options.why))');
    expect(glass).toContain('safe(say(options.mission))');
    expect(glass).toContain("const nextLabel = say(b.nextLabel || 'NEXT');");
    expect(glass).toContain('const line = say(words);');
  });
  it('the cockpit display, the invite code, the challenge, the sign-in lines', () => {
    expect(src('player/smart-cockpit.ts')).toContain('machine.hold(say(word),');
    expect(lobbyUiSource()).toContain('codeHint.textContent = say(ONLINE.codeTapCopy);');
    expect(src('online/world/challenge-sheet.ts')).toContain('sheet.secondary.textContent = say(CHALLENGE.declineConfirm);');
    expect(src('accounts/email-panel.ts')).toContain('status.textContent=say(text);');
    expect(src('online/identity.ts')).toContain('playerWords(error, say(CREATE_FAILED_MESSAGE))');
  });
});
