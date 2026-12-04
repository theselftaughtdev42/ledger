from contextlib import asynccontextmanager
from pathlib import Path
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Response
from fastapi import Path as PathParam
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import case, exists, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from starlette.middleware.sessions import SessionMiddleware

from . import auth, models, schemas
from .colors import PALETTE, first_free
from .db import SessionLocal, engine, get_session, migrate
from .game_modules import REGISTRY, SheetError, check_sheet, sync_games
from .scoring import SCORING_TYPES, ResultError

@asynccontextmanager
async def lifespan(_app: FastAPI):
    migrate(engine)
    with SessionLocal() as db:
        sync_games(db)
    yield


# No public API docs: they would be the only thing visible without signing in.
app = FastAPI(title="Ledger", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.state.auth = auth.load_settings()
app.add_middleware(
    SessionMiddleware,
    secret_key=app.state.auth.session_secret,
    session_cookie="ledger_session",
    max_age=auth.SESSION_MAX_AGE,
    same_site="lax",
    https_only=app.state.auth.secure_cookies,
)

DB = Annotated[Session, Depends(get_session)]
# Largest id SQLite can store.
MAX_ID = 2**63 - 1
# An id in a URL path. Anything SQLite can't store is a 422, not a crash.
ID = Annotated[int, PathParam(ge=1, le=MAX_ID)]
ADMIN = [Depends(auth.require_admin)]

# Everything under /api needs a signed-in user, except health and sign-in itself.
api = APIRouter(prefix="/api", dependencies=[Depends(auth.current_user)])


def _get_or_404(db: Session, model, obj_id: int, label: str):
    obj = db.get(model, obj_id)
    if obj is None:
        raise HTTPException(404, f"{label} not found")
    return obj


def _commit_unique(db: Session, label: str) -> None:
    try:
        db.commit()
    except IntegrityError as e:
        db.rollback()
        if "players.color" in str(e.orig):
            raise HTTPException(409, "Someone just took that colour. Try again.")
        raise HTTPException(409, f"A {label} with that name already exists")


# ---------- Health ----------


@app.get("/api/health")
def health(db: DB):
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


# ---------- Scoring types ----------


@api.get("/scoring-types", response_model=list[schemas.ScoringTypeOut])
def list_scoring_types():
    return [
        schemas.ScoringTypeOut(key=t.key, label=t.label, description=t.description, entry=t.entry)
        for t in SCORING_TYPES.values()
    ]


# ---------- Players ----------


@api.get("/player-colors", response_model=list[schemas.ColorOut])
def list_player_colors():
    return [schemas.ColorOut(hex=h, name=n) for h, n in PALETTE]


@api.get("/players", response_model=list[schemas.PlayerOut])
def list_players(db: DB):
    return db.scalars(select(models.Player).order_by(models.Player.name)).all()


@api.post("/players", response_model=schemas.PlayerOut, status_code=201, dependencies=ADMIN)
def create_player(body: schemas.PlayerIn, db: DB):
    taken = set(db.scalars(select(models.Player.color)))
    player = models.Player(name=body.name, color=first_free(taken))
    db.add(player)
    _commit_unique(db, "player")
    return player


@api.patch("/players/{player_id}", response_model=schemas.PlayerOut, dependencies=ADMIN)
def update_player(player_id: ID, body: schemas.PlayerUpdate, db: DB):
    player = _get_or_404(db, models.Player, player_id, "Player")
    if body.color is not None and body.color != player.color:
        owner = db.scalar(select(models.Player).where(models.Player.color == body.color))
        if owner is not None:
            raise HTTPException(409, f"{owner.name} already has that colour")
        player.color = body.color
    if body.name is not None:
        player.name = body.name
    _commit_unique(db, "player")
    return player


@api.delete("/players/{player_id}", status_code=204, dependencies=ADMIN)
def delete_player(player_id: ID, db: DB):
    player = _get_or_404(db, models.Player, player_id, "Player")
    if db.scalar(select(exists().where(models.Result.player_id == player_id))):
        raise HTTPException(409, f"{player.name} has scores logged, so they can't be deleted")
    db.delete(player)
    db.commit()
    return Response(status_code=204)


# ---------- Games ----------


def _check_scoring_type(key: str) -> None:
    if key not in SCORING_TYPES:
        raise HTTPException(422, f"Unknown scoring type '{key}'")


@api.get("/games", response_model=list[schemas.GameOut])
def list_games(db: DB):
    return db.scalars(select(models.Game).order_by(models.Game.name)).all()


@api.post("/games", response_model=schemas.GameOut, status_code=201, dependencies=ADMIN)
def create_game(body: schemas.GameIn, db: DB):
    _check_scoring_type(body.scoring_type)
    game = models.Game(name=body.name, scoring_type=body.scoring_type)
    db.add(game)
    _commit_unique(db, "game")
    return game


@api.put("/games/{game_id}", response_model=schemas.GameOut, dependencies=ADMIN)
def update_game(game_id: ID, body: schemas.GameIn, db: DB):
    _check_scoring_type(body.scoring_type)
    game = _get_or_404(db, models.Game, game_id, "Game")
    if body.scoring_type != game.scoring_type and game.built_in in REGISTRY:
        raise HTTPException(409, f"{game.name} is built into Ledger, so its scoring type can't change")
    if body.scoring_type != game.scoring_type and db.scalar(
        select(exists().where(models.Play.game_id == game_id))
    ):
        raise HTTPException(409, f"{game.name} has been played, so its scoring type can't change")
    game.name = body.name
    game.scoring_type = body.scoring_type
    _commit_unique(db, "game")
    return game


@api.patch("/games/{game_id}", response_model=schemas.GameOut, dependencies=ADMIN)
def switch_game(game_id: ID, body: schemas.GameSwitch, db: DB):
    """Turn a game on or off. Off hides it from the pickers; its plays stay."""
    game = _get_or_404(db, models.Game, game_id, "Game")
    game.enabled = body.enabled
    db.commit()
    return game


@api.delete("/games/{game_id}", status_code=204, dependencies=ADMIN)
def delete_game(game_id: ID, db: DB):
    game = _get_or_404(db, models.Game, game_id, "Game")
    if game.built_in in REGISTRY:
        raise HTTPException(409, f"{game.name} is built into Ledger, so it can't be deleted. Turn it off instead.")
    if db.scalar(select(exists().where(models.Play.game_id == game_id))):
        raise HTTPException(409, f"{game.name} has been played, so it can't be deleted")
    db.delete(game)
    db.commit()
    return Response(status_code=204)


# ---------- Plays (games played) ----------


def _play_out(play: models.Play, all_player_ids: list[int]) -> schemas.PlayOut:
    # Placed players first (best rank first), then the rest; by name within each.
    ordered = sorted(
        play.results,
        key=lambda r: (r.rank is None, r.rank or 0, not r.won, r.player.name.lower()),
    )
    results = [
        schemas.ResultOut(
            player_id=r.player_id,
            player_name=r.player.name,
            score=r.score,
            rank=r.rank,
            is_winner=r.won,
        )
        for r in ordered
    ]
    played = {r.player_id for r in play.results}
    return schemas.PlayOut(
        id=play.id,
        game_id=play.game_id,
        game_name=play.game.name,
        scoring_type=play.game.scoring_type,
        played_on=play.played_on,
        results=results,
        winner_ids=[r.player_id for r in results if r.is_winner],
        absent_player_ids=[pid for pid in all_player_ids if pid not in played],
        sheet=play.sheet,
    )


def _all_player_ids(db: Session) -> list[int]:
    return list(db.scalars(select(models.Player.id).order_by(models.Player.name)))


@api.get("/plays", response_model=list[schemas.PlayOut])
def list_plays(db: DB):
    plays = db.scalars(
        select(models.Play)
        .options(
            selectinload(models.Play.game),
            selectinload(models.Play.results).selectinload(models.Result.player),
        )
        .order_by(models.Play.played_on.desc(), models.Play.id.desc())
    ).all()
    ids = _all_player_ids(db)
    return [_play_out(p, ids) for p in plays]


def _check_sheet(game: models.Game, body: schemas.PlayIn) -> None:
    """Only a built-in game with a score keeper takes a round sheet, and its module checks it."""
    module = REGISTRY.get(game.built_in or "")
    if module is None:
        raise HTTPException(422, f"{game.name} can't be scored round by round: it isn't a built-in game with a score keeper")
    try:
        check_sheet(module, body.sheet, {r.player_id: r.score for r in body.results})  # type: ignore[arg-type]
    except SheetError as e:
        raise HTTPException(422, str(e))


def _play_by_live_id(db: Session, live_id: str) -> models.Play | None:
    return db.scalar(select(models.Play).where(models.Play.live_id == live_id))


@api.post("/plays", response_model=schemas.PlayOut, status_code=201)
def create_play(body: schemas.PlayIn, db: DB, response: Response):
    if body.live_id is not None and (saved := _play_by_live_id(db, body.live_id)):
        # This game was saved already (the reply to the first post was lost).
        response.status_code = 200
        return _play_out(saved, _all_player_ids(db))
    game = _get_or_404(db, models.Game, body.game_id, "Game")
    player_ids = [r.player_id for r in body.results]
    if len(set(player_ids)) != len(player_ids):
        raise HTTPException(422, "Each player can only appear once per game")
    known = set(db.scalars(select(models.Player.id).where(models.Player.id.in_(player_ids))))
    missing = set(player_ids) - known
    if missing:
        raise HTTPException(422, f"Unknown player id(s): {sorted(missing)}")
    try:
        outcomes = SCORING_TYPES[game.scoring_type].resolve(body.results)
    except ResultError as e:
        raise HTTPException(422, str(e))
    if body.sheet is not None:
        _check_sheet(game, body)
    play = models.Play(
        game=game,
        played_on=body.played_on,
        sheet=None if body.sheet is None else body.sheet.model_dump(),
        live_id=body.live_id,
        results=[
            models.Result(
                player_id=r.player_id,
                score=r.score,
                rank=outcomes[r.player_id].rank,
                won=outcomes[r.player_id].won,
            )
            for r in body.results
        ],
    )
    db.add(play)
    try:
        db.commit()
    except IntegrityError:
        # The same live game, posted twice at once: the other request saved it.
        db.rollback()
        saved = _play_by_live_id(db, body.live_id) if body.live_id else None
        if saved is None:
            raise
        response.status_code = 200
        return _play_out(saved, _all_player_ids(db))
    db.refresh(play)
    return _play_out(play, _all_player_ids(db))


@api.delete("/plays/{play_id}", status_code=204, dependencies=ADMIN)
def delete_play(play_id: ID, db: DB):
    play = _get_or_404(db, models.Play, play_id, "Game played")
    db.delete(play)
    db.commit()
    return Response(status_code=204)


# ---------- Stats ----------


@api.get("/stats", response_model=schemas.StatsOut)
def stats(
    db: DB,
    # Bounded so an out-of-range id is a 422, not a database overflow (500).
    game_id: Annotated[int | None, Query(ge=1, le=MAX_ID)] = None,
    since: date | None = None,
):
    """Stats for games played on or after `since`, optionally of one game only."""
    in_period = [models.Play.played_on >= since] if since else []
    in_filter = in_period + ([models.Play.game_id == game_id] if game_id is not None else [])

    plays = db.scalar(select(func.count(models.Play.id)).where(*in_filter)) or 0

    games = db.execute(
        select(models.Game.id, models.Game.name, func.count(models.Play.id))
        .join(models.Play, models.Play.game_id == models.Game.id)
        .where(*in_period)
        .group_by(models.Game.id)
        .order_by(func.count(models.Play.id).desc(), models.Game.name)
    ).all()

    wins = func.sum(case((models.Result.won, 1), else_=0))
    played = func.count(models.Result.id)
    rows = db.execute(
        select(models.Player.id, models.Player.name, models.Player.color, wins, played)
        .join(models.Result, models.Result.player_id == models.Player.id)
        .join(models.Play, models.Play.id == models.Result.play_id)
        .where(*in_filter)
        .group_by(models.Player.id)
        .order_by(wins.desc(), played, models.Player.name)
    ).all()

    return schemas.StatsOut(
        plays=plays,
        games=[schemas.GamePlays(game_id=i, name=n, plays=c) for i, n, c in games],
        total_wins=[
            schemas.WinsRow(player_id=i, name=n, color=c, wins=w, played=p) for i, n, c, w, p in rows
        ],
    )


app.include_router(auth.router)
app.include_router(auth.me_router)
app.include_router(api)


# ---------- Frontend (built React app), if present ----------

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
# The page, service worker and manifest point at the current build, so browsers
# must check for a new version every time instead of guessing from file dates.
NO_CACHE = {"Cache-Control": "no-cache"}
REVALIDATE = {"index.html", "sw.js", "manifest.webmanifest"}

if STATIC_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "Not found")
        file = STATIC_DIR / path
        if path and file.is_file() and STATIC_DIR in file.resolve().parents:
            headers = NO_CACHE if path in REVALIDATE else None
            return FileResponse(file, headers=headers)
        return FileResponse(STATIC_DIR / "index.html", headers=NO_CACHE)
