# ledger

A fun little app for tracking board/card game scores on games night: who played, what you played, and who won.

**Phase 1** covers Skull King (everyone scores, highest score wins, ties share the win):

- **Home** lists every game played, newest first, with everyone's score and who was away. On desktop you log a game from the side panel; on a phone, tap **+ Log game**.
- **Admin** adds, renames and deletes players and games, and sets each game's scoring type.

Everyone signs in with your OIDC provider (authentik today). Anyone signed in can see games and log or delete results; only admins see **Admin**. Profiles are usernames only for now.

## Run it locally

You need [uv](https://docs.astral.sh/uv/) and Node 20+. uv installs Python for you (the version is in `backend/.python-version`).

```bash
make dev    # installs dependencies, then runs the API (:8000) and frontend (:5173)
```

Open http://localhost:5173; it forwards `/api` to :8000. Locally you're signed in as an admin called `dev` without an OIDC provider (`LEDGER_DEV_LOGIN_AS=yourname make dev` picks another name, `LEDGER_DEV_ADMIN=0 make dev` makes them a non-admin). To try real sign-in locally against your authentik:

1. In the authentik provider, add a second redirect URI: `http://localhost:5173/api/auth/callback`.
2. Export the sign-in variables (see [Sign-in](#sign-in-oidc)) with `LEDGER_BASE_URL=http://localhost:5173`, then run `make dev`:

   ```bash
   export LEDGER_OIDC_ISSUER=https://<authentik>/application/o/ledger/
   export LEDGER_OIDC_CLIENT_ID=... LEDGER_OIDC_CLIENT_SECRET=...
   export LEDGER_BASE_URL=http://localhost:5173
   export LEDGER_SESSION_SECRET=$(openssl rand -base64 48)
   export LEDGER_ADMIN_GROUPS=ledger-admins
   make dev
   ```

3. To see what a non-admin sees, leave `LEDGER_ADMIN_GROUPS` empty (or sign in as another authentik user). Open `localhost`, not `127.0.0.1`, so the sign-in cookie comes back. Run `make` to list every command. To add a backend dependency, run `uv add <package>` in `backend/`.

Data is stored in `backend/ledger.db` (SQLite). Set `LEDGER_DATABASE_URL` to put it somewhere else.

### Changing the database

Ledger upgrades its database with [Alembic](https://alembic.sqlalchemy.org/) every time it starts, so a new image upgrades the data on its volume by itself. Migrations live in `backend/app/migrations/versions`. After changing `backend/app/models.py`, run `make migration m="what changed"`, check the generated file, and commit it. A database made before Ledger had migrations is recognised and kept as it is. Each start runs all pending migrations in one transaction with SQLite's foreign keys off (so table rebuilds can't cascade-delete rows), checks references afterwards, and rolls everything back if anything fails.

## UI

The code is the source of truth for the UI. Colours, type, spacing, radii and shadows are design tokens in `frontend/src/tokens.css`; [docs/ui-guide.md](docs/ui-guide.md) explains them and the main components. Run `make design` to open a live design system page (dev only), built from those files.

## Built-in games

Some games are built into Ledger so they can be scored round by round as you play ("Keep score"). Skull King is the first. Each is a game module: a Python half that checks round sheets, a TypeScript half with the screens, and golden test cases both halves run. They're registered when the app starts, and a hand-made game with the same name is linked rather than duplicated. [docs/adding-a-game.md](docs/adding-a-game.md) explains how to add one (`make game key=… name=…`).

## Tests

```bash
make test        # API tests and frontend unit tests
make typecheck   # frontend types
make check       # both
make e2e         # end-to-end: the built app in Chromium, at phone and desktop width
```

The end-to-end tests (`e2e/`, [Playwright](https://playwright.dev/)) build the app, serve it with FastAPI on a throwaway database (`backend/e2e.db`, signed in as an admin called `e2e`), and use it the way a person would: Keep score from setup to the winner screen, carrying on after a reload, a save that fails offline and is retried, logging a game of each scoring type, Admin and Stats. They find things by role and visible text, not CSS classes, so they keep passing when the code behind a screen changes. The first time, install the browser with `cd e2e && npx playwright install chromium`. CI runs them on every pull request.

## Deploy

Ledger ships as one Docker image: the built React app and the FastAPI API in a single long-lived container. The image is the only way it is delivered.

- **Port:** listens on `0.0.0.0:8000`. Nothing else is exposed.
- **Health:** `GET /api/health` returns `{"status": "ok"}` with no sign-in. The image's `HEALTHCHECK` calls it, so `docker ps` shows `(healthy)`.
- **Sign-in:** OIDC, as a client of authentik (see [Sign-in](#sign-in-oidc)). `/api/health` and the landing page are the only things you can reach without signing in (the API docs pages are turned off).
- **Data:** SQLite at `/data/ledger.db`, upgraded in place on start (see [Changing the database](#changing-the-database)). Keep `/data` on a persistent volume. The image includes Python's `sqlite3` module for backups.
- **Secrets:** the OIDC client secret and session secret are read from environment variables, never baked into the image. `LEDGER_DATABASE_URL` overrides the database location.

### Sign-in (OIDC)

Ledger is a standard OpenID Connect client: it reads the provider's endpoints from `<issuer>/.well-known/openid-configuration` and uses the authorization code flow with PKCE. Nothing in it is authentik-specific, so switching to Keycloak later only means changing these variables.

| Variable | Required | What it is |
| --- | --- | --- |
| `LEDGER_OIDC_ISSUER` | yes | The provider's issuer URL. authentik: `https://<authentik>/application/o/<app-slug>/` |
| `LEDGER_OIDC_CLIENT_ID` | yes | Client ID from the provider |
| `LEDGER_OIDC_CLIENT_SECRET` | yes | Client secret from the provider |
| `LEDGER_BASE_URL` | yes | Where people open Ledger, e.g. `https://ledger.example.com`. The callback is `<base>/api/auth/callback`. An `https://` URL makes the session cookie secure-only. |
| `LEDGER_SESSION_SECRET` | yes | At least 32 random characters that sign the session cookie: `openssl rand -base64 48`. Changing it signs everyone out. |
| `LEDGER_ADMIN_GROUPS` | recommended | Comma-separated group names (the `groups` claim) allowed into Admin |
| `LEDGER_ADMIN_USERS` | optional | Comma-separated usernames (`preferred_username`, exact match) allowed into Admin. Only safe if people can't change their own username at the provider. |
| `LEDGER_OIDC_SCOPES` | no | Defaults to `openid profile email` |

If `LEDGER_OIDC_ISSUER` is set and any other required variable is missing, Ledger refuses to start. If it isn't set at all, Ledger starts but nobody can sign in. With neither admin setting, nobody can use Admin.

A sign-in lasts 7 days. Changing the admin env vars takes effect on restart; a change to someone's groups (or disabling them) in the provider takes effect when they next sign in, so at most 7 days later. To sign everyone out at once, change `LEDGER_SESSION_SECRET`. Signing out ends the Ledger session only; you stay signed in to authentik.

Ledger only accepts ID tokens signed with the provider's keys (no `none` or shared-secret algorithms), checks the issuer, audience, nonce and PKCE, and only takes `groups` from the userinfo endpoint when it is for the same person as the ID token.

#### Set it up in authentik

1. **Applications → Providers → Create → OAuth2/OpenID Provider.** Name it `Ledger`, pick your usual authorization flow, set **Client type** to *Confidential*, and add the redirect URI `https://ledger.example.com/api/auth/callback` (strict). Leave the default scopes (`openid`, `email`, `profile`); authentik's `profile` scope includes the `groups` claim.
2. **Applications → Applications → Create.** Name it `Ledger`, slug `ledger`, provider `Ledger`, launch URL `https://ledger.example.com`.
3. Copy the provider's **Client ID** and **Client Secret** into `LEDGER_OIDC_CLIENT_ID` and `LEDGER_OIDC_CLIENT_SECRET`, and set `LEDGER_OIDC_ISSUER=https://<authentik>/application/o/ledger/`.
4. Pick who is admin: create a group (say `ledger-admins`), put yourself in it, and set `LEDGER_ADMIN_GROUPS=ledger-admins`. (`LEDGER_ADMIN_USERS=<your username>` also works, but only if users can't rename themselves in authentik.)
5. Optional: to keep strangers out entirely, bind a group or policy to the application in authentik so only your games night crowd can sign in.

For Keycloak later: create a confidential OpenID Connect client with the same redirect URI, use `https://<keycloak>/realms/<realm>` as the issuer, and add a *Group Membership* mapper (claim `groups`, full group path off) if you use `LEDGER_ADMIN_GROUPS`.

### Run the image locally

```bash
make docker-build
make docker-run   # builds, then runs on :8000 with data in the ledger-data volume
```

Without the sign-in variables the image shows the landing page but nobody can sign in. Pass them with `docker run -e ...` to try it for real.

### Make a release

Releases are cut from `main` by pushing a version tag:

```bash
git checkout main && git pull
git tag v1.2.0
git push origin v1.2.0
```

The **Release** workflow checks the tag's commit is on `main`, runs the tests, then publishes `ghcr.io/theselftaughtdev42/ledger:1.2.0`. A tag on any other commit, or failing tests, stops the release. No `latest` tag is ever published.

Every pull request runs the tests and builds the image without publishing it. Base images and CI actions are pinned by digest/SHA, and Dependabot keeps them, the Python (uv) and npm dependencies current.

## Adding a scoring type

Scoring types live in `backend/app/scoring.py`. Each one is a `ScoringType` entry whose `decide_winners` function takes a game's results and returns the winning player ids. To add "single winner" for Risk, write that function, register it in `SCORING_TYPES`, and it shows up in Admin automatically. Then give it a step 3 in the log-game flow: `frontend/src/log/` has one results step per scoring type, registered in `resultSteps.ts` (Skull King's is `ScoresStep.tsx`); a type without one shows a "not supported yet" message instead of collecting the wrong results. See issue #11 for planned types.
