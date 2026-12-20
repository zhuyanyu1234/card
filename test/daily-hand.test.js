import test from "node:test";
import assert from "node:assert/strict";
import {
  beijingDayKey,
  hashSeed,
  pickDailyCards,
  dailyHandCardHtml,
} from "../frontend/src/app/daily-hand.js";

test("beijing day key is a UTC+8 date string", () => {
  // 2026-12-20 16:00 UTC = 北京 2026-12-21 00:00
  assert.equal(beijingDayKey(Date.UTC(2026, 11, 20, 15, 59)), "2026-12-20");
  assert.equal(beijingDayKey(Date.UTC(2026, 11, 20, 16, 0)), "2026-12-21");
  assert.match(beijingDayKey(), /^\d{4}-\d{2}-\d{2}$/);
});

test("same seed yields the same hand, different seeds differ", () => {
  const a1 = pickDailyCards("dev-1:2026-12-20");
  const a2 = pickDailyCards("dev-1:2026-12-20");
  const b = pickDailyCards("dev-2:2026-12-20");
  const c = pickDailyCards("dev-1:2026-12-21");
  assert.deepEqual(a1, a2);
  assert.notDeepEqual(a1, b);
  assert.notDeepEqual(a1, c);
});

test("hand always has 5 unique cards, valid shape, sorted ascending with joker last", () => {
  const RANKS = new Set(["A","2","3","4","5","6","7","8","9","10","J","Q","K"]);
  const SUITS = new Set(["♠","♥","♣","♦"]);
  const ORDER = { A:14,K:13,Q:12,J:11,"10":10,"9":9,"8":8,"7":7,"6":6,"5":5,"4":4,"3":3,"2":2 };
  let jokerHands = 0;
  for (let i = 0; i < 300; i++) {
    const cards = pickDailyCards(`seed-${i}`);
    assert.equal(cards.length, 5);
    const keys = new Set(cards.map((c) => (c.joker ? "JOKER" : c.rank + c.suit)));
    assert.equal(keys.size, 5, "不应有重复牌");
    let jokers = 0;
    for (const c of cards) {
      if (c.joker) {
        jokers++;
        assert.ok(c.big === true || c.big === false);
        assert.equal(c.suit, "");
      } else {
        assert.ok(RANKS.has(c.rank), c.rank);
        assert.ok(SUITS.has(c.suit), c.suit);
        assert.equal(c.red, c.suit === "♥" || c.suit === "♦");
      }
    }
    assert.ok(jokers <= 1, "最多一张王");
    if (jokers) jokerHands++;
    const normal = cards.filter((c) => !c.joker);
    for (let k = 1; k < normal.length; k++) {
      assert.ok(ORDER[normal[k].rank] >= ORDER[normal[k - 1].rank], "点数应升序");
    }
    if (jokers) assert.ok(cards[4].joker, "王固定在最后");
  }
  // 20% 概率出王：300 手大约 40~90 手含王（宽松区间，避免概率抖动误报）
  assert.ok(jokerHands > 20 && jokerHands < 100, `joker 比例异常: ${jokerHands}`);
});

test("hashSeed is stable and well spread", () => {
  assert.equal(hashSeed("abc"), hashSeed("abc"));
  assert.notEqual(hashSeed("abc"), hashSeed("abd"));
});

test("card html keeps fan slot classes and joker structure", () => {
  const h1 = dailyHandCardHtml({ rank: "10", suit: "♠", red: false, joker: false }, 0);
  assert.match(h1, /class="pcard c1"/);
  assert.match(h1, /card__corner--br/);
  const h5 = dailyHandCardHtml({ rank: "K", suit: "♦", red: true, joker: false }, 4);
  assert.match(h5, /class="pcard red c5"/);
  const hj = dailyHandCardHtml({ rank: "大", suit: "", red: false, joker: true, big: true }, 4);
  assert.match(hj, /class="pcard joker red c5"/);
  assert.match(hj, /<svg/);
});
