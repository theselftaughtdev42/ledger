"""The player colours live in backend/app/colors.py; tokens.css keeps a copy for the UI guide
and new CSS. This keeps the two in step."""

import re
from pathlib import Path

from app.colors import PALETTE

SRC = Path(__file__).resolve().parents[2] / "frontend" / "src"
TOKENS = SRC / "tokens.css"


def test_player_colour_tokens_match_palette():
    css = TOKENS.read_text()
    tokens = re.findall(r"--player-([a-z]+):\s*(#[0-9A-Fa-f]{6});", css)
    assert tokens == [(name.lower(), hex_) for hex_, name in PALETTE]


def test_winner_yellow_matches_yellow_player():
    # WinnerScreen swaps a yellow player's trophy for white; it spots them by this hex.
    ts = (SRC / "tokens.ts").read_text()
    match = re.search(r'WINNER_YELLOW = "(#[0-9A-Fa-f]{6})"', ts)
    assert match, "WINNER_YELLOW not found in tokens.ts"
    yellow = next(hex_ for hex_, name in PALETTE if name == "Yellow")
    assert match.group(1).upper() == yellow.upper()
