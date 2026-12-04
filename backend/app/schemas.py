from datetime import date
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator

from .colors import HEXES


class NameIn(BaseModel):
    name: str = Field(min_length=1, max_length=50)

    @field_validator("name")
    @classmethod
    def strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Name can't be blank")
        return v


class PlayerIn(NameIn):
    pass


class PlayerUpdate(BaseModel):
    """Rename and/or recolour; leave a field out to keep it."""

    name: str | None = Field(default=None, min_length=1, max_length=50)
    color: str | None = None

    @field_validator("name")
    @classmethod
    def strip(cls, v: str | None) -> str | None:
        return None if v is None else NameIn.strip(v)

    @field_validator("color")
    @classmethod
    def in_palette(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.upper()
        if v not in HEXES:
            raise ValueError("Pick one of the palette colours")
        return v


class PlayerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    color: str | None


class ColorOut(BaseModel):
    hex: str
    name: str


class GameIn(NameIn):
    name: str = Field(min_length=1, max_length=80)
    scoring_type: str = "highest_score"


class GameOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    scoring_type: str
    # The built-in game's key, or None for a game an admin added.
    built_in: str | None
    enabled: bool

    @computed_field  # type: ignore[prop-decorator]
    @property
    def keeps_score(self) -> bool:
        """Whether Keep score can score this game: its module is still in Ledger."""
        from .game_modules import REGISTRY

        return self.built_in in REGISTRY


class GameSwitch(BaseModel):
    enabled: bool


class ScoringTypeOut(BaseModel):
    key: str
    label: str
    description: str
    entry: str


# Scores must fit in a SQLite integer; nobody scores a billion at Skull King.
MAX_SCORE = 1_000_000_000


class ResultIn(BaseModel):
    player_id: int
    score: int | None = Field(default=None, ge=-MAX_SCORE, le=MAX_SCORE)
    # For scoring types without scores, whether this player won.
    won: bool = False


# A number on a round sheet. Each game's module narrows it (app.game_modules.Field).
SheetInt = Annotated[int, Field(ge=-MAX_SCORE, le=MAX_SCORE)]


class SheetRound(BaseModel):
    """One round of a game scored live. Maps are keyed by player id."""

    label: str = Field(min_length=1, max_length=40)
    meta: dict[str, SheetInt]
    inputs: dict[int, dict[str, SheetInt]]
    points: dict[int, SheetInt]


class SheetIn(BaseModel):
    """The round-by-round sheet, in the same shape for every built-in game."""

    module: str = Field(min_length=1, max_length=40)
    version: int = Field(ge=1, le=1000)
    rounds: list[SheetRound] = Field(max_length=100)


class PlayIn(BaseModel):
    game_id: int
    played_on: date
    results: list[ResultIn] = Field(min_length=2)
    # Only for built-in games scored live, round by round.
    sheet: SheetIn | None = None
    # Picked by the device when a live game starts. Posting the same game again
    # (a retry after a lost reply) returns the play already saved.
    live_id: str | None = Field(default=None, min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$")


class ResultOut(BaseModel):
    player_id: int
    player_name: str
    score: int | None
    rank: int | None
    is_winner: bool


class PlayOut(BaseModel):
    id: int
    game_id: int
    game_name: str
    scoring_type: str
    played_on: date
    results: list[ResultOut]
    winner_ids: list[int]
    absent_player_ids: list[int]
    sheet: SheetIn | None = None


class WinsRow(BaseModel):
    player_id: int
    name: str
    color: str | None
    wins: int
    played: int


class GamePlays(BaseModel):
    game_id: int
    name: str
    plays: int


class StatsOut(BaseModel):
    """Every stats tile, worked out for the same filters."""

    # Games played that match the filters.
    plays: int
    # Games that have been played in the period (ignores the game filter), to filter by.
    games: list[GamePlays]
    # Everyone who played at least once: most wins first. A shared win counts for each winner.
    total_wins: list[WinsRow]
