// THE INBOX'S WORDS (owner, 2027-01-01). Every automatic message is written here: a short title, one short sentence.
// Pure. The facts come from the game's own records, so a message can never say something that did not happen.
import type { WorldChallengeStatus, WorldSkinId } from '../seeds/types.js';

export type InboxKind = 'note' | 'welcome' | 'gift' | 'care' | 'report' | 'match' | 'tile';
/** Where a message leads: the Planet, or one match. Null: nowhere, it is only to be read. */
export type InboxOpen = 'planet' | `match:${string}` | null;
export type InboxItem = { id: string; kind: InboxKind; at: number; title: string; body: string; open: InboxOpen };
type Words = { title: string; body: string };

const who = (name: string | null): string => name?.trim() || 'Another player';

/** "2 days", "5 hours", "20 minutes": always rounded down, so it never promises more than there is. */
export const timeLeft = (ms: number): string => {
  const minutes = Math.max(1, Math.floor(ms / 60_000)), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
  const [n, word] = hours >= 48 ? [days, 'day'] : hours >= 1 ? [hours, 'hour'] : [minutes, 'minute'];
  return `${n} ${word}${n === 1 ? '' : 's'}`;
};

/** One challenge for a tile, as the player it concerns sees it. Names are the other side's. */
export type TileFact = {
  id: string; status: WorldChallengeStatus; mine: 'defender' | 'challenger'; other: string | null;
  won: boolean | null; staked: boolean; matchId: string | null;
  createdAt: number; expiresAt: number; respondedAt: number | null; resolvedAt: number | null;
};

const tileWords = (f: TileFact, now: number): Words | null => {
  const x = who(f.other);
  if (f.mine === 'defender') {
    if (f.status === 'pending') return now < f.expiresAt
      ? { title: `${x} wants your tile`, body: `Answer on the Planet within ${timeLeft(f.expiresAt - now)}, or the tile is theirs.` } : null;
    if (f.status === 'expired') return { title: `${x} took your tile`, body: 'The time to answer ran out.' };
    if (f.status !== 'resolved') return null; // (said yes or no themselves)
    if (f.won === null) return { title: 'You kept your tile', body: `Your game against ${x} was a draw.` };
    return f.won
      ? { title: 'You kept your tile', body: f.staked ? `You beat ${x} and won a tile of theirs.` : `You beat ${x}.` }
      : { title: `${x} won your tile`, body: 'You lost the game for it.' };
  }
  if (f.status === 'accepted') return { title: `${x} said yes`, body: 'Play the game for the tile.' };
  if (f.status === 'declined') return { title: `${x} said no`, body: 'The tile stays theirs. You lost nothing.' };
  if (f.status === 'expired') return { title: 'The tile is yours', body: `${x} did not answer in time.` };
  if (f.status !== 'resolved') return null;
  if (f.won === null) return { title: `${x} kept the tile`, body: 'Your game was a draw. You lost nothing.' };
  return f.won
    ? { title: `You won a tile from ${x}`, body: 'It is part of your land now.' }
    : { title: `${x} kept the tile`, body: f.staked ? 'You lost the game, and the tile you played for it with.' : 'You lost the game for it.' };
};

export const tileItem = (f: TileFact, now: number): InboxItem | null => {
  const words = tileWords(f, now);
  if (!words) return null;
  const at = f.status === 'pending' ? f.createdAt : f.status === 'accepted' || f.status === 'declined' ? f.respondedAt ?? f.createdAt
    : f.resolvedAt ?? (f.status === 'expired' ? f.expiresAt : f.createdAt);
  return { id: `tile:${f.id}:${f.status}`, kind: 'tile', at, ...words, open: f.status === 'accepted' && f.matchId ? `match:${f.matchId}` : 'planet' };
};

/** A match that ended while the player was away: nobody has shown them yet. */
export type MatchFact = { id: string; other: string | null; won: boolean | null; reason: string; at: number };
/** Null: the player gave up themselves, which is no news to them. */
export const matchItem = (f: MatchFact): InboxItem | null => {
  if (f.reason === 'resigned' && f.won === false) return null;
  const x = who(f.other);
  const title = f.won === null ? `A draw against ${x}` : f.won ? `You beat ${x}` : `${x} beat you`;
  const how = f.reason === 'timeout' ? (f.won ? 'They ran out of time.' : 'You ran out of time.') : f.reason === 'resigned' && f.won ? 'They resigned.' : 'Your game is over.';
  return { id: `match:${f.id}`, kind: 'match', at: f.at, title, body: how, open: `match:${f.id}` };
};

export const welcomeItem = (name: string | null, at: number): InboxItem => ({
  id: 'welcome', kind: 'welcome', at, open: null,
  title: name ? `Welcome, ${name}` : 'Welcome',
  body: 'News about your games and your land comes here.',
});

// ---- what the FUTASAKU team did -----------------------------------------------------------------
/** The names players know the skins by (web/src/ui/skin-ids.ts; the two are compared in web/tests/inbox.test.ts). */
export const SKIN_NAMES: Record<WorldSkinId, string> = { forest: 'Garden', ash: 'Volcano', water: 'Ocean', toxic: 'Toxic', cap: 'Cap', dune: 'Dune', sakura: 'Sakura', void: 'Void' };
export const TEAM = {
  seeds: (n: number): Words => ({ title: `You got ${n} ${n === 1 ? 'Seed' : 'Seeds'}`, body: 'A gift from FUTASAKU.' }),
  skin: (name: string): Words => ({ title: `${name} is yours`, body: 'A gift from FUTASAKU. Put the skin on in your profile.' }),
  /** `until` null: for good. */
  chatPaused: (left: string | null): Words => ({ title: 'Your chat is paused', body: `${left ? `For ${left}. ` : ''}You can still play everything.` }),
  chatBack: { title: 'Your chat is back', body: 'You can write again.' } satisfies Words,
  name: (name: string): Words => ({ title: `Your name is now ${name}`, body: 'The old one was not okay for everyone. You can choose another in your profile.' }),
  report: { title: 'We looked at your report', body: 'Thank you for telling us.' } satisfies Words,
} as const;
