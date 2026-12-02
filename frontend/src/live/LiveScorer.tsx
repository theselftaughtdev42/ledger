import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, Play, Player } from "../api";
import { colorFor } from "../colors";
import { Crown } from "../components/PlayCard";
import WinnerScreen from "../log/WinnerScreen";
import { useData } from "../useData";
import { useSheet } from "../useSheet";
import { clearLive, LiveGame, loadLive, pointsFor, ranked, roundsForServer, saveLive, totals } from "./skullKing";

const fmt = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n));
const signed = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);

/** Scoring Skull King as you play: bids, then tricks, round by round. Saved on this device on every tap. */
export default function LiveScorer() {
  const players = useData(api.players);
  const navigate = useNavigate();
  const location = useLocation();
  const [game, setGame] = useState<LiveGame | null>(() => loadLive() ?? (location.state as LiveGame | null));
  const [stored, setStored] = useState(true);
  const [bonusFor, setBonusFor] = useState<Player | null>(null);
  const [saved, setSaved] = useState<Play | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, [game?.current, game?.phase, saved]);

  if (saved) {
    return (
      <WinnerScreen
        play={saved}
        players={players.data ?? []}
        headingRef={heading}
        onLogAnother={() => navigate("/log")}
      />
    );
  }
  if (players.error) return <p className="error">{players.error}</p>;
  if (!game) {
    return (
      <div className="narrow">
        <div className="empty">
          <p>There's no game being scored on this device.</p>
          <Link to="/keep-score" className="btn btn-primary">
            Keep score
          </Link>
        </div>
      </div>
    );
  }
  if (!players.data) return null;
  const all = players.data;
  const g = game;

  function update(change: (g: LiveGame) => LiveGame) {
    const next = { ...change(g), savedAt: new Date().toISOString() };
    setGame(next);
    setStored(saveLive(next));
  }
  const setIn = (field: "bids" | "tricks" | "bonus", id: number, value: number) =>
    update((g) => ({
      ...g,
      rounds: g.rounds.map((r, i) => (i === g.current ? { ...r, [field]: { ...r[field], [id]: value } } : r)),
    }));

  const round = g.rounds[g.current];
  const last = g.current === g.rounds.length - 1;
  const seated = g.playerIds.map((id) => all.find((p) => p.id === id) ?? { id, name: "Unknown player", color: null });
  const before = totals(g, g.current);
  const field = g.phase === "bids" ? "bids" : "tricks";
  const trickSum = g.playerIds.reduce((s, id) => s + (round.tricks[id] ?? 0), 0);
  const tooMany = g.phase === "tricks" && trickSum > round.cards;

  async function finishGame() {
    if (saving) return;
    setSaving(true);
    setError(null);
    const t = totals(g);
    try {
      const play = await api.addPlay({
        game_id: g.gameId,
        played_on: g.playedOn,
        results: g.playerIds.map((id) => ({ player_id: id, score: t[id] })),
        rounds: roundsForServer(g),
        live_id: g.id,
      });
      clearLive();
      setSaved(play);
    } catch (e) {
      setError(`${(e as Error).message}. Your scores are safe on this device, so try again when you're back online.`);
    } finally {
      setSaving(false);
    }
  }

  function next(e: FormEvent) {
    e.preventDefault();
    if (g.phase === "bids") return update((g) => ({ ...g, phase: "tricks" }));
    if (tooMany) return;
    if (last) return void finishGame();
    update((g) => ({ ...g, current: g.current + 1, phase: "bids" }));
  }

  const back = () =>
    update((g) => (g.phase === "tricks" ? { ...g, phase: "bids" } : { ...g, current: g.current - 1, phase: "tricks" }));

  return (
    <div className="log-flow">
      <div className="log-body">
        <section className="log-main">
          <div className="log-top">
            <Link to="/" className="link">
              ‹ Pause
            </Link>
            <ol className="round-pips" aria-label={`Round ${g.current + 1} of ${g.rounds.length}`}>
              {g.rounds.map((r, i) => (
                <li key={r.cards} className={i < g.current ? "done" : i === g.current ? "current" : ""} />
              ))}
            </ol>
          </div>
          <h1 className="log-title" ref={heading} tabIndex={-1}>
            Round {round.cards} <span className="log-title-note">· {round.cards} card{round.cards === 1 ? "" : "s"}</span>
          </h1>
          <p className="muted log-sub">
            {g.gameName} · {g.current + 1} of {g.rounds.length} · {g.phase === "bids" ? "everyone bids" : "count the tricks"}
          </p>

          <form className="log-step" onSubmit={next}>
            <Standings className="only-phone" game={g} players={all} upTo={g.current} />
            <div className="tabs" role="tablist" aria-label="This round">
              <button type="button" role="tab" className="pill" aria-selected={g.phase === "bids"} onClick={() => g.phase !== "bids" && update((g) => ({ ...g, phase: "bids" }))}>
                1 · Bids
              </button>
              <button type="button" role="tab" className="pill" aria-selected={g.phase === "tricks"} onClick={() => g.phase !== "tricks" && update((g) => ({ ...g, phase: "tricks" }))}>
                2 · Tricks won
              </button>
            </div>

            <div className="stack-8">
              {seated.map((p) => {
                const value = round[field][p.id] ?? 0;
                const bonus = round.bonus[p.id] ?? 0;
                const pts = pointsFor(round, p.id);
                return (
                  <ScoreRow key={p.id} name={p.name} color={colorFor(p.id, all)} points={pts} oneLine={g.phase === "bids"}>
                    {g.phase === "tricks" && <BonusButton name={p.name} bonus={bonus} onClick={() => setBonusFor(p)} />}
                    <span className="score-row-count">
                      <span className="counter-label">{g.phase === "bids" ? "Bid" : `Tricks · bid ${round.bids[p.id] ?? 0}`}</span>
                      <Counter
                        label={`${p.name}'s ${g.phase === "bids" ? "bid" : "tricks"}`}
                        value={value}
                        max={round.cards}
                        onChange={(v) => setIn(field, p.id, v)}
                      />
                    </span>
                  </ScoreRow>
                );
              })}
            </div>

            {g.phase === "tricks" && (
              <div className={`tricks-check ${tooMany ? "over" : ""}`} role="status">
                <span>Tricks counted</span>
                <span>
                  {trickSum} of {round.cards}
                  {trickSum === round.cards && " ✓"}
                </span>
              </div>
            )}
            <p className="muted small">
              {g.phase === "bids"
                ? "Set everyone's bid, then count the tricks once the round is played."
                : tooMany
                  ? `That's more tricks than the ${round.cards} dealt. Check the counts.`
                  : "Tap ± Bonus to add a bonus or penalty: any number, plus or minus. It always counts."}
            </p>
            {!stored && (
              <p className="error" role="alert">
                This browser won't let Ledger keep the scores, so don't close this page until the game is saved.
              </p>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="log-actions">
              <button type="submit" className="btn btn-primary btn-block" disabled={saving || tooMany}>
                {g.phase === "bids" ? "Bids are in" : last ? (saving ? "Saving…" : "Finish and save the game") : `Finish round ${round.cards}`}
              </button>
              {(g.phase === "tricks" || g.current > 0) && (
                <button type="button" className="link muted back-link" onClick={back}>
                  ‹ Back to {g.phase === "tricks" ? "bids" : `round ${g.rounds[g.current - 1].cards}`}
                </button>
              )}
            </div>
          </form>
        </section>

        <aside className="live-side only-desktop" aria-label="Standings">
          <section className="card stat-tile">
            <div className="card-head">
              <h2 className="card-title">Standings</h2>
              <span className="muted small">{g.current ? `after round ${g.rounds[g.current - 1].cards}` : "before round 1"}</span>
            </div>
            <ol className="scores">
              {ranked(g, before).map(({ id, total, lead }) => (
                <li key={id} className={lead ? "win" : ""}>
                  <span className="dot" style={{ background: colorFor(id, all) }} />
                  <span className="grow name">
                    {all.find((p) => p.id === id)?.name}
                    {lead && <Crown />}
                  </span>
                  <span className={total < 0 ? "neg" : ""}>{fmt(total)}</span>
                </li>
              ))}
            </ol>
            <div className="card-foot">
              <AbandonButton
                onAbandon={() => {
                  clearLive();
                  navigate("/");
                }}
              />
            </div>
          </section>
        </aside>
      </div>
      {bonusFor && (
        <BonusSheet
          player={bonusFor}
          round={round.cards}
          value={round.bonus[bonusFor.id] ?? 0}
          onClose={() => setBonusFor(null)}
          onSave={(v) => {
            setIn("bonus", bonusFor.id, v);
            setBonusFor(null);
          }}
        />
      )}
    </div>
  );
}

/** The running totals as a row of chips (phone), leader in gold. */
export function Standings({ game, players, upTo, className = "" }: { game: LiveGame; players: Player[]; upTo: number; className?: string }) {
  return (
    <ol className={`standings ${className}`} aria-label="Standings">
      {ranked(game, totals(game, upTo)).map(({ id, total, lead }) => (
        <li key={id} className={`stand ${lead ? "win" : ""}`}>
          <span className="dot" style={{ background: colorFor(id, players) }} />
          {players.find((p) => p.id === id)?.name}
          {lead && <Crown />}
          <span className={total < 0 ? "neg" : ""}>{fmt(total)}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * One player in a round: their colour as a stripe down the left, their name and
 * this round's points on top, and the controls (children) on a second line.
 */
export function ScoreRow({ name, color, points, oneLine = false, children }: { name: string; color: string; points?: number; oneLine?: boolean; children: ReactNode }) {
  const nameEl = <span className="score-row-name">{name}</span>;
  return (
    <div className="score-row">
      <span className="score-row-stripe" style={{ background: color }} aria-hidden="true" />
      <div className="score-row-body">
        {oneLine ? (
          <div className="score-row-line">
            {nameEl}
            {children}
          </div>
        ) : (
          <>
            <div className="score-row-line">
              {nameEl}
              {points !== undefined && <span className={`score-row-points ${points < 0 ? "neg" : ""}`}>{signed(points)}</span>}
            </div>
            <div className="score-row-line">{children}</div>
          </>
        )}
      </div>
    </div>
  );
}

/** Opens the bonus sheet. Once a bonus is set it shows it: green for a bonus, red for a penalty. */
export function BonusButton({ name, bonus, onClick }: { name: string; bonus: number; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`bonus-btn ${bonus > 0 ? "plus" : bonus < 0 ? "minus" : ""}`}
      aria-label={bonus ? `${name}'s bonus: ${signed(bonus)}. Change it` : `Add a bonus or penalty for ${name}`}
      onClick={onClick}
    >
      {bonus ? `${signed(bonus)} bonus` : "± Bonus"}
    </button>
  );
}

/** A − value + stepper: big targets for counting bids and tricks at the table. */
export function Counter({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="counter" role="group" aria-label={label}>
      <button type="button" aria-label="One less" disabled={value <= 0} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label="One more" disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

export function AbandonButton({ onAbandon }: { onAbandon: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return confirming ? (
    <span className="confirm">
      <button type="button" className="btn btn-danger" onClick={onAbandon}>
        Yes, abandon
      </button>
      <button type="button" className="link muted" onClick={() => setConfirming(false)}>
        No
      </button>
    </span>
  ) : (
    <button type="button" className="link danger" onClick={() => setConfirming(true)}>
      Abandon game
    </button>
  );
}

function BonusSheet({ player, round, value, onClose, onSave }: { player: Player; round: number; value: number; onClose: () => void; onSave: (v: number) => void }) {
  const [text, setText] = useState(value ? String(value) : "");
  const ref = useSheet(onClose);
  const ok = /^-?\d{1,4}$/.test(text.trim()) || text.trim() === "";
  const flip = () => setText((v) => (v.startsWith("-") ? v.slice(1) : `-${v}`));
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`Bonus for ${player.name}`}
        ref={ref}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onSave(text.trim() ? Number(text) : 0);
        }}
      >
        <h2 className="panel-title">{player.name}'s bonus</h2>
        <p className="muted small">Round {round}. Type any number, plus or minus. It's added to the round, whatever happened.</p>
        <div className="player-row">
          <label htmlFor="bonus" className="grow">
            Bonus points
          </label>
          <button type="button" className="sign-toggle" aria-label="Negative (a penalty)" aria-pressed={text.startsWith("-")} onClick={flip}>
            ±
          </button>
          <input
            id="bonus"
            className={`score-input big ${text.startsWith("-") ? "neg" : ""}`}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            value={text}
            onChange={(e) => setText(e.target.value.replace(/[^0-9-]/g, "").replace(/(?!^)-/g, ""))}
          />
        </div>
        {!ok && <p className="error">Type a whole number up to 9999.</p>}
        <div className="sheet-actions">
          {value !== 0 && (
            <button type="button" className="link danger" onClick={() => onSave(0)}>
              Remove bonus
            </button>
          )}
          <span className="grow" />
          <button type="button" className="link muted" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!ok}>
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
