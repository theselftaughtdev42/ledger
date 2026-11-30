"""Alembic environment. Ledger runs migrations itself at startup (see app/db.py: migrate)."""

from alembic import context

from app import models  # noqa: F401  (registers the tables on Base.metadata)
from app.db import Base

connection = context.config.attributes["connection"]
context.configure(
    connection=connection,
    target_metadata=Base.metadata,
    render_as_batch=True,  # SQLite can't ALTER most things; batch mode rebuilds the table
)
with context.begin_transaction():
    context.run_migrations()
