"""Players: yellow becomes orchid

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-01

Yellow is the winner highlight, so a yellow player clashed with it (issue #26).
The Yellow palette slot is now Orchid; anyone who was yellow becomes orchid.
"""

from alembic import op
import sqlalchemy as sa


revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

YELLOW = "#FFE27A"
ORCHID = "#E58BF0"


def upgrade() -> None:
    op.get_bind().execute(sa.text("UPDATE players SET color = :new WHERE color = :old"), {"new": ORCHID, "old": YELLOW})


def downgrade() -> None:
    op.get_bind().execute(sa.text("UPDATE players SET color = :new WHERE color = :old"), {"new": YELLOW, "old": ORCHID})
