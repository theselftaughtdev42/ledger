import { ReactNode, useState } from "react";
import type { Player } from "../../api";
import { colorFor } from "../../colors";
import { Crown } from "../../components/PlayCard";
import { useSheet } from "../../useSheet";
import { ranked, totals, type LiveGame } from "../live";
import type { Rules } from "../types";

/*
 * The shared blocks game modules build their screens from. Each one has an
 * example on the design system page (src/design-system/DesignSystem.tsx).
 */

export const fmt = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n));
export const signed = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);

/** The running totals as a row of chips (phone), leader in gold. */
export function Standings({ rules, game, players, upTo, className = "" }: { rules: Rules; game: LiveGame; players: Player[]; upTo: number; className?: string }) {
  return (
    <ol className={`standings ${className}`} aria-label="Standings">
      {ranked(game, totals(rules, game, upTo)).map(({ id, total, lead }) => (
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

/** The running totals as a list in a card (desktop, and the in-progress card). */
export function StandingsList({ rules, game, players, upTo }: { rules: Rules; game: LiveGame; players: Player[]; upTo: number }) {
  return (
    <ol className="scores">
      {ranked(game, totals(rules, game, upTo)).map(({ id, total, lead }) => (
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

/** A counter with its label, kept together on the right of a score row. */
export function CountControl({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="score-row-count">
      <span className="counter-label">{label}</span>
      {children}
    </span>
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

/** A − value + stepper: big targets for counting at the table. */
export function Counter({ label, value, min = 0, max, onChange }: { label: string; value: number; min?: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="counter" role="group" aria-label={label}>
      <button type="button" aria-label="One less" disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label="One more" disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

/** Shows how far through the rounds the game is: done in ink, the current one coral. */
export function RoundPips({ count, current }: { count: number; current: number }) {
  return (
    <ol className="round-pips" aria-label={`Round ${current + 1} of ${count}`}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className={i < current ? "done" : i === current ? "current" : ""} />
      ))}
    </ol>
  );
}

/** A tally under the rows, e.g. tricks counted. Red when it's over. */
export function Tally({ label, value, over }: { label: string; value: string; over: boolean }) {
  return (
    <div className={`tricks-check ${over ? "over" : ""}`} role="status">
      <span>{label}</span>
      <span>{value}</span>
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

/** Type a bonus or penalty: any whole number up to four digits, plus or minus. */
export function BonusSheet({ player, round, value, onClose, onSave }: { player: Player; round: string; value: number; onClose: () => void; onSave: (v: number) => void }) {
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
        <p className="muted small">{round}. Type any number, plus or minus. It's added to the round, whatever happened.</p>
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
