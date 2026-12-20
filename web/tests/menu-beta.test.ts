// The main menu's beta line, locked at the source (owner decision, 2026-10-20).
//
// Placement is a product rule: the line sits BETWEEN the wordmark and the entries — logo → beta line
// → PLAY → TERRITORY → SIGN IN → Settings — so it is seen, tabbed to and read in that order. It is a
// quiet version line (never a fourth button), it is legible and its link is a full 44px tap target,
// and it opens its own sheet. This file guards the wiring and the words; web/e2e/beta-feedback.ts
// proves the behaviour in a real browser and web/e2e/menu-fit.ts proves it still fits every screen.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as STRINGS from '../../src/strings.js';
import { FEEDBACK } from '../../src/strings.js';
import { paintBetaLine, replayEarlyTap } from '../src/feedback/beta-line.js';
import { makeEl, type FakeEl } from './helpers/fake-dom.js';
import { mainSource as mainSourceText } from './helpers/main-source.js';
import { styleSource } from './helpers/style-source.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const html = read('../index.html');
const mountSource = read('../src/feedback/mount.ts');
const styleCss = styleSource();
/** The line's words and link are painted by ONE function, called from the menu's first layout. */
const lineSource = read('../src/feedback/beta-line.ts');
const mainSource = mainSourceText();

const menuSection = html.slice(html.indexOf('<section id="menu"'), html.indexOf('</section>', html.indexOf('<section id="menu"')));
/** The `#menu-beta` rule block, in the stylesheet the menu's first frame is painted with. */
const betaRules = (): string => {
  const start = styleCss.indexOf('\n#menu-beta {');
  expect(start, 'style.css must style #menu-beta').toBeGreaterThan(-1);
  return styleCss.slice(start, styleCss.indexOf('#menu-beta button:focus-visible', start));
};

/** The menu's slot as the page has it (`<p id="menu-beta" hidden>`), and a document to build in. */
const slot = () => {
  const beta = makeEl('p');
  beta.id = 'menu-beta'; beta.hidden = true;
  vi.stubGlobal('document', {
    createElement: makeEl,
    createTextNode: (text: string) => Object.assign(makeEl('#text'), { nodeType: 3, textContent: text }),
  });
  return beta;
};
const wordsOf = (el: FakeEl): string => el.textContent + el.children.map(wordsOf).join('');
const paint = (beta: FakeEl | null) => paintBetaLine(beta as unknown as HTMLElement | null) as unknown as (FakeEl & { type: string; clicks: number }) | null;
afterEach(() => { vi.unstubAllGlobals(); });

describe('the beta line is a quiet version line between the wordmark and the entries', () => {
  it('has one slot in the markup, in source order, empty until the feedback module fills it', () => {
    expect(menuSection).toMatch(/<p id="menu-beta" class="tagline" hidden><\/p>/);
    expect(menuSection.indexOf('class="title"')).toBeLessThan(menuSection.indexOf('id="menu-beta"'));
    expect(menuSection.indexOf('id="menu-beta"')).toBeLessThan(menuSection.indexOf('class="menu-buttons"'));
    // Exactly one beta slot: no second copy anywhere in the page.
    expect(html.match(/id="menu-beta"/g) ?? []).toHaveLength(1);
  });

  it('fills the existing slot and reveals it, on every channel', () => {
    const beta = slot();
    const link = paint(beta)!;
    // The slot is revealed, and reads as one line: the version, then the link.
    expect(beta.hidden).toBe(false);
    expect(wordsOf(beta)).toBe(`${FEEDBACK.betaNote(FEEDBACK.betaVersion)} ${FEEDBACK.betaLink}`);
    expect(beta.children.map((n) => n.tag)).toEqual(['#text', 'button']);
    expect(beta.children[1]).toBe(link);
    expect(link.type).toBe('button');
    // Painted again (the feedback module arriving after the menu): the same link, nothing added.
    expect(paint(beta)).toBe(link);
    expect(beta.children).toHaveLength(2);
    expect(link.heard).toHaveLength(1);
    // A line already in the built page (painted at build time) is revealed, never filled twice.
    const built = slot();
    const builtLink = makeEl('button');
    built.append(Object.assign(makeEl('#text'), { nodeType: 3, textContent: 'FUTASAKU 1.0 · ' }), builtLink);
    expect(paint(built)).toBe(builtLink);
    expect(built.children).toHaveLength(2);
    expect(built.hidden).toBe(false);
    // A page with no slot has no line.
    expect(paint(null)).toBeNull();
  });

  it('a tap made before the report form has loaded is kept, and opens it once when it arrives', () => {
    const beta = slot();
    const link = paint(beta)!;
    link.clicks = 0;
    (link as unknown as { click: () => void }).click = () => { link.clicks += 1; };
    // nothing was tapped: the form arriving opens nothing
    replayEarlyTap(link as unknown as HTMLButtonElement);
    expect(link.clicks).toBe(0);
    // an early tap (twice, impatiently) is remembered, and replayed as ONE press
    link.fire('click'); link.fire('click');
    replayEarlyTap(link as unknown as HTMLButtonElement);
    expect(link.clicks).toBe(1);
    replayEarlyTap(link as unknown as HTMLButtonElement);
    expect(link.clicks).toBe(1);
    // once the feedback module owns the link, its taps are its own: nothing is remembered
    link.dataset.owned = '1';
    link.fire('click');
    replayEarlyTap(link as unknown as HTMLButtonElement);
    expect(link.clicks).toBe(1);
    expect(() => replayEarlyTap(null)).not.toThrow();
  });

  it('is painted with the other menu keys, through the one function', () => {
    // Painted with the other menu keys (owner, 2026-10-22: everything on the menu appears at once),
    // and the feedback module paints through the same function if it arrives first.
    const layout = mainSource.slice(mainSource.indexOf('function layoutMenu('), mainSource.indexOf('function layoutMenu(') + 6000);
    expect(layout).toContain("paintBetaLine(document.getElementById('menu-beta'))");
    expect(mountSource).toContain("paintBetaLine(document.getElementById('menu-beta'))");
    // The old rule that hid it on the product menu is gone (owner, 2026-10-20).
    expect(mountSource).not.toMatch(/note\.hidden = FEATURES\.campaign/);
    // It never creates a duplicate element of its own.
    expect(mountSource).not.toMatch(/note\.id = 'menu-beta'/);
  });

  it('carries the version and the link words from the one strings module', () => {
    // PINNED to the shipped value, not merely the shape: the menu line is what a player reads, so a
    // silent drift (0.7 -> 0.8 half-deployed) must fail here rather than ship. Bump this in the same
    // commit that bumps FEEDBACK.betaVersion.
    // 0.7 -> 0.75 with the owner's "planet standard" polish pass (2026-11-04); 0.75 -> 0.8 with the
    // animation, consistency and charcoal pass (owner, 2026-11-06: "Beta 0.8").
    // 0.8 -> 0.81: owner-authorised foundation pass, with the original 0.8 source tag preserved.
    // 0.82 -> 0.83: owner-authorised misc polish pass (logos, iOS launch, planet coast, CI).
    // 0.83 -> 0.84 (owner, 2026-11-08: "0.84 is fine"): the 0.84 features, the feel pass, the live fixes.
    // 0.84 -> 0.85 (owner, 2026-11-12: "change version name to 0.85"): the sharpening batch — throw flick, opponent deal, Blitz key and guide, planet framing, share card, LESSON n LEARNED, Find Opponent resume, cold start.
    // 0.85 -> 0.86 (owner, 2026-11-14: "we changing beta name to 0.86"): cards, the Blast pass with its
    // board turn rim, the Forest & Ash default with Water and Toxic, backgrounds and the planet view.
    // 0.87 -> 0.9 (owner, 2026-12-08: "we release 0.9 today"; 2026-12-06: the number changes at the
    // promote, on /test and live together): skins go live, with the speed and tidy-up passes.
    // 0.9 -> 1.0, OFFICIAL LAUNCH (owner, 2026-12-14: the apps go to the stores; "do all" to the
    // launch plan: the menu says "FUTASAKU 1.0 · Report a problem", no beta wording anywhere).
    expect(FEEDBACK.betaVersion).toBe('1.0');
    expect(FEEDBACK.betaNote(FEEDBACK.betaVersion)).toBe('FUTASAKU 1.0 ·');
    expect(FEEDBACK.versionOnly(FEEDBACK.betaVersion)).toBe('FUTASAKU 1.0');
    // Owner (2026-10-31): one quiet line, not a sentence. The link says what it does (launch, 2026-12-14).
    expect(FEEDBACK.betaLink).toBe('Report a problem');
    expect(wordsOf(paint(slot())!)).toBe('Report a problem');
    // No second copy of the sentence in the markup or the modules.
    expect(html).not.toContain('This is a beta version');
    expect(mountSource).not.toContain('This is a beta version');
    expect(lineSource).not.toContain('This is a beta version');
  });

  // Owner, 2026-10-27: no date or time stamp on the main menu. (It carried a "last update" stamp
  // from 2026-10-22; the owner took it off.) 0.9 removed the unused build-time stamp itself, which
  // also makes two builds of the same commit byte-identical.
  it('shows no date or time on the main menu', () => {
    expect(FEEDBACK.betaNote('0.7')).toBe('FUTASAKU 0.7 ·');
    expect(FEEDBACK.betaNote('0.7')).not.toMatch(/last update|\d{1,2}:\d{2}|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/);
    expect(lineSource).not.toMatch(/deployLabel|DEPLOYED_AT/);
  });

  it('opens the report form; a build with no server shows the version alone', () => {
    expect(mountSource).toMatch(/if \(betaLink\) \{[\s\S]{0,240}openReport/);
    // No server, nowhere to send: the link goes and the line keeps only the version.
    expect(mountSource).toMatch(/if \(!api\) \{[\s\S]{0,800}versionOnly\(FEEDBACK\.betaVersion\)/);
  });

  // OFFICIAL LAUNCH (owner, 2026-12-14). The tester guide (futasaku.com/#beta, "Welcome, tester")
  // spoke to beta testers: home-screen steps that make no sense inside an app, "no notifications
  // yet", "send screenshots to whoever invited you". It is retired, with its link in Report a problem.
  it('has no tester guide and no beta wording a player can read', () => {
    expect('BETA_GUIDE' in STRINGS).toBe(false);
    expect(mountSource).not.toMatch(/openGuide|fb-guide|#beta/);
    expect(Object.keys(FEEDBACK)).not.toContain('guideLink');
    const words = Object.values(FEEDBACK).map((v) => (typeof v === 'function' ? (v as (s: string) => string)('1.0') : String(v))).join(' | ');
    expect(words).not.toMatch(/\bbeta\b|tester/i);
  });

  it('is legible but secondary, and its link is a full 44px tap target', () => {
    const css = betaRules();
    // Secondary: the menu's quiet cream, not the entries' cream fill.
    expect(css).toContain('var(--fu-cream-62)');
    // A real 44px box, pulled back into the text line so the line stays one quiet line.
    expect(css).toMatch(/min-height: 44px/);
    expect(css).toMatch(/margin: -13px 0/);
    expect(css).toContain('text-decoration: underline');
  });

  it('wears that look from the first frame: its rules are not left to the feedback module', () => {
    // The built page paints the line (vite.config.ts) so the column's height is final from the start.
    // Its look lived in feedback/mount.ts, a module that loads after the menu: until it arrived the
    // link was a grey system button and the line 28 px tall instead of 18, and the whole column (and
    // the globe framed on it) moved 12 px when it came (2026-12-06; web/e2e/sphere-test.ts measures it).
    expect(mountSource).not.toMatch(/#menu-beta( button)?\s*\{/);
    expect(betaRules()).toContain('text-transform: uppercase');
    // No later rule of the same weight in style.css changes the line's type (the module's sheet, added
    // last, used to override the short-screen size; the line kept the module's size everywhere).
    expect(styleCss.slice(styleCss.indexOf('#menu-beta button:focus-visible'))).not.toMatch(/\n\s*#menu-beta\s*\{/);
  });
});
