"""Sign-in with any OpenID Connect provider (authentik today, Keycloak later).

The app is a plain OIDC client: it finds the provider's endpoints through
discovery (`<issuer>/.well-known/openid-configuration`), uses the
authorization code flow with PKCE, and keeps who you are in a signed session
cookie. Everything is configured with environment variables; see the README.
"""

import logging
import os
import secrets
from collections.abc import Mapping
from dataclasses import dataclass
from functools import cached_property
from typing import Annotated

from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

log = logging.getLogger("ledger.auth")


def _csv(value: str | None) -> frozenset[str]:
    return frozenset(v.strip() for v in (value or "").split(",") if v.strip())


@dataclass(frozen=True)
class AuthSettings:
    issuer: str | None = None
    client_id: str | None = None
    client_secret: str | None = None
    base_url: str | None = None
    session_secret: str = ""
    admin_users: frozenset[str] = frozenset()
    admin_groups: frozenset[str] = frozenset()
    scopes: str = "openid profile email"
    # Local development only: everyone is signed in as this admin user.
    dev_login_as: str | None = None

    @property
    def oidc_enabled(self) -> bool:
        return bool(self.issuer)

    @property
    def secure_cookies(self) -> bool:
        return bool(self.base_url and self.base_url.startswith("https://"))

    @property
    def redirect_uri(self) -> str:
        return f"{self.base_url}/api/auth/callback"

    @cached_property
    def oauth(self) -> OAuth:
        oauth = OAuth()
        oauth.register(
            name="oidc",
            server_metadata_url=f"{self.issuer}/.well-known/openid-configuration",
            client_id=self.client_id,
            client_secret=self.client_secret,
            client_kwargs={"scope": self.scopes, "code_challenge_method": "S256"},
        )
        return oauth

    def is_admin(self, username: str, groups: list[str]) -> bool:
        if self.dev_login_as:
            return True
        return username in self.admin_users or bool(self.admin_groups.intersection(groups))


def load_settings(env: Mapping[str, str] = os.environ) -> AuthSettings:
    """Read sign-in settings from the environment, refusing half-done setups."""
    get = lambda key: (env.get(key) or "").strip() or None  # noqa: E731
    issuer = get("LEDGER_OIDC_ISSUER")
    dev_user = get("LEDGER_DEV_LOGIN_AS")
    common = dict(
        admin_users=_csv(env.get("LEDGER_ADMIN_USERS")),
        admin_groups=_csv(env.get("LEDGER_ADMIN_GROUPS")),
        scopes=get("LEDGER_OIDC_SCOPES") or "openid profile email",
    )

    if issuer and dev_user:
        raise RuntimeError("Set LEDGER_OIDC_ISSUER or LEDGER_DEV_LOGIN_AS, not both")

    if dev_user:
        log.warning("LEDGER_DEV_LOGIN_AS is set: everyone is signed in as admin '%s'", dev_user)
        return AuthSettings(dev_login_as=dev_user, session_secret=secrets.token_urlsafe(32), **common)

    if not issuer:
        log.warning("LEDGER_OIDC_ISSUER is not set: nobody can sign in")
        return AuthSettings(session_secret=secrets.token_urlsafe(32), **common)

    required = {
        "LEDGER_OIDC_CLIENT_ID": get("LEDGER_OIDC_CLIENT_ID"),
        "LEDGER_OIDC_CLIENT_SECRET": get("LEDGER_OIDC_CLIENT_SECRET"),
        "LEDGER_BASE_URL": get("LEDGER_BASE_URL"),
        "LEDGER_SESSION_SECRET": get("LEDGER_SESSION_SECRET"),
    }
    missing = [k for k, v in required.items() if not v]
    if missing:
        raise RuntimeError(f"LEDGER_OIDC_ISSUER is set, so these are needed too: {', '.join(missing)}")
    if len(required["LEDGER_SESSION_SECRET"]) < 32:
        raise RuntimeError("LEDGER_SESSION_SECRET must be at least 32 characters")
    if not (common["admin_users"] or common["admin_groups"]):
        log.warning("Neither LEDGER_ADMIN_USERS nor LEDGER_ADMIN_GROUPS is set: nobody can use Admin")

    return AuthSettings(
        issuer=issuer.rstrip("/"),
        client_id=required["LEDGER_OIDC_CLIENT_ID"],
        client_secret=required["LEDGER_OIDC_CLIENT_SECRET"],
        base_url=required["LEDGER_BASE_URL"].rstrip("/"),
        session_secret=required["LEDGER_SESSION_SECRET"],
        **common,
    )


# ---------- Who is signed in ----------


class User(BaseModel):
    username: str
    is_admin: bool


def _settings(request: Request) -> AuthSettings:
    return request.app.state.auth


def current_user(request: Request) -> User:
    settings = _settings(request)
    if settings.dev_login_as:
        return User(username=settings.dev_login_as, is_admin=True)
    data = request.session.get("user")
    if not data:
        raise HTTPException(401, "Sign in to use Ledger")
    # Admin is worked out on every request, so config changes apply at once.
    return User(
        username=data["username"],
        is_admin=settings.is_admin(data["username"], data.get("groups", [])),
    )


CurrentUser = Annotated[User, Depends(current_user)]


def require_admin(user: CurrentUser) -> User:
    if not user.is_admin:
        raise HTTPException(403, "Only admins can do that")
    return user


# ---------- Sign-in routes ----------

router = APIRouter(prefix="/api/auth")


@router.get("/login", include_in_schema=False)
async def login(request: Request):
    settings = _settings(request)
    if settings.dev_login_as:
        return RedirectResponse("/")
    if not settings.oidc_enabled:
        raise HTTPException(503, "Sign-in isn't set up on this server")
    return await settings.oauth.oidc.authorize_redirect(request, settings.redirect_uri)


@router.get("/callback", include_in_schema=False)
async def callback(request: Request):
    settings = _settings(request)
    if not settings.oidc_enabled:
        raise HTTPException(503, "Sign-in isn't set up on this server")
    try:
        token = await settings.oauth.oidc.authorize_access_token(request)
    except OAuthError as e:
        log.warning("Sign-in failed: %s", e)
        return RedirectResponse("/?signin=failed")

    claims = dict(token.get("userinfo") or {})
    # Some providers leave groups out of the ID token; the userinfo endpoint has them.
    if "groups" not in claims:
        try:
            claims.update(await settings.oauth.oidc.userinfo(token=token))
        except Exception as e:  # noqa: BLE001 - groups are optional
            log.info("Could not fetch userinfo: %s", e)

    username = claims.get("preferred_username") or claims.get("sub")
    if not username:
        return RedirectResponse("/?signin=failed")
    groups = claims.get("groups") or []
    request.session.clear()
    request.session["user"] = {
        "sub": claims.get("sub"),
        "username": username,
        "groups": [g for g in groups if isinstance(g, str)],
    }
    return RedirectResponse("/")


@router.post("/logout", status_code=204)
def logout(request: Request):
    request.session.clear()
    return Response(status_code=204)


me_router = APIRouter()


@me_router.get("/api/me", response_model=User)
def me(user: CurrentUser):
    return user
