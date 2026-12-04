"""Every game module is checked the same way, by key. A new module in
app/games/ (with its frontend half and golden cases) is picked up here by itself."""

import dataclasses
from datetime import date
import json
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import models
from app.db import Base, make_engine
from app.game_modules import REGISTRY, GameModule, SheetError, check_sheet, sync_games
from app.schemas import SheetIn

ROOT = Path(__file__).resolve().parents[2]
FRONTEND_GAMES = ROOT / "frontend" / "src" / "games"
CASES = ROOT / "shared" / "games"
KEYS = sorted(REGISTRY)


def cases(key: str) -> dict:
    return json.loads((CASES / key / "cases.json").read_text())


def _int_keys(d: dict) -> dict:
    return {int(k): v for k, v in d.items()}


# ---------- Conformance: run for every module ----------


def test_there_is_at_least_one_module():
    assert KEYS


def test_every_module_has_both_halves_and_golden_cases():
    frontend = sorted(p.parent.name for p in FRONTEND_GAMES.glob("*/rules.ts"))
    assert frontend == KEYS, "each module needs backend/app/games/<key>.py and frontend/src/games/<key>/rules.ts"
    shared = sorted(p.parent.name for p in CASES.glob("*/cases.json"))
    assert shared == KEYS, "each module needs shared/games/<key>/cases.json"


@pytest.mark.parametrize("key", KEYS)
def test_manifest(key):
    m = REGISTRY[key]
    assert m.default_name.strip() and m.sheet_version >= 1 and m.max_rounds >= 1
    names = [f.name for f in m.meta + m.inputs]
    assert len(names) == len(set(names)), "field names must be unique"
    assert all(f.min <= f.max for f in m.meta + m.inputs)


@pytest.mark.parametrize("key", KEYS)
def test_points_match_the_golden_cases(key):
    c = cases(key)
    assert c["module"] == key
    assert c["points"], "add some points cases"
    for case in c["points"]:
        assert REGISTRY[key].points(case["inputs"], case["meta"]) == case["points"], case["case"]


@pytest.mark.parametrize("key", KEYS)
def test_invalid_rounds_are_refused(key):
    for case in cases(key).get("invalid_rounds", []):
        with pytest.raises(SheetError):
            REGISTRY[key].check_round(case["meta"], _int_keys(case["inputs"]))


@pytest.mark.parametrize("key", KEYS)
def test_golden_games_check_and_add_up(key):
    games = cases(key)["games"]
    assert games, "add at least one whole game"
    for case in games:
        sheet = SheetIn.model_validate(case["sheet"])
        check_sheet(REGISTRY[key], sheet, _int_keys(case["totals"]))
        # The sheet round-trips through what the server stores and sends back.
        check_sheet(REGISTRY[key], SheetIn.model_validate(json.loads(json.dumps(sheet.model_dump()))), _int_keys(case["totals"]))
        # And a wrong total is caught.
        wrong = {pid: t + 1 for pid, t in _int_keys(case["totals"]).items()}
        with pytest.raises(SheetError):
            check_sheet(REGISTRY[key], sheet, wrong)


# ---------- Sync: built-in games get their row in the database ----------


@pytest.fixture
def db():
    engine = make_engine("sqlite://", poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with Session(engine, expire_on_commit=False) as s:
        yield s


def _games(db):
    return [(g.name, g.scoring_type, g.built_in, g.enabled) for g in db.scalars(select(models.Game).order_by(models.Game.id))]


def _fake(key="pirates", name="Pirates", scoring_type="highest_score") -> GameModule:
    return dataclasses.replace(REGISTRY[KEYS[0]], key=key, default_name=name, scoring_type=scoring_type)


def test_sync_adds_each_built_in_game_once(db):
    sync_games(db)
    sync_games(db)  # every start runs it again
    assert sorted(_games(db)) == sorted((m.default_name, m.scoring_type, m.key, True) for m in REGISTRY.values())


def test_sync_links_a_hand_made_game_with_the_same_name_and_keeps_its_plays(db):
    sam = models.Player(name="Sam")
    old = models.Game(name="pirates", scoring_type="highest_score")
    db.add_all([sam, old, models.Play(game=old, played_on=date(2026, 11, 28), results=[models.Result(player=sam, score=5)])])
    db.commit()
    sync_games(db, {"pirates": _fake()})
    assert _games(db) == [("pirates", "highest_score", "pirates", True)]
    assert len(db.scalars(select(models.Play)).all()) == 1


def test_sync_doesnt_link_a_game_scored_differently_or_take_its_name(db):
    db.add(models.Game(name="Pirates", scoring_type="pick_winner"))
    db.commit()
    sync_games(db, {"pirates": _fake()})
    assert _games(db) == [("Pirates", "pick_winner", None, True)]


def test_sync_prefers_the_exact_name_and_doesnt_guess_between_others(db):
    db.add_all([models.Game(name="PIRATES", scoring_type="highest_score"), models.Game(name="Pirates", scoring_type="highest_score")])
    db.commit()
    sync_games(db, {"pirates": _fake()})
    assert [g[2] for g in _games(db)] == [None, "pirates"]

    db.add_all([models.Game(name="Ninjas", scoring_type="highest_score"), models.Game(name="NINJAS", scoring_type="highest_score")])
    db.commit()
    sync_games(db, {"ninjas": _fake("ninjas", "nInJaS")})
    assert [g[2] for g in _games(db)][2:] == [None, None]


def test_sync_keeps_a_rename_and_the_off_switch(db):
    sync_games(db, {"pirates": _fake()})
    game = db.scalar(select(models.Game))
    game.name, game.enabled = "Pirate night", False
    db.commit()
    sync_games(db, {"pirates": _fake()})
    assert _games(db) == [("Pirate night", "highest_score", "pirates", False)]


def test_sync_restores_the_scoring_type_unless_the_game_has_been_played(db):
    sync_games(db, {"pirates": _fake()})
    game = db.scalar(select(models.Game))
    game.scoring_type = "lowest_score"
    db.commit()
    sync_games(db, {"pirates": _fake()})
    assert game.scoring_type == "highest_score"

    sam = models.Player(name="Sam")
    db.add_all([sam, models.Play(game=game, played_on=date(2026, 11, 28), results=[models.Result(player=sam, score=5)])])
    game.scoring_type = "lowest_score"
    db.commit()
    sync_games(db, {"pirates": _fake()})
    assert game.scoring_type == "lowest_score"


def test_a_removed_module_leaves_its_game_and_plays(db):
    sync_games(db, {"pirates": _fake()})
    sync_games(db, {})
    assert _games(db) == [("Pirates", "highest_score", "pirates", True)]
