// FACE DOWN, what it looks like (docs/FACE-DOWN.md), fetched only when a match of this kind begins.
//
// A FIGHT: the attacker's stone comes in from its own side of the board and waits beside the tile; the tile's stone
// turns over; both numbers are there to read; then the attacker strikes. It takes the tile (the ordinary overgrow
// follows), or it is knocked away and its card goes to the Throw pile. AT THE END every stone turns up in one short
// wave. It is the stone that turns, never the tile, so every skin works. Everything finishes by itself; with Reduce
// motion the numbers are simply shown, for as long.
import type { Card } from '../../../src/engine/index.js';
import { hexDistance, parseKey } from '../../../src/engine/index.js';
import { HUMAN } from '../app/shared.js';
import type { Step } from '../logic/anim.js';
import type { DisplayEvent } from '../player/display-readout.js';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';
import type { BoardView } from '../ui/board.js';
import { centerOf } from '../ui/board.js';
import { el } from '../ui/geom.js';
import { anim } from '../ui/effects.js';
import { enterSurface } from '../ui/interface-motion.js';
import { drawSeedStone, turnStone } from '../ui/seedstone.js';
import { vibrate } from '../ui/sound.js';
import type { Sound } from '../ui/sound.js';
import { boardPan } from '../ui/stereo.js';
import { windowCss, windowHead } from '../ui/window-head.js';
import css from './face-down.css?inline';
import { FACE_DOWN, fightLine } from './words.js';
import type { RulePicture } from './words.js';

export type StageHooks = {
  readonly board: BoardView;
  readonly sound: Sound;
  readonly motion: () => number;
  readonly wait: (ms: number, my?: number) => Promise<void>;
  readonly soundOn: () => boolean;
  readonly vibration: () => boolean;
  readonly led: (e: DisplayEvent) => void;
  readonly caption: (text: string, key: string | null, tone: string) => void;
  readonly sparks: (key: string, who: 'you' | 'bot', delay: number, f: number, n?: number) => void;
  readonly flyCard: (c: Card, from: DOMRect, to: DOMRect, f: number, onLand?: () => void) => number | undefined;
};
export type RulesWindow = { key: string; onKey?: () => void; more?: { text: string; open: () => void }; from?: HTMLElement };
export type Stage = {
  play(step: Extract<Step, { k: 'fight' | 'faceup' }>, f: number, my: number, show: () => boolean): Promise<void>;
  rules(w: RulesWindow): void;
};

/** The beats of a fight, in ms at Normal speed. Bounded: about a second, less for the second and later cards of a Bloom. */
export const FIGHT = Object.freeze({ arrive: 200, turn: 280, read: 380, strike: 130, fall: 340, again: 0.7, stillRead: 700 });
/** The last wave: every stone up within this long, whatever the board holds. */
export const WAVE = Object.freeze({ spread: 520, turn: 300, hold: 260 });
/** Board units: how far off the attacker waits, and where it meets the other stone. */
const AWAY = 25, MEET = 11;
/** While they are read, both stones stand this much larger than on the board. */
const BIG = 1.6;

/** A card that a stopped Bloom left in the hand. `translate`, so the fan's own place and turn are untouched. */
const KEPT: Keyframe[] = [{ translate: '0 0' }, { translate: '0 -9px', offset: 0.4 }, { translate: '0 0' }];

export const mountStage = (hooks: StageHooks): Stage => {
  const { board, sound } = hooks;
  const style = document.createElement('style');
  style.id = 'face-down-css';
  style.textContent = css + windowCss('#face-down-rules');
  document.head.append(style);

  let last = -1; // the run of the last fight, so a Bloom's later fights are quicker
  let count = 0;
  const heard = (key: string, play: () => void) => { if (hooks.soundOn()) sound.from(boardPan(board.boardKeys, key), play); };

  const fight = async (step: Extract<Step, { k: 'fight' }>, f: number, my: number, show: () => boolean): Promise<void> => {
    const mine = step.player === HUMAN, good = mine === step.won;
    count = last === my ? count + 1 : 0;
    last = my;
    const quick = f * (count ? FIGHT.again : 1);
    const said = () => hooks.led({ message: fightLine(step), priority: 78, duration: 1100, mode: good ? 'green' : 'red', keep: true });
    if (hooks.motion() === 0 || f === 0) {
      if (!show()) return;
      said();
      heard(step.key, () => sound.ritual('flip'));
      await hooks.wait(FIGHT.stillRead * f, my);
      return;
    }
    const stone = board.tile(step.key)?.querySelector<SVGGElement>('.seed-stone') ?? null, at = centerOf(step.key), side = mine ? 1 : -1;
    const mover = el('g', { class: 'fd-attacker', transform: `translate(${at.x.toFixed(2)},${at.y.toFixed(2)})` }, board.fx), body = el('g', {}, mover);
    drawSeedStone(body, step.key, 0, 0, step.card.rank, step.player);
    const go = (frames: Keyframe[], ms: number, easing: string) => body.animate(frames, { duration: ms, easing, fill: 'forwards' });
    const away = `translate(0px, ${AWAY * side}px)`, meet = `translate(0px, ${MEET * side}px)`;
    try {
      go([{ transform: `translate(0px, ${AWAY * 1.9 * side}px) scale(${BIG})`, opacity: 0 }, { transform: `${away} scale(${BIG})`, opacity: 1 }], FIGHT.arrive * quick, 'cubic-bezier(.2,.8,.3,1)');
      await hooks.wait(FIGHT.arrive * 0.6 * quick, my);
      turnStone(stone, step.stood, FIGHT.turn * quick, 0, BIG);
      heard(step.key, () => sound.ritual('flip'));
      await hooks.wait(FIGHT.turn * quick, my);
      said();
      await hooks.wait(FIGHT.read * quick, my);
      go([{ transform: `${away} scale(${BIG})` }, { transform: `translate(0px, ${AWAY * 1.2 * side}px) scale(${BIG})`, offset: 0.35 }, { transform: `${step.won ? 'translate(0px, 0px)' : meet} scale(1)` }], FIGHT.strike * quick, 'cubic-bezier(.6,0,.9,.5)');
      await hooks.wait(FIGHT.strike * quick, my);
      vibrate(hooks.vibration(), step.won ? 14 : 24);
      if (step.won) {
        // the ordinary overgrow takes it from here: the tile lands under the stone that won it
        show();
        return;
      }
      heard(step.key, () => sound.thud(0.8));
      hooks.sparks(step.key, mine ? 'you' : 'bot', 0, f, 4);
      const from = board.screenPoint(step.key), pile = document.querySelector('#discard .pile-card')?.getBoundingClientRect();
      if (stone) anim(stone.querySelector('.seed-stone-turn') ?? stone.querySelector('.seed-stone-art'), [{ transform: `scale(${BIG})` }, { transform: `scale(${BIG * 1.08})`, offset: 0.25 }, { transform: 'scale(1)' }], { duration: FIGHT.fall * quick, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
      const lean = step.key.length % 2 ? 1 : -1;
      go([{ transform: `${meet} rotate(0deg)`, opacity: 1 }, { transform: `translate(${10 * lean}px, ${AWAY * 1.1 * side}px) rotate(${34 * lean}deg) scale(.96)`, opacity: 1, offset: 0.45 }, { transform: `translate(${15 * lean}px, ${AWAY * 1.5 * side}px) rotate(${58 * lean}deg) scale(.7)`, opacity: 0 }], FIGHT.fall * quick, 'cubic-bezier(.2,.7,.4,1)');
      await hooks.wait(FIGHT.fall * 0.5 * quick, my);
      // the card itself goes to the Throw pile, where everyone can see it
      const wide = pile ? pile.width * 0.55 : 0, tall = pile ? pile.height * 0.55 : 0;
      const flight = pile && wide > 1 ? hooks.flyCard(step.card, new DOMRect(from.x - wide / 2, from.y - tall / 2, wide, tall), pile, f) ?? 0 : 0;
      // the cards that stood behind it never left the hand: they give a small lift, one after another
      step.kept?.forEach((id, i) => {
        const held = document.querySelector(`#hand [data-card="${id}"]`);
        if (held) anim(held, KEPT, { duration: 320 * f, delay: i * 50 * f, easing: 'cubic-bezier(.3,.7,.3,1)' });
      });
      await hooks.wait(Math.max(FIGHT.fall * 0.5 * quick, flight * 0.85), my);
      show();
    } finally {
      mover.remove();
    }
  };

  const faceup = async (step: Extract<Step, { k: 'faceup' }>, f: number, my: number, show: () => boolean): Promise<void> => {
    if (hooks.motion() === 0 || f === 0) { if (show()) await hooks.wait(WAVE.hold * f, my); return; }
    const centre = parseKey('0,0'), far = Math.max(1, ...step.tiles.map((t) => hexDistance(parseKey(t.key), centre)));
    step.tiles.forEach(({ key, strength }) => {
      const delay = (hexDistance(parseKey(key), centre) / far) * WAVE.spread * f;
      turnStone(board.tile(key)?.querySelector<SVGGElement>('.seed-stone') ?? null, strength, WAVE.turn * f, delay);
    });
    // one turn of a stone for each ring, on the audio clock
    if (hooks.soundOn()) for (let r = 0; r <= Math.min(3, far); r++) sound.ritual('flip', (r / far) * WAVE.spread * f / 300);
    await hooks.wait((WAVE.spread + WAVE.turn) * f, my);
    if (show()) await hooks.wait(WAVE.hold * f, my);
  };

  // ---------- the short rules ----------
  let open: { root: HTMLElement; back: HTMLElement | null } | null = null;
  const shut = () => {
    const was = open;
    open = null;
    was?.root.remove();
    was?.back?.focus();
  };
  const rules = (w: RulesWindow): void => {
    shut();
    const root = document.createElement('div'), veil = document.createElement('div'), card = document.createElement('section');
    root.id = 'face-down-screen';
    root.setAttribute(BACK_CLOSES, ''); // the phone's Back closes it, like Escape and the cross
    card.id = 'face-down-rules';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', FACE_DOWN.title);
    const { head, close } = windowHead(FACE_DOWN.title, FACE_DOWN.close, shut), list = document.createElement('ol');
    for (const r of FACE_DOWN.rules) {
      const item = document.createElement('li'), line = document.createElement('span');
      line.textContent = r.line;
      item.append(picture(r.picture), line);
      list.append(item);
    }
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'btn primary';
    key.textContent = w.key;
    key.addEventListener('click', () => { shut(); w.onKey?.(); });
    card.append(head, list, key);
    if (w.more) {
      const { text, open: openMore } = w.more, more = document.createElement('button');
      more.type = 'button';
      more.className = 'btn ghost';
      more.textContent = text;
      more.addEventListener('click', () => { shut(); openMore(); });
      card.append(more);
    }
    veil.className = 'fd-veil';
    root.append(veil, card);
    veil.addEventListener('pointerdown', shut);
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); (close ?? key).click(); }
      if (e.key !== 'Tab') return;
      const keys = [...card.querySelectorAll('button')], i = keys.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      keys[(i + (e.shiftKey ? keys.length - 1 : 1)) % keys.length]!.focus();
    });
    document.body.append(root);
    open = { root, back: w.from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null) };
    enterSurface(veil, { travel: 0, scale: 1 });
    enterSurface(card);
    key.focus();
  };

  return { play: (step, f, my, show) => (step.k === 'fight' ? fight(step, f, my, show) : faceup(step, f, my, show)), rules };
};

/** A rule as the stones themselves: yours are light, theirs dark; 0 is a stone lying face down. */
const PICTURES: Record<RulePicture, readonly { owner: 0 | 1; n: number; down?: boolean; lost?: boolean }[]> = {
  hidden: [{ owner: 0, n: 5, down: true }, { owner: 1, n: 0 }],
  fight: [{ owner: 0, n: 7 }, { owner: 1, n: 4 }],
  lost: [{ owner: 0, n: 3, lost: true }, { owner: 1, n: 6 }],
  again: [{ owner: 0, n: 4 }, { owner: 0, n: 8, down: true }],
};
const picture = (name: RulePicture): SVGSVGElement => {
  const svg = el('svg', { viewBox: '0 0 44 22', class: 'fd-rule', 'aria-hidden': 'true' });
  PICTURES[name].forEach((s, i) => {
    const g = el('g', { class: s.lost ? 'fd-lost' : '', transform: `translate(${11 + i * 22},10.5) scale(1.3)` }, svg);
    drawSeedStone(g, `rule-${name}-${i}`, 0, 0, s.n, s.owner, !!s.down);
  });
  return svg;
};
