import type { Inputs, Meta, Rules } from "../types";

/**
 * Skull King's rules. Must agree with backend/app/games/skull_king.py; the golden
 * cases in shared/games/skull_king/cases.json check both.
 */

/** The most cards anyone is dealt in a round. */
export const MAX_CARDS = 10;

/**
 * Bid 0 and take none: 10 × cards, else lose 10 × cards. Make a bid of 1 or
 * more exactly: 20 per trick, else lose 10 per trick off. The bonus is whatever
 * the scorer typed, plus or minus, so house rules and expansions just work.
 */
function points(inputs: Inputs, meta: Meta): number {
  const { bid, tricks, bonus } = inputs;
  const cards = meta.cards;
  const base = bid === 0 ? (tricks === 0 ? 10 * cards : -10 * cards) : bid === tricks ? 20 * bid : -10 * Math.abs(bid - tricks);
  return base + bonus;
}

function checkRound(meta: Meta, inputs: Record<number, Inputs>): string | null {
  const all = Object.values(inputs);
  if (all.some((i) => i.bid > meta.cards || i.tricks > meta.cards)) return `A bid or trick count is more than the ${meta.cards} cards dealt`;
  if (all.reduce((s, i) => s + i.tricks, 0) > meta.cards) return `More tricks were won than the ${meta.cards} cards dealt`;
  return null;
}

export const rules: Rules = {
  key: "skull_king",
  sheetVersion: 1,
  meta: [{ name: "cards", min: 1, max: MAX_CARDS }],
  inputs: [
    { name: "bid", min: 0, max: MAX_CARDS },
    { name: "tricks", min: 0, max: MAX_CARDS },
    { name: "bonus", min: -9999, max: 9999 },
  ],
  points,
  checkRound,
};
