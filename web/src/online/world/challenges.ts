// THE CHALLENGE LAYER, a part of THE PLANET's view (web/src/online/world-view.ts): on the map, the
// frontier, the timer rings, the crossed swords, other players' quiet marks and the stakes; the rail
// of challenge chips; and the quiet settle of a finished challenge.
// Moved out of world-view.ts unchanged (2026-12-04); `WorldView` still owns the view's live state and
// lends it to this part through the accessors at the top of the class, so nothing here is a copy.
import type { WorldChallengeWire } from '../../../../server/src/seeds/types.js';
import { worldNeighbours } from '../../../../server/src/world.js';
import { CHALLENGE } from '../challenge-copy.js';
import type { ChallengeMarker } from '../challenge-view.js';
import {
  CHALLENGE_RAIL_MAX,
  SWORDS_HIT_RADIUS,
  disputeMarkersFor,
  isLow,
  remainingLabel,
  ringFraction,
  tileTimeLabel,
  challengeUrgency,
  stakeMarkersFor,
} from '../challenge-view.js';
import { SWORD_PATH } from '../swords-glyph.js';
import type { Takeover } from '../world-growth.js';
import type { WorldLens, WorldView } from '../world-view.js';
import { NS, R, X, coords, hexPath } from './geometry.js';

/**
 * THE OTHER PLAYERS' MARK, drawn smaller (owner, 2026-10-29: "clear distinction between my tiles that
 * are challenged -- and challenges other people have over tiles"). The distinction is SHAPE and
 * weight, never colour alone: my mark is the filled trace at full size with a tap target, theirs is
 * the outline of the same trace at 78%, dimmer, with no target. One constant, so the two weights
 * cannot drift.
 */
const QUIET_SWORDS_SCALE = 0.78;

/** Challenges on the map and in the rail (see the file header). */
export class ChallengeLayer {
  constructor(private readonly view: WorldLens) {}

  // ---- Lent by WorldView, which owns the view's live state: read and written through it at the moment
  // of use, never copied.
  private get client(): WorldView['client'] { return this.view.client; }
  private get active(): WorldView['active'] { return this.view.active; }
  private get identity(): WorldView['identity'] { return this.view.identity; }
  private get world(): WorldView['world'] { return this.view.world; }
  private get selected(): WorldView['selected'] { return this.view.selected; }
  private get svg(): WorldView['svg'] { return this.view.svg; }
  private get ringPaths(): WorldView['ringPaths'] { return this.view.ringPaths; }
  private get ringsGroup(): WorldView['ringsGroup'] { return this.view.ringsGroup; }
  private get markerNodes(): WorldView['markerNodes'] { return this.view.markerNodes; }
  private get quietNodes(): WorldView['quietNodes'] { return this.view.quietNodes; }
  private get disputes(): WorldView['disputes'] { return this.view.disputes; }
  private get disputesGroup(): WorldView['disputesGroup'] { return this.view.disputesGroup; }
  private get swordsGroup(): WorldView['swordsGroup'] { return this.view.swordsGroup; }
  private get marksGroup(): WorldView['marksGroup'] { return this.view.marksGroup; }
  private get stakeNodes(): WorldView['stakeNodes'] { return this.view.stakeNodes; }
  private get allChallenges(): WorldView['allChallenges'] { return this.view.allChallenges; }
  // ---- Steps that belong to WorldView or to another part (WorldView hands each one to its owner).
  private cue(name: string) { return this.view.cue(name); }
  private warpPoint(x: number, y: number): { x: number; y: number } { return this.view.warpPoint(x, y); }
  private warpScale(x: number, y: number): number { return this.view.warpScale(x, y); }
  private drawnHex(q: number, r: number): string { return this.view.drawnHex(q, r); }
  private refresh(force?: boolean, waitForPrivate?: boolean) { return this.view.refresh(force, waitForPrivate); }
  private challengeNow(): number { return this.view.challengeNow(); }
  private select(cellId: string, toggle?: boolean) { return this.view.select(cellId, toggle); }
  private openChallengeSheet(challenge: WorldChallengeWire) { return this.view.openChallengeSheet(challenge); }

  /**
   * The cells `paintFrontier` has marked right now. A drag re-runs that pass every painted frame,
   * and the common case (no frontier) has nothing to show or clear — this set is what proves it.
   */
  private frontierShown = new Set<string>();

  // ---- the challenge layer -------------------------------------------------

  /**
   * THE FRONTIER mark. It appears only when a cell of MINE is selected: each rival tile that shares
   * a hex side with it gets a quietly lifted `--territory` edge and a small notched corner. No other
   * tile changes, so the map stays a map rather than becoming a wall of affordances.
   */
  paintFrontier() {
    const group = this.marksGroup;
    if (!group || !this.world) return;
    const me = this.identity?.playerId ?? null;
    const selected = this.selected;
    const selectedMine = !!me && !!selected &&
      this.world.claims.some((claim) => claim.cellId === selected && claim.ownerId === me);
    const frontier = new Set<string>();
    if (selectedMine && selected) {
      for (const id of worldNeighbours(selected)) {
        const claim = this.world.claims.find((candidate) => candidate.cellId === id);
        if (claim && claim.ownerId !== me) frontier.add(id);
      }
    }
    // NOTHING TO SHOW AND NOTHING TO CLEAR is the common case, and it used to sweep all 279 tiles
    // with a class write each time this ran — which, since a drag re-poses the geometry every
    // painted frame, made an empty frontier cost more than a whole warp. The set below is the only
    // record of what this group has marked, so its emptiness is the honest licence to skip.
    if (!frontier.size && !this.frontierShown.size) return;
    group.replaceChildren();
    for (const path of this.svg?.querySelectorAll('.world-hex') ?? []) {
      path.classList.toggle('frontier', frontier.has(path.getAttribute('data-cell-id') ?? ''));
    }
    for (const id of frontier) {
      const cell = this.world.cells.find((candidate) => candidate.id === id);
      const claim = this.world.claims.find((candidate) => candidate.cellId === id);
      if (!cell || !claim) continue;
      const flat = coords(cell.q, cell.r);
      // The top-right vertex of this tile: a small L inset from it reads as a notched corner.
      const vertex = this.warpPoint(flat.x + (X / 2) * R, flat.y - 0.5 * R);
      const size = this.warpScale(flat.x, flat.y);
      const vx = vertex.x;
      const vy = vertex.y;
      const notch = document.createElementNS(NS, 'path');
      notch.setAttribute('d',
        `M${(vx - 2.6 * size).toFixed(2)},${(vy + 0.15 * size).toFixed(2)} ` +
        `L${(vx + 0.15 * size).toFixed(2)},${(vy + 0.15 * size).toFixed(2)} ` +
        `L${(vx + 0.15 * size).toFixed(2)},${(vy + 2.6 * size).toFixed(2)}`);
      notch.classList.add('world-frontier-mark');
      notch.style.setProperty('--territory', claim.colour);
      group.append(notch);
    }
    this.frontierShown = frontier;
  }

  /** A rival tile that shares a side with any of my cells can be challenged from the map. */
  isFrontier(cellId: string): boolean {
    const me = this.identity?.playerId;
    if (!me || !this.world) return false;
    const claim = this.world.claims.find((candidate) => candidate.cellId === cellId);
    if (!claim || claim.ownerId === me) return false;
    return worldNeighbours(cellId).some((id) =>
      this.world!.claims.some((candidate) => candidate.cellId === id && candidate.ownerId === me));
  }

  /**
   * THE TIMER RING. One `stroke-dashoffset` on the cell's own six-point `hexPath`, `pathLength=1` so
   * no measurement is ever needed. Paths are REUSED between polls, so the CSS transition drains the
   * ring continuously; a ring whose challenge has closed collapses over 400 ms and is removed.
   */
  paintRings() {
    const group = this.ringsGroup;
    if (!group || !this.world) return;
    const now = this.challengeNow();
    const open = this.allChallenges.filter((challenge) => challenge.status === 'pending');
    const byId = new Map(open.map((challenge) => [challenge.id, challenge]));
    for (const [id, entry] of [...this.ringPaths]) {
      if (byId.has(id)) continue;
      this.ringPaths.delete(id);
      entry.path.classList.add('done');
      entry.path.setAttribute('stroke-dashoffset', '1');
      setTimeout(() => entry.path.remove(), 450);
    }
    for (const challenge of open) {
      const cell = this.world.cells.find((candidate) => candidate.id === challenge.cellId);
      const claim = this.world.claims.find((candidate) => candidate.cellId === challenge.cellId);
      if (!cell || !claim) continue;
      let entry = this.ringPaths.get(challenge.id);
      if (!entry) {
        const path = document.createElementNS(NS, 'path');
        path.setAttribute('d', this.drawnHex(cell.q, cell.r));
        path.setAttribute('pathLength', '1');
        path.setAttribute('stroke-dasharray', '1');
        path.setAttribute('fill', 'none');
        path.classList.add('world-ring');
        path.setAttribute('data-challenge-id', challenge.id);
        path.setAttribute('data-cell-id', challenge.cellId);
        path.setAttribute('aria-hidden', 'true');
        group.append(path);
        entry = { path, challenge };
        this.ringPaths.set(challenge.id, entry);
      }
      entry.challenge = challenge;
      entry.path.style.setProperty('--territory', claim.colour);
      entry.path.setAttribute('stroke-dashoffset', String(1 - ringFraction(challenge, now)));
      entry.path.classList.toggle('low', isLow(challenge, now));
      entry.path.setAttribute('data-urgency', challengeUrgency(challenge.expiresAt - now));
      entry.path.setAttribute('data-remaining-ms', String(Math.max(0, challenge.expiresAt - now)));
    }
  }

  /**
   * THE CROSSED SWORDS (owner, 2026-10-24). Two white swords, red-glow, drawn at the centre of the
   * tile a challenge is WAITING on — the defender's tiles and the challenger's alike. The owner's
   * 2026-10-29 report ("I have a duel over a tile ... but theres no swords icon") is why the mark
   * now follows the CHALLENGE, not the timer: `pending` AND `accepted` (a live duel has resolved
   * nothing), and it leaves only when the row CLOSES. No local timer, no guess about acceptance.
   *
   * The same pass draws EVERYBODY'S disputes: `disputeMarkersFor` merges my private rows with the
   * public list on the map, one marker per cell, mine outranking theirs. Other pairs get the quiet
   * hollow mark (see `makeQuietMarker`), which is why there are two groups.
   *
   * Nodes are keyed by `marker.key` and reused, so a marker under the player's keyboard focus is not
   * destroyed by the 12 s poll. MY mark is the tile's own tap: the SVG's nearest-cell resolution turns
   * a tap (or Enter on the marker) into `select()`, and the tile bar's one key opens the existing
   * challenge sheet, which already names the challenger — so there is no second popover to keep in
   * step. The quiet mark is deliberately NOT a tap target: it has nothing of mine to open.
   */
  paintSwords() {
    const group = this.swordsGroup;
    const quietGroup = this.disputesGroup;
    // Both layers are created together in `paint()`; without either there is nothing to draw into.
    if (!group || !quietGroup || !this.world) return;
    const me = this.identity?.playerId ?? null;
    const markers = disputeMarkersFor(this.allChallenges, this.disputes, me);
    // NO MARKERS AND NO NODES LEFT OVER: nothing to place and nothing to remove, so the 279-entry
    // cell map below (rebuilt on every painted frame of a drag) is not worth building.
    if (!markers.length && !this.markerNodes.size && !this.quietNodes.size) return;
    // One Map for the cells instead of a linear search per marker: with many disputes the old
    // `world.cells.find` was markers × cells on every poll.
    const cells = new Map(this.world.cells.map((cell) => [cell.id, cell] as const));
    const mine = new Set<string>();
    const theirs = new Set<string>();
    for (const marker of markers) {
      const cell = cells.get(marker.cellId);
      if (!cell) continue;
      const flat = coords(cell.q, cell.r);
      const at = this.warpPoint(flat.x, flat.y);
      // A mark on a receding tile narrows with it: the globe's local scale at that tile.
      const withTile = this.warpScale(flat.x, flat.y);
      const transform = `translate(${at.x.toFixed(2)} ${at.y.toFixed(2)}) scale(${withTile.toFixed(4)})`;
      if (marker.mine) {
        mine.add(marker.key);
        let node = this.markerNodes.get(marker.key);
        if (!node) {
          node = this.makeMarker(marker);
          group.append(node.group);
          this.markerNodes.set(marker.key, node);
        }
        // The tile never moves in world space, but keeping this write here means a marker made before a
        // world revision still lands on its cell after a re-frame (the SVG paints in world units).
        node.group.setAttribute('transform', transform);
        node.group.setAttribute('data-side', marker.side);
        // THE TIME ON THE TILE (owner, 2026-11-10: "the tile itself must show the remaining time at a
        // glance"): a pending answer window prints its hours (then minutes) under the swords, in the
        // timer's colour step. A running duel has no window, so the swords stand alone.
        const open = this.allChallenges.find((c) => c.id === marker.challengeId);
        const left = open && open.status === 'pending' ? open.expiresAt - this.challengeNow() : null;
        const label = left !== null && left > 0 ? tileTimeLabel(left) : '';
        if (node.time.textContent !== label) node.time.textContent = label;
        node.group.classList.toggle('has-time', label !== '');
        const step = label ? challengeUrgency(left!) : '';
        if ((node.group.getAttribute('data-urgency') ?? '') !== step) {
          if (step) node.group.setAttribute('data-urgency', step); else node.group.removeAttribute('data-urgency');
        }
        node.hit.setAttribute('aria-label', label ? `${marker.label}. ${CHALLENGE.remaining(remainingLabel(left!))}` : marker.label);
        continue;
      }
      theirs.add(marker.key);
      let path = this.quietNodes.get(marker.key);
      if (!path) {
        path = this.makeQuietMarker(marker);
        quietGroup.append(path);
        this.quietNodes.set(marker.key, path);
      }
      path.setAttribute('transform', `${transform} scale(${QUIET_SWORDS_SCALE})`);
      path.setAttribute('aria-label', marker.label);
    }
    // Data-driven removal, before the additions: a challenge that closed this poll takes its swords
    // with it in the same paint.
    for (const [key, node] of [...this.markerNodes]) {
      if (mine.has(key)) continue;
      node.group.remove();
      this.markerNodes.delete(key);
    }
    for (const [key, node] of [...this.quietNodes]) {
      if (theirs.has(key)) continue;
      node.remove();
      this.quietNodes.delete(key);
    }
  }

  /**
   * THE STAKE RING (owner, 2026-10-29: "challenging is like putting your tile at stake"). A quiet
   * dashed outline on the challenger's OWN auto-chosen tile for as long as the challenge is open.
   * It is the same six-point hex as every other outline (never a circle), carries no animation, and
   * leaves in the same frame the data closes the challenge. The tile's own accessible name gains the
   * stake sentence, so a keyboard or screen-reader user is told exactly which tile is at risk.
   */
  paintStakes() {
    const group = this.ringsGroup;
    if (!group || !this.world) return;
    const me = this.identity?.playerId ?? null;
    const wanted = me ? stakeMarkersFor(this.allChallenges, me) : [];
    const byId = new Map(wanted.map((marker) => [marker.challengeId, marker]));
    for (const [id, node] of [...this.stakeNodes]) {
      if (byId.has(id)) continue;
      node.remove();
      this.stakeNodes.delete(id);
    }
    for (const [id, marker] of byId) {
      const cell = this.world.cells.find((candidate) => candidate.id === marker.cellId);
      if (!cell) continue;
      let path = this.stakeNodes.get(id);
      if (!path) {
        path = document.createElementNS(NS, 'path');
        path.setAttribute('pathLength', '1');
        path.setAttribute('fill', 'none');
        path.setAttribute('aria-hidden', 'true');
        path.classList.add('world-stake');
        group.append(path);
        this.stakeNodes.set(id, path);
      }
      path.setAttribute('d', this.drawnHex(cell.q, cell.r));
      path.setAttribute('data-challenge-id', id);
      path.setAttribute('data-cell-id', marker.cellId);
      const claim = this.world.claims.find((candidate) => candidate.cellId === marker.cellId);
      if (claim) path.style.setProperty('--territory', claim.colour);
    }
    // The spoken sentence lives on the tile itself. `ariaBase` keeps the original label so a poll
    // never appends the sentence twice.
    const staked = new Map(wanted.map((marker) => [marker.cellId, marker.label] as const));
    for (const hex of this.svg?.querySelectorAll<SVGPathElement>('.world-hex') ?? []) {
      const cellId = hex.getAttribute('data-cell-id') ?? '';
      if (hex.dataset.ariaBase === undefined) hex.dataset.ariaBase = hex.getAttribute('aria-label') ?? '';
      const base = hex.dataset.ariaBase;
      const label = staked.has(cellId) ? `${base}. ${staked.get(cellId)}` : base;
      if (hex.getAttribute('aria-label') !== label) hex.setAttribute('aria-label', label);
    }
  }

  /**
   * AUTOMATIC SETTLEMENT'S CLIENT HALF. The server settles a finished linked duel on the read that
   * follows (`WorldEconomyService.settleFinished`); this is only the harmless fallback for a client
   * whose read raced it — it posts the same idempotent `confirm` in the background, once per
   * challenge per session, then re-reads. The player never presses a key for this.
   */
  private readonly autoSettleTried = new Set<string>();

  settleAutomatically() {
    const identity = this.identity;
    if (!identity) return;
    for (const challenge of this.allChallenges) {
      if (challenge.status !== 'accepted' || !challenge.matchFinished || challenge.winnerId !== null) continue;
      if (this.autoSettleTried.has(challenge.id)) continue;
      this.autoSettleTried.add(challenge.id);
      void this.settleInBackground(identity.token, challenge.id);
    }
  }

  private async settleInBackground(token: string, challengeId: string): Promise<void> {
    try {
      await this.client.confirmWorldChallenge(token, challengeId, crypto.randomUUID());
    } catch {
      // A failed fallback is not a player-facing error: the sheet keeps its SETTLE NOW key, and the
      // server's own lazy settlement will apply on the next read anyway.
      return;
    }
    if (this.active) void this.refresh(true);
  }

  private makeMarker(marker: ChallengeMarker): { group: SVGGElement; hit: SVGCircleElement; time: SVGTextElement } {
    const group = document.createElementNS(NS, 'g');
    group.classList.add('world-swords');
    group.setAttribute('data-challenge-id', marker.challengeId ?? '');
    group.setAttribute('data-cell-id', marker.cellId);
    // The touch target: an invisible disc inside the hex, 44.6 px at the map's 46 px cell floor
    // (SWORDS_HIT_RADIUS) and larger at every zoom-in. It is a real button to assistive tech.
    const hit = document.createElementNS(NS, 'circle');
    hit.setAttribute('r', SWORDS_HIT_RADIUS.toFixed(2));
    hit.setAttribute('role', 'button');
    hit.setAttribute('tabindex', '0');
    hit.setAttribute('aria-label', marker.label);
    hit.classList.add('world-swords-hit');
    hit.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.select(marker.cellId);
      }
    });
    const glyph = document.createElementNS(NS, 'g');
    glyph.setAttribute('aria-hidden', 'true');
    glyph.classList.add('world-swords-glyph');
    // The trace already contains BOTH swords and the crossing block, so this is ONE filled path,
    // not two rotated copies. A rotation loop here would draw a second X on top of the trace.
    const blade = document.createElementNS(NS, 'path');
    blade.setAttribute('d', SWORD_PATH);
    glyph.append(blade);
    // The time left, printed on the ground under the swords (filled in by `paintSwords`).
    const time = document.createElementNS(NS, 'text');
    time.setAttribute('aria-hidden', 'true');
    time.setAttribute('text-anchor', 'middle');
    time.setAttribute('x', '0');
    time.setAttribute('y', '7.1');
    time.classList.add('world-swords-time');
    group.append(hit, glyph, time);
    return { group, hit, time };
  }

  /**
   * SOMEBODY ELSE'S DISPUTE (owner, 2026-10-29): the same traced glyph, drawn as its OUTLINE, at
   * 78%, with no bloom, no tap target and no key handler. One `<path>` — the whole node — so the
   * layer costs one element per disputed tile however many challenges exist. `role="img"` rather
   * than a button: a screen reader is told the ground is being fought over, a keyboard is not asked
   * to stop on it, and nothing promises an action that does not exist.
   */
  private makeQuietMarker(marker: ChallengeMarker): SVGPathElement {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', SWORD_PATH);
    path.setAttribute('role', 'img');
    path.setAttribute('aria-label', marker.label);
    path.setAttribute('data-side', marker.side);
    path.setAttribute('data-cell-id', marker.cellId);
    path.classList.add('world-swords', 'world-swords-quiet');
    return path;
  }

  /**
   * THE TAKEOVER'S SOUND (owner, 2026-10-29). The ground is the reward, so a gain is heard as well as
   * seen. A loss is left to the list and the sheet: a sad noise at a stranger's good news would be a
   * punishment, not information. The animation itself is drawn by `takeoverNodes()`.
   */
  cueTakeover(moved: readonly Takeover[]) {
    const me = this.identity?.playerId ?? null;
    if (me && moved.some((tile) => tile.toOwnerId === me)) this.cue('chime');
  }

  /**
   * The incoming/outgoing strip. Hidden when there is nothing to answer, so the map keeps its room.
   *
   * The chips are REUSED by challenge id, exactly as the ring paths are. Rebuilding them on every
   * 12 s poll destroyed the node under the player's focus (Tab onto a chip and it vanished under
   * you within 12 s) and made any arrival animation impossible: it would restart on every poll.
   */
  private readonly chipNodes = new Map<string, {
    chip: HTMLButtonElement;
    ring: SVGPathElement;
    head: HTMLElement;
    sub: HTMLElement;
  }>();

  paintChallenges() {
    // TWO SECTIONS of one window (owner, 2026-10-28): what is open now, and what is settled.
    const strip = document.getElementById('online-world-challenges');
    const past = document.getElementById('online-world-history');
    if (!strip || !past) return;
    const all = this.allChallenges;
    const rows = all.slice(0, CHALLENGE_RAIL_MAX);
    if (rows.length === 0) {
      for (const [id, node] of this.chipNodes) {
        node.chip.remove();
        this.chipNodes.delete(id);
      }
      return;
    }
    const now = this.challengeNow();
    const wanted = new Set(rows.map((challenge) => challenge.id));
    // A chip whose challenge has left the list goes away in the same frame; it is not information.
    for (const [id, node] of [...this.chipNodes]) {
      if (wanted.has(id)) continue;
      node.chip.remove();
      this.chipNodes.delete(id);
    }
    const index = new Map<HTMLElement, number>([[strip, 0], [past, 0]]);
    for (const challenge of rows) {
      let node = this.chipNodes.get(challenge.id);
      if (!node) {
        node = this.makeChip(challenge);
        this.chipNodes.set(challenge.id, node);
        // ONE arrival: a chip that is new to this player settles in. It is the only entrance in the
        // rail, and it never repeats because the node is reused from here on.
        node.chip.classList.add('is-arriving');
        const chip = node.chip;
        window.setTimeout(() => chip.classList.remove('is-arriving'), 600);
      }
      const other = challenge.fromMe ? challenge.defenderName : challenge.challengerName;
      const head = `${challenge.fromMe ? CHALLENGE.outgoing : CHALLENGE.incoming} · ${other ?? 'Player'}`;
      const sub = this.chipStatus(challenge, now);
      node.head.textContent = head;
      node.sub.textContent = sub;
      node.chip.setAttribute('aria-label', `${head}. ${sub}`);
      node.chip.dataset.status = challenge.status;
      // The same ring at chip size: the cell's own hex outline, never a circle.
      if (challenge.status === 'pending') {
        node.ring.setAttribute('pathLength', '1');
        node.ring.setAttribute('stroke-dasharray', '1');
        node.ring.setAttribute('stroke-dashoffset', String(1 - ringFraction(challenge, now)));
        node.ring.classList.remove('world-chip-hex');
        node.ring.classList.add('world-chip-ring-path');
        node.ring.classList.toggle('low', isLow(challenge, now));
      } else {
        node.ring.removeAttribute('pathLength');
        node.ring.removeAttribute('stroke-dasharray');
        node.ring.removeAttribute('stroke-dashoffset');
        node.ring.classList.remove('world-chip-ring-path', 'low');
        node.ring.classList.add('world-chip-hex');
      }
      const claim = this.world?.claims.find((candidate) => candidate.cellId === challenge.cellId);
      if (claim) node.ring.style.setProperty('--territory', claim.colour);
      // Keep the DOM order equal to the list order without moving (and possibly blurring) a chip
      // that is already in place.
      const into = challenge.status === 'pending' || challenge.status === 'accepted' ? strip : past;
      const n = index.get(into)!;
      const at = into.children[n];
      if (at !== node.chip) into.insertBefore(node.chip, at ?? null);
      index.set(into, n + 1);
    }
    // Anything past the cap is counted, never silently dropped.
    const rest = all.length - rows.length;
    let more = past.querySelector<HTMLElement>('.world-challenge-more');
    if (rest > 0) {
      if (!more) {
        more = document.createElement('span');
        more.className = 'world-challenge-more';
        past.append(more);
      }
      more.textContent = CHALLENGE.more(rest);
      more.hidden = false;
      past.append(more);
    } else if (more) {
      more.remove();
    }
    this.announceChallenges(rows);
  }

  /**
   * A quiet live line for a player who cannot see the rail appear: the sheet's own notice is
   * `aria-live`, and this says only what changed since the last paint.
   */
  private announced = new Set<string>();
  private announceChallenges(rows: readonly WorldChallengeWire[]) {
    const fresh = rows.filter((challenge) =>
      challenge.status === 'pending' && !challenge.fromMe && !this.announced.has(challenge.id));
    for (const challenge of rows) this.announced.add(challenge.id);
    const region = document.getElementById('online-world-live');
    if (!region || fresh.length === 0) return;
    region.textContent = fresh
      .map((challenge) => CHALLENGE.incomingAnnounce(challenge.challengerName ?? 'Player'))
      .join(' ');
  }

  private makeChip(challenge: WorldChallengeWire) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'world-challenge-chip';
    chip.dataset.challengeId = challenge.id;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '-12 -12 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('world-chip-ring');
    const ring = document.createElementNS(NS, 'path');
    ring.setAttribute('d', hexPath(0, 0));
    svg.append(ring);
    const copy = document.createElement('span');
    copy.className = 'world-challenge-chip-copy';
    const head = document.createElement('strong');
    const sub = document.createElement('span');
    copy.append(head, sub);
    chip.append(svg, copy);
    chip.addEventListener('click', () => {
      const live = this.allChallenges.find((candidate) => candidate.id === challenge.id);
      if (live) this.openChallengeSheet(live);
    });
    return { chip, ring, head, sub };
  }

  private chipStatus(challenge: WorldChallengeWire, now: number): string {
    switch (challenge.status) {
      case 'pending':
        // The clock, not the coordinate: the chip already names the player.
        return CHALLENGE.remaining(remainingLabel(challenge.expiresAt - now));
      case 'accepted':
        return challenge.matchFinished ? CHALLENGE.settlingShort : CHALLENGE.duel;
      case 'resolved':
        return CHALLENGE.settledShort;
      case 'expired':
        return CHALLENGE.forfeited;
      case 'stale':
        return CHALLENGE.stale;
      default:
        return CHALLENGE.declinedShort;
    }
  }
}
