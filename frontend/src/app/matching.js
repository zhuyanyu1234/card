/**
 * 大厅场次与在线匹配：场次卡片/提示、快速匹配轮询、匹配成功进房与取消匹配。
 */
import { saveSession, makeTimeoutSignal, apiRequest } from "./api.js";
import { formatBeans, toast, GUEST_BEANS, roomState } from "./table-core.js";
import { storage, dom } from "./dom-cache.js";
import { ICONS, ROOM_ICONS } from "./events-room.js";
import { escapeHtmlBasic } from "./table-render.js";
import { setMatchVisible, setLoginVisible } from "./bootstrap.js";
import { CUSTOM_GAME_NAMES } from "./hall.js";
import { renderAuthState, displayName } from "./auth.js";
import { connectRoom } from "./room-connection.js";

export async function loadLobbyRooms() {
  let e = makeTimeoutSignal(1e4);
  try {
    let t = await fetch("/api/rooms", { signal: e.signal }),
      u = [];
    try {
      u = await t.json();
    } catch {
      u = [];
    }
    (Array.isArray(u) || (u = []), (roomState.rooms = u));
  } catch {
    roomState.rooms = [
      {
        id: "novice",
        name: "\u521D\u7EA7\u573A",
        icon: "\u{1F331}",
        base: 100,
        cap: 1e4,
        minBeans: 0,
        wild: false,
        desc: "\u5E95\u5206 100 \xB7 \u5C01\u9876 1 \u4E07",
      },
    ];
  } finally {
    e.done();
  }
  (roomState.rooms.length &&
    !roomState.rooms.some((t) => t.id === roomState.roomType) &&
    ((roomState.roomType = roomState.rooms[0].id),
    storage.set("ddz_roomtype", roomState.roomType)),
    renderLobbyRooms());
}

export function renderLobbyRooms() {
  dom.roomGrid.innerHTML = "";
  for (let e of roomState.rooms) {
    let t = document.createElement("button");
    ((t.className =
      "room-card" +
      (e.id === roomState.roomType ? " active" : "") +
      (e.wild ? " room-card--wild" : "")),
      (t.innerHTML = `
      <span class="room-card__icon">${ROOM_ICONS[e.id] || ICONS.coin}</span>
      <span class="room-card__name">${escapeHtmlBasic(e.name)}</span>
      <span class="room-card__desc">${escapeHtmlBasic(e.desc)}</span>
      <span class="room-card__gate">${e.minBeans > 0 ? `\u2265 ${formatBeans(e.minBeans)} \u8C46` : "\u514D\u8D39"}</span>
      <span class="mode-card__go" aria-hidden="true">\u203A</span>`),
      t.addEventListener("click", () => {
        ((roomState.roomType = e.id),
          storage.set("ddz_roomtype", e.id),
          renderLobbyRooms());
      }),
      dom.roomGrid.appendChild(t));
  }
  renderRoomTip();
}

export function currentRoomType() {
  return (
    roomState.rooms.find((e) => e.id === roomState.roomType) ||
    roomState.rooms[0] || { name: "\u521D\u7EA7\u573A", minBeans: 0 }
  );
}

export function updateMatchButton() {
  let e = currentRoomType();
  dom.ddzMatchMain &&
    (dom.ddzMatchMain.textContent = `${e.name} \xB7 \u7ACB\u5373\u5339\u914D`);
  let t = e.minBeans || 0,
    u = roomState.session ? (roomState.beans ?? 0) : GUEST_BEANS,
    n = u < t,
    s = n
      ? `\u8FD8\u5DEE ${formatBeans(t - u)} \u8C46`
      : t > 0
        ? `\u9700 \u2265 ${formatBeans(t)} \u8C46\u5165\u573A`
        : "\u5E73\u5747 3 \u79D2\u627E\u5230\u5BF9\u624B";
  dom.ddzMatchSub && (dom.ddzMatchSub.textContent = s);
  dom.ddzMatchBtn && dom.ddzMatchBtn.classList.toggle("is-poor", n);
  dom.ddzRoomPill && (dom.ddzRoomPill.textContent = e.name);
}

export function renderRoomTip() {
  updateMatchButton();
  let e = currentRoomType(),
    t = e.minBeans || 0;
  if (!roomState.session) {
    dom.roomTip.innerHTML =
      GUEST_BEANS >= t
        ? `\u5F53\u524D\uFF1A${escapeHtmlBasic(e.name)} \xB7 \u672A\u767B\u5F55\u6309 <b>${formatBeans(GUEST_BEANS)}</b> \u6B22\u4E50\u8C46\u5165\u573A\uFF08\u4E0D\u7ED3\u7B97\u8C46\uFF09`
        : `<b class="warn">\u672A\u767B\u5F55\u53EA\u6709 ${formatBeans(GUEST_BEANS)} \u6B22\u4E50\u8C46</b>\uFF1A${escapeHtmlBasic(e.name)}\u9700\u8981 ${formatBeans(t)}\uFF0C\u767B\u5F55\u540E\u53EF\u7D2F\u79EF\u66F4\u591A`;
    return;
  }
  let u = (roomState.beans ?? 0) >= t;
  dom.roomTip.innerHTML = u
    ? `\u5F53\u524D\uFF1A${escapeHtmlBasic(e.name)} \xB7 \u4F60\u7684\u6B22\u4E50\u8C46 ${formatBeans(roomState.beans)}`
    : `<b class="warn">\u6B22\u4E50\u8C46\u4E0D\u8DB3</b>\uFF1A${escapeHtmlBasic(e.name)}\u9700\u8981 ${formatBeans(t)}\uFF0C\u4F60\u53EA\u6709 ${formatBeans(roomState.beans)}`;
}

export function startMatchmaking() {
  if (!roomState.session) {
    (toast(
      "\u5728\u7EBF\u5339\u914D\u9700\u8981\u5148\u767B\u5F55\uFF08\u7528\u4E8E\u8BB0\u5F55\u6218\u7EE9\u4E0E\u7ED3\u7B97\u6B22\u4E50\u8C46\uFF09",
    ),
      setLoginVisible(true));
    return;
  }
  (roomState.matchGen++,
    setMatchVisible(true),
    (dom.matchRoom.textContent =
      roomState.pickedGame && roomState.pickedGame !== "ddz"
        ? `${CUSTOM_GAME_NAMES[roomState.pickedGame] || roomState.pickedGame} \xB7 ${currentRoomType().name}`
        : currentRoomType().name),
    toast("\u6B63\u5728\u5339\u914D\u5BF9\u624B\u2026", "info"));
  try {
    dom.matchStatus.scrollIntoView({ block: "center", behavior: "smooth" });
  } catch {
    dom.matchStatus.scrollIntoView();
  }
  ((roomState.matchPollJoinNeeded = true),
    (roomState.matchQueued = true),
    pollMatchmaking());
}

export async function pollMatchmaking() {
  if (!roomState.session || roomState.roomId) return;
  let e = roomState.matchGen;
  try {
    let t = roomState.session;
    if (roomState.matchPollJoinNeeded) {
      let n = await apiRequest("/match/join", {
        token: t.token,
        name: t.name,
        room: roomState.roomType,
        game: roomState.pickedGame,
      });
      if (roomState.matchGen !== e || roomState.roomId) return;
      if (
        ((roomState.matchPollJoinNeeded = false),
        n.waiting != null && (dom.matchCount.textContent = n.waiting),
        n.status === "matched")
      )
        return onMatchFound(n);
    }
    let u = await apiRequest("/match/poll", {
      token: t.token,
      room: roomState.roomType,
      game: roomState.pickedGame,
    });
    if (roomState.matchGen !== e || roomState.roomId) return;
    if (
      (u.waiting != null && (dom.matchCount.textContent = u.waiting),
      u.status === "matched")
    )
      return onMatchFound(u);
  } catch (t) {
    if (roomState.matchGen !== e) return;
    if (t.code === "NOAUTH")
      return (saveSession(null), renderAuthState(), stopMatchmaking());
  }
  roomState.matchGen !== e ||
    roomState.roomId ||
    (roomState.matchTimer = setTimeout(pollMatchmaking, 2e3));
}

export function onMatchFound(e) {
  ((roomState.matchQueued = false),
    stopMatchmaking(),
    (roomState.matchPollJoinNeeded = true),
    toast(
      e.withBots
        ? "\u7B49\u5F85\u8D85\u65F6\uFF0C\u5DF2\u4E3A\u4F60\u5B89\u6392\u673A\u5668\u4EBA\u5BF9\u624B"
        : "\u5339\u914D\u6210\u529F\uFF01",
      "info",
    ),
    connectRoom(e.roomId, displayName(), {
      mode: "match",
      autoStart: e.withBots,
      roomType: roomState.roomType,
    }));
}

export function stopMatchmaking(e) {
  let t = !!(e && e.quiet);
  (clearTimeout(roomState.matchTimer),
    (roomState.matchTimer = null),
    roomState.matchGen++);
  let u = roomState.matchQueued;
  ((roomState.matchQueued = false),
    u &&
      !t &&
      roomState.session &&
      apiRequest("/match/cancel", { token: roomState.session.token }).catch(
        () => {},
      ),
    setMatchVisible(false));
}

export async function cancelMatchmaking() {
  if ((stopMatchmaking({ quiet: true }), roomState.session))
    try {
      await apiRequest("/match/cancel", { token: roomState.session.token });
    } catch {}
}
