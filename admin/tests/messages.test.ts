import { describe, expect, it } from 'vitest';
import { INBOX_BODY_MAX, INBOX_TITLE_MAX } from '../../server/src/inbox/types.js';
import { messageProblem } from '../src/screens/messages.js';

const limits = { title: INBOX_TITLE_MAX, body: INBOX_BODY_MAX };
const ok = { everyone: true, player: null, title: 'Hello', body: 'A new version is out.' };

describe('a message before it goes out', () => {
  it('is ready with a title; the words under it may stay empty', () => {
    expect(messageProblem(ok, limits)).toBeNull();
    expect(messageProblem({ ...ok, body: '' }, limits)).toBeNull();
  });
  it('to one player needs a player who was really found, never just a typed name', () => {
    expect(messageProblem({ ...ok, everyone: false }, limits)).toBe('Find the player first.');
    expect(messageProblem({ ...ok, everyone: false, player: { id: 'x', name: 'Fern #7QK2' } }, limits)).toBeNull();
  });
  it('says what is missing or too long', () => {
    expect(messageProblem({ ...ok, title: '  ' }, limits)).toBe('Write a title.');
    expect(messageProblem({ ...ok, title: 'x'.repeat(INBOX_TITLE_MAX + 1) }, limits)).toContain('80 characters');
    expect(messageProblem({ ...ok, body: 'x'.repeat(INBOX_BODY_MAX + 1) }, limits)).toContain('1000 characters');
  });
});
