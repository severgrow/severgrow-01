// EXPERIMENTAL: the Spores screen (docs/game/SPORES.md). The match's own board (board-host.ts: rich soil is
// the game's gold frame) and card faces; the rules are src/spores/. The page picks the hidden run
// seed; the run is saved after every move (this browser only), so a reload continues it.
import { HAND_TABLE, SporesError, applyRun, network, newRun, scoreHand } from '../../../src/spores/index.js';
import type { Breakdown, HandType, Item, Mutation, Offer, RunAction, RunState, SCard, Terrain } from '../../../src/spores/index.js';
import { allCoords, coordKey, isAdjacent, parseKey } from '../../../src/engine/index.js';
import type { Card, Player } from '../../../src/engine/index.js';
import { cardFace } from '../ui/effects.js';
import { createBoardHost } from './board-host.js';
import { drawLedCells, ledFitScale } from '../player/led-cells.js';
import { seedIcon } from '../online/seed-icon.js';
import { fillIcons } from '../ui/icons.js';
import type { ModeContext } from './types.js';

const SAVE = 'severgrow.spores.v1';
const ALL_HEXES = allCoords(3).map(coordKey);
const STAGES = ['Small', 'Big', 'Boss'];
const TYPE_NAMES: Record<HandType, string> = {
  highCard: 'High card', pair: 'Pair', twoPair: 'Two pair', threeOfAKind: 'Three of a kind', straight: 'Straight',
  flush: 'Flush', fullHouse: 'Full house', fourOfAKind: 'Four of a kind', straightFlush: 'Straight flush',
};
const MUTATION_INFO: Record<Mutation, { name: string; text: string }> = {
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
  `<button type="button" class="card s${c.suit}${c.glowing ? ' xp-glow' : ''} ${extra}" ${attrs} aria-label="${c.rank}${c.bonus ? ` plus ${c.bonus}` : ''}${c.glowing ? ', glowing' : ''}${c.twin ? ', twin' : ''}${extra.includes('lifted') ? ', picked' : ''}">${cardFace(c as unknown as Card)}${c.twin ? '<span class="xp-badge">×2</span>' : ''}${c.bonus ? `<span class="xp-bonus num">+${c.bonus}</span>` : ''}</button>`;
/** The match's hand fan (main.ts renderHand): each card turned by its place from the middle. */
const fan = (i: number, n: number) => {
  const spread = Math.min(3.5, 22 / Math.max(n, 1));
  const off = i - (n - 1) / 2;
  return `--rot:${(off * spread).toFixed(2)}deg;--dy:${(off * off * 0.7).toFixed(1)}px`;
};
const breakdownText = (b: Breakdown) => `${TYPE_NAMES[b.type]} · (${b.chips - b.bonus} + ${b.bonus}) × ${b.mult}${b.factor > 1 ? ` × ${b.factor}` : ''} = <strong class="num">${b.score}</strong>`;

export const openSpores = async ({ root, deps, onBack }: ModeContext, fixedSeed?: number): Promise<() => void> => {
  let s: RunState | null = fixedSeed === undefined ? load() : null;
  let selected: number[] = [];
  let placed: (string | undefined)[] = [];
  let terrainPick: { index: number; hex?: string } | null = null;
  let message = '';
  /** which ground the board was set up for (gold frames follow the challenge's rich soil) */
  let groundFor = '';
  const host = await createBoardHost(deps, (k) => tapHex(k));

  const reset = () => {
    selected = [];
    placed = [];
    terrainPick = null;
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

  const header = (st: RunState, back = true) => `
    <header class="xp-head">
      ${back ? '<button class="icon-only xp-back" type="button" aria-label="Back"><span class="i" data-icon="back"></span></button>' : ''}
      <span class="xp-where">Season <span class="num">${st.season}</span>/8 · ${STAGES[st.stage]}</span>
      <span class="xp-seeds" aria-label="${st.spores} Seeds"><span class="num">${st.spores}</span></span>
    </header>`;

  const mutationRow = (st: RunState) =>
    `<div class="xp-muts" aria-label="Mutations">${Array.from({ length: st.config.mutationSlots }, (_, i) => {
      const m = st.mutations[i];
      return m ? `<span class="xp-mut" aria-label="${MUTATION_INFO[m].name}: ${MUTATION_INFO[m].text}">${MUTATION_INFO[m].name}</span>` : '<span class="xp-mut empty" aria-hidden="true"></span>';
    }).join('')}</div>`;

  const previewOf = (st: RunState): Breakdown | null => {
    const c = st.challenge!;
    if (selected.length === 0 || placed.some((h) => h === undefined)) return null;
    return scoreHand({
      board: c.board,
      terrain: c.terrain,
      placed: selected.map((id, i) => ({ card: st.deck[id]!, hex: placed[i]! })),
      mutations: st.mutations,
      lastHand: c.handsLeft === 1,
      evensNothing: c.boss === 'evensNothing',
    });
  };

  const touches = (k: string, set: Set<string>) => [...set].some((o) => isAdjacent(parseKey(k), parseKey(o)));
  /** My network (home and joined tiles) plus the picked cards' hexes that grow from it. */
  const reachOf = (st: RunState): Set<string> => {
    const c = st.challenge!;
    const reach = network(c);
    reach.add(c.home);
    const left = new Set(placed.filter((h): h is string => !!h));
    for (let grew = true; grew; ) {
      grew = false;
      for (const h of [...left]) if (touches(h, reach)) (reach.add(h), left.delete(h), (grew = true));
    }
    return reach;
  };
  /** Empty hexes a picked card could grow on now (the board's legal wells). */
  const growTargets = (st: RunState): string[] => {
    const c = st.challenge!;
    const reach = reachOf(st);
    return Object.keys(c.board).filter((k) => c.board[k] === null && !placed.includes(k) && touches(k, reach));
  };

  function tapHex(k: string) {
    const st = s;
    if (!st || st.phase !== 'PLAY') return;
    const c = st.challenge!;
    if (!(k in c.board)) return;
    if (terrainPick) {
      if (c.board[k] !== null) return;
      terrainPick.hex = k;
      return render();
    }
    const at = placed.indexOf(k);
    if (at >= 0) {
      placed[at] = undefined;
      // a picked card that no longer grows from the network is lifted off with it
      const reach = reachOf(st);
      placed = placed.map((h) => (h && reach.has(h) ? h : undefined));
    } else if (c.board[k] === null && growTargets(st).includes(k)) {
      const free = selected.findIndex((_, i) => placed[i] === undefined);
      if (free < 0) return;
      placed[free] = k;
    } else return;
    render();
  }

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

  const paintBoard = (st: RunState) => {
    const c = st.challenge!;
    const gold = Object.keys(c.terrain).filter((k) => c.terrain[k] === 'rich');
    const ground = `${st.season}.${st.stage}:${gold.join('|')}`;
    if (ground !== groundFor) {
      host.setup(gold, true);
      groundFor = ground;
    }
    const tiles: Record<string, { owner: Player; n: number }> = {};
    for (const [k, id] of Object.entries(c.board)) if (id !== null) tiles[k] = { owner: 0, n: st.deck[id]!.rank + st.deck[id]!.bonus };
    const marks: Record<string, 'damp' | 'rot'> = {};
    for (const [k, t] of Object.entries(c.terrain)) if ((t === 'damp' || t === 'rot') && k in c.board) marks[k] = t;
    const empty = Object.keys(c.board).filter((k) => c.board[k] === null && !placed.includes(k));
    const growing = selected.some((_, i) => placed[i] === undefined);
    const targets = terrainPick ? (terrainPick.hex ? [] : empty) : growing ? growTargets(st) : [];
    // the hexes a tap acts on, in board order (read by the browser suite)
    root.dataset.targets = targets.join(' ');
    host.paint({
      tiles,
      ghosts: selected.flatMap((id, i) => (placed[i] ? [{ key: placed[i]!, n: st.deck[id]!.rank + st.deck[id]!.bonus }] : [])),
      targets,
      targetKinds: Object.fromEntries(targets.map((k) => [k, 'grow' as const])),
      scars: [...c.withered, ...c.destroyed],
      picked: terrainPick?.hex ? [terrainPick.hex] : [],
      marks,
      voids: ALL_HEXES.filter((k) => !(k in c.board) && k !== c.home),
    });
  };

  const playView = (st: RunState) => {
    const c = st.challenge!;
    const preview = previewOf(st);
    const hand = [...c.hand].sort((a, b) => st.deck[a]!.rank - st.deck[b]!.rank || st.deck[a]!.suit - st.deck[b]!.suit);
    const ready = selected.length > 0 && placed.every(Boolean);
    const items = st.items.map((it, i) => `<button type="button" class="btn ghost small" data-item="${i}">${ITEM_NAMES[it]}</button>`).join('');
    const terrainChoice = terrainPick?.hex
      ? `<div class="xp-buttons">${(['damp', 'rich', 'plain'] as const).map((t) => `<button type="button" class="btn ghost small" data-terrain="${t}">${TERRAIN_NAMES[t]}</button>`).join('')}<button type="button" class="btn ghost small" data-do="cancel">Cancel</button></div>`
      : terrainPick
        ? '<p class="xp-line">Tap an empty hex to change it. <button type="button" class="btn ghost small" data-do="cancel">Cancel</button></p>'
        : '';
    const top = message || (c.boss ? `Boss: ${BOSS_TEXT[c.boss]}.` : c.last ? `Last hand: ${breakdownText(c.last)}` : '');
    const unplaced = placed.filter((p) => !p).length;
    const hint = selected.length === 0 ? 'Pick up to 5 cards, then tap hexes to place them.' : unplaced > 0 ? `Tap ${unplaced === 1 ? 'a glowing hex' : 'glowing hexes'} to place ${unplaced === 1 ? 'it' : 'them'}.` : preview ? breakdownText(preview) : '';
    return `
      <div class="xp-play xp-spores">
        ${header(st)}
        <div class="xp-led" role="img" aria-label="Score ${c.score} of ${c.target}" data-led="${c.score}/${c.target}"><canvas></canvas><span class="xp-sc" hidden>${c.score}</span></div>
        <p class="xp-line ${c.boss && !message ? 'xp-boss' : 'xp-quiet'}">${top}</p>
        <div class="xp-board-slot"></div>
        <div class="xp-counts"><span>Hands <span class="num">${c.handsLeft}</span></span><span>Discards <span class="num">${c.discardsLeft}</span></span><span>Deck <span class="num">${c.draw.length}</span></span>${items}</div>
        ${terrainChoice}
        <p class="xp-line xp-preview">${hint}</p>
        <div class="hand xp-hand" style="--n:${hand.length}" aria-label="Your hand">${hand.map((id, i) => cardHtml(st.deck[id]!, selected.includes(id) ? 'lifted' : '', `data-card="${id}" style="${fan(i, hand.length)}"`)).join('')}</div>
        <div class="xp-buttons">
          <button type="button" class="btn primary" data-do="play"${ready ? '' : ' disabled'}>Play</button>
          <button type="button" class="btn ghost" data-do="discard"${selected.length > 0 && c.discardsLeft > 0 ? '' : ' disabled'}>Discard</button>
        </div>
        ${mutationRow(st)}
      </div>`;
  };

  const offerHtml = (st: RunState, o: Offer | null, i: number) => {
    if (!o) return '<div class="xp-offer sold" aria-label="Sold"></div>';
    let title = '';
    let text = '';
    if (o.kind === 'mutation') {
      title = MUTATION_INFO[o.mutation].name;
      text = MUTATION_INFO[o.mutation].text;
    } else if (o.kind === 'upgrade') {
      title = o.upgrade === 'glowing' ? 'Glowing' : 'Twin';
      text = o.upgrade === 'glowing' ? '+5 score on this card' : 'Counts as two for hands';
    } else {
      title = ITEM_NAMES[o.item];
      text = o.item === 'duplicate' ? 'A copy of this card' : o.item === 'extraHand' ? '+1 hand, when you need it' : 'Set a hex to damp or rich';
    }
    const card = o.kind === 'upgrade' ? st.deck[o.card] : o.kind === 'item' && o.card !== undefined ? st.deck[o.card] : undefined;
    return `<button type="button" class="xp-offer" data-offer="${i}"${st.spores < o.price ? ' disabled' : ''}>
      <strong>${title}${card ? ` · <span class="num">${card.rank}</span>` : ''}</strong><span class="xp-quiet">${text}</span><span class="xp-price num">${o.price}</span></button>`;
  };

  const shopView = (st: RunState) => {
    const reroll = st.config.rerollPrice + st.shop!.rerolls;
    const nextStage = st.stage === 2 ? 0 : st.stage + 1;
    const nextSeason = st.stage === 2 ? st.season + 1 : st.season;
    const nextTarget = Math.round(st.config.targets[nextSeason - 1]! * st.config.stageFactor[nextStage]!);
    const nextBoss = nextStage === 2 ? ` · Boss: ${BOSS_TEXT[st.bosses[nextSeason - 1]!]}` : '';
    return `
      <div class="xp-play">
        ${header(st)}
        <h2 class="xp-line">Shop</h2>
        ${message ? `<p class="xp-line">${message}</p>` : ''}
        <div class="xp-offers">${st.shop!.offers.map((o, i) => offerHtml(st, o, i)).join('')}</div>
        <div class="xp-buttons">
          <button type="button" class="btn ghost" data-do="reroll"${st.spores < reroll ? ' disabled' : ''}>Re-roll · <span class="num">${reroll}</span></button>
          <button type="button" class="btn primary" data-do="leave">Next: ${STAGES[nextStage]} · <span class="num">${nextTarget}</span></button>
        </div>
        <p class="xp-line xp-quiet">Season ${nextSeason}${nextBoss}. Deck <span class="num">${Object.keys(st.deck).length}</span>${st.items.length ? ` · Items: ${st.items.map((i) => ITEM_NAMES[i]).join(', ')}` : ''}</p>
        ${mutationRow(st)}
      </div>`;
  };

  const endView = (st: RunState) => {
    const m = st.summary!;
    return `
      <div class="xp-play">
        ${header(st)}
        <div class="xp-end">
          <h2>${m.won ? 'The run is won' : 'Run over'}</h2>
          <p>${m.won ? 'All 8 seasons.' : `Season <span class="num">${m.season}</span>, ${STAGES[m.stage]!.toLowerCase()} challenge.`}</p>
          <p class="xp-quiet">Best hand <span class="num">${m.bestHand}</span> · Hands <span class="num">${m.handsPlayed}</span> · Deck <span class="num">${m.deckSize}</span></p>
          <p class="xp-quiet">${m.mutations.length ? m.mutations.map((x) => MUTATION_INFO[x].name).join(', ') : 'No mutations'}</p>
          <div class="xp-buttons"><button type="button" class="btn primary" data-do="new">New run</button><button type="button" class="btn ghost" data-do="list">Back</button></div>
        </div>
      </div>`;
  };

  const startView = () => `
    <div class="levels-inner">
      <header class="levels-head">
        <button class="icon-only xp-back" type="button" aria-label="Back"><span class="i" data-icon="back"></span></button>
        <h2>Spores</h2>
      </header>
      <p class="xp-line xp-quiet">8 seasons of 3 challenges. Place cards on the board and beat the target.</p>
      <div class="xp-table">${(Object.keys(HAND_TABLE) as HandType[]).reverse().map((t) => `<span>${TYPE_NAMES[t]}</span><span class="num">+${HAND_TABLE[t].bonus} ×${HAND_TABLE[t].mult}</span>`).join('')}</div>
      <p class="xp-line xp-quiet">Touching tiles +1 multiplier each; a line of 3 or more +2.</p>
      <div class="menu-buttons"><button type="button" class="btn primary big" data-do="new">New run</button></div>
    </div>`;

  const render = () => {
    const st = s;
    root.innerHTML = !st ? startView() : st.phase === 'PLAY' ? playView(st) : st.phase === 'SHOP' ? shopView(st) : endView(st);
    if (st?.phase === 'PLAY') {
      root.querySelector('.xp-board-slot')!.replaceWith(host.svg);
      paintBoard(st);
    }
    fillIcons(root);
    // the score on the game's LED, in the score's ivory ink
    const led = root.querySelector<HTMLElement>('.xp-led');
    if (led) {
      const text = led.dataset.led!;
      drawLedCells(led.querySelector('canvas')!, text, false, 'ivory', ledFitScale(text, 158));
    }
    // the game's Seeds icon beside every Seeds number
    for (const n of root.querySelectorAll('.xp-seeds, .xp-price')) n.append(seedIcon(14));
    root.querySelector('.xp-back')?.addEventListener('click', onBack);
    root.querySelectorAll<HTMLElement>('[data-card]').forEach((b) => b.addEventListener('click', () => tapCard(Number(b.dataset.card))));
    root.querySelectorAll<HTMLElement>('[data-offer]').forEach((b) => b.addEventListener('click', () => act({ t: 'Buy', offer: Number(b.dataset.offer) })));
    root.querySelectorAll<HTMLElement>('[data-item]').forEach((b) =>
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
    root.querySelectorAll<HTMLElement>('[data-terrain]').forEach((b) =>
      b.addEventListener('click', () => {
        groundFor = '';
        act({ t: 'UseItem', index: terrainPick!.index, hex: terrainPick!.hex!, terrain: b.dataset.terrain as Terrain });
      }),
    );
    root.querySelectorAll<HTMLElement>('[data-do]').forEach((b) =>
      b.addEventListener('click', () => {
        const what = b.dataset.do;
        if (what === 'play') act({ t: 'Play', cards: selected.map((id, i) => ({ id, hex: placed[i]! })) });
        else if (what === 'discard') act({ t: 'Discard', ids: [...selected] });
        else if (what === 'reroll') act({ t: 'Reroll' });
        else if (what === 'leave') act({ t: 'Leave' });
        else if (what === 'new') startRun();
        else if (what === 'list') onBack();
        else if (what === 'cancel') {
          terrainPick = null;
          render();
        }
      }),
    );
  };

  if (fixedSeed !== undefined) startRun();
  else render();
  return () => undefined;
};
