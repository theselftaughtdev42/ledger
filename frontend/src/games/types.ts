import type { ComponentType } from "react";

/**
 * The contract every built-in game ("game module") implements. Each module is
 * a folder, src/games/<key>/, with two files:
 *
 * - rules.ts exports `rules: Rules`: the game's fields and points rule. It's
 *   pure (no React, no imports at runtime), so the tests run it under Node, and
 *   it must agree with the Python half in backend/app/games/<key>.py. The golden
 *   cases in shared/games/<key>/cases.json, run by both test suites, check that.
 * - index.tsx exports `module: GameModule`: the rules plus how the game is set
 *   up and scored on screen, built from the shared blocks in src/games/ui/.
 *
 * Everything else (saving on every tap, carrying on, standings, saving the
 * result, the winner screen) is the shell's (src/games/shell/), the same for every
 * game. docs/adding-a-game.md walks through adding one.
 */

/** What one player enters in a round, by field name. */
export type Inputs = Record<string, number>;
/** Facts about a round itself, e.g. Skull King's cards dealt. */
export type Meta = Record<string, number>;
/** A whole number entered each round, with the widest range it can ever take. */
export type Field = { name: string; min: number; max: number };

export type Rules = {
  key: string;
  /** Bump when the fields change. Must match the Python half. */
  sheetVersion: number;
  meta: Field[];
  inputs: Field[];
  /** One player's points for one round. */
  points: (inputs: Inputs, meta: Meta) => number;
  /** Checks across players that field ranges can't express. A message when the round can't stand, else null. */
  checkRound: (meta: Meta, inputs: Record<number, Inputs>) => string | null;
};

/** One round being played: its label ("Round 3"), its meta, and each player's inputs by player id. */
export type LiveRound = { label: string; meta: Meta; inputs: Record<number, Inputs> };
export type RoundSpec = Pick<LiveRound, "label" | "meta">;

/** What the scorer taps for each player, using the shared blocks. */
export type Control =
  | {
      kind: "counter";
      field: string;
      /** Names the counter for screen readers: "Alex's bid". */
      noun: string;
      /** The words next to it, e.g. "Tricks · bid 2". */
      label: (round: LiveRound, playerId: number) => string;
      max: (meta: Meta) => number;
    }
  /** A ± Bonus button that opens a sheet to type any number, plus or minus. */
  | { kind: "bonus"; field: string };

/** A step within a round, e.g. Skull King's bids, then tricks. */
export type Phase = {
  /** Its tab, e.g. "Bids". Also "‹ Back to bids". */
  name: string;
  /** Under the round's title, e.g. "everyone bids". */
  doing: string;
  /** On the in-progress card, e.g. "bidding". */
  status: string;
  /** The button that moves on to the next phase, e.g. "Bids are in". Not used on the last phase. */
  done?: string;
  controls: Control[];
  /** Show each player's points for the round on their row. */
  showPoints: boolean;
  /** The note under the rows. `problem` is the rules' checkRound message, if any. */
  hint: (round: LiveRound, problem: string | null) => string;
  /** A running tally under the rows, e.g. tricks counted. `over` turns it red. */
  tally?: (round: LiveRound, playerIds: number[]) => { label: string; value: string; over: boolean };
};

export type SetupProps<O> = { options: O; onChange: (options: O) => void };

export type GameModule<O = any> = Rules & {
  /** Under "Keep score" on the setup screen. */
  intro: string;
  setup: {
    /** The heading above the picker. */
    label: string;
    defaults: O;
    Picker: ComponentType<SetupProps<O>>;
    rounds: (options: O) => RoundSpec[];
  };
  /** A round's heading, e.g. "Round 3" with the note "3 cards". */
  heading: (round: LiveRound) => { title: string; note?: string };
  phases: Phase[];
};
