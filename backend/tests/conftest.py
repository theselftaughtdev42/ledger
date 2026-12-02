import os

# Tests must not depend on the shell: drop any Ledger settings a developer
# exported (e.g. to try real sign-in), and keep the engine off the real database.
for key in [k for k in os.environ if k.startswith("LEDGER_")]:
    del os.environ[key]
os.environ["LEDGER_DATABASE_URL"] = "sqlite://"
