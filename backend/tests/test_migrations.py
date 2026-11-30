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
