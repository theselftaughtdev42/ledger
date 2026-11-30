"""Results: optional score, stored rank and won

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-30

Scoring types without scores (e.g. "Pick the winner") need score to be
optional. rank and won are worked out when a play is saved; existing plays
are all "Highest score wins", so they are back-filled from their scores.
"""

from alembic import op
import sqlalchemy as sa


revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("results") as b:
        b.alter_column("score", existing_type=sa.Integer(), nullable=True)
        b.add_column(sa.Column("rank", sa.Integer(), nullable=True))
        b.add_column(sa.Column("won", sa.Boolean(), server_default=sa.false(), nullable=False))

    # Standard competition ranking (ties share: 1, 1, 3) and top score wins.
    op.execute(
        """
        UPDATE results SET
            rank = 1 + (SELECT count(*) FROM results o
                        WHERE o.play_id = results.play_id AND o.score > results.score),
            won = score = (SELECT max(o.score) FROM results o WHERE o.play_id = results.play_id)
        WHERE score IS NOT NULL
        """
    )


def downgrade() -> None:
    op.execute("DELETE FROM results WHERE score IS NULL")
    with op.batch_alter_table("results") as b:
        b.drop_column("won")
        b.drop_column("rank")
        b.alter_column("score", existing_type=sa.Integer(), nullable=False)
