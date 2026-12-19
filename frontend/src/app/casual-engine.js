/**
 * 象棋/国象浏览器引擎 Worker 集成（Pikafish / Stockfish）：预热、搜索请求、最佳着法回传。
 */
import { pushCasualFeed } from "./casual-over.js";
import { casualRoom, sendCasual } from "./casual-session.js";
import { randomFloat } from "../core/utils.js";

export var pikaWorker = null,
  pikaReady = false,
  pikaSearchGen = 0,
  sfWorker = null,
  sfReady = false,
  sfSearchGen = 0,
  tracePika = (e) => {
    if (
      ((window.__pikaClient = { ...(window.__pikaClient || {}), ...e }), e.skip)
    ) {
      let t = window.__pikaClient.trail || [];
      (t.push(
        `${e.skip}@${/* @__PURE__ */ new Date().toISOString().slice(11, 19)}${e.turn ? " turn=" + e.turn : ""}`,
      ),
        (window.__pikaClient.trail = t.slice(-8)));
    }
  },
  traceSf = (e) => {
    if (
      ((window.__sfClient = { ...(window.__sfClient || {}), ...e }), e.skip)
    ) {
      let t = window.__sfClient.trail || [];
      (t.push(
        `${e.skip}@${/* @__PURE__ */ new Date().toISOString().slice(11, 19)}${e.turn ? " turn=" + e.turn : ""}`,
      ),
        (window.__sfClient.trail = t.slice(-8)));
    }
  };

export function bumpEngineSearchGen() {
  (pikaSearchGen++, sfSearchGen++);
}

export function getPikaWorker() {
  if (pikaWorker) return pikaWorker;
  try {
    let e = new Worker("/pikafish-worker.js", { type: "module" });
    ((e.onmessage = (t) => {
      let u = t.data || {};
      if (u.t === "ready")
        ((pikaReady = true), tracePika({ readyAt: Date.now() }));
      else if (u.t === "bestmove") onPikaBestMove(u);
      else if (u.t === "progress")
        (tracePika({ pct: Math.round((u.done / u.total) * 100) }),
          (u.done === 1 ||
            u.done === Math.floor(u.total / 2) ||
            u.done === u.total) &&
            pushCasualFeed(
              `\u{1F680} \u76AE\u5361\u9C7C\u5F15\u64CE\u52A0\u8F7D ${Math.round((u.done / u.total) * 100)}%\u2026`,
            ));
      else if (u.t === "diag") {
        let { t: n, ...a } = u;
        tracePika(a);
      } else
        u.t === "bot-move-ack"
          ? tracePika({
              lastAck: { ok: u.ok, why: u.why || "", at: Date.now() },
            })
          : u.t === "error" &&
            tracePika({ lastError: u.msg, lastErrorAt: Date.now() });
    }),
      (e.onerror = (t) => {
        ((pikaReady = false), (pikaWorker = null));
        try {
          e.terminate();
        } catch {}
        tracePika({
          workerError: (t && t.message) || "worker error",
          workerErrorAt: Date.now(),
        });
      }),
      (pikaWorker = e),
      tracePika({ workerCreatedAt: Date.now() }));
  } catch (e) {
    tracePika({
      workerCreateError: String((e && e.message) || e).slice(0, 120),
    });
  }
  return pikaWorker;
}

export function getStockfishWorker() {
  if (sfWorker) return sfWorker;
  try {
    let e = new Worker("/stockfish-worker.js", { type: "module" });
    ((e.onmessage = (t) => {
      let u = t.data || {};
      if (u.t === "ready") ((sfReady = true), traceSf({ readyAt: Date.now() }));
      else if (u.t === "bestmove") onStockfishBestMove(u);
      else if (u.t === "diag") {
        let { t: n, ...a } = u;
        traceSf(a);
      } else
        u.t === "error" &&
          traceSf({ lastError: u.msg, lastErrorAt: Date.now() });
    }),
      (e.onerror = (t) => {
        ((sfReady = false), (sfWorker = null));
        try {
          e.terminate();
        } catch {}
        traceSf({
          workerError: (t && t.message) || "worker error",
          workerErrorAt: Date.now(),
        });
      }),
      (sfWorker = e),
      traceSf({ workerCreatedAt: Date.now() }));
  } catch (e) {
    traceSf({ workerCreateError: String((e && e.message) || e).slice(0, 120) });
  }
  return sfWorker;
}

export function maybeRequestEngineMove(e) {
  let t = !!casualRoom && casualRoom.game === "xiangqi",
    u = !!casualRoom && casualRoom.game === "chess";
  if (!t && !u) {
    tracePika({ skip: "game" });
    return;
  }
  if (casualRoom.actServerEngine) {
    (u ? traceSf : tracePika)({ skip: "act-server-engine" });
    return;
  }
  let n = casualRoom.lobby;
  if (!n || !n.players || !casualRoom.myId) {
    (u ? traceSf : tracePika)({ skip: "lobby" });
    return;
  }
  let a = n.players.find((f) => f.isBot);
  if (!a) {
    (u ? traceSf : tracePika)({ skip: "no-bot" });
    return;
  }
  let i = e.state;
  if (!i || i.winner || !i.board) {
    (u ? traceSf : tracePika)({ skip: "state" });
    return;
  }
  let l = e.sides || {},
    s = l[a.id];
  if (!s) {
    (u ? traceSf : tracePika)({ skip: "no-side" });
    return;
  }
  if (i.turn !== s) {
    (u ? traceSf : tracePika)({ skip: "turn", turn: i.turn, botSide: s });
    return;
  }
  if (!l[casualRoom.myId]) {
    (u ? traceSf : tracePika)({ skip: "missing-player" });
    return;
  }
  let o = n.botDifficulty || "hard";
  if (o === "easy") {
    (u ? traceSf : tracePika)({ skip: "easy" });
    return;
  }
  let p =
    o === "hard"
      ? { depth: 14, nodes: 3e6, movetime: 3500 }
      : { depth: 8, nodes: 12e4, movetime: 1500 };
  if (u) {
    let f = ++sfSearchGen,
      F = getStockfishWorker();
    if (!F) {
      traceSf({ skip: "no-worker" });
      return;
    }
    (F.postMessage({
      t: "search",
      gen: f,
      board: i.board,
      turn: i.turn,
      castling: i.castling,
      ep: i.ep,
      halfmove: i.halfmove,
      fullmove: i.fullmove,
      history: i.history || [],
      budget: p,
    }),
      traceSf({ lastSearchAt: Date.now(), diff: o, gen: f }));
    return;
  }
  let m = ++pikaSearchGen,
    h = getPikaWorker();
  if (!h) {
    tracePika({ skip: "no-worker" });
    return;
  }
  (h.postMessage({
    t: "search",
    gen: m,
    board: i.board,
    red: s === "r",
    history: i.history || [],
    budget: p,
  }),
    tracePika({ lastSearchAt: Date.now(), diff: o, gen: m }));
}

export function onPikaBestMove(e) {
  if (e.gen !== pikaSearchGen) return;
  let t = e.gen,
    u = 500 + Math.floor(randomFloat() * 900);
  setTimeout(() => {
    if (
      t !== pikaSearchGen ||
      (casualRoom && casualRoom.actServerEngine) ||
      !casualRoom ||
      !casualRoom.board ||
      !casualRoom.board.state ||
      casualRoom.board.state.winner
    )
      return;
    let n =
      casualRoom.lobby &&
      casualRoom.lobby.players &&
      casualRoom.lobby.players.find((a) => a.isBot);
    n &&
      casualRoom.board.state.turn === (casualRoom.board.sides || {})[n.id] &&
      (sendCasual({ t: "bot-move", from: e.from, to: e.to }),
      (window.__pikaClient = {
        ...(window.__pikaClient || {}),
        lastSubmitAt: Date.now(),
        lastScoreCp: e.scoreCp,
      }));
  }, u);
}

export function onStockfishBestMove(e) {
  if (e.gen !== sfSearchGen) return;
  let t = e.gen,
    u = 500 + Math.floor(randomFloat() * 900);
  setTimeout(() => {
    if (
      t !== sfSearchGen ||
      (casualRoom && casualRoom.actServerEngine) ||
      !casualRoom ||
      !casualRoom.board ||
      !casualRoom.board.state ||
      casualRoom.board.state.winner
    )
      return;
    let n =
      casualRoom.lobby &&
      casualRoom.lobby.players &&
      casualRoom.lobby.players.find((a) => a.isBot);
    n &&
      casualRoom.board.state.turn === (casualRoom.board.sides || {})[n.id] &&
      (sendCasual({ t: "bot-move", from: e.from, to: e.to, promo: e.promo }),
      (window.__sfClient = {
        ...(window.__sfClient || {}),
        lastSubmitAt: Date.now(),
        lastScoreCp: e.scoreCp,
      }));
  }, u);
}
