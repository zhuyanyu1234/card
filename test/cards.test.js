import test from "node:test";
import assert from "node:assert/strict";
import { analyze, beats, D, findHint, hasBeatingPlay, rankOf, makeDeck } from "../src/games/cards.js";
import { solve24 } from "../src/games/casual.js";

test("rank mapping matches original card model", () => {
  assert.equal(rankOf(0), 3);
  assert.equal(rankOf(3), 3);
  assert.equal(rankOf(51), 15); // last 2
  assert.equal(rankOf(52), 16);
  assert.equal(rankOf(53), 17);
});

test("classic combos", () => {
  assert.equal(analyze([0]).type, D.SINGLE);
  // ids 0 and 1 share rank 3 (different suits) and therefore form a pair.
  assert.equal(analyze([0, 1]).type, D.PAIR);
});

test("pair, triple, straight, plane and bombs are recognized", () => {
  assert.deepEqual(analyze([0, 1]), { type: D.PAIR, value: 3, length: 1 });
  assert.deepEqual(analyze([0, 1, 2]), { type: D.TRIPLE, value: 3, length: 1 });
  const straight = analyze([0, 4, 8, 12, 16]);
  assert.equal(straight.type, D.STRAIGHT);
  assert.equal(straight.value, 7);
  assert.equal(straight.length, 5);
  const pairs = analyze([0, 1, 4, 5, 8, 9]);
  assert.equal(pairs.type, D.STRAIGHT_PAIR);
  assert.equal(pairs.value, 5);
  const plane = analyze([0, 1, 2, 4, 5, 6, 8, 9, 12, 13]);
  assert.equal(plane.type, D.PLANE_TWO);
  assert.equal(plane.value, 4);
  assert.equal(plane.length, 2);
  const bomb = analyze([0, 1, 2, 3]);
  assert.equal(bomb.type, D.BOMB);
  const rocket = analyze([52, 53]);
  assert.equal(rocket.type, D.ROCKET);
});

test("rocket is the highest play and bombs beat non-bombs", () => {
  const bomb3 = analyze([0, 1, 2, 3]);
  const bombA = analyze([44, 45, 46, 47]);
  const single = analyze([53]);
  const rocket = analyze([52, 53]);
  assert.equal(beats(bomb3, single), true);
  assert.equal(beats(bombA, bomb3), true);
  assert.equal(beats(rocket, bombA), true);
  assert.equal(beats(bombA, rocket), false);
  assert.equal(beats(analyze([8]), analyze([4])), true);
  assert.equal(beats(analyze([4]), analyze([8])), false);
});

test("hint finder and must-beat helper", () => {
  const hand = [0, 4, 8, 12, 16, 52, 53];
  assert.equal(hasBeatingPlay(hand, analyze([20])), true); // 8 beats 8? 20 = rank 8, hand has 7,9,...
  const hint = findHint(hand, analyze([7])); // rank 4? id 7 is rank 4
  assert.ok(hint && beats(hint.combo, analyze([7])));
  assert.ok(beats(hint.combo, analyze([7])) || hint.combo.type === D.ROCKET);
});

test("deck generation", () => {
  assert.equal(makeDeck(1).length, 54);
  assert.equal(makeDeck(2).length, 108);
});

test("24 point solver produces a valid expression for all presets", () => {
  const presets = [
    [3, 3, 8, 8], [1, 5, 5, 5], [4, 4, 10, 10], [2, 3, 4, 6], [5, 5, 9, 9],
    [1, 3, 4, 6], [4, 6, 6, 10], [2, 7, 8, 9], [5, 6, 7, 8], [1, 4, 5, 6],
  ];
  for (const nums of presets) {
    const expr = solve24(nums);
    assert.ok(expr, `no solution for ${nums}`);
    const value = Function(`"use strict"; return (${expr});`)();
    assert.ok(Math.abs(value - 24) < 1e-6, `${expr} = ${value}`);
  }
});
