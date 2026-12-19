// THE DESK WINDOW ON THE PAGE (owner, 2026-12-18). The score plate is gone ("i dont love the score
// board and your turn thing --- led display was supposed to do that") and one window takes the space
// above the cockpit: the pacts, the match chat, the Planet, the global chat. Its pure rules are pinned
// in desk-window-plan.test.ts; these pin how the page keeps them (owner, same day: "not too many frames
// or contours, dark glass view, across the game the same language visually -- everything aligned").
// web/e2e/desktop-input.ts and web/e2e/match-chat.ts prove it in the built game.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DESK_NEWS_EVENT, DESK_PANE_EVENT, DESK_SHOW_EVENT } from '../src/logic/desk-window-plan';
import { barFor } from '../src/online/endgame-planet';
import { DESK } from '../../src/strings';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const strip = (s: string) => s.replace(/\/\*[^]*?\*\//g, '');
const css = strip(read('../src/app/desk-window.css'));
const ts = read('../src/app/desk-window.ts');

describe('desk window: where it lives', () => {
  it('is a computer thing: the desktop quarters only, never on a phone, never in the tutorial or a short band', () => {
    expect(css).toMatch(/#desk-window \{ display: none; \}/);
    expect(css).toMatch(/html\.slim-hud\[data-layout='side'\]\[data-quad='1'\] #desk-window:not\(\[hidden\]\):not\(\[data-fit='0'\]\) \{ display: grid; \}/);
    expect(css).toMatch(/html\.futa04-tutorial #desk-window \{ display: none !important; \}/);
    // The same test in the code: it builds nothing while the screen cannot show it.
    expect(ts).toMatch(/root\.dataset\.quad === '1' && root\.dataset\.layout === 'side'/);
    expect(ts).toContain("!root.classList.contains('futa04-tutorial')");
  });

  it('replaces the score plate: no plate, no shared column, mounted once from main and painted with the HUD', () => {
    expect(existsSync(new URL('../src/app/match-plate.ts', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../src/app/match-plate.css', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../src/logic/desk-column.ts', import.meta.url))).toBe(false);
    const main = read('../src/main.ts');
    expect(main).not.toMatch(/match-plate|matchPlate/);
    expect((main.match(/mountDeskWindow\(/g) ?? []).length).toBe(1);
    expect(read('../src/app/lessons.ts')).toMatch(/deskWindow\?\.paint\(/);
    expect(read('../src/online/chat/view.ts')).not.toMatch(/desk-column|PLATE_RAISED_VAR|underPlate/);
  });
});

describe('desk window: one glass', () => {
  it('wears no frame, no contour and no blur of its own; the keys keep their own focus ring', () => {
    expect(css).not.toMatch(/\bborder(-(?!radius)[a-z-]+)?:(?!\s*(?:0\b|none))/);
    expect(css).not.toMatch(/backdrop-filter/);
    // The only outline is the focus ring.
    for (const m of css.match(/[^{}]*\{[^}]*\boutline:[^;]*;/g) ?? []) {
      expect(m).toMatch(/:focus(-visible)?\s*\{/);
    }
    expect(css).toMatch(/\.dw-key:focus-visible \{ outline: 2px solid var\(--instrument-selection/);
  });

  it('insets everything by one gutter and speaks in the instrument\'s one label voice', () => {
    expect(css).toMatch(/--dw-gutter: 12px;/);
    expect(css).toMatch(/--dw-label: 700 var\(--instrument-label-size, \.6875rem\)/);
    expect(css).toMatch(/\.dw-head \{[^}]*padding: 0 var\(--dw-gutter\);/);
    // Every pane reads the same gutter and label: PACT, the match chat, the global chat, the Planet.
    const pact = strip(read('../src/pact-mode/pact-mode.css'));
    expect(pact).toMatch(/#pact-desk \{[^}]*padding: 4px var\(--dw-gutter, 12px\) var\(--dw-gutter, 12px\);/);
    // The pact's goal never leaves one word alone on its own line ("SURROUND HOME BY TURN / 5"): every
    // goal the panes show, yours and the table's (2026-12-19: the pop-up gave way to the PACT window,
    // which shares these panes with the desk).
    expect(pact).toMatch(/\.pact-panes :is\(\.pp-goal, \.pc-goal\) \{[^}]*text-wrap: balance;/);
    // YOUR PACT BESIDE THE TABLE (desktop pictures, 2026-12-19: at 1440 x 900 "TAKE 4 TURNS IN A ROW"
    // read as four lines beside its plate, in a column a third of the window wide). While the two
    // columns stand side by side, the plate sits over its goal, which then has the column's width.
    const wide = pact.match(/@container dw-pane \(min-width: 521px\) \{([^]*?)\n\}/)?.[1] ?? '';
    expect(wide).toMatch(/#pact-desk \.pp-line \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
    // Its plate's band is a table row's inside height (44 - 2 x 4), centred: the two plates share a line.
    expect(pact).toMatch(/#pact-window \.pact-row, #pact-desk \.pact-row \{[^}]*min-height: 44px;[^}]*padding: 4px 8px;/);
    expect(wide).toMatch(/#pact-desk \.pp-line \{[^}]*grid-template-rows: 36px auto auto;/);
    expect(wide).toMatch(/#pact-desk \.pp-line \.pact-plate \{[^}]*align-self: center;/);
    expect(wide).toMatch(/#pact-desk \.pp-line \.pact-plate \{[^}]*grid-row: 1;/);
    const chat = strip(read('../src/online/chat/chat.css'));
    expect(chat).toMatch(/\.match-chat\[data-desk='true'\] \.match-chat-head h2\{font:var\(--dw-label/);
    expect(chat).toMatch(/\.match-chat\[data-desk='true'\] \.match-chat-panel\{[^}]*backdrop-filter:none;/);
    expect(chat).toMatch(/\.match-chat\[data-desk='true'\] \.match-chat-close\{display:none;\}/);
    const world = strip(read('../src/online/online.css'));
    expect(world).toMatch(/#online-world-chat-panel\[data-desk='true'\] \{[^}]*[^-]backdrop-filter: none !important;/);
    expect(world).toMatch(/#online-world-chat-panel\[data-desk='true'\] \.world-panel-title \{[^}]*font: var\(--dw-label/);
    expect(css).toMatch(/\.dw-pane \.go-world-title \{ font: var\(--dw-label\)/);
    // Both chats' logs: messages on the gutter, below the title, scrolling out under a still 12 px fade.
    expect(chat).toMatch(/\.match-chat\[data-desk='true'\] \.match-chat-log\{padding:12px var\(--dw-gutter,12px\) 6px;[^}]*mask-image:linear-gradient\(to bottom,transparent,#000 12px\);\}/);
    expect(world).toMatch(/#online-world-chat-panel\[data-desk='true'\] \.world-chat-list \{[^}]*padding: 12px 0 6px;[^}]*mask-image: linear-gradient\(to bottom, transparent, #000 12px\);/);
    // THE TITLE KEEPS ITS LINE (desktop pictures, 2026-12-19: on a 1440 x 900 laptop the global chat's
    // title shrank from 13 px to 9 px under a long log, and the log's first line sat on its letters).
    // The head is a column-flex child with min-height 0, so it must not shrink.
    expect(world).toMatch(/#online-world-chat-panel\[data-desk='true'\] \.world-chat-head \{[^}]*flex: none;/);
    // ...and the log keeps the panes' 8 px below it: what scrolls past fades out under the title, not on
    // its letters (the same day: it was pulled up 8 px, flush against the title).
    expect(world).not.toMatch(/#online-world-chat-panel\[data-desk='true'\] \.world-chat-list \{[^}]*margin-top: -/);
    // The match chat the same: its head ends 3 px under the opponent's name, so its log keeps 8 px
    // more (at 1440 x 900 a scrolled message faded out against the name line, 2026-12-19).
    expect(chat).toMatch(/\.match-chat\[data-desk='true'\] \.match-chat-log\{margin-top:8px;\}/);
  });

  it('keeps every key a 44 px target at least, and still at rest', () => {
    expect(css).toMatch(/--dw-key: max\(44px,/);
    expect(css).toMatch(/\.dw-key \{[^}]*min-width: 44px;[^}]*min-height: 44px;/);
    expect(css).not.toMatch(/animation:|infinite/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.dw-key \{ transition: none; \}/);
    expect(css).toMatch(/html\.reduce-motion \.dw-key \{ transition: none; \}/);
  });

  it('shows the whole Planet, turned to your land, still at rest; a tap still flies in', () => {
    const pane = read('../src/online/endgame-planet.ts');
    expect(pane).toMatch(/\.\.\.\(inMatch \? \{ drift: false, wholeOpen: true \} : \{\}\)/);
    const planet = read('../src/sphere/planet.ts');
    expect(planet).toContain('const open = hooks.wholeOpen ? clampZoom(0) : clampZoom(zoomFor(openTile(hooks)));');
    // Taps keep flying in to the window's close tile size: only the opening changes.
    expect(planet).toMatch(/if \(tilePx\(\) < TAP_TILE_PX\) \{\s*flyToCell\(index, clampZoom\(zoomFor\(openTile\(hooks\)\)\)\);/);
  });

  it('keeps the Planet pane\'s foot quiet until the world is there, and says why in the label voice', () => {
    // No "pick a tile" under "could not load": the hint waits for the world (loading or failed).
    expect(barFor({ kind: 'none' }, false, true, false)).toEqual({ line: '', spoken: '', key: null });
    expect(barFor({ kind: 'none' }, false, true)).toEqual({ line: DESK.planetHint, spoken: DESK.planetHint, key: null });
    // The finish card keeps its own hint whatever the world does.
    expect(barFor({ kind: 'none' }, false, false, false).line).toBe(barFor({ kind: 'none' }, false).line);
    // ...in the mouse's words on a computer (desktop pictures, 2026-12-19: "TAP A TILE" under a mouse).
    expect(barFor({ kind: 'none' }, false, false, true, true)).toEqual({ line: 'Click a tile', spoken: 'Click a tile', key: null });
    expect(barFor({ kind: 'none' }, false, false, true, false).line).toBe('Tap a tile');
    const pane = read('../src/online/endgame-planet.ts');
    expect(pane).toContain('barFor(tileOf(selected), armed !== null && armed === selected, inMatch, world !== null, mouseFirst())');
    expect(css).toMatch(/\.dw-pane \.go-world-note \{[^}]*font: var\(--dw-label\);[^}]*text-transform: uppercase;/);
  });

  it('lets the Planet\'s space fade into the glass with a still mask (no edge, no frame asked for)', () => {
    expect(css).toMatch(/\.dw-pane \.go-world-surface > \.planet-canvas \{[^}]*mask-image: linear-gradient/);
  });
});

describe('desk window: how it behaves', () => {
  it('measures only on change (resize, the cockpit moving, the dock resizing), never on a timer', () => {
    expect(ts).not.toMatch(/setInterval|MutationObserver/);
    expect(ts).toContain("window.addEventListener('resize', schedule)");
    expect(ts).toContain("window.addEventListener('futasaku:cockpit-moved', schedule)");
    expect(ts).toMatch(/new ResizeObserver\(schedule\)/);
  });

  it('keeps out of the way of the draw piles at their biggest and of anything carried above the cockpit', () => {
    expect(ts).toMatch(/--draw-pile-scale/);
    expect(ts).toMatch(/pile\.offsetHeight \* scale \* 1\.035/);
    // Owner, 2026-12-19: PACT left the board for its own window, so the plates' rail (once listed
    // here) is gone; what the dock carries above the box is still cleared.
    expect(ts).toContain("const above = [...(document.getElementById('dock')?.children ?? [])];");
    expect(ts).toMatch(/c\.bottom <= r\.top \+ 1\) bottom = Math\.min\(bottom, c\.top\)/);
  });

  it('builds a match that became wide mid-match at once, not at the next move', () => {
    expect(ts).toMatch(/if \(up\(\) && last && \(last\.match !== match \|\| \(last\.over && !over\)\)\) \{ api\.paint\(last\); return; \}/);
  });

  it('talks to its panes by three window events', () => {
    expect(DESK_PANE_EVENT).toBe('futasaku:desk-pane');
    expect(DESK_SHOW_EVENT).toBe('futasaku:desk-show');
    expect(DESK_NEWS_EVENT).toBe('futasaku:desk-news');
    expect(ts).toContain('window.addEventListener(DESK_SHOW_EVENT');
    expect(ts).toContain('window.addEventListener(DESK_NEWS_EVENT');
  });

  it('the cockpit\'s chat key asks the window first, and the chat goes home whenever its pane hides', () => {
    const chat = read('../src/online/chat/view.ts');
    expect(chat).toMatch(/dispatchEvent\(new CustomEvent\(DESK_SHOW_EVENT, \{ detail: 'chat', cancelable: true \}\)\)/);
    expect(chat).toMatch(/hide: \(\) => \{\s*if \(!stopped && ctl\.state\(\)\.open\) setOpen\(false, true\);\s*leaveDesk\(\);/);
    // In the window the chat is a pane: Escape lets go of the message line only, an outside click never shuts it.
    expect(chat).toMatch(/e\.key === 'Escape' && deskHost/);
    expect(chat).toMatch(/!deskHost &&\s*!root\.contains/);
    const world = read('../src/online/territory-chat.ts');
    expect(world).toMatch(/hide: home,\s*dispose: home,/);
  });
});
