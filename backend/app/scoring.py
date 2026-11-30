"""Scoring types: what a game records per player and how it decides its winner(s).

Every result row stores `won` and `rank` (1 = first, ties share a rank), so
stats like win rate and average placing work the same across every type.
`score` is stored only for types that have one.

To add a type, write a function that takes the entered results and returns an
Outcome per player, then register it in SCORING_TYPES.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Literal, Protocol


class EnteredResult(Protocol):
    player_id: int
    score: int | None
    won: bool


@dataclass(frozen=True)
class Outcome:
    rank: int | None
    won: bool


class ResultError(ValueError):
    """The entered results don't make sense for this scoring type."""


@dataclass(frozen=True)
class ScoringType:
    key: str
    label: str
    description: str
    # What step 3 of "Log a game" asks for: a score per player, or just who won.
    entry: Literal["scores", "winners"]
    resolve: Callable[[Sequence[EnteredResult]], dict[int, Outcome]]


def _by_score(results: Sequence[EnteredResult], higher_is_better: bool) -> dict[int, Outcome]:
    """Everyone has a score; the best wins. Ties share a rank and the win."""
    if any(r.score is None for r in results):
        raise ResultError("Enter a score for everyone who played")
    sign = 1 if higher_is_better else -1
    keyed = {r.player_id: sign * r.score for r in results}  # type: ignore[operator]
    best = max(keyed.values())
    return {
        pid: Outcome(rank=1 + sum(1 for o in keyed.values() if o > k), won=k == best)
        for pid, k in keyed.items()
    }


def highest_score_wins(results: Sequence[EnteredResult]) -> dict[int, Outcome]:
    return _by_score(results, higher_is_better=True)


def lowest_score_wins(results: Sequence[EnteredResult]) -> dict[int, Outcome]:
    return _by_score(results, higher_is_better=False)


def pick_winners(results: Sequence[EnteredResult]) -> dict[int, Outcome]:
    """Only the winner(s) are recorded. Everyone else has no placing."""
    if any(r.score is not None for r in results):
        raise ResultError("This game doesn't record scores, only who won")
    if not any(r.won for r in results):
        raise ResultError("Pick who won")
    if all(r.won for r in results):
        raise ResultError("Not everyone can win")
    return {r.player_id: Outcome(rank=1 if r.won else None, won=r.won) for r in results}


SCORING_TYPES: dict[str, ScoringType] = {
    t.key: t
    for t in [
        ScoringType(
            key="highest_score",
            label="Highest score wins",
            description="Everyone gets a score. Top score wins, ties share it.",
            entry="scores",
            resolve=highest_score_wins,
        ),
        ScoringType(
            key="lowest_score",
            label="Lowest score wins",
            description="Everyone gets a score. Lowest score wins, ties share it.",
            entry="scores",
            resolve=lowest_score_wins,
        ),
        ScoringType(
            key="pick_winner",
            label="Pick the winner",
            description="No scores, just tap who won. More than one can share the win.",
            entry="winners",
            resolve=pick_winners,
        ),
    ]
}
