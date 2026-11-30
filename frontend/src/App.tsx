import { useEffect, useState } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { api, Me, setSignedOutHandler } from "./api";
import { MeContext } from "./me";
import Home from "./pages/Home";
import Admin from "./pages/Admin";
import Landing from "./pages/Landing";
import LogGamePage from "./pages/LogGamePage";

export default function App() {
  // undefined while we ask the server who is signed in; null means nobody.
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  useEffect(() => {
    setSignedOutHandler(() => setMe(null));
    api.me().then(setMe, () => setMe(null));
  }, []);

  async function logOut() {
    await api.logout().catch(() => {});
    setMe(null);
  }

  if (me === undefined) return null;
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
              Games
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
        <main className="content">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/log" element={<LogGamePage />} />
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
