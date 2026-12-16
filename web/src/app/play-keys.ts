// Mouse-and-keyboard play (2026-12-16). The cockpit's controls, each with the letter that presses it.
// match-keys.ts listens through playKeyAction; labelPlayKeys tells the browser and screen readers
// (aria-keyshortcuts) so the keys are discoverable without a tooltip on every control.

export type PlayKeyAction = 'deck' | 'discard' | 'undo' | 'sort' | 'intel' | 'howto';

export const PLAY_KEYS: readonly { action: PlayKeyAction; keys: readonly string[]; selector: string }[] = [
  { action: 'deck', keys: ['D'], selector: '#deck' },
  { action: 'discard', keys: ['T'], selector: '#discard' },
  { action: 'undo', keys: ['U', 'Z'], selector: '#tool-undo' },
  { action: 'sort', keys: ['S'], selector: '#hand-sort' },
  { action: 'intel', keys: ['I'], selector: '#futa04-help-button' },
  // How to play: the pause menu's Rules key, pressed straight from the match (desktop pass D3).
  { action: 'howto', keys: ['H', '?'], selector: '#gm-howto' },
];

const BY_KEY = new Map(PLAY_KEYS.flatMap((k) => k.keys.map((key) => [key.toLowerCase(), k.action] as const)));

/** The control a key presses, or null. Ctrl/Cmd/Alt chords stay the browser's (Ctrl+Z, Cmd+D...). */
export const playKeyAction = (e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): PlayKeyAction | null =>
  e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 ? null : BY_KEY.get(e.key.toLowerCase()) ?? null;

/** Press the control behind an action, if it is on screen and enabled. Returns whether it pressed. */
export const pressPlayKey = (action: PlayKeyAction, root: ParentNode = document): boolean => {
  const entry = PLAY_KEYS.find((k) => k.action === action);
  const el = entry ? root.querySelector<HTMLElement>(entry.selector) : null;
  if (!el || el.hidden || (el as HTMLButtonElement).disabled) return false;
  el.click();
  return true;
};

/**
 * Esc with nothing left to cancel opens the match menu, as the phone's Back already does
 * (platform/app-back.ts presses #hud-menu). Anything picked, pinned or inspected is cancelled first.
 */
export const escapeOpensMenu = (s: {
  sel: { card: unknown; hex: unknown; kind: unknown };
  bloomPick: readonly unknown[];
  inspectKey: unknown;
  cardPinned: boolean;
}): boolean => s.sel.card == null && s.sel.hex == null && s.sel.kind == null && !s.bloomPick.length && s.inspectKey == null && !s.cardPinned;

/** The match menu key and the key that opens it from the keyboard. */
const MENU_KEY = { selector: '#hud-menu', keys: ['Escape'] } as const;

/** Announce each control's keys (aria-keyshortcuts). Cards 1-9 are numbered by the hand itself. */
export const labelPlayKeys = (root: ParentNode = document): void => {
  for (const { keys, selector } of [...PLAY_KEYS, MENU_KEY]) root.querySelector(selector)?.setAttribute('aria-keyshortcuts', keys.join(' '));
};
