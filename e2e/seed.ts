import { request, type FullConfig } from "@playwright/test";
import { ensureGame, ensurePlayer, PLAYERS, GAMES } from "./tests/api";

/** The players and games every test can count on. Tests add anything else they need themselves. */
export default async function seed(config: FullConfig) {
  const api = await request.newContext({ baseURL: config.projects[0].use.baseURL });
  for (const name of PLAYERS) await ensurePlayer(api, name);
  for (const [name, scoring_type] of GAMES) await ensureGame(api, name, scoring_type);
  await api.dispose();
}
