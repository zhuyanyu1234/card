/**
 * 象棋翻棋（8×4）规则：翻子定色、大小吃子、炮隔子打与合法走法。
 */
export var BANQI_COLS = 8,
  BANQI_ROWS = 4,
  BANQI_CELLS = BANQI_COLS * BANQI_ROWS,
  BANQI_RANK = { K: 7, A: 6, E: 5, R: 4, H: 3, C: 2, P: 1 },
  BANQI_RED_PIECES = [
    "K",
    "A",
    "A",
    "E",
    "E",
    "R",
    "R",
    "H",
    "H",
    "C",
    "C",
    "P",
    "P",
    "P",
    "P",
    "P",
  ],
  BANQI_BLACK_PIECES = BANQI_RED_PIECES.map((e) => e.toLowerCase()),
  banqiIndex = (e, t) => t * BANQI_COLS + e,
  banqiCoord = (e) => ({ x: e % BANQI_COLS, y: Math.floor(e / BANQI_COLS) }),
  banqiIsRed = (e) => !!e && e >= "A" && e <= "Z",
  banqiRank = (e) => BANQI_RANK[e.toUpperCase()] || 0,
  banqiSide = (e) => (banqiIsRed(e) ? "r" : "b"),
  banqiIsCannon = (e) => !!e && e.toUpperCase() === "C";

export function banqiNeighbors(e) {
  let { x: t, y: u } = banqiCoord(e),
    n = [];
  return (
    t > 0 && n.push(e - 1),
    t < BANQI_COLS - 1 && n.push(e + 1),
    u > 0 && n.push(e - BANQI_COLS),
    u < BANQI_ROWS - 1 && n.push(e + BANQI_COLS),
    n
  );
}

export function banqiCanCapture(e, t) {
  if (!e || !t || banqiSide(e) === banqiSide(t)) return false;
  let u = e.toUpperCase(),
    n = t.toUpperCase();
  return u === "P" && n === "K"
    ? true
    : u === "K" && n === "P"
      ? false
      : banqiRank(u) >= banqiRank(n);
}

export function banqiCannonTargets(e, t) {
  let u = e[t];
  if (!u) return [];
  let { x: n, y: a } = banqiCoord(t),
    i = banqiSide(u.k),
    l = [],
    s = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
  for (let [o, p] of s) {
    let m = false,
      h = n + o,
      f = a + p;
    for (; h >= 0 && h < BANQI_COLS && f >= 0 && f < BANQI_ROWS;) {
      let F = banqiIndex(h, f),
        g = e[F];
      if (g)
        if (!m) m = true;
        else {
          g.o === 1 && banqiSide(g.k) !== i && l.push(F);
          break;
        }
      ((h += o), (f += p));
    }
  }
  return l;
}

export function banqiLegalMoves(e, t) {
  let u = e.cells,
    n = u[t];
  if (!n || n.o !== 1) return [];
  let a = [],
    i = banqiIsCannon(n.k);
  for (let l of banqiNeighbors(t)) {
    let s = u[l];
    s ? !i && s.o === 1 && banqiCanCapture(n.k, s.k) && a.push(l) : a.push(l);
  }
  if (i) for (let l of banqiCannonTargets(u, t)) a.includes(l) || a.push(l);
  return a;
}
