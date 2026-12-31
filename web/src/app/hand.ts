// The hand, the piles and the coach line: `renderHand` (the cards, their states and keys), the
// remembered card boxes a throw flies from, the Throw pile's top card, `renderPiles` (the Draw and
// Throw piles and the deck count) and `renderCoach`. Moved out of main.ts unchanged and mounted
// where it used to run. `app` carries main.ts's functions and getters (setters where drawing
// writes) for its live state; nothing here keeps a copy.
import type { Action, Card, Player, View } from '../../../src/engine/index.js';
import { COACH_STEPS, coachSummary } from '../../../src/playtest/coach.js';
import type { Advice } from '../../../src/playtest/coach.js';
import { PILES } from '../../../src/strings.js';
import { IS_FUTA04, IS_TEST } from '../channel.js';
import { deckTension } from '../juice-plus/deck-tension.js';
import { riseHand } from '../juice-plus/hand-rise.js';
import { juicePlusOn } from '../switches.js';
import { DECK_BEAT, deckMoment } from '../logic/candy.js';
import { pileBody } from '../ui/feel.js';
import { liftOf, settleOvershootOf, shadowOf, weightOf } from '../logic/card-weight.js';
import { fruitCardState } from '../logic/fruitcard.js';
import { comboGroups, handOrder } from '../logic/hand.js';
import { kindCards, usableCards } from '../logic/interaction.js';
import { fanSlots, THUMB } from '../logic/layout.js';
import type { Thumb } from '../logic/layout.js';
import { BREATH, breathAmpStep, breathPeriodOf, breathPhaseOf, EASE, MOTION } from '../logic/motion.js';
import { throwPileCompletesBloom } from '../logic/pile-glow.js';
import { turnGlowMs, turnGlowPlan } from '../logic/turn-glow.js';
import { pileCountState, pileStates, stackLayers } from '../logic/piles.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { throwPileAction } from '../logic/throw-pile.js';
import { bloomHintGroups } from '../logic/tips.js';
import { say } from '../logic/mouse-words.js';
import { cardName, moveCards } from '../names.js';
import { renderPileMeter } from '../player/pile-meter.js';
import { anim, cardFace, suitClass } from '../ui/effects.js';
import { addCardLight } from '../ui/card-light.js';
import { addCardFoil, mountCardObjects } from '../card-objects/mount.js';
import { handBackLoopsAfter, handBackLoopsThatBegin } from '../ui/loop-handback.js';
import { vibrate } from '../ui/sound.js';
import type { Sound } from '../ui/sound.js';
import { $ } from './shared.js';
import type { CoachProgress } from './shared.js';

export type HandHooks = {
  readonly alignDrawPiles: () => void;
  readonly blocking: () => boolean;
  readonly BLOOM_LIFT_WEIGHT: number;
  readonly bloomKindsWith: (ids: readonly number[]) => { kinds: string[]; kind: string; label: string; count: number; }[];
  bloomPick: number[];
  readonly bloomsShown: () => boolean;
  readonly busy: () => boolean;
  cardRects: Map<number, DOMRect>;
  readonly coach: CoachProgress;
  readonly coachWhyOpen: boolean;
  readonly drawPileAnchorKey: string;
  readonly flourish: { fuse(origin: string, tiles: readonly { key: string; at: number; }[], f: number): void; blade(origin: string, f: number): void; surge(blade: string, who: Player, f: number): void; bloomPeak: (index: number, count: number) => number; bow(keys: readonly string[], f: number): void; gold(key: string, f: number, delay?: number): void; shove(key: string, by: Player, f: number, delay?: number): void; topRank(key: string, delay?: number): void; pressure(target: string, destroyed: readonly string[], blast: boolean, f: number, delay?: number): void; closing(home: string, around: readonly string[], beatMs: number, pull: number): boolean; victory(home: string, who: Player, f: number): void; cardsClick(ids: readonly number[], f: number): void; bloomReady: (ids: readonly number[] | null) => readonly number[]; blastReady: (ids: readonly number[] | null) => readonly number[]; homeShiver(home: Element | null | undefined, f: number): void; homePerk(home: Element | null | undefined, f: number, px?: number): void; goldHint(keys: readonly string[], f: number): void; homePulse(from: string, home: string, who: Player, f: number): void; edge(target: string, f: number): void; lead(kind: "taken" | "lost", f: number): void; tell(home: Element | null | undefined, f: number): void; };
  readonly guideGoal: Action | null;
  readonly hiddenCards: Set<number>;
  lastDeckSeen: number;
  readonly lessonSingleCardId: () => number | null;
  readonly motion: () => number;
  readonly motionOn: () => boolean;
  readonly myTurn: () => boolean;
  readonly onCardTap: (id: number) => void;
  readonly plural: (n: number, w: string) => string;
  readonly session: Session | null;
  readonly settings: Settings;
  readonly shownDiscard: Card[];
  readonly sound: Sound;
  readonly syncBreathHold: () => void;
  readonly throwHeld: Card | null;
  readonly throwSwellHeld: boolean;
  readonly thumbLayout: Thumb | null;
  readonly timeScale: () => number;
  readonly tutorialSingleCardId: () => number | null;
};

/** One card of the hand. Made OUT HERE on purpose: a listener keeps everything around it alive, and
 *  made inside a redraw each card kept that redraw's list of the cards it replaced, which kept
 *  theirs, and so on: no thrown card was ever let go (found 2026-12-29). */
const newCard = (c: Card, onTap: (id: number) => void): HTMLButtonElement => {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.card = String(c.id);
  b.innerHTML = cardFace(c);
  addCardLight(b);
  addCardFoil(b, c);
  b.addEventListener('click', () => onTap(c.id));
  return b;
};

export function mountHand(app: HandHooks) {
  // Solid, thick, bowed cards with foil ink (card-objects/).
  const cardObjects = mountCardObjects({ hand: $('hand'), game: $('game'), still: () => !app.motionOn() });
  /** juice-plus 11: the turn (seed:turn) whose playable cards already rose. */
  let riseTurn = '';
  const {
    alignDrawPiles, blocking, BLOOM_LIFT_WEIGHT, bloomKindsWith, bloomsShown, busy, flourish,
    hiddenCards, lessonSingleCardId, motion, motionOn, myTurn, onCardTap, plural, sound, syncBreathHold,
    timeScale, tutorialSingleCardId,
  } = app;

  /** Draws the hand. Answers the cards' settle, to be run once the whole page is written (or null). */
  function renderHand(v: View, advice: Advice | null): (() => void) | null {
    if (!app.session) return null;
    // A pick toward a Bloom only lives in my own Grow step, and only while it can still bloom.
    if (app.bloomPick.length && !(IS_FUTA04 && myTurn() && !blocking() && v.phase === 'ACT' && bloomKindsWith(app.bloomPick).length)) app.bloomPick = [];
    const hand = $('hand');
    // A card's pulse often begins a moment after the cards have landed: whenever one begins it is
    // handed to the graphics layer (ui/loop-handback.ts). Asked once; later asks do nothing.
    handBackLoopsThatBegin(hand);
    const sel = app.session.sel;
    const legal = myTurn() && !blocking() ? app.session.legal : [];
    const usable = legal.length ? usableCards(v, legal, { ...sel, card: null }) : new Set<number>();
    const picked = new Set(app.session.pending ? moveCards(app.session.pending) : []);
    const coachCards = advice && sel.card === null && !app.session.pending ? new Set(advice.cards) : new Set<number>();
    const held = app.throwHeld && !v.hand.some((c) => c.id === app.throwHeld!.id) ? app.throwHeld : null;
    const cards = handOrder(held ? [...v.hand, held] : v.hand, app.settings.handSort);
    const bloomCards = IS_FUTA04 && myTurn() && !blocking() ? new Set(sel.kind?.startsWith('bloom-')
      ? kindCards(sel.kind) : sel.card === null && sel.kind === null
        ? legal.flatMap(a => a.t === 'Bloom' || a.t === 'MegaBomb' ? a.cards : []) : []) : new Set<number>();
    // overhaul item 3: cards of the same combo share a small bracket under them
    const combos = bloomsShown() ? comboGroups(v.hand) : new Map<number, number>();
    const showBloomHints = (app.settings.bloomHints || !!app.coach.tutorial || IS_TEST) && myTurn() && !blocking() && bloomsShown();
    const bloomHintIds = showBloomHints
      ? new Set(bloomHintGroups(v, legal).flat())
      : new Set<number>();
    // FLIP needs layout reads only when card membership or order changes. Selection,
    // phase updates and bot moves otherwise forced two full hand measurements.
    const flip = !app.settings.reduceMotion && app.settings.speed !== 'skip' &&
      (hand.children.length !== cards.length || cards.some((card, index) =>
        (hand.children[index] as HTMLElement | undefined)?.dataset.card !== String(card.id)));
    const before = new Map<number, DOMRect>();
    if (flip) for (const b of hand.querySelectorAll<HTMLElement>('[data-card]'))
      before.set(Number(b.dataset.card), b.getBoundingClientRect());
    const n = cards.length;
    const spread = Math.min(3.5, 22 / Math.max(n, 1));
    // Phase 4: the hand only breathes when it is the player's to touch.
    const breathing = IS_FUTA04 && motionOn() && myTurn() && !busy();
    hand.classList.toggle('breathing', breathing);
    syncBreathHold();
    // Tutorial: the one card a step asks for sits above the fan, so only it shows in the glow.
    const tutorialCard = tutorialSingleCardId() ?? lessonSingleCardId();
    const existing = new Map([...hand.querySelectorAll<HTMLButtonElement>('[data-card]')].map((b) => [Number(b.dataset.card), b]));
    cards.forEach((c, i) => {
      let b = existing.get(c.id);
      existing.delete(c.id);
      if (!b) {
        b = newCard(c, onCardTap);
      }
      // Phase 1: the card's weight (0 light .. 1 heavy). Drives the press, the lift, the settle,
      // the sway and the shadow. It never changes the card's box or any action's duration.
      const weight = weightOf(c.rank);
      // Picked toward a Bloom, or in the Bloom being painted: every one of its cards is lifted, and
      // by the same height whatever its number (owner, 2026-10-24: "all of them should be equally
      // lifted") — a group reads as one choice, not as one card and three stragglers.
      const inBloom = IS_FUTA04 && (app.bloomPick.includes(c.id) || (!!sel.kind?.startsWith('bloom-') && kindCards(sel.kind).includes(c.id)));
      const liftWeight = inBloom ? BLOOM_LIFT_WEIGHT : weight;
      b.style.setProperty('--weight', weight.toFixed(3));
      b.style.setProperty('--lift', `${liftOf(liftWeight).toFixed(1)}px`);
      const shadow = shadowOf(weight);
      b.style.setProperty('--shadow-y', `${shadow.y.toFixed(1)}px`);
      b.style.setProperty('--shadow-blur', `${shadow.blur.toFixed(1)}px`);
      b.style.setProperty('--shadow-alpha', shadow.alpha.toFixed(3));
      if (i < BREATH.maxCards) {
        b.style.setProperty('--breath-period', `${breathPeriodOf(c.id)}ms`);
        b.style.setProperty('--breath-phase', `${breathPhaseOf(c.id)}ms`);
      }
      const off = i - (n - 1) / 2;
      const lifted = sel.card === c.id || picked.has(c.id) || app.bloomPick.includes(c.id) || inBloom;
      const playable = legal.length > 0 && usable.has(c.id);
      // v0.6: a Fruit card glows softly when it has a target now; dimmed, it says why (one line)
      const fs = c.suit === null ? fruitCardState(v, legal, c.id) : null;
      const firstFruit = c.suit === null && cards[i - 1]?.suit !== null && i > 0;
      const throwPicked = IS_FUTA04 && app.session!.pending?.t === 'Discard' && app.session!.pending.card === c.id;
      const raised = throwPicked || tutorialCard === c.id;
      // The card's whole class list, written once and only when it changed: rewriting it on every
      // render (then adding the breath class back) restyled every card each time, even when nothing
      // changed (measured on online game entry, 2026-11-10).
      const cls = [
        'card', suitClass(c),
        lifted && 'lifted', playable && 'playable', legal.length > 0 && !playable && 'dim',
        fs?.ready && myTurn() && 'fruit-ready', firstFruit && 'fruit-gap', coachCards.has(c.id) && 'coach-glow',
        held?.id === c.id && 'throw-held',
        // One of five baked amplitudes (never a custom property: see hand-breath-a* in style.css).
        i >= BREATH.maxCards ? 'breath-off' : `breath-a${breathAmpStep(weight)}`,
        // Picked toward a Bloom, or in the Bloom being painted: the Bloom's own aqua, as on the board.
        IS_FUTA04 && inBloom && 'futa04-bloom-pick',
        IS_FUTA04 && bloomCards.has(c.id) && !inBloom && 'futa04-bloom-card',
        throwPicked && 'futa04-throw-picked',
        tutorialCard === c.id && 'tutorial-target-card',
        bloomHintIds.has(c.id) && 'bloom-hint',
      ].filter(Boolean).join(' ');
      if (b.className !== cls) b.className = cls;
      b.disabled = held?.id === c.id;
      // THE CARD'S OWN DETAIL, in the game's bubble (owner, 2026-11-20): a disabled Fruit card's
      // reason used to be another browser-native `title`. It is the same quiet treatment as the suit.
      if (fs?.reason && myTurn()) b.dataset.cardDetail = fs.reason;
      else delete b.dataset.cardDetail;
      if (app.thumbLayout) {
        // the test copy's thumb layout: each card on the arc, turned with it; picked: lifted outward.
        // A heavier card comes out a little less (the 22 px sheet lift scaled to the fan's 10 px).
        // The hand reads left to right in both layouts (owner, 2026-12-31: always sorted by number): the mirrored fan is
        // counted from its right-hand end, so the first card takes its last place.
        const p = fanSlots(app.thumbLayout, n)[app.thumbLayout.side === 'left' ? n - 1 - i : i]!;
        const lift = THUMB.lift * (liftOf(liftWeight) / 22);
        b.style.setProperty('--fx', `${p.x.toFixed(1)}px`);
        b.style.setProperty('--fy', `${p.y.toFixed(1)}px`);
        b.style.setProperty('--rot', `${p.rot.toFixed(2)}deg`);
        b.style.setProperty('--lx', `${(p.nx * lift).toFixed(1)}px`);
        b.style.setProperty('--ly', `${(p.ny * lift).toFixed(1)}px`);
        // each card's number corner stays visible: later cards on top
        b.style.zIndex = raised ? '100' : String(i + 1);
      } else {
        b.style.zIndex = raised ? '100' : '';
        b.style.setProperty('--rot', `${(off * spread).toFixed(2)}deg`);
        b.style.setProperty('--dy', `${(off * off * 0.7).toFixed(1)}px`);
      }
      b.style.visibility = hiddenCards.has(c.id) ? 'hidden' : '';
      b.setAttribute('aria-label', `${cardName(c)}${playable ? ', can be played' : ''}${fs?.reason && myTurn() ? `, ${fs.reason}` : ''}${lifted ? ', picked' : ''}${IS_FUTA04 && app.session!.pending?.t === 'Discard' && app.session!.pending.card === c.id ? ', swipe up or tap the Throw pile to throw it; tap it again to put it down' : ''}`);
      b.setAttribute('aria-pressed', String(lifted));
      const g = combos.get(c.id);
      if (g === undefined) delete b.dataset.combo;
      else b.dataset.combo = String(g % 3);
      if (hand.children[i] !== b) hand.insertBefore(b, hand.children[i] ?? null);
    });
    for (const b of existing.values()) b.remove();
    cardObjects.lay();
    // juice-plus 11: the first time this turn shows cards you can play (after the draw),
    // those cards rise a hair in the turn glow's wave; the rest stay down (juice-plus/hand-rise.ts).
    if (juicePlusOn() && usable.size && !blocking()) {
      const turn = `${app.session.state.seed}:${app.session.state.turnNumber}`;
      if (turn !== riseTurn) {
        riseTurn = turn;
        const plan = turnGlowPlan(turnGlowMs(app.timeScale()), n, motionOn());
        if (plan) requestAnimationFrame(() => riseHand(hand, plan));
      }
    }
    // THE SETTLE IS HANDED BACK, NOT RUN HERE. It has to measure where every card has come to rest,
    // and a measurement in the middle of a redraw makes the browser work out the whole page's
    // styles there and then — and again at the next measurement, after the next few changes (traced
    // on a Draw tap: seven such passes in one task, each restyling every card). `render()` calls it
    // last, when the page is fully written: one pass. It also makes the measurement true: the
    // fan's own spacing (`--n`, set below) and the turn classes are in place by then, where this
    // block used to measure the new hand with the old hand's spacing.
    const settle = !flip ? null : () => {
      // Phase 4: a change in membership or order settles card by card, outward from the middle,
      // with a small weight-scaled overshoot. This is the existing FLIP condition, never a
      // re-render for selection or a phase tick.
      const settleMs = MOTION.consequence * timeScale();
      const stagger = (MOTION.ack / 2) * timeScale();
      const centre = (n - 1) / 2;
      const settlingCards = [...hand.querySelectorAll<HTMLElement>('[data-card]')];
      // All final positions before any animation writes: one layout, rather than a flush per card.
      const settlingRects = settlingCards.map(b => b.getBoundingClientRect());
      const slides: (Animation | null)[] = [];
      settlingCards.forEach((b, i) => {
        const was = before.get(Number(b.dataset.card));
        const now = settlingRects[i]!;
        const dx = was === undefined ? 0 : was.left - now.left;
        const dy = was === undefined ? 0 : was.top - now.top;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
          if (IS_FUTA04) {
            const weight = Number(b.style.getPropertyValue('--weight')) || 0;
            const over = settleOvershootOf(weight);
            const len = Math.hypot(dx, dy) || 1;
            // Continue a touch past the landing spot, then settle back into the fan.
            const ox = (-dx / len) * over;
            const oy = (-dy / len) * over;
            slides.push(anim(b, [
              { translate: `${dx}px ${dy}px` },
              { translate: `${ox.toFixed(2)}px ${oy.toFixed(2)}px`, offset: 0.74 },
              { translate: '0 0' },
            ], {
              duration: settleMs,
              delay: Math.min(Math.abs(i - centre), 3) * stagger,
              easing: EASE.settle,
            }));
          } else {
            slides.push(anim(b, [{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
              duration: 280 * timeScale(),
              easing: 'cubic-bezier(.2,.9,.3,1.25)',
            }));
          }
        }
      });
      // A pulse that began while its card was sliding is drawn by the page for as long as it runs:
      // when the slide ends it is handed back to the graphics layer (ui/loop-handback.ts).
      handBackLoopsAfter(slides, hand);
    };
    // Juice pass 2, items 6 and 9: the cards that have just become a playable Bloom (the pick is a
    // whole set or run) or a Blast (two Bombs with a target) hop together once.
    if (IS_FUTA04) {
      const mine = myTurn() && !blocking() && v.phase === 'ACT';
      const wholeBloom = mine && app.bloomPick.length >= 3 && bloomKindsWith(app.bloomPick).some((k) => kindCards(k.kind).length === app.bloomPick.length);
      flourish.cardsClick(flourish.bloomReady(wholeBloom ? app.bloomPick : null), timeScale());
      const bombs = cards.filter((c) => c.suit === null).map((c) => c.id);
      const blast = mine && bombs.length >= 2 && legal.some((a) => a.t === 'MegaBomb');
      flourish.cardsClick(flourish.blastReady(blast ? bombs : null), timeScale());
    }
    const sortBtn = $('hand-sort');
    sortBtn.hidden = document.documentElement.classList.contains('two-keys'); // the two-key cockpit sorts by number, always (bulb/bulb.css)
    (sortBtn as HTMLButtonElement).disabled = n < 2;
    const sortWords = `Sorted ${app.settings.handSort === 'suit' ? 'by suit' : 'by number'}. Tap to sort ${app.settings.handSort === 'suit' ? 'by number' : 'by suit'}.`;
    sortBtn.setAttribute('aria-label', sortWords);
    sortBtn.title = sortWords;
    hand.style.setProperty('--n', String(n));
    hand.classList.toggle('waiting', !myTurn());
    // The first layout pass can run before the hand has cards. Establish the
    // Draw pile anchor as soon as its resting hand geometry exists; sorting only
    // reorders those cards and must never establish the anchor for the first time.
    if (IS_FUTA04 && v.phase === 'DRAW' && !app.drawPileAnchorKey) requestAnimationFrame(alignDrawPiles);
    return settle;
  }

  const rememberCardRects = () => {
    // THE CARD'S OWN BOX, NEVER ITS ROTATED BOUNDING BOX (owner, 2026-11-20: the Bomb card on the board
    // was "ugly not smooth and with cutted top and bottom"). The hand's cards are fanned: each one is
    // turned a few degrees, so `getBoundingClientRect()` answers the box AROUND the turned card — about
    // 84 x 113 px for a 72 x 102 card at 5°. A flight built from that box is the wrong shape, so the
    // card's own art (`background-size: cover`) has its top and bottom shaved, and the card visibly
    // changes size the moment it leaves the hand. A turn keeps the centre, so the centre plus the
    // layout size is the card's real, untransformed box at exactly the place the player sees it.
    app.cardRects = new Map([...document.querySelectorAll<HTMLElement>('#hand [data-card]')].map((b) => {
      const r = b.getBoundingClientRect();
      const width = b.offsetWidth || r.width;
      const height = b.offsetHeight || r.height;
      return [Number(b.dataset.card), new DOMRect(r.left + r.width / 2 - width / 2, r.top + r.height / 2 - height / 2, width, height)];
    }));
  };
  /** the biggest the piles have been this game (for the stack thickness) */
  let deckFull = 1;

  /**
   * The Throw pile's physical top card and its count — the only two things that change when a
   * thrown card ARRIVES. Split out so a landing flight can hand them over at the landing stop,
   * without a whole-page render mid-step (see the discard step).
   */
  function paintDiscardTop() {
    const top = app.shownDiscard.at(-1);
    const t = $('discard-top');
    t.className = `pile-top${top ? ` card ${suitClass(top)}` : ' empty'}`;
    // Keep the physical top card mounted while its identity is unchanged.
    // Replacing it on every unrelated render restarted styling and DOM observers.
    const faceKey = top ? `${top.id}:${top.suit}:${top.rank}` : '';
    if (t.dataset.faceKey !== faceKey) {
      t.innerHTML = top ? cardFace(top) : '';
      t.dataset.faceKey = faceKey;
    }
    if (IS_FUTA04) renderPileMeter($('discard-count'), app.shownDiscard.length);
    else $('discard-count').textContent = String(app.shownDiscard.length);
  }

  function renderPiles(v: View, advice: Advice | null) {
    // The product keeps its Throw pile lit in the Throw step (owner, 2026-10-25). Classic copies
    // pass nothing and keep the old both-piles-dimmed look.
    const looks = pileStates(v.phase, myTurn(), blocking(), app.session!.legal, IS_FUTA04);
    const top = app.shownDiscard.at(-1);
    paintDiscardTop();
    if (IS_FUTA04) renderPileMeter($('deck-count'), v.deckCount);
    else $('deck-count').textContent = String(v.deckCount);
    // UX pass: the last few cards: the count turns amber (the game ends when the deck runs out)
    const low = v.deckCount > 0 && v.deckCount <= 5 && v.phase !== 'GAME_OVER';
    $('deck').classList.toggle('low', low);
    // Part 3 C: the last card, and the deck running out, each get a small moment (Eye candy)
    const dm = deckMoment(app.lastDeckSeen, v.deckCount);
    if (app.lastDeckSeen >= 0 && dm && app.settings.eyeCandy && motion() > 0) {
      const df = Math.max(timeScale(), 0.35);
      if (dm === 'last') {
        anim(pileBody($('deck')), [{ transform: 'scale(1)' }, { transform: `scale(${DECK_BEAT.lastScale})`, offset: 0.45 }, { transform: 'scale(1)' }], { duration: DECK_BEAT.ms * df, easing: EASE.settle });
        if (app.settings.sound) sound.chime();
      } else anim(pileBody($('deck')), [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0.4, transform: 'scale(0.9) translateY(4px)' }], { duration: DECK_BEAT.ms * df, easing: EASE.out });
    }
    // juice-plus 14: the last cards tap on the closing-in voice (juice-plus/deck-tension.ts)
    const tense = juicePlusOn() && v.phase !== 'GAME_OVER' ? deckTension(app.lastDeckSeen, v.deckCount) : null;
    if (tense) {
      if (app.settings.sound) sound.deckTick(tense.step, tense.gain);
      if (tense.buzz) vibrate(app.settings.vibration, tense.buzz);
    }
    app.lastDeckSeen = v.deckCount;
    // overhaul item 6: the stacks are as thick as the piles are big; the last card stands alone
    deckFull = Math.max(deckFull, v.deckCount + app.shownDiscard.length);
    $('deck').dataset.layers = String(stackLayers(v.deckCount, deckFull));
    $('discard').dataset.layers = String(stackLayers(app.shownDiscard.length, deckFull));
    cardObjects.pile($('discard-top').parentElement!, app.shownDiscard.length);
    $('deck').dataset.count = pileCountState(v.deckCount);
    $('deck').querySelector('.pile-label')!.textContent = v.deckCount === 1 && v.phase !== 'GAME_OVER' ? PILES.lastCard : PILES.draw;
    // Tap-to-throw: with a throw waiting, the Throw pile takes it (it stays tappable for that alone).
    const tossReady = !!app.session && myTurn() && !!throwPileAction(v.phase, app.session.pending, app.session.legal);
    for (const [id, look] of [['deck', looks.deck], ['discard', looks.discard]] as const) {
      const b = $(id) as HTMLButtonElement;
      b.disabled = !look.enabled && !(id === 'discard' && tossReady);
      b.classList.toggle('ready', look.glow);
      b.classList.toggle('dim', look.dim);
      // The swell lives on the selection seam (a picked Throw card) and on the flight that follows
      // it, so a pile never stays swollen after the throw.
      b.classList.toggle('futa04-throw-target', IS_FUTA04 && id === 'discard' && (tossReady || app.throwSwellHeld));
      const coachOn = !!advice && advice.action.t === 'Draw' && advice.action.from === id && look.enabled;
      b.classList.toggle('coach-glow', IS_FUTA04 ? false : coachOn);
      $(`${id}-hint`).textContent = say(look.hint ?? '');
    }
    if (IS_FUTA04) {
      // The one glow rule lives in `logic/pile-glow.ts`, shared with level 9's invariant test.
      $('discard').classList.toggle('futa04-bloom-draw',
        looks.discard.enabled && throwPileCompletesBloom(v.hand, top, v.config.expandedBloom !== false) && bloomsShown());
    }
    $('deck').setAttribute('aria-label', `${PILES.draw}: ${plural(v.deckCount, 'card')}.${looks.deck.enabled ? ' Tap to draw.' : ''}`);
    $('discard').setAttribute('aria-label', top ? `${PILES.discard}: ${plural(v.discard.length, 'card')}, ${cardName(top)} on top.${looks.discard.enabled ? ' Tap to take it.' : tossReady ? ' Tap to throw your card.' : ''}` : `${PILES.discard}: empty${tossReady ? '. Tap to throw your card.' : ''}`);
  }

  function renderCoach(advice: Advice | null) {
    const box = $('coach');
    const showSummary = app.coach.step >= COACH_STEPS && !app.coach.summaryDone && app.session?.state.phase !== 'GAME_OVER';
    box.hidden = !(advice || showSummary) || busy() || (IS_FUTA04 && !myTurn());
    $('coach-advice').hidden = !advice;
    $('coach-summary').hidden = !showSummary || !!advice;
    if (advice) {
      $('coach-step').textContent = `${app.coach.step + 1} of ${COACH_STEPS}`;
      $('coach-suggested').textContent = advice.suggested;
      $('coach-why').textContent = say(advice.why.join(' '));
      const tip = $('coach-tip');
      tip.hidden = !advice.tip;
      tip.textContent = advice.tip ? say(advice.tip.text) : '';
      $('coach-why').hidden = !app.coachWhyOpen;
      $('coach-why-btn').setAttribute('aria-expanded', String(app.coachWhyOpen));
      $('coach-why-btn').textContent = app.coachWhyOpen ? 'Less' : 'Why?';
      $('coach-show').textContent = app.guideGoal ? 'Hide arrow' : 'Show me where';
      $('coach-show').setAttribute('aria-pressed', String(!!app.guideGoal));
    } else if (showSummary && app.session) {
      $('coach-step').textContent = '';
      const sum = coachSummary(app.coach.taught, app.session.state.config);
      $('coach-summary-title').textContent = sum.title;
      $('coach-summary-list').replaceChildren(
        ...sum.bullets.map((t) => {
          const li = document.createElement('li');
          li.textContent = t;
          return li;
        }),
      );
    }
  }
  return { renderHand, rememberCardRects, paintDiscardTop, renderPiles, renderCoach };
}
