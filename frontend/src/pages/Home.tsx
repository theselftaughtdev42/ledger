import { Link } from "react-router-dom";
import { api } from "../api";
import LogGameForm from "../components/LogGameForm";
import PlayCard from "../components/PlayCard";
import { useData } from "../useData";

export default function Home() {
  const plays = useData(api.plays);
  const players = useData(api.players);
  const games = useData(api.games);
  const error = plays.error || players.error || games.error;

  async function remove(id: number) {
    await api.deletePlay(id);
    plays.reload();
  }

  return (
    <div className="home">
      <section className="feed">
        <div className="section-head">
          <h1 className="section-title">Recent games</h1>
          <Link to="/log" className="btn btn-primary only-phone">
            + Log game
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
              <p>No games logged yet. Your first Skull King night will show up here.</p>
            </div>
          )
        )}
      </section>
      <aside className="side-panel only-desktop card">
        <h2 className="panel-title">Log a game</h2>
        {players.data && games.data && (
          <LogGameForm players={players.data} games={games.data} onSaved={plays.reload} />
        )}
      </aside>
    </div>
  );
}
