from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, text

from app import models  # noqa: F401  (registers the tables)
from app.db import Base, make_engine, migrate


def _diff(engine):
    with engine.connect() as c:
        return compare_metadata(MigrationContext.configure(c), Base.metadata)


def test_fresh_database_matches_models(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path}/fresh.db")
    migrate(engine)
    assert _diff(engine) == []
    migrate(engine)  # running again on start-up is a no-op


def _pre_alembic_engine(path):
    """A database with the tables Ledger made before it had migrations (the 0001 schema)."""
    from alembic import command

    from app.db import alembic_config

    engine = make_engine(f"sqlite:///{path}")
    with engine.begin() as c:
        command.upgrade(alembic_config(c), "0001")
        c.execute(text("DROP TABLE alembic_version"))
    return engine


def test_database_from_before_migrations_keeps_its_data(tmp_path):
    engine = _pre_alembic_engine(tmp_path / "old.db")
    with engine.begin() as c:
        c.execute(text("INSERT INTO players (name) VALUES ('Sam')"))

    migrate(engine)

    assert "alembic_version" in inspect(engine).get_table_names()
    with engine.connect() as c:
        assert c.execute(text("SELECT name FROM players")).scalar_one() == "Sam"
    assert _diff(engine) == []


def _with_extra_migration(tmp_path, body: str):
    """A copy of the real migrations plus a 9999 whose upgrade() is `body`."""
    from app.db import alembic_config
    from alembic.script import ScriptDirectory
    import shutil

    from app.db import MIGRATIONS_DIR

    scripts = tmp_path / "migrations"
    shutil.copytree(MIGRATIONS_DIR, scripts, ignore=shutil.ignore_patterns("__pycache__"))
    head = ScriptDirectory.from_config(alembic_config(None)).get_current_head()
    (scripts / "versions" / "9999_test.py").write_text(
        f'from alembic import op\nimport sqlalchemy as sa\n\nrevision = "9999"\ndown_revision = "{head}"\n'
        "branch_labels = None\ndepends_on = None\n\n\ndef upgrade():\n" + body + "\n\n\ndef downgrade():\n    pass\n"
    )
    return scripts


def _old_db_with_a_play(tmp_path):
    engine = _pre_alembic_engine(tmp_path / "old.db")
    with engine.begin() as c:
        c.execute(text("INSERT INTO players (name) VALUES ('Sam'), ('Jo')"))
        c.execute(text("INSERT INTO games (name, scoring_type) VALUES ('Skull King', 'highest_score')"))
        c.execute(text("INSERT INTO plays (game_id, played_on) VALUES (1, '2026-11-28')"))
        c.execute(text("INSERT INTO results (play_id, player_id, score) VALUES (1, 1, 10), (1, 2, 5)"))
    return engine


def _count(engine, table):
    with engine.connect() as c:
        return c.execute(text(f"SELECT count(*) FROM {table}")).scalar_one()


def test_rebuilding_a_referenced_table_keeps_rows_that_point_at_it(tmp_path):
    # Batch mode copies and drops the table; with foreign keys on, that drop
    # would cascade-delete every result.
    engine = _old_db_with_a_play(tmp_path)
    scripts = _with_extra_migration(
        tmp_path,
        '    with op.batch_alter_table("plays") as b:\n        b.alter_column("played_on", existing_type=sa.Date(), nullable=True)\n'
        '    with op.batch_alter_table("players") as b:\n        b.alter_column("name", existing_type=sa.String(50), type_=sa.String(60))',
    )
    migrate(engine, scripts)
    assert _count(engine, "results") == 2
    assert _count(engine, "plays") == 1


def test_a_failed_migration_leaves_the_database_as_it_was(tmp_path):
    engine = _old_db_with_a_play(tmp_path)
    broken = _with_extra_migration(
        tmp_path / "broken",
        '    op.create_table("extra", sa.Column("id", sa.Integer, primary_key=True))\n    raise RuntimeError("boom")',
    )
    try:
        migrate(engine, broken)
    except RuntimeError:
        pass
    else:
        raise AssertionError("migration should have failed")

    tables = set(inspect(engine).get_table_names())
    assert "extra" not in tables
    with engine.connect() as c:
        assert c.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "0001"

    # Once fixed, the next start picks up where it left off.
    fixed = _with_extra_migration(tmp_path / "fixed", '    op.create_table("extra", sa.Column("id", sa.Integer, primary_key=True))')
    migrate(engine, fixed)
    assert "extra" in inspect(engine).get_table_names()
    assert _count(engine, "results") == 2


def test_a_database_with_only_some_tables_is_refused(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path}/partial.db")
    models.Player.__table__.create(engine)
    try:
        migrate(engine)
    except RuntimeError as e:
        assert "only some" in str(e)
    else:
        raise AssertionError("should refuse a half-made database")


def test_existing_results_get_rank_and_won(tmp_path):
    engine = _pre_alembic_engine(tmp_path / "v1.db")
    with engine.begin() as c:
        c.execute(text("INSERT INTO players (name) VALUES ('Sam'), ('Jo'), ('Al')"))
        c.execute(text("INSERT INTO games (name, scoring_type) VALUES ('Skull King', 'highest_score')"))
        c.execute(text("INSERT INTO plays (game_id, played_on) VALUES (1, '2026-11-28')"))
        c.execute(text("INSERT INTO results (play_id, player_id, score) VALUES (1, 1, 10), (1, 2, 10), (1, 3, -5)"))

    migrate(engine)

    with engine.connect() as c:
        rows = c.execute(text("SELECT player_id, rank, won FROM results ORDER BY player_id")).all()
    assert [tuple(r) for r in rows] == [(1, 1, True), (2, 1, True), (3, 3, False)]
    assert _diff(engine) == []


def test_existing_players_keep_their_colour(tmp_path):
    engine = _pre_alembic_engine(tmp_path / "v1.db")
    names = [f"P{i}" for i in range(10)]
    with engine.begin() as c:
        for n in names:
            c.execute(text("INSERT INTO players (name) VALUES (:n)"), {"n": n})
        c.execute(text("DELETE FROM players WHERE name = 'P1'"))  # a gap in the ids

    migrate(engine)

    with engine.connect() as c:
        colors = c.execute(text("SELECT color FROM players ORDER BY id")).scalars().all()
    # Same as the old order-based palette for the first 8, then new colours.
    assert colors == ["#FF8A5B", "#5BC0EB", "#9BE564", "#FFE27A", "#F7A1D3", "#B79CFF", "#7FE3D0", "#FFB86B", "#FF6F91"]
    assert _diff(engine) == []


def test_round_sheets_become_standard_sheets_and_skull_king_is_linked_not_duplicated(tmp_path):
    import json

    from sqlalchemy.orm import Session

    from app.game_modules import REGISTRY, check_sheet, sync_games
    from app.schemas import SheetIn

    from alembic import command
    from app.db import alembic_config

    engine = make_engine(f"sqlite:///{tmp_path}/v5.db")
    with engine.begin() as c:
        command.upgrade(alembic_config(c), "0005")
    rounds = [
        {"cards": 1, "bids": {"1": 1, "2": 0}, "tricks": {"1": 1, "2": 0}, "bonus": {}, "points": {"1": 20, "2": 10}},
        {"cards": 5, "bids": {"1": 2, "2": 0}, "tricks": {"1": 1, "2": 4}, "bonus": {"1": -5}, "points": {"1": -15, "2": -50}},
    ]
    with engine.begin() as c:
        c.execute(text("INSERT INTO players (name, color) VALUES ('Sam', '#FF8A5B'), ('Jo', '#5BC0EB')"))
        c.execute(text("INSERT INTO games (name, scoring_type) VALUES ('skull king', 'highest_score'), ('Catan', 'highest_score')"))
        c.execute(text("INSERT INTO plays (game_id, played_on, rounds) VALUES (1, '2026-12-02', :r), (2, '2026-12-01', NULL)"), {"r": json.dumps(rounds)})
        c.execute(text("INSERT INTO results (play_id, player_id, score, rank, won) VALUES (1, 1, 5, 1, 1), (1, 2, -40, 2, 0)"))

    migrate(engine)
    assert _diff(engine) == []

    with engine.connect() as c:
        sheets = [json.loads(s) if s else None for s in c.execute(text("SELECT sheet FROM plays ORDER BY id")).scalars()]
    assert sheets[1] is None
    assert sheets[0]["module"] == "skull_king" and sheets[0]["version"] == 1
    assert sheets[0]["rounds"][1] == {
        "label": "Round 5", "meta": {"cards": 5},
        "inputs": {"1": {"bid": 2, "tricks": 1, "bonus": -5}, "2": {"bid": 0, "tricks": 4, "bonus": 0}},
        "points": {"1": -15, "2": -50},
    }
    # The converted sheet passes the same checks as a new one.
    check_sheet(REGISTRY["skull_king"], SheetIn.model_validate(sheets[0]), {1: 5, 2: -40})

    with Session(engine) as s:
        sync_games(s, {"skull_king": REGISTRY["skull_king"]})
    with engine.connect() as c:
        games = c.execute(text("SELECT id, name, built_in, enabled FROM games ORDER BY id")).all()
    assert [tuple(g) for g in games] == [(1, "skull king", "skull_king", 1), (2, "Catan", None, 1)]
