import type { ComponentType } from "react";
import type { NewPlay, Player } from "../api";
import { createElement } from "react";
import ScoresStep from "./ScoresStep";
import WinnersStep from "./WinnersStep";

/**
 * Step 3 of logging a game depends on how the game is scored. Each scoring
 * type (backend/app/scoring.py) gets a step here that collects its results.
 */
export type ResultStepProps = {
  /** Who played, in the order they should be listed. */
  players: Player[];
  /** Everyone, so player colours match the rest of the app. */
  allPlayers: Player[];
  /** What's been typed so far, kept by the flow so going Back doesn't lose it. */
  draft: Record<number, string>;
  onDraft: (draft: Record<number, string>) => void;
  saving: boolean;
  error: string | null;
  onSave: (results: NewPlay["results"]) => void;
};

export type ResultStep = {
  /** Shown in the stepper, e.g. "Scores". */
  label: string;
  /** The step's heading, e.g. "Final scores". */
  title: string;
  Component: ComponentType<ResultStepProps>;
};

const RESULT_STEPS: Record<string, ResultStep> = {
  highest_score: { label: "Scores", title: "Final scores", Component: ScoresStep },
  lowest_score: { label: "Scores", title: "Final scores", Component: (props) => createElement(ScoresStep, { ...props, lowestWins: true }) },
  pick_winner: { label: "Winner", title: "Who won?", Component: WinnersStep },
};

/** The results step for a scoring type, or undefined if this screen can't log it yet. */
export function resultStepFor(scoringType: string | undefined): ResultStep | undefined {
  return scoringType === undefined ? undefined : RESULT_STEPS[scoringType];
}
