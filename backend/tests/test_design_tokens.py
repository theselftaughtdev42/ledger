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


def test_no_player_colour_is_the_winner_highlight():
    # A player whose colour matched --highlight would vanish on their winning rows (issue #26).
    css = TOKENS.read_text()
    match = re.search(r"--highlight:\s*(#[0-9A-Fa-f]{6});", css)
    assert match, "--highlight not found in tokens.css"
    assert match.group(1).upper() not in {hex_.upper() for hex_, _ in PALETTE}
