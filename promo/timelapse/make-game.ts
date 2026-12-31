// Plays real games with ONE OLD VERSION'S OWN engine and bots, and keeps a good mid-game moment as that
// version's own save. The old build then opens the save itself: nothing on its board is drawn by us.
//   tsx make-game.ts <worktree> <out.json> [fill 0..1] [seeds] [campaign level]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [tree = '', out = '', fillArg = '0.62', seedsArg = '40', levelArg = ''] = process.argv.slice(2);
const fill = Number(fillArg);
const at = (p: string) => pathToFileURL(resolve(tree, p)).href;
const engine: any = await import(at('src/engine/index.ts'));
const has = (p: string) => existsSync(resolve(tree, p));

// the best bot this version had, for both seats; the opponent's seat plays a little weaker
let choose: (view: any, seat: number, seed: number, state: any, index: number) => any;
if (has('src/bots/levels.ts')) {
  const L: any = await import(at('src/bots/levels.ts'));
  choose = (v, seat, seed, s, i) => L.chooseLevelAction(v, seat === 0 ? 7 : 5, L.botSeed(seed, seat === 0 ? 7 : 5, s.turnNumber, i));
} else {
  const B: any = await import(at(has('src/bots/GreedyBot.ts') ? 'src/bots/GreedyBot.ts' : 'web/src/bot.ts'));
  choose = (v) => (B.chooseAction ?? ((x: any) => B.GreedyBot.chooseAction(x)))(v);
}

const persist = ['web/src/logic/persist.ts'].find(has);
const key = persist ? /SAVE_KEY = '([^']+)'/.exec(readFileSync(resolve(tree, persist), 'utf8'))![1]! : 'mycelium.save.v1';
const v7 = key.endsWith('.v7');

// a campaign level plays on its own authored board and its own seed
const campaign: any = levelArg ? (await import(at('src/campaign/index.ts'))).CAMPAIGN_LEVELS.find((l: any) => l.number === Number(levelArg)) : null;

type Pick = { score: number; seed: number; actions: any[]; state: any; mine: number; theirs: number; cells: number };
let best: Pick | null = null;
for (let seed = 101; seed < 101 + Number(seedsArg); seed++) {
  let s = campaign ? engine.newGame(campaign.seed, campaign.config) : engine.newGame(seed);
  const actions: any[] = [];
  let index = 0, turn = s.turnNumber;
  for (let step = 0; step < 900 && s.phase !== 'GAME_OVER'; step++) {
    if (s.turnNumber !== turn) { turn = s.turnNumber; index = 0; }
    const fresh = s.actor === 0 && s.turnPlayer === 0 && (s.phase === 'DRAW' || s.phase === 'Draw');
    if (fresh) {
      const tiles = Object.values(s.board) as any[];
      const mine = tiles.filter((t) => t && t.owner === 0).length, theirs = tiles.filter((t) => t && t.owner === 1).length;
      const rocks = Object.values(s.terrain).filter((t) => t === 'rock').length;
      const cells = Object.keys(s.terrain).length || 37;
      const full = (mine + theirs) / Math.max(1, cells - rocks);
      const score = -Math.abs(full - fill) * 3 - Math.abs(mine - theirs * 1.25) / cells;
      if (!best || score > best.score) best = { score, seed, actions: [...actions], state: structuredClone(s), mine, theirs, cells };
    }
    const a = choose(engine.viewFor(s, s.actor), s.actor, seed, s, index++);
    s = engine.apply(s, a);
    actions.push(a);
  }
}
if (!best) throw new Error('no moment found');
const coach = { step: 99, taught: [], known: [], choice: 0, summaryDone: true };
const value = v7
  ? { v: 7, rules: engine.CURRENT_RULES_VERSION, seed: best.seed, actions: best.actions, coach, level: 5 }
  : key.startsWith('mycelium') ? { state: best.state, log: ['Your turn'] } : { state: best.state, coach, level: 5 };
const store = campaign ? {
  'severgrow.campaign.save.v1': JSON.stringify({ v: 1, levelId: campaign.id, match: JSON.stringify({ ...value, seed: campaign.seed, actions: [], base: best.state, level: campaign.botLevel }) }),
  'severgrow.lastmode.v1': 'campaign',
  'severgrow.campaign.progress.v1': JSON.stringify({ v: 1, unlocked: campaign.number, completed: [], best: {} }),
} : undefined;
writeFileSync(out, JSON.stringify({ key, value, store, seed: best.seed, mine: best.mine, theirs: best.theirs, cells: best.cells, turn: best.state.turnNumber }));
console.log(out.split('/').pop(), 'seed', best.seed, 'turn', best.state.turnNumber, 'mine', best.mine, 'theirs', best.theirs, 'of', best.cells);
