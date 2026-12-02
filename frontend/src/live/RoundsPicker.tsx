import { ALL_ROUNDS } from "./skullKing";

const PRESETS: { label: string; rounds: number[] }[] = [
  { label: "All 10", rounds: ALL_ROUNDS },
  { label: "1 to 5", rounds: [1, 2, 3, 4, 5] },
  { label: "5 to 10", rounds: [5, 6, 7, 8, 9, 10] },
];
const same = (a: number[], b: number[]) => a.length === b.length && a.every((n, i) => n === b[i]);

/** Which rounds to play. A round's number is how many cards each player gets. */
export default function RoundsPicker({ rounds, onChange }: { rounds: number[]; onChange: (rounds: number[]) => void }) {
  const toggle = (n: number) => onChange(rounds.includes(n) ? rounds.filter((x) => x !== n) : [...rounds, n].sort((a, b) => a - b));
  return (
    <div className="stack-12">
      <div className="chips round-presets" role="group" aria-label="Quick picks">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" className="chip" aria-pressed={same(rounds, p.rounds)} onClick={() => onChange(p.rounds)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="round-grid" role="group" aria-label="Rounds">
        {ALL_ROUNDS.map((n) => {
          const on = rounds.includes(n);
          return (
            <button key={n} type="button" className="tile round-tile" aria-pressed={on} onClick={() => toggle(n)}>
              {n}
              <span className="round-tile-note">{on ? `${n} card${n === 1 ? "" : "s"}` : "skip"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
