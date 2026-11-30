import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, Game, Player } from "../api";
import { colorFor } from "../colors";
import { useMe } from "../me";

type Row = { playing: boolean; score: string };

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function LogGameForm({
  players,
  games,
  onSaved,
}: {
  players: Player[];
  games: Game[];
  onSaved: () => void;
}) {
  const isAdmin = useMe().is_admin;
  const [gameId, setGameId] = useState<number | null>(games[0]?.id ?? null);
  const [playedOn, setPlayedOn] = useState(today());
  const [rows, setRows] = useState<Record<number, Row>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Everyone starts ticked; untick whoever is away.
  useEffect(() => {
    setRows((old) => {
      const next: Record<number, Row> = {};
      for (const p of players) next[p.id] = old[p.id] ?? { playing: true, score: "" };
      return next;
    });
  }, [players]);

  useEffect(() => {
    if (gameId === null && games.length) setGameId(games[0].id);
  }, [games, gameId]);

  const playing = players.filter((p) => rows[p.id]?.playing);
  const scored = playing
    .map((p) => ({ p, n: Number(rows[p.id].score) }))
    .filter(({ p, n }) => rows[p.id].score.trim() !== "" && Number.isInteger(n));

  const best = scored.length ? Math.max(...scored.map((s) => s.n)) : null;
  const leaders = scored.filter((s) => s.n === best);

  if (!games.length || players.length < 2) {
    return (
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
    );
  }

  const set = (id: number, patch: Partial<Row>) =>
    setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (playing.length < 2) return setError("Tick at least two players.");
    if (scored.length !== playing.length) return setError("Enter a whole-number score for everyone who played.");
    setSaving(true);
    try {
      await api.addPlay({
        game_id: gameId!,
        played_on: playedOn,
        results: scored.map(({ p, n }) => ({ player_id: p.id, score: n })),
      });
      setRows(Object.fromEntries(players.map((p) => [p.id, { playing: true, score: "" }])));
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="log-form" onSubmit={submit}>
      <div className="row-2">
        <label className="field grow-3">
          <span>Game</span>
          <select id="log-game" value={gameId ?? ""} onChange={(e) => setGameId(Number(e.target.value))}>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field grow-2">
          <span>Date</span>
          <input id="log-date" type="date" value={playedOn} required onChange={(e) => setPlayedOn(e.target.value)} />
        </label>
      </div>

      <h3 className="section-title">Who played?</h3>
      <div className="stack-8">
        {players.map((p) => {
          const r = rows[p.id] ?? { playing: true, score: "" };
          return (
            <div key={p.id} className={`player-row ${r.playing ? "" : "away"}`}>
              <input
                id={`play-${p.id}`}
                type="checkbox"
                checked={r.playing}
                onChange={(e) => set(p.id, { playing: e.target.checked })}
              />
              <span className="dot" style={{ background: colorFor(p.id, players) }} />
              <label htmlFor={`play-${p.id}`} className="grow">
                {p.name}
              </label>
              {r.playing ? (
                <input
                  id={`score-${p.id}`}
                  className={`score-input ${Number(r.score) < 0 ? "neg" : ""}`}
                  aria-label={`${p.name} score`}
                  inputMode="numeric"
                  placeholder="0"
                  value={r.score}
                  onChange={(e) => set(p.id, { score: e.target.value.replace(/[^0-9-]/g, "") })}
                />
              ) : (
                <span className="away-label">away</span>
              )}
            </div>
          );
        })}
      </div>

      <div className="winner-box" aria-live="polite">
        <span>{leaders.length > 1 ? "Tie" : "Winner"}</span>
        <span>
          {leaders.length ? `${leaders.map((l) => l.p.name).join(" & ")} · ${leaders[0].n}` : "Enter scores"}
        </span>
      </div>

      {error && <p className="error">{error}</p>}

      <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
        {saving ? "Saving…" : "Save game"}
      </button>
    </form>
  );
}
