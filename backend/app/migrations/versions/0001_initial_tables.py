"""Initial tables

Revision ID: 0001
Revises:
Create Date: 2026-11-30

The tables as Ledger created them before it had migrations. Existing
databases are stamped at this revision instead of running it.
"""

from alembic import op
import sqlalchemy as sa


revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table("games",
    sa.Column("id", sa.Integer(), nullable=False),
    sa.Column("name", sa.String(length=80), nullable=False),
    sa.Column("scoring_type", sa.String(length=40), nullable=False),
    sa.PrimaryKeyConstraint("id"),
    sa.UniqueConstraint("name")
    )
    op.create_table("players",
    sa.Column("id", sa.Integer(), nullable=False),
    sa.Column("name", sa.String(length=50), nullable=False),
    sa.PrimaryKeyConstraint("id"),
    sa.UniqueConstraint("name")
    )
    op.create_table("plays",
    sa.Column("id", sa.Integer(), nullable=False),
    sa.Column("game_id", sa.Integer(), nullable=False),
    sa.Column("played_on", sa.Date(), nullable=False),
    sa.ForeignKeyConstraint(["game_id"], ["games.id"], ondelete="RESTRICT"),
    sa.PrimaryKeyConstraint("id")
    )
    op.create_table("results",
    sa.Column("id", sa.Integer(), nullable=False),
    sa.Column("play_id", sa.Integer(), nullable=False),
    sa.Column("player_id", sa.Integer(), nullable=False),
    sa.Column("score", sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(["play_id"], ["plays.id"], ondelete="CASCADE"),
    sa.ForeignKeyConstraint(["player_id"], ["players.id"], ondelete="RESTRICT"),
    sa.PrimaryKeyConstraint("id"),
    sa.UniqueConstraint("play_id", "player_id")
    )


def downgrade() -> None:
    op.drop_table("results")
    op.drop_table("plays")
    op.drop_table("players")
    op.drop_table("games")
