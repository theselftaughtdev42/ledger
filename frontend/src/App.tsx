import { NavLink, Route, Routes } from "react-router-dom";
import Home from "./pages/Home";
import Admin from "./pages/Admin";
import LogGamePage from "./pages/LogGamePage";

export default function App() {
  return (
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
          <NavLink to="/admin" className="pill">
            Admin
          </NavLink>
        </nav>
      </header>
      <main className="content">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/log" element={<LogGamePage />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<p className="muted">That page doesn't exist.</p>} />
        </Routes>
      </main>
    </div>
  );
}
