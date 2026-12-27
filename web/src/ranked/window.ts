// RANKED — the window: your rank on a tile, one key, and what the search is doing. Fetched on the first press.
import { RANKED_COPY } from '../../../src/strings.js';
import { enterSurface } from '../ui/interface-motion.js';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';
import { windowCss, windowHead } from '../ui/window-head.js';
import type { RankedApi, StandingWire } from './api.js';
import css from './ranked.css?inline';
import { createSearch } from './search.js';
import type { SearchState } from './search.js';

export type RankedWindow = {
  readonly api: RankedApi;
  readonly from: HTMLElement;
  readonly signedIn: () => boolean;
  readonly enter: (matchId: string) => void;
};

const PLACEMENT = 5;
/** A tile, flat side up, 100 units wide. */
const HEX = 'M25 4 H75 L99 47 L75 90 H25 L1 47 Z';

/** The rank on its tile; before there is one, five small tiles that fill as the games are played. */
export const rankPicture = (s: Pick<StandingWire, 'rank' | 'left'> | null): string => {
  if (s?.rank) return `<svg viewBox="0 0 100 94" aria-hidden="true"><path class="rk-tile" d="${HEX}"/><text class="num" x="50" y="50">${s.rank}</text></svg>`;
  const done = s ? PLACEMENT - s.left : 0;
  return `<svg class="rk-steps" viewBox="0 0 560 94" aria-hidden="true">${Array.from({ length: PLACEMENT }, (_, i) =>
    `<path class="${i < done ? 'rk-tile' : 'rk-empty'}" transform="translate(${i * 115})" d="${HEX}"/>`).join('')}</svg>`;
};

let shut: (() => void) | null = null;

/** `found`: a live game began elsewhere on the page. True, and closed, when this window was looking for one. */
export const openRankedWindow = (o: RankedWindow): { found: (matchId: string) => boolean } => {
  shut?.();
  if (!document.getElementById('ranked-css')) {
    const style = document.createElement('style');
    style.id = 'ranked-css';
    style.textContent = css + windowCss('#ranked-window');
    document.head.append(style);
  }
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = ''): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  };
  const root = make('div'), veil = make('div', 'rk-veil'), card = make('section');
  const mark = make('div', 'rk-mark'), line = make('p', 'rk-line'), more = make('p', 'rk-more');
  const key = make('button', 'btn'), second = make('button', 'btn ghost');
  key.type = second.type = 'button';
  key.id = 'ranked-key';
  second.id = 'ranked-second';
  let standing: StandingWire | null = null;
  let open = true;

  const search = createSearch({
    api: o.api,
    clock: { setTimeout: (fn, ms) => window.setTimeout(fn, ms), clearTimeout: (id) => window.clearTimeout(id as number) },
    visible: () => document.visibilityState !== 'hidden',
    onState: () => paint(),
    onMatched: (id) => { close(false); o.enter(id); },
  });
  const seen = () => search.visibility();

  function close(back = true): void {
    if (!open) return;
    open = false;
    shut = null;
    document.removeEventListener('visibilitychange', seen);
    void search.stop();
    root.remove();
    if (back) o.from.focus({ preventScroll: true });
  }
  shut = close;

  const act: Record<'find' | 'stop' | 'signIn' | 'playOnline', () => void> = {
    find: () => search.start(),
    stop: () => void search.stop(),
    signIn: () => { close(false); document.getElementById('menu-login')?.click(); },
    playOnline: () => { close(false); document.getElementById('menu-online')?.click(); },
  };
  const wear = (b: HTMLButtonElement, word: string, does: keyof typeof act, lead: boolean) => {
    b.textContent = word;
    b.dataset.does = does;
    b.classList.toggle('primary', lead);
    b.classList.toggle('ghost', !lead);
  };
  for (const b of [key, second]) b.addEventListener('click', () => act[b.dataset.does as keyof typeof act]?.());

  const paint = (): void => {
    if (!open) return;
    const s: SearchState = o.signedIn() ? search.state() : { kind: 'stopped', why: 'account' };
    const rank = standing?.rank ?? null;
    line.textContent = s.kind === 'looking' ? RANKED_COPY.looking(s.seconds)
      : s.kind === 'stopped' ? RANKED_COPY.stopped[s.why]
        : rank ? RANKED_COPY.yourRank : standing ? RANKED_COPY.toGo(standing.left) : '\u00a0';
    more.textContent = s.kind === 'looking' && s.quiet ? RANKED_COPY.quiet : RANKED_COPY.about;
    if (s.kind === 'looking') wear(key, RANKED_COPY.stop, 'stop', false);
    else if (s.kind === 'stopped' && s.why === 'account') wear(key, RANKED_COPY.signIn, 'signIn', true);
    else wear(key, s.kind === 'stopped' ? RANKED_COPY.again : RANKED_COPY.find, 'find', true);
    wear(second, RANKED_COPY.playOnline, 'playOnline', false);
    second.hidden = !(s.kind === 'looking' && s.quiet);
    card.dataset.state = s.kind;
  };
  const showRank = (): void => {
    mark.innerHTML = rankPicture(standing);
    if (standing?.rank) { mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', RANKED_COPY.rankAria(standing.rank)); }
  };

  root.id = 'ranked-screen';
  root.setAttribute(BACK_CLOSES, ''); // the phone's Back closes it, like Escape and the cross
  card.id = 'ranked-window';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', RANKED_COPY.title);
  const { head, close: cross } = windowHead(RANKED_COPY.title, RANKED_COPY.close, () => close());
  line.id = 'ranked-line';
  card.append(head, mark, line, more, key, second);
  root.append(veil, card);
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cross!.click(); }
    if (e.key !== 'Tab') return;
    const keys = [...card.querySelectorAll<HTMLButtonElement>('button:not([hidden])')], i = keys.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    keys[(i + (e.shiftKey ? keys.length - 1 : 1)) % keys.length]!.focus();
  });
  document.addEventListener('visibilitychange', seen);
  showRank();
  paint();
  document.body.append(root);
  enterSurface(veil, { travel: 0, scale: 1 });
  enterSurface(card);
  key.focus({ preventScroll: true });
  if (o.signedIn()) void o.api.me().then((s) => { standing = s; if (open) { showRank(); paint(); } }, () => undefined);
  return {
    found: (matchId) => {
      if (!open || !search.taken(matchId)) return false;
      close(false);
      return true;
    },
  };
};
