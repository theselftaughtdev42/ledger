# Ledger UI guide

The code is the source of truth for Ledger's UI. There is no Figma file, and the old wireframes are not kept in step. This guide covers the design tokens and the main components so new screens look like the rest of the app.

The look is **Game box**: a lilac table, white cards with chunky ink outlines, hard offset shadows (never blurred), one colour per player, and the winner in yellow.

## Where things live

| File | What's in it |
| --- | --- |
| `frontend/src/tokens.css` | Every design token: colours, player colours, type, spacing, radii, borders, shadows. |
| `frontend/src/styles.css` | All component styles. It uses only tokens for colour, type, spacing, radii, borders and shadows. |
| `frontend/src/tokens.ts` | The few token values TypeScript needs (the no-colour fallback and the winner yellow). |
| `backend/app/colors.py` | The player colour palette. The server owns it; see [Player colours](#player-colours). |

Rules of thumb:

- Use a token, never a raw hex, font size, radius or shadow. If nothing fits, add a token to `tokens.css` with a comment saying what it's for, then use it.
- Prefer whole spacing steps (`--space-2`, `--space-4`) for new work. The half steps exist because the current screens use them.
- Fixed component sizes (a 48px swatch, a 110px trophy, max widths, the 900px breakpoint) stay as plain numbers next to the component. They aren't reused, so a token would only add a lookup.
- `frontend/public/offline.html`, `index.html` (`theme-color`) and `manifest.webmanifest` can't load the app's CSS, so they repeat a few values by hand (`#EFEDFC`, `#1A1530`, `#FF8A5B`). Change them too if those tokens change.

## Tokens

### Colour

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#efedfc` | Lilac page background; also the well behind score inputs. |
| `--surface` | `#ffffff` | Cards, sheets, inputs, tiles. |
| `--ink` | `#1a1530` | Text, every outline and every shadow. |
| `--on-ink` | `#fff` | Text on an ink fill (active pill, finished step). |
| `--muted` | `#5a5478` | Secondary text, dates, "Cancel". |
| `--faint` | `#8c86a8` | Dashed outlines (empty states, players sitting out), idle stepper. |
| `--line` | `#cbc6ea` | Quiet dividers (the filter divider). |
| `--track` | `#e4e1f7` | The empty part of a bar. |
| `--primary` | `#ff8a5b` | Coral. The one main action on a screen (Next, Save, Log game). |
| `--highlight` | `#ffe27a` | **Winner yellow.** Winning rows, the winner screen, selected tiles, chips and choices, tags. |
| `--green` | `#9be564` | Add / create actions in Admin. |
| `--link` | `#3b2fbf` | Text links and the focus ring. |
| `--danger` | `#c0291b` | Delete, errors, negative scores. |
| `--scrim` | ink at 40% | Behind a sheet. |

Yellow means "winner" or "picked". Don't use it for anything else, or the crown highlight stops standing out.

### Player colours

Each player has one colour, unique among players, picked in **Admin > Players**. The palette is fixed so every colour reads well with ink text on lilac:

| Token | Hex | Name |
| --- | --- | --- |
| `--player-coral` | `#FF8A5B` | Coral |
| `--player-sky` | `#5BC0EB` | Sky |
| `--player-green` | `#9BE564` | Green |
| `--player-yellow` | `#FFE27A` | Yellow |
| `--player-pink` | `#F7A1D3` | Pink |
| `--player-purple` | `#B79CFF` | Purple |
| `--player-mint` | `#7FE3D0` | Mint |
| `--player-orange` | `#FFB86B` | Orange |
| `--player-raspberry` | `#FF6F91` | Raspberry |
| `--player-cornflower` | `#7DA2FF` | Cornflower |
| `--player-sand` | `#D9B38C` | Sand |
| `--player-grey` | `#C4C4C4` | Grey |

The server owns this list (`backend/app/colors.py`), serves it from `/api/player-colors`, and stores each player's pick. Components get a player's colour with `colorFor(playerId, players)` from `colors.ts` and set it inline (`style={{ background }}`); a player with no colour falls back to white. The `--player-*` tokens are a copy for this guide and for any new CSS, and `backend/tests/test_design_tokens.py` fails if the copy drifts from the palette. To add a colour, add it to `colors.py` and `tokens.css` together.

Coral, green and yellow players share hexes with `--primary`, `--green` and `--highlight`. The winner screen is yellow, so a yellow player's trophy is drawn white there (`WINNER_YELLOW` in `tokens.ts`).

### Type

Two families, both from Google Fonts: **Fredoka** (`--font-display`) for headings, card titles, game tiles and big numbers; **Nunito** (`--font-body`) for everything else.

Weights: `--weight-medium` (500, section titles), `--weight-bold` (700, display headings, links), `--weight-heavy` (800, buttons, names, labels). Body text is the default weight.

Sizes run `--text-2xs` (12px) to `--text-8xl` (38px):

| Token | px | Typical use |
| --- | --- | --- |
| `--text-2xs` | 12 | Tags, swatch names |
| `--text-xs` | 13 | `.small`, field labels, step numbers |
| `--text-sm` | 14 | Chips, the period select, stepper |
| `--text-md` | 16 | Body |
| `--text-lg` | 17 | Block buttons, tiles |
| `--text-xl` | 18 | Winner score |
| `--text-2xl` | 20 | Section titles, game tiles, score inputs, win counts |
| `--text-3xl` | 22 | Panel titles |
| `--text-4xl` | 24 | Card titles |
| `--text-5xl` | 28 | Page titles (log, stats on phone) |
| `--text-6xl` | 30 | The "Ledger" brand |
| `--text-7xl` | 34 | Landing title, stats title on desktop |
| `--text-8xl` | 38 | Winner name |

Scores use `font-variant-numeric: tabular-nums` so columns line up.

### Spacing

A 4px unit: `--space-1` is 4px, `--space-4` is 16px, `--space-10` is 40px. Half steps (`--space-0-5` 2px, `--space-1-5` 6px, `--space-2-5` 10px, `--space-3-5` 14px, `--space-4-5` 18px, `--space-5-5` 22px) cover the tighter spots around thick outlines. Use `calc(-1 * var(--space-…))` for negative margins.

Sizes for touch: `--tap` (44px) is the smallest tap target; `--control-height` (46px) is the height of buttons and text inputs. Block buttons are 54px.

### Radii

| Token | px | Use |
| --- | --- | --- |
| `--radius-2xs` | 2 | Thin connector lines |
| `--radius-xs` | 8 | Bars |
| `--radius-sm` | 10 | Tags, winning score rows, score inputs |
| `--radius-md` | 12 | Selects |
| `--radius-control` | 14 | Buttons, pills, inputs, list rows, choices |
| `--radius` | 16 | Tiles, recap rows |
| `--radius-card` | 18 | Cards, empty states, the desktop log panel |
| `--radius-panel` | 22 | Sheets, landing and winner panels, chips |
| `--radius-round` | 50% | Dots, swatches, step numbers, the trophy |

### Borders

Outlines are always ink. `--border` (2.5px) is the default for anything that sits on the page: cards, buttons, inputs, tiles, sheets. `--border-thin` (2px) is for small things: dots, tags, chips, bars. `--border-width-thick` (3px) marks the selected tile or swatch and the trophy. Dashed `--faint` borders mean "empty" or "not taking part". `--focus-ring` is the keyboard focus outline.

### Shadows

Hard offset shadows in ink, never blurred. Bigger means more important.

| Token | Offset | Use |
| --- | --- | --- |
| `--shadow-xs` | 2px | Hover on a swatch, the selected chip |
| `--shadow-sm` | 3px | Buttons, the selected choice |
| `--shadow` | 4px | Cards, selected tiles and swatches, the desktop sheet |
| `--shadow-lg` | 5px | Stat tiles, the desktop log panel, the trophy |
| `--shadow-xl` | 6px | Hero panels: landing and winner screen |

A pressed button drops its shadow and moves by the same offset, so it looks pushed in (`--press` is the 80ms timing).

## Components

All of these are CSS classes in `styles.css`.

### Cards

`.card` is a white panel with `--border`, `--radius-card` and `--shadow`, laid out as a column with a 10px gap. Inside: `.card-head` (title and date on one line, `.card-title` in Fredoka 24px), the content, and `.card-foot` (muted details and actions). Home shows plays in a `.cards` grid; Stats uses `.card.stat-tile` with the bigger `--shadow-lg`. `.empty` is the dashed card for "nothing here yet".

### Buttons and links

| Class | Looks like | Use for |
| --- | --- | --- |
| `.btn` | White, outlined, `--shadow-sm` | Secondary actions |
| `.btn.btn-primary` | Coral | The main action on a screen. One per screen. |
| `.btn.btn-green` | Green | Add / create in Admin |
| `.btn.btn-danger` | Red, white text | Confirming a delete |
| `.btn.btn-outline-danger` | Red text, no shadow | Starting a delete that asks to confirm |
| `.btn-block` | Full width, 54px | The step button at the bottom of a phone screen |
| `.link` | Plain text in `--link` | Small actions: Edit, Change, Cancel (`.link.muted`), Delete (`.link.danger`) |
| `.pill` | Outlined, no shadow; ink when active | Top nav and Admin tabs |

Deletes always ask first: the first tap swaps the button for "Yes, delete" and "No".

### Tiles, chips and choices (selection)

- `.tile` in a `.tile-grid` is a big tap target for picking a game (`.game-tile`, yellow when picked) or a player (`.player-tile`, filled with the player's colour when playing, dashed and faint when sitting out). Selection is `aria-pressed`, shown with `--shadow` and a thick border.
- `.chip` is a rounded filter button. Picked chips (`aria-pressed="true"`) turn yellow with `--shadow-xs`.
- `.choice` is a radio row in a sheet. `.choice.selected` is yellow with `--shadow-sm`; `.choice.disabled` is dashed and muted.

### Filters

Stats has a `.filters` row: a `.period` select (time range), a `.filter-divider`, then `.chips` for the game. On a phone the chips scroll sideways instead of wrapping; from 900px they wrap. Filters live in the URL so a filtered view can be shared.

### Modals (sheets)

Ledger's modals are sheets: `.sheet-backdrop` (the `--scrim`) holding a `.sheet` with `role="dialog"` and `aria-modal="true"`. On a phone the sheet sits at the bottom of the screen with only its top corners rounded; from 900px it's centred with full `--border`, `--radius-panel` and `--shadow`. Actions go in `.sheet-actions` with the primary button last. The `useSheet` hook in `Admin.tsx` closes on Escape and on a backdrop tap, focuses the first sensible field, and returns focus to the button that opened it. Use it for any new sheet.

### Crown highlight (winners)

The winner treatment is yellow plus a crown, used the same way everywhere:

- In a score list (`.scores`), the winning row gets `.win`: `--highlight` background, ink outline, heavier text, and the `<Crown />` icon (from `components/PlayCard.tsx`) after the name. Ties share the win, so several rows can be `.win`.
- The crown is a white-filled outline drawn in ink. It has `aria-label="Winner"`, so don't add another label next to it.
- The winner screen (`.winner-screen`) is the big version: a yellow `--shadow-xl` panel with the winner's colour in a round `.trophy`, their name in Fredoka 38px, and the full ranking in a white card.
- Stats puts the same crown next to whoever has the most wins.

### Small pieces

- `.dot` (14px, `.dot.big` 30px): a player's colour, always outlined.
- `.tag`: a small yellow label, for example a game's scoring type in Admin. The signed-in `.username` uses the same look.
- `.stepper`: the numbered steps in Log a game. Done steps are ink, the current step is coral.
- `.field`: a label above an input or select.
- `.muted`, `.small`, `.neg`, `.error`, `.visually-hidden`: text helpers.

## Responsive

One breakpoint: phone first, desktop from **900px** (`.only-phone` / `.only-desktop` switch content). On a phone the main action sits at the bottom of the screen in thumb reach; on desktop it moves into the page. Respect `prefers-reduced-motion` for any new animation.
