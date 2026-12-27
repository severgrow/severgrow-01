// FACE DOWN: the rules (src/facedown/rules.ts), and the promise that a player's picture of a match never holds a number
// they may not know.
import { describe, expect, it } from 'vitest';
import { apply, createCards, legalActions, mulberry32, newMatch } from '../../src/engine/index.js';
import type { Action, Card, Player, State, Terrain, Tile } from '../../src/engine/index.js';
import { KIND, applyFace, fightsOf, hiddenKeys, isFaceDown, kindUnder, openFaceDown, shownTo, viewFace } from '../../src/facedown/index.js';
import type { FaceState, Kind } from '../../src/facedown/index.js';

const card = (id: number, rank: number, suit = 0): Card => ({ id, rank, suit }) as Card;
const at = (tiles: Record<string, [Player, number, Kind?]>, hand: Card[]): FaceState => {
  const base = openFaceDown(11);
  return {
    ...base, terrain: Object.fromEntries(Object.keys(base.terrain).map((k) => [k, 'normal'])) as Record<string, Terrain>, turnPlayer: 0, actor: 0, phase: 'ACT', hands: [hand, base.hands[1]],
    board: { ...base.board, ...Object.fromEntries(Object.entries(tiles).map(([k, [owner, strength, down]]) => [k, { owner, strength, ...(down ? { down } : {}) } as Tile])) },
  };
};
const grow = (id: number, q: number, r: number): Action => ({ t: 'Sprout', card: id, coord: { q, r } });
const facing = () => at({ '-1,1': [0, 5, 1], '0,0': [1, 6, 2], '1,-1': [1, 4, 1] }, [card(1, 6), card(2, 8), card(3, 2)]);

describe('laying', () => {
  it('a tile on empty land lies face down, and remembers only how it was laid', () => {
    const s = applyFace(at({}, [card(1, 7), card(2, 2)]), grow(1, -1, 1));
    expect(s.board['-1,1']).toEqual({ owner: 0, strength: 7, down: KIND.grow });
    expect(viewFace(s, 1).board['-1,1']).toEqual({ owner: 0, strength: 0, down: KIND.grow });
    expect(viewFace(s, 0).board['-1,1']!.strength).toBe(7);
  });
  it('strengthening lays the tile face down again', () => {
    const s = applyFace(at({ '-1,1': [0, 5] }, [card(2, 8), card(3, 2)]), grow(2, -1, 1));
    expect(s.board['-1,1']).toMatchObject({ strength: 8, down: KIND.strengthened });
    expect(shownTo(s, 1).lastResolution!.strengthen).toMatchObject({ from: 0, to: 0 });
  });
});

describe('fighting', () => {
  it('a card that is not higher is lost to the throw pile, uses the Grow, and turns the tile up', () => {
    const s = applyFace(facing(), grow(1, 0, 0));
    expect(s.board['0,0']).toEqual({ owner: 1, strength: 6 });
    expect([s.sproutsThisTurn, s.hands[0].map((c) => c.id), s.discard.at(-1)!.id]).toEqual([1, [2, 3], 1]);
    expect(s.faceDown.seen[1]).toEqual([[KIND.growFront, 6]]);
    expect(s.history!.at(-1)).toEqual({ t: 'Discard', player: 0, card: 1 });
  });
  it('a higher card takes the tile and lies face up', () => {
    const s = applyFace(facing(), grow(2, 0, 0));
    expect(s.board['0,0']).toEqual({ owner: 0, strength: 8 });
    expect(fightsOf(facing(), grow(2, 0, 0))).toEqual([{ key: '0,0', card: 2, rank: 8, stood: 6, won: true, hidden: true }]);
  });
  it('a tile lying face up is taken by the ordinary rule: too low is not a move at all', () => {
    const s = at({ '-1,1': [0, 5, 1], '0,0': [1, 6] }, [card(1, 6), card(2, 8)]);
    expect(() => applyFace(s, grow(1, 0, 0))).toThrow();
    expect(kindUnder(applyFace(s, grow(2, 0, 0)).board['0,0'])).toBeNull();
  });
  it('one Grow a turn, a lost one included', () => {
    expect(() => applyFace(applyFace(facing(), grow(1, 0, 0)), grow(2, 1, -1))).toThrow();
  });
  // OWNER CHANGED THE RULE (2026-12-27: "the tiles that are growing after the cancelled tiles shouldn't even grow").
  // They used to land and then wither with their cards.
  const three = (...hexes: [number, number][]): Action => ({ t: 'Bloom', cards: [1, 2, 3], hexes: hexes.map(([q, r]) => ({ q, r })) });
  const fours = () => [card(1, 4, 0), card(2, 4, 1), card(3, 4, 2)];
  it('a Bloom stops at a lost fight: that card is lost, the ones behind it never grow and stay in the hand', () => {
    const s = at({ '-1,1': [0, 5, 1], '0,0': [1, 6, 2], '1,-1': [1, 3, 1] }, fours()), out = applyFace(s, three([0, 0], [1, 0], [1, 1]));
    expect(out.board['0,0']).toEqual({ owner: 1, strength: 6 });
    expect([out.board['1,0'], out.board['1,1']]).toEqual([null, null]);
    expect([out.hands[0].map((c) => c.id), out.discard.at(-1)!.id]).toEqual([[2, 3], 1]);
    expect(out.discard.length).toBe(s.discard.length + 1);
    expect(out.history!.slice(s.history!.length).filter((e) => e.t === 'Sever')).toEqual([]);
  });
  it('a card behind a lost fight starts no fight of its own, so it turns nothing up', () => {
    const s = at({ '-1,1': [0, 5, 1], '0,0': [1, 6, 2], '1,-1': [1, 9, 1], '1,0': [1, 2, 1] }, fours()), bloom = three([1, 0], [0, 0], [2, 0]), out = applyFace(s, bloom);
    expect(fightsOf(s, bloom).map((f) => f.key)).toEqual(['0,0']);
    expect(out.board['1,0']).toEqual(s.board['1,0']);
    expect(out.faceDown.seen[1]).toEqual([[KIND.growFront, 6]]);
  });
  it('a card that still touches your land another way grows; fights go outward from home, in whatever order the cards were laid', () => {
    const s = at({ '-1,1': [0, 5, 1], '0,0': [1, 6, 2], '1,-1': [1, 9, 1], '1,0': [1, 2, 1] }, fours()), bloom = three([1, 0], [0, 0], [0, 1]), out = applyFace(s, bloom);
    expect(fightsOf(s, bloom).map((f) => [f.key, f.won])).toEqual([['0,0', false], ['1,0', true]]);
    expect([out.board['0,1'], out.board['1,0']]).toMatchObject([{ owner: 0, strength: 4 }, { owner: 0, strength: 4 }]);
    expect(out.hands[0]).toEqual([]);
  });
  it('a Bomb takes a tile without showing what it was', () => {
    const s = at({ '-1,1': [0, 5, 1], '0,0': [1, 6, 2] }, [{ id: 90, suit: null, rank: 0 } as Card, card(3, 2)]);
    const out = applyFace(s, { t: 'PlayFruit', card: 90, target: { q: 0, r: 0 } });
    expect(out.board['0,0']).toBeNull();
    expect([out.history!.at(-1), out.lastResolution!.fruit!.strength]).toEqual([expect.objectContaining({ strength: 0 }), 0]);
  });
});

describe('what a player may know', () => {
  it('two matches that differ only in hidden numbers look exactly the same', () => {
    const one = facing(), two = at({ '-1,1': [0, 5, 1], '0,0': [1, 1, 2], '1,-1': [1, 9, 1] }, one.hands[0]);
    expect(viewFace(one, 0)).toEqual(viewFace(two, 0));
    expect(legalActions(viewFace(one, 0))).toEqual(legalActions(viewFace(two, 0)));
    expect(shownTo(one, 0).board).toEqual(shownTo(two, 0).board);
  });
  it('an ordinary match is untouched', () => expect(isFaceDown(newMatch(3) as State)).toBe(false));

  const wander = (seed: number) => {
    const rng = mulberry32(seed), rank = new Map(createCards(openFaceDown(seed).config).map((c) => [c.id, c.rank]));
    let s = openFaceDown(seed), start = s, moves = 0, fights = 0, kept = 0;
    const log: Action[] = [];
    while (s.phase !== 'GAME_OVER') {
      const legal = legalActions(viewFace(s, s.actor)), grows = legal.filter((a) => a.t !== 'EndAct' && a.t !== 'Discard'), pick = grows.length ? grows : legal, a = pick[Math.floor(rng() * pick.length)]!;
      fights += fightsOf(s, a).filter((f) => f.hidden).length;
      const before = JSON.stringify(s), next = applyFace(s, a);
      expect(JSON.stringify(s)).toBe(before);
      expect(next.history!.length).toBeGreaterThanOrEqual(s.history!.length + (a.t === 'EndAct' ? 0 : 1));
      // land a move lays never withers in that same move, and a Bloom's cards are laid, lost or still in the hand
      const news = next.history!.slice(s.history!.length), mover = s.turnPlayer;
      if (a.t === 'Bloom') {
        const lost = news.filter((e) => e.t === 'Discard').length, laid = news.flatMap((e) => (e.t === 'Bloom' ? e.hexes : []));
        expect(news.some((e) => e.t === 'Sever' && e.player === mover)).toBe(false);
        for (const h of laid) expect(next.board[`${h.q},${h.r}`]?.owner).toBe(mover);
        expect(s.hands[mover].length - next.hands[mover].length).toBe(laid.length + lost);
        if (laid.length + lost < a.cards.length) kept++;
      }
      s = next; log.push(a); moves++;
      for (const me of [0, 1] as Player[]) {
        if (s.phase === 'GAME_OVER') continue;
        const seen = shownTo(s, me), view = viewFace(s, me);
        for (const k of hiddenKeys(s, me)) expect([seen.board[k]!.strength, view.board[k]!.strength]).toEqual([0, 0]);
        // every growing card named in the other player's history has fought, or is not named
        for (const e of seen.history!) if ((e.t === 'Sprout' || e.t === 'Bloom') && e.player !== me) expect('card' in e ? [e.card] : e.cards).toEqual(expect.not.arrayContaining([...rank.keys()]));
      }
      // cards are never made or lost
      expect(s.deck.length + s.hands[0].length + s.hands[1].length + s.discard.length).toBeLessThanOrEqual(rank.size);
    }
    return { s, start, log, moves, fights, kept };
  };
  it('random play: every match ends, stays secret, and replays from its log to the same position', () => {
    let fights = 0, kept = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = wander(seed);
      fights += g.fights; kept += g.kept;
      expect(g.log.reduce(applyFace, g.start)).toEqual(g.s);
      expect(JSON.parse(JSON.stringify(g.s))).toEqual(g.s);
      expect(shownTo(g.s, 0)).toBe(g.s);
    }
    expect(fights).toBeGreaterThan(20);
    expect(kept).toBeGreaterThan(3);
  }, 60_000);
  it('with nothing hidden in the way, a move is the engine’s own', () => {
    const s = at({ '-1,1': [0, 5, 1] }, [card(1, 7), card(2, 2)]), { faceDown: _note, ...plain } = s;
    const mine = applyFace(s, grow(1, 0, 0)), theirs = apply(plain, grow(1, 0, 0));
    expect(mine.history).toEqual(theirs.history);
    expect(mine.board['0,0']).toEqual({ ...theirs.board['0,0'], down: KIND.growFront }); // two steps from their home
  });
});
