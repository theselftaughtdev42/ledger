/// <reference types="node" />
/**
 * Every game module is checked the same way, by key: a new folder in
 * src/games/ with a rules.ts (and its backend half and golden cases) is
 * picked up here by itself. The backend runs the same cases in
 * backend/tests/test_game_modules.py, so both halves must agree.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { newLive, sheetTotals, toSheet, totals, type Sheet } from "./live.ts";
import type { Rules } from "./types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const keys = readdirSync(here, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(here, d.name, "rules.ts")))
  .map((d) => d.name)
  .sort();

type Cases = {
  module: string;
  points: { case: string; meta: Record<string, number>; inputs: Record<string, number>; points: number }[];
  invalid_rounds?: { case: string; meta: Record<string, number>; inputs: Record<string, Record<string, number>> }[];
  games: { case: string; sheet: Sheet; totals: Record<string, number> }[];
};
const casesFor = (key: string): Cases => JSON.parse(readFileSync(join(root, "shared", "games", key, "cases.json"), "utf8"));
const rulesFor = async (key: string): Promise<Rules> => (await import(`./${key}/rules.ts`)).rules;

test("there is at least one module, and each has both halves and golden cases", () => {
  assert.ok(keys.length);
  const backend = readdirSync(join(root, "backend", "app", "games"))
    .filter((f) => f.endsWith(".py") && !f.startsWith("_"))
    .map((f) => f.slice(0, -3))
    .sort();
  assert.deepEqual(keys, backend, "each module needs frontend/src/games/<key>/rules.ts and backend/app/games/<key>.py");
  for (const key of keys) {
    assert.ok(existsSync(join(root, "shared", "games", key, "cases.json")), `${key} needs shared/games/${key}/cases.json`);
    assert.ok(existsSync(join(here, key, "index.tsx")), `${key} needs src/games/${key}/index.tsx`);
  }
});

for (const key of keys) {
  describe(key, () => {
    test("the manifest is sound", async () => {
      const rules = await rulesFor(key);
      assert.equal(rules.key, key, "the key must match the folder name");
      assert.ok(rules.sheetVersion >= 1);
      const names = [...rules.meta, ...rules.inputs].map((f) => f.name);
      assert.equal(new Set(names).size, names.length, "field names must be unique");
      assert.ok([...rules.meta, ...rules.inputs].every((f) => f.min <= f.max));
    });

    test("points match the golden cases", async () => {
      const rules = await rulesFor(key);
      const c = casesFor(key);
      assert.equal(c.module, key);
      assert.ok(c.points.length, "add some points cases");
      for (const p of c.points) assert.equal(rules.points(p.inputs, p.meta), p.points, p.case);
    });

    test("invalid rounds are refused", async () => {
      const rules = await rulesFor(key);
      for (const r of casesFor(key).invalid_rounds ?? []) assert.ok(rules.checkRound(r.meta, r.inputs), r.case);
    });

    test("golden games add up, round by round", async () => {
      const rules = await rulesFor(key);
      const { games } = casesFor(key);
      assert.ok(games.length, "add at least one whole game");
      for (const g of games) {
        for (const r of g.sheet.rounds) {
          assert.equal(rules.checkRound(r.meta, r.inputs), null, `${g.case}: ${r.label}`);
          for (const [id, inputs] of Object.entries(r.inputs)) assert.equal(rules.points(inputs, r.meta), r.points[Number(id)], `${g.case}: ${r.label}`);
        }
        assert.deepEqual(sheetTotals(rules, g.sheet), Object.fromEntries(Object.entries(g.totals).map(([k, v]) => [Number(k), v])), g.case);
      }
    });

    test("a game played live survives a reload and sends the golden sheet", async () => {
      const rules = await rulesFor(key);
      for (const g of casesFor(key).games) {
        const ids = Object.keys(g.totals).map(Number);
        let live = newLive(rules, 1, key, "2026-12-04", ids, g.sheet.rounds.map(({ label, meta }) => ({ label, meta })));
        live.rounds.forEach((r, i) => (r.inputs = structuredClone(g.sheet.rounds[i].inputs)));
        live = JSON.parse(JSON.stringify(live)); // as localStorage gives it back
        assert.deepEqual(JSON.parse(JSON.stringify(toSheet(rules, live))), JSON.parse(JSON.stringify(g.sheet)), g.case);
        assert.deepEqual(totals(rules, live), Object.fromEntries(Object.entries(g.totals).map(([k, v]) => [Number(k), v])), g.case);
      }
    });
  });
}
