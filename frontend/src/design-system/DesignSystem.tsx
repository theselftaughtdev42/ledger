import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Play, Player } from "../api";
import PlayCard, { Crown } from "../components/PlayCard";
import WinnerScreen from "../log/WinnerScreen";
import { newLive } from "../games/live";
import { module as skullKingModule } from "../games/skull_king";
import { BonusButton, CountControl, Counter, RoundPips, ScoreRow, Standings, Tally } from "../games/ui/blocks";
import InProgressCard from "../games/ui/InProgressCard";
import RoundsPicker from "../games/ui/RoundsPicker";
import { useSheet } from "../useSheet";
import stylesCss from "../styles.css?raw";
import tokensCss from "../tokens.css?raw";
import { parseClasses, parseTokens, type Token } from "./parse";

const sections = parseTokens(tokensCss);
const classes = parseClasses(stylesCss);

// Demo players take their colours from the --player-* tokens, so this page needs no backend.
const playerTokens = sections.flatMap((s) => s.tokens).filter((t) => t.name.startsWith("--player-"));
const NAMES = ["Alex", "Sam", "Jo", "Priya", "Tom", "Mia"];
const players: Player[] = NAMES.map((name, i) => ({ id: i + 1, name, color: playerTokens[i]?.value ?? null }));
const player = (id: number) => players[id - 1];

function play(id: number, game: string, scores: [number, number][], absent: number[] = []): Play {
  const top = Math.max(...scores.map(([, s]) => s));
  const sorted = [...scores].sort((a, b) => b[1] - a[1]);
  return {
    id,
    game_id: id,
    game_name: game,
    scoring_type: "highest_score",
    played_on: "2026-11-28",
    results: sorted.map(([pid, score]) => ({
      player_id: pid,
      player_name: player(pid).name,
      score,
      rank: 1 + sorted.filter(([, s]) => s > score).length,
      is_winner: score === top,
    })),
    winner_ids: scores.filter(([, s]) => s === top).map(([pid]) => pid),
    absent_player_ids: absent,
  };
}
const skullKing = play(1, "Skull King", [[1, 150], [2, 90], [3, 110], [4, -20]], [5, 6]);
const tie = play(2, "Wingspan", [[4, 72], [5, 72], [6, 58]], [1, 2, 3]);

// A Skull King game being scored live, two rounds in. Players are [bid, tricks, bonus].
const live = (() => {
  const g = newLive(skullKingModule, 1, "Skull King", "2026-11-28", [1, 2, 3, 4], skullKingModule.setup.rounds({ rounds: [1, 2, 3, 4, 5] }));
  const fill = (i: number, rows: Record<number, [number, number, number]>) => {
    for (const [id, [bid, tricks, bonus]] of Object.entries(rows)) g.rounds[i].inputs[Number(id)] = { bid, tricks, bonus };
  };
  fill(0, { 1: [1, 1, 0], 2: [0, 0, 0], 3: [0, 0, 0], 4: [0, 0, 0] });
  fill(1, { 1: [1, 0, 0], 2: [1, 1, 30], 3: [0, 0, 0], 4: [0, 1, 0] });
  g.current = 2;
  g.savedAt = "2026-11-28T21:42:00";
  return g;
})();

function Preview({ section, token }: { section: string; token: Token }) {
  const v = `var(${token.name})`;
  const s = section.toLowerCase();
  if (s.startsWith("colour") || s.startsWith("player")) return <div className="ds-swatch" style={{ background: v }} />;
  if (s.startsWith("type")) {
    if (token.name.startsWith("--font")) return <span style={{ fontFamily: v, fontSize: "var(--text-2xl)" }}>Skull King 150</span>;
    if (token.name.startsWith("--weight")) return <span style={{ fontWeight: v, fontSize: "var(--text-2xl)" }}>Skull King 150</span>;
    return <span style={{ fontSize: v, lineHeight: 1.1 }}>Ledger</span>;
  }
  if (s.startsWith("spacing")) return <div className="ds-bar" style={{ width: v }} />;
  if (s.startsWith("radii")) return <div className="ds-box" style={{ borderRadius: v, border: "var(--border)" }} />;
  if (s.startsWith("borders"))
    return <div className="ds-box" style={token.name.includes("width") ? { border: `${v} solid var(--ink)` } : token.name === "--focus-ring" ? { outline: v, outlineOffset: "var(--space-0-5)" } : { border: v }} />;
  if (s.startsWith("shadows")) return <div className="ds-box" style={{ boxShadow: v, border: "var(--border)", borderRadius: "var(--radius)" }} />;
  if (token.name === "--press") return <button className="btn">Press me</button>;
  return null;
}

function Tokens() {
  // Values as the browser resolves them, so a token built from other tokens shows what it ends up as.
  const [resolved, setResolved] = useState<Record<string, string>>({});
  useEffect(() => {
    const cs = getComputedStyle(document.documentElement);
    setResolved(Object.fromEntries(sections.flatMap((s) => s.tokens).map((t) => [t.name, cs.getPropertyValue(t.name).trim()])));
  }, []);
  return (
    <section id="tokens">
      <h2>Tokens</h2>
      <p className="ds-note muted">
        Read from <code>frontend/src/tokens.css</code> when this page loads: {sections.reduce((n, s) => n + s.tokens.length, 0)} tokens
        in {sections.length} groups. Change a token and this page follows.
      </p>
      {sections.map((s) => (
        <div key={s.title}>
          <h3 id={`tokens-${s.title}`}>{s.title}</h3>
          {s.notes.map((n) => (
            <p key={n} className="ds-note muted small">{n}</p>
          ))}
          <div className="ds-tokens">
            {s.tokens.map((t) => (
              <div className="ds-token" key={t.name}>
                <div className="ds-preview"><Preview section={s.title} token={t} /></div>
                <code>{t.name}</code>
                <span className="ds-value">
                  {t.value}
                  {resolved[t.name] && resolved[t.name] !== t.value && ` → ${resolved[t.name]}`}
                </span>
                {t.note && <span className="small muted">{t.note}</span>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

// The real modal uses the app's useSheet hook, so Escape and focus behave as they do in Admin.
function DemoSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useSheet(onClose);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form ref={ref} className="sheet" role="dialog" aria-modal="true" aria-label="Edit game" onClick={(e) => e.stopPropagation()} onSubmit={(e) => e.preventDefault()}>
        {children}
      </form>
    </div>
  );
}

function Components() {
  const heading = useRef<HTMLHeadingElement>(null);
  const [chip, setChip] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [rounds, setRounds] = useState([1, 2, 3, 4, 5]);
  const [count, setCount] = useState(1);
  const games = ["All games", "Skull King", "Wingspan", "Risk"];
  const most = 3;
  const wins = [[1, 3, 5], [3, 3, 4], [4, 1, 5], [2, 0, 4]] as const;

  const sheetBody = (
    <>
      <h2 className="panel-title">Edit game</h2>
      <label className="field">
        <span>Name</span>
        <input defaultValue="Skull King" />
      </label>
      <fieldset className="stack-8">
        <legend className="field-label">How it's scored</legend>
        <label className="choice selected"><input type="radio" name="ds-scoring" defaultChecked /><span>Highest score wins</span></label>
        <label className="choice"><input type="radio" name="ds-scoring" /><span>Lowest score wins</span></label>
        <label className="choice disabled"><input type="radio" name="ds-scoring" disabled /><span>Teams (coming soon)</span></label>
      </fieldset>
      <div className="sheet-actions">
        <button type="button" className="btn btn-outline-danger">Delete</button>
        <span className="grow" />
        <button type="button" className="link muted" onClick={() => setSheetOpen(false)}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={() => setSheetOpen(false)}>Save</button>
      </div>
    </>
  );

  return (
    <section id="components">
      <h2>Components</h2>
      <p className="ds-note muted">
        Real app components (<code>PlayCard</code>, <code>Crown</code>, <code>WinnerScreen</code>) with demo data, plus the class names from{" "}
        <code>styles.css</code>. How and when to use each one is in <code>docs/ui-guide.md</code>.
      </p>

      <h3>Buttons and links</h3>
      <div className="ds-row">
        <button className="btn btn-primary">Primary</button>
        <button className="btn">Secondary</button>
        <button className="btn btn-green">Add player</button>
        <button className="btn btn-outline-danger">Delete</button>
        <button className="btn btn-danger">Yes, delete</button>
        <button className="btn" disabled>Disabled</button>
      </div>
      <div className="ds-row" style={{ marginTop: "var(--space-3)" }}>
        <button className="link">Edit</button>
        <button className="link muted">Cancel</button>
        <button className="link danger">Delete</button>
        <nav className="nav">
          <a className="pill active" href="#components">Results</a>
          <a className="pill" href="#components">Stats</a>
        </nav>
        <div className="tabs" role="tablist" style={{ flex: 1 }}>
          <button role="tab" className="pill" aria-selected="true">Players</button>
          <button role="tab" className="pill" aria-selected="false">Games</button>
        </div>
      </div>
      <div style={{ maxWidth: 420, marginTop: "var(--space-3)" }}>
        <button className="btn btn-primary btn-block">Next: who played?</button>
      </div>

      <h3>Cards and the crown highlight</h3>
      <div className="ds-grid">
        <PlayCard play={skullKing} players={players} onDelete={() => {}} />
        {/* No onDelete: how non-admins see a card. */}
        <PlayCard play={tie} players={players} />
        <section className="card stat-tile">
          <div className="card-head">
            <h2 className="card-title">Total wins</h2>
            <span className="muted small">7 games · all time</span>
          </div>
          <ol className="wins">
            {wins.map(([id, w, played]) => (
              <li key={id}>
                <div className="wins-name">
                  <span className="dot" style={{ background: player(id).color ?? undefined }} />
                  <span className="grow name">{player(id).name}{w === most && <Crown />}</span>
                  <span className="muted small">of {played} played</span>
                </div>
                <div className="wins-bar-row">
                  <span className="wins-track">
                    {w > 0 && <span className="wins-fill" style={{ width: `${(100 * w) / most}%`, background: player(id).color ?? undefined }} />}
                  </span>
                  <span className="wins-count">{w}</span>
                </div>
              </li>
            ))}
          </ol>
          <p className="muted small tile-foot">Shared wins count as a win for everyone who tied.</p>
        </section>
        <div className="empty">
          <p>No games logged yet.</p>
          <button className="btn btn-primary">+ Log game</button>
        </div>
      </div>
      <div style={{ marginTop: "var(--space-6)" }}>
        <WinnerScreen play={skullKing} players={players} headingRef={heading} onLogAnother={() => {}} />
      </div>

      <h3>Selection: tiles, chips and choices</h3>
      <div className="tile-grid">
        <button className="tile game-tile" aria-pressed="true">Skull King</button>
        <button className="tile game-tile" aria-pressed="false">Wingspan</button>
        {players.slice(0, 3).map((p, i) => (
          <button key={p.id} className="tile player-tile" aria-pressed={i < 2} style={i < 2 ? { background: p.color ?? undefined } : undefined}>
            {p.name}
          </button>
        ))}
      </div>

      <h3>Filters</h3>
      <div className="filters" role="group" aria-label="Filter stats">
        <label className="period">
          <span className="visually-hidden">Period</span>
          <select defaultValue="all">
            <option value="all">All time</option>
            <option value="year">This year</option>
          </select>
        </label>
        <span className="filter-divider" aria-hidden="true" />
        <div className="chips">
          {games.map((g, i) => (
            <button key={g} className="chip" aria-pressed={i === chip} onClick={() => setChip(i)}>{g}</button>
          ))}
        </div>
      </div>

      <h3>Modals (sheets)</h3>
      <div className="ds-row" style={{ marginBottom: "var(--space-3)" }}>
        <button className="btn" onClick={() => setSheetOpen(true)}>Open as a real modal</button>
      </div>
      <div className="ds-sheet">
        <form className="sheet" onSubmit={(e) => e.preventDefault()}>{sheetBody}</form>
      </div>
      {sheetOpen && <DemoSheet onClose={() => setSheetOpen(false)}>{sheetBody}</DemoSheet>}

      <h3>Colour picker</h3>
      <div className="swatch-grid" style={{ maxWidth: 520 }}>
        {playerTokens.map((t, i) => (
          <label key={t.name} className={`swatch ${i === 0 ? "selected" : ""} ${i === 2 ? "taken" : ""}`}>
            <input type="radio" name="ds-swatch" defaultChecked={i === 0} disabled={i === 2} />
            <span className="swatch-chip" style={{ background: t.value }} />
            <span className="swatch-name">{t.name.replace("--player-", "")}</span>
          </label>
        ))}
      </div>

      <h3>Forms and rows</h3>
      <div className="ds-grid">
        <div className="stack-12">
          <label className="field"><span>Name</span><input placeholder="Add a player" /></label>
          <div className="player-row">
            <span className="dot" style={{ background: player(1).color ?? undefined }} />
            <span className="grow">Alex</span>
            <button type="button" className="sign-toggle" aria-pressed="false">±</button>
            <input className="score-input" defaultValue="150" aria-label="Alex's score" />
          </div>
          <div className="player-row">
            <span className="dot" style={{ background: player(4).color ?? undefined }} />
            <span className="grow">Priya</span>
            <button type="button" className="sign-toggle" aria-pressed="true">±</button>
            <input className="score-input neg" defaultValue="-20" aria-label="Priya's score" />
          </div>
          <div className="winner-box"><span>Winning</span><span>Alex · 150</span></div>
        </div>
        <div className="stack-12">
          <div className="list-row">
            <span className="dot big" style={{ background: player(2).color ?? undefined }} />
            <span className="grow name">Sam</span>
            <button className="link">Edit</button>
            <button className="link danger">Delete</button>
          </div>
          <div className="list-row">
            <span className="grow stack-4">
              <span className="name">Skull King</span>
              <span className="tags"><span className="tag">Highest score wins</span><span className="tag">Built in</span><span className="tag">Off</span></span>
            </span>
            <button className="link">Turn on</button>
            <button className="link">Edit</button>
          </div>
          <div className="recap-row">
            <div><div className="field-label muted">Game</div><div className="recap-value">Skull King</div></div>
            <button className="link">Change</button>
          </div>
        </div>
      </div>

      <h3>Keep score: shared blocks for game modules (src/games/ui/), shown with Skull King</h3>
      <div className="ds-grid">
        <div className="stack-12">
          <RoundsPicker
            all={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]}
            presets={[{ label: "1 to 5", rounds: [1, 2, 3, 4, 5] }, { label: "6 to 10", rounds: [6, 7, 8, 9, 10] }]}
            rounds={rounds}
            note={(n) => `${n} card${n === 1 ? "" : "s"}`}
            onChange={setRounds}
          />
          <RoundPips count={5} current={2} />
          <Standings rules={skullKingModule} game={live} players={players} upTo={2} />
        </div>
        <div className="stack-8">
          <ScoreRow name="Sam" color={player(2).color ?? ""} points={50}>
            <BonusButton name="Sam" bonus={30} onClick={() => {}} />
            <CountControl label="Tricks · bid 1">
              <Counter label="Sam's tricks" value={count} max={3} onChange={setCount} />
            </CountControl>
          </ScoreRow>
          <div className="ds-row">
            <BonusButton name="Alex" bonus={0} onClick={() => {}} />
            <BonusButton name="Jo" bonus={20} onClick={() => {}} />
            <BonusButton name="Priya" bonus={-10} onClick={() => {}} />
          </div>
          <Tally label="Tricks counted" value="3 of 3 ✓" over={false} />
          <Tally label="Tricks counted" value="4 of 3" over />
          <h4 className="log-title" style={{ margin: 0 }}>Round 3 <span className="log-title-note">· 3 cards</span></h4>
          <button type="button" className="link muted back-link">‹ Back to bids</button>
        </div>
        <InProgressCard game={live} module={skullKingModule} players={players} onAbandon={() => {}} />
      </div>

      <h3>Small pieces</h3>
      <div className="ds-row">
        {players.map((p) => <span key={p.id} className="dot" style={{ background: p.color ?? undefined }} />)}
        <span className="dot big" style={{ background: player(3).color ?? undefined }} />
        <span className="tag">Highest score wins</span>
        <span className="username">dev</span>
        <span className="neg">−20</span>
        <span className="error">Something went wrong</span>
        <ol className="stepper" aria-label="Steps" style={{ margin: 0 }}>
          {["Game", "Players", "Scores"].map((s, i) => (
            <li key={s} className={i === 0 ? "done" : i === 1 ? "current" : ""}>
              <span className="step-num">{i + 1}</span>
              <span className="step-label">{s}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Coverage() {
  // Lists any class from styles.css that this page doesn't show yet, so gaps are visible.
  const [missing, setMissing] = useState<string[] | null>(null);
  useEffect(() => {
    const used = new Set<string>();
    document.querySelectorAll("[class]").forEach((el) => el.classList.forEach((c) => used.add(c)));
    setMissing(classes.filter((c) => !used.has(c)));
  }, []);
  if (!missing) return null;
  return (
    <section id="coverage" className="ds-missing">
      <h2>Coverage</h2>
      <p className="ds-note muted">
        {classes.length} classes in <code>styles.css</code>; {classes.length - missing.length} are on this page.
        {missing.length > 0 && " Not shown here yet (mostly page layout):"}
      </p>
      <div>{missing.map((c) => <code key={c}>.{c}</code>)}</div>
    </section>
  );
}

export default function DesignSystem() {
  return (
    <main className="ds">
      <header className="ds-head">
        <h1>Ledger design system</h1>
        <p className="muted">
          Built live from the code: tokens from <code>tokens.css</code>, styles from <code>styles.css</code>, and the app's own components.
          Nothing on this page is hand-maintained. Rules for using it are in <code>docs/ui-guide.md</code>.
        </p>
        <nav className="ds-nav">
          <a className="pill" href="#tokens">Tokens</a>
          <a className="pill" href="#components">Components</a>
          <a className="pill" href="#coverage">Coverage</a>
        </nav>
      </header>
      <Tokens />
      <Components />
      <Coverage />
    </main>
  );
}
