/**
 * 四人斗地主 / 2V2 的牌型求值与炸弹阶梯。
 */
import { rankValue } from "../core/cards.js";
import { DDZ_TYPES } from "./ddz.js";

export function rankValueMod(e) {
  return rankValue(e % 54);
}

export var DECK_108 = Array.from({ length: 108 }, (e, t) => t),
  DECK_108_BIG = DECK_108.filter((e) => rankValueMod(e) >= 6);

export function bombTierBySize(e, t) {
  if (e.type === DDZ_TYPES.ROCKET)
    return t === "2v2" ? (e.length === 2 ? 2 : e.length === 3 ? 5 : 8) : 9;
  if (e.type !== DDZ_TYPES.BOMB) return 0;
  let u = e.length;
  return t === "2v2"
    ? u === 4
      ? 1
      : u === 5
        ? 3
        : u === 6
          ? 4
          : u === 7
            ? 6
            : 7
    : u;
}

export function evaluateVariantCombo(e, t) {
  let u = e.length;
  if (u === 0) return { type: DDZ_TYPES.INVALID, value: 0, length: 0 };
  if (new Set(e).size !== u)
    return { type: DDZ_TYPES.INVALID, value: 0, length: 0 };
  let n = /* @__PURE__ */ new Map();
  for (let f of e) {
    let F = rankValueMod(f);
    n.set(F, (n.get(F) || 0) + 1);
  }
  let a = [...n.entries()].sort((f, F) => f[0] - F[0]),
    i = a.map((f) => f[0]),
    l = a.map((f) => f[1]),
    s = (n.get(16) || 0) + (n.get(17) || 0),
    o = (f) => i.filter((F) => n.get(F) === f);
  if (s === u && u >= 2 && u <= 4 && n.size > 1)
    if (t === "ddz4") {
      if (u === 4)
        return { type: DDZ_TYPES.ROCKET, value: 100, length: 4, tier: 9 };
    } else
      return {
        type: DDZ_TYPES.ROCKET,
        value: 100,
        length: u,
        tier: u === 2 ? 2 : u === 3 ? 5 : 8,
      };
  if (u >= 4 && u <= 8 && n.size === 1)
    return {
      type: DDZ_TYPES.BOMB,
      value: i[0],
      length: u,
      tier: bombTierBySize({ type: DDZ_TYPES.BOMB, length: u }, t),
    };
  if (u === 1) return { type: DDZ_TYPES.SINGLE, value: i[0], length: 1 };
  if (u === 2 && n.size === 1)
    return { type: DDZ_TYPES.PAIR, value: i[0], length: 1 };
  if (u === 3 && n.size === 1)
    return { type: DDZ_TYPES.TRIPLE, value: i[0], length: 1 };
  if (u === 4 && t === "2v2" && o(3).length === 1 && o(1).length === 1)
    return { type: DDZ_TYPES.TRIPLE_ONE, value: o(3)[0], length: 1 };
  if (u === 5 && o(3).length === 1 && o(2).length === 1)
    return { type: DDZ_TYPES.TRIPLE_TWO, value: o(3)[0], length: 1 };
  let p = l.every((f) => f === 1),
    m = l.every((f) => f === 2);
  if (u >= 5 && p && isConsecutiveRanks(i) && i[i.length - 1] <= 14)
    return { type: DDZ_TYPES.STRAIGHT, value: i[i.length - 1], length: u };
  if (
    u >= 6 &&
    u % 2 === 0 &&
    n.size === u / 2 &&
    m &&
    n.size >= 3 &&
    isConsecutiveRanks(i) &&
    i[i.length - 1] <= 14
  )
    return {
      type: DDZ_TYPES.STRAIGHT_PAIR,
      value: i[i.length - 1],
      length: i.length,
    };
  let h = i.filter((f) => n.get(f) === 3 && f <= 14).sort((f, F) => f - F);
  for (let f of splitRankRuns(h)) {
    let F = f.length;
    if (F < 2) continue;
    let g = F * 3;
    if (u === g)
      return { type: DDZ_TYPES.PLANE, value: f[f.length - 1], length: F };
    let E = analyzeRemainderEx(n, f, 3);
    if (!f.some((y) => E.valueHas(y))) {
      if (
        t === "2v2" &&
        u === g + F &&
        E.total === F &&
        E.maxPerValue <= 2 &&
        !E.isJokerPair
      )
        return { type: DDZ_TYPES.PLANE_ONE, value: f[f.length - 1], length: F };
      if (u === g + 2 * F && E.total === 2 * F && E.allPairs && !E.hasJoker)
        return { type: DDZ_TYPES.PLANE_TWO, value: f[f.length - 1], length: F };
    }
  }
  if (t === "2v2" && (u === 6 || u === 8))
    for (let f of o(4)) {
      let F = analyzeRemainderEx(n, [f], 4);
      if (!F.valueHas(f)) {
        if (u === 6 && F.total === 2 && F.maxPerValue <= 2 && !F.isJokerPair)
          return { type: DDZ_TYPES.FOUR_TWO, value: f, length: 1 };
        if (u === 8 && F.total === 4 && F.allPairs && !F.hasJoker)
          return { type: DDZ_TYPES.FOUR_TWO_PAIR, value: f, length: 1 };
      }
    }
  return { type: DDZ_TYPES.INVALID, value: 0, length: 0 };
}

export function isConsecutiveRanks(e) {
  for (let t = 1; t < e.length; t++) if (e[t] !== e[t - 1] + 1) return false;
  return true;
}

export function splitRankRuns(e) {
  let t = [],
    u = [];
  for (let n of e)
    u.length === 0 || n === u[u.length - 1] + 1
      ? u.push(n)
      : (u.length >= 2 && t.push(u), (u = [n]));
  return (u.length >= 2 && t.push(u), t);
}

export function analyzeRemainderEx(e, t, u) {
  let n = new Map(e);
  for (let m of t) {
    let h = (n.get(m) || 0) - u;
    h <= 0 ? n.delete(m) : n.set(m, h);
  }
  let a = 0,
    i = 0,
    l = 1 / 0,
    s = false;
  for (let [m, h] of n)
    ((a += h),
      (i = Math.max(i, h)),
      (l = Math.min(l, h)),
      m >= 16 && (s = true));
  let o = n.size === 2 && n.get(16) === 1 && n.get(17) === 1,
    p = a > 0 && l === 2 && i === 2;
  return {
    total: a,
    maxPerValue: i,
    allPairs: p,
    isJokerPair: o,
    hasJoker: s,
    valueHas: (m) => n.has(m),
    size: n.size,
  };
}
