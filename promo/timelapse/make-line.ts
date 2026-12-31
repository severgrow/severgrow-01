// Day 2's own idea, later cut: drawing a straight line of cards on the board. Finds a real moment where one fits.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [tree = '', out = ''] = process.argv.slice(2);
const at = (p: string) => pathToFileURL(`${tree}/${p}`).href;
const E: any = await import(at('src/engine/index.ts')), L: any = await import(at('src/bots/levels.ts'));
let best: any = null;
for (let seed = 101; seed < 125; seed++) {
  let s = E.newGame(seed), i = 0;
  for (let n = 0; n < 500 && s.phase !== 'GAME_OVER'; n++) {
    if (s.actor === 0 && s.phase === 'ACT') {
      const runs = E.legalActions(E.viewFor(s, 0)).filter((a: any) => a.t === 'MeldRun');
      const tiles = Object.values(s.board).filter(Boolean).length;
      for (const r of runs) { const score = r.cards.length * 3 - Math.abs(tiles - 15) * 0.5; if (!best || score > best.score) best = { score, seed, r, s: structuredClone(s), tiles }; }
    }
    s = E.apply(s, L.chooseLevelAction(E.viewFor(s, s.actor), 6, L.botSeed(seed, 6, s.turnNumber, i++)));
  }
}
console.log(best.seed, best.tiles, JSON.stringify(best.r));
writeFileSync(out, JSON.stringify({ key: 'severgrow.save.v5', value: { state: best.s, coach: { step: 99, taught: [], known: [], choice: 0, summaryDone: true }, level: 5 }, play: best.r }));
