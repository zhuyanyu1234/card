// Local smoke test for every casual game over the real Workers WebSocket protocol.
import { CasualGame } from "../src/games/casual.js";
import { assertLocalBase } from "./_local-only.mjs";

const BASE = assertLocalBase();
const WS = BASE.replace(/^http/, "ws");

function run(game) {
  return new Promise((resolve, reject) => {
    const rid = `sm-${game}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;
    const ws = new WebSocket(`${WS}/api/casual/${rid}/ws`);
    let me = null, started = false, humanMoves = 0, boards = 0, done = false, errs = [], deployed = false;
    let botMoveSentFor = "";
    const send = (o) => { try { ws.send(JSON.stringify(o)); } catch {} };
    const finish = (err, info) => {
      if (done) return; done = true; clearTimeout(timer);
      try { ws.close(); } catch {}
      err ? reject(err) : resolve(info);
    };
    const timer = setTimeout(() => finish(new Error(`${game} timeout; moves=${humanMoves}; boards=${boards}; errs=${errs.slice(-3).join(" / ")}`)), 100000);
    ws.onopen = () => send({ t: "join", name: "Smoke", game });
    ws.onmessage = async (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "joined") { me = m.playerId; return; }
      if (m.t === "error") { errs.push(m.msg); return; }
      if (m.t === "lobby" && me && !started) {
        started = true;
        if (game === "go") send({ t: "opts", goSize: 9 });
        send({ t: "ready" }); send({ t: "start" });
        return;
      }
      if (m.t === "over") {
        console.log(game, "OVER", { winner: typeof m.winner === "string" ? m.winner.slice(0, 12) : m.winner, reason: m.reason, moves: humanMoves, boards, errs: errs.length });
        return finish(null, m);
      }
      // junqi_std deploy handshake
      if (m.t === "deploy") {
        if (!deployed) {
          deployed = true;
          const tmp = new CasualGame("junqi_std", [{ id: "a", seat: 0 }, { id: "b", seat: 1 }], {});
          send({ t: "deploy", layout: tmp.jstdRandomLayout(m.mySide) });
        }
        return;
      }
      if (m.t !== "board") return;
      boards++;
      const meSeat = m.sides ? m.sides[me] : null;
      if (game === "junqi_std") {
        if (m.turn === "r" && humanMoves === 0 && m.state && m.state.board) {
          humanMoves++;
          send({ t: "resign" });
        }
        return;
      }
      if (game === "gomoku") {
        if (m.turn !== meSeat || m.winner) return;
        const st = m.state;
        if (humanMoves === 0) { humanMoves++; send({ t: "place", idx: 112 }); }
        else if (humanMoves === 1) { humanMoves++; send({ t: "resign" }); }
      } else if (game === "go") {
        const st = m.state;
        if (m.turn !== meSeat || m.winner) return;
        if (humanMoves === 0) { humanMoves++; send({ t: "place", idx: 40 }); }
        else if (humanMoves === 1) { humanMoves++; send({ t: "pass" }); }
        else { humanMoves++; send({ t: "resign" }); }
      } else if (game === "xiangqi") {
        const st = m.state;
        if (m.winner) return;
        if (m.turn === meSeat) {
          if (humanMoves === 0) { humanMoves++; send({ t: "move", from: 58, to: 49 }); }
          else { humanMoves++; send({ t: "resign" }); }
        } else if (m.turn === "b" && humanMoves === 1 && botMoveSentFor !== `${st.history.length}`) {
          botMoveSentFor = `${st.history.length}`;
          // Simulate the browser Pikafish worker submitting a bot move.
          send({ t: "bot-move", from: 27, to: 36 });
        }
      } else if (game === "chess") {
        const st = m.state;
        if (m.winner) return;
        if (m.turn === meSeat) {
          if (humanMoves === 0) { humanMoves++; send({ t: "move", from: 52, to: 36, promo: "q" }); }
          else { humanMoves++; send({ t: "resign" }); }
        } else if (m.turn === "b" && humanMoves === 1 && botMoveSentFor !== `${st.history.length}`) {
          botMoveSentFor = `${st.history.length}`;
          // Simulate the browser Stockfish worker submitting a bot move.
          send({ t: "bot-move", from: 12, to: 28, promo: "q" });
        }
      } else if (game === "fly") {
        const st = m.state;
        if (m.winner) return;
        if (st.turn !== meSeat) return;
        if (st.phase === "rolling") { humanMoves++; send({ t: "roll" }); }
        else if (st.phase === "moving") {
          const plane = st.planes[meSeat].findIndex((p, i) => p !== 56 && !(p === -1 && st.dice !== 6) && (p === -1 || p + st.dice <= 56));
          if (plane >= 0) { humanMoves++; send({ t: "flymove", plane }); }
        }
        if (humanMoves >= 4) send({ t: "resign" });
      } else if (game === "banqi" || game === "junqi") {
        if (m.winner) return;
        const st = m.state;
        if (!st.colorSet) {
          if (humanMoves === 0) { humanMoves++; const idx = st.cells.findIndex((c) => c && !c.o); send({ t: "flip", idx }); }
          return;
        }
        if (st.turn !== meSeat) return;
        if (humanMoves >= 3) { humanMoves++; send({ t: "resign" }); return; }
        const hidden = st.cells.findIndex((c) => c && !c.o);
        humanMoves++;
        if (hidden >= 0) send({ t: "flip", idx: hidden });
        else send({ t: "pass" });
      } else if (game === "mahjong") {
        const st = m.state;
        if (st.phase === "que") {
          if (st.que[meSeat] == null) { humanMoves++; send({ t: "que", suit: ["w", "s", "t"][humanMoves % 3] }); }
          return;
        }
        if (st.phase !== "play") return;
        if (st.claim && Array.isArray(st.claim.eligible) && st.claim.eligible.includes(meSeat)) {
          humanMoves++;
          send({ t: "claim", action: "pass" });
          return;
        }
        if (st.turn !== meSeat) return;
        if (humanMoves >= 8) { humanMoves++; send({ t: "resign" }); return; }
        const hand = (st.players[meSeat] && st.players[meSeat].hand) || [];
        if (!hand.length) return;
        const queSuit = st.que[meSeat];
        const queMap = { w: 0, s: 1, t: 2 };
        const queTiles = hand.filter((t) => Math.floor(Math.floor((t % 108) / 4) / 9) === queMap[queSuit]);
        const pick = queTiles.length ? queTiles[0] : hand[0];
        // no signature dedup: only discard when it is our turn and not waiting for a discard choice
        humanMoves++;
        send({ t: "discard", tile: pick });
      }
    };
    ws.onerror = () => finish(new Error(game + " ws error"));
    ws.onclose = () => { if (!done) finish(new Error(game + " closed early errs=" + errs.slice(-2).join("/"))); };
  });
}

const games = (process.argv[2] || "gomoku,go,xiangqi,chess,fly,banqi,junqi,mahjong,junqi_std").split(",");
for (const g of games) {
  try { await run(g); } catch (e) { console.log("FAIL", g, e.message); }
}
process.exit(0);
