/**
 * 中国象棋规则：走子生成、将帅照面、将军/送将判定与合法走法过滤。
 */
export function xqCoord(e) {
  return { x: e % 9, y: Math.floor(e / 9) };
}

export function xqIndex(e, t) {
  return t * 9 + e;
}

export function xqInBounds(e, t) {
  return e >= 0 && e < 9 && t >= 0 && t < 10;
}

export function xqIsRed(e) {
  return !!e && e >= "A" && e <= "Z";
}

export function xqSameSide(e, t) {
  return !!e && xqIsRed(e) === t;
}

export function xqInPalace(e, t, u) {
  return e < 3 || e > 5 ? false : u ? t >= 7 && t <= 9 : t >= 0 && t <= 2;
}

export var XQ_ORTHO = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ],
  XQ_DIAG = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ],
  XQ_KNIGHT = [
    [1, 2, 0, 1],
    [-1, 2, 0, 1],
    [1, -2, 0, -1],
    [-1, -2, 0, -1],
    [2, 1, 1, 0],
    [2, -1, 1, 0],
    [-2, 1, -1, 0],
    [-2, -1, -1, 0],
  ];

export function xqPieceMoves(e, t) {
  let u = e[t];
  if (!u) return [];
  let n = xqIsRed(u),
    { x: a, y: i } = xqCoord(t),
    l = u.toUpperCase(),
    s = [],
    o = (p, m) => {
      if (!xqInBounds(p, m)) return false;
      let h = e[xqIndex(p, m)];
      return xqSameSide(h, n) ? false : (s.push(xqIndex(p, m)), !h);
    };
  if (l === "K") {
    for (let [p, m] of XQ_ORTHO) {
      let h = a + p,
        f = i + m;
      xqInPalace(h, f, n) && o(h, f);
    }
    return s;
  }
  if (l === "A") {
    for (let [p, m] of XQ_DIAG) {
      let h = a + p,
        f = i + m;
      xqInPalace(h, f, n) && o(h, f);
    }
    return s;
  }
  if (l === "E") {
    for (let [p, m] of XQ_DIAG) {
      let h = a + p * 2,
        f = i + m * 2;
      xqInBounds(h, f) &&
        ((n ? f < 5 : f > 4) || e[xqIndex(a + p, i + m)] || o(h, f));
    }
    return s;
  }
  if (l === "H") {
    for (let [p, m, h, f] of XQ_KNIGHT) {
      let F = a + p,
        g = i + m;
      xqInBounds(F, g) && (e[xqIndex(a + h, i + f)] || o(F, g));
    }
    return s;
  }
  if (l === "R") {
    for (let [p, m] of XQ_ORTHO)
      for (let h = 1; h < 10; h++) {
        let f = a + p * h,
          F = i + m * h;
        if (!xqInBounds(f, F)) break;
        let g = e[xqIndex(f, F)];
        if (xqSameSide(g, n) || (s.push(xqIndex(f, F)), g)) break;
      }
    return s;
  }
  if (l === "C") {
    for (let [p, m] of XQ_ORTHO) {
      let h = false;
      for (let f = 1; f < 10; f++) {
        let F = a + p * f,
          g = i + m * f;
        if (!xqInBounds(F, g)) break;
        let E = e[xqIndex(F, g)];
        if (!h) {
          if (!E) {
            s.push(xqIndex(F, g));
            continue;
          }
          h = true;
          continue;
        }
        if (E) {
          xqSameSide(E, n) || s.push(xqIndex(F, g));
          break;
        }
      }
    }
    return s;
  }
  return (
    l === "P" &&
      (o(a, i + (n ? -1 : 1)),
      (n ? i <= 4 : i >= 5) && (o(a - 1, i), o(a + 1, i))),
    s
  );
}

export function xqFindKing(e, t) {
  let u = t ? "K" : "k",
    n = e.indexOf(u);
  return n < 0 ? null : xqCoord(n);
}

export function xqKingsFacing(e) {
  let t = xqFindKing(e, true),
    u = xqFindKing(e, false);
  if (!t || !u || t.x !== u.x) return false;
  let n = Math.min(t.y, u.y) + 1,
    a = Math.max(t.y, u.y);
  for (let i = n; i < a; i++) if (e[i * 9 + t.x]) return false;
  return true;
}

export function xqIsAttacked(e, t, u, n) {
  let a = xqIndex(t, u);
  for (let i = 0; i < 90; i++) {
    let l = e[i];
    if (!(!l || xqIsRed(l) !== n) && xqPieceMoves(e, i).includes(a))
      return true;
  }
  return false;
}

export function xqKingSafe(e, t) {
  let u = xqFindKing(e, t);
  return !u || xqKingsFacing(e) ? true : xqIsAttacked(e, u.x, u.y, !t);
}

export function xqApplyMove(e, t, u) {
  let n = e.slice();
  return ((n[u] = n[t]), (n[t] = ""), n);
}

export function xqLegalMoves(e, t) {
  let u = e[t];
  if (!u) return [];
  let n = xqIsRed(u),
    a = u === "K" || u === "k",
    i = a ? null : xqFindKing(e, n),
    l = xqFindKing(e, !n),
    s = i || (a ? xqCoord(t) : null),
    o = (h) => {
      if (!s || !l || s.x !== l.x) return false;
      let f = h % 9;
      if (f !== s.x) return false;
      let F = (h - f) / 9;
      return F > Math.min(s.y, l.y) && F < Math.max(s.y, l.y);
    },
    p = xqKingsFacing(e),
    m = [];
  for (let h of xqPieceMoves(e, t)) {
    let f = xqApplyMove(e, t, h),
      F;
    if (a) F = xqCoord(h);
    else {
      if (!i) continue;
      F = i;
    }
    ((p || a || o(t) || o(h)) && xqKingsFacing(f)) ||
      xqIsAttacked(f, F.x, F.y, !n) ||
      m.push(h);
  }
  return m;
}

export var XQ_PIECE_NAMES = {
  K: "\u5E05",
  A: "\u4ED5",
  E: "\u76F8",
  H: "\u9A6C",
  R: "\u8F66",
  C: "\u70AE",
  P: "\u5175",
  k: "\u5C06",
  a: "\u58EB",
  e: "\u8C61",
  h: "\u9A6C",
  r: "\u8F66",
  c: "\u70AE",
  p: "\u5352",
};

export function xqPieceName(e) {
  return XQ_PIECE_NAMES[e] || "";
}
