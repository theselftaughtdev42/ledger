const same = (a: number[], b: number[]) => a.length === b.length && a.every((n, i) => n === b[i]);

/**
 * Which rounds to play: quick picks, then a tile per round to play or skip.
 * `note` says what a round is, e.g. "3 cards".
 */
export default function RoundsPicker({
  all,
  presets,
  rounds,
  note,
  onChange,
}: {
  all: number[];
  presets: { label: string; rounds: number[] }[];
  rounds: number[];
  note: (n: number) => string;
  onChange: (rounds: number[]) => void;
}) {
  const toggle = (n: number) => onChange(rounds.includes(n) ? rounds.filter((x) => x !== n) : [...rounds, n].sort((a, b) => a - b));
  return (
    <div className="stack-12">
      <div className="chips round-presets" role="group" aria-label="Quick picks">
        {presets.map((p) => (
          <button key={p.label} type="button" className="chip" aria-pressed={same(rounds, p.rounds)} onClick={() => onChange(p.rounds)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="round-grid" role="group" aria-label="Rounds">
        {all.map((n) => {
          const on = rounds.includes(n);
          return (
            <button key={n} type="button" className="tile round-tile" aria-pressed={on} onClick={() => toggle(n)}>
              {n}
              <span className="round-tile-note">{on ? note(n) : "skip"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
