import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, Play, Player } from "../../api";
import { colorFor } from "../../colors";
import WinnerScreen from "../../log/WinnerScreen";
import { useData } from "../../useData";
import { MODULES } from "../index";
import { clearLive, LiveGame, loadLive, pointsFor, saveLive, toSheet, totals } from "../live";
import type { Control } from "../types";
import { AbandonButton, BonusButton, BonusSheet, CountControl, Counter, RoundPips, ScoreRow, Standings, StandingsList, Tally } from "../ui/blocks";

/**
 * Scoring a game as you play, round by round and phase by phase, for any game
 * module. Saved on this device on every tap; posted as a normal result with the
 * round sheet when the game ends.
 */
export default function LiveScorer() {
  const players = useData(api.players);
  const navigate = useNavigate();
  const location = useLocation();
  const [game, setGame] = useState<LiveGame | null>(() => loadLive() ?? (location.state as LiveGame | null));
  const [stored, setStored] = useState(true);
  const [bonusFor, setBonusFor] = useState<{ player: Player; field: string } | null>(null);
  const [saved, setSaved] = useState<Play | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, [game?.current, game?.phase, saved]);

  if (saved) {
    return <WinnerScreen play={saved} players={players.data ?? []} headingRef={heading} onLogAnother={() => navigate("/log")} />;
  }
  if (players.error) return <p className="error">{players.error}</p>;
  const module = game ? MODULES[game.module] : undefined;
  if (!game || !module) {
    return (
      <div className="narrow">
        <div className="empty">
          <p>{game ? `This version of Ledger can't score ${game.gameName} any more.` : "There's no game being scored on this device."}</p>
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
  const m = module;

  function update(change: (g: LiveGame) => LiveGame) {
    const next = { ...change(g), savedAt: new Date().toISOString() };
    setGame(next);
    setStored(saveLive(next));
  }
  const setInput = (id: number, field: string, value: number) =>
    update((g) => ({
      ...g,
      rounds: g.rounds.map((r, i) => (i === g.current ? { ...r, inputs: { ...r.inputs, [id]: { ...r.inputs[id], [field]: value } } } : r)),
    }));

  const round = g.rounds[g.current];
  const phase = m.phases[g.phase];
  const lastPhase = g.phase === m.phases.length - 1;
  const lastRound = g.current === g.rounds.length - 1;
  const seated = g.playerIds.map((id) => all.find((p) => p.id === id) ?? { id, name: "Unknown player", color: null });
  const title = m.heading(round);
  // The rules only hold the round up once its last phase is entered.
  const problem = lastPhase ? m.checkRound(round.meta, round.inputs) : null;
  const tally = phase.tally?.(round, g.playerIds);
  const before = g.current ? g.rounds[g.current - 1] : undefined;

  async function finishGame() {
    if (saving) return;
    setSaving(true);
    setError(null);
    const t = totals(m, g);
    try {
      const play = await api.addPlay({
        game_id: g.gameId,
        played_on: g.playedOn,
        results: g.playerIds.map((id) => ({ player_id: id, score: t[id] })),
        sheet: toSheet(m, g),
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
    if (!lastPhase) return update((g) => ({ ...g, phase: g.phase + 1 }));
    if (problem) return;
    if (lastRound) return void finishGame();
    update((g) => ({ ...g, current: g.current + 1, phase: 0 }));
  }

  const back = () =>
    update((g) => (g.phase > 0 ? { ...g, phase: g.phase - 1 } : { ...g, current: g.current - 1, phase: m.phases.length - 1 }));

  function control(c: Control, p: Player) {
    const value = round.inputs[p.id][c.field] ?? 0;
    if (c.kind === "bonus") return <BonusButton key={c.field} name={p.name} bonus={value} onClick={() => setBonusFor({ player: p, field: c.field })} />;
    const range = m.inputs.find((f) => f.name === c.field);
    return (
      <CountControl key={c.field} label={c.label(round, p.id)}>
        <Counter label={`${p.name}'s ${c.noun}`} value={value} min={range?.min ?? 0} max={c.max(round.meta)} onChange={(v) => setInput(p.id, c.field, v)} />
      </CountControl>
    );
  }

  return (
    <div className="log-flow">
      <div className="log-body">
        <section className="log-main">
          <div className="log-top">
            <Link to="/" className="link">
              ‹ Pause
            </Link>
            <RoundPips count={g.rounds.length} current={g.current} />
          </div>
          <h1 className="log-title" ref={heading} tabIndex={-1}>
            {title.title} {title.note && <span className="log-title-note">· {title.note}</span>}
          </h1>
          <p className="muted log-sub">
            {g.gameName} · {g.current + 1} of {g.rounds.length} · {phase.doing}
          </p>

          <form className="log-step" onSubmit={next}>
            <Standings className="only-phone" rules={m} game={g} players={all} upTo={g.current} />
            {m.phases.length > 1 && (
              <div className="tabs" role="tablist" aria-label="This round">
                {m.phases.map((ph, i) => (
                  <button key={ph.name} type="button" role="tab" className="pill" aria-selected={g.phase === i} onClick={() => g.phase !== i && update((g) => ({ ...g, phase: i }))}>
                    {i + 1} · {ph.name}
                  </button>
                ))}
              </div>
            )}

            <div className="stack-8">
              {seated.map((p) => (
                <ScoreRow key={p.id} name={p.name} color={colorFor(p.id, all)} points={pointsFor(m, round, p.id)} oneLine={!phase.showPoints}>
                  {phase.controls.map((c) => control(c, p))}
                </ScoreRow>
              ))}
            </div>

            {tally && <Tally {...tally} />}
            <p className="muted small">{phase.hint(round, problem)}</p>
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
              <button type="submit" className="btn btn-primary btn-block" disabled={saving || !!problem}>
                {!lastPhase ? phase.done ?? "Next" : lastRound ? (saving ? "Saving…" : "Finish and save the game") : `Finish ${round.label.toLowerCase()}`}
              </button>
              {(g.phase > 0 || g.current > 0) && (
                <button type="button" className="link muted back-link" onClick={back}>
                  ‹ Back to {g.phase > 0 ? m.phases[g.phase - 1].name.toLowerCase() : before!.label.toLowerCase()}
                </button>
              )}
            </div>
          </form>
        </section>

        <aside className="live-side only-desktop" aria-label="Standings">
          <section className="card stat-tile">
            <div className="card-head">
              <h2 className="card-title">Standings</h2>
              <span className="muted small">{before ? `after ${before.label.toLowerCase()}` : `before ${g.rounds[0].label.toLowerCase()}`}</span>
            </div>
            <StandingsList rules={m} game={g} players={all} upTo={g.current} />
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
          player={bonusFor.player}
          round={round.label}
          value={round.inputs[bonusFor.player.id][bonusFor.field] ?? 0}
          onClose={() => setBonusFor(null)}
          onSave={(v) => {
            setInput(bonusFor.player.id, bonusFor.field, v);
            setBonusFor(null);
          }}
        />
      )}
    </div>
  );
}
