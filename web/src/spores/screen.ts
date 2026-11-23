// The Spores screen (docs/SPORES.md): test copy only. It reuses the game's hex geometry, card
// faces, buttons and theme colours; everything else stays in this folder, so the mode can be
// removed in one go. The page picks the hidden run seed; the run is saved after every move.
import { HAND_TABLE, SporesError, applyRun, newRun, scoreHand } from '../../../src/spores/index.js';
import type { Breakdown, HandType, Item, Mutation, Offer, RunAction, RunState, SCard, Terrain } from '../../../src/spores/index.js';
import type { Card } from '../../../src/engine/index.js';
import { S, centerOf, el, hexPath } from '../ui/geom.js';
import { cardFace } from '../ui/effects.js';
import './spores.css';

const SAVE = 'severgrow.spores.v1';
const STAGES = ['Small', 'Big', 'Boss'];
const TYPE_NAMES: Record<HandType, string> = {
  highCard: 'High card',
  pair: 'Pair',
  twoPair: 'Two pair',
  threeOfAKind: 'Three of a kind',
  straight: 'Straight',
  flush: 'Flush',
  fullHouse: 'Full house',
  fourOfAKind: 'Four of a kind',
  straightFlush: 'Straight flush',
};
export const MUTATION_INFO: Record<Mutation, { name: string; text: string }> = {
  mycorrhiza: { name: 'Mycorrhiza', text: 'Groups of 5+ tiles score ×2' },
  oddBloom: { name: 'Odd bloom', text: 'Odd numbers count double' },
  evenRoot: { name: 'Even root', text: 'Even cards +2 multiplier' },
  sporeBurst: { name: 'Spore burst', text: 'A 9 gives +1 to touching cards' },
  decay: { name: 'Decay', text: 'A destroyed card gives every 1 +1' },
  deepNetwork: { name: 'Deep network', text: '+1 multiplier per tile on the board' },
  loneCap: { name: 'Lone cap', text: 'A card with no neighbours ×3' },
  fruiting: { name: 'Fruiting', text: 'Last hand scores ×2' },
};
const BOSS_TEXT = { evensNothing: 'Evens score nothing', shrink: 'The board shrinks after each hand', destroyHighest: 'Your highest card each hand is destroyed' } as const;
const ITEM_NAMES: Record<Item | 'duplicate', string> = { extraHand: 'Extra hand', terrain: 'Change terrain', duplicate: 'Duplicate' };
const TERRAIN_NAMES: Record<Terrain, string> = { plain: 'Plain', damp: 'Damp (×2)', rich: 'Rich soil (+3)', rot: 'Rot (destroys the card)' };

const randomSeed = (): number => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]! || 1;
};
const load = (): RunState | null => {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE) ?? 'null') as RunState | null;
    return s && (s.phase === 'PLAY' || s.phase === 'SHOP') ? s : null;
  } catch {
    return null;
  }
};
const save = (s: RunState | null) => {
  try {
    if (s && (s.phase === 'PLAY' || s.phase === 'SHOP')) localStorage.setItem(SAVE, JSON.stringify(s));
    else localStorage.removeItem(SAVE);
  } catch {
    /* storage blocked: the run still plays */
  }
};

const cardHtml = (c: SCard, extra = '', attrs = '') =>
  `<button type="button" class="card s${c.suit}${c.glowing ? ' sp-glow' : ''}${c.twin ? ' sp-twin' : ''} ${extra}" ${attrs} aria-label="${c.rank}${c.bonus ? ` plus ${c.bonus}` : ''}${c.glowing ? ', glowing' : ''}${c.twin ? ', twin' : ''}">${cardFace(c as unknown as Card)}${c.bonus ? `<span class="sp-bonus num">+${c.bonus}</span>` : ''}</button>`;
const breakdownText = (b: Breakdown) => `${TYPE_NAMES[b.type]} · (${b.chips - b.bonus} + ${b.bonus}) × ${b.mult}${b.factor > 1 ? ` × ${b.factor}` : ''} = <strong class="num">${b.score}</strong>`;

export const showSpores = (onExit: () => void, fixedSeed?: number) => {
  const page = document.createElement('main');
  page.className = 'spores';
  page.setAttribute('aria-label', 'Spores (experimental)');
  document.body.append(page);

  let s: RunState | null = fixedSeed === undefined ? load() : null;
  /** selected cards, in order; placed[i] is the hex of selected[i] (or undefined) */
  let selected: number[] = [];
  let placed: (string | undefined)[] = [];
  /** using Change terrain: the item index, then the hex */
  let terrainPick: { index: number; hex?: string } | null = null;
  let message = '';

  const reset = () => {
    selected = [];
    placed = [];
    terrainPick = null;
  };
  const exit = () => {
    page.remove();
    onExit();
  };
  const act = (a: RunAction) => {
    try {
      s = applyRun(s!, a);
      message = '';
    } catch (e) {
      message = e instanceof SporesError ? e.message : 'That cannot be done.';
    }
    reset();
    save(s);
    render();
  };

  const startRun = () => {
    s = newRun(fixedSeed ?? randomSeed());
    fixedSeed = undefined;
    reset();
    save(s);
    render();
  };

  const header = (st: RunState) => `
    <header class="sp-head">
      <button class="btn ghost small sp-back" type="button" aria-label="Back to the menu">‹ Menu</button>
      <span class="sp-where">Season <span class="num">${st.season}</span>/8 · ${STAGES[st.stage]}</span>
      <span class="sp-spores" aria-label="${st.spores} spores"><span class="num">${st.spores}</span> spores</span>
    </header>`;

  const mutationRow = (st: RunState) =>
    `<div class="sp-muts" aria-label="Mutations">${Array.from({ length: st.config.mutationSlots }, (_, i) => {
      const m = st.mutations[i];
      return m ? `<span class="sp-mut" title="${MUTATION_INFO[m].text}">${MUTATION_INFO[m].name}</span>` : '<span class="sp-mut empty" aria-hidden="true"></span>';
    }).join('')}</div>`;

  const previewOf = (st: RunState): Breakdown | null => {
    const c = st.challenge!;
    if (selected.length === 0 || placed.some((h) => h === undefined) || placed.length !== selected.length) return null;
    return scoreHand({
      board: c.board,
      terrain: c.terrain,
      placed: selected.map((id, i) => ({ card: st.deck[id]!, hex: placed[i]! })),
      mutations: st.mutations,
      lastHand: c.handsLeft === 1,
      evensNothing: c.boss === 'evensNothing',
    });
  };

  const drawBoard = (svg: SVGSVGElement, st: RunState) => {
    const c = st.challenge!;
    const keys = Object.keys(c.board);
    const all = keys.length ? keys : ['0,0'];
    const centres = all.map((k) => centerOf(k));
    const pad = S * 1.05;
    // keep the full board's frame, so a shrinking board stays centred and the same size
    const frame = ['3,-3', '-3,3', '3,0', '-3,0', '0,3', '0,-3'].map((k) => centerOf(k));
    const pts = [...centres, ...frame];
    const minX = Math.min(...pts.map((p) => p.x)) - pad;
    const minY = Math.min(...pts.map((p) => p.y)) - pad;
    const w = Math.max(...pts.map((p) => p.x)) + pad - minX;
    const h = Math.max(...pts.map((p) => p.y)) + pad - minY;
    svg.setAttribute('viewBox', `${minX.toFixed(1)} ${minY.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
    svg.replaceChildren();
    const nextFree = selected.length > placed.filter(Boolean).length;
    for (const k of keys) {
      const id = c.board[k];
      const ghostAt = placed.indexOf(k);
      const ghost = ghostAt >= 0 ? st.deck[selected[ghostAt]!] : undefined;
      const card = id !== null && id !== undefined ? st.deck[id] : ghost;
      const terrain = c.terrain[k] ?? 'plain';
      const canPlace = id === null && ghostAt < 0 && nextFree && !terrainPick;
      const canTerrain = !!terrainPick && id === null && ghostAt < 0;
      const cls = ['sp-hex', `t-${terrain}`, card ? `filled s${card.suit}` : 'empty', ghost ? 'ghost' : '', canPlace || canTerrain ? 'can' : '', c.destroyed.includes(k) ? 'gone' : '', terrainPick?.hex === k ? 'picked' : ''].filter(Boolean).join(' ');
      const g = el('g', { class: cls, 'data-key': k }, svg);
      el('path', { d: hexPath(k, S - 2, 'flat'), class: 'sp-cell' }, g);
      const { x, y } = centerOf(k);
      if (card) el('text', { x: x.toFixed(1), y: (y + 1).toFixed(1), class: 'sp-num' }, g).textContent = String(card.rank + card.bonus);
      else if (terrain !== 'plain') el('text', { x: x.toFixed(1), y: (y + 1).toFixed(1), class: 'sp-mark' }, g).textContent = terrain === 'damp' ? '×2' : terrain === 'rich' ? '+3' : '✕';
      g.setAttribute('aria-label', `${card ? `${card.rank + card.bonus}${ghost ? ', to be played' : ''}` : 'empty'}, ${TERRAIN_NAMES[terrain]}`);
      if (canPlace || canTerrain || ghost) {
        g.setAttribute('role', 'button');
        g.setAttribute('tabindex', '0');
        const tap = () => tapHex(k);
        g.addEventListener('click', tap);
        g.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            tap();
          }
        });
      }
    }
  };

  const tapHex = (k: string) => {
    if (terrainPick) {
      terrainPick.hex = k;
      return render();
    }
    const at = placed.indexOf(k);
    if (at >= 0) placed[at] = undefined;
    else {
      const free = selected.findIndex((_, i) => placed[i] === undefined);
      if (free >= 0) placed[free] = k;
    }
    render();
  };

  const tapCard = (id: number) => {
    const i = selected.indexOf(id);
    if (i >= 0) {
      selected.splice(i, 1);
      placed.splice(i, 1);
    } else if (selected.length < 5) {
      selected.push(id);
      placed.push(undefined);
    }
    render();
  };

  const playView = (st: RunState) => {
    const c = st.challenge!;
    const preview = previewOf(st);
    const hand = [...c.hand].sort((a, b) => st.deck[a]!.rank - st.deck[b]!.rank || st.deck[a]!.suit - st.deck[b]!.suit);
    const ready = selected.length > 0 && placed.length === selected.length && placed.every(Boolean);
    const pct = Math.min(100, (c.score / c.target) * 100);
    const items = st.items.map((it, i) => `<button type="button" class="btn ghost small" data-item="${i}">${ITEM_NAMES[it]}</button>`).join('');
    const terrainChoice = terrainPick?.hex
      ? `<div class="sp-buttons">${(['damp', 'rich', 'plain'] as const).map((t) => `<button type="button" class="btn ghost small" data-terrain="${t}">${TERRAIN_NAMES[t]}</button>`).join('')}<button type="button" class="btn link small" data-do="cancel">Cancel</button></div>`
      : terrainPick
        ? '<p class="sp-line">Tap an empty hex to change. <button type="button" class="btn link small" data-do="cancel">Cancel</button></p>'
        : '';
    let line = message || (c.boss ? `Boss: ${BOSS_TEXT[c.boss]}.` : '');
    if (!line && c.last) line = `Last hand: ${breakdownText(c.last)}`;
    const hint =
      selected.length === 0
        ? 'Pick up to 5 cards, then tap hexes to place them.'
        : !ready
          ? `Tap ${placed.filter((p) => !p).length === 1 ? 'a hex' : 'hexes'} for the picked card${placed.filter((p) => !p).length === 1 ? '' : 's'}.`
          : preview
            ? breakdownText(preview)
            : '';
    return `
      ${header(st)}
      <div class="sp-target" role="progressbar" aria-valuemin="0" aria-valuemax="${c.target}" aria-valuenow="${c.score}" aria-label="Score">
        <div class="sp-bar"><div class="sp-fill" style="width:${pct.toFixed(1)}%"></div></div>
        <span class="num sp-score">${c.score}</span> / <span class="num">${c.target}</span>
      </div>
      <p class="sp-line small ${c.boss ? 'sp-boss' : 'muted'}">${line}</p>
      <svg class="sp-board" role="group" aria-label="Board"></svg>
      <div class="sp-counts small muted"><span>Hands <span class="num">${c.handsLeft}</span></span><span>Discards <span class="num">${c.discardsLeft}</span></span><span>Deck <span class="num">${c.draw.length}</span></span>${items}</div>
      ${terrainChoice}
      <p class="sp-line sp-preview">${hint}</p>
      <div class="sp-hand" aria-label="Your hand">${hand.map((id) => cardHtml(st.deck[id]!, selected.includes(id) ? 'lifted' : '', `data-card="${id}"`)).join('')}</div>
      <div class="sp-buttons">
        <button type="button" class="btn primary" data-do="play"${ready ? '' : ' disabled'}>Play</button>
        <button type="button" class="btn ghost" data-do="discard"${selected.length > 0 && c.discardsLeft > 0 ? '' : ' disabled'}>Discard</button>
      </div>
      ${mutationRow(st)}`;
  };

  const offerHtml = (st: RunState, o: Offer | null, i: number) => {
    if (!o) return '<div class="sp-offer sold" aria-label="Sold"></div>';
    let title = '';
    let text = '';
    if (o.kind === 'mutation') {
      title = MUTATION_INFO[o.mutation].name;
      text = MUTATION_INFO[o.mutation].text;
    } else if (o.kind === 'upgrade') {
      const c = st.deck[o.card];
      title = o.upgrade === 'glowing' ? 'Glowing' : 'Twin';
      text = `${o.upgrade === 'glowing' ? '+5 score' : 'Counts as two'} on a ${c ? c.rank : '?'}`;
    } else {
      title = ITEM_NAMES[o.item];
      text = o.item === 'duplicate' ? `Copies a ${st.deck[o.card!]?.rank ?? '?'}` : o.item === 'extraHand' ? '+1 hand, when you need it' : 'Set a hex to damp or rich';
    }
    const card = o.kind === 'upgrade' ? st.deck[o.card] : o.kind === 'item' && o.card !== undefined ? st.deck[o.card] : undefined;
    return `<button type="button" class="sp-offer" data-offer="${i}"${st.spores < o.price ? ' disabled' : ''}>
      ${card ? `<span class="sp-mini s${card.suit} num">${card.rank}</span>` : ''}<strong>${title}</strong><span class="small muted">${text}</span><span class="sp-price num">${o.price}</span></button>`;
  };

  const shopView = (st: RunState) => {
    const reroll = st.config.rerollPrice + st.shop!.rerolls;
    const nextStage = st.stage === 2 ? 0 : st.stage + 1;
    const nextSeason = st.stage === 2 ? st.season + 1 : st.season;
    const nextTarget = Math.round(st.config.targets[nextSeason - 1]! * st.config.stageFactor[nextStage]!);
    const nextBoss = nextStage === 2 ? ` · Boss: ${BOSS_TEXT[st.bosses[nextSeason - 1]!]}` : '';
    return `
      ${header(st)}
      <h2 class="sp-title">Shop</h2>
      ${message ? `<p class="sp-line">${message}</p>` : ''}
      <div class="sp-offers">${st.shop!.offers.map((o, i) => offerHtml(st, o, i)).join('')}</div>
      <div class="sp-buttons">
        <button type="button" class="btn ghost" data-do="reroll"${st.spores < reroll ? ' disabled' : ''}>Re-roll · <span class="num">${reroll}</span></button>
        <button type="button" class="btn primary" data-do="leave">Next: ${STAGES[nextStage]} · <span class="num">${nextTarget}</span></button>
      </div>
      <p class="sp-line small muted">Season ${nextSeason}${nextBoss}. Deck <span class="num">${Object.keys(st.deck).length}</span>${st.items.length ? ` · Items: ${st.items.map((i) => ITEM_NAMES[i]).join(', ')}` : ''}</p>
      ${mutationRow(st)}`;
  };

  const endView = (st: RunState) => {
    const m = st.summary!;
    return `
      ${header(st)}
      <div class="sp-end">
        <h2>${m.won ? 'The run is won' : 'Run over'}</h2>
        <p>${m.won ? 'All 8 seasons.' : `Season <span class="num">${m.season}</span>, ${STAGES[m.stage]!.toLowerCase()} challenge.`}</p>
        <p class="small muted">Best hand <span class="num">${m.bestHand}</span> · Hands <span class="num">${m.handsPlayed}</span> · Deck <span class="num">${m.deckSize}</span></p>
        <p class="small muted">${m.mutations.length ? m.mutations.map((x) => MUTATION_INFO[x].name).join(', ') : 'No mutations'}</p>
        <div class="sp-buttons"><button type="button" class="btn primary" data-do="new">New run</button><button type="button" class="btn ghost" data-do="exit">Menu</button></div>
      </div>`;
  };

  const startView = () => `
    <header class="sp-head"><button class="btn ghost small sp-back" type="button" aria-label="Back to the menu">‹ Menu</button></header>
    <div class="sp-end">
      <h1>Spores</h1>
      <p class="small muted">Experimental. 8 seasons of 3 challenges. Place cards on the board, beat the target.</p>
      <div class="sp-table small">${(Object.keys(HAND_TABLE) as HandType[]).reverse().map((t) => `<span>${TYPE_NAMES[t]}</span><span class="num">+${HAND_TABLE[t].bonus} ×${HAND_TABLE[t].mult}</span>`).join('')}</div>
      <p class="small muted">Touching tiles +1 multiplier each, a line of 3+ adds +2.</p>
      <button type="button" class="btn primary big" data-do="new">New run</button>
    </div>`;

  const render = () => {
    const st = s;
    page.innerHTML = !st ? startView() : st.phase === 'PLAY' ? playView(st) : st.phase === 'SHOP' ? shopView(st) : endView(st);
    if (st?.phase === 'PLAY') drawBoard(page.querySelector<SVGSVGElement>('.sp-board')!, st);
    page.querySelector('.sp-back')?.addEventListener('click', exit);
    page.querySelectorAll<HTMLElement>('[data-card]').forEach((b) => b.addEventListener('click', () => tapCard(Number(b.dataset.card))));
    page.querySelectorAll<HTMLElement>('[data-offer]').forEach((b) => b.addEventListener('click', () => act({ t: 'Buy', offer: Number(b.dataset.offer) })));
    page.querySelectorAll<HTMLElement>('[data-item]').forEach((b) =>
      b.addEventListener('click', () => {
        const index = Number(b.dataset.item);
        if (st!.items[index] === 'extraHand') act({ t: 'UseItem', index });
        else {
          reset();
          terrainPick = { index };
          render();
        }
      }),
    );
    page.querySelectorAll<HTMLElement>('[data-terrain]').forEach((b) =>
      b.addEventListener('click', () => act({ t: 'UseItem', index: terrainPick!.index, hex: terrainPick!.hex!, terrain: b.dataset.terrain as Terrain })),
    );
    page.querySelectorAll<HTMLElement>('[data-do]').forEach((b) =>
      b.addEventListener('click', () => {
        const what = b.dataset.do;
        if (what === 'play') act({ t: 'Play', cards: selected.map((id, i) => ({ id, hex: placed[i]! })) });
        else if (what === 'discard') act({ t: 'Discard', ids: [...selected] });
        else if (what === 'reroll') act({ t: 'Reroll' });
        else if (what === 'leave') act({ t: 'Leave' });
        else if (what === 'new') startRun();
        else if (what === 'exit') exit();
        else if (what === 'cancel') {
          terrainPick = null;
          render();
        }
      }),
    );
  };

  if (fixedSeed !== undefined) startRun();
  else render();
};
