"""Start a new built-in game (a game module): `make game key=wingspan name="Wingspan" scoring=highest_score`.

Writes both halves and an empty set of golden cases, from templates that work
as they are: one counter per player per round. Then follow the checklist it
prints, and docs/adding-a-game.md. The conformance tests fail until the golden
cases are filled in, on purpose.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.scoring import SCORING_TYPES  # noqa: E402

PY = '''"""{name}: TODO say in a line how it's scored.

The frontend half is frontend/src/games/{key}/. Golden cases, run by both
halves' tests, are in shared/games/{key}/cases.json.
"""

from ..game_modules import Field, GameModule, Inputs, Meta


def points(inputs: Inputs, meta: Meta) -> int:
    # TODO the rules. Must agree with frontend/src/games/{key}/rules.ts.
    return inputs["points"]


MODULE = GameModule(
    key="{key}",
    default_name={name_py},
    scoring_type="{scoring}",
    sheet_version=1,
    meta=(Field("round", 1, 5),),
    inputs=(Field("points", 0, 50),),
    points=points,
    # check_round=...,  checks across players, raising SheetError (see skull_king.py)
    max_rounds=5,
)
'''

RULES = '''import type {{ Inputs, Meta, Rules }} from "../types";

/** {name}'s rules. Must agree with backend/app/games/{key}.py; the golden cases check both. */

function points(inputs: Inputs, _meta: Meta): number {{
  // TODO the rules.
  return inputs.points;
}}

export const rules: Rules = {{
  key: "{key}",
  sheetVersion: 1,
  meta: [{{ name: "round", min: 1, max: 5 }}],
  inputs: [{{ name: "points", min: 0, max: 50 }}],
  points,
  // Checks across players; return a message when the round can't stand (see skull_king/rules.ts).
  checkRound: () => null,
}};
'''

INDEX = '''import type {{ GameModule }} from "../types";
import RoundsPicker from "../ui/RoundsPicker";
import {{ rules }} from "./rules";

/** {name}, scored as you play. Build the screens from the blocks in ../ui only. */

const ALL_ROUNDS = [1, 2, 3, 4, 5];

type Options = {{ rounds: number[] }};

export const module: GameModule<Options> = {{
  ...rules,
  intro: "Score {name_ts} round by round as you play. Ledger does the maths.",
  setup: {{
    label: "Which rounds? Tap a round to skip it.",
    defaults: {{ rounds: ALL_ROUNDS }},
    Picker: ({{ options, onChange }}) => (
      <RoundsPicker all={{ALL_ROUNDS}} presets={{[{{ label: "All 5", rounds: ALL_ROUNDS }}]}} rounds={{options.rounds}} note={{() => "play"}} onChange={{(rounds) => onChange({{ rounds }})}} />
    ),
    rounds: ({{ rounds }}) => [...rounds].sort((a, b) => a - b).map((n) => ({{ label: `Round ${{n}}`, meta: {{ round: n }} }})),
  }},
  heading: (round) => ({{ title: round.label }}),
  phases: [
    {{
      name: "Scores",
      doing: "everyone scores",
      status: "scoring",
      controls: [{{ kind: "counter", field: "points", noun: "points", label: () => "Points", max: () => 50 }}],
      showPoints: true,
      hint: () => "Count everyone's points for the round.",
    }},
  ],
}};
'''


def main(key: str, name: str, scoring: str) -> None:
    if not re.fullmatch(r"[a-z][a-z0-9_]{1,39}", key):
        sys.exit("key: lowercase letters, digits and underscores, starting with a letter, e.g. key=wingspan")
    if not name.strip():
        sys.exit('name: what the game is called, e.g. name="Wingspan"')
    if scoring not in SCORING_TYPES:
        sys.exit(f"scoring: one of {', '.join(SCORING_TYPES)}")
    files = {
        ROOT / "backend" / "app" / "games" / f"{key}.py": PY.format(key=key, name=name, name_py=json.dumps(name), scoring=scoring),
        ROOT / "frontend" / "src" / "games" / key / "rules.ts": RULES.format(key=key, name=name),
        ROOT / "frontend" / "src" / "games" / key / "index.tsx": INDEX.format(key=key, name=name, name_ts=name.replace('"', '\\"')),
        ROOT / "shared" / "games" / key / "cases.json": json.dumps({"module": key, "points": [], "invalid_rounds": [], "games": []}, indent=2) + "\n",
    }
    taken = [str(p.relative_to(ROOT)) for p in files if p.exists()]
    if taken:
        sys.exit(f"{key} already exists: {', '.join(taken)}")
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        print(f"  wrote {path.relative_to(ROOT)}")
    print(f"""
Next, for {name} (docs/adding-a-game.md has the details):
  1. Write golden cases in shared/games/{key}/cases.json: real rounds with known points,
     the edge cases, and at least one whole game with its totals.
  2. Write the rules: points() in backend/app/games/{key}.py and frontend/src/games/{key}/rules.ts,
     with the fields each round needs, until `make check` passes.
  3. Set up the screens in frontend/src/games/{key}/index.tsx from the blocks in src/games/ui/.
  4. `make dev`, play a whole game, check the totals, then `make e2e`.
  5. Pull request with screenshots at 390px and 1280px.""")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit('Usage: make game key=wingspan name="Wingspan" scoring=highest_score')
    main(*sys.argv[1:])
