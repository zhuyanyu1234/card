/**
 * Shared room-lifecycle helpers for CasualDO and RoomDO.
 * Pure functions so the cleanup / back-to-lobby rules stay unit-testable in Node.
 */

/** True when at least one non-bot player is currently connected. Bots never count. */
export function hasConnectedHuman(list) {
  return Array.isArray(list) && list.some((p) => p && !p.isBot && p.connected);
}

/**
 * Build the post-game lobby roster for a casual room:
 * - bots are removed (so a 1-human room shows "1/2 人" with an empty seat again)
 * - per-game fields (ready / score / found / trustee) are reset
 * - the existing host is kept when still connected, otherwise the next connected human takes over
 */
export function normalizeCasualLobbyPlayers(players, hostId) {
  const humans = (players || [])
    .filter((p) => p && !p.isBot)
    .map((p) => ({ ...p, ready: false, score: 0, found: 0, trustee: false, host: false }));
  const host =
    humans.find((p) => p.id === hostId && p.connected) ||
    humans.find((p) => p.connected) ||
    humans.find((p) => p.id === hostId) ||
    humans[0] ||
    null;
  if (host) host.host = true;
  return { players: humans, hostId: host ? host.id : "" };
}
