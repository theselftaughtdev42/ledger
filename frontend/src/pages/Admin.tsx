import { FormEvent, useState } from "react";
import { api, Game, Player, ScoringType } from "../api";
import { colorFor } from "../colors";
import { useData } from "../useData";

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
      {!players.length && <p className="muted">No players yet. Add the six of you above.</p>}
      <div className="grid-list">
        {players.map((p) => (
          <div key={p.id} className="list-row">
            <span className="dot big" style={{ background: colorFor(p.id, players) }} />
            {editing === p.id ? (
              <form className="inline-edit" onSubmit={(e) => { e.preventDefault(); run(() => api.renamePlayer(p.id, draft)); }}>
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
    </div>
  );
}

function Games({ games, types, reload }: { games: Game[]; types: ScoringType[]; reload: () => void }) {
  const [editing, setEditing] = useState<Game | null>(null);
  const label = (key: string) => types.find((t) => t.key === key)?.label ?? key;

  return (
    <div className="stack-12">
      <AddForm placeholder="New game name" label="game" onAdd={async (n) => { await api.addGame(n, types[0].key); reload(); }} />
      {!games.length && <p className="muted">No games yet. Add Skull King above.</p>}
      <div className="grid-list">
        {games.map((g) => (
          <div key={g.id} className="list-row">
            <span className="grow stack-4">
              <span className="name">{g.name}</span>
              <span className="tag">{label(g.scoring_type)}</span>
            </span>
            <button className="link" onClick={() => setEditing(g)}>Edit</button>
          </div>
        ))}
      </div>
      {editing && <EditGameSheet game={editing} types={types} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload(); }} />}
    </div>
  );
}

function EditGameSheet({ game, types, onClose, onDone }: { game: Game; types: ScoringType[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(game.name);
  const [type, setType] = useState(game.scoring_type);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        aria-label="Edit game"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); run(() => api.updateGame(game.id, name, type)); }}
      >
        <h2 className="panel-title">Edit game</h2>
        <label className="field">
          <span>Name</span>
          <input id="game-name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset className="stack-8">
          <legend className="field-label">How is it scored?</legend>
          {types.map((t) => (
            <label key={t.key} className={`choice ${type === t.key ? "selected" : ""}`}>
              <input type="radio" name="scoring" value={t.key} checked={type === t.key} onChange={() => setType(t.key)} />
              <span className="stack-4">
                <strong>{t.label}</strong>
                <span className="small">{t.description}</span>
              </span>
            </label>
          ))}
          <div className="choice disabled">
            <span className="stack-4">
              <strong>Single winner</strong>
              <span className="small">Just pick who won. Coming later.</span>
            </span>
          </div>
        </fieldset>
        {error && <p className="error">{error}</p>}
        <div className="sheet-actions">
          {confirmDelete ? (
            <>
              <button type="button" className="btn btn-danger" onClick={() => run(() => api.deleteGame(game.id))}>Yes, delete</button>
              <button type="button" className="link muted" onClick={() => setConfirmDelete(false)}>No</button>
            </>
          ) : (
            <button type="button" className="btn btn-outline-danger" onClick={() => setConfirmDelete(true)}>Delete</button>
          )}
          <span className="grow" />
          <button type="button" className="link muted" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">Save</button>
        </div>
      </form>
    </div>
  );
}
