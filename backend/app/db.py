import os
from pathlib import Path
from collections.abc import Iterator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

DATABASE_URL = os.environ.get("LEDGER_DATABASE_URL", "sqlite:///./ledger.db")


class Base(DeclarativeBase):
    pass


def make_engine(url: str, **kwargs):
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    engine = create_engine(url, connect_args=connect_args, **kwargs)
    if url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def _enable_foreign_keys(dbapi_connection, _record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return engine


engine = make_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def get_session() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session


# The first migration matches the tables Ledger created before it had migrations.
BASELINE_REVISION = "0001"


MIGRATIONS_DIR = Path(__file__).parent / "migrations"


def alembic_config(connection, script_location: Path = MIGRATIONS_DIR):
    from alembic.config import Config

    cfg = Config()
    cfg.set_main_option("script_location", str(script_location))
    cfg.attributes["connection"] = connection
    return cfg


def migrate(engine, script_location: Path = MIGRATIONS_DIR) -> None:
    """Bring the database up to date. Safe to run on every start.

    A database made before Ledger had migrations already has the baseline
    tables, so it is stamped at the baseline rather than recreated.

    SQLite needs care: Python's sqlite3 runs DDL outside any transaction unless
    told otherwise, and with foreign keys on, Alembic's batch mode (copy the
    table, drop the old one) would cascade-delete rows that point at it. So the
    connection runs in autocommit with foreign keys off, and each step is wrapped
    in an explicit BEGIN/COMMIT so a failed migration leaves nothing behind.
    """
    from alembic import command
    from sqlalchemy import inspect

    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as connection:
        sqlite = connection.dialect.name == "sqlite"

        def in_transaction(step) -> None:
            connection.exec_driver_sql("BEGIN")
            try:
                step()
            except BaseException:
                connection.exec_driver_sql("ROLLBACK")
                raise
            connection.exec_driver_sql("COMMIT")

        if sqlite:
            connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
        try:
            cfg = alembic_config(connection, script_location)
            tables = set(inspect(connection).get_table_names())
            stamped = "alembic_version" in tables and connection.exec_driver_sql(
                "SELECT count(*) FROM alembic_version"
            ).scalar()
            if not stamped:
                baseline = {"players", "games", "plays", "results"}
                found = baseline & tables
                if found == baseline:
                    in_transaction(lambda: command.stamp(cfg, BASELINE_REVISION))
                elif found:
                    raise RuntimeError(
                        f"Database has only some of Ledger's tables ({', '.join(sorted(found))}); "
                        "fix or remove it before starting Ledger."
                    )

            def upgrade() -> None:
                command.upgrade(cfg, "head")
                if sqlite:
                    broken = connection.exec_driver_sql("PRAGMA foreign_key_check").fetchall()
                    if broken:
                        raise RuntimeError(f"Migration left rows with broken references: {broken[:5]}")

            in_transaction(upgrade)
        finally:
            if sqlite:
                connection.exec_driver_sql("PRAGMA foreign_keys=ON")


def new_migration(message: str) -> None:
    """Write the next migration (0002, 0003, ...) from the difference between the
    models and the local database. Used by `make migration`."""
    from alembic import command

    migrate(engine)  # compare against an up-to-date database
    number = len(list((MIGRATIONS_DIR / "versions").glob("[0-9][0-9][0-9][0-9]_*.py"))) + 1
    with engine.connect() as connection:
        command.revision(
            alembic_config(connection), message=message, autogenerate=True, rev_id=f"{number:04d}"
        )
