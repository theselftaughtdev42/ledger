# ledger

A fun little app for tracking board/card game scores on games night: who played, what you played, and who won.

**Phase 1** covers Skull King (everyone scores, highest score wins, ties share the win):

- **Home** lists every game played, newest first, with everyone's score and who was away. On desktop you log a game from the side panel; on a phone, tap **+ Log game**.
- **Admin** adds, renames and deletes players and games, and sets each game's scoring type.

There's no login yet: anyone with the link can edit.

## Run it locally

You need Python 3.12+ and Node 20+.

```bash
# API (http://localhost:8000)
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload

# Frontend with hot reload (http://localhost:5173, forwards /api to :8000)
cd frontend
npm install
npm run dev
```

Data is stored in `backend/ledger.db` (SQLite). Set `LEDGER_DATABASE_URL` to put it somewhere else.

## Tests

```bash
cd backend && pytest      # API tests
cd frontend && npm run typecheck
```

## Deploy

`npm run build` puts the built frontend in `backend/static`, and FastAPI serves it alongside the API, so the whole app is one process. The `Dockerfile` does both steps:

```bash
docker build -t ledger .
docker run -p 8000:8000 -v ledger-data:/data ledger
```

Keep `/data` on a persistent volume: that's where the SQLite database lives.

## Adding a scoring type

Scoring types live in `backend/app/scoring.py`. Each one is a function that takes a game's results and returns the winning player ids. To add "single winner" for Risk, write that function, register it in `SCORING_TYPES`, and it shows up in Admin automatically. The log-game form will also need a "pick the winner" mode for it.
