from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from authlib.integrations.starlette_client import OAuthError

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
        "id_token_signing_alg_values_supported": ["RS256", "HS256", "none"],
    }
    app.dependency_overrides[db_module.get_session] = override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
    app.state.auth = original


def sign_in(client, monkeypatch, **claims):
    async def fake_token(_request, **_kwargs):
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
    assert client.patch(f"/api/players/{pid}", json={"name": "X"}).status_code == 403
    assert client.patch(f"/api/players/{pid}", json={"color": "#B79CFF"}).status_code == 403
    assert client.delete(f"/api/players/{pid}").status_code == 403
    assert client.post("/api/games", json={"name": "Risk"}).status_code == 403
    assert client.delete(f"/api/games/{gid}").status_code == 403

    play = {"game_id": gid, "played_on": "2026-11-28", "results": [{"player_id": pid, "score": 10}, {"player_id": pid2, "score": 5}]}
    r = client.post("/api/plays", json=play)
    assert r.status_code == 201
    play_id = r.json()["id"]
    assert client.delete(f"/api/plays/{play_id}").status_code == 403
    assert len(client.get("/api/plays").json()) == 1


def test_only_admins_delete_plays(client, monkeypatch):
    sign_in(client, monkeypatch, preferred_username="tdawg")
    pid = client.post("/api/players", json={"name": "Sam"}).json()["id"]
    pid2 = client.post("/api/players", json={"name": "Kim"}).json()["id"]
    gid = client.post("/api/games", json={"name": "Skull King"}).json()["id"]
    play = {"game_id": gid, "played_on": "2026-11-28", "results": [{"player_id": pid, "score": 10}, {"player_id": pid2, "score": 5}]}
    play_id = client.post("/api/plays", json=play).json()["id"]
    client.post("/api/auth/logout")

    sign_in(client, monkeypatch, preferred_username="sam", groups=["players"])
    assert client.delete(f"/api/plays/{play_id}").status_code == 403
    client.post("/api/auth/logout")

    sign_in(client, monkeypatch, preferred_username="kim", groups=["ledger-admins"])
    assert client.delete(f"/api/plays/{play_id}").status_code == 204
    assert client.get("/api/plays").json() == []


def test_logout_ends_the_session(client, monkeypatch):
    sign_in(client, monkeypatch, preferred_username="sam")
    assert client.get("/api/me").status_code == 200
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/me").status_code == 401


def test_failed_sign_in_goes_back_to_landing(client, monkeypatch):
    async def boom(_request, **_kwargs):
        raise OAuthError(error="access_denied")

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
            r = c.get("/api/auth/login", follow_redirects=False)
            assert r.headers["location"] == "/?signin=unavailable"
            assert c.get("/api/me").status_code == 401
    finally:
        app.state.auth = original


@pytest.mark.parametrize(
    "env, admin",
    [
        ({}, True),
        ({"LEDGER_DEV_ADMIN": ""}, True),
        ({"LEDGER_DEV_ADMIN": "1"}, True),
        ({"LEDGER_DEV_ADMIN": "0"}, False),
        ({"LEDGER_DEV_ADMIN": "False"}, False),
    ],
)
def test_dev_login(env, admin):
    s = auth.load_settings({"LEDGER_DEV_LOGIN_AS": "dev", **env})
    app.state.auth, original = s, app.state.auth
    try:
        with TestClient(app) as c:
            assert c.get("/api/me").json() == {"username": "dev", "is_admin": admin}
    finally:
        app.state.auth = original


def test_only_asymmetric_id_token_algorithms(client):
    client.get("/api/auth/login", follow_redirects=False)
    assert app.state.auth.oauth.oidc.server_metadata["id_token_signing_alg_values_supported"] == ["RS256"]


def test_userinfo_only_adds_groups_for_the_same_person(client, monkeypatch):
    async def fake_token(_request, **_kwargs):
        return {"userinfo": {"sub": "abc", "preferred_username": "sam"}}

    async def other_person(**_kwargs):
        return {"sub": "someone-else", "preferred_username": "tdawg", "groups": ["ledger-admins"]}

    monkeypatch.setattr(app.state.auth.oauth.oidc, "authorize_access_token", fake_token)
    monkeypatch.setattr(app.state.auth.oauth.oidc, "userinfo", other_person)
    client.get("/api/auth/callback?code=c&state=s", follow_redirects=False)
    assert client.get("/api/me").json() == {"username": "sam", "is_admin": False}

    async def same_person(**_kwargs):
        return {"sub": "abc", "preferred_username": "tdawg", "groups": ["ledger-admins"]}

    monkeypatch.setattr(app.state.auth.oauth.oidc, "userinfo", same_person)
    client.get("/api/auth/callback?code=c&state=s", follow_redirects=False)
    assert client.get("/api/me").json() == {"username": "sam", "is_admin": True}


@pytest.mark.parametrize("groups", ["ledger-admins", {"ledger-admins": 1}, None, 5])
def test_groups_must_be_a_list(client, monkeypatch, groups):
    app.state.auth = auth.load_settings({**OIDC_ENV, "LEDGER_ADMIN_GROUPS": "ledger-admins,l"})
    app.state.auth.oauth.oidc.server_metadata = {"_loaded_at": 1, "issuer": OIDC_ENV["LEDGER_OIDC_ISSUER"]}
    sign_in(client, monkeypatch, preferred_username="sam", groups=groups)
    assert client.get("/api/me").json()["is_admin"] is False


def test_sign_in_needs_a_username(client, monkeypatch):
    async def fake_token(_request, **_kwargs):
        return {"userinfo": {"sub": "tdawg"}}

    monkeypatch.setattr(app.state.auth.oauth.oidc, "authorize_access_token", fake_token)
    r = client.get("/api/auth/callback?code=c&state=s", follow_redirects=False)
    assert r.headers["location"] == "/?signin=failed"
    assert client.get("/api/me").status_code == 401


def test_any_validation_error_goes_back_to_landing(client, monkeypatch):
    async def expired(_request, **_kwargs):
        raise ValueError("token expired")

    monkeypatch.setattr(app.state.auth.oauth.oidc, "authorize_access_token", expired)
    r = client.get("/api/auth/callback?code=c&state=s", follow_redirects=False)
    assert r.headers["location"] == "/?signin=failed"


def test_discovery_must_match_the_configured_issuer(client):
    app.state.auth.oauth.oidc.server_metadata["issuer"] = "https://attacker.example/"
    r = client.get("/api/auth/login", follow_redirects=False)
    assert r.headers["location"] == "/?signin=failed"


def test_api_docs_are_not_public(client):
    for path in ["/docs", "/redoc", "/openapi.json"]:
        assert "openapi" not in client.get(path).text.lower(), path


def test_session_cookie_settings():
    mw = next(m for m in app.user_middleware if m.cls.__name__ == "SessionMiddleware")
    assert mw.kwargs["max_age"] == auth.SESSION_MAX_AGE
    assert mw.kwargs["same_site"] == "lax"
    assert auth.load_settings(OIDC_ENV).secure_cookies  # an https base URL turns on Secure
    assert not auth.load_settings({**OIDC_ENV, "LEDGER_BASE_URL": "http://localhost:5173"}).secure_cookies
