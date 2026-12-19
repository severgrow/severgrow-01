// ONE COUNTER FOR THE WHOLE GAME (owner, 2026-12-13, detail 7 of the "Eight details").
//
// The pile counter in a match is a rolling mechanical drum (player/pile-meter.ts). The Seeds
// balance just swapped its text. This is the same drum for any number in running text: each digit
// sits in its own small window; when the number changes, only the wheels whose digit changed turn,
// the lowest first and each carry wheel a beat later. It rolls ONE face (from the old digit to the
// new), never a spin through every number between, so a big change costs the same as a small one.
//
// Cost: nothing at rest (plain text in windows). A change runs one short transform animation per
// changed wheel, then puts the plain digit back. No layout is read; hidden pages and reduce motion
// get the new number at once.

/** The drum's beat, shared with the pile counter: a wheel's turn, a carry wheel's turn and its lateness. */
export const DRUM = Object.freeze({ ms: 620, carryMs: 720, carryDelay: 95, ease: 'cubic-bezier(.23,.55,.35,1)' });

export interface DrumTurn { index: number; from: string; to: string; delay: number; duration: number }

const digitsOf = (value: number): string[] => String(Math.max(0, Math.floor(Number.isFinite(value) ? value : 0))).split('');

/** What a change from `previous` to `next` does: the digits to show and the wheels that turn, lowest first. */
export const drumPlan = (previous: number, next: number): { faces: string[]; turns: DrumTurn[]; decreasing: boolean } => {
  const faces = digitsOf(next);
  const before = digitsOf(previous);
  const old = (index: number): string => before[index - (faces.length - before.length)] ?? '';
  const turns: DrumTurn[] = [];
  for (let index = faces.length - 1; index >= 0; index--) {
    if (old(index) === faces[index]) continue;
    const beat = Math.min(turns.length, 4); // a long number never waits on its highest wheel
    turns.push({ index, from: old(index), to: faces[index]!, delay: beat * DRUM.carryDelay, duration: beat === 0 ? DRUM.ms : DRUM.carryMs });
  }
  return { faces, turns, decreasing: digitsOf(next).join('') !== digitsOf(previous).join('') && Math.floor(next) < Math.floor(previous) };
};

// The digits are DRAWN (generated content from data-digit), and the number itself is one plain text
// node kept beside them for screen readers. So the element's text is always exactly the number
// ("128"), never "1" "2" "8" or, halfway through a roll, the old and new digits run together.
// That spoken copy is placed OUT of the row (absolute, clipped): as an in-flow box of zero height it
// was the drum's first child, and WebKit took the whole number's baseline from it, lifting the digits
// a full line above the word beside them (owner screenshot, iPhone, 2026-12-19: "9678" over "SEEDS").
const COUNTER_DRUM_CSS = `
.count-drum { position:relative; display:inline-flex; align-items:baseline; font-variant-numeric:tabular-nums; }
.count-drum-window { position:relative; display:block; overflow:hidden; overflow:clip; }
.count-drum-face { display:block; text-align:center; min-width:1ch; }
.count-drum-face::before { content:attr(data-digit); }
.count-drum-window.is-turning > .count-drum-face { opacity:0; }
.count-drum-drum { position:absolute; top:0; left:0; width:100%; height:200%; }
.count-drum-drum > .count-drum-face { height:50%; }
.count-drum-sr { position:absolute; top:0; left:0; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
`;

const running = new WeakMap<HTMLElement, Animation>();
const shown = new WeakMap<HTMLElement, number>();

const face = (digit: string): HTMLSpanElement => {
  const el = document.createElement('span');
  el.className = 'count-drum-face';
  // A blank face still holds the line: a wheel that rolls in from nothing keeps the row's height.
  el.dataset.digit = digit === '' ? String.fromCharCode(160) : digit;
  return el;
};

const still = (): boolean => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches
  || document.documentElement.classList.contains('reduce-motion');

/**
 * Show `value` in `host` as drum windows. The first call paints it plainly; a later call with another
 * value rolls the wheels that changed. Keep `host` (the same element) between calls: the roll is the
 * difference between two paints of one element. The element's text, and what a screen reader hears,
 * is always the plain number.
 */
export function renderCounterDrum(host: HTMLElement, value: number): void {
  if (!document.getElementById('count-drum-style')) {
    const style = document.createElement('style');
    style.id = 'count-drum-style';
    style.textContent = COUNTER_DRUM_CSS;
    document.head.append(style);
  }
  const next = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  const previous = shown.get(host);
  if (previous === next && host.classList.contains('count-drum')) return;
  shown.set(host, next);
  const plan = drumPlan(previous ?? next, next);
  const windows = [...host.querySelectorAll<HTMLElement>(':scope > .count-drum-window')];
  const sameWidth = host.classList.contains('count-drum') && windows.length === plan.faces.length;
  const spoken = host.querySelector<HTMLElement>(':scope > .count-drum-sr') ?? Object.assign(document.createElement('span'), { className: 'count-drum-sr' });
  spoken.textContent = String(next);
  if (!sameWidth) {
    for (const old of windows) running.get(old)?.cancel();
    host.classList.add('count-drum');
    host.replaceChildren(spoken, ...plan.faces.map((digit) => {
      const el = document.createElement('span');
      el.className = 'count-drum-window';
      el.setAttribute('aria-hidden', 'true');
      el.append(face(digit));
      return el;
    }));
  }
  const now = [...host.querySelectorAll<HTMLElement>(':scope > .count-drum-window')];
  const quiet = previous === undefined || still();
  for (const turn of plan.turns) {
    const window = now[turn.index]!;
    running.get(window)?.cancel();
    running.delete(window);
    window.classList.remove('is-turning');
    window.replaceChildren(face(turn.to));
    if (quiet) continue;
    const drum = document.createElement('span');
    drum.className = 'count-drum-drum';
    if (plan.decreasing) drum.append(face(turn.to), face(turn.from));
    else drum.append(face(turn.from), face(turn.to));
    window.classList.add('is-turning');
    window.append(drum);
    const start = plan.decreasing ? -50 : 0, end = plan.decreasing ? 0 : -50;
    const animation = drum.animate([
      { transform: `translateY(${start}%)`, offset: 0 },
      { transform: `translateY(${start + (end - start) * .83}%)`, offset: .73 },
      { transform: `translateY(calc(${end}% ${plan.decreasing ? '+' : '-'} .65px))`, offset: .93 },
      { transform: `translateY(${end}%)`, offset: 1 },
    ], { duration: turn.duration, delay: turn.delay, easing: DRUM.ease, fill: 'both' });
    running.set(window, animation);
    void animation.finished.then(() => {
      if (running.get(window) !== animation) return;
      running.delete(window);
      window.classList.remove('is-turning');
      drum.remove();
      animation.cancel();
    }).catch(() => {});
  }
}
