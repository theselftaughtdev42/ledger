// Token values that TypeScript needs. Everything else lives in tokens.css; keep these in step with it.

// A player with no colour yet gets a plain card-white dot.
export const NO_PLAYER_COLOR = "var(--surface)";

// The yellow player colour (--player-yellow, from backend/app/colors.py). It matches the winner
// yellow, so a yellow player's trophy would vanish on the winner screen; WinnerScreen swaps it for
// white. backend/tests/test_design_tokens.py checks this value.
export const WINNER_YELLOW = "#FFE27A";
