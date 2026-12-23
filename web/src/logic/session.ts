// One game as the page plays it: the engine state, what the player has picked, and
// a record of each turn. All moves go through here; it only plays legal moves, and
// a move can only be confirmed once.
import { IllegalActionError, apply, legalActions, newGame, viewFor } from '../../../src/engine/index.js';
import type { Action, Player, State, View } from '../../../src/engine/index.js';
import { buildSteps } from './anim.js';
import type { Step } from './anim.js';
import { EMPTY_SEL, pendingAction, sameMove, tapCard, tapHex, tapKind } from './interaction.js';
import type { Sel } from './interaction.js';

export type Played = { before: State; action: Action; after: State; steps: Step[] };


export class Session {
  sel: Sel = EMPTY_SEL;
  private turns: { player: Player; plays: Played[] }[] = [];
  /** States (and log lengths) before each take-back-able move of the player's current turn (see undo). */
  private undoStack: { state: State; n: number }[] = [];
  /** overhaul item 20: every play that cut tiles off (for "Replay the biggest cut") */
  private cuts: { n: number; played: Played }[] = [];
  private restoredOpponentTurn: Played[] | null = null;
  private cache: { state: State; view: View; legal: Action[] } | null = null;
  /**
   * Moves the page may offer, narrower than the engine's (a lesson does not offer a power before it
   * teaches it). Null: every legal move. Set once, before the first move.
   */
  allow: ((a: Action) => boolean) | null = null;
  /** Polish pass 3: a drawn line or clump waiting for Confirm (replaces the picked move while legal). */
  private drawn: Action | null = null;
  /**
   * A mode's own rule on what a move leads to (PACT's HOLD, /test only: web/src/pact-mode/). Null: the
   * engine's result stands. A changed result is final, and the log starts again from it.
   */
  rule: ((before: State, action: Action, after: State) => State | null) | null = null;

  /** Every action played in this game, from the start (the autosave keeps only this and the seed). */
  readonly log: Action[];

  constructor(
    public state: State,
    public readonly viewer: Player = 0,
    log: readonly Action[] = [],
    /** The set position the log starts from (null: the seed's own start); see `rebase`. */
    public base: State | null = null,
  ) {
    this.log = [...log];
  }

  private get memo() {
    if (this.cache?.state !== this.state) {
      const view = viewFor(this.state, this.viewer);
      const all = this.state.phase !== 'GAME_OVER' && this.state.actor === this.viewer ? legalActions(view) : [];
      const legal = this.allow ? all.filter(this.allow) : all;
      this.cache = { state: this.state, view, legal };
    }
    return this.cache;
  }
  /** What the player can see. */
  get view(): View {
    return this.memo.view;
  }
  /** The player's legal moves (empty when it is not their turn to act). */
  get legal(): Action[] {
    return this.memo.legal;
  }
  get pending(): Action | null {
    if (this.drawn && this.legal.some((a) => sameMove(this.view, a, this.drawn!))) return this.drawn;
    return this.legal.length ? pendingAction(this.view, this.legal, this.sel) : null;
  }

  /** A drawn placement to preview and confirm (null clears it). Only a legal move is kept. */
  preset(a: Action | null) {
    this.drawn = a && this.legal.some((x) => sameMove(this.view, x, a)) ? a : null;
  }
  get presetMove(): Action | null {
    return this.drawn;
  }

  tapCard(id: number) {
    this.drawn = null;
    this.sel = tapCard(this.view, this.legal, this.sel, id);
  }
  tapHex(key: string) {
    this.drawn = null;
    this.sel = tapHex(this.view, this.legal, this.sel, key);
  }
  tapKind(kind: string) {
    this.drawn = null;
    this.sel = tapKind(this.sel, kind);
  }
  cancel() {
    this.drawn = null;
    this.sel = EMPTY_SEL;
  }

  /** Plays the picked move. Returns null if nothing is picked (so a second tap does nothing). */
  confirm(): Played | null {
    const a = this.pending;
    return a ? this.play(a) : null;
  }

  /** Plays `action` for `who` (default: the player) if it is legal right now. */
  play(action: Action, who: Player = this.viewer, opts: { auto?: boolean } = {}): Played | null {
    const s = this.state;
    if (s.phase === 'GAME_OVER' || s.actor !== who) return null;
    const legal = who === this.viewer ? this.legal : legalActions(viewFor(s, who));
    const moveView = who === this.viewer ? this.view : viewFor(s, who);
    const enumerated=legal.some((a) => sameMove(moveView, a, action));
    // Five/six-card Blooms expose every recipe in the legal menu while the
    // exact player-painted tile assignment is validated on demand by apply.
    if (!enumerated && !(action.t==='Bloom' && action.cards.length>=5 && who===this.viewer)) return null;
    if (who === this.viewer && this.allow && !this.allow(action)) return null;
    let after:State;
    try { after=apply(s,action); }
    catch(error) { if (!enumerated && error instanceof IllegalActionError) return null; throw error; }
    const ruled = this.rule?.(s, action, after) ?? null;
    if (ruled) after = ruled;
    // Growing tiles, Strengthen, a Fruit card (and pressing "Throw a card") reveal nothing new, so the player
    // may take them back. A draw, a throw or any bot move makes everything before final.
    if (who === this.viewer && (action.t === 'Bloom' || action.t === 'MegaBomb' || action.t === 'Sprout' || action.t === 'PlayFruit' || action.t === 'EndAct')) {
      // An EndAct the APP plays on the player's behalf — skipping the optional Bloom to go to Throw
      // after the one Grow — is not a move the player made, so it must not become its own undo stop.
      // Without this, the first Undo after a Grow took back the app's jump to Throw while the board
      // still showed the Grow, so it looked like Undo did nothing at all (owner report, 2026-10-24).
      // A DELIBERATE "throw a card" still checkpoints normally, so that one stays undoable.
      if (!(opts.auto && action.t === 'EndAct')) this.undoStack.push({ state: s, n: this.log.length });
    } else this.undoStack = [];
    const played: Played = { before: s, action, after, steps: buildSteps(s, action, after, this.viewer) };
    this.record(played);
    this.log.push(action);
    if (ruled) this.rebase();
    return played;
  }

  /** The position moves on by `played`, whatever led to it. */
  private record(played: Played): void {
    const s = played.before;
    this.state = played.after;
    this.restoredOpponentTurn = null;
    this.sel = EMPTY_SEL;
    this.drawn = null;
    const last = this.turns.at(-1);
    if (last && last.player === s.turnPlayer && (last.plays.length === 0 || last.plays.at(-1)!.after === s)) last.plays.push(played);
    else this.turns.push({ player: s.turnPlayer, plays: [played] });
    if (this.turns.length > 6) this.turns.shift();
    const n = played.steps.reduce((k, st) => k + (st.k === 'sever' ? st.keys.length : 0), 0);
    if (n > 0) this.cuts.push({ n, played });
  }

  /**
   * A change to the position made between two moves (a PACT power): shown like a move, and final. The
   * engine's log cannot hold it, so the log starts again from the position it leaves.
   */
  jump(played: Played): void {
    this.record(played);
    this.rebase();
  }

  /** Starts the log again from the position as it is: the save keeps that position, undo stops here. */
  rebase(): void {
    this.base = this.state;
    this.log.length = 0;
    this.undoStack = [];
  }

  /** True when the player can take back their last move. */
  get canUndo(): boolean {
    return this.undoStack.length > 0 && this.state.actor === this.viewer && this.state.phase !== 'GAME_OVER';
  }

  /** The previous completed turn belongs to the opponent; no hidden cards are read. */
  get canReplayOpponent(): boolean {
    return this.state.actor === this.viewer && this.state.phase !== 'GAME_OVER' && this.state.turnNumber > 1 && (this.log.length > 0 || this.turns.some((t) => t.player !== this.viewer));
  }

  /** Takes back the player's last move of this turn. Returns false if there is none. */
  undo(): boolean {
    if (!this.canUndo) return false;
    const back = this.undoStack.pop()!;
    this.state = back.state;
    this.log.length = back.n;
    this.sel = EMPTY_SEL;
    this.drawn = null;
    const last = this.turns.at(-1);
    const gone = last && last.player === this.viewer ? last.plays.pop() : undefined;
    if (gone) this.cuts = this.cuts.filter((c) => c.played !== gone);
    // a turn with nothing left in it (resumed mid-turn, its only move taken back) is forgotten
    if (last && last.plays.length === 0) this.turns.pop();
    return true;
  }

  /** The play that cut off the most tiles this game (the first, on a tie), or null. */
  get biggestCut(): Played | null {
    let best: { n: number; played: Played } | null = null;
    for (const c of this.cuts) if (!best || c.n > best.n) best = c;
    return best?.played ?? null;
  }

  /** The position the log starts from (the set base, or the seed's own start). */
  get start(): State {
    return this.base ?? newGame(this.state.seed, this.state.config);
  }

  /** Every action of `player`'s latest turn (for "Replay last turn"). */
  lastTurnOf(player: Player): Played[] {
    for (let i = this.turns.length - 1; i >= 0; i--) if (this.turns[i]!.player === player) return this.turns[i]!.plays;
    // A reloaded save stores its seed and action log, not animation objects. Rebuild
    // only the immediately preceding opponent turn, and only when Replay is tapped.
    if (player === this.viewer || this.state.turnPlayer !== this.viewer) return [];
    if (this.restoredOpponentTurn) return this.restoredOpponentTurn;
    const wantedTurn = this.state.turnNumber - 1;
    const plays: Played[] = [];
    try {
      let before = this.start;
      for (const action of this.log) {
        const after = apply(before, action);
        if (before.turnNumber === wantedTurn && before.turnPlayer === player)
          plays.push({ before, action, after, steps: buildSteps(before, action, after, this.viewer) });
        before = after;
      }
    } catch {
      // The log is not a replayable action list here (an online duel keeps only this seat's own
      // actions and no base state): there is simply no previous turn to rebuild. Returning empty is
      // correct — and, crucially, never throws into a render path, where the exception used to be
      // swallowed as a fetch failure and left the enemy-turn gate shut ("Opponent's turn" stuck).
      return [];
    }
    this.restoredOpponentTurn = plays;
    return plays;
  }
}
