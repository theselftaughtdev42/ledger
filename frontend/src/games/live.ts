import type { Inputs, LiveRound, RoundSpec, Rules } from "./types";

/**
 * A game being scored live. It lives in this browser's localStorage, saved on
 * every tap, so a dropped connection, a reload or a flat battery never loses
 * it. It's only sent to the server, as a normal result with the round sheet
 * attached, when the game ends. The same for every game module.
 */
export type LiveGame = {
  version: 2;
  /** The game module's key, e.g. "skull_king". */
  module: string;
  sheetVersion: number;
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
  /** Index into the module's phases. */
  phase: number;
  /** When it was last changed, as an ISO timestamp. */
  savedAt: string;
};

/** The round sheet the server keeps: the same shape for every game. Maps are keyed by player id. */
export type Sheet = {
  module: string;
  version: number;
  rounds: (LiveRound & { points: Record<number, number> })[];
};

/** Every field starts at 0, or as near as its range allows. */
function blank(rules: Rules): Inputs {
  return Object.fromEntries(rules.inputs.map((f) => [f.name, Math.min(Math.max(0, f.min), f.max)]));
}

export function newLive(rules: Rules, gameId: number, gameName: string, playedOn: string, playerIds: number[], rounds: RoundSpec[]): LiveGame {
  return {
    version: 2,
    module: rules.key,
    sheetVersion: rules.sheetVersion,
    id: newId(),
    gameId,
    gameName,
    playedOn,
    playerIds,
    rounds: rounds.map((r) => ({ ...r, inputs: Object.fromEntries(playerIds.map((id) => [id, blank(rules)])) })),
    current: 0,
    phase: 0,
    savedAt: new Date().toISOString(),
  };
}

export function pointsFor(rules: Rules, round: LiveRound, playerId: number): number {
  return rules.points(round.inputs[playerId], round.meta);
}

/** Each player's total over the first `upTo` rounds (all of them by default). */
export function totals(rules: Rules, game: LiveGame, upTo = game.rounds.length): Record<number, number> {
  const t: Record<number, number> = {};
  for (const id of game.playerIds) t[id] = 0;
  for (const r of game.rounds.slice(0, upTo)) for (const id of game.playerIds) t[id] += pointsFor(rules, r, id);
  return t;
}

/** Players by total, best first. Leaders only once someone has scored. */
export function ranked(game: LiveGame, t: Record<number, number>) {
  const best = Math.max(...game.playerIds.map((id) => t[id]));
  const started = game.playerIds.some((id) => t[id] !== 0);
  return [...game.playerIds].sort((a, b) => t[b] - t[a]).map((id) => ({ id, total: t[id], lead: started && t[id] === best }));
}

/** The sheet sent with the result, with each player's points worked out. */
export function toSheet(rules: Rules, game: LiveGame): Sheet {
  return {
    module: game.module,
    version: game.sheetVersion,
    rounds: game.rounds.map((r) => ({
      ...r,
      points: Object.fromEntries(game.playerIds.map((id) => [id, pointsFor(rules, r, id)])),
    })),
  };
}

/** A sheet's totals, worked out from its inputs with the rules (not from its points). */
export function sheetTotals(rules: Rules, sheet: Sheet): Record<number, number> {
  const t: Record<number, number> = {};
  for (const r of sheet.rounds) for (const [id, inputs] of Object.entries(r.inputs)) t[Number(id)] = (t[Number(id)] ?? 0) + rules.points(inputs, r.meta);
  return t;
}

/** A random id. randomUUID only exists on https and localhost, so there's a fallback. */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Before game modules, only Skull King could be scored live, and its game in
 * progress was saved in its own shape (version 1). One still on a phone when
 * Ledger updates is carried over, so it isn't lost.
 */
type V1 = {
  version: 1;
  id?: string;
  gameId: number;
  gameName: string;
  playedOn: string;
  playerIds: number[];
  rounds: { cards: number; bids: Record<number, number>; tricks: Record<number, number>; bonus: Record<number, number> }[];
  current: number;
  phase: "bids" | "tricks";
  savedAt: string;
};

function fromV1(g: V1): LiveGame {
  return {
    version: 2,
    module: "skull_king",
    sheetVersion: 1,
    id: g.id || newId(),
    gameId: g.gameId,
    gameName: g.gameName,
    playedOn: g.playedOn,
    playerIds: g.playerIds,
    rounds: g.rounds.map((r) => ({
      label: `Round ${r.cards}`,
      meta: { cards: r.cards },
      inputs: Object.fromEntries(
        g.playerIds.map((id) => [id, { bid: r.bids?.[id] ?? 0, tricks: r.tricks?.[id] ?? 0, bonus: r.bonus?.[id] ?? 0 }]),
      ),
    })),
    current: g.current,
    phase: g.phase === "tricks" ? 1 : 0,
    savedAt: g.savedAt,
  };
}

const KEY = "ledger.liveGame";

// Storage can throw (private mode, blocked site data), so every access is guarded.
export function loadLive(): LiveGame | null {
  try {
    const raw = localStorage.getItem(KEY);
    const g = raw ? (JSON.parse(raw) as LiveGame | V1) : null;
    if (!(g && Array.isArray(g.rounds) && g.rounds.length)) return null;
    if (g.version === 1) {
      const upgraded = fromV1(g);
      saveLive(upgraded);
      return upgraded;
    }
    if (g.version !== 2 || typeof g.module !== "string" || !g.id) return null;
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
