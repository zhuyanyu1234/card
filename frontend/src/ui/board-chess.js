/**
 * 国际象棋棋盘渲染与走子组件。
 */
import { svgText, patchKeyedNodes, svgGroup, svgEl } from "./svg.js";
import { chessCoord } from "../games/chess.js";

export var CHESS_CELL = 56,
  CHESS_MARGIN = 26,
  CHESS_BOARD_W = CHESS_MARGIN * 2 + 8 * CHESS_CELL,
  CHESS_BOARD_H = CHESS_MARGIN * 2 + 8 * CHESS_CELL,
  CHESS_GLYPHS = {
    K: "\u2654",
    Q: "\u2655",
    R: "\u2656",
    B: "\u2657",
    N: "\u2658",
    P: "\u2659",
    k: "\u265A",
    q: "\u265B",
    r: "\u265C",
    b: "\u265D",
    n: "\u265E",
    p: "\u265F",
  };

export function createChessBoard(e) {
  let t = svgEl("svg", {
      viewBox: `0 0 ${CHESS_BOARD_W} ${CHESS_BOARD_H}`,
      class: "bd-svg bd-svg--chess",
    }),
    u = svgGroup({ class: "bd-layer" });
  t.appendChild(u);
  for (let m = 0; m < 8; m++)
    for (let h = 0; h < 8; h++)
      u.appendChild(
        svgEl("rect", {
          x: CHESS_MARGIN + h * CHESS_CELL,
          y: CHESS_MARGIN + m * CHESS_CELL,
          width: CHESS_CELL,
          height: CHESS_CELL,
          class: (h + m) % 2 === 0 ? "cs-sq cs-sq--light" : "cs-sq cs-sq--dark",
        }),
      );
  for (let m = 0; m < 8; m++) {
    let h = svgText(
      CHESS_MARGIN + m * CHESS_CELL + CHESS_CELL / 2,
      CHESS_BOARD_H - CHESS_MARGIN / 2,
      "abcdefgh"[m],
      "cs-coord",
    );
    u.appendChild(h);
  }
  for (let m = 0; m < 8; m++) {
    let h = svgText(
      CHESS_MARGIN / 2,
      CHESS_MARGIN + m * CHESS_CELL + CHESS_CELL / 2,
      String(8 - m),
      "cs-coord",
    );
    u.appendChild(h);
  }
  let n = svgGroup({ class: "bd-layer" }),
    a = svgGroup({ class: "bd-layer" }),
    i = svgGroup({ class: "bd-layer", "pointer-events": "none" });
  (t.appendChild(n), t.appendChild(a), t.appendChild(i));
  let l = /* @__PURE__ */ new Map(),
    s = /* @__PURE__ */ new Map(),
    o = /* @__PURE__ */ new Map(),
    p = svgGroup({ class: "bd-hot" });
  for (let m = 0; m < 64; m++) {
    let h = m % 8,
      f = Math.floor(m / 8),
      F = svgEl("rect", {
        x: CHESS_MARGIN + h * CHESS_CELL,
        y: CHESS_MARGIN + f * CHESS_CELL,
        width: CHESS_CELL,
        height: CHESS_CELL,
        class: "bd-hit",
      });
    (F.addEventListener("click", () => e.onPoint(m)), p.appendChild(F));
  }
  return (
    t.appendChild(p),
    {
      root: t,
      paint(m, h) {
        let f = m.state;
        if (!f || !f.board) {
          ((n.textContent = ""),
            (a.textContent = ""),
            (i.textContent = ""),
            l.clear(),
            s.clear(),
            o.clear());
          return;
        }
        let F = h.selected,
          g = h.tips || [],
          E = [];
        if (f.last)
          for (let C of [f.last.from, f.last.to]) {
            if (!Number.isInteger(C)) continue;
            let { x: k, y: v } = chessCoord(C);
            E.push({
              key: "l" + C,
              sig: "l",
              build: () =>
                svgEl("rect", {
                  x: CHESS_MARGIN + k * CHESS_CELL,
                  y: CHESS_MARGIN + v * CHESS_CELL,
                  width: CHESS_CELL,
                  height: CHESS_CELL,
                  class: "cs-last",
                }),
            });
          }
        if (F >= 0) {
          let { x: C, y: k } = chessCoord(F);
          E.push({
            key: "sel",
            sig: String(F),
            build: () =>
              svgEl("rect", {
                x: CHESS_MARGIN + C * CHESS_CELL,
                y: CHESS_MARGIN + k * CHESS_CELL,
                width: CHESS_CELL,
                height: CHESS_CELL,
                class: "cs-sel",
              }),
          });
        }
        (patchKeyedNodes(n, l, E),
          patchKeyedNodes(
            a,
            s,
            g.map((C) => {
              let { x: k, y: v } = chessCoord(C),
                q = !!f.board[C];
              return {
                key: "t" + C,
                sig: q ? "c" : "d",
                build: () =>
                  svgEl("circle", {
                    cx: CHESS_MARGIN + k * CHESS_CELL + CHESS_CELL / 2,
                    cy: CHESS_MARGIN + v * CHESS_CELL + CHESS_CELL / 2,
                    r: q ? 25 : 8,
                    class: q ? "cs-capture" : "cs-dot",
                  }),
              };
            }),
          ));
        let y = [];
        for (let C = 0; C < 64; C++) {
          let k = f.board[C];
          if (!k) continue;
          let { x: v, y: q } = chessCoord(C),
            b = k >= "A" && k <= "Z",
            T = C === F;
          y.push({
            key: "p" + C,
            sig: k + (T ? "s" : ""),
            build: () =>
              svgText(
                CHESS_MARGIN + v * CHESS_CELL + CHESS_CELL / 2,
                CHESS_MARGIN + q * CHESS_CELL + CHESS_CELL / 2 + 1,
                CHESS_GLYPHS[k] || "?",
                "cs-pc " +
                  (b ? "cs-pc--w" : "cs-pc--b") +
                  (T ? " cs-pc--sel" : ""),
              ),
          });
        }
        patchKeyedNodes(i, o, y);
      },
    }
  );
}
