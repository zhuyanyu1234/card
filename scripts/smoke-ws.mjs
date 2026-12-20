// Local end-to-end smoke test for WebSocket rooms (run after `npm run dev`).
import { findHint } from "../src/games/cards.js";
import { assertLocalBase } from "./_local-only.mjs";

const BASE = assertLocalBase();
const WS = BASE.replace(/^http/, "ws");
const api = async (p, b) => {
  const r = await fetch(BASE + "/api" + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b || {}) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

async function login() {
  const name = "ws" + Math.floor(Math.random() * 1e8);
  const reg = await api("/auth/register", { name, pass: "pass1234" });
  if (!reg.body || !reg.body.token) throw new Error("register failed " + JSON.stringify(reg));
  return reg.body.token;
}

async function ddzTest(session) {
  return new Promise((resolve, reject) => {
    const rid = "smoke-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e4);
    const ws = new WebSocket(`${WS}/api/room/${rid}/ws`);
    let me = null, token = null, actions = 0, settled = false, lastSig = "";
    const send = (o) => ws.send(JSON.stringify(o));
    const timer = setTimeout(() => finish(new Error("ddz timeout; actions=" + actions + " settled=" + settled)), 60000);
    const finish = (err) => {
      clearTimeout(timer);
      try { ws.close(); } catch {}
      err ? reject(err) : resolve({ actions });
    };
    ws.addEventListener("open", () => send({ t: "join", name: "Smoke", room: "novice", game: "ddz", difficulty: "easy", session }));
    ws.addEventListener("message", (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "joined") { me = m.seat; token = m.token; return; }
      if (m.t === "error") { console.log("ddz server error:", m.msg); return; }
      if (m.t === "lobby" && me != null && actions === 0) {
        const myCount = m.seated && m.seated.length;
        if (!ws._started && myCount === 1) { ws._started = true; send({ t: "start" }); }
        return;
      }
      if (m.t !== "state" || !m.view) return;
      const v = m.view;
      if (v.phase === "settled") {
        if (!settled) {
          settled = true;
          console.log("DDZ settled", { winner: v.winnerSeat, spring: v.spring, mult: v.finalMultiplier, scoreDelta: v.scoreDelta, humanActions: actions });
          finish();
        }
        return;
      }
      if (v.actionSeat !== me) return;
      const sig = [v.gameId, v.phase, v.actionSeat, v.myHand.length, v.lastPlay ? JSON.stringify(v.lastPlay.cards) : "", v.grabSeat, v.callHistory.length].join("|");
      if (sig === lastSig) return;
      lastSig = sig;
      actions++;
      if (v.phase === "calling") send({ t: "call", call: actions < 50 });
      else if (v.phase === "grabbing" && v.canGrab) send({ t: "grab", grab: false });
      else if (v.phase === "doubling") send({ t: "double", factor: 1 });
      else if (v.phase === "playing") {
        const prev = v.lastPlay && v.lastPlay.seat !== me ? v.prevCombo : null;
        const hint = findHint(v.myHand, prev);
        if (hint) send({ t: "play", cards: hint.cards });
        else send({ t: "pass" });
      }
    });
    ws.addEventListener("error", () => finish(new Error("ws error")));
    ws.addEventListener("close", () => { if (!settled) finish(new Error("ws closed before settlement")); });
  });
}

async function c24Test(session) {
  return new Promise((resolve, reject) => {
    const rid = "smoke24-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e4);
    const ws = new WebSocket(`${WS}/api/casual/${rid}/ws`);
    let me = null, rounds = 0, over = null, msgs = 0, botSolved = 0;
    const send = (o) => ws.send(JSON.stringify(o));
    const timer = setTimeout(() => { try { ws.close(); } catch {} ; reject(new Error("c24 timeout rounds=" + rounds + " msgs=" + msgs)); }, 60000);
    ws.addEventListener("open", () => send({ t: "join", name: "Smoke24", game: "c24", session }));
    ws.addEventListener("message", (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      msgs++;
      if (m.t === "joined") me = m.playerId;
      if (m.t === "lobby" && me && !ws._started) {
        ws._started = true;
        send({ t: "ready" });
        send({ t: "start" });
      }
      if (m.t === "round") {
        rounds++;
        // Bots think for 1.8~3.4s; give them time to answer before the human gives up.
        setTimeout(() => send({ t: "giveup" }), 4000);
      }
      if (m.t === "solved" && m.id !== me) botSolved++;
      if (m.t === "over") {
        over = m;
        clearTimeout(timer);
        try { ws.close(); } catch {}
        if (!botSolved) reject(new Error("c24 bots never solved a round"));
        else resolve({ rounds, botSolved, ranking: m.ranking });
      }
    });
    ws.addEventListener("error", () => reject(new Error("c24 ws error")));
  });
}

const session = await login();
const ddz = await ddzTest(session);
console.log("DDZ OK", ddz);
const c24 = await c24Test(session);
console.log("C24 OK", c24);
process.exit(0);
