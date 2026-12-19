/**
 * 自建房大厅：公开房间轮询/列表渲染、加入房间面板与创建房间入口。
 */
import { makeTimeoutSignal } from "./api.js";
import { storage, dom } from "./dom-cache.js";
import { escapeHtmlBasic } from "./table-render.js";
import { displayName } from "./auth.js";
import { toast, roomState } from "./table-core.js";
import { cancelMatchmaking, stopMatchmaking } from "./matching.js";
import { setPickedGame } from "./events-lobby.js";
import { connectRoom } from "./room-connection.js";
import { showScreen } from "./navigation.js";

export var CUSTOM_GAME_NAMES = {
    ddz: "\u{1F0CF} \u6597\u5730\u4E3B",
    ddz4: "\u{1F465} \u56DB\u4EBA\u6597\u5730\u4E3B",
    "2v2": "\u{1F91D} 2V2\u7EC4\u961F",
    pdk: "\u{1F3C3} \u8DD1\u5F97\u5FEB",
    gd: "\u{1F95A} \u63BC\u86CB",
  },
  hallPollTimer = null;

export async function loadHallRooms() {
  let e = [],
    t = makeTimeoutSignal(1e4);
  try {
    let u = await (
      await fetch("/api/custom/rooms", { method: "POST", signal: t.signal })
    ).json();
    e = Array.isArray(u.rooms) ? u.rooms : [];
  } catch {
  } finally {
    t.done();
  }
  renderHallRooms(e);
}

export function renderHallRooms(e) {
  let t = dom.hallList;
  if (t) {
    if (!e.length) {
      t.innerHTML =
        '<div class="hall-empty">\u8FD8\u6CA1\u6709\u516C\u5F00\u7684\u81EA\u5EFA\u623F<br /><span>\u70B9\u53F3\u4E0A\u89D2\u300C\u521B\u5EFA\u623F\u95F4\u300D\u5F00\u4E00\u5C40\uFF0C\u6216\u300C\u52A0\u5165\u623F\u95F4\u300D\u8F93\u7801\u8FDB\u597D\u53CB\u7684\u5C40</span></div>';
      return;
    }
    t.innerHTML = "";
    for (let u of e) {
      let n = document.createElement("div");
      n.className = "hall-room";
      let a = u.players >= u.max;
      n.innerHTML = `
      <div class="hall-room__main">
        <span class="hall-room__game">${escapeHtmlBasic(CUSTOM_GAME_NAMES[u.game] || u.game)}</span>
        <span class="hall-room__id">#${escapeHtmlBasic(u.roomId)}</span>
        <span class="hall-room__host">\u623F\u4E3B ${escapeHtmlBasic(u.host || "\u2014")}</span>
      </div>
      <div class="hall-room__side">
        <span class="hall-room__count${a ? " full" : ""}">${u.players}/${u.max} \u4EBA</span>
        <button class="primary hall-room__btn" ${a ? "disabled" : ""}>${a ? "\u5DF2\u6EE1" : "\u52A0\u5165"}</button>
      </div>`;
      let i = n.querySelector(".hall-room__btn");
      (i && !a && i.addEventListener("click", () => joinHallRoom(u.roomId)),
        t.appendChild(n));
    }
  }
}

export function joinHallRoom(e, t) {
  let u = (
    t ||
    dom.hallJoinName.value.trim() ||
    displayName() ||
    storage.get("ddz_name") ||
    ""
  ).slice(0, 12);
  if (!u)
    return (
      (dom.hallJoinRoom.value = e),
      (dom.hallJoinPanel.style.display = ""),
      dom.hallJoinName.focus(),
      toast("\u5148\u586B\u4E00\u4E0B\u6635\u79F0\u518D\u52A0\u5165", "info")
    );
  ((dom.hallJoinName.value = u),
    storage.set("ddz_name", u),
    stopHallPolling(),
    roomState.matchTimer && cancelMatchmaking(),
    setPickedGame(roomState.pickedGame),
    connectRoom(e, u, { roomType: roomState.roomType }));
}

dom.hallBack.addEventListener("click", () => {
  (stopHallPolling(), showScreen("lobby"));
});

dom.hallCreate.addEventListener("click", () => {
  (stopHallPolling(),
    setPickedGame(roomState.pickedGame),
    !dom.name.value &&
      roomState.session &&
      (dom.name.value = displayName().slice(0, 12)),
    showScreen("custom"));
});

dom.hallJoinBtn.addEventListener("click", () => {
  ((dom.hallJoinPanel.style.display =
    dom.hallJoinPanel.style.display === "none" ? "" : "none"),
    dom.hallJoinName.value ||
      (dom.hallJoinName.value = displayName() || storage.get("ddz_name") || ""),
    dom.hallJoinPanel.style.display !== "none" && dom.hallJoinRoom.focus());
});

dom.hallJoinCancel.addEventListener("click", () => {
  dom.hallJoinPanel.style.display = "none";
});

dom.hallJoinGo.addEventListener("click", () => {
  let e = dom.hallJoinRoom.value.trim();
  if (!/^[A-Za-z0-9_-]{1,24}$/.test(e))
    return toast(
      "\u623F\u95F4\u7801\u53EA\u80FD\u5305\u542B\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\u3001\u77ED\u6A2A\u7EBF",
    );
  if (e.length < 6 && !/^m[0-9a-f]{16}-/.test(e))
    return toast(
      "\u623F\u95F4\u7801\u81F3\u5C11 6 \u4F4D\uFF08\u9632\u6B62\u88AB\u731C\u4E2D\uFF09\uFF0C\u8BF7\u91CD\u65B0\u751F\u6210",
    );
  joinHallRoom(e, dom.hallJoinName.value.trim());
});

export function startHallPolling() {
  (loadHallRooms(),
    hallPollTimer || (hallPollTimer = setInterval(loadHallRooms, 5e3)));
}

export function stopHallPolling() {
  hallPollTimer && (clearInterval(hallPollTimer), (hallPollTimer = null));
}

export function openCasualEntry(e, t) {
  roomState.roomId ||
    (stopMatchmaking(),
    t({ onExit: () => showScreen("lobby"), toast: toast }),
    showScreen(e));
}
