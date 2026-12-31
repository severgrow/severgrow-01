// EVERY MOMENT IN THE GAME THAT COULD MAKE A SOUND (sound rework, Phase 2; the reasoning and the
// counts per match are in docs/look/audio/SOUND-AUDIT-2026-12.md). Each moment names ONE voice of the
// palette (ui/recorded.ts) or is a decided silence with its reason. `web/tests/sound-table.test.ts`
// holds this list to the palette, to the files on disk and to the download budget.
//
// To change what a moment plays, change its row in PALETTE. To silence a moment, set `voice: null`
// here and say why. `wired: false` means the engine has the sound but no screen calls it yet.
import type { PaletteName } from './recorded.js';

export type SoundMoment = {
  id: string;
  where: string;
  voice: PaletteName | null;
  /** For a silence: why. For a sound: what makes it this moment's (pitch, theirs, order). */
  note: string;
  wired?: false;
};

const sound = (id: string, where: string, voice: PaletteName, note: string, wired = true): SoundMoment =>
  (wired ? { id, where, voice, note } : { id, where, voice, note, wired: false });
const silent = (id: string, where: string, note: string): SoundMoment => ({ id, where, voice: null, note });

export const SOUND_MOMENTS: readonly SoundMoment[] = Object.freeze([
  // ---- in a match ---------------------------------------------------------------------------------
  sound('card.pick', 'main.ts onCardTap', 'card', 'on the tap'),
  sound('card.touch', 'app/menu-keys.ts touch-down (test only, juice-plus 3)', 'card', 'the pick on the finger; the click after it is silent'),
  sound('pile.touch', 'app/menu-keys.ts touch-down (test only, juice-plus 3)', 'card', 'a usable pile: a soft card tap, -5 dB'),
  sound('hex.pick', 'main.ts board tap', 'hex', 'on the tap; a home tapped is the same pick'),
  sound('key.any', 'main.ts anyKey', 'key', 'every key in the game, PLAY and Back included'),
  sound('undo', 'main.ts undo', 'undo', ''),
  sound('not-allowed', 'main.ts illegal', 'illegal', 'the one "no" sound; 250 ms cooldown'),
  sound('draw.deck', 'playStep draw', 'draw', ''),
  sound('deck.last-ticks', 'app/hand.ts renderPiles (test only, juice-plus 14)', 'closing', 'a draw leaving 3, 2 or 0 cards: higher and louder each; 1 left keeps its chime'),
  sound('draw.throw-pile', 'playStep draw', 'drawPile', 'the draw, a third lower'),
  sound('draw.theirs', 'playStep draw (rustle)', 'draw', 'theirs: duller, -3 dB (owner: "make them have sound too")'),
  sound('throw', 'playStep discard', 'throw', 'theirs: duller'),
  sound('tile.land', 'playStep grow', 'land', 'the card value 1-9 is the note; theirs: duller'),
  sound('tile.top-rank', 'playStep grow (placeTop)', 'landTop', 'SPECIAL: the highest note with a glass sparkle'),
  sound('tile.take', 'playStep grow (capture)', 'landTake', 'the tile note with a dry knock under it, one designed sound'),
  sound('strengthen', 'playStep strengthen', 'strengthen', 'the new value is the note'),
  sound('bloom.tile', 'playStep grow (bloomTile)', 'bloomCard', 'one step of the key per tile'),
  sound('bloom.done', 'playStep grow (the bow)', 'bloom', 'the run resolves on a two-note glass ring'),
  sound('bloom.grand', 'playStep grow (the bow)', 'bloomGrand', 'SPECIAL: a Bloom of five or six opens into three notes'),
  sound('lead.taken', 'main.ts countScores', 'lead', 'SPECIAL: two light rising notes; at most one every 8 s'),
  sound('cut', 'playCut snap', 'cut', 'a dry wood snap (Small, Severe)'),
  sound('cut.big', 'playCut snap', 'cutBig', 'the snap on a low wooden body (Big)'),
  sound('cut.huge', 'playCut snap', 'cutHuge', 'SPECIAL: the big cut with a dark plate ringing under it'),
  sound('cut.count', 'playCut pops (cascadePop)', 'cutTick', 'one soft tap per ring, stepping DOWN'),
  sound('cut.mine', 'playCut (cutMe)', 'cutMe', 'calm'),
  sound('bomb', 'playStep fruit', 'bomb', 'theirs: duller'),
  sound('blast.rise', 'playStep megaBomb (the Bombs hang)', 'brew', 'a low swell that stops dead; then they fall in silence'),
  sound('blast', 'playStep megaBomb', 'blast', 'theirs: duller'),
  sound('strangle.closing', 'playStep strangle', 'closing', 'six rising taps on the audio clock'),
  sound('strangle.finish', 'playStep strangle (sigh)', 'cutBig', 'the home is taken; the motif follows with the result'),
  sound('turn.mine', 'main.ts turnFor', 'turn', 'warm room'),
  sound('turn.theirs', 'main.ts turnFor', 'turn', 'theirs: duller, -3 dB'),
  sound('final-turns', 'main.ts finalTurns', 'finalTurns', ''),
  sound('blitz.clock', 'online/live/mount.ts timerTick', 'timer', 'last seconds only'),
  sound('tile.gold', 'playStep grow (chime)', 'gold', 'one high glass tap after the tile note'),
  sound('result.win', 'playStep end', 'win', 'the motif, bright'),
  sound('result.win-grand', 'playStep end', 'winGrand', 'SPECIAL: a home surrounded or a chapter finished: the motif in octaves'),
  sound('result.loss', 'playStep end', 'lose', 'the motif, softly falling'),
  sound('result.draw', 'playStep end', 'drawGame', 'the motif, left hanging'),
  silent('result.score-count', 'result plate', 'the result sound owns that second (live game; /test plays result.score-tick)'),
  sound('result.score-tick', 'app/finish.ts count (test only, juice-plus 9)', 'land', 'soft wood ticks up the key, thinned to 9 at most, under the motif'),
  sound('seeds.coins', 'ui/seed-reveal.ts seedTick', 'coins', 'the first beat of a payout (owner: "maybe use coins")'),
  sound('seeds.count', 'ui/seed-reveal.ts seedTick', 'seedTick', 'glass ticks stepping up the key'),
  sound('match.deal', 'main.ts dealIn', 'dealCard', 'one card per card of the hand, on the frame it lands; the last a touch firmer'),
  sound('match.deal-at-once', 'main.ts dealIn (no animation)', 'deal', 'three cards as one cue when the hand simply appears'),
  // the ceremony before a match: each row is one beat of player/starter-ritual.ts `onBeat`. Six sounds
  // (owner, 2026-12-02, after hearing a sound on every movement: "a lot going on, simplify a bit")
  sound('ritual.arrive', 'main.ts runStarterRitual onBeat', 'deckDown', 'the deck touches down as it settles'),
  sound('ritual.cut', 'main.ts runStarterRitual onBeat', 'shuffle', 'THE SHUFFLE: the owner\'s own riffle shuffle; one sound for the cut, the riffle and the square-up, played at the ceremony\'s speed'),
  silent('ritual.riffle', 'main.ts runStarterRitual onBeat', 'inside the shuffle (owner: "simplify a bit")'),
  silent('ritual.square', 'main.ts runStarterRitual onBeat', 'inside the shuffle'),
  sound('ritual.deal', 'main.ts runStarterRitual onBeat', 'draw', 'one card to each home: mine, then theirs (duller)'),
  sound('ritual.flip', 'main.ts runStarterRitual onBeat', 'flip', 'the two faces come round and pat down'),
  sound('ritual.winner', 'main.ts runStarterRitual onBeat', 'start', 'who starts: the motif\'s first two notes; theirs: duller'),
  silent('ritual.gather', 'main.ts runStarterRitual onBeat', 'left quiet so who starts and the lock are heard'),
  sound('ritual.rise', 'main.ts runStarterRitual onBeat', 'rise', 'the mark rises: a soft swell with no attack'),
  sound('ritual.lock', 'main.ts runStarterRitual onUnlock', 'lock', 'the hex seats on its tile'),
  silent('ritual.stream', 'main.ts runStarterRitual onBeat', 'left quiet; the deck landing on the pile is its sound'),
  sound('ritual.filed', 'main.ts runStarterRitual onFiled', 'deckDown', 'the deck lands on the pile'),
  sound('bloom.paint', 'main.ts drawTick', 'paint', 'each hex chosen: a light glass tap, one step up per hex; never the landing note'),
  sound('bloom.paint-done', 'app/bloom-paint.ts drawTick (test only, juice-plus 8)', 'paint', 'the hex that completes the shape: one note a third above, 70 ms after'),
  sound('combo.step', 'app/step-player.ts comboAfter (test only, juice-plus 7)', 'paint', 'a second good turn in a row and on: one glass note a step higher each, capped; never the landing note'),
  silent('grow.sweep', 'playStep grow (thud, sparks)', 'the tile note is the sound'),
  silent('key.lift', 'main.ts click', 'one sound per key, never two'),
  // ---- outside a match ----------------------------------------------------------------------------
  sound('switch', 'Settings toggle', 'toggleOn', 'off plays toggleOff'),
  sound('sheet.close', 'app/menu-keys.ts (a Close key, the backdrop), app/match-keys.ts (Escape, the phone\'s Back)', 'close', 'a Close key plays it in place of the key click: one sound per key'),
  silent('sheet.open', 'navigation', 'the key that opened it already sounded'),
  silent('lesson.tip', 'lessons/lessons.ts', 'the display is read, not heard'),
  silent('campaign.rest', 'logic/campaign-deals.ts', ''),
  sound('streak.up', 'menu/practice-streak-keys.ts', 'seedTick', 'one tap a step higher', false),
  silent('streak.break', 'menu/practice-streak-keys.ts', 'a loss already sounded'),
  sound('achievement', 'player/achievement-toast.ts', 'bloom', 'softer', false),
  sound('match.found', 'online/live/mount.ts matchFound', 'matchFound', ''),
  sound('notify', 'online/live/mount.ts notify', 'notify', 'once; 1 s cooldown'),
  sound('done', 'online/lobby-ui.ts (invite link or code copied)', 'done', 'only when the copy worked'),
  sound('chat.send', 'online/chat/view.ts', 'key', 'the key sound'),
  sound('chat.in', 'online/chat/controller.ts onIncoming', 'chatIn', 'only while the chat is closed; one per 3 s'),
  silent('planet.spin-zoom', 'sphere/planet.ts', 'continuous gestures were the "rubbing" sounds'),
  sound('planet.pick', 'online/world-view.ts', 'hex', '', false),
  sound('planet.grow', 'online/world/tile-bar.ts + endgame-planet.ts (test only, juice-plus 12)', 'land', 'your own grow: a bright landing note and a light buzz'),
  sound('planet.sell', 'online/world-view.ts', 'seedTick', '', false),
  sound('online.error', 'online/live/mount.ts onActionError', 'illegal', 'a live action the server refused; never an alarm'),
  silent('online.reconnected', 'online/driver.ts', ''),
  silent('push.notification', 'not built', 'the phone plays its own'),
  sound('clip.end', 'clip/sound-map.ts', 'finalTurns', 'the clip studio reads the same palette'),
]);
