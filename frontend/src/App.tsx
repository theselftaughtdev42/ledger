import { useEffect, useState } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { api, Me, setSignedOutHandler } from "./api";
import { MeContext } from "./me";
import Home from "./pages/Home";
import Admin from "./pages/Admin";
import Stats from "./pages/Stats";
import Landing from "./pages/Landing";
import LogFlow from "./log/LogFlow";
import KeepScore from "./games/shell/KeepScore";
import LiveScorer from "./games/shell/LiveScorer";

export default function App() {
  // undefined while we ask the server who is signed in; null means nobody.
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSignedOutHandler(() => setMe(null));
    api.me().then(setMe, (e) => {
      // 401 already showed the landing page; anything else is the server being unwell.
      if (e.status !== 401) setError("Ledger can't reach its server right now. Try again in a moment.");
    });
  }, []);

  async function logOut() {
    try {
      await api.logout();
      setMe(null);
    } catch {
      setError("Couldn't log out. Try again.");
    }
  }

  if (me === undefined) return error ? <p className="error landing">{error}</p> : null;
  if (me === null) return <Landing />;

  return (
    <MeContext.Provider value={me}>
      <div className="app">
        <header className="topbar">
          <NavLink to="/" className="brand">
            <img src="/logo.svg" alt="" width="44" height="44" />
            ledger
          </NavLink>
          <nav className="nav">
            <NavLink to="/" end className="pill">
              Results
            </NavLink>
            <NavLink to="/stats" className="pill">
              Stats
            </NavLink>
            {me.is_admin && (
              <NavLink to="/admin" className="pill">
                Admin
              </NavLink>
            )}
          </nav>
          <div className="account">
            <span className="username" title="Signed in">{me.username}</span>
            <button className="link muted" onClick={logOut}>
              Log out
            </button>
          </div>
        </header>
        {error && <p className="error">{error}</p>}
      <main className="content">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/log" element={<LogFlow />} />
            <Route path="/keep-score" element={<KeepScore />} />
            <Route path="/keep-score/live" element={<LiveScorer />} />
            <Route path="/stats" element={<Stats />} />
            <Route
              path="/admin"
              element={me.is_admin ? <Admin /> : <p className="muted">Only admins can use Admin.</p>}
            />
            <Route path="*" element={<p className="muted">That page doesn't exist.</p>} />
          </Routes>
        </main>
      </div>
    </MeContext.Provider>
  );
}
