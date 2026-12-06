import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../api";
import { colorFor } from "../../colors";
import { today } from "../../dates";
import { useData } from "../../useData";
import { MODULES, moduleFor } from "../index";
import { loadLive, newLive, saveLive } from "../live";
import InProgressCard from "../ui/InProgressCard";

/**
 * Keep score: set up a built-in game to score round by round as you play.
 * It's separate from logging a result: at the end the final totals are posted
 * as a normal result for the game, with the round sheet attached. Only games
 * whose module has a score keeper are offered, so the rules always fit the game.
 */
export default function KeepScore() {
  const players = useData(api.players);
  const games = useData(api.games);
  const navigate = useNavigate();
  const [inProgress, setInProgress] = useState(loadLive);
  const [gameId, setGameId] = useState<number | null>(null);
  const [playedOn, setPlayedOn] = useState(today);
  const [away, setAway] = useState<Set<number>>(new Set());
  // Each game's own setup (e.g. Skull King's rounds), kept per game while you switch between them.
  const [options, setOptions] = useState<Record<string, unknown>>({});
  const [problem, setProblem] = useState<string | null>(null);
  // Starting over a game in progress throws it away, so that takes a second tap.
  const [replacing, setReplacing] = useState(false);

  const error = players.error || games.error;
  if (error) return <p className="error">{error}</p>;
  if (!players.data || !games.data) return null;
  const all = players.data;
  const scorable = games.data.filter((g) => moduleFor(g));
  const game = scorable.find((g) => g.id === gameId) ?? (scorable.length === 1 ? scorable[0] : undefined);
  const module = game && moduleFor(game);
  const opts = module ? (options[module.key] ?? module.setup.defaults) : undefined;
  const rounds = module ? module.setup.rounds(opts) : [];
  const playing = all.filter((p) => !away.has(p.id));

  if (!scorable.length || all.length < 2) {
    return (
      <div className="narrow">
        <div className="empty">
          <p>Keeping score needs at least two players and a built-in game, like Skull King, that's turned on. An admin can check them in Admin.</p>
          <Link to="/" className="btn">
            Back to results
          </Link>
        </div>
      </div>
    );
  }

  function start(e: FormEvent) {
    e.preventDefault();
    if (!game || !module) return setProblem("Pick the game you're playing.");
    if (playing.length < 2) return setProblem("At least two people need to play.");
    if (!rounds.length) return setProblem("Pick at least one round.");
    if (!playedOn) return setProblem("Pick the date.");
    if (inProgress && !replacing) return setReplacing(true);
    const live = newLive(module, game.id, game.name, playedOn, playing.map((p) => p.id), rounds);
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
          <p className="muted log-sub">{module ? module.intro : "Score a game round by round as you play. Ledger does the maths."}</p>
          {inProgress && (
            <div className="log-step">
              <InProgressCard
                game={inProgress}
                module={MODULES[inProgress.module]}
                players={all}
                onAbandon={() => {
                  setInProgress(null);
                  setReplacing(false);
                }}
              />
            </div>
          )}
          <form className="log-step" onSubmit={start}>
            {scorable.length > 1 && (
              <div className="stack-8">
                <h2 className="field-label">Game</h2>
                <div className="tile-grid" role="group" aria-label="Game">
                  {scorable.map((g) => (
                    <button key={g.id} type="button" className="tile game-tile" aria-pressed={g.id === game?.id} onClick={() => setGameId(g.id)}>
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
            {module && (
              <div className="stack-8">
                <h2 className="field-label">{module.setup.label}</h2>
                <module.setup.Picker options={opts} onChange={(o) => setOptions((all) => ({ ...all, [module.key]: o }))} />
              </div>
            )}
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
