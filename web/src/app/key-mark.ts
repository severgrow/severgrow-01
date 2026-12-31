// THE KEYBOARD'S MARK (owner, 2026-12-31, on the circle round the pause window's close key: "what for is
// the circle? I don't like it"). The mark says which key Enter would press. It belongs to somebody walking
// the keys with Tab or the arrows, and to nobody else: Esc, a click or a tap opens a window whose
// first key holds the focus in silence. The first Tab or arrow shows it, the next click or tap hides it.
//   - A field keeps its own mark: you must see where you type.
//   - In a match the arrows are the board's, so they do not count there. Tab always does.
//   - Without this module the mark stays on, the safe way round.
// Cost: two listeners; the page's class changes only when the player changes hands.
import './key-mark.css';

type KeyLike = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean };

/** Does this key press walk from key to key? */
export const walksKeys = (e: KeyLike, inMatch: boolean): boolean =>
  !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'Tab' || (!inMatch && /^Arrow(Left|Right|Up|Down)$/.test(e.key)));

export const mountKeyMark = (hooks: { /** A match (or its result) is on screen. */ inMatch(): boolean }): void => {
  const page = document.documentElement.classList;
  let quiet = true;
  page.add('keys-quiet');
  const set = (next: boolean): void => {
    if (next === quiet) return;
    quiet = next;
    page.toggle('keys-quiet', next);
  };
  window.addEventListener('keydown', (e) => { if (walksKeys(e, hooks.inMatch())) set(false); }, true);
  window.addEventListener('pointerdown', () => set(true), { capture: true, passive: true });
};
