"""Game modules: games built into Ledger that can be scored round by round.

Each built-in game is a module in two halves that share a key:

- backend/app/games/<key>.py  exports MODULE, a GameModule: what the game is
  called, how it's scored, what is entered each round, and the points rule.
- frontend/src/games/<key>/   the screens and the same points rule in TypeScript.

The two halves are kept in step by shared golden cases in
shared/games/<key>/cases.json, which both test suites run. Everything that's
the same for every game (the sheet format, checking a sheet, registering the
game in the database) lives here. docs/adding-a-game.md explains how to add one.
"""

import importlib
import pkgutil
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models
from .scoring import SCORING_TYPES

# What a player enters in one round, and facts about the round itself (e.g.
# Skull King's cards dealt). Both are flat maps of whole numbers, by field name.
Inputs = Mapping[str, int]
Meta = Mapping[str, int]


@dataclass(frozen=True)
class Field:
    """A whole number entered each round, with the widest range it can ever take."""

    name: str
    min: int
    max: int


class SheetError(ValueError):
    """A round sheet that doesn't fit its game or the result it came with."""


def _no_round_check(meta: Meta, inputs: Mapping[int, Inputs]) -> None:
    return None


@dataclass(frozen=True)
class GameModule:
    key: str
    default_name: str
    # Key into app.scoring.SCORING_TYPES. Fixed for the game once it's built in.
    scoring_type: str
    # Bump when the sheet's fields change, so old sheets are recognised.
    sheet_version: int
    meta: tuple[Field, ...]
    inputs: tuple[Field, ...]
    # The rules: one player's points for one round. Must match the TypeScript half.
    points: Callable[[Inputs, Meta], int]
    # Checks across players that field ranges can't express, e.g. more tricks than cards.
    check_round: Callable[[Meta, Mapping[int, Inputs]], None] = _no_round_check
    max_rounds: int = 50


class SheetRound(Protocol):
    label: str
    meta: Mapping[str, int]
    inputs: Mapping[int, Mapping[str, int]]
    points: Mapping[int, int]


class Sheet(Protocol):
    module: str
    version: int
    rounds: list  # of SheetRound


def _check_fields(where: str, fields: tuple[Field, ...], values: Mapping[str, int]) -> None:
    names = {f.name for f in fields}
    if set(values) != names:
        raise SheetError(f"{where} needs {', '.join(sorted(names)) or 'nothing'}, not {', '.join(sorted(values)) or 'nothing'}")
    for f in fields:
        if not f.min <= values[f.name] <= f.max:
            raise SheetError(f"{where}: {f.name} must be from {f.min} to {f.max}")


def round_points(module: GameModule, rnd: SheetRound) -> dict[int, int]:
    return {pid: module.points(inputs, rnd.meta) for pid, inputs in rnd.inputs.items()}


def check_sheet(module: GameModule, sheet: Sheet, scores: Mapping[int, int | None]) -> None:
    """A sheet must be for this game, hold valid inputs for exactly the players in
    the result, have the points the rules give, and add up to each player's score."""
    if sheet.module != module.key:
        raise SheetError(f"This sheet is for {sheet.module}, not {module.default_name}")
    if sheet.version != module.sheet_version:
        raise SheetError(f"This sheet is version {sheet.version}; {module.default_name} sheets are version {module.sheet_version}")
    if not sheet.rounds:
        raise SheetError("The sheet has no rounds")
    if len(sheet.rounds) > module.max_rounds:
        raise SheetError(f"{module.default_name} has at most {module.max_rounds} rounds")
    players = set(scores)
    totals = dict.fromkeys(players, 0)
    for n, rnd in enumerate(sheet.rounds, start=1):
        _check_fields(f"Round {n}", module.meta, rnd.meta)
        if set(rnd.inputs) != players or set(rnd.points) != players:
            raise SheetError(f"Round {n} needs inputs and points for exactly the players in the result")
        for pid, inputs in rnd.inputs.items():
            _check_fields(f"Round {n}, player {pid}", module.inputs, inputs)
        try:
            module.check_round(rnd.meta, rnd.inputs)
        except SheetError as e:
            raise SheetError(f"Round {n}: {e}") from None
        for pid, expected in round_points(module, rnd).items():
            if rnd.points[pid] != expected:
                raise SheetError(f"Round {n}: player {pid} scores {expected}, not {rnd.points[pid]}")
            totals[pid] += expected
    for pid, score in scores.items():
        if totals[pid] != score:
            raise SheetError(f"Player {pid}'s rounds add up to {totals[pid]}, not their score of {score}")


def discover() -> dict[str, GameModule]:
    """Every module in app/games, by key. A module file without a valid MODULE stops the app."""
    from . import games

    found: dict[str, GameModule] = {}
    for info in sorted(pkgutil.iter_modules(games.__path__), key=lambda i: i.name):
        if info.name.startswith("_"):
            continue
        module = getattr(importlib.import_module(f"{games.__name__}.{info.name}"), "MODULE", None)
        if not isinstance(module, GameModule):
            raise RuntimeError(f"app/games/{info.name}.py must export MODULE, a GameModule")
        if module.key != info.name:
            raise RuntimeError(f"app/games/{info.name}.py has key {module.key!r}; it must match the file name")
        if module.scoring_type not in SCORING_TYPES:
            raise RuntimeError(f"{module.key} has an unknown scoring type {module.scoring_type!r}")
        found[module.key] = module
    return found


REGISTRY: dict[str, GameModule] = discover()


def sync_games(db: Session, registry: Mapping[str, GameModule] | None = None) -> None:
    """Make sure every module has its game row. Runs on every start, after migrations.

    A game already called the module's name is linked, so its history stays in
    one place; otherwise the game is added. Names and the on/off switch are the admins'.
    """
    registry = REGISTRY if registry is None else registry
    Game = models.Game
    for module in registry.values():
        if db.scalar(select(Game).where(Game.built_in == module.key)) is not None:
            continue
        game = db.scalar(select(Game).where(Game.name == module.default_name))
        if game is None:
            db.add(Game(name=module.default_name, scoring_type=module.scoring_type, built_in=module.key))
        else:
            game.built_in = module.key
    db.commit()
