import type { Player } from "./api";

// Each player has their own colour, picked in Admin > Players and stored on the server.
const FALLBACK = "#FFFFFF";

export function colorFor(playerId: number, players: Player[]): string {
  return players.find((p) => p.id === playerId)?.color ?? FALLBACK;
}
