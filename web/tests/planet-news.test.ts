// WHAT HAPPENED WHILE YOU WERE AWAY (web/src/online/world/news.ts) and WHO WROTE THIS (world/people.ts):
// the two ways the Planet leads from a line of words to another player (2026-12-21).
import { describe, expect, it } from 'vitest';
import { worldNeighbours } from '../../server/src/world.js';
import { ONLINE } from '../../src/strings.js';
import { lastVisit, newsSince, rememberVisit, VISIT_BEHIND, VISIT_KEY, visitOf } from '../src/online/world/news.js';
import { peopleOf, personOf } from '../src/online/world/people.js';

const claim = (cellId: string, owner: string, claimedAt = 1) => ({
  cellId, ownerId: owner, ownerName: owner[0]!.toUpperCase() + owner.slice(1), ownerTag: owner.slice(0, 4), ownerLevel: 3, colour: `#${owner.length}0a0a0`, claimedAt,
});
const world = (...claims: ReturnType<typeof claim>[]) => ({ claims });
const beside = worldNeighbours('0,0');
/** My two joined tiles, and Maple with one far away. */
const home = [claim('0,0', 'me', 1), claim(beside[0]!, 'me', 2)];
const before = world(...home, claim('9,0', 'maple', 3));
const visit = visitOf(before, 'me');

describe('the news of a visit', () => {
  it('a first visit, a quiet world and another account have none', () => {
    expect(newsSince(null, before, 'me')).toBeNull();
    expect(newsSince(visit, before, 'me')).toBeNull();
    expect(newsSince(visitOf(before, 'maple'), before, 'me')).toBeNull();
  });

  it('a tile somebody took comes first, and points at that tile', () => {
    const after = world(claim('0,0', 'maple', 9), home[1]!, claim('9,0', 'maple', 3), claim('9,1', 'maple', 10));
    expect(newsSince(visit, after, 'me')).toEqual({ kind: 'lost', line: 'Maple took your tile', cellId: '0,0' });
    const both = world(claim('0,0', 'maple', 9), claim(beside[0]!, 'oak', 9));
    expect(newsSince(visit, both, 'me')?.line).toBe('You lost 2 tiles');
  });

  it('a tile I sold is not one that was taken', () => {
    expect(newsSince(visit, world(home[1]!, claim('9,0', 'maple', 3)), 'me')).toBeNull();
  });

  it('a player who stood behind me and now stands ahead passed me', () => {
    const after = world(...home, claim('9,0', 'maple', 3), claim('9,1', 'maple', 8), claim('10,0', 'maple', 9));
    const news = newsSince(visit, after, 'me')!;
    expect(news.kind).toBe('passed');
    expect(news.line).toBe('Maple passed you');
    expect(after.claims.find((c) => c.cellId === news.cellId)?.ownerId).toBe('maple');
  });

  it('a new tile touching mine is a new neighbour; one that was already there is not', () => {
    const near = beside.find((id) => id !== beside[0])!;
    expect(newsSince(visit, world(...home, claim('9,0', 'maple', 3), claim(near, 'maple', 7)), 'me'))
      .toEqual({ kind: 'neighbour', line: 'Maple grew next to you', cellId: near });
    const old = world(...home, claim(near, 'maple', 3));
    expect(newsSince(visitOf(old, 'me'), old, 'me')).toBeNull();
    const others = beside.filter((id) => id !== beside[0]);
    expect(newsSince(visit, world(...home, claim(others[0]!, 'maple', 7), claim(others[1]!, 'oak', 8)), 'me')?.line).toBe('2 players grew next to you');
  });

  it('a better place is good news', () => {
    const third = visitOf(world(claim('0,0', 'me', 5), claim('9,0', 'maple', 1), claim('9,1', 'maple', 2)), 'me');
    expect(third.rank).toBe(2);
    expect(newsSince(third, world(claim('0,0', 'me', 5)), 'me')).toEqual({ kind: 'climbed', line: 'You are now #1', cellId: '0,0' });
  });

  it('the note stays small, and a broken one is no note', () => {
    const crowd = world(...home, ...Array.from({ length: 40 }, (_, i) => claim(`${20 + i * 2},0`, `player${i}`, 10 + i)));
    expect(visitOf(crowd, 'me').behind).toHaveLength(VISIT_BEHIND);
    const kept = new Map<string, string>();
    const kv = { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => void kept.set(k, v), remove: (k: string) => void kept.delete(k) };
    rememberVisit(kv, visit);
    expect(lastVisit(kv)).toEqual(visit);
    for (const bad of ['{no', 'null', '{"me":"me"}', JSON.stringify({ ...visit, mine: [1] })]) { kept.set(VISIT_KEY, bad); expect(lastVisit(kv)).toBeNull(); }
    expect(lastVisit(null)).toBeNull();
  });

  it('every line fits the bar of a 320 px phone beside its key, with the longest name', () => {
    const lines = [ONLINE.worldNewsLost('WWWWWWWW'), ONLINE.worldNewsLostMany(99), ONLINE.worldNewsPassed('WWWWWWWW'), ONLINE.worldNewsPassedMany(12), ONLINE.worldNewsNeighbour('WWWWWWWW'), ONLINE.worldNewsNeighbourMany(12), ONLINE.worldNewsClimbed(1234)];
    for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(28);
  });
});

describe('the person behind a message', () => {
  const people = peopleOf([claim('0,0', 'maple'), claim('1,0', 'maple'), claim('4,0', 'oak')]);
  it('is found by name and #tag, with their colour and level', () => {
    expect(personOf(people, { name: 'Maple', tag: 'mapl' })).toEqual({ ownerId: 'maple', name: 'Maple', level: 3, colour: claim('0,0', 'maple').colour });
  });
  it('is found by #tag alone when the map does not know the name', () => {
    expect(personOf(peopleOf([{ ...claim('0,0', 'maple'), ownerName: null }]), { name: 'Maple', tag: 'mapl' })?.ownerId).toBe('maple');
  });
  it('is nobody without land, with another name, or when two players cannot be told apart', () => {
    expect(personOf(people, { name: 'Fern', tag: 'fern' })).toBeNull();
    expect(personOf(people, { name: 'Oak', tag: 'mapl' })).toBeNull();
    const twins = peopleOf([claim('0,0', 'maple'), { ...claim('5,0', 'maple'), ownerId: 'other' }]);
    expect(personOf(twins, { name: 'Maple', tag: 'mapl' })).toBeNull();
  });
});
