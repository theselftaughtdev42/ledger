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

    r = client.put(f"/api/players/{pid}", json={"name": "Samuel"})
    assert r.json()["name"] == "Samuel"
    assert [p["name"] for p in client.get("/api/players").json()] == ["Samuel"]

    assert client.delete(f"/api/players/{pid}").status_code == 204
    assert client.get("/api/players").json() == []
    assert client.delete(f"/api/players/{pid}").status_code == 404


def test_game_crud_and_scoring_types(client):
    types = client.get("/api/scoring-types").json()
    assert [t["key"] for t in types] == ["highest_score"]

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
