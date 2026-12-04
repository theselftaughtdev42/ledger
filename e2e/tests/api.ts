import { expect, type APIRequestContext, type TestInfo } from "@playwright/test";

/** Seeded before the tests run (see seed.ts). Everyone plays unless a test marks them away. */
export const PLAYERS = ["Alex", "Sam", "Jo"] as const;
export const GAMES: [string, string][] = [
  ["Skull King", "highest_score"],
  ["Catan", "highest_score"],
  ["Golf", "lowest_score"],
  ["Risk", "pick_winner"],
];

type Named = { id: number; name: string };

// "Ensure" rather than "create": the app may already have made a game itself (e.g. a built-in one).
export async function ensurePlayer(api: APIRequestContext, name: string): Promise<number> {
  const found = ((await (await api.get("/api/players")).json()) as Named[]).find((p) => p.name === name);
  if (found) return found.id;
  const r = await api.post("/api/players", { data: { name } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return (await r.json()).id;
}

export async function ensureGame(api: APIRequestContext, name: string, scoring_type = "highest_score"): Promise<number> {
  const found = ((await (await api.get("/api/games")).json()) as Named[]).find((g) => g.name.toLowerCase() === name.toLowerCase());
  if (found) return found.id;
  const r = await api.post("/api/games", { data: { name, scoring_type } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return (await r.json()).id;
}

export async function playerIds(api: APIRequestContext): Promise<Record<string, number>> {
  const all = (await (await api.get("/api/players")).json()) as Named[];
  return Object.fromEntries(all.map((p) => [p.name, p.id]));
}

export async function logPlay(api: APIRequestContext, gameId: number, results: { player_id: number; score?: number; won?: boolean }[]) {
  const r = await api.post("/api/plays", { data: { game_id: gameId, played_on: "2026-12-01", results } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return (await r.json()).id as number;
}

export async function playsOf(api: APIRequestContext, gameName: string): Promise<number> {
  const plays = (await (await api.get("/api/plays")).json()) as { game_name: string }[];
  return plays.filter((p) => p.game_name === gameName).length;
}

/** A name unique to this run of this test, for things a test adds itself. */
export const unique = (base: string, info: TestInfo) =>
  [base, info.project.name, info.repeatEachIndex || "", info.retry || ""].filter(Boolean).join(" ");
