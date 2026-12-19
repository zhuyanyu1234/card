/**
 * 好友系统：好友列表/请求/房间邀请同步、红点、好友私聊（轮询/发送/未读）与好友操作分发。
 */
import { storage, dom } from "./dom-cache.js";
import { toast, roomState } from "./table-core.js";
import { apiRequest } from "./api.js";
import { escapeHtmlBasic } from "./table-render.js";
import { displayName } from "./auth.js";
import { openOnlineCasual } from "./events-lobby.js";
import { cancelMatchmaking } from "./matching.js";
import { connectRoom } from "./room-connection.js";

export var FRIEND_GAME_NAMES = {
    ddz: "\u6597\u5730\u4E3B",
    pdk: "\u8DD1\u5F97\u5FEB",
    ddz4: "\u56DB\u4EBA\u6597\u5730\u4E3B",
    "2v2": "2v2 \u6597\u5730\u4E3B",
    gd: "\u63BC\u86CB",
    xiangqi: "\u8C61\u68CB",
    gomoku: "\u4E94\u5B50\u68CB",
    go: "\u56F4\u68CB",
    banqi: "\u6697\u68CB",
    junqi: "\u519B\u68CB",
    junqi_std: "\u519B\u68CB\u7ECF\u5178",
    chess: "\u56FD\u9645\u8C61\u68CB",
    mahjong: "\u9EBB\u5C06",
    c24: "24\u70B9",
    fly: "\u98DE\u884C\u68CB",
  },
  TABLE_GAME_KEYS = ["ddz", "pdk", "ddz4", "2v2", "gd"];

export function updateFriendsBadge() {
  if (dom.friendsBadge) {
    let e = roomState.friendsData,
      t = e
        ? e.pending.length + e.invites.length + ((e.chat && e.chat.unread) || 0)
        : 0;
    ((dom.friendsBadge.hidden = !t),
      (dom.friendsBadge.textContent = String(t)));
  }
}

export async function syncFriends() {
  if (roomState.session)
    try {
      let e = await apiRequest("/friends/sync", {
        token: roomState.session.token,
      });
      roomState.friendsData = e;
      for (let t of e.invites || [])
        if (t.id && !roomState.inviteSeen[t.id]) {
          roomState.inviteSeen[t.id] = true;
          let u = FRIEND_GAME_NAMES[t.game] || t.game || "\u724C\u5C40";
          toast(
            `\u{1F4E8} ${t.from || "\u597D\u53CB"} \u9080\u8BF7\u4F60\u8FDB\u5165${u}\u623F\u95F4\uFF08${t.roomId}\uFF09`,
            "info",
          );
        }
      (updateFriendsBadge(),
        dom.friendsOverlay.classList.contains("show") && renderFriendsModal(e));
    } catch {}
}

export function openFriendsModal() {
  if (!roomState.session)
    return toast(
      "\u767B\u5F55\u540E\u624D\u80FD\u4F7F\u7528\u597D\u53CB\u529F\u80FD",
      "warn",
    );
  (syncFriends(),
    dom.friendsOverlay.classList.add("show"),
    (dom.friendsOverlay.hidden = false),
    (dom.friendsOverlay.style.display = ""));
}

export function renderFriendsModal(e) {
  let t = e.invites || [],
    u = e.pending || [],
    n = e.friends || [];
  ((dom.friendInvites.innerHTML = t.length
    ? `<div class="fr-sec"><div class="fr-sec__title">\u623F\u95F4\u9080\u8BF7</div>${t
        .map(
          (a) => `
        <div class="fr-row">
          <span class="fr-dot on"></span>
          <span class="fr-name">${escapeHtmlBasic(a.from || "\u597D\u53CB")} \u9080\u4F60\u8FDB${escapeHtmlBasic(FRIEND_GAME_NAMES[a.game] || a.game || "")}\u623F
            <span class="fr-room">${escapeHtmlBasic(a.roomId)}${a.hidden ? " \xB7 \u79C1\u623F" : ""}</span></span>
          <button class="fr-btn primary" data-act="join-invite" data-id="${escapeHtmlBasic(a.id)}">\u52A0\u5165</button>
          <button class="fr-btn" data-act="dismiss-invite" data-id="${escapeHtmlBasic(a.id)}">\u5FFD\u7565</button>
        </div>`,
        )
        .join("")}</div>`
    : ""),
    (dom.friendPending.innerHTML = u.length
      ? `<div class="fr-sec"><div class="fr-sec__title">\u597D\u53CB\u8BF7\u6C42</div>${u
          .map(
            (a) => `
        <div class="fr-row">
          <span class="fr-dot on"></span>
          <span class="fr-name">${escapeHtmlBasic(a.name)} \u8BF7\u6C42\u52A0\u4F60\u4E3A\u597D\u53CB</span>
          <button class="fr-btn primary" data-act="accept" data-k="${escapeHtmlBasic(a.k)}">\u63A5\u53D7</button>
          <button class="fr-btn" data-act="decline" data-k="${escapeHtmlBasic(a.k)}">\u62D2\u7EDD</button>
        </div>`,
          )
          .join("")}</div>`
      : ""),
    (dom.friendList.innerHTML = `<div class="fr-sec"><div class="fr-sec__title">\u6211\u7684\u597D\u53CB\uFF08${n.length}/100\uFF09</div>${
      n.length
        ? n
            .map((a) => {
              let i = !!roomState.myRoom && a.online,
                l =
                  (roomState.friendsData &&
                    roomState.friendsData.chat &&
                    roomState.friendsData.chat.peers &&
                    roomState.friendsData.chat.peers[a.k]) ||
                  0,
                s = a.online && a.room,
                o = s && !roomState.myRoom && !a.room.hidden;
              return `
        <div class="fr-row">
          <span class="fr-dot${a.online ? " on" : ""}"></span>
          <span class="fr-name">${escapeHtmlBasic(a.name)}</span>
          ${s ? `<span class="fr-room">${escapeHtmlBasic(FRIEND_GAME_NAMES[a.room.game] || a.room.game || "")} ${a.room.players}/${a.room.max}${a.room.hidden ? " \xB7 \u79C1\u623F" : ""}</span>` : ""}
          <button class="fr-btn dm" data-act="dm" data-k="${escapeHtmlBasic(a.k || "")}" data-name="${escapeHtmlBasic(a.name)}" title="\u53D1\u6D88\u606F" ${a.k ? "" : "disabled"}>\u{1F4AC}${l ? `<span class="fr-unread">${l > 9 ? "9+" : l}</span>` : ""}</button>
          <button class="fr-btn" data-act="invite" data-k="${escapeHtmlBasic(a.k || "")}" data-name="${escapeHtmlBasic(a.name)}" ${i ? "" : "disabled"} title="${roomState.myRoom ? "\u9080\u8BF7\u8FDB\u6211\u5F53\u524D\u623F\u95F4" : "\u5148\u8FDB\u623F\u95F4\u540E\u53EF\u9080\u8BF7"}">\u9080\u8BF7</button>
          <button class="fr-btn primary" data-act="join-friend-room" data-id="${escapeHtmlBasic((a.room && a.room.roomId) || "")}" data-game="${escapeHtmlBasic((a.room && a.room.game) || "")}" ${o ? "" : "disabled"} ${o ? "" : 'style="display:none"'}>\u8FDB\u623F</button>
          <button class="fr-btn danger" data-act="remove" data-k="${escapeHtmlBasic(a.k || "")}" data-name="${escapeHtmlBasic(a.name)}" title="\u5220\u9664\u597D\u53CB">\u2715</button>
        </div>`;
            })
            .join("")
        : '<div class="fr-empty">\u8FD8\u6CA1\u6709\u597D\u53CB \u2014\u2014 \u7528\u4E0A\u9762\u7684\u8F93\u5165\u6846\u6309\u7528\u6237\u540D\u52A0\u4E00\u4E2A\u5427</div>'
    }</div>`));
}

export function isMyDm(e, t) {
  return !!(t && e && e.from === t);
}

export function formatDmTime(e) {
  let t = new Date(e || Date.now()),
    u = String(t.getHours()).padStart(2, "0"),
    n = String(t.getMinutes()).padStart(2, "0"),
    a = /* @__PURE__ */ new Date();
  return t.toDateString() === a.toDateString()
    ? `${u}:${n}`
    : `${t.getMonth() + 1}/${t.getDate()} ${u}:${n}`;
}

export function renderDm(e) {
  let t = dom.dmLog;
  if (!t) return;
  let u = (e && e.messages) || [],
    n = (e && e.me) || "";
  if (!u.length) {
    ((t.innerHTML =
      '<div class="dm-empty">\u8FD8\u6CA1\u6709\u6D88\u606F<br />\u6253\u4E2A\u62DB\u547C\u5427</div>'),
      (roomState.dm.sig = ""));
    return;
  }
  let a = `${u.length}:${u[u.length - 1].id}`;
  if (a === roomState.dm.sig) return;
  roomState.dm.sig = a;
  let i = t.scrollHeight - t.scrollTop - t.clientHeight < 40;
  ((t.innerHTML = u
    .map(
      (l) =>
        `<div class="dm-msg ${isMyDm(l, n) ? "me" : "you"}"><div class="dm-bubble">${escapeHtmlBasic(l.text)}</div><span class="dm-msg__time">${formatDmTime(l.ts)}</span></div>`,
    )
    .join("")),
    (i || u.length <= 1) && (t.scrollTop = t.scrollHeight));
}

export function clearDmUnread(e) {
  let t = roomState.friendsData && roomState.friendsData.chat;
  !t ||
    !t.peers ||
    !t.peers[e] ||
    (delete t.peers[e],
    (t.unread = Object.values(t.peers).reduce((u, n) => u + (n | 0), 0)),
    updateFriendsBadge(),
    dom.friendsOverlay.classList.contains("show") &&
      renderFriendsModal(roomState.friendsData));
}

export async function pollDm() {
  if (!(!roomState.session || !roomState.dm.peer))
    try {
      let e = await apiRequest("/friends/msg/list", {
        token: roomState.session.token,
        with: roomState.dm.peer,
      });
      (renderDm(e), clearDmUnread(roomState.dm.peer));
    } catch {}
}

export async function openDm(e, t) {
  if (!roomState.session)
    return toast(
      "\u767B\u5F55\u540E\u624D\u80FD\u548C\u597D\u53CB\u804A\u5929",
      "warn",
    );
  e &&
    ((roomState.dm.peer = e),
    (roomState.dm.name = t || e),
    (roomState.dm.sig = ""),
    dom.dmTitle && (dom.dmTitle.textContent = t || e),
    dom.dmSub &&
      (dom.dmSub.textContent =
        "\u597D\u53CB\u79C1\u804A \xB7 \u6D88\u606F\u4FDD\u7559\u6700\u8FD1 120 \u6761"),
    dom.dmLog &&
      (dom.dmLog.innerHTML =
        '<div class="dm-empty">\u52A0\u8F7D\u4E2D\u2026</div>'),
    dom.friendsOverlay.classList.remove("show"),
    dom.dmOverlay.classList.add("show"),
    (dom.dmOverlay.hidden = false),
    (dom.dmOverlay.style.display = ""),
    await pollDm(),
    clearInterval(roomState.dm.timer),
    (roomState.dm.timer = setInterval(pollDm, 3e3)),
    setTimeout(() => {
      dom.dmInput && dom.dmInput.focus();
    }, 120));
}

export function closeDm() {
  (clearInterval(roomState.dm.timer),
    (roomState.dm.timer = 0),
    (roomState.dm.peer = ""),
    (roomState.dm.sig = ""),
    dom.dmOverlay && dom.dmOverlay.classList.remove("show"),
    syncFriends(),
    openFriendsModal());
}

export async function sendDm(e) {
  e && e.preventDefault();
  let t = ((dom.dmInput && dom.dmInput.value) || "").trim();
  if (t && !(!roomState.session || !roomState.dm.peer)) {
    dom.dmSendBtn.disabled = true;
    try {
      (await apiRequest("/friends/msg/send", {
        token: roomState.session.token,
        to: roomState.dm.peer,
        text: t,
      }),
        (dom.dmInput.value = ""),
        await pollDm(),
        syncFriends());
    } catch (u) {
      toast(u.message || "\u53D1\u9001\u5931\u8D25", "warn");
    } finally {
      ((dom.dmSendBtn.disabled = false), dom.dmInput && dom.dmInput.focus());
    }
  }
}

dom.dmForm && dom.dmForm.addEventListener("submit", sendDm);

dom.dmClose && dom.dmClose.addEventListener("click", closeDm);

dom.dmOverlay &&
  (dom.dmOverlay.addEventListener("click", (e) => {
    e.target === dom.dmOverlay && closeDm();
  }),
  document.addEventListener(
    "keydown",
    (e) => {
      e.key !== "Escape" ||
        !dom.dmOverlay.classList.contains("show") ||
        (e.stopPropagation(), closeDm());
    },
    true,
  ));

export function joinInviteRoom(e) {
  if (!e || !e.roomId) return;
  let t = (displayName() || storage.get("ddz_name") || "").slice(0, 12);
  if (!t)
    return toast(
      "\u8BF7\u5148\u8BBE\u7F6E\u6635\u79F0\u518D\u52A0\u5165",
      "warn",
    );
  if (
    (storage.set("ddz_name", t),
    dom.friendsOverlay.classList.remove("show"),
    TABLE_GAME_KEYS.includes(e.game))
  ) {
    if (roomState.roomId)
      return toast(
        "\u4F60\u5DF2\u5728\u623F\u95F4\u91CC\uFF0C\u9000\u51FA\u540E\u518D\u52A0\u5165",
        "warn",
      );
    (roomState.matchTimer && cancelMatchmaking(),
      (roomState.pickedGame = e.game),
      connectRoom(e.roomId, t, {}));
  } else openOnlineCasual(e.game, e.roomId);
}

export async function dismissInvite(e, t) {
  if (roomState.session)
    try {
      await apiRequest("/friends/invite/dismiss", {
        token: roomState.session.token,
        id: e,
      });
    } catch {}
  t || syncFriends();
}

export async function handleFriendAction(e, { k: t, name: u, id: n }) {
  if (!roomState.session) return;
  let a = roomState.session.token;
  try {
    if (e === "request") {
      let i = await apiRequest("/friends/request", { token: a, name: u });
      (i.friends
        ? toast(`${u} \u5DF2\u7ECF\u662F\u4F60\u7684\u597D\u53CB`, "info")
        : i.pending &&
          toast(
            `\u5DF2\u5411 ${i.name || u} \u53D1\u51FA\u597D\u53CB\u8BF7\u6C42`,
            "info",
          ),
        syncFriends());
    } else if (e === "accept") {
      let i = await apiRequest("/friends/accept", { token: a, k: t });
      (toast(`\u5DF2\u6DFB\u52A0 ${i.name || "\u597D\u53CB"}`, "info"),
        syncFriends());
    } else if (e === "decline")
      (await apiRequest("/friends/decline", { token: a, k: t }), syncFriends());
    else if (e === "remove") {
      if (
        !confirm(
          `\u786E\u5B9A\u5220\u9664\u597D\u53CB\u300C${u}\u300D\u5417\uFF1F`,
        )
      )
        return;
      (await apiRequest("/friends/remove", { token: a, k: t }),
        toast("\u5DF2\u5220\u9664\u597D\u53CB", "info"),
        syncFriends());
    } else if (e === "invite") {
      if (!roomState.myRoom)
        return toast(
          "\u5148\u8FDB\u4E00\u4E2A\u623F\u95F4\uFF0C\u518D\u9080\u8BF7\u597D\u53CB",
          "warn",
        );
      let i = await apiRequest("/friends/invite", {
          token: a,
          roomId: roomState.myRoom.roomId,
          to: [t],
        }),
        l = i.sent && i.sent[0];
      l && l.ok
        ? toast(
            `\u5DF2\u9080\u8BF7 ${l.name || u}\uFF0C\u5BF9\u65B9\u5728\u7EBF\u65F6\u7ACB\u5373\u6536\u5230`,
            "info",
          )
        : toast((l && l.error) || "\u9080\u8BF7\u5931\u8D25", "warn");
    }
  } catch (i) {
    toast(i.message || "\u64CD\u4F5C\u5931\u8D25", "warn");
  }
}

setInterval(() => {
  document.hidden ||
    !roomState.session ||
    (roomState.ws && roomState.ws.readyState === 1) ||
    syncFriends();
}, 1e4);

dom.friendAddBtn &&
  (dom.friendAddBtn.addEventListener("click", () => {
    let e = (dom.friendAddInput.value || "").trim();
    if (!e)
      return toast(
        "\u5148\u8F93\u5165\u5BF9\u65B9\u7684\u7528\u6237\u540D",
        "warn",
      );
    (handleFriendAction("request", { name: e }),
      (dom.friendAddInput.value = ""));
  }),
  dom.friendAddInput.addEventListener("keydown", (e) => {
    e.key === "Enter" && dom.friendAddBtn.click();
  }));

dom.friendsOverlay &&
  dom.friendsOverlay.addEventListener("click", (e) => {
    let t = e.target.closest("[data-act]");
    if (!t || t.disabled) return;
    let u = t.dataset.act;
    if (u === "join-invite") {
      let n = (
        (roomState.friendsData && roomState.friendsData.invites) ||
        []
      ).find((a) => a.id === t.dataset.id);
      n && (dismissInvite(n.id, true), joinInviteRoom(n));
    } else if (u === "dm") openDm(t.dataset.k, t.dataset.name);
    else if (u === "dismiss-invite") dismissInvite(t.dataset.id);
    else if (u === "join-friend-room") {
      if (!t.dataset.id || !t.dataset.game) return;
      (dismissInviteQuietly(t.dataset.id),
        joinInviteRoom({
          roomId: t.dataset.id,
          game: t.dataset.game,
          id: t.dataset.id,
        }));
    } else
      handleFriendAction(u, {
        k: t.dataset.k,
        name: t.dataset.name,
        id: t.dataset.id,
      });
  });

export function dismissInviteQuietly(e) {
  e &&
    roomState.session &&
    apiRequest("/friends/invite/dismiss", {
      token: roomState.session.token,
      id: e,
    }).catch(() => {});
}
