/**
 * 五子棋棋盘渲染与点击落子组件。
 */
import { patchKeyedNodes, svgGroup, svgEl } from "./svg.js";

export var GOMOKU_CELL = 36,
  GOMOKU_MARGIN = 18,
  GOMOKU_N = 15,
  GOMOKU_SIZE = GOMOKU_MARGIN * 2 + (GOMOKU_N - 1) * GOMOKU_CELL;

export function createGomokuBoard(e) {
  let t = GOMOKU_SIZE,
    u = svgEl("svg", {
      viewBox: `0 0 ${t} ${t}`,
      class: "bd-svg bd-svg--gomoku",
    }),
    n = svgGroup();
  for (let s = 0; s < GOMOKU_N; s++) {
    let o = GOMOKU_MARGIN + s * GOMOKU_CELL;
    (n.appendChild(
      svgEl("line", {
        x1: GOMOKU_MARGIN,
        y1: o,
        x2: t - GOMOKU_MARGIN,
        y2: o,
        class: "bd-line",
      }),
    ),
      n.appendChild(
        svgEl("line", {
          x1: o,
          y1: GOMOKU_MARGIN,
          x2: o,
          y2: t - GOMOKU_MARGIN,
          class: "bd-line",
        }),
      ));
  }
  for (let [s, o] of [
    [3, 3],
    [11, 3],
    [3, 11],
    [11, 11],
    [7, 7],
  ])
    n.appendChild(
      svgEl("circle", {
        cx: GOMOKU_MARGIN + s * GOMOKU_CELL,
        cy: GOMOKU_MARGIN + o * GOMOKU_CELL,
        r: 3.5,
        class: "bd-star",
      }),
    );
  u.appendChild(n);
  let a = svgGroup({ class: "bd-layer" });
  u.appendChild(a);
  let i = /* @__PURE__ */ new Map(),
    l = svgGroup({ class: "bd-hot" });
  for (let s = 0; s < GOMOKU_N; s++)
    for (let o = 0; o < GOMOKU_N; o++) {
      let p = svgEl("rect", {
        x: GOMOKU_MARGIN + o * GOMOKU_CELL - GOMOKU_CELL / 2,
        y: GOMOKU_MARGIN + s * GOMOKU_CELL - GOMOKU_CELL / 2,
        width: GOMOKU_CELL,
        height: GOMOKU_CELL,
        class: "bd-hit",
      });
      l.appendChild(p);
    }
  return (
    l.addEventListener("click", (s) => {
      let o = u.getBoundingClientRect();
      if (!o.width) return;
      let p = (s.clientX - o.left) * (t / o.width),
        m = (s.clientY - o.top) * (t / o.width),
        h = Math.max(
          0,
          Math.min(GOMOKU_N - 1, Math.round((p - GOMOKU_MARGIN) / GOMOKU_CELL)),
        ),
        f = Math.max(
          0,
          Math.min(GOMOKU_N - 1, Math.round((m - GOMOKU_MARGIN) / GOMOKU_CELL)),
        );
      e.onPlace(f * GOMOKU_N + h);
    }),
    u.appendChild(l),
    {
      root: u,
      paint(s) {
        let o = s.state;
        if (!o) {
          ((a.textContent = ""), i.clear());
          return;
        }
        let p = o.line || [],
          m = new Set(p),
          h = [];
        for (let f = 0; f < o.cells.length; f++) {
          let F = o.cells[f];
          if (!F) continue;
          let g = f % GOMOKU_N,
            E = Math.floor(f / GOMOKU_N),
            y = GOMOKU_MARGIN + g * GOMOKU_CELL,
            C = GOMOKU_MARGIN + E * GOMOKU_CELL,
            k = o.last === f,
            v = m.has(f);
          h.push({
            key: "s" + f,
            sig: `${F}${k ? "l" : ""}${v ? "w" : ""}`,
            build: () =>
              svgEl("circle", {
                cx: y,
                cy: C,
                r: 15.5,
                class: `bd-stone ${F === 1 ? "bd-stone--black" : "bd-stone--white"}${k ? " is-last" : ""}${v ? " is-win" : ""}`,
              }),
          });
        }
        if (p.length) {
          let f = p[0],
            F = p[p.length - 1];
          h.push({
            key: "winline",
            sig: `${f}-${F}`,
            build: () =>
              svgEl("line", {
                x1: GOMOKU_MARGIN + (f % GOMOKU_N) * GOMOKU_CELL,
                y1: GOMOKU_MARGIN + Math.floor(f / GOMOKU_N) * GOMOKU_CELL,
                x2: GOMOKU_MARGIN + (F % GOMOKU_N) * GOMOKU_CELL,
                y2: GOMOKU_MARGIN + Math.floor(F / GOMOKU_N) * GOMOKU_CELL,
                class: "bd-winline",
              }),
          });
        }
        patchKeyedNodes(a, i, h);
      },
    }
  );
}
