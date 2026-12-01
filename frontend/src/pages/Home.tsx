import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import PlayCard from "../components/PlayCard";
import { useMe } from "../me";
import { useData } from "../useData";

export default function Home() {
  const plays = useData(api.plays);
  const players = useData(api.players);
  const { is_admin } = useMe();
  const error = plays.error || players.error;

  const [removeError, setRemoveError] = useState<string | null>(null);

  async function remove(id: number) {
    setRemoveError(null);
    try {
      await api.deletePlay(id);
      plays.reload();
    } catch (e) {
      setRemoveError((e as Error).message);
    }
  }

  return (
    <div className="home">
      <div className="section-head">
        <h1 className="section-title">Results</h1>
        <Link to="/log" className="btn btn-primary only-desktop">
          + Log a game
        </Link>
      </div>
      {(error || removeError) && <p className="error">{error || removeError}</p>}
      {plays.data && players.data && (
        plays.data.length ? (
          <div className="cards">
            {plays.data.map((p) => (
              <PlayCard
                key={p.id}
                play={p}
                players={players.data!}
                onDelete={is_admin ? () => remove(p.id) : undefined}
              />
            ))}
          </div>
        ) : (
          <div className="empty">
            <p>No games logged yet. Log your first one and it will show up here.</p>
          </div>
        )
      )}
      <div className="log-fab only-phone">
        <Link to="/log" className="btn btn-primary btn-block">
          + Log a game
        </Link>
      </div>
    </div>
  );
}
