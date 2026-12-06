from datetime import date

from sqlalchemy import JSON, Boolean, Date, ForeignKey, String, UniqueConstraint, false, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


class Player(Base):
    __tablename__ = "players"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(50), unique=True)
    # "#RRGGBB" from app.colors.PALETTE, unique per player. Only None when every
    # palette colour was taken as the player was added.
    color: Mapped[str | None] = mapped_column(String(7), unique=True)


class Game(Base):
    __tablename__ = "games"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    # Key into app.scoring.SCORING_TYPES, e.g. "highest_score".
    scoring_type: Mapped[str] = mapped_column(String(40))
    # The built-in game this is (a key into app.game_modules.REGISTRY), or None for
    # a game an admin added. Set by sync_games on start, never by the API.
    built_in: Mapped[str | None] = mapped_column(String(40), unique=True)
    # Off hides the game from the pickers; its plays and stats stay.
    enabled: Mapped[bool] = mapped_column(Boolean, server_default=true())


class Play(Base):
    """One game played on one night, with a result per player who took part."""

    __tablename__ = "plays"

    id: Mapped[int] = mapped_column(primary_key=True)
    game_id: Mapped[int] = mapped_column(ForeignKey("games.id", ondelete="RESTRICT"))
    played_on: Mapped[date] = mapped_column(Date)
    # The round-by-round sheet for a built-in game scored live (see schemas.SheetIn),
    # in the same shape for every game. None for games logged with final scores only.
    sheet: Mapped[dict | None] = mapped_column(JSON)
    # The device's id for a game scored live, so posting it twice saves it once.
    live_id: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)

    game: Mapped[Game] = relationship()
    results: Mapped[list["Result"]] = relationship(
        back_populates="play", cascade="all, delete-orphan", order_by="Result.id"
    )


class Result(Base):
    __tablename__ = "results"
    __table_args__ = (UniqueConstraint("play_id", "player_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    play_id: Mapped[int] = mapped_column(ForeignKey("plays.id", ondelete="CASCADE"))
    player_id: Mapped[int] = mapped_column(ForeignKey("players.id", ondelete="RESTRICT"))
    # Only for scoring types that have a score (see app.scoring).
    score: Mapped[int | None]
    # Worked out from the scoring type when the play is saved, and stored so
    # stats can query them directly. rank: 1 = first, ties share; None = not placed.
    rank: Mapped[int | None]
    won: Mapped[bool] = mapped_column(Boolean, server_default=false())

    play: Mapped[Play] = relationship(back_populates="results")
    player: Mapped[Player] = relationship()
