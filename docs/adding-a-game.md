# Adding a built-in game

Ledger can score some games round by round as you play ("Keep score"). Each of those games is built into Ledger as a **game module**. Skull King is the first one. This guide is for anyone adding another, people and coding agents alike.

A game that's only ever logged with final scores doesn't need any of this. An admin adds it in Admin.

## How it fits together

A game module has two halves that share a **key** (e.g. `skull_king`), plus golden test cases they both run:

| Where | What |
|---|---|
| `backend/app/games/<key>.py` | `MODULE`, a `GameModule`: the default name, scoring type, the fields each round records, the points rule, and any checks across players. The server uses it to check every round sheet it's sent. |
| `frontend/src/games/<key>/rules.ts` | The same fields and points rule in TypeScript. Pure: no React and no runtime imports, so the tests run it under Node. |
| `frontend/src/games/<key>/index.tsx` | `module`, a `GameModule`: the rules plus the screens. These are the setup options, each round's heading, and the phases of a round with the controls for each player. |
| `shared/games/<key>/cases.json` | Golden cases: real rounds with their points, rounds the rules must refuse, and whole games with their totals. |

Everything else is shared, and you don't touch it for one game:

- **Contract:** `backend/app/game_modules.py` and `frontend/src/games/types.ts`.
- **Shell** (`frontend/src/games/shell/`): game, player and date setup, saving on every tap to this device, carrying on after a reload, Back, standings, saving the result (posted once even if the reply is lost), and the winner screen.
- **Shared blocks** (`frontend/src/games/ui/`): `ScoreRow`, `Counter` in a `CountControl`, `BonusButton` and `BonusSheet`, `Standings`, `RoundPips`, `Tally`, `RoundsPicker` and `InProgressCard`. All of them are on the design system page (`make design`).
- **Registration:** both halves are found by file name, so there's no list to edit. When the app starts, it adds the game, or links a game already called that exact name, so the game's history stays together. An admin can rename it or turn it off. Its scoring type stays fixed and it can't be deleted.
- **Sheet format:** every game's rounds are saved in the same shape, so history and stats never need code for one game:
  ```json
  { "module": "skull_king", "version": 1,
    "rounds": [ { "label": "Round 3", "meta": { "cards": 3 },
                  "inputs": { "12": { "bid": 1, "tricks": 1, "bonus": 20 } },
                  "points": { "12": 40 } } ] }
  ```
  `meta` is about the round itself. `inputs` is what each player entered. The server recomputes `points` from `inputs` with the module's rules and refuses a sheet that doesn't match, or that doesn't add up to the result.

## Steps

1. **Get the rules straight first.** Write down how a round works, what each player enters, any setup choices (such as which rounds to play), the edge cases, and a few real rounds with known points. Decide the round's phases, e.g. Skull King has bids, then tricks.
2. **Start from Skull King:** copy `backend/app/games/skull_king.py`, `frontend/src/games/skull_king/` and `shared/games/skull_king/cases.json` to your key, and rename `skull_king` inside them.
3. **Write the golden cases** in `shared/games/<key>/cases.json`, before the rules: plenty of `points` cases, including the edge cases, `invalid_rounds` your `checkRound` must refuse, and at least one whole `games` entry with its `totals`. `make check` fails until there are some.
4. **Write the rules** in both halves: the `meta` and `inputs` fields with their widest ranges, `points`, and `check_round`/`checkRound` for anything across players. Keep the two halves line for line alike. `make check` runs the conformance tests (`backend/tests/test_game_modules.py` and `frontend/src/games/conformance.test.ts`) against your cases in both languages.
5. **Build the screens** in `index.tsx` from the shared blocks only, following `docs/ui-guide.md`. Never hard-code a colour or size. If a game really needs a new block, add it to `src/games/ui/` with an example on the design system page, not inside the module.
6. **Play it.** Run `make dev`, play a whole game in Keep score, and check the totals against your golden game. Then run `make check` and `make e2e`.
7. **Open a pull request** with screenshots at phone (390px) and desktop (1280px) width of the setup, each phase, and the winner screen.

## Changing a game later

- **New or changed fields:** bump `sheetVersion`/`sheet_version` in both halves. Sheets already saved keep their old version.
- **Renaming a game** is up to admins. The key never changes.
- **Don't change a module's scoring type** once it has been played: the game's row keeps the scoring type it was added with.
