// CONTENT STUDIO — the page's choice keys and switches, in the GAME'S OWN controls (owner, 2026-12-09:
// "reusing systems, buttons, dark glass etc from the actual game"). A choice is the game's segmented
// control (`.seg` / `.seg-btn` / `.on`, the Settings sheet's), a switch is the Settings sheet's row
// (`.row.switch-row` with its checkbox switch). Only their placement is the studio's (studio.css).

/** A row of choice keys that reads like a `<select>`: `value`, `disabled` and a change listener. */
export type Choice = {
  readonly el: HTMLElement;
  value: string;
  disabled: boolean;
  onChange: (fn: () => void) => void;
};

export type ChoiceOption = { value: string; text: string; title?: string };
/** Dresses one key after it is built (the format cards wear a game card's face: format-cards.ts). */
export type Dress = (key: HTMLButtonElement, option: ChoiceOption) => void;

/**
 * One radiogroup of keys. The keyboard works as a radiogroup does: one tab stop, the arrow keys
 * move the choice. `label` is its accessible name (the page's tests and screen readers find it so).
 */
export const choice = (label: string, options: readonly ChoiceOption[], initial: string, cls = '', dress?: Dress): Choice => {
  const el = document.createElement('div');
  el.className = `seg st-seg ${cls}`.trim();
  el.setAttribute('role', 'radiogroup');
  el.setAttribute('aria-label', label);
  const listeners: (() => void)[] = [];
  let value = options.some((o) => o.value === initial) ? initial : options[0]!.value;
  let disabled = false;
  const keys = options.map((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-btn st-seg-btn';
    b.setAttribute('role', 'radio');
    b.dataset.value = o.value;
    b.textContent = o.text;
    if (o.title) b.title = o.title;
    dress?.(b, o);
    b.addEventListener('click', () => pick(o.value, true));
    b.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const at = options.findIndex((x) => x.value === value);
      const next = options[(at + step + options.length) % options.length]!.value;
      pick(next, true);
      keys.find((k) => k.dataset.value === next)?.focus();
    });
    el.append(b);
    return b;
  });
  const paint = (): void => {
    for (const k of keys) {
      const on = k.dataset.value === value;
      k.classList.toggle('on', on);
      k.setAttribute('aria-checked', String(on));
      k.tabIndex = on ? 0 : -1;
      k.disabled = disabled;
    }
    el.classList.toggle('st-off', disabled);
    el.setAttribute('aria-disabled', String(disabled));
  };
  const pick = (next: string, fromUser: boolean): void => {
    if (disabled && fromUser) return;
    if (!options.some((o) => o.value === next)) return;
    const changed = next !== value;
    value = next;
    paint();
    if (changed && fromUser) for (const fn of listeners) fn();
  };
  paint();
  return {
    el,
    get value() {
      return value;
    },
    set value(next: string) {
      pick(next, false);
    },
    get disabled() {
      return disabled;
    },
    set disabled(on: boolean) {
      disabled = on;
      paint();
    },
    onChange: (fn) => {
      listeners.push(fn);
    },
  };
};

/** One switch row, the Settings sheet's: words on the left (and a quiet line under them), the switch right. */
export const toggle = (text: string, hint: string, checked: boolean): { row: HTMLLabelElement; input: HTMLInputElement } => {
  const row = document.createElement('label');
  row.className = 'row switch-row st-switch';
  const words = document.createElement('span');
  words.className = 'st-switch-words';
  const name = document.createElement('span');
  name.className = 'st-switch-name';
  name.textContent = text;
  const quiet = document.createElement('small');
  quiet.className = 'st-switch-hint';
  quiet.textContent = hint;
  words.append(name, quiet);
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  row.append(words, input);
  return { row, input };
};
