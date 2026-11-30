import { FormEvent, useState } from "react";
import { colorFor } from "../colors";
import type { ResultStepProps } from "./resultSteps";

/** "Highest score wins": a final score for everyone who played. */
export default function ScoresStep({ players, allPlayers, saving, error, onSave }: ResultStepProps) {
  const [scores, setScores] = useState<Record<number, string>>({});
  const [problem, setProblem] = useState<string | null>(null);

  const entered = players
    .map((p) => ({ p, raw: (scores[p.id] ?? "").trim() }))
    .filter(({ raw }) => raw !== "" && Number.isInteger(Number(raw)))
    .map(({ p, raw }) => ({ p, n: Number(raw) }));
  const best = entered.length ? Math.max(...entered.map((e) => e.n)) : null;
  const leaders = entered.filter((e) => e.n === best);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (entered.length !== players.length) return setProblem("Enter a whole-number score for everyone.");
    setProblem(null);
    onSave(entered.map(({ p, n }) => ({ player_id: p.id, score: n })));
  }

  return (
    <form className="log-step" onSubmit={submit}>
      <div className="stack-8">
        {players.map((p) => (
          <div key={p.id} className="player-row">
            <span className="dot" style={{ background: colorFor(p.id, allPlayers) }} />
            <label htmlFor={`score-${p.id}`} className="grow">
              {p.name}
            </label>
            <input
              id={`score-${p.id}`}
              className={`score-input big ${Number(scores[p.id]) < 0 ? "neg" : ""}`}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={scores[p.id] ?? ""}
              onChange={(e) => setScores((s) => ({ ...s, [p.id]: e.target.value.replace(/[^0-9-]/g, "") }))}
            />
          </div>
        ))}
      </div>
      <p className="muted small">Highest score wins. Ties share the win.</p>
      <div className="winner-box" aria-live="polite">
        <span>{leaders.length > 1 ? "Tie" : "Winning"}</span>
        <span>{leaders.length ? `${leaders.map((l) => l.p.name).join(" & ")} · ${best}` : "Enter scores"}</span>
      </div>
      {(problem || error) && <p className="error">{problem || error}</p>}
      <div className="log-actions">
        <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
          {saving ? "Saving…" : "Save game"}
        </button>
      </div>
    </form>
  );
}
