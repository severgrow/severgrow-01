import { signInFromPlanet } from '../accounts/ask-sign-in.js';
import type { DuelClient } from '../../../server/src/client.js';
import { shouldReportFailure } from './blips.js';
import type { WorldMapPayload } from '../../../server/src/protocol.js';
import { connectSkinSwitch, disconnectSkinSwitch, releaseSkinSwitch } from './skin-switch.js';
import { planetSkinFor } from '../ui/skinChoice.js';
import type { SeedWallet, WorldChallengeWire, WorldChallengesPayload, WorldDispute } from '../../../server/src/seeds/types.js';
import { threatenedCell } from './challenge-view.js';
import { paintSeedBalance, seedBalanceLabel, seedIcon } from './seed-icon.js';
import { paintWorldNotice } from './world/status-led.js';
import { ACHIEVEMENTS_UI } from './achievement-copy.js';
import {
  afterAchievementsRead,
  noAchievements,
  rememberAchievements,
  restoreAchievements,
  type AchievementsState,
} from './achievement-state.js';
import { SWORD_PATH } from './swords-glyph.js';
import { freeWorldTile, meLine } from './world-selection.js';
import { storedDisplayName } from './identity.js';
import { browserStorage } from '../../../server/src/client.js';
import { lastWorld, rememberWorld } from './world-memory.js';
import { lastChosenCamera, rememberCamera } from './world-camera.js';
import { offerPlanet, offerSight, parksPlanet } from '../descent/pad.js';
import { landFrom, offerLand } from '../win-scene/my-land.js';
import { RISE } from '../win-scene/globe.js';
import { homeTile, landOnMenuGlobe, mountWorldPlanet, type WorldPlanet } from './world-planet.js';
import { FEATURES } from '../channel.js';
import { menuTerritoryAnchor } from './living-camera.js';
import {
  drawnInView,
  globeHex,
  globePoint,
  globeScale,
  sameGlobePose,
  viewGlobePose,
  type GlobePose,
} from './map-globe.js';
import { interfaceMotionAllowed } from '../ui/interface-motion.js';
import { TerritoryChat } from './territory-chat.js';
import type { DeskPaneLife } from '../logic/desk-window-plan.js';
import {
  hardPan,
  isOutside,
  momentumStep,
  rawFor,
  softPan,
  type Focus,
  type FocusLimits,
} from './world-pan.js';
import { cellXY, ownCentre, takeovers } from './world-growth.js';
import { parseWorldCell } from '../../../server/src/world.js';
import type { FogRing, Takeover } from './world-growth.js';
import { ONLINE, PLANET } from '../../../src/strings.js';
import {
  STAGE_CELL_PX,
  desktopStage,
  type ViewBox,
  usableView,
  reconciledView,
  type ScreenRect,
  cropInsets,
  R,
  X,
  PAD,
  FIT_EDGE,
  MIN_CELL_DRAWN,
  coords,
} from './world/geometry.js';
import { MapPaint } from './world/map-paint.js';
import { MapGestures } from './world/map-gestures.js';
import { TileBar } from './world/tile-bar.js';
import { WorldPanes } from './world/panes.js';
import { ChallengeLayer } from './world/challenges.js';
import { ChallengeSheet } from './world/challenge-sheet.js';

/**
 * THE KEY ROW'S TRAVEL ORDER, as a pure list, so it is testable without a browser.
 *
 * The row is laid out next to MENU, so the key nearest MENU is the LAST in document order. That one
 * leads the roll-out (`--key-i` 0); the farthest trails it. The array is the `--key-i` for each key
 * in document order: `[count-1, …, 1, 0]`. Derived from the live row's length, never from a fixed
 * selector list, so a fourth or fifth key is indexed the moment it exists.
 */
export const keyRowOrder = (count: number): number[] =>
  Array.from({ length: Math.max(0, count) }, (_, index) => count - 1 - index);
/**
 * THE KEYS' ICONS (owner, 2026-10-28: "ranking -123 style podium, challenges swords, chat chat
 * icon"; LATEST and its book were removed for now the same day). Line icons in the key's own ink on a 24-unit grid; the swords are
 * the map's own traced glyph, so one mark means challenges everywhere.
 */
const KEY_ICON = (body: string, viewBox = '0 0 24 24') =>
  `<svg class="world-key-icon" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;
const WORLD_KEY_ICONS = {
  ranking: KEY_ICON('<path class="line" d="M3 20.5h18M9 20.5V8.5h6v12M3.5 20.5v-8h5.5M20.5 20.5V14H15"/>' +
    '<text x="12" y="14.6" text-anchor="middle">1</text><text x="6.2" y="18.4" text-anchor="middle">2</text><text x="17.8" y="19.1" text-anchor="middle">3</text>', '2.5 5 19 19'),
  challenges: KEY_ICON(`<path class="fill" d="${SWORD_PATH}"/>`, '-7.6 -7.6 15.2 15.2'),
  chat: KEY_ICON('<path class="line" d="M6 5.5h12a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-7L5 20V7A1.5 1.5 0 0 1 6.5 5.5Z"/><path class="line" d="M8.5 9h7M8.5 12h4.5"/>'),
  // ACHIEVEMENTS (owner, 2026-10-29): a medal on its ribbon, the star in the key's own ink.
  achievements: KEY_ICON('<path class="line" d="M8.2 3.5 12 9.2l3.8-5.7"/><circle class="line" cx="12" cy="15" r="5.6"/>' +
    '<path class="fill" d="m12 11.9 1 2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.5 2.2-.3Z"/>'),
  colour: KEY_ICON('<path class="line" d="m12 3 7.8 4.5v9L12 21l-7.8-4.5v-9Zm0 5 3.5 2v4L12 16l-3.5-2v-4Z"/>'),
} as const;
export type Pane = 'ranking' | 'challenges' | 'achievements' | 'colour';

/** One key of the tile bar: an action kind plus the words it is SPOKEN with (the text is gone). */
export type TileBarAction = {
  kind: 'grow' | 'sell' | 'challenge' | 'profile' | 'signin' | 'see';
  label: string;
  run: () => void;
  armed?: boolean;
  working?: boolean;
  /** Profile only: whose sheet the key opens. */
  playerId?: string;
  /** Profile only: the public facts the tile already paints (name, level, colour). */
  seed?: { name: string | null; level: number | null; colourCss: string | null };
};

/**
 * HOW LONG THE GLIDE TAKES, AND HOW IT MOVES (owner, 2026-10-29: "the 'out of map' territory
 * animation is too fast and too jumpy - a bit slower, way smoother, without costing much CPU at all").
 *
 * 380 ms was too quick for a move across the whole map, but the speed was only half of it: the old
 * curve `1 - (1 - t) ** 3` is an ease-OUT cubic with no ease-in at all, so the camera covered ~87.5%
 * of the distance in the FIRST HALF of the time — it snapped, then crawled. A longer duration on
 * that curve would only have made the crawl longer, so the curve had to change too.
 *
 * 560 ms is one slow breath (inside 520–620 ms). `glideProgress` is a true smoothstep: it leaves
 * rest gently, arrives gently, and is exactly half-way at half-time. It is NOT the CSS
 * `easeOpen` bezier (0.22, 1, 0.36, 1): that bezier is another hard ease-out — 96% of the travel at
 * the midpoint — so the same words would have measured like the old curve.
 */
export const GLIDE_MS = 560;
/**
 * The glide's curve, as a pure function so a test can hold it: 3t² - 2t³ (true smoothstep).
 * Zero speed at both ends, 1.5x the average speed at the middle, `glideProgress(0.5) === 0.5`.
 * Exported only so `web/tests/territory-glide.test.ts` can prove the shape without a browser.
 */
export const glideProgress = (t: number): number => {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
};
/** The soft-focus layers stay off this long after a gesture ends, so a quick second flick never re-blurs mid-motion. */
const SETTLE_MS = 140;
/** How long a camera left past an edge takes to ease back to it: one quick, decelerating breath. */
const EDGE_RETURN_MS = 280;

type Identity = { token: string; playerId: string; kind?: 'guest' | 'account' };
const sameIdentity = (a: Identity | null, b: Identity | null): boolean =>
  a?.playerId === b?.playerId && a?.token === b?.token && a?.kind === b?.kind;

/**
 * The wallet line above the map (2026-10-22). It never tells a signed-in player to sign in: before
 * the identity resolves it says nothing, a player with an identity sees their balance once it
 * arrives (and nothing while it has not), and only a player with NO identity is asked to sign in.
 */
export const walletLine = (s: { identityKnown: boolean; hasIdentity: boolean; wallet: SeedWallet | null }): string | null => {
  if (s.wallet) return seedBalanceLabel(s.wallet.balance);
  if (!s.identityKnown || s.hasIdentity) return null;
  return ONLINE.worldSignInToGrow;
};
export type World = WorldMapPayload['world'];
/**
 * THE MAP ON THE GLOBE (see `map-globe.ts`), POSED BY THE VIEW. Every piece of MAP geometry goes
 * through the instance methods below, so the whole picture bends as one: a cell's centre lands where
 * the sphere puts it, and its hexagon is drawn with the bent corner positions, which neighbours
 * share exactly. The pose comes from `this.box` — the camera the menu and the Territory share — so
 * the two surfaces cannot disagree, and panning carries the fat middle of the globe with the view.
 */
/**
 * An owner colour at a different lightness. Everything a tile's gradient needs is its own hue and
 * saturation; the ladder (`HELD_*` / `MINE_*` in `src/tile-colours.ts`) is shared with the palette,
 * so one definition dresses both a swatch and a tile (`shiftLightness`). Shading in JS from the
 * colour the server already sent keeps the palette closed — it cannot drift from `--territory`.
 */

/** One shared map, with a stable viewport and revision-only refresh. No game-state logic here. */
export class WorldView {
  private active = false;
  private menuPreview = false;
  /**
   * THE MENU'S LAST FRAME, handed over at the instant the Territory is requested. It is the CANVAS
   * the camera is drawn on, not camera state: the panel does not re-derive a view from it, it keeps
   * the same box and crops the same pixels (see `open`).
   */
  private menuAnchor: { box: ViewBox; rect: ScreenRect } | null = null;
  /**
   * THE WARP'S POSE — the sphere the lattice is currently bent onto (see `map-globe.ts`). It is
   * derived from the shared camera box, never from the window, so the menu backdrop and the
   * Territory panel draw the very same geometry.
   *
   * IT IS REFRESHED ON EVERY PAINTED FRAME OF A GESTURE (owner, 2026-11-03: "it doesnt change while
   * dragging but only when 'drag' is released - it should work smoothly with no time taken and also
   * while dragging"). The bend used to be re-posed only once the camera settled, so the tiles rode
   * the viewBox rigidly and the whole lattice jumped to the new pose at the release. Now a live
   * pass (see `liveWarp`) re-poses and redraws once per painted frame — including the released
   * frame — and the authoritative pass over the off-screen margin (`settleWarp`) runs only once the
   * camera has rested, where it cannot be seen.
   */
  private pose: GlobePose | null = null;
  /**
   * TRUE WHEN A LIVE PASS LEFT OFF-SCREEN GROUND ON AN OLDER POSE. A live warp deliberately skips
   * the half-view margin a settle covers, so "the pose has not changed" is not a reason to skip the
   * settle that follows: it still owes that margin its redraw. Cleared only by a full pass. It is
   * never a reason to run a full pass at the release: the margin is not on screen, and the frame
   * the finger let go of must not do extra work.
   */
  private warpStale = false;
  /**
   * THE CANVAS THE CAMERA IS DRAWN ON. In the menu and the Territory this is the same full-bleed
   * screen rectangle; the panel is only a CLIP over it, so a tile's absolute screen rect cannot
   * differ between the two surfaces by construction. See `open`/`applyCrop`.
   */
  private canvas: ScreenRect | null = null;
  /**
   * THE CAMERA'S LIMIT AND FEEL (world-camera.ts). `panLimits` is where the FOCUS — the world point
   * under the middle of the visible panel — may go: every discovered cell centre plus one cell beyond.
   * `focus` is that middle as a fraction of the canvas, read from the panel's layout and KEPT after
   * the Territory closes, so the menu (which never pans) clamps exactly as the Territory did and a
   * camera can never be nudged by the trip back. `dragRaw` is the finger's unclamped camera during a
   * one-finger pan (the shown camera gives softly past the edge); `samples` feed the flick.
   */
  private panLimits: FocusLimits | null = null;
  private focus: Focus = { fx: 0.5, fy: 0.5 };
  private momentumFrame = 0;
  /** Cost of the last warp pass, for the browser proof (not read by the product). */
  private warpStats = { ms: 0, writes: 0, cells: 0, settles: 0, live: 0 };
  /**
   * THE NODES A WARP REWRITES, collected once per paint instead of re-matched on every painted
   * frame. Nothing in this list is created or removed between paints (the challenge rings and
   * stakes are, so they are read from their own maps below). Measured at 711 nodes: the match is
   * 0.02ms at 1x and 0.09ms at 4x CPU — small, but it is pure overhead repeated on every frame of
   * a gesture, so it belongs to the paint that already had to walk the tree.
   */
  private shapeNodes: SVGPathElement[] = [];
  /** The drifting motes, likewise collected once per paint. */
  private sporeNodes: SVGCircleElement[] = [];
  /** Cost of the viewBox writes, for the same proof: a pan is one write per frame and nothing else. */
  private viewStats = { ms: 0, writes: 0 };
  private visited = false;
  private previewOwner: string | null = null;
  private previewRemembered = false;
  /** The saved camera has been consulted once for this page load. Without this, a first preview
   *  that lands before the identity resolves (owner null) skips the read and the menu derives a
   *  fresh frame — the "works once and then stops" symptom, seen as a different tile scale on some
   *  boots. */
  private previewCameraRead = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private identity: Identity | null = null;
  private wallet: SeedWallet | null = null;
  private world: World | null = null;
  /** The map on screen came from the device's memory (./world-memory.ts), not this session's server. */
  private fromMemory = false;
  /** The player's identity has resolved (to someone, or to nobody). Until then the wallet line is blank. */
  private identityKnown = false;
  private identityFlight: Promise<void> | null = null;
  private selected: string | null = null;
  /**
   * The fog at the last paint, and the hand-off still in flight. The map is rebuilt wholesale on
   * every paint, so the old mist nodes cannot animate out — these two are the DATA that lets the
   * next paint redraw the same hand-off instead of cutting it (see `fogShift`).
   */
  private fogCells: Map<string, FogRing> | null = null;
  /**
   * THE FOG'S CELLS, parsed once per paint. The undiscovered rings are not in `world.cells`, and the
   * warp used to build its geometry from `world.cells` only, so every fog hex kept the pose it was
   * painted with while the discovered land re-posed under the moving camera: the two drifted apart
   * and, near the rim, the stale fog read as enormous disconnected hexes (owner, 2026-11-03). The
   * warp now poses these with the SAME pose, in the same pass, so a fog hex and the land beside it
   * always share their corners — live during a drag, not on release.
   */
  private fogCellList: { id: string; q: number; r: number }[] = [];
  /** THE PLANET (/test/ only, see world-planet.ts): mounted while the window is open. */
  private planet: WorldPlanet | null = null;
  private planetLoading = false;
  /**
   * WHERE EACH CELL WAS LAST DRAWN (its bent centre, written by `drawnHex`). A live pass only
   * redraws ground near the view, so a cell further out keeps the shape the pose of its last draw
   * gave it — and that older pose bent it further in, because it stood further from the middle then.
   * Dragging toward it can bring that stale shape on screen while its true, current shape is still
   * outside, so a live pass that judged by the current pose alone never touched it (owner brief,
   * 2026-11-03: dynamic-globe measured a 7.5px seam at the right rim mid-drag, at the 15% bend). The
   * live pass redraws a cell when EITHER shape can reach the view.
   */
  private drawnCentres = new Map<string, { x: number; y: number }>();
  /** MENU's row of four keys is out (owner, 2026-10-28). */
  private keysOpen = false;
  /** The one window, and which key's page it shows; null when shut. */
  private pane: Pane | null = null;
  /** Territory chat (web/src/online/territory-chat.ts): opens from its key in the row. */
  private readonly chat: TerritoryChat;
  private sellArmed: string | null = null;
  /**
   * TERRITORY ACHIEVEMENTS, and the state that decides whether their key exists. The key is hidden
   * only for a guest or a server that definitively has no route (404); a transient failure keeps the
   * last good list and the poll retries (see ./achievement-state.ts).
   */
  private achievements: AchievementsState = noAchievements();
  /** One achievements read in flight: a poll or a force may ask again, never in parallel. */
  private achievementsLoading = false;
  /** The quick re-ask after a failed achievements read (2, 4, 8 s), and how many were made. */
  private achievementRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private achievementRetries = 0;
  /** What the map was last drawn from: an unchanged world is never rebuilt. */
  private paintSignature = '';
  /** One pending viewBox write per frame, however many pointer events arrive in it. */
  private viewFrame = 0;
  private glideFrame = 0;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private svg: SVGSVGElement | null = null;
  private box: ViewBox | null = null;
  private fit: ViewBox | null = null;
  private fitAfterZoom = false;
  /** The smallest view the window allows — the framed view; see `boundsFor`. */
  private bounds: ViewBox | null = null;
  /** True once the player has panned or zoomed, so a re-frame never throws their view away. */
  private touched = false;
  /** A camera the PLAYER chose (pan, zoom, double-tap). Unlike `touched` — which merely means "a
   * usable view exists" — this must survive the menu/territory frame changes untouched. */
  private manualCamera = false;
  /** The panel's measured aspect from the last paint/resize. */
  private aspect = 0;
  /** The panel's measured width in CSS pixels — the only way to hold the MIN_CELL_PX floor. */
  private pixels = 0;
  private observer: ResizeObserver | null = null;
  private pointers = new Map<number, { x: number; y: number; touch: boolean }>();
  /** Removes the gesture's window-level listeners when the map is repainted (see installPanZoom). */
  private gestureCleanup: (() => void) | null = null;

  // ---- Territory challenges -------------------------------------------------
  /** The authenticated challenge lists. Empty for a guest until identity resolves. */
  private challenges: WorldChallengesPayload = { incoming: [], outgoing: [], serverNow: Date.now() };
  /** When the payload landed, so the ring keeps draining between 12 s polls. */
  private challengeReceivedAt = Date.now();
  private challengeSignature = '';
  /** The live ring paths, reused across polls so `stroke-dashoffset` can transition smoothly. */
  private readonly ringPaths = new Map<string, { path: SVGPathElement; challenge: WorldChallengeWire }>();
  private ringsGroup: SVGGElement | null = null;
  /**
   * The crossed swords on a contested tile, keyed by challenge id and REUSED across polls exactly as
   * the ring paths are: a focused marker must survive the 12 s refresh, and removing a marker takes
   * it off the map in the same frame the data closes the challenge.
   */
  private readonly markerNodes = new Map<string, { group: SVGGElement; hit: SVGCircleElement; time: SVGTextElement }>();
  /**
   * THE OTHER PLAYERS' DISPATCH (owner, 2026-10-29): one `<path>` per disputed tile that is not
   * mine, keyed by `others:<cellId>`. No wrapper, no hit disc, no listener — a hollow glyph is one
   * node, so 100 disputes cost 100 nodes on a map that already draws thousands.
   */
  private readonly quietNodes = new Map<string, SVGPathElement>();
  /** The public dispute list from the last `/v1/world` read. Never cached to the device. */
  private disputes: WorldDispute[] = [];
  private disputesGroup: SVGGElement | null = null;
  private swordsGroup: SVGGElement | null = null;
  private marksGroup: SVGGElement | null = null;
  /**
   * THE TAKEOVER, kept as DATA across paints (see `takeovers` in world-growth.ts). The map is rebuilt
   * wholesale, so the hand-off is redrawn by `paint()` from this record with a negative animation
   * delay — a repaint mid-animation continues the same moment instead of cutting it.
   */
  private takeoverShift: Takeover[] = [];
  private takeoverAt = 0;
  /** The quiet hexes that ring the challenger's own tile at risk, keyed by challenge id. */
  private readonly stakeNodes = new Map<string, SVGPathElement>();
  /** Set by lobby-ui once `openMatch` exists, so an accepted challenge can open its duel. */
  private matchOpener: ((matchId: string) => void) | null = null;
  /** Set by lobby-ui: opens the accounts sheet for another player (see `setProfileOpener`). */
  private profileHook: ((playerId: string, trigger: HTMLElement | null, seed?: TileBarAction['seed']) => void) | null = null;
  private sheet: {
    root: HTMLElement;
    card: HTMLElement;
    glyph: SVGSVGElement;
    glyphPath: SVGPathElement;
    line: HTMLElement;
    meta: HTMLElement;
    primary: HTMLButtonElement;
    secondary: HTMLButtonElement;
    notice: HTMLElement;
    fitViewport: () => void;
  } | null = null;
  /** The view's parts (./world/): each holds its own code and state, and borrows the rest through `lend`. */
  private readonly lent = this.lend();
  private readonly mapPaint = new MapPaint(this.lent);
  private readonly gestures = new MapGestures(this.lent);
  private readonly tileBar = new TileBar(this.lent);
  private readonly panes = new WorldPanes(this.lent);
  private readonly challengeLayer = new ChallengeLayer(this.lent);
  private readonly challengeSheet = new ChallengeSheet(this.lent);

  constructor(private readonly client: DuelClient, private readonly ensureIdentity: () => Promise<Identity | null>,
    private readonly readWorld: (poll?: boolean) => Promise<WorldMapPayload> = (poll) => client.worldMap(null, poll),
    private readonly requestMenuRefresh: () => Promise<void> = async () => {}) {
    document.addEventListener('visibilitychange', () => { if (this.active && !document.hidden) void this.refresh(); });
    offerPlanet(() => { if (this.active || this.menuPreview) return null; const craft = this.planet; this.planet = null; return craft; });
    offerSight(landOnMenuGlobe);
    // The winning scene ends on a small planet with my own tiles on it, as the menu last read them.
    offerLand(() => { const me = this.identity?.playerId ?? null, claims = this.world?.claims ?? []; return landFrom(claims, me, homeTile(claims, me), RISE.reach); });
    // ONE WINDOW AT A TIME: the chat shuts the menu window, and the menu window shuts the chat.
    this.chat = new TerritoryChat(client, () => this.identity?.token ?? null, () => this.setPane(null, false), {
      claims: () => this.world?.claims ?? [],
      land: (ownerId) => { if (this.world) this.goTo(homeTile(this.world.claims, ownerId)); },
      profile: (person, key) => this.profileHook?.(person.ownerId, key, { name: person.name, level: person.level, colourCss: person.colour }),
    });
    // THE MENU KEY slides the four keys out; pressing it again folds them, and any open window, away.
    const menu = document.getElementById('online-world-menu');
    if (menu) {
      menu.setAttribute('aria-label', ONLINE.worldMenu);
      menu.title = ONLINE.worldMenu;
      menu.addEventListener('click', () => this.setKeys(!this.keysOpen));
    }
    const row = document.getElementById('online-world-keys');
    row?.setAttribute('aria-label', ONLINE.worldMenu);
    // THE ROW'S ORDER, stamped once from the row itself (never a hardcoded count): `--key-i` 0 is
    // the key nearest MENU, the last is the farthest, and `--key-count` lets the closed state use
    // the SAME stagger formula mirrored. A fourth or fifth key therefore joins the wave the moment
    // it is added to the markup - the old `:nth-last-child(1..3)` list silently left it unindexed.
    window.addEventListener('pagehide', () => this.saveCamera());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.saveCamera(); });
    const rowKeys = [...(row?.querySelectorAll<HTMLButtonElement>('.world-key') ?? [])];
    const order = keyRowOrder(rowKeys.length);
    rowKeys.forEach((key, index) => key.style.setProperty('--key-i', String(order[index] ?? 0)));
    row?.style.setProperty('--key-count', String(rowKeys.length));
    const names: Record<Pane | 'chat', string> = {
      ranking: ONLINE.worldRanking, challenges: ONLINE.worldChallenges,
      achievements: ACHIEVEMENTS_UI.title, colour: ONLINE.worldSkins, chat: ONLINE.worldChat,
    };
    const captions: Record<Pane | 'chat', string> = {
      ranking: ONLINE.worldKeyRanking, challenges: ONLINE.worldKeyChallenges,
      achievements: ONLINE.worldKeyAchievements, colour: ONLINE.worldKeySkins, chat: ONLINE.worldKeyChat,
    };
    for (const key of rowKeys) {
      const pane = key.dataset.pane as Pane | undefined;
      key.insertAdjacentHTML('afterbegin', WORLD_KEY_ICONS[pane ?? 'chat']);
      key.setAttribute('aria-label', names[pane ?? 'chat']);
      key.title = names[pane ?? 'chat'];
      // THE KEYS SAY WHAT THEY ARE (owner, 2026-12-15: the row showed "icons with no words"). A small,
      // quiet caption under the icon: ONE short word, so the whole row reads on one line (owner,
      // 2026-12-17: the full names hung on two staggered lines). The key's full name stays its
      // aria-label and title; this copy is hidden from screen readers.
      const label = document.createElement('span');
      label.className = 'world-key-label';
      label.setAttribute('aria-hidden', 'true');
      label.textContent = captions[pane ?? 'chat'];
      key.append(label);
      // The chat key is TerritoryChat's own; the other three open their page of the window.
      if (pane) key.addEventListener('click', () => this.setPane(this.pane === pane ? null : pane));
    }
    document.getElementById('world-panel-close')?.addEventListener('click', () => this.setPane(null));
    const labels: [string, string][] = [['world-current-label', ONLINE.worldCurrent], ['world-history-label', ONLINE.worldHistory]];
    for (const [id, text] of labels) { const node = document.getElementById(id); if (node) node.textContent = text; }
    // Escape steps back one layer: the window, then the row of keys, then the tile. A step it takes
    // answers the key (preventDefault), so the desktop's Esc = Back does not also leave the Planet.
    document.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229 || event.key !== 'Escape' || !this.active || (this.sheet && !this.sheet.root.hidden)) return;
      if (this.pane) this.setPane(null);
      else if (this.keysOpen) this.setKeys(false);
      else if (this.selected) this.deselect();
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
  }

  /**
   * WHAT THE VIEW LENDS ITS PARTS (./world/). A part keeps its own code and state; everything else it
   * reads or writes is this view's, reached through these accessors at the moment of use (never a copy
   * taken earlier), and the steps it takes are the view's own methods, called on the view.
   */
  private lend() {
    const view = this;
    return {
      get client() { return view.client; },
      get active() { return view.active; },
      get menuPreview() { return view.menuPreview; },
      get pose() { return view.pose; },
      set pose(value: WorldView['pose']) { view.pose = value; },
      set warpStale(value: WorldView['warpStale']) { view.warpStale = value; },
      set canvas(value: WorldView['canvas']) { view.canvas = value; },
      get panLimits() { return view.panLimits; },
      set panLimits(value: WorldView['panLimits']) { view.panLimits = value; },
      get focus() { return view.focus; },
      set shapeNodes(value: WorldView['shapeNodes']) { view.shapeNodes = value; },
      set sporeNodes(value: WorldView['sporeNodes']) { view.sporeNodes = value; },
      get identity() { return view.identity; },
      get wallet() { return view.wallet; },
      set wallet(value: WorldView['wallet']) { view.wallet = value; },
      get world() { return view.world; },
      get identityKnown() { return view.identityKnown; },
      get selected() { return view.selected; },
      set selected(value: WorldView['selected']) { view.selected = value; },
      get fogCells() { return view.fogCells; },
      set fogCells(value: WorldView['fogCells']) { view.fogCells = value; },
      set fogCellList(value: WorldView['fogCellList']) { view.fogCellList = value; },
      get planet() { return view.planet; },
      set keysOpen(value: WorldView['keysOpen']) { view.keysOpen = value; },
      get pane() { return view.pane; },
      set pane(value: WorldView['pane']) { view.pane = value; },
      get chat() { return view.chat; },
      get sellArmed() { return view.sellArmed; },
      set sellArmed(value: WorldView['sellArmed']) { view.sellArmed = value; },
      get achievements() { return view.achievements; },
      set paintSignature(value: WorldView['paintSignature']) { view.paintSignature = value; },
      get viewFrame() { return view.viewFrame; },
      set viewFrame(value: WorldView['viewFrame']) { view.viewFrame = value; },
      get svg() { return view.svg; },
      set svg(value: WorldView['svg']) { view.svg = value; },
      get box() { return view.box; },
      set box(value: WorldView['box']) { view.box = value; },
      get fit() { return view.fit; },
      set fit(value: WorldView['fit']) { view.fit = value; },
      set fitAfterZoom(value: WorldView['fitAfterZoom']) { view.fitAfterZoom = value; },
      get bounds() { return view.bounds; },
      set bounds(value: WorldView['bounds']) { view.bounds = value; },
      get touched() { return view.touched; },
      set touched(value: WorldView['touched']) { view.touched = value; },
      get manualCamera() { return view.manualCamera; },
      set manualCamera(value: WorldView['manualCamera']) { view.manualCamera = value; },
      get aspect() { return view.aspect; },
      set aspect(value: WorldView['aspect']) { view.aspect = value; },
      set pixels(value: WorldView['pixels']) { view.pixels = value; },
      get observer() { return view.observer; },
      set observer(value: WorldView['observer']) { view.observer = value; },
      get pointers() { return view.pointers; },
      get gestureCleanup() { return view.gestureCleanup; },
      set gestureCleanup(value: WorldView['gestureCleanup']) { view.gestureCleanup = value; },
      get challenges() { return view.challenges; },
      get ringPaths() { return view.ringPaths; },
      get ringsGroup() { return view.ringsGroup; },
      set ringsGroup(value: WorldView['ringsGroup']) { view.ringsGroup = value; },
      get markerNodes() { return view.markerNodes; },
      get quietNodes() { return view.quietNodes; },
      get disputes() { return view.disputes; },
      get disputesGroup() { return view.disputesGroup; },
      set disputesGroup(value: WorldView['disputesGroup']) { view.disputesGroup = value; },
      get swordsGroup() { return view.swordsGroup; },
      set swordsGroup(value: WorldView['swordsGroup']) { view.swordsGroup = value; },
      get marksGroup() { return view.marksGroup; },
      set marksGroup(value: WorldView['marksGroup']) { view.marksGroup = value; },
      get takeoverShift() { return view.takeoverShift; },
      set takeoverShift(value: WorldView['takeoverShift']) { view.takeoverShift = value; },
      get takeoverAt() { return view.takeoverAt; },
      get stakeNodes() { return view.stakeNodes; },
      get matchOpener() { return view.matchOpener; },
      get profileHook() { return view.profileHook; },
      get sheet() { return view.sheet; },
      set sheet(value: WorldView['sheet']) { view.sheet = value; },
      cue(name: string) { return view.cue(name); },
      myLevel(): number | null { return view.myLevel(); },
      warpPoint(x: number, y: number): { x: number; y: number } { return view.warpPoint(x, y); },
      warpScale(x: number, y: number): number { return view.warpScale(x, y); },
      drawnAt(q: number, r: number): { x: number; y: number } { return view.drawnAt(q, r); },
      drawnHex(q: number, r: number): string { return view.drawnHex(q, r); },
      poseFor(box: ViewBox | null): GlobePose | null { return view.poseFor(box); },
      settleWarp(force?: boolean): void { return view.settleWarp(force); },
      liveWarp(): void { return view.liveWarp(); },
      notice(text: string) { return view.notice(text); },
      refresh(force?: boolean, waitForPrivate?: boolean) { return view.refresh(force, waitForPrivate); },
      get allChallenges() { return view.allChallenges; },
      challengeNow(): number { return view.challengeNow(); },
      paintWallet() { return view.paintWallet(); },
      paintSignatureOf(): string { return view.paintSignatureOf(); },
      boundsFor(aspect: number): [number, number, number, number] | null { return view.boundsFor(aspect); },
      detailFor(aspect: number, pixelWidth: number): [number, number, number, number] | null { return view.detailFor(aspect, pixelWidth); },
      cellFloor(): number { return view.cellFloor(); },
      recoverBox(): ViewBox | null { return view.recoverBox(); },
      viewportSize(): { width: number; height: number } { return view.viewportSize(); },
      applyCrop(): void { return view.applyCrop(); },
      applyView(measure?: boolean) { return view.applyView(measure); },
      queueView() { return view.queueView(); },
      setMoving(on: boolean) { return view.setMoving(on); },
      paintAccent() { return view.paintAccent(); },
      select(cellId: string, toggle?: boolean) { return view.select(cellId, toggle); },
      pushPlanet() { return view.pushPlanet(); },
      planetGrowable(cellId: string): boolean { return view.planetGrowable(cellId); },
      paintSelection() { return view.paintSelection(); },
      ripple(cellId: string) { return view.ripple(cellId); },
      clampBox(box: [number, number, number, number]): [number, number, number, number] { return view.clampBox(box); },
      stopGlide() { return view.stopGlide(); },
      carry(v: { x: number; y: number }, rect: { width: number; height: number }, raw: ViewBox | null): void { return view.carry(v, rect, raw); },
      returnToEdge(): void { return view.returnToEdge(); },
      get fromMemory() { return view.fromMemory; },
      goTo(cellId: string) { return view.goTo(cellId); },
      flyToOwner(ownerId: string) { return view.flyToOwner(ownerId); },
      setPane(pane: Pane | null, focus?: boolean) { return view.setPane(pane, focus); },
      loadAchievements(): Promise<void> { return view.loadAchievements(); },
      paintFrontier() { return view.paintFrontier(); },
      isFrontier(cellId: string): boolean { return view.isFrontier(cellId); },
      paintRings() { return view.paintRings(); },
      paintSwords() { return view.paintSwords(); },
      closeSheet(restoreFocus?: boolean, instant?: boolean) { return view.closeSheet(restoreFocus, instant); },
      openSendSheet(cellId: string) { return view.openSendSheet(cellId); },
      openChallengeSheet(challenge: WorldChallengeWire) { return view.openChallengeSheet(challenge); },
      installPanZoom(svg: SVGSVGElement) { return view.installPanZoom(svg); },
    };
  }

  /** lobby-ui owns opening a duel; the challenge layer only knows the match id. */
  setMatchOpener(open: (matchId: string) => void): void {
    this.matchOpener = open;
  }

  /**
   * HAND OVER THE MENU'S OWN PIXELS (owner, 2026-11-02: "tiles don't move at all"). Called from
   * `living-territory` before the panel's CSS owns the box, with the menu SVG's drawn viewBox and
   * measured rect. `open` turns it into the panel's view (see `anchoredView`), so the map is never
   * re-fitted: the panel looks at the same world through a smaller window. Only an automatic frame
   * adopts it; a camera the player chose outranks the menu (see `resizedCamera`).
   */
  setMenuFrame(box: readonly number[], rect: ScreenRect): void {
    this.menuAnchor = usableView(box) && rect.width > 0 && rect.height > 0
      ? { box: [box[0], box[1], box[2], box[3]], rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } }
      : null;
  }

  /**
   * ANOTHER PLAYER'S PROFILE (owner, 2026-11-01). The accounts module owns the sheet and the
   * token, so it is injected here exactly like the match opener; the bar only passes the id and the
   * key that was pressed (so closing the sheet returns focus to it).
   */
  setProfileOpener(open: (playerId: string, trigger: HTMLElement | null, seed?: TileBarAction['seed']) => void): void {
    this.profileHook = open;
  }

  /** The game's own cue bank, injected by lobby-ui. Absent, the screen stays silent. */
  private cueHook: ((name: string) => void) | null = null;
  setCue(play: (name: string) => void): void {
    this.cueHook = play;
  }
  private cue(name: string) {
    try {
      this.cueHook?.(name);
    } catch {
      /* a missing or muted bank is not an error */
    }
  }

  /**
   * THIS DEVICE's campaign level, injected by lobby-ui from the same progress record the PLAY entry
   * reads (owner report, 2026-10-24: "im at level 23 - but on territory it says im level 11").
   * The server's `ownerLevel` is the last clear it was ever TOLD about, so it lags behind a player
   * whose proofs are still queued; this device knows where the player actually is. Used for the
   * viewer's own tiles only — nobody can know another account's progress.
   */
  private myLevelHook: (() => number | null) | null = null;
  setMyLevel(read: () => number | null): void {
    this.myLevelHook = read;
  }
  private myLevel(): number | null {
    try {
      return this.myLevelHook?.() ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Quiet achievement line (web/src/player/achievement-toast.ts), injected by lobby-ui from main.
   * Only a real non-empty achievements list is passed; the empty deadline fallback is never a note.
   */
  private achievementNoteHook: ((doneIds: readonly string[]) => void) | null = null;
  setAchievementNote(note: (doneIds: readonly string[]) => void): void {
    this.achievementNoteHook = note;
  }

  /**
   * READY BEFORE THE TAP (owner, 2026-11-18: "this should load as soon as player opens the game
   * right? even on main menu"). On the main menu, once an identity is known (a returning player at
   * once, a new visitor the moment their guest exists), read the chat page and the achievements, so
   * opening the Planet shows them at once. Both are kept on the device for the next visit too. One
   * read each, not a poll: a menu that repaints asks again only when the list is over a minute old.
   */
  warm(identity: Identity | null): void {
    if (this.active || !identity) return;
    if (!sameIdentity(this.identity, identity)) this.identity = identity;
    this.chat.prefetch();
    if (this.achievements?.playerId !== identity.playerId) this.achievements = restoreAchievements(browserStorage(), identity.playerId);
    const fresh = this.achievements.views !== null && !this.achievements.retry && Date.now() - this.achievementsReadAt < 60_000;
    // A warm-up never throws into the menu: a failed read is simply asked again when the Planet opens.
    if (!fresh) void this.loadAchievements().catch(() => undefined);
  }

  /**
   * THE GLOBAL CHAT IN THE DESK WINDOW (app/desk-window.ts): the same chat, lent to a match on a
   * computer. A player who reached the match without passing the menu's warm-up has no identity here
   * yet: the first show asks for it once, and the chat's own retry picks it up.
   */
  deskChat(host: HTMLElement, identity: () => Promise<Identity | null>): DeskPaneLife | null {
    const pane = this.chat.deskPane(host);
    if (!pane) return null;
    return {
      ...pane,
      show: () => {
        if (!this.identity && !this.active) {
          void identity().then((id) => { if (id && !this.identity && !this.active) this.identity = id; }).catch(() => undefined);
        }
        pane.show();
      },
    };
  }

  /** The public camera stays put while private data is refreshed for the new account. */
  accountChanged(identity: Identity | null): void {
    if (sameIdentity(this.identity, identity)) return;
    this.wallet = null;
    this.achievementsReadAt = -Infinity;
    if (!this.active) {
      if (identity) {
        this.warm(identity);
        void connectSkinSwitch(this.client, identity.token);
      } else {
        this.identity = null;
        disconnectSkinSwitch();
      }
      return;
    }
    this.identity = identity;
    this.identityKnown = true;
    this.challenges = { incoming: [], outgoing: [], serverNow: Date.now() };
    this.achievements = restoreAchievements(browserStorage(), identity?.playerId ?? null);
    this.chat.prefetch();
    this.paintWallet();
    this.paintPanel();
    this.paintSelection();
    if (identity) {
      void connectSkinSwitch(this.client, identity.token, () => void this.refresh());
      void this.loadAchievements();
    } else disconnectSkinSwitch();
    void this.refresh(true);
  }
  /** When the last achievements answer arrived (the menu warm-up's freshness check). */
  private achievementsReadAt = -Infinity;

  /** The same renderer at rest. No polling/subscription; chat may warm one authenticated page. */
  preview(world: World | null, identity: Identity | null, fromMemory = false) {
    if (this.active) this.close(true);
    // Back on the menu the same element is simply the full-bleed backdrop again: the crop is a
    // declaration on the element, so dropping it restores the menu's own box with no re-fit.
    this.releaseCrop();
    this.menuPreview = true;
    // Chat needs the identity, not the geography. A cold world read must not hold its one warm GET.
    this.identity = identity;
    this.warm(identity);
    if (!world) { this.openPlanet('menu'); return; }
    const owner = identity?.playerId ?? null;
    const changedWorld = this.world?.version !== world.version;
    const firstOwner = !this.visited && !this.previewRemembered && owner !== this.previewOwner;
    this.previewOwner = owner;
    if (changedWorld || firstOwner || !this.previewCameraRead) {
      this.previewCameraRead = true;
      // ONLY A GESTURE IS A CAMERA (owner, 2026-11-02: the anchor "works once and then stops").
      // This used to read ANY remembered frame back as deliberate, including the automatic/anchored
      // frame every earlier close wrote, so the next open skipped `anchoredView` and re-fitted. A
      // legacy record has no `manual` flag and is treated as automatic, exactly like a frame this
      // build never stores.
      const chosen = lastChosenCamera(browserStorage(), world.version);
      this.box = chosen;
      this.previewRemembered = chosen !== null;
      if (chosen) this.manualCamera = true;
      this.touched = this.box !== null;
    }
    this.world = world;
    this.fromMemory = fromMemory;
    this.disputes = world.disputes ?? [];
    if ((!FEATURES.planet && !this.svg) || this.paintSignatureOf() !== this.paintSignature) this.paint();
    else this.applyView();
    // THE MENU FRAMES THE SAME WORLD TO THE WHOLE SCREEN (owner, 2026-11-02). Unless the player
    // chose a camera, the menu's view is re-derived from the LIVE full-bleed box on every show, so
    // its first visit and every return fill the screen at the same tile scale. `touched` alone
    // cannot gate this: it is set by `preview` itself.
    if (!this.manualCamera) {
      const auto = this.autoBox();
      if (auto) { this.box = auto; this.touched = true; }
    }
    // The menu's deliberate anchor is a real camera choice. Updates must not recenter it.
    if (usableView(this.box)) this.touched = true;
    // THE PLANET BEHIND THE MENU (owner, 2026-11-04).
    this.openPlanet('menu');
  }

  /** Frame the CURRENT window from scratch (the menu's whole screen or the Territory's panel),
   * centred where this window centres its world. Only called when the player has not chosen a
   * camera. One layout read, never per frame. Returns null before the world's fit box exists. */
  private autoBox(): ViewBox | null {
    const rect = this.viewportSize();
    if (!(rect.width > 0) || !(rect.height > 0)) return null;
    this.aspect = rect.width / rect.height;
    this.pixels = rect.width;
    const auto = this.detailFor(this.aspect, rect.width);
    return auto && usableView(auto) ? [...auto] : null;
  }

  // ---- the view-centred globe -------------------------------------------------

  /** A flat map point in DRAWING coordinates, under the pose standing on screen. */
  private warpPoint(x: number, y: number): { x: number; y: number } {
    return this.pose ? globePoint(this.pose, x, y) : { x, y };
  }
  /** A mark's scale on its tile (the tangential factor; see `map-globe.ts`). */
  private warpScale(x: number, y: number): number {
    return this.pose ? globeScale(this.pose, x, y) : 1;
  }
  /** A cell's centre in DRAWING coordinates: the exact point its hexagon is built around. */
  private drawnAt(q: number, r: number): { x: number; y: number } {
    const at = coords(q, r);
    return this.warpPoint(at.x, at.y);
  }
  /** A cell's hexagon with its shared corners bent. Neighbours draw the same corner twice, exactly. */
  private drawnHex(q: number, r: number): string {
    const at = coords(q, r);
    this.drawnCentres.set(`${q},${r}`, this.pose ? globePoint(this.pose, at.x, at.y) : at);
    return globeHex(this.pose, at.x, at.y);
  }
  /** The pose the shared camera implies (its centre, its half-diagonal as the rim). */
  private poseFor(box: ViewBox | null): GlobePose | null {
    // Rotation can change the drawn aspect while a manual camera remains stored verbatim.
    // Bend the SAME rectangle applyView paints, so the next gesture cannot change the globe's pose.
    const drawn = reconciledView(box, this.aspect);
    return drawn ? viewGlobePose(drawn) : null;
  }
  /**
   * THE CAMERA SETTLED: re-pose the globe on the view and redraw the geometry standing on it.
   * This is the AUTHORITATIVE pass: it covers the visible ground plus half a view of margin (see
   * `rewarp`), so off-screen tiles an earlier live pass skipped are brought up to date here. It runs
   * at the end of a paint, after a resize, after a glide lands and — for a finger's pan — only once
   * the camera has rested (`SETTLE_MS` after the release), never on a frame the player is watching
   * for a jump.
   */
  private settleWarp(force = false): void {
    const next = this.poseFor(this.box);
    // A live pass skipped the margin, so an identical pose still owes that margin its redraw.
    if (!force && !this.warpStale && sameGlobePose(this.pose, next)) return;
    this.pose = next;
    this.rewarp(false);
    this.warpStale = false;
  }
  /**
   * ONE LIVE WARP PER PAINTED FRAME, never one per pointermove event. A phone delivers several moves
   * inside one frame; each moves the box, and the frame that follows re-poses the globe once. The
   * caller is the same frame that writes the camera (`queueView`), so the two writes cannot disagree
   * by a frame: no frame ever paints a bend for a camera the viewBox is not showing. Several moves
   * still produce ONE warp, because the pending frame is never rescheduled. The release flushes the
   * pending frame with this SAME pass, so the last drag frame and the released frame are one pose.
   */
  private liveWarp(): void {
    const next = this.poseFor(this.box);
    if (sameGlobePose(this.pose, next)) return;
    this.pose = next;
    this.rewarp(true);
    this.warpStale = true;
  }

  /**
   * REDRAW THE BENT GEOMETRY IN PLACE. Nodes are kept (their focus, their animations and the fog's
   * clock all survive), only their `d`/transform attributes are rewritten. Only the cells the
   * camera can see plus half a view of margin are touched, because off-screen ground is not read by
   * the eye and will be re-posed when it scrolls in. Measured and published on the SVG's dataset so
   * the browser proof can quote the real cost; the product reads none of it.
   *
   * `live` is the same projection over the cells whose DRAWN hexagon can touch the view only: a
   * gesture frame must stay cheap, and the hexes just outside the window are re-posed by the frame
   * that brings them in (and exactly by the settle). One `d` string per cell is shared by its face
   * and its edge, instead of being built once per node.
   */
  private rewarp(live = false): void {
    if (!this.svg || !this.world || !this.box) return;
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const [bx, by, bw, bh] = this.box;
    // A LIVE pass has no margin to give away: a hex reaches `R` from its own DRAWN centre, and the
    // bend pulls a cell inward, so the drawn centre (padded by `reach`) is the honest test. A settle
    // keeps the half-view margin it has always had, so off-screen ground is already posed when it
    // scrolls in.
    const reach = R + 1;
    const pad = Math.max(bw, bh) * 0.5;
    const paths = new Map<string, string>();
    // One list, one pose: the discovered land AND the undiscovered rings beyond it (see
    // `fogCellList`). Ids never collide — a fog cell is by definition not a seen cell.
    for (const collection of [this.world.cells, this.fogCellList]) for (const cell of collection) {
      const flat = coords(cell.q, cell.r);
      // A cell whose FLAT centre is already inside the box is drawn inside it too: the bend only
      // pulls a point toward the middle of the view, and a box is convex, so the segment between
      // the two stays inside. Its projection is therefore not needed to decide, and most visible
      // cells answer here without one.
      const flatInside = flat.x >= bx && flat.x <= bx + bw && flat.y >= by && flat.y <= by + bh;
      if (live && !flatInside && !drawnInView(this.pose, this.box, flat.x, flat.y, reach)) {
        // Off the view on the current pose — but its LAST drawn shape may still be on screen.
        const last = this.drawnCentres.get(`${cell.q},${cell.r}`);
        if (!last || last.x < bx - reach || last.x > bx + bw + reach || last.y < by - reach || last.y > by + bh + reach) continue;
      } else if (!live) {
        if (flat.x < bx - pad || flat.x > bx + bw + pad) continue;
        if (flat.y < by - pad || flat.y > by + bh + pad) continue;
      }
      paths.set(cell.id, this.drawnHex(cell.q, cell.r));
    }
    let writes = 0;
    // Every hex-shaped node standing on a cell: mist, face, edge/tap target, halo — collected once
    // per paint (`shapeNodes`), then the challenge ring and the stake, which are created and
    // destroyed while the map stands (so they come from their own maps, not a tree walk). Markers
    // carry `data-cell-id` too but their `d` is the sword trace, so they are not in this list. The
    // cell's own `d` is built once above and shared by every node standing on that cell.
    for (const node of this.shapeNodes) {
      const d = paths.get(node.getAttribute('data-cell-id') ?? '');
      if (d === undefined) continue;
      // A live pass only runs after the pose CHANGED (`liveWarp` early-outs otherwise), and any
      // change of pose moves every point it draws — so every visible `d` here is different, and
      // reading the old one back to compare would only buy an extra DOM read per node. The settle
      // still compares, because that is where most nodes are already correct.
      if (live || node.getAttribute('d') !== d) { node.setAttribute('d', d); writes++; }
    }
    for (const entry of this.ringPaths.values()) {
      const d = paths.get(entry.path.getAttribute('data-cell-id') ?? '');
      if (d === undefined) continue;
      if (live || entry.path.getAttribute('d') !== d) { entry.path.setAttribute('d', d); writes++; }
    }
    for (const node of this.stakeNodes.values()) {
      const d = paths.get(node.getAttribute('data-cell-id') ?? '');
      if (d === undefined) continue;
      if (live || node.getAttribute('d') !== d) { node.setAttribute('d', d); writes++; }
    }
    // The layers that are cheap and stateful in their own right: a handful of notches, one transform
    // per dispute, the own-land outline and the selection accent. Each keeps its nodes.
    this.paintFrontier();
    this.paintSwords();
    this.paintBorder();
    this.paintAccent();
    // The drifting motes follow the ground they rise from; they are decorative, but leaving them on
    // the old pose would read as dust hovering over the sea.
    for (const mote of this.sporeNodes) {
      const [q, r] = (mote.getAttribute('data-cell-id') ?? '').split(',').map(Number);
      if (!Number.isFinite(q) || !Number.isFinite(r)) continue;
      const at = this.drawnAt(q!, r!);
      const index = Number(mote.dataset.sporeIndex ?? 0);
      mote.setAttribute('cx', (at.x + ((index * 37) % 9) - 4).toFixed(1));
      mote.setAttribute('cy', (at.y + ((index * 53) % 7) - 3).toFixed(1));
      writes += 2;
    }
    const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started;
    this.warpStats = {
      ms: +ms.toFixed(2), writes, cells: paths.size,
      settles: this.warpStats.settles + 1,
      live: this.warpStats.live + (live ? 1 : 0),
    };
    if (this.svg.dataset) {
      this.svg.dataset.warpMs = String(this.warpStats.ms);
      this.svg.dataset.warpWrites = String(this.warpStats.writes);
      this.svg.dataset.warpCells = String(this.warpStats.cells);
      this.svg.dataset.warpSettles = String(this.warpStats.settles);
      this.svg.dataset.warpLive = String(this.warpStats.live);
    }
  }

  /** Reuse the authoritative wallet the menu already read, for this same identity only.
   * Prepare affordability while the map is inert; opening must not rebuild every tile for it. */
  useMenuWallet(playerId: string, wallet: SeedWallet): void {
    if (this.active || !this.menuPreview || this.identity?.playerId !== playerId) return;
    this.wallet = wallet;
    if (this.world && this.svg && this.paintSignatureOf() !== this.paintSignature) this.paint();
  }

  async open() {
    // A CAMERA THE PLAYER CHOSE IS RESTORED BEFORE ANY FRAME IS DERIVED (owner, 2026-11-02). It
    // outranks both the menu anchor and the panel's own frame, wherever this open is reached from.
    // A remembered AUTOMATIC/anchored frame is NOT one of these (see `lastChosenCamera`): treating
    // it as deliberate is what made the anchor apply on the first visit only.
    if (!this.manualCamera && this.world) {
      const chosen = lastChosenCamera(browserStorage(), this.world.version);
      if (chosen) {
        this.box = chosen;
        this.touched = true;
        this.manualCamera = true;
      }
    }
    // THE PANEL IS A CROP OF THE MENU'S OWN CANVAS (owner, 2026-11-03): "render the SAME full-bleed
    // map with the SAME camera transform the menu used and let the Territory panel's frame act as a
    // CROP over it". There is no second view to derive: the camera box, the physical canvas and the
    // viewBox all stay exactly as the menu had them, and `applyCrop` only clips. A tile's absolute
    // screen rect is therefore identical on both surfaces BY CONSTRUCTION — there is no calculation
    // that could disagree, and no timing that could make it drift.
    const anchor = this.menuAnchor;
    // The fallback for a first open with no captured menu frame (or the hub's own entry): derive the
    // frame while the menu's own anchor is still the rule. One layout read, before the swap.
    const fallback = !anchor && !usableView(this.box) ? this.autoBox() : null;
    const canvas = anchor?.rect ?? (typeof window !== 'undefined'
      ? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
      : { left: 0, top: 0, width: 0, height: 0 });
    this.active = true;
    this.menuPreview = false;
    this.visited = true;
    this.canvas = { ...canvas };
    this.aspect = canvas.width / canvas.height;
    this.pixels = canvas.width;
    if (anchor) {
      // Exactly the menu's four numbers. A camera the player chose is already what the menu painted.
      this.box = [anchor.box[0], anchor.box[1], anchor.box[2], anchor.box[3]];
      this.touched = true;
    } else if (fallback && usableView(fallback)) {
      this.box = fallback;
      this.touched = true;
    }
    // The handover is one-shot: a later open (or a resize) must never resurrect a stale menu frame.
    this.menuAnchor = null;
    // The canvas is the menu's physical box now, so the crop is the panel's frame inside it. Both
    // writes happen in this task, before the next paint: no frame ever shows a re-fitted map.
    this.applyCrop();
    this.bounds = this.boundsFor(this.aspect);
    if (this.svg) this.applyView();
    this.settleWarp(true);
    this.notice((FEATURES.planet ? this.world : this.svg) ? '' : ONLINE.worldLoading);
    this.openPlanet('world');
    // Drawn at once from the last good map this device saw, so the panel is never empty while the
    // server answers (owner, 2026-10-22). The first fresh answer replaces it, whatever its revision.
    if (!this.world) {
      const remembered = lastWorld(browserStorage());
      if (remembered) {
        this.world = remembered;
        this.box = lastChosenCamera(browserStorage(), remembered.version);
        this.touched = this.box !== null;
        this.fromMemory = true;
        this.paint();
      }
    }
    // The world is public. A guest token may be slow, offline or rate-limited; it must never
    // prevent the player from seeing the map. Attach the private wallet when identity resolves.
    const publicRefresh = this.refresh(true);
    void this.attachIdentity();
    await publicRefresh;
  }

  /** A failed guest mint must be retryable while the public Planet remains open. */
  private attachIdentity(): Promise<void> {
    if (this.identityFlight) return this.identityFlight;
    const previous = this.identity;
    const flight = this.ensureIdentity().then((identity) => {
      if (!this.active) return;
      // An account change can arrive while the initial identity is still being resolved.
      if (!sameIdentity(previous, this.identity) && !sameIdentity(this.identity, identity)) return;
      this.identityKnown = true;
      const changedIdentity = !sameIdentity(this.identity, identity);
      if (changedIdentity) {
        this.identity = identity;
        if (!identity) disconnectSkinSwitch();
      }
      this.chat.prefetch();
      // Paint the last good list from this device at once, then replace it with the fresh read. A
      // guest has no key at all, and never inherits another account's remembered list.
      // A list the main menu already read for this player stays (warm); otherwise the device's own.
      if (this.achievements.playerId !== (identity?.playerId ?? null) || this.achievements.views === null)
        this.achievements = restoreAchievements(browserStorage(), identity?.playerId ?? null);
      this.paintPanel();
      // Achievements are their own read (cold start, 2026-11-18): never queued behind the wallet.
      // One the menu read under a minute ago is shown as it is.
      if (this.identity && !(this.achievements.views !== null && !this.achievements.retry && Date.now() - this.achievementsReadAt < 60_000))
        void this.loadAchievements();
      if (!changedIdentity) this.paintWallet();
      if (this.identity) void connectSkinSwitch(this.client, this.identity.token, () => void this.refresh());
      // The initial refresh already reads private metadata for a known actor. Fetch it once.
      if (changedIdentity) void this.refresh(true);
    }).catch(() => {
      // Public world remains usable without an identity; the wallet line may now say so.
      this.identityKnown = true;
      if (this.active) this.paintWallet();
    }).finally(() => {
      if (this.identityFlight === flight) this.identityFlight = null;
    });
    this.identityFlight = flight;
    return flight;
  }
  private saveCamera() {
    // ONLY A CAMERA THE PLAYER CHOSE IS REMEMBERED (owner, 2026-11-02: the anchor "works once and
    // then stops"). An anchored or automatic frame belongs to the window it was derived for; storing
    // it and reading it back as deliberate is what re-fitted every visit after the first. `touched`
    // cannot decide this — preview/open set it for their own automatic frames too.
    if (this.active && this.manualCamera && this.world && this.box)
      rememberCamera(browserStorage(), this.world.version, this.box, true);
  }
  freezeMenuPreview(on: boolean) { if (this.menuPreview) this.planet?.freeze(on); }

  close(instant = false) {
    // The Planet's connection ends here; what the account owns does not (online/skin-switch.ts).
    releaseSkinSwitch();
    // A tile selection belongs to this visit. Clear both the retained globe highlight and its
    // action bar before handing the planet back to the menu; camera memory is independent.
    if (this.selected !== null) this.deselect();
    // THE PLANET STAYS FOR THE MENU (owner, 2026-11-04): Back flies it out behind the menu. Only an
    // instant close (a match starting, the menu going away) frees its graphics.
    // On its way to a match it waits, still and unseen, for the descent to take it (descent/pad.ts).
    if (instant && parksPlanet()) this.planet?.freeze(true);
    else if (instant || !FEATURES.planet) { this.planet?.dispose(); this.planet = null; }
    else this.planet?.setMode('menu');
    this.stopGlide();
    this.saveCamera();
    this.active = false;
    this.tileBar.leave();
    this.menuPreview = false;
    this.releaseCrop();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.chat.setOpen(false);
    // LEAVING FOR A MATCH IS NOT THE SAME AS BACKING OUT (owner, 2026-10-28). Backing out lets the
    // sheet settle away in its own time; going to the duel tears it down now, because the card lives
    // on `<body>` (outside this screen) and would otherwise float over the board during the map's
    // exit beat. `instant` is the only difference: no animation, same teardown.
    this.closeSheet(false, instant);
    // Leaving folds everything away, so the next visit opens on the bare map with only MENU.
    this.setKeys(false, false);
  }
  /** Map reads that failed in a row (a blip is retried quietly; see online/blips.ts). */
  private readFailures = 0;
  /** Polls share a slow private read; a forced mutation starts a new authoritative one. */
  private privateReadVersion = 0;
  private appliedPrivateReadVersion = 0;
  private minimumPrivateReadVersion = 0;
  private privateFlight: {
    identity: Identity | null;
    version: number;
    reads: Promise<[SeedWallet | null | undefined, WorldChallengesPayload | null]>;
  } | null = null;
  /** Same-revision cosmetics can change. The later request wins if responses arrive out of order. */
  private publicReadVersion = 0;
  private appliedPublicReadVersion = 0;
  /** The Planet's one status line. Loading and failure are drawn on the dot display (world/status-led.ts). */
  private notice(text: string) {
    paintWorldNotice(document.getElementById('online-world-notice')!, text, () => {
      this.notice(ONLINE.worldLoading);
      void this.refresh(true);
    }, !!(FEATURES.planet ? this.world : this.svg));
  }
  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    // The map keeps its 12 s pace after a failure too: a sooner re-read repaints the planet under the
    // player's finger (planet-matte caught a tap rolling the camera, 2026-11-12). The quiet retry of a
    // blip lives in the client (server/src/client.ts); this pace only decides the next poll.
    if (this.active) this.timer = setTimeout(() => { if (!document.hidden) void this.refresh(); else this.schedule(); }, 12_000);
  }
  async refresh(force = false, waitForPrivate = false) {
    if (!this.active) {
      // A mutation can finish after Back. Revalidate through the existing menu pass after
      // its older read settles; never turn a successful server action into a refresh failure.
      if (force && this.menuPreview) {
        try { await this.requestMenuRefresh(); } catch { /* retain the last good snapshot */ }
      }
      return;
    }
    // A guest mint can time out independently of the public map. The next normal map poll retries
    // it once, and the shared flight prevents overlapping guest creations during rapid refreshes.
    if (this.identityKnown && !this.identity && !this.identityFlight) void this.attachIdentity();
    try {
      const identityAtRequest = this.identity;
      const publicVersion = ++this.publicReadVersion;
      let flight = this.privateFlight;
      if (force || !flight || flight.identity !== identityAtRequest) {
        const version = ++this.privateReadVersion;
        const reads = Promise.all([
          // A failed wallet read is `undefined`, not null: the last known balance stays on screen.
          identityAtRequest ? this.client.seedWallet(identityAtRequest.token).catch(() => undefined) : Promise.resolve(null),
          identityAtRequest ? this.client.worldChallenges(identityAtRequest.token).catch(() => null) : Promise.resolve(null),
        ]);
        flight = { identity: identityAtRequest, version, reads };
        this.privateFlight = flight;
        // A completed public poll may have returned before this private flight. Clear only this
        // flight, so the next poll can read again and a newer forced refresh cannot be displaced.
        void reads.then(() => { if (this.privateFlight?.version === version) this.privateFlight = null; });
        if (force) this.minimumPrivateReadVersion = version;
      }
      const privateVersion = flight.version;
      const privateReads = flight.reads;
      // A forced refresh after a move uses the authenticated fresh path. Ordinary polls share
      // the public source; neither waits for private account data before painting land.
      const map = await (force && identityAtRequest
        ? this.client.worldMap(identityAtRequest.token)
        : this.readWorld(!force));
      if (!this.active) return;
      // A slower earlier request cannot rewind a freshly painted public world.
      if (this.world && !this.fromMemory && map.world.version === this.world.version &&
          map.world.revision < this.world.revision) return;
      if (this.world && !this.fromMemory && map.world.version === this.world.version &&
          map.world.revision === this.world.revision && publicVersion < this.appliedPublicReadVersion) return;
      this.appliedPublicReadVersion = publicVersion;
      // THE PUBLIC DISPUTE LAYER: taken from EVERY read, before the "should the map be replaced"
      // decision below. A dispute appearing or closing does not bump the world's revision, so
      // keeping this on `this.world` would have shown a stale layer for as long as ownership stood
      // still. It is one array reference — no repaint, no timer.
      this.disputes = map.world.disputes ?? [];
      const ownerChanged = this.world?.claims.length !== map.world.claims.length ||
        map.world.claims.some((claim, index) => {
          const previous = this.world?.claims[index];
          return !previous || previous.cellId !== claim.cellId || previous.ownerName !== claim.ownerName ||
            previous.ownerId !== claim.ownerId;
        });
      // A COLOUR IS NOT OWNERSHIP (owner, 2026-10-30): choosing a colour moves no tile and bumps no
      // revision, so the map must notice the colour itself or another device would keep showing the
      // old one until something unrelated happened. Comparing the colours costs one string compare
      // per claim on a read that already happened.
      const colourChanged = this.world?.claims.length !== map.world.claims.length ||
        map.world.claims.some((claim, index) => this.world?.claims[index]?.colour !== claim.colour);
      const skinChanged = this.world?.claims.length !== map.world.claims.length ||
        map.world.claims.some((claim, index) => this.world?.claims[index]?.skin !== claim.skin);
      // The ground that changed hands, captured BEFORE the new map replaces the old one: this is the
      // only moment that knows both answers, and it is what the takeover ceremony points at.
      const moved = takeovers(this.world?.claims ?? null, map.world.claims, interfaceMotionAllowed());
      let painted = false;
      if (this.fromMemory || !this.world || map.world.revision > this.world.revision ||
        (map.world.revision === this.world.revision && (force || ownerChanged || colourChanged || skinChanged))) {
        if (this.world?.version !== map.world.version) {
          this.box = lastChosenCamera(browserStorage(), map.world.version);
          this.touched = this.box !== null;
        }
        this.world = map.world;
        this.fromMemory = false;
        // Keep the takeover as DATA before the paint, so `paint()` can draw the hand-off (and a later
        // repaint can resume it) rather than relying on an ephemeral DOM node.
        if (moved.length) {
          this.takeoverShift = moved;
          this.takeoverAt = Date.now();
        }
        // SMOOTH REFRESH (owner, 2026-10-28): rebuilding the map throws away every node, its running
        // glints and halos, and a focused tile. Only a change in what the map is drawn from may do
        // that; a forced re-read that brings the same world back keeps the drawn one.
        if (this.paintSignatureOf() !== this.paintSignature) { this.paint(); painted = true; }
        rememberWorld(browserStorage(), map.world);
        if (moved.length) this.cueTakeover(moved);
      }
      this.notice(this.world?.cells.length ? '' : ONLINE.worldEmpty);
      this.paintWallet();
      this.paintPanel();
      this.paintSelection();
      // The ring must keep draining even when the world revision is unchanged (an answer timer does not
      // bump ownership). These only touch attributes, the swords and the challenge strip, never the map.
      this.paintRings();
      this.paintSwords();
      // Disputes can change without a world revision. The sphere deduplicates its own look uploads;
      // it must receive this metadata even when there is no legacy SVG to repaint.
      if (!painted) this.pushPlanet();
      this.paintStakes();
      this.paintChallenges();
      // ACHIEVEMENTS NEVER WAIT ON THE WALLET (cold start on the real server, 2026-11-18: the wallet
      // read was sent and never answered, and the pane said "Reading your progress…" for good). A
      // list that has never arrived, or a read that failed, is asked for again on this poll.
      if (this.identity && (this.achievements.views === null || this.achievements.retry)) {
        this.achievements = { ...this.achievements, retry: false };
        void this.loadAchievements();
      }
      // Private metadata may be slower than the map. It updates its own controls when ready;
      // it never holds the public ownership/skin paint or an opening transition hostage.
      const privateWork = privateReads.then(([wallet, challenges]) => {
        if (!this.active || privateVersion < this.minimumPrivateReadVersion ||
            privateVersion <= this.appliedPrivateReadVersion ||
            identityAtRequest !== this.identity) return;
        this.appliedPrivateReadVersion = privateVersion;
        const walletChanged = wallet !== undefined && this.wallet?.balance !== wallet?.balance;
        if (wallet !== undefined) this.wallet = wallet;
        if (challenges) {
          this.challenges = challenges;
          this.challengeReceivedAt = Date.now();
        } else if (!this.identity) {
          this.challenges = { incoming: [], outgoing: [], serverNow: Date.now() };
        }
        const signature = this.challengeSignatureOf();
        const challengeChanged = signature !== this.challengeSignature;
        this.challengeSignature = signature;
        if (challengeChanged || walletChanged) {
          if (this.paintSignatureOf() !== this.paintSignature) this.paint();
          if (walletChanged) this.paintWallet();
          this.paintPanel();
          this.paintSelection();
          if (challengeChanged) {
            this.paintRings();
            this.paintSwords();
            this.paintChallenges();
          }
        }
        if (force || ownerChanged || challengeChanged || walletChanged || this.achievements.retry) {
          this.achievements = { ...this.achievements, retry: false };
          void this.loadAchievements();
        }
        // A completed challenge may need the authenticated list from this same read.
        this.settleAutomatically();
      }).catch(() => {
        // A detached private paint must not become an unhandled rejection.
        if (this.active && privateVersion >= this.minimumPrivateReadVersion &&
            privateVersion > this.appliedPrivateReadVersion) this.notice(ONLINE.worldError);
      });
      // Mutations keep their prior completion contract: the action stays busy until the
      // authoritative wallet/challenge controls catch up. Opening only waits for public land.
      if (waitForPrivate) await privateWork;
      this.readFailures = 0;
    } catch {
      // One blip says nothing: the drawn map stays and the next read comes sooner (online/blips.ts).
      this.readFailures++;
      // A quiet blip is useful only when there is already a map to keep showing. On a clean visit
      // an empty stage plus the old loading copy would otherwise look like a permanently hung app.
      if (this.active && (!this.world || shouldReportFailure(this.readFailures))) this.notice(ONLINE.worldError);
    } finally { this.schedule(); }
  }

  private challengeSignatureOf(): string {
    return [...this.challenges.incoming, ...this.challenges.outgoing]
      .map((c) => `${c.id}:${c.status}:${c.matchFinished}:${c.winnerId ?? ''}`)
      .join('|');
  }

  private get allChallenges(): WorldChallengeWire[] {
    return [...this.challenges.incoming, ...this.challenges.outgoing];
  }

  /** Server time plus the time elapsed since the payload landed (no client-clock dependency). */
  private challengeNow(): number {
    return (this.challenges.serverNow || Date.now()) + Math.max(0, Date.now() - this.challengeReceivedAt);
  }
    private walletSignature = '';
  private seedsNode: HTMLElement | null = null;
  private paintWallet() {
    const node = document.getElementById('online-world-wallet')!;
    // THE ALWAYS-ON NAME AND LEVEL (owner, 2026-10-30): "make sure in territory the name and level
    // is always visible". The wallet line is the one read-out that is on screen at every viewport
    // and every pane, so it carries the player's own name and Campaign level on its left, beside
    // the Seeds balance. The name comes from this device's identity record (no request); the level
    // is the SAME record the PLAY entry and the tile bar read, so the three cannot disagree.
    const identity = this.identity;
    const mine = identity
      ? meLine(storedDisplayName(identity.playerId), this.myLevel())
      : null;
    const line = walletLine({ identityKnown: this.identityKnown, hasIdentity: identity !== null, wallet: this.wallet });
    const signature = `${mine ?? ''}|${line ?? ''}`;
    // A poll that brings back the same pair rewrites nothing: the line is a live region, and
    // rebuilding it every 12 s would make a screen reader repeat it.
    if (signature === this.walletSignature) return;
    this.walletSignature = signature;
    node.replaceChildren();
    node.classList.toggle('has-me', !!mine);
    if (mine) {
      const who = document.createElement('span');
      who.className = 'world-me';
      who.textContent = mine;
      node.append(who);
    }
    if (line) {
      const signin = this.identityKnown && !identity && !this.wallet;
      const seeds = document.createElement(signin ? 'button' : 'span');
      seeds.className = signin ? 'world-seeds world-signin-prompt' : 'world-seeds';
      if (seeds instanceof HTMLButtonElement) {
        seeds.type = 'button';
        seeds.onclick = () => signInFromPlanet();
        seeds.textContent = line;
        node.append(seeds);
      } else if (this.wallet) {
        // The balance keeps ONE element for the life of the screen, so its number can roll from
        // the old value to the new on the game's counter drum instead of swapping its text.
        const kept = this.seedsNode ??= seeds;
        node.append(kept);
        paintSeedBalance(kept, this.wallet.balance, 22);
      } else {
        seeds.append(seedIcon(22), document.createTextNode(line));
        node.append(seeds);
      }
    }
  }
  /** Everything `paint` draws from: the ground, its owners, who is looking and whether they can grow. */
  private paintSignatureOf(): string {
    const world = this.world;
    if (!world) return '';
    const canGrow = !!this.wallet && this.wallet.balance >= world.cost;
    return [world.revision, world.version, world.cost, this.identity?.playerId ?? '', canGrow,
      world.cells.map((cell) => cell.id).join(';'),
      world.claims.map((c) => `${c.cellId}:${c.ownerId}:${c.colour}:${c.ownerName ?? ''}:${c.ownerTag}:${c.claimedAt}`).join(';')].join('|');
  }

  // ---- THE MAP'S PAINT lives in ./world/map-paint.ts; these hand its steps over.
  private paint() { return this.mapPaint.paint(); }
  private paintBorder(): void { return this.mapPaint.paintBorder(); }
  private paintAccent() { return this.mapPaint.paintAccent(); }
  private ripple(cellId: string) { return this.mapPaint.ripple(cellId); }

  /**
   * The smallest view the window allows: the largest rect with the WINDOW's own aspect that fits
   * inside the world's fit box. On a portrait phone that keeps the full height and takes a narrower
   * width, so the map scales up to the window and the surplus is cropped, pannable to the edges
   * because panning clamps to `fit`. On a wide screen it resolves to the whole world. Keeping the
   * box's aspect equal to the window's is what makes the SVG scale both axes equally — the hexes
   * stay true hexagons however the view is framed.
   */
  private boundsFor(aspect: number): [number, number, number, number] | null {
    if (!this.fit || !Number.isFinite(aspect) || aspect <= 0) return null;
    // Maximum zoom-out is independent of the readable default/touch-size floor on every device.
    return this.containFor(aspect);
  }
  /**
   * THE LARGE VIEW AT REST (owner, 2026-10-21: "keep it large and pannable in both axes"). It is the
   * framed view, shrunk no further than the width that keeps one cell at MIN_CELL_PX. A smaller box
   * is the same window aspect, so the SVG still fills the panel — it is a zoom-in, never a stretch.
   * Phones are the only place the cap binds; a wide screen's frame is already well above it.
   */
  private detailFor(aspect: number, pixelWidth: number): [number, number, number, number] | null {
    const frame = this.boundsFor(aspect);
    if (!frame || !(pixelWidth > 0)) return frame;
    const [fx, fy, fw, fh] = frame;
    if (desktopStage()) {
      // THE STAGE AT REST: close enough to read every tile (one cell STAGE_CELL_PX wide), and
      // centred on the player's own land when they have some — the first thing you see is yours.
      const width = Math.min(fw, pixelWidth * (X * R) / STAGE_CELL_PX);
      const height = width / aspect;
      const home = this.world ? (this.menuPreview ? menuTerritoryAnchor : ownCentre)(this.world.cells, this.world.claims, this.identity?.playerId ?? null) : null;
      // The anchor names a FLAT cell centre; the view is framed on where that cell is DRAWN.
      const centre = home ? this.warpPoint(home.x, home.y) : null;
      const cx = centre ? centre.x : fx + fw / 2, cy = centre ? centre.y : fy + fh / 2;
      return this.frameInside([cx - width / 2, cy - height / 2, width, height]);
    }
    const width = Math.min(fw, pixelWidth * (X * R) / MIN_CELL_DRAWN);
    const height = width / aspect;
    const home = this.world ? menuTerritoryAnchor(this.world.cells, this.world.claims, this.identity?.playerId ?? null) : null;
    const centre = home ? this.warpPoint(home.x, home.y) : null;
    return centre ? this.frameInside([centre.x-width/2,centre.y-height/2,width,height])
      : [fx + (fw - width) / 2, fy + (fh - height) / 2, width, height];
  }
  /**
   * The widest view that still draws one cell at MIN_CELL_PX, in world units. A view WIDER than this
   * would shrink the touch target below the owner's 44px minimum, so it is a hard limit of the large
   * view (FIT is exempt).
   */
  private cellFloor(): number {
    return this.pixels > 0 ? this.pixels * (X * R) / MIN_CELL_DRAWN : Infinity;
  }
  /**
   * THE WHOLE-WORLD VIEW: the smallest rect with the panel's own aspect that CONTAINS the whole fit
   * box, with only FIT_EDGE of sea around it. The desktop stage's widest zoom (see `boundsFor`); the
   * phone's FIT key that also used it was removed (owner, 2026-10-28).
   */
  private containFor(aspect: number): [number, number, number, number] | null {
    if (!this.fit || !Number.isFinite(aspect) || aspect <= 0) return null;
    const inset = PAD - FIT_EDGE;
    const [fx, fy, fw, fh] = [this.fit[0] + inset, this.fit[1] + inset, this.fit[2] - 2 * inset, this.fit[3] - 2 * inset];
    // The shared canvas is full-bleed; Territory is a smaller crop. Fit the discovered coast
    // inside that usable crop, not merely inside the SVG's larger, clipped CSS rectangle.
    const panel = this.active && this.canvas ? this.panelLayout() : null;
    const sx = panel && this.canvas ? this.canvas.width / panel.width : 1;
    const sy = panel && this.canvas ? this.canvas.height / panel.height : 1;
    let w = Math.max(fw * sx, fh * sy * aspect), h = w / aspect;
    const margin = desktopStage() ? 1.24 : 1.04;
    w *= margin; h *= margin;
    const focus = panel ? this.focus : {fx:.5,fy:.5};
    return [fx + fw/2 - w*focus.fx, fy + fh/2 - h*focus.fy + (desktopStage() ? h*.035 : 0), w, h];
  }
  /**
   * THE VIEW, RECOVERED IF IT IS EVER MISSING OR POISONED (see the note at `usableView`).
   *
   * A missing view needs a fresh frame, but that frame lives in
   * `paint()`, and a paint is SKIPPED when the world has not changed (see `refresh`). The second
   * visit therefore used to leave `this.box === null` while the map was still on screen: every
   * gesture guarded on it and returned, so the wheel and the double tap stopped answering — for the
   * rest of the session, because nothing but a repaint could restore it.
   *
   * So a view that cannot be used is REPLACED by the frame the map is standing in (the window's own
   * framed view, capped so a cell keeps its touch size), never merely refused. Every path that needs
   * the view goes through here, and the field is healed as a side effect, so a poisoned view can
   * never outlive the next gesture. Returns null only before the world's fit box exists at all.
   */
  private recoverBox(): ViewBox | null {
    if (usableView(this.box)) return this.box;
    const recovered = this.detailFor(this.aspect, this.pixels) ?? this.bounds ?? this.fit;
    if (!recovered || !usableView(recovered)) return null;
    this.box = [...recovered];
    return this.box;
  }
  /**
   * THE SIZE OF THE CANVAS THE CAMERA IS DRAWN ON. In the menu that is the full-bleed grid; in the
   * Territory it is the SAME canvas the menu used (the panel is a crop, not a new window), so the
   * camera's aspect and pixel width cannot change on the way in. This is what makes the two
   * surfaces agree by construction instead of by a re-derivation.
   */
  private viewportSize(): { width: number; height: number } {
    if (this.active && this.canvas) return { width: this.canvas.width, height: this.canvas.height };
    // THE MENU'S CANVAS IS THE VIEWPORT, NOT A GRID MID-TRANSITION. The menu's grid is full-bleed
    // (`inset: 0` in a fixed screen), but its computed width is read while the menu's own arrival
    // may still be laying out; a 354px reading instead of 390 made the auto camera 12% narrower on
    // some boots — the "it works once and then stops" family of bugs. The screen is the window, so
    // ask the window.
    if ((this.menuPreview || !this.active) && typeof window !== 'undefined') {
      const width = window.innerWidth, height = window.innerHeight;
      if (width > 0 && height > 0) return { width, height };
    }
    const grid = document.getElementById('online-world-grid');
    if (!grid) return { width: 0, height: 0 };
    const style = getComputedStyle(grid);
    const width = Number.parseFloat(style.width), height = Number.parseFloat(style.height);
    if (Number.isFinite(width) && Number.isFinite(height)) return { width, height };
    return grid.getBoundingClientRect();
  }
  /**
   * THE PANEL'S FRAME, IN VIEWPORT PIXELS, FROM LAYOUT. Deliberately the offset chain rather than
   * `getBoundingClientRect`: the screen's arrival is a transform, and a rect read mid-animation is
   * the transformed box. The crop must be the frame's final geometry from its first frame, or a
   * steady few-pixel offset can survive (the owner's once-seen 11.7px drop). Offsets are the
   * browser's layout answer and ignore transforms entirely.
   */
  private panelLayout(): { left: number; top: number; width: number; height: number; radius: number } | null {
    const grid = document.getElementById('online-world-grid');
    if (!grid) return null;
    const width = grid.offsetWidth, height = grid.offsetHeight;
    if (!(width > 0) || !(height > 0)) return null;
    let left = 0, top = 0;
    let node: HTMLElement | null = grid;
    while (node) { left += node.offsetLeft; top += node.offsetTop; node = node.offsetParent as HTMLElement | null; }
    const radius = Number.parseFloat(getComputedStyle(grid).borderTopLeftRadius) || 0;
    return { left, top, width, height, radius };
  }
  /**
   * THE CROP (owner, 2026-11-03): "render the SAME full-bleed map with the SAME camera transform the
   * menu used and let the Territory panel's frame act as a CROP over it". So the SVG keeps the
   * menu's physical canvas — its origin, its pixel size, its viewBox — and a `clip-path` cuts it to
   * the panel. Tile positions do not depend on the panel at all: there is nothing left to drift.
   */
  private applyCrop(): void {
    const svg = this.svg;
    if (!svg) return;
    if (!this.active) { this.releaseCrop(); return; }
    const canvas = this.canvas ?? this.menuAnchor?.rect ?? null;
    const panel = this.panelLayout();
    if (!canvas || !panel) { this.releaseCrop(); return; }
    svg.style.position = 'fixed';
    svg.style.left = `${canvas.left}px`;
    svg.style.top = `${canvas.top}px`;
    svg.style.width = `${canvas.width}px`;
    svg.style.height = `${canvas.height}px`;
    svg.style.maxWidth = 'none';
    svg.style.maxHeight = 'none';
    // The clip is expressed in the SVG's own CSS box, which is the canvas: the panel's frame minus
    // the canvas origin. Nothing here reads the camera.
    // THE FOCUS is the middle of what the player can see: the panel, as a fraction of the canvas.
    if (canvas.width > 0 && canvas.height > 0) {
      this.focus = {
        fx: Math.min(1, Math.max(0, (panel.left + panel.width / 2 - canvas.left) / canvas.width)),
        fy: Math.min(1, Math.max(0, (panel.top + panel.height / 2 - canvas.top) / canvas.height)),
      };
    }
    const { top, left, right, bottom } = cropInsets(canvas, panel);
    const clip = `inset(${top}px ${right}px ${bottom}px ${left}px round ${panel.radius}px)`;
    svg.style.clipPath = clip;
    svg.style.setProperty('-webkit-clip-path', clip);
  }
  /** Back to the menu's own full-bleed element: drop every crop declaration. */
  private releaseCrop(): void {
    const svg = this.svg;
    this.canvas = null;
    if (!svg) return;
    for (const property of ['position', 'left', 'top', 'width', 'height', 'max-width', 'max-height', 'clip-path']) {
      svg.style.removeProperty(property);
    }
    svg.style.removeProperty('-webkit-clip-path');
  }
  /**
   * Write the view: one viewBox attribute on the SAME svg, so cell identity is never touched.
   */
  private applyView(measure = true) {
    if (!this.svg) return;
    // The LIVE measured aspect, not a remembered one: see `reconcile`. A PAN passes `false`: the
    // panel cannot change shape between two pointer moves, and the ResizeObserver already refreshes
    // `this.aspect` when it does, so a drag does not force a layout read on every move — one style
    // write per frame, never a measure.
    const rect = measure ? this.viewportSize() : null;
    const aspect = rect && rect.width > 0 && rect.height > 0 ? rect.width / rect.height : this.aspect;
    if (rect && aspect > 0) { this.aspect = aspect; this.pixels = rect.width; }
    // NOTHING BUT FOUR FINITE NUMBERS EVER REACHES THE ATTRIBUTE. "NaN NaN NaN NaN" is a map that
    // draws nothing and can never be zoomed back (see `usableView`); the fallback is the world's own
    // fit box, which is always a real view.
    const box = this.recoverBox();
    if (!box) return;
    const target = reconciledView(box, aspect);
    if (usableView(target)) {
      const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.svg.setAttribute('viewBox', target.join(' '));
      // (A bare prototype-backed instance in a unit test has no class fields; the counters are
      // instrumentation only, so they are created lazily and never gate the write.)
      this.viewStats ??= { ms: 0, writes: 0 };
      this.viewStats.writes++;
      this.viewStats.ms += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started;
      if (this.svg.dataset) {
        this.svg.dataset.viewWrites = String(this.viewStats.writes);
        this.svg.dataset.viewMs = this.viewStats.ms.toFixed(2);
      }
    }
  }
  /**
   * ONE VIEW WRITE PER FRAME (owner, 2026-10-28: "always looks smooth"). A phone can deliver several
   * pointer moves inside one frame; each used to re-draw the whole map. They now only move `box`,
   * and the frame that follows writes it once.
   *
   * THE BEND RIDES THAT SAME FRAME (owner, 2026-11-03: the map "doesnt change while dragging but
   * only when 'drag' is released"). The globe is re-posed and redrawn here, after the camera, so a
   * gesture frame moves the viewBox AND bends the lattice onto the new view together: the tiles
   * curve continuously instead of sliding rigidly and snapping at the release. Writing the two in
   * one callback is also what keeps them from ever disagreeing by a frame. Several moves still
   * produce ONE warp, because the pending frame is never rescheduled.
   */
  private queueView() {
    if (this.viewFrame) return;
    this.viewFrame = requestAnimationFrame(() => {
      this.viewFrame = 0;
      this.applyView(false);
      this.liveWarp();
    });
  }
  /**
   * THE MAP IN MOTION. The soft-focus layers (mist, halos, the outline's glow, the motes) are SVG
   * Gaussian blurs, and a blur is re-rendered on every frame the view moves: measured at 4x CPU
   * throttle that alone took a pan from 17 ms to 50 ms frames (web/e2e/territory-smooth.ts). While
   * the map moves they are drawn sharp and still; they soften again a moment after it rests.
   */
  private setMoving(on: boolean) {
    const grid = document.getElementById('online-world-grid');
    if (this.settleTimer) { clearTimeout(this.settleTimer); this.settleTimer = null; }
    if (on) { this.fitAfterZoom = false; grid?.classList.add('moving'); return; }
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      grid?.classList.remove('moving');
      // THE CAMERA HAS RESTED: this is where the margin the live passes skipped gets its redraw.
      // It is deliberately NOT on the release frame — no visible pixel changes here, and the eye is
      // still watching the map it just released.
      this.settleWarp();
      if (this.fitAfterZoom && !this.pointers.size && this.box && this.bounds && this.box[2] >= this.bounds[2] * .999 &&
          Math.hypot(this.box[0]-this.bounds[0],this.box[1]-this.bounds[1]) > .01) {
        this.flyTo(this.bounds[0]+this.bounds[2]/2,this.bounds[1]+this.bounds[3]/2);
      }
    }, SETTLE_MS);
  }

  // ---- THE TILE BAR lives in ./world/tile-bar.ts; these hand its steps over.
  private select(cellId: string, toggle?: boolean) { return this.tileBar.select(cellId, toggle); }
  private deselect() { return this.tileBar.deselect(); }
  private paintSelection() { return this.tileBar.paintSelection(); }

  /** THE PLANET: on /test/ the window's ground is a planet; its taps are this map's taps. */
  private planetMode: 'menu' | 'world' = 'menu';
  private openPlanet(mode: 'menu' | 'world') {
    // Each opening of the window starts a fresh "fly to the threat once" (see pushPlanet).
    if (mode !== this.planetMode) this.threatFlown = undefined;
    this.planetMode = mode;
    if (!FEATURES.planet) return;
    if (this.planet) { this.planet.setMode(mode); this.pushPlanet(); return; }
    if (this.planetLoading) return;
    const grid = document.getElementById('online-world-grid');
    if (!grid) return;
    this.planetLoading = true;
    void mountWorldPlanet(grid, (id) => { this.notice(''); if (id) this.select(id); else this.deselect(); }, mode,
      // The twelve black pentagons say why nothing happens there.
      () => this.notice(PLANET.pentagon)).then((planet) => {
      this.planetLoading = false;
      if (!planet) return;
      // Neither the window nor the menu wants it any more (a match started while it loaded).
      if (!this.active && !this.menuPreview) { planet.dispose(); return; }
      this.planet = planet;
      planet.setMode(this.planetMode);
      this.pushPlanet();
    });
  }
  /** The threatened tile already flown to in this opening (undefined: the planet has not opened yet). */
  private threatFlown: string | null | undefined = undefined;
  private pushPlanet() {
    const world = this.world;
    if (!this.planet) return;
    // A fresh installation has no saved public map. Draw only unexplored terrain until the
    // real read arrives; never hold the menu behind an API request or invent owned/growable land.
    if (!world) { this.planet.update({cells:[],claims:[],me:null,selected:null,home:null}); return; }
    const me = this.identity?.playerId ?? null;
    const threat = threatenedCell(this.allChallenges, this.challengeNow());
    // A threat that only became known after the planet opened (a fresh read landing after the
    // opening flight) still gets one flight to it; the same tile is never flown to twice.
    if (threat && this.planetMode === 'world' && this.threatFlown !== threat) {
      const opened = this.threatFlown !== undefined;
      this.threatFlown = threat;
      if (opened) this.planet.home(threat);
    } else if (this.planetMode === 'world' && this.threatFlown === undefined) this.threatFlown = threat;
    this.planet.update({
      cells: world.cells,
      // THE ONE PLACE THE PLANET LEARNS WHICH SET EACH OWNER WEARS. The admin keeps every stored
      // per-owner skin; everyone else sees the product defaults (own tiles Forest, others Ash), so
      // an account that picked a set before the admin gate existed still sees the new defaults
      // (ui/skinChoice.ts: planetSkinFor). Nothing is deleted: the stored row is simply not shown.
      claims: world.claims.map((claim) => ({ ...claim, skin: planetSkinFor(claim.ownerId, me, claim.skin) })),
      me, selected: this.selected,
      fog: this.fogCells ? [...this.fogCells.keys()] : [],
      disputes: this.disputes.map((dispute) => dispute.cellId),
      // A tile of mine under challenge outranks my biggest land: the opening flight lands on it.
      home: threat ?? homeTile(world.claims, me),
      growAnywhere: world.growAnywhere === true,
    });
  }
  /**
   * GROW ANYWHERE ON THE PLANET (owner, 2026-11-04): any free planet tile, seen or not, once the
   * server says it takes them (`growAnywhere`). An older server keeps its seen-map rule,
   * evaluated from data even though the globe no longer builds the hidden flat SVG.
   */
  private planetGrowable(cellId: string): boolean {
    const world = this.world;
    if (!this.planet || !world || !this.wallet || this.wallet.balance < world.cost) return false;
    return freeWorldTile(cellId, world, this.identity?.playerId ?? null);
  }

  // ---- the growing territory: ranking, gliding to a place (owner, 2026-10-27) -------------------

  /** Keep a view on the world: inside the fit box, or centred on it when it is the larger. */
  private clampBox(box: [number, number, number, number]): [number, number, number, number] {
    if (this.panLimits) return hardPan(box, this.panLimits, this.focus);
    return this.frameInside(box);
  }
  /**
   * AN AUTOMATIC FRAME STAYS FULL OF LAND. The player may drag the panel's middle out to the last
   * tile and beyond (`panLimits`), but a view the PRODUCT chooses — the first frame, centred on your
   * land — keeps the old rule: the whole box inside the world's fit box, so it opens on a panel of
   * tiles rather than half fog (measured: 128 tiles in the panel, as before, not 77).
   */
  private frameInside(box: [number, number, number, number]): [number, number, number, number] {
    if (!this.fit) return box;
    const [fx, fy, fw, fh] = this.fit;
    const [x, y, w, h] = box;
    return [
      w >= fw ? fx + (fw - w) / 2 : Math.max(fx, Math.min(fx + fw - w, x)),
      h >= fh ? fy + (fh - h) / 2 : Math.max(fy, Math.min(fy + fh - h, y)),
      w, h,
    ];
  }
  /**
   * Centre the view on a point of the map, keeping the zoom. It GLIDES there (a smoothstep over
   * GLIDE_MS, one viewBox write per frame, no measuring) instead of jumping, so the player sees
   * where they went; under reduced motion it arrives at once.
   *
   * A second tap mid-flight (`stopGlide` from pointerdown, or a new `flyTo`) simply starts the new
   * glide from the CURRENT box, so a re-target continues from the pixel the camera is on — the
   * curve restarts, the position never jumps.
   */
  private flyTo(x: number, y: number) {
    if (!this.box || !this.fit) return;
    this.stopGlide();
    const [, , w, h] = this.box;
    const to = this.clampBox([x - w / 2, y - h / 2, w, h]);
    this.touched = true;
    this.manualCamera = true;
    if (!interfaceMotionAllowed()) {
      // Reduced motion is an instant cut, not an un-posed one: the geometry lands on the new camera
      // in the same task (the live pass would have done it frame by frame).
      this.box = to;
      this.applyView(false);
      this.settleWarp();
      return;
    }
    const from = [...this.box] as [number, number, number, number];
    const start = performance.now();
    this.setMoving(true);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / GLIDE_MS);
      const eased = glideProgress(t);
      this.box = from.map((value, i) => value + (to[i]! - value) * eased) as [number, number, number, number];
      this.applyView(false);
      // A glide is a programmed pan: its bend rides it the same way a finger's does (one warp per
      // frame), so the sphere never lags the camera and there is no step at the end.
      this.liveWarp();
      if (t < 1) { this.glideFrame = requestAnimationFrame(step); return; }
      this.glideFrame = 0;
      this.setMoving(false);
      // A glide is a programmatic pan: its end is the camera's settle.
      this.settleWarp();
    };
    this.glideFrame = requestAnimationFrame(step);
  }
  /** A finger on the map takes the view back from a glide at once. */
  private stopGlide() {
    // A finger on the map also takes it back from a carry or an edge return, at the pixel it is on.
    if (this.momentumFrame) {
      cancelAnimationFrame(this.momentumFrame);
      this.momentumFrame = 0;
      this.setMoving(false);
    }
    if (!this.glideFrame) return;
    cancelAnimationFrame(this.glideFrame);
    this.glideFrame = 0;
    this.setMoving(false);
  }
  /**
   * THE CARRY (owner brief, 2026-11-03: "a quick drag release should carry a small amount of momentum,
   * decelerating smoothly"). The release speed (px/ms) keeps moving the raw camera, decaying on a
   * short time constant (`momentumStep`); the map is shown through the same soft edge as the drag,
   * and a carry that runs into an edge is braked hard there and eased back. One viewBox write and one
   * live warp per frame, exactly like a finger's frame. Never during a pinch or under reduced motion.
   */
  private carry(v: { x: number; y: number }, rect: { width: number; height: number }, raw: ViewBox | null): void {
    if (!this.box || !this.panLimits) return;
    this.stopGlide();
    const limits = this.panLimits;
    let speed = { ...v };
    let camera: ViewBox = raw ? [...raw] : rawFor(this.box, limits, this.focus);
    let last = performance.now();
    this.setMoving(true);
    const step = (now: number) => {
      const s = momentumStep(speed, now - last);
      last = now;
      speed = s.v;
      camera = [camera[0] - s.dx / rect.width * camera[2], camera[1] - s.dy / rect.height * camera[3], camera[2], camera[3]];
      // Past an edge the carry is braked hard, so it eases into the give instead of flying through it.
      if (isOutside(camera, limits, this.focus)) speed = { x: speed.x * 0.6, y: speed.y * 0.6 };
      this.box = softPan(camera, limits, this.focus);
      this.applyView(false);
      this.liveWarp();
      if (!s.done && Math.hypot(speed.x, speed.y) >= 0.03) { this.momentumFrame = requestAnimationFrame(step); return; }
      this.momentumFrame = 0;
      if (isOutside(this.box, limits, this.focus)) { this.returnToEdge(); return; }
      this.setMoving(false);
    };
    this.momentumFrame = requestAnimationFrame(step);
  }
  /** A camera left past the edge eases back to it: short, decelerating, no bounce (`EDGE_RETURN_MS`). */
  private returnToEdge(): void {
    if (!this.box || !this.panLimits) return;
    const from: ViewBox = [...this.box];
    const to = hardPan(from, this.panLimits, this.focus);
    if (!interfaceMotionAllowed()) { this.box = to; this.applyView(false); this.settleWarp(); return; }
    const start = performance.now();
    this.setMoving(true);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / EDGE_RETURN_MS);
      const eased = 1 - (1 - t) ** 3;
      this.box = from.map((value, i) => value + (to[i]! - value) * eased) as ViewBox;
      this.applyView(false);
      this.liveWarp();
      if (t < 1) { this.momentumFrame = requestAnimationFrame(step); return; }
      this.momentumFrame = 0;
      this.setMoving(false);
    };
    this.momentumFrame = requestAnimationFrame(step);
  }
  private flyToOwner(ownerId: string) {
    if (!this.world) return;
    if (this.planet) { this.planet.home(homeTile(this.world.claims, ownerId)); return; }
    const centre = ownCentre(this.world.cells, this.world.claims, ownerId);
    if (centre && this.box) {
      // The visible panel is a crop of the shared canvas: land belongs under its focus, not
      // behind the centre of the full screen. Keep the user's existing zoom.
      this.flyTo(centre.x + this.box[2] * (.5-this.focus.fx), centre.y + this.box[3] * (.5-this.focus.fy));
    }
  }

  /** Fly to one tile and pick it: its bar then says whose it is, and offers their profile. */
  private goTo(cellId: string) {
    this.setKeys(false, false);
    if (this.planet) this.planet.home(cellId);
    else if (this.box) {
      const cell = parseWorldCell(cellId);
      if (cell) { const at = cellXY(cell.q, cell.r); this.flyTo(at.x + this.box[2] * (.5 - this.focus.fx), at.y + this.box[3] * (.5 - this.focus.fy)); }
    }
    this.select(cellId, false);
  }

  // ---- THE KEY ROW AND ITS WINDOW lives in ./world/panes.ts; these hand its steps over.
  private setKeys(open: boolean, focus?: boolean) { return this.panes.setKeys(open, focus); }
  private setPane(pane: Pane | null, focus?: boolean) { return this.panes.setPane(pane, focus); }
  private paintPanel() { return this.panes.paintPanel(); }

  /** Re-read achievements (after a change that could move them, or after a transient failure). */
  private async loadAchievements(): Promise<void> {
    const identity = this.identity;
    if (!identity) {
      // A guest never sees the key, and never sees a previous account's remembered list.
      this.achievements = noAchievements(null);
      this.paintPanel();
      return;
    }
    // One read at a time. A poll that arrives while this one is in flight loses nothing: the answer
    // about to land sets (or clears) the retry flag for the next poll.
    if (this.achievementsLoading) return;
    this.achievementsLoading = true;
    let outcome: Parameters<typeof afterAchievementsRead>[1];
    try {
      const views = await this.client.achievements(identity.token);
      if (identity !== this.identity) {
        // The answer belongs to another identity: keep what is on screen and let the next refresh
        // recover. A dropped result must never leave the key hidden for ever. (An answer that lands
        // on the main menu is kept: it is what the Planet shows the moment it opens.)
        outcome = { kind: 'discarded' };
      } else {
        outcome = { kind: 'loaded', playerId: identity.playerId, views };
        if (views.length > 0) this.achievementsReadAt = Date.now();
        // A real answer carries the full set. An EMPTY body is the server's deadline fallback, not
        // a truthful "you have none": never let it overwrite the list remembered on this device.
        if (views.length > 0) rememberAchievements(browserStorage(), identity.playerId, views);
      }
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      const missing = status === 404 || (error as { code?: string } | null)?.code === 'NOT_FOUND';
      if (identity !== this.identity) outcome = { kind: 'discarded' };
      // A server without the route answers 404: hide the key rather than show a broken page.
      else if (missing) outcome = { kind: 'missing', playerId: identity.playerId };
      // A 5xx, a timeout, an offline device: leave the key exactly as it was and retry on the poll.
      else outcome = { kind: 'transient', playerId: identity.playerId };
    } finally {
      this.achievementsLoading = false;
    }
    this.achievements = afterAchievementsRead(this.achievements, outcome);
    // A FAILED READ IS ASKED AGAIN SOON (owner, 2026-11-18: "25 seconds to load the chat?"): at 2 s,
    // then 4 s, then 8 s, before handing over to the 12 s poll. One-shot timers, none while hidden.
    if (this.achievementRetryTimer) { clearTimeout(this.achievementRetryTimer); this.achievementRetryTimer = null; }
    if (outcome.kind === 'loaded' || outcome.kind === 'missing') this.achievementRetries = 0;
    const hidden = () => typeof document !== 'undefined' && document.hidden;
    if (outcome.kind === 'transient' && this.achievementRetries < 3 && this.active && !hidden()) {
      const wait = 2_000 * 2 ** this.achievementRetries++;
      this.achievementRetryTimer = setTimeout(() => {
        this.achievementRetryTimer = null;
        if (this.active && this.identity === identity && !hidden()) void this.loadAchievements();
      }, wait);
    }
    if (outcome.kind === 'loaded' && outcome.views.length > 0) {
      try {
        this.achievementNoteHook?.(outcome.views.filter((view) => view.done).map((view) => view.id));
      } catch {
        /* a toast failure must never block the achievements window */
      }
    }
    this.paintPanel();
  }

  // ---- THE CHALLENGE LAYER lives in ./world/challenges.ts; these hand its steps over.
  private paintFrontier() { return this.challengeLayer.paintFrontier(); }
  private isFrontier(cellId: string): boolean { return this.challengeLayer.isFrontier(cellId); }
  private paintRings() { return this.challengeLayer.paintRings(); }
  private paintSwords() { return this.challengeLayer.paintSwords(); }
  private paintStakes() { return this.challengeLayer.paintStakes(); }
  private settleAutomatically() { return this.challengeLayer.settleAutomatically(); }
  private cueTakeover(moved: readonly Takeover[]) { return this.challengeLayer.cueTakeover(moved); }
  private paintChallenges() { return this.challengeLayer.paintChallenges(); }


  // ---- THE CHALLENGE SHEET lives in ./world/challenge-sheet.ts; these hand its steps over.
  private closeSheet(restoreFocus?: boolean, instant?: boolean) { return this.challengeSheet.closeSheet(restoreFocus, instant); }
  private openSendSheet(cellId: string) { return this.challengeSheet.openSendSheet(cellId); }
  private openChallengeSheet(challenge: WorldChallengeWire) { return this.challengeSheet.openChallengeSheet(challenge); }


  // ---- THE MAP'S GESTURES lives in ./world/map-gestures.ts; these hand its steps over.
  private installPanZoom(svg: SVGSVGElement) { return this.gestures.installPanZoom(svg); }

}

/** What a part of the view (./world/) is lent: see `WorldView.lend`. */
export type WorldLens = ReturnType<WorldView['lend']>;
