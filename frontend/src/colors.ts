import type { Player } from "./api";
import { NO_PLAYER_COLOR } from "./tokens";

// Each player has their own colour, picked in Admin > Players and stored on the server.
export function colorFor(playerId: number, players: Player[]): string {
  return players.find((p) => p.id === playerId)?.color ?? NO_PLAYER_COLOR;
}
