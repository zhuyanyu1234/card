import test from "node:test";
import assert from "node:assert/strict";
import { CASUAL_WIN_BEANS, computeCasualDeltas } from "../src/casual-rewards.js";

const P = (id) => ({ id, name: id });

test("2-player win/lose settles +3000/-3000", () => {
  const over = {
    t: "over", game: "gomoku", winner: "a",
    ranking: [{ id: "a", result: "win" }, { id: "b", result: "lose" }],
  };
  assert.deepEqual(computeCasualDeltas(over, [P("a"), P("b")]), [
    { id: "a", delta: 3000 },
    { id: "b", delta: -3000 },
  ]);
});

test("side-based winner is resolved via ranking result=win", () => {
  const over = {
    t: "over", game: "junqi_std", winner: "r", reason: "flag",
    ranking: [{ id: "p1", result: "win" }, { id: "p2", result: "lose" }],
  };
  assert.deepEqual(computeCasualDeltas(over, [P("p1"), P("p2")]), [
    { id: "p1", delta: 3000 },
    { id: "p2", delta: -3000 },
  ]);
});

test("draw games do not settle", () => {
  const over = { t: "over", game: "go", winner: "draw", ranking: [{ id: "a", result: "draw" }, { id: "b", result: "draw" }] };
  assert.deepEqual(computeCasualDeltas(over, [P("a"), P("b")]), []);
});

test("c24 with 3 players: winner +3000, others -1500 each", () => {
  const over = {
    t: "over", game: "c24", winner: "w1",
    ranking: [{ id: "w1", rank: 1 }, { id: "p2", rank: 2 }, { id: "p3", rank: 3 }],
  };
  assert.deepEqual(computeCasualDeltas(over, [P("w1"), P("p2"), P("p3")]), [
    { id: "w1", delta: 3000 },
    { id: "p2", delta: -1500 },
    { id: "p3", delta: -1500 },
  ]);
});

test("mahjong wall draw (reason != blood) is skipped", () => {
  const over = { t: "over", game: "mahjong", winner: "m1", reason: "wall", ranking: [{ id: "m1" }, { id: "m2" }] };
  assert.deepEqual(computeCasualDeltas(over, [P("m1"), P("m2")]), []);
});

test("mahjong blood round settles winner +3000, others -1000 each", () => {
  const over = {
    t: "over", game: "mahjong", winner: "m1", reason: "blood",
    ranking: [{ id: "m1" }, { id: "m2" }, { id: "m3" }, { id: "m4" }],
  };
  assert.deepEqual(computeCasualDeltas(over, [P("m1"), P("m2"), P("m3"), P("m4")]), [
    { id: "m1", delta: 3000 },
    { id: "m2", delta: -1000 },
    { id: "m3", delta: -1000 },
    { id: "m4", delta: -1000 },
  ]);
});

test("unknown winner without ranking does not settle", () => {
  assert.deepEqual(computeCasualDeltas({ t: "over", game: "fly", winner: "zzz" }, [P("a"), P("b")]), []);
  assert.deepEqual(computeCasualDeltas(null, [P("a")]), []);
});

test("reward constant is fixed 3000", () => {
  assert.equal(CASUAL_WIN_BEANS, 3000);
});
