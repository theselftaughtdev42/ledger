export default function Landing() {
  const failed = new URLSearchParams(window.location.search).get("signin") === "failed";

  return (
    <main className="landing">
      <div className="landing-card">
        <img src="/logo.svg" alt="" width="96" height="96" />
        <h1 className="landing-title">Welcome to ledger</h1>
        <p className="muted">Games night scores: who played, what you played, and who won.</p>
        {failed && <p className="error">That sign-in didn't work. Give it another go.</p>}
        {/* A full page load, so the server can send you to the sign-in provider. */}
        <a href="/api/auth/login" className="btn btn-primary btn-block">
          Log in
        </a>
      </div>
    </main>
  );
}
