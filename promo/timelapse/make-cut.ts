// Like make-game, but keeps the moment JUST BEFORE one of my moves that cuts part of the other network off, and the move itself.
//   tsx make-cut.ts <worktree> <out.json> <kind: grow|bomb> [seconds] [tiles to lose] [campaign level]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const [tree = '', out = '', kind = 'grow', secs = '40', wantArg = '5', levelArg = ''] = process.argv.slice(2);
const at = (p: string) => pathToFileURL(resolve(tree, p)).href;
const E: any = await import(at('src/engine/index.ts')), has = (p: string) => existsSync(resolve(tree, p));
const L: any = has('src/bots/levels.ts') ? await import(at('src/bots/levels.ts')) : null, B: any = L ? null : await import(at(has('src/bots/GreedyBot.ts') ? 'src/bots/GreedyBot.ts' : 'web/src/bot.ts'));
const pick = (v: any, level: number, seed: number) => L ? L.chooseLevelAction(v, level, seed) : (B.chooseAction ?? ((x: any) => B.GreedyBot.chooseAction(x)))(v);
const key = /SAVE_KEY = '([^']+)'/.exec(readFileSync(resolve(tree, has('web/src/logic/persist.ts') ? 'web/src/logic/persist.ts' : 'web/src/main.ts'), 'utf8'))![1]!, v7 = key.endsWith('.v7');
const campaign: any = levelArg && existsSync(resolve(tree, 'src/campaign/index.ts')) ? (await import(at('src/campaign/index.ts'))).CAMPAIGN_LEVELS.find((l: any) => l.number === Number(levelArg)) : null;
const count = (s: any, p: number) => (Object.values(s.board) as any[]).filter((t) => t && t.owner === p).length;
const stop = Date.now() + Number(secs) * 1000, want = Number(wantArg);
let best: any = null;
for (let seed = 201; Date.now() < stop; seed++) {
  let s = campaign ? E.newGame(campaign.seed, campaign.config) : E.newGame(seed), i = 0, turn = s.turnNumber; const actions: any[] = [];
  for (let n = 0; n < 700 && s.phase !== 'GAME_OVER' && Date.now() < stop; n++) {
    if (s.turnNumber !== turn) { turn = s.turnNumber; i = 0; }
    if (s.actor === 0 && s.turnPlayer === 0 && s.phase === 'ACT') {
      const mine = count(s, 0), theirs = count(s, 1);
      if (theirs >= 7 && mine >= 7) for (const a of E.legalActions(E.viewFor(s, 0)).slice(0, 160)) {
        const bomb = /fruit|bomb/i.test(a.t); if (bomb !== (kind === 'bomb') || /throw|discard|skip|pass|end|knock/i.test(a.t)) continue;
        const after = E.apply(s, a), lost = theirs - count(after, 1), grew = count(after, 0) - mine;
        if (after.phase === 'GAME_OVER') continue;
        const score = -Math.abs(lost - want) * 2 + Math.min(grew, 3) * .6 - Math.abs(mine + theirs - 21) * .25 - (mine < theirs - 3 ? 1 : 0);
        if (lost >= 2 && (!best || score > best.score)) best = { score, seed, a, actions: [...actions], state: structuredClone(s), mine, theirs, lost, grew };
      }
    }
    const level = s.actor === 0 ? 6 : 6;
    const a = pick(E.viewFor(s, s.actor), level, L ? L.botSeed(seed, level, s.turnNumber, i++) : 0); s = E.apply(s, a); actions.push(a);
  }
}
const coach = { step: 99, taught: [], known: [], choice: 0, summaryDone: true };
const value = v7 ? { v: 7, rules: E.CURRENT_RULES_VERSION, seed: best.seed, actions: best.actions, coach, level: 5 } : { state: best.state, log: ['Your turn'], coach, level: 5 };
const store = campaign ? { 'severgrow.campaign.save.v1': JSON.stringify({ v: 1, levelId: campaign.id, match: JSON.stringify({ ...value, seed: campaign.seed, actions: [], base: best.state, level: campaign.botLevel }) }), 'severgrow.lastmode.v1': 'campaign',
  'severgrow.campaign.progress.v1': JSON.stringify({ v: 1, unlocked: campaign.number, completed: [], best: {} }) } : undefined;
writeFileSync(out, JSON.stringify({ key, value, store, play: best.a, seed: best.seed, state: best.state }));
console.log(out.split('/').pop(), 'seed', best.seed, `mine ${best.mine} theirs ${best.theirs} lost ${best.lost} grew ${best.grew}`, JSON.stringify(best.a));
