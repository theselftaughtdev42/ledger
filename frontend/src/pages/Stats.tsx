import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, Stats as StatsData, WinsRow } from "../api";
import { Crown } from "../components/PlayCard";
import { isoDate } from "../dates";
import { NO_PLAYER_COLOR } from "../tokens";
import { useData } from "../useData";

const PERIODS = [
  { key: "all", label: "All time" },
  { key: "year", label: "This year" },
  { key: "30d", label: "Last 30 days" },
] as const;
type Period = (typeof PERIODS)[number]["key"];

function sinceFor(period: Period): string | undefined {
  const now = new Date();
  if (period === "year") return `${now.getFullYear()}-01-01`;
  if (period === "30d") return isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29));
  return undefined;
}

/** Stats dashboard: filters at the top apply to every tile. Filters live in the URL so they survive a refresh. */
export default function Stats() {
  const [params, setParams] = useSearchParams();
  const period: Period = PERIODS.some((p) => p.key === params.get("period")) ? (params.get("period") as Period) : "all";
  const gameParam = Number(params.get("game"));
  const gameId = Number.isInteger(gameParam) && gameParam > 0 ? gameParam : undefined;

  const [data, setData] = useState<StatsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Every game's name, so a picked game keeps its chip even in a period where it wasn't played.
  const games = useData(api.games);
  const gameNames = new Map((games.data ?? []).map((g) => [g.id, g.name] as const));

  useEffect(() => {
    let current = true;
    api.stats({ game_id: gameId, since: sinceFor(period) }).then(
      (d) => {
        if (!current) return;
        setData(d);
        setError(null);
      },
      (e) => current && setError((e as Error).message),
    );
    return () => {
      current = false;
    };
  }, [gameId, period]);

  function update(next: { period?: Period; game?: number | null }) {
    const p = new URLSearchParams(params);
    if (next.period !== undefined) next.period === "all" ? p.delete("period") : p.set("period", next.period);
    if (next.game !== undefined) next.game === null ? p.delete("game") : p.set("game", String(next.game));
    setParams(p, { replace: true });
  }

  const chips = data ? data.games.map((g) => ({ id: g.game_id, name: g.name })) : [];
  if (gameId !== undefined && !chips.some((c) => c.id === gameId) && gameNames.has(gameId)) {
    chips.push({ id: gameId, name: gameNames.get(gameId)! });
  }
  const gameName = gameId !== undefined ? gameNames.get(gameId) : undefined;

  return (
    <div className="stats">
      <div className="stats-head">
        <h1 className="stats-title">Stats</h1>
        <div className="filters" role="group" aria-label="Filter stats">
          <label className="period">
            <span className="visually-hidden">Period</span>
            <select value={period} onChange={(e) => update({ period: e.target.value as Period })}>
              {PERIODS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <span className="filter-divider" aria-hidden="true" />
          <div className="chips">
            <button className="chip" aria-pressed={gameId === undefined} onClick={() => update({ game: null })}>
              All games
            </button>
            {chips.map((c) => (
              <button key={c.id} className="chip" aria-pressed={c.id === gameId} onClick={() => update({ game: c.id })}>
                {c.name}
              </button>
            ))}
          </div>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {data && (
        <div className="stats-grid">
          <TotalWins
            rows={data.total_wins}
            plays={data.plays}
            label={[gameName, PERIODS.find((p) => p.key === period)!.label.toLowerCase()].filter(Boolean).join(" · ")}
          />
        </div>
      )}
    </div>
  );
}

function TotalWins({ rows, plays, label }: { rows: WinsRow[]; plays: number; label: string }) {
  const most = Math.max(0, ...rows.map((r) => r.wins));
  return (
    <section className="card stat-tile stat-tile-wide" aria-labelledby="total-wins">
      <div className="card-head">
        <h2 className="card-title" id="total-wins">
          Total wins
        </h2>
        <span className="muted small">
          {plays} {plays === 1 ? "game" : "games"} · {label}
        </span>
      </div>
      {rows.length ? (
        <>
          <ol className="wins">
            {rows.map((r) => (
              <li key={r.player_id}>
                <div className="wins-name">
                  <span className="dot" style={{ background: r.color ?? NO_PLAYER_COLOR }} />
                  <span className="grow name">
                    {r.name}
                    {r.wins === most && most > 0 && <Crown />}
                  </span>
                  <span className="muted small">of {r.played} played</span>
                </div>
                <div className="wins-bar-row">
                  <span className="wins-track" aria-hidden="true">
                    {r.wins > 0 && (
                      <span
                        className="wins-fill"
                        style={{ width: `${(100 * r.wins) / most}%`, background: r.color ?? NO_PLAYER_COLOR }}
                      />
                    )}
                  </span>
                  <span className="wins-count">
                    {r.wins}
                    <span className="visually-hidden">{r.wins === 1 ? " win" : " wins"}</span>
                  </span>
                </div>
              </li>
            ))}
          </ol>
          <p className="muted small tile-foot">Shared wins count as a win for everyone who tied.</p>
        </>
      ) : (
        <div className="empty">
          <p>No games logged for these filters yet.</p>
        </div>
      )}
    </section>
  );
}
