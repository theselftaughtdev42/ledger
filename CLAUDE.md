# Ledger

Games night tracker: FastAPI + SQLite backend (`backend/`), React + Vite frontend (`frontend/`). The README covers setup. Run `make check` before you push, and `make e2e` too when you change a screen or what the API returns.

Built-in games that Keep score can score live are game modules: see `docs/adding-a-game.md`, and start one with `make game`.

## UI work: use the design system

The code is the source of truth for the UI. There is no Figma file, and the old wireframes are out of date.

- Read `docs/ui-guide.md` before changing any UI.
- To see every token and component, run `make design`. It opens `frontend/design-system.html` on the Vite dev server at http://localhost:5173/design-system.html. The page reads `tokens.css` and `styles.css` and renders the real components, so it never needs editing when tokens change. It's dev only and isn't in the production build. If you add a component, add an example to `frontend/src/design-system/DesignSystem.tsx`; its Coverage section lists the classes it doesn't show yet.
- Every colour, font size and weight, spacing, radius, border and shadow comes from a token in `frontend/src/tokens.css`. Never hard-code one. If no token fits, add one there with a comment.
- Reuse the component classes in `frontend/src/styles.css` before writing new ones.
- Player colours are owned by `backend/app/colors.py`. Change it and `tokens.css` together. A test checks that they match.
- UI pull requests include screenshots at phone (390px) and desktop (1280px) width, before and after when something changes visually.
