// EXPERIMENTAL: the poker duel screen (docs/game/POKER.md). The match's own board (board-host.ts) and card
// faces; the rules are src/poker/. The page picks the hidden duel seed and the bot's short pause.
import { BOT_LEVELS, HEX_KEYS, apply, bestHand, botAction, duelResult, legalActions, newDuel, viewFor } from '../../../src/poker/index.js';
import type { BotLevel, DuelState, PAction, PCard, Player, RoundResult } from '../../../src/poker/index.js';
import { mulberry32 } from '../../../src/engine/prng.js';
import type { Card } from '../../../src/engine/index.js';
import { OPPONENT_LABEL } from '../../../src/strings.js';
import { cardFace } from '../ui/effects.js';
import { createBoardHost } from './board-host.js';
import { fillIcons } from '../ui/icons.js';
import type { ModeContext } from './types.js';

const ME: Player = 0;
const BOT: Player = 1;
const OPP = OPPONENT_LABEL.toLowerCase();
const LEVEL_NAMES: Record<BotLevel, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const CAT_NAMES: Record<string, string> = {
  highCard: 'a high card', pair: 'a pair', twoPair: 'two pair', threeOfAKind: 'three of a kind', straight: 'a straight',
  flush: 'a flush', fullHouse: 'a full house', fourOfAKind: 'four of a kind', straightFlush: 'a straight flush',
};

const randomSeed = (): number => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]! || 1;
};
const cardHtml = (c: PCard) => `<div class="card s${c.suit}" role="img" aria-label="${c.rank}">${cardFace(c as unknown as Card)}</div>`;
const backHtml = () => '<div class="card back" role="img" aria-label="Hidden card"></div>';
const slotHtml = () => '<div class="card xp-slot" aria-hidden="true"></div>';
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const openPoker = async ({ root, deps, onBack }: ModeContext, fixedSeed?: number): Promise<() => void> => {
  let level: BotLevel = 'easy';
  let s: DuelState | null = null;
  let botRng = mulberry32(1);
  let picked: string[] = [];
  let shown: RoundResult | null = null;
  let roundHand: PCard[] = [];
  let botTimer: number | undefined;
  const host = await createBoardHost(deps, (k) => tapHex(k));

  const leave = () => window.clearTimeout(botTimer);
  const back = () => {
    leave();
    onBack();
  };

  const picker = () => {
    s = null;
    window.clearTimeout(botTimer);
    root.innerHTML = `
      <div class="levels-inner">
        <header class="levels-head">
          <button class="icon-only xp-back" type="button" aria-label="Back"><span class="i" data-icon="back"></span></button>
          <h2>Poker duel</h2>
        </header>
        <p class="xp-line xp-quiet">You against the ${OPP}, 3 rounds. Stake tiles, win hands, claim hexes.</p>
        <div class="xp-levels" role="radiogroup" aria-label="Level">${BOT_LEVELS.map((l) => `<button type="button" class="btn ${l === level ? 'primary' : 'ghost'}" data-level="${l}" role="radio" aria-checked="${l === level}">${LEVEL_NAMES[l]}</button>`).join('')}</div>
        <div class="menu-buttons"><button type="button" class="btn primary big xp-start">Start</button></div>
      </div>`;
    fillIcons(root);
    root.querySelector('.xp-back')!.addEventListener('click', back);
    root.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((b) =>
      b.addEventListener('click', () => {
        level = b.dataset.level as BotLevel;
        picker();
      }),
    );
    root.querySelector('.xp-start')!.addEventListener('click', start);
  };

  const start = () => {
    const seed = fixedSeed ?? randomSeed();
    s = newDuel(seed);
    botRng = mulberry32(fixedSeed === undefined ? randomSeed() : seed + 1);
    fixedSeed = undefined;
    picked = [];
    shown = null;
    host.setup([]);
    render();
  };

  const act = (a: PAction, p: Player) => {
    if (!s) return;
    const round = s.round;
    s = apply(s, a, p);
    picked = [];
    if (s.round !== round || s.phase === 'OVER') shown = s.history[s.history.length - 1]!;
    render();
  };

  const scheduleBot = () => {
    window.clearTimeout(botTimer);
    if (!s || s.phase === 'OVER' || s.toAct !== BOT || shown) return;
    botTimer = window.setTimeout(() => {
      if (!s || s.toAct !== BOT || s.phase === 'OVER' || shown) return;
      act(botAction(viewFor(s, BOT), level, botRng), BOT);
    }, 650 + Math.random() * 700);
  };

  const legalNow = () => (s && s.toAct === ME && !shown ? legalActions(s) : []);

  function tapHex(k: string) {
    const st = s;
    if (!st || st.toAct !== ME || shown) return;
    const legal = legalNow();
    if (st.phase === 'CLAIM') {
      const card = st.claim!.ranks.indexOf(st.board[k]!.n);
      if (card >= 0 && legal.some((a) => a.t === 'Claim' && a.hex === k)) act({ t: 'Claim', card, hex: k }, ME);
      return;
    }
    if (st.pending) {
      if (st.board[k]!.owner !== ME || st.stakes[ME].includes(k) || !legal.some((a) => a.t === 'Match')) return;
      picked = picked.includes(k) ? picked.filter((x) => x !== k) : [...picked, k];
      render();
      return;
    }
    if (legal.some((a) => a.t === 'Stake' && a.hex === k)) act({ t: 'Stake', hex: k }, ME);
  }

  const paintBoard = () => {
    const st = s!;
    const legal = legalNow();
    const tiles: Record<string, { owner: Player; n: number }> = {};
    const emptyNumbers: Record<string, number> = {};
    for (const k of HEX_KEYS) {
      const h = st.board[k]!;
      if (h.owner === null) emptyNumbers[k] = h.n;
      else tiles[k] = { owner: h.owner, n: h.n };
    }
    const matching = !!st.pending && legal.some((a) => a.t === 'Match');
    const targets = [
      ...legal.flatMap((a) => (a.t === 'Stake' || a.t === 'Claim' ? [a.hex] : [])),
      ...(matching ? HEX_KEYS.filter((k) => st.board[k]!.owner === ME && !st.stakes[ME].includes(k) && !picked.includes(k)) : []),
    ];
    // the hexes a tap acts on now, in board order (read by the browser suite)
    root.dataset.targets = [...new Set(targets)].sort((a, b) => HEX_KEYS.indexOf(a) - HEX_KEYS.indexOf(b)).join(' ');
    host.paint({
      tiles,
      emptyNumbers,
      targets: [...new Set(targets)],
      picked,
      atRisk: st.phase === 'GROW' ? [...st.stakes[0], ...st.stakes[1]] : [],
    });
  };

  const resultLine = (r: RoundResult): string => {
    if (r.kind === 'tie') return 'Tied hands. The stakes go back.';
    if (r.kind === 'fold') {
      const t = plural(r.moved.length, 'tile');
      return r.winner === ME ? `The ${OPP} folded. You take ${t}.` : `You folded. The ${OPP} takes ${t}.`;
    }
    const hand = CAT_NAMES[bestHand([...r.hands![r.winner!], ...r.community]).category]!;
    const who = r.winner === ME ? 'You win' : `The ${OPP} wins`;
    return `${who} with ${hand}: ${plural(r.moved.length, 'staked tile')} taken, ${r.claimed.length} claimed.`;
  };

  const dock = (): string => {
    const st = s!;
    if (shown) return `<p class="xp-line">${resultLine(shown)}</p><div class="xp-buttons"><button class="btn primary" data-do="continue" type="button">Continue</button></div>`;
    if (st.phase === 'OVER') {
      const r = duelResult(st.board);
      const line = r.winner === null ? 'A draw.' : r.winner === ME ? 'You win the duel.' : `The ${OPP} wins the duel.`;
      return `<p class="xp-line"><strong>${line}</strong> <span class="num">${r.totals[0]}</span> to <span class="num">${r.totals[1]}</span>.</p><div class="xp-buttons"><button class="btn primary" data-do="again" type="button">Play again</button><button class="btn ghost" data-do="levels" type="button">Change level</button></div>`;
    }
    if (st.toAct !== ME) return `<p class="xp-line xp-quiet">The ${OPP} is thinking…</p>`;
    if (st.phase === 'CLAIM') return `<p class="xp-line">Claim a glowing hex. Numbers left: <span class="num">${st.claim!.ranks.join(', ')}</span>.</p>`;
    if (st.pending) {
      const can = legalActions(st).some((a) => a.t === 'Match');
      const total = picked.reduce((t, k) => t + st.board[k]!.n, 0);
      const need = st.pending.amount;
      return `<p class="xp-line">The ${OPP} staked <span class="num">${need}</span>. ${can ? `Pick tiles to match: <span class="num">${total}</span> of <span class="num">${need}</span>.` : 'You cannot match it.'}</p><div class="xp-buttons">${can ? `<button class="btn primary" data-do="match" type="button"${total >= need ? '' : ' disabled'}>Match</button>` : ''}<button class="btn ghost" data-do="fold" type="button">Fold</button></div>`;
    }
    const canStake = legalActions(st).some((a) => a.t === 'Stake');
    return `<p class="xp-line">${canStake ? 'Tap one of your tiles to stake it, or check.' : 'No tiles left to stake.'}</p><div class="xp-buttons"><button class="btn ghost" data-do="check" type="button">Check</button></div>`;
  };

  const render = () => {
    const st = s;
    if (!st) return picker();
    const view = viewFor(st, ME);
    const r = duelResult(st.board);
    const last = st.history[st.history.length - 1];
    const reveal = shown ?? (st.phase === 'CLAIM' && last?.round === st.round ? last : null);
    if (!reveal) roundHand = view.hand;
    const community = reveal ? reveal.community : view.community;
    const theirs = reveal?.hands ? reveal.hands[BOT].map(cardHtml).join('') : backHtml() + backHtml();
    const mine = (reveal?.hands ? reveal.hands[ME] : roundHand).map(cardHtml).join('');
    root.innerHTML = `
      <div class="xp-play">
        <header class="xp-head">
          <button class="icon-only xp-back" type="button" aria-label="Back"><span class="i" data-icon="back"></span></button>
          <span class="xp-where">Round <span class="num">${reveal ? reveal.round : st.round}</span> of 3</span>
          <span class="xp-score"><span class="xp-you">You <span class="num">${r.totals[0]}</span></span> · <span class="xp-them">${OPPONENT_LABEL} <span class="num">${r.totals[1]}</span></span></span>
        </header>
        <div class="xp-row" aria-label="The ${OPP}'s cards">${theirs}</div>
        <div class="xp-board-slot"></div>
        <div class="xp-row" aria-label="Shared cards">${[0, 1, 2, 3, 4].map((i) => (community[i] ? cardHtml(community[i]!) : slotHtml())).join('')}</div>
        <div class="xp-row" aria-label="Your cards">${mine}</div>
        <div class="xp-dock" aria-live="polite">${dock()}</div>
      </div>`;
    root.querySelector('.xp-board-slot')!.replaceWith(host.svg);
    paintBoard();
    fillIcons(root);
    root.querySelector('.xp-back')!.addEventListener('click', picker);
    root.querySelectorAll<HTMLButtonElement>('[data-do]').forEach((b) =>
      b.addEventListener('click', () => {
        const what = b.dataset.do;
        if (what === 'check') act({ t: 'Check' }, ME);
        else if (what === 'fold') act({ t: 'Fold' }, ME);
        else if (what === 'match') act({ t: 'Match', hexes: picked }, ME);
        else if (what === 'continue') {
          shown = null;
          render();
        } else if (what === 'again') start();
        else if (what === 'levels') picker();
      }),
    );
    scheduleBot();
  };

  // a test link's fixed seed waits for the first Start, after the level is chosen
  picker();
  return leave;
};
