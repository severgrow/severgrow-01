// Two jobs that lock a tile and the map in different orders: Postgres undoes one, and it is simply done again.
import { describe, expect, it } from 'vitest';
import { againIfDeadlocked } from '../src/storage/deadlock.js';

const failing = (code: string | undefined, times: number) => {
  let tries = 0;
  return { tries: () => tries, work: async () => { if (++tries <= times) throw Object.assign(new Error('x'), { code }); return 'done'; } };
};

describe('work Postgres undid because of a deadlock', () => {
  it.each(['40P01', '40001'])('is done again (%s)', async (code) => {
    const f = failing(code, 2);
    expect(await againIfDeadlocked(f.work)).toBe('done');
    expect(f.tries()).toBe(3);
  });
  it('is given up after three tries', async () => {
    const f = failing('40P01', 9);
    await expect(againIfDeadlocked(f.work)).rejects.toMatchObject({ code: '40P01' });
    expect(f.tries()).toBe(3);
  });
  it('any other failure is told at once', async () => {
    const f = failing('23505', 1);
    await expect(againIfDeadlocked(f.work)).rejects.toMatchObject({ code: '23505' });
    expect(f.tries()).toBe(1);
  });
});
