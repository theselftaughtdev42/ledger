import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import auth
from app import db as db_module
from app.db import Base, make_engine
from app.game_modules import sync_games
from app.main import app


@pytest.fixture
def client():
    # One shared in-memory connection so every request sees the same data.
    engine = make_engine("sqlite://", poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)

    def override():
        with TestSession() as s:
            yield s

    app.dependency_overrides[db_module.get_session] = override
    app.dependency_overrides[auth.current_user] = lambda: auth.User(username="tdawg", is_admin=True)
    with TestClient(app) as c:
        # The app links built-in games on start; tests start empty and call this when they want it.
        def sync():
            with TestSession() as s:
                sync_games(s)

        c.sync = sync  # type: ignore[attr-defined]
        yield c
    app.dependency_overrides.clear()


def add_players(client, *names):
    return [client.post("/api/players", json={"name": n}).json()["id"] for n in names]


def add_skull_king(client):
    """A hand-made game called Skull King, as groups had before it was built in."""
    return client.post("/api/games", json={"name": "Skull King"}).json()["id"]


def built_in_skull_king(client):
    gid = add_skull_king(client)
    client.sync()
    return gid


def test_player_crud(client):
    r = client.post("/api/players", json={"name": "  Sam "})
    assert r.status_code == 201
    pid = r.json()["id"]
    assert r.json()["name"] == "Sam"

    assert client.post("/api/players", json={"name": "Sam"}).status_code == 409
    assert client.post("/api/players", json={"name": "   "}).status_code == 422

    r = client.patch(f"/api/players/{pid}", json={"name": "Samuel"})
    assert r.json()["name"] == "Samuel"
    assert [p["name"] for p in client.get("/api/players").json()] == ["Samuel"]

    assert client.delete(f"/api/players/{pid}").status_code == 204
    assert client.get("/api/players").json() == []
    assert client.delete(f"/api/players/{pid}").status_code == 404


def test_game_crud_and_scoring_types(client):
    types = client.get("/api/scoring-types").json()
    assert [t["key"] for t in types] == ["highest_score", "lowest_score", "pick_winner"]
    assert [t["entry"] for t in types] == ["scores", "scores", "winners"]

    r = client.post("/api/games", json={"name": "Skull King"})
    assert r.status_code == 201
    assert r.json()["scoring_type"] == "highest_score"
    gid = r.json()["id"]

    bad = client.post("/api/games", json={"name": "Risk", "scoring_type": "nope"})
    assert bad.status_code == 422

    r = client.put(f"/api/games/{gid}", json={"name": "Skull King!", "scoring_type": "highest_score"})
    assert r.json()["name"] == "Skull King!"
    assert client.delete(f"/api/games/{gid}").status_code == 204


def test_log_play_with_subset_and_winner(client):
    tdawg, sam, jo, alex = add_players(client, "T-Dawg", "Sam", "Jo", "Alex")
    gid = add_skull_king(client)

    r = client.post(
        "/api/plays",
        json={
            "game_id": gid,
            "played_on": "2026-11-28",
            "results": [
                {"player_id": sam, "score": 290},
                {"player_id": tdawg, "score": 340},
                {"player_id": jo, "score": -40},
            ],
        },
    )
    assert r.status_code == 201
    play = r.json()
    assert play["winner_ids"] == [tdawg]
    assert [x["player_name"] for x in play["results"]] == ["T-Dawg", "Sam", "Jo"]
    assert [x["rank"] for x in play["results"]] == [1, 2, 3]
    assert play["absent_player_ids"] == [alex]


def test_tie_shares_the_win(client):
    a, b, c = add_players(client, "Ben", "Sam", "Jo")
    gid = add_skull_king(client)
    play = client.post(
        "/api/plays",
        json={
            "game_id": gid,
            "played_on": "2026-11-14",
            "results": [
                {"player_id": a, "score": 300},
                {"player_id": b, "score": 300},
                {"player_id": c, "score": 60},
            ],
        },
    ).json()
    assert sorted(play["winner_ids"]) == sorted([a, b])
    assert [x["rank"] for x in play["results"]] == [1, 1, 3]


def test_plays_listed_newest_first(client):
    a, b = add_players(client, "A", "B")
    gid = add_skull_king(client)
    for day in ["2026-11-14", "2026-11-28", "2026-11-21"]:
        client.post(
            "/api/plays",
            json={"game_id": gid, "played_on": day, "results": [
                {"player_id": a, "score": 1}, {"player_id": b, "score": 2}]},
        )
    days = [p["played_on"] for p in client.get("/api/plays").json()]
    assert days == ["2026-11-28", "2026-11-21", "2026-11-14"]


def test_play_validation(client):
    a, b = add_players(client, "A", "B")
    gid = add_skull_king(client)
    base = {"game_id": gid, "played_on": "2026-11-28"}

    one = client.post("/api/plays", json={**base, "results": [{"player_id": a, "score": 1}]})
    assert one.status_code == 422

    dup = client.post("/api/plays", json={**base, "results": [
        {"player_id": a, "score": 1}, {"player_id": a, "score": 2}]})
    assert dup.status_code == 422

    unknown = client.post("/api/plays", json={**base, "results": [
        {"player_id": a, "score": 1}, {"player_id": 999, "score": 2}]})
    assert unknown.status_code == 422

    no_game = client.post("/api/plays", json={**base, "game_id": 999, "results": [
        {"player_id": a, "score": 1}, {"player_id": b, "score": 2}]})
    assert no_game.status_code == 404

    huge = client.post("/api/plays", json={**base, "results": [
        {"player_id": a, "score": 10**20}, {"player_id": b, "score": 2}]})
    assert huge.status_code == 422


def test_cannot_delete_player_or_game_with_history(client):
    a, b = add_players(client, "A", "B")
    gid = add_skull_king(client)
    pid = client.post("/api/plays", json={"game_id": gid, "played_on": "2026-11-28", "results": [
        {"player_id": a, "score": 1}, {"player_id": b, "score": 2}]}).json()["id"]

    assert client.delete(f"/api/players/{a}").status_code == 409
    assert client.delete(f"/api/games/{gid}").status_code == 409

    assert client.delete(f"/api/plays/{pid}").status_code == 204
    assert client.delete(f"/api/players/{a}").status_code == 204
    assert client.delete(f"/api/games/{gid}").status_code == 204


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def _play(client, gid, results, day="2026-11-28"):
    return client.post("/api/plays", json={"game_id": gid, "played_on": day, "results": results})


def _summary(play):
    return [(r["player_name"], r["score"], r["rank"], r["is_winner"]) for r in play["results"]]


def test_lowest_score_wins(client):
    a, b, c = add_players(client, "A", "B", "C")
    gid = client.post("/api/games", json={"name": "Skyjo", "scoring_type": "lowest_score"}).json()["id"]
    r = _play(client, gid, [{"player_id": a, "score": 40}, {"player_id": b, "score": -3}, {"player_id": c, "score": 40}])
    assert r.status_code == 201
    assert _summary(r.json()) == [("B", -3, 1, True), ("A", 40, 2, False), ("C", 40, 2, False)]

    missing = _play(client, gid, [{"player_id": a, "score": 4}, {"player_id": b}])
    assert missing.status_code == 422


def test_pick_the_winner(client):
    a, b, c = add_players(client, "Cat", "Ann", "Bo")
    gid = client.post("/api/games", json={"name": "Risk", "scoring_type": "pick_winner"}).json()["id"]
    r = _play(client, gid, [{"player_id": a}, {"player_id": b}, {"player_id": c, "won": True}])
    assert r.status_code == 201
    assert _summary(r.json()) == [("Bo", None, 1, True), ("Ann", None, None, False), ("Cat", None, None, False)]

    shared = _play(client, gid, [{"player_id": a, "won": True}, {"player_id": b, "won": True}, {"player_id": c}])
    assert shared.status_code == 201 and set(shared.json()["winner_ids"]) == {a, b}

    nobody = _play(client, gid, [{"player_id": a}, {"player_id": b}])
    assert nobody.status_code == 422 and nobody.json()["detail"] == "Pick who won"
    everybody = _play(client, gid, [{"player_id": a, "won": True}, {"player_id": b, "won": True}])
    assert everybody.status_code == 422
    scored = _play(client, gid, [{"player_id": a, "won": True, "score": 3}, {"player_id": b}])
    assert scored.status_code == 422


def test_scoring_type_is_fixed_once_played(client):
    a, b = add_players(client, "A", "B")
    gid = add_skull_king(client)
    assert client.put(f"/api/games/{gid}", json={"name": "Skull King", "scoring_type": "lowest_score"}).status_code == 200
    assert client.put(f"/api/games/{gid}", json={"name": "Skull King", "scoring_type": "highest_score"}).status_code == 200
    _play(client, gid, [{"player_id": a, "score": 1}, {"player_id": b, "score": 2}])
    r = client.put(f"/api/games/{gid}", json={"name": "Skull King", "scoring_type": "pick_winner"})
    assert r.status_code == 409
    # Renaming is still fine.
    assert client.put(f"/api/games/{gid}", json={"name": "Skull King 2", "scoring_type": "highest_score"}).status_code == 200


def test_new_players_get_the_first_free_colour(client):
    a, b, c = add_players(client, "Al", "Bo", "Cy")
    colors = {p["id"]: p["color"] for p in client.get("/api/players").json()}
    assert [colors[a], colors[b], colors[c]] == ["#FF8A5B", "#5BC0EB", "#9BE564"]

    # Deleting a player frees their colour and leaves everyone else's alone.
    client.delete(f"/api/players/{b}")
    d = add_players(client, "Di")[0]
    colors = {p["id"]: p["color"] for p in client.get("/api/players").json()}
    assert colors == {a: "#FF8A5B", c: "#9BE564", d: "#5BC0EB"}


def test_admin_changes_a_player_colour(client):
    palette = client.get("/api/player-colors").json()
    assert len(palette) == 12 and palette[0] == {"hex": "#FF8A5B", "name": "Coral"}

    a, b = add_players(client, "Al", "Bo")
    r = client.patch(f"/api/players/{a}", json={"color": "#b79cff"})
    assert r.status_code == 200
    assert r.json() == {"id": a, "name": "Al", "color": "#B79CFF"}

    # Renaming alone keeps the colour.
    assert client.patch(f"/api/players/{a}", json={"name": "Alex"}).json()["color"] == "#B79CFF"
    # Setting your own colour again is fine.
    assert client.patch(f"/api/players/{a}", json={"color": "#B79CFF"}).status_code == 200

    r = client.patch(f"/api/players/{b}", json={"color": "#B79CFF"})
    assert r.status_code == 409
    assert r.json()["detail"] == "Alex already has that colour"

    for bad in ["#123456", "red", "", "#FF8A5"]:
        assert client.patch(f"/api/players/{b}", json={"color": bad}).status_code == 422


def test_colour_clash_at_commit_says_so(client, monkeypatch):
    # Two admins adding players at once can both pick the same free colour.
    import app.main

    add_players(client, "Al")
    monkeypatch.setattr(app.main, "first_free", lambda taken: "#FF8A5B")
    r = client.post("/api/players", json={"name": "Bo"})
    assert r.status_code == 409
    assert r.json()["detail"] == "Someone just took that colour. Try again."
    monkeypatch.undo()
    assert client.post("/api/players", json={"name": "Al"}).json()["detail"] == "A player with that name already exists"


def _wins(stats):
    return [(r["name"], r["wins"], r["played"]) for r in stats["total_wins"]]


def test_stats_total_wins(client):
    sam, jo, ben, mia = add_players(client, "Sam", "Jo", "Ben", "Mia")
    sk = add_skull_king(client)
    risk = client.post("/api/games", json={"name": "Risk", "scoring_type": "pick_winner"}).json()["id"]
    # Skull King: Sam wins, then Sam and Jo tie. Risk: Ben wins. Mia never plays.
    _play(client, sk, [{"player_id": sam, "score": 300}, {"player_id": jo, "score": 100}], day="2025-12-31")
    _play(client, sk, [{"player_id": sam, "score": 200}, {"player_id": jo, "score": 200},
                       {"player_id": ben, "score": 50}], day="2026-11-01")
    _play(client, risk, [{"player_id": ben, "won": True}, {"player_id": jo}], day="2026-11-20")

    s = client.get("/api/stats").json()
    assert s["plays"] == 3
    # A shared win counts for both; ties on wins go to fewer games played, then name.
    assert _wins(s) == [("Sam", 2, 2), ("Ben", 1, 2), ("Jo", 1, 3)]
    assert [(g["name"], g["plays"]) for g in s["games"]] == [("Skull King", 2), ("Risk", 1)]
    assert s["total_wins"][0]["color"] is not None

    s = client.get("/api/stats", params={"game_id": sk}).json()
    assert s["plays"] == 2 and _wins(s) == [("Sam", 2, 2), ("Jo", 1, 2), ("Ben", 0, 1)]
    # The game list ignores the game filter, so you can switch games.
    assert len(s["games"]) == 2

    s = client.get("/api/stats", params={"since": "2026-01-01"}).json()
    assert s["plays"] == 2 and _wins(s) == [("Sam", 1, 1), ("Ben", 1, 2), ("Jo", 1, 2)]
    assert [(g["name"], g["plays"]) for g in s["games"]] == [("Risk", 1), ("Skull King", 1)]


def test_stats_rejects_bad_filters(client):
    for q in ["game_id=0", "game_id=abc", f"game_id={2**63}", "since=yesterday"]:
        assert client.get(f"/api/stats?{q}").status_code == 422, q


def test_stats_when_nothing_played(client):
    add_players(client, "Sam")
    assert client.get("/api/stats").json() == {"plays": 0, "games": [], "total_wins": []}


@pytest.mark.parametrize("method, path", [
    ("delete", "/api/plays/{}"),
    ("patch", "/api/players/{}"),
    ("delete", "/api/players/{}"),
    ("put", "/api/games/{}"),
    ("patch", "/api/games/{}"),
    ("delete", "/api/games/{}"),
])
def test_out_of_range_ids_are_rejected_not_crashes(client, method, path):
    # 2**63 doesn't fit in a SQLite integer and used to raise OverflowError (a 500).
    body = {} if method == "delete" else {"json": {"name": "X", "enabled": True}}
    for bad in [2**63, 0, -1]:
        assert getattr(client, method)(path.format(bad), **body).status_code == 422, (path, bad)
    assert getattr(client, method)(path.format(2**63 - 1), **body).status_code == 404


def _round(cards, label=None, **players):
    """A Skull King round: players given as name=(bid, tricks, bonus, points)."""
    return {
        "label": label or f"Round {cards}",
        "meta": {"cards": cards},
        "inputs": {p: {"bid": b, "tricks": t, "bonus": x} for p, (b, t, x, _) in players.items()},
        "points": {p: pts for p, (_, _, _, pts) in players.items()},
    }


def _sheet(*rounds, module="skull_king", version=1):
    return {"module": module, "version": version, "rounds": list(rounds)}


def _ids(value, ids):
    """Swaps player names for ids in the keys of a sheet's maps."""
    if isinstance(value, dict):
        return {ids.get(k, k): _ids(v, ids) for k, v in value.items()}
    if isinstance(value, list):
        return [_ids(v, ids) for v in value]
    return value


def _post_sheet(client, gid, sheet, scores):
    ids = dict(zip(["a", "b"], add_players(client, "A", "B")))
    return client.post("/api/plays", json={
        "game_id": gid, "played_on": "2026-12-02", "sheet": _ids(sheet, ids),
        "results": [{"player_id": ids[k], "score": v} for k, v in scores.items()],
    })


GOOD = _sheet(_round(1, a=(1, 1, 0, 20), b=(0, 0, 0, 10)), _round(5, a=(2, 1, -5, -15), b=(0, 4, 0, -50)))


def test_a_sheet_is_kept_with_the_result(client):
    gid = built_in_skull_king(client)
    r = _post_sheet(client, gid, GOOD, {"a": 5, "b": -40})
    assert r.status_code == 201, r.json()
    assert _summary(r.json()) == [("A", 5, 1, True), ("B", -40, 2, False)]
    listed = client.get("/api/plays").json()[0]
    assert listed["sheet"]["module"] == "skull_king"
    assert listed["sheet"]["rounds"][1]["meta"] == {"cards": 5}
    a = r.json()["results"][0]["player_id"]
    assert listed["sheet"]["rounds"][1]["inputs"][str(a)] == {"bid": 2, "tricks": 1, "bonus": -5}
    # Plays logged with final scores only have no sheet.
    b = r.json()["results"][1]["player_id"]
    plain = _play(client, gid, [{"player_id": a, "score": 1}, {"player_id": b, "score": 2}]).json()
    assert plain["sheet"] is None


@pytest.mark.parametrize("scoring_type", ["highest_score", "lowest_score", "pick_winner"])
def test_a_sheet_is_refused_for_a_game_that_isnt_built_in(client, scoring_type):
    gid = client.post("/api/games", json={"name": "Catan", "scoring_type": scoring_type}).json()["id"]
    r = _post_sheet(client, gid, GOOD, {"a": 5, "b": -40})
    assert r.status_code == 422
    if scoring_type == "highest_score":
        assert "isn't a built-in game" in r.json()["detail"]
    assert client.get("/api/plays").json() == []


def test_a_sheet_is_refused_once_the_games_module_is_gone(client):
    gid = built_in_skull_king(client)
    from app.game_modules import REGISTRY

    module = REGISTRY.pop("skull_king")
    try:
        assert client.get("/api/games").json()[0]["keeps_score"] is False
        assert _post_sheet(client, gid, GOOD, {"a": 5, "b": -40}).status_code == 422
    finally:
        REGISTRY["skull_king"] = module


@pytest.mark.parametrize("sheet, scores, message", [
    (GOOD, {"a": 5, "b": -39}, "add up to -40, not their score of -39"),
    (_sheet(_round(1, a=(1, 1, 0, 25), b=(0, 0, 0, 10))), {"a": 25, "b": 10}, "scores 20, not 25"),
    (_sheet(_round(1, a=(1, 1, 0, 20))), {"a": 20, "b": 0}, "exactly the players in the result"),
    (_sheet(_round(1, a=(1, 1, 0, 20), b=(0, 0, 0, 10), **{"999": (0, 0, 0, 10)})), {"a": 20, "b": 10}, "exactly the players"),
    (_sheet(_round(2, a=(1, 2, 0, -10), b=(0, 1, 0, -20))), {"a": -10, "b": -20}, "More tricks were won than the 2 cards"),
    (_sheet(_round(2, a=(3, 0, 0, -30), b=(0, 0, 0, 20))), {"a": -30, "b": 20}, "more than the 2 cards dealt"),
    (_sheet(_round(2, a=(0, 0, 10000, 10020), b=(0, 0, 0, 20))), {"a": 10020, "b": 20}, "bonus must be from -9999 to 9999"),
    (_sheet(_round(2, a=(0, -1, 0, 0), b=(0, 0, 0, 20))), {"a": 0, "b": 20}, "tricks must be from 0"),
    (_sheet(_round(21, a=(0, 0, 0, 210), b=(0, 0, 0, 210))), {"a": 210, "b": 210}, "cards must be from 1 to 20"),
    (_sheet(), {"a": 0, "b": 0}, "no rounds"),
    (_sheet(_round(1, a=(1, 1, 0, 20), b=(0, 0, 0, 10)), module="catan"), {"a": 20, "b": 10}, "for catan"),
    (_sheet(_round(1, a=(1, 1, 0, 20), b=(0, 0, 0, 10)), version=2), {"a": 20, "b": 10}, "version 2"),
    ({**_sheet(), "rounds": [{"label": "R1", "meta": {"cards": 1}, "inputs": {"a": {"bid": 0, "tricks": 0}, "b": {"bid": 0, "tricks": 0, "bonus": 0}}, "points": {"a": 10, "b": 10}}]},
     {"a": 10, "b": 10}, "needs bid, bonus, tricks"),
])
def test_a_sheet_must_fit_the_game_and_the_result(client, sheet, scores, message):
    gid = built_in_skull_king(client)
    r = _post_sheet(client, gid, sheet, scores)
    assert r.status_code == 422, r.json()
    assert message in r.json()["detail"]
    assert client.get("/api/plays").json() == []


def test_posting_a_live_game_twice_saves_it_once(client):
    gid = built_in_skull_king(client)
    a, b = add_players(client, "A", "B")
    body = {
        "game_id": gid, "played_on": "2026-12-02", "live_id": "7f3c9a2e-1b4d-4e8f-9a6b-2c5d8e1f0a3b",
        "sheet": _ids(_sheet(_round(1, a=(1, 1, 0, 20), b=(0, 0, 0, 10))), {"a": a, "b": b}),
        "results": [{"player_id": a, "score": 20}, {"player_id": b, "score": 10}],
    }
    first = client.post("/api/plays", json=body)
    assert first.status_code == 201
    again = client.post("/api/plays", json=body)
    assert again.status_code == 200
    assert again.json()["id"] == first.json()["id"]
    assert len(client.get("/api/plays").json()) == 1
    # Another live game is its own play.
    assert client.post("/api/plays", json={**body, "live_id": "another-game-id"}).status_code == 201
    assert len(client.get("/api/plays").json()) == 2


def test_a_built_in_game_can_be_renamed_and_turned_off_but_not_rescored_or_deleted(client):
    client.sync()
    game = client.get("/api/games").json()[0]
    assert {k: game[k] for k in ("name", "scoring_type", "built_in", "enabled", "keeps_score")} == {
        "name": "Skull King", "scoring_type": "highest_score", "built_in": "skull_king", "enabled": True, "keeps_score": True,
    }
    gid = game["id"]
    assert client.put(f"/api/games/{gid}", json={"name": "Skull King", "scoring_type": "lowest_score"}).status_code == 409
    assert client.put(f"/api/games/{gid}", json={"name": "Pirates", "scoring_type": "highest_score"}).json()["name"] == "Pirates"
    r = client.delete(f"/api/games/{gid}")
    assert r.status_code == 409 and "Turn it off instead" in r.json()["detail"]

    assert client.patch(f"/api/games/{gid}", json={"enabled": False}).json()["enabled"] is False
    client.sync()  # a restart keeps the new name and leaves it off
    game = client.get("/api/games").json()[0]
    assert (game["name"], game["enabled"]) == ("Pirates", False)
    assert client.patch(f"/api/games/{gid}", json={"enabled": True}).json()["enabled"] is True


def test_hand_made_games_are_not_built_in(client):
    gid = client.post("/api/games", json={"name": "Catan"}).json()["id"]
    game = client.get(f"/api/games").json()[0]
    assert (game["id"], game["built_in"], game["enabled"], game["keeps_score"]) == (gid, None, True, False)
