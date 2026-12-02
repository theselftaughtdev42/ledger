import type { Player } from "../api";
import { colorFor } from "../colors";

export default function PlayersStep({
  players,
  away,
  onToggle,
  onNext,
  nextLabel,
}: {
  players: Player[];
  away: Set<number>;
  onToggle: (id: number) => void;
  onNext: () => void;
  nextLabel: string;
}) {
  const playing = players.length - away.size;
  return (
    <div className="log-step">
      <div className="tile-grid" role="group" aria-label="Who played">
        {players.map((p) => {
          const isPlaying = !away.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              className="tile player-tile"
              aria-pressed={isPlaying}
              style={isPlaying ? { background: colorFor(p.id, players) } : undefined}
              onClick={() => onToggle(p.id)}
            >
              {p.name}
            </button>
          );
        })}
      </div>
      <p className="muted small">
        {playing} playing. Tap a name to mark them as away.
      </p>
      {playing < 2 && <p className="error">At least two people need to play.</p>}
      <div className="log-actions">
        <button className="btn btn-primary btn-block" disabled={playing < 2} onClick={onNext}>
          Next: {nextLabel.toLowerCase()}
        </button>
      </div>
    </div>
  );
}
