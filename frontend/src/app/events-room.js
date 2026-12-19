/**
 * 牌桌与房间事件绑定：开始/出牌/过牌/提示/清空/明牌/托管/再来一局/退出/邀请链接/聊天/快捷语/静音/记牌器/键盘快捷键。
 */
import { storage, dom, SCREENS } from "./dom-cache.js";
import { toast, roomState } from "./table-core.js";
import { sendRoom, clearDealAnimation } from "./room-connection.js";
import {
  renderCardCounter,
  updatePlayLabel,
  playSelectedCards,
} from "./table-render.js";
import { renderMyHand } from "./table-hand.js";
import { playSfx, audioState } from "./audio.js";
import { serverTokenKey, getServerOrigin } from "./server-config.js";
import { stopGdAutoTimer } from "./table-seats.js";
import { showScreen } from "./navigation.js";

dom.trustee &&
  dom.trustee.addEventListener("click", () => {
    let e = roomState.seated.find((t) => t.seat === roomState.mySeat);
    sendRoom({ t: "trustee", on: !(e && e.trustee) });
  });

dom.play.addEventListener("click", playSelectedCards);

dom.start.addEventListener("click", () => sendRoom({ t: "start" }));

dom.pass.addEventListener("click", () => {
  roomState.dealing || (sendRoom({ t: "pass" }), roomState.selected.clear());
});

dom.hint.addEventListener("click", () => {
  roomState.dealing || sendRoom({ t: "hint" });
});

dom.clear.addEventListener("click", () => {
  roomState.dealing ||
    (roomState.selected.clear(), renderMyHand(), updatePlayLabel());
});

dom.ming.addEventListener("click", () => {
  roomState.dealing || (sendRoom({ t: "ming" }), playSfx("ming"));
});

dom.tbMult.addEventListener("click", () =>
  dom.multPanel.classList.toggle("show"),
);

export function buildInviteLink() {
  let e =
      (roomState.view && roomState.view.gameType) ||
      roomState.pickedGame ||
      "ddz",
    t = ["ddz", "ddz4", "2v2", "pdk", "gd"].includes(e) ? e : "ddz",
    u = `${location.origin}/?room=${encodeURIComponent(roomState.roomId)}&mode=${t}`;
  if (roomState.serverId && roomState.serverId !== "cf") {
    let n = getServerOrigin(roomState.serverId) || location.origin;
    u += `&srv=${encodeURIComponent(roomState.serverId)}&origin=${encodeURIComponent(n)}`;
  }
  return u;
}

export async function copyText(e) {
  try {
    return (await navigator.clipboard.writeText(e), true);
  } catch {}
  let t = document.createElement("textarea");
  ((t.value = e),
    (t.style.position = "fixed"),
    (t.style.opacity = "0"),
    document.body.appendChild(t),
    t.select());
  let u = false;
  try {
    u = document.execCommand("copy");
  } catch {}
  return (t.remove(), u);
}

dom.btnInvite.addEventListener("click", async () => {
  if (!roomState.roomId) return;
  let e = await copyText(buildInviteLink());
  toast(
    e
      ? "\u9080\u8BF7\u94FE\u63A5\u5DF2\u590D\u5236\uFF0C\u53D1\u7ED9\u597D\u53CB\u6253\u5F00\u5373\u53EF\u52A0\u5165\u672C\u623F\u95F4"
      : "\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u590D\u5236\u5730\u5740\u680F\u94FE\u63A5",
    e ? "info" : "error",
  );
});

export function resetRematchButton() {
  dom.again &&
    ((dom.again.disabled = false),
    (dom.again.textContent = "\u518D\u6765\u4E00\u5C40"),
    (dom.again.style.display = ""),
    (roomState.iWantRematch = false));
}

export function renderRematchWaiting(e, t) {
  dom.again &&
    ((dom.again.disabled = true),
    (dom.again.textContent =
      e >= t
        ? "\u5168\u5458\u5DF2\u51C6\u5907\uFF0C\u5F00\u5C40\u4E2D\u2026"
        : `\u7B49\u5F85\u5176\u4ED6\u73A9\u5BB6\uFF08${e}/${t}\uFF09`));
}

dom.again.addEventListener("click", () => {
  dom.again.disabled ||
    (sendRoom({ t: "rematch" }),
    (roomState.iWantRematch = true),
    (dom.again.disabled = true),
    (dom.again.textContent =
      "\u5DF2\u51C6\u5907\uFF0C\u7B49\u5F85\u5176\u4ED6\u73A9\u5BB6\u2026"));
});

dom.exit.addEventListener("click", () => {
  sendRoom({ t: "leave" });
  let e = roomState.roomId;
  ((roomState.resultDismissed = true),
    (roomState.iWantRematch = false),
    (roomState.roomId = ""),
    (roomState.myRoom = null),
    clearDealAnimation(),
    stopGdAutoTimer(),
    (roomState.gdCountdownGameId = null),
    (roomState.dealing = false),
    document.body.classList.remove("dealing"),
    roomState.timerHandle &&
      (clearInterval(roomState.timerHandle), (roomState.timerHandle = null)),
    storage.remove(serverTokenKey(roomState.serverId, e)),
    dom.resOverlay.classList.remove("show"),
    showScreen("lobby"));
});

dom.leave.addEventListener("click", () => {
  if (
    confirm(
      "\u786E\u5B9A\u9000\u51FA\u623F\u95F4\uFF1F\u5BF9\u5C40\u4E2D\u7684\u8BDD\u4F1A\u5224\u4F60\u9003\u8DD1\uFF08\u6309\u9003\u8DD1\u89C4\u5219\u6263\u5206\uFF09\u3002",
    )
  ) {
    ((roomState.intentionalClose = true), sendRoom({ t: "leave" }));
    let e = roomState.roomId;
    ((roomState.roomId = ""),
      (roomState.myRoom = null),
      (roomState.view = null),
      (roomState.iWantRematch = false),
      (roomState.selected = /* @__PURE__ */ new Set()),
      clearDealAnimation(),
      stopGdAutoTimer(),
      (roomState.gdCountdownGameId = null),
      (roomState.dealing = false),
      document.body.classList.remove("dealing"),
      roomState.timerHandle &&
        (clearInterval(roomState.timerHandle), (roomState.timerHandle = null)),
      storage.remove(serverTokenKey(roomState.serverId, e)),
      showScreen("lobby"));
  }
});

dom.chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    let t = dom.chatInput.value.trim();
    (t && sendRoom({ t: "chat", text: t }), (dom.chatInput.value = ""));
  }
});

export var QUICK_CHAT_TEXTS = [
  "\u5FEB\u70B9\u5427\uFF0C\u6211\u7B49\u5230\u82B1\u513F\u90FD\u8C22\u4E86",
  "\u5927\u5BB6\u7684\u724C\u6253\u5F97\u90FD\u4E0D\u9519",
  "\u4E0D\u8981\u8D70\uFF0C\u51B3\u6218\u5230\u5929\u4EAE\uFF01",
  "\u624B\u4E0B\u7559\u60C5 \u{1F64F}",
  "\u53C8\u88AB\u6253\u70B8\u4E86 \u{1F643}",
  "\u4F60\u7684\u724C\u6253\u5F97\u592A\u597D\u4E86",
];

for (let e of QUICK_CHAT_TEXTS) {
  let t = document.createElement("button");
  ((t.className = "qc-btn"),
    (t.type = "button"),
    (t.textContent = e),
    t.addEventListener("click", () => sendRoom({ t: "chat", text: e })),
    dom.quick.appendChild(t));
}

export var ICON_ATTRS =
    'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"',
  iconSvg = (e, t = 18) =>
    `<svg width="${t}" height="${t}" ${ICON_ATTRS}>${e}</svg>`,
  ICONS = {
    novice: iconSvg(
      '<path d="M12 20.5V13"/><path d="M12 13C12 9.2 9.2 6.5 4.8 6.5c0 4 2.8 6.5 7.2 6.5z"/><path d="M12 13c0-3.8 2.8-6.5 7.2-6.5 0 4-2.8 6.5-7.2 6.5z"/>',
    ),
    mid: iconSvg(
      '<ellipse cx="12" cy="8.6" rx="7" ry="3.1"/><path d="M5 8.6v6.8c0 1.7 3.1 3.1 7 3.1s7-1.4 7-3.1V8.6"/><path d="M5 12c0 1.7 3.1 3.1 7 3.1s7-1.4 7-3.1"/>',
    ),
    high: iconSvg(
      '<path d="M7.2 4h9.6l3.7 4.8L12 20 3.5 8.8z"/><path d="M3.5 8.8h17M12 20 8.4 8.8 12 4l3.6 4.8z"/>',
    ),
    wild: iconSvg(
      '<rect x="6" y="3.5" width="12" height="17" rx="2"/><path d="M12 8.2l1.1 2.3 2.5.3-1.8 1.8.5 2.5-2.3-1.3-2.3 1.3.5-2.5-1.8-1.8 2.5-.3z" fill="currentColor" stroke="none"/>',
    ),
    coin: iconSvg(
      '<circle cx="12" cy="12" r="7.5"/><path d="M12 8.5v7M9.5 10.2h5M9.5 13.8h5"/>',
    ),
    speakerOn: iconSvg(
      '<path d="M4 10v4h3.2l4.8 3.8V6.2L7.2 10z"/><path d="M15.4 9.4a3.8 3.8 0 0 1 0 5.2"/><path d="M17.6 7.2a7 7 0 0 1 0 9.6"/>',
      14,
    ),
    speakerOff: iconSvg(
      '<path d="M4 10v4h3.2l4.8 3.8V6.2L7.2 10z"/><path d="M16 9.8l4.6 4.4M20.6 9.8 16 14.2"/>',
      14,
    ),
  },
  ROOM_ICONS = {
    novice: ICONS.novice,
    mid: ICONS.mid,
    high: ICONS.high,
    wild: ICONS.wild,
  };

export function renderMuteButton() {
  dom.mute.innerHTML = audioState.muted ? ICONS.speakerOff : ICONS.speakerOn;
}

dom.mute.addEventListener("click", () => {
  ((audioState.muted = !audioState.muted),
    storage.set("ddz_mute", audioState.muted ? "1" : "0"),
    renderMuteButton(),
    audioState.muted || playSfx("call"));
});

renderMuteButton();

roomState.counterOff = storage.get("ddz_counter_off") === "1";

export function renderCounterButton() {
  dom.counterBtn &&
    (dom.counterBtn.classList.toggle("is-off", roomState.counterOff),
    (dom.counterBtn.textContent = roomState.counterOff
      ? "\u8BB0\u724C\u5668 \u5173"
      : "\u8BB0\u724C\u5668"),
    (dom.counterBtn.title = roomState.counterOff
      ? "\u8BB0\u724C\u5668\u5DF2\u5173\u95ED\uFF0C\u70B9\u51FB\u5F00\u542F"
      : "\u8BB0\u724C\u5668\u5DF2\u5F00\u542F\uFF0C\u70B9\u51FB\u5173\u95ED\uFF08\u8BB0\u4F4F\u672C\u673A\u504F\u597D\uFF09"));
}

dom.counterBtn &&
  dom.counterBtn.addEventListener("click", () => {
    ((roomState.counterOff = !roomState.counterOff),
      storage.set("ddz_counter_off", roomState.counterOff ? "1" : "0"),
      renderCounterButton(),
      renderCardCounter(),
      toast(
        roomState.counterOff
          ? "\u8BB0\u724C\u5668\u5DF2\u5173\u95ED"
          : "\u8BB0\u724C\u5668\u5DF2\u5F00\u542F",
        "info",
      ));
  });

renderCounterButton();

window.addEventListener("keydown", (e) => {
  SCREENS.table.classList.contains("active") &&
    (roomState.dealing ||
      e.repeat ||
      (document.activeElement !== dom.chatInput &&
        (e.code === "Space"
          ? (e.preventDefault(), dom.play.disabled || playSelectedCards())
          : e.key === "p" || e.key === "P"
            ? dom.pass.disabled || sendRoom({ t: "pass" })
            : e.key === "h" || e.key === "H"
              ? dom.hint.disabled || sendRoom({ t: "hint" })
              : (e.key === "m" || e.key === "M") &&
                dom.ming.style.display !== "none" &&
                dom.ming.click())));
});
