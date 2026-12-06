"""Skull King: bid how many tricks you'll take, then score by how close you got.

The frontend half is frontend/src/games/skull_king/. Golden cases, run by both
halves' tests, are in shared/games/skull_king/cases.json.
"""

from collections.abc import Mapping

from ..game_modules import Field, GameModule, Inputs, Meta, SheetError

# The most cards anyone is dealt in a round.
MAX_CARDS = 10


def points(inputs: Inputs, meta: Meta) -> int:
    """Bid 0 and take none: 10 × cards, else lose 10 × cards. Make a bid of 1 or
    more exactly: 20 per trick, else lose 10 per trick off. The bonus is whatever
    the scorer typed, plus or minus, so house rules and expansions just work."""
    cards, bid, tricks = meta["cards"], inputs["bid"], inputs["tricks"]
    if bid == 0:
        base = 10 * cards if tricks == 0 else -10 * cards
    else:
        base = 20 * bid if bid == tricks else -10 * abs(bid - tricks)
    return base + inputs["bonus"]


def check_round(meta: Meta, inputs: Mapping[int, Inputs]) -> None:
    cards = meta["cards"]
    if any(i["bid"] > cards or i["tricks"] > cards for i in inputs.values()):
        raise SheetError(f"A bid or trick count is more than the {cards} cards dealt")
    if sum(i["tricks"] for i in inputs.values()) > cards:
        raise SheetError(f"More tricks were won than the {cards} cards dealt")


MODULE = GameModule(
    key="skull_king",
    default_name="Skull King",
    scoring_type="highest_score",
    sheet_version=1,
    meta=(Field("cards", 1, MAX_CARDS),),
    inputs=(Field("bid", 0, MAX_CARDS), Field("tricks", 0, MAX_CARDS), Field("bonus", -9999, 9999)),
    points=points,
    check_round=check_round,
    max_rounds=MAX_CARDS,
)
