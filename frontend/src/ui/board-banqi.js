/**
 * 象棋翻棋棋盘渲染与翻子/走子组件。
 */
import {
  BANQI_CELLS,
  banqiCoord,
  BANQI_COLS,
  BANQI_ROWS,
} from "../games/banqi.js";
import { svgText, patchKeyedNodes, svgGroup, svgEl } from "./svg.js";
import { xqPieceName } from "../games/xiangqi.js";

export var BANQI_CELL = 62,
  BANQI_MARGIN = 18,
  BANQI_BOARD_W = BANQI_MARGIN * 2 + BANQI_COLS * BANQI_CELL,
  BANQI_BOARD_H = BANQI_MARGIN * 2 + BANQI_ROWS * BANQI_CELL,
  BANQI_DISC_R = 26,
  banqiSvgPoint = (e, t) => [
    BANQI_MARGIN + e * BANQI_CELL + BANQI_CELL / 2,
    BANQI_MARGIN + t * BANQI_CELL + BANQI_CELL / 2,
  ];

export function createBanqiBoard(e) {
  let t = svgEl("svg", {
      viewBox: `0 0 ${BANQI_BOARD_W} ${BANQI_BOARD_H}`,
      class: "bd-svg bd-svg--banqi",
    }),
    u = svgGroup({ class: "bd-layer" });
  u.appendChild(
    svgEl("rect", {
      x: 0,
      y: 0,
      width: BANQI_BOARD_W,
      height: BANQI_BOARD_H,
      rx: 12,
      class: "bd-bq-board",
    }),
  );
  for (let o = 0; o < BANQI_CELLS; o++) {
    let { x: p, y: m } = banqiCoord(o);
    u.appendChild(
      svgEl("rect", {
        x: BANQI_MARGIN + p * BANQI_CELL,
        y: BANQI_MARGIN + m * BANQI_CELL,
        width: BANQI_CELL,
        height: BANQI_CELL,
        class: "bd-bq-cell",
      }),
    );
  }
  (u.appendChild(
    svgEl("rect", {
      x: BANQI_MARGIN,
      y: BANQI_MARGIN,
      width: BANQI_COLS * BANQI_CELL,
      height: BANQI_ROWS * BANQI_CELL,
      class: "bd-bq-frame",
    }),
  ),
    t.appendChild(u));
  let n = svgGroup({ class: "bd-layer", "pointer-events": "none" }),
    a = svgGroup({ class: "bd-layer", "pointer-events": "none" });
  (t.appendChild(n), t.appendChild(a));
  let i = /* @__PURE__ */ new Map(),
    l = /* @__PURE__ */ new Map(),
    s = svgGroup({ class: "bd-hot" });
  for (let o = 0; o < BANQI_CELLS; o++) {
    let { x: p, y: m } = banqiCoord(o),
      h = svgEl("rect", {
        x: BANQI_MARGIN + p * BANQI_CELL,
        y: BANQI_MARGIN + m * BANQI_CELL,
        width: BANQI_CELL,
        height: BANQI_CELL,
        class: "bd-hit",
      });
    (h.addEventListener("click", () => e.onPoint(o)), s.appendChild(h));
  }
  return (
    t.appendChild(s),
    {
      root: t,
      paint(o, p) {
        let m = o.state;
        if (!m || !m.cells) {
          ((n.textContent = ""), (a.textContent = ""), i.clear(), l.clear());
          return;
        }
        let h = p.selected,
          f = p.tips || [],
          F = new Set(f),
          g = [],
          E = m.last;
        if (E)
          for (let C of [E.from, E.to, E.idx]) {
            if (!Number.isInteger(C)) continue;
            let { x: k, y: v } = banqiCoord(C);
            g.push({
              key: "l" + C,
              sig: "l",
              build: () =>
                svgEl("rect", {
                  x: BANQI_MARGIN + k * BANQI_CELL + 2,
                  y: BANQI_MARGIN + v * BANQI_CELL + 2,
                  width: BANQI_CELL - 4,
                  height: BANQI_CELL - 4,
                  rx: 8,
                  class: "bd-bq-last",
                }),
            });
          }
        if (h >= 0) {
          let [C, k] = banqiSvgPoint(banqiCoord(h).x, banqiCoord(h).y);
          g.push({
            key: "selbg",
            sig: String(h),
            build: () =>
              svgEl("circle", {
                cx: C,
                cy: k,
                r: BANQI_DISC_R + 2,
                class: "bd-bq-selbg",
              }),
          });
        }
        patchKeyedNodes(n, i, g);
        let y = [];
        for (let C = 0; C < BANQI_CELLS; C++) {
          let { x: k, y: v } = banqiCoord(C),
            [q, b] = banqiSvgPoint(k, v),
            T = m.cells[C],
            S = F.has(C);
          if (!T) {
            if (!S) continue;
            y.push({
              key: "c" + C,
              sig: "e",
              build: () =>
                svgEl("circle", { cx: q, cy: b, r: 9, class: "bd-bq-tip" }),
            });
            continue;
          }
          if (!T.o) {
            y.push({
              key: "c" + C,
              sig: `b${C === h ? "s" : ""}${S ? "t" : ""}`,
              build: () => {
                let U = svgGroup({
                  class: "bd-bq is-back" + (C === h ? " is-sel" : ""),
                });
                return (
                  U.appendChild(
                    svgEl("circle", {
                      cx: q,
                      cy: b,
                      r: BANQI_DISC_R,
                      class: "bd-bq__disc",
                    }),
                  ),
                  U.appendChild(
                    svgEl("circle", {
                      cx: q,
                      cy: b,
                      r: BANQI_DISC_R - 4,
                      class: "bd-bq__inner",
                    }),
                  ),
                  S &&
                    U.appendChild(
                      svgEl("circle", {
                        cx: q,
                        cy: b,
                        r: BANQI_DISC_R + 3,
                        class: "bd-bq-tip is-ring",
                      }),
                    ),
                  U
                );
              },
            });
            continue;
          }
          let R = T.k >= "A" && T.k <= "Z";
          y.push({
            key: "c" + C,
            sig: `o${T.k}${C === h ? "s" : ""}${S ? "t" : ""}`,
            build: () => {
              let U = svgGroup({
                class:
                  "bd-bq " +
                  (R ? "is-red" : "is-black") +
                  (C === h ? " is-sel" : ""),
              });
              return (
                U.appendChild(
                  svgEl("circle", {
                    cx: q,
                    cy: b,
                    r: BANQI_DISC_R,
                    class: "bd-bq__disc",
                  }),
                ),
                U.appendChild(
                  svgEl("circle", {
                    cx: q,
                    cy: b,
                    r: BANQI_DISC_R - 4,
                    class: "bd-bq__inner",
                  }),
                ),
                U.appendChild(
                  svgText(q, b + 1, xqPieceName(T.k), "bd-bq__txt"),
                ),
                S &&
                  U.appendChild(
                    svgEl("circle", {
                      cx: q,
                      cy: b,
                      r: BANQI_DISC_R + 3,
                      class: "bd-bq-tip is-ring",
                    }),
                  ),
                U
              );
            },
          });
        }
        patchKeyedNodes(a, l, y);
      },
    }
  );
}
