from datetime import date

from pydantic import BaseModel, ConfigDict, Field, field_validator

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


class RoundIn(BaseModel):
    """One round of a game scored live. Maps are keyed by player id."""

    cards: int = Field(ge=1, le=20)
    bids: dict[int, int] = {}
    tricks: dict[int, int] = {}
    # Anything typed on top of the round's points, plus or minus. Always counts.
    bonus: dict[int, int] = {}
    points: dict[int, int] = {}


class PlayIn(BaseModel):
    game_id: int
    played_on: date
    results: list[ResultIn] = Field(min_length=2)
    # Only for games scored live, round by round.
    rounds: list[RoundIn] | None = Field(default=None, max_length=20)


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
    rounds: list[RoundIn] | None = None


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
