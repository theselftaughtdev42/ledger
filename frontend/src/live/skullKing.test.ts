/// <reference types="node" />
import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { clearLive, type LiveGame, loadLive, newGame, ranked, roundPoints, roundsForServer, saveLive, totals } from "./skullKing.ts";

describe("roundPoints", () => {
  test("bid zero: 10 per card if you take none, lose 10 per card if you take any", () => {
    assert.equal(roundPoints(7, 0, 0), 70);
    assert.equal(roundPoints(7, 0, 1), -70);
    assert.equal(roundPoints(7, 0, 3), -70);
  });
  test("bid made exactly: 20 per trick", () => {
    assert.equal(roundPoints(5, 3, 3), 60);
  });
  test("bid missed: lose 10 per trick off, over or under", () => {
    assert.equal(roundPoints(5, 3, 1), -20);
    assert.equal(roundPoints(5, 1, 4), -30);
  });
  test("the bonus always counts, plus or minus", () => {
    assert.equal(roundPoints(5, 3, 3, 30), 90);
    assert.equal(roundPoints(5, 3, 1, 30), 10);
    assert.equal(roundPoints(5, 0, 0, -20), 30);
  });
});

function played(): LiveGame {
  const g = newGame(1, "Skull King", "2026-12-02", [10, 20], [2, 1]);
  // Rounds are sorted by cards: round 1 (1 card), then round 2 (2 cards).
  g.rounds[0] = { cards: 1, bids: { 10: 1, 20: 0 }, tricks: { 10: 1, 20: 0 }, bonus: {} };
  g.rounds[1] = { cards: 2, bids: { 10: 2, 20: 0 }, tricks: { 10: 1, 20: 1 }, bonus: { 10: 10 } };
  return g;
}

describe("a game", () => {
  test("newGame sorts the rounds, starts on bids and gets an id", () => {
    const g = newGame(1, "Skull King", "2026-12-02", [10, 20], [5, 1, 3]);
    assert.deepEqual(g.rounds.map((r) => r.cards), [1, 3, 5]);
    assert.deepEqual(g.rounds[0].bids, { 10: 0, 20: 0 });
    assert.equal(g.phase, "bids");
    assert.equal(g.current, 0);
    assert.ok(g.id.length >= 8);
    assert.notEqual(g.id, newGame(1, "Skull King", "2026-12-02", [10], [1]).id);
  });

  test("totals add up the rounds, or the first few", () => {
    const g = played();
    // Player 10: 20, then -10 + 10 bonus. Player 20: 10, then -20.
    assert.deepEqual(totals(g), { 10: 20, 20: -10 });
    assert.deepEqual(totals(g, 1), { 10: 20, 20: 10 });
    assert.deepEqual(totals(g, 0), { 10: 0, 20: 0 });
  });

  test("the points sent to the server add up to the totals", () => {
    const g = played();
    const sheet = roundsForServer(g);
    assert.deepEqual(sheet.map((r) => r.points), [{ 10: 20, 20: 10 }, { 10: 0, 20: -20 }]);
    for (const id of g.playerIds) assert.equal(sheet.reduce((s, r) => s + r.points[id], 0), totals(g)[id]);
  });

  test("ranked puts the best first, and leads only once someone has scored", () => {
    const g = played();
    assert.deepEqual(ranked(g, totals(g)), [
      { id: 10, total: 20, lead: true },
      { id: 20, total: -10, lead: false },
    ]);
    assert.ok(ranked(g, totals(g, 0)).every((p) => !p.lead));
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

  test("a game saved before ids gets one, and keeps it", () => {
    g.localStorage = fake;
    const { id: _, ...old } = played();
    store.set("ledger.liveGame", JSON.stringify(old));
    const id = loadLive()?.id;
    assert.ok(id);
    assert.equal(loadLive()?.id, id);
  });

  test("anything else in the slot is ignored", () => {
    g.localStorage = fake;
    for (const raw of ["not json", "null", '{"version":2,"rounds":[{}]}', '{"version":1,"rounds":[]}']) {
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
