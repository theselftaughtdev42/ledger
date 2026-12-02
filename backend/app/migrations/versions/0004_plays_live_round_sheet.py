"""Plays: the raw round-by-round sheet of games scored live

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-02
"""

from alembic import op
import sqlalchemy as sa


revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("plays") as b:
        b.add_column(sa.Column("rounds", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("plays") as b:
        b.drop_column("rounds")
