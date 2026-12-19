/**
 * 掼蛋规则：级牌与逢人配（红桃级牌）排序、牌型求值、炸弹阶级与压牌比较。
 */
import { rankValue } from "../core/cards.js";

export var GD_TYPES = {
    INVALID: "invalid",
    SINGLE: "single",
    PAIR: "pair",
    TRIPLE: "triple",
    TRIPLE_TWO: "triple_two",
    STRAIGHT: "straight",
    PAIR_SEQ: "pair_seq",
    PLATE: "plate",
    BOMB: "bomb",
    FLUSH: "flush",
    ROCKET: "rocket",
  },
  GD_ACE = 14,
  GD_RETURN_MAX = 10;

export function levelToRank(e) {
  return e === 2 ? 15 : e;
}

export function nextLevelRank(e) {
  return e >= GD_ACE ? GD_ACE : e === 2 ? 3 : e + 1;
}

export function isWildId(e, t) {
  return Array.isArray(t) && t.includes(e);
}

export function gdRankOfCard(e) {
  return rankValue(e % 54);
}

export function gdPowerOfCard(e, t) {
  let u = e % 54;
  if (u === 53) return 18;
  if (u === 52) return 17;
  let n = Math.floor(u / 4) + 3;
  return n === levelToRank(t) ? 16 : n;
}

export function sortGdCards(e, t) {
  return [...e].sort(
    (u, n) => gdPowerOfCard(u, t) - gdPowerOfCard(n, t) || u - n,
  );
}

export function gdWildRank(e, t) {
  return e === 16 ? 17 : e === 17 ? 18 : e === levelToRank(t) ? 16 : e;
}

export var GD_STRAIGHT_MAX = 14,
  GD_CARD_VALUES = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  GD_MAX_COPIES = 8,
  GD_BOMB_TIERS = { 4: 1, 5: 3, 6: 4, 7: 5, 8: 6 };

export function isConsecutiveGd(e) {
  for (let t = 1; t < e.length; t++) if (e[t] !== e[t - 1] + 1) return false;
  return true;
}

export function classifyGdCombo(e, t, u, n = false) {
  let a = [...e.entries()].filter(([, g]) => g > 0).sort((g, E) => g[0] - E[0]),
    i = a.map((g) => g[0]),
    l = a.map((g) => g[1]),
    s = (g) => i.filter((E) => e.get(E) === g),
    o = e.get(16) || 0,
    p = e.get(17) || 0,
    m = o + p;
  if (t === 4 && m === 4)
    return { type: GD_TYPES.ROCKET, value: 100, length: 4, tier: 7 };
  if (t >= 4 && t <= 8 && e.size === 1) {
    let g = i[0];
    return {
      type: GD_TYPES.BOMB,
      value: gdWildRank(g, u),
      length: t,
      tier: GD_BOMB_TIERS[t],
    };
  }
  if (t === 1)
    return { type: GD_TYPES.SINGLE, value: gdWildRank(i[0], u), length: 1 };
  if (t === 2)
    return e.size === 1
      ? { type: GD_TYPES.PAIR, value: gdWildRank(i[0], u), length: 1 }
      : o === 1 && p === 1
        ? { type: GD_TYPES.PAIR, value: 18, length: 1 }
        : { type: GD_TYPES.INVALID, value: 0, length: 0 };
  if (t === 3 && e.size === 1)
    return { type: GD_TYPES.TRIPLE, value: gdWildRank(i[0], u), length: 1 };
  if (t === 5) {
    let g = s(3);
    if (g.length === 1) {
      let E = new Map(e),
        y = g[0],
        C = E.get(y) - 3;
      C <= 0 ? E.delete(y) : E.set(y, C);
      let k = [...E.keys()],
        v = E.size === 2 && E.get(16) === 1 && E.get(17) === 1;
      if ((E.size === 1 && E.get(k[0]) === 2) || v)
        return {
          type: GD_TYPES.TRIPLE_TWO,
          value: gdWildRank(y, u),
          length: 1,
        };
    }
  }
  let h = l.every((g) => g === 1),
    f = l.every((g) => g === 2),
    F = l.every((g) => g === 3);
  return t === 5 && h && isConsecutiveGd(i) && i[4] <= GD_STRAIGHT_MAX
    ? n
      ? { type: GD_TYPES.FLUSH, value: i[4], length: 5, tier: 2 }
      : { type: GD_TYPES.STRAIGHT, value: i[4], length: 5 }
    : t >= 6 &&
        t % 2 === 0 &&
        e.size === t / 2 &&
        f &&
        isConsecutiveGd(i) &&
        i[i.length - 1] <= GD_STRAIGHT_MAX
      ? { type: GD_TYPES.PAIR_SEQ, value: i[i.length - 1], length: t / 2 }
      : t >= 6 &&
          t % 3 === 0 &&
          F &&
          isConsecutiveGd(i) &&
          i[i.length - 1] <= GD_STRAIGHT_MAX
        ? { type: GD_TYPES.PLATE, value: i[i.length - 1], length: t / 3 }
        : { type: GD_TYPES.INVALID, value: 0, length: 0 };
}

export function cardSuitIndex(e) {
  return (e % 54) % 4;
}

export function isAllSameSuit(e) {
  return (
    e.every((t) => t % 54 < 52) && new Set(e.map(cardSuitIndex)).size === 1
  );
}

export function evaluateGdCombo(e, t) {
  let u = e.length;
  if (u === 0) return { type: GD_TYPES.INVALID, value: 0, length: 0 };
  if (new Set(e).size !== u)
    return { type: GD_TYPES.INVALID, value: 0, length: 0 };
  let n = /* @__PURE__ */ new Map();
  for (let i of e) {
    let l = gdRankOfCard(i);
    n.set(l, (n.get(l) || 0) + 1);
  }
  let a = u === 5 && isAllSameSuit(e.filter((i) => i % 54 < 52));
  return classifyGdCombo(n, u, t, a);
}

export function gdBombWeight(e) {
  return e.type === GD_TYPES.ROCKET
    ? 7
    : e.type === GD_TYPES.FLUSH
      ? 2
      : (e.type === GD_TYPES.BOMB && GD_BOMB_TIERS[e.length]) || 0;
}

export function isGdBombType(e) {
  return (
    e.type === GD_TYPES.BOMB ||
    e.type === GD_TYPES.FLUSH ||
    e.type === GD_TYPES.ROCKET
  );
}

export function canBeatGdCombo(e, t) {
  if (!e || e.type === GD_TYPES.INVALID) return false;
  if (!t || t.type === GD_TYPES.INVALID) return true;
  let u = isGdBombType(e),
    n = isGdBombType(t);
  if (u && !n) return true;
  if (!u && n) return false;
  if (u && n) {
    let a = gdBombWeight(e),
      i = gdBombWeight(t);
    return a !== i ? a > i : e.value > t.value;
  }
  return e.type !== t.type || e.length !== t.length ? false : e.value > t.value;
}

export function checkGdPlay(e, t, u) {
  let n = evaluateGdCombo(e, u);
  return n.type === GD_TYPES.INVALID
    ? { ok: false, reason: "\u724C\u578B\u4E0D\u5408\u6CD5", combo: n }
    : canBeatGdCombo(n, t)
      ? { ok: true, combo: n }
      : {
          ok: false,
          reason:
            "\u724C\u4E0D\u591F\u5927\u6216\u724C\u578B\u4E0D\u5339\u914D",
          combo: n,
        };
}

export function checkGdWildPlay(e, t, u, n) {
  if (!Array.isArray(e) || e.length === 0)
    return { ok: false, reason: "\u672A\u9009\u62E9\u4EFB\u4F55\u724C" };
  if (new Set(e).size !== e.length)
    return { ok: false, reason: "\u63D0\u4EA4\u4E86\u91CD\u590D\u7684\u724C" };
  let a = Array.isArray(n) ? e.filter((E) => n.includes(E)) : [];
  if (a.length === 0) return checkGdPlay(e, t, u);
  let i = e.filter((E) => !n.includes(E)),
    l = /* @__PURE__ */ new Map();
  for (let E of i) {
    let y = gdRankOfCard(E);
    l.set(y, (l.get(y) || 0) + 1);
  }
  let s =
      i.every((E) => E % 54 < 52) &&
      new Set(i.filter((E) => E % 54 < 52).map(cardSuitIndex)).size <= 1,
    o = levelToRank(u),
    p = GD_CARD_VALUES,
    m = [],
    h = [],
    f = (E, y) => {
      if (y === 0) {
        let C = new Map(l);
        for (let q of h) C.set(q, (C.get(q) || 0) + 1);
        for (let [, q] of C) if (q > GD_MAX_COPIES) return;
        let k = classifyGdCombo(C, e.length, u, s);
        if (k.type === GD_TYPES.INVALID || !canBeatGdCombo(k, t)) return;
        let v = [...h]
          .sort((q, b) => q - b)
          .reduce((q, b) => q + Math.abs(b - o), 0);
        m.push({ combo: k, dist: v });
        return;
      }
      for (let C = E; C < p.length; C++) {
        let k = p[C];
        (l.get(k) || 0) + h.filter((v) => v === k).length + 1 > GD_MAX_COPIES ||
          (h.push(k), f(C, y - 1), h.pop());
      }
    };
  if ((f(0, a.length), m.length === 0))
    return {
      ok: false,
      reason: t
        ? "\u724C\u578B\u4E0D\u5408\u6CD5\u6216\u4E0D\u591F\u5927"
        : "\u724C\u578B\u4E0D\u5408\u6CD5",
    };
  let F = (E) => isGdBombType(E.combo),
    g = m;
  if (a.length === e.length) {
    let E = g.filter(F);
    E.length && (g = E);
  }
  return {
    ok: true,
    combo: g.reduce((E, y) =>
      y.dist !== E.dist
        ? y.dist < E.dist
          ? y
          : E
        : y.combo.value !== E.combo.value
          ? y.combo.value > E.combo.value
            ? y
            : E
          : F(y) !== F(E) && F(y)
            ? y
            : E,
    ).combo,
  };
}
