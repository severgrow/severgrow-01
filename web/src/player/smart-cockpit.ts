import { ONLINE } from '../../../src/strings.js';
/** Futasaku 0.4 cockpit presentation. Game-owned buttons remain the action source. */
import './led-art.js'; // registers the sign's pictures (explosion, snake, 点)
import { BLOOM_PAD, LED_ADVANCE, drawLedBloom, drawLedCells, drawLedHot, ledBloomSprite, ledFitScale, ledHotSprite, ledMarqueeSpan, ledMarqueeTravel, ledMessageWidth, ledMotifFrames, ledMotifOnce, ledStaticMessage, ledCompactMessage, ledToken } from './led-cells.js';
import type { LedTone } from './led-cells.js';
import { publishDisplayLight, LIGHT_CAPS } from './light.js';
import { BLITZ_CLOCK_EVENT } from '../logic/blitz-clock-event.js';
import { DisplayMachine } from './display-machine.js';
import type { DisplayFrame } from './display-machine.js';
import type { DisplayEvent } from './display-readout.js';
import cockpitCss from './smart-cockpit.css?inline';
import cockpitCssAfterAlarm from './smart-cockpit-2.css?inline';
import { say } from '../logic/mouse-words.js';
type Action = { key: string; label: string; icon: string; priority: number; source: HTMLButtonElement };

const ICONS: Record<string, string> = {
  skip: '<path d="m5 5 7 7-7 7V5Zm8 0 7 7-7 7V5Z" fill="currentColor" stroke="none"/>',
  cancel: '<path d="M6 6 18 18M18 6 6 18"/>',
  clear: '<path d="M5 7h14M9 7V5h6v2m2 0-.7 12H7.7L7 7m3 4v5m4-5v5"/>',
  reverse: '<path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/>',
  previous: '<path d="m14.5 5-7 7 7 7"/>',
  back: '<path d="m14.5 5-7 7 7 7"/>',
  whole: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  next: '<path d="m9.5 5 7 7-7 7"/>',
  bloom: '<path d="M12 12c-3-4-3-7 0-8 3 1 3 4 0 8Zm0 0c4-3 7-3 8 0-1 3-4 3-8 0Zm0 0c3 4 3 7 0 8-3-1-3-4 0-8Zm0 0c-4 3-7 3-8 0 1-3 4-3 8 0Z"/>',
  continue: '<path d="m8 5 8 7-8 7"/>',
  confirm: '<path d="m5 12 5 5L19 7"/>',
  neutral: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  // The turn guide's "?" (player/turn-guide.ts), drawn in the same stroke as every other key glyph.
  guide: '<path d="M9.2 9.1a2.9 2.9 0 1 1 4 2.68c-.73.32-1.2.97-1.2 1.75v.6"/><circle cx="12" cy="17.6" r=".55" fill="currentColor"/>',
};
const svg = (kind: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[kind] ?? ICONS.continue}</svg>`;
const actionKind = (button: HTMLButtonElement) => button.matches('[data-kind],.bloom-toggle') ? 'bloom'
  : button.matches('.draw-clear') ? 'clear' : button.matches('.draw-reverse') ? 'reverse'
  : button.matches('.list-prev') ? 'previous' : button.matches('.list-next') ? 'next'
  : button.matches('.cancel') ? 'cancel' : button.matches('.futa04-skip,.end') ? 'skip'
  : button.matches('.empty-continue') ? 'continue' : button.matches('.primary') ? 'confirm' : 'continue';
const priority: Record<string, number> = { back: -1, clear: 0, confirm: 1, cancel: 2, bloom: 3, reverse: 4, next: 5, previous: 6, continue: 7, skip: 8, whole: 9 };

/** Where in each idle-blink beat the dots go dark (80% for 200 ms of 1000 ms). */
const ALARM_ON_PCT = Math.round((1 - LIGHT_CAPS.alarmOffMs / LIGHT_CAPS.alarmMs) * 100);

/** The cockpit's one stylesheet, in cascade order: smart-cockpit.css, then the LED alarm (its timing
 *  is LIGHT_CAPS', so it is written here), then smart-cockpit-2.css. */
export const SMART_COCKPIT_CSS = cockpitCss + `/* Idle re-prompt: keep blinking with the board cues until the player starts the next move.
   NEGATIVE SPACE (owner, 2026-10-22: the brightening was barely visible): the dots and their glow
   switch OFF for LIGHT_CAPS.alarmOffMs of every LIGHT_CAPS.alarmMs. Opacity only, on a baked
   sprite, so nothing re-rasterises — and steps(1,end) makes the blink a STATE: the compositor
   changes it at 80% and 98% of the beat instead of interpolating for the whole second. */
html.futa04-information #smart-led.led-alarm #smart-led-ink { animation:smart-led-alarm ${LIGHT_CAPS.alarmMs}ms steps(1,end) infinite; }
/* The glow rests at its own dimmed strength (--light-bloom-op), so it blinks between THAT and off. */
html.futa04-information #smart-led.led-alarm #smart-led-bloom { animation:smart-led-alarm-bloom ${LIGHT_CAPS.alarmMs}ms steps(1,end) infinite; }
@keyframes smart-led-alarm {
  0%, ${ALARM_ON_PCT - 2}% { opacity:1; }
  ${ALARM_ON_PCT}%, ${100 - 2}% { opacity:0; }
  100% { opacity:1; }
}
@keyframes smart-led-alarm-bloom {
  0%, ${ALARM_ON_PCT - 2}% { opacity:var(--light-bloom-op,.286); }
  ${ALARM_ON_PCT}%, ${100 - 2}% { opacity:0; }
  100% { opacity:var(--light-bloom-op,.286); }
}
` + cockpitCssAfterAlarm;

/** `heldMove`: the display's word for a held move (GROW 1, BLOOM 3, BOMB), shown instead of CANCEL. */
/** The turn guide as the cockpit sees it: a "?" item in the context key (or its small menu). */
export type CockpitGuide = { available(): boolean; on(): boolean; toggle(): void; label: string };

/**
 * TRUE IN A BLITZ MATCH, and the turn guide is not offered there (owner, 2026-11-12: "i dont know why
 * its showing ? guide icon since guide should not be available in blitz"). Nothing in the repo ever
 * said the guide was part of Blitz: the "?" was simply wired for every turn (owner, 2026-11-11) and
 * nothing filtered it, so it rode into a timed mode that deliberately drops Undo, Match Intel and
 * Replay. Blitz's own rule is the page class: the one clock (`blitz/timer.ts`) marks the page
 * `blitz-match` for a practice Blitz AND a live Blitz duel, and the key-hiding CSS already reads it.
 */
const blitzMatchOn = (): boolean => document.documentElement.classList.contains('blitz-match');

/**
 * The sign's word for the CURRENT step, from the dataset the game publishes (main's
 * `updateFuta04MoveActive` + the turn guide's `step`).
 *
 * `PASS` is the Grow step that has nothing to play (the moves row shows "Nothing to play" and
 * Continue): the sign used to invite `GROW!` at a moment when no Grow exists, which is the one
 * place it said something untrue.
 */
export const signPhaseWord = (data: { step?: string; futa04NoMove?: string; futa04Bloom?: string; futa04Grew?: string; futa04BloomReady?: string }): string => {
  if (data.step === 'opp') return 'WAIT';
  if (data.step === 'draw') return 'DRAW!';
  if (data.step === 'throw') return 'THROW!';
  if (data.futa04Bloom === 'true') return 'BLOOM!';
  if (data.step === 'grow') {
    // Nothing playable: say so instead of asking for a move that does not exist.
    if (data.futa04NoMove === 'true') return 'PASS';
    // After the one Grow, Bloom is optional — make Skip feel like an invitation.
    if (data.futa04Grew === 'true' && data.futa04BloomReady === 'true') return 'SKIP?';
    return 'GROW!';
  }
  return 'FUTASAKU';
};

/**
 * The sign's word while a move is HELD (GROW 1 / BLOOM 3 / BOMB): "what the next board tap will
 * do". That is only true in the GROW step — the step you paint the board in. In the Throw step the
 * picked card is about to be thrown, so a Grow word there is a lie: the owner saw exactly that
 * (2026-11-20: "during throw led display just said GROW 1"). THROW! already owns that step, so a
 * held move says nothing there.
 */
export const heldMoveHint = (step: string, held?: () => string | null): string =>
  step === 'grow' ? held?.() ?? 'CANCEL' : '';

export function mountSmartCockpit(options: { heldMove?: () => string | null; guide?: CockpitGuide } = {}) {
  // THE "?" LIVES IN THE CONTEXT KEY (owner, 2026-11-11): alone, it is the key; next to a move (Skip,
  // Bloom...) the key keeps the move and "?" joins it in the key's small menu. A detached button is
  // its source, so it rides the same item list, menu and keyboard handling as every other action.
  const guideSource = document.createElement('button');
  guideSource.type = 'button';
  guideSource.addEventListener('click', () => options.guide?.toggle());
  const box = document.getElementById('futa04-box')!;
  const actions = document.getElementById('futa04-actions')!;
  const moves = document.getElementById('moves')!;
  const rail = document.getElementById('futa04-information-rail')!;
  const style = document.createElement('style');
  style.id = 'smart-cockpit-style'; style.textContent = SMART_COCKPIT_CSS; document.head.append(style);
  const panel = document.createElement('div'); panel.id = 'smart-panel'; panel.setAttribute('role','group'); panel.setAttribute('aria-label','Game controls');
  const led = document.createElement('div'); led.id = 'smart-led'; led.setAttribute('role','status'); led.setAttribute('aria-live','polite');
  const windowEl = document.createElement('div'); windowEl.id = 'smart-led-window';
  const text = document.createElement('span'); text.id = 'smart-led-text';
  // Two plain boxes carry the opacity cues. A canvas is directly-composited content: an opacity
  // animation on it is refused by the compositor and becomes main-thread work on every frame
  // (measured 2026-10-29: the idle blink alone was 180 main frames/s). The boxes around the
  // canvases composite the same animation for free, and the canvases themselves never change.
  const ink = document.createElement('div'); ink.id = 'smart-led-ink'; ink.setAttribute('aria-hidden','true');
  const pulse = document.createElement('div'); pulse.id = 'smart-led-pulse'; pulse.setAttribute('aria-hidden','true');
  const cells = document.createElement('canvas'); cells.id = 'smart-led-cells'; cells.setAttribute('aria-hidden','true');
  // The one-shot brightness layer (pulse/alarm) and the capped flash, both opacity-only.
  const hot = document.createElement('canvas'); hot.id = 'smart-led-hot'; hot.setAttribute('aria-hidden','true');
  const flashEl = document.createElement('i'); flashEl.id = 'smart-led-flash'; flashEl.setAttribute('aria-hidden','true');
  // The bloom lives outside the glass (the window clips the marquee) so its falloff can pass the
  // bezel instead of being cut into a rectangle — but inside a FIXED clip of its own, so a
  // marquee's whole-strip sprite can never paint across the cockpit (see the CSS).
  const bloomEl = document.createElement('canvas'); bloomEl.id = 'smart-led-bloom'; bloomEl.setAttribute('aria-hidden','true');
  const bloomClip = document.createElement('div'); bloomClip.id = 'smart-led-bloom-clip'; bloomClip.setAttribute('aria-hidden','true');
  bloomClip.append(bloomEl);
  ink.append(cells);
  pulse.append(hot);
  windowEl.append(text,ink,pulse,flashEl); led.append(windowEl,bloomClip);
  const context = document.createElement('button'); context.id = 'smart-context'; context.type = 'button'; context.setAttribute('aria-haspopup','menu'); context.setAttribute('aria-expanded','false');
  const selector = document.createElement('div'); selector.id = 'smart-selector'; selector.setAttribute('role','menu'); selector.hidden = true;
  context.setAttribute('aria-controls',selector.id);
  const bloom = document.createElement('div'); bloom.id = 'smart-bloom'; bloom.hidden = true;
  const bloomButton = document.createElement('button'); bloomButton.id = 'smart-bloom-button'; bloomButton.type = 'button';
  const bloomCount = document.createElement('span'); bloomCount.id = 'smart-bloom-count'; bloomCount.hidden = true;
  const bloomSelector = document.createElement('div'); bloomSelector.id = 'smart-bloom-selector'; bloomSelector.setAttribute('role','menu'); bloomSelector.hidden = true;
  bloomButton.setAttribute('aria-controls',bloomSelector.id);
  bloom.append(bloomButton,bloomSelector);
  panel.append(led,context,actions,selector); box.append(panel,bloom);
  moves.setAttribute('aria-hidden','true');
  let current: Action[] = [];
  let signature = '';
  let lastPhase = '';
  let lastAction = '';
  let lastText = '';
  let lastMode: LedTone = 'amber';
  let lastCompact = false;
  let lastMotif: DisplayFrame['motif'];
  let lastFlash: DisplayFrame['flash'];
  let motifTimer = 0;
  /** The running motif painter, so the interval can be stopped while the page is hidden. */
  let motifPaint: (() => void) | null = null;
  let flashTimer = 0;
  /**
   * The idle re-prompt blink's own clock: two wake-ups a second while the display is blinking its
   * step word, and none at all otherwise (see the CSS note and player/led-blink.ts for why this is
   * not a CSS animation any more).
   */
  let lastReduced = document.documentElement.classList.contains('reduce-motion') || window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  let reel: Animation[] = [];
  const settleReel=()=>{
    for(const animation of reel)animation.cancel();reel=[];
    windowEl.querySelector('.led-reel-old')?.remove();
  };
  const close = () => { selector.hidden = true; context.setAttribute('aria-expanded','false'); };
  const closeBloom = () => { bloomSelector.hidden = true; bloomButton.setAttribute('aria-expanded','false'); };
  let bloomSources: HTMLButtonElement[] = [];
  let bloomSignature = '';
  const syncBloom = () => {
    const byKind = new Map<string,HTMLButtonElement>();
    for (const button of moves.querySelectorAll<HTMLButtonElement>('button[data-kind]')) {
      if (!button.disabled && button.dataset.kind && !byKind.has(button.dataset.kind)) byKind.set(button.dataset.kind,button);
    }
    const highestRank = (button: HTMLButtonElement) => Math.max(0,...[...button.querySelectorAll<HTMLElement>('.futa04-mini-card .c-num')].map(node=>Number(node.textContent?.trim())||0));
    /**
     * LONGEST FIRST (owner, 2026-10-30: "show the biggest/longest blooms first"). The order used to
     * be by the HIGHEST CARD RANK a recipe holds, which is not the same thing: a 5-card run of 3-7
     * sorted below a 3-card run of 8-9, so the biggest Bloom was not at the top of the menu. Every
     * mini-card carries the card it plays, so the COUNT of them is the recipe's real size; the rank
     * is only the tie-break, then the kind, so the same hand always lists in the same order.
     * `moveButtons` already sorts its buttons this way — this list follows that order and only
     * re-sorts where the cockpit builds its own, so the two surfaces can never disagree.
     */
    const cardCount = (button: HTMLButtonElement) => button.querySelectorAll('.futa04-mini-card').length;
    bloomSources = [...byKind.values()].sort((a,b) =>
      cardCount(b) - cardCount(a) || highestRank(b) - highestRank(a) || (a.dataset.kind ?? '').localeCompare(b.dataset.kind ?? '', 'en', { numeric: true }));
    const next = bloomSources.map(button => `${button.dataset.kind}:${button.getAttribute('aria-label')}:${button.getAttribute('aria-pressed')}`).join('|');
    bloom.hidden = bloomSources.length === 0;
    if (next === bloomSignature) return;
    bloomSignature = next; closeBloom();
    if (!bloomSources.length) return;
    const first = bloomSources.find(button => button.getAttribute('aria-pressed') === 'true') ?? bloomSources[0]!;
    bloomButton.dataset.kind = first.dataset.kind;
    bloomButton.setAttribute('aria-pressed', String(first.getAttribute('aria-pressed') === 'true'));
    const face = first.querySelector('.futa04-combination')?.cloneNode(true);
    bloomButton.replaceChildren(...(face ? [face] : [document.createTextNode('BLOOM')]),bloomCount);
    bloomButton.setAttribute('aria-label',bloomSources.length === 1 ? first.getAttribute('aria-label') || 'Bloom' : `${bloomSources.length} Bloom combinations`);
    bloomButton.setAttribute('aria-haspopup',bloomSources.length > 1 ? 'menu' : 'false');
    bloomCount.hidden = true; // The visible control is the recipe cards alone.
    bloomSelector.replaceChildren(...bloomSources.map((button,index) => {
      const choice = document.createElement('button'); choice.type = 'button'; choice.setAttribute('role','menuitem');
      choice.dataset.kind = button.dataset.kind;
      choice.setAttribute('aria-label',button.getAttribute('aria-label') || `Bloom combination ${index+1}`);
      const cards = button.querySelector('.futa04-combination')?.cloneNode(true);
      if (cards) choice.append(cards);
      choice.addEventListener('click',() => { closeBloom(); bloomSources[index]?.click(); });
      return choice;
    }));
  };
  const setText = (frame: DisplayFrame) => {
    const { text:value, mode } = frame;
    const reduceNow = () => document.documentElement.classList.contains('reduce-motion') || window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    // Speed "Off" sets --anim to 0: like reduce motion, the light holds still (a steady glow).
    const anim = Number.parseFloat(document.documentElement.style.getPropertyValue('--anim'));
    const still = reduceNow() || (Number.isFinite(anim) && anim === 0);
    const pulsing = !!frame.pulse && !frame.alarm && !still;
    const alarming = !!frame.alarm && !still;
    windowEl.classList.toggle('led-pulse', pulsing);
    windowEl.classList.toggle('led-alarm', alarming);
    // A steady state word (WAIT) wears its own dim ink, not a blinking attention cue.
    windowEl.classList.toggle('led-ambient', !!frame.ambient);
    led.classList.toggle('led-ambient', !!frame.ambient);
    // The blink dims the bloom too, which sits outside the window, so the class rides on #smart-led.
    led.classList.toggle('led-alarm', alarming);
    // The pulse/alarm is the display's own glass now (the baked hot layer inside the window).
    // The keys never animate, so the panel carries no beat class of its own.
    panel.dataset.ledMode = mode;
    // ONE light contract: the root publishes the tone once, and every CSS consumer follows.
    // `publishLight` writes only when the tone changes (the bloom never changes per frame).
    publishDisplayLight(mode);
    // Same flag drives LED alarm + board cue blinks (piles / hand / bloom).
    document.documentElement.classList.toggle('idle-urgency', !!frame.alarm);
    if (value === lastText && mode === lastMode && !!frame.compact === lastCompact && frame.motif === lastMotif && frame.flash === lastFlash) return;
    const previous = lastText;
    const animated = !still;
    const scoreTick = animated && !document.hidden && mode === 'score' && lastMode === 'score' && previous.length === value.length
      // The digit-by-digit tick maps glyph columns with the FULL-SIZE advance, so it only applies to a
      // score that fits the glass (a shrunk static readout, see `fit`, has a different pitch).
      && ledMessageWidth(previous) <= windowEl.clientWidth - 2;
    const animateReel = previous && animated && !document.hidden && !scoreTick;
    settleReel();
    window.clearInterval(motifTimer);
    let old: HTMLCanvasElement | null = null;
    if (animateReel || scoreTick) {
      old = document.createElement('canvas'); old.className = 'led-reel-old';
      old.width = cells.width; old.height = cells.height;
      old.getContext('2d')?.drawImage(cells,0,0);
      old.style.cssText = `position:absolute;width:${cells.style.width};height:26px;left:${cells.classList.contains('scrolling') ? '0' : '50%'};top:50%;transform:translate(${cells.classList.contains('scrolling') ? '0' : '-50%'},-50%);pointer-events:none`;
      if (scoreTick) {
        const ctx = old.getContext('2d');
        const dpr = old.width / ledMessageWidth(previous);
        for (let i = 0; i < previous.length; i++) if (previous[i] === value[i])
          ctx?.clearRect(i * LED_ADVANCE * dpr,0,LED_ADVANCE * dpr,old.height);
      }
      windowEl.append(old);
    }
    lastText = value; lastMode = mode; lastCompact = !!frame.compact; lastMotif = frame.motif; lastFlash = frame.flash;
    text.textContent = value; led.title = value; led.dataset.mode = mode;
    cells.classList.remove('scrolling');
    led.style.setProperty('--led-bloom-pad', `${BLOOM_PAD}px`);
    requestAnimationFrame(() => {
      if (value !== lastText || mode !== lastMode || !!frame.compact !== lastCompact || frame.motif !== lastMotif || frame.flash !== lastFlash) { old?.remove(); return; }
      const reduced = reduceNow();
      // A recognised caption/banner gets its short token even with motion on; other copy keeps its scroll.
      const token = ledToken(value);
      // A word that does not fit SCROLLS (owner, 2026-11-12): with motion on, a compact readout keeps its
      // designed shorthand or shows the whole message, and the marquee below runs on width alone.
      const shown = token ?? (reduced ? ledStaticMessage(value) : frame.compact ? ledCompactMessage(value) : value);
      const scrolling = animated && !frame.motif && mode !== 'score' && ledMessageWidth(shown) > windowEl.clientWidth - 2;
      // THE STILL PATH NEVER CUTS: with motion off (Reduce Motion, Speed Off) there is no marquee, so a
      // readout one or two glyphs wider than the glass (REPLAY, CANCEL) is shrunk to fit instead of
      // losing its first and last columns. No effect on anything that already fits.
      const fit = !scrolling && !frame.motif ? ledFitScale(shown, windowEl.clientWidth) : 1;
      if (frame.motif) {
        const frames = ledMotifFrames(frame.motif);
        // Bake the whole small set ONCE: the 11 fps loop only swaps finished pictures.
        const bloomFrames = frames.map(picture => ledBloomSprite(picture,false,mode));
        const hotFrames = frames.map(picture => ledHotSprite(picture,false,mode));
        const first = bloomFrames.find(Boolean);
        if (first) {
          bloomEl.width = first.canvas.width; bloomEl.height = first.canvas.height;
          bloomEl.style.width = `${first.width}px`; bloomEl.style.height = `${first.height}px`;
        }
        // Contexts are looked up once per motif, not once per 11 fps frame.
        const hotCtx = hot.getContext('2d');
        const bloomCtx = bloomEl.getContext('2d');
        let index = 0;
        // A picture (led-art.ts) plays once and stops on its last frame; the small motifs loop.
        const once = ledMotifOnce(frame.motif);
        const paint = () => {
          if (once && index >= frames.length) { window.clearInterval(motifTimer); motifTimer = 0; motifPaint = null; return; }
          const at = index++ % frames.length;
          drawLedCells(cells,frames[at]!,false,mode);
          const hotFrame = hotFrames[at];
          if (hotFrame) {
            if (hot.width !== hotFrame.canvas.width || hot.height !== hotFrame.canvas.height) { hot.width = hotFrame.canvas.width; hot.height = hotFrame.canvas.height; }
            hot.style.width = `${hotFrame.width}px`; hot.style.height = `${hotFrame.height}px`;
            hotCtx?.clearRect(0,0,hot.width,hot.height);
            hotCtx?.drawImage(hotFrame.canvas,0,0);
          }
          const bloomFrame = bloomFrames[at];
          if (bloomFrame) {
            if (bloomEl.width !== bloomFrame.canvas.width || bloomEl.height !== bloomFrame.canvas.height) { bloomEl.width = bloomFrame.canvas.width; bloomEl.height = bloomFrame.canvas.height; }
            bloomEl.style.width = `${bloomFrame.width}px`; bloomEl.style.height = `${bloomFrame.height}px`;
            bloomCtx?.clearRect(0,0,bloomEl.width,bloomEl.height);
            bloomCtx?.drawImage(bloomFrame.canvas,0,0);
          }
        };
        motifPaint = paint;
        paint();
        window.clearInterval(motifTimer);
        // Not while the page is hidden: the motif is an 11 fps canvas repaint and a phone in a
        // pocket has nobody looking at it (the same rule world-view.ts follows for its 12 s poll).
        motifTimer = document.hidden ? 0 : window.setInterval(paint,88);
      } else {
        motifPaint = null;
        // Baked for the WINDOW while it scrolls: one period plus the glass, never the message
        // three times over. The bloom also needs the light of the dots just outside the glass
        // (its falloff reaches ~BLOOM_PAD past the bezel), so its strip carries that margin.
        const span = scrolling ? ledMarqueeSpan(shown, windowEl.clientWidth) : undefined;
        drawLedCells(cells,shown,scrolling,mode,fit,span);
        // One bake per message: the bloom and the brightness layer come from those same dots.
        drawLedHot(hot,shown,scrolling,mode,fit,span);
        drawLedBloom(bloomEl,shown,scrolling,mode,fit,span === undefined ? undefined : span + 2 * BLOOM_PAD);
      }
      bloomEl.classList.toggle('scrolling', scrolling);
      windowEl.classList.toggle('scrolling', scrolling);
      window.clearTimeout(flashTimer);
      windowEl.classList.remove('led-flash-cut','led-flash-bloom');
      if (frame.flash && animated) {
        void windowEl.offsetWidth; // restart the one-shot accent
        windowEl.classList.add(frame.flash === 'bloom' ? 'led-flash-bloom' : 'led-flash-cut');
        // A flash is one capped breath (LIGHT_CAPS.flashMs), never a brightness filter.
        flashTimer = window.setTimeout(() => windowEl.classList.remove('led-flash-cut','led-flash-bloom'), LIGHT_CAPS.flashMs);
      }
      if (scrolling) {
        const travel = ledMarqueeTravel(shown);
        // The bloom is the same baked strip, so it travels the same distance for the same time.
        for (const target of [cells,led]) {
          target.style.setProperty('--led-travel',`${travel}px`);
          // 56 px/s: a touch faster than the old 42, still a sentence you can read once. The
          // 3.2 s floor keeps a short scroll from crawling.
          target.style.setProperty('--led-duration',`${Math.max(3.2,travel/56).toFixed(1)}s`);
        }
        cells.classList.add('scrolling');
      }
      if (old && old.isConnected) {
        // The frame may have queued before visibility/reduced motion changed. Paint the final
        // glyphs above, then leave no new reel animation running in a hidden page.
        if(document.hidden||reduced){old.remove();return;}
        if (scoreTick) {
          const tick = old.animate([{translate:'0 0',opacity:1},{translate:'0 2px',opacity:0}],{duration:180,easing:'ease-out'});
          reel = [tick]; tick.onfinish = () => old?.remove();
        } else {
          const duration = 190;
          const ease = 'cubic-bezier(.2,.7,.2,1)';
          const outgoing = old.animate([{translate:'0 0',opacity:1},{translate:'0 26px',opacity:0}],{duration,easing:ease});
          const incoming = cells.animate([{translate:'0 -26px',opacity:0},{translate:'0 0',opacity:1}],{duration,easing:ease});
          reel = [outgoing,incoming]; outgoing.onfinish = () => old?.remove();
        }
      }
    });
  };
  // The motif animation (an 11 fps canvas repaint) stops with the page: nothing is looking at it,
  // and a phone in a pocket must not keep painting the LED cells.
  // The display's CSS animations (the marquee, the blink) are paused too — a composited animation
  // is invisible but still costs the compositor a tick and the GPU a frame, so the screen, not
  // just the painter, is why the gate exists. Paused, not cancelled: the phase survives.
  const applyVisibilityGate = () => {
    document.documentElement.classList.toggle('led-hidden', document.hidden);
  };
  applyVisibilityGate();
  document.addEventListener('visibilitychange', () => {
    applyVisibilityGate();
    window.clearInterval(motifTimer);
    motifTimer = 0;
    if (document.hidden) {settleReel();return;}
    if (motifPaint) {
      motifPaint();
      motifTimer = window.setInterval(motifPaint, 88);
    }
  });
  // Hold times follow Speed (--anim); skip/0 floors inside DisplayMachine.
  const machine = new DisplayMachine(setText, () => {
    const raw = Number.parseFloat(document.documentElement.style.getPropertyValue('--anim'));
    return Number.isFinite(raw) ? raw : 1;
  });
  const phaseMessage = () => signPhaseWord(document.documentElement.dataset);
  machine.reset(phaseMessage());
  publishDisplayLight('amber');
  // The cadence the blink really runs, written once as a contract for the display suite: ON for
  // the rest of the beat, OFF for LIGHT_CAPS.alarmOffMs, 1 Hz in total.
  led.dataset.alarmOn = String(LIGHT_CAPS.alarmMs - LIGHT_CAPS.alarmOffMs);
  led.dataset.alarmOff = String(LIGHT_CAPS.alarmOffMs);
  const refreshMessage = () => machine.phase(phaseMessage());
  const flash = (value: string, ms = 1900) => machine.event({message:value.toUpperCase(),priority:30,duration:ms});
  const collect = (): Action[] => {
    const buttons = [...moves.querySelectorAll<HTMLButtonElement>('button')];
    const items = buttons.filter(button => !button.disabled && !button.matches('[data-kind],.bloom-toggle'));
    if (document.getElementById('tool-skip')?.hidden === false) {
      const skip = document.getElementById('tool-skip') as HTMLButtonElement;
      items.push(skip);
    }
    const camera = document.querySelector<HTMLButtonElement>('.cam-whole');
    if (camera && !camera.hidden) items.push(camera);
    // Not in Blitz: the "?" is not part of a timed mode (see blitzMatchOn).
    if (!blitzMatchOn() && options.guide?.available()) items.push(guideSource);
    if (document.getElementById('confirm')?.hidden === false) {
      items.push(document.getElementById('confirm-play') as HTMLButtonElement,document.getElementById('confirm-cancel') as HTMLButtonElement);
    }
    return items.filter(button => !button.closest('[hidden]') || button.closest('.bloom-options'))
      .map((button,index) => {
        const kind = button === guideSource ? 'guide' : button.matches('.cam-whole') ? button.textContent?.trim() === 'Back to play' ? 'back' : 'whole'
          : button.id === 'tool-skip' ? 'skip' : button.id === 'confirm-play' ? 'confirm' : button.id === 'confirm-cancel' ? 'cancel' : actionKind(button);
        const label = button === guideSource ? options.guide!.label : button.getAttribute('aria-label') || button.title || button.textContent?.trim() || kind;
        const key = `${kind}:${button.dataset.kind ?? ''}:${label}`;
        // "?" always comes last: the key keeps any real move and "?" waits in the menu beside it.
        return { key,label,icon:kind,priority:(button === guideSource ? 99 : button.id === 'tool-skip' ? -2 : priority[kind] ?? 9)+index/100,source:button };
      }).sort((a,b)=>a.priority-b.priority);
  };
  const renderSelector = () => {
    selector.replaceChildren(...current.map(item => {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role','menuitem');
      b.dataset.action = item.key; b.setAttribute('aria-label',item.label); b.title = item.label;
      if (item.icon === 'guide') b.setAttribute('aria-pressed', String(!!options.guide?.on()));
      const combination = item.icon === 'bloom' ? item.source.querySelector('.futa04-combination') : null;
      if (combination) b.append(combination.cloneNode(true)); else b.innerHTML = svg(item.icon);
      const label = document.createElement('span'); label.className = 'smart-action-label'; label.textContent = item.label; b.append(label);
      b.addEventListener('click', () => { close(); current.find(a=>a.key===item.key)?.source.click(); });
      return b;
    }));
  };
  context.addEventListener('click', () => {
    if (current.length === 1) { current[0]!.source.click(); return; }
    if (current.length < 2) return;
    const opening = selector.hidden;
    if (opening) { selector.hidden = false; context.setAttribute('aria-expanded','true'); selector.querySelector<HTMLButtonElement>('button')?.focus(); }
    else close();
  });
  const activateBloom = (source: HTMLButtonElement | undefined, cardId?: number) => {
    if (!source) return;
    if (cardId != null && Number.isFinite(cardId)) source.dataset.bloomCard = String(cardId);
    else delete source.dataset.bloomCard;
    source.click();
  };
  bloomButton.addEventListener('click', (event) => {
    const mini = (event.target as Element | null)?.closest?.('.futa04-mini-card') as HTMLElement | null;
    const cardId = mini ? Number(mini.dataset.card) : NaN;
    const picked = Number.isFinite(cardId) ? cardId : undefined;
    // One recipe: tap the face (or a mini-card) to start; mini-card sets tile one.
    if (bloomSources.length === 1) { activateBloom(bloomSources[0], picked); return; }
    if (bloomSources.length < 2) return;
    // Several recipes: any face tap opens the drawer. Mini-card → tile-one lives on the menu items.
    const opening = bloomSelector.hidden;
    if (opening) { bloomSelector.hidden = false; bloomButton.setAttribute('aria-expanded','true'); bloomSelector.querySelector<HTMLButtonElement>('button')?.focus(); }
    else closeBloom();
  });
  bloomSelector.addEventListener('click', (event) => {
    const mini = (event.target as Element | null)?.closest?.('.futa04-mini-card') as HTMLElement | null;
    if (!mini) return;
    const choice = mini.closest('button');
    if (!choice || !bloomSelector.contains(choice)) return;
    const index = [...bloomSelector.querySelectorAll(':scope > button')].indexOf(choice);
    const cardId = Number(mini.dataset.card);
    event.preventDefault();
    event.stopPropagation();
    closeBloom();
    activateBloom(bloomSources[index], Number.isFinite(cardId) ? cardId : undefined);
  }, true);
  document.addEventListener('pointerdown', event => {
    machine.interact();
    if (!panel.contains(event.target as Node)) close();
    if (!bloom.contains(event.target as Node)) closeBloom();
  }, { capture:true });
  document.addEventListener('keydown', event => {
    machine.interact();
    if (event.isComposing || event.keyCode === 229 || event.key !== 'Escape') return;
    if (!bloomSelector.hidden) { event.preventDefault(); closeBloom(); bloomButton.focus(); }
    else if (!selector.hidden) { event.preventDefault(); close(); context.focus(); }
  });
  rail.addEventListener('futa04-noticechange', () => {
    const shown = rail.querySelector<HTMLElement>('[data-information-active="true"]');
    if (shown && rail.dataset.noticePriority === 'major') flash(shown.textContent?.trim() || 'ACTION',2200);
    else refreshMessage();
  });
  window.addEventListener('resize', () => { lastText = ''; machine.repaint(); });
  const api = { score: (you:number,opp:number) => machine.score(you,opp), sync() {
    const reduced = document.documentElement.classList.contains('reduce-motion') || window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    if (reduced !== lastReduced) { lastReduced = reduced; lastText = ''; machine.repaint(); }
    syncBloom();
    const next = collect();
    const phase = document.documentElement.dataset.step ?? '';
    const key = `${phase}:${next.map(a=>a.key).join('|')}:${options.guide?.on() ? 'lit' : ''}`;
    current = next;
    if (key !== signature) { close(); signature = key; renderSelector(); }
    const first = current[0];
    // Never hint SKIP — phaseMessage already owns SKIP?/THROW!/GROW!, and a SKIP hint
    // was lingering into the throw step after EndAct.
    if (lastPhase === phase && lastAction && first?.key !== lastAction) {
      const hint = first?.icon === 'clear' ? 'CLEAR' : first?.icon === 'reverse' ? 'FLIP'
        : first?.icon === 'cancel' ? heldMoveHint(phase, options.heldMove) : first?.icon === 'bloom' ? 'BLOOM' : '';
      if (hint) machine.hint(hint);
    }
    // THE STEADY WAIT (owner, 2026-11-20): while the opponent is thinking the sign keeps a still,
    // dim WAIT instead of a 1 s red flash followed by a blank face. It is a STATE, not an event:
    // an active action message still paints over it, and the Blitz clock is a separate display.
    machine.setAmbient(phase === 'opp' ? 'WAIT' : null);
    lastPhase = phase; lastAction = first?.key ?? '';
    context.innerHTML = svg(first?.icon ?? 'neutral'); context.disabled = !first;
    // The slot's current action, so CSS can light a key that is the move (e.g. Skip).
    context.dataset.action = first?.icon ?? '';
    // "?" on the key itself reads as pressed in while the guide lights this turn.
    if (first?.icon === 'guide') context.setAttribute('aria-pressed', String(!!options.guide?.on())); else context.removeAttribute('aria-pressed');
    context.setAttribute('aria-haspopup',current.length > 1 ? 'menu' : 'false');
    context.setAttribute('aria-label',first ? current.length > 1 ? `${first.label}. ${current.length} actions available` : first.label : phase === 'opp' ? ONLINE.statusTheirTurn : 'No action available');
    context.title = context.getAttribute('aria-label') ?? '';
    for (const b of moves.querySelectorAll<HTMLButtonElement>('button')) b.tabIndex = -1;
    refreshMessage();
  }, flash, hint: (value:string) => machine.hint(value), event: (event:DisplayEvent) => machine.event(event),
    /**
     * The display is showing the OPPONENT's replayed turn: dim the glass so it reads as not
     * yours. A state, toggled by its owner (main's `theirsDim`); one small class, no inline
     * style, so nothing here can leak a stuck dim past the drain that clears it.
     */
    dim: (on: boolean) => { panel.classList.toggle('led-theirs', on); },
    /**
     * Hold a drag word (DRAW/PLACE/THROW/BLOOM/MEGA) on the sign; null clears it. Never FAST.
     * `immediate` bypasses the display dwell for a word that announces a STATE (the replay's
     * REPLAY sign), so the sign is up on the frame the board starts moving.
     */
    led: (word:string|null, opts?: { immediate?: boolean }) => {
      // A lesson's action line ("TAP LIT TILE") reads "CLICK LIT TILE" on a computer (logic/mouse-words.ts).
      if (word) machine.hold(say(word), word === 'THROW' ? 'red' : word === 'BLOOM' || word === 'MEGA' || word === 'BLAST' ? 'green' : 'amber', opts);
      else machine.release();
    },
    reset: (you=0,opp=0) => machine.reset(phaseMessage(),you,opp),
    personality: (gamesPlayed: number) => machine.setPersonality(gamesPlayed),
    /** A lesson message is on screen: the sign keeps the score and real results only. */
    quiet: (on: boolean) => machine.setQuiet(on),
    /** Hold the score on the sign while a lesson points at it; false lets it go. */
    holdScore: (on: boolean) => { if (on) machine.holdScore(); else machine.release(); } };
  /**
   * A Blitz match started or ended: the context key's item list changed (the "?" comes back when the
   * match is over). The clock publishes this on `window` (logic/blitz-clock-event.ts — the same signal
   * the achievement line hears), so the key is right on that frame instead of on the next board paint.
   */
  window.addEventListener(BLITZ_CLOCK_EVENT, () => api.sync());
  return api;
}
