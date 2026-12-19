/**
 * 各棋类棋盘组件统一路由（按游戏类型创建并管理选中/提示/胜负提示）。
 */
import { createGomokuBoard } from "./board-gomoku.js";
import { createGoBoard } from "./board-go.js";
import { createJunqiStdBoard } from "./board-junqi-std.js";
import { createXiangqiBoard } from "./board-xiangqi.js";
import { createBanqiBoard } from "./board-banqi.js";
import { createChessBoard } from "./board-chess.js";
import { createJunqiFlipBoard } from "./board-junqi-flip.js";
import { xqLegalMoves, xqKingSafe, xqPieceMoves } from "../games/xiangqi.js";
import { chessLegalMoves, chessPseudoMoves } from "../games/chess.js";
import { banqiLegalMoves } from "../games/banqi.js";
import { jfLegalMoves } from "../games/junqi-flip.js";

export function createBoardView(e, t) {
  let u = document.createElement("div");
  u.className = `bd-wrap bd-wrap--${e}`;
  let n = null,
    a = "",
    i = -1,
    l = [],
    s = true,
    o = false,
    p = null,
    m = "";
  function h(b, ...T) {
    o ||
      !b ||
      ((o = true),
      clearTimeout(p),
      (p = setTimeout(() => {
        o = false;
      }, 3e3)),
      b(...T));
  }
  let f;
  (e === "gomoku"
    ? (f = createGomokuBoard({ onPlace: (b) => k(b) }))
    : e === "go"
      ? (f = createGoBoard({ onPlace: (b) => k(b) }))
      : e === "junqi_std"
        ? (f = createJunqiStdBoard({
            onMove: (b, T) => q(b, T),
            onNote: t.onNote,
            onMoveFx: t.onMoveFx,
          }))
        : e === "xiangqi"
          ? (f = createXiangqiBoard({ onPoint: (b) => k(b) }))
          : e === "banqi"
            ? (f = createBanqiBoard({ onPoint: (b) => k(b) }))
            : e === "chess"
              ? (f = createChessBoard({ onPoint: (b) => k(b) }))
              : (f = createJunqiFlipBoard({ onPoint: (b) => k(b) })),
    u.appendChild(f.root));
  let F = document.createElement("div");
  ((F.className = "bd-hint"), u.appendChild(F));
  let g = (b) => (e === "go" ? (b === "b" ? "r" : b === "w" ? "b" : b) : b),
    E = () => !!n && g(n.turn) === a && !n.winner,
    y = (b) => (n && n.state ? n.state.cells?.[b] : void 0);
  function C() {
    if (f.paint) {
      if (
        (f.paint(n ? { ...n, mySide: a } : {}, {
          selected: i,
          tips: l,
          showPath: s,
        }),
        u.classList.toggle("is-myturn", E()),
        !n)
      ) {
        F.textContent = "";
        return;
      }
      if (n.winner) {
        let b = g(n.winner);
        F.textContent =
          b === "draw"
            ? "\u548C\u68CB"
            : b === a
              ? "\u4F60\u8D62\u4E86 \u{1F389}"
              : "\u4F60\u8F93\u4E86";
      } else
        F.textContent =
          m ||
          (E()
            ? "\u8F6E\u5230\u4F60\u8D70"
            : "\u7B49\u5BF9\u624B\u8D70\u68CB\u2026");
      u.classList.toggle("is-warn", !!m);
    }
  }
  function k(b) {
    if (!n || n.winner || !E()) return;
    if (((m = ""), e === "gomoku")) {
      if (n.state.cells[b]) return;
      h(t.onPlace, b);
      return;
    }
    if (e === "go") {
      if (n.state.board[b]) return;
      h(t.onPlace, b);
      return;
    }
    if (e === "junqi_std") return;
    if (e === "chess") {
      let S = n.state,
        R = S.board[b];
      if (R && (R >= "A" && R <= "Z") == (a === "w")) {
        ((i = i === b ? -1 : b),
          (l = i < 0 ? [] : chessLegalMoves(S, i)),
          (m =
            i >= 0 && !l.length
              ? "\u8FD9\u4E2A\u5B50\u73B0\u5728\u6CA1\u6709\u5408\u6CD5\u8D70\u6CD5\uFF08\u88AB\u7275\u5236 / \u5FC5\u987B\u5148\u5E94\u5C06 / \u65E0\u8DEF\u53EF\u8D70\uFF09"
              : ""),
          C());
        return;
      }
      if (i >= 0 && l.includes(b)) {
        ((m = ""), h(t.onMove, i, b), (i = -1), (l = []), C());
        return;
      }
      if (i >= 0 && chessPseudoMoves(S.board, i, S.ep).includes(b)) {
        ((m =
          "\u8FD9\u6B65\u8D70\u5B8C\u81EA\u5DF1\u7684\u738B\u4F1A\u88AB\u5C06\u519B\uFF0C\u4E0D\u80FD\u8D70"),
          C());
        return;
      }
      ((i = -1), (l = []), (m = ""), C());
      return;
    }
    if (e === "banqi") {
      let S = n.state.cells[b];
      if (S && !S.o) {
        ((i = -1), (l = []), h(t.onFlip, b));
        return;
      }
      if (S && S.o && S.s === a) {
        ((i = i === b ? -1 : b),
          (l = i < 0 ? [] : banqiLegalMoves(n.state, b)),
          (m =
            i >= 0 && !l.length
              ? "\u8FD9\u679A\u5B50\u73B0\u5728\u6CA1\u5730\u65B9\u8D70\uFF08\u56DB\u5468\u90FD\u662F\u654C\u5B50\u6216\u68CB\u76D8\u8FB9\uFF09"
              : ""),
          C());
        return;
      }
      if (i >= 0 && l.includes(b)) {
        ((m = ""), h(t.onMove, i, b), (i = -1), (l = []), C());
        return;
      }
      ((i = -1), (l = []), C());
      return;
    }
    if (e === "junqi") {
      let S = y(b);
      if (S && !S.o) {
        ((i = -1), (l = []), h(t.onFlip, b));
        return;
      }
      if (S && S.o && S.s === a) {
        ((i = i === b ? -1 : b),
          (l = i < 0 ? [] : jfLegalMoves(n.state, b)),
          C());
        return;
      }
      if (i >= 0 && l.includes(b)) {
        (h(t.onMove, i, b), (i = -1), (l = []), C());
        return;
      }
      ((i = -1), (l = []), C());
      return;
    }
    let T = n.state.board[b];
    if (T && (T >= "A" && T <= "Z") == (a === "r")) {
      ((i = i === b ? -1 : b),
        (l = i < 0 ? [] : xqLegalMoves(n.state.board, b)),
        (m =
          i >= 0 && !l.length
            ? v()
              ? "\u6B63\u88AB\u5C06\u519B\uFF1A\u8FD9\u4E2A\u5B50\u8D70\u5B8C\u4ECD\u89E3\u4E0D\u4E86\u5C06\uFF0C\u5FC5\u987B\u5148\u5E94\u5C06\u519B"
              : "\u8FD9\u4E2A\u5B50\u73B0\u5728\u6CA1\u6709\u53EF\u8D70\u7684\u4F4D\u7F6E\uFF08\u88AB\u7275\u5236 / \u65E0\u8DEF\u53EF\u8D70\uFF09"
            : ""),
        C());
      return;
    }
    if (i >= 0 && l.includes(b)) {
      ((m = ""), h(t.onMove, i, b), (i = -1), (l = []), C());
      return;
    }
    if (i >= 0 && xqPieceMoves(n.state.board, i).includes(b)) {
      ((m =
        "\u8FD9\u6B65\u8D70\u5B8C\u81EA\u5DF1\u7684\u5E05\u4F1A\u88AB\u5C06\u519B\uFF0C\u4E0D\u80FD\u8D70"),
        C());
      return;
    }
    ((i = -1), (l = []), (m = ""), C());
  }
  function v() {
    return e !== "xiangqi" || !n || !n.state
      ? false
      : xqKingSafe(n.state.board, a === "r");
  }
  function q(b, T) {
    if (!(!n || n.winner)) {
      if (n.mode === "deploy") {
        t.onDeployCell ? t.onDeployCell(T) : t.onMove && t.onMove(b, T);
        return;
      }
      E() && h(t.onMove, b, T);
    }
  }
  return {
    el: u,
    update(b, T) {
      ((o = false), clearTimeout(p));
      let S =
        !n ||
        !b.state ||
        (b.state.moveCount !== void 0 &&
          n.state &&
          b.state.moveCount !== n.state.moveCount) ||
        (b.state.last !== void 0 &&
          n.state &&
          JSON.stringify(b.state.last) !== JSON.stringify(n.state.last));
      ((n = b),
        (a = T || ""),
        (m = ""),
        e === "xiangqi" && f.setFlip && f.setFlip(a === "b"),
        S
          ? ((i = -1), (l = []))
          : e === "junqi"
            ? (l = i >= 0 ? jfLegalMoves(n.state, i) : [])
            : e === "xiangqi" && i >= 0
              ? (l = xqLegalMoves(n.state.board, i))
              : e === "chess" && i >= 0 && (l = chessLegalMoves(n.state, i)),
        C());
    },
    clearSelection() {
      ((i = -1), (l = []), C());
    },
    setShowPath(b) {
      ((s = !!b), C());
    },
    setDeployHint(b, T) {
      f.setDeployHint && f.setDeployHint(b, T);
    },
    destroy() {
      (clearTimeout(p), (p = null), f.destroy && f.destroy(), u.remove());
    },
  };
}
