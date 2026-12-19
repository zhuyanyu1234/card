/**
 * 军棋标准（5×12）规则：行营/大本营/铁路线、随机布阵、布阵校验、铁路直达与工兵拐弯寻路。
 */
import { randomFloat } from "../core/utils.js";

export var JQ_COLS = 5,
  JQ_ROWS = 12,
  JQ_CELLS = JQ_COLS * JQ_ROWS,
  JQ_PIECE_POOL = [
    "siling",
    "junzhang",
    "shizhang",
    "shizhang",
    "lvzhang",
    "lvzhang",
    "tuanzhang",
    "tuanzhang",
    "yingzhang",
    "yingzhang",
    "lianzhang",
    "lianzhang",
    "lianzhang",
    "paizhang",
    "paizhang",
    "paizhang",
    "gongbing",
    "gongbing",
    "gongbing",
    "dilei",
    "dilei",
    "dilei",
    "zhadan",
    "zhadan",
    "junqi",
  ],
  JQ_PIECE_NAMES = {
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
  };

export function jqIndex(e, t) {
  return t * JQ_COLS + e;
}

export function jqCoord(e) {
  return { x: e % JQ_COLS, y: Math.floor(e / JQ_COLS) };
}

export var JQ_CAMPS = /* @__PURE__ */ new Set([
    jqIndex(1, 3),
    jqIndex(3, 3),
    jqIndex(1, 4),
    jqIndex(3, 4),
    jqIndex(2, 2),
    jqIndex(1, 8),
    jqIndex(3, 8),
    jqIndex(1, 7),
    jqIndex(3, 7),
    jqIndex(2, 9),
  ]),
  JQ_HQS = /* @__PURE__ */ new Set([
    jqIndex(1, 0),
    jqIndex(3, 0),
    jqIndex(1, 11),
    jqIndex(3, 11),
  ]),
  JQ_RAIL_CELLS = (() => {
    let e = /* @__PURE__ */ new Set();
    for (let t = 0; t < JQ_COLS; t++)
      (e.add(jqIndex(t, 5)), e.add(jqIndex(t, 6)));
    for (let t = 1; t <= 10; t++) (e.add(jqIndex(0, t)), e.add(jqIndex(4, t)));
    for (let t = 3; t <= 8; t++) e.add(jqIndex(2, t));
    return e;
  })();

export function jqNeighbors(e) {
  let { x: t, y: u } = jqCoord(e),
    n = [],
    a = [
      [t + 1, u],
      [t - 1, u],
      [t, u + 1],
      [t, u - 1],
    ];
  for (let [i, l] of a) {
    if (i < 0 || l < 0 || i >= JQ_COLS || l >= JQ_ROWS) continue;
    let s = jqIndex(i, l);
    JQ_RAIL_CELLS.has(s) && n.push(s);
  }
  return n;
}

export function jqSameRailLine(e, t) {
  if (!JQ_RAIL_CELLS.has(e) || !JQ_RAIL_CELLS.has(t)) return false;
  let u = jqCoord(e),
    n = jqCoord(t);
  return u.x === n.x || u.y === n.y;
}

export function jqRandomDeploy(e, t) {
  let u = (s) => (t === "b" ? s : 11 - s),
    n = [];
  for (let s = 0; s < 6; s++)
    for (let o = 0; o < JQ_COLS; o++) {
      let p = jqIndex(o, u(s));
      JQ_CAMPS.has(p) || n.push(p);
    }
  let a = (s) => {
      let o = n.filter(s),
        p = Math.floor(e() * o.length),
        m = o[p];
      return (n.splice(n.indexOf(m), 1), m);
    },
    i = {};
  ((i.junqi = a((s) => JQ_HQS.has(s))),
    (i.dilei_1 = a((s) => {
      let { y: o } = jqCoord(s);
      return t === "b" ? o <= 1 : o >= 10;
    })),
    (i.dilei_2 = a((s) => {
      let { y: o } = jqCoord(s);
      return t === "b" ? o <= 1 : o >= 10;
    })),
    (i.dilei_3 = a((s) => {
      let { y: o } = jqCoord(s);
      return t === "b" ? o <= 1 : o >= 10;
    })));
  let l = t === "b" ? 5 : 6;
  return (
    (i.zhadan_1 = a((s) => jqCoord(s).y !== l)),
    (i.zhadan_2 = a((s) => jqCoord(s).y !== l)),
    JQ_PIECE_POOL.filter(
      (s) => s !== "junqi" && s !== "dilei" && s !== "zhadan",
    ).forEach((s, o) => {
      i[`${s}_${o}`] = a(() => true);
    }),
    { out: i, free: n }
  );
}

export function jqDeployableCells(e) {
  let t = [];
  for (let u = 0; u < JQ_ROWS; u++)
    if (e === "b" ? u <= 5 : u >= 6)
      for (let n = 0; n < JQ_COLS; n++) {
        let a = jqIndex(n, u);
        JQ_CAMPS.has(a) || t.push(a);
      }
  return t;
}

export var JQ_PIECE_COUNTS = JQ_PIECE_POOL.reduce(
  (e, t) => ((e[t] = (e[t] || 0) + 1), e),
  {},
);

export function validateJunqiDeploy(e, t) {
  if (!t || typeof t != "object" || Array.isArray(t))
    return "\u5E03\u9635\u6570\u636E\u65E0\u6548";
  let u = jqDeployableCells(e),
    n = new Set(u),
    a = Object.entries(t);
  if (a.length !== u.length)
    return `\u9700\u8981\u5E03\u6EE1 ${u.length} \u679A\u68CB\u5B50\uFF0C\u5F53\u524D ${a.length} \u679A`;
  let i = {};
  for (let [l, s] of a) {
    let o = Number(l);
    if (!Number.isInteger(o) || !n.has(o))
      return `\u68CB\u5B50\u653E\u5230\u4E86\u4E0D\u53EF\u5E03\u7684\u4F4D\u7F6E\uFF08\u683C ${l}\uFF09`;
    if (!JQ_PIECE_POOL.includes(s))
      return `\u672A\u77E5\u7684\u68CB\u5B50\u7C7B\u578B\uFF1A${s}`;
    i[s] = (i[s] || 0) + 1;
    let { y: p } = jqCoord(o);
    if (s === "junqi" && !JQ_HQS.has(o))
      return "\u519B\u65D7\u53EA\u80FD\u653E\u5728\u5927\u672C\u8425";
    let m = e === "b" ? p <= 1 : p >= 10;
    if (s === "dilei" && !m)
      return "\u5730\u96F7\u53EA\u80FD\u653E\u5728\u672C\u65B9\u540E\u4E24\u6392";
    if (s === "zhadan" && p === (e === "b" ? 5 : 6))
      return "\u70B8\u5F39\u4E0D\u80FD\u653E\u5728\u7B2C\u4E00\u6392";
  }
  for (let l of JQ_PIECE_POOL)
    if ((i[l] || 0) !== JQ_PIECE_COUNTS[l])
      return `${JQ_PIECE_NAMES[l]}\u6570\u91CF\u4E0D\u5BF9\uFF08\u9700\u8981 ${JQ_PIECE_COUNTS[l]} \u679A\uFF09`;
  return null;
}

export function jqMapFromDeploy(e, t = randomFloat) {
  let { out: u } = jqRandomDeploy(t, e),
    n = {};
  for (let a in u) n[u[a]] = a.split("_")[0];
  return n;
}

export var JQ_STEP_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function jqReachCells(e, t, u) {
  let n = /* @__PURE__ */ new Set(),
    a = jqCoord(t);
  if (!u) {
    for (let s of ["x", "y"]) {
      let o = [1, -1];
      for (let p of o) {
        let m = a.x,
          h = a.y;
        for (
          ;
          s === "x" ? (m += p) : (h += p),
            !(m < 0 || h < 0 || m >= JQ_COLS || h >= JQ_ROWS);
        ) {
          let f = jqIndex(m, h);
          if (!JQ_RAIL_CELLS.has(f) || !jqSameRailLine(t, f)) break;
          if (e[f]) {
            e[f].s !== e[t].s && n.add(f);
            break;
          }
          n.add(f);
        }
      }
    }
    return n;
  }
  let i = /* @__PURE__ */ new Set([t]),
    l = [t];
  for (; l.length;) {
    let s = l.shift();
    for (let o of jqNeighbors(s))
      if (!i.has(o)) {
        if ((i.add(o), e[o])) {
          e[o].s !== e[t].s && n.add(o);
          continue;
        }
        (n.add(o), l.push(o));
      }
  }
  return n;
}

export function jqLegalMoves(e, t) {
  let u = e[t];
  if (!u) return [];
  if (u.k === "dilei" || u.k === "junqi") return [];
  let { x: n, y: a } = jqCoord(t),
    i = JQ_HQS.has(t),
    l = [],
    s = /* @__PURE__ */ new Set(),
    o = (p) => {
      if (s.has(p)) return;
      s.add(p);
      let m = e[p];
      (m && m.s === u.s) || (m && JQ_CAMPS.has(p)) || l.push(p);
    };
  if (!i)
    for (let [p, m] of JQ_STEP_DIRS) {
      let h = n + p,
        f = a + m;
      h < 0 || f < 0 || h >= JQ_COLS || f >= JQ_ROWS || o(jqIndex(h, f));
    }
  if (JQ_RAIL_CELLS.has(t))
    for (let p of jqReachCells(e, t, u.k === "gongbing")) o(p);
  return l;
}
