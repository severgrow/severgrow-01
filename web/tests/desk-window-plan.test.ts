// THE DESK WINDOW (owner, 2026-12-18): on a computer the score plate goes (the LED already shows the
// score and the turn) and one window takes the space above the cockpit: the pacts in a PACT match, the
// match chat in an online duel, the Planet and the global chat. These are its pure rules.
import { describe, expect, it } from 'vitest';
import {
  DESK_GAP, DESK_MIN_HEIGHT, DESK_MIN_WIDTH, DESK_PANES, deskKicker, deskPanes, deskWindowBox, openingPane, rememberedPane,
} from '../src/logic/desk-window-plan';

const none = { pact: false, chat: false, planet: false, world: false };

describe('desk window: which panes a match has', () => {
  it('keeps one order: this match first, then the world around it', () => {
    expect(DESK_PANES).toEqual(['pact', 'chat', 'planet', 'world']);
    expect(deskPanes({ pact: true, chat: true, planet: true, world: true })).toEqual(['pact', 'chat', 'planet', 'world']);
    expect(deskPanes({ ...none, world: true, planet: true })).toEqual(['planet', 'world']);
  });

  it('has no panes (so no window) where nothing applies, as in a build without the Planet', () => {
    expect(deskPanes(none)).toEqual([]);
    expect(openingPane([], 'planet')).toBeNull();
  });

  it('a practice match shows the Planet and the global chat; a duel adds its chat; a PACT match its table', () => {
    expect(deskPanes({ ...none, planet: true, world: true })).toEqual(['planet', 'world']);
    expect(deskPanes({ ...none, chat: true, planet: true, world: true })).toEqual(['chat', 'planet', 'world']);
    expect(deskPanes({ ...none, pact: true, planet: true, world: true })).toEqual(['pact', 'planet', 'world']);
  });
});

describe('desk window: the pane a match opens on', () => {
  it('a PACT match opens on the table, whatever was chosen before', () => {
    expect(openingPane(['pact', 'planet', 'world'], 'world')).toBe('pact');
  });

  it('a duel opens on its chat', () => {
    expect(openingPane(['chat', 'planet', 'world'], 'planet')).toBe('chat');
  });

  it('any other match opens where the player left the window, else on its first pane', () => {
    expect(openingPane(['planet', 'world'], 'world')).toBe('world');
    expect(openingPane(['planet', 'world'], null)).toBe('planet');
    // a remembered pane this match does not have (the table, after a PACT match) is passed over
    expect(openingPane(['planet', 'world'], 'pact')).toBe('planet');
  });

  it('reads back only a known pane from storage', () => {
    expect(rememberedPane('world')).toBe('world');
    expect(rememberedPane('planet')).toBe('planet');
    expect(rememberedPane('score')).toBeNull();
    expect(rememberedPane('')).toBeNull();
    expect(rememberedPane(null)).toBeNull();
  });
});

describe('desk window: where it sits', () => {
  it('takes the cockpit\'s width, 8 px under the header and 8 px above the cockpit, in whole pixels', () => {
    expect(DESK_GAP).toBe(8);
    // 1440 x 900: header rail ends at 100, the cockpit spans 777..1385 and starts at 502
    expect(deskWindowBox({ top: 100, bottom: 502, left: 777, right: 1385 })).toEqual({ left: 777, top: 108, width: 608, height: 386 });
    expect(deskWindowBox({ top: 100.4, bottom: 502.6, left: 777.3, right: 1384.8 })).toEqual({ left: 777, top: 108, width: 608, height: 387 });
  });

  it('is not there when the band is too short or too narrow for a pane to do its job', () => {
    expect(DESK_MIN_HEIGHT).toBe(180);
    expect(DESK_MIN_WIDTH).toBe(300);
    expect(deskWindowBox({ top: 100, bottom: 100 + 16 + 180, left: 0, right: 600 })).not.toBeNull();
    expect(deskWindowBox({ top: 100, bottom: 100 + 16 + 179, left: 0, right: 600 })).toBeNull();
    expect(deskWindowBox({ top: 100, bottom: 600, left: 0, right: 299 })).toBeNull();
    expect(deskWindowBox({ top: Number.NaN, bottom: 600, left: 0, right: 600 })).toBeNull();
  });
});

describe('desk window: its small line', () => {
  it('names the kind of match, then its own word when that adds something', () => {
    expect(deskKicker('Practice', 'Medium')).toBe('Practice · Medium');
    expect(deskKicker('Pact', 'Hard')).toBe('Pact · Hard');
    expect(deskKicker('Level 3', 'level 3 ')).toBe('Level 3');
    expect(deskKicker('Duel', '')).toBe('Duel');
  });
});
