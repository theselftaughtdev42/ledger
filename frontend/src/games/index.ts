import type { Game } from "../api";
import type { GameModule } from "./types";

/**
 * Every game module, by key, found by folder: src/games/<key>/index.tsx exports
 * `module`. Adding a folder is all it takes; there's no list to edit.
 */
const found = import.meta.glob<{ module: GameModule }>("./*/index.tsx", { eager: true });

export const MODULES: Record<string, GameModule> = Object.fromEntries(
  Object.values(found).map(({ module }) => [module.key, module]),
);

/** The module that scores this game live, if it's a built-in game that's turned on. */
export function moduleFor(game: Pick<Game, "built_in" | "enabled" | "keeps_score">): GameModule | undefined {
  return game.enabled && game.keeps_score && game.built_in ? MODULES[game.built_in] : undefined;
}
