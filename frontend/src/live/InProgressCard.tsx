import { Link } from "react-router-dom";
import type { Player } from "../api";
import { colorFor } from "../colors";
import { Crown } from "../components/PlayCard";
import { AbandonButton } from "./LiveScorer";
import { clearLive, LiveGame, ranked, totals } from "./skullKing";

const fmt = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n));

/** A game being scored on this device, so it can be picked up again after a reload or a flat battery. */
export default function InProgressCard({ game, players, onAbandon }: { game: LiveGame; players: Player[]; onAbandon: () => void }) {
  const round = game.rounds[game.current];
  const saved = new Date(game.savedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <article className="card in-progress">
      <div className="card-head">
        <h2 className="card-title">{game.gameName}</h2>
        <span className="tag">In progress</span>
      </div>
      <p className="in-progress-meta">
        Round {round.cards} ({game.current + 1} of {game.rounds.length}) · {game.phase === "bids" ? "bidding" : "bids are in"}
      </p>
      <ol className="scores">
        {ranked(game, totals(game, game.current)).map(({ id, total, lead }) => (
          <li key={id} className={lead ? "win" : ""}>
            <span className="dot" style={{ background: colorFor(id, players) }} />
            <span className="grow name">
              {players.find((p) => p.id === id)?.name ?? "Unknown player"}
              {lead && <Crown />}
            </span>
            <span className={total < 0 ? "neg" : ""}>{fmt(total)}</span>
          </li>
        ))}
      </ol>
      <Link to="/keep-score/live" className="btn btn-primary">
        Carry on scoring
      </Link>
      <div className="card-foot">
        <span className="muted small">Saved on this device at {saved}</span>
        <AbandonButton
          onAbandon={() => {
            clearLive();
            onAbandon();
          }}
        />
      </div>
    </article>
  );
}
