"""Player colours: a fixed palette, so every colour reads well with ink text
on the lilac background. Two players never share a colour. No player is yellow:
yellow is reserved for the winner highlight (--highlight in tokens.css)."""

PALETTE: list[tuple[str, str]] = [
    ("#FF8A5B", "Coral"),
    ("#5BC0EB", "Sky"),
    ("#9BE564", "Green"),
    ("#E58BF0", "Orchid"),
    ("#F7A1D3", "Pink"),
    ("#B79CFF", "Purple"),
    ("#7FE3D0", "Mint"),
    ("#FFB86B", "Orange"),
    ("#FF6F91", "Raspberry"),
    ("#7DA2FF", "Cornflower"),
    ("#D9B38C", "Sand"),
    ("#C4C4C4", "Grey"),
]
HEXES = [h for h, _ in PALETTE]


def first_free(taken: set[str | None]) -> str | None:
    """The first palette colour nobody has, or None once all are taken."""
    return next((h for h in HEXES if h not in taken), None)
