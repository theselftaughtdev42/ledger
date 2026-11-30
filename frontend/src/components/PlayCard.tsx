import { useState } from "react";
import { Play, Player } from "../api";
import { colorFor } from "../colors";
import { formatDate } from "../dates";

export default function PlayCard({
  play,
  players,
  onDelete,
}: {
  play: Play;
  players: Player[];
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const winners = play.results.filter((r) => r.is_winner).map((r) => r.player_name);
  const absent = players.filter((p) => play.absent_player_ids.includes(p.id)).map((p) => p.name);

  return (
    <article className="card">
      <div className="card-head">
        <span className="tag">{play.game_name}</span>
        <span className="muted small">{formatDate(play.played_on)}</span>
      </div>
      <h2 className="card-title">{winners.length > 1 ? `${winners.join(" & ")} ${play.results.some((r) => r.score !== null) ? "tie!" : "share the win!"}` : `${winners[0]} wins!`}</h2>
      <ol className="scores">
        {play.results.map((r) => (
          <li key={r.player_id} className={r.is_winner ? "win" : ""}>
            <span className="dot" style={{ background: colorFor(r.player_id, players) }} />
            <span className="grow name">
              {r.player_name}
              {r.is_winner && <Crown />}
            </span>
            {r.score !== null && (
              <span className={r.score < 0 ? "neg" : ""}>{r.score < 0 ? `−${Math.abs(r.score)}` : r.score}</span>
            )}
          </li>
        ))}
      </ol>
      <div className="card-foot">
        <span className="muted small">
          {absent.length ? `${absent.join(", ")} sat this one out` : "Everyone played"}
        </span>
        {confirming ? (
          <span className="confirm">
            <span className="small">Remove this game?</span>
            <button className="link danger" onClick={onDelete}>
              Yes
            </button>
            <button className="link" onClick={() => setConfirming(false)}>
              No
            </button>
          </span>
        ) : (
          <button className="link muted" onClick={() => setConfirming(true)}>
            Remove
          </button>
        )}
      </div>
    </article>
  );
}

function Crown() {
  return (
    <svg className="crown" viewBox="0 0 26 22" role="img" aria-label="Winner">
      <path
        d="M3 19 L5 4 L10 11 L13 2 L16 11 L21 4 L23 19 Z"
        fill="#FFFFFF"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
