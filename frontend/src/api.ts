import type { Sheet } from "./games/live";

export type Me = { username: string; is_admin: boolean };
/** color: "#RRGGBB", null only if every palette colour was taken when they were added. */
export type Player = { id: number; name: string; color: string | null };
export type PlayerColor = { hex: string; name: string };
export type Game = {
  id: number;
  name: string;
  scoring_type: string;
  /** The built-in game's key (a game module, see src/games/), or null for a game an admin added. */
  built_in: string | null;
  /** Off hides it from the pickers; its plays stay. */
  enabled: boolean;
  /** Whether Keep score can score it: it's built in and its module is still in Ledger. */
  keeps_score: boolean;
};
export type ScoringType = { key: string; label: string; description: string; entry: "scores" | "winners" };
export type Result = {
  player_id: number;
  player_name: string;
  /** Null for scoring types without scores. */
  score: number | null;
  /** 1 = first, ties share. Null when not placed (e.g. didn't win a "pick the winner" game). */
  rank: number | null;
  is_winner: boolean;
};
export type Play = {
  id: number;
  game_id: number;
  game_name: string;
  scoring_type: string;
  played_on: string;
  results: Result[];
  winner_ids: number[];
  absent_player_ids: number[];
  /** The round sheet, for built-in games scored live. */
  sheet?: Sheet | null;
};
export type NewPlay = {
  game_id: number;
  played_on: string;
  results: { player_id: number; score?: number; won?: boolean }[];
  sheet?: Sheet;
  /** A live game's id: posting the same one again returns the play already saved. */
  live_id?: string;
};

export type WinsRow = { player_id: number; name: string; color: string | null; wins: number; played: number };
export type Stats = {
  /** Games played that match the filters. */
  plays: number;
  /** Games played in the period (ignoring the game filter), most played first. */
  games: { game_id: number; name: string; plays: number }[];
  /** Everyone who played: most wins first. A shared win counts for each winner. */
  total_wins: WinsRow[];
};
export type StatsFilter = { game_id?: number; since?: string };

/** Called when the server says the session has ended, so the app can show the landing page. */
let onSignedOut = () => {};
export function setSignedOutHandler(handler: () => void) {
  onSignedOut = handler;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401) onSignedOut();
  if (!res.ok) {
    let message = `Something went wrong (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data.detail === "string") message = data.detail;
      else if (Array.isArray(data.detail) && data.detail[0]?.msg) message = data.detail[0].msg;
    } catch {
      /* keep the generic message */
    }
    throw Object.assign(new Error(message), { status: res.status });
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  me: () => request<Me>("GET", "/me"),
  logout: () => request<void>("POST", "/auth/logout"),

  players: () => request<Player[]>("GET", "/players"),
  addPlayer: (name: string) => request<Player>("POST", "/players", { name }),
  updatePlayer: (id: number, changes: { name?: string; color?: string }) =>
    request<Player>("PATCH", `/players/${id}`, changes),
  playerColors: () => request<PlayerColor[]>("GET", "/player-colors"),
  deletePlayer: (id: number) => request<void>("DELETE", `/players/${id}`),

  games: () => request<Game[]>("GET", "/games"),
  addGame: (name: string, scoring_type: string) =>
    request<Game>("POST", "/games", { name, scoring_type }),
  updateGame: (id: number, name: string, scoring_type: string) =>
    request<Game>("PUT", `/games/${id}`, { name, scoring_type }),
  switchGame: (id: number, enabled: boolean) => request<Game>("PATCH", `/games/${id}`, { enabled }),
  deleteGame: (id: number) => request<void>("DELETE", `/games/${id}`),

  scoringTypes: () => request<ScoringType[]>("GET", "/scoring-types"),

  plays: () => request<Play[]>("GET", "/plays"),
  addPlay: (play: NewPlay) => request<Play>("POST", "/plays", play),
  deletePlay: (id: number) => request<void>("DELETE", `/plays/${id}`),

  stats: ({ game_id, since }: StatsFilter) => {
    const q = new URLSearchParams();
    if (game_id !== undefined) q.set("game_id", String(game_id));
    if (since) q.set("since", since);
    const qs = q.toString();
    return request<Stats>("GET", `/stats${qs ? `?${qs}` : ""}`);
  },
};
