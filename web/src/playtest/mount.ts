// WATCHING A NEWCOMER (docs/publish/WATCHING-NEWCOMERS.md). Only at /test/ and only when the address asks:
//   ?watch        this visit is written down, on this device alone. The player sees nothing of it.
//   ?watch=read   the record in plain words, to copy by hand, and a key that erases it.
// Nothing is sent anywhere: there is no request in this folder. Loaded on its own, so no player downloads it.
import './playtest.css';
import { listenToPlay } from './note.js';
import type { PlayNote } from './note.js';
import { add, parseLog, report } from './record.js';
import type { Entry } from './record.js';

const KEY = 'severgrow.playtest.v1';
type Store = { get: (key: string) => string | null; set: (key: string, value: string) => void; remove: (key: string) => void };

const read = (store: Store): void => {
  const page = document.createElement('section');
  page.id = 'playtest';
  page.setAttribute('aria-label', 'First session');
  const text = document.createElement('pre');
  text.textContent = report(parseLog(store.get(KEY)));
  const keys = document.createElement('div');
  const key = (words: string, act: () => void) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn'; b.textContent = words;
    b.addEventListener('click', act);
    keys.append(b);
  };
  key('Copy', () => { void navigator.clipboard?.writeText(text.textContent ?? '').catch(() => undefined); });
  key('Erase', () => { store.remove(KEY); text.textContent = report([]); });
  page.append(text, keys);
  document.body.append(page);
};

const write = (store: Store): void => {
  let log: readonly Entry[] = [];
  const began = performance.now();
  const note = (n: PlayNote) => {
    const next = add(log, n, performance.now() - began);
    if (next === log) return;
    log = next;
    store.set(KEY, JSON.stringify(log));
  };
  listenToPlay(note);
  window.addEventListener('futasaku:screen', (e) => note({ what: 'screen', name: String((e as CustomEvent).detail) }));
  document.addEventListener('visibilitychange', () => note({ what: document.hidden ? 'away' : 'back' }));
};

export const mountPlaytest = (mode: string, store: Store): void => (mode === 'read' ? read(store) : write(store));
