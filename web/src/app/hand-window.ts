// THE MATCH WINDOW IN THE HAND (owner, 2026-12-22; the rules and sums are in logic/hand-window-plan.ts).
// On a phone, in an online match, the cockpit's chat key is the Planet key. It lifts the desktop's window
// (app/desk-window.ts, which owns the keys and the panes) over the cockpit and the cards, while the board
// takes one step back into the space above. This module is only that movement, and the window's live line:
// whose turn it is, the score, and the Blitz time, because the display that says so lies underneath.
//
// Everything that moves is one `scale`, `translate` or `opacity` the compositor runs by itself: the board
// keeps drawing the opponent's moves at the same price. Nothing here runs at rest: the time is copied when
// the cockpit's own clock changes its face, and only while the window is up.
import { HAND_WORDS } from '../../../src/strings.js';
import { HAND, handWindowBox, pinFor } from '../logic/hand-window-plan.js';
import { readAppViewport } from '../ui/app-viewport.js';
import { boardAtRest, layoutOwed, setBoardAtRest } from '../ui/board-step.js';
import { interfaceMotionAllowed } from '../ui/interface-motion.js';
import './hand-window.css';

export type HandWindow = {
  /** The screen in play can have it (a phone held upright, an online match), or no longer. */
  ready(on: boolean): void;
  readonly isOpen: boolean;
  open(): void;
  /** `now`: no way out to watch (the match is over, or the page has gone). */
  close(now?: boolean): void;
  /** Lay it out again: the keyboard came or went. */
  place(): void;
  live(turn: 'mine' | 'theirs' | null, score: readonly [number, number]): void;
};

export type HandWindowHooks = {
  readonly win: HTMLElement;
  readonly game: HTMLElement;
  /** Ask the window to close (its key, the board, a drag, Escape). */
  readonly ask: () => void;
  /** It has left the screen. */
  readonly gone: () => void;
  readonly safeBottom: () => number;
};

const icon = '<svg class="dw-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9.5 12 15.5l6-6"/></svg>';

export const mountHandWindow = (hooks: HandWindowHooks): HandWindow => {
  const { win, game } = hooks;
  const root = document.documentElement;
  const dock = document.getElementById('dock');
  const svg = document.getElementById('board') as unknown as SVGSVGElement;
  const head = win.querySelector<HTMLElement>('.dw-head')!;

  const line = document.createElement('p');
  line.className = 'hw-live';
  line.innerHTML = '<span class="hw-turn" role="status"><i aria-hidden="true"></i><b></b></span><span class="hw-nums"><span class="hw-score num"></span><span class="hw-time num"></span></span>';
  const lamp = line.querySelector('i')!;
  const word = line.querySelector('b')!;
  const score = line.querySelector<HTMLElement>('.hw-score')!;
  const time = line.querySelector<HTMLElement>('.hw-time')!;
  const shut = document.createElement('button');
  shut.type = 'button';
  shut.className = 'dw-key hw-close';
  shut.setAttribute('aria-label', HAND_WORDS.close);
  shut.innerHTML = icon;
  shut.addEventListener('click', () => hooks.ask());
  // The board above the window is the way back too: a tap on it only brings it near again.
  const back = document.createElement('div');
  back.id = 'hand-window-back';
  back.hidden = true;
  back.addEventListener('click', () => hooks.ask());
  game.append(back);

  let on = false;
  let open = false;
  let timer = 0;
  let outline: { top: number; bottom: number } | null = null;
  let turn: string | null = null;
  let watch: MutationObserver | null = null;

  const readClock = () => {
    const clock = document.getElementById('blitz-clock');
    const shown = root.classList.contains('blitz-match') ? clock?.dataset.time ?? '' : '';
    if (time.textContent !== shown) time.textContent = shown;
    time.dataset.stage = clock?.dataset.stage ?? '';
  };
  const watchClock = (yes: boolean) => {
    watch?.disconnect();
    watch = null;
    readClock();
    const clock = document.getElementById('blitz-clock');
    if (!yes || !clock) return;
    watch = new MutationObserver(readClock);
    watch.observe(clock, { attributes: true, attributeFilter: ['data-time', 'data-stage', 'data-side'] });
    watch.observe(root, { attributes: true, attributeFilter: ['class'] });
  };

  const place = () => {
    const rest = boardAtRest();
    if (!open || !rest || !outline) return;
    const v = window.visualViewport;
    const typing = !!v && v.height < window.innerHeight * 0.75;
    let headBottom = document.querySelector('.game > .hud')?.getBoundingClientRect().bottom ?? 44;
    for (const id of ['hud-rail', 'hud-brand']) {
      const m = document.getElementById(id)?.getBoundingClientRect();
      if (m && m.height > 0 && m.top < window.innerHeight / 3) headBottom = Math.max(headBottom, m.bottom);
    }
    const viewTop = v?.offsetTop ?? 0;
    const at = handWindowBox({
      width: window.innerWidth,
      viewTop,
      viewBottom: typing ? viewTop + v!.height : readAppViewport().h,
      typing,
      safeBottom: hooks.safeBottom(),
      headBottom,
      boardTop: outline.top,
      boardBottom: outline.bottom,
      dockTop: dockTop,
    });
    win.toggleAttribute('data-typing', typing);
    win.style.setProperty('--dw-left', `${at.left}px`);
    win.style.setProperty('--dw-top', `${at.top}px`);
    win.style.setProperty('--dw-width', `${at.width}px`);
    win.style.setProperty('--dw-height', `${at.height}px`);
    back.style.top = `${Math.round(headBottom)}px`;
    const pin = pinFor(rest.top, (outline.top + outline.bottom) / 2, at.scale, at.boardMiddle);
    const from = svg.style.scale;
    // The pin only glides once the board is already back (the keyboard moved it); on the first step it
    // is set at full size, where it changes nothing that can be seen.
    if (!from) {
      svg.style.transition = 'none';
      svg.style.transformOrigin = `50% ${pin.toFixed(1)}px`;
      void getComputedStyle(svg).scale;
    }
    const ms = interfaceMotionAllowed() ? HAND.openMs : 0;
    svg.style.transition = `scale ${ms}ms var(--hw-ease)${from ? `, transform-origin ${ms}ms var(--hw-ease)` : ''}`;
    svg.style.transformOrigin = `50% ${pin.toFixed(1)}px`;
    svg.style.scale = at.scale.toFixed(4);
  };
  let dockTop = 0;

  const settle = () => {
    timer = 0;
    win.hidden = true;
    for (const p of ['scale', 'transform-origin', 'transition', 'will-change']) svg.style.removeProperty(p);
    setBoardAtRest(null);
    hooks.gone();
    // A turned phone or a keyboard asked for a layout meanwhile: it is taken now.
    if (layoutOwed()) window.dispatchEvent(new Event('resize'));
  };

  const api: HandWindow = {
    get isOpen() { return open; },
    ready(yes) {
      if (yes === on) return;
      on = yes;
      if (!yes) api.close(true);
      // A computer's window has neither: its display is in sight, and it never shuts.
      if (yes) head.append(line, shut); else { line.remove(); shut.remove(); }
      if (yes) { root.dataset.handWindow = 'shut'; win.dataset.mode = 'hand'; win.setAttribute('data-back-closes', ''); }
      else { delete root.dataset.handWindow; delete win.dataset.mode; win.removeAttribute('data-back-closes'); }
      // Over the cards in flight as well (they pass under it), so not inside the table's own layer.
      (yes ? game : game.querySelector('.play') ?? game).append(win);
      window.dispatchEvent(new Event('futasaku:hand-window'));
    },
    open() {
      if (!on || open) return;
      open = true;
      window.clearTimeout(timer);
      timer = 0;
      if (!boardAtRest()) {
        const rim = svg.querySelector('.planet-outline')?.getBoundingClientRect();
        const box = svg.getBoundingClientRect();
        outline = rim && rim.height > 40 ? { top: rim.top - 4, bottom: rim.bottom + 12 } : { top: box.top, bottom: box.bottom };
        dockTop = dock?.getBoundingClientRect().top ?? box.bottom;
        setBoardAtRest(box);
      }
      svg.style.willChange = 'transform';
      watchClock(true);
      place(); // before it shows: it rises where it will stand, never from where it last was
      win.hidden = false;
      back.hidden = false;
      void win.offsetWidth; // its first frame is the one below the edge
      root.dataset.handWindow = 'open';
      dock?.setAttribute('inert', '');
    },
    close(now = false) {
      if (!open && !(now && timer)) return;
      open = false;
      root.dataset.handWindow = 'shut';
      win.style.removeProperty('translate');
      win.style.removeProperty('transition');
      back.hidden = true;
      watchClock(false);
      dock?.removeAttribute('inert');
      if (win.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      window.clearTimeout(timer);
      if (now || !interfaceMotionAllowed()) { settle(); return; }
      svg.style.transition = `scale ${HAND.closeMs}ms var(--hw-ease)`;
      svg.style.scale = '1';
      timer = window.setTimeout(settle, HAND.closeMs + 40);
    },
    place,
    live(who, [mine, theirs]) {
      const nums = `${mine} – ${theirs}`;
      if (score.textContent !== nums) score.textContent = nums;
      score.setAttribute('aria-label', HAND_WORDS.score(mine, theirs));
      if (who === turn) return;
      turn = who;
      line.dataset.whose = who ?? '';
      word.textContent = who === 'mine' ? HAND_WORDS.yourTurn : who === 'theirs' ? HAND_WORDS.theirTurn : '';
      // It has come to you while you were away: the lamp strikes once, and stays lit.
      if (who === 'mine' && open && interfaceMotionAllowed()) {
        lamp.animate([{ scale: '1' }, { scale: '2.6', offset: 0.3 }, { scale: '1' }], { duration: 620, easing: 'ease-out' });
      }
    },
  };

  // Drag the head down and it goes, as anything lifted from below does.
  let from: { id: number; y: number; at: number } | null = null;
  head.addEventListener('pointerdown', (e) => {
    if (!open || (e.target as Element).closest('button')) return;
    from = { id: e.pointerId, y: e.clientY, at: e.timeStamp };
    head.setPointerCapture(e.pointerId);
    win.style.transition = 'none';
  });
  head.addEventListener('pointermove', (e) => {
    if (from?.id === e.pointerId) win.style.translate = `0 ${Math.max(0, e.clientY - from.y)}px`;
  });
  const drop = (e: PointerEvent) => {
    if (from?.id !== e.pointerId) return;
    const down = e.clientY - from.y;
    const quick = down > 24 && down / Math.max(1, e.timeStamp - from.at) > 0.5;
    from = null;
    win.style.removeProperty('transition');
    void win.offsetWidth;
    win.style.removeProperty('translate');
    if (e.type === 'pointerup' && (down > HAND.dragAway || quick)) hooks.ask();
  };
  head.addEventListener('pointerup', drop);
  head.addEventListener('pointercancel', drop);
  document.addEventListener('keydown', (e) => {
    if (!open || e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    hooks.ask();
  }, true);
  // The keyboard and a turned phone.
  let frame = 0;
  const soon = () => { if (open && !frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); };
  window.visualViewport?.addEventListener('resize', soon);
  window.visualViewport?.addEventListener('scroll', soon);
  return api;
};
