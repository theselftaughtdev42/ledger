"""Players: stored colour

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-30

Colours used to come from the order players were added, so adding or
deleting a player could shift everyone else's. Existing players keep the
colour they have today (the first 8 palette colours, in id order); a 9th or
later player, who used to wrap round and share, gets the next free colour.
"""

from alembic import op
import sqlalchemy as sa


revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

# A snapshot of app.colors.HEXES today, so later palette changes can't change this migration.
PALETTE = [
    "#FF8A5B", "#5BC0EB", "#9BE564", "#FFE27A", "#F7A1D3", "#B79CFF",
    "#7FE3D0", "#FFB86B", "#FF6F91", "#7DA2FF", "#D9B38C", "#C4C4C4",
]


def upgrade() -> None:
    with op.batch_alter_table("players") as b:
        b.add_column(sa.Column("color", sa.String(length=7), nullable=True))
        b.create_unique_constraint("uq_players_color", ["color"])

    conn = op.get_bind()
    ids = conn.execute(sa.text("SELECT id FROM players ORDER BY id")).scalars().all()
    for pid, color in zip(ids, PALETTE):
        conn.execute(sa.text("UPDATE players SET color = :c WHERE id = :id"), {"c": color, "id": pid})


def downgrade() -> None:
    with op.batch_alter_table("players") as b:
        b.drop_constraint("uq_players_color", type_="unique")
        b.drop_column("color")
