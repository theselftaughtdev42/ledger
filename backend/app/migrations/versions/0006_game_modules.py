"""Game modules: games link to a built-in game, can be turned off, and plays keep a standard sheet

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-04

Games get `built_in` (the key of the built-in game they are, linked by
app.game_modules.sync_games on start) and `enabled`. Plays swap `rounds`, the old
Skull King round sheet, for `sheet`, the format every built-in game uses (see
app.schemas.SheetIn). Old round sheets are dropped: their final scores stay.
"""

from alembic import op
import sqlalchemy as sa


revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("games") as b:
        b.add_column(sa.Column("built_in", sa.String(40), nullable=True))
        b.add_column(sa.Column("enabled", sa.Boolean(), server_default=sa.true(), nullable=False))
        b.create_unique_constraint("uq_games_built_in", ["built_in"])
    with op.batch_alter_table("plays") as b:
        b.add_column(sa.Column("sheet", sa.JSON(), nullable=True))
        b.drop_column("rounds")


def downgrade() -> None:
    with op.batch_alter_table("plays") as b:
        b.add_column(sa.Column("rounds", sa.JSON(), nullable=True))
        b.drop_column("sheet")
    with op.batch_alter_table("games") as b:
        b.drop_constraint("uq_games_built_in", type_="unique")
        b.drop_column("enabled")
        b.drop_column("built_in")
