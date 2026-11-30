from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import auth
from app import db as db_module
from app.db import Base, make_engine
from app.main import app

OIDC_ENV = {
    "LEDGER_OIDC_ISSUER": "https://auth.example.com/application/o/ledger/",
    "LEDGER_OIDC_CLIENT_ID": "ledger",
    "LEDGER_OIDC_CLIENT_SECRET": "shh",
    "LEDGER_BASE_URL": "https://ledger.example.com/",
    "LEDGER_SESSION_SECRET": "x" * 32,
    "LEDGER_ADMIN_USERS": "tdawg",
    "LEDGER_ADMIN_GROUPS": "ledger-admins",
}


@pytest.fixture
def client():
    engine = make_engine("sqlite://", poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)

    def override():
        with TestSession() as s:
            yield s

    original = app.state.auth
    app.state.auth = auth.load_settings(OIDC_ENV)
    # Pretend discovery already ran, so no network is needed.
    app.state.auth.oauth.oidc.server_metadata = {
        "_loaded_at": 1,
        "issuer": "https://auth.example.com/application/o/ledger/",
        "authorization_endpoint": "https://auth.example.com/application/o/authorize/",
        "token_endpoint": "https://auth.example.com/application/o/token/",
    }
    app.dependency_overrides[db_module.get_session] = override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
    app.state.auth = original


def sign_in(client, monkeypatch, **claims):
    async def fake_token(_request):
        return {"userinfo": {"sub": "abc", **claims}}

    monkeypatch.setattr(app.state.auth.oauth.oidc, "authorize_access_token", fake_token)
    r = client.get("/api/auth/callback?code=c&state=s", follow_redirects=False)
    assert r.status_code == 307 and r.headers["location"] == "/"


def test_health_and_login_need_no_sign_in(client):
    assert client.get("/api/health").json() == {"status": "ok"}
    r = client.get("/api/auth/login", follow_redirects=False)
    assert r.status_code == 302
    url = urlparse(r.headers["location"])
    q = parse_qs(url.query)
    assert url.netloc == "auth.example.com"
    assert q["client_id"] == ["ledger"]
    assert q["redirect_uri"] == ["https://ledger.example.com/api/auth/callback"]
    assert q["code_challenge_method"] == ["S256"]
    assert "openid" in q["scope"][0]


def test_everything_else_needs_sign_in(client):
    for path in ["/api/me", "/api/players", "/api/games", "/api/plays", "/api/scoring-types"]:
        assert client.get(path).status_code == 401, path
    assert client.post("/api/plays", json={}).status_code == 401
    assert client.post("/api/players", json={"name": "Sam"}).status_code == 401


def test_admin_by_username(client, monkeypatch):
    sign_in(client, monkeypatch, preferred_username="tdawg", groups=[])
    assert client.get("/api/me").json() == {"username": "tdawg", "is_admin": True}
    assert client.post("/api/players", json={"name": "Sam"}).status_code == 201


def test_admin_by_group(client, monkeypatch):
    sign_in(client, monkeypatch, preferred_username="sam", groups=["ledger-admins"])
    assert client.get("/api/me").json()["is_admin"] is True


def test_signed_in_player_can_log_games_but_not_use_admin(client, monkeypatch):
    sign_in(client, monkeypatch, preferred_username="tdawg")
    pid = client.post("/api/players", json={"name": "Sam"}).json()["id"]
    pid2 = client.post("/api/players", json={"name": "Kim"}).json()["id"]
    gid = client.post("/api/games", json={"name": "Skull King"}).json()["id"]
    client.post("/api/auth/logout")

    sign_in(client, monkeypatch, preferred_username="sam", groups=["players"])
    assert client.get("/api/me").json() == {"username": "sam", "is_admin": False}
    assert client.get("/api/players").status_code == 200
    assert client.post("/api/players", json={"name": "Lou"}).status_code == 403
    assert client.put(f"/api/players/{pid}", json={"name": "X"}).status_code == 403
    assert client.delete(f"/api/players/{pid}").status_code == 403
    assert client.post("/api/games", json={"name": "Risk"}).status_code == 403
    assert client.delete(f"/api/games/{gid}").status_code == 403

    play = {"game_id": gid, "played_on": "2026-11-28", "results": [{"player_id": pid, "score": 10}, {"player_id": pid2, "score": 5}]}
    r = client.post("/api/plays", json=play)
    assert r.status_code == 201
    assert client.delete(f"/api/plays/{r.json()['id']}").status_code == 204


def test_logout_ends_the_session(client, monkeypatch):
    sign_in(client, monkeypatch, preferred_username="sam")
    assert client.get("/api/me").status_code == 200
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/me").status_code == 401


def test_failed_sign_in_goes_back_to_landing(client, monkeypatch):
    async def boom(_request):
        raise auth.OAuthError(error="access_denied")

    monkeypatch.setattr(app.state.auth.oauth.oidc, "authorize_access_token", boom)
    r = client.get("/api/auth/callback?error=access_denied", follow_redirects=False)
    assert r.headers["location"] == "/?signin=failed"
    assert client.get("/api/me").status_code == 401


def test_settings_refuse_half_done_setups():
    s = auth.load_settings(OIDC_ENV)
    assert s.issuer == "https://auth.example.com/application/o/ledger"
    assert s.base_url == "https://ledger.example.com" and s.secure_cookies

    for key in ["LEDGER_OIDC_CLIENT_ID", "LEDGER_OIDC_CLIENT_SECRET", "LEDGER_BASE_URL", "LEDGER_SESSION_SECRET"]:
        with pytest.raises(RuntimeError, match=key):
            auth.load_settings({**OIDC_ENV, key: ""})
    with pytest.raises(RuntimeError, match="32"):
        auth.load_settings({**OIDC_ENV, "LEDGER_SESSION_SECRET": "short"})
    with pytest.raises(RuntimeError, match="not both"):
        auth.load_settings({**OIDC_ENV, "LEDGER_DEV_LOGIN_AS": "dev"})


def test_no_oidc_means_nobody_signs_in():
    s = auth.load_settings({})
    assert not s.oidc_enabled and not s.dev_login_as
    app.state.auth, original = s, app.state.auth
    try:
        with TestClient(app) as c:
            assert c.get("/api/auth/login", follow_redirects=False).status_code == 503
            assert c.get("/api/me").status_code == 401
    finally:
        app.state.auth = original


def test_dev_login():
    s = auth.load_settings({"LEDGER_DEV_LOGIN_AS": "dev"})
    app.state.auth, original = s, app.state.auth
    try:
        with TestClient(app) as c:
            assert c.get("/api/me").json() == {"username": "dev", "is_admin": True}
    finally:
        app.state.auth = original
