import test from "node:test";
import assert from "node:assert/strict";
import { createCardEngine } from "../src/games/other.js";
import { CasualGame } from "../src/games/casual.js";
import { MahjongGame } from "../src/games/mahjong.js";
import {
  encodeValue,
  decodeValue,
  snapshotCardEngine,
  restoreCardEngine,
  snapshotCasualEngine,
  restoreCasualEngine,
} from "../src/snapshot.js";

const CASUAL_PLAYERS = (count = 2) =>
  Array.from({ length: count }, (_, seat) => ({
    id: `p${seat}`,
    name: `P${seat}`,
    seat,
    isBot: seat > 0,
  }));

function activeCardSeat(engine) {
  if (engine.phase === "discard4") {
    return (engine.discarders || []).find((seat) => !(engine.discardPicked || [])[seat]);
  }
  return engine.actionSeat;
}

test("snapshot value encoding preserves Map / Set", () => {
  const src = { a: 1, map: new Map([["x", 2]]), set: new Set(["y"]), arr: [1, undefined, 3] };
  const round = decodeValue(encodeValue(src));
  assert.ok(round.map instanceof Map);
  assert.equal(round.map.get("x"), 2);
  assert.ok(round.set instanceof Set);
  assert.ok(round.set.has("y"));
  assert.deepEqual(round.arr, [1, null, 3]);
});

test("card engines survive snapshot and restore", () => {
  for (const game of ["ddz", "pdk", "ddz4", "2v2", "gd"]) {
    const opts = { roomId: `r-${game}`, base: 1, cap: 10000, wildCount: game === "ddz" ? 1 : 0 };
    const engine = createCardEngine(game, opts);
    const restored = restoreCardEngine(snapshotCardEngine(engine), opts);
    assert.ok(restored, `${game} 应恢复成功`);
    assert.equal(restored.phase, engine.phase, game);
    assert.deepEqual(restored.viewFor(0), engine.viewFor(0), game);
    assert.deepEqual(restored.viewFor(1), engine.viewFor(1), game);

    // 恢复后的实例仍可继续行动。
    const seat = activeCardSeat(restored);
    const msg = seat >= 0 ? restored.botMove(seat) : null;
    assert.ok(msg, `${game} 恢复后应可继续行动`);
    assert.equal(restored.handle(seat, msg).ok, true, game);
  }
});

/** boardFor 内含 Date.now() 生成的 deadline，毫秒级抖动会导致偶发断言失败，比较前剔除。 */
function stripVolatile(value) {
  if (Array.isArray(value)) return value.map(stripVolatile);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (k !== "deadline") out[k] = stripVolatile(v);
    return out;
  }
  return value;
}

test("casual engines survive snapshot and restore", () => {
  const cases = [
    ["gomoku", 2],
    ["go", 2],
    ["xiangqi", 2],
    ["chess", 2],
    ["fly", 2],
    ["banqi", 2],
    ["junqi", 2],
    ["junqi_std", 2],
    ["mahjong", 4],
    ["c24", 2],
  ];
  for (const [game, count] of cases) {
    const players = CASUAL_PLAYERS(count);
    const opts = { goSize: 13, botDifficulty: "hard" };
    const engine = new CasualGame(game, players, opts);
    if (game === "c24" || game === "mahjong") engine.start();
    const restored = restoreCasualEngine(snapshotCasualEngine(engine), game, players, opts);
    assert.ok(restored, `${game} 应恢复成功`);
    assert.deepEqual(stripVolatile(restored.boardFor("p0")), stripVolatile(engine.boardFor("p0")), game);
    assert.deepEqual(stripVolatile(restored.boardFor("p1")), stripVolatile(engine.boardFor("p1")), game);
    if (game === "mahjong") {
      assert.ok(restored.mahjong instanceof MahjongGame, "mahjong 嵌套实例原型应恢复");
      assert.equal(restored.mj, restored.mahjong, "mj 别名应指向同一实例");
      assert.equal(typeof restored.mahjong.handle, "function");
    }
    if (game === "c24") {
      assert.ok(restored.scores instanceof Map, "c24 scores 恢复为 Map");
      assert.ok(restored.gaveUp instanceof Set, "c24 gaveUp 恢复为 Set");
    }
    // 恢复后的引擎仍能处理动作。
    if (game === "gomoku") {
      assert.equal(restored.handle("p0", { t: "place", idx: 112 }).ok, true);
    }
    if (game === "go") {
      assert.equal(restored.handle("p0", { t: "pass" }).ok, true);
    }
    if (game === "fly") {
      assert.equal(restored.handle("p0", { t: "roll" }).ok, true);
    }
  }
});
