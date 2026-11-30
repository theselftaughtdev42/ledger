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


def test_database_from_before_migrations_keeps_its_data(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path}/old.db")
    Base.metadata.create_all(engine)  # how Ledger made tables before Alembic
    with engine.begin() as c:
        c.execute(text("INSERT INTO players (name) VALUES ('Sam')"))

    migrate(engine)

    assert "alembic_version" in inspect(engine).get_table_names()
    with engine.connect() as c:
        assert c.execute(text("SELECT name FROM players")).scalar_one() == "Sam"
    assert _diff(engine) == []


def _with_extra_migration(tmp_path, body: str):
    """A copy of the real migrations plus a 0002 whose upgrade() is `body`."""
    import shutil

    from app.db import MIGRATIONS_DIR

    scripts = tmp_path / "migrations"
    shutil.copytree(MIGRATIONS_DIR, scripts, ignore=shutil.ignore_patterns("__pycache__"))
    (scripts / "versions" / "0002_test.py").write_text(
        'from alembic import op\nimport sqlalchemy as sa\n\nrevision = "0002"\ndown_revision = "0001"\n'
        "branch_labels = None\ndepends_on = None\n\n\ndef upgrade():\n" + body + "\n\n\ndef downgrade():\n    pass\n"
    )
    return scripts


def _old_db_with_a_play(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path}/old.db")
    Base.metadata.create_all(engine)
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
