// The poker duel screen (docs/POKER.md): test copy only. It reuses the game's hex geometry, card
// faces, buttons and theme colours, and keeps everything else in this folder, so the mode can
// be removed in one go. The page is the only place with real randomness: it picks the hidden
// duel seed and the bot's thinking pause.
import { BOT_LEVELS, HEX_KEYS, apply, bestHand, botAction, duelResult, legalActions, newDuel, viewFor } from '../../../src/poker/index.js';
import type { BotLevel, DuelState, PAction, PCard, Player, RoundResult } from '../../../src/poker/index.js';
import { mulberry32 } from '../../../src/engine/prng.js';
import { OPPONENT_LABEL } from '../../../src/strings.js';
import type { Card } from '../../../src/engine/index.js';
import { S, centerOf, el, hexPath } from '../ui/geom.js';
import { cardFace } from '../ui/effects.js';
import './poker.css';

const ME: Player = 0;
const BOT: Player = 1;
const OPP = OPPONENT_LABEL;
const LEVEL_NAMES: Record<BotLevel, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const CAT_NAMES: Record<string, string> = {
  highCard: 'a high card',
  pair: 'a pair',
  twoPair: 'two pair',
  threeOfAKind: 'three of a kind',
  straight: 'a straight',
  flush: 'a flush',
  fullHouse: 'a full house',
  fourOfAKind: 'four of a kind',
  straightFlush: 'a straight flush',
};

const randomSeed = (): number => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]! || 1;
};

const cardHtml = (c: PCard) => `<div class="card s${c.suit}">${cardFace(c as unknown as Card)}</div>`;
const backHtml = () => '<div class="card back" role="img" aria-label="Hidden card"></div>';
const slotHtml = () => '<div class="card pk-slot" aria-hidden="true"></div>';
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** `fixedSeed` (browser tests: ?poker=1&pokerSeed=N) makes the first duel repeatable. */
export const showPoker = (onExit: () => void, fixedSeed?: number) => {
  const page = document.createElement('main');
  page.className = 'poker';
  page.setAttribute('aria-label', 'Poker duel (experimental)');
  document.body.append(page);

  let level: BotLevel = 'easy';
  let s: DuelState | null = null;
  let botRng = mulberry32(1);
  /** my Match selection */
  let picked: string[] = [];
  /** a finished round, shown until Continue (the engine has already dealt the next one) */
  let shown: RoundResult | null = null;
  /** my cards this round (still shown after a fold ends it) */
  let roundHand: PCard[] = [];
  let botTimer: number | undefined;

  const exit = () => {
    window.clearTimeout(botTimer);
    page.remove();
    onExit();
  };

  const showPicker = () => {
    s = null;
    window.clearTimeout(botTimer);
    page.innerHTML = `
      <header class="pk-head"><button class="btn ghost small pk-back" type="button" aria-label="Back to the menu">‹ Menu</button></header>
      <div class="pk-picker">
        <h1>Poker duel</h1>
        <p class="muted small">Experimental. You against the ${OPP.toLowerCase()}, 3 rounds.</p>
        <div class="pk-levels" role="radiogroup" aria-label="Level">${BOT_LEVELS.map((l) => `<button type="button" class="btn ${l === level ? 'primary' : 'ghost'}" data-level="${l}" role="radio" aria-checked="${l === level}">${LEVEL_NAMES[l]}</button>`).join('')}</div>
        <button type="button" class="btn primary big pk-start">Start</button>
      </div>`;
    page.querySelector('.pk-back')!.addEventListener('click', exit);
    page.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((b) =>
      b.addEventListener('click', () => {
        level = b.dataset.level as BotLevel;
        showPicker();
      }),
    );
    page.querySelector('.pk-start')!.addEventListener('click', start);
  };

  const start = () => {
    const seed = fixedSeed ?? randomSeed();
    s = newDuel(seed);
    botRng = mulberry32(fixedSeed === undefined ? randomSeed() : seed + 1);
    fixedSeed = undefined;
    picked = [];
    shown = null;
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
    // a short, slightly random pause, so it feels like a real opponent
    botTimer = window.setTimeout(() => {
      if (!s || s.toAct !== BOT || s.phase === 'OVER' || shown) return;
      act(botAction(viewFor(s, BOT), level, botRng), BOT);
    }, 650 + Math.random() * 700);
  };

  const sum = (keys: string[]) => keys.reduce((t, k) => t + s!.board[k]!.n, 0);

  const tapHex = (k: string) => {
    const st = s;
    if (!st || st.toAct !== ME || shown) return;
    if (st.phase === 'CLAIM') {
      const card = st.claim!.ranks.indexOf(st.board[k]!.n);
      if (card >= 0) act({ t: 'Claim', card, hex: k }, ME);
      return;
    }
    if (st.pending) {
      picked = picked.includes(k) ? picked.filter((x) => x !== k) : [...picked, k];
      render();
      return;
    }
    act({ t: 'Stake', hex: k }, ME);
  };

  const drawBoard = (svg: SVGSVGElement) => {
    const st = s!;
    const legal = st.toAct === ME && !shown ? legalActions(st) : [];
    const stakeable = new Set(legal.flatMap((a) => (a.t === 'Stake' ? [a.hex] : [])));
    const claimable = new Set(legal.flatMap((a) => (a.t === 'Claim' ? [a.hex] : [])));
    const matching = !!st.pending && legal.some((a) => a.t === 'Match');
    const centres = HEX_KEYS.map((k) => centerOf(k));
    const pad = S * 1.05;
    const minX = Math.min(...centres.map((p) => p.x)) - pad;
    const minY = Math.min(...centres.map((p) => p.y)) - pad;
    const w = Math.max(...centres.map((p) => p.x)) + pad - minX;
    const h = Math.max(...centres.map((p) => p.y)) + pad - minY;
    svg.setAttribute('viewBox', `${minX.toFixed(1)} ${minY.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
    svg.replaceChildren();
    for (const k of HEX_KEYS) {
      const hex = st.board[k]!;
      // at risk only while the round can still go either way
      const atRisk = st.phase === 'GROW' && (st.stakes[0].includes(k) || st.stakes[1].includes(k));
      const canPick = stakeable.has(k) || claimable.has(k) || (matching && hex.owner === ME && !st.stakes[ME].includes(k));
      const side = hex.owner === null ? 'empty' : hex.owner === ME ? 'mine' : 'theirs';
      const cls = ['pk-hex', side, atRisk ? 'at-risk' : '', canPick ? 'can' : '', picked.includes(k) ? 'picked' : ''].filter(Boolean).join(' ');
      const g = el('g', { class: cls, 'data-key': k }, svg);
      el('path', { d: hexPath(k, S - 2, 'flat'), class: 'pk-cell' }, g);
      const { x, y } = centerOf(k);
      el('text', { x: x.toFixed(1), y: (y + 1).toFixed(1), class: 'pk-num' }, g).textContent = String(hex.n);
      const owner = side === 'empty' ? 'empty' : side === 'mine' ? 'yours' : `the ${OPP.toLowerCase()}'s`;
      g.setAttribute('aria-label', `${hex.n}, ${owner}${atRisk ? ', at risk' : ''}${picked.includes(k) ? ', picked' : ''}`);
      if (canPick) {
        g.setAttribute('role', 'button');
        g.setAttribute('tabindex', '0');
        g.addEventListener('click', () => tapHex(k));
        g.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            tapHex(k);
          }
        });
      }
    }
  };

  const resultLine = (r: RoundResult): string => {
    if (r.kind === 'tie') return 'Tied hands. The stakes go back.';
    if (r.kind === 'fold') {
      const tiles = plural(r.moved.length, 'tile');
      return r.winner === ME ? `The ${OPP.toLowerCase()} folded. You take ${tiles}.` : `You folded. The ${OPP.toLowerCase()} takes ${tiles}.`;
    }
    const hand = CAT_NAMES[bestHand([...r.hands![r.winner!], ...r.community]).category]!;
    const who = r.winner === ME ? 'You win' : `The ${OPP.toLowerCase()} wins`;
    return `${who} with ${hand}: ${plural(r.moved.length, 'staked tile')} taken, ${plural(r.claimed.length, 'hex')} claimed.`.replace('hexs', 'hexes');
  };

  const dock = (): string => {
    const st = s!;
    if (shown) return `<p class="pk-line">${resultLine(shown)}</p><div class="pk-buttons"><button class="btn primary" data-do="continue" type="button">Continue</button></div>`;
    if (st.phase === 'OVER') {
      const r = duelResult(st.board);
      const line = r.winner === null ? 'A draw.' : r.winner === ME ? 'You win the duel.' : `The ${OPP.toLowerCase()} wins the duel.`;
      return `<p class="pk-line"><strong>${line}</strong> <span class="num">${r.totals[0]}</span> to <span class="num">${r.totals[1]}</span>.</p><div class="pk-buttons"><button class="btn primary" data-do="again" type="button">Play again</button><button class="btn ghost" data-do="levels" type="button">Change level</button></div>`;
    }
    if (st.toAct !== ME) return `<p class="pk-line muted">The ${OPP.toLowerCase()} is thinking…</p>`;
    if (st.phase === 'CLAIM') return `<p class="pk-line">Claim a glowing hex. Numbers left: <span class="num">${st.claim!.ranks.join(', ')}</span>.</p>`;
    if (st.pending) {
      const can = legalActions(st).some((a) => a.t === 'Match');
      const total = sum(picked);
      const need = st.pending.amount;
      return `<p class="pk-line">The ${OPP.toLowerCase()} staked <span class="num">${need}</span>. ${can ? `Pick tiles to match: <span class="num">${total}</span> of <span class="num">${need}</span>.` : 'You cannot match it.'}</p><div class="pk-buttons">${can ? `<button class="btn primary" data-do="match" type="button"${total >= need ? '' : ' disabled'}>Match</button>` : ''}<button class="btn ghost" data-do="fold" type="button">Fold</button></div>`;
    }
    const canStake = legalActions(st).some((a) => a.t === 'Stake');
    return `<p class="pk-line">${canStake ? 'Tap one of your tiles to stake it, or check.' : 'No tiles left to stake.'}</p><div class="pk-buttons"><button class="btn ghost" data-do="check" type="button">Check</button></div>`;
  };

  const render = () => {
    const st = s;
    if (!st) return showPicker();
    const view = viewFor(st, ME);
    const r = duelResult(st.board);
    // what to show: a finished round (until Continue), this round's showdown while claiming, or play
    const last = st.history[st.history.length - 1];
    const reveal = shown ?? (st.phase === 'CLAIM' && last?.round === st.round ? last : null);
    if (!reveal) roundHand = view.hand;
    const community = reveal ? reveal.community : view.community;
    const theirs = reveal?.hands ? reveal.hands[BOT].map(cardHtml).join('') : backHtml() + backHtml();
    const mine = (reveal?.hands ? reveal.hands[ME] : roundHand).map(cardHtml).join('');
    const roundNo = reveal ? reveal.round : st.round;
    page.innerHTML = `
      <header class="pk-head">
        <button class="btn ghost small pk-back" type="button" aria-label="Back to the menu">‹ Menu</button>
        <span class="pk-round">Round <span class="num">${roundNo}</span> of 3</span>
        <span class="pk-score"><span class="pk-you">You <span class="num">${r.totals[0]}</span></span> · <span class="pk-them">${OPP} <span class="num">${r.totals[1]}</span></span></span>
      </header>
      <div class="pk-row pk-theirs" aria-label="The ${OPP.toLowerCase()}'s cards">${theirs}</div>
      <svg class="pk-board" role="group" aria-label="Board"></svg>
      <div class="pk-row pk-shared" aria-label="Shared cards">${[0, 1, 2, 3, 4].map((i) => (community[i] ? cardHtml(community[i]!) : slotHtml())).join('')}</div>
      <div class="pk-row pk-mine" aria-label="Your cards">${mine}</div>
      <div class="pk-dock" aria-live="polite">${dock()}</div>`;
    drawBoard(page.querySelector<SVGSVGElement>('.pk-board')!);
    page.querySelector('.pk-back')!.addEventListener('click', exit);
    page.querySelectorAll<HTMLButtonElement>('[data-do]').forEach((b) =>
      b.addEventListener('click', () => {
        const what = b.dataset.do;
        if (what === 'check') act({ t: 'Check' }, ME);
        else if (what === 'fold') act({ t: 'Fold' }, ME);
        else if (what === 'match') act({ t: 'Match', hexes: picked }, ME);
        else if (what === 'continue') {
          shown = null;
          render();
        } else if (what === 'again') start();
        else if (what === 'levels') showPicker();
      }),
    );
    scheduleBot();
  };

  showPicker();
};
