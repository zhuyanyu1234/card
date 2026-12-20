import test from "node:test";
import assert from "node:assert/strict";
import { ROOMS, roomConfig } from "../src/constants.js";

test("room tiers match Happy Dou Dizhu bean economy scale", () => {
  const novice = roomConfig("novice");
  assert.equal(novice.base, 100);
  assert.equal(novice.cap, 10000);
  assert.equal(novice.minBeans, 0);

  const mid = roomConfig("mid");
  assert.equal(mid.base, 1000);
  assert.equal(mid.cap, 480000);
  assert.equal(mid.minBeans, 10000);

  const high = roomConfig("high");
  assert.equal(high.base, 10000);
  assert.equal(high.cap, 1000000);
  assert.equal(high.minBeans, 100000);

  const wild = roomConfig("wild");
  assert.equal(wild.base, 1000);
  assert.equal(wild.cap, 10000);
  assert.equal(wild.wild, true);
});

test("desc strings reflect updated base and cap", () => {
  const byId = Object.fromEntries(ROOMS.map((r) => [r.id, r]));
  assert.match(byId.novice.desc, /底分 100/);
  assert.match(byId.mid.desc, /底分 1000/);
  assert.match(byId.high.desc, /底分 1 万/);
  assert.match(byId.wild.desc, /底分 1000/);
});

test("novice win at x20 is 2000 beans for a farmer (was 20)", () => {
  const rc = roomConfig("novice");
  const unit = Math.min(rc.cap, rc.base * 20);
  assert.equal(unit, 2000);
  // 斗地主结算：农民赢各 +unit，地主 -2×unit；地主赢则 +2×unit
  assert.equal(unit, 2000);
});
