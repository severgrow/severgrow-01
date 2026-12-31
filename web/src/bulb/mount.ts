// THE BULB ON SCREEN (owner, 2026-12-31: "Build bulb and two keys"; docs/game/BULB.md). One tap: the room dims, the one thing
// that matters is lit, one line says why. Tap again: the second idea, if there is one. Touch anything and it is gone, and that
// touch still does what it was meant to do. Hold it (right-click on a computer): the rules and the match so far.
//
// What it says is decided in logic/bulb.ts, by the bot's worker (ui/botClient.ts askBulb), once a step, before anybody asks: the
// key's own light then tells that there is something. COST: one question a step; no timer, no loop, nothing at rest.
import './bulb.css';
import type { Action, State, View } from '../../../src/engine/index.js';
import { BULB as W } from '../../../src/strings.js';
import type { FirstGames } from '../first-games/mount.js';
import type { Words } from '../first-games/words.js';
import { litTarget, hexSel } from '../lessons/lesson-view.js';
import type { BulbMoves } from '../logic/bulb-moves.js';
import { BULB_MEMORY_KEY, known, learn, readMemory, saidNow, usedKinds } from '../logic/bulb-memory.js';
import { bulbGlow, bulbIdeas, dangers, explain } from '../logic/bulb.js';
import type { BulbGlow, BulbMode, Idea, IdeaKind } from '../logic/bulb.js';

export type BulbHooks = {
  /** The match on screen, or null (a menu, a replay, the end of a game). `mine`: my step, and nothing is moving. */
  position(): { state: State; view: View; legal: readonly Action[]; mine: boolean } | null;
  /** 'off' in Blitz and Ranked. */
  mode(): BulbMode | 'off';
  /** Levels 1-10 of the new start: the key is always lit there, and the move is the level's own. */
  lesson(): { level: number; move: Action | null } | null;
  card(): number | null;
  ask(view: View, card: number | null): Promise<BulbMoves>;
  /** The first games' own screen part: the light, the hand and the words (first-games/mount.ts). */
  screen(): Promise<FirstGames | null>;
  /** Cut these out of the dark (the lesson's light), or none. */
  light(selectors: string[], key: string): void;
  /** The rules and the match record; again closes it. */
  rules(): void;
  /** The answer went away: whatever was under it paints itself again. */
  repaint(): void;
  store: { get(key: string): string | null; set(key: string, value: string): unknown };
};
export type Bulb = {
  /** An answer is on screen (the lessons stand still under it). */
  on(): boolean;
  /** A line of its own is still up, without the light (their turn). */
  speaking(): boolean;
  /** Every render: a new step puts the answer away and asks for the next one. */
  update(): void;
  tap(): void;
  /** Levels 4-10: the reason for the move being shown, once per idea on this device. */
  reason(state: State, view: View, move: Action | null): Words | null;
  hide(): void;
};

/** How long a press is a hold, ms. */
export const HOLD_MS = 420;
const HOMES = ['', ''] as const;

export function mountBulb(key: HTMLButtonElement, h: BulbHooks): Bulb {
  document.documentElement.classList.add('two-keys');
  let state: State | null = null, ready = false, ideas: Idea[] = [], at = -1, asked = 0, wanted = false, n = 0;
  let memory = readMemory(h.store.get(BULB_MEMORY_KEY));
  let turn = -1, turnFrom = 0, offered: Idea[] = [], shownKinds = new Set<IdeaKind>();
  /** The card in the fingers the present ideas are about, or null: the step's own. */
  let forCard: number | null = null, speakUntil = 0, wantedAt = -9_999;
  let screen: FirstGames | null = null, glow: BulbGlow | 'off' | null = null;
  let told: { state: State; words: Words | null } | null = null;
  const save = (): void => { try { h.store.set(BULB_MEMORY_KEY, JSON.stringify(memory)); } catch { /* remembered until the page closes */ } };

  const paint = (): void => {
    const mode = h.mode();
    const next = mode === 'off' ? 'off' : h.lesson() ? (bulbGlow(ideas) === 'warm' ? 'warm' : 'soft') : bulbGlow(ideas, known(memory));
    if (next !== glow) { glow = next; key.dataset.glow = next; }
  };

  /** While an answer is up the hand lies still: each card eases to rest from where its breath was, and the light on it can rest too. */
  const still = (on: boolean): void => {
    const root = document.documentElement.classList;
    if (root.contains('bulb-answer') === on) return;
    if (on && !root.contains('reduce-motion')) for (const card of document.querySelectorAll<HTMLElement>('#hand .card')) {
      const scale = getComputedStyle(card).scale;
      if (scale && scale !== 'none' && scale !== '1') card.animate?.([{ scale }, { scale: '1' }], { duration: 160, easing: 'ease-out' });
    }
    root.toggle('bulb-answer', on);
  };

  const hide = (): void => {
    if (at < 0) return;
    at = -1;
    still(false);
    key.setAttribute('aria-pressed', 'false');
    h.light([], '');
    screen?.clear();
    screen?.drop();
    h.repaint();
  };
  const show = (i: number): void => {
    const p = h.position(), idea = ideas[i];
    if (!p || !idea || !screen) return;
    at = i;
    still(true);
    shownKinds.add(idea.kind);
    key.setAttribute('aria-pressed', 'true');
    const lesson = h.lesson(), lit = litTarget(idea.lit, HOMES), power = idea.move?.t === 'Bloom' || idea.move?.t === 'MegaBomb';
    // both ends of the move are lit: the cards (and the key that starts a Bloom), and where they go
    const selectors = [...lit.selectors, ...idea.to.map(hexSel), ...(power ? ['#smart-bloom-button'] : [])];
    const id = `bulb:${++n}`;
    screen.show({ beat: { id, lit: idea.lit }, move: idea.move, state: p.state, level: lesson?.level ?? 11, light: 'hint', wake: 1, half: idea.falls.map(hexSel), hand: !!lesson && !!idea.move, say: idea.line });
    screen.words({ id, text: idea.line });
    h.light(selectors, id);
  };

  /** The step's ideas are here. Asked for already: show them. */
  const arrive = (s: State, moves: BulbMoves | null, card: number | null = null): void => {
    const p = h.position(), mode = h.mode();
    if (!p || p.state !== s || mode === 'off') return;
    forCard = card;
    ideas = bulbIdeas({ view: p.view, legal: p.legal, moves, mode, card });
    ready = true;
    if (card === null) for (const i of ideas) if (!offered.some((o) => o.kind === i.kind)) offered.push(i);
    if (card === null) paint();
    if (wanted) { wanted = false; show(0); }
  };
  const fetchIdeas = (s: State, card: number | null): void => {
    const p = h.position()!, mine = ++asked, lesson = h.lesson();
    if (h.mode() === 'rules') return arrive(s, null, card);
    if (lesson?.move && card === null) return arrive(s, { best: lesson.move, other: null });
    void h.ask(p.view, card).then((moves) => { if (mine === asked && state === s) arrive(s, moves, card); }, () => undefined);
  };

  const update = (): void => {
    const p = h.position();
    if (at >= 0 && (!p?.mine || p.state !== state)) hide();
    if (!p || h.mode() === 'off') { if (state) { state = null; ready = false; ideas = []; } paint(); return; }
    // a turn of mine is over: what was used, what was left lying
    if (p.view.turnNumber !== turn) {
      if (turn >= 0 && offered.length && h.mode() === 'moves') {
        memory = learn(memory, offered, usedKinds((p.state.history ?? []).slice(turnFrom), p.view.player), shownKinds);
        save();
      }
      turn = p.view.turnNumber; turnFrom = p.state.history?.length ?? 0; offered = []; shownKinds = new Set();
    }
    if (!p.mine) { if (ready || ideas.length) { ready = false; ideas = []; } state = null; paint(); return; }
    if (p.state === state) return;
    state = p.state; ready = false; ideas = []; forCard = null; wanted = performance.now() - wantedAt < 2_000; wantedAt = -9_999;
    void h.screen().then((s) => { screen ??= s; });
    fetchIdeas(p.state, null);
    paint();
  };

  const tap = (): void => {
    const p = h.position();
    if (!p) return;
    if (h.mode() === 'off') return h.rules(); // Ranked: the rules and the match so far, no answers
    if (at >= 0) { if (at + 1 < ideas.length) { screen?.drop(); show(at + 1); } else hide(); return; }
    void h.screen().then((s) => {
      screen ??= s;
      const now = h.position();
      if (!screen || !now) return;
      if (!now.mine && now.view.actor === now.view.player) { wantedAt = performance.now(); return; } // my own move is still landing
      if (!now.mine) {
        // their turn: what is in danger while they think, or whose turn it is
        speakUntil = performance.now() + 2_400;
        screen.words({ id: `bulb:${++n}`, text: dangers(now.view)[0]?.line ?? W.theirs });
        setTimeout(() => { if (at < 0) screen?.words(null); }, 700);
        return;
      }
      const card = h.card();
      if (ready && state === now.state && card === forCard) return show(0);
      wanted = true;
      if (card !== forCard) fetchIdeas(now.state, card);
    });
  };

  // ---- the key ----
  key.setAttribute('aria-label', W.key);
  key.title = W.keyTitle;
  key.setAttribute('aria-pressed', 'false');
  key.dataset.glow = 'dark';
  let holding = 0, held = false;
  const letGo = (): void => { clearTimeout(holding); holding = 0; };
  key.addEventListener('pointerdown', (e) => {
    held = false;
    if (e.button !== 0) return;
    letGo();
    holding = window.setTimeout(() => { holding = 0; held = true; hide(); h.rules(); }, HOLD_MS);
  });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) key.addEventListener(t, letGo);
  key.addEventListener('contextmenu', (e) => { e.preventDefault(); if (holding || held) return; hide(); h.rules(); });
  // the click that ends a hold opened the rules already
  key.addEventListener('click', (e) => { if (held) { held = false; e.stopImmediatePropagation(); } }, { capture: true });

  // Touch anything and it is gone; the touch goes on to what it was for.
  document.addEventListener('pointerdown', (e) => { if (at >= 0 && !key.contains(e.target as Node)) hide(); }, { capture: true });
  document.addEventListener('keydown', (e) => {
    if (at < 0 || e.key === 'Shift' || e.key === 'Tab' || (document.activeElement === key && (e.key === 'Enter' || e.key === ' ')) || e.key.toLowerCase() === 'i') return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); }
    hide();
  }, { capture: true });

  return {
    on: () => at >= 0,
    speaking: () => performance.now() < speakUntil,
    update, tap, hide,
    reason(s, view, move) {
      if (told?.state === s) return told.words;
      if (!move) return null;
      const idea = explain(view, move), fresh = !memory.said.includes(idea.kind) && !known(memory).has(idea.kind);
      if (fresh) { memory = saidNow(memory, idea.kind); save(); }
      told = { state: s, words: fresh ? { id: `why:${idea.kind}:${view.turnNumber}`, text: idea.line } : null };
      return told.words;
    },
  };
}
