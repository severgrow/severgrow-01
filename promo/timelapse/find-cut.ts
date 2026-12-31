// Looks through real games on TODAY'S engine for a turn of mine that cuts a big network off, and says how the game ended.
//   tsx find-cut.ts <worktree> <first seed> <seconds> <out.jsonl>
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const [tree = '', first = '1', secs = '40', out = ''] = process.argv.slice(2);
const at = (p: string) => pathToFileURL(resolve(tree, p)).href;
const E: any = await import(at('src/engine/index.ts'));
const L: any = await import(at('src/bots/levels.ts'));
const stop = Date.now() + Number(secs) * 1000;
let games = 0;
for (let seed = Number(first); Date.now() < stop; seed++) {
  let s = E.newGame(seed); const actions: any[] = []; let i = 0, turn = s.turnNumber;
  const cuts: any[] = [];
  while (s.phase !== 'GAME_OVER' && actions.length < 900) {
    if (s.turnNumber !== turn) { turn = s.turnNumber; i = 0; }
    const level = s.actor === 0 ? 8 : 4;
    const who = s.actor, a = L.chooseLevelAction(E.viewFor(s, who), level, L.botSeed(seed, level, s.turnNumber, i++));
    const before = Object.values(s.board).filter((t: any) => t?.owner === 1).length;
    s = E.apply(s, a); actions.push(a);
    const after = Object.values(s.board).filter((t: any) => t?.owner === 1).length;
    if (who === 0 && before - after >= 5) cuts.push({ at: actions.length - 1, t: a.t, lost: before - after, turn: s.turnNumber, over: s.phase === 'GAME_OVER' });
  }
  games++;
  if (cuts.length) appendFileSync(out, JSON.stringify({ seed, cuts, reason: s.result?.reason, winner: s.result?.winner, scores: s.result?.scores, n: actions.length, turns: s.turnNumber, actions }) + '\n');
}
console.log('games', games);
