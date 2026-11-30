import type { Game } from "../api";

export default function GameStep({
  games,
  gameId,
  playedOn,
  onGame,
  onDate,
  onNext,
}: {
  /** Already in the order to show them: most recently played first. */
  games: Game[];
  gameId: number | null;
  playedOn: string;
  onGame: (id: number) => void;
  onDate: (iso: string) => void;
  onNext: () => void;
}) {
  return (
    <div className="log-step">
      <label className="field">
        <span>When</span>
        <input type="date" value={playedOn} required onChange={(e) => onDate(e.target.value)} />
      </label>
      <div className="tile-grid" role="group" aria-label="Game">
        {games.map((g) => (
          <button
            key={g.id}
            type="button"
            className="tile game-tile"
            aria-pressed={g.id === gameId}
            onClick={() => onGame(g.id)}
          >
            {g.name}
          </button>
        ))}
      </div>
      <div className="log-actions">
        <button className="btn btn-primary btn-block" disabled={gameId === null || !playedOn} onClick={onNext}>
          Next: who played
        </button>
      </div>
    </div>
  );
}
