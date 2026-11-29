"""Scoring types: how a game decides its winner(s).

To add a new type (e.g. "single_winner" for Risk), write a function that takes
the play's results and returns the winning player ids, then register it in
SCORING_TYPES. The rest of the app picks it up from there.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Protocol


class ScoredResult(Protocol):
    player_id: int
    score: int


@dataclass(frozen=True)
class ScoringType:
    key: str
    label: str
    description: str
    decide_winners: Callable[[Sequence[ScoredResult]], list[int]]


def highest_score_wins(results: Sequence[ScoredResult]) -> list[int]:
    """Everyone has a score; the top score wins. A tie shares the win."""
    if not results:
        return []
    best = max(r.score for r in results)
    return [r.player_id for r in results if r.score == best]


SCORING_TYPES: dict[str, ScoringType] = {
    t.key: t
    for t in [
        ScoringType(
            key="highest_score",
            label="Highest score wins",
            description="Everyone gets a score. Top score wins, ties share it.",
            decide_winners=highest_score_wins,
        ),
    ]
}
