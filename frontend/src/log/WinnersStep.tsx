import { FormEvent, useState } from "react";
import { colorFor } from "../colors";
import type { ResultStepProps } from "./resultSteps";

const WON = "won";

/** "Pick the winner": no scores, just tap who won. More than one can share the win. */
export default function WinnersStep({ players, allPlayers, draft, onDraft, saving, error, onSave }: ResultStepProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const winners = players.filter((p) => draft[p.id] === WON);

  const toggle = (id: number) => onDraft({ ...draft, [id]: draft[id] === WON ? "" : WON });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!winners.length) return setProblem("Tap who won.");
    if (winners.length === players.length) return setProblem("Not everyone can win. Tap a name to unpick it.");
    setProblem(null);
    onSave(players.map((p) => ({ player_id: p.id, won: draft[p.id] === WON })));
  }

  return (
    <form className="log-step" onSubmit={submit}>
      <div className="tile-grid" role="group" aria-label="Who won">
        {players.map((p) => {
          const won = draft[p.id] === WON;
          return (
            <button
              key={p.id}
              type="button"
              className="tile player-tile"
              aria-pressed={won}
              style={won ? { background: colorFor(p.id, allPlayers) } : undefined}
              onClick={() => toggle(p.id)}
            >
              {p.name}
            </button>
          );
        })}
      </div>
      <p className="muted small">Tap who won. Tap more than one if they shared the win.</p>
      <div className="winner-box">
        <span>{winners.length > 1 ? "Shared" : "Winning"}</span>
        <span>{winners.length ? winners.map((w) => w.name).join(" & ") : "Tap the winner"}</span>
      </div>
      {(problem || error) && (
        <p className="error" role="alert">
          {problem || error}
        </p>
      )}
      <div className="log-actions">
        <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
          {saving ? "Saving…" : "Save game"}
        </button>
      </div>
    </form>
  );
}
