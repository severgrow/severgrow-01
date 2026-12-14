// The in-memory twin of erase.ts for the dev server and the browser suites (MemoryStorage). The
// memory store keeps no Seeds, land or chat, so erasing is: the sign-in link, every token, and the
// name — the same outcome a player sees from the real database.
import type { MemoryStorage } from '../storage/memory.js';
import type { MemoryIdentityLinkStore } from './accounts.js';
import { ERASED_PLAYER_NAME } from './erase-name.js';

export const memoryErase = (storage: MemoryStorage, links: MemoryIdentityLinkStore, now: () => number) =>
  async (playerId: string): Promise<void> => {
    for (let i = links.rows.length - 1; i >= 0; i -= 1) if (links.rows[i]!.playerId === playerId) links.rows.splice(i, 1);
    await storage.revokeTokensOfPlayer(playerId, '', now());
    const player = await storage.playerById(playerId);
    if (player) await storage.updatePlayer({ ...player, kind: 'guest', displayName: ERASED_PLAYER_NAME, upgradedAt: null });
  };
