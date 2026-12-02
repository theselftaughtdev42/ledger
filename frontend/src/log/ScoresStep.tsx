import { FormEvent, useState } from "react";
import { colorFor } from "../colors";
import type { ResultStepProps } from "./resultSteps";

// Matches the server's limit (backend/app/schemas.py MAX_SCORE).
const MAX_SCORE = 1_000_000_000;

/** "Highest score wins" / "Lowest score wins": a final score for everyone who played. */
export default function ScoresStep({
  players,
  allPlayers,
  draft,
  onDraft,
  saving,
  error,
  onSave,
  lowestWins = false,
}: ResultStepProps & { lowestWins?: boolean }) {
  const [problem, setProblem] = useState<string | null>(null);

  const entered = players
    .map((p) => ({ p, raw: (draft[p.id] ?? "").trim() }))
    .filter(({ raw }) => /^-?\d+$/.test(raw) && Math.abs(Number(raw)) <= MAX_SCORE)
    .map(({ p, raw }) => ({ p, n: Number(raw) }));
  const best = entered.length ? (lowestWins ? Math.min : Math.max)(...entered.map((e) => e.n)) : null;
  const leaders = entered.filter((e) => e.n === best);

  const set = (id: number, value: string) => onDraft({ ...draft, [id]: value });
  // Phone number pads often have no minus key, so each score has a +/- toggle.
  const flip = (id: number) => {
    const v = draft[id] ?? "";
    set(id, v.startsWith("-") ? v.slice(1) : `-${v}`);
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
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
            <button
              type="button"
              className="sign-toggle"
              aria-label={`${p.name}'s score is negative`}
              aria-pressed={(draft[p.id] ?? "").startsWith("-")}
              onClick={() => flip(p.id)}
            >
              ±
            </button>
            <input
              id={`score-${p.id}`}
              className={`score-input big ${(draft[p.id] ?? "").startsWith("-") ? "neg" : ""}`}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={draft[p.id] ?? ""}
              onChange={(e) => set(p.id, e.target.value.replace(/[^0-9-]/g, "").replace(/(?!^)-/g, ""))}
            />
          </div>
        ))}
      </div>
      <p className="muted small">{lowestWins ? "Lowest" : "Highest"} score wins. Ties share the win.</p>
      <div className="winner-box">
        <span>{leaders.length > 1 ? "Tie" : "Winning"}</span>
        <span>{leaders.length ? `${leaders.map((l) => l.p.name).join(" & ")} · ${best}` : "Enter scores"}</span>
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
