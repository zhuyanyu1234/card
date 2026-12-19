/**
 * 军棋翻棋（6×4 暗棋）基础规则：格子坐标、邻接与走法。
 */
export var JF_COLS = 6,
  JF_ROWS = 4,
  JF_CELLS = JF_COLS * JF_ROWS,
  JF_PIECE_NAMES = {
    siling: "\u53F8\u4EE4",
    junzhang: "\u519B\u957F",
    shizhang: "\u5E08\u957F",
    lvzhang: "\u65C5\u957F",
    tuanzhang: "\u56E2\u957F",
    yingzhang: "\u8425\u957F",
    lianzhang: "\u8FDE\u957F",
    paizhang: "\u6392\u957F",
    gongbing: "\u5DE5\u5175",
    dilei: "\u5730\u96F7",
    zhadan: "\u70B8\u5F39",
    junqi: "\u519B\u65D7",
  },
  JF_IMMOBILE = /* @__PURE__ */ new Set(["dilei", "junqi"]);

export function jfIndex(e, t) {
  return t * JF_COLS + e;
}

export function jfCoord(e) {
  return { x: e % JF_COLS, y: Math.floor(e / JF_COLS) };
}

export function jfNeighbors(e) {
  let { x: t, y: u } = jfCoord(e),
    n = [];
  return (
    t > 0 && n.push(jfIndex(t - 1, u)),
    t < JF_COLS - 1 && n.push(jfIndex(t + 1, u)),
    u > 0 && n.push(jfIndex(t, u - 1)),
    u < JF_ROWS - 1 && n.push(jfIndex(t, u + 1)),
    n
  );
}

export function jfLegalMoves(e, t) {
  let u = e.cells[t];
  return !u || !u.o
    ? []
    : JF_IMMOBILE.has(u.k)
      ? []
      : jfNeighbors(t).filter((n) => {
          let a = e.cells[n];
          return !a || (a.o && a.s !== u.s);
        });
}
