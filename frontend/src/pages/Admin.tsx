import { FormEvent, useState } from "react";
import { api, Game, Player, PlayerColor, ScoringType } from "../api";
import { colorFor } from "../colors";
import { useData } from "../useData";
import { useSheet } from "../useSheet";

export default function Admin() {
  const [tab, setTab] = useState<"players" | "games">("players");
  const players = useData(api.players);
  const games = useData(api.games);
  const scoringTypes = useData(api.scoringTypes);

  return (
    <div className="admin">
      <h1 className="section-title only-phone">Admin</h1>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "players"} className="pill" onClick={() => setTab("players")}>
          Players{players.data ? ` · ${players.data.length}` : ""}
        </button>
        <button role="tab" aria-selected={tab === "games"} className="pill" onClick={() => setTab("games")}>
          Games{games.data ? ` · ${games.data.length}` : ""}
        </button>
      </div>
      {tab === "players" && players.data && <Players players={players.data} reload={players.reload} />}
      {tab === "games" && games.data && scoringTypes.data && (
        <Games games={games.data} types={scoringTypes.data} reload={games.reload} />
      )}
      {(players.error || games.error) && <p className="error">{players.error || games.error}</p>}
    </div>
  );
}

function AddForm({ placeholder, label, onAdd }: { placeholder: string; label: string; onAdd: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await onAdd(name.trim());
      setName("");
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form className="add-form" onSubmit={submit}>
      <input id={`add-${label}`} aria-label={placeholder} placeholder={placeholder} value={name} onChange={(e) => setName(e.target.value)} />
      <button type="submit" className="btn btn-green">
        Add {label}
      </button>
      {error && <p className="error full">{error}</p>}
    </form>
  );
}

function Players({ players, reload }: { players: Player[]; reload: () => void }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [coloring, setColoring] = useState<Player | null>(null);
  const palette = useData(api.playerColors);

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      setError(null);
      setEditing(null);
      setConfirming(null);
      reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="stack-12">
      <AddForm placeholder="New player name" label="player" onAdd={async (n) => { await api.addPlayer(n); reload(); }} />
      {error && <p className="error">{error}</p>}
      {palette.error && <p className="error">Couldn't load the colours, so they can't be changed right now: {palette.error}</p>}
      {!players.length && <p className="muted">No players yet. Add the six of you above.</p>}
      <div className="grid-list">
        {players.map((p) => (
          <div key={p.id} className="list-row">
            <button
              type="button"
              className="swatch-button"
              aria-label={`Change ${p.name}'s colour`}
              disabled={!palette.data}
              title={palette.error ? `Colours unavailable: ${palette.error}` : "Change colour"}
              onClick={() => setColoring(p)}
            >
              <span className="dot big" style={{ background: colorFor(p.id, players) }} />
            </button>
            {editing === p.id ? (
              <form className="inline-edit" onSubmit={(e) => { e.preventDefault(); run(() => api.updatePlayer(p.id, { name: draft })); }}>
                <input id={`edit-${p.id}`} aria-label="Player name" value={draft} autoFocus onChange={(e) => setDraft(e.target.value)} />
                <button type="submit" className="link">Save</button>
                <button type="button" className="link muted" onClick={() => setEditing(null)}>Cancel</button>
              </form>
            ) : confirming === p.id ? (
              <>
                <span className="grow small">Delete {p.name}?</span>
                <button className="link danger" onClick={() => run(() => api.deletePlayer(p.id))}>Yes, delete</button>
                <button className="link muted" onClick={() => setConfirming(null)}>No</button>
              </>
            ) : (
              <>
                <span className="grow name">{p.name}</span>
                <button className="link" onClick={() => { setEditing(p.id); setDraft(p.name); }}>Edit</button>
                <button className="link danger" onClick={() => setConfirming(p.id)}>Delete</button>
              </>
            )}
          </div>
        ))}
      </div>
      {coloring && palette.data && (
        <ColorSheet
          player={coloring}
          players={players}
          palette={palette.data}
          onClose={() => setColoring(null)}
          onDone={() => { setColoring(null); reload(); }}
          onConflict={reload}
        />
      )}
    </div>
  );
}

function ColorSheet({ player, players, palette, onClose, onDone, onConflict }: {
  player: Player;
  players: Player[];
  palette: PlayerColor[];
  onClose: () => void;
  onDone: () => void;
  onConflict: () => void;
}) {
  const [color, setColor] = useState(player.color);
  const [error, setError] = useState<string | null>(null);
  const ref = useSheet(onClose);
  const owner = (hex: string) => players.find((p) => p.id !== player.id && p.color === hex);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!color || color === player.color) return onClose();
    try {
      await api.updatePlayer(player.id, { color });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      onConflict(); // refresh who has which colour
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form ref={ref} className="sheet" role="dialog" aria-modal="true" aria-label={`${player.name}'s colour`} onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h2 className="panel-title">{player.name}'s colour</h2>
        <fieldset>
          <legend className="field-label">Pick a colour. Each player has their own.</legend>
          <div className="swatch-grid">
            {palette.map((c) => {
              const takenBy = owner(c.hex);
              return (
                <label key={c.hex} className={`swatch ${color === c.hex ? "selected" : ""} ${takenBy ? "taken" : ""}`}>
                  <input type="radio" name="color" value={c.hex} checked={color === c.hex} disabled={!!takenBy}
                    aria-label={takenBy ? `${c.name}, taken by ${takenBy.name}` : c.name}
                    onChange={() => { setColor(c.hex); setError(null); }}
                  />
                  <span className="swatch-chip" style={{ background: c.hex }} aria-hidden="true">
                    {color === c.hex && (
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    )}
                  </span>
                  <span className="swatch-name" aria-hidden="true">{takenBy ? takenBy.name : c.name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="tile player-tile swatch-preview" style={{ background: color ?? undefined }}>{player.name}</div>
        {error && <p className="error">{error}</p>}
        <div className="sheet-actions">
          <span className="grow" />
          <button type="button" className="link muted" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">Save</button>
        </div>
      </form>
    </div>
  );
}

function Games({ games, types, reload }: { games: Game[]; types: ScoringType[]; reload: () => void }) {
  // A game to edit, "new" for the Add game sheet, or null when closed.
  const [editing, setEditing] = useState<Game | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const label = (key: string) => types.find((t) => t.key === key)?.label ?? key;

  async function toggle(g: Game) {
    try {
      await api.switchGame(g.id, !g.enabled);
      setError(null);
      reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="stack-12">
      <div>
        <button type="button" className="btn btn-green" onClick={() => setEditing("new")}>Add game</button>
      </div>
      <p className="muted small">Built-in games come with Ledger and can be scored round by round with Keep score. Turn one off to hide it; its results stay.</p>
      {error && <p className="error">{error}</p>}
      {!games.length && <p className="muted">No games yet. Tap Add game to add one.</p>}
      <div className="grid-list">
        {games.map((g) => (
          <div key={g.id} className="list-row">
            <span className="grow stack-4">
              <span className="name">{g.name}</span>
              <span className="tags">
                <span className="tag">{label(g.scoring_type)}</span>
                {g.keeps_score && <span className="tag">Built in</span>}
                {!g.enabled && <span className="tag">Off</span>}
              </span>
            </span>
            {g.keeps_score && (
              <button className="link" aria-label={`${g.enabled ? "Turn off" : "Turn on"} ${g.name}`} onClick={() => toggle(g)}>
                {g.enabled ? "Turn off" : "Turn on"}
              </button>
            )}
            <button className="link" onClick={() => setEditing(g)}>Edit</button>
          </div>
        ))}
      </div>
      {editing && <GameSheet game={editing === "new" ? null : editing} types={types} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload(); }} />}
    </div>
  );
}

// Edits a game, or adds one when game is null. Nothing is saved until Save.
function GameSheet({ game, types, onClose, onDone }: { game: Game | null; types: ScoringType[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(game?.name ?? "");
  const [type, setType] = useState(game?.scoring_type ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useSheet(onClose);
  const title = game ? "Edit game" : "Add game";
  // A built-in game keeps its scoring type and can't be deleted (turn it off instead).
  const builtIn = !!game?.keeps_score;
  const canSave = !!name.trim() && !!type;

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSave) return;
          run(() => (game ? api.updateGame(game.id, name.trim(), type) : api.addGame(name.trim(), type)));
        }}
      >
        <h2 className="panel-title">{title}</h2>
        <label className="field">
          <span>Name</span>
          <input id="game-name" required placeholder={game ? undefined : "e.g. Skull King"} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset className="stack-8">
          <legend className="field-label">How is it scored?</legend>
          {builtIn && <p className="muted small">{game.name} is built into Ledger, so how it's scored is fixed.</p>}
          {types.filter((t) => !builtIn || t.key === game.scoring_type).map((t) => (
            <label key={t.key} className={`choice ${type === t.key ? "selected" : ""}`}>
              <input type="radio" name="scoring" value={t.key} checked={type === t.key} onChange={() => setType(t.key)} />
              <span className="stack-4">
                <strong>{t.label}</strong>
                <span className="small">{t.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {error && <p className="error">{error}</p>}
        <div className="sheet-actions">
          {game && !builtIn && (confirmDelete ? (
            <>
              <button type="button" className="btn btn-danger" onClick={() => run(() => api.deleteGame(game.id))}>Yes, delete</button>
              <button type="button" className="link muted" onClick={() => setConfirmDelete(false)}>No</button>
            </>
          ) : (
            <button type="button" className="btn btn-outline-danger" onClick={() => setConfirmDelete(true)}>Delete</button>
          ))}
          <span className="grow" />
          <button type="button" className="link muted" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!canSave}>Save</button>
        </div>
      </form>
    </div>
  );
}
