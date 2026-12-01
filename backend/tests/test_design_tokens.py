"""The player colours live in backend/app/colors.py; tokens.css keeps a copy for the UI guide
and new CSS. This keeps the two in step."""

import re
from pathlib import Path

from app.colors import PALETTE

TOKENS = Path(__file__).resolve().parents[2] / "frontend" / "src" / "tokens.css"


def test_player_colour_tokens_match_palette():
    css = TOKENS.read_text()
    tokens = re.findall(r"--player-([a-z]+):\s*(#[0-9A-Fa-f]{6});", css)
    assert tokens == [(name.lower(), hex_) for hex_, name in PALETTE]
