import type { Round } from "../api";

/**
 * A Skull King game being scored live, round by round. It lives in this
 * browser's localStorage, saved on every tap, so a dropped connection, a
 * reload or a flat battery never loses it. It's only sent to the server, as
 * a normal play with final scores (plus the raw rounds), when the game ends.
 */
export type LiveGame = {
  version: 1;
  /** Sent with the result, so a retry after a lost reply doesn't save the game twice. */
  id: string;
  gameId: number;
  gameName: string;
  playedOn: string;
  /** Who's playing, in the order they sit. */
  playerIds: number[];
  rounds: LiveRound[];
  /** Index into rounds. */
  current: number;
  phase: "bids" | "tricks";
  /** When it was last changed, as an ISO timestamp. */
  savedAt: string;
};

/** Maps are keyed by player id. A round's number is its card count. */
export type LiveRound = {
  cards: number;
  bids: Record<number, number>;
  tricks: Record<number, number>;
  /** Typed by the scorer, plus or minus. Always counts, whatever happened. */
  bonus: Record<number, number>;
};

export const ALL_ROUNDS = Array.from({ length: 10 }, (_, i) => i + 1);

/**
 * Skull King's scoring. Bid 0 and take none: 10 × cards, else lose 10 × cards.
 * Make a bid of 1 or more exactly: 20 per trick, else lose 10 per trick off.
 * Bonuses are whatever the scorer typed, so house rules and expansions just work.
 */
export function roundPoints(cards: number, bid: number, tricks: number, bonus = 0): number {
  const base = bid === 0 ? (tricks === 0 ? 10 * cards : -10 * cards) : bid === tricks ? 20 * bid : -10 * Math.abs(bid - tricks);
  return base + bonus;
}

export function pointsFor(round: LiveRound, playerId: number): number {
  return roundPoints(round.cards, round.bids[playerId] ?? 0, round.tricks[playerId] ?? 0, round.bonus[playerId] ?? 0);
}

/** Each player's total over the first `upTo` rounds (all of them by default). */
export function totals(game: LiveGame, upTo = game.rounds.length): Record<number, number> {
  const t: Record<number, number> = {};
  for (const id of game.playerIds) t[id] = 0;
  for (const r of game.rounds.slice(0, upTo)) for (const id of game.playerIds) t[id] += pointsFor(r, id);
  return t;
}

export function newGame(gameId: number, gameName: string, playedOn: string, playerIds: number[], cards: number[]): LiveGame {
  const zeros = () => Object.fromEntries(playerIds.map((id) => [id, 0]));
  return {
    version: 1,
    id: newId(),
    gameId,
    gameName,
    playedOn,
    playerIds,
    rounds: [...cards].sort((a, b) => a - b).map((c) => ({ cards: c, bids: zeros(), tricks: zeros(), bonus: {} })),
    current: 0,
    phase: "bids",
    savedAt: new Date().toISOString(),
  };
}

/** The rounds as the server keeps them, with each player's points worked out. */
export function roundsForServer(game: LiveGame): Round[] {
  return game.rounds.map((r) => ({
    ...r,
    points: Object.fromEntries(game.playerIds.map((id) => [id, pointsFor(r, id)])),
  }));
}

/** Players by total, best first. Leaders only once someone has scored. */
export function ranked(game: LiveGame, t: Record<number, number>) {
  const best = Math.max(...game.playerIds.map((id) => t[id]));
  const started = game.playerIds.some((id) => t[id] !== 0);
  return [...game.playerIds]
    .sort((a, b) => t[b] - t[a])
    .map((id) => ({ id, total: t[id], lead: started && t[id] === best }));
}

/** A random id. randomUUID only exists on https and localhost, so there's a fallback. */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

const KEY = "ledger.liveGame";

// Storage can throw (private mode, blocked site data), so every access is guarded.
export function loadLive(): LiveGame | null {
  try {
    const raw = localStorage.getItem(KEY);
    const g = raw ? (JSON.parse(raw) as LiveGame) : null;
    if (!(g && g.version === 1 && Array.isArray(g.rounds) && g.rounds.length)) return null;
    // Games started before ids get one now, and keep it.
    if (!g.id) {
      g.id = newId();
      saveLive(g);
    }
    return g;
  } catch {
    return null;
  }
}

/** Saves the game and says whether it worked, so the screen can warn if it didn't. */
export function saveLive(game: LiveGame): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(game));
    return true;
  } catch {
    return false;
  }
}

export function clearLive() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
