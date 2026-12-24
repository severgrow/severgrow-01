// The match layout: the safe-area insets, the Draw piles' anchor, the side dock and desktop quarters,
// the opponent's seat, applyLayout itself and its settle/resize timers, and fitting the HUD's names.
// Moved out of main.ts unchanged and mounted where it used to run, so its listeners are added in the
// same order. `app` carries main.ts's functions and getters (setters where layout writes) for its
// live state; nothing here keeps a copy.
import { newGame } from '../../../src/engine/index.js';
import type { State } from '../../../src/engine/index.js';
import { FEATURES, IS_FUTA04 } from '../channel.js';
import { BOARD_MARGIN, HEIGHTS, LIVE_CARD_CEILING, SLIM_HUD, computeLayout, desktopInstrument, setBoardShape } from '../logic/layout.js';
import type { Thumb } from '../logic/layout.js';
import type { MaterialLook } from '../logic/materials.js';
import { getOrient, getRotation, homeRotation, setOrient, setRotation } from '../logic/orient.js';
import type { Session } from '../logic/session.js';
import type { Theme } from '../logic/themes.js';
import { forgetAppViewport, readAppViewport } from '../ui/app-viewport.js';
import { measureAtRest, measureStillWithin } from '../ui/at-rest.js';
import type { BoardView } from '../ui/board.js';
import { layoutHeld } from '../ui/board-step.js';
import { setStyle } from '../ui/dom-update.js';
import { getPixelGrid, setPixelGrid } from '../ui/geom.js';
import { photosForOrientation } from '../ui/photo.js';
import { $, HUMAN } from './shared.js';

export type LayoutHooks = {
  readonly board: BoardView;
  /** Frame the board again for the screen as it is (the camera; nothing if nothing changed). */
  readonly fitBoard: () => void;
  readonly branding: typeof import("../player/branding.js") | null;
  drawPileAnchorKey: string;
  lastAmbBoard: State['board'] | null;
  lastBoard: unknown;
  layoutKey: string;
  readonly look: () => MaterialLook;
  readonly render: () => void;
  readonly session: Session | null;
  sideDockStale: boolean;
  readonly theme: () => Theme;
  thumbLayout: Thumb | null;
  readonly thumbMod: { side: (w: number, h: number) => 'right' | 'left' | null; cockpit: () => 'left' | 'right'; tip: (t: string | null, thumbOn: boolean) => void } | null;
  readonly thumbOverlap: number;
};

export function mountLayout(app: LayoutHooks) {
  const { board, branding, look, render, theme } = app;

  // ---------- the layout (overhaul items 1-2): fixed dock, board fits the rest ----------

  /** The safe-area insets (notch, home bar), read from CSS env() through a probe element. */
  function safeArea() {
    const probe = document.getElementById('safe-probe') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'safe-probe' }));
    const cs = getComputedStyle(probe);
    const px = (s: string) => parseFloat(s) || 0;
    return { safeTop: px(cs.paddingTop), safeBottom: px(cs.paddingBottom), safeLeft: px(cs.paddingLeft), safeRight: px(cs.paddingRight) };
  }


  let drawPileGeometry = '';
  let drawPileRetries = 0;
  let drawPileSettles = 0;
  /** When this Draw anchor was first placed; a short settle window follows (see alignDrawPiles). */
  let drawPilePlacedAt = 0;
  /**
   * THE SETTLE WINDOW (merge fix, 2026-11-21). The cockpit's entrance, the Draw track's 240ms growth
   * and the hand's own arrival move the layout AFTER the first shift is computed, while the three
   * offsetWidths in `geometryKey` can already match. A value cached from that half-settled frame
   * survived for the whole turn — the Draw piles then snapped 1px when a later render recomputed it
   * (320x568, futa04-sort-layout: -18px -> -19px mid-sort). So the anchor is recomputed every frame
   * for this long, then cached; nothing moves after it, and no sort can shift it.
   */
  const DRAW_PILE_SETTLE_MS = 1200;
  const TURN_STILL_MS = 400;
  /** Draw brings the two pile instruments toward the first hand card, without moving
   * their counters separately or letting them cover the cockpit's action buttons. */
  function alignDrawPiles() {
    const box = document.getElementById('futa04-box');
    const piles = box?.querySelector<HTMLElement>(':scope > .piles');
    if (!box || !piles) return;
    if (document.documentElement.dataset.step !== 'draw') {
      app.drawPileAnchorKey = '';
      drawPileGeometry = '';
      drawPileRetries = 0;
      drawPileSettles = 0;
      drawPilePlacedAt = 0;
      piles.style.setProperty('--futa04-draw-shift', '0px');
      return;
    }
    const anchorKey = `${app.layoutKey}|${app.session?.state.turnNumber ?? 0}`;
    const handCards = [...document.querySelectorAll<HTMLElement>('#hand .card')];
    const actions = document.getElementById('smart-panel') ?? document.getElementById('futa04-actions');
    // The cockpit's geometry lands AFTER the first Draw frame: the piles' track grows from Grow's
    // 108px to Draw's 133px over 240ms and the thumb layout can resize the box. An anchor computed
    // from half-settled inputs was then cached for the whole turn (measured: a 3-card hand travelled
    // 104px instead of 94px and ended 1.9px inside the tools; at 320x568 the travel collapsed to 4px
    // because the box still read its pre-thumb width). So the anchor is only final once the inputs it
    // was computed from hold still — bounded retries, then trust what we have.
    const geometryKey = `${box.clientWidth}|${piles.offsetWidth}|${actions?.offsetWidth ?? 0}`;
    const settling = drawPilePlacedAt > 0 && performance.now() - drawPilePlacedAt < DRAW_PILE_SETTLE_MS;
    if (!settling && app.drawPileAnchorKey === anchorKey && drawPileGeometry === geometryKey) {
      // The anchor is only re-checked for a bounded burst (~0.4s) after it was placed, so the track
      // transition below cannot lock a travel computed against Grow's narrower slot.
      if (drawPileSettles > 0 && drawPileSettles++ < 24) requestAnimationFrame(alignDrawPiles);
      return;
    }
    if (!handCards.length) return;
    // Capping the travel needs a real tools box. The cockpit's controls mount a beat after the first
    // Draw render (`#smart-panel` is absent, and `#futa04-actions` is display:contents → 0x0), and a
    // cap computed against nothing let the piles ride over the LED. Wait for it, bounded.
    if (!actions?.offsetWidth) {
      if (drawPileRetries++ < 30) requestAnimationFrame(alignDrawPiles);
      return;
    }
    drawPileRetries = 0;
    // offsetLeft is layout geometry, so the calculation stays steady while the group animates.
    // It is accumulated to the page root because the piles live in the cockpit and the hand beside
    // it: one transform-free coordinate space for both (an ancestor's entrance/rise transform moves
    // their screen rects, but never an offsetLeft).
    const offsetX = (el: HTMLElement): number => {
      let x = 0;
      for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null) x += node.offsetLeft;
      return x;
    };
    const baseLeft = offsetX(piles);
    // Hand sorting uses a FLIP animation on the individual card's `translate`.
    // Its screen rect includes that temporary travel, while the piles must align
    // with the card's resting slot throughout the sort.
    //
    // MEASURED FROM THE LAYOUT SLOT, NOT THE ANIMATED BOX (merge fix, 2026-11-21). A card's
    // `getBoundingClientRect` also includes the idle breath's `scale` and its fan rotation, and the
    // breath's phase (so its sub-pixel size) depends on WHICH card sits in the slot. Sorting the hand
    // therefore changed the measured right edge by ~0.2px, which was enough to flip the rounded shift
    // by 1px mid-turn (320x568, futa04-sort-layout: -18px -> -19px). `offsetLeft/offsetWidth` and the
    // `--rot` are layout/geometry values: they never breathe, never FLIP and never depend on the card,
    // so the anchor is stable across a sort. The rotation's own overhang is added back from the angle,
    // about the layout's real transform origin (the thumb fan turns about the card's centre, the
    // desktop hand about its bottom edge), so the piles still follow the visible edge of the fan.
    const thumb = document.documentElement.hasAttribute('data-thumb');
    const resting = handCards.map((card) => {
      const layoutLeft = offsetX(card);
      const w = card.offsetWidth;
      const h = card.offsetHeight;
      const rot = ((parseFloat(getComputedStyle(card).getPropertyValue('--rot')) || 0) * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rot));
      const sin = Math.abs(Math.sin(rot));
      const cx = layoutLeft + w / 2;
      const half = thumb
        ? (w / 2) * cos + (h / 2) * sin   // transform-origin: 50% 50%
        : (w / 2) * cos + h * sin;        // transform-origin: 50% 100%
      return { left: cx - half, right: cx + half };
    });
    const pileWidth = Math.max(0, ...Array.from(piles.children, el => (el as HTMLElement).offsetWidth));
    // The visual overflow of ONE drawn pile, from the same --draw-pile-scale the swell uses: the
    // scale about the pile's inner edge plus the 1.035 breath riding on it. Both branches cap the
    // travel with it, so a bigger Draw pile reserves a bigger margin instead of covering the tools.
    const drawScale = parseFloat(getComputedStyle(box).getPropertyValue('--draw-pile-scale')) || 1.16;
    const overflow = pileWidth * ((drawScale - 1) + drawScale * .035);
    if (document.documentElement.dataset.cockpit === 'left') {
      // Piles on the RIGHT (the default since 2026-11-11): the mirror of the rule below. The throw
      // pile's right edge comes to the hand's rightmost card, never over the tools on the left.
      // Their track is the LAST grid column, which grows from Grow's 108px to Draw's 133px over
      // 240ms: offsetLeft still reads the smaller slot on the first Draw frames, so the cap is taken
      // against the settled track (the same --box-piles the swell is reserving). Reading the moving
      // value let a short hand's travel end 1.9px inside the tools on the base build.
      const drawSlot = parseFloat(getComputedStyle(box).getPropertyValue('--box-piles')) || piles.offsetWidth;
      const settledLeft = box.clientWidth - (parseFloat(getComputedStyle(box).paddingRight) || 0) - drawSlot;
      const desired = Math.max(...resting.map(r => r.right)) - (baseLeft + piles.offsetWidth);
      const contentLeft = settledLeft + Math.min(...Array.from(piles.children, el => (el as HTMLElement).offsetLeft));
      const toolsRight = actions.offsetLeft + actions.offsetWidth;
      const room = Math.max(0, contentLeft - overflow - toolsRight - 8);
      piles.style.setProperty('--futa04-draw-shift', `${-Math.round(Math.max(0, Math.min(-desired, room)))}px`);
      if (app.drawPileAnchorKey !== anchorKey) drawPilePlacedAt = performance.now();
      app.drawPileAnchorKey = anchorKey;
      drawPileGeometry = geometryKey;
      drawPileSettles = Math.max(1, drawPileSettles);
      if (settling || drawPileSettles++ < 24) requestAnimationFrame(alignDrawPiles);
      return;
    }
    // The LEFTMOST card on screen (a left-hand fan is mirrored, so it is not always the first).
    const restingLeft = Math.min(...resting.map(r => r.left));
    const desired = restingLeft - baseLeft;
    // Keep this limit in the cockpit's layout coordinates: its entrance transform can make
    // screen rectangles disagree while the sheet settles.
    // Grid tracks also transition from Grow's 108px slot to Draw's 133px slot. The custom
    // property is the settled target, so the first Draw frame cannot cache the smaller width.
    const drawSlot = parseFloat(getComputedStyle(box).getPropertyValue('--box-piles')) || piles.offsetWidth;
    const reach = Math.max(drawSlot, piles.offsetWidth) + overflow;
    const room = Math.max(0, actions.offsetLeft - 8 - piles.offsetLeft - reach);
    piles.style.setProperty('--futa04-draw-shift', `${Math.round(Math.max(0, Math.min(desired, room)))}px`);
    if (app.drawPileAnchorKey !== anchorKey) drawPilePlacedAt = performance.now();
    app.drawPileAnchorKey = anchorKey;
    drawPileGeometry = geometryKey;
    drawPileSettles = Math.max(1, drawPileSettles);
    if (settling || drawPileSettles++ < 24) requestAnimationFrame(alignDrawPiles);
  }
  /**
   * Wide screens: centre the cockpit in the empty space to the right of the board (owner,
   * 2026-10-15), instead of pushed against the screen edge. Measured once per layout (never per
   * move), anchored on the cockpit — not the hand — so the dock never jumps as the hand changes
   * size. It only ever moves left, and always keeps clear of the board.
   */
  // The board's entrance (v075-board-rise) scales and lifts it: a measurement taken mid-rise is off by its
  // offset. Place the desktop quarters again once it has landed.
  document.getElementById('board-wrap')?.addEventListener('animationend', (e) => {
    if ((e as AnimationEvent).animationName === 'v075-board-rise' && document.documentElement.dataset.quad === '1') centreSideDock();
  });
  /** The cockpit's placement, as the CSS reads it. Panels anchored to the cockpit (the match chat)
   *  re-measure when it changes: a translate does not trigger their ResizeObserver. */
  const cockpitPlacement = (): string => ['--side-dock-shift', '--side-dock-shift-y', '--quad-board-x', '--quad-board-y']
    .map((n) => document.documentElement.style.getPropertyValue(n)).join('|');
  function centreSideDock(): void {
    const before = cockpitPlacement();
    placeCockpit();
    if (cockpitPlacement() !== before) window.dispatchEvent(new Event('futasaku:cockpit-moved'));
  }
  function placeCockpit(): void {
    const root = document.documentElement;
    if (root.dataset.layout !== 'side') {
      root.style.removeProperty('--side-dock-shift');
      root.style.removeProperty('--side-dock-shift-y');
      root.style.removeProperty('--quad-board-x');
      root.style.removeProperty('--quad-board-y');
      app.sideDockStale = false;
      return;
    }
    const tiles = document.querySelector('#board-wrap .l-base')?.getBoundingClientRect();
    const box = document.getElementById('futa04-box')?.getBoundingClientRect();
    if (!tiles || !box || tiles.width === 0 || box.width === 0) return; // not drawn yet: the next render retries
    app.sideDockStale = false;
    if (root.dataset.quad === '1') {
      // Measure the board where it will REST: its entrance (lift + scale) is jumped to its end for the
      // reading and put back at once (same frame, nothing is painted in between). Measuring mid-rise
      // placed it ~16 px too high, then the correction at the end of the rise made it drop.
      measureAtRest(document.getElementById('board-wrap'), () => measureStillWithin(document.getElementById('dock'), () => placeDesktopQuarters(root)));
      return;
    }
    root.style.removeProperty('--side-dock-shift-y');
    root.style.removeProperty('--quad-board-x');
    root.style.removeProperty('--quad-board-y');
    const current = parseFloat(root.style.getPropertyValue('--side-dock-shift')) || 0;
    const left = box.left - current; // where the cockpit sits with no shift
    // (the board may still be flying in: the cockpit is placed beside where it lands)
    const edge = measureAtRest(document.getElementById('board-wrap'), () => document.querySelector('#board-wrap .l-base')?.getBoundingClientRect().right ?? tiles.right);
    const room = innerWidth - edge;
    const want = edge + room / 2 - box.width / 2; // its left edge, centred in the room
    const shift = Math.min(0, Math.max(want, edge + 24) - left);
    root.style.setProperty('--side-dock-shift', `${Math.round(shift)}px`);
  }
  /** Desktop quarters: the board's right edge on the middle, equal space above and below; the cockpit
   *  + hand on the bottom-right quarter's middle (75%, 75%), never off the bottom. */
  function placeDesktopQuarters(root: HTMLElement): void {
    {
      const tiles = document.querySelector('#board-wrap .l-base')?.getBoundingClientRect();
      if (!tiles || tiles.width === 0) return;
      // DESKTOP QUARTERS (owner, 2026-11-08): the cockpit + hand centred on the bottom-right quarter's
      // middle (75% across, 75% down), never off the bottom of the screen and never over the board.
      // The board: its right edge on the screen's middle, the same space above and below it (owner,
      // 2026-11-08). A relative offset, not translate: the board's entrance animation owns translate.
      const bx = parseFloat(root.style.getPropertyValue('--quad-board-x')) || 0;
      const by = parseFloat(root.style.getPropertyValue('--quad-board-y')) || 0;
      const restRight = tiles.right - bx;
      const restMidY = tiles.top - by + tiles.height / 2;
      // The grid already gives the board a visible left-hand slot. If measurements are taken before
      // the game finishes framing its opening, a left shift can leave that whole slot off-screen.
      const boardX = Math.max(0, Math.round(innerWidth / 2 - restRight));
      const boardY = Math.round(innerHeight / 2 - restMidY);
      root.style.setProperty('--quad-board-x', `${boardX}px`);
      root.style.setProperty('--quad-board-y', `${boardY}px`);
      const boardRight = restRight + boardX;
      const dock = document.querySelector<HTMLElement>('#game .dock')?.getBoundingClientRect();
      if (!dock || dock.width === 0) return;
      const sx = parseFloat(root.style.getPropertyValue('--side-dock-shift')) || 0;
      const sy = parseFloat(root.style.getPropertyValue('--side-dock-shift-y')) || 0;
      // Centre what the player SEES (owner, 2026-11-09: "move the hand and cockpit ... so it's actually in
      // the middle of the right half - right now too hugged to the right side"). On wide screens the
      // dock's box is wider than its content, which sits at its right: centring the box pushed the
      // cockpit and hand up to 180 px right of the quarter's middle (measured at 1920 wide).
      const seen = [...document.querySelectorAll<HTMLElement>('#game .dock .pile-card, #smart-panel, #hand .card')]
        .map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
      const seenLeft = seen.length ? Math.min(...seen.map((r) => r.left)) : dock.left;
      const seenRight = seen.length ? Math.max(...seen.map((r) => r.right)) : dock.right;
      const restX = (seenLeft + seenRight) / 2 - sx; // the visible group's centre with no shift
      const restTop = dock.top - sy;
      const wantX = Math.max(innerWidth * 0.75, boardRight + 24 + (seenRight - seenLeft) / 2);
      // THE HAND'S BOTTOM LINE ON THE BOARD'S (owner, 2026-11-11: "on desktop, make the bottom line of hand
      // be in line with bottom line of the board"): the lowest card edge sits level with the board's lowest
      // tile edge, never off the bottom of the screen and never above the top.
      const cards = [...document.querySelectorAll<HTMLElement>('#hand .card')].map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0);
      const boardBottom = tiles.top - by + boardY + tiles.height;
      const handBottomRest = cards.length ? Math.max(...cards.map((r) => r.bottom)) - sy : dock.bottom - sy;
      const handGap = handBottomRest - restTop; // dock top to the hand's bottom line
      const wantTop = cards.length
        ? Math.min(boardBottom - handGap, innerHeight - 12 - dock.height)
        : Math.min(innerHeight * 0.75 - dock.height / 2, innerHeight - 12 - dock.height);
      // The instrument's box never leaves the screen (Final-20: with the desktop instrument it fills
      // the right half less its air, and centring what is seen could push the box, and the lesson
      // glass that shares its column, 17 px past a 1440 laptop's right edge, under the full-screen key).
      const air = parseFloat(root.style.getPropertyValue('--q-air')) || 24;
      const shiftX = Math.min(wantX - restX, innerWidth - air - (dock.right - sx));
      root.style.setProperty('--side-dock-shift', `${Math.round(shiftX)}px`);
      root.style.setProperty('--side-dock-shift-y', `${Math.round(Math.max(wantTop, 8) - restTop)}px`);
    }
  }
  /**
   * The opponent's seat: a real, invisible anchor at the top-right of the map band (their side of
   * the board on both the portrait and the wide layout). It is measured only from layout — the
   * cached key makes repeated calls from a layout pass free, and no animation frame measures it.
   */
  let oppSeatCache = '';
  function placeOppSeat(): void {
    if (!IS_FUTA04) return;
    const seat = document.getElementById('opp-seat');
    const wrapEl = document.getElementById('board-wrap');
    const game = document.getElementById('game');
    if (!seat || !wrapEl || !game) return;
    const wrap = wrapEl.getBoundingClientRect();
    if (wrap.width < 80 || wrap.height < 80) return;
    const card = document.querySelector<HTMLElement>('#deck .pile-card')?.getBoundingClientRect();
    const cw = card && card.width > 0 ? card.width : 44;
    const ch = card && card.height > 0 ? card.height : Math.round(cw * 1.42);
    const side = document.documentElement.dataset.layout === 'side';
    // Clear of the header, the map's right edge and (on a wide screen) the cockpit beside it.
    const left = Math.max(wrap.left + 4, wrap.right - cw - (side ? 18 : 10));
    const top = Math.max(wrap.top + 6, wrap.top + (side ? 18 : 8));
    const g = game.getBoundingClientRect();
    const key = `${g.left},${g.top},${left.toFixed(1)},${top.toFixed(1)},${cw.toFixed(1)},${ch.toFixed(1)}`;
    if (key === oppSeatCache) return;
    oppSeatCache = key;
    Object.assign(seat.style, {
      left: `${(left - g.left).toFixed(1)}px`,
      top: `${(top - g.top).toFixed(1)}px`,
      width: `${cw}px`,
      height: `${ch}px`,
    });
  }
  /** The seat, if it has a settled rect. A page that has not laid out yet gets one more try. */
  function oppSeat(): HTMLElement | null {
    const seat = document.getElementById('opp-seat');
    if (!seat) return null;
    if (seat.getBoundingClientRect().width > 1) return seat;
    placeOppSeat();
    return seat.getBoundingClientRect().width > 1 ? seat : null;
  }
  /** Sets the layout's sizes as CSS variables; only when the viewport (or board size) changes. */
  function applyLayout() {
    if (layoutHeld()) return;
    const { w, h } = readAppViewport();
    if (document.documentElement.classList.contains('home-screen-app'))
      setStyle(document.documentElement,'--futasaku-app-height',`${h}px`);
    const radius = app.session?.state.config.boardRadius ?? 3;
    // the Lab (test copy): a board of any shape fits by the box around its tiles
    const shapeCfg = app.session?.state.config;
    setBoardShape(shapeCfg?.board ? { cells: shapeCfg.board.cells, rot: (o) => homeRotation(o, shapeCfg, HUMAN) } : null);
    // the test copy's thumb layout (phones in portrait, the setting on): sized for the game's hand
    const thumbSide = FEATURES.phoneLayout && app.thumbMod ? app.thumbMod.side(w, h) : null;
    const maxHand = (shapeCfg?.handSize ?? 7) + 1;
    const key = `${w}x${h}r${radius}d${window.devicePixelRatio || 1}b${shapeCfg?.board ? shapeCfg.board.cells.length + shapeCfg.board.homes.join() : ''}t${thumbSide ?? ''}${thumbSide ? `${maxHand}o${app.thumbOverlap}` : ''}`;
    // phones: the board sits just above the dock (board.setup resets this, so set it every time);
    // the thumb layout puts it at the bottom of its zone (at most 24pt above the cards).
    // Tutorial keeps mid alignment so glass↔map and map↔hand gaps stay equal.
    const tutorialOnEarly = document.documentElement.classList.contains('futa04-tutorial');
    const par = FEATURES.phoneLayout && app.thumbMod?.side(w, h) && !tutorialOnEarly ? 'xMidYMax meet' : 'xMidYMid meet';
    if (board.svg.getAttribute('preserveAspectRatio') !== par) board.svg.setAttribute('preserveAspectRatio', par);
    if (key === app.layoutKey) return;
    app.layoutKey = key;
    const l = thumbSide ? computeLayout({ w, h, ...safeArea() }, radius, maxHand, thumbSide, app.thumbOverlap) : computeLayout({ w, h, ...safeArea() }, radius);
    if (branding) Object.assign(l, branding.polishLayout(l, { w, h, ...safeArea() }, radius));
    const thumbWas = app.thumbLayout;
    app.thumbLayout = l.thumb ?? null;
    // The cockpit's side on every screen (phone, sideways, desktop): player/thumb.ts cockpit().
    document.documentElement.dataset.cockpit = app.thumbMod?.cockpit() ?? 'left';
    if (app.thumbLayout) {
      document.documentElement.dataset.thumb = app.thumbLayout.side;
      const r = document.documentElement.style;
      const t = app.thumbLayout;
      for (const [name, b] of [['deck', t.deck], ['discard', t.discard], ['moves', t.moves], ['undo', t.undo], ['sort', t.sort], ['tips', t.tips]] as const) {
        r.setProperty(`--t-${name}-x`, `${b.x.toFixed(1)}px`);
        r.setProperty(`--t-${name}-y`, `${b.y.toFixed(1)}px`);
        r.setProperty(`--t-${name}-w`, `${b.w.toFixed(1)}px`);
        r.setProperty(`--t-${name}-h`, `${b.h.toFixed(1)}px`);
      }
      r.setProperty('--t-pile-w', `${t.pileCard.w}px`);
      r.setProperty('--t-overlap', `${Math.max(0, l.zone.y + l.zone.h - l.dock.y).toFixed(1)}px`);
      r.setProperty('--t-gap', `${Math.max(0, l.zone.y + l.zone.h - (l.board.y + l.board.h)).toFixed(1)}px`);
      r.setProperty('--t-pile-h', `${t.pileCard.h}px`);
      if (app.thumbOverlap > 0) document.documentElement.dataset.fanOver = '1';
      else delete document.documentElement.dataset.fanOver;
    } else {
      delete document.documentElement.dataset.thumb;
      delete document.documentElement.dataset.fanOver;
    }
    if (thumbWas !== app.thumbLayout && app.session) queueMicrotask(() => render());
    // Step 3: the board's orientation (points left-right or up-down), whichever gives bigger
    // tiles; a turn of the board is a full redraw (rendering only: the game state never changes)
    document.documentElement.dataset.orient = l.orient;
    // Positioning pass: the board also turns (steps of 60 degrees) so the homes sit on the centre
    // line, and the tile centres snap to device pixels (every gap the same); display only
    const cfg = app.session?.state.config ?? newGame(1).config;
    const rot = homeRotation(l.orient, cfg, HUMAN);
    const grid = 1 / (l.scale * (window.devicePixelRatio || 1));
    const familyChanged = l.orient !== getOrient();
    if (familyChanged || rot !== getRotation() || Math.abs(grid - getPixelGrid()) > 1e-9) {
      setOrient(l.orient);
      setRotation(rot);
      setPixelGrid(grid);
      if (familyChanged && !IS_FUTA04) photosForOrientation();
      if (app.session) {
        board.setup(app.session.state.config, app.session.state.terrain, theme().style, look(), theme().id);
        app.lastAmbBoard = null;
        app.lastBoard = null;
        app.layoutKey = key;
        render();
      }
    }
    const root = document.documentElement.style;
    const px = (n: number) => `${Math.round(n)}px`;
    root.setProperty('--hud-h', px(FEATURES.slimHeader ? SLIM_HUD : HEIGHTS.hud));
    root.setProperty('--race-h', px(FEATURES.slimHeader ? 0 : HEIGHTS.race));
    root.setProperty('--dock-h', px(l.dock.h));
    // THE BOARD'S VERTICAL PLACE ON A PHONE (owner, 2026-11-15: "the board on mobile still sits too
    // high - has to be the same as current .com build"). The camera frames the map in `--cam-under`
    // less than the wrap's height, and it READS that number with parseFloat — so it must be a
    // resolved px value, never a calc().
    //
    // WHAT THE NUMBER IS: the dock height of the cockpit the LIVE build (f4ba65f5) lays out at this
    // viewport (`LIVE_CARD_CEILING`, logic/layout.ts) — i.e. the cockpit the board's place was
    // measured against. It is therefore independent of today's cards: a bigger hand grows the dock
    // downwards over the map's window (the dock's empty band above its control row) instead of
    // lifting the board. It also includes the safe-area insets, because the reference cockpit is
    // built from the same viewport — that is what the 2026-11-14 build got wrong: it took the
    // reserve from the dock's SPARE AIR, and a notched iPhone's insets take the spare away, so the
    // whole (taller) dock was reserved and the board sat 15 px high on a 390x844 iPhone. A headless
    // browser reports no insets and so measured 0.0 px, which is why that fix looked right.
    //
    // The AMOUNT is published on the root as `--dock-under`; the wrap's own rule decides whether the
    // map runs under the dock at all (`--cam-under: var(--dock-under, …)` in player/player-css.ts).
    // It must not be written on the wrap directly: an inline value beats every stylesheet rule,
    // including the tutorial's `--cam-under: 0px`, and the tutorial has no dock to run under — it
    // paints the map in the band between the glass and the cockpit (glass-surface.ts). Writing it
    // inline there reserved ~283px of a 383px box, so the camera shrank the tutorial map to a
    // quarter of its size and pinned it to the top (the 0.86 release gate caught it:
    // web/e2e/futa04-tutorial-lock.ts). One rule now owns both the negative margin and the reserve,
    // so a layout that cancels the overlap (the tutorial) gets a zero reserve by construction.
    if (app.thumbLayout && thumbSide) {
      const view = { w, h, ...safeArea() };
      const liveCockpit = computeLayout(view, radius, maxHand, thumbSide, app.thumbOverlap, LIVE_CARD_CEILING);
      if (branding) Object.assign(liveCockpit, branding.polishLayout(liveCockpit, view, radius));
      root.setProperty('--dock-under', px(Math.max(0, liveCockpit.dock.h)));
    } else root.removeProperty('--dock-under');
    root.setProperty('--dock-w', px(l.dock.w));
    root.setProperty('--board-margin', `${BOARD_MARGIN}px`);
    for (const [k, v] of Object.entries(l.rows)) root.setProperty(`--row-${k}`, px(v));
    root.setProperty('--pile-card-h', `${l.parts.pileCard.h.toFixed(1)}px`);
    root.setProperty('--centre-w', `${l.parts.hint.w.toFixed(1)}px`);
    root.setProperty('--pile-col', `${l.parts.deck.w.toFixed(1)}px`);
    root.setProperty('--cw', px(l.card.w));
    root.setProperty('--slice', px(l.card.slice));
    document.documentElement.dataset.layout = l.mode;
    // desktop quarters (owner, 2026-11-08): board in the left half, cockpit + hand on the bottom-right quarter
    if (l.quad) document.documentElement.dataset.quad = '1';
    else delete document.documentElement.dataset.quad;
    // THE DESKTOP INSTRUMENT (2026-12-16): the board's air and the cockpit's sizes, one scale with the
    // screen (logic/layout.ts desktopInstrument). Only the quarters read them; elsewhere they are gone.
    const instrument = l.quad ? desktopInstrument({ w, h, ...safeArea() }) : null;
    for (const [name, value] of [
      ['--q-air', instrument && px(instrument.air)],
      ['--q-control', instrument && px(instrument.control)],
      ['--q-pile', instrument && px(instrument.pile)],
      ['--q-piles-draw', instrument && px(instrument.pilesDraw)],
      ['--q-led-scale', instrument && instrument.ledScale.toFixed(3)],
    ] as const) {
      if (value) root.setProperty(name, value);
      else root.removeProperty(name);
    }
    board.svg.setAttribute('preserveAspectRatio', (l.thumb && !tutorialOnEarly) ? 'xMidYMax meet' : 'xMidYMid meet');
    fitHudNames();
    if (IS_FUTA04) requestAnimationFrame(alignDrawPiles);
    if (IS_FUTA04) requestAnimationFrame(placeOppSeat);
    if (IS_FUTA04) app.sideDockStale = true;

  }
  /**
   * iPhone Safari fires resize before it reports the new size when the phone turns (and often no
   * second event once the size settles), so a layout taken on the event alone could keep the other
   * orientation's numbers: back in portrait the board stayed squeezed at the bottom (owner report,
   * 2026-10-24). After any resize the real size is read again a few times while it settles, and
   * the layout follows whenever it moved. applyLayout is cheap when nothing changed (its key).
   */
  let settleTimers: number[] = [];
  /** The new shape is simply there: what slides between two game steps (the piles' column, 240 ms) must not
   *  slide because the phone was turned. Held for the frames the new layout is first drawn in. */
  let turnedShape = '', turnRest = 0;
  function holdStill(): void {
    const shape = `${innerWidth > innerHeight}`;
    if (shape === turnedShape) return;
    const first = !turnedShape;
    turnedShape = shape;
    if (first) return;
    document.documentElement.dataset.turning = '1';
    clearTimeout(turnRest);
    turnRest = window.setTimeout(() => { delete document.documentElement.dataset.turning; }, TURN_STILL_MS);
  }
  holdStill();
  function layoutSoon() {
    holdStill();
    // The size is remembered between redraws (ui/app-viewport.ts): each step here measures afresh.
    forgetAppViewport();
    applyLayout();
    // The board and the cockpit beside it are in place in the very first frame of the new shape.
    if (IS_FUTA04 && app.session && !$('game').hidden) { app.fitBoard(); centreSideDock(); }
    for (const t of settleTimers) clearTimeout(t);
    settleTimers = [80, 250, 600, 1200].map((ms) => window.setTimeout(() => {
      const before = app.layoutKey;
      holdStill();
      forgetAppViewport();
      applyLayout();
      if (app.layoutKey !== before && app.session) render();
      // THE DESKTOP QUARTERS ARE PLACED AGAIN ONCE THE SIZE HAS SETTLED (owner, 2026-11-17: "on desktop if
      // you minimise the window and then open in full again - the whole layout breaks"). They are relative
      // nudges measured from where the board and cockpit sit; a measurement taken while the board was still
      // fitted to the passing size (a minimised window, a fullscreen change) was never corrected, leaving
      // the board up to 215 px right and the cockpit 240 px high. Measured once per settle step, only
      // after a resize.
      if (IS_FUTA04 && app.session && !$('game').hidden) { app.fitBoard(); requestAnimationFrame(() => centreSideDock()); }
    }, ms));
  }
  window.addEventListener('resize', layoutSoon);
  window.addEventListener('orientationchange', layoutSoon);
  window.visualViewport?.addEventListener('resize', layoutSoon);
  screen.orientation?.addEventListener?.('change', layoutSoon);

  /**
   * Positioning pass: the score bar keeps "You" and "Opponent" only while both fit their (equal)
   * columns; otherwise both words go together (the marks, colours, aria-labels and the tooltip
   * still say whose score it is). Never a cut-off word.
   */
  function fitHudNames() {
    const hud = document.querySelector<HTMLElement>('.hud');
    if (!hud) return;
    hud.classList.remove('names-off', 'tight');
    const over = () => [...hud.querySelectorAll<HTMLElement>('.score')].some((e) => e.scrollWidth > e.clientWidth + 1); // 1px: rounding of a fractional column
    if (!over()) return;
    hud.classList.add('names-off');
    // still too wide (Large text, three-digit scores on a 360px phone): smaller numbers and a
    // narrower pill, both sides alike
    if (over()) hud.classList.add('tight');
  }
  return { placeOppSeat, applyLayout, safeArea, oppSeat, centreSideDock, alignDrawPiles, fitHudNames };
}
