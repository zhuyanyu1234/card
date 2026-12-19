/**
 * 三人斗地主牌型求值与规则：单/对/三带/顺子/连对/飞机/四带二/炸弹/王炸，含癞子场约束与出牌校验。
 */
import { rankValue } from "../core/cards.js";

export var BOMB_KINDS = { soft: 0, hard: 1, pure: 2 },
  DDZ_TYPES = {
    INVALID: "invalid",
    SINGLE: "single",
    PAIR: "pair",
    TRIPLE: "triple",
    TRIPLE_ONE: "triple_one",
    TRIPLE_TWO: "triple_two",
    STRAIGHT: "straight",
    STRAIGHT_PAIR: "straight_pair",
    PLANE: "plane",
    PLANE_ONE: "plane_one",
    PLANE_TWO: "plane_two",
    FOUR_TWO: "four_two",
    FOUR_TWO_PAIR: "four_two_pair",
    BOMB: "bomb",
    ROCKET: "rocket",
  };

export function countDdzPowers(e) {
  let t = /* @__PURE__ */ new Map();
  for (let u of e) {
    let n = rankValue(u);
    t.set(n, (t.get(n) || 0) + 1);
  }
  return t;
}

export function evaluateDdzCombo(e, t = {}) {
  let u = e.length;
  return u === 0
    ? { type: DDZ_TYPES.INVALID, value: 0, length: 0 }
    : new Set(e).size !== u
      ? { type: DDZ_TYPES.INVALID, value: 0, length: 0 }
      : classifyDdzCounts(countDdzPowers(e), u, t);
}

export function classifyDdzCounts(e, t, u = {}) {
  let n = !!u.longBomb,
    a = [...e.entries()].filter(([, g]) => g > 0).sort((g, E) => g[0] - E[0]),
    i = a.map((g) => g[1]),
    l = a.map((g) => g[0]),
    s = Math.max(...i),
    o = (g) => l.filter((E) => e.get(E) === g);
  if (t === 2 && e.get(16) === 1 && e.get(17) === 1)
    return { type: DDZ_TYPES.ROCKET, value: 100, length: 1 };
  if (t >= 4 && e.size === 1 && (t === 4 || n))
    return { type: DDZ_TYPES.BOMB, value: l[0], length: t };
  if (t === 1) return { type: DDZ_TYPES.SINGLE, value: l[0], length: 1 };
  if (t === 2 && e.size === 1 && s === 2)
    return { type: DDZ_TYPES.PAIR, value: l[0], length: 1 };
  if (t === 3 && e.size === 1 && s === 3)
    return { type: DDZ_TYPES.TRIPLE, value: l[0], length: 1 };
  if (t === 4 && o(3).length === 1 && o(1).length === 1)
    return { type: DDZ_TYPES.TRIPLE_ONE, value: o(3)[0], length: 1 };
  if (t === 5 && o(3).length === 1 && o(2).length === 1 && o(2)[0] <= 15)
    return { type: DDZ_TYPES.TRIPLE_TWO, value: o(3)[0], length: 1 };
  let p = i.every((g) => g === 1),
    m = i.every((g) => g === 2);
  if (t >= 5 && p && isStraightValues(l) && l[l.length - 1] <= 14)
    return { type: DDZ_TYPES.STRAIGHT, value: l[l.length - 1], length: t };
  if (
    t >= 6 &&
    t % 2 === 0 &&
    e.size === t / 2 &&
    m &&
    e.size >= 3 &&
    isStraightValues(l) &&
    l[l.length - 1] <= 14
  )
    return {
      type: DDZ_TYPES.STRAIGHT_PAIR,
      value: l[l.length - 1],
      length: l.length,
    };
  let h = l.filter((g) => e.get(g) === 3).sort((g, E) => g - E),
    f = splitStraights(h.filter((g) => g <= 14));
  for (let g of f) {
    let E = g.length;
    if (E < 2) continue;
    let y = E * 3;
    if (t === y)
      return { type: DDZ_TYPES.PLANE, value: g[g.length - 1], length: E };
    if (t === y + E) {
      let C = analyzeRemainder(e, g, 3);
      if (C.total === E && C.maxPerValue <= 2 && !C.isJokerPair)
        return { type: DDZ_TYPES.PLANE_ONE, value: g[g.length - 1], length: E };
    }
    if (t === y + 2 * E) {
      let C = analyzeRemainder(e, g, 3);
      if (C.total === 2 * E && C.allPairs && !C.hasJoker)
        return { type: DDZ_TYPES.PLANE_TWO, value: g[g.length - 1], length: E };
    }
  }
  let F = o(4);
  if (F.length >= 1)
    for (let g of F) {
      let E = analyzeRemainder(e, [g], 4);
      if (t === 6 && E.total === 2 && !E.isJokerPair)
        return { type: DDZ_TYPES.FOUR_TWO, value: g, length: 1 };
      if (t === 8 && E.total === 4 && E.allPairs && !E.hasJoker)
        return { type: DDZ_TYPES.FOUR_TWO_PAIR, value: g, length: 1 };
    }
  return { type: DDZ_TYPES.INVALID, value: 0, length: 0 };
}

export function isStraightValues(e) {
  for (let t = 1; t < e.length; t++) if (e[t] !== e[t - 1] + 1) return false;
  return true;
}

export function splitStraights(e) {
  let t = [],
    u = [];
  for (let n of e)
    u.length === 0 || n === u[u.length - 1] + 1
      ? u.push(n)
      : (u.length >= 2 && t.push(u), (u = [n]));
  return (u.length >= 2 && t.push(u), t);
}

export function analyzeRemainder(e, t, u) {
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
    size: n.size,
  };
}

export function canBeatDdzCombo(e, t) {
  if (!e || e.type === DDZ_TYPES.INVALID) return false;
  if (!t || t.type === DDZ_TYPES.INVALID) return true;
  if (t.type === DDZ_TYPES.ROCKET) return false;
  if (e.type === DDZ_TYPES.ROCKET) return true;
  if (e.type === DDZ_TYPES.BOMB) {
    if (t.type === DDZ_TYPES.BOMB) {
      let u = Math.max(4, e.length || 4),
        n = Math.max(4, t.length || 4);
      if (u !== n) return u > n;
      let a = BOMB_KINDS[e.bombKind] ?? BOMB_KINDS.hard,
        i = BOMB_KINDS[t.bombKind] ?? BOMB_KINDS.hard;
      return a !== i ? a > i : e.value > t.value;
    }
    return true;
  }
  return t.type === DDZ_TYPES.BOMB || e.type !== t.type || e.length !== t.length
    ? false
    : e.value > t.value;
}

export function checkDdzPlay(e, t) {
  let u = evaluateDdzCombo(e);
  return u.type === DDZ_TYPES.INVALID
    ? { ok: false, reason: "\u724C\u578B\u4E0D\u5408\u6CD5", combo: u }
    : canBeatDdzCombo(u, t)
      ? { ok: true, combo: u }
      : {
          ok: false,
          reason:
            "\u724C\u4E0D\u591F\u5927\u6216\u724C\u578B\u4E0D\u5339\u914D",
          combo: u,
        };
}

export var STRAIGHT_VALUES = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

export function getWildShapeLimits(e, t, u, n, a = false) {
  if (!e || e.type === DDZ_TYPES.INVALID) return null;
  if (e.type === DDZ_TYPES.ROCKET) return { impossible: true };
  let i = e.length || 1,
    l,
    s,
    o,
    p = false;
  switch (e.type) {
    case DDZ_TYPES.SINGLE:
      ((l = 1), (s = 1), (o = 1));
      break;
    case DDZ_TYPES.PAIR:
      ((l = 1), (s = 2), (o = 2));
      break;
    case DDZ_TYPES.TRIPLE:
      ((l = 1), (s = 3), (o = 3));
      break;
    case DDZ_TYPES.TRIPLE_ONE:
      ((l = 2), (s = 3), (o = 4));
      break;
    case DDZ_TYPES.TRIPLE_TWO:
      ((l = 2), (s = 3), (o = 5));
      break;
    case DDZ_TYPES.BOMB:
      ((l = 1), (s = a ? t : 4), (o = a ? t : 4));
      break;
    case DDZ_TYPES.STRAIGHT:
      ((l = i), (s = 1), (o = i), (p = true));
      break;
    case DDZ_TYPES.STRAIGHT_PAIR:
      ((l = i), (s = 2), (o = 2 * i), (p = true));
      break;
    case DDZ_TYPES.PLANE:
      ((l = i), (s = 3), (o = 3 * i), (p = true));
      break;
    case DDZ_TYPES.PLANE_ONE:
      ((l = 2 * i), (s = 3), (o = 4 * i));
      break;
    case DDZ_TYPES.PLANE_TWO:
      ((l = 2 * i), (s = 3), (o = 5 * i));
      break;
    case DDZ_TYPES.FOUR_TWO:
      ((l = 3), (s = 4), (o = 6));
      break;
    case DDZ_TYPES.FOUR_TWO_PAIR:
      ((l = 3), (s = 4), (o = 8));
      break;
    default:
      return null;
  }
  let m = u === 1 ? [...n.keys()][0] : -1,
    h = (a ? t >= 4 : t === 4) && u <= 1 && (u === 0 || m <= 15);
  if (t !== o && !h) return { impossible: true };
  let f = h ? Math.max(l, 1) : l,
    F = h ? Math.max(s, 4, t) : s,
    g = p ? f : 1 / 0,
    E = p && !h ? 14 : 15;
  if (u > f) return { impossible: true };
  for (let y of n.values()) if (y > F) return { impossible: true };
  if (p && !h) {
    let y = 1 / 0,
      C = -1 / 0;
    for (let k of n.keys()) {
      if (k > 14) return { impossible: true };
      (k < y && (y = k), k > C && (C = k));
    }
    if (C - y + 1 > g) return { impossible: true };
  }
  return { maxDistinct: f, maxPer: F, maxSpan: g, maxValue: E };
}

export function checkWildPlay(e, t, u, n = null) {
  if (e.length === 0)
    return { ok: false, reason: "\u672A\u9009\u62E9\u4EFB\u4F55\u724C" };
  if (new Set(e).size !== e.length)
    return { ok: false, reason: "\u63D0\u4EA4\u4E86\u91CD\u590D\u7684\u724C" };
  if (u == null) return checkDdzPlay(e, t);
  let a = n != null,
    i = (b) => b === u || (n != null && b === n),
    l = [],
    s = /* @__PURE__ */ new Map();
  for (let b of e) {
    let T = rankValue(b);
    i(T) ? l.push(b) : s.set(T, (s.get(T) || 0) + 1);
  }
  if (l.length === 0) {
    let b = evaluateDdzCombo(e);
    if (b.type === DDZ_TYPES.INVALID)
      return { ok: false, reason: "\u724C\u578B\u4E0D\u5408\u6CD5", combo: b };
    let T = detectBombKind(e, u, b, n);
    return (
      T && (b.bombKind = T),
      canBeatDdzCombo(b, t)
        ? { ok: true, combo: b }
        : {
            ok: false,
            reason:
              "\u724C\u4E0D\u591F\u5927\u6216\u724C\u578B\u4E0D\u5339\u914D",
            combo: b,
          }
    );
  }
  let o = getWildShapeLimits(t, e.length, s.size, s, a);
  if (o && o.impossible)
    return {
      ok: false,
      reason: "\u724C\u578B\u4E0D\u5408\u6CD5\u6216\u4E0D\u591F\u5927",
    };
  let p = [],
    m = [],
    h = /* @__PURE__ */ new Map(),
    f = new Set(s.keys()),
    F = f.size,
    g = l.map((b) => rankValue(b)).sort((b, T) => b - T),
    E = (b, T) => {
      if (T === 0) {
        let S = new Map(s);
        for (let ue of m) S.set(ue, (S.get(ue) || 0) + 1);
        if (!a) {
          for (let [, ue] of S) if (ue > 4) return;
        }
        let R = classifyDdzCounts(S, e.length, { longBomb: a });
        if (R.type === DDZ_TYPES.INVALID) return;
        let U = detectBombKind(e, u, R, n);
        if ((U && (R.bombKind = U), !canBeatDdzCombo(R, t))) return;
        let Z = [...m]
          .sort((ue, N) => ue - N)
          .reduce((ue, N, he) => ue + Math.abs(N - g[he]), 0);
        p.push({ combo: R, dist: Z });
        return;
      }
      for (let S = b; S < STRAIGHT_VALUES.length; S++) {
        let R = STRAIGHT_VALUES[S],
          U = o ? o.maxPer : a ? e.length : 4;
        if ((s.get(R) || 0) + (h.get(R) || 0) + 1 > U) continue;
        let Z = !f.has(R);
        if (o && Z) {
          if (F >= o.maxDistinct || R > o.maxValue) continue;
          let N = R,
            he = R;
          for (let de of f) (de < N && (N = de), de > he && (he = de));
          if (he - N + 1 > o.maxSpan) continue;
        }
        m.push(R);
        let ue = h.get(R) || 0;
        (h.set(R, ue + 1),
          Z && (f.add(R), F++),
          E(S, T - 1),
          Z && (f.delete(R), F--),
          ue === 0 ? h.delete(R) : h.set(R, ue),
          m.pop());
      }
    };
  if ((E(0, l.length), p.length === 0))
    return {
      ok: false,
      reason: t
        ? "\u724C\u578B\u4E0D\u5408\u6CD5\u6216\u4E0D\u591F\u5927"
        : "\u724C\u578B\u4E0D\u5408\u6CD5",
    };
  let y = p;
  if (l.length === e.length) {
    let b = y.filter(
      (T) =>
        T.combo.type === DDZ_TYPES.BOMB || T.combo.type === DDZ_TYPES.ROCKET,
    );
    b.length && (y = b);
  }
  let C = (b) =>
      b.combo.type === DDZ_TYPES.BOMB || b.combo.type === DDZ_TYPES.ROCKET,
    k =
      e.length === 4 &&
      l.length === 1 &&
      (() => {
        let b = /* @__PURE__ */ new Map();
        for (let T of e) {
          if (l.includes(T)) continue;
          let S = rankValue(T);
          b.set(S, (b.get(S) || 0) + 1);
        }
        return [...b.values()].some((T) => T === 3);
      })(),
    v = y.reduce((b, T) => {
      if (k) {
        let U = C(T) ? 1 : 0,
          Z = C(b) ? 1 : 0;
        if (U !== Z) return U > Z ? T : b;
      }
      if (T.dist !== b.dist) return T.dist < b.dist ? T : b;
      if (T.combo.value !== b.combo.value)
        return T.combo.value > b.combo.value ? T : b;
      let S = C(T) ? 1 : 0,
        R = C(b) ? 1 : 0;
      return S !== R && S > R ? T : b;
    }),
    q = detectBombKind(e, u, v.combo, n);
  return (q && (v.combo.bombKind = q), { ok: true, combo: v.combo });
}

export function detectBombKind(e, t, u = null, n = null) {
  let a = u || evaluateDdzCombo(e);
  if (a.type === DDZ_TYPES.ROCKET) return "rocket";
  if (a.type !== DDZ_TYPES.BOMB) return null;
  if (t == null) return "hard";
  let i = e.filter((l) => {
    let s = rankValue(l);
    return s === t || (n != null && s === n);
  }).length;
  return i === 0 ? "hard" : i === e.length ? "pure" : "soft";
}
