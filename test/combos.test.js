import test from "node:test";
import assert from "node:assert/strict";
import { D, rankOf } from "../src/games/cards.js";
import {
  T, evalClassicRanks, evalTwoVTwoRanks, beatsTwoVTwo, evalGuandanRanks, beatsGuandan,
  resolvePlay, findHintFor, gdLevelRank, gdValue,
} from "../src/games/combos.js";

const classic = (cards, prev = null, ctx = { mode: "classic" }) => resolvePlay(cards, ctx, prev);
const R = (cards) => cards.map(rankOf);

test("2v2 bomb ladder: 4-bomb < double joker < 5-bomb < 6-bomb < triple joker < 7-bomb < 8-bomb < four jokers", () => {
  // card ids for ranks: rank 3 -> ids 0..3; second deck +54. Jokers: 52,53,106,107.
  const b4 = evalTwoVTwoRanks(R([0, 1, 2, 3]));
  const r2 = evalTwoVTwoRanks(R([52, 53]));
  const b5 = evalTwoVTwoRanks(R([4, 5, 6, 7, 58]));
  const b6 = evalTwoVTwoRanks(R([8, 9, 10, 11, 62, 63]));
  const r3 = evalTwoVTwoRanks(R([52, 53, 106]));
  const b7 = evalTwoVTwoRanks(R([12, 13, 14, 15, 66, 67, 68]));
  const b8 = evalTwoVTwoRanks(R([16, 17, 18, 19, 70, 71, 72, 73]));
  const r4 = evalTwoVTwoRanks(R([52, 53, 106, 107]));
  const ladder = [b4, r2, b5, b6, r3, b7, b8, r4];
  for (let i = 0; i < ladder.length; i++) {
    assert.ok(ladder[i].type === D.BOMB || ladder[i].type === D.ROCKET, `tier ${i}`);
    for (let j = 0; j < i; j++) assert.equal(beatsTwoVTwo(ladder[i], ladder[j]), true, `${i} beats ${j}`);
    for (let j = i + 1; j < ladder.length; j++) assert.equal(beatsTwoVTwo(ladder[i], ladder[j]), false, `${i} loses ${j}`);
  }
  assert.equal(b4.tier, 1); assert.equal(r2.tier, 2); assert.equal(b5.tier, 3); assert.equal(b6.tier, 4);
  assert.equal(r3.tier, 5); assert.equal(b7.tier, 6); assert.equal(b8.tier, 7); assert.equal(r4.tier, 8);
});

test("2v2 allows 3+1 / plane+singles / four+two, DDZ4 does not", () => {
  const c31 = evalTwoVTwoRanks(R([0, 1, 2, 4]));
  assert.equal(c31.type, D.TRIPLE_ONE);
  const c41 = resolvePlay([0, 1, 2, 4], { mode: "ddz4" }, null);
  assert.equal(c41.type, D.INVALID);
  const fourTwo = evalTwoVTwoRanks(R([0, 1, 2, 3, 4, 8]));
  assert.equal(fourTwo.type, D.FOUR_TWO);
  const planeOne = evalTwoVTwoRanks(R([0, 1, 2, 4, 5, 6, 8, 12]));
  assert.equal(planeOne.type, D.PLANE_ONE);
  const planeTwo = evalTwoVTwoRanks(R([0, 1, 2, 4, 5, 6, 8, 9, 12, 13]));
  assert.equal(planeTwo.type, D.PLANE_TWO);
});

test("Guandan basic types, level-card ordering, flush and bomb hierarchy", () => {
  const lvA = 14; // playing A: A cards are level cards
  assert.equal(evalGuandanRanks(R([0]), lvA).value, 3);
  assert.equal(evalGuandanRanks(R([44]), lvA).value, 16); // A (rank index 11*4=44) becomes level card
  assert.equal(evalGuandanRanks(R([52]), lvA).value, 17); // small joker
  assert.equal(evalGuandanRanks(R([53]), lvA).value, 18); // big joker
  // 4-bomb (rank 3) vs flush vs 5-bomb
  const b4 = evalGuandanRanks(R([0, 1, 2, 3]), lvA);
  const flush = evalGuandanRanks(R([0, 4, 8, 12, 16]), lvA, true); // 3,4,5,6,7 same suit
  assert.equal(flush.type, T.FLUSH);
  const b5 = evalGuandanRanks(R([4, 5, 6, 7, 58]), lvA);
  assert.equal(b4.type, T.BOMB); assert.equal(b5.type, T.BOMB);
  assert.equal(beatsGuandan(flush, b4), true);
  assert.equal(beatsGuandan(b5, flush), true);
  assert.equal(beatsGuandan(b4, b5), false);
  // straight and pair sequence and plate
  assert.equal(evalGuandanRanks(R([0, 5, 10, 15, 19]), lvA).type, T.STRAIGHT);
  assert.equal(evalGuandanRanks(R([0, 1, 4, 5, 8, 9]), lvA).type, T.PAIR_SEQ);
  assert.equal(evalGuandanRanks(R([0, 1, 2, 4, 5, 6]), lvA).type, T.PLATE);
  assert.equal(evalGuandanRanks(R([52, 53]), lvA).value, 18); // pair of jokers
});

test("Guandan wild card (逢人配) forms straight, flush and bombs", () => {
  const level = 5;
  const lr = gdLevelRank(level);
  const wild = [(lr - 3) * 4 + 2, (lr - 3) * 4 + 2 + 54];
  const ctx = { mode: "gd", wildIds: wild, levelRank: lr };
  // natural 3,4,?,6,7 + wild -> straight 3-7
  const straight = resolvePlay([0, 5, wild[0], 15, 19], ctx, null);
  assert.equal(straight.type, T.STRAIGHT);
  // same suit non-wild with wild -> flush
  const flush = resolvePlay([0, 4, wild[0], 12, 16], ctx, null);
  assert.equal(flush.type, T.FLUSH);
  // 3 natural + wild = 4-bomb
  const bomb = resolvePlay([8, 9, 10, wild[0]], ctx, null);
  assert.equal(bomb.type, T.BOMB);
  assert.equal(bomb.length, 4);
  assert.equal(beatsGuandan(bomb, evalGuandanRanks(R([0, 1, 2, 3]), lr)), true); // higher rank 5? natural rank: 8=5; level card 5? actually rank 5 is level -> value 16
});

test("classic laizi: soft/hard/pure bombs and substitution", () => {
  // wild rank 5 => ids 8..11; rank 3 => ids 0..3
  const ctx = { mode: "classic", wildRanks: [5], longBomb: false };
  // pair of 3 with a wild and a 3
  const pair = resolvePlay([0, 8], ctx, null);
  assert.equal(pair.type, D.PAIR);
  assert.equal(pair.value, 3);
  // wild single can represent a higher single (matches frontend wildcard hint logic)
  const single = resolvePlay([8], ctx, null);
  assert.ok(single && single.type === D.SINGLE && single.value >= 3);
  // 3 natural + wild = soft bomb
  const soft = resolvePlay([0, 1, 2, 8], ctx, null);
  assert.equal(soft.type, D.BOMB); assert.equal(soft.bombKind, "soft");
  // 4 natural 6s = hard bomb
  const hard = resolvePlay([12, 13, 14, 15], ctx, null);
  assert.equal(hard.type, D.BOMB); assert.equal(hard.bombKind, "hard");
  // 4 wilds = pure bomb
  const pure = resolvePlay([8, 9, 10, 11], ctx, null);
  assert.equal(pure.type, D.BOMB); assert.equal(pure.bombKind, "pure");
  // hierarchy among 4-card bombs: soft < hard < pure; same kind compares value
  const prevSoft = { type: D.BOMB, value: 15, length: 4, bombKind: "soft" };
  assert.equal(resolvePlay([12, 13, 14, 15], ctx, prevSoft).bombKind, "hard");
  const prevHard = { type: D.BOMB, value: 14, length: 4, bombKind: "hard" };
  assert.equal(resolvePlay([8, 9, 10, 11], ctx, prevHard).bombKind, "pure");
});

test("hint finder returns server-accepted plays for every mode", () => {
  const hand = [0, 4, 8, 12, 16, 20, 52, 53, 58, 62];
  const prevSingle = { type: D.SINGLE, value: 5, length: 1 };
  const h1 = findHintFor(hand, prevSingle, { mode: "classic", wildRanks: [], longBomb: false });
  assert.ok(h1 && resolvePlay(h1.cards, { mode: "classic" }, prevSingle).type !== D.INVALID);
  const h2 = findHintFor(hand, { type: D.BOMB, value: 3, length: 4, tier: 1 }, { mode: "2v2" });
  assert.ok(h2 && beatsTwoVTwo(resolvePlay(h2.cards, { mode: "2v2" }, null), { type: D.BOMB, value: 3, length: 4, tier: 1 }));
  const lr = gdLevelRank(5);
  const ctx = { mode: "gd", wildIds: [(lr - 3) * 4 + 2, (lr - 3) * 4 + 2 + 54], levelRank: lr };
  const h3 = findHintFor([0, 4, 8, 12, 16, 52, 53], { type: T.SINGLE, value: 10, length: 1 }, ctx);
  assert.ok(h3);
  assert.equal(resolvePlay(h3.cards, ctx, { type: T.SINGLE, value: 10, length: 1 }).type, T.SINGLE);
});
