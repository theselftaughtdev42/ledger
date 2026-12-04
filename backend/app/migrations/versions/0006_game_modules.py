"""Game modules: games link to a built-in game, can be turned off, and plays keep a standard sheet

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-04

Games get `built_in` (the key of the built-in game they are, linked by
app.game_modules.sync_games on start) and `enabled`. Plays' Skull King round
sheets (`rounds`, a list of {cards, bids, tricks, bonus, points}) become the
sheet every built-in game uses (`sheet`):

    {"module": "skull_king", "version": 1, "rounds": [
        {"label": "Round 3", "meta": {"cards": 3},
         "inputs": {"12": {"bid": 1, "tricks": 1, "bonus": 0}}, "points": {"12": 20}}]}
"""

import json

from alembic import op
import sqlalchemy as sa


revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def _to_sheet(rounds: list) -> dict:
    out = []
    for r in rounds:
        players = list(r.get("points", {}))
        out.append({
            "label": f"Round {r['cards']}",
            "meta": {"cards": r["cards"]},
            "inputs": {
                p: {"bid": r.get("bids", {}).get(p, 0), "tricks": r.get("tricks", {}).get(p, 0), "bonus": r.get("bonus", {}).get(p, 0)}
                for p in players
            },
            "points": r.get("points", {}),
        })
    return {"module": "skull_king", "version": 1, "rounds": out}


def upgrade() -> None:
    with op.batch_alter_table("games") as b:
        b.add_column(sa.Column("built_in", sa.String(40), nullable=True))
        b.add_column(sa.Column("enabled", sa.Boolean(), server_default=sa.true(), nullable=False))
        b.create_unique_constraint("uq_games_built_in", ["built_in"])
    with op.batch_alter_table("plays") as b:
        b.add_column(sa.Column("sheet", sa.JSON(), nullable=True))

    conn = op.get_bind()
    for pid, rounds in conn.execute(sa.text("SELECT id, rounds FROM plays WHERE rounds IS NOT NULL")).all():
        rounds = json.loads(rounds) if isinstance(rounds, str) else rounds
        if rounds:
            conn.execute(sa.text("UPDATE plays SET sheet = :s WHERE id = :id"), {"s": json.dumps(_to_sheet(rounds)), "id": pid})

    with op.batch_alter_table("plays") as b:
        b.drop_column("rounds")


def downgrade() -> None:
    with op.batch_alter_table("plays") as b:
        b.add_column(sa.Column("rounds", sa.JSON(), nullable=True))
        b.drop_column("sheet")
    with op.batch_alter_table("games") as b:
        b.drop_constraint("uq_games_built_in", type_="unique")
        b.drop_column("enabled")
        b.drop_column("built_in")
