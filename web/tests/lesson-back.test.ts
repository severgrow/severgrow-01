// THE BROWSER'S BACK AND THE LESSONS (2026-12-24). A lesson keeps one step in the page history so Back can end it.
// Left by the match menu instead, the step stayed: the next Back on the main menu went to it and nothing happened.
import { describe, expect, it } from 'vitest';
import { lessonBack } from '../src/app/lesson-back.js';

const world = (start: unknown = null) => {
  const entries: unknown[] = [start];
  let at = 0;
  let left = 0;
  const log: string[] = [];
  const now = { running: false, menu: true };
  const history = {
    get state() { return entries[at]; },
    pushState(state: unknown) { entries.splice(++at, entries.length, state); },
    back() { if (at === 0) left += 1; else { at -= 1; pop(); } },
  };
  let mine = false;
  const pages = lessonBack({ history, href: () => '/', running: () => now.running, onMenu: () => now.menu, exit: () => { log.push('exit'); now.running = false; now.menu = true; } });
  const pop = () => pages.popped(mine);
  return { pages, history, now, log, left: () => left, start: () => { pages.enter(2); now.running = true; now.menu = false; }, owned: (on: boolean) => { mine = on; } };
};

describe('Back and the lessons', () => {
  it('Back in a lesson ends it, and stays in the game', () => {
    const w = world(); w.start();
    expect(w.history.state).toMatchObject({ futasakuTutorial: true, chapter: 2 });
    w.history.back();
    expect(w.log).toEqual(['exit']);
    expect(w.left()).toBe(0);
  });
  it('a lesson left by its menu: one Back on the main menu leaves, like it does without a lesson', () => {
    const w = world(); w.start(); w.now.running = false; w.now.menu = true;
    w.history.back();
    expect(w.log).toEqual([]);
    expect(w.left()).toBe(1);
  });
  it('...but in a match started after the lessons Back does not throw the page away', () => {
    const w = world(); w.start(); w.now.running = false; w.now.menu = false;
    w.history.back();
    expect(w.left()).toBe(0);
  });
  it('one step is kept however many lessons are played', () => {
    const w = world(); w.start(); w.pages.enter(3); w.pages.enter(4);
    w.history.back();
    expect(w.history.state).toBe(null);
  });
  it("an open window's own step is not a Back out of the lesson", () => {
    const w = world(); w.start(); w.history.pushState({ futasakuTutorial: true, guard: true }); w.owned(true);
    w.history.back();
    expect(w.log).toEqual([]);
    expect(w.now.running).toBe(true);
  });
  it('a page reloaded on the step knows it stands on one', () => {
    const w = world(); w.start(); const again = lessonBack({ history: w.history, href: () => '/', running: () => false, onMenu: () => true, exit: () => undefined });
    let backs = 0; const real = w.history.back; w.history.back = () => { backs += 1; };
    void real; again.popped(false);
    expect(backs).toBe(0); // still on the lesson's own step: nothing to finish
  });
});
