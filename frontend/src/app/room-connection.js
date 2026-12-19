/**
 * 棋牌房间 WebSocket 连接、发送、消息分发（joined/lobby/state/hint/info 等）、发牌动画与清理。
 */
import { toast, playFx, roomState } from "./table-core.js";
import { serverTokenKey, getServerOrigin } from "./server-config.js";
import { storage, tableEl, dom } from "./dom-cache.js";
import { getDeviceId, fpCache } from "./identity.js";
import { showScreen } from "./navigation.js";
import { randomFloat } from "../core/utils.js";
import {
  renderWaitingHint,
  renderSeats,
  stopGdAutoTimer,
  getSeatLayout,
} from "./table-seats.js";
import { setPickedGame } from "./events-lobby.js";
import {
  showNextHint,
  renderTable,
  updatePlayLabel,
  appendChatMessage,
} from "./table-render.js";
import { playSfx } from "./audio.js";
import { resetRematchButton, renderRematchWaiting } from "./events-room.js";
import { sortCardsAsc } from "../core/cards.js";
import { renderMyHand } from "./table-hand.js";

export function connectRoom(e, t, u = {}) {
  if (roomState.ws)
    try {
      roomState.ws.close();
    } catch {}
  let n = !!e && e === roomState.roomId;
  ((roomState.roomId = e),
    (roomState.myRoom = e
      ? { roomId: e, game: roomState.pickedGame || "ddz" }
      : null),
    (roomState.name = t),
    (roomState.mode = u.mode || "custom"),
    (roomState.autoStartPending =
      u.autoStart !== void 0
        ? !!u.autoStart
        : n
          ? roomState.autoStartPending
          : false),
    (roomState.intentionalClose = false),
    (roomState.roomType = u.roomType || roomState.roomType));
  let a = ++roomState.connGen,
    i = location.protocol === "https:" ? "wss" : "ws",
    l = getServerOrigin(roomState.serverId),
    s = `${l ? l.replace(/^http/, "ws") : `${i}://${location.host}`}/api/room/${encodeURIComponent(e)}/ws`,
    o = new WebSocket(s);
  ((roomState.ws = o), clearInterval(roomState.pingHandle));
  let p = Date.now();
  ((o.onopen = () => {
    ((dom.tbConn.textContent = "\u5DF2\u8FDE\u63A5"),
      (roomState.reconnectAttempts = 0),
      (p = Date.now()),
      clearInterval(roomState.pingHandle),
      (roomState.pingHandle = setInterval(() => {
        if (roomState.ws !== o) {
          clearInterval(roomState.pingHandle);
          return;
        }
        if (Date.now() - p > 75e3) {
          dom.tbConn.textContent = "\u8FDE\u63A5\u8D85\u65F6";
          try {
            o.close();
          } catch {}
          return;
        }
        o.readyState === WebSocket.OPEN && sendRoom({ t: "ping" });
      }, 3e4)));
    let m = storage.get(serverTokenKey(roomState.serverId, e)) || void 0;
    (sendRoom({
      t: "join",
      name: t,
      token: m,
      session: roomState.session ? roomState.session.token : void 0,
      dev: getDeviceId() || void 0,
      ...(fpCache ? { fp: fpCache } : {}),
      room: roomState.roomType,
      game: roomState.pickedGame,
      fromMatch: roomState.mode === "match",
      wild: roomState.wildCount >= 1,
      wild2: roomState.wildCount >= 2,
      noshuffle: roomState.preMode === "noshuffle",
      swap3: roomState.preMode === "swap3",
      discard3: roomState.preMode === "discard3",
      hidden: roomState.hiddenRoom === 1,
      difficulty: roomState.botDifficulty,
    }),
      showScreen("table"),
      (dom.tbRoom.textContent = `\u623F\u95F4 ${e}`),
      (dom.btnInvite.style.display = roomState.mode === "match" ? "none" : ""));
  }),
    (o.onmessage = (m) => {
      if (roomState.ws !== o) return;
      let h;
      try {
        h = JSON.parse(m.data);
      } catch {
        return;
      }
      if (h && h.t === "pong") {
        p = Date.now();
        return;
      }
      handleRoomMessage(h);
    }),
    (o.onclose = () => {
      if (
        roomState.ws !== o ||
        ((dom.tbConn.textContent = "\u5DF2\u65AD\u5F00"),
        clearInterval(roomState.pingHandle),
        (roomState.pingHandle = 0),
        clearInterval(roomState.timerHandle),
        (roomState.timerHandle = 0),
        roomState.intentionalClose || !roomState.roomId)
      )
        return;
      if ((roomState.reconnectAttempts++, roomState.reconnectAttempts > 8)) {
        ((roomState.intentionalClose = true),
          (roomState.roomId = ""),
          (roomState.myRoom = null),
          (dom.tbConn.textContent = "\u8FDE\u63A5\u5DF2\u65AD\u5F00"),
          clearDealAnimation(),
          (roomState.dealing = false),
          document.body.classList.remove("dealing"),
          stopGdAutoTimer(),
          toast(
            "\u91CD\u8FDE\u5931\u8D25\uFF1A\u623F\u95F4\u53EF\u80FD\u5DF2\u5931\u6548\uFF0C\u8BF7\u91CD\u65B0\u8FDB\u5165",
            "warn",
          ),
          showScreen("lobby"));
        return;
      }
      let m = Math.min(1e3 * 2 ** (roomState.reconnectAttempts - 1), 3e4),
        h = Math.round(m * (0.8 + randomFloat() * 0.4));
      ((dom.tbConn.textContent = `\u91CD\u8FDE\u4E2D\u2026(${roomState.reconnectAttempts})`),
        setTimeout(() => {
          roomState.connGen === a &&
            roomState.ws === o &&
            roomState.roomId &&
            !roomState.intentionalClose &&
            connectRoom(roomState.roomId, roomState.name, {
              mode: roomState.mode,
              roomType: roomState.roomType,
            });
        }, h));
    }),
    (o.onerror = () => {
      roomState.ws === o &&
        (dom.tbConn.textContent = "\u8FDE\u63A5\u5F02\u5E38");
    }));
}

export function sendRoom(e) {
  try {
    roomState.ws &&
      roomState.ws.readyState === WebSocket.OPEN &&
      roomState.ws.send(JSON.stringify(e));
  } catch {}
}

export function handleRoomMessage(e) {
  switch (e.t) {
    case "hello":
      e.gameMode &&
        ((roomState.gameMode = e.gameMode), setPickedGame(e.gameMode));
      break;
    case "joined":
      (dom.exit && (dom.exit.textContent = "\u79BB\u5F00\u623F\u95F4"),
        (roomState.view = null),
        (roomState.selected = /* @__PURE__ */ new Set()),
        (roomState.lastPlaySig = ""),
        (roomState.everSynced = false),
        (roomState.resultDismissed = false),
        (roomState.iWantRematch = false),
        (roomState.strengthAtDeal = null),
        dom.resOverlay.classList.remove("show"),
        (roomState.mySeat = e.seat),
        e.token &&
          storage.set(
            serverTokenKey(roomState.serverId, roomState.roomId),
            e.token,
          ),
        (dom.myName.textContent = e.name),
        e.gameMode &&
          ((roomState.gameMode = e.gameMode), setPickedGame(e.gameMode)),
        clearDealAnimation(),
        (roomState.dealing = false),
        (roomState.dealStart = 0),
        (roomState.dealGameId = ""),
        document.body.classList.remove("dealing"),
        roomState.autoStartPending &&
          ((roomState.autoStartPending = false), sendRoom({ t: "start" })),
        e.reconnected &&
          toast("\u5DF2\u6062\u590D\u4F60\u7684\u5EA7\u4F4D", "info"),
        renderSeats(),
        renderWaitingHint());
      break;
    case "lobby":
      ((roomState.seated = Array.isArray(e.seated) ? e.seated : []),
        (roomState.view = null),
        e.roomType &&
          (roomState.roomMeta = {
            id: e.roomType,
            name: e.roomTypeName,
            base: e.base,
            cap: e.cap,
          }),
        renderSeats(),
        renderWaitingHint());
      break;
    case "state": {
      (e.roomType &&
        (roomState.roomMeta = {
          id: e.roomType,
          name: e.roomTypeName,
          base: e.base,
          cap: e.cap,
        }),
        e.gameMode && (roomState.gameMode = e.gameMode),
        (roomState.view = e.view || null),
        (roomState.seated = Array.isArray(e.seats) ? e.seats : []),
        (roomState.turnDeadline = e.turnDeadline || 0));
      {
        let t = roomState.view && roomState.view.lastPlay,
          u =
            t && t.cards && t.cards.length
              ? `${t.seat}:${sortCardsAsc(t.cards).join(",")}`
              : "";
        if (roomState.everSynced && u && u !== roomState.lastPlaySig) {
          let n = roomState.view.gameType === "gd";
          t.combo === "rocket"
            ? (playFx(n ? "gdrocket" : "rocket"), playSfx("rocket"))
            : n && t.combo === "flush"
              ? (playFx("gdflush"), playSfx("bomb"))
              : t.combo === "bomb"
                ? (playFx("bomb"), playSfx("bomb"))
                : playSfx("play");
        }
        ((roomState.lastPlaySig = u), (roomState.everSynced = true));
      }
      if (roomState.view) {
        let t = `${roomState.view.phase}:${roomState.view.actionSeat}`;
        roomState.everSynced &&
          t !== roomState.actionSoundFired &&
          ((roomState.actionSoundFired = t),
          roomState.view.phase === "calling"
            ? playSfx("call")
            : roomState.view.phase === "grabbing"
              ? playSfx("grab")
              : roomState.view.phase === "doubling" && playSfx("double"));
      }
      if (!roomState.view) {
        ((roomState.selected = /* @__PURE__ */ new Set()),
          (roomState.lastPlaySig = ""),
          (roomState.springFired = false),
          (roomState.actionSoundFired = ""),
          (roomState.resultSoundFired = false),
          (roomState.strengthAtDeal = null),
          (roomState.resultDismissed = false),
          (roomState.iWantRematch = false),
          dom.phaseBar.classList.remove("show"),
          (dom.phaseBar.innerHTML = ""),
          dom.resOverlay.classList.remove("show"),
          renderTable());
        break;
      }
      ((roomState.mySeat = roomState.view.mySeat),
        roomState.view.phase !== "settled" && resetRematchButton());
      {
        let t = roomState.view,
          u =
            t.gameType === "gd"
              ? t.phase === "playing" &&
                !t.lastPlay &&
                !(t.playedCards || []).length
              : [
                  "calling",
                  "bidding",
                  "doubling",
                  "swap3",
                  "discard3",
                  "discard4",
                ].includes(t.phase),
          n = (t.myHand || []).length >= 15;
        t.gameId &&
          t.gameId !== roomState.lastDealGameId &&
          (u && n && !roomState.dealing && playDealAnimation(t),
          (roomState.lastDealGameId = t.gameId));
      }
      {
        let t = new Set(roomState.view.myHand || []),
          u = /* @__PURE__ */ new Set();
        for (let n of roomState.selected) t.has(n) && u.add(n);
        roomState.selected = u;
      }
      renderTable();
      break;
    }
    case "hint":
      ((roomState.hints = e.hints || []),
        (roomState.lastHintIndex = 0),
        showNextHint());
      break;
    case "info":
      toast(e.msg, "info");
      {
        let t = /已准备下一局（(\d+)\/(\d+)）/.exec(e.msg || "");
        t &&
          roomState.iWantRematch &&
          renderRematchWaiting(Number(t[1]), Number(t[2]));
      }
      (/明牌/.test(e.msg) && playSfx("ming"),
        /抢地主/.test(e.msg) && playFx("grab"),
        /超级加倍/.test(e.msg) && playFx("superx"));
      break;
    case "chat":
      appendChatMessage(e.name, e.text);
      break;
    case "error":
      if (/别处登录/.test(e.msg)) {
        if (
          ((roomState.intentionalClose = true),
          (roomState.roomId = ""),
          (roomState.myRoom = null),
          clearDealAnimation(),
          (roomState.dealing = false),
          document.body.classList.remove("dealing"),
          roomState.timerHandle &&
            (clearInterval(roomState.timerHandle),
            (roomState.timerHandle = null)),
          stopGdAutoTimer(),
          roomState.ws)
        ) {
          try {
            roomState.ws.close();
          } catch {}
          roomState.ws = null;
        }
        (toast(
          "\u4F60\u7684\u8D26\u53F7\u5728\u522B\u5904\u767B\u5F55\uFF0C\u672C\u673A\u5DF2\u4E0B\u7EBF",
          "info",
        ),
          showScreen("lobby"));
        break;
      }
      (toast(e.msg),
        roomState.view && roomState.view.gameType === "gd" && renderTable());
      break;
    case "left":
      if (
        ((roomState.roomId = ""),
        (roomState.myRoom = null),
        clearDealAnimation(),
        (roomState.dealing = false),
        document.body.classList.remove("dealing"),
        roomState.timerHandle &&
          (clearInterval(roomState.timerHandle),
          (roomState.timerHandle = null)),
        stopGdAutoTimer(),
        (roomState.strengthAtDeal = null),
        roomState.ws)
      ) {
        try {
          roomState.ws.close();
        } catch {}
        roomState.ws = null;
      }
      showScreen("lobby");
      break;
  }
}

export function playDealAnimation(e) {
  let t = document.getElementById("deal-layer");
  if (!t) return;
  let u =
      roomState.gameMode === "ddz4" ||
      roomState.gameMode === "2v2" ||
      roomState.gameMode === "gd"
        ? 4
        : 3,
    n = (e.handCounts || []).slice(0, u).map((b) => b || 0),
    a = n.reduce((b, T) => b + T, 0),
    i = n[e.mySeat] || 0;
  if (a < 15 || !i) return;
  let l = getSeatLayout(),
    s = {};
  for (let [b, T] of [
    ["Left", l.left?.seat],
    ["Right", l.right?.seat],
    ["Top", l.top?.seat],
  ]) {
    if (T == null || T < 0) continue;
    let S = dom["seat" + b]?.getBoundingClientRect();
    S && S.width > 0 && (s[T] = S);
  }
  let o = dom.myHand.getBoundingClientRect(),
    p = (b) => (b === e.mySeat || !s[b] ? o : s[b]),
    m = document.getElementById("bottom-cards"),
    h =
      m && m.style.display !== "none" && m.getBoundingClientRect().width > 0
        ? m.getBoundingClientRect()
        : (tableEl || document.body).getBoundingClientRect(),
    f = {
      x: h.left + h.width / 2 - 23,
      y: h.top + Math.max(30, h.height / 2 - 32),
    },
    F = Math.min(30, Math.max(14, (o.width - 40 - 62) / Math.max(1, i - 1))),
    g = [],
    E = n.slice(),
    y = 0;
  for (let b = 0; b < a; b++) {
    for (; E[y] <= 0;) y = (y + 1) % u;
    (g.push(y), E[y]--, (y = (y + 1) % u));
  }
  ((roomState.dealing = true),
    (roomState.dealGameId = e.gameId),
    (roomState.dealStart = Date.now()),
    (roomState.dealRevealed = 0),
    (roomState.dealRevealFaces = false),
    (roomState.dealRots = Array.from(
      { length: i },
      () => +(randomFloat() * 10 - 5).toFixed(1),
    )));
  let C = 60,
    k = 400,
    v = (e.mySeat + u * (i - 1)) * C + k * 0.82,
    q = 0;
  (g.forEach((b, T) => {
    let S = b === e.mySeat,
      R = p(b),
      U = R.left + R.width / 2 - 23,
      Z = R.top + R.height / 2 - 32;
    S && ((Z = o.top + o.height / 2 - 32), (U = o.left + 20 + q * F), q++);
    let ue = document.createElement("div");
    ((ue.className = "deal-ghost"),
      (ue.style.left = f.x + "px"),
      (ue.style.top = f.y + "px"),
      t.appendChild(ue));
    let N = ue.animate(
      [
        { transform: "translate(0,0) rotate(-6deg) scale(.6)", opacity: 0.15 },
        {
          transform: `translate(${(U - f.x) * 0.7}px, ${(Z - f.y) * 0.7}px) rotate(3deg) scale(1)`,
          opacity: 1,
          offset: 0.7,
        },
        {
          transform: `translate(${U - f.x}px, ${Z - f.y}px) rotate(0deg) scale(1)`,
          opacity: 0,
        },
      ],
      {
        duration: k,
        delay: T * C,
        easing: "cubic-bezier(.3,.75,.4,1)",
        fill: "both",
      },
    );
    ((N.onfinish = () => ue.remove()), (N.oncancel = () => ue.remove()));
    let he = T * C + k * 0.82;
    roomState.dealTimers.push(
      setTimeout(() => {
        roomState.dealGameId === e.gameId &&
          (playSfx("deal"),
          S && (roomState.dealRevealed++, revealNextDealCard()));
      }, he),
    );
  }),
    (roomState.dealRevealStart = v + 120),
    (roomState.dealTotal = roomState.dealRevealStart + i * 45 + 400),
    document.body.classList.add("dealing"),
    roomState.dealTimers.push(
      setTimeout(() => {
        roomState.dealGameId === e.gameId &&
          ((roomState.dealRevealFaces = true), renderMyHand());
      }, roomState.dealRevealStart),
    ),
    roomState.dealTimers.push(
      setTimeout(() => {
        roomState.dealGameId === e.gameId &&
          ((roomState.dealing = false),
          (roomState.dealStart = 0),
          document.body.classList.remove("dealing"),
          renderMyHand(),
          updatePlayLabel());
      }, roomState.dealTotal),
    ));
}

export function clearDealAnimation() {
  for (let e of roomState.dealTimers) clearTimeout(e);
  ((roomState.dealTimers.length = 0),
    (roomState.dealRevealFaces = false),
    (roomState.dealRevealed = 0));
}

export function revealNextDealCard() {
  if (roomState.dealing && !roomState.dealRevealFaces) {
    for (let e of dom.myHand.children)
      if (
        e.classList.contains("card--back") &&
        e.style.visibility === "hidden"
      ) {
        ((e.style.visibility = ""), e.classList.add("deal-back-in"));
        return;
      }
  }
}
