/**
 * 跑得快规则：48 张牌型（顺子/连对/飞机等）求值与合法性校验。
 */
import { rankValue } from "../core/cards.js";

export var PDK_DECK = Array.from({ length: 52 }, (e, t) => t).filter(
    (e) => (e !== 47 && e < 48) || e === 51,
  ),
  PDK_TYPES = {
    INVALID: "invalid",
    SINGLE: "single",
    PAIR: "pair",
    TRIPLE: "triple",
    TRIPLE_TWO: "triple_two",
    STRAIGHT: "straight",
    STRAIGHT_PAIR: "straight_pair",
    PLANE: "plane",
    PLANE_TWO: "plane_two",
    BOMB: "bomb",
  },
  PDK_MAX_RANK = 14;

export function countPdkRanks(e) {
  let t = /* @__PURE__ */ new Map();
  for (let u of e) {
    let n = rankValue(u);
    t.set(n, (t.get(n) || 0) + 1);
  }
  return t;
}

export function isConsecutivePdk(e) {
  for (let t = 1; t < e.length; t++) if (e[t] !== e[t - 1] + 1) return false;
  return true;
}

export function evaluatePdkCombo(e) {
  let t = e.length;
  if (t === 0) return { type: PDK_TYPES.INVALID, value: 0, length: 0 };
  if (new Set(e).size !== t)
    return { type: PDK_TYPES.INVALID, value: 0, length: 0 };
  if (e.some((i) => !Number.isInteger(i) || i < 0 || i > 51))
    return { type: PDK_TYPES.INVALID, value: 0, length: 0 };
  let u = countPdkRanks(e),
    n = [...u.entries()].sort((i, l) => i[0] - l[0]).map((i) => i[0]),
    a = (i) => n.filter((l) => u.get(l) === i);
  if (t === 1) return { type: PDK_TYPES.SINGLE, value: n[0], length: 1 };
  if (t === 2 && u.size === 1)
    return { type: PDK_TYPES.PAIR, value: n[0], length: 1 };
  if (t === 3 && u.size === 1)
    return { type: PDK_TYPES.TRIPLE, value: n[0], length: 1 };
  if (t === 4 && u.size === 1)
    return { type: PDK_TYPES.BOMB, value: n[0], length: 1 };
  if (t === 5 && a(3).length === 1 && a(2).length === 1)
    return { type: PDK_TYPES.TRIPLE_TWO, value: a(3)[0], length: 1 };
  if (t >= 5 && u.size === t && n[t - 1] <= PDK_MAX_RANK && isConsecutivePdk(n))
    return { type: PDK_TYPES.STRAIGHT, value: n[n.length - 1], length: t };
  if (
    t >= 4 &&
    t % 2 === 0 &&
    a(2).length === t / 2 &&
    n[n.length - 1] <= PDK_MAX_RANK &&
    isConsecutivePdk(n)
  )
    return {
      type: PDK_TYPES.STRAIGHT_PAIR,
      value: n[n.length - 1],
      length: t / 2,
    };
  if (
    t >= 6 &&
    t % 3 === 0 &&
    a(3).length === t / 3 &&
    n[n.length - 1] <= PDK_MAX_RANK &&
    isConsecutivePdk(n)
  )
    return { type: PDK_TYPES.PLANE, value: n[n.length - 1], length: t / 3 };
  if (t >= 10 && t % 5 === 0) {
    let i = t / 5,
      l = a(3),
      s = a(2);
    if (
      l.length === i &&
      s.length === i &&
      l[l.length - 1] <= PDK_MAX_RANK &&
      isConsecutivePdk(l)
    )
      return { type: PDK_TYPES.PLANE_TWO, value: l[l.length - 1], length: i };
  }
  return { type: PDK_TYPES.INVALID, value: 0, length: 0 };
}
