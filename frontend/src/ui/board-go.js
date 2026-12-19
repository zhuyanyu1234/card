/**
 * 围棋棋盘渲染与落子组件（9/13/19 路）。
 */
import { patchKeyedNodes } from "./svg.js";

export var GO_SIZE_METRICS = {
  9: { cell: 46, pad: 34 },
  13: { cell: 36, pad: 26 },
  19: { cell: 27, pad: 20 },
};

export function goStarPoints(e) {
  return e === 9 ? [2, 4, 6] : e === 13 ? [3, 6, 9] : [3, 9, 15];
}

export function createGoBoard({ onPlace: e }) {
  let t = { n: 13 },
    u = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  u.setAttribute("class", "bd-svg bd-svg--go");
  let n = (m, h) => {
      let f = document.createElementNS("http://www.w3.org/2000/svg", "g");
      return (
        m && f.setAttribute("class", m),
        h && f.setAttribute("pointer-events", h),
        u.appendChild(f),
        f
      );
    },
    a = n("bd-go-base"),
    i = n("bd-go-stones", "none"),
    l = n("bd-go-hot"),
    s = /* @__PURE__ */ new Map();
  function o(m) {
    t.n = m;
    let { cell: h, pad: f } = GO_SIZE_METRICS[m] || GO_SIZE_METRICS[13];
    ((t.cell = h), (t.pad = f));
    let F = f * 2 + (m - 1) * h;
    ((t.size = F),
      u.setAttribute("viewBox", `0 0 ${F} ${F}`),
      (a.textContent = ""));
    let g = "http://www.w3.org/2000/svg",
      E = (y, C) => {
        let k = document.createElementNS(g, y);
        for (let v in C) k.setAttribute(v, C[v]);
        return k;
      };
    for (let y = 0; y < m; y++)
      (a.appendChild(
        E("line", {
          x1: f,
          y1: f + y * h,
          x2: F - f,
          y2: f + y * h,
          class: "bd-line",
        }),
      ),
        a.appendChild(
          E("line", {
            x1: f + y * h,
            y1: f,
            x2: f + y * h,
            y2: F - f,
            class: "bd-line",
          }),
        ));
    for (let y of goStarPoints(m))
      for (let C of goStarPoints(m))
        ((m === 9 || m === 13) && y !== C && (y + C) % 2 !== 0) ||
          a.appendChild(
            E("circle", {
              cx: f + y * h,
              cy: f + C * h,
              r: 3,
              class: "bd-star",
            }),
          );
    (a.appendChild(
      E("rect", {
        x: f,
        y: f,
        width: F - f * 2,
        height: F - f * 2,
        fill: "none",
        class: "bd-line",
      }),
    ),
      (l.textContent = ""));
    for (let y = 0; y < m; y++)
      for (let C = 0; C < m; C++) {
        let k = E("rect", {
          x: f + C * h - h / 2,
          y: f + y * h - h / 2,
          width: h,
          height: h,
          class: "bd-go-hit",
        });
        l.appendChild(k);
      }
  }
  (o(13),
    l.addEventListener("click", (m) => {
      let { n: h, cell: f, pad: F, size: g } = t,
        E = u.getBoundingClientRect();
      if (!E.width || !g || !f) return;
      let y = (m.clientX - E.left) * (g / E.width),
        C = (m.clientY - E.top) * (g / E.width),
        k = Math.max(0, Math.min(h - 1, Math.round((y - F) / f))),
        v = Math.max(0, Math.min(h - 1, Math.round((C - F) / f)));
      e(v * h + k);
    }));
  function p(m) {
    let h = m.state || {};
    h.size && h.size !== t.n && o(h.size);
    let f = h.size || t.n,
      { cell: F, pad: g } = GO_SIZE_METRICS[f] || GO_SIZE_METRICS[13];
    if (!h.board) {
      patchKeyedNodes(i, s, []);
      return;
    }
    let E = "http://www.w3.org/2000/svg",
      y = (k, v) => {
        let q = document.createElementNS(E, k);
        for (let b in v) q.setAttribute(b, v[b]);
        return q;
      },
      C = [];
    for (let k = 0; k < f * f; k++) {
      let v = h.board[k];
      if (!v) continue;
      let q = k % f,
        b = Math.floor(k / f),
        T = g + q * F,
        S = g + b * F;
      (C.push({
        key: "s" + k,
        sig: `${T},${S},${v}`,
        build: () =>
          y("circle", {
            cx: T,
            cy: S,
            r: F * 0.46,
            class: v === 1 ? "bd-go-b" : "bd-go-w",
          }),
      }),
        h.last &&
          h.last.idx === k &&
          !h.last.pass &&
          C.push({
            key: "l" + k,
            sig: `${T},${S},${v}`,
            build: () =>
              y("circle", {
                cx: T,
                cy: S,
                r: F * 0.16,
                class: v === 1 ? "bd-go-last-b" : "bd-go-last-w",
              }),
          }));
    }
    patchKeyedNodes(i, s, C);
  }
  return { root: u, paint: p, setGoSize: (m) => o(m) };
}
