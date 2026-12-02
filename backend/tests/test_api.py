import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import auth
from app import db as db_module
from app.db import Base, make_engine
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
        yield c
    app.dependency_overrides.clear()


def add_players(client, *names):
    return [client.post("/api/players", json={"name": n}).json()["id"] for n in names]


def add_skull_king(client):
    return client.post("/api/games", json={"name": "Skull King"}).json()["id"]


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
    ("delete", "/api/games/{}"),
])
def test_out_of_range_ids_are_rejected_not_crashes(client, method, path):
    # 2**63 doesn't fit in a SQLite integer and used to raise OverflowError (a 500).
    body = {} if method == "delete" else {"json": {"name": "X"}}
    for bad in [2**63, 0, -1]:
        assert getattr(client, method)(path.format(bad), **body).status_code == 422, (path, bad)
    assert getattr(client, method)(path.format(2**63 - 1), **body).status_code == 404


def test_score_keeper_round_sheet_is_kept_with_the_result(client):
    a, b = add_players(client, "A", "B")
    gid = add_skull_king(client)
    rounds = [
        {"cards": 1, "bids": {a: 1, b: 0}, "tricks": {a: 1, b: 0}, "bonus": {}, "points": {a: 20, b: 10}},
        {"cards": 5, "bids": {a: 2, b: 0}, "tricks": {a: 1, b: 4}, "bonus": {a: -5}, "points": {a: -15, b: -50}},
    ]
    r = client.post("/api/plays", json={
        "game_id": gid, "played_on": "2026-12-02", "rounds": rounds,
        "results": [{"player_id": a, "score": 5}, {"player_id": b, "score": -40}],
    })
    assert r.status_code == 201
    assert _summary(r.json()) == [("A", 5, 1, True), ("B", -40, 2, False)]
    listed = client.get("/api/plays").json()[0]
    assert listed["rounds"][1]["bonus"] == {str(a): -5}  # JSON keys come back as strings
    assert listed["rounds"][1]["cards"] == 5
    # Plays logged with final scores only have no sheet.
    plain = _play(client, gid, [{"player_id": a, "score": 1}, {"player_id": b, "score": 2}]).json()
    assert plain["rounds"] is None


@pytest.mark.parametrize("scoring_type", ["pick_winner", "lowest_score"])
def test_round_sheet_needs_a_highest_score_game(client, scoring_type):
    a, b = add_players(client, "A", "B")
    gid = client.post("/api/games", json={"name": "Other", "scoring_type": scoring_type}).json()["id"]
    results = (
        [{"player_id": a, "won": True}, {"player_id": b}]
        if scoring_type == "pick_winner"
        else [{"player_id": a, "score": 0}, {"player_id": b, "score": 0}]
    )
    r = client.post("/api/plays", json={
        "game_id": gid, "played_on": "2026-12-02", "rounds": [{"cards": 1, "points": {a: 0, b: 0}}],
        "results": results,
    })
    assert r.status_code == 422


@pytest.mark.parametrize("rounds, scores", [
    # The points don't add up to the scores.
    ([{"cards": 1, "points": {"a": 20, "b": 10}}], {"a": 20, "b": 0}),
    # A player in the round sheet who isn't in the result.
    ([{"cards": 1, "points": {"a": 20, "b": 10}, "bids": {"a": 1, "b": 0, 999: 1}}], {"a": 20, "b": 10}),
    # Points missing for a player.
    ([{"cards": 1, "points": {"a": 20}}], {"a": 20, "b": 0}),
    # More tricks than cards dealt, in total or for one player.
    ([{"cards": 2, "tricks": {"a": 2, "b": 1}, "points": {"a": 0, "b": 0}}], {"a": 0, "b": 0}),
    ([{"cards": 2, "bids": {"a": 3}, "points": {"a": 0, "b": 0}}], {"a": 0, "b": 0}),
    # Negative counts, and bonuses bigger than the sheet allows.
    ([{"cards": 2, "tricks": {"a": -1}, "points": {"a": 0, "b": 0}}], {"a": 0, "b": 0}),
    ([{"cards": 2, "bonus": {"a": 10000}, "points": {"a": 0, "b": 0}}], {"a": 0, "b": 0}),
])
def test_round_sheet_must_match_the_result(client, rounds, scores):
    r = _live_raw(client, rounds, scores)
    assert r.status_code == 422, r.json()
    assert client.get("/api/plays").json() == []


def _live_raw(client, rounds, scores):
    """Posts a round sheet written with players "a" and "b" (other keys are used as they are)."""
    a, b = add_players(client, "A", "B")
    gid = add_skull_king(client)
    ids = {"a": a, "b": b}
    sheet = [
        {k: ({ids.get(p, p): n for p, n in v.items()} if isinstance(v, dict) else v) for k, v in r.items()}
        for r in rounds
    ]
    return client.post("/api/plays", json={
        "game_id": gid, "played_on": "2026-12-02", "rounds": sheet,
        "results": [{"player_id": ids[k], "score": v} for k, v in scores.items()],
    })


def test_posting_a_live_game_twice_saves_it_once(client):
    a, b = add_players(client, "A", "B")
    gid = add_skull_king(client)
    body = {
        "game_id": gid, "played_on": "2026-12-02", "live_id": "7f3c9a2e-1b4d-4e8f-9a6b-2c5d8e1f0a3b",
        "rounds": [{"cards": 1, "bids": {a: 1, b: 0}, "tricks": {a: 1, b: 0}, "points": {a: 20, b: 10}}],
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
