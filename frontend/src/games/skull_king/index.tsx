import type { GameModule, LiveRound } from "../types";
import RoundsPicker from "../ui/RoundsPicker";
import { rules } from "./rules";

/** Skull King, scored as you play: everyone bids, then you count the tricks. */

const ALL_ROUNDS = Array.from({ length: 10 }, (_, i) => i + 1);
const PRESETS = [
  { label: "All 10", rounds: ALL_ROUNDS },
  { label: "1 to 5", rounds: [1, 2, 3, 4, 5] },
  { label: "6 to 10", rounds: [6, 7, 8, 9, 10] },
];
const cards = (n: number) => `${n} card${n === 1 ? "" : "s"}`;
const tricksIn = (round: LiveRound) => Object.values(round.inputs).reduce((s, i) => s + i.tricks, 0);

type Options = { rounds: number[] };

export const module: GameModule<Options> = {
  ...rules,
  intro: "Score Skull King round by round as you play. Ledger does the maths.",
  setup: {
    label: "Which rounds? Tap a round to skip it.",
    defaults: { rounds: ALL_ROUNDS },
    // A round's number is how many cards each player gets.
    Picker: ({ options, onChange }) => (
      <RoundsPicker all={ALL_ROUNDS} presets={PRESETS} rounds={options.rounds} note={cards} onChange={(rounds) => onChange({ rounds })} />
    ),
    rounds: ({ rounds }) => [...rounds].sort((a, b) => a - b).map((n) => ({ label: `Round ${n}`, meta: { cards: n } })),
  },
  heading: (round) => ({ title: round.label, note: cards(round.meta.cards) }),
  phases: [
    {
      name: "Bids",
      doing: "everyone bids",
      status: "bidding",
      done: "Bids are in",
      controls: [{ kind: "counter", field: "bid", noun: "bid", label: () => "Bid", max: (meta) => meta.cards }],
      showPoints: false,
      hint: () => "Set everyone's bid, then count the tricks once the round is played.",
    },
    {
      name: "Tricks won",
      doing: "count the tricks",
      status: "bids are in",
      controls: [
        { kind: "bonus", field: "bonus" },
        { kind: "counter", field: "tricks", noun: "tricks", label: (round, id) => `Tricks · bid ${round.inputs[id].bid}`, max: (meta) => meta.cards },
      ],
      showPoints: true,
      hint: (round, problem) =>
        problem
          ? `That's more tricks than the ${round.meta.cards} dealt. Check the counts.`
          : "Tap ± Bonus to add a bonus or penalty: any number, plus or minus. It always counts.",
      tally: (round) => {
        const n = tricksIn(round);
        return { label: "Tricks counted", value: `${n} of ${round.meta.cards}${n === round.meta.cards ? " ✓" : ""}`, over: n > round.meta.cards };
      },
    },
  ],
};
