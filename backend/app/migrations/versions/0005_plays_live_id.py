"""Plays: the device's id for a game scored live, so a retried post saves it once

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-02
"""

from alembic import op
import sqlalchemy as sa


revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("plays") as b:
        b.add_column(sa.Column("live_id", sa.String(64), nullable=True))
        b.create_index("ix_plays_live_id", ["live_id"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("plays") as b:
        b.drop_index("ix_plays_live_id")
        b.drop_column("live_id")
