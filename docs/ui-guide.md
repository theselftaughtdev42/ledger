# Ledger UI guide

The code is the source of truth for Ledger's UI. There's no Figma file, and the old wireframes aren't kept up to date. This guide is for anyone changing the UI, people and coding agents alike. It gives the rules. The values live in the code:

- **`frontend/src/tokens.css`**: every design token, each with a comment saying what it's for. This is the only place values live. Read it alongside this guide.
- **`frontend/src/styles.css`**: the component classes described below.
- **`backend/app/colors.py`**: the player colour palette (see [Player colours](#player-colours)).

To see it all, run `make design`. It opens **`frontend/design-system.html`** on the Vite dev server (http://localhost:5173/design-system.html), without needing the API. That page reads `tokens.css` and `styles.css` when it loads and renders the app's real components with demo data, so it always matches the code. It's for local development only and isn't part of the production build.

The look is **Game box**: a lilac table, white cards with chunky ink outlines, hard offset shadows that are never blurred, one colour per player, and the winner in gold.

## Rules

1. **Never hard-code a value.** Colours, font sizes and weights, spacing, radii, borders and shadows always come from a token. If nothing fits, add a token to `tokens.css` with a one-line comment, then use it.
2. **Fixed component sizes stay next to the component.** For example the swatch and trophy sizes, max widths, and the 900px breakpoint. They're used once, so a token would only add a lookup.
3. **Reuse a component class before making a new one.** The components are listed below. When you add one, add an example to `frontend/src/design-system/DesignSystem.tsx`. The page's Coverage section lists any class it doesn't show yet.
4. **Check phone and desktop.** Ledger is phone first, with one breakpoint at 900px. A UI pull request shows screenshots at phone width (390px) and desktop width (1280px), and shows before and after when something changes.
5. **Some files can't use tokens.** `public/offline.html`, `index.html` (`theme-color`) and `manifest.webmanifest` can't load the app's CSS, so they repeat a few colours by hand. The logo and app icons (`logo.svg`, `favicon.svg`, `apple-touch-icon.png` and `icons/*.png` in `public/`) use the winner gold (`--highlight`) as their background. If you change one of those tokens, change these files too.

## Using the tokens

**Colour.** Ink (`--ink`) is for all text, outlines and shadows. Coral (`--primary`) is the single main action on a screen. Green (`--green`) is for adding things in Admin. `--danger` is for deleting and for negative scores. Winner gold (`--highlight`) means "won" or "picked". Use it for nothing else, so the winner highlight keeps standing out. It is deliberately deeper than the yellow player colour, and `test_design_tokens.py` fails if it ever matches a player colour.

**Player colours.** Each player has one colour, picked in Admin > Players, and no two players share a colour. The server owns the palette and serves it from `/api/player-colors`. Components get a player's colour with `colorFor(playerId, players)` from `colors.ts` and set it inline. A player without a colour shows as white. The `--player-*` tokens are a copy for CSS, and `backend/tests/test_design_tokens.py` fails if the copy drifts. To add a colour, change `colors.py` and `tokens.css` together.

**Type.** Use `--font-display` for headings, card titles, game tiles and big numbers. Use `--font-body` for everything else. Buttons, names and labels are `--weight-heavy`. Scores use tabular numbers so columns line up.

**Spacing.** The number in a spacing token counts base units (the unit is in `tokens.css`), so `--space-4` is four units. For new work, prefer whole steps. Half steps exist for tight spots next to thick outlines. For a negative margin, use `calc(-1 * var(--space-…))`. Nothing you can tap is smaller than `--tap`.

**Borders.** Outlines are always ink. Anything that sits on the page (cards, buttons, inputs, tiles, sheets) uses `--border`. Small things (dots, tags, chips, bars) use `--border-thin`. A thick border marks the selected tile or swatch. A dashed `--faint` border means "empty" or "not taking part".

**Shadows.** Shadows are hard offsets in ink. The more important the element, the bigger its shadow: from a small hover up to the hero panels (landing and winner screen). A pressed button loses its shadow and moves by the same offset, so it looks pushed in.

## Components

### Cards
`.card` is the white panel used for each play on Home (in a `.cards` grid) and for each Stats tile (`.stat-tile`, which has a bigger shadow). Inside it go `.card-head` (title and date), the content, then `.card-foot` (details and actions). `.empty` is the dashed card for "nothing here yet".

### Buttons and links
- `.btn` is a secondary action.
- `.btn-primary` is the main action. Use one per screen.
- `.btn-green` adds something.
- `.btn-outline-danger` starts a delete. `.btn-danger` confirms it.
- `.btn-block` is the full-width step button at the bottom of a phone screen.
- `.link` is for small text actions. Add `.muted` for Cancel and `.danger` for Delete.
- `.pill` is for the top nav and the Admin tabs. It turns ink when active.

A delete always asks first: the first tap swaps the button for "Yes, delete" and "No".

### Selection: tiles, chips and choices
- `.tile` in a `.tile-grid` is a big tap target. Use `.game-tile` to pick a game (it turns gold when picked). Use `.player-tile` to pick who played: it fills with the player's colour when they're playing, and goes dashed when they're sitting out. Selection is set with `aria-pressed`.
- `.chip` is a filter. It turns gold when picked.
- `.choice` is a radio row in a sheet. `.selected` turns it gold. `.disabled` makes it dashed.

### Filters
Stats has a `.filters` row: a `.period` select, a `.filter-divider`, then `.chips` for the game. On a phone the chips scroll sideways. From 900px they wrap. Filters are kept in the URL, so a filtered view can be shared.

### Modals (sheets)
Ledger's modals are sheets: a `.sheet-backdrop` holding a `.sheet` with `role="dialog"` and `aria-modal="true"`. On a phone the sheet sits at the bottom of the screen. From 900px it's centred. Actions go in `.sheet-actions`, with the primary button last. Use the `useSheet` hook in `useSheet.ts` for any new sheet. It closes the sheet on Escape, puts focus in the sheet, and returns focus to the button that opened it. Close it on a backdrop tap with an `onClick` on `.sheet-backdrop`, and stop clicks inside the sheet from reaching it.

### Crown highlight (winners)
Winners look the same everywhere: gold plus the `<Crown />` icon (from `components/PlayCard.tsx`).
- In a `.scores` list, a winning row gets `.win` and the crown goes after the name. Ties share the win, so several rows can be `.win`.
- The crown already has `aria-label="Winner"`, so don't add another label next to it.
- `.winner-screen` is the big version: a gold hero panel, the winner's colour in a round `.trophy`, and the full ranking in a white card.
- Stats puts the crown next to whoever has the most wins. There the crown is filled gold (on a winning row it stays white, so it shows against the gold).

### Keep score (built-in games)
"Keep score" scores a built-in game, such as Skull King, round by round as you play. Each built-in game is a game module in `frontend/src/games/<key>/` (see [adding-a-game.md](adding-a-game.md)). The screens around it are the same for every game (`frontend/src/games/shell/`) and are built from the shared blocks in `frontend/src/games/ui/`, so a new game needs no new CSS. It's separate from logging a result: at the end it posts the final totals as a normal result, with the round sheet attached. The game in progress is kept in this browser's localStorage and saved on every tap, so Home can offer to carry on.
- `.round-grid` of `.round-tile`s picks the rounds. Like `.player-tile`, a round being played fills (gold, since it's picked) and a skipped one goes dashed. `.round-presets` are `.chip`s.
- `.round-pips` shows progress through the rounds: done in ink, the current one coral.
- `.standings` is a row of `.stand` chips with the running totals on a phone. The leader gets `.win` (gold and the crown). On desktop the same totals sit in a `.scores` card beside the round.
- `.counter` (the `Counter` block, inside a `CountControl` with its label) is the − value + stepper, e.g. for bids and tricks. At the limits its button goes dashed.
- `.score-row` (the `ScoreRow` component) is one player in a round: their colour as a `.score-row-stripe` down the left, then two `.score-row-line`s. The top has `.score-row-name` and the round's `.score-row-points`. The bottom has the controls: a `.bonus-btn`, then a `.score-row-count` holding a `.counter-label` and the `.counter`, kept together on the right. While bidding there's nothing else to show, so the row is one line (`oneLine`).
- `.bonus-btn` opens the bonus sheet. Once a bonus is set it shows the value: `.plus` is green (it adds points) and `.minus` is red (a negative score, like `.neg`).
- `.tricks-check` (the `Tally` block) is a running tally under the rows, such as Skull King's tricks counted. `.over` turns it red.
- `.in-progress` is the card for a game being kept on this device, with a thicker outline and bigger shadow.

### Small pieces
- `.dot` is a player's colour, always outlined. `.dot.big` is the larger version.
- `.tag` is a small gold label. Several sit in a `.tags` row, like a game's scoring type, "Built in" and "Off" in Admin.
- `.stepper` shows the steps in Log a game.
- `.sign-toggle` is the ± button next to a score input, because phone number pads often have no minus key. It's pressed (`aria-pressed`, red) while the number is negative.
- `.field` is a label above an input.
- `.muted`, `.small`, `.neg`, `.error` and `.visually-hidden` are text helpers.

## Responsive
Phone first. `.only-phone` and `.only-desktop` switch content at 900px. On a phone the main action sits at the bottom of the screen, within thumb reach. On desktop it moves into the page. Any new animation must respect `prefers-reduced-motion`.
