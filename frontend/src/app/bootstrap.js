/**
 * 启动引导：读取 URL 参数（mode/roomType/srv/room/online）、初始化登录态与大厅数据、挂载弹窗关闭（点击遮罩/Esc）与导出调试句柄。
 */
import { formatBeans, toast, roomState } from "./table-core.js";
import { storage, dom } from "./dom-cache.js";
import { generateRoomCode, getDeviceId } from "./identity.js";
import { beijingDayKey, renderDailyHand } from "./daily-hand.js";
import {
  switchAuthTab,
  displayName,
  defaultNickname,
  renderAuthState,
} from "./auth.js";
import { loadLobbyRooms, cancelMatchmaking } from "./matching.js";
import { restoreSession } from "./api.js";
import {
  setPickedGame,
  openOnlineCasual,
  openCustomHall,
  renderServerPicker,
} from "./events-lobby.js";
import {
  loadServerId,
  markServerVerified,
  saveServerOrigin,
  isServerVerified,
  isBuiltinServer,
} from "./server-config.js";
import { sendRoom, handleRoomMessage } from "./room-connection.js";
import { layoutHand, layoutPlayedCards } from "./table-hand.js";
import { showResultOverlay } from "./table-render.js";
import { renderWaitingHint } from "./table-seats.js";
import { showScreen } from "./navigation.js";

globalThis.__ddzSetBeans = (e) => {
  typeof e != "number" ||
    !isFinite(e) ||
    ((roomState.beans = e),
    dom.walletBeans && (dom.walletBeans.textContent = formatBeans(e)),
    renderAuthState());
};

dom.name.value = defaultNickname().slice(0, 12);

dom.room.value = generateRoomCode();

roomState.roomType = storage.get("ddz_roomtype") || "novice";

switchAuthTab("login");

loadLobbyRooms();

restoreSession();

export var urlParams = new URLSearchParams(location.search);

urlParams.get("mode") && setPickedGame(urlParams.get("mode"));

urlParams.get("roomType") &&
  (roomState.roomType = ["novice", "mid", "high", "wild"].includes(
    urlParams.get("roomType"),
  )
    ? urlParams.get("roomType")
    : "novice");

export var srvParam = urlParams.get("srv"),
  originParam = urlParams.get("origin");

export function formatServerOrigin(e) {
  try {
    let t = new URL(String(e));
    if (
      t.username ||
      t.password ||
      (t.protocol !== "https:" && t.protocol !== "http:")
    )
      return "";
    let u =
      t.protocol === "http:"
        ? "\uFF08\u26A0\uFE0F \u660E\u6587 HTTP\uFF0C\u8D26\u53F7\u51ED\u8BC1\u53EF\u80FD\u88AB\u7A83\u542C\uFF09"
        : "";
    return `${t.protocol}//${t.host}${u}`;
  } catch {
    return "";
  }
}

if (srvParam && originParam && /^[A-Za-z0-9_]{1,24}$/.test(srvParam)) {
  let e = formatServerOrigin(originParam);
  isBuiltinServer(srvParam)
    ? (roomState.serverId = srvParam)
    : e
      ? isServerVerified(srvParam, originParam)
        ? (saveServerOrigin(srvParam, originParam),
          (roomState.serverId = srvParam))
        : confirm(`\u5373\u5C06\u8FDE\u63A5\u5230\u7B2C\u4E09\u65B9\u6E38\u620F\u8282\u70B9\u300C${srvParam}\u300D
\u5B9E\u9645\u5730\u5740\uFF1A${e}

\u8BE5\u8282\u70B9\u4E0D\u5728\u5B98\u65B9\u6CE8\u518C\u8868\u4E2D\uFF0C\u7EE7\u7EED\u5C06\u628A\u4F60\u7684\u8D26\u53F7\u51ED\u8BC1\u53D1\u9001\u5230\u8BE5\u670D\u52A1\u5668\u3002
\u786E\u5B9A\u7EE7\u7EED\u5417\uFF1F`)
          ? (markServerVerified(srvParam, originParam),
            saveServerOrigin(srvParam, originParam),
            (roomState.serverId = srvParam))
          : (roomState.serverId = loadServerId())
      : ((roomState.serverId = loadServerId()),
        toast(
          "\u94FE\u63A5\u4E2D\u7684\u7B2C\u4E09\u65B9\u8282\u70B9\u5730\u5740\u4E0D\u53EF\u4FE1\uFF0C\u5DF2\u5FFD\u7565",
        ));
} else roomState.serverId = loadServerId();

renderServerPicker();

export var roomParam = urlParams.get("room");

if (!urlParams.get("online") && roomParam) {
  dom.room.value = roomParam.slice(0, 24);
  let e = (displayName() || defaultNickname()).trim();
  e && /^[A-Za-z0-9_-]{1,24}$/.test(roomParam)
    ? ((dom.name.value = e.slice(0, 12)),
      storage.set("ddz_name", e),
      dom.enter.click())
    : (urlParams.get("mode") === "pdk" && setPickedGame("pdk"),
      openCustomHall(),
      !dom.name.value &&
        roomState.session &&
        (dom.name.value = displayName().slice(0, 12)),
      toast(
        "\u5DF2\u586B\u5165\u9080\u8BF7\u7684\u623F\u95F4\u53F7\uFF0C\u8F93\u5165\u6635\u79F0\u5373\u53EF\u52A0\u5165",
        "info",
      ));
}

urlParams.get("online") &&
  urlParams.get("room") &&
  openOnlineCasual(urlParams.get("online"), urlParams.get("room"));

window.__ddz = {
  state: roomState,
  send: sendRoom,
  layoutHand: layoutHand,
  layoutPlayed: layoutPlayedCards,
  handleServer: handleRoomMessage,
  showResult: showResultOverlay,
  renderWaitingHint: renderWaitingHint,
  showScreen: showScreen,
};

export function setLoginVisible(e) {
  let t = document.getElementById("loginOverlay");
  t && (t.style.display = e ? "flex" : "none");
}

export function setMatchVisible(e) {
  let t = document.getElementById("matchOverlay");
  t && (t.style.display = e ? "flex" : "none");
}

export function setRankVisible(e) {
  let t = document.getElementById("rankOverlay");
  t && (t.style.display = e ? "flex" : "none");
}

document.addEventListener("click", (e) => {
  (e.target.hasAttribute &&
    e.target.hasAttribute("data-close-login") &&
    setLoginVisible(false),
    e.target.hasAttribute &&
      e.target.hasAttribute("data-close-match") &&
      cancelMatchmaking(),
    e.target.hasAttribute &&
      e.target.hasAttribute("data-close-rank") &&
      setRankVisible(false));
  let t = e.target.closest("[data-close]");
  if (t) {
    let u = document.getElementById(t.getAttribute("data-close"));
    u && ((u.hidden = true), (u.style.display = "none"));
  }
});

document.addEventListener("keydown", (e) => {
  e.key === "Escape" &&
    [
      "loginOverlay",
      "matchOverlay",
      "rankOverlay",
      "renameOverlay",
      "checkinOverlay",
      "termsOverlay",
      "annOverlay",
      "feedbackOverlay",
    ].forEach(
      (t) => {
        let u = document.getElementById(t);
        if (u && u.style.display !== "none" && !u.hidden) {
          if (t === "matchOverlay") {
            cancelMatchmaking();
            return;
          }
          ((u.hidden = true), (u.style.display = "none"));
        }
      },
    );
});

// 首屏「今日手牌」：按 设备号 + 北京日期 确定性生成，同设备当天固定、跨设备/跨天各不相同
let dailyFan = document.querySelector("#screen-lobby .fan");
if (dailyFan) renderDailyHand(dailyFan, getDeviceId() + ":" + beijingDayKey());

export var loginBtnEl = document.getElementById("loginBtn");

loginBtnEl &&
  loginBtnEl.addEventListener("click", () => {
    setLoginVisible(true);
  });
