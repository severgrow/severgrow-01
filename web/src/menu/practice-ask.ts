// AN UNFINISHED GAME IS NEVER THROWN AWAY UNASKED (2026-12-30; the owner's 2026-10-19 rule for levels, now for
// Practice, Blitz and Face Down, which share one save). A phone that drops the page mid-game leaves the save on the
// device; before this there was no way back to it, and the next Practice key quietly ended it and its streak.
// The key asks: continue that game, or start the one tapped. With nothing unfinished a key starts at once.
import { isFaceDown } from '../../../src/facedown/index.js';
import { PRACTICE_ASK } from '../../../src/strings.js';
import { difficultyById } from '../logic/difficulty.js';
import { SAVE_KEY, decodeSave } from '../logic/persist.js';

const HUMAN = 0;
/** The second tap of a double tap can land on "New … game" (a computer, a phone held sideways): too soon to be an answer. */
const SECOND_TAP_MS = 450;
export type UnfinishedGame = { readonly kind: 'practice' | 'facedown'; readonly name: string };

/** A tier as it is written in a sentence. `pro` is the Blitz key's own id (blitz/practice.ts). */
export const tierName = (id: string | undefined): string | null => {
  const label = id === 'pro' ? PRACTICE_ASK.blitz : id ? difficultyById(id)?.label : undefined;
  return label ? label.charAt(0) + label.slice(1).toLowerCase() : null;
};

/** The unfinished game in the save, once the player has made a move in it. */
export const unfinishedGame = (raw: string | null): UnfinishedGame | null => {
  const saved = decodeSave<{ tutorial?: unknown }>(raw);
  if (!saved || saved.state.phase === 'GAME_OVER' || saved.coach?.tutorial) return null;
  if (!(saved.state.history ?? []).some((e) => 'player' in e && e.player === HUMAN)) return null;
  if (isFaceDown(saved.state)) return { kind: 'facedown', name: PRACTICE_ASK.faceDown };
  return { kind: 'practice', name: tierName(saved.blitz ? 'pro' : saved.difficulty) ?? PRACTICE_ASK.practice };
};

/** Face Down's own key goes straight back into its own game (face-down/index.ts). */
export const asksFor = (key: UnfinishedGame['kind'], saved: UnfinishedGame | null): boolean =>
  saved !== null && !(key === 'facedown' && saved.kind === 'facedown');

export type PracticeAskHooks = {
  readonly store: { get: (key: string) => string | null };
  readonly sheet: (id: string | null) => void;
  /** Back into the saved game. */
  readonly resume: () => void;
};

export const mountPracticeAsk = (hooks: PracticeAskHooks): void => {
  const $ = (id: string) => document.getElementById(id)!;
  let tapped: HTMLElement | null = null, sure = false, askedAt = 0;
  // Before the key's own handler: the question comes first, and "start" is that same tap let through.
  document.addEventListener('click', (e) => {
    const key = (e.target as Element | null)?.closest?.<HTMLElement>('#level-grid .difficulty-tile, #menu-face-down');
    if (!key || sure) return;
    const saved = unfinishedGame(hooks.store.get(SAVE_KEY));
    if (!asksFor(key.id === 'menu-face-down' ? 'facedown' : 'practice', saved)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    tapped = key;
    askedAt = e.timeStamp;
    $('psa-title').textContent = PRACTICE_ASK.title(saved!.name);
    $('psa-body').textContent = PRACTICE_ASK.body;
    $('psa-resume').textContent = PRACTICE_ASK.resume(saved!.name);
    $('psa-start').textContent = PRACTICE_ASK.start(tierName(key.dataset.difficulty) ?? PRACTICE_ASK.faceDown);
    hooks.sheet('sheet-practice-ask');
    $('psa-resume').focus();
  }, true);
  $('psa-resume').addEventListener('click', () => { hooks.sheet(null); hooks.resume(); });
  $('psa-start').addEventListener('click', (e) => {
    // (`detail`: the browser itself says this is the second half of a double click, however late a slow machine brings it)
    if (e.detail > 1 || e.timeStamp - askedAt < SECOND_TAP_MS) return;
    hooks.sheet(null);
    sure = true;
    try { tapped?.click(); } finally { sure = false; }
  });
};
