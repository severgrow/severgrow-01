// The words the player sees for the other side, in one place (UI polish pass 3). Only text
// the player can read uses these; code names (src/bots/, botVersion, BOT, CSS classes) stay.
import { INVITE_CODE_LENGTH, LINK_CODE_LENGTH } from './invite-code.js';

/** What the other side is called everywhere on the page. */
export const OPPONENT_LABEL = 'Opponent';

const lower = OPPONENT_LABEL.toLowerCase();

/**
 * "a 5" but "an 8": the article before a spoken card, suit or tile strength. Eight, eleven and
 * eighteen, and the suits Ash and Ember, start with a vowel sound.
 */
export const aOrAn = (word: string | number): string =>
  /^(?:[aeiou]|8|1[18](?!\d))/i.test(String(word)) ? `an ${word}` : `a ${word}`;

/** Ready-made phrases built from OPPONENT_LABEL, so the grammar stays right everywhere. */
export const OPP = Object.freeze({
  /** "Opponent" (a label: score bar, chips) */
  label: OPPONENT_LABEL,
  /** "opponent" (before a noun: "an opponent tile") */
  noun: lower,
  /** "Your opponent" (starting a sentence) */
  The: `Your ${lower}`,
  /** "your opponent" (inside a sentence) */
  the: `your ${lower}`,
  /** "Your opponent's" */
  Theirs: `Your ${lower}'s`,
  /** "your opponent's" */
  theirs: `your ${lower}'s`,
  /** "Opponent's" (a label: "Opponent's tile", "Opponent's turn") */
  Label: `${OPPONENT_LABEL}'s`,
});

/** The game's player-facing name. Historical save keys keep their original namespace. */
export const GAME_TITLE = 'Futasaku';

/**
 * The main-menu tagline ("GROW · CONNECT · CONQUER"). The owner removed it from the menu on
 * 2026-10-14: it read as clutter under the wordmark. The words (`ONLINE.tagline`, below) and the
 * `.tagline` styling are kept, so bringing it back is a ONE-LINE change — flip this to `true`.
 * Nothing else needs to change: the menu markup carries no tagline and no hidden placeholder, and
 * `web/src/main.ts` rebuilds the element in its old slot (wordmark → buttons) when this is true.
 * See `docs/DECISIONS.md`.
 */
export const SHOW_MENU_TAGLINE = false;

/**
 * The hint shown when a typed invite code is malformed. Built from the ONE invite-code length
 * (`src/invite-code.ts`, re-exported by the server as `inviteCodeLength`), so the copy can never
 * drift from the codes the server actually generates. The parameter defaults to the real length;
 * tests pass an explicit value to prove the wording tracks the number.
 */
export const inviteCodeFormatHint = (length: number = INVITE_CODE_LENGTH): string => `Enter the ${length} characters.`;

/**
 * The Settings hint for the device link code ("Use my matches on another browser"). Built from the
 * ONE link-code length (`src/invite-code.ts`, re-exported by the server as `linkCodeLength`), so the
 * copy can never drift from the codes the server actually generates. A link code is longer than a
 * match invite code on purpose: redeeming it mints a new token for another player (account
 * takeover), so it must never inherit the short invite length. The parameter defaults to the real
 * length; tests pass an explicit value to prove the wording tracks the number.
 */
export const linkCodeHelpText = (length: number = LINK_CODE_LENGTH): string =>
  `Creates a one-time ${length}-character code (10 minutes). It never moves your existing token.`;

/** Online Duels (FUTASAKU 0.5) — every lobby / menu word the player reads. */
export const ONLINE = Object.freeze({
  brand: 'FUTASAKU',
  tagline: 'GROW · CONNECT · CONQUER',
  playOnline: 'Play online',
  /** The Play online key's spoken name while matches wait (the visible words never change). */
  menuYourMoveName: (n: number) => `Play online. ${n} ${n === 1 ? 'match' : 'matches'} waiting for your move`,
  /** On the menu's PLAY key, while one waits (owner's plan, 2027-01-01): true, and nothing more. */
  menuYourMove: 'Your move',
  menuYourMoveTitle: (n: number) => `${n} ${n === 1 ? 'match waits' : 'matches wait'} for your move`,
  playOffline: 'Play offline',
  pageTitleBase: 'FUTASAKU',
  connectionOffline: 'Offline',
  connectionReconnecting: 'Reconnecting',
  hubTitle: 'Play online',
  // The shared Territory: one tile per won duel, the same map for everyone. Read as "Territory"
  // everywhere (owner, 2026-10-16); the field names stay `world*` for compatibility. The screen
  // title is uppercased by CSS, so these store the mixed-case form, never TERRITORY.
  worldMap: 'Planet',
  worldTitle: 'Planet',
  worldLoading: 'Reading the map',
  worldEmpty: 'No tiles yet. Win a duel to place the first one.',
  worldHeld: (filled: number, cells: number) => `${filled} of ${cells} tiles grown`,
  worldError: 'Could not read the map. Try again.',
  // The same two states on the Planet's dot display (owner, 2026-12-13): short words the display can
  // draw. The sentences above stay as the text a screen reader hears.
  worldLedLoading: 'SCANNING',
  worldLedError: 'NO MAP',
  worldRetry: 'Try again',
  worldRanking: 'Ranking',
  /** The window says what its key says (2026-12-22: the key read DUELS and the window Challenges). */
  worldChallenges: 'Duels',
  worldCurrent: 'Current',
  worldHistory: 'History',
  worldNoChallenges: 'No open duels.',
  worldNoHistory: 'No past duels yet.',
  worldMenu: 'Planet menu',
  /**
   * THE KEYS' CAPTIONS (owner, 2026-12-17: the full names hung on two staggered lines and "that
   * doesn't look good"). One short word under each Planet key, all on one line; the key's full name
   * above stays what a screen reader says and what the pointer's title shows.
   */
  worldKeyRanking: 'Ranking',
  worldKeyChallenges: 'Duels',
  worldKeyAchievements: 'Medals',
  worldKeySkins: 'Skins',
  worldKeyChat: 'Chat',
  /**
   * SKINS (owner, 2026-12-31: one skin for the Planet and the game). `worldSkin*` are the picker's own copy, kept
   * beside the others so a test can prove the labels without reaching into the DOM.
   */
  worldSkins: 'Skins',
  /** The server did not take a planet skin: the land goes back to what it wore. */
  worldSkinNotSaved: (name: string) => `Not saved. You still wear ${name}.`,
  /** A locked set's small line: the campaign level that gives it, or the shop that will sell it. */
  worldSkinAtLevel: (level: number) => `Level ${level}`,
  worldSkinSoon: 'Coming soon',
  worldSkinLocked: 'Sign in to choose a skin.',
  worldSkinsUnavailable: 'Skins are unavailable in this build.',
  /** Territory chat (owner, 2026-10-28): one shared channel, newest 30 messages. */
  worldChat: 'Global chat',
  worldChatLoading: 'Connecting…',
  worldChatPlaceholder: 'Say something',
  worldChatSend: 'Send',
  worldChatEmpty: 'No messages yet. Say hello.',
  /** A picked message's keys to the person who wrote it (they hold land on the Planet). */
  worldChatLand: 'Land',
  worldChatProfile: 'Profile',
  worldChatLandOf: (name: string) => `See ${name}'s land`,
  worldChatProfileOf: (name: string) => `See ${name}'s profile`,
  worldChatBlock: 'Block',
  worldChatBlockConfirm: 'Confirm block',
  worldChatReport: 'Report',
  worldChatReported: 'Reported. Thank you.',
  worldChatRetry: 'Retry',
  worldChatFailed: 'Could not send. Try again.',
  worldChatSlow: 'Slow down a little.',
  worldChatOffline: 'Chat is not reachable right now.',
  worldChatPaused: 'Global chat is paused for now.',
  /** Your standing, at the top of the ranking (owner, 2026-10-28: "addictive, satisfying"). */
  worldPlace: (rank: number, players: number) => `#${rank} of ${players}`,
  worldSell: (price: number) => `Sell this tile · +${price}`,
  worldSellConfirm: 'Confirm sell',
  /** The sell key's own words (owner, 2026-11-04: a word, not an icon). */
  worldSellKey: (price: number) => `SELL · +${price}`,
  worldSellKeyArmed: 'TAP TO SELL',
  /** A tile nobody holds (owner, 2026-11-04: "'Free tile' sounds like you can take it for free"). */
  /** `currency` is the economy's own word (web/src/online/seed-icon.ts SEEDS_WORD): this file stays free of it. */
  worldUnclaimed: (cost: number, currency: string) => `EMPTY · ${cost} ${currency.toUpperCase()} TO GROW`,
  worldUnclaimedShort: (cost: number, currency: string) => `EMPTY · NEEDS ${cost} ${currency.toUpperCase()}`,
  worldUnclaimedFar: 'EMPTY · TOO FAR FOR NOW',
  /** The tile bar's icon keys (owner, 2026-11-01: actions are icons, not text). The visible text is
   *  gone, so these words are the keys' SPOKEN labels and titles — the label is not extra, it is
   *  the replacement. */
  worldGrowKey: 'Grow a tile',
  worldGrowConfirm: 'Confirm grow',
  /** Guest on an unclaimed tile (owner, 2026-11-08): Seeds pay to guests; growing needs an account. */
  worldSignInToGrow: 'SIGN IN TO GROW',
  worldSignInKey: 'Sign in',
  worldSeeProfile: 'See profile',
  /** What happened to your land since the last visit: one short line at the map's foot (world/news.ts). */
  worldNewsLost: (name: string) => `${name} took your tile`,
  worldNewsLostMany: (n: number) => `You lost ${n} tiles`,
  worldNewsPassed: (name: string) => `${name} passed you`,
  worldNewsPassedMany: (n: number) => `${n} players passed you`,
  worldNewsNeighbour: (name: string) => `${name} grew next to you`,
  worldNewsNeighbourMany: (n: number) => `${n} players grew next to you`,
  worldNewsClimbed: (rank: number) => `You are now #${rank}`,
  /** The key beside that line: it flies to the tile and picks it. */
  worldNewsShow: 'Show me',
  worldGrowing: 'Growing…',
  worldSelling: 'Selling…',
  worldSellBusy: 'This tile is in a challenge. Sell it when that is over.',
  worldSellFailed: 'That tile was not sold. Nothing was taken.',
  worldSellNoAnswer: 'No answer. The map shows whether it was sold.',
  worldGrowNoAnswer: 'No answer. Try again: you only pay once.',
  worldConnectedTiles: (n: number) => `${n} CONNECTED ${n === 1 ? 'TILE' : 'TILES'}`,
  worldMe: 'YOU',
  /** the Seeds invitation card's button that opens the Territory (uppercase, like its LATER sibling) */
  worldInviteOpen: 'OPEN THE PLANET',
  /** the invitation card's quiet dismiss key (uppercase sibling of worldInviteOpen) */
  worldInviteLater: 'LATER',
  /** one line under the balance on the Seeds invitation card */
  worldInviteBody: 'Grow your first tile on the Planet.',
  findOpponent: 'Find opponent',
  // No baked-in dots: the UI appends the SHARED animated ellipsis (web/src/online/live/wait-dots.ts).
  findOpponentLooking: 'Searching',
  findOpponentHint: 'You play the next person who taps this too.',
  /** Find-opponent states (punchy copy standard). */
  searchTitle: 'Finding an opponent',
  searchBody: "Play while we search. We'll let you know when someone joins.",
  /** Find-opponent tiers (owner, 2026-11-12): the first seconds look for players who are here now. */
  searchLiveBody: 'Looking for players online right now.',
  /** No live player and nothing else waiting: the search is an open game anyone can join. */
  searchOpenBody: 'Your game is open. The next player to search joins you.',
  searchParkedTitle: 'Finding an opponent',
  /** Owner, 2026-11-08: name the practice match and the player's own level, and say a real opponent still connects. */
  searchParkedBody: (_level: number | null) =>
    "Play while we search. We'll let you know when someone joins.",
  searchPlayComputer: 'Practice match',
  searchPlayLevel: (level: number) => `Level ${level}`,
  searchInviteFriend: 'Invite a friend',
  searchKeepWaiting: 'Keep searching',
  /** Shown on the board, between the menu and the logo, while that offline game waits. */
  searchLooking: 'Looking for opponent',
  searchStop: 'Stop searching',
  searchCancelled: 'Search stopped',
  searchStatusSr: 'Searching for an opponent.',
  /** Matched while away / while playing the computer. */
  matchedTitle: 'Opponent found',
  matchedBody: 'Your duel is ready.',
  matchedPlayNow: 'Play now',
  matchedLater: 'Later',
  matchedNotice: 'Opponent found.',
  /** Timeout grace (owner rule: one grace per player per match). */
  graceYourWarning: 'Time ran out - one more chance',
  graceYouUsed: 'Your extra chance is used',
  graceOpponentUsed: 'Opponent used their extra chance',
  /** The disclosure label carries the count: "Your matches (3)". */
  yourMatchesCount: (count: number) => `Your matches (${count})`,
  /** The red badge's spoken name. Never a bare "!" — screen readers hear the sentence. */
  matchesWaitingOne: '1 match waiting for your move',
  matchesWaitingMany: (count: number) => `${count} matches waiting for your move`,
  /** What it does, in a ten-year-old's words (owner, 2026-12-31): it was "Create a duel". */
  create: 'Play a friend',
  join: 'Join with a code',
  joinTitle: 'Join a friend',
  joinPrompt: 'Enter the invite code',
  /** a greyed example in the empty code box, as long as a real code (polish, 2026-12-15) */
  joinPlaceholder: `e.g. ${'K7Q2MX8R'.slice(0, INVITE_CODE_LENGTH)}`,
  joinConfirmUnknown: 'Join this game?',
  joinSubmit: 'Join',
  cancel: 'Cancel',
  share: 'Share invite',
  copyLink: 'Copy link',
  copied: 'Link copied',
  /** On the copy button itself, not only in the notice line (owner, 2026-11-20). */
  copiedKey: 'Copied',
  /** The invite code is a tappable fallback: a hint under it, and the tap confirmation. */
  codeTapCopy: 'Tap to copy',
  codeCopied: 'Code copied',
  waitingTitle: 'Waiting for a friend',
  /** A standard duel's mutual rematch: the first to press waits here for the other's press. */
  rematchWaitingTitle: 'Waiting for their rematch',
  /** Your matches, a finished row (owner, 2026-11-09: "challenge this player again"). */
  rowRematchKey: (name: string) => `Challenge ${name} again`,
  rowRematchAccept: (name: string) => `${name} wants a rematch. Challenge ${name} again`,
  rowReplayKey: (name: string) => `Watch the replay against ${name}`,
  /** The question before a challenge-again (owner's words, 2026-11-10). */
  rematchConfirm: (name: string) => `You want to challenge ${name} again?`,
  rematchConfirmYes: 'Challenge',
  rematchConfirmNo: 'Not now',
  rowWon: 'Won',
  rowLost: 'Lost',
  rowDraw: 'Draw',
  rematchWaitingBody: 'The new game starts the moment they press Rematch too.',
  waitingBody: 'Send the link. The game opens when they join.',
  waitingExpiry: 'Invite expires in 48 hours.',
  waitingInviteHint: 'Waiting for a friend to join',
  cancelMatch: 'Cancel match',
  cancelMatchConfirm: 'Cancel this duel? The invite link stops working.',
  shareInvite: (link: string) => `Join my FUTASAKU duel: ${link}`,
  opponentFallback: 'Friend',
  statusYourTurn: 'Your turn',
  statusTheirTurn: "Opponent's turn",
  /** Your matches' state column: the same meaning in a word that fits the grid (owner, 2026-11-11). */
  rowTheirTurn: 'Their turn',
  /** Shown only if a move is attempted while the opponent's turn is still replaying. */
  statusRevealWait: 'Watching their turn play out',
  statusWaitingFriend: 'Waiting',
  statusActive: 'In play',
  statusFinished: 'Finished',
  warnLastTwoHours: 'Less than 2 hours left',
  emptyMatches: 'No matches yet.',
  storageNote:
    'Guest matches live on this device. Sign in to keep them on every device.',
  /**
   * Shown once when a rejected token forced a fresh guest on this device. Honest, not alarming:
   * the old identity (and its matches) is gone, so the player knows why their list is empty.
   */
  identityReset: 'Your sign-in was reset. Earlier matches are gone.',
  linkCodeHelp: linkCodeHelpText(),
  linkCodeMake: 'Make a link code',
  linkCodeDone: (code: string) => `Code ${code} - enter it on the other browser.`,
  openDuelSoon: 'Duel screen opens in the next update.',
  errBadOrExpired: 'That code is wrong or has expired.',
  errCodeFormat: inviteCodeFormatHint(),
  errLinkBroken: 'Link looks broken. Enter the code.',
  errFull: 'That duel is already full.',
  errAlreadyJoined: 'You are already in that duel.',
  errTooMany: 'Too many open duels. Finish or cancel one first.',
  errRateLimited: 'Too many tries. Wait a moment and try again.',
  // A duel that was already over. Distinct from errBadOrExpired, which says the CODE was wrong -
  // here the code was fine and the game had already ended, which is what a tester sees when two
  // people finish and one taps the code again.
  errFinished: 'That duel has already finished.',
  // The server is briefly unable to reach its database (`DB_UNAVAILABLE`). Truthful, and calm - the
  // retry genuinely works. It used to fall through to errGeneric, which reads as "the app is broken".
  // NOT `errBusy`: that one already exists above and means the PLAYER is busy, a different thing.
  errDbBusy: 'The server is busy. Try again in a moment.',
  errClientTooOld: 'Reload to update FUTASAKU.',
  errGeneric: 'Something went wrong. Try again.',
  /** The server gave no answer a player could read: a dead connection, or a gateway's bare status. */
  errNoAnswer: 'The server did not answer. Try again in a moment.',
  /** Play online with no network at all (2026-12-16): says so, and that it comes back by itself. */
  hubOffline: 'You are offline. FUTASAKU reconnects by itself.',
  /** Play online while the server is silent: the hub asks again on its own every few seconds. */
  hubRetrying: 'The server did not answer. Trying again.',
  errStorage: 'This browser blocked storage. Online matches cannot be kept here.',
  /** Score bar: the same two words offline and online read (You : Opponent). */
  scoreYou: 'You',
  scoreOpponent: OPPONENT_LABEL,
  /** Presence words — always beside the dot, never colour alone. */
  presenceOnline: 'Online',
  presenceAway: 'Away',
  presenceUnknown: 'Unknown',
  /** End-of-game screen: the small context line under the title (never a repeat of the reason). */
  finishSubFallback: 'Online duel',
  finishSubOpponent: (name: string) => `vs ${name}`,
  /**
   * The standard (async) finish screen's FIRST, primary action: a fresh invite to the same friend
   * on the existing invite/share screen. Same word as the live end window's rematch (`LIVE.rematch`)
   * so the two flows read the same from the player's seat.
   */
  rematch: 'Rematch',
  backToMatches: 'Back to matches',
  /** The planet card's half-width key back to the matches (owner, 2026-12-04: the long words wrapped
   *  at 320px). Its spoken label stays `backToMatches`. */
  matchesKey: 'Matches',
  menuButton: 'Menu',
  shareSaved: 'Saved',
  /** The one confirm before resigning. */
  resignConfirm: 'Resign this duel?',
  /** A finished match whose reason the client does not know. */
  finishedFallback: 'Finished',
  /** Mid-match deadline urgency — shown only when it matters: amber ≤2h, red ≤15m. */
  urgencyAmber: 'Less than 2 hours left',
  urgencyRed: 'Less than 15 minutes left',
  urgencyAmberSr: 'Less than 2 hours left on this turn.',
  urgencyRedSr: 'Less than 15 minutes left on this turn.',
  /** Driver / session messages the player can read (one home, like every other word). */
  errBusy: 'Busy',
  errDrawOnly: 'Only a Draw commits immediately.',
  errThrowShape: 'Throw must be EndAct or Discard.',
  errTurnFailed: "That turn didn't go through. Your cards are back.",
  errMoveIllegal: 'That move is not legal right now.',
  errDrawFailed: 'Draw failed.',
  errResignFailed: 'Resign failed.',
});

/** The pause faceplate (owner direction, 2026-10-22). One set of words for both the offline pause
 *  and the online match menu: a pause SUSPENDS a match; a match menu is still a live duel. The words
 *  here are deliberately small and literal — no "quit", no "exit", no implied frozen clock. */
export const PAUSE = Object.freeze({
  /** Offline heading: the game quietly suspended itself. */
  title: 'Paused',
  /** Online heading: a menu over a match that is still running. */
  matchTitle: 'Match menu',
  /** The one dominant offline action. */
  resume: 'Resume',
  /** The one dominant online action: the match has not gone anywhere. */
  returnToMatch: 'Return to match',
  /** The secondary key's specific words; main.ts picks one by mode. */
  restartLevel: 'Restart level',
  restartMatch: 'Restart match',
  restartLevelTitle: 'Restart this level?',
  restartMatchTitle: 'Restart this match?',
  restartLevelBody: 'You start this level again from the beginning.',
  restartMatchBody: 'A fresh deal, same difficulty. This game is lost.',
  keepPlaying: 'Keep playing',
  mainMenu: 'Main menu',
  /** The compact turn-history helper (the reference's own title is HELP.howToTitle). */
  history: 'What happened',
  /** …and before there is a move to tell (a saved match opened again starts its list anew). */
  historyEmpty: 'Moves show here',
  /** The words under the pause panel's icon tools (their spoken labels are the full names). */
  howToShort: 'Rules',
  historyShort: 'History',
  practiceMode: 'Practice',
  duelMode: 'Duel',
  /** Online only: a truthful note over a match that is still live while the menu is open. */
  clockRuns: 'The match clock keeps running.',
});

/**
 * The online duel header lane — the ONE place the strip's short words live (owner's cleanup,
 * 2026-10-14). The lane is a single fixed-height row that must never wrap or reach the board, so
 * these strings are deliberately tiny: aim for 24 characters or fewer, hard cap `HEADER_MAX`.
 *
 * ONE message is shown at a time. `HEADER_PRIORITY` (highest first) decides which source owns the
 * lane; `HEADER_SOURCE` places each word. The live clock is the `clock` source (its text is the
 * digit clock, not a word, so it is built by the UI, not listed here).
 */
export const HEADER_MAX = 32;

export const HEADER = Object.freeze({
  /** A pressing danger/timeout line — outranks everything. */
  timeout: "Time's up",
  graceWarning: 'One more chance',
  /** Whose turn it is (the established two-phone words, all inside the 24-char target). */
  yourTurn: 'Your turn',
  theirTurn: "Opponent's turn",
  replaying: 'Replaying their turn',
  finished: 'Finished',
  /** The presence/opponent line. */
  opponentAway: 'Opponent away',
  opponentHere: 'Opponent here',
  waiting: 'Waiting',
  /** Nothing pressing to say. */
  idle: 'In play',
});

export type HeaderKey = keyof typeof HEADER;

/** Highest priority first: the first source with something to say owns the lane. */
export const HEADER_PRIORITY = Object.freeze(['danger', 'turn', 'presence', 'idle'] as const);
export type HeaderSource = (typeof HEADER_PRIORITY)[number];

/** Which slot in `HEADER_PRIORITY` each header word belongs to. */
export const HEADER_SOURCE: Readonly<Record<HeaderKey, HeaderSource>> = Object.freeze({
  timeout: 'danger',
  graceWarning: 'danger',
  yourTurn: 'turn',
  theirTurn: 'turn',
  replaying: 'turn',
  finished: 'turn',
  opponentAway: 'presence',
  opponentHere: 'presence',
  waiting: 'presence',
  idle: 'idle',
});

/** The one accessor the header lane uses to get a word. */
export const headerText = (key: HeaderKey): string => HEADER[key];

/**
 * The end-of-game screen in ONE place, so offline and online say the same thing. Reasons are
 * perspective-aware: "you" is always the player reading the screen. The three outcome titles
 * (`won` / `lost` / `draw`) are the product's fixed names and are never renamed.
 */
export const RESULT = Object.freeze({
  /** Outcome titles — the same three offline and online. */
  won: 'You won',
  lost: 'You lost',
  draw: 'A draw',
  /** The finish card's board window (owner, 2026-11-12): its name, in the planet window's own head. */
  finalBoard: 'Final board',
  /** The practice result's second line: "Practice match · Medium" (never the opponent's 1-9 level). */
  practice: (difficulty: string) => `Practice match · ${difficulty}`,
  /** Why the game ended. */
  doubleStrangle: 'Both homes were surrounded at once.',
  strangleWon: `You surrounded ${OPP.theirs} home.`,
  strangleLost: `${OPP.The} surrounded your home.`,
  knockAheadWon: 'You knocked and stayed ahead.',
  knockAheadLost: `${OPP.The} knocked and stayed ahead.`,
  knockUndercutWon: 'You knocked but did not finish ahead.',
  knockUndercutLost: `${OPP.The} knocked and you held on.`,
  turnLimit: "Time's up: 30 turns each. The higher score wins.",
  deckEnd: 'The cards ran out. The higher score wins.',
  /** Appended when the raw scores were level and tile strength decided it. */
  decidedByStrength: ' Scores were level; higher total tile strength decided it.',
  /** Appended when scores and tile strength both matched — a true draw. */
  trueDraw: ' Scores and tile strengths matched - a true draw.',
  /** Online-only endings, still from the reader's point of view. */
  timeoutWon: `${OPP.The} ran out of time.`,
  timeoutLost: 'You ran out of time.',
  resignedWon: `${OPP.The} resigned.`,
  resignedLost: 'You resigned.',
  /** The breakdown line under the final score: "You: 12 tiles (3 on gold) · Opponent: 9 tiles". */
  breakdown: (mine: string, theirs: string) => `You: ${mine} · ${OPP.label}: ${theirs}`,
  /** The share button (offline and online alike). */
  share: 'Share',
  /**
   * The finish card's ONE disclosure (owner direction, 2026-10-16: "way shorter… no scrolling").
   * The result, its one reason and a way forward stay on the card; the detail lines and the extra
   * actions live behind this one word, so every mode fits one phone screen.
   */
  more: 'More',
  /** The same disclosure once it is open. */
  less: 'Less',
  /** The quiet way out of an offline result. (An online result uses `ONLINE.menuButton`.) */
  backToMenu: 'Back to menu',
  /**
   * THE FOUR KEYS (owner brief, 2026-11-11). The card leads with the one forward action, and the
   * result's details live one tap away in their own window: this is that window's key.
   */
  details: 'Result',
  /**
   * THE PLANET PANE on the card: the resting hint, and its one-off states. The owner's words
   * (2026-11-11: "Tap a tile") — the richer owner/value line belongs to the tile bar, not to the
   * resting hint. The word for the currency is NOT here (src/strings.ts stays free of it); the pane
   * takes those lines from web/src/online/seed-icon.ts, beside every other Seeds line.
   */
  planetHint: 'Tap a tile',
  planetLoading: 'Finding your place in the world…',
  planetUnavailable: 'The world could not load right now.',
  planetRetry: 'Try again',
});

/**
 * THE DOUBLE HARVEST (surprise brief, 2026-10-29): the one-sentence alternative for the finish
 * card's stamp. It names the two joined masses, how they meet, and whether a home was sealed — the
 * figure's picture in words, so the stamp never carries meaning by colour alone.
 */
export const HARVEST = Object.freeze({
  tiles: (n: number) => `${n} ${n === 1 ? 'tile' : 'tiles'}`,
  sentence: (mine: number, theirs: number, touching: number, cutOff: number, sealed: 'your' | 'their' | null) => {
    const parts = [`Your network, ${HARVEST.tiles(mine)}.`, `Theirs, ${theirs}.`];
    if (cutOff > 0) parts.push(`${HARVEST.tiles(cutOff)} cut off.`);
    parts.push(touching === 0 ? 'No sides touch.' : touching === 1 ? '1 side touches.' : `${touching} sides touch.`);
    if (sealed) parts.push(`${sealed === 'your' ? 'Your' : 'Their'} home is sealed.`);
    return parts.join(' ');
  },
});

/**
 * THE REPLAY (owner brief, 2026-10-25): "at the end of every game you are able to see a replay of
 * the whole match … only the board and the logo … make it clear when the turn switches and which
 * player was going."
 */
const TO_MOVE = 'to move';
export const REPLAY = Object.freeze({
  /** The finish card's control. */
  watch: 'Watch replay',
  /** The replay screen's own name (its accessible label). */
  title: 'Replay',
  /** The offline player's name on a replay: the same word the finish card uses. */
  you: 'You',
  /** The tail of the turn line; the player's name is set in the seat's own ink beside it. */
  moveSuffix: TO_MOVE,
  /** Whose turn it is, as one quiet line. */
  toMove: (name: string) => `${name} ${TO_MOVE}`,
  /** Restart from the first move. */
  again: 'Replay again',
  /** Leave the replay and come back to the finish card. */
  close: 'Close',
  /** What a screen reader hears for the scrub bar. */
  scrub: 'Replay position',
  /** The footer's one share key: it makes the replay's video and opens the share sheet. */
  share: 'Share replay',
  /** While recording: "Recording 12s / 50s" — the replay's own length, not the file's size. */
  recording: (done: string, total: string) => `Recording ${done} / ${total}`,
  /** The way out of a recording that is already running. */
  cancel: 'Cancel',
  /** The recording is done and being handed to the phone (share sheet, else a download). */
  videoReady: 'Preparing the video…',
  /** What the player sees when the file has gone through the share sheet. */
  videoShared: 'Video shared',
  videoSendFailed: 'Could not send the video. Try again or save it.',
  /** What the player sees when the file went to their downloads. */
  videoSaved: 'Video saved',
  /** Said plainly when this browser cannot record, or the encoder stopped. */
  videoFailed: 'Could not make the video',
  /** The fast export (the phone's own encoder): "Making video 40%". */
  making: (percent: number) => `Making video ${percent}%`,
  /** The file is ready and waiting for a tap (a phone only opens its share sheet from a tap). */
  videoDone: 'Video ready',
  /** The key that hands the finished file to the phone's share sheet. */
  shareVideo: 'Share',
  /** The key that saves the finished file to the device instead. */
  saveVideo: 'Save',
  /** The notch on the scrub bar at the play that turned the match. */
  turningPoint: 'Turning point',
  /** The notch's own name, with the honest count of tiles the cut took. */
  turningPointLabel: (tiles: number) => `Turning point · ${tiles} tile${tiles === 1 ? '' : 's'}`,
  /** The video's one line under the address: what the game is, in its own words (the site's own). */
  tagline: 'Small board. Big decisions.',
  /** The wordmark on the poster and the video (the only brand words the image carries): the address. */
  mark: 'FUTASAKU.COM',
  /** The replay's signature under the mark (owner, 2026-10-26: "an elegant place to place futasaku.com"). */
  site: 'futasaku.com',
  /** A biggest-moment mark on the scrub bar: who made the play and what it did, in plain words. */
  /** What a moment did, for its caption over the board (the name is set beside it, in its ink). */
  momentWhat: (cut: number, swing: number): string =>
    cut > 0 ? `cut ${cut} tile${cut === 1 ? '' : 's'}` : `${swing}-point swing`,
  momentLabel: (name: string, cut: number, swing: number): string =>
    cut > 0
      ? `${name} cut ${cut} tile${cut === 1 ? '' : 's'}`
      : `${name} · ${swing} point swing`,
  /** The online match list's word for a finished duel's row. */
  pastRow: 'Watch replay',
  /** Shown when a stored replay cannot be loaded (an old match, a lost connection). */
  unavailable: 'That replay is not available.',
  loading: 'Loading replay…',
});

/**
 * The words for the one-card Grow. Code still uses action `Sprout`; players read Grow.
 */
export type MoveWords = {
  Name: string;
  name: string;
  /** the How to play sentence (HTML) */
  howto: string;
  /** the Strengthen example in How to play (HTML) */
  strengthenExample: string;
  /** the Grow-step hint when nothing is picked */
  tapHint: string;
  /** the note in the moves row */
  pick: string;
  /** the small link that skips the move, and its tooltip */
  skip: string;
  skipTitle: string;
  /** "Practice game: ..." under a win */
  practice: string;
  /** coach lines */
  coachTip: (combo: string) => string;
  coachWhy: (combo: string) => string;
  bullet: string;
  /** log lines */
  youDid: (hex: string) => string;
  oppDid: (card: string, hex: string) => string;
  /** the move list */
  suggest: (hex: string, card: string) => string;
};

export const SPROUT: Readonly<MoveWords> = Object.freeze({
  Name: 'Grow',
  name: 'grow',
  howto: ' Once per turn you can <b>Grow</b> one tile with any single card.',
  strengthenExample: `<i>Example: your 5 sits next to ${OPP.the}; Grow a 9 on it and it becomes a 9.</i>`,
  tapHint: 'Tap a card to Grow it',
  pick: 'Pick a card to Grow',
  skip: 'Skip Grow',
  skipTitle: 'Skip the Grow and throw a card',
  practice: 'Practice game: no Grow this time.',
  coachTip: (combo: string) => `Grow: one card, one tile. Handy when you have no ${combo}.`,
  coachWhy: (combo: string) => `A Grow places one tile with a single card, so your ${combo} cards stay in your hand.`,
  bullet: 'No combo? Grow one card as one tile.',
  youDid: (hex: string) => `You grew one tile at ${hex}`,
  oppDid: (card: string, hex: string) => `${OPP.The} grew ${aOrAn(card)} at ${hex}`,
  suggest: (hex: string, card: string) => `Grow one tile at ${hex} with the ${card}`,
});


/** The turn pill's clock: "12 turns left", "Last turn". */
export const turnsLeftText = (n: number) => (n <= 1 ? 'Last turn' : `${n} turns left`);

/**
 * The two piles on the board, named the way the tutorial names them: "Draw pile", "Throw pile"
 * (the recorded word list in docs/DECISIONS.md). One source of truth for the pile's label and its
 * accessible name; the pre-render labels in web/index.html mirror `draw`/`discard`.
 * In the Futa04 skin the visible label is hidden, so `draw` is mostly what a screen reader and a
 * long-press tooltip say. `lastCard` is the deck's own clock label, not a pile name.
 */
export const PILES = Object.freeze({
  draw: 'Draw pile',
  discard: 'Throw pile',
  lastCard: 'Last card',
});

/** v0.7: the two homes. Code says "root"; the player reads "home", "your tree", "opponent's volcano". */
/** Step 7: the first-run welcome card on the main menu. */
export const WELCOME = Object.freeze({
  title: `Welcome to ${GAME_TITLE}`,
  steps: Object.freeze([
    Object.freeze({ icon: 'deck', name: 'Draw', text: 'Take a card from the Draw pile or the Throw pile.' }),
    Object.freeze({ icon: 'sprout', name: 'Grow', text: 'Play cards to grow tiles. Matching cards bloom into several.' }),
    Object.freeze({ icon: 'throw', name: 'Throw', text: 'Throw one card to end your turn.' }),
  ]),
  goal: "Keep everything joined to your home, and cut your opponent's links.",
  tutorial: 'New here? The <b>tutorial</b> takes about 4 minutes, with a glow showing where to tap.',
});

export const HOME = Object.freeze({
  word: 'home',
  Word: 'Home',
  /** the tile card and captions */
  mine: 'Your tree',
  theirs: `${OPPONENT_LABEL}'s volcano`,
  danger: 'Home in danger',
  cutOff: 'Tiles cut off from your home wither',
  surround: `Surround ${OPP.theirs} home to win at once`,
  /** the tile card when a home is tapped: how many of its REAL sides are taken (a corner home has
   *  fewer than six, so "all 6" would be a lie there) */
  tapMine: (taken: number, open: number) => `Your home: everything you own must stay connected to it. ${taken} of ${open} sides taken.`,
  tapTheirs: (taken: number, open: number) => `Take every side of this home to win at once. ${taken} of ${open} taken.`,
  /** the Strangle captions */
  mineSurrounded: 'Your tree is surrounded!',
  theirsSurrounded: `${OPPONENT_LABEL}'s volcano is surrounded!`,
});

/** v0.7: the only combo, "Bloom", in one place. */
export const BLOOM = Object.freeze({
  Name: 'Bloom',
  name: 'bloom',
  /** the move button: "Bloom 3 tiles" / "Bloom 4 tiles" */
  button: (n: number) => `Bloom ${n} tiles`,
  /** the one button that opens the list when there are several ways to bloom */
  choices: (n: number) => `${n} ways`,
  /** when the group is longer than the bloom: "Bloom 3 tiles, keep the other" */
  buttonKeep: (n: number, kept: number) => `Bloom ${n} tiles, keep the ${kept === 1 ? 'other' : `other ${kept}`}`,
  /** How to play (HTML) */
  howto:
    ' On your Grow turn you may also <b>bloom</b> (optional add-on): 3 to 6 cards that go together - the same number, in any suits (a set), or numbers in a row in one suit (a run). They grow that many tiles in any shape, as long as one touches your tiles. Each tile keeps its card\'s number.',
  /** the general hint */
  hint: 'Bloom on Grow: a set or a run of 3 to 6 cards.',
  /** why a held group cannot bloom right now */
  tooFew: (n: number) => `No room to bloom ${n}`,
  /** the move list and the log */
  suggest: (n: number, hexes: string) => `Bloom ${n} tiles at ${hexes}`,
  youDid: (n: number) => `You bloomed ${n} tiles`,
  oppDid: (n: number) => `${OPP.The} bloomed ${n} tiles`,
  /**
   * A tap on a hex that cannot be painted next: the shape does not change, so say WHY (the same
   * words the desktop paint machine already uses) instead of leaving the finger with no answer.
   * The two-phone playtest read that silence as "Bloom does not work on this phone".
   */
  nextHint: 'Choose a glowing hex',
});

/** Player-facing Bomb words. Engine actions stay `PlayFruit` for compatibility. */
export const FRUIT = Object.freeze({
  /** "Bomb" */
  card: 'Bomb',
  /** "Bombs" */
  cards: 'Bombs',
  /** the small print on the card face */
  print: 'Bomb',
  /** the one-time tip (re-openable from How to play) */
  tip: `Bombs: play one on an ${lower} tile that touches yours to remove it, even a 9.`,
  /** How to play (HTML) */
  howto: ` <b>Bombs</b> (4 in the Draw pile) have no number. In your Grow step, play one on an ${lower} tile that touches yours (your home counts): that tile is removed, even a 9, and anything that hung on it is cut off. A Bomb uses your Grow for the turn (one Grow or one Bomb per turn; Bloom and Blast are still fine). It never makes a numbered combo; you can throw it, and then ${OPP.the} can take it.`,
  /** first time a Bomb is picked */
  anyStrength: 'Any strength, even a 9',
  /** the hint while a Bomb is picked */
  tapTarget: `Tap a lit ${lower} tile`,
  /** the shortcut on an opponent tile's card */
  use: 'Use Bomb',
  /** the shortcut's note on a top-rank tile */
  topRank: 'No combo can overgrow this. A Bomb can.',
  /** why a held Bomb has nothing to do */
  noTarget: `No ${lower} tile by yours`,
  notNow: 'Play it in your Grow step.',
  /** a Bomb uses the turn's Grow */
  used: 'Bomb is back next turn',
  /** the Grow step's first hint when a Bomb is playable */
  orSprout: 'Grow, or play a Bomb',
  /** the burst banner */
  banner: 'Boom!',
  /** a move, in plain words */
  suggest: (hex: string, strength: number) => `Use a Bomb on ${OPP.theirs} ${strength} at ${hex}`,
  youDid: (hex: string, strength: number) => `You used a Bomb on ${OPP.theirs} ${strength} at ${hex}`,
  oppDid: (strength: number) => `${OPPONENT_LABEL} used a Bomb on your ${strength}`,
  oppTook: `${OPPONENT_LABEL} took the Bomb`,
});

/** Two Bombs together: target + six neighbours. Extra action like Bloom (does not use Grow). */
export const BLAST = Object.freeze({
  Name: 'Blast',
  name: 'blast',
  howto: ' Two Bombs can <b>Blast</b> together: clear an enemy tile and its six neighbours (homes are safe). Blast is an extra play, like Bloom - it does not use your Grow.',
  suggest: (hex: string, n: number) => `Blast at ${hex}, clearing ${n} tiles`,
  youDid: (hex: string) => `You blasted at ${hex}`,
  oppDid: (hex: string) => `${OPP.The} blasted at ${hex}`,
  banner: 'Blast!',
});

/** The test copy's step guidance: the plate on the map when a step starts (at most ~24 letters). */
export const STEP_CUE = Object.freeze({
  draw: 'Draw a card',
  grow: 'Play a card',
  throw: 'Throw one card',
  opp: OPP.label,
  /** the small line above the words */
  kicker: Object.freeze({ draw: 'Step 1 of 3', grow: 'Step 2 of 3', throw: 'Step 3 of 3' }),
  kickerOpp: 'Their turn',
});

/**
 * Why a tap did nothing: one short line, said at the touched hex, always read from the engine's own
 * state (the terrain, the phase, the legal moves) — never a second rule book. Sentence case; the
 * plate uppercases it.
 */
export const TAP_WHY = Object.freeze({
  draw: 'Draw a card first',
  rock: 'Blocked by rock',
  connect: 'Connect to your tree',
  pick: 'Pick a card',
  target: 'Not this hex',
  grow: 'Grow first',
  throwCard: 'Throw a card',
  home: 'Surround it',
});

/**
 * What each guided level taught, in three or four words, for the finish card. Deliberately concrete:
 * the player should recognise the thing they just did, not a chapter title.
 */
const RECAP: Readonly<Record<number, string>> = Object.freeze({
  1: 'Draw · Grow · Throw',
  2: 'Your turn, again',
  3: 'More than one way',
  4: 'Stay connected',
  5: 'Numbers are strength',
  6: 'Defend your link',
  7: 'Cut their link',
  8: 'Fruit takes a tile',
  9: 'Three in a row: Bloom',
  10: 'Gold is worth two',
});

/**
 * The campaign's first ten levels teach through the game, so their words are short, concrete and
 * in the game's own voice: an LED title (≤ 12 characters) and ONE line under it. They name the next
 * touch, never the whole rule book, and they never say "tutorial".
 */
export const ONBOARD = Object.freeze({
  /**
   * The objective, said before anything else. Beta feedback (2026-10-17): players could not tell
   * what winning looked like, even after playing. Levels 1 and 2 spend their opening draw on it —
   * level 1 the decisive win, level 2 both routes — while the window still points at the deck, so
   * the goal never hides the next action.
   */
  goal: 'THE GOAL',
  goalLine: 'Surround their home to win. Tap the Draw pile.',
  howToWin: 'HOW TO WIN',
  howToWinLine: 'Surround their home, or hold more ground.',
  /**
   * The win, said at the one moment it is concrete: their home has a single side left to take and
   * a legal move would take it. This is how the objective is actually learned — not from a paragraph.
   */
  oneMore: 'YOU CAN WIN',
  oneMoreLine: 'Surround their home now and it is over.',
  /**
   * The word "home" is useless until the player can see WHICH thing it is. On levels 1-2, after the
   * goal is stated, the window points at the opponent's landmark and names it once. After that the
   * word means something.
   */
  // Owner, 2026-10-24: the display never says "their".
  theirHome: 'OPPONENT HOME',
  theirHomeLine: 'This one. Surround it to win.',
  /**
   * What the level was teaching, said back to the player on the finish card after a win: the "you
   * did it, and this is what you just learned" beat. Empty past the guided levels, so a normal
   * match's finish card is unchanged.
   */
  recap: (level: number): string => RECAP[level] ?? '',  draw: 'DRAW',
  drawLine: 'Tap the Draw pile to start your turn.',
  take: 'TAKE A CARD',
  /**
   * Levels 2-7: ONE pile, because a beginner has not learned either yet, and the Throw pile's top
   * card can be a Fruit card — which is not taught until level 8.
   */
  takeLine: 'Tap the Draw pile.',
  pick: 'PICK A CARD',
  pickLine: 'Tap any card in your hand.',
  grow: 'GROW',
  growLine: 'Tap a lit tile.',
  throwTitle: 'THROW',
  throwLine: 'Tap a card to pick it for the Throw.',
  throwAgain: 'Swipe up, or tap the Throw pile.',
  throwDone: 'Tap » when you are done.',
  twoWays: 'TWO WAYS',
  twoWaysLine: 'More than one tile works. Pick one.',
  // Owner, 2026-10-24: while the opponent plays, the display just says WAIT.
  theirTurn: 'WAIT',
  theirTurnLine: 'Watch where they grow.',
  /** The one new idea each level introduces (levels 4-10), shown once on its first turn. */
  lessons: Object.freeze({
    4: Object.freeze({ title: 'CONNECTED', line: 'Every tile must join your tree.' }),
    5: Object.freeze({ title: 'STRONGER', line: 'A higher number is harder to take.' }),
    6: Object.freeze({ title: 'DEFEND', line: 'A joined tile is harder to cut.' }),
    7: Object.freeze({ title: 'CUT', line: 'Take a tile to break their link.' }),
    8: Object.freeze({ title: 'FRUIT', line: 'A Fruit card takes any neighbour.' }),
    9: Object.freeze({ title: 'BLOOM', line: 'Three in a row makes a bloom.' }),
    10: Object.freeze({ title: 'GOLD', line: 'Gold is worth two at the end.' }),
  } as Readonly<Record<number, { title: string; line: string }>>),
});

/** FUTASAKU 0.5 menu + Match Intel labels. One place to rename the single tutorial entry
 *  and the two Match Intel tabs. The moves reference text itself lives in SPROUT / BLOOM /
 *  FRUIT / BLAST and HOME above (the same shared rule words the game uses). */
export const HELP = Object.freeze({
  /** the only tutorial entry on the main menu */
  tutorial: 'Tutorial',
  /** the glass's own name (its spoken label) */
  intelTab: 'Match Intel',
  /** Match Intel's three tabs (owner, 2026-10-24: "Now · Tips · Rules"): the match as it stands,
   *  tips for this moment, and the ten lessons as cards with the full rules folded below. */
  nowTab: 'Now',
  tipsTab: 'Tips',
  rulesTab: 'Rules',
  /** the reference heading (also the legacy sheet title) */
  howToTitle: 'How to play',
  /** the tutorial's closing pointer to the reference (its last line) */
  tutorialFinal: 'Look up a move in Match Intel › Rules.',
});

/** Match Intel's words (owner, 2026-10-24: "pristine… easy to go through and read"). Titles are
 *  sentences, labels are short capitals, the rest is one plain sentence each. Every tip names
 *  only what is public: the board, my own hand and the Throw pile. */
export const INTEL = Object.freeze({
  record: 'Match record',
  comparison: 'YOU · OPPONENT',
  lead: (by: number): string => `You lead by ${by}`,
  behind: (by: number): string => `They lead by ${by}`,
  level: 'All square',
  scoreLine: (you: number, them: number, _turn: number): string => `${you} - ${them} points`,
  latest: 'LATEST',
  noMoves: 'No moves yet. The first card is face up on the Throw pile.',
  thrown: 'THROWN SO FAR',
  thrownNone: 'Nothing thrown yet.',
  /** one sentence per public move; `you` is true for my own */
  move: (you: boolean, verb: string, detail: string | null): string => {
    const who = you ? 'You' : 'They';
    const card = detail === 'BOMB' ? 'a Bomb' : detail && detail !== 'PILE' ? aOrAn(detail) : 'a card';
    switch (verb) {
      case 'THREW': return `${who} threw ${card}.`;
      case 'TOOK': return `${who} took ${card} from the Throw pile.`;
      case 'DREW': return `${who} drew ${card} from the Draw pile.`;
      case 'GREW': return `${who} grew ${card}.`;
      case 'UP': return `${who} strengthened a tile ${detail ?? ''}.`.replace(' .', '.');
      case 'BLOOM': return `${who} bloomed ${detail ?? 'three'} tiles at once.`;
      case 'BOMB': return `${who} played a Bomb.`;
      case 'BLAST': return `${who} blasted ${detail ?? 'several'} tile${detail === '1' ? '' : 's'}.`;
      case 'CUT': return `${who} cut off ${detail ?? 'some'} tile${detail === '1' ? '' : 's'}.`;
      case 'WIN': return `${who} surrounded the home.`;
      default: return `${who}: ${verb.toLowerCase()}${detail ? ` ${detail}` : ''}.`;
    }
  },
  seeRule: 'Open the rule',
  /** Folded under the rule cards: only what the cards do not say. */
  moreRules: 'More rules',
  /** A rule card stands alone in a list: a lesson line that points at the board ("This tile… Take it") says it this way. */
  ruleLines: Object.freeze({
    turn: 'Every turn: Draw a card, Grow a tile, Throw a card.',
    take: 'Put a higher card on their tile to take it, or on your own tile to make it stronger.',
    cut: 'Take the tile that joins their land to their home. Tiles cut off from home wither.',
    bloom: 'Three of one number, or three in a row in one suit, make a Bloom. They all grow at once, and you can still Grow.',
    blast: 'Two Bombs make a Blast. It clears their tiles on and around the target. Homes are safe, and you can still Grow.',
    pile: 'You can Draw from the Throw pile too. When it glows gold, its top card completes a Bloom.',
  }),
  more: Object.freeze({
    grow: ['Grow', 'One tile a turn, touching your land. You can also leave it out.'],
    bloom: ['Bloom', '3 to 6 cards. The new tiles touch each other, and one of them touches your land.'],
    bomb: (n: number) => ['Bomb', `There are ${n}. Throw one away and they can take it.`],
    home: ['Home', 'Every tile needs a path of your tiles back to your home.'],
    gold: ['Points', 'One for a tile, two for a gold tile. Homes count for nothing.'],
    end: (turns: number) => ['The end', `When the Draw pile is empty, both players get a last turn.${turns > 0 ? ` A game also ends after ${turns} turns each.` : ''}`],
    tie: ['Same points', 'The player whose tile numbers add up to more wins. If those are the same too, it is a draw.'],
  }),
  /** The four verdicts. They name what the player is deciding (a risk, a gain, the clock),
   *  not the lesson a rule came from — that is the whole point of the rework (owner, 2026-10-29:
   *  "tips should be more strategic tips, not the basic info of rules"). */
  kind: Object.freeze({
    danger: 'DANGER',
    opportunity: 'OPPORTUNITY',
    tempo: 'TEMPO',
    endgame: 'ENDGAME',
  }),
  /** The small line above a tab's content. It says WHICH surface this is: Tips is this match,
   *  Rules is reference. The two tabs never read alike. */
  scope: Object.freeze({
    now: 'THE MATCH',
    tips: 'THIS MATCH',
    rules: 'HOW THE GAME WORKS',
    turn: (n: number): string => `TURN ${n}`,
  }),
  /** Readout labels, including the folded public Match record. */
  stat: Object.freeze({
    land: 'LAND',
    cuts: 'CUTS',
    deck: 'DECK',
    hand: 'HAND',
    bombs: 'UNSEEN BOMBS',
  }),
  /** A quiet Tips tab still looks composed: no blank panel, no empty sentence. */
  quiet: Object.freeze({
    title: 'ALL CALM',
    line: 'Neither home is in danger.',
  }),
  complete: Object.freeze({ title: 'MATCH COMPLETE', line: 'Review the final position in Now.' }),
  /** ONE strategic read of the position, shown on Now above the readout. Every variant is
   *  derived from public information only (board, deck count, both homes). */
  observation: Object.freeze({
    home: (left: number, taken: number): string => left === 1
      ? 'They need one more side of your home to take the match.'
      : `Your home is down to ${left} open sides; they already hold ${taken}.`,
    theirHome: (left: number): string => left === 1
      ? 'Their home is one side from falling.'
      : `Their home is down to ${left} open sides.`,
    deck: (n: number): string => n === 1
      ? 'One card left in the Draw pile.'
      : `${n} cards left in the Draw pile.`,
    lead: (by: number, deck: number): string => `You are ${by} tile${by === 1 ? '' : 's'} up with ${deck} left in the Draw pile.`,
    behind: (by: number, deck: number): string => `You are ${by} tile${by === 1 ? '' : 's'} down with ${deck} left in the Draw pile.`,
    level: (tiles: number): string => `The land is level at ${tiles} tile${tiles === 1 ? '' : 's'} each.`,
    open: (deck: number): string => `Both homes stand alone. ${deck} cards left in the Draw pile.`,
  }),
  /** The tips. Each one names THIS match's numbers and the decision they create; none states a
   *  rule on its own. `intel-guide.ts` builds the evidence chips from the same counts, so a tip
   *  cannot cite a number the engine disagrees with. */
  tips: Object.freeze({
    home: (left: number, taken: number) => left === 1
      ? {
        headline: 'Your home is one side from falling.',
        detail: `They hold ${taken}. Close the last side before their next Grow.`,
      }
      : {
        headline: `Your home has ${left} open sides.`,
        detail: `They hold ${taken} of your home's sides. Fill one before they close the ring.`,
      },
    surround: (left: number, taken: number, finish: 'Grow' | 'Bloom' | null) => finish
      ? { headline: `You can finish with a ${finish}.`, detail: 'It surrounds their home this turn.' }
      : left === 1
      ? {
        headline: 'Their home is one side from falling.',
        detail: `You hold ${taken}. Take the last side and the match is yours.`,
      }
      : {
        headline: `Their home has ${left} open sides.`,
        detail: `You hold ${taken} of them. Close one and they have ${left - 1} left to defend.`,
      },
    weak: (loss: number) => ({
      headline: `One tile holds ${loss} of yours together.`,
      detail: 'They can reach it. Strengthen it, or grow a second link.',
    }),
    cut: (loss: number, rank: number) => ({
      headline: `One Grow cuts off ${loss} of their tiles.`,
      detail: `Your ${rank} takes the tile that holds them.`,
    }),
    deck: (n: number) => ({
      headline: n === 1 ? 'One card left in the Draw pile.' : `${n} cards left in the Draw pile.`,
      detail: 'The final count is close. Gold scores double.',
    }),
    pile: (rank: number) => ({
      headline: 'The pile top completes a Bloom.',
      detail: `Take the ${rank} instead of drawing blind: the set is already in your hand.`,
    }),
    blast: (tiles: number) => ({
      headline: `A Blast clears ${tiles} of their tiles.`,
      detail: 'Two Bombs, one move. You can still Grow.',
    }),
    bloom: (tiles: number, growAvailable = true) => ({
      headline: `A Bloom grows ${tiles} tiles at once.`,
      detail: growAvailable ? 'You can still Grow.' : 'Your Grow is used. You can still Bloom.',
    }),
    bomb: (theirBest: number, usesGrow = true) => ({
      headline: `A Bomb can clear their ${theirBest}.`,
      detail: `${usesGrow ? 'It uses your Grow.' : 'No Grow spent.'} Homes are immune.`,
    }),
    gold: () => ({
      headline: 'Gold is in reach.',
      detail: 'It scores two. Take it if you can hold it.',
    }),
    throw: () => ({
      headline: 'Every card you throw is one they can take.',
      detail: 'It lands face up on the Throw pile.',
    }),
    land: (mine: number, theirs: number, deck: number) => ({
      headline: mine > theirs ? `You hold ${mine} tiles to their ${theirs}.`
        : mine < theirs ? `They hold ${theirs} tiles to your ${mine}.`
        : `Level at ${mine} tile${mine === 1 ? '' : 's'} each.`,
      detail: `Keep your land connected. ${deck} cards left in the Draw pile.`,
    }),
    stronger: (takeable: number) => ({
      headline: `You can take ${takeable} of their tiles.`,
      detail: 'They lose a tile and you gain one.',
    }),
  }),
});

/** FUTASAKU 0.5 main menu and its PLAY submenu (owner direction, 2026-10-15). One place for the
 *  words: the bottom row's SIGN IN (or the player's name) beside Settings (owner brief, 2026-10-21),
 *  and PLAY holding exactly LEVEL <n> / Play online / Practice match (LEVEL leads the column since
 *  the owner's 2026-10-20 decision). */
export const MENU = Object.freeze({
  /** The sign-in key, now the LEFT key of the menu's bottom row (owner brief, 2026-10-21). It reads
   *  this only while signed out; a signed-in player's key carries their name instead. SIGN IN, not
   *  LOG IN (owner, 2026-12-04: one sign-in word, the same as every sheet and Google's own button). */
  login: 'SIGN IN',
  /** The spoken name of the bottom row's group: the account key and Settings, side by side. */
  footerLabel: 'Account and settings',
  /** LEVEL <n>'s spoken label: the button starts the game, it does not open the level list. */
  levelAria: (number: number): string => `Play level ${number}`,
  /** the one doorway to the offline modes and the duel lobby */
  play: 'Play',
  /** the PLAY screen's heading */
  playTitle: 'Play',
  /** the main menu entry that opens the shared Territory */
  world: 'Planet',
  /** the quiet PLAY entry that browses the level list (LEVEL <n> starts a level outright) */
  // Removed (owner, 2026-10-16): the "Levels" entry that opened the whole chapter/level list. The
  // player is not given access to every level - MENU.level(n) starts the next one they have not
  // completed. Kept out of strings.ts entirely rather than left as a string nothing reads.
  /** the PLAY entry that opens the three practice-match tiers */
  training: 'Practice match',
  /** the PLAY entry that opens the campaign: "LEVEL 1", "LEVEL 25" (the level the player is on) */
  level: (number: number): string => `LEVEL ${number}`,
  /** The PLAY entry once every built level is complete: there is no next level to name, so it opens
   *  the chapter list instead. This is the ONLY state where the entry is not `LEVEL <n>`; while any
   *  level is unfinished the entry stays the single way in (owner, 2026-10-16). */
  levels: 'LEVELS',
  levelsAria: 'Levels. Choose a completed level to replay.',
  /** the practice-match screen's heading (the tier picker keeps its legacy heading off the product menu) */
  trainingTitle: 'Practice match',
});

/** Tutorial Pro window copy — one place for every player-facing tutorial line. */
export const TUTORIAL = Object.freeze({
  showMe: 'Show me',
  skip: 'Skip',
  previous: 'Previous',
  next: 'NEXT',
  exit: 'Exit tutorial',
  chapterDone: 'Chapter done',
  free: 'Your turn. No guide.',
  recap: Object.freeze([
    'Draw. Grow. Throw.',
    'Keep joined, cut theirs.',
    'Surround their home to win',
  ]),
  playReal: 'Play',
  replayChapter: 'Replay a chapter',
  praise: Object.freeze(['Clean.', 'Nice.', 'There it is.', 'Easy.'] as const),
  wrong: Object.freeze([
    'Not that one. This one.',
    'Close. Try the glowing one.',
    'Other side.',
  ] as const),
  /** Taps on dead / locked areas during a guided step. */
  locked: Object.freeze([
    'Tap the glowing one.',
    'Not there. Here.',
    'Almost. The glowing one.',
    "That's locked for now.",
  ] as const),
  bloomHints: 'Show bloom hints',
});

/**
 * The install invitation — the timed prompt that replaced the old always-on menu button. It is
 * offered after a game the player actually finished (the exact rule lives in
 * `web/src/logic/install-prompt.ts`), in the game's own voice. `install` is the button that opens
 * the browser's own install dialog; `done` is what the instruction face uses to close (there is
 * nothing to press there); the two step lists are the fallback when a button cannot install
 * (iOS Safari especially). Promise only what is true today — no notifications, nothing about
 * accounts — so these words still read correctly once sign-in ships.
 */
export const INSTALL = Object.freeze({
  // Owner, 2026-11-08: "some of its copy is lame ... quick, easy and adjusted to iOS/Android/desktop".
  // Short lines in each platform's own words: Android's dialog says Install, iOS 26 keeps Share under ⋯.
  title: 'Put FUTASAKU on your home screen',
  why: Object.freeze([
    'Full screen - no browser bars',
    'Plays offline, even with no signal',
    'One tap to open',
  ] as const),
  /** Shown only where the browser's own install dialog exists (Android / Chromium). */
  install: 'Install',
  done: 'Got it',
  notNow: 'Not now',
  never: "Don't show again",
  iosSteps: Object.freeze([
    'Tap Share (on iOS 26 it is under the ⋯ button).',
    // iOS 26 asks whether to "Open as Web App"; off, the game opens inside Safari with its bars.
    'Tap Add to Home Screen, keep Open as Web App on, tap Add.',
  ] as const),
  /** Android browsers without the install dialog (Samsung Internet, Firefox ...). */
  manualSteps: Object.freeze([
    'Open the browser menu (⋮).',
    'Tap Install app or Add to Home screen.',
  ] as const),
  /**
   * On a computer there is no home screen: Chrome and Edge install the game as its own window,
   * started from the dock, taskbar or Start menu. Same invitation, desktop words.
   */
  desktop: Object.freeze({
    title: 'Give FUTASAKU its own window',
    why: Object.freeze([
      'No tabs, no browser bars',
      'Plays offline',
      'Opens from your dock, taskbar or Start menu',
    ] as const),
    install: 'Install',
    /** The icon-only button, top right of the main menu on a computer (its tooltip / screen-reader name). */
    windowButton: Object.freeze({
      install: 'Open FUTASAKU in its own window',
      fullscreen: 'Full screen',
      exitFullscreen: 'Leave full screen',
    }),
    manualSteps: Object.freeze([
      'Chrome or Edge: click the install icon in the address bar.',
      'Safari on a Mac: File, then Add to Dock.',
    ] as const),
  }),
});


/**
 * Live duels (test channel only, `web/src/online/live/`). Two players who share an online match
 * switch the SAME match to a short per-turn clock. Nothing about the board or the rules changes.
 */
export const LIVE = Object.freeze({
  // Owner's rename, 2026-10-14: "Real time"; then 2026-11-06 (0.82): "BLITZ replaces real time" — the
  // mode is "Blitz" everywhere a player can read it. Internal identifiers (LIVE_TURN_MS, the `live`
  // mode id, DB columns, file names) stay.
  goLive: 'Blitz',
  // No rule-stating number of seconds anywhere in the copy (owner, 2026-10-14): the live turn
  // length never appears as words. The live clock in the header is the only place a digit shows.
  goLiveAria: (name: string, _secs: number) => `Start a Blitz duel with ${name}`,
  waiting: (name: string, _secs: number) => `Waiting for ${name}`,
  // The waiting words carry no dots: the UI appends the SHARED animated ellipsis (see wait-dots).
  waitingFor: (name: string) => `Waiting for ${name}`,
  waitingShort: 'Waiting',
  // The narrowest phones (360 px) give the pill only ~110 px, and the state word shares it with the
  // shared animated ellipsis AND the Cancel control. Measured in the header-lane e2e, "Waiting"
  // cannot fit there, so the word drops to its one-word short form rather than clipping to
  // "Waiti…". It is still the word for waiting — never a cut-off word, never a dropped control.
  waitingTiny: 'Wait',
  cancel: 'Cancel',
  inLiveGame: 'In Blitz',
  // The bolt's hidden words when a Blitz duel is not possible because the opponent is away.
  away: 'Opponent away',
  awayAria: (name: string) => `Blitz duel: ${name || 'your opponent'} is away`,
  notAvailable: 'Not available',
  busy: 'Busy',
  rateLimited: 'Try Blitz again later',
  wantsToGoLive: 'wants a Blitz duel',
  wantsRematch: 'wants a rematch',
  // The ACCEPT window (owner, 2026-11-06: "in the window asking to confirm send/accept BLITZ say
  // 21seconds, no undo"). The seconds are the server's own limitMs.
  terms: (secs: number) => `${secs} seconds a turn. No undo.`,
  accept: 'Accept',
  notNow: 'Not now',
  // The SENDER's confirmation before the invite leaves the device (owner, 2026-10-26: tapping the
  // bolt must ask first). The seconds come from the server's own `limitMs` (LIVE_TURN_MS, default
  // 30 s, env-overridable), so the window never promises a number the match is not using.
  duelQuestion: 'Blitz duel',
  duelTerms: (secs: number) => `${secs} seconds a turn. No undo.`,
  sendChallenge: 'Send challenge',
  sendingChallenge: 'Sending challenge',
  notNowFrom: (name: string) => `${name}: Not now`,
  expired: 'No answer',
  live: 'Blitz',
  chip: (_secs: number) => 'Blitz',
  chipAria: (_secs: number) => 'Blitz duel, each turn has a countdown',
  timeLeftSr: (secs: number) => `${secs} seconds left`,
  timesUp: "Time's up",
  leaveLive: 'Leave Blitz',
  // Owner's ruling, 2026-10-14: leaving real-time FORFEITS the match, so the confirm states the
  // consequence outright. The warning lives in the confirm itself — there is no way to leave real
  // time that does not acknowledge the loss.
  leaveConfirm: 'Leave and lose this Blitz duel?',
  // Said BEFORE the situation, on the accept surface (the challenge glass): one short line...
  leaveWarning: 'Leaving loses the match',
  // ...plus the fuller explanation in the same glass window, never a wall of text.
  // Owner, 2026-10-15: the reconnect grace is never explained to players (it still exists).
  leaveWarningHelp: 'Running out of time ends your turn. Normal 24-hour games are unaffected.',
  // The opponent has dropped: spoken once by a screen reader, while the dot display says the sign word.
  opponentReconnecting: 'Opponent reconnecting',
  opponentAwaySign: 'OPP AWAY',
  endedTitle: 'Blitz ended',
  endedFinished: 'Match over',
  endedLeft: 'Back to 24-hour turns',
  backToYourGame: 'Back to your game',
  backTo: (what: string) => `Back to ${what}`,
  targetMatch: 'your match',
  targetMenu: 'the menu',
  rematch: 'Rematch',
  rematchWaiting: (name: string, _secs: number) => `Rematch? Waiting for ${name}`,
  close: 'Close',
  failed: 'Could not start Blitz right now.',
});

/**
 * Report a problem (web/src/feedback/): the pause menu, Settings and the menu's version line. Plain
 * words; promise only what is true. (The beta tester guide at #beta was retired at the official
 * launch, owner 2026-12-14.)
 */
export const FEEDBACK = Object.freeze({
  open: 'Report a problem',
  /** The pause panel's tool key carries a one-word label under its flag (owner, 2026-10-23). */
  openShort: 'Report',
  title: 'Report a problem',
  prompt: 'What happened?',
  placeholder: 'e.g. After my Bloom the board froze and I could not throw.',
  attached: 'We also send your app version, phone type, screen size and turn. Never your cards or your name.',
  send: 'Send',
  sending: 'Sending…',
  sent: 'Thanks - sent.',
  queued: 'Saved. It will send when you are back online.',
  failed: 'Could not send. Please try again in a minute.',
  empty: 'Please write a few words first.',
  close: 'Close',
  /** The version a player sees. 1.0 is the official launch with the apps (owner, 2026-12-14). */
  betaVersion: '1.0',
  /**
   * The version line on the main menu, between the wordmark and the buttons: ONE quiet instrument
   * label: the version, then the way to say something (owner, 2026-10-31: minimal). Owner
   * (2026-10-27): no date or time stamp. Launch (2026-12-14): "FUTASAKU 1.0 · Report a problem".
   */
  betaNote: (version: string) => `FUTASAKU ${version} ·`,
  /** The same line on a build with no server (nowhere to send a report): the version alone. */
  versionOnly: (version: string) => `FUTASAKU ${version}`,
  betaLink: 'Report a problem',
});

/**
 * The TUTORIAL (owner, 2026-10-24): the first nine campaign levels, replayable from Settings.
 * "Tutorial" is the owner's word for it, so it is the label everywhere the player sees it. A replay
 * is deliberately inert: these words never promise progress ("play again", not "continue").
 */
export const TUTORIAL_REPLAY = Object.freeze({
  title: 'Tutorial',
  /** the Settings row's short value, beside the entry */
  levelsWord: 'Lessons 1–9',
  /** what the sheet says the replay is, in one line */
  hint: 'One short lesson for each rule. Your progress is safe.',
  /**
   * A tutorial tile's spoken label. The tile carries its number and, from level 1 to 9, the
   * lesson's name (the visible `.ct-name`); both are in the spoken label, because the name is
   * copy a screen reader must not lose. Lesson 10 has no name and no tile.
   */
  levelAria: (number: number, name?: string): string =>
    `Level ${number}.${name ? ` ${name}.` : ''} Play the tutorial lesson.`,
  /** the finish card's leading action after a tutorial lesson: back to where they came from */
  back: 'Back to Tutorial',
});

/**
 * The Settings sheet (`web/index.html` `#sheet-settings`). Every visible word lives here, so the
 * screen can be re-organised without hunting through markup; `web/src/main.ts` fills them in from
 * the `data-copy` keys (`applySettingsCopy`).
 *
 * The shape (test: web/tests/settings-sheet.test.ts): the controls a player reaches for are plain
 * rows, and EVERYTHING else sits in one of two collapsed `details` groups — "More options" (look,
 * motion and volume detail) and "More playing options" (the teaching aids). Owner, 2026-10-17:
 * "settings should hold only essentials". The Coach switch is gone entirely: the advice is always on
 * in Match Intel, so there is nothing to switch.
 *
 * Accessibility rule, locked by that test: Reduce motion and Large text must stay OUTSIDE every
 * group. For some players they are the difference between playable and not.
 */
export const SETTINGS = Object.freeze({
  title: 'Settings',
  /** the Tutorial entry (owner, 2026-10-24): replays campaign levels 1-9 from Settings. */
  tutorial: TUTORIAL_REPLAY.title,
  tutorialLevels: TUTORIAL_REPLAY.levelsWord,
  lookHeading: 'Look',
  colours: 'Colours',
  materialDetail: 'Material detail',
  topGlow: 'Top-rank glow',
  lookGroup: 'More options',
  lookGroupHint: 'material, glow, animation, effects and volume',
  soundHeading: 'Sound and feel',
  sound: 'Sound',
  music: 'Music',
  vibration: 'Vibration',
  vibrationOff: 'Vibration (not available on this phone)',
  sfxVolume: 'Effects volume',
  soundVolume: 'Sound volume',
  musicVolume: 'Music volume',
  testSound: 'Test sound',
  testVibration: 'Test vibration',
  motionHeading: 'Motion and comfort',
  reduceMotion: 'Reduce motion',
  largeText: 'Large text',
  /** Launch readiness (2026-11-23; owner chose a notice plus an opt-out): the visitor counting. */
  shareStats: 'Share anonymous stats',
  /** The in-game guide's switch (owner, 2026-11-09). */
  eyeCandy: 'Decorative effects',
  speed: 'Speed',
  effects: 'Effects',
  playingHeading: 'Playing',
  confirmMoves: 'Confirm moves',
  autoSkip: 'Auto-skip empty turns',
  helpGroup: 'More playing options',
  helpGroupHint: 'step guidance, placement list and weak spots',
  placementList: 'Show the places to play',
  weakSpots: 'Show weak spots',
  weakPulse: 'Pulse my weakest link',
  restartTutorial: 'Restart the guided run with a new game',
  /** A computer's own group (Steam pass D4, 2026-12-16; app/desk-settings.ts): shown with a mouse and a keyboard only. */
  displayHeading: 'Display',
  fullScreen: 'Full screen',
  keys: 'Keys',
  keysHint: 'Every shortcut',
});

/**
 * Settings → Keys (Steam pass D4, 2026-12-16; app/desk-settings.ts): every key the game answers, on a
 * computer. The match keys are play-keys.ts and match-keys.ts; the others desk-keys.ts. A test checks
 * that every key of PLAY_KEYS is listed here.
 */
export const KEYS_SHEET = Object.freeze({
  title: 'Keys',
  hint: 'Everything also works with the mouse.',
  groups: [
    {
      heading: 'In a match',
      keys: [
        { caps: ['1', '9'], range: true, does: 'Pick a card from your hand' },
        { caps: ['D'], does: 'Draw' },
        { caps: ['T'], does: 'Take the Throw pile' },
        { caps: ['U', 'Z'], does: 'Undo' },
        // The three-key cockpit's own two; the two-key one (the bulb) keeps the hand sorted and shows the move instead.
        { caps: ['S'], does: 'Sort your hand' },
        { caps: ['I'], does: 'Match intel', keys: 'classic' },
        { caps: ['I'], does: 'Show me a move', keys: 'bulb' },
        { caps: ['H', '?'], does: 'How to play' },
        { caps: ['←', '↑', '→', '↓'], does: 'Move over the board' },
        { caps: ['Enter'], does: 'Play there' },
        { caps: ['Esc'], does: 'Skip, cancel, then the match menu' },
        { caps: ['Right-click'], does: 'Cancel' },
      ],
    },
    {
      heading: 'Everywhere',
      keys: [
        { caps: ['Esc'], does: 'Back' },
        { caps: ['←', '↑', '→', '↓'], does: 'Move between keys' },
        { caps: ['Enter'], does: 'Press' },
        { caps: ['F'], does: 'Full screen', fullscreen: true },
      ],
    },
  ],
} as const);

/** What Delete my account (or Delete my data) erases with the player (server/src/accounts/erase.ts). */
const DELETED_WITH_THE_PLAYER =
  'Your name, country, chat messages, saved progress and settings, Practice results, wallet and Planet land are deleted too.';

const FINISHED_MATCH_HISTORY_AFTER_DELETION =
  'Finished matches stay in your opponents’ history, under the name “Deleted”.';

/** Accounts: "Continue with Google" (web/src/accounts/, docs/online/ACCOUNTS.md). */
export const ACCOUNT = Object.freeze({
  continueGoogle: 'Continue with Google',
  continueEmail: 'Continue with email',
  emailTitle: 'Sign in',
  emailBody: 'We email you a code. No password.',
  emailLabel: 'Email',
  emailCodeLabel: 'One-time code',
  emailSend: 'Send code',
  emailVerify: 'Sign in',
  emailSent: (email: string) => `Enter the code sent to ${email}. Check spam too.`,
  emailInvalid: 'Enter a valid email address.',
  emailCodeInvalid: 'Enter the code from your email.',
  emailRetry: 'Sign-in could not finish. Tap Sign in to retry.',
  emailCodeFailed: 'That code could not be verified. Try again or request a new one.',
  emailSendFailed: 'Could not send a code. Please try again.',
  emailLimited: 'Too many tries. Wait a little before trying again.',
  emailResend: 'Resend code',
  emailChange: 'Use another email',
  emailClose: 'Close',
  playAsGuest: 'Play as guest',
  welcomeTitle: 'Keep your games',
  welcomeBody: 'Sign in to keep your online matches safe and pick them up on any phone or computer.',
  /** Quiet optional line after a guest clears a level (or a first claim). Dismissible, once. */
  keepProgressTitle: 'Keep your progress',
  keepProgressBody: 'Sign in to save your levels and grow tiles on the Planet.',
  keepProgressYes: 'Sign in',
  keepProgressDismiss: 'Not now',
  privacy: 'Privacy',
  terms: 'Terms',
  hubGuest: 'Playing as a guest: your matches live only on this device.',
  settingsTitle: 'Account',
  youAre: (name: string) => `You are ${name}`,
  signedIn: (email: string | null, provider: 'google' | 'email' = 'google') => email ? `Signed in${provider === 'google' ? ' with Google' : ''} · ${email}` : 'Signed in',
  guestNote: 'Guest on this device. Sign in to keep your matches on every device.',
  signOut: 'Sign out',
  signOutTitle: 'Sign out on this device?',
  signOutBody: 'Your matches stay in your account. Sign in again to get them back.',
  deleteAccount: 'Delete my account',
  deleteTitle: 'Delete your account?',
  deleteLines: Object.freeze([
    'Your sign-in and your email address are deleted from FUTASAKU.',
    DELETED_WITH_THE_PLAYER,
    'Every phone or computer signed in as you is signed out, this one too. FUTASAKU then starts again as a new guest.',
    FINISHED_MATCH_HISTORY_AFTER_DELETION,
  ]),
  /** A guest's own way out (official launch, 2026-12-14): the same erase, without a sign-in to remove. */
  deleteGuestData: 'Delete my data',
  deleteGuestTitle: 'Delete your data?',
  deleteGuestLines: Object.freeze([
    DELETED_WITH_THE_PLAYER,
    'This device then starts again as a new guest.',
    FINISHED_MATCH_HISTORY_AFTER_DELETION,
  ]),
  deleteConfirm: 'Delete',
  cancel: 'Cancel',
  deleted: 'Deleted. FUTASAKU starts again as a new guest.',
  working: 'One moment…',
  opening: 'Opening Google…',
  // Choosing a name — asked once, right after the first Google sign-in, and changeable in Settings.
  // Only a signed-in account may choose one; a guest keeps its generated nature name. The server
  // re-checks every name (server/src/display-name.ts), so this copy is only what the player sees.
  nicknameTitle: 'Choose your name',
  nicknameBody: 'This is the name other players see. You can change it later in Settings.',
  nicknamePlaceholder: 'Your name',
  nicknameRequiredBody: 'Type the name other players will see. You can change it later in Settings.',
  nicknameSave: 'Save',
  nicknameSkip: 'Skip for now',
  nicknameGuest: 'Back to guest play',
  nicknameSaved: 'Name saved.',
  nicknameError: "That name cannot be used. Use 1 to 8 letters, numbers, spaces or - _ '.",
  nicknameSettings: 'Change nickname',
  linked: (name: string) => `Signed in. Your matches are saved to your account, ${name}.`,
  welcomeBack: (name: string) => `Signed in. Welcome back, ${name}.`,
  switched: (name: string) => `Signed in as ${name}. Games played as a guest on this device were not moved.`,
  /** KEEP THE BEST OF BOTH (owner, 2026-11-18): the guest's progress moved into the account. */
  merged: (name: string, m: { seeds: number; tiles: number; levels: number }) => {
    const parts = [
      m.seeds > 0 ? `${m.seeds} ${m.seeds === 1 ? 'Seed' : 'Seeds'}` : '',
      m.tiles > 0 ? `${m.tiles} ${m.tiles === 1 ? 'tile' : 'tiles'}` : '',
      m.levels > 0 ? `${m.levels} ${m.levels === 1 ? 'level' : 'levels'}` : '',
    ].filter(Boolean);
    return parts.length
      ? `Signed in as ${name}. Added from this device: ${parts.join(', ')}.`
      : `Signed in as ${name}. Your games from this device are on your account.`;
  },
  failed: 'Google sign-in did not finish. Please try again.',
  signingIn: 'Signing in…',
  signInTitle: 'Google sign-in',
  signInRetry: 'Try Google again',
  /** The game API never answered (the hand-over ran out of time or the network was silent). The
   *  same honest style as web/src/online/identity.ts's "did not answer" line: it says what
   *  happened instead of the vague "did not finish". Owner report 2026-11-20. */
  signInNoAnswer: 'The server did not answer. Try again in a moment.',
  signInExpired: 'This sign-in started in another browser or expired. Start again here.',
  offline: 'You are offline. Connect and try again.',
  unavailable: 'Google sign-in is not available right now. Please try again later.',
});

/**
 * The player's profile (owner brief, 2026-10-21). A SKELETON: five read-only lines and nothing to
 * press. The words are here so a later rename is one line; the VALUES are never invented — an
 * unknown number is an em dash, never a 0.
 */
export const PROFILE = Object.freeze({
  title: 'Profile',
  /** The account key's spoken label while signed in; the name is part of the label. */
  open: (name: string): string => `${name}. Your profile`,
  /** Profiles show the display name, without the account tag. */
  nameTag: 'Name',
  /** The Seeds line's label is the ECONOMY's word, and it lives with the wallet's own wording in
   *  web/src/online/seed-icon.ts (`SEEDS_WORD`): this file must stay free of that word
   *  (web/tests/seed-words.test.ts), and the profile takes it from the one place the currency is
   *  named to the player. */
  tiles: 'TOTAL TILES',
  connectedTiles: 'CONNECTED TILES',
  matchesWon: 'Matches won',
  /** An em dash is a FACT: this value is not known. It is never a made-up 0. */
  unknown: '—',
  /** Player stats (owner, 2026-11-01): two rows of three, the offline record above the online one. */
  playTitle: 'Your games',
  /** VISITOR MODE (owner, 2026-11-01: "allow to look up other peoples profile on territory"). The
   *  same sheet, one quiet line saying whose it is, and the record's own heading. A visitor sees the
   *  owner's ONLINE record only; the offline row and the Seeds line are not rendered at all. */
  theirGames: 'Their games',
  /** The visible short form; the sheet's spoken label spells it out. */
  levelShort: (n: number) => `Lvl ${n}`,
  /**
   * The player's level, in the name line. SHORTENED (owner, 2026-11-02: "level can be lvl to safe
   * space"): the name line also carries the player's whole nickname, and "Level" cost it five
   * characters of width for no meaning the number does not already carry. Spoken as "level" for a
   * screen reader by the element's own label.
   */
  offline: 'Offline',
  online: 'Online',
  games: 'Games',
  winRate: 'Win rate',
  /** The longest winning run ever, not the current one: the tile says what its value means. */
  longestStreak: 'Longest streak',
  /**
   * THE TWO STREAKS (owner, 2026-11-20): the ONLINE row's third tile is the online Blitz streak,
   * and the OFFLINE row carries the Practice HARD and BLITZ streaks. The word "best" is gone from
   * the label at the owner's direction — the tile already says the number is a record.
   */
  blitzStreak: 'Blitz streak',
  hardStreak: 'Hard streak',
  /** "add to profiles x/x achievements unlocked" (owner, 2026-11-18). */
  achievements: 'Medals',
  /** The set the player wears (owner, 2026-12-03: "somewhere after opening the profile Skin: Sakura"). */
  skin: 'Skin',
  achievementsValue: (done: number, total: number): string => `${done}/${total}`,
});

/**
 * The privacy policy, opened at futasaku.com/#privacy (web/src/accounts/mount.ts). Keep it TRUE: every
 * line here is checked against the code in docs/online/ACCOUNTS.md ("Privacy policy — where each line comes
 * from"). Change the code, change this, change `updated`.
 */
export const PRIVACY = Object.freeze({
  title: 'Privacy',
  updated: 'Last updated 1 January 2027',
  intro:
    'FUTASAKU is a small independent game. We collect as little as we can, we never sell data, and there are no ads and no third-party tracking.',
  sections: Object.freeze([
    Object.freeze({
      heading: 'Playing against the computer',
      lines: Object.freeze([
        'Your settings and saved game are kept on your device (in your browser, or inside the app).',
        'If this device has a player (a guest or an account), the result of each Practice game (win, loss or draw, and which Practice key) is kept with that player, so your Practice streaks show on every device you sign in on.',
      ]),
    }),
    Object.freeze({
      heading: 'Counting visits',
      lines: Object.freeze([
        'So we can see how many people play and where new players come from, the game tells our own server, for the player on this device (its random player id): which days the game was opened, and a few first steps, each once (opened the game, stayed a minute, started and finished the first lessons, finished a Practice or online game, signed in).',
        'On your first visit only, it also sends the tag in the link you followed (like ?from=playmygame) and the name of the website that sent you (like reddit.com, never the page itself). The tag is then removed from the address bar.',
        'This uses no cookies and no outside tools, is never shared or sold, and is deleted with your player.',
        'You can switch it off at any time: Settings → Share anonymous usage stats. Nothing more is sent from that device, and anything waiting to be sent is dropped.',
      ]),
    }),
    Object.freeze({
      heading: 'Speed reports',
      lines: Object.freeze([
        'So we can find and fix slow moments, when the game goes out of view it may send our own server a short note of how it ran: how many taps there were, how long the slowest ones took to show their result and what kind of button they were on (like "card"), how long the screen froze, and how long start-up took.',
        'With it go the game version and a rough kind of device: the system and its main version (like iOS 18), the browser engine, phone, tablet or computer, the screen sharpness, the number of processor cores and the memory size the browser reports, and whether the game was opened from the home screen.',
        'It carries no player id, no name, no email, nothing you typed, no cards and no game position. Your IP address is used only for the hourly spam counter (deleted after two days) and is never stored with the note. Notes are deleted after 90 days.',
        'The same switch turns it off: Settings → Share anonymous usage stats.',
      ]),
    }),
    Object.freeze({
      heading: 'Playing online as a guest',
      lines: Object.freeze([
        'We store a random player id, your name (a generated one like MapleFox #7QK2, or one you choose after signing in), your online matches (the moves, the result and the times), and sign-in keys that only work from your device (stored scrambled).',
        'Your IP address is used for a short time to stop spam (counting requests per hour). Those counters are deleted after two days.',
        'A guest with no matches is deleted after 30 days.',
      ]),
    }),
    Object.freeze({
      heading: 'Your progress',
      lines: Object.freeze([
        'With your player we keep your wallet balance and a record of what you earned and spent, the Planet land you hold and your challenges for it, your streaks and achievements, and your campaign and Practice results.',
        'When you are signed in, your settings, lesson and tip progress and skin choices are saved too, so they follow you to your other devices.',
      ]),
    }),
    Object.freeze({
      heading: 'Signing in',
      lines: Object.freeze([
        'Email sign-in uses a one-time code sent by Supabase Auth. We do not store passwords. Google sign-in remains optional.',
        'For Google sign-in, Supabase Auth receives from Google your email address, your name, your profile picture link and your Google account id.',
        'We use them only to recognise you when you sign in again. Our game database keeps just a link between your sign-in and your player. Your email is shown only to you, in Settings.',
        'We never see your Google password, and we never post anything or read anything else from your Google account.',
        'When you sign in, we note the country your connection comes from (worked out from the network, never your exact location) and show it on your profile.',
      ]),
    }),
    Object.freeze({
      heading: 'Chat',
      lines: Object.freeze([
        'Duel chat messages are kept with the match and deleted after 90 days. The Planet chat keeps only its newest 30 messages; older ones are deleted.',
        'When you report a message, we keep a copy of it with your report so it can be reviewed. If a player is reported, we may read the messages involved.',
        'Rude words are hidden automatically before a message is stored.',
      ]),
    }),
    Object.freeze({
      heading: 'Your inbox',
      lines: Object.freeze([
        'When you are signed in, the main menu has an inbox with news about your games and your land, and messages from us. We keep the messages we send you and the time you last opened the inbox.',
        'Messages leave your inbox after 60 days. All of it is deleted with your player.',
      ]),
    }),
    Object.freeze({
      heading: 'Problem reports',
      lines: Object.freeze([
        'When you use Report a problem, or the game crashes, we receive your message, your player id, the app version, your device type, screen size, browser and language (the browser’s user agent), your game settings, the game position (turn and step), the online match id if you are in one, the last few animation steps, the error details of a crash, and how quickly the game has responded so far (tap and freeze times). Never your cards, your email or your sign-in keys.',
        'Problem reports, and the copies of chat messages kept with a report, are deleted after 12 months.',
      ]),
    }),
    Object.freeze({
      heading: 'Who handles the data',
      lines: Object.freeze([
        'FUTASAKU is run by Patryk Socha, who is responsible for the data described here.',
        'Supabase runs our game server and database, in the EU (Ireland).',
        'GitHub Pages delivers the website itself. Apple’s App Store and Google Play deliver the apps.',
        'Google handles signing in with Google.',
        'Each of them may keep short technical logs, such as IP addresses, under their own privacy policies.',
      ]),
    }),
    Object.freeze({
      heading: 'Deleting your data',
      lines: Object.freeze([
        'Settings → Delete my account (Delete my data, for a guest) works at once: your sign-in and your email address are deleted, and so are your name, country, chat messages, saved progress and settings, Practice results and streaks, wallet, Planet land and the visit counts kept for your player. Every device signed in as you is signed out.',
        FINISHED_MATCH_HISTORY_AFTER_DELETION,
        'Problem reports you sent are kept without your player id, and deleted after 12 months.',
        'If you cannot open the game, futasaku.com/delete-account says how to ask us instead. To ask what we hold about you, email info@futasaku.com.',
        'You can also remove FUTASAKU from your Google account at myaccount.google.com/permissions.',
      ]),
    }),
    Object.freeze({
      heading: 'Children',
      lines: Object.freeze([
        'FUTASAKU is not made for children under 13, and we do not knowingly collect their data.',
      ]),
    }),
    Object.freeze({
      heading: 'Contact',
      lines: Object.freeze([
        'Any question about your data, or a request to see or remove it: info@futasaku.com. We reply within 30 days.',
      ]),
    }),
    Object.freeze({
      heading: 'Changes',
      lines: Object.freeze([
        'If this policy changes, the date above changes with it. A big change is announced in the game first.',
      ]),
    }),
  ]),
  close: 'Close',
});

/**
 * The page futasaku.com/delete-account (official launch, owner 2026-12-14). Google Play asks every app
 * with accounts for a web address where a player can ask for deletion without the app. Rendered like
 * /privacy (web/build/privacy-page.ts); web/tests/delete-account-page.test.ts keeps it true.
 */
export const DELETE_ACCOUNT = Object.freeze({
  title: 'Delete your account',
  updated: PRIVACY.updated,
  intro: 'How to delete your FUTASAKU account, or your data as a guest, and what happens to it.',
  sections: Object.freeze([
    Object.freeze({
      heading: 'In the game',
      lines: Object.freeze([
        'Open FUTASAKU (the app, or futasaku.com) and go to Settings.',
        `Signed in: tap ${ACCOUNT.deleteAccount}, then ${ACCOUNT.deleteConfirm}.`,
        `Playing as a guest: tap ${ACCOUNT.deleteGuestData}, then ${ACCOUNT.deleteConfirm}.`,
        'It happens at once, and FUTASAKU starts again as a new guest.',
      ]),
    }),
    Object.freeze({
      heading: 'If you cannot open the game',
      lines: Object.freeze([
        'Email info@futasaku.com from the address you sign in with, and ask for your account to be deleted. We do it within 30 days and tell you when it is done.',
      ]),
    }),
    Object.freeze({
      heading: 'What is deleted',
      lines: Object.freeze([
        'Your sign-in and your email address.',
        DELETED_WITH_THE_PLAYER,
        'Your Practice streaks, achievements, skin choices and the visit counts kept for your player.',
      ]),
    }),
    Object.freeze({
      heading: 'What is kept',
      lines: Object.freeze([
        FINISHED_MATCH_HISTORY_AFTER_DELETION,
        'Problem reports you sent are kept without your player id, and deleted after 12 months.',
        'Our hosting providers may keep short technical logs (such as IP addresses) under their own privacy policies.',
      ]),
    }),
  ]),
});

/** Practice, Blitz or Face Down tapped while another of those games is unfinished (web/src/menu/practice-ask.ts). */
export const PRACTICE_ASK = Object.freeze({
  title: (saved: string): string => `Your ${saved} game is unfinished.`,
  body: 'A new game ends it.',
  resume: (saved: string): string => `Continue ${saved}`,
  start: (next: string): string => `New ${next} game`,
  blitz: 'Blitz',
  faceDown: 'Face Down',
  /** A saved game with no tier of its own (the one offered while an opponent is looked for). */
  practice: 'Practice',
});

/**
 * Campaign mode. Every word a player reads on the campaign surfaces lives here; the ten level
 * NAMES are level data (`src/campaign/levels.ts`), exactly as the tutorial's lesson lines are.
 * The copy stays in the game's own voice and promises nothing the game does not do.
 */
export const CAMPAIGN = Object.freeze({
  /**
   * The restart rest (owner, 2026-11-01): five new deals in a row without a move rest the campaign
   * for an hour. One quiet sheet: a title, the minutes left, one key.
   */
  restTitle: 'Campaign resting',
  restBody: (minutes: number) => `Back in ${minutes} min.`,
  restOk: 'OK',
  /** the main menu entry that opens the campaign */
  title: 'Campaign',
  /** the main menu entry that keeps the old difficulty picker */
  classic: 'Classic vs AI',
  /** the level screen heading. The player-facing progression is never called "Campaign": the game
   *  simply has LEVEL 1, LEVEL 2, … (owner brief, 2026-10-17). */
  heading: 'Levels',
  /** the prominent button that resumes an unfinished campaign match */
  resume: 'Resume',
  /** the prominent button that opens the current level when nothing is unfinished */
  play: 'Continue',
  /** The question asked when the player enters a level that has an unfinished saved match (owner
   *  decision, 2026-10-19: there is no resume on the main menu, so entering always asks). When the
   *  save belongs to the level being entered, the question and both answers are about THAT level;
   *  when it belongs to another level, they name both honestly. */
  askTitle: (saved: number, next: number): string =>
    saved === next ? `Level ${saved} is unfinished.` : 'Another level is unfinished.',
  askBody: (saved: number, next: number): string =>
    saved === next
      ? `Continue level ${saved} where you left off, or start it over?`
      : `Level ${saved} is still in progress. Start level ${next} instead?`,
  /** continue the saved match on the level being entered */
  askContinue: (level: number): string => `Continue level ${level}`,
  /** throw that saved match away and play the level from its opening */
  askRestart: (level: number): string => `Start level ${level} over`,
  /** the saved match is a different level: resume it, or start the level being entered */
  askResume: (saved: number): string => `Resume level ${saved}`,
  askStart: (next: number): string => `Start level ${next}`,
  /** the state words on a level tile (a completed tile is tapped to replay it) */
  completed: 'Completed',
  current: 'You are here',
  locked: 'Locked',
  /** small progress line under the heading, e.g. "3 of 10 complete" */
  progress: (done: number, total: number): string => `${done} of ${total} complete`,
  /**
   * The caption under the PLAY submenu's LEVEL <n> key (owner direction, 2026-10-23): "3 of 10
   * lessons completed". It is deliberately its own key rather than `progress`, because this line
   * counts LESSONS in the level's own chapter (levels 1-10 are the tutorial), while the campaign
   * screen's `progress` counts every level built. The line retires once the chapter is finished.
   */
  lessonsCompleted: (done: number, total: number): string => `${done} of ${total} lessons completed`,
  /** the chapter label, e.g. "Chapter I" (Roman numeral from the chapter number) */
  chapterName: (chapter: number): string =>
    `Chapter ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][chapter - 1] ?? chapter}`,
  /** chapter titles + subtitles, keyed by the chapter id in src/campaign/levels.ts */
  chapters: Object.freeze({
    'first-growth': Object.freeze({
      title: 'First Growth',
      subtitle: 'Ten gentle levels on the open ground.',
    }),
    'broken-ground': Object.freeze({
      title: 'Broken Ground',
      subtitle: 'Ten levels of broken ground, with a way round.',
    }),
    'narrow-paths': Object.freeze({
      title: 'Narrow Paths',
      subtitle: 'Ten narrow levels where space must be won.',
    }),
    'hollow-ground': Object.freeze({
      title: 'Hollow Ground',
      subtitle: 'Ten boards that ask you to read the route.',
    }),
    'gold-country': Object.freeze({
      title: 'Gold Country',
      subtitle: 'Ten boards where the ground is worth fighting for.',
    }),
    'the-long-way': Object.freeze({
      title: 'The Long Way',
      subtitle: 'Ten boards where the short path is a trap.',
    }),
    'broken-crown': Object.freeze({
      title: 'Broken Crown',
      subtitle: 'Ten boards where every shape is broken on purpose.',
    }),
    'the-bridges': Object.freeze({
      title: 'The Bridges',
      subtitle: 'Ten boards split by a river. Hold your crossing.',
    }),
    'uneven-ground': Object.freeze({
      title: 'Uneven Ground',
      subtitle: 'Ten boards that are not fair. Win anyway.',
    }),
    'the-last-garden': Object.freeze({
      title: 'The Last Garden',
      subtitle: 'Ten last boards, every lesson at once.',
    }),
  }) as Readonly<Record<string, { title: string; subtitle: string }>>,
  /** a level's spoken label. The owner removed level and chapter NAMES everywhere (2026-10-16), so
   *  this is the number alone: "Level 4". */
  levelLabel: (number: number): string => `Level ${number}`,
  /** resume the campaign match exactly where it stopped */
  resumeHint: 'Your level is unfinished.',
  savedOnDevice: 'Progress saved on this device.',
  /** the log line when a campaign level opens (Level N · name) */
  started: (number: number): string => `Level ${number}`,
  /** the campaign finish title after a win: "Level 6 Complete" (owner, 2026-10-24: capital C, it is
   *  the outcome word of the lockup and reads as a stamp, not a sentence tail). */
  levelWon: (number: number): string => `Level ${number} Complete`,
  /** the finish screen's secondary way out, back to the level list */
  back: 'Back to levels',
  /**
   * The finish screen's LEADING action after a won level (owner direction, 2026-10-16): the next
   * level starts straight away, so the player never has to walk back to the list to pick it. The
   * list stays one tap away as the secondary action.
   */
  nextLevel: 'Next level',
  /** the finish screen's note after the last level of the campaign as built */
  chapterDone: 'Chapter complete. More levels are on the way.',
});

// ======================================================================================
// LESSONS — levels 1-10 are the tutorial (/3 onboarding line, 2026-10-18).
//
// Every word a player reads in a teaching level. The DISPLAY (the cockpit's LED) says what to do
// now: a short action line, never a lone word. The INFO BOX (#lesson-plate) explains: one full
// sentence, shown once, dismissed by a tap anywhere. A wrong tap is answered on the display.
// One word list: Draw pile, Throw pile, Grow, Bloom, Bomb, Blast, points, home. Bloom is never
// "set" or "run"; no tile colours. Scoring words follow SPEC ("Ending the game").
// docs/game/LESSON-SCRIPTS.md holds the same text beat by beat; web/tests/lesson-words.test.ts pins both.
// ======================================================================================
/** THE PLANET: the Territory's name and words on the staging copy (owner, 2026-11-04). */
export const PLANET = Object.freeze({
  title: 'THE PLANET',
  menu: 'The Planet',
  controls: 'The Planet. Drag or use the arrow keys to turn it. Pinch or use plus and minus to zoom. Enter selects the tile in the middle.',
  unavailable: 'The Planet needs WebGL, which this device has turned off.',
  /** The ranking's meter (owner, 2026-11-04: "x/2347 ... tiles on the planet taken ... phrase it better"). */
  grown: 'PLANET GROWN',
  grownSpoken: (taken: string, total: string) => `${taken} of ${total} tiles on the planet are grown`,
  /** A tap on one of the twelve black pentagons. */
  pentagon: 'Black stone: nothing grows here. Try any hexagon.',
});

export const LESSON = Object.freeze({
  // ---- the display: what to do now (never more than three words) ----
  // Owner, 2026-10-20: the LED is small and read at a glance, so the action is at most three
  // words ("TAP THE DRAW PILE" -> "TAP DRAW PILE"). The game's own names stay: DRAW PILE and
  // THROW PILE, never "discard". The box keeps the full sentences below.
  tapDraw: 'TAP DRAW PILE',
  tapThrowPile: 'TAP THROW PILE',
  chooseCard: 'CHOOSE A CARD',
  tapTile: 'TAP LIT TILE',
  tapTiles: 'TAP LIT TILES',
  throwCard: 'THROW A CARD',
  tapThrow: 'TAP »',
  tapBloom: 'TAP BLOOM',
  tapBlast: 'TAP BLOOM',
  chooseBomb: 'CHOOSE THE BOMB',
  // Owner, 2026-10-24: never "their" on the display, and (2026-10-19) never a tile colour: the
  // tile to take is the lit one.
  bombTile: 'BOMB LIT TILE',
  tapTheirTile: 'TAP LIT TILE',
  tapLastSide: 'TAP LAST SIDE',
  // a power's once-ever hello (the card itself glows)
  bloomHello: 'TAP TO BLOOM',
  bombHello: 'TAP THE BOMB',
  theirTurn: 'WAIT',
  lastCards: 'LAST CARDS',
  lastTurn: 'LAST TURN',
  // level 1's first three explanations: the display welcomes, it scrolls and never competes with
  // the box (owner, 2026-10-22: it used to blink DRAW DRAW DRAW while the box was being read)
  welcome: 'HELLO ♥ WELCOME ♥',
  // ---- the info box: explanations, one full sentence each ----
  yourHomeLine: 'This is your home. Grow out from it, tile by tile.',
  theirHomeLine: 'To win: surround their home, or hold more tiles when the Draw pile runs out.',
  tapDrawLine: 'Every turn: Draw, Grow, Throw. Start by taking a card.',
  growLine: 'Grow: drag a card onto the board, or tap it and then a lit tile.',
  // Owner's word list (2026-10-20, "Draw pile / Throw pile"): keep the online line's wording.
  throwLine: 'Throw: swipe up, or tap the Throw pile. That ends your turn.',
  youGrewLine: 'A tile keeps its card’s number. Higher is harder to take.',
  biggerWinsLine: 'Put a higher card on your own tile to make it stronger.',
  // "Take", not "Cut": a cut is level 4's idea (breaking the chain), and the two never share a name (owner, 2026-10-24).
  takeTileLine: 'Put a higher card on their tile to take it.',
  rocksBlockLine: 'Nothing grows on rock.',
  goldDoubleLine: 'Gold tiles are worth two points.',
  cutLinkLine: 'This tile joins their land to their home. Take it.',
  witheredLine: 'Tiles cut off from home wither.',
  cardsThatBloomLine: 'Three of one number, or three in a row in one suit, make a Bloom.',
  bloomedLine: 'Bloom grows several tiles at once. You can still Grow.',
  surroundLine: 'Fill every space around their home and you win at once.',
  bombLine: 'A Bomb clears one of their tiles beside yours, even a 9. It uses your Grow.',
  blastLine: 'Two Bombs make a Blast. It clears their tiles on and around the target. Homes are safe.',
  freeGrowLine: 'Blast clears several tiles at once. You can still Grow.',
  pileGoldLine: 'When the Throw pile glows gold, its top card completes a Bloom.',
  // the last lesson's send-off, before the first real game (owner, 2026-10-24), verbatim
  firstGameLine: 'You are ready now for your first game of Futasaku. Good luck!',
  optionalLine: 'Tap » to skip, and save your cards for later.',
  // right after the skip, the Undo key lit (owner, 2026-10-22)
  undoLine: 'Undo your moves any time before you Throw.',
  lastTurnLine: 'The Draw pile is empty. This is your last turn.',
  theirTurnLine: 'They Draw, Grow and Throw too.',
  restartLine: 'This lesson cannot finish from here.',
  // the one button the box ever holds, only while the lesson cannot finish (owner, 2026-10-22)
  startAgain: 'START AGAIN',
  // finish cards: the one idea learned, with a small mark, then the way on
  learned: 'YOU LEARNED',
  /**
   * A WON lesson's finish title (owner, 2026-11-12): the level is the kicker, LEARNED the outcome —
   * the same two-line lockup a campaign win uses (Level 12 / Complete). A lesson LOSS never shows
   * it; the card keeps the honest `resultTitle` ("You lost" / "A draw").
   */
  learnedTitle: (level: number): string => `Lesson ${level} Learned`,
  wonOnPoints: 'More points. You won!',
  wonByKo: 'You surrounded their home.',
  goldDecided: 'Gold put you ahead.',
  canPlay: 'YOU CAN PLAY FUTASAKU',
  // Level 10 is itself the big board now (owner, 2026-11-04): what follows is Chapter II.
  canPlayLine: 'Next: Chapter II, Broken Ground.',
  // wrong taps (the engine says why; these are its words)
  drawFirst: 'DRAW FIRST',
  notYet: 'NOT YET',
  tapLit: 'TAP THE LIT ONE',
  connect: 'CONNECT TO YOUR HOME',
  rockBlocks: 'ROCK BLOCKS THIS',
  isTheirHome: 'HOMES ARE SAFE',
  isYourHome: 'THAT IS YOUR HOME',
  /** level 1 withholds Overgrow: a tap on their tile with a higher card says why, not "too weak" */
  theirTileSafe: 'THEIR TILE IS SAFE',
  tooWeak: (card: number, tile: number): string => `TOO WEAK: ${card} VS ${tile}`,
  ownTile: 'YOUR TILE NEEDS A HIGHER CARD',
  mustTouch: 'MUST TOUCH YOUR TILES',
  homesSafe: 'HOMES ARE SAFE',
  pickFirst: 'PICK A CARD FIRST',
  oneDraw: 'ONE CARD PER TURN',
  bloomNeeds: 'THREE CARDS OR MORE',
  bloomMatch: 'SAME NUMBER, OR COUNTING UP',
  theirTurnNow: 'WAIT',
  /**
   * The tutorial's lesson names, one per teaching beat (owner, 2026-11-01: "in tutorial in settings
   * in level 1-9 give each lesson a short name", then "make the names of lessons match the action
   * they re teaching in each"). Shown beside the lesson's number in Settings → Tutorial, and
   * nowhere else: the info box never carries a level name (docs/game/LESSON-SCRIPTS.md).
   *
   * Owner, 2026-11-01 (second direction): a name NAMES THE ACTION the lesson drills, in the player's
   * own words — Draw / Grow / Throw, Strengthen / Take, Cut, Bloom, Surround, Bomb, Blast, the Throw
   * pile. It is deliberately not a poetic chapter title: a player scanning Settings should be able
   * to see which lesson teaches the move they are stuck on. So a name may be a single word when the
   * action IS one word ("Bloom", "Bomb", "Blast"), and it must never be the rule read back as a
   * sentence.
   *
   * Level 10 is the send-off, not a teaching beat, so it has no name and no placeholder. This is
   * the ONE map: a component reads it, never a name of its own. Pinned by
   * web/tests/lesson-names.test.ts.
   */
  names: Object.freeze({
    1: 'Draw and Throw',
    2: 'Strengthen',
    3: 'Rock and Gold',
    4: 'Cut the Link',
    5: 'Bloom',
    6: 'Surround',
    7: 'Bomb',
    8: 'Blast',
    9: 'Throw Pile',
  } as Readonly<Record<number, string>>),
});

/**
 * THE SHORT COURSE (web/src/lessons/course.ts; owner, 2026-12-27: three games instead of ten lessons). Its
 * games say LESSON's sentences; these are the few it needs of its own.
 */
export const COURSE = Object.freeze({
  aimLine: 'Surround their home to win.',
  pointsLine: 'A tile is one point. When the Draw pile runs out, most points wins.',
  learnedOne: 'DRAW, GROW, THROW',
  learnedTwo: 'BLOOM AND BOMB',
  learnedThree: 'THE WHOLE GAME',
  complete: (level: number): string => `Level ${level} Complete`,
});

/**
 * THE NEW START'S WORDS (owner, 2026-12-31: "Show text but in a pop up way over the screen ... just things that should
 * really be explained in text"). One idea each, once, at the moment it matters; nine words at most,
 * and no full stop (owner, same day: "should look organic ... no dots at the end of sentence ... clear short messages").
 */
export const FIRST_WORDS = Object.freeze({
  // game 1
  aim: 'Surround their home to win',
  grow: 'Grow from your home',
  toss: 'Throw a card to end your turn',
  bloom: 'Three of one number make a Bloom',
  // game 2
  gold: 'Gold is worth two points',
  fell: 'Tiles cut off from home fall',
  take: 'A higher card takes the tile',
  bomb: 'A Bomb beats any tile',
  points: 'Last card, most points wins',
  extra: 'A Bloom is extra, you can still grow',
  // game 3
  rock: 'Nothing grows on rock',
  strong: 'A higher card makes it stronger',
  pile: 'You can take the card they threw',
  row: '5, 6, 7 of one kind Bloom too',
  blast: 'Two Bombs make a Blast',
  finish: 'Your move, finish it',
  // level 4
  free: 'Your game now, play your way',
});

/**
 * THE BULB'S ANSWERS (web/src/logic/bulb.ts, docs/game/BULB.md). One line under the light: what it is, then why.
 * Short enough to read in a second, words an eight-year-old knows, a number or a place in every one.
 */
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const count = (n: number): string => WORDS[n] ?? String(n);
const Count = (n: number): string => { const w = count(n); return w.charAt(0).toUpperCase() + w.slice(1); };
/** "Three 7s" or "5, 6, 7": the cards of a Bloom, by their numbers. */
const bloomCards = (ranks: readonly number[]): string =>
  ranks.every((r) => r === ranks[0]) ? `${Count(ranks.length)} ${ranks[0]}s` : [...ranks].sort((a, b) => a - b).join(', ');
export const BULB = Object.freeze({
  /** The key's names: a tap, and what holding it does. */
  key: 'Show me', keyTitle: 'Show me. Hold for the rules',
  win: { grow: 'Grow here and win', bomb: 'Bomb here and win', blast: 'Blast here and win' },
  // a Bloom
  bloomWin: (r: readonly number[]): string => `${bloomCards(r)}. Bloom and win`,
  bloomCut: (r: readonly number[], n: number): string => `${bloomCards(r)}. Bloom and cut ${count(n)}`,
  bloomTake: (r: readonly number[], n: number): string => `${bloomCards(r)}. Bloom and take ${count(n)}`,
  bloomGold: (r: readonly number[]): string => `${bloomCards(r)}. Bloom on gold`,
  bloom: (r: readonly number[]): string => `${bloomCards(r)}. Bloom here`,
  // one card on their tile
  cut: (s: number, n: number): string => `Take the ${s}. It cuts ${count(n)}`,
  takeByMine: (s: number): string => `Take the ${s} by your home`,
  takeByTheirs: (s: number): string => `Take the ${s} by their home`,
  takeGold: (r: number): string => `Your ${r} takes their gold`,
  take: (r: number, s: number): string => `Your ${r} takes their ${s}`,
  // one card on my own tile
  hold: (n: number, r: number): string => `This tile holds ${count(n)}. Make it ${/^8/.test(String(r)) ? 'an' : 'a'} ${r}`,
  stronger: (s: number, r: number): string => `Make this ${s} ${/^8/.test(String(r)) ? 'an' : 'a'} ${r}. Harder to take`,
  // one card on free ground
  siege: (left: number): string => `Grow by their home. ${Count(left)} side${left === 1 ? '' : 's'} left`,
  guardHome: 'Grow here. It guards your home',
  secondWay: 'Grow here. A second way home',
  gold: 'Grow on gold. It counts two',
  closer: (r: number): string => `Grow the ${r} here, closer to them`,
  grow: (r: number): string => `Grow the ${r} here. More land`,
  // the Bomb and the Blast
  bombCut: (s: number, n: number): string => `Bomb the ${s}. It cuts ${count(n)}`,
  bombByMine: (s: number): string => `Bomb the ${s} by your home`,
  bombTop: 'Bomb the 9. No card beats it',
  bomb: (s: number): string => `Bomb the ${s} here`,
  blast: (n: number): string => `Two Bombs. ${Count(n)} tiles go`,
  // Draw, Throw, and stopping
  pileSet: (r: number, n: number): string => `Take the ${r}. Now ${count(n)} ${r}s`,
  pileRow: (r: number, row: readonly number[]): string => `Take the ${r}. Now ${[...row].sort((a, b) => a - b).join(', ')}`,
  pile: (r: number): string => `Take the ${r}. You can use it`,
  drawInstead: (r: number): string => `The ${r} won't help. Draw a card`,
  draw: 'Draw a card',
  toss: (r: number): string => `Throw the ${r}. You need it least`,
  tossBomb: 'Throw a Bomb. You have more',
  keep: 'Keep your cards now. Skip',
  grown: 'Enough for this turn. Skip',
  // danger: says what, never what to do about it
  homeLeft: (left: number): string => `Your home has ${count(left)} side${left === 1 ? '' : 's'} left`,
  weak: (n: number): string => `This tile holds ${count(n)}. Guard it`,
  // the rules of the step: online, and wherever no move may be named
  ruleDraw: 'Draw a card, or take the one they threw',
  ruleDrawOnly: 'Draw a card',
  ruleBloom: 'These cards can Bloom',
  ruleGrow: 'These cards can grow',
  rulePlace: (r: number | null): string => (r === null ? 'The Bomb can go here' : `The ${r} can grow here`),
  ruleSkip: 'No card can grow now. Skip',
  ruleThrow: 'Throw a card to end your turn',
  theirs: 'Their turn now',
});

/** Modes open as you play (web/src/logic/unlocks.ts): one line in PLAY, one on the win that opened it. */
const MODE_NAMES = Object.freeze({ practice: 'Practice', online: 'Play online', planet: 'The Planet', 'face-down': 'Face Down', ranked: 'Ranked' });
type ModeName = keyof typeof MODE_NAMES;
export const UNLOCKS = Object.freeze({
  opened: (modes: readonly ModeName[]): string =>
    modes.length ? `${modes.map((m) => MODE_NAMES[m]).join(' and ')} ${modes.length > 1 ? 'are' : 'is'} open.` : '',
  /** What a shut key says when it is tapped (web/src/menu/shut-door.ts). */
  finishLevel: (level: number): string => `Finish level ${level}`,
});

/** What is next, on the card of a won level (web/src/logic/next-goal.ts). */
export const NEXT_GOAL = (g: { what: 'practice' | 'online' | 'skin' | 'board'; left: number; skin?: string }): string =>
  `${g.left} more ${g.left === 1 ? 'level' : 'levels'} to ${g.what === 'practice' ? MODE_NAMES.practice : g.what === 'online' ? MODE_NAMES.online : g.what === 'skin' ? `the ${g.skin} skin` : 'a new board'}`;

/** THE INBOX (docs/online/INBOX.md): the menu's small tray, for signed-in players. Its messages are the server's words. */
export const INBOX_COPY = Object.freeze({
  title: 'Inbox', close: 'Close',
  key: (fresh: number): string => (fresh ? `Inbox, ${fresh} new` : 'Inbox'),
  fresh: 'New', loading: 'One moment', empty: 'Nothing here yet', offline: 'No connection', again: 'Try again',
  /** How long ago, in as few words as a list needs: `date` is the day itself, for anything older than a week. */
  when: (ms: number, date: string): string => {
    const minutes = Math.floor(ms / 60_000), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
    return minutes < 2 ? 'Now' : hours < 1 ? `${minutes} min` : days < 1 ? `${hours} ${hours === 1 ? 'hour' : 'hours'}`
      : days < 7 ? `${days} ${days === 1 ? 'day' : 'days'}` : date;
  },
});

/** RANKED (docs/game/RANKED.md): your rank is a number, 1 to 9, like the tiles. */
export const RANKED_COPY = Object.freeze({
  title: 'Ranked', close: 'Close', find: 'Find a game', stop: 'Stop', playOnline: 'Play online', signIn: 'Sign in', again: 'Try again',
  about: 'Live, 30 seconds a turn',
  yourRank: 'Your rank',
  rankAria: (rank: number): string => `Your rank is ${rank} of 9.`,
  toGo: (left: number): string => `${left} ${left === 1 ? 'game' : 'games'} until your rank`,
  looking: (seconds: number): string => `Looking for a player ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
  quiet: 'Nobody is here yet. Still looking.',
  stopped: {
    account: 'Ranked needs an account',
    busy: 'Finish your live game first.',
    full: 'You have too many open games. Finish one first.',
    closed: 'Ranked is resting. Try again soon.',
    offline: 'No connection.',
  },
  /** The result card's corner. */
  result: (r: { rated: boolean; before: number | null; after: number | null; left: number }): string =>
    !r.rated ? 'Ranked: not counted'
      : r.after === null ? `Ranked: ${r.left} to go`
        : r.before !== null && r.before !== r.after ? `Rank ${r.after}, ${r.after > r.before ? 'up' : 'down'} from ${r.before}` : `Rank ${r.after}`,
});

/** Match chat: stable phrase IDs are stored, labels are translated at render time.
 * A localisation integration can replace this copy object; never persist translated phrases. */
export const MATCH_CHAT = {
  title: 'Match chat', open: 'Open match chat', close: 'Close chat', you: 'You', opponent: 'Opponent',
  empty: 'A little company across the board.',
  // Owner, 2026-10-26: chat can be sent at any point in an active match. The old sentence promised
  // the opponent-turn rule that no longer exists.
  available: 'Chat is open for this match',
  ended: 'Match ended · history only',
  message: 'Message', send: 'Send', pending: 'Sending…', sent: 'Sent', failed: 'Not sent',
  retry: 'Retry', discard: 'Discard', older: 'Earlier messages', newer: 'New messages',
  quickPhrases: 'Quick phrases', messageActions: 'Message actions',
  reconnecting: 'Live updates reconnecting…', offline: 'Offline · draft saved',
  opponentOnline: 'Opponent online', opponentOffline: 'Opponent offline', opponentUnknown: 'Opponent status unavailable',
  // A direct mute key in the chat header (owner, 2026-10-26): no ··· menu any more.
  mute: 'Mute chat', unmute: 'Unmute chat',
  // The cockpit chat key's accessible name while this player has muted this match.
  mutedToggle: 'Chat muted for this match',
  // The quiet line the OTHER player reads. It states the fact only: no reason, no timestamp.
  opponentMuted: 'Opponent muted chat for this match.',
  block: 'Block chat with opponent', blockShort: 'Block',
  unblock: 'Unblock opponent', unblockShort: 'Unblock',
  blocked: 'Chat blocked · history only',
  report: 'Report message',
  // Reporting always mutes this match too (owner, 2026-10-26).
  reportConfirm: 'Report and mute', reportDone: 'Report sent for review. Chat muted.',
  abuse: 'Abusive message', spam: 'Spam', other: 'Other', cancel: 'Cancel',
  loading: 'Connecting chat…', unavailable: 'Chat unavailable · try again', reconnect: 'Reconnect chat',
  error: 'Couldn’t complete that. Try again.', rate: 'Give your opponent a moment.',
  unread: (n: number) => `${n} unread ${n === 1 ? 'message' : 'messages'}`,
  remaining: (n: number) => `${n} characters remaining`,
  phrases: { 'good-luck': 'Good luck!', 'nice-move': 'Nice move!', gg: 'GG' },
};

/**
 * THE DESK WINDOW (owner, 2026-12-18): on a computer, one window above the cockpit holds
 * the match chat, the Planet and the global chat (web/src/app/desk-window.ts). Each key's name is
 * what its tooltip says.
 */
/** The match window on a phone (app/hand-window.ts). */
export const HAND_WORDS = Object.freeze({
  open: 'Planet and chat',
  close: 'Back to the board',
  yourTurn: 'Your turn',
  theirTurn: 'Their turn',
  score: (mine: number, theirs: number): string => `You ${mine}, opponent ${theirs}`,
});

export const DESK = Object.freeze({
  window: 'Match window',
  /** The key in the corner that opens it, and shuts it. */
  open: 'Planet and chat',
  close: 'Close',
  keys: 'Show in the window',
  chat: 'Match chat',
  planet: 'The Planet',
  world: 'Global chat',
  /** A free tile on the window's Planet: growing waits for the finish card. */
  freeTile: 'EMPTY · GROW IT AFTER THE MATCH',
  /** Nothing chosen yet on the window's Planet. */
  planetHint: 'PICK A TILE TO SEE WHOSE IT IS',
});
