import { Link } from "react-router-dom";
import { api } from "../api";
import PlayCard from "../components/PlayCard";
import { useData } from "../useData";

export default function Home() {
  const plays = useData(api.plays);
  const players = useData(api.players);
  const error = plays.error || players.error;

  async function remove(id: number) {
    await api.deletePlay(id);
    plays.reload();
  }

  return (
    <div className="home">
      <div className="section-head">
        <h1 className="section-title">Results</h1>
        <Link to="/log" className="btn btn-primary only-desktop">
          + Log a game
        </Link>
      </div>
      {error && <p className="error">{error}</p>}
      {plays.data && players.data && (
        plays.data.length ? (
          <div className="cards">
            {plays.data.map((p) => (
              <PlayCard key={p.id} play={p} players={players.data!} onDelete={() => remove(p.id)} />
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
