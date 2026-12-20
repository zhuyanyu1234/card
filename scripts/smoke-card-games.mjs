import { findHint } from "../src/games/cards.js";
import { findHintFor, gdLevelRank, gdValue } from "../src/games/combos.js";
import { rankOf } from "../src/games/cards.js";
import { assertLocalBase } from "./_local-only.mjs";

const BASE = assertLocalBase();
const WS = BASE.replace(/^http/, "ws");

function testGame(game) {
  return new Promise((resolve, reject) => {
    const rid = `smoke-${game}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;
    const ws = new WebSocket(`${WS}/api/room/${rid}/ws`);
    let me = null, started = false, actions = 0, lastSig = "", done = false, errors = 0;
    const send = (o) => ws.send(JSON.stringify(o));
    const timer = setTimeout(() => finish(new Error(`${game} timeout; actions=${actions}, lastSig=${lastSig}`)), 115000);
    const finish = (err, info) => {
      clearTimeout(timer);
      if (done) return;
      done = true;
      try { ws.close(); } catch {}
      err ? reject(err) : resolve(info);
    };
    ws.onopen = () => send({ t: "join", name: "Smoke", room: "novice", game, difficulty: "easy" });
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "joined") { me = m.seat; return; }
      if (m.t === "error") { errors++; console.log(game, "ERR", m.msg); return; }
      if (m.t === "lobby" && me != null && !started && m.seated && m.seated.length === 1) {
        started = true; send({ t: "start" }); return;
      }
      if (m.t !== "state" || !m.view) return;
      const v = m.view;
      if (v.phase === "settled") {
        console.log(game, "SETTLED", { winner: v.winnerSeat ?? v.winTeam, spring: v.spring, mult: v.finalMultiplier, delta: v.scoreDelta, actions, errors });
        return finish(null, { actions });
      }
      const discardTurn = v.phase === "discard4" && Array.isArray(v.discarders) && v.discarders.includes(me) && v.discardPicked && v.discardPicked[me] === false;
      if (v.actionSeat !== me && !discardTurn) return;
      // 以整份视图作为签名，避免“隔一轮回到相同张数/相同跟牌状态”被误判为重复。
      const { deadline: _dl, ...sigView } = v;
      const sig = JSON.stringify(sigView);
      if (sig === lastSig) return;
      lastSig = sig;
      actions++;
      if (actions > 600) return finish(new Error(game + " too many actions"));
      if (v.phase === "bidding") {
        const hi = (v.highestBid && v.highestBid.score) || 0;
        send({ t: "bid", score: hi < 1 && actions < 10 ? 1 : 0 });
      } else if (v.phase === "discard4" && v.discardPicked && v.discardPicked[me] === false) {
        // discard lowest card
        const sorted = (v.myHand || []).slice().sort((a, b) => rankOf(a) - rankOf(b) || a - b);
        send({ t: "discard4", cards: sorted.length ? [sorted[0]] : [] });
      } else if (v.phase === "tribute") {
        const cands = (v.myHand || []).filter((c) => !(v.wildIds || []).includes(c));
        cands.sort((a, b) => gdValue(rankOf(b), gdLevelRank(v.level)) - gdValue(rankOf(a), gdLevelRank(v.level)));
        send({ t: "tribute", card: cands[0] });
      } else if (v.phase === "return") {
        const nonJ = (v.myHand || []).filter((c) => c % 54 < 52);
        const small = nonJ.filter((c) => rankOf(c) <= 10);
        const pool = small.length ? small : nonJ;
        pool.sort((a, b) => gdValue(rankOf(a), gdLevelRank(v.level)) - gdValue(rankOf(b), gdLevelRank(v.level)));
        send({ t: "greturn", card: pool[0] });
      } else if (v.phase === "calling") {
        send({ t: "call", call: true });
      } else if (v.phase === "grabbing" && v.canGrab) {
        send({ t: "grab", grab: false });
      } else if (v.phase === "doubling") {
        send({ t: "double", factor: 1 });
      } else if (v.phase === "playing") {
        const prev = v.lastPlay && v.lastPlay.seat !== me ? v.prevCombo : null;
        const ctx = game === "gd"
          ? { mode: "gd", wildIds: v.wildIds || [], levelRank: gdLevelRank(v.level), level: v.level }
          : { mode: game === "pdk" ? "classic" : game };
        const hint = game === "pdk" ? findHint(v.myHand, prev) : findHintFor(v.myHand, prev, ctx);
        if (hint) send({ t: "play", cards: hint.cards });
        else send({ t: "pass" });
      }
    };
    ws.onerror = () => finish(new Error(game + " ws error"));
    ws.onclose = () => { if (!done && !(ws._intentional)) finish(new Error(game + " closed early")); };
  });
}

const games = (process.argv[2] || "pdk,ddz4,2v2,gd").split(",");
for (const g of games) {
  try { await testGame(g); } catch (e) { console.log("FAIL", g, e.message); }
}
process.exit(0);
