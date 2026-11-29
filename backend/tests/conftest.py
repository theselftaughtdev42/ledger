import os

# Keep the app's default engine off the real database file during tests.
os.environ.setdefault("LEDGER_DATABASE_URL", "sqlite://")
