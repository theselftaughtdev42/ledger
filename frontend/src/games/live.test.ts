/// <reference types="node" />
import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { clearLive, type LiveGame, loadLive, newLive, ranked, saveLive, sheetTotals, toSheet, totals } from "./live.ts";
import { rules } from "./skull_king/rules.ts";

// The shell's game state, shown with Skull King. Rules for every game are checked in conformance.test.ts.

const R = (n: number) => ({ label: `Round ${n}`, meta: { cards: n } });

function played(): LiveGame {
  const g = newLive(rules, 1, "Skull King", "2026-12-02", [10, 20], [R(1), R(2)]);
  g.rounds[0].inputs = { 10: { bid: 1, tricks: 1, bonus: 0 }, 20: { bid: 0, tricks: 0, bonus: 0 } };
  g.rounds[1].inputs = { 10: { bid: 2, tricks: 1, bonus: 10 }, 20: { bid: 0, tricks: 1, bonus: 0 } };
  return g;
}

describe("a game", () => {
  test("newLive starts every input at 0, on the first round and phase, with an id", () => {
    const g = newLive(rules, 1, "Skull King", "2026-12-02", [10, 20], [R(1), R(3)]);
    assert.deepEqual(g.rounds.map((r) => r.label), ["Round 1", "Round 3"]);
    assert.deepEqual(g.rounds[0].inputs, { 10: { bid: 0, tricks: 0, bonus: 0 }, 20: { bid: 0, tricks: 0, bonus: 0 } });
    assert.equal(g.module, "skull_king");
    assert.equal(g.phase, 0);
    assert.equal(g.current, 0);
    assert.ok(g.id.length >= 8);
    assert.notEqual(g.id, newLive(rules, 1, "Skull King", "2026-12-02", [10], [R(1)]).id);
  });

  test("totals add up the rounds, or the first few", () => {
    const g = played();
    // Player 10: 20, then -10 + 10 bonus. Player 20: 10, then -20.
    assert.deepEqual(totals(rules, g), { 10: 20, 20: -10 });
    assert.deepEqual(totals(rules, g, 1), { 10: 20, 20: 10 });
    assert.deepEqual(totals(rules, g, 0), { 10: 0, 20: 0 });
  });

  test("the sheet sent to the server has the points and adds up to the totals", () => {
    const g = played();
    const sheet = toSheet(rules, g);
    assert.equal(sheet.module, "skull_king");
    assert.equal(sheet.version, 1);
    assert.deepEqual(sheet.rounds.map((r) => r.points), [{ 10: 20, 20: 10 }, { 10: 0, 20: -20 }]);
    assert.deepEqual(sheetTotals(rules, sheet), totals(rules, g));
  });

  test("ranked puts the best first, and leads only once someone has scored", () => {
    const g = played();
    assert.deepEqual(ranked(g, totals(rules, g)), [
      { id: 10, total: 20, lead: true },
      { id: 20, total: -10, lead: false },
    ]);
    assert.ok(ranked(g, totals(rules, g, 0)).every((p) => !p.lead));
    assert.ok(ranked(g, { 10: 30, 20: 30 }).every((p) => p.lead));
  });
});

describe("storage", () => {
  const store = new Map<string, string>();
  const fake = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  const g = globalThis as { localStorage?: unknown };
  afterEach(() => {
    store.clear();
    delete g.localStorage;
  });

  test("a saved game loads again, and is gone once cleared", () => {
    g.localStorage = fake;
    const game = played();
    assert.equal(saveLive(game), true);
    assert.deepEqual(loadLive(), game);
    clearLive();
    assert.equal(loadLive(), null);
  });

  test("a Skull King game saved before game modules carries on, with the same scores", () => {
    g.localStorage = fake;
    const old = {
      version: 1,
      id: "7f3c9a2e-1b4d",
      gameId: 1,
      gameName: "Skull King",
      playedOn: "2026-12-02",
      playerIds: [10, 20],
      rounds: [
        { cards: 1, bids: { 10: 1, 20: 0 }, tricks: { 10: 1, 20: 0 }, bonus: {} },
        { cards: 2, bids: { 10: 2, 20: 0 }, tricks: { 10: 1, 20: 1 }, bonus: { 10: 10 } },
      ],
      current: 1,
      phase: "tricks",
      savedAt: "2026-12-02T21:00:00.000Z",
    };
    store.set("ledger.liveGame", JSON.stringify(old));
    const game = loadLive()!;
    assert.equal(game.version, 2);
    assert.equal(game.module, "skull_king");
    assert.equal(game.id, "7f3c9a2e-1b4d");
    assert.equal(game.phase, 1);
    assert.equal(game.current, 1);
    assert.deepEqual(totals(rules, game), totals(rules, played()));
    // Upgraded once, and kept.
    assert.equal(JSON.parse(store.get("ledger.liveGame")!).version, 2);
    // One saved before ids gets one too, and keeps it.
    const { id: _, ...noId } = old;
    store.set("ledger.liveGame", JSON.stringify(noId));
    const id = loadLive()?.id;
    assert.ok(id);
    assert.equal(loadLive()?.id, id);
  });

  test("anything else in the slot is ignored", () => {
    g.localStorage = fake;
    for (const raw of ["not json", "null", '{"version":3,"rounds":[{}]}', '{"version":2,"rounds":[]}', '{"version":2,"rounds":[{}]}']) {
      store.set("ledger.liveGame", raw);
      assert.equal(loadLive(), null, raw);
    }
  });

  test("blocked storage says so instead of throwing", () => {
    g.localStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    assert.equal(loadLive(), null);
    assert.equal(saveLive(played()), false);
    assert.doesNotThrow(clearLive);
  });
});
