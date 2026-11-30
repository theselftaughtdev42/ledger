# ledger

A fun little app for tracking board/card game scores on games night: who played, what you played, and who won.

**Phase 1** covers Skull King (everyone scores, highest score wins, ties share the win):

- **Home** lists every game played, newest first, with everyone's score and who was away. On desktop you log a game from the side panel; on a phone, tap **+ Log game**.
- **Admin** adds, renames and deletes players and games, and sets each game's scoring type.

There's no login yet: anyone with the link can edit.

## Run it locally

You need [uv](https://docs.astral.sh/uv/) and Node 20+. uv installs Python for you (the version is in `backend/.python-version`).

```bash
make dev    # installs dependencies, then runs the API (:8000) and frontend (:5173)
```

Open http://localhost:5173; it forwards `/api` to :8000. Run `make` to list every command. To add a backend dependency, run `uv add <package>` in `backend/`.

Data is stored in `backend/ledger.db` (SQLite). Set `LEDGER_DATABASE_URL` to put it somewhere else.

## Tests

```bash
make test        # API tests
make typecheck   # frontend types
make check       # both
```

## Deploy

Ledger ships as one Docker image: the built React app and the FastAPI API in a single long-lived container. The image is the only way it is delivered.

- **Port:** listens on `0.0.0.0:8000`. Nothing else is exposed.
- **Health:** `GET /api/health` returns `{"status": "ok"}` with no sign-in. The image's `HEALTHCHECK` calls it, so `docker ps` shows `(healthy)`.
- **Sign-in:** none for now (anyone with the link can edit). OIDC via authentik is planned.
- **Data:** SQLite at `/data/ledger.db`. Keep `/data` on a persistent volume. The image includes Python's `sqlite3` module for backups.
- **Secrets:** none today. Any added later are read from environment variables, never baked into the image. `LEDGER_DATABASE_URL` overrides the database location.

### Run the image locally

```bash
make docker-build
make docker-run   # builds, then runs on :8000 with data in the ledger-data volume
```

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

Scoring types live in `backend/app/scoring.py`. Each one is a function that takes a game's results and returns the winning player ids. To add "single winner" for Risk, write that function, register it in `SCORING_TYPES`, and it shows up in Admin automatically. The log-game form will also need a "pick the winner" mode for it.
