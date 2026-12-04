// Starting a Bloom (v0.7): whether a fine pointer is in use, `drawCombo` (the picked Bloom while
// painting is possible, worked out once per position and selection), which end a tapped card starts
// from, and `beginBloomKind` (entering a Bloom recipe). Moved out of main.ts unchanged and mounted
// where it used to run. `app` carries main.ts's functions and getters (setters where these write) for
// its live state; nothing here keeps a copy.
import { IS_FUTA04 } from '../channel.js';
import { comboFor, naturalBloomStart, paintEnter } from '../logic/draw.js';
import type { Combo } from '../logic/draw.js';
import { kindCards } from '../logic/interaction.js';
import type { Session } from '../logic/session.js';
import type { BoardView } from '../ui/board.js';
import { HUMAN } from './shared.js';
import type { DrawUi } from './shared.js';

export type BloomStartHooks = {
  readonly blocking: () => boolean;
  bloomMenu: boolean;
  bloomPick: number[];
  readonly board: BoardView;
  draw: DrawUi;
  readonly DRAW0: DrawUi;
  readonly myTurn: () => boolean;
  readonly session: Session | null;
};

export function mountBloomStart(app: BloomStartHooks) {
  const {
    blocking, board, DRAW0, myTurn,
  } = app;

  const finePointer = () => typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;

  /** The picked Bloom while painting is possible (my Grow step, a Bloom picked), else null. */
  let comboMemo: { state: unknown; sel: unknown; combo: Combo | null } | null = null;
  function drawCombo(): Combo | null {
    if (!app.session || !myTurn() || blocking() || app.session.view.phase !== 'ACT') return null;
    // worked out once per position and selection, not on every pointer move
    if (comboMemo?.state !== app.session.state || comboMemo.sel !== app.session.sel) comboMemo = { state: app.session.state, sel: app.session.sel, combo: comboFor(app.session.view, app.session.legal, app.session.sel) };
    return comboMemo.combo;
  }

  /** Reverse so a tapped high-end card becomes the first painted bloom tile. */
  function bloomReverseForCard(combo: Combo, cardId: number | null): boolean {
    if (!combo.run || cardId == null || !app.session) return false;
    const card = app.session.view.hand.find((c) => c.id === cardId);
    if (!card) return false;
    const low = combo.ranks[0]!;
    const high = combo.ranks[combo.n - 1]!;
    return card.rank === high && card.rank !== low;
  }

  /**
   * Enter a Bloom recipe. Futa04 never pre-plants: empty shape + lit legal starts; the player
   * places the first tile (then draw / endpoint / 1-by-1). Classic still plants the natural
   * first hex. When `cardId` is the high end of a run, paint highest-first so that card is tile one.
   */
  function beginBloomKind(kind: string, cardId: number | null = null): boolean {
    if (!app.session || !kind.startsWith('bloom-') || kind.startsWith('bloom-mega-')) return false;
    app.bloomMenu = false;
    app.bloomPick = [];
    app.session.preset(null);
    const card = cardId ?? kindCards(kind)[0] ?? null;
    app.session.sel = { card, hex: null, kind, option: 0 };
    comboMemo = null;
    const combo = comboFor(app.session.view, app.session.legal, app.session.sel);
    const reverse = combo ? bloomReverseForCard(combo, card) : false;
    app.draw = { ...DRAW0, reverse };
    board.ghost(null);
    if (!combo) return true;
    // Futa04: recipe entry leaves an empty shape; starts light via drawNext([], …).
    if (IS_FUTA04) return true;
    const start = naturalBloomStart(combo, board.rootKey(HUMAN), reverse);
    if (start) {
      const planted = paintEnter(combo, [], start, reverse);
      app.draw = { ...DRAW0, reverse, shape: planted, autoStart: planted.length === 1 };
    }
    return true;
  }
  return { finePointer, drawCombo, beginBloomKind };
}
