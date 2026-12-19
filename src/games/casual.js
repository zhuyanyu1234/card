/**
 * Casual (non-card) game engines for the replica.
 * Every engine keeps authoritative state here and exposes a uniform protocol adapter
 * for CasualDO: startRound(), boardFor(playerId), handle(playerId, msg), botMove(playerId).
 */
import { MahjongGame } from "./mahjong.js";

const clone = (x) => JSON.parse(JSON.stringify(x));

/* ---------- 军棋经典（junqi_std）棋盘的固定几何与棋子数据 ---------- */
const JSTD_CAMPS = new Set([16, 18, 21, 23, 12, 41, 43, 36, 38, 47]); // 行营
const JSTD_BIG_CAMPS = new Set([1, 3, 56, 58]); // 大本营（军旗只能放在这里）
const JSTD_RAIL = (() => {
  const set = new Set();
  for (let x = 0; x < 5; x++) { set.add(5 * 5 + x); set.add(6 * 5 + x); }
  for (let y = 1; y <= 10; y++) { set.add(y * 5); set.add(y * 5 + 4); }
  for (let y = 3; y <= 8; y++) set.add(y * 5 + 2);
  return set;
})();
const JSTD_COUNTS = { siling: 1, junzhang: 1, shizhang: 2, lvzhang: 2, tuanzhang: 2, yingzhang: 2, lianzhang: 3, paizhang: 3, gongbing: 3, dilei: 3, zhadan: 2, junqi: 1 };
const JSTD_KINDS = Object.keys(JSTD_COUNTS);
const JSTD_NAMES = { siling: "司令", junzhang: "军长", shizhang: "师长", lvzhang: "旅长", tuanzhang: "团长", yingzhang: "营长", lianzhang: "连长", paizhang: "排长", gongbing: "工兵", dilei: "地雷", zhadan: "炸弹", junqi: "军旗" };
const JSTD_RANK = { siling: 10, junzhang: 9, shizhang: 8, lvzhang: 7, tuanzhang: 6, yingzhang: 5, lianzhang: 4, paizhang: 3, gongbing: 2 };

/* ================================ 24 点 ================================== */
const C24_PRESETS = [
  [3, 3, 8, 8], [1, 5, 5, 5], [4, 4, 10, 10], [2, 3, 4, 6], [5, 5, 9, 9],
  [1, 3, 4, 6], [3, 8, 8, 3], [4, 6, 6, 10], [2, 7, 8, 9], [5, 6, 7, 8],
  [1, 4, 5, 6], [2, 2, 6, 6], [3, 5, 7, 9], [1, 8, 9, 10], [2, 5, 5, 10],
];

export function solve24(nums) {
  const items = nums.map((n) => ({ v: n, e: String(n) }));
  function rec(arr) {
    if (arr.length === 1) return Math.abs(arr[0].v - 24) < 1e-6 ? arr[0].e : null;
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        const a = arr[i], b = arr[j];
        const rest = arr.filter((_, k) => k !== i && k !== j);
        const options = [
          { v: a.v + b.v, e: `(${a.e}+${b.e})` },
          { v: a.v - b.v, e: `(${a.e}-${b.e})` },
          { v: b.v - a.v, e: `(${b.e}-${a.e})` },
          { v: a.v * b.v, e: `(${a.e}*${b.e})` },
        ];
        if (Math.abs(b.v) > 1e-9) options.push({ v: a.v / b.v, e: `(${a.e}/${b.e})` });
        if (Math.abs(a.v) > 1e-9) options.push({ v: b.v / a.v, e: `(${b.e}/${a.e})` });
        for (const c of options) {
          const r = rec([...rest, c]);
          if (r) return r;
        }
      }
    }
    return null;
  }
  return rec(items);
}

function eval24(expr, nums) {
  const s = String(expr || "").replace(/×/g, "*").replace(/÷/g, "/").replace(/[—–−]/g, "-").replace(/\s+/g, "");
  if (!s || s.length > 80) return null;
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\d/.test(ch)) {
      let j = i;
      while (j < s.length && /\d/.test(s[j])) j++;
      tokens.push({ type: "num", value: Number(s.slice(i, j)) });
      i = j;
    } else if ("+-*/()".includes(ch)) {
      tokens.push({ type: ch });
      i++;
    } else {
      return null;
    }
  }
  const used = tokens.filter((t) => t.type === "num").map((t) => t.value).sort((a, b) => a - b);
  const want = nums.slice().sort((a, b) => a - b);
  if (used.length !== want.length || used.some((v, k) => v !== want[k])) return null;
  const out = [], ops = [];
  const prec = { "+": 1, "-": 1, "*": 2, "/": 2 };
  const apply = () => {
    const op = ops.pop();
    const b = out.pop(), a = out.pop();
    if (a == null || b == null) return false;
    if (op === "+") out.push(a + b);
    else if (op === "-") out.push(a - b);
    else if (op === "*") out.push(a * b);
    else if (op === "/") {
      if (Math.abs(b) < 1e-12) return false;
      out.push(a / b);
    }
    return true;
  };
  let prevType = null;
  for (const t of tokens) {
    if (t.type === "num") {
      if (prevType === "num" || prevType === ")") return null;
      out.push(t.value);
      prevType = "num";
    } else if (t.type === "(") {
      if (prevType === "num" || prevType === ")") return null;
      ops.push("(");
      prevType = "(";
    } else if (t.type === ")") {
      if (prevType === "(" || prevType == null) return null;
      while (ops.length && ops[ops.length - 1] !== "(") if (!apply()) return null;
      if (!ops.length) return null;
      ops.pop();
      prevType = ")";
    } else {
      if (prevType !== "num" && prevType !== ")") return null;
      while (ops.length && ops[ops.length - 1] !== "(" && prec[ops[ops.length - 1]] >= prec[t.type]) {
        if (!apply()) return null;
      }
      ops.push(t.type);
      prevType = t.type;
    }
  }
  if (prevType !== "num" && prevType !== ")") return null;
  while (ops.length) {
    if (ops[ops.length - 1] === "(") return null;
    if (!apply()) return null;
  }
  if (out.length !== 1 || !Number.isFinite(out[0])) return null;
  return Math.abs(out[0] - 24) < 1e-6 ? out[0] : null;
}

/* ================================ 中国象棋 ================================= */
const XQ_INIT = [
  "r","h","e","a","k","a","e","h","r",
  "", "", "", "", "", "", "", "", "",
  "", "c", "", "", "", "", "", "c", "",
  "p", "", "p", "", "p", "", "p", "", "p",
  "", "", "", "", "", "", "", "", "",
  "", "", "", "", "", "", "", "", "",
  "P", "", "P", "", "P", "", "P", "", "P",
  "", "C", "", "", "", "", "", "C", "",
  "", "", "", "", "", "", "", "", "",
  "R", "H", "E", "A", "K", "A", "E", "H", "R",
];
const isRedPiece = (p) => p >= "A" && p <= "Z";
const sameSide = (p, s) => !!p && (s === "r" ? isRedPiece(p) : !isRedPiece(p));

function inBoard(r, c) { return r >= 0 && r < 10 && c >= 0 && c < 9; }

function xqPseudoMoves(board, from, color, { attacksOnly = false } = {}) {
  const p = board[from];
  if (!p || !sameSide(p, color)) return [];
  const t = p.toUpperCase();
  const r = Math.floor(from / 9), c = from % 9;
  const out = [];
  const add = (nr, nc) => {
    if (!inBoard(nr, nc)) return false;
    const q = board[nr * 9 + nc];
    if (!q) { out.push(nr * 9 + nc); return true; }
    if (sameSide(q, color)) return false;
    out.push(nr * 9 + nc);
    return false;
  };
  if (t === "R" || t === "C") {
    for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      let nr = r + dr, nc = c + dc, jumped = false;
      while (inBoard(nr, nc)) {
        const idx = nr * 9 + nc, q = board[idx];
        if (!q) {
          if (!jumped) out.push(idx);
        } else {
          if (t === "R") {
            if (!sameSide(q, color)) out.push(idx);
            break;
          }
          if (!jumped) jumped = true;
          else {
            if (!sameSide(q, color)) out.push(idx);
            break;
          }
        }
        nr += dr; nc += dc;
      }
    }
  } else if (t === "H") {
    const legs = [[-1,0, -2,-1],[-1,0,-2,1],[1,0,2,-1],[1,0,2,1],[0,-1,-1,-2],[0,-1,1,-2],[0,1,-1,2],[0,1,1,2]];
    for (const [lr, lc, mr, mc] of legs) {
      const br = r + lr, bc = c + lc;
      if (!inBoard(br, bc) || board[br * 9 + bc]) continue;
      add(r + mr, c + mc);
    }
  } else if (t === "E") {
    for (const [dr, dc] of [[2,2],[2,-2],[-2,2],[-2,-2]]) {
      const nr = r + dr, nc = c + dc;
      if (!inBoard(nr, nc)) continue;
      if (color === "r" && nr < 5) continue;
      if (color === "b" && nr > 4) continue;
      if (board[(r + dr / 2) * 9 + (c + dc / 2)]) continue;
      const q = board[nr * 9 + nc];
      if (!sameSide(q, color)) out.push(nr * 9 + nc);
    }
  } else if (t === "A") {
    for (const [dr, dc] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const nr = r + dr, nc = c + dc;
      if (!inBoard(nr, nc) || nc < 3 || nc > 5) continue;
      if (color === "r" && (nr < 7 || nr > 9)) continue;
      if (color === "b" && (nr < 0 || nr > 2)) continue;
      const q = board[nr * 9 + nc];
      if (!sameSide(q, color)) out.push(nr * 9 + nc);
    }
  } else if (t === "K") {
    for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nr = r + dr, nc = c + dc;
      if (!inBoard(nr, nc) || nc < 3 || nc > 5) continue;
      if (color === "r" && (nr < 7 || nr > 9)) continue;
      if (color === "b" && (nr < 0 || nr > 2)) continue;
      const q = board[nr * 9 + nc];
      if (!sameSide(q, color)) out.push(nr * 9 + nc);
    }
    // Flying general: the king may "capture" the opposing king along an open file.
    if (attacksOnly) {
      let nr = r + (color === "r" ? -1 : 1);
      while (nr >= 0 && nr < 10) {
        const q = board[nr * 9 + c];
        if (q) {
          if (q.toUpperCase() === "K" && !sameSide(q, color)) out.push(nr * 9 + c);
          break;
        }
        nr += color === "r" ? -1 : 1;
      }
    }
  } else if (t === "P") {
    const dir = color === "r" ? -1 : 1;
    add(r + dir, c);
    const crossed = color === "r" ? r <= 4 : r >= 5;
    if (crossed) { add(r, c - 1); add(r, c + 1); }
  }
  return out;
}

function xqInCheck(board, color) {
  const king = color === "r" ? "K" : "k";
  const ki = board.indexOf(king);
  if (ki < 0) return true;
  const enemy = color === "r" ? "b" : "r";
  for (let i = 0; i < 90; i++) {
    const p = board[i];
    if (!p || sameSide(p, color)) continue;
    if (xqPseudoMoves(board, i, enemy, { attacksOnly: true }).includes(ki)) return true;
  }
  return false;
}

function xqLegalMoves(board, from, color) {
  const moves = xqPseudoMoves(board, from, color);
  const out = [];
  for (const to of moves) {
    const q = board[to];
    if (q && q.toUpperCase() === "K") { out.push(to); continue; }
    const next = board.slice();
    next[to] = next[from];
    next[from] = "";
    if (!xqInCheck(next, color)) out.push(to);
  }
  return out;
}

/* ================================= 国际象棋 ================================ */
const CH_INIT = [
  "r","n","b","q","k","b","n","r",
  "p","p","p","p","p","p","p","p",
  "", "", "", "", "", "", "", "",
  "", "", "", "", "", "", "", "",
  "", "", "", "", "", "", "", "",
  "", "", "", "", "", "", "", "",
  "P","P","P","P","P","P","P","P",
  "R","N","B","Q","K","B","N","R",
];
const isWhite = (p) => p >= "A" && p <= "Z";
const chSide = (p, s) => !!p && (s === "w" ? isWhite(p) : !isWhite(p));

function chAttacked(board, sq, bySide) {
  const r = Math.floor(sq / 8), c = sq % 8;
  const pawn = bySide === "w" ? "P" : "p";
  const pr = bySide === "w" ? r + 1 : r - 1;
  if (pr >= 0 && pr < 8) {
    if (c > 0 && board[pr * 8 + c - 1] === pawn) return true;
    if (c < 7 && board[pr * 8 + c + 1] === pawn) return true;
  }
  for (const [dr, dc] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]) {
    const nr = r + dr, nc = c + dc;
    if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
    const p = board[nr * 8 + nc];
    if (p && p.toLowerCase() === "n" && chSide(p, bySide)) return true;
  }
  for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    let nr = r + dr, nc = c + dc, first = true;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr * 8 + nc];
      if (p) {
        if (chSide(p, bySide)) {
          const l = p.toLowerCase();
          if (l === "q" || l === "r" || (first && l === "k")) return true;
        }
        break;
      }
      first = false; nr += dr; nc += dc;
    }
  }
  for (const [dr, dc] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
    let nr = r + dr, nc = c + dc, first = true;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr * 8 + nc];
      if (p) {
        if (chSide(p, bySide)) {
          const l = p.toLowerCase();
          if (l === "q" || l === "b" || (first && l === "k")) return true;
        }
        break;
      }
      first = false; nr += dr; nc += dc;
    }
  }
  return false;
}

function chPseudoMoves(state, from) {
  const board = state.board;
  const p = board[from];
  if (!p) return [];
  const side = isWhite(p) ? "w" : "b";
  const t = p.toLowerCase();
  const r = Math.floor(from / 8), c = from % 8;
  const out = [];
  const add = (nr, nc) => {
    if (nr < 0 || nr > 7 || nc < 0 || nc > 7) return false;
    const q = board[nr * 8 + nc];
    if (q && chSide(q, side)) return false;
    out.push({ to: nr * 8 + nc, capture: q || null });
    return !q;
  };
  if (t === "p") {
    const dir = side === "w" ? -1 : 1;
    const startRow = side === "w" ? 6 : 1;
    const nr = r + dir;
    if (nr >= 0 && nr < 8 && !board[nr * 8 + c]) {
      out.push({ to: nr * 8 + c, capture: null });
      if (r === startRow && !board[(r + 2 * dir) * 8 + c]) out.push({ to: (r + 2 * dir) * 8 + c, capture: null, double: true });
    }
    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
      const q = board[nr * 8 + nc];
      if (q && !chSide(q, side)) out.push({ to: nr * 8 + nc, capture: q });
      else if (!q && state.ep === nr * 8 + nc) out.push({ to: nr * 8 + nc, capture: side === "w" ? "p" : "P", ep: true });
    }
  } else if (t === "n") {
    for (const [dr, dc] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]) add(r + dr, c + dc);
  } else if (t === "k") {
    for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) add(r + dr, c + dc);
    if (!chAttacked(board, from, side === "w" ? "b" : "w")) {
      const row = side === "w" ? 7 : 0;
      const kR = side === "w" ? state.castling.wK : state.castling.bK;
      const qR = side === "w" ? state.castling.wQ : state.castling.bQ;
      const enemy = side === "w" ? "b" : "w";
      if (from === row * 8 + 4 && kR && board[row * 8 + 7] === (side === "w" ? "R" : "r") && !board[row * 8 + 5] && !board[row * 8 + 6]
        && !chAttacked(board, row * 8 + 5, enemy) && !chAttacked(board, row * 8 + 6, enemy)) out.push({ to: row * 8 + 6, capture: null, castle: "K" });
      if (from === row * 8 + 4 && qR && board[row] === (side === "w" ? "R" : "r") && !board[row * 8 + 1] && !board[row * 8 + 2] && !board[row * 8 + 3]
        && !chAttacked(board, row * 8 + 3, enemy) && !chAttacked(board, row * 8 + 2, enemy)) out.push({ to: row * 8 + 2, capture: null, castle: "Q" });
    }
  } else if (t === "b" || t === "r" || t === "q") {
    const dirs = [];
    if (t === "b" || t === "q") dirs.push([1,1],[1,-1],[-1,1],[-1,-1]);
    if (t === "r" || t === "q") dirs.push([1,0],[-1,0],[0,1],[0,-1]);
    for (const [dr, dc] of dirs) {
      let nr = r + dr, nc = c + dc;
      while (add(nr, nc)) { nr += dr; nc += dc; }
    }
  }
  return out;
}

function chApply(state, from, mv, promo) {
  const next = {
    ...state,
    board: state.board.slice(),
    castling: { ...state.castling },
    ep: -1,
    halfmove: state.halfmove,
    fullmove: state.fullmove,
    last: { from, to: mv.to },
  };
  const p = next.board[from];
  const side = isWhite(p) ? "w" : "b";
  next.board[from] = "";
  let placed = p;
  if (p.toLowerCase() === "p" && (Math.floor(mv.to / 8) === 0 || Math.floor(mv.to / 8) === 7)) {
    const pr = ["q", "r", "b", "n"].includes(promo) ? promo : "q";
    placed = side === "w" ? pr.toUpperCase() : pr;
  }
  next.board[mv.to] = placed;
  if (mv.ep) next.board[(Math.floor(mv.to / 8) - (side === "w" ? -1 : 1)) * 8 + (mv.to % 8)] = "";
  if (mv.castle) {
    const row = side === "w" ? 7 : 0;
    if (mv.castle === "K") { next.board[row * 8 + 5] = next.board[row * 8 + 7]; next.board[row * 8 + 7] = ""; }
    else { next.board[row * 8 + 3] = next.board[row]; next.board[row] = ""; }
  }
  if (p === "K") { next.castling.wK = false; next.castling.wQ = false; }
  if (p === "k") { next.castling.bK = false; next.castling.bQ = false; }
  if (from === 63 || mv.to === 63) next.castling.wK = false;
  if (from === 56 || mv.to === 56) next.castling.wQ = false;
  if (from === 7 || mv.to === 7) next.castling.bK = false;
  if (from === 0 || mv.to === 0) next.castling.bQ = false;
  if (p.toLowerCase() === "p" && Math.abs(mv.to - from) === 16) next.ep = (from + mv.to) / 2;
  next.halfmove = p.toLowerCase() === "p" || mv.capture ? 0 : state.halfmove + 1;
  if (side === "b") next.fullmove = state.fullmove + 1;
  next.turn = side === "w" ? "b" : "w";
  return next;
}

function chLegalMoves(state, from) {
  const p = state.board[from];
  if (!p) return [];
  const side = isWhite(p) ? "w" : "b";
  const enemy = side === "w" ? "b" : "w";
  return chPseudoMoves(state, from).filter((mv) => {
    const next = chApply(state, from, mv, "q");
    const king = side === "w" ? "K" : "k";
    const ki = next.board.indexOf(king);
    return ki >= 0 && !chAttacked(next.board, ki, enemy);
  });
}

function chPosKey(state) {
  return state.board.map((p) => p || ".").join("") + "|" + state.turn + "|" +
    (state.castling.wK ? "K" : "") + (state.castling.wQ ? "Q" : "") + (state.castling.bK ? "k" : "") + (state.castling.bQ ? "q" : "") + "|" + state.ep;
}

/* ================================== 主类 ================================== */
export class CasualGame {
  constructor(game, players, opts = {}) {
    this.game = game;
    this.players = players.slice().sort((a, b) => a.seat - b.seat).map((p) => ({ ...p }));
    this.ids = this.players.map((p) => p.id);
    this.opts = opts;
    this.over = false;
    this.winner = "";
    this.reason = "";
    this.roundClosed = false;
    this.setup();
  }

  player(id) { return this.players.find((p) => p.id === id); }
  idx(id) { return this.players.findIndex((p) => p.id === id); }
  other(id) { return this.players.find((p) => p.id !== id); }
  seatOf(id) { return this.idx(id); }

  setup() {
    if (this.game === "c24") {
      this.roundTotal = 5;
      this.roundIndex = 0;
      this.rounds = [];
      this.scores = new Map(this.players.map((p) => [p.id, 0]));
      this.solved = new Set();
      this.solvedThisRound = [];
      this.gaveUp = new Set();
      this.lastNums = [];
      this.deadline = 0;
      this.roundClosed = true;
      return;
    }
    this.over = false;
    this.winner = "";
    this.reason = "";
    if (this.game === "gomoku") {
      this.state = { cells: new Array(225).fill(0), turn: "r", last: null, line: null, moves: 0 };
      this.sides = { [this.players[0].id]: "r", [this.players[1].id]: "b" };
    } else if (this.game === "go") {
      const size = [9, 13, 19].includes(this.opts.goSize) ? this.opts.goSize : 13;
      this.state = {
        size, board: new Array(size * size).fill(0), turn: "r",
        captures: { b: 0, w: 0 }, passes: 0, koPoint: -1, last: null, moves: 0, winner: "", score: null,
      };
      this.sides = { [this.players[0].id]: "r", [this.players[1].id]: "b" };
    } else if (this.game === "xiangqi") {
      this.state = {
        board: XQ_INIT.slice(), turn: "r", winner: "", reason: "", last: null, history: [], moveCount: 0,
        idleCount: 0, check: false, chkR: 0, chkB: 0, rep: [],
      };
      this.sides = { [this.players[0].id]: "r", [this.players[1].id]: "b" };
    } else if (this.game === "chess") {
      const init = {
        board: CH_INIT.slice(), turn: "w", castling: { wK: true, wQ: true, bK: true, bQ: true }, ep: -1,
        halfmove: 0, fullmove: 1, winner: "", reason: "", check: false, last: null, history: [],
        moveCount: 0, repKeys: {}, repCount: 1,
      };
      const key = chPosKey(init);
      init.repKeys[key] = 1;
      this.state = init;
      this.sides = { [this.players[0].id]: "w", [this.players[1].id]: "b" };
    } else if (this.game === "fly") {
      const n = this.players.length;
      this.state = {
        players: n, colors: ["r", "y", "b", "g"].slice(0, n),
        planes: this.players.map(() => [-1, -1, -1, -1]),
        turn: 0, dice: null, phase: "rolling", sixStreak: 0, winner: -1, ranking: [], lastEvent: "", moves: 0, history: [],
      };
      this.sides = {};
      this.players.forEach((p, i) => { this.sides[p.id] = i; });
    } else if (this.game === "mahjong") {
      this.mahjong = new MahjongGame(this.players);
      this.mj = this.mahjong;
      this.sides = { ...this.mahjong.sides };
    } else if (this.game === "banqi" || this.game === "junqi") {
      this.setupHideChess();
    } else {
      // junqi_std: simplified 12x5 stratego-like board state.
      this.setupJunqiStd();
    }
  }

  /* ------------------------------- c24 ---------------------------------- */
  newC24Round() {
    const nums = C24_PRESETS[Math.floor(Math.random() * C24_PRESETS.length)].slice();
    for (let i = nums.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [nums[i], nums[j]] = [nums[j], nums[i]];
    }
    this.lastNums = nums;
    this.solvedThisRound = [];
    this.gaveUp = new Set();
    this.roundClosed = false;
    this.deadline = Date.now() + 90000;
    return { t: "round", index: this.roundIndex, total: this.roundTotal, nums, limitMs: 90000 };
  }

  start() {
    if (this.game !== "c24") return { board: true };
    return { broadcast: [{ t: "start", game: "c24", total: this.roundTotal }], round: this.newC24Round() };
  }

  c24Answer(playerId, msg) {
    if (this.roundClosed) return { ok: false, error: "本轮已结束" };
    const expr = String(msg.expr || "").trim();
    if (!expr) return { ok: false, error: "请写出算式" };
    if (eval24(expr, this.lastNums) == null) return { ok: false, error: "算式不等于 24，或没有恰好使用四张牌各一次" };
    this.roundClosed = true;
    this.solved.add(playerId);
    this.solvedThisRound.push(playerId);
    const pts = 10;
    this.scores.set(playerId, (this.scores.get(playerId) || 0) + pts);
    const idx = this.idx(playerId);
    return {
      ok: true,
      broadcast: [{ t: "solved", id: playerId, name: this.player(playerId).name, points: pts, expr }],
      roundTimer: { delay: 1400, kind: "endRound" },
      roundEndIn: 1400,
    };
  }

  c24GiveUp(playerId) {
    if (this.roundClosed) return { ok: false, error: "本轮已结束" };
    if (this.gaveUp.has(playerId)) return { ok: false, error: "你已经放弃本题" };
    this.gaveUp.add(playerId);
    // Bots also "give up" when their timer expires; the round closes when every human is out.
    const humans = this.players.filter((p) => !p.isBot);
    const allOut = humans.every((p) => this.gaveUp.has(p.id));
    if (allOut) {
      this.roundClosed = true;
      return {
        ok: true,
        broadcast: [{ t: "giveup", id: playerId, name: this.player(playerId).name }],
        roundTimer: { delay: 600, kind: "endRound" },
      };
    }
    return { ok: true, broadcast: [{ t: "giveup", id: playerId, name: this.player(playerId).name }] };
  }

  onRoundTimer(kind) {
    if (this.game !== "c24") return null;
    if (kind === "endRound") {
      if (this.roundIndex >= this.roundTotal - 1) {
        const answer = solve24(this.lastNums) || "无解";
        const over = this.c24Over();
        return { broadcast: [{ t: "roundEnd", answer, scores: this.c24Scores() }], over, delayBeforeOver: 900 };
      }
      return {
        broadcast: [{ t: "roundEnd", answer: solve24(this.lastNums) || "无解", scores: this.c24Scores() }],
        roundTimer: { delay: 1600, kind: "nextRound" },
      };
    }
    if (kind === "nextRound") {
      this.roundIndex++;
      return { broadcast: [], round: this.newC24Round(), bots: this.ids.slice(1) };
    }
    return null;
  }

  c24Scores() {
    return this.players.map((p) => ({ id: p.id, name: p.name, score: this.scores.get(p.id) || 0 }));
  }

  c24Over() {
    this.over = true;
    const ranking = this.players.map((p) => ({ id: p.id, name: p.name, seat: p.seat, value: this.scores.get(p.id) || 0 }))
      .sort((a, b) => b.value - a.value || a.seat - b.seat)
      .map((r, i) => ({ ...r, rank: i + 1 }));
    this.winner = ranking[0] ? ranking[0].id : "";
    return { t: "over", game: "c24", ranking, winner: this.winner, reason: "" };
  }

  /* ------------------------------ 五子棋 --------------------------------- */
  gomokuWin(cells, idx, side) {
    const r = Math.floor(idx / 15), c = idx % 15;
    for (const [dr, dc] of [[0,1],[1,0],[1,1],[1,-1]]) {
      const line = [idx];
      for (const sign of [1, -1]) {
        let nr = r + dr * sign, nc = c + dc * sign;
        while (nr >= 0 && nr < 15 && nc >= 0 && nc < 15 && cells[nr * 15 + nc] === side) {
          line.push(nr * 15 + nc); nr += dr * sign; nc += dc * sign;
        }
      }
      if (line.length >= 5) return line.sort((a, b) => a - b).slice(0, 5);
    }
    return null;
  }

  /* --------------------------------- 围棋 -------------------------------- */
  goGroup(board, size, start) {
    const color = board[start];
    const stack = [start], seen = new Set([start]), libs = new Set();
    while (stack.length) {
      const cur = stack.pop();
      const r = Math.floor(cur / size), c = cur % size;
      for (const [nr, nc] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        const ni = nr * size + nc;
        if (seen.has(ni)) continue;
        if (board[ni] === color) { seen.add(ni); stack.push(ni); }
        else if (board[ni] === 0) libs.add(ni);
      }
    }
    return { stones: [...seen], libs: [...libs] };
  }

  goScore() {
    const s = this.state, size = s.size, board = s.board;
    let black = 0, white = 0;
    const seen = new Set();
    for (let i = 0; i < board.length; i++) {
      if (board[i] === 1) black++;
      else if (board[i] === 2) white++;
      else {
        if (seen.has(i)) continue;
        const stack = [i], region = [i], border = new Set();
        seen.add(i);
        while (stack.length) {
          const cur = stack.pop();
          const r = Math.floor(cur / size), c = cur % size;
          for (const [nr, nc] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
            if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
            const ni = nr * size + nc;
            if (board[ni] === 0 && !seen.has(ni)) { seen.add(ni); stack.push(ni); region.push(ni); }
            else if (board[ni] !== 0) border.add(board[ni]);
          }
        }
        if (border.size === 1) {
          const only = [...border][0];
          if (only === 1) black += region.length; else if (only === 2) white += region.length;
        }
      }
    }
    const w = s.captures.w, b = s.captures.b;
    void w; void b;
    const diff = black - white;
    return { black, white, diff };
  }

  /* ------------------------------ 飞行棋 --------------------------------- */
  flyOver() {
    const st = this.state;
    st.phase = "over";
    const ranking = this.players.map((p, i) => ({
      id: p.id, name: p.name, seat: i, value: st.planes[i].filter((x) => x === 56).length,
    })).sort((a, b) => b.value - a.value || a.seat - b.seat);
    st.ranking = ranking.map((r) => r.id);
    st.winner = ranking[0].seat;
    this.over = true;
    this.winner = st.planes[0] && st.planes[0].every((x) => x === 56) ? this.players[0].id : this.players[st.winner] ? this.players[st.winner].id : "";
    return {
      t: "over", game: "fly", winner: st.winner ? this.players[st.winner].id : "",
      reason: "", ranking: ranking.map((r) => ({ ...r, result: r.id === (this.players[st.winner] || {}).id ? "win" : "lose" })),
    };
  }

  /* --------------------------- 暗棋 / 军棋（翻棋） ------------------------- */
  setupHideChess() {
    const isJunqi = this.game === "junqi";
    this.sides = {
      [this.players[0].id]: "r",
      [this.players[1].id]: "b",
    };
    if (isJunqi) {
      const kinds = ["siling", "junzhang", "shizhang", "lvzhang", "tuanzhang", "yingzhang", "lianzhang", "paizhang", "gongbing", "dilei", "zhadan", "junqi"];
      const pool = [];
      for (const k of kinds) { pool.push({ k, side: "r" }); pool.push({ k, side: "b" }); }
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      this.cells = pool.map((c) => ({ ...c, o: 0 }));
      this.state = {
        moveCount: 0, last: null, log: [], cells: this.cells.map(() => ({ o: 0 })),
        turn: "r", colorSet: false, winner: "", reason: "", moves: 0, quiet: 0,
      };
    } else {
      // 象棋翻棋：帅仕仕相相车车马马炮炮兵兵兵兵兵 × 2 色，共 32 枚暗置。
      const red = ["K", "A", "A", "E", "E", "R", "R", "H", "H", "C", "C", "P", "P", "P", "P", "P"];
      const black = ["k", "a", "a", "e", "e", "r", "r", "h", "h", "c", "c", "p", "p", "p", "p", "p"];
      const pool = [...red, ...black];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      this.cells = pool.map((k) => ({ k, side: k === k.toUpperCase() ? "r" : "b", o: 0 }));
      this.state = {
        moveCount: 0, last: null, log: [], cells: this.cells.map(() => ({ o: 0 })),
        turn: "r", colorSet: false, winner: "", reason: "", moves: 0, quiet: 0,
      };
    }
    this.captured = [];
  }

  syncHideCells() {
    this.state.cells = this.cells.map((c) => {
      if (!c || !c.k) return null;
      return c.o === 1 ? { k: c.k, s: c.side, o: 1 } : { o: 0 };
    });
  }

  banqiRank(k) {
    return ({ K: 7, A: 6, E: 5, R: 4, H: 3, C: 2, P: 1 })[String(k || "").toUpperCase()] || 0;
  }

  banqiCanCapture(att, def) {
    if (!att || !def) return false;
    const a = String(att.k).toUpperCase(), d = String(def.k).toUpperCase();
    if (att.side === def.side) return false;
    if (a === "P" && d === "K") return true;   // 兵可吃帅
    if (a === "K" && d === "P") return false;  // 帅不可吃兵
    return this.banqiRank(a) >= this.banqiRank(d);
  }

  banqiLegal(from) {
    const cell = this.cells[from];
    if (!cell || !cell.k || cell.o !== 1) return [];
    const cols = 8, rows = 4;
    const r = Math.floor(from / cols), c = from % cols;
    const isCannon = cell.k.toUpperCase() === "C";
    const out = [];
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const ni = nr * cols + nc, t = this.cells[ni];
      if (!t || !t.k) out.push(ni);
      else if (!isCannon && t.o === 1 && t.side !== cell.side && this.banqiCanCapture(cell, t)) out.push(ni);
    }
    if (isCannon) {
      // 炮隔一子打：沿横竖找到炮架后的第一枚棋子，若为已翻开的敌子即可吃。
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let nr = r + dr, nc = c + dc, screen = false;
        while (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
          const ni = nr * cols + nc, t = this.cells[ni];
          if (t && t.k) {
            if (!screen) screen = true;
            else {
              if (t.o === 1 && t.side !== cell.side) out.push(ni);
              break;
            }
          }
          nr += dr; nc += dc;
        }
      }
    }
    return out;
  }

  junqiLegal(from) {
    const cell = this.cells[from];
    if (!cell || !cell.k || cell.o !== 1) return [];
    if (cell.k === "dilei" || cell.k === "junqi") return [];
    const cols = 6, rows = 4;
    const r = Math.floor(from / cols), c = from % cols;
    const out = [];
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const ni = nr * cols + nc, t = this.cells[ni];
      if (!t || !t.k) out.push(ni);
      else if (t.o === 1 && t.side !== cell.side) out.push(ni);
    }
    return out;
  }

  hideLegalFor(playerId, from) {
    if (this.game === "banqi") return this.banqiLegal(from);
    if (this.game === "junqi") return this.junqiLegal(from);
    return [];
  }

  hideHandleFlip(seat, idx) {
    const player = this.players[seat];
    if (!player) return { ok: false, error: "不在房间" };
    const side = this.sides[player.id];
    if (this.state.colorSet && this.state.turn !== side) return { ok: false, error: "还没轮到你翻棋" };
    const cell = this.cells[idx];
    if (!cell || !cell.k || cell.o === 1) return { ok: false, error: "这张牌已经翻开了" };
    if (!this.state.colorSet) {
      // 第一枚翻开的棋子颜色决定翻棋者的阵营，其余棋子归属不变。
      const other = this.players.find((p) => p.id !== player.id);
      this.sides[player.id] = cell.side;
      if (other) this.sides[other.id] = cell.side === "r" ? "b" : "r";
      this.state.colorSet = true;
    }
    cell.o = 1;
    this.state.moves = (this.state.moves || 0) + 1;
    if (this.state.moveCount != null) this.state.moveCount++;
    this.state.last = { idx };
    const enemySide = this.sides[player.id] === "r" ? "b" : "r";
    this.state.turn = enemySide;
    this.syncHideCells();
    const other = this.players.find((p) => p.id !== player.id);
    return { ok: true, board: true, bots: other ? [other.id] : [], info: `${player.name} 翻开棋子` };
  }

  junqiBattle(att, def) {
    const rank = { siling: 10, junzhang: 9, shizhang: 8, lvzhang: 7, tuanzhang: 6, yingzhang: 5, lianzhang: 4, paizhang: 3, gongbing: 2 };
    const a = att.k, d = def.k;
    if (d === "junqi") {
      if (a === "zhadan") return "flag_both";
      return "flag";
    }
    if (a === "zhadan" || d === "zhadan") return "both";
    if (d === "dilei") return a === "gongbing" ? "win" : "lose";
    if (a === "dilei" || a === "junqi") return "lose";
    const ra = rank[a] || 0, rd = rank[d] || 0;
    if (ra > rd) return "win";
    if (ra === rd) return "both";
    return "lose";
  }

  hideHandleMove(seat, from, to, cols, rows) {
    const player = this.players[seat];
    if (!player) return { ok: false, error: "不在房间" };
    const side = this.sides[player.id];
    if (!this.state.colorSet) return { ok: false, error: "请先翻开第一张棋" };
    if (this.state.turn !== side) return { ok: false, error: "还没轮到你走棋" };
    const legal = this.hideLegalFor(player.id, from);
    if (!legal.includes(to)) return { ok: false, error: "这步棋不合法" };
    const att = this.cells[from];
    const def = this.cells[to] && this.cells[to].k ? this.cells[to] : null;
    const enemySide = side === "r" ? "b" : "r";
    const enemy = this.players.find((p) => p.id !== player.id);
    let info = `${player.name} 移动 ${this.hidePieceName(att.k)}`;
    let reason = "";
    let flagCaptured = false;

    if (this.game === "banqi") {
      if (def && !this.banqiCanCapture(att, def)) return { ok: false, error: "不能吃这枚棋子" };
      this.cells[from] = null;
      this.cells[to] = { ...att, o: 1 };
      if (def) {
        this.captured.push({ ...def, by: side });
        info = `${player.name} ${this.hidePieceName(att.k)} 吃 ${this.hidePieceName(def.k)}`;
        if (String(def.k).toUpperCase() === "K") { flagCaptured = true; reason = "擒王"; }
      }
    } else {
      if (def) {
        const outcome = this.junqiBattle(att, def);
        info = `${player.name} ${this.hidePieceName(att.k)} 对 ${this.hidePieceName(def.k)}：${({ win: "胜", lose: "阵亡", both: "同归于尽", flag: "夺旗", flag_both: "夺旗" })[outcome]}`;
        if (outcome === "win" || outcome === "flag") {
          this.cells[from] = null;
          this.cells[to] = { ...att, o: 1 };
          this.captured.push({ ...def, by: side });
        } else if (outcome === "both" || outcome === "flag_both") {
          this.cells[from] = null;
          this.cells[to] = null;
          this.captured.push({ ...att, by: enemySide }, { ...def, by: side });
        } else {
          // attacker dies, defender stays
          this.cells[from] = null;
          this.captured.push({ ...att, by: enemySide });
        }
        if (outcome === "flag" || outcome === "flag_both") { flagCaptured = true; reason = "夺旗"; }
      } else {
        this.cells[from] = null;
        this.cells[to] = { ...att, o: 1 };
      }
    }

    this.state.moves = (this.state.moves || 0) + 1;
    if (this.state.moveCount != null) this.state.moveCount++;
    this.state.last = { from, to, by: side };
    if (this.game === "junqi") this.state.log = [...(this.state.log || []).slice(-49), { type: "move", side, k: att.k, by: to, text: def ? info : "", defK: def ? def.k : "" }];

    // Win conditions: flag captured, opponent wiped out, or opponent has no movable pieces and no hidden pieces.
    const enemyCells = this.cells.filter((c) => c && c.k && c.side === enemySide);
    let overNow = flagCaptured;
    if (!overNow) {
      const enemyHidden = enemyCells.some((c) => c.o === 0);
      const enemyMovable = enemyCells.some((c) => c.o === 1 && (this.game === "banqi" ? true : !["dilei", "junqi"].includes(c.k)));
      if (enemyHidden) {
        // still hiding pieces: cannot judge immobility, only flag / total wipe
        if (enemyCells.length === 0) { overNow = true; reason = "吃光对方棋子"; }
      } else {
        if (enemyCells.length === 0) { overNow = true; reason = "吃光对方棋子"; }
        else if (!enemyMovable) { overNow = true; reason = "对方无子可动"; }
      }
      if (flagCaptured) overNow = true;
    }
    this.syncHideCells();
    if (overNow) {
      this.over = true;
      this.winner = side;
      this.reason = reason || "获胜";
      this.state.winner = side;
      this.state.reason = reason;
      this.state.turn = side;
      return { ok: true, board: true, info, over: this.hideOverPayload(side, reason || "获胜") };
    }
    this.state.turn = enemySide;
    return { ok: true, board: true, info, bots: enemy ? [enemy.id] : [] };
  }

  hideJunqiRank(k) {
    return ({ siling: 10, junzhang: 9, shizhang: 8, lvzhang: 7, tuanzhang: 6, yingzhang: 5, lianzhang: 4, paizhang: 3, gongbing: 2 })[k] || 0;
  }

  hidePieceName(k) {
    const names = {
      K: "帅", A: "仕", E: "相", R: "车", H: "马", C: "炮", P: "兵", k: "将", a: "士", e: "象", r: "车", h: "马", c: "炮", p: "卒",
      siling: "司令", junzhang: "军长", shizhang: "师长", lvzhang: "旅长", tuanzhang: "团长", yingzhang: "营长",
      lianzhang: "连长", paizhang: "排长", gongbing: "工兵", dilei: "地雷", zhadan: "炸弹", junqi: "军旗",
    };
    return names[String(k || "").toLowerCase()] || names[k] || "棋子";
  }

  hideOverPayload(side, reason = "获胜") {
    return {
      t: "over", game: this.game, winner: side, reason,
      ranking: this.players.map((p) => ({
        id: p.id, name: p.name, seat: p.seat, result: this.sides[p.id] === side ? "win" : "lose", value: this.sides[p.id] === side ? 1 : 0,
      })),
    };
  }

  /* -------------------------- 军棋经典（12×5 棋盘） ------------------------ */
  setupJunqiStd() {
    this.sides = {
      [this.players[0].id]: "r",
      [this.players[1].id]: "b",
    };
    this.jstdPhase = "deploy";
    this.jstd = {
      board: new Array(60).fill(null),
      turn: "r", winner: "", reason: "", moveCount: 0, last: null, log: [],
      submitted: { r: false, b: false }, layouts: {},
      deadline: Date.now() + 90000,
    };
    this.state = {
      moveCount: 0, last: null, turn: "r", winner: "", reason: "", board: new Array(60).fill(null),
    };
    this.over = false;
    this.winner = "";
    this.reason = "";
  }

  jstdDeployCells(side) {
    const out = [];
    const rows = side === "b" ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11];
    for (const y of rows) for (let x = 0; x < 5; x++) {
      const id = y * 5 + x;
      if (!JSTD_CAMPS.has(id)) out.push(id);
    }
    return out;
  }

  jstdRandomLayout(side) {
    const cells = this.jstdDeployCells(side);
    for (let attempt = 0; attempt < 500; attempt++) {
      // 先放受位置约束的棋子：军旗（大本营）、地雷（后两排）、炸弹（非第一排）
      const free = new Set(cells);
      const map = {};
      const flagCells = [...JSTD_BIG_CAMPS].filter((id) => free.has(id));
      const flag = flagCells[Math.floor(Math.random() * flagCells.length)];
      map[flag] = "junqi"; free.delete(flag);
      const mineCells = [...free].filter((id) => (side === "b" ? Math.floor(id / 5) <= 1 : Math.floor(id / 5) >= 10));
      for (let i = 0; i < 3; i++) {
        const pick = mineCells.splice(Math.floor(Math.random() * mineCells.length), 1)[0];
        map[pick] = "dilei"; free.delete(pick);
      }
      const bombCells = [...free].filter((id) => Math.floor(id / 5) !== (side === "b" ? 5 : 6));
      for (let i = 0; i < 2; i++) {
        const pick = bombCells.splice(Math.floor(Math.random() * bombCells.length), 1)[0];
        map[pick] = "zhadan"; free.delete(pick);
      }
      const rest = [];
      for (const [k, n] of Object.entries(JSTD_COUNTS)) {
        if (["junqi", "dilei", "zhadan"].includes(k)) continue;
        for (let i = 0; i < n; i++) rest.push(k);
      }
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      const restCells = [...free];
      for (let i = restCells.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [restCells[i], restCells[j]] = [restCells[j], restCells[i]];
      }
      restCells.forEach((id, i) => { map[id] = rest[i]; });
      return map;
    }
    return {};
  }

  jstdValidateLayout(side, layout) {
    if (!layout || typeof layout !== "object" || Array.isArray(layout)) return "布阵数据无效";
    const need = this.jstdDeployCells(side);
    const needSet = new Set(need);
    const entries = Object.entries(layout);
    if (entries.length !== need.length) return `需要布满 ${need.length} 枚棋子，当前 ${entries.length} 枚`;
    const count = {};
    for (const [idKey, kind] of entries) {
      const id = Number(idKey);
      if (!Number.isInteger(id) || !needSet.has(id)) return `棋子放到了不可布的位置（格 ${idKey}）`;
      if (!JSTD_KINDS.includes(kind)) return `未知的棋子类型：${kind}`;
      count[kind] = (count[kind] || 0) + 1;
      const y = Math.floor(id / 5);
      if (kind === "junqi" && !JSTD_BIG_CAMPS.has(id)) return "军旗只能放在大本营";
      if (kind === "dilei" && !(side === "b" ? y <= 1 : y >= 10)) return "地雷只能放在本方后两排";
      if (kind === "zhadan" && y === (side === "b" ? 5 : 6)) return "炸弹不能放在第一排";
    }
    for (const [k, n] of Object.entries(JSTD_COUNTS)) {
      if ((count[k] || 0) !== n) return `${JSTD_NAMES[k]}数量不对（需要 ${n} 枚）`;
    }
    return null;
  }

  jstdDeployFor(playerId) {
    const mySide = this.sides[playerId] || "r";
    return {
      t: "deploy", game: "junqi_std", phase: "deploy",
      sides: { ...this.sides }, mySide,
      deadline: this.jstd.deadline,
      submitted: { r: !!this.jstd.submitted.r, b: !!this.jstd.submitted.b, me: !!this.jstd.submitted[mySide] },
    };
  }

  jstdBoardPayload() {
    const j = this.jstd;
    return {
      t: "board", game: "junqi_std", sides: { ...this.sides },
      turn: j.turn, winner: j.winner, reason: j.reason,
      state: {
        moveCount: j.moveCount, last: j.last, turn: j.turn, winner: j.winner, reason: j.reason,
        board: j.board.map((c) => (c ? { k: c.k, s: c.s, o: 1 } : null)),
        log: j.log.slice(-40),
      },
      deadline: Date.now() + 120000,
    };
  }

  handleDeploy(playerId, msg) {
    if (msg.t !== "deploy") return { ok: false, error: "请先完成布阵" };
    const j = this.jstd;
    if (this.jstdPhase !== "deploy") return { ok: false, error: "布阵阶段已经结束" };
    const side = this.sides[playerId];
    if (!side) return { ok: false, error: "不在房间" };
    if (j.submitted[side]) return { ok: false, error: "你已经提交过布阵了" };
    const err = this.jstdValidateLayout(side, msg.layout);
    if (err) return { ok: false, error: err };
    for (const [idKey, kind] of Object.entries(msg.layout)) {
      const id = Number(idKey);
      j.board[id] = { k: kind, s: side, o: 1 };
    }
    j.layouts[side] = { ...msg.layout };
    j.submitted[side] = true;
    const me = this.players.find((p) => p.id === playerId);
    const events = [{ broadcast: { t: "info", msg: `${me ? me.name : "玩家"} 已完成布阵` } }];
    const perPlayer = this.players.map((p) => ({ id: p.id, msg: this.jstdDeployFor(p.id) }));
    if (j.submitted.r && j.submitted.b) {
      this.jstdPhase = "playing";
      j.turn = "r";
      j.winner = "";
      j.reason = "";
      j.moveCount = 0;
      j.last = null;
      j.deadline = 0;
      this.state = {
        moveCount: 0, last: null, turn: "r", winner: "", reason: "",
        board: j.board.map((c) => (c ? { k: c.k, s: c.s, o: 1 } : null)),
      };
      const rPlayer = this.players.find((p) => this.sides[p.id] === "r");
      return {
        ok: true,
        perPlayer,
        broadcasts: [
          { t: "info", msg: "⚔️ 双方布阵完毕，战斗开始！红方先行" },
          ...(rPlayer ? [{ t: "info", msg: "红方先行" }] : []),
        ],
        board: true,
        bots: rPlayer && rPlayer.isBot ? [rPlayer.id] : [],
      };
    }
    return { ok: true, perPlayer, bots: [] };
  }

  jstdPiece(board, idx) { return board[idx] || null; }

  jstdRailReach(board, from, isEngineer) {
    const out = [];
    const add = (p) => {
      if (out.includes(p)) return;
      const t = board[p];
      if (t && t.s === board[from].s) return;
      if (JSTD_CAMPS.has(p)) return;
      out.push(p);
    };
    if (!JSTD_RAIL.has(from)) return out;
    if (!isEngineer) {
      const x = from % 5, y = Math.floor(from / 5);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let nx = x + dx, ny = y + dy;
        while (nx >= 0 && nx < 5 && ny >= 0 && ny < 12) {
          const p = ny * 5 + nx;
          if (!JSTD_RAIL.has(p)) break;
          const t = board[p];
          if (t) {
            if (t.s !== board[from].s) add(p);
            break;
          }
          out.push(p);
          nx += dx; ny += dy;
        }
      }
      return out;
    }
    // 工兵：铁路上可任意转弯（BFS，穿过空铁路格，不能穿过棋子）。
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length) {
      const cur = queue.shift();
      const x = cur % 5, y = Math.floor(cur / 5);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= 5 || ny < 0 || ny >= 12) continue;
        const p = ny * 5 + nx;
        if (!JSTD_RAIL.has(p) || seen.has(p)) continue;
        const t = board[p];
        if (t) {
          if (t.s !== board[from].s) add(p);
          continue;
        }
        seen.add(p);
        if (!JSTD_CAMPS.has(p)) out.push(p);
        queue.push(p);
      }
    }
    return out;
  }

  jstdMovesFrom(board, from) {
    const cell = board[from];
    if (!cell) return [];
    if (cell.k === "dilei" || cell.k === "junqi") return [];
    if (JSTD_BIG_CAMPS.has(from)) return [];
    const out = [];
    const add = (p) => {
      if (out.includes(p)) return;
      const t = board[p];
      if (t && t.s === cell.s) return;
      if (JSTD_CAMPS.has(p)) return;
      out.push(p);
    };
    const x = from % 5, y = Math.floor(from / 5);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || nx >= 5 || ny < 0 || ny >= 12) continue;
      add(ny * 5 + nx);
    }
    if (JSTD_RAIL.has(from)) {
      for (const p of this.jstdRailReach(board, from, cell.k === "gongbing")) add(p);
    }
    return out;
  }

  jstdHasAnyMove(board, side) {
    for (let i = 0; i < 60; i++) {
      const c = board[i];
      if (!c || c.s !== side) continue;
      if (this.jstdMovesFrom(board, i).length) return true;
    }
    return false;
  }

  jstdBattle(att, def) {
    if (def.k === "junqi") return "flag";
    if (att.k === "zhadan" || def.k === "zhadan") return "both";
    if (def.k === "dilei") return att.k === "gongbing" ? "win" : "lose";
    if (att.k === "dilei" || att.k === "junqi") return "lose";
    const ra = JSTD_RANK[att.k] || 0, rd = JSTD_RANK[def.k] || 0;
    if (ra > rd) return "win";
    if (ra === rd) return "both";
    return "lose";
  }

  handleJunqiStd(seat, msg) {
    const player = this.players[seat];
    if (!player) return { ok: false, error: "不在房间" };
    if (this.jstdPhase === "deploy") return this.handleDeploy(player.id, msg);
    const j = this.jstd;
    const side = this.sides[player.id];
    const enemySide = side === "r" ? "b" : "r";
    if (msg.t === "resign") {
      this.jstdPhase = "settled";
      this.over = true;
      this.winner = enemySide;
      this.reason = "resign";
      j.winner = enemySide;
      j.reason = "resign";
      j.turn = enemySide;
      this.state = { ...this.state, turn: enemySide, winner: enemySide, reason: "resign" };
      return { ok: true, board: false, over: this.jstdOverPayload(enemySide, "resign") };
    }
    if (msg.t !== "move" || j.winner) return { ok: false, error: "未知操作" };
    if (j.turn !== side) return { ok: false, error: "还没轮到你走棋" };
    const from = Number(msg.from), to = Number(msg.to);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > 59 || to < 0 || to > 59) {
      return { ok: false, error: "坐标不合法" };
    }
    const board = j.board.map((c) => (c ? { ...c } : null));
    const mover = board[from];
    if (!mover || mover.s !== side) return { ok: false, error: "这不是你的棋子" };
    if (mover.k === "dilei" || mover.k === "junqi") return { ok: false, error: mover.k === "dilei" ? "地雷不能移动" : "军旗不能移动" };
    if (JSTD_BIG_CAMPS.has(from)) return { ok: false, error: "大本营里的棋子不能再移动" };
    const legal = this.jstdMovesFrom(board, from);
    if (!legal.includes(to)) return { ok: false, error: "这步棋不合法" };
    const def = board[to];
    let outcome = "move";
    let flag = false;
    let logText = "";
    if (def) {
      outcome = this.jstdBattle(mover, def);
      flag = def.k === "junqi";
      if (outcome === "win" || outcome === "flag") {
        board[to] = { ...mover };
        board[from] = null;
        logText = "击败";
      } else if (outcome === "both" || outcome === "flag") {
        board[to] = null;
        board[from] = null;
        if (outcome === "flag") { board[from] = null; }
        if (outcome === "both" || outcome === "flag") logText = outcome === "flag" ? "夺旗" : "同归于尽";
      } else {
        board[from] = null;
        logText = def.k === "dilei" ? "碰雷阵亡" : "被吃";
      }
      if (outcome === "flag") {
        // 夺旗：军旗被拔，攻方获胜（炸弹与军旗同归时仍算拔旗）。
        board[to] = mover.k === "zhadan" ? null : board[to];
        board[from] = null;
        board[to] = board[to] && board[to].k === "junqi" ? null : board[to];
      }
    } else {
      board[to] = { ...mover };
      board[from] = null;
    }
    // For flag capture remove the flag cell explicitly if still present.
    if (flag) {
      // If the flag was at `to`, ensure it is gone when captured; for non-bomb attacker it now holds mover.
      // (No-op branch kept for clarity; standard win check below uses `flag`.)
    }
    j.moveCount++;
    j.last = { type: "move", from, to, by: side };
    j.turn = enemySide;
    j.log.push({
      type: "move", side, k: mover.k, by: to, outcome,
      text: logText, defK: def ? def.k : "", flag,
      mover: { k: mover.k, s: mover.s }, defender: def ? { k: def.k, s: def.s } : null,
    });
    if (j.log.length > 80) j.log.splice(0, j.log.length - 80);
    let winner = "";
    let reason = "";
    if (flag) { winner = side; reason = "flag"; }
    else {
      const enemyPieces = board.filter((c) => c && c.s === enemySide).length;
      if (enemyPieces === 0) { winner = side; reason = "wipe"; }
      else if (!this.jstdHasAnyMove(board, enemySide)) { winner = side; reason = "noaction"; }
    }
    j.board = board;
    this.state = {
      moveCount: j.moveCount, last: j.last, turn: j.turn,
      winner, reason, board: board.map((c) => (c ? { k: c.k, s: c.s, o: 1 } : null)),
    };
    if (winner) {
      j.winner = winner;
      j.reason = reason;
      this.jstdPhase = "settled";
      this.over = true;
      this.winner = winner;
      this.reason = reason;
      const enemy = this.players.find((p) => this.sides[p.id] === enemySide);
      return { ok: true, board: true, over: this.jstdOverPayload(winner, reason) };
    }
    const enemy = this.players.find((p) => this.sides[p.id] === enemySide);
    return { ok: true, board: true, bots: enemy && enemy.isBot ? [enemy.id] : [] };
  }

  jstdOverPayload(winnerSide, reason) {
    const winId = this.players.find((p) => this.sides[p.id] === winnerSide)?.id || "";
    return {
      t: "over", game: "junqi_std", winner: winnerSide, reason,
      ranking: this.players.map((p) => ({
        id: p.id, name: p.name, seat: p.seat,
        result: p.id === winId ? "win" : "lose",
        value: p.id === winId ? 1 : 0,
      })),
    };
  }

  jstdBotMove(playerId) {
    const side = this.sides[playerId];
    if (this.jstdPhase === "deploy") {
      if (this.jstd.submitted[side]) return null;
      return { t: "deploy", layout: this.jstdRandomLayout(side) };
    }
    const j = this.jstd;
    if (j.turn !== side || j.winner) return null;
    const moves = [];
    for (let i = 0; i < 60; i++) {
      const c = j.board[i];
      if (!c || c.s !== side) continue;
      for (const to of this.jstdMovesFrom(j.board, i)) {
        const def = j.board[to];
        let score = 0;
        if (def) {
          const outcome = this.jstdBattle(c, def);
          if (def.k === "junqi") score = 500;
          else if (outcome === "win") score = 30 + (JSTD_RANK[def.k] || 0) - (JSTD_RANK[c.k] || 0) * 0.2;
          else if (outcome === "both") score = 10 + (JSTD_RANK[def.k] || 0) - (JSTD_RANK[c.k] || 0) * 0.5;
          else score = -30;
          if (def.k === "dilei" && c.k === "gongbing") score = 25;
          if (c.k === "zhadan" && JSTD_RANK[def.k] <= 6) score -= 12;
        } else {
          const fromRow = Math.floor(i / 5), toRow = Math.floor(to / 5);
          const forward = side === "r" ? fromRow - toRow : toRow - fromRow;
          score = forward * 0.5 + Math.random() * 0.3;
          if (c.k === "gongbing" && toRow >= (side === "r" ? 1 : 8)) score += 0.3;
        }
        moves.push({ from: i, to, score });
      }
    }
    if (!moves.length) return { t: "resign" };
    moves.sort((a, b) => b.score - a.score || Math.random() - 0.5);
    return { t: "move", from: moves[0].from, to: moves[0].to };
  }

  jstdDeployBots() {
    // 返回尚未布阵的机器人座位对应的玩家 id（在首回合部署阶段由 DO 调度）。
    const out = [];
    for (const p of this.players) {
      if (p.isBot && !this.jstd.submitted[this.sides[p.id]]) out.push(p.id);
    }
    return out;
  }

  /* ============================ 统一对外接口 ============================== */
  boardFor(playerId) {
    if (this.game === "c24") return null;
    if (this.game === "mahjong") return this.mjBoardFor(playerId);
    if (this.game === "fly") {
      return {
        t: "board", game: "fly", sides: { ...this.sides }, state: clone(this.state),
        deadline: this.over ? 0 : Date.now() + 30000,
      };
    }
    if (this.game === "gomoku") {
      return { t: "board", game: "gomoku", sides: { ...this.sides }, turn: this.state.turn, winner: this.over ? this.winner : "", reason: this.reason || "", state: clone(this.state) };
    }
    if (this.game === "go") {
      return { t: "board", game: "go", sides: { ...this.sides }, turn: this.state.turn, winner: this.over ? this.winner : "", reason: this.reason || "", state: clone(this.state) };
    }
    if (this.game === "xiangqi") {
      return {
        t: "board", game: "xiangqi", sides: { ...this.sides }, turn: this.state.turn,
        winner: this.over ? this.winner : "", reason: this.reason || "", deadline: this.over ? 0 : Date.now() + 120000,
        state: clone(this.state),
      };
    }
    if (this.game === "chess") {
      return {
        t: "board", game: "chess", sides: { ...this.sides }, turn: this.state.turn,
        winner: this.over ? this.winner : "", reason: this.reason || "", state: clone(this.state),
      };
    }
    if (this.game === "banqi" || this.game === "junqi") {
      return {
        t: "board", game: this.game, sides: { ...this.sides }, turn: this.state.turn,
        winner: this.over ? this.state.winner || this.winner : "", reason: this.reason || "",
        state: clone(this.state),
      };
    }
    // junqi_std
    if (this.jstdPhase === "deploy") return null;
    return this.jstdBoardPayload();
  }

  /* --------------------------- 通用对局入口与操作 -------------------------- */
  handle(playerId, msg) {
    const seat = this.idx(playerId);
    if (seat < 0) return { ok: false, error: "不在房间" };
    if (!msg || typeof msg.t !== "string") return { ok: false, error: "无效消息" };
    if (this.over && !(this.game === "junqi_std" && this.jstdPhase === "deploy")) return { ok: false, error: "对局已结束" };
    if (msg.t === "resign") return this.resign(playerId);
    switch (this.game) {
      case "c24": return msg.t === "answer" ? this.c24Answer(playerId, msg) : msg.t === "giveup" ? this.c24GiveUp(playerId) : { ok: false, error: "未知操作" };
      case "gomoku": return this.handleGomoku(seat, msg);
      case "go": return this.handleGo(seat, msg);
      case "xiangqi": return this.handleXiangqi(seat, msg);
      case "chess": return this.handleChess(seat, msg);
      case "fly": return this.handleFly(seat, msg);
      case "mahjong": return this.mjHandle(playerId, msg);
      case "banqi": return this.handleHide(seat, msg, 8, 4);
      case "junqi": return this.handleHide(seat, msg, 6, 4);
      case "junqi_std": {
        if (this.jstdPhase === "deploy") return this.handleDeploy(playerId, msg);
        if (msg.t === "resign") {
          const side = this.sides[playerId];
          this.jstdPhase = "settled";
          this.over = true;
          this.winner = side === "r" ? "b" : "r";
          this.reason = "resign";
          this.jstd.winner = this.winner;
          this.jstd.reason = "resign";
          this.jstd.turn = this.winner;
          return { ok: true, board: false, over: this.jstdOverPayload(this.winner, "resign") };
        }
        return this.handleJunqiStd(seat, msg);
      }
      default: return { ok: false, error: "暂不支持该玩法" };
    }
  }

  resign(playerId) {
    if (this.game === "junqi_std") {
      const side = this.sides[playerId];
      const win = side === "r" ? "b" : "r";
      if (this.jstdPhase === "settled") return { ok: false, error: "对局已结束" };
      this.jstdPhase = "settled";
      this.over = true;
      this.winner = win;
      this.reason = "resign";
      this.jstd.winner = win;
      this.jstd.reason = "resign";
      this.jstd.turn = win;
      return { ok: true, board: false, over: this.jstdOverPayload(win, "resign") };
    }
    if (this.game === "mahjong") return this.mjResign(playerId);
    this.over = true;
    this.reason = "认输";
    if (this.game === "gomoku" || this.game === "go" || this.game === "xiangqi" || this.game === "chess") {
      const opp = this.other(playerId);
      const mySide = this.sides[playerId];
      this.winner = mySide === "r" ? "b" : mySide === "b" ? "r" : "draw";
      if (this.game === "go") this.winner = mySide === "r" ? "b" : "r";
      if (this.game === "chess") this.winner = mySide === "w" ? "b" : "w";
      if (this.game === "gomoku" || this.game === "go") this.state.winner = this.winner;
      return { ok: true, board: true, over: this.twoPlayerOver(opp.id, "认输") };
    }
    if (this.game === "banqi" || this.game === "junqi") {
      const side = this.sides[playerId];
      const win = side === "r" ? "b" : "r";
      this.state.winner = win;
      this.state.reason = "resign";
      return { ok: true, board: true, over: this.hideOverPayload(win, "认输") };
    }
    const opp = this.other(playerId);
    return { ok: true, over: { t: "over", game: this.game, winner: opp ? opp.id : "", reason: "认输", ranking: this.players.map((p) => ({ id: p.id, name: p.name, seat: p.seat, result: p.id === (opp && opp.id) ? "win" : "lose", value: p.id === (opp && opp.id) ? 1 : 0 })) } };
  }

  twoPlayerOver(winnerId, reason) {
    const win = winnerId === this.players[0].id ? this.players[0] : this.players[1];
    const lose = winnerId === this.players[0].id ? this.players[1] : this.players[0];
    this.over = true;
    return {
      t: "over", game: this.game,
      winner: this.game === "chess" ? (winnerId === this.players[0].id ? "w" : "b") : winnerId === this.players[0].id ? "r" : "b",
      reason,
      ranking: [
        { id: win.id, name: win.name, seat: win.seat, result: "win", value: 1 },
        { id: lose.id, name: lose.name, seat: lose.seat, result: "lose", value: 0 },
      ],
    };
  }

  /* --------------------------------- 五子棋 ------------------------------- */
  handleGomoku(seat, msg) {
    if (msg.t !== "place") return { ok: false, error: "未知操作" };
    const side = this.sides[this.players[seat].id];
    if (this.state.turn !== side) return { ok: false, error: "还没轮到你落子" };
    const idx = Number(msg.idx);
    if (!Number.isInteger(idx) || idx < 0 || idx >= 225) return { ok: false, error: "落点不合法" };
    if (this.state.cells[idx]) return { ok: false, error: "这里已经有子了" };
    this.state.cells[idx] = side;
    this.state.last = idx;
    this.state.moves++;
    const line = this.gomokuWin(this.state.cells, idx, side);
    if (line) {
      this.over = true;
      this.winner = side;
      this.state.line = line;
      this.state.winner = side;
      this.reason = "五子连珠";
      return { ok: true, board: true, over: this.twoPlayerOver(this.players[seat].id, "五子连珠") };
    }
    if (this.state.moves >= 225) {
      this.over = true;
      this.winner = "draw";
      this.state.winner = "draw";
      this.reason = "棋盘已满";
      return { ok: true, board: true, over: { t: "over", game: "gomoku", winner: "draw", reason: "棋盘已满", ranking: this.players.map((p) => ({ id: p.id, name: p.name, seat: p.seat, result: "draw", value: 0 })) } };
    }
    this.state.turn = side === "r" ? "b" : "r";
    return { ok: true, board: true, bots: [this.other(this.players[seat].id).id] };
  }

  /* --------------------------------- 围棋 -------------------------------- */
  handleGo(seat, msg) {
    const me = this.players[seat];
    const side = this.sides[me.id];
    if (this.state.turn !== side) return { ok: false, error: "还没轮到你落子" };
    if (msg.t === "pass") {
      this.state.passes++;
      this.state.last = { pass: true, seat };
      if (this.state.passes >= 2) {
        const sc = this.goScore();
        const win = sc.diff > 0 ? "r" : sc.diff < 0 ? "b" : "draw";
        this.over = true;
        this.winner = win;
        this.state.winner = win;
        this.state.score = sc;
        this.reason = "双方虚着，数子终局";
        return { ok: true, board: true, over: this.goOverPayload(win, sc) };
      }
      this.state.turn = side === "r" ? "b" : "r";
      return { ok: true, board: true, bots: [this.other(me.id).id] };
    }
    if (msg.t !== "place") return { ok: false, error: "未知操作" };
    const size = this.state.size, idx = Number(msg.idx);
    if (!Number.isInteger(idx) || idx < 0 || idx >= size * size) return { ok: false, error: "落点不合法" };
    if (this.state.board[idx]) return { ok: false, error: "这里已经有子了" };
    if (idx === this.state.koPoint) return { ok: false, error: "打劫禁着：不能立即提回" };
    const color = side === "r" ? 1 : 2, enemy = color === 1 ? 2 : 1;
    const board = this.state.board.slice();
    board[idx] = color;
    let captured = 0, capturedIdx = -1;
    const r = Math.floor(idx / size), c = idx % size;
    for (const [nr, nc] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      const ni = nr * size + nc;
      if (board[ni] === enemy) {
        const g = this.goGroup(board, size, ni);
        if (g.libs.length === 0) {
          for (const s of g.stones) { board[s] = 0; captured++; capturedIdx = s; }
        }
      }
    }
    const own = this.goGroup(board, size, idx);
    if (own.libs.length === 0) return { ok: false, error: "禁入点：落子后无气" };
    this.state.board = board;
    this.state.captures[side === "r" ? "b" : "w"] += captured;
    this.state.koPoint = captured === 1 && own.stones.length === 1 && own.libs.length === 1 ? capturedIdx : -1;
    this.state.passes = 0;
    this.state.moves++;
    this.state.last = { idx, seat };
    this.state.turn = side === "r" ? "b" : "r";
    return { ok: true, board: true, bots: [this.other(me.id).id] };
  }

  goOverPayload(win, sc) {
    const winSide = win === "draw" ? null : win;
    const ranking = this.players.map((p) => {
      const s = this.sides[p.id];
      return { id: p.id, name: p.name, seat: p.seat, result: win === "draw" ? "draw" : s === winSide ? "win" : "lose", value: sc.diff };
    });
    return { t: "over", game: "go", winner: win, reason: "数子终局", ranking };
  }

  /* ------------------------------- 中国象棋 ------------------------------- */
  handleXiangqi(seat, msg) {
    const me = this.players[seat];
    const side = this.sides[me.id];
    if (this.state.turn !== side) return { ok: false, error: "还没轮到你走棋" };
    const from = Number(msg.from), to = Number(msg.to);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > 89 || to < 0 || to > 89) return { ok: false, error: "坐标不合法" };
    const p = this.state.board[from];
    if (!sameSide(p, side)) return { ok: false, error: "这不是你的棋子" };
    const legal = xqLegalMoves(this.state.board, from, side);
    if (!legal.includes(to)) return { ok: false, error: "不合法的走法" };
    const board = this.state.board.slice();
    const captured = board[to];
    board[to] = board[from]; board[from] = "";
    const enemy = side === "r" ? "b" : "r";
    this.state.board = board;
    this.state.last = { from, to };
    this.state.moveCount++;
    this.state.history.push({ from, to, captured });
    this.state.turn = enemy;
    const check = xqInCheck(board, enemy);
    this.state.check = check;
    this.state.chkR = xqInCheck(board, "r") ? 1 : 0;
    this.state.chkB = xqInCheck(board, "b") ? 1 : 0;
    let hasReply = false;
    for (let i = 0; i < 90 && !hasReply; i++) {
      if (!sameSide(board[i], enemy)) continue;
      if (xqLegalMoves(board, i, enemy).length) hasReply = true;
    }
    if (!hasReply) {
      this.over = true;
      this.winner = side;
      this.state.winner = side;
      this.state.reason = check ? "checkmate" : "stalemate";
      const opp = this.other(me.id);
      const over = this.twoPlayerOver(me.id, check ? "将死" : "困毙");
      over.game = "xiangqi"; over.winner = side;
      return { ok: true, board: true, over };
    }
    return { ok: true, board: true, bots: [this.other(me.id).id] };
  }

  /* ------------------------------- 国际象棋 ------------------------------- */
  handleChess(seat, msg) {
    const me = this.players[seat];
    const side = this.sides[me.id];
    if (this.state.turn !== side) return { ok: false, error: "还没轮到你走棋" };
    const from = Number(msg.from), to = Number(msg.to);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > 63 || to < 0 || to > 63) return { ok: false, error: "坐标不合法" };
    const p = this.state.board[from];
    if (!chSide(p, side)) return { ok: false, error: "这不是你的棋子" };
    const legal = chLegalMoves(this.state, from);
    const mv = legal.find((m) => m.to === to);
    if (!mv) return { ok: false, error: "不合法的走法" };
    const promo = ["q", "r", "b", "n"].includes(String(msg.promo || "").toLowerCase()) ? String(msg.promo).toLowerCase() : "q";
    const next = chApply(this.state, from, mv, promo);
    const key = chPosKey(next);
    const rep = (this.state.repKeys[key] || 0) + 1;
    next.repKeys = { ...this.state.repKeys, [key]: rep };
    next.repCount = rep;
    next.reason = "";
    next.winner = "";
    next.history = [...this.state.history, { from, to, piece: p, captured: mv.capture || "", promo: p.toLowerCase() === "p" && (to < 8 || to >= 56) ? promo : null }];
    next.moveCount = this.state.moveCount + 1;
    next.last = { from, to };
    const enemy = side === "w" ? "b" : "w";
    next.check = chAttacked(next.board, next.board.indexOf(enemy === "w" ? "K" : "k"), side);
    let hasMove = false;
    for (let i = 0; i < 64 && !hasMove; i++) if (chSide(next.board[i], enemy) && chLegalMoves(next, i).length) hasMove = true;
    this.state = next;
    const draw = (reason, text) => {
      this.over = true; this.winner = "draw"; next.winner = "draw"; next.reason = reason; this.reason = text;
      return { ok: true, board: true, over: { t: "over", game: "chess", winner: "draw", reason: text, ranking: this.players.map((q) => ({ id: q.id, name: q.name, seat: q.seat, result: "draw", value: 0 })) } };
    };
    if (!hasMove) {
      if (next.check) {
        this.over = true; this.winner = side; next.winner = side; next.reason = "checkmate"; this.reason = "将死";
        const over = this.twoPlayerOver(me.id, "将死"); over.game = "chess"; over.winner = side;
        return { ok: true, board: true, over };
      }
      return draw("stalemate", "逼和");
    }
    if (next.halfmove >= 100) return draw("fifty", "50 回合规则");
    if (rep >= 3) return draw("repetition", "三次重复局面");
    return { ok: true, board: true, bots: [this.other(me.id).id] };
  }

  /* -------------------------------- 飞行棋 -------------------------------- */
  handleFly(seat, msg) {
    const st = this.state;
    if (st.turn !== seat) return { ok: false, error: "还没轮到你" };
    if (st.phase === "over") return { ok: false, error: "对局已结束" };
    if (msg.t === "roll") {
      if (st.phase !== "rolling") return { ok: false, error: "请先选择要移动的飞机" };
      const dice = 1 + Math.floor(Math.random() * 6);
      st.dice = dice;
      st.sixStreak = dice === 6 ? st.sixStreak + 1 : 0;
      st.phase = "moving";
      st.lastEvent = `${this.players[seat].name} 掷出 ${dice}`;
      st.moves++;
      st.history.push({ type: "roll", seat, dice });
      const movable = [];
      st.planes[seat].forEach((pos, i) => {
        if (pos === 56) return;
        if (pos === -1 && dice !== 6) return;
        if (pos >= 0 && pos + dice > 56) return;
        movable.push(i);
      });
      if (!movable.length) {
        st.phase = "rolling";
        st.dice = null;
        st.turn = (st.turn + 1) % st.players;
        st.lastEvent += "，无棋可走";
        return { ok: true, board: true, bots: [this.players[st.turn].id] };
      }
      return { ok: true, board: true, bots: [this.players[seat].id] };
    }
    if (msg.t === "flymove") {
      if (st.phase !== "moving" || st.dice == null) return { ok: false, error: "当前不能移动" };
      const plane = Number(msg.plane);
      const pos = st.planes[seat][plane];
      if (!Number.isInteger(plane) || plane < 0 || plane > 3) return { ok: false, error: "飞机编号不合法" };
      if (pos === 56) return { ok: false, error: "这架飞机已经到达终点" };
      if (pos === -1 && st.dice !== 6) return { ok: false, error: "掷出 6 才能起飞" };
      const next = pos === -1 ? 0 : pos + st.dice;
      if (next > 56) return { ok: false, error: "点数过大，这架飞机无法移动" };
      if (next === 56) st.lastEvent = `${this.players[seat].name} 一架飞机到达终点`;
      else st.lastEvent = `${this.players[seat].name} 移动飞机`;
      st.planes[seat][plane] = next;
      st.history.push({ type: "move", seat, plane, from: pos, to: next });
      st.moves++;
      const done = st.planes[seat].every((p) => p === 56);
      if (done) { st.winner = seat; return { ok: true, board: true, over: this.flyOver() }; }
      const again = st.dice === 6;
      st.dice = null;
      st.phase = "rolling";
      if (!again) st.turn = (st.turn + 1) % st.players;
      return { ok: true, board: true, bots: [this.players[st.turn].id] };
    }
    return { ok: false, error: "未知操作" };
  }

  /* ------------------------------ 暗棋 / 翻棋 ----------------------------- */
  handleHide(seat, msg, cols, rows) {
    const player = this.players[seat];
    if (!player) return { ok: false, error: "不在房间" };
    const side = this.sides[player.id];
    const enemy = this.other(player.id);
    if (msg.t === "flip") return this.hideHandleFlip(seat, Number(msg.idx));
    if (msg.t === "move") return this.hideHandleMove(seat, Number(msg.from), Number(msg.to), cols, rows);
    if (msg.t === "pass") {
      if (!this.state.colorSet) return { ok: false, error: "请先翻开第一张棋" };
      if (this.state.turn !== side) return { ok: false, error: "还没轮到你" };
      this.state.turn = side === "r" ? "b" : "r";
      return { ok: true, board: true, bots: enemy ? [enemy.id] : [] };
    }
    return { ok: false, error: "未知操作" };
  }

  /* --------------------------------- 机器人 ------------------------------- */
  botDelay(playerId) {
    if (this.game === "c24") {
      const d = this.players.find((p) => p.id === playerId)?.botDifficulty || this.opts.botDifficulty || "hard";
      return d === "hard" ? 1800 + Math.random() * 1600 : d === "normal" ? 2600 + Math.random() * 2200 : 3500 + Math.random() * 2800;
    }
    return 600 + Math.random() * 400;
  }

  pendingBotIds() {
    if (this.game === "mahjong" && this.mj) return this.mj.pendingBotIds(this.players);
    if (this.game === "junqi_std") {
      if (this.jstdPhase === "deploy") return this.jstdDeployBots();
      const side = this.jstd.turn;
      return this.players.filter((p) => p.isBot && this.sides[p.id] === side).map((p) => p.id);
    }
    if (this.game === "banqi" || this.game === "junqi") {
      if (!this.state.colorSet) return [];
      const side = this.state.turn;
      return this.players.filter((p) => p.isBot && this.sides[p.id] === side).map((p) => p.id);
    }
    if (this.game === "fly") {
      const p = this.players[this.state.turn];
      return p && p.isBot ? [p.id] : [];
    }
    const side = this.state.turn;
    return this.players.filter((p) => p.isBot && this.sides[p.id] === side).map((p) => p.id);
  }

  c24BotChance(playerId) {
    const d = this.player(playerId)?.botDifficulty || this.opts.botDifficulty || "hard";
    return d === "hard" ? 0.85 : d === "normal" ? 0.6 : 0.35;
  }

  botMove(playerId) {
    if (this.game === "c24") {
      if (this.roundClosed || this.gaveUp.has(playerId)) return null;
      if (Math.random() > this.c24BotChance(playerId)) return { t: "giveup" };
      const expr = solve24(this.lastNums);
      return expr ? { t: "answer", expr } : { t: "giveup" };
    }
    if (this.game === "mahjong") return this.mjBotMove(playerId);
    if (this.game === "junqi_std") return this.jstdBotMove(playerId);
    const seat = this.idx(playerId);
    if (seat < 0 || this.over) return null;
    if (this.game === "gomoku") return this.botGomoku(seat);
    if (this.game === "go") return this.botGo(seat);
    if (this.game === "xiangqi") return this.botXiangqi(seat);
    if (this.game === "chess") return this.botChess(seat);
    if (this.game === "fly") {
      const st = this.state;
      if (st.turn !== seat) return null;
      if (st.phase === "rolling") return { t: "roll" };
      const movable = [];
      st.planes[seat].forEach((pos, i) => {
        if (pos === 56) return;
        if (pos === -1 && st.dice !== 6) return;
        if (pos >= 0 && pos + st.dice > 56) return;
        movable.push(i);
      });
      if (!movable.length) return null;
      return { t: "flymove", plane: movable[0] };
    }
    if (this.game === "banqi" || this.game === "junqi") {
      const side = this.sides[playerId];
      if (!this.state.colorSet) return null; // 首翻交给真人玩家
      if (this.state.turn !== side) return null;
      const captures = [];
      const quiet = [];
      for (let i = 0; i < this.cells.length; i++) {
        const c = this.cells[i];
        if (!c || !c.k || !c.o || c.side !== side) continue;
        const moves = this.hideLegalFor(playerId, i);
        for (const to of moves) {
          const def = this.cells[to];
          if (def && def.k) {
            let score = 1;
            if (this.game === "banqi") {
              const a = this.banqiRank(c.k), d = this.banqiRank(def.k);
              score = 10 + a - d + (String(def.k).toUpperCase() === "K" ? 100 : 0);
              if (String(c.k).toUpperCase() === "P" && String(def.k).toUpperCase() === "K") score = 200;
            } else {
              const out = this.junqiBattle(c, def);
              if (def.k === "junqi") score = 300;
              else if (out === "win") score = 20 + (this.hideJunqiRank(c.k) - this.hideJunqiRank(def.k));
              else if (out === "both") score = 8;
              else score = 0.1;
            }
            if (score > 0.5) captures.push({ from: i, to, score });
          } else quiet.push({ from: i, to, score: 0 });
        }
      }
      if (captures.length) {
        captures.sort((a, b) => b.score - a.score || a.from - b.from || a.to - b.to);
        return { t: "move", from: captures[0].from, to: captures[0].to };
      }
      const hidden = [];
      this.cells.forEach((c, i) => { if (c && c.k && !c.o) hidden.push(i); });
      if (hidden.length && (quiet.length === 0 || Math.random() < 0.35)) {
        return { t: "flip", idx: hidden[Math.floor(Math.random() * hidden.length)] };
      }
      if (quiet.length) {
        const m = quiet[Math.floor(Math.random() * quiet.length)];
        return { t: "move", from: m.from, to: m.to };
      }
      return hidden.length ? { t: "flip", idx: hidden[0] } : { t: "pass" };
    }
    return null;
  }

  mjBoardFor(playerId) { return this.mahjong.boardFor(playerId); }
  mjHandle(playerId, msg) { return this.mahjong.handle(playerId, msg); }
  mjBotMove(playerId) { return this.mahjong.botMove(playerId); }
  mjResign(playerId) { return this.mahjong.resign(playerId); }
  startMahjong() { return this.mahjong; }

  botGomoku(seat) {
    const side = this.sides[this.players[seat].id];
    if (this.state.turn !== side) return null;
    const cells = this.state.cells;
    const empty = [];
    for (let i = 0; i < 225; i++) if (!cells[i]) empty.push(i);
    if (!empty.length) return null;
    // Prefer a winning or blocking move if trivially available.
    const dirs = [[0,1],[1,0],[1,1],[1,-1]];
    const score = (idx, s) => {
      const r = Math.floor(idx / 15), c = idx % 15;
      let best = 0;
      for (const [dr, dc] of dirs) {
        let cnt = 1;
        for (const sign of [1, -1]) {
          let nr = r + dr * sign, nc = c + dc * sign;
          while (nr >= 0 && nr < 15 && nc >= 0 && nc < 15 && cells[nr * 15 + nc] === s) { cnt++; nr += dr * sign; nc += dc * sign; }
        }
        best = Math.max(best, cnt);
      }
      return best;
    };
    let bestIdx = null, bestScore = -1;
    for (const idx of empty) {
      const sc = score(idx, side) * 2 + score(idx, side === "r" ? "b" : "r");
      if (sc > bestScore) { bestScore = sc; bestIdx = idx; }
    }
    return { t: "place", idx: bestIdx ?? empty[0] };
  }

  botGo(seat) {
    const side = this.sides[this.players[seat].id];
    if (this.state.turn !== side) return null;
    const size = this.state.size, board = this.state.board;
    const options = [];
    for (let i = 0; i < board.length; i++) {
      if (board[i] || i === this.state.koPoint) continue;
      // Favor points adjacent to existing stones.
      const r = Math.floor(i / size), c = i % size;
      let adj = 0;
      for (const [nr, nc] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc]) adj++;
      if (adj) options.push(i);
    }
    if (!options.length) return { t: "pass" };
    return { t: "place", idx: options[Math.floor(Math.random() * Math.min(options.length, 20))] };
  }

  botXiangqi(seat) {
    const side = this.sides[this.players[seat].id];
    if (this.state.turn !== side) return null;
    const moves = [];
    for (let i = 0; i < 90; i++) {
      if (!sameSide(this.state.board[i], side)) continue;
      for (const to of xqLegalMoves(this.state.board, i, side)) moves.push({ from: i, to, score: this.state.board[to] ? 10 : 1 });
    }
    if (!moves.length) return null;
    moves.sort((a, b) => b.score - a.score || Math.random() - 0.5);
    return { t: "move", from: moves[0].from, to: moves[0].to };
  }

  botChess(seat) {
    const side = this.sides[this.players[seat].id];
    if (this.state.turn !== side) return null;
    const moves = [];
    for (let i = 0; i < 64; i++) {
      if (!chSide(this.state.board[i], side)) continue;
      for (const mv of chLegalMoves(this.state, i)) moves.push({ from: i, to: mv.to, score: mv.capture ? 10 : 1, promo: "q" });
    }
    if (!moves.length) return null;
    moves.sort((a, b) => b.score - a.score || Math.random() - 0.5);
    return { t: "move", from: moves[0].from, to: moves[0].to, promo: "q" };
  }
}

/** Check whether a 14-tile hand can be decomposed into melds (used by the mahjong helper). */
function mjMelds(counts) {
  const keys = [...counts.keys()].filter((k) => counts.get(k) > 0).sort((a, b) => a - b);
  if (!keys.length) return true;
  const k = keys[0];
  const c = counts.get(k);
  // triplet
  if (c >= 3) {
    counts.set(k, c - 3);
    if (mjMelds(counts)) { counts.set(k, c); return true; }
    counts.set(k, c);
  }
  // sequence within the same suit
  const suit = Math.floor(k / 36), num = k % 36;
  const k1 = k + 4, k2 = k + 8;
  if (num <= 24 && (counts.get(k1) || 0) > 0 && (counts.get(k2) || 0) > 0) {
    counts.set(k, c - 1); counts.set(k1, counts.get(k1) - 1); counts.set(k2, counts.get(k2) - 1);
    if (mjMelds(counts)) { counts.set(k, c); counts.set(k1, counts.get(k1) + 1); counts.set(k2, counts.get(k2) + 1); return true; }
    counts.set(k, c); counts.set(k1, counts.get(k1) + 1); counts.set(k2, counts.get(k2) + 1);
  }
  return false;
}
