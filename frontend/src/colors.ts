import type { Player } from "./api";

// Each player keeps the same colour everywhere, based on the order they were added.
const PALETTE = ["#FF8A5B", "#5BC0EB", "#9BE564", "#FFE27A", "#F7A1D3", "#B79CFF", "#7FE3D0", "#FFB86B"];

export function colorFor(playerId: number, players: Player[]): string {
  const ids = players.map((p) => p.id).sort((a, b) => a - b);
  const i = ids.indexOf(playerId);
  return PALETTE[(i < 0 ? playerId : i) % PALETTE.length];
}
