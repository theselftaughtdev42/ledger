import type { RefObject } from "react";
import { Link } from "react-router-dom";
import type { Play, Player } from "../api";
import { colorFor } from "../colors";
import { NO_PLAYER_COLOR, WINNER_YELLOW } from "../tokens";
import { formatDate } from "../dates";

const fmt = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n));
const isNeg = (n: number | null) => n !== null && n < 0;

export default function WinnerScreen({
  play,
  players,
  headingRef,
  onLogAnother,
}: {
  play: Play;
  players: Player[];
  headingRef: RefObject<HTMLHeadingElement | null>;
  onLogAnother: () => void;
}) {
  const winners = play.results.filter((r) => r.is_winner);
  const rest = play.results.filter((r) => !r.is_winner);
  const names = winners.map((w) => w.player_name).join(" & ");
  const trophy = winners[0] ? colorFor(winners[0].player_id, players) : NO_PLAYER_COLOR;

  return (
    <section className="winner-screen">
      <p className="winner-meta">
        {play.game_name} · {formatDate(play.played_on)}
      </p>
      <div className="trophy" style={{ background: trophy.toUpperCase() === WINNER_YELLOW ? NO_PLAYER_COLOR : trophy }}>
        <svg aria-hidden="true" width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
          <path d="M3 18h18M4 18l-1-10 5 4 4-7 4 7 5-4-1 10" />
        </svg>
      </div>
      <h1 className="winner-title" ref={headingRef} tabIndex={-1}>{winners.length > 1 ? `${names} share the win!` : `${names} wins!`}</h1>
      {winners[0] && winners[0].score !== null && <p className="winner-score">{fmt(winners[0].score)} points</p>}
      {rest.length > 0 && (
        <ol className="scores ranking">
          {rest.map((r) => (
            <li key={r.player_id}>
              <span className="dot" style={{ background: colorFor(r.player_id, players) }} />
              <span className="grow">
                {r.rank !== null && `${r.rank}. `}
                {r.player_name}
              </span>
              {r.score !== null && <span className={isNeg(r.score) ? "neg" : ""}>{fmt(r.score)}</span>}
            </li>
          ))}
        </ol>
      )}
      <div className="winner-actions">
        <Link to="/" className="btn btn-primary btn-block">
          Home
        </Link>
        <button className="btn btn-block" onClick={onLogAnother}>
          Log another game
        </button>
      </div>
    </section>
  );
}
