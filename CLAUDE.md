# Ledger

Games night tracker: FastAPI + SQLite backend (`backend/`), React + Vite frontend (`frontend/`). The README covers setup. Run `make check` before you push.

## UI work: use the design system

The code is the source of truth for the UI. There is no Figma file, and the old wireframes are out of date.

- Read `docs/ui-guide.md` before changing any UI.
- Every colour, font size and weight, spacing, radius, border and shadow comes from a token in `frontend/src/tokens.css`. Never hard-code one. If no token fits, add one there with a comment.
- Reuse the component classes in `frontend/src/styles.css` before writing new ones.
- Player colours are owned by `backend/app/colors.py`. Change it and `tokens.css` together. A test checks that they match.
- UI pull requests include screenshots at phone (390px) and desktop (1280px) width, before and after when something changes visually.
