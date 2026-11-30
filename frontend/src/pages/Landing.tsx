export default function Landing() {
  const signin = new URLSearchParams(window.location.search).get("signin");

  return (
    <main className="landing">
      <div className="landing-card">
        <img src="/logo.svg" alt="" width="96" height="96" />
        <h1 className="landing-title">Welcome to ledger</h1>
        <p className="muted">Games night scores: who played, what you played, and who won.</p>
        {signin === "failed" && <p className="error">That sign-in didn't work. Give it another go.</p>}
        {signin === "unavailable" && <p className="error">Sign-in isn't set up on this server yet.</p>}
        {/* A full page load, so the server can send you to the sign-in provider. */}
        <a href="/api/auth/login" className="btn btn-primary btn-block">
          Log in
        </a>
      </div>
    </main>
  );
}
