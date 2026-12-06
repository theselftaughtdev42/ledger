import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, Game, NewPlay, Play } from "../api";
import { formatDate, today } from "../dates";
import { useMe } from "../me";
import { useData } from "../useData";
import GameStep from "./GameStep";
import PlayersStep from "./PlayersStep";
import { resultStepFor } from "./resultSteps";
import WinnerScreen from "./WinnerScreen";

type Step = "game" | "players" | "results";
const STEPS: Step[] = ["game", "players", "results"];
const TITLES: Record<Step, string> = { game: "What did you play?", players: "Who played?", results: "" };

/** Most recently played first; games never played go last, by name. */
function byRecentPlay(games: Game[], plays: Play[] | null): Game[] {
  const last = new Map<number, string>();
  for (const p of plays ?? []) {
    if ((last.get(p.game_id) ?? "") < p.played_on) last.set(p.game_id, p.played_on);
  }
  return [...games].sort((a, b) => {
    const la = last.get(a.id) ?? "";
    const lb = last.get(b.id) ?? "";
    return la === lb ? a.name.localeCompare(b.name) : la < lb ? 1 : -1;
  });
}

/**
 * Logging a game, one step at a time: game and date, who played, then results
 * (which depend on the game's scoring type), ending on the winner.
 * The step is in the URL so the phone's back button goes back a step. The flow
 * always starts at step 1 and only moves one step forward at a time, so the
 * browser history position always equals the step: going back to step N is
 * navigate(N - current), which keeps the back button honest.
 */
export default function LogFlow() {
  const isAdmin = useMe().is_admin;
  const players = useData(api.players);
  const games = useData(api.games);
  const plays = useData(api.plays);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const step: Step = STEPS.find((s) => s === params.get("step")) ?? "game";
  const current = STEPS.indexOf(step);

  const [gameId, setGameId] = useState<number | null>(null);
  const [playedOn, setPlayedOn] = useState(today);
  const [away, setAway] = useState<Set<number>>(new Set());
  const [draft, setDraft] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState<Play | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const forward = (s: Step) => setParams({ step: s });
  const backTo = (s: Step) => navigate(STEPS.indexOf(s) - current);

  function reset() {
    setGameId(null);
    setPlayedOn(today());
    setAway(new Set());
    setDraft({});
    setSaved(null);
    setError(null);
  }

  // Leaving the winner screen by going back starts a fresh log, so a game can't be saved twice.
  useEffect(() => {
    if (saved) reset();
    setError(null);
  }, [step]);

  // A reload or link straight into a later step has nothing to work with: start at the beginning.
  useEffect(() => {
    if (step !== "game" && (gameId === null || !playedOn) && !saved) setParams({}, { replace: true });
  }, [step, gameId, playedOn, saved]);

  // Tell keyboard and screen reader users where they are after each step.
  useEffect(() => {
    heading.current?.focus();
  }, [step, saved]);

  // Games an admin turned off aren't offered; their plays stay.
  const orderedGames = useMemo(() => byRecentPlay((games.data ?? []).filter((g) => g.enabled), plays.data), [games.data, plays.data]);
  const loadError = players.error || games.error;
  if (loadError) return <p className="error">{loadError}</p>;
  if (!players.data || !games.data) return null;
  const allPlayers = players.data;

  if (!orderedGames.length || allPlayers.length < 2) {
    return (
      <div className="narrow">
        <div className="empty">
          {isAdmin ? (
            <>
              <p>Add at least two players and one game before logging a result.</p>
              <Link to="/admin" className="btn">
                Go to Admin
              </Link>
            </>
          ) : (
            <p>An admin needs to add at least two players and one game before you can log a result.</p>
          )}
        </div>
      </div>
    );
  }

  if (saved) {
    return (
      <WinnerScreen
        play={saved}
        players={allPlayers}
        headingRef={heading}
        onLogAnother={() => {
          plays.reload(); // so the game just played moves to the front
          if (current > 0) navigate(-current); // back to step 1; the step change resets the form
          else reset();
        }}
      />
    );
  }

  const game = games.data.find((g) => g.id === gameId);
  const results = resultStepFor(game?.scoring_type);
  const resultsLabel = results?.label ?? "Results";
  const playing = allPlayers.filter((p) => !away.has(p.id));
  const labels: Record<Step, string> = { game: "Game", players: "Players", results: resultsLabel };

  async function save(rows: NewPlay["results"]) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      setSaved(await api.addPlay({ game_id: gameId!, played_on: playedOn, results: rows }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="log-flow">
      <div className="log-body">
        {step !== "game" && game && (
          <aside className="recap only-desktop" aria-label="So far">
            <div className="recap-row">
              <div>
                <div className="field-label muted">Game</div>
                <div className="recap-value">{game.name}</div>
              </div>
              <button className="link" onClick={() => backTo("game")}>Change</button>
            </div>
            <div className="recap-row">
              <div>
                <div className="field-label muted">When</div>
                <div className="recap-value">{formatDate(playedOn)}</div>
              </div>
              <button className="link" onClick={() => backTo("game")}>Change</button>
            </div>
            {step === "results" && (
              <div className="recap-row">
                <div>
                  <div className="field-label muted">Players</div>
                  <div className="recap-value">
                    {playing.length} of {allPlayers.length}
                    {away.size > 0 && ` (${allPlayers.filter((p) => away.has(p.id)).map((p) => p.name).join(", ")} away)`}
                  </div>
                </div>
                <button className="link" onClick={() => backTo("players")}>Change</button>
              </div>
            )}
          </aside>
        )}

        <section className="log-main">
          <div className="log-top">
            {step === "game" ? (
              <Link to="/" className="link">
                ‹ Cancel
              </Link>
            ) : (
              <button className="link" onClick={() => navigate(-1)}>
                ‹ Back
              </button>
            )}
            <ol className="stepper" aria-label="Steps">
              {STEPS.map((s, i) => (
                <li key={s} className={i < current ? "done" : i === current ? "current" : ""} aria-current={i === current ? "step" : undefined}>
                  <span className="step-num" aria-hidden="true">{i + 1}</span>
                  <span className="step-label">
                    {labels[s]}
                    {i < current && <span className="visually-hidden"> (done)</span>}
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <h1 className="log-title" ref={heading} tabIndex={-1}>
            {step === "results" ? results?.title ?? "Results" : TITLES[step]}
          </h1>
          {step !== "game" && game && (
            <p className="muted only-phone log-sub">
              {game.name} · {formatDate(playedOn)}
            </p>
          )}

          {step === "game" && (
            <GameStep
              games={orderedGames}
              gameId={gameId}
              playedOn={playedOn}
              onGame={setGameId}
              onDate={setPlayedOn}
              onNext={() => forward("players")}
            />
          )}
          {step === "players" && (
            <PlayersStep
              players={allPlayers}
              away={away}
              onToggle={(id) =>
                setAway((a) => {
                  const next = new Set(a);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              nextLabel={resultsLabel}
              onNext={() => forward("results")}
            />
          )}
          {step === "results" &&
            (results ? (
              <results.Component
                players={playing}
                allPlayers={allPlayers}
                draft={draft}
                onDraft={setDraft}
                saving={saving}
                error={error}
                onSave={save}
              />
            ) : (
              <div className="empty log-step">
                <p>
                  Ledger can't log {game?.name ?? "this game"} yet: its scoring type isn't supported in this
                  screen. An admin can change the game's scoring type in Admin.
                </p>
              </div>
            ))}
        </section>
      </div>
    </div>
  );
}
