import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { colorFor } from "../colors";
import { today } from "../dates";
import { useData } from "../useData";
import InProgressCard from "./InProgressCard";
import RoundsPicker from "./RoundsPicker";
import { ALL_ROUNDS, loadLive, newGame, saveLive } from "./skullKing";

/**
 * Keep score: set up a Skull King game to score round by round as you play.
 * It's separate from logging a result: at the end the final totals are posted
 * as a normal result for the game, with the round-by-round sheet attached.
 */
export default function KeepScore() {
  const players = useData(api.players);
  const games = useData(api.games);
  const navigate = useNavigate();
  const [inProgress, setInProgress] = useState(loadLive);
  const [gameId, setGameId] = useState<number | null>(null);
  const [playedOn, setPlayedOn] = useState(today);
  const [away, setAway] = useState<Set<number>>(new Set());
  const [rounds, setRounds] = useState<number[]>(ALL_ROUNDS);
  const [problem, setProblem] = useState<string | null>(null);
  // Starting over a game in progress throws it away, so that takes a second tap.
  const [replacing, setReplacing] = useState(false);

  const error = players.error || games.error;
  if (error) return <p className="error">{error}</p>;
  if (!players.data || !games.data) return null;
  const all = players.data;
  // The score keeper adds up points, so it's for games where the highest score wins.
  const scored = games.data.filter((g) => g.scoring_type === "highest_score");
  const picked = gameId ?? scored.find((g) => /skull/i.test(g.name))?.id ?? (scored.length === 1 ? scored[0].id : null);
  const playing = all.filter((p) => !away.has(p.id));

  if (!scored.length || all.length < 2) {
    return (
      <div className="narrow">
        <div className="empty">
          <p>Keeping score needs at least two players and a game where the highest score wins. An admin can add them in Admin.</p>
          <Link to="/" className="btn">
            Back to results
          </Link>
        </div>
      </div>
    );
  }

  function start(e: FormEvent) {
    e.preventDefault();
    const game = scored.find((g) => g.id === picked);
    if (!game) return setProblem("Pick the game you're playing.");
    if (playing.length < 2) return setProblem("At least two people need to play.");
    if (!rounds.length) return setProblem("Pick at least one round.");
    if (!playedOn) return setProblem("Pick the date.");
    if (inProgress && !replacing) return setReplacing(true);
    const live = newGame(game.id, game.name, playedOn, playing.map((p) => p.id), rounds);
    saveLive(live);
    // Also handed over directly, in case this browser can't store it.
    navigate("/keep-score/live", { state: live });
  }

  return (
    <div className="log-flow">
      <div className="log-body">
        <section className="log-main">
          <div className="log-top">
            <Link to="/" className="link">
              ‹ Cancel
            </Link>
          </div>
          <h1 className="log-title">Keep score</h1>
          <p className="muted log-sub">Score Skull King round by round as you play. Ledger does the maths.</p>
          {inProgress && (
            <div className="log-step">
              <InProgressCard
                game={inProgress}
                players={all}
                onAbandon={() => {
                  setInProgress(null);
                  setReplacing(false);
                }}
              />
            </div>
          )}
          <form className="log-step" onSubmit={start}>
            {scored.length > 1 && (
              <div className="stack-8">
                <h2 className="field-label">Game</h2>
                <div className="tile-grid" role="group" aria-label="Game">
                  {scored.map((g) => (
                    <button key={g.id} type="button" className="tile game-tile" aria-pressed={g.id === picked} onClick={() => setGameId(g.id)}>
                      {g.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="stack-8">
              <h2 className="field-label">Who's playing? Tap anyone who's away.</h2>
              <div className="tile-grid" role="group" aria-label="Who's playing">
                {all.map((p) => {
                  const on = !away.has(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className="tile player-tile"
                      aria-pressed={on}
                      style={on ? { background: colorFor(p.id, all) } : undefined}
                      onClick={() =>
                        setAway((a) => {
                          const next = new Set(a);
                          if (next.has(p.id)) next.delete(p.id);
                          else next.add(p.id);
                          return next;
                        })
                      }
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="stack-8">
              <h2 className="field-label">Which rounds? Tap a round to skip it.</h2>
              <RoundsPicker rounds={rounds} onChange={setRounds} />
            </div>
            <label className="field">
              <span>When</span>
              <input type="date" value={playedOn} required onChange={(e) => setPlayedOn(e.target.value)} />
            </label>
            <p className="muted small">
              Scores are kept on this device as you go, so a dropped signal or a reload won't lose them.
            </p>
            {problem && (
              <p className="error" role="alert">
                {problem}
              </p>
            )}
            {replacing && inProgress ? (
              <div className="log-actions">
                <p className="error" role="alert">
                  Starting a new game throws away the {inProgress.gameName} game in progress. Its scores won't be saved.
                </p>
                <button type="submit" className="btn btn-danger btn-block">
                  Throw it away and start
                </button>
                <button type="button" className="link muted back-link" onClick={() => setReplacing(false)}>
                  Keep the game in progress
                </button>
              </div>
            ) : (
              <div className="log-actions">
                <button type="submit" className="btn btn-primary btn-block">
                  Start: {playing.length} players, {rounds.length} round{rounds.length === 1 ? "" : "s"}
                </button>
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
