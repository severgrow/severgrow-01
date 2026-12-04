// A SET UNLOCKED: THE PICTURE RISES (owner, 2026-12-03: "naaah no more text, everythign visual";
// "the home tile rises, plus a sound"; "HAS TO LOOK AT FEEL LIKE FUTASAKU"). Guard:
//   - the moment shows the set's home picture and plays one sound; it has no words at all;
//   - it waits for the victory card and shows when the card leaves; a guest never sees it;
//   - one timeout closes it, a tap closes it sooner; nothing keeps running;
//   - it speaks FUTASAKU: the house curves, the amber light, no filter, no blur, no frame;
//   - main.ts offers it at a first clear of a chapter's last level, and releases it with the card.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mainSource } from './helpers/main-source.js';

type Node = {
  tag: string; id: string; className: string; hidden: boolean; src?: string; alt?: string; decoding?: string;
  textContent: string; dataset: Record<string, string>; attrs: Record<string, string>; children: Node[];
  listeners: Record<string, ((e: unknown) => void)[]>;
  append(...n: Node[]): void; replaceChildren(...n: Node[]): void; remove(): void;
  setAttribute(k: string, v: string): void; addEventListener(k: string, f: (e: unknown) => void): void;
};
const make = (tag: string): Node => {
  const n: Node = {
    tag, id: '', className: '', hidden: false, textContent: '', dataset: {}, attrs: {}, children: [], listeners: {},
    append: (...c) => { n.children.push(...c); },
    replaceChildren: (...c) => { n.children = [...c]; },
    remove: () => { /* detached */ },
    setAttribute: (k, v) => { n.attrs[k] = v; },
    addEventListener: (k, f) => { (n.listeners[k] ??= []).push(f); },
  };
  return n;
};
const docListeners = new Map<string, (e: unknown) => void>();
const body = make('body');
const head = make('head');
vi.stubGlobal('document', {
  body, head,
  createElement: make,
  addEventListener: (k: string, f: (e: unknown) => void) => { docListeners.set(k, f); },
  removeEventListener: (k: string) => { docListeners.delete(k); },
});

const { mountSkinUnlock, SKIN_UNLOCK_CSS, SKIN_UNLOCK_DWELL_MS } = await import('../src/player/skin-unlock.js');
const { TERRITORIES } = await import('../src/ui/forestAsh.js');

const words = (n: Node): string => n.textContent + n.children.map(words).join('');
const find = (n: Node, cls: string): Node | undefined =>
  n.className === cls ? n : n.children.map((c) => find(c, cls)).find(Boolean);

beforeEach(() => { vi.useFakeTimers(); body.children = []; head.children = []; docListeners.clear(); });
afterEach(() => { vi.useRealTimers(); });

const setup = (o: { enabled?: boolean; covered?: boolean } = {}) => {
  let covered = o.covered ?? false;
  const play = vi.fn();
  const c = mountSkinUnlock({ enabled: () => o.enabled ?? true, covered: () => covered, reduceMotion: () => true, play });
  return { c, play, uncover: () => { covered = false; }, el: () => body.children.find((n) => n.id === 'skin-unlock') };
};

describe('the unlock moment', () => {
  it('shows the set\'s home picture and plays one sound, with no words', () => {
    const { c, play, el } = setup();
    c.offer('dune');
    expect(el()?.hidden).toBe(false);
    expect(find(el()!, 'skin-unlock-home')?.src).toBe(TERRITORIES.dune.home.url);
    expect(words(el()!)).toBe('');
    expect(play).toHaveBeenCalledTimes(1);
  });
  it('waits for the victory card, then shows once it leaves', () => {
    const { c, play, uncover, el } = setup({ covered: true });
    c.offer('void');
    expect(el()).toBeUndefined();
    expect(c.showing()).toBe('void');
    uncover();
    c.release();
    expect(el()?.dataset.skin).toBe('void');
    expect(play).toHaveBeenCalledTimes(1);
    c.release();
    expect(play).toHaveBeenCalledTimes(1);
  });
  it('a guest (skins off) never sees it', () => {
    const { c, play, el } = setup({ enabled: false });
    c.offer('ash');
    c.release();
    expect(el()).toBeUndefined();
    expect(play).not.toHaveBeenCalled();
  });
  it('one timeout closes it, a tap closes it sooner, and nothing is left listening', () => {
    const { c, el } = setup();
    c.offer('cap');
    vi.advanceTimersByTime(SKIN_UNLOCK_DWELL_MS);
    expect(el()?.hidden).toBe(true);
    expect(docListeners.size).toBe(0);
    expect(c.showing()).toBeNull();
    c.offer('sakura');
    el()!.listeners.click![0]!({});
    expect(el()?.hidden).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('it speaks FUTASAKU', () => {
  const source = readFileSync(new URL('../src/player/skin-unlock.ts', import.meta.url), 'utf8');
  it('no filter, no blur layer, no frame, no endless animation', () => {
    expect(SKIN_UNLOCK_CSS).not.toMatch(/filter|backdrop|border:\s*[1-9]|infinite/);
    expect(source).not.toMatch(/iterations:\s*Infinity|requestAnimationFrame|setInterval/);
  });
  it('moves on the house curves and the amber light', () => {
    expect(source).toContain('INTERFACE_MOTION.easeOpen');
    expect(source).toContain('INTERFACE_MOTION.easeClose');
    expect(source).toContain('LIGHT_TONES.amber.bloom');
  });
  it('main.ts offers it at a first clear of a chapter\'s last level and releases it with the card', () => {
    const main = mainSource();
    // (`campaignLevel` is main.ts's live state, read as `app.campaignLevel` from web/src/app/)
    expect(main).toMatch(/if \(advanced\) \{[\s\S]{0,600}unlockForLevel\((?:app\.)?campaignLevel\.id\)[\s\S]{0,200}skinUnlock\?\.offer\(/);
    expect(main.match(/skinUnlock\?\.release\(\);/g)?.length).toBe(2);
    // (`campaignLevel` and `watching` are main.ts's live state, read as `app.campaignLevel` /
    // `app.watching` from code moved to web/src/app/)
    expect(main).toMatch(/setCampaignSkins\((?:app\.)?campaignLevel && !(?:app\.)?watching \? (?:app\.)?campaignLevel\.number : null\);/);
  });
});
