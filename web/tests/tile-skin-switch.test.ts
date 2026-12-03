// THE TILE-SKIN SWITCH MUST WEAR WHAT THE PLAYER CHOSE (owner report, 2026-11-15: "with chosen
// forest in game it gives me water"). Behaviour, not internals: the switch talks to a server whose
// read is ASYNC, so the order in which a choice and that read arrive is not fixed. Whatever the
// order, the skin the board painter reads (`faSides()`, ui/forestAsh.ts) must be the skin the
// player chose — and the switch must never mark a skin the board is not wearing.
//
// The /test/ path is the surface this switch lives on (it is also live on a localhost dev host);
// `SKIN_SWITCH` is decided once, when the modules load, so the globals are stubbed before the
// dynamic imports below.
//
// THE ADMIN GATE (owner, 2026-11-16): the picker and its server sync now belong to the account
// "RYK" alone (ui/skinChoice.ts). These tests are about the switch's ordering rules, which only
// exist for that account now, so every test signs in as it — the assertions are unchanged.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('location', {
  pathname: '/test/', hostname: 'futasaku.com', search: '', href: 'https://futasaku.com/test/',
});
const storageListeners = new Map<string, (event: { key: string | null; newValue: string | null }) => void>();
vi.stubGlobal('window', {
  addEventListener: (name: string, handler: (event: { key: string | null; newValue: string | null }) => void) => {
    storageListeners.set(name, handler);
  },
});
const data = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => { data.set(k, v); },
  removeItem: (k: string) => { data.delete(k); },
});

const { connectSkinSwitch, disconnectSkinSwitch } = await import('../src/online/skin-switch.js');
// The campaign now gives the sets (owner, 2026-12-03). These cases test the CHOICE, not the lock, so
// they play as a player who has won the whole campaign: every set is theirs (web/tests/skin-locks.test.ts
// pins the locks).
import { CAMPAIGN_SKIN_CHAPTERS, chapterFinaleId } from '../src/player/opponent-skin.js';
const EVERY_CLEAR = CAMPAIGN_SKIN_CHAPTERS.map((_, i) => chapterFinaleId(i + 1)!);
const { chooseSkin, skinChoice, provideCampaignClears, setSkinsAllOwned } = await import('../src/ui/skinChoice.js');
provideCampaignClears(() => EVERY_CLEAR);
setSkinsAllOwned(true); // and owns the sets the shop sells (2026-12-03): every set is theirs
const { faSides } = await import('../src/ui/forestAsh.js');

/** A client whose skin read answers only when the test says so. */
const deferredRead = () => {
  let settle!: (skin: string | null) => void;
  let fail!: (error: Error) => void;
  const answer = new Promise<string | null>((resolve, reject) => { settle = resolve; fail = reject; });
  const client = { worldSkin: () => answer, chooseWorldSkin: async () => 'forest' };
  return { client, settle, fail };
};
let tokens = 0;
const connect = (client: unknown) => connectSkinSwitch(
  client as unknown as Parameters<typeof connectSkinSwitch>[0],
  `token-${++tokens}`,
  () => undefined,
);

/** The signed-in account these tests run as: the one the 2026-11-16 gate allows (ui/skinChoice.ts). */
const signInAsRyk = () => data.set('severgrow.duel.identity.v1', JSON.stringify({
  token: 'ryk-token', playerId: '11111111-1111-4111-8111-111111111111', displayName: 'RYK', kind: 'account',
}));

/** The two facts the owner compares: what the switch marks, and what the board draws. */
const drawn = () => faSides()[0];
const chosen = () => skinChoice().mine;

beforeEach(() => {
  disconnectSkinSwitch();
  data.clear();
  signInAsRyk();
  chooseSkin({ mine: 'water', theirs: 'ash', background: 'slate' });
});

describe('the tile-skin switch and the skin the board draws', () => {
  it('a read that started before the choice can never undo it', async () => {
    const { client, settle } = deferredRead();
    const reading = connect(client);        // the visit's read is in flight
    chooseSkin({ mine: 'forest' });         // the player chooses Forest meanwhile
    settle('water');                        // the older answer finally arrives
    await reading;
    expect(chosen(), 'the choice is still the player\'s').toBe('forest');
    expect(drawn(), 'the board draws the chosen skin').toBe('forest');
  });

  it('shows the browser\'s own choice while the read is in flight, never a default', async () => {
    const { client } = deferredRead();
    void connect(client);
    expect(chosen(), 'nothing has been chosen yet, so the switch must not claim Forest').toBe('water');
    expect(drawn(), 'the board wears the stored skin while the read is pending').toBe('water');
  });

  it('a read that fails leaves the choice exactly as it was', async () => {
    const { client, fail } = deferredRead();
    const reading = connect(client);
    fail(new Error('offline'));
    await expect(reading).resolves.toBeUndefined();
    expect(chosen()).toBe('water');
    expect(drawn()).toBe('water');
  });

  it('takes the account\'s own answer when nothing was chosen since the read started', async () => {
    const { client, settle } = deferredRead();
    const reading = connect(client);
    settle('forest');
    await reading;
    expect(chosen(), 'the account\'s saved skin is the truth for "your tiles"').toBe('forest');
    expect(drawn()).toBe('forest');
  });

  it('an empty answer never writes a default over the browser\'s choice', async () => {
    const { client, settle } = deferredRead();
    const reading = connect(client);
    settle(null);
    await reading;
    expect(chosen(), 'no saved skin is not the same as Forest').toBe('water');
    expect(drawn()).toBe('water');
  });

  it('another tab\'s choice becomes this tab\'s choice, and another channel\'s is ignored', () => {
    const listener = storageListeners.get('storage');
    expect(listener, 'the shared-storage listener is installed with the switch').toBeTypeOf('function');
    // A different channel's key on the same origin is a different line: it must not move this board.
    listener!({ key: 'futa05-test:severgrow.board-skin.v1', newValue: JSON.stringify({ mine: 'toxic' }) });
    expect(chosen(), 'another channel\'s skin is not this one\'s').toBe('water');
    // This channel's own key (channel.ts prefixes it) is this tab's choice too.
    listener!({ key: 'main2:severgrow.board-skin.v1', newValue: JSON.stringify({ mine: 'forest', theirs: 'ash', background: 'slate' }) });
    expect(chosen()).toBe('forest');
    expect(drawn(), 'the board follows the other tab at once').toBe('forest');
  });
});

// THE SKIN BELONGS TO THE ACCOUNT (owner, 2026-11-18: "if i change skin ... on 1 device and then open
// game on another device, it should read the skin i chose on the 1st device. logging in on another
// device that had a different skin shouldn't overwrite it ... changed only when player actually
// changes it"). The account is read again on every visit, not once per session.
describe('the skin chosen on another device', () => {
  it('a device already connected reads the account again and wears the newer choice', async () => {
    let stored = 'water';
    const client = { worldSkin: async () => stored, chooseWorldSkin: async (_t: string, s: string) => s };
    const token = 'same-account-token';
    await connectSkinSwitch(client as never, token, () => undefined);
    expect(chosen()).toBe('water');
    stored = 'toxic';                                   // chosen on the other device
    await connectSkinSwitch(client as never, token, () => undefined);
    expect(chosen(), 'the account\'s newer choice').toBe('toxic');
    expect(drawn()).toBe('toxic');
  });
  it('signing in on a device that wore something else takes the account\'s skin and never writes its own', async () => {
    chooseSkin({ mine: 'ash' });                         // this device's old local look
    const saves: string[] = [];
    const client = { worldSkin: async () => 'forest', chooseWorldSkin: async (_t: string, s: string) => { saves.push(s); return s; } };
    await connectSkinSwitch(client as never, `fresh-${++tokens}`, () => undefined);
    expect(chosen()).toBe('forest');
    expect(saves, 'nothing is written to the account by signing in').toEqual([]);
  });
});
