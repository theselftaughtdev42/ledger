import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import LogGameForm from "../components/LogGameForm";
import { useData } from "../useData";

export default function LogGamePage() {
  const players = useData(api.players);
  const games = useData(api.games);
  const navigate = useNavigate();

  return (
    <div className="narrow">
      <div className="section-head">
        <Link to="/" className="link">
          ‹ Cancel
        </Link>
        <h1 className="section-title">Log game</h1>
        <span className="spacer" />
      </div>
      {(players.error || games.error) && <p className="error">{players.error || games.error}</p>}
      {players.data && games.data && (
        <LogGameForm players={players.data} games={games.data} onSaved={() => navigate("/")} />
      )}
    </div>
  );
}
