import type { ComponentType } from "react";
import type { NewPlay, Player } from "../api";
import ScoresStep from "./ScoresStep";

/**
 * Step 3 of logging a game depends on how the game is scored. Each scoring
 * type (backend/app/scoring.py) gets a step here that collects its results.
 */
export type ResultStepProps = {
  /** Who played, in the order they should be listed. */
  players: Player[];
  /** Everyone, so player colours match the rest of the app. */
  allPlayers: Player[];
  saving: boolean;
  error: string | null;
  onSave: (results: NewPlay["results"]) => void;
};

export type ResultStep = {
  /** Shown in the stepper, e.g. "Scores". */
  label: string;
  Component: ComponentType<ResultStepProps>;
};

const RESULT_STEPS: Record<string, ResultStep> = {
  highest_score: { label: "Scores", Component: ScoresStep },
};

export function resultStepFor(scoringType: string | undefined): ResultStep {
  return RESULT_STEPS[scoringType ?? ""] ?? RESULT_STEPS.highest_score;
}
