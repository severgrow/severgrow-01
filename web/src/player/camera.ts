// The test copy's smart camera: which part of the map the board shows. It only moves the board's
// SVG viewBox (the view, in board units), so everything that finds hexes through the board's
// screen matrix (taps, painting a Bloom, highlights, ghosts, tile cards, the idle tip, badges)
// follows it by itself. Landmarks and text stay upright: they are drawn in board units already.
//
// Tiles are never smaller than MIN_TILE (the classic board's tile on this screen, times a
// factor) unless "Whole map" is on, never bigger than MAX_TILE. The camera frames where the game
// is: all tiles of both players plus two hexes around them; when that can't fit at MIN_TILE, my
// tiles first, then the opponent's nearest and the last move. Off-screen tiles get edge arrows.

/** Camera settings: the smallest tile (x DEFAULT_TILE), the largest, the margin (hexes) round
 *  the tiles, the move's length (ms), how long a peek through an edge arrow lasts, and for how long
 *  after the screen changed shape the board is put in place instead of moved there. */
import { measureAtRest } from '../ui/at-rest.js';
import { boardAtRest } from '../ui/board-step.js';

export const CAMERA = { minFactor: 1.0, maxFactor: 1.4, margin: 2, ms: 300, peekMs: 2500, restLift: 16, restDrop: 12, turnMs: 1500 } as const;

const S = 30;
const HEXW = Math.sqrt(3) * S; // centre to centre, board units

/**
 * Does the whole map stay on screen? Yes when its tiles are at least the size a tile must be, and also when they miss it by a
 * hair: a phone on its side (844 x 390) used to zoom in by 0.7% and then offer a "Whole map" key for the sliver it had cut.
 */
export const showsWhole = (fitTile: number, minTile: number): boolean => fitTile >= minTile * 0.96;

type Rect = { x: number; y: number; w: number; h: number };
export type CamTile = { key: string; x: number; y: number; owner: 0 | 1 };
export type CamInput = {
  /** every tile on the board (homes included), centres in board units */
  tiles: CamTile[];
  me: 0 | 1;
  /** the last move's hexes (board units) */
  recent: { x: number; y: number }[];
  /** changes when the turn passes (auto-framing resumes, a zoom-out snaps back) */
  turnKey: string;
  /** the classic board's tile on this screen (CSS px): MIN_TILE = this x CAMERA.minFactor */
  defaultTile: number;
  /** false while a Bloom is painted, an animation plays (cut, Fruit) or a finger is down */
  canMove: boolean;
};

/**
 * Which fingers are down on the map. A lift can be LOST: the iPhone keeps a touch on the node it
 * started on, and when the board redraws that node away mid-touch (it does on most changes, opening
 * the pause menu included) the lift goes to a detached element and never reaches the map. A lost
 * lift used to leave a ghost finger behind: the camera froze ("a finger is down"), and the next
 * ordinary one-finger drag became a pinch against the ghost, zooming and pushing the map away
 * (owner report, 2026-10-23: "it breaks after closing menu sometimes"). So the book heals itself:
 * a PRIMARY pointer starts a new touch sequence, which proves every earlier finger has lifted, and
 * `release()` clears everything when a sheet covers the map or the page loses focus.
 */
export const pointerBook = () => {
  const down = new Set<number>();
  return {
    /** A pointer went down on the map. Returns true when it cleared ghosts from a lost lift. */
    down(id: number, primary: boolean): boolean {
      const healed = primary && down.size > 0;
      if (primary) down.clear();
      down.add(id);
      return healed;
    },
    /** A pointer lifted (anywhere). Returns true when it was one of ours. */
    up(id: number): boolean {
      return down.delete(id);
    },
    release() {
      down.clear();
    },
    get count() {
      return down.size;
    },
  };
};

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export const installCamera = (svg: SVGSVGElement, wrap: HTMLElement, hooks: { reduceMotion: () => boolean; changed: () => void; /** A glide has come to rest: what was waiting to measure the board may. */ landed?: () => void }) => {
  let base: Rect | null = null; // the whole map (what the board itself sets)
  let view: Rect | null = null; // what is shown
  let mine = '';
  let auto = true;
  let wholeOn = false;
  let lastKey = '';
  let lastTurn = '';
  /** The screen's size at the last frame, and when it last changed (the phone was turned, a window resized). */
  let screenWas = '';
  let turnedAt = -Infinity;
  let pending = false;
  let input: CamInput | null = null;
  let anim = 0;
  /** The view is on its way: whoever measures the board now reads a place it is only passing through. */
  let gliding = false;
  let peekTimer = 0;
  const book = pointerBook();
  let culled = false;

  // ---------- the UI: edge arrows and the "Whole map" pill ----------
  const arrows = document.createElement('div');
  arrows.className = 'cam-arrows';
  wrap.appendChild(arrows);
  // the map behind the cards fades out (more while I choose a card, less while I work on the map)
  const fade = document.createElement('div');
  fade.className = 'cam-fade';
  fade.setAttribute('aria-hidden', 'true');
  wrap.appendChild(fade);
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'cam-whole';
  pill.hidden = true;
  wrap.appendChild(pill);
  pill.addEventListener('click', () => {
    wholeOn = !wholeOn;
    auto = true;
    frame(true);
  });

  const read = (): Rect | null => {
    const v = svg.getAttribute('viewBox')?.split(/\s+/).map(Number);
    return v && v.length === 4 && v.every(Number.isFinite) ? { x: v[0]!, y: v[1]!, w: v[2]!, h: v[3]! } : null;
  };
  const write = (r: Rect) => {
    mine = `${r.x.toFixed(2)} ${r.y.toFixed(2)} ${r.w.toFixed(2)} ${r.h.toFixed(2)}`;
    svg.setAttribute('viewBox', mine);
    view = r;
  };
  /**
   * The board's own CSS box. `.board` is width/height:100% of `.board-wrap`, so writing the
   * `viewBox` (all this file does) cannot change it: inside one task the value is a constant.
   * Reading it forces a layout, and a single camera decision reads it six to eight times (target ->
   * viewAt -> winPx -> fitTile...). With a board on screen that was 284 of the 658 forced layout
   * reads in a 12 s game, all of them the same number. One read per task now; the cache is dropped
   * on the next task, so a resize or an orientation change is always picked up.
   */
  let boxRect: DOMRect | null = null;
  const box = (): DOMRect => {
    if (boxRect) return boxRect;
    // At REST: the board's entrance (v075-board-rise) scales the wrap while it lands, and a frame
    // decided on that smaller box was the one the map kept through the start ritual, then glided
    // away from (owner, 2026-11-11: the board "sits higher during the ritual and then drops").
    boxRect = boardAtRest() ?? measureAtRest(wrap, () => svg.getBoundingClientRect());
    queueMicrotask(() => { boxRect = null; });
    return boxRect;
  };
  /**
   * The map as DRAWN: the live game bends its board like a small planet (geom.ts setBoardBulge), so
   * the edge tiles sit inside the flat outline the board's viewBox is cut to. Framing that flat
   * outline left an empty strip down each side; framing the drawn rim (plus its 1px light) lets the
   * board fill the width (owner, 2026-11-11: "make the margins on sides of the map even smaller").
   * Boards without the rim (the 0.4 line) keep their own box.
   */
  let drawnFor = '';
  let drawnRect: Rect | null = null;
  const fr = (): Rect | null => {
    if (!base) return null;
    const key = `${base.x},${base.y},${base.w},${base.h}`;
    if (drawnFor === key && drawnRect) return drawnRect;
    // The outline itself, not the turn light: with depth that light lies on the slab's near side only.
    const rim = svg.querySelector<SVGGraphicsElement>('.planet-outline');
    let r: Rect = base;
    try {
      const bb = rim?.getBBox();
      if (bb && bb.width > 1 && bb.height > 1) {
        // 3 units at the sides (the rim's light); 8 above and below so a tall map never meets the header.
        const padX = 3, padY = 8;
        r = { x: bb.x - padX, y: bb.y - padY, w: bb.width + 2 * padX, h: bb.height + 2 * padY };
      }
    } catch { /* not rendered yet: the flat outline */ }
    // Cached only once the rim exists; until then the flat outline stands in.
    if (r !== base) { drawnFor = key; drawnRect = r; }
    return r;
  };
  /** The map runs on under the cards (phones): the part of the board's box behind the dock (px). */
  const under = () => parseFloat(getComputedStyle(wrap).getPropertyValue('--cam-under')) || 0;
  /** The window the camera frames in: the board's box above the cards (px). */
  const winPx = () => Math.max(1, box().height - under());
  /** The view's part that is in the window (board units). */
  const winOf = (r: Rect): Rect => ({ ...r, h: (r.h * winPx()) / Math.max(1, box().height) });
  /** The view for a centre and a tile size (CSS px), with the svg box's own shape. */
  const viewAt = (cx: number, cy: number, tile: number): Rect => {
    const b = box();
    const s = tile / HEXW; // px per unit
    const w = b.width / s;
    const h = b.height / s;
    const wh = winPx() / s; // the window above the cards: the framing happens there
    let x = cx - w / 2;
    let y = cy - wh / 2;
    const m = fr();
    if (m) {
      // never show past the map's edges when it is bigger than the window; centre it when smaller
      x = w >= m.w ? m.x + (m.w - w) / 2 : Math.min(m.x + m.w - w, Math.max(m.x, x));
      // Normal play: a short map rests just above the cards (CAMERA.restLift px of air), and the
      // owner moved the whole board lower (2026-11-12: "on mobile the board can go a bit lower").
      // The start ritual and the first frame use this same rest, so the board loads where it plays.
      // Tutorial: centre it so glass→board and board→hand gaps stay equal.
      if (wh >= m.h) {
        const tutorial = document.documentElement.classList.contains('futa04-tutorial');
        // Then the whole board sits CAMERA.restDrop px lower still: only the bottom tip of the hex
        // reaches the dock, into the empty middle between the display keys and the piles.
        // Phones only (the map runs on under the dock there); a desktop board keeps its whole frame.
        const drop = under() > 0 ? CAMERA.restDrop / s : 0;
        y = tutorial ? m.y + (m.h - wh) / 2 : Math.min(m.y, m.y + m.h - wh + CAMERA.restLift / s) - drop;
      } else {
        y = Math.min(m.y + m.h - wh, Math.max(m.y, y));
      }
    }
    return { x, y, w, h };
  };
  const fitTile = (r: Rect) => {
    const b = box();
    return HEXW * Math.min(b.width / r.w, winPx() / r.h);
  };
  const tileOf = (r: Rect) => HEXW * (box().width / r.w);

  /** Where the camera should be now. */
  const target = (): { rect: Rect; tile: number; whole: boolean } | null => {
    const map = fr();
    if (!base || !map || !input || box().width === 0) return null;
    const minT = input.defaultTile * CAMERA.minFactor;
    const maxT = input.defaultTile * CAMERA.maxFactor;
    const tW = fitTile(map);
    const cx = map.x + map.w / 2;
    const cy = map.y + map.h / 2;
    // The desktop tutorial must show both homes and their focus halos at once.
    // Ordinary matches keep the normal network-following camera.
    if (document.documentElement.classList.contains('futa04-tutorial') &&
      document.documentElement.dataset.layout === 'side') {
      const tile = Math.min(tW * 0.96, maxT);
      return { rect: viewAt(cx, cy, tile), tile, whole: true };
    }
    if (wholeOn) return { rect: viewAt(cx, cy, Math.min(tW, maxT)), tile: Math.min(tW, maxT), whole: true };
    if (showsWhole(tW, minT)) return { rect: viewAt(cx, cy, Math.min(tW, maxT)), tile: Math.min(tW, maxT), whole: true };
    const pts = input.tiles;
    if (!pts.length) return { rect: viewAt(cx, cy, minT), tile: minT, whole: false };
    const m = CAMERA.margin * HEXW + S;
    const bbox = (ps: { x: number; y: number }[], pad: number): Rect => {
      const xs = ps.map((p) => p.x);
      const ys = ps.map((p) => p.y);
      const x0 = Math.min(...xs) - pad;
      const y0 = Math.min(...ys) - pad;
      return { x: x0, y: y0, w: Math.max(...xs) + pad - x0, h: Math.max(...ys) + pad - y0 };
    };
    const area = bbox(pts, m);
    const tA = fitTile(area);
    if (tA >= minT) {
      const t = Math.min(tA, maxT);
      return { rect: viewAt(area.x + area.w / 2, area.y + area.h / 2, t), tile: t, whole: false };
    }
    // MIN_TILE wins: my tiles first, then the last move and the opponent's tiles nearest to mine
    const mineT = pts.filter((p) => p.owner === input!.me);
    const theirs = pts.filter((p) => p.owner !== input!.me);
    const near = (p: { x: number; y: number }) => Math.min(...mineT.map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
    const b = box();
    const fits = (r: Rect) => (r.w * minT) / HEXW <= b.width && (r.h * minT) / HEXW <= winPx();
    let set: { x: number; y: number }[] = [...mineT];
    const pad = S + 6;
    if (!fits(bbox(set, pad))) {
      // not even all of mine: centre on them anyway (arrows show the rest)
      const r = bbox(set, pad);
      return { rect: viewAt(r.x + r.w / 2, r.y + r.h / 2, minT), tile: minT, whole: false };
    }
    for (const p of [...input.recent, ...theirs.sort((a, c) => near(a) - near(c))]) {
      const next = [...set, p];
      if (fits(bbox(next, pad))) set = next;
    }
    // then two hexes of room, if they still fit
    const roomy = bbox(set, m);
    const r = fits(roomy) ? roomy : bbox(set, pad);
    return { rect: viewAt(r.x + r.w / 2, r.y + r.h / 2, minT), tile: minT, whole: false };
  };

  const show = (r: Rect, instant = false) => {
    cancelAnimationFrame(anim);
    const passing = gliding;
    gliding = false;
    uncull();
    const from = view ?? r;
    if (instant || hooks.reduceMotion() || !view) {
      write(r);
      settle();
      if (passing) hooks.landed?.();
      return;
    }
    wrap.classList.add('cam-zoomed');
    gliding = true;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / CAMERA.ms);
      const e = ease(k);
      write({ x: from.x + (r.x - from.x) * e, y: from.y + (r.y - from.y) * e, w: from.w + (r.w - from.w) * e, h: from.h + (r.h - from.h) * e });
      if (k < 1) anim = requestAnimationFrame(step);
      else { settle(); hooks.landed?.(); }
    };
    anim = requestAnimationFrame(step);
  };

  /** After a move: draw only the hexes in view (huge maps stay fast), then the arrows. */
  const settle = () => {
    gliding = false;
    clip();
    cull();
    drawArrows();
    hooks.changed();
  };
  /** The whole map is in the window. */
  const whole = () => { const m = fr(); return !!view && !!m && view.w >= m.w - 0.5 && winOf(view).h >= m.h - 0.5; };
  const syncWholeAction = (available: boolean) => {
    const hidden = !available;
    const label = wholeOn ? 'Back to play' : 'Whole map';
    const changed = pill.hidden !== hidden || pill.textContent !== label;
    pill.hidden = hidden;
    pill.textContent = label;
    if (changed) hooks.changed();
  };
  /** Zoomed in: the map is clipped to its own area (never over the header); on phones it runs on
   *  under the cards, faded (cam-under: some of the map is behind the cards now). */
  const clip = () => {
    wrap.classList.toggle('cam-zoomed', !whole());
    const w = view ? winOf(view) : null;
    const behind = !!w && !!base && under() > 0 && base.y + base.h > w.y + w.h + S * 0.5;
    document.documentElement.classList.toggle('cam-under', behind);
  };
  const cull = () => {
    if (!view || !base) return;
    if (whole()) return uncull();
    const m = HEXW;
    for (const g of svg.querySelectorAll<SVGGElement>('g.hex-cell, g.tile')) {
      const k = g.dataset.key ?? g.getAttribute('data-key');
      const c = k ? centres.get(k) : undefined;
      if (!c) continue;
      const out = c.x < view.x - m || c.x > view.x + view.w + m || c.y < view.y - m || c.y > view.y + view.h + m;
      g.style.display = out ? 'none' : '';
    }
    culled = true;
  };
  const uncull = () => {
    if (!culled) return;
    for (const g of svg.querySelectorAll<SVGGElement>('g.hex-cell, g.tile')) g.style.display = '';
    culled = false;
  };
  let centres = new Map<string, { x: number; y: number }>();

  /** Off-screen tiles: one soft chevron per side and owner, with a count, at the edge. */
  const drawArrows = () => {
    arrows.replaceChildren();
    if (!view || !input || wholeOn) return;
    // a tile counts as off screen when its centre is outside the window (behind the cards counts)
    const wv = winOf(view);
    const off = input.tiles.filter((p) => p.x < wv.x || p.x > wv.x + wv.w || p.y < wv.y || p.y > wv.y + wv.h);
    if (!off.length) return;
    const ctm = svg.getScreenCTM();
    const wr = wrap.getBoundingClientRect();
    if (!ctm) return;
    const cx = wv.x + wv.w / 2;
    const cy = wv.y + wv.h / 2;
    const groups = new Map<string, CamTile[]>();
    for (const p of off) {
      const a = Math.atan2(p.y - cy, p.x - cx);
      const sector = Math.round(a / (Math.PI / 4)); // 8 directions
      const k = `${sector}:${p.owner}`;
      groups.set(k, [...(groups.get(k) ?? []), p]);
    }
    for (const [k, g] of groups) {
      const owner = Number(k.split(':')[1]);
      const gx = g.reduce((s, p) => s + p.x, 0) / g.length;
      const gy = g.reduce((s, p) => s + p.y, 0) / g.length;
      const a = Math.atan2(gy - cy, gx - cx);
      // where the ray from the view's centre leaves the view (a little inside the edge)
      const hw = wv.w / 2 - S * 0.7;
      const hh = wv.h / 2 - S * 0.7;
      const tt = Math.min(Math.abs(hw / (Math.cos(a) || 1e-9)), Math.abs(hh / (Math.sin(a) || 1e-9)));
      const ex = cx + Math.cos(a) * tt;
      const ey = cy + Math.sin(a) * tt;
      const pt = new DOMPoint(ex, ey).matrixTransform(ctm);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `cam-arrow ${owner === input.me ? 'you' : 'bot'}`;
      b.style.left = `${(pt.x - wr.left).toFixed(1)}px`;
      b.style.top = `${(pt.y - wr.top).toFixed(1)}px`;
      b.style.setProperty('--a', `${((a * 180) / Math.PI).toFixed(1)}deg`);
      b.setAttribute('aria-label', `${g.length} ${owner === input.me ? 'of your' : "of the opponent's"} tiles this way`);
      b.innerHTML = `<i aria-hidden="true"></i><span>${g.length}</span>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        peek(gx, gy);
      });
      arrows.appendChild(b);
    }
  };

  /** An edge arrow: look over there for a moment, then come back. */
  const peek = (x: number, y: number) => {
    if (!view) return;
    clearTimeout(peekTimer);
    show(viewAt(x, y, tileOf(view)));
    peekTimer = window.setTimeout(() => {
      if (!book.count && auto) frame(true);
    }, CAMERA.peekMs);
  };

  const frame = (force = false, instant = false) => {
    const t = target();
    if (!t) return;
    syncWholeAction(wholeOn || !t.whole);
    if (!force && view && Math.abs(view.x - t.rect.x) + Math.abs(view.y - t.rect.y) + Math.abs(view.w - t.rect.w) + Math.abs(view.h - t.rect.h) < 0.5) return settle();
    show(t.rect, instant);
  };

  // the board sets its own viewBox (a new game, a new layout): that is the whole map
  const adopt = (): boolean => {
    if (svg.getAttribute('viewBox') === mine) return false;
    base = read();
    drawnFor = '';
    view = null;
    culled = false;
    return true;
  };
  new MutationObserver(() => { if (adopt() && input) frame(true); }).observe(svg, { attributes: true, attributeFilter: ['viewBox'] });
  base = read();

  // ---------- manual pan and pinch-zoom (auto-framing pauses until the next turn) ----------
  const pts = new Map<number, { x: number; y: number }>();
  let gesture = false;
  let last: { cx: number; cy: number; d: number } | null = null;
  const toUnits = (x: number, y: number) => {
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(x, y).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const manual = (r: Rect) => {
    gliding = false;
    cancelAnimationFrame(anim);
    clearTimeout(peekTimer);
    uncull();
    if (!base || !input) return write(r);
    // never deeper than 3x MAX_TILE; never further out than the whole map
    const maxT = input.defaultTile * CAMERA.maxFactor * 2;
    const tW = fitTile(fr() ?? base);
    let t = HEXW * (box().width / r.w);
    t = Math.min(maxT, Math.max(Math.min(tW, input.defaultTile), t));
    const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    write(viewAt(c.x, c.y, t));
    clip();
    arrows.replaceChildren();
    auto = false;
    syncWholeAction(!whole());
  };
  const centre = () => {
    const a = [...pts.values()];
    const cx = a.reduce((s, p) => s + p.x, 0) / a.length;
    const cy = a.reduce((s, p) => s + p.y, 0) / a.length;
    const d = a.length > 1 ? Math.hypot(a[0]!.x - a[1]!.x, a[0]!.y - a[1]!.y) : 0;
    return { cx, cy, d };
  };
  const zoomed = () => !whole();
  const onEmpty = (e: PointerEvent) => !(e.target as Element | null)?.closest?.('[data-key], button');
  wrap.addEventListener(
    'pointerdown',
    (e) => {
      if (book.down(e.pointerId, e.isPrimary)) {
        // a lost lift left ghosts behind: forget them, and any pinch they were part of
        pts.clear();
        gesture = false;
        last = null;
      }
      document.documentElement.classList.add('cam-touch');
      if (e.pointerType === 'mouse') return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 || (pts.size === 1 && onEmpty(e) && zoomed())) {
        if (pts.size === 2 && !gesture) for (const id of pts.keys()) if (id !== e.pointerId) svg.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id, bubbles: true }));
        gesture = true;
        last = centre();
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  );
  wrap.addEventListener(
    'pointermove',
    (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!gesture || !last || !view) return;
      const c = centre();
      const a = toUnits(last.cx, last.cy);
      const b = toUnits(c.cx, c.cy);
      let r: Rect = { ...view, x: view.x - (b.x - a.x), y: view.y - (b.y - a.y) };
      if (last.d > 0 && c.d > 0) {
        const f = c.d / last.d;
        const p = toUnits(c.cx, c.cy);
        const w = r.w / f;
        const h = r.h / f;
        r = { x: p.x - ((p.x - r.x) / r.w) * w, y: p.y - ((p.y - r.y) / r.h) * h, w, h };
      }
      manual(r);
      last = c;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
  const end = (e: PointerEvent) => {
    book.up(e.pointerId);
    if (!book.count) document.documentElement.classList.remove('cam-touch');
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (gesture) {
      e.stopPropagation();
      if (pts.size === 0) {
        gesture = false;
        cull();
        drawArrows();
      }
      last = pts.size ? centre() : null;
    }
  };
  wrap.addEventListener('pointerup', end, true);
  wrap.addEventListener('pointercancel', end, true);
  // A finger that lifts off the map (over a sheet, a card, the cockpit) still lifted.
  const endElsewhere = (e: PointerEvent) => {
    if (!wrap.contains(e.target as Node | null)) end(e);
  };
  window.addEventListener('pointerup', endElsewhere, true);
  window.addEventListener('pointercancel', endElsewhere, true);
  /** Forget every finger and any gesture: a sheet now covers the map, or the page lost focus. */
  const release = () => {
    book.release();
    pts.clear();
    gesture = false;
    last = null;
    document.documentElement.classList.remove('cam-touch');
    if (pending && auto && input?.canMove) {
      pending = false;
      frame();
    }
  };
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  });
  wrap.addEventListener(
    'wheel',
    (e) => {
      if (!view) return;
      e.preventDefault();
      const f = Math.exp(-e.deltaY * 0.0015);
      const p = toUnits(e.clientX, e.clientY);
      const w = view.w / f;
      const h = view.h / f;
      manual({ x: p.x - ((p.x - view.x) / view.w) * w, y: p.y - ((p.y - view.y) / view.h) * h, w, h });
    },
    { passive: false },
  );
  wrap.style.touchAction = 'none';

  return {
    /** Called on every render: re-frames when the tiles change (at most once per change). */
    update(i: CamInput, cellCentres: Map<string, { x: number; y: number }>) {
      input = i;
      centres = cellCentres;
      // Drawn afresh in this very task (a turned phone): take the new map now, or the view written below
      // would hide it from the observer and the board would keep the old map's frame, 2% off.
      if (adopt()) pending = true;
      const tut = document.documentElement.classList.contains('futa04-tutorial') ? '1' : '0';
      const key = i.tiles.map((t) => `${t.key}${t.owner}`).sort().join('|') + `@${i.defaultTile.toFixed(1)}:${box().width.toFixed(1)}:${box().height.toFixed(1)}:${under().toFixed(1)}:t${tut}`;
      // The phone was turned: the old view belongs to another shape of screen, so the board is simply
      // there in its new place. Gliding, it grew out of a thumbnail with arrows round it, and the
      // cockpit, placed beside the board, followed it across the screen in steps (2026-12-24).
      const screenNow = `${innerWidth}x${innerHeight}`;
      if (screenNow !== screenWas) {
        if (screenWas) { turnedAt = performance.now(); auto = true; }
        screenWas = screenNow;
      }
      const turned = key !== lastKey && performance.now() - turnedAt < CAMERA.turnMs;
      if (i.turnKey !== lastTurn) {
        lastTurn = i.turnKey;
        auto = true; // a new turn: auto-framing again (and a manual zoom-out snaps back)
        pending = true;
      }
      if (key !== lastKey) {
        lastKey = key;
        pending = true;
      }
      if (!pending || !auto) return;
      if (turned) { pending = false; clearTimeout(peekTimer); frame(true, true); return; }
      if (!i.canMove || book.count > 0) return;
      pending = false;
      frame();
    },
    release,
    /** True when the whole map is in view (the fan's smart overlap needs that). */
    isWhole: () => whole(),
    /** The tile size shown now (CSS px, centre to centre). */
    tile: () => (view ? tileOf(view) : 0),
    gliding: () => gliding,
    offscreen: () => arrows.childElementCount,
  };
};
