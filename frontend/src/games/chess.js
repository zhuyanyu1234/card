/**
 * 国际象棋规则：走子伪合法生成、王车易位/吃过路兵/升变、受攻检测与合法走法过滤。
 */
export function chessCoord(e) {
  return { x: e % 8, y: Math.floor(e / 8) };
}

export function chessIndex(e, t) {
  return t * 8 + e;
}

export function chessInBounds(e, t) {
  return e >= 0 && e < 8 && t >= 0 && t < 8;
}

export function chessIsWhite(e) {
  return !!e && e >= "A" && e <= "Z";
}

export function chessSameSide(e, t) {
  return !!e && chessIsWhite(e) === t;
}

export var CHESS_ORTHO = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ],
  CHESS_DIAG = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ],
  CHESS_KING_DIRS = CHESS_ORTHO.concat(CHESS_DIAG),
  CHESS_KNIGHT = [
    [1, 2],
    [2, 1],
    [2, -1],
    [1, -2],
    [-1, -2],
    [-2, -1],
    [-2, 1],
    [-1, 2],
  ];

export function chessPseudoMoves(e, t, u = -1) {
  let n = e[t];
  if (!n) return [];
  let a = chessIsWhite(n),
    { x: i, y: l } = chessCoord(t),
    s = n.toUpperCase(),
    o = [],
    p = (h, f) => {
      if (!chessInBounds(h, f)) return;
      let F = e[chessIndex(h, f)];
      chessSameSide(F, a) || o.push(chessIndex(h, f));
    },
    m = (h) => {
      for (let [f, F] of h)
        for (let g = 1; g < 8; g++) {
          let E = i + f * g,
            y = l + F * g;
          if (!chessInBounds(E, y)) break;
          let C = e[chessIndex(E, y)];
          if (chessSameSide(C, a) || (o.push(chessIndex(E, y)), C)) break;
        }
    };
  if (s === "P") {
    let h = a ? -1 : 1,
      f = a ? 6 : 1;
    chessInBounds(i, l + h) &&
      !e[chessIndex(i, l + h)] &&
      (o.push(chessIndex(i, l + h)),
      l === f &&
        !e[chessIndex(i, l + 2 * h)] &&
        o.push(chessIndex(i, l + 2 * h)));
    for (let F of [-1, 1]) {
      let g = i + F,
        E = l + h;
      if (!chessInBounds(g, E)) continue;
      let y = e[chessIndex(g, E)];
      if (y && !chessSameSide(y, a)) o.push(chessIndex(g, E));
      else if (chessIndex(g, E) === u && !y) {
        let C = u + (a ? 8 : -8);
        e[C] === (a ? "p" : "P") && o.push(u);
      }
    }
    return o;
  }
  if (s === "N") {
    for (let [h, f] of CHESS_KNIGHT) p(i + h, l + f);
    return o;
  }
  if (s === "K") {
    for (let [h, f] of CHESS_KING_DIRS) p(i + h, l + f);
    return o;
  }
  return s === "B"
    ? (m(CHESS_DIAG), o)
    : s === "R"
      ? (m(CHESS_ORTHO), o)
      : (s === "Q" && m(CHESS_KING_DIRS), o);
}

export function chessFindKing(e, t) {
  return e.indexOf(t ? "K" : "k");
}

export function chessIsAttacked(e, t, u, n) {
  let a = n ? u + 1 : u - 1,
    i = n ? "P" : "p";
  for (let p of [-1, 1])
    if (chessInBounds(t + p, a) && e[chessIndex(t + p, a)] === i) return true;
  let l = n ? "N" : "n";
  for (let [p, m] of CHESS_KNIGHT) {
    let h = t + p,
      f = u + m;
    if (chessInBounds(h, f) && e[chessIndex(h, f)] === l) return true;
  }
  let s = n ? "K" : "k";
  for (let [p, m] of CHESS_KING_DIRS) {
    let h = t + p,
      f = u + m;
    if (chessInBounds(h, f) && e[chessIndex(h, f)] === s) return true;
  }
  let o = (p, m) => {
    for (let [h, f] of p)
      for (let F = 1; F < 8; F++) {
        let g = t + h * F,
          E = u + f * F;
        if (!chessInBounds(g, E)) break;
        let y = e[chessIndex(g, E)];
        if (y) {
          if (chessIsWhite(y) === n && m.indexOf(y.toUpperCase()) >= 0)
            return true;
          break;
        }
      }
    return false;
  };
  return !!(o(CHESS_ORTHO, "RQ") || o(CHESS_DIAG, "BQ"));
}

export function chessApplyMove(e, t, u, n = -1) {
  let a = e.slice(),
    i = e[t];
  return (
    (a[t] = ""),
    (a[u] = i),
    i === "P" || i === "p"
      ? u === n &&
        !e[u] &&
        t % 8 !== u % 8 &&
        (a[n + (i === "P" ? 8 : -8)] = "")
      : (i === "K" || i === "k") &&
        (u - t === 2
          ? ((a[u - 1] = a[u + 1]), (a[u + 1] = ""))
          : t - u === 2 && ((a[u + 1] = a[u - 2]), (a[u - 2] = ""))),
    a
  );
}

export function chessLegalMoves(e, t) {
  let u = e.board,
    n = u[t];
  if (!n) return [];
  let a = chessIsWhite(n),
    i = n === "K" || n === "k",
    l = chessFindKing(u, a),
    s = [];
  for (let o of chessPseudoMoves(u, t, e.ep)) {
    let p = chessApplyMove(u, t, o, e.ep),
      m = i ? o : l;
    (m >= 0 && chessIsAttacked(p, m % 8, Math.floor(m / 8), !a)) || s.push(o);
  }
  if (i && t === l && e.castling) {
    let o = t % 8,
      p = Math.floor(t / 8);
    if (p === (a ? 7 : 0) && o === 4 && !chessIsAttacked(u, o, p, !a)) {
      let m = a ? "R" : "r",
        h = e.castling;
      ((a ? h.wK : h.bK) &&
        u[chessIndex(7, p)] === m &&
        !u[chessIndex(5, p)] &&
        !u[chessIndex(6, p)] &&
        !chessIsAttacked(u, 5, p, !a) &&
        !chessIsAttacked(u, 6, p, !a) &&
        s.push(chessIndex(6, p)),
        (a ? h.wQ : h.bQ) &&
          u[chessIndex(0, p)] === m &&
          !u[chessIndex(1, p)] &&
          !u[chessIndex(2, p)] &&
          !u[chessIndex(3, p)] &&
          !chessIsAttacked(u, 3, p, !a) &&
          !chessIsAttacked(u, 2, p, !a) &&
          s.push(chessIndex(2, p)));
    }
  }
  return s;
}
