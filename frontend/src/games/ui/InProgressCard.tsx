import { Link } from "react-router-dom";
import type { Player } from "../../api";
import { clearLive, type LiveGame } from "../live";
import type { GameModule } from "../types";
import { AbandonButton, StandingsList } from "./blocks";

/** A game being scored on this device, so it can be picked up again after a reload or a flat battery. */
export default function InProgressCard({ game, module, players, onAbandon }: { game: LiveGame; module: GameModule | undefined; players: Player[]; onAbandon: () => void }) {
  const round = game.rounds[game.current];
  const saved = new Date(game.savedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <article className="card in-progress">
      <div className="card-head">
        <h2 className="card-title">{game.gameName}</h2>
        <span className="tag">In progress</span>
      </div>
      {module ? (
        <>
          <p className="in-progress-meta">
            {module.heading(round).title} ({game.current + 1} of {game.rounds.length}) · {module.phases[game.phase]?.status}
          </p>
          <StandingsList rules={module} game={game} players={players} upTo={game.current} />
          <Link to="/keep-score/live" className="btn btn-primary">
            Carry on scoring
          </Link>
        </>
      ) : (
        <p className="in-progress-meta">This version of Ledger can't score {game.gameName} any more.</p>
      )}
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
