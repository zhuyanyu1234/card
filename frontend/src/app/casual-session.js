/**
 * 休闲联机房间会话：房间号加入、WebSocket 连接/重连/消息分发、房间大厅与 HUD 渲染、计时器。
 */
import { escapeHtml, byId, createEl } from "./dom.js";
import {
  CASUAL_GAME_NAMES,
  MAHJONG_GAMES,
  FLY_ONLY_GAMES,
  isInteractiveBoardGame,
  normalizeCasualGame,
  CASUAL_GAME_DESCS,
} from "./casual-meta.js";
import {
  applyCasualBoard,
  showCasualPlaying,
  destroyCasualPage,
  sideName,
  normalizeGoSide,
  showJunqiDeployView,
  isBoardComponentGame,
} from "./casual-views.js";
import {
  abortCasualRoom,
  onCasualElo,
  pushCasualFeed,
  showCasualOver,
} from "./casual-over.js";
import {
  onC24RoundEnd,
  renderC24Board,
  onC24Solved,
  onC24Giveup,
  onC24Round,
  resetC24Round,
} from "./casual-c24.js";
import {
  getStockfishWorker,
  getPikaWorker,
  bumpEngineSearchGen,
} from "./casual-engine.js";
import { MJ_SEAT_NAMES } from "../games/mahjong.js";
import { getDeviceId, computeFingerprint, fpCache } from "./identity.js";
import { defaultNickname } from "./auth.js";

// 不写 `= null`：存在循环依赖时该顶层初始化会在 bootstrap 之后执行，
// 会清空 URL 自动进房时已创建的 casualRoom，导致连接卡在「连接中…」。
export var casualRoom;

export function openCasualRoom(e, t = {}) {
  let u = byId("co-body");
  if (
    u &&
    (casualRoom && leaveCasualRoom(),
    (u.innerHTML = ""),
    (casualRoom = {
      game: Object.hasOwn(CASUAL_GAME_NAMES, e) ? e : "c24",
      onExit: t.onExit || (() => {}),
      toast: t.toast || (() => {}),
      onRoom: t.onRoom || null,
      onOver: t.onOver || null,
      preferName: t.name || "",
      preferRoom: t.room || "",
      ws: null,
      joined: false,
      joinSent: false,
      myId: null,
      room: null,
      reconnectAttempts: 0,
      intentional: false,
      lobby: null,
      viewName: "",
      timer: null,
      deadline: 0,
      tiles: [],
      selTile: null,
      selOp: null,
      hist: [],
      roundClosed: false,
      solvedThisRound: false,
      boardView: null,
      board: null,
      mySide: "",
      page: null,
      deployInfo: null,
      showPath: true,
      actServerEngine: false,
    }),
    renderCasualJoin(),
    casualRoom.preferRoom &&
      /^[A-Za-z0-9_-]{1,24}$/.test(casualRoom.preferRoom))
  ) {
    let n = byId("co-name");
    n && n.value.trim()
      ? joinCasualRoom()
      : setCasualTip(
          "\u586B\u4E2A\u6635\u79F0\uFF0C\u70B9\u300C\u8FDB\u5165\u623F\u95F4\u300D\u5373\u53EF\u52A0\u5165",
        );
  }
}

export function leaveCasualRoom() {
  let e = casualRoom;
  if (!e) return;
  if (
    ((e.intentional = true),
    stopCasualTimer(),
    clearTimeout(e.reconnectTimer),
    (e.reconnectTimer = 0),
    e.ws && e.ws.readyState === WebSocket.OPEN)
  )
    try {
      e.ws.send(JSON.stringify({ t: "leave" }));
    } catch {}
  if (e.ws)
    try {
      e.ws.close();
    } catch {}
  if ((destroyCasualPage(), e.onRoom))
    try {
      e.onRoom(null, e.game);
    } catch {}
  casualRoom = null;
  let t = byId("co-body");
  t && (t.innerHTML = "");
}

export function getCasualBody() {
  return byId("co-body");
}

export function syncCasualChrome() {
  let e = byId("co-roompill");
  e &&
    ((e.style.display = casualRoom.room ? "" : "none"),
    (e.textContent = `\u623F\u95F4 ${casualRoom.room || ""}`));
  let t = byId("co-leave");
  t && (t.style.display = casualRoom.room ? "" : "none");
  let u = byId("co-title");
  u &&
    (u.textContent = `${CASUAL_GAME_NAMES[casualRoom.game] || ""} \xB7 \u8054\u673A`);
}

export function stopCasualTimer() {
  casualRoom &&
    casualRoom.timer &&
    (clearInterval(casualRoom.timer), (casualRoom.timer = null));
}

export function connectCasualSocket(e, t) {
  if (
    (clearTimeout(casualRoom.reconnectTimer),
    (casualRoom.reconnectTimer = 0),
    casualRoom.ws)
  ) {
    try {
      casualRoom.ws.close();
    } catch {}
    casualRoom.ws = null;
  }
  if (((casualRoom.room = e), (casualRoom.joined = false), casualRoom.onRoom))
    try {
      casualRoom.onRoom(e, casualRoom.game);
    } catch {}
  let u = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/casual/${encodeURIComponent(e)}/ws`,
    n = new WebSocket(u);
  ((casualRoom.ws = n), clearInterval(casualRoom.pingHandle));
  let a = Date.now(),
    i = setInterval(() => {
      if (!casualRoom || casualRoom.ws !== n) {
        clearInterval(i);
        return;
      }
      if (Date.now() - a > 75e3) {
        try {
          n.close();
        } catch {}
        return;
      }
      n.readyState === WebSocket.OPEN && sendCasual({ t: "ping" });
    }, 3e4);
  ((casualRoom.pingHandle = i),
    (n.onopen = async () => {
      if (!casualRoom || casualRoom.ws !== n) return;
      ((casualRoom.reconnectAttempts = 0),
        (casualRoom.joinSent = true),
        (a = Date.now()));
      let dev = "",
        fp = "";
      try {
        dev = getDeviceId();
        fp = fpCache || (await computeFingerprint().catch(() => ""));
      } catch {}
      let l;
      try {
        l =
          localStorage.getItem(`ddz_casual_${casualRoom.game}_${e}`) || void 0;
      } catch {}
      let s;
      try {
        let o =
            sessionStorage.getItem("ddz_session") ||
            localStorage.getItem("ddz_session"),
          p = o ? JSON.parse(o) : null;
        s = p && p.token ? p.token : void 0;
      } catch {}
      casualRoom.session = s || "";
      try {
        n.send(
          JSON.stringify({
            t: "join",
            name: t,
            token: l,
            game: casualRoom.game,
            session: s,
            ...(dev ? { dev } : {}),
            ...(fp ? { fp } : {}),
          }),
        );
      } catch {}
    }),
    (n.onmessage = (l) => {
      if (!casualRoom || casualRoom.ws !== n) return;
      let s;
      try {
        s = JSON.parse(l.data);
      } catch {
        return;
      }
      if (s && s.t === "pong") {
        a = Date.now();
        return;
      }
      handleCasualMessage(s);
    }),
    (n.onclose = () => {
      if (
        !casualRoom ||
        casualRoom.ws !== n ||
        (clearInterval(casualRoom.pingHandle),
        (casualRoom.pingHandle = 0),
        stopCasualTimer(),
        casualRoom.intentional || !casualRoom.room)
      )
        return;
      if ((casualRoom.reconnectAttempts++, casualRoom.reconnectAttempts > 6)) {
        abortCasualRoom("\u8FDE\u63A5\u5DF2\u65AD\u5F00");
        return;
      }
      let l = Math.min(800 * 2 ** (casualRoom.reconnectAttempts - 1), 8e3);
      setCasualTip(`\u91CD\u8FDE\u4E2D\u2026(${casualRoom.reconnectAttempts})`);
      let s = casualRoom;
      casualRoom.reconnectTimer = setTimeout(() => {
        !casualRoom ||
          casualRoom !== s ||
          casualRoom.intentional ||
          !casualRoom.room ||
          ((casualRoom.reconnectTimer = 0),
          connectCasualSocket(casualRoom.room, casualRoom.myName));
      }, l);
    }),
    (n.onerror = () => {
      casualRoom &&
        casualRoom.ws === n &&
        setCasualTip("\u8FDE\u63A5\u5F02\u5E38");
    }));
}

export function sendCasual(e) {
  if (
    casualRoom &&
    casualRoom.ws &&
    casualRoom.ws.readyState === WebSocket.OPEN
  )
    try {
      casualRoom.ws.send(JSON.stringify(e));
    } catch {}
}

export function handleCasualMessage(e) {
  if (casualRoom)
    switch (e.t) {
      case "hello":
        break;
      case "joined":
        ((casualRoom.myId = e.playerId),
          (casualRoom.myName = e.name),
          (casualRoom.joined = true));
        try {
          (localStorage.setItem(
            `ddz_casual_${casualRoom.game}_${casualRoom.room}`,
            e.token,
          ),
            localStorage.setItem("ddz_name", e.name));
        } catch {}
        showCasualSyncing();
        break;
      case "lobby":
        if (
          ((casualRoom.lobby = e),
          e.game && (casualRoom.game = normalizeCasualGame(e.game)),
          !casualRoom.joined)
        )
          break;
        e.phase === "lobby" &&
          (casualRoom.viewName === "over" &&
            pushCasualFeed(
              "\u672C\u5C40\u7ED3\u675F\uFF0C\u5DF2\u8FD4\u56DE\u623F\u95F4\u5927\u5385",
            ),
          (casualRoom.board = null),
          (casualRoom.mySide = ""),
          (casualRoom.lastOver = null));
        if (
          (casualRoom.game === "xiangqi" || casualRoom.game === "chess") &&
          !casualRoom.actServerEngine
        ) {
          let w =
            casualRoom.game === "chess"
              ? getStockfishWorker()
              : getPikaWorker();
          w && w.postMessage({ t: "warmup" });
        }
        syncCasualPhaseView();
        break;
      case "start":
        if (
          ((casualRoom.game = e.game
            ? normalizeCasualGame(e.game)
            : casualRoom.game),
          (casualRoom.viewName = ""),
          (casualRoom.deployInfo = null),
          (casualRoom.lastElo = null),
          casualRoom.game === "c24"
            ? resetC24Round()
            : (MAHJONG_GAMES.includes(casualRoom.game) ||
                isInteractiveBoardGame(casualRoom.game) ||
                FLY_ONLY_GAMES.includes(casualRoom.game)) &&
              ((casualRoom.board = null), (casualRoom.mySide = "")),
          destroyCasualPage(),
          (casualRoom.game === "xiangqi" || casualRoom.game === "chess") &&
            !casualRoom.actServerEngine)
        ) {
          (bumpEngineSearchGen(), sendCasual({ t: "bot-engine-on" }));
          let t =
            casualRoom.game === "chess"
              ? getStockfishWorker()
              : getPikaWorker();
          t && t.postMessage({ t: "warmup" });
        }
        break;
      case "activity":
        ((casualRoom.actServerEngine = !!e.serverEngine),
          e.serverEngine && bumpEngineSearchGen(),
          e.msg && pushCasualFeed(e.msg));
        break;
      case "board":
        applyCasualBoard(e);
        break;
      case "deploy":
        ((casualRoom.deployInfo = e),
          e.sides &&
            casualRoom.myId &&
            (casualRoom.mySide = e.sides[casualRoom.myId] ?? ""),
          showJunqiDeployView());
        break;
      case "round":
        onC24Round(e);
        break;
      case "solved":
        onC24Solved(e);
        break;
      case "giveup":
        onC24Giveup(e);
        break;
      case "roundEnd":
        onC24RoundEnd(e);
        break;
      case "over":
        showCasualOver(e);
        break;
      case "elo":
        onCasualElo(e);
        break;
      case "info":
        pushCasualFeed(e.msg || "");
        break;
      case "error":
        if (/未知消息类型/.test(e.msg || "")) {
          (casualRoom.toast(
            "\u5F53\u524D\u670D\u52A1\u5668\u7248\u672C\u8F83\u65E7\uFF0C\u6682\u4E0D\u652F\u6301\u4EBA\u673A\uFF1A\u8BF7\u5237\u65B0\u9875\u9762\u91CD\u8BD5\uFF1B\u4ECD\u65E0\u6548\u8BF4\u660E\u670D\u52A1\u5668\u9700\u8981\u66F4\u65B0",
            "warn",
          ),
            casualRoom.viewName.startsWith("play") &&
              pushCasualFeed(
                "\u26A0 \u670D\u52A1\u5668\u7248\u672C\u8F83\u65E7\uFF0C\u6682\u4E0D\u652F\u6301\u4EBA\u673A",
              ));
          return;
        }
        if (
          (casualRoom.toast(e.msg || "\u51FA\u9519\u4E86", "warn"),
          casualRoom.viewName.startsWith("play") &&
            pushCasualFeed(`\u26A0 ${e.msg}`),
          casualRoom.joinSent && !casualRoom.joined && !casualRoom.intentional)
        ) {
          abortCasualRoom(e.msg || "\u65E0\u6CD5\u52A0\u5165\u623F\u95F4");
          return;
        }
        casualRoom.viewName === "play-c24" &&
          casualRoom.solvedThisRound &&
          ((casualRoom.solvedThisRound = false),
          casualRoom.$tip &&
            ((casualRoom.$tip.textContent =
              "\u63D0\u4EA4\u672A\u88AB\u63A5\u53D7\uFF0C\u53EF\u64A4\u9500\u540E\u91CD\u8BD5"),
            casualRoom.$tip.classList.remove("win")),
          renderC24Board());
        break;
    }
}

export function showCasualSyncing() {
  casualRoom.viewName === "room" ||
    casualRoom.viewName.startsWith("play") ||
    casualRoom.viewName === "over" ||
    casualRoom.viewName === "deploy-jstd" ||
    ((casualRoom.viewName = "sync"),
    (getCasualBody().innerHTML =
      '<div class="co-wait">\u5DF2\u8FDB\u5165\u623F\u95F4\uFF0C\u6B63\u5728\u540C\u6B65\u2026</div>'));
}

export function syncCasualPhaseView() {
  let e = casualRoom.lobby.phase;
  e === "lobby"
    ? renderCasualRoom()
    : e === "deploy"
      ? showJunqiDeployView()
      : e === "playing"
        ? showCasualPlaying()
        : e === "over" &&
          (casualRoom.viewName.startsWith("over") ||
            showCasualOver(casualRoom.lastOver || { ranking: [] }));
}

export var SHORT_CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

export function randomRoomCode(e = 8) {
  let t = new Uint8Array(e);
  return (
    crypto.getRandomValues(t),
    Array.from(
      t,
      (u) => SHORT_CODE_ALPHABET[u % SHORT_CODE_ALPHABET.length],
    ).join("")
  );
}

export function renderCasualJoin() {
  casualRoom.viewName = "join";
  let e = null;
  try {
    e = localStorage.getItem("ddz_casual_last");
  } catch {}
  let t = defaultNickname();
  ((e = casualRoom.preferRoom || e || randomRoomCode()),
    (t = (casualRoom.preferName || t).slice(0, 12)),
    (getCasualBody().innerHTML = `
    <div class="co-center">
      <div class="co-card">
        <div class="co-card__title">${CASUAL_GAME_NAMES[casualRoom.game]} \xB7 \u8054\u673A</div>
        <div class="co-card__sub">${CASUAL_GAME_DESCS[casualRoom.game]}</div>
        <div class="field"><label>\u6635\u79F0</label><input id="co-name" maxlength="12" placeholder="\u6700\u591A 12 \u4E2A\u5B57" value="${escapeHtml(t)}" readonly aria-readonly="true" /></div>
        <div class="field">
          <label>\u623F\u95F4\u53F7\uFF08\u548C\u597D\u53CB\u7528\u540C\u4E00\u4E2A\u623F\u95F4\u53F7\u5373\u53EF\u540C\u623F\uFF09</label>
          <div class="row"><input id="co-room" maxlength="24" value="${escapeHtml(e)}" /><button id="co-rand" type="button" style="flex:0 0 auto">\u968F\u673A</button></div>
        </div>
        <button class="primary" id="co-enter" style="width:100%">\u8FDB\u5165\u623F\u95F4</button>
        <div class="co-card__tip" id="co-tip"></div>
      </div>
    </div>`),
    byId("co-rand").addEventListener("click", () => {
      byId("co-room").value = randomRoomCode();
    }),
    byId("co-enter").addEventListener("click", joinCasualRoom),
    byId("co-room").addEventListener("keydown", (u) => {
      u.key === "Enter" && joinCasualRoom();
    }),
    byId("co-name").addEventListener("keydown", (u) => {
      u.key === "Enter" && joinCasualRoom();
    }));
}

export function joinCasualRoom() {
  if (casualRoom.ws) return;
  let e = (byId("co-name").value || "").trim().slice(0, 12) || defaultNickname(),
    t = (byId("co-room").value || "").trim();
  if (!/^[A-Za-z0-9_-]{1,24}$/.test(t)) {
    byId("co-tip").textContent =
      "\u623F\u95F4\u53F7\u53EA\u80FD\u5305\u542B\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\u548C\u77ED\u6A2A\u7EBF\uFF081-24 \u4F4D\uFF09";
    return;
  }
  if (t.length < 6) {
    byId("co-tip").textContent =
      "\u623F\u95F4\u53F7\u81F3\u5C11 6 \u4F4D\uFF08\u9632\u6B62\u88AB\u731C\u4E2D\uFF09\uFF0C\u70B9\u300C\u968F\u673A\u300D\u751F\u6210\u4E00\u4E2A";
    return;
  }
  casualRoom.myName = e;
  try {
    (localStorage.setItem("ddz_name", e),
      localStorage.setItem("ddz_casual_last", t));
  } catch {}
  ((byId("co-enter").disabled = true),
    setCasualTip("\u8FDE\u63A5\u4E2D\u2026"),
    connectCasualSocket(t, e));
}

export function setCasualTip(e) {
  let t = byId("co-tip");
  t && (t.textContent = e);
}

export function renderCasualRoom() {
  (syncCasualChrome(),
    casualRoom.viewName !== "room" &&
      ((casualRoom.viewName = "room"),
      destroyCasualPage(),
      (getCasualBody().innerHTML = `
      <div class="co-wrap">
        <div class="co-head">
          <div class="co-code">\u623F\u95F4\u53F7 <b id="co-code">\u2014</b><button class="ghost" id="co-copy">\u590D\u5236\u9080\u8BF7</button></div>
          <div class="co-hint" id="co-hint"></div>
        </div>
        <div class="co-hud" id="co-hud"></div>
        <div class="co-actions" id="co-actions"></div>
      </div>`),
      (byId("co-code").textContent = casualRoom.room),
      byId("co-copy").addEventListener("click", copyCasualInvite)),
    renderCasualHud());
}

export function copyCasualInvite() {
  let e = `${location.origin}/?online=${casualRoom.game}&room=${encodeURIComponent(casualRoom.room)}`,
    t = () =>
      casualRoom.toast(
        "\u9080\u8BF7\u94FE\u63A5\u5DF2\u590D\u5236\uFF0C\u53D1\u7ED9\u597D\u53CB\u5373\u53EF\u540C\u623F",
        "info",
      ),
    u = () => {
      if (document.querySelector(".co-copybox")) return;
      let n = document.createElement("div");
      n.className = "co-copybox";
      let a = document.createElement("input");
      ((a.type = "text"),
        (a.readOnly = true),
        (a.value = e),
        a.setAttribute("aria-label", "\u9080\u8BF7\u94FE\u63A5"));
      let i = document.createElement("button");
      ((i.type = "button"),
        (i.className = "ghost"),
        (i.textContent = "\u5173\u95ED"),
        n.append(a, i),
        document.body.appendChild(n),
        a.focus(),
        a.select());
      try {
        a.setSelectionRange(0, e.length);
      } catch {}
      let l = () => n.remove();
      (i.addEventListener("click", l),
        n.addEventListener("click", (s) => {
          s.target === n && l();
        }),
        casualRoom.toast(
          "\u94FE\u63A5\u5DF2\u9009\u4E2D\uFF0C\u6309 Ctrl/Cmd+C\uFF08\u624B\u673A\u957F\u6309\uFF09\u590D\u5236",
          "info",
        ));
    };
  navigator.clipboard && navigator.clipboard.writeText
    ? navigator.clipboard.writeText(e).then(t).catch(u)
    : u();
}

export function closeSeatMenus() {
  document.querySelectorAll(".co-seat-menu").forEach((e) => {
    if (e.hidden) return;
    e.hidden = true;
    let t = e.closest(".co-seat")?.querySelector(".co-player--empty");
    t && t.setAttribute("aria-expanded", "false");
  });
}

function toggleSeatMenu(e) {
  let t = e.querySelector(".co-seat-menu");
  if (!t) return;
  let u = t.hidden;
  closeSeatMenus();
  if (!u) return;
  t.hidden = false;
  e.querySelector(".co-player--empty")?.setAttribute("aria-expanded", "true");
  let n = t.getBoundingClientRect();
  t.classList.toggle("co-seat-menu--right", n.right > innerWidth - 10);
}

function createEmptySeat(isHost) {
  let e = createEl("div", "co-seat"),
    t = createEl("button", "co-player co-player--empty");
  ((t.type = "button"),
    t.setAttribute("aria-haspopup", "menu"),
    t.setAttribute("aria-expanded", "false"),
    (t.innerHTML =
      '<span class="co-empty__title"><span class="co-empty__plus" aria-hidden="true">＋</span>空位</span><span class="co-empty__sub">点击邀请 / 添加人机</span>'));
  let u = createEl("div", "co-seat-menu");
  u.setAttribute("role", "menu");
  u.hidden = true;
  let n = (label, action) => {
    let a = createEl("button", "co-seat-menu__item", label);
    ((a.type = "button"),
      a.setAttribute("role", "menuitem"),
      a.addEventListener("click", (i) => {
        (i.stopPropagation(), closeSeatMenus(), action());
      }),
      u.appendChild(a));
  };
  isHost && n("＋ 添加人机", () => sendCasual({ t: "addbot" }));
  n("复制邀请链接", copyCasualInvite);
  ((t.addEventListener("click", (a) => {
    (a.stopPropagation(), toggleSeatMenu(e));
  }),
    t.addEventListener("keydown", (a) => {
      (a.key === "Enter" || a.key === " ") &&
        (a.preventDefault(), a.stopPropagation(), toggleSeatMenu(e));
    })),
    e.append(t, u));
  return e;
}

document.addEventListener("click", (e) => {
  !(e.target && e.target.closest && e.target.closest(".co-seat-menu")) &&
    closeSeatMenus();
});
document.addEventListener("keydown", (e) => {
  e.key === "Escape" && closeSeatMenus();
});

export function renderCasualHud() {
  let e = byId("co-hud");
  if (!e || !casualRoom.lobby) return;
  let { players: t, phase: u, game: n } = casualRoom.lobby;
  if (((e.innerHTML = ""), n === "c24" && u === "playing")) {
    let o = (casualRoom.lobby.roundIndex || 0) + 1,
      p = createEl("div", "co-strip");
    ((p.innerHTML = `<span class="pill">\u7B2C ${o}/${casualRoom.lobby.roundTotal} \u9898</span>
      <span class="pill pill--timer" id="co-timer">--</span>`),
      e.appendChild(p),
      startCasualTimer());
  }
  if (MAHJONG_GAMES.includes(n) && u === "playing" && casualRoom.board) {
    let o = casualRoom.board.state || {},
      p = createEl("div", "co-strip");
    if (o.phase === "que") {
      let m =
          casualRoom.myId != null
            ? casualRoom.board.sides?.[casualRoom.myId]
            : null,
        h = m != null && o.que && o.que[m];
      p.innerHTML = `<span class="pill">\u5B9A\u7F3A\u9636\u6BB5</span>
        <span class="pill">${h ? "\u5DF2\u5B9A\u7F3A\uFF0C\u7B49\u5F85\u4ED6\u5BB6" : "\u8BF7\u9009\u4E00\u95E8\u4E0D\u6253\u7684\u82B1\u8272"}</span>
        <span class="pill pill--timer" id="co-timer">--</span>`;
    } else {
      let m =
          casualRoom.myId != null
            ? casualRoom.board.sides?.[casualRoom.myId]
            : null,
        h = m != null && o.turn === m,
        f =
          o.turn != null && MJ_SEAT_NAMES[o.turn]
            ? `${MJ_SEAT_NAMES[o.turn]}\u5BB6`
            : "",
        F =
          o.claim &&
          Array.isArray(o.claim.pending) &&
          o.claim.pending.includes(m)
            ? " \xB7 \u6709\u4EBA\u5728\u7B49\u8FD9\u5F20\u724C"
            : "";
      p.innerHTML = `<span class="pill">${h ? "\u8F6E\u5230\u4F60\u51FA\u724C" : `\u7B49 ${f}\u884C\u52A8${F}`}</span>
        <span class="pill">\u724C\u5899 ${o.wallCount ?? "-"} \u5F20</span>
        <span class="pill pill--timer" id="co-timer">--</span>`;
    }
    (e.appendChild(p),
      casualRoom.board.state &&
        casualRoom.board.state.deadline &&
        ((casualRoom.deadline = casualRoom.board.state.deadline),
        startCasualTimer()));
  }
  if (
    isInteractiveBoardGame(n) &&
    !isBoardComponentGame(n) &&
    u === "playing"
  ) {
    let o = createEl("div", "co-strip"),
      p =
        n === "banqi" &&
        !!casualRoom.board &&
        !casualRoom.board.winner &&
        casualRoom.board.state &&
        casualRoom.board.state.colorSet === false,
      m =
        normalizeGoSide(n, casualRoom.board && casualRoom.board.turn) ===
        casualRoom.mySide,
      h = casualRoom.board
        ? casualRoom.board.winner
          ? casualRoom.board.winner === "draw"
            ? "\u548C\u68CB"
            : "\u5DF2\u5206\u80DC\u8D1F"
          : p
            ? m
              ? "\u8F6E\u5230\u4F60\u7FFB\u68CB\uFF08\u7FFB\u5230\u4EC0\u4E48\u989C\u8272\u5C31\u6267\u4EC0\u4E48\u8272\uFF09"
              : "\u7B49\u5BF9\u624B\u7FFB\u7B2C\u4E00\u679A\u2026"
            : m
              ? "\u8F6E\u5230\u4F60\u8D70"
              : "\u7B49\u5BF9\u624B\u8D70\u68CB\u2026"
        : "\u540C\u6B65\u4E2D\u2026",
      f = p
        ? "\u989C\u8272\u5F85\u5B9A\uFF08\u5148\u7FFB\u5B9A\u8272\uFF09"
        : sideName(n, casualRoom.mySide);
    ((o.innerHTML =
      `<span class="pill">${escapeHtml(f)}</span><span class="pill">${h}</span>` +
      (n === "xiangqi"
        ? '<span class="pill pill--timer" id="co-timer">--</span>'
        : "")),
      e.appendChild(o),
      n === "xiangqi" &&
        ((casualRoom.deadline =
          (casualRoom.board && casualRoom.board.deadline) || 0),
        startCasualTimer()));
  }
  let a = createEl("div", "co-players"),
    i = new Set(casualRoom.lobby.solved || []);
  for (let o of t) {
    let p = createEl(
        "div",
        "co-player" +
          (o.id === casualRoom.myId ? " me" : "") +
          (o.connected ? "" : " off"),
      ),
      m =
        casualRoom.board && casualRoom.board.sides
          ? casualRoom.board.sides[o.id]
          : "",
      h = casualRoom.board ? normalizeGoSide(n, casualRoom.board.turn) : "",
      f =
        n === "banqi" &&
        casualRoom.board &&
        casualRoom.board.state &&
        casualRoom.board.state.colorSet === false
          ? "\u989C\u8272\u5F85\u5B9A"
          : sideName(n, m),
      F =
        u === "lobby"
          ? `<i${o.ready || o.isBot ? ' class="ok"' : ""}>${o.ready || o.isBot ? "已准备" : "未准备"}</i>`
          : n === "c24"
            ? i.has(o.id)
              ? '<i class="ok">\u5DF2\u7B54\u5BF9</i>'
              : "<i>\u601D\u8003\u4E2D</i>"
            : `<i>${escapeHtml(f)}${casualRoom.board && h === m && !casualRoom.board.winner ? (o.id === casualRoom.myId ? " \xB7 \u8BE5\u4F60\u8D70" : " \xB7 \u8BE5\u4ED6\u8D70") : ""}</i>`,
      g = n === "c24" ? (o.score || 0) + " \u5206" : "";
    ((p.innerHTML = `
      <div class="co-player__top">
        <span class="co-player__name">${escapeHtml(o.name)}${o.isBot ? '<b class="co-bot">\u4EBA\u673A</b>' : ""}${o.host ? '<b class="co-host">\u623F\u4E3B</b>' : ""}${o.id === casualRoom.myId ? '<b class="co-you">\u4F60</b>' : ""}</span>
        <span class="co-player__score">${g}</span>
      </div>
      <div class="co-player__st">${F}</div>`),
      a.appendChild(p));
  }
  if (u === "lobby") {
    let o = Math.max(Number(casualRoom.lobby.maxPlayers) || 0, t.length),
      i = t.find((h) => h.id === casualRoom.myId),
      isHost = !!(i && i.host);
    for (let p = t.length; p < o; p++) a.appendChild(createEmptySeat(isHost));
  }
  e.appendChild(a);
  let l = byId("co-actions");
  if (l) {
    l.innerHTML = "";
    let o = t.find((h) => h.id === casualRoom.myId),
      p = o && o.host,
      m = createEl(
        "button",
        o && o.ready ? "primary" : "ghost",
        o && o.ready ? "\u5DF2\u51C6\u5907 \u2713" : "\u51C6\u5907",
      );
    if (
      ((m.type = "button"),
      (m.id = "co-ready"),
      m.addEventListener("click", () => sendCasual({ t: "ready" })),
      l.appendChild(m),
      p)
    ) {
      let h = createEl("button", "primary", "开始游戏");
      ((h.type = "button"),
        (h.id = "co-start"),
        h.addEventListener("click", () => sendCasual({ t: "start" })),
        l.appendChild(h));
      let f = createEl(
        "span",
        "co-actions__hint",
        t.length < 2
          ? "\u4E00\u4EBA\u4E5F\u80FD\u5F00\u5C40\uFF0C\u7A7A\u4F4D\u81EA\u52A8\u8865\u4EBA\u673A"
          : "\u5168\u5458\u51C6\u5907\u6216\u623F\u4E3B\u76F4\u63A5\u5F00\u59CB",
      );
      if ((l.appendChild(f), casualRoom.game === "go")) {
        let E = createEl("div", "co-suits");
        E.appendChild(createEl("span", "co-suits__label", "\u8DEF\u6570"));
        for (let y of [9, 13, 19]) {
          let C = createEl(
            "button",
            "co-suit" + ((casualRoom.lobby.goSize || 13) === y ? " on" : ""),
            `${y} \u8DEF`,
          );
          ((C.type = "button"),
            C.addEventListener("click", () =>
              sendCasual({ t: "opts", goSize: y }),
            ),
            E.appendChild(C));
        }
        l.appendChild(E);
      }
      let F = ["gomoku", "xiangqi", "chess", "go", "mahjong", "c24"],
        g = {
          easy: "\u5165\u95E8",
          normal: "\u8FDB\u9636",
          hard: "\u9AD8\u624B",
        };
      if (F.includes(casualRoom.game)) {
        let E = casualRoom.lobby.botDifficulty || "hard",
          y = createEl("div", "co-suits");
        y.appendChild(
          createEl("span", "co-suits__label", "\u4EBA\u673A\u96BE\u5EA6"),
        );
        for (let C of ["easy", "normal", "hard"]) {
          let k = createEl("button", "co-suit" + (E === C ? " on" : ""), g[C]);
          ((k.type = "button"),
            p
              ? k.addEventListener("click", () =>
                  sendCasual({ t: "opts", difficulty: C }),
                )
              : (k.disabled = true),
            y.appendChild(k));
        }
        l.appendChild(y);
      }
    } else
      l.appendChild(
        createEl(
          "span",
          "co-actions__hint",
          "\u7B49\u5F85\u623F\u4E3B\u5F00\u59CB\u2026",
        ),
      );
  }
  let s = byId("co-hint");
  s &&
    (s.textContent = `${CASUAL_GAME_NAMES[casualRoom.game]} \xB7 ${t.length}/${casualRoom.lobby.maxPlayers} \u4EBA`);
}

export function startCasualTimer() {
  stopCasualTimer();
  let e = 0,
    t = () => {
      let u = byId("co-timer");
      if (!u) {
        ++e >= 3 && stopCasualTimer();
        return;
      }
      if (((e = 0), !casualRoom || !casualRoom.deadline)) {
        u.textContent = "--";
        return;
      }
      let n = Math.max(0, Math.ceil((casualRoom.deadline - Date.now()) / 1e3));
      u.textContent = `${n}s`;
    };
  (t(), (casualRoom.timer = setInterval(t, 300)));
}
