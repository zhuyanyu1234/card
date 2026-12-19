/**
 * 中国象棋棋盘渲染与选子走子组件。
 */
import { svgText, patchKeyedNodes, svgGroup, svgEl } from "./svg.js";
import { xqPieceName, xqCoord, xqIndex } from "../games/xiangqi.js";

export var XQ_CELL = 56,
  XQ_MARGIN = 30,
  XQ_BOARD_W = XQ_MARGIN * 2 + 8 * XQ_CELL,
  XQ_BOARD_H = XQ_MARGIN * 2 + 9 * XQ_CELL,
  xqSvgPoint = (e, t) => [XQ_MARGIN + e * XQ_CELL, XQ_MARGIN + t * XQ_CELL];

export function createXiangqiBoard(e) {
  let t = svgEl("svg", {
      viewBox: `0 0 ${XQ_BOARD_W} ${XQ_BOARD_H}`,
      class: "bd-svg bd-svg--xiangqi",
    }),
    u = false,
    n = (b) => (u ? 8 - b : b),
    a = (b) => (u ? 9 - b : b),
    i = svgGroup();
  for (let b = 0; b < 10; b++) {
    let [, T] = xqSvgPoint(0, b);
    i.appendChild(
      svgEl("line", {
        x1: XQ_MARGIN,
        y1: T,
        x2: XQ_BOARD_W - XQ_MARGIN,
        y2: T,
        class: "bd-line",
      }),
    );
  }
  for (let b = 0; b < 9; b++) {
    let [T] = xqSvgPoint(b, 0),
      S = xqSvgPoint(0, 0)[1],
      R = xqSvgPoint(0, 9)[1];
    if (b === 0 || b === 8)
      i.appendChild(
        svgEl("line", { x1: T, y1: S, x2: T, y2: R, class: "bd-line" }),
      );
    else {
      let U = xqSvgPoint(0, 4)[1],
        Z = xqSvgPoint(0, 5)[1];
      (i.appendChild(
        svgEl("line", { x1: T, y1: S, x2: T, y2: U, class: "bd-line" }),
      ),
        i.appendChild(
          svgEl("line", { x1: T, y1: Z, x2: T, y2: R, class: "bd-line" }),
        ));
    }
  }
  for (let [b, T, S, R] of [
    [3, 0, 5, 2],
    [5, 0, 3, 2],
    [3, 7, 5, 9],
    [5, 7, 3, 9],
  ]) {
    let [U, Z] = xqSvgPoint(b, T),
      [ue, N] = xqSvgPoint(S, R);
    i.appendChild(
      svgEl("line", { x1: U, y1: Z, x2: ue, y2: N, class: "bd-line" }),
    );
  }
  let [l, s] = xqSvgPoint(2, 4.5),
    [o, p] = xqSvgPoint(6, 4.5),
    m = svgText(l, s, "\u695A \u6CB3", "bd-river"),
    h = svgText(o, p, "\u6C49 \u754C", "bd-river");
  (i.appendChild(m), i.appendChild(h), t.appendChild(i));
  let f = svgGroup({ class: "bd-layer" }),
    F = svgGroup({ class: "bd-layer", "pointer-events": "none" });
  (t.appendChild(f), t.appendChild(F));
  let g = svgGroup({ class: "bd-layer bd-path", "pointer-events": "none" });
  t.appendChild(g);
  let E = svgEl("defs"),
    y = svgEl("marker", {
      id: "xq-path-arrow",
      viewBox: "0 0 10 10",
      refX: "9",
      refY: "5",
      markerWidth: "12",
      markerHeight: "12",
      markerUnits: "userSpaceOnUse",
      orient: "auto",
    });
  (y.appendChild(
    svgEl("path", { d: "M0 1.2 L9.6 5 L0 8.8 Z", class: "bd-path-arrow" }),
  ),
    E.appendChild(y),
    t.appendChild(E));
  let C = /* @__PURE__ */ new Map(),
    k = /* @__PURE__ */ new Map(),
    v = svgGroup({ class: "bd-hot" });
  function q() {
    v.textContent = "";
    for (let b = 0; b < 10; b++)
      for (let T = 0; T < 9; T++) {
        let [S, R] = xqSvgPoint(n(T), a(b)),
          U = svgEl("rect", {
            x: S - XQ_CELL / 2,
            y: R - XQ_CELL / 2,
            width: XQ_CELL,
            height: XQ_CELL,
            class: "bd-hit",
          });
        v.appendChild(U);
      }
  }
  return (
    q(),
    t.appendChild(v),
    v.addEventListener("click", (b) => {
      let T = t.getBoundingClientRect();
      if (!T.width) return;
      let S = (b.clientX - T.left) * (XQ_BOARD_W / T.width),
        R = (b.clientY - T.top) * (XQ_BOARD_W / T.width),
        U = Math.max(0, Math.min(8, Math.round((S - XQ_MARGIN) / XQ_CELL))),
        Z = Math.max(0, Math.min(9, Math.round((R - XQ_MARGIN) / XQ_CELL)));
      e.onPoint(xqIndex(n(U), a(Z)));
    }),
    {
      root: t,
      setFlip(b) {
        u !== b && ((u = b), q());
      },
      paint(b, T) {
        let S = b.state;
        if (!S) {
          ((f.textContent = ""), (F.textContent = ""), C.clear(), k.clear());
          return;
        }
        let R = T.selected,
          U = T.tips || [];
        patchKeyedNodes(
          f,
          C,
          U.map((N) => {
            let { x: he, y: de } = xqCoord(N),
              [Be, Te] = xqSvgPoint(n(he), a(de)),
              Me = !!S.board[N];
            return {
              key: "m" + N,
              sig: `${Me ? 1 : 0}${u ? "f" : ""}`,
              build: () =>
                svgEl("circle", {
                  cx: Be,
                  cy: Te,
                  r: Me ? 26 : 7,
                  class: Me ? "bd-capture" : "bd-dot",
                }),
            };
          }),
        );
        let Z = [];
        for (let N = 0; N < S.board.length; N++) {
          let he = S.board[N];
          if (!he) continue;
          let de = N === R,
            Be = !!(S.last && S.last.to === N);
          Z.push({
            key: "p" + N,
            sig: he + (de ? "s" : "") + (Be ? "l" : "") + (u ? "f" : ""),
            build: () => {
              let { x: Te, y: Me } = xqCoord(N),
                [we, Se] = xqSvgPoint(n(Te), a(Me)),
                W = he >= "A" && he <= "Z",
                G = svgGroup({
                  class: `bd-xq ${W ? "is-red" : "is-black"}${de ? " is-sel" : ""}${Be ? " is-last" : ""}`,
                });
              return (
                G.appendChild(
                  svgEl("circle", {
                    cx: we,
                    cy: Se,
                    r: 24,
                    class: "bd-xq__disc",
                  }),
                ),
                G.appendChild(
                  svgEl("circle", {
                    cx: we,
                    cy: Se,
                    r: 20,
                    class: "bd-xq__inner",
                  }),
                ),
                G.appendChild(
                  svgText(we, Se + 1, xqPieceName(he), "bd-xq__txt"),
                ),
                G
              );
            },
          });
        }
        (patchKeyedNodes(F, k, Z), (g.textContent = ""));
        let ue = S.last;
        if (
          ue &&
          Number.isInteger(ue.from) &&
          Number.isInteger(ue.to) &&
          ue.from !== ue.to &&
          T.showPath !== false
        ) {
          let N = xqCoord(ue.from),
            he = xqCoord(ue.to),
            [de, Be] = xqSvgPoint(n(N.x), a(N.y)),
            [Te, Me] = xqSvgPoint(n(he.x), a(he.y));
          g.appendChild(
            svgEl("circle", { cx: de, cy: Be, r: 27, class: "bd-path-from" }),
          );
          let we = Te - de,
            Se = Me - Be,
            W = Math.hypot(we, Se);
          if (W > 1) {
            let G = we / W,
              ne = Se / W,
              te = W >= 100 ? 30 : 27,
              $ = W - 27;
            $ - te >= 8 &&
              g.appendChild(
                svgEl("line", {
                  x1: de + G * te,
                  y1: Be + ne * te,
                  x2: de + G * $,
                  y2: Be + ne * $,
                  class: "bd-path-line",
                  "marker-end": "url(#xq-path-arrow)",
                }),
              );
          }
        }
      },
    }
  );
}
