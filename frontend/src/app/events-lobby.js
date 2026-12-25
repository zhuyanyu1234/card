/**
 * 大厅事件绑定：玩法模式/场次选择、休闲入口卡片、匹配按钮、登录/注册表单事件、用户下拉与排行榜/记录/回放按钮。
 */
import { storage, dom } from "./dom-cache.js";
import {
  currentRoomType,
  cancelMatchmaking,
  stopMatchmaking,
  startMatchmaking,
} from "./matching.js";
import { formatBeans, toast, GUEST_BEANS, roomState } from "./table-core.js";
import {
  switchAuthTab,
  submitRename,
  displayName,
  defaultNickname,
  submitAuth,
  logout,
  openRenameModal,
} from "./auth.js";
import { generateRoomCode } from "./identity.js";
import { connectRoom } from "./room-connection.js";
import { showScreen } from "./navigation.js";
import { openCasualEntry } from "./hall.js";
import { openC24Trainer } from "../ui/c24-trainer.js";
import { openCasualRoom } from "./casual-session.js";
import { exitCasualRoom } from "./casual-over.js";
import { SERVERS, saveServerId } from "./server-config.js";
import { setLoginVisible } from "./bootstrap.js";
import {
  stepReplay,
  stopReplayAuto,
  toggleReplayAuto,
  openHistory,
} from "./history.js";
import { openLeaderboard } from "./leaderboard.js";
import { openFriendsModal } from "./friends.js";
import { openCheckinModal } from "./checkin.js";

dom.enter.addEventListener("click", () => {
  let e = currentRoomType();
  roomState.matchTimer && cancelMatchmaking();
  let t = roomState.session ? (roomState.beans ?? 0) : GUEST_BEANS;
  if (t < (e.minBeans || 0))
    return toast(
      `${e.name}\u9700\u8981 ${formatBeans(e.minBeans)} \u6B22\u4E50\u8C46\uFF0C\u4F60\u53EA\u6709 ${formatBeans(t)}`,
    );
  let u = (dom.name.value.trim() || defaultNickname()).slice(0, 12);
  dom.name.value = u;
  let n = dom.room.value.trim();
  if (
    (n || ((n = generateRoomCode()), (dom.room.value = n)),
    !/^[A-Za-z0-9_-]{1,24}$/.test(n))
  )
    return toast(
      "\u623F\u95F4\u53F7\u53EA\u80FD\u5305\u542B\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\u3001\u77ED\u6A2A\u7EBF",
    );
  if (n.length < 6 && !/^m[0-9a-f]{16}-/.test(n))
    return toast(
      "\u623F\u95F4\u53F7\u81F3\u5C11 6 \u4F4D\uFF08\u9632\u6B62\u88AB\u731C\u4E2D\uFF09\uFF0C\u70B9\u300C\u968F\u673A\u300D\u53EF\u751F\u6210\u4E00\u4E2A",
    );
  (storage.set("ddz_name", u),
    connectRoom(n, u, { roomType: roomState.roomType }));
});

dom.random.addEventListener("click", () => {
  dom.room.value = generateRoomCode();
});

export function openCustomHall() {
  roomState.roomId || (stopMatchmaking(), showScreen("hall"));
}

dom.cardDdzCustom &&
  dom.cardDdzCustom.addEventListener("click", openCustomHall);

dom.cardDdz &&
  dom.cardDdz.addEventListener("click", () => {
    showScreen("ddz");
    let e = document.querySelector("#screen-ddz .ddz-stage");
    e && (e.scrollTop = 0);
  });

dom.ddzBack && dom.ddzBack.addEventListener("click", () => showScreen("lobby"));

dom.cuBack && dom.cuBack.addEventListener("click", () => showScreen("hall"));

dom.card24.addEventListener("click", () =>
  openCasualEntry("casual24", openC24Trainer),
);

export function openOnlineCasual(e, t) {
  if (roomState.roomId) return;
  stopMatchmaking();
  let u = displayName() || defaultNickname();
  (showScreen("online"),
    openCasualRoom(e, {
      name: u,
      room: t,
      onExit: () => showScreen("lobby"),
      toast: toast,
      onRoom: (n, a) => {
        roomState.myRoom = n ? { roomId: n, game: a } : null;
      },
      onOver: () => {},
    }));
}

dom.c24Online &&
  dom.c24Online.addEventListener("click", () => openOnlineCasual("c24"));

dom.cardGomoku &&
  dom.cardGomoku.addEventListener("click", () => openOnlineCasual("gomoku"));

dom.cardXiangqi &&
  dom.cardXiangqi.addEventListener("click", () => openOnlineCasual("xiangqi"));

dom.cardBanqi &&
  dom.cardBanqi.addEventListener("click", () => openOnlineCasual("banqi"));

function showComingSoon() {
  toast("\u5F00\u53D1\u4E2D\uFF0C\u656C\u8BF7\u671F\u5F85", "info");
}

dom.cardJunqi && dom.cardJunqi.addEventListener("click", showComingSoon);

dom.cardJunqiStd &&
  dom.cardJunqiStd.addEventListener("click", showComingSoon);

dom.cardGo &&
  dom.cardGo.addEventListener("click", () => openOnlineCasual("go"));

dom.cardChess &&
  dom.cardChess.addEventListener("click", () => openOnlineCasual("chess"));

dom.cardFly && dom.cardFly.addEventListener("click", showComingSoon);

dom.cardMahjong &&
  dom.cardMahjong.addEventListener("click", () => openOnlineCasual("mahjong"));

dom.coBack && dom.coBack.addEventListener("click", () => exitCasualRoom());

dom.coLeave && dom.coLeave.addEventListener("click", () => exitCasualRoom());

export function setPickedGame(e) {
  roomState.pickedGame = ["ddz", "ddz4", "2v2", "pdk", "gd"].includes(e)
    ? e
    : "ddz";
  for (let u of dom.modeToggles)
    u.classList.toggle("active", u.dataset.mode === roomState.pickedGame);
  let t = roomState.pickedGame === "ddz";
  (dom.fieldPrestyle && (dom.fieldPrestyle.style.display = t ? "" : "none"),
    dom.fieldWild && (dom.fieldWild.style.display = t ? "" : "none"));
}

export function renderServerPicker() {
  let e = document.getElementById("field-server"),
    t = document.getElementById("server-pick");
  if (!(!e || !t)) {
    if (SERVERS.length <= 1) {
      e.style.display = "none";
      return;
    }
    ((e.style.display = ""), (t.innerHTML = ""));
    for (let u of SERVERS) {
      let n = document.createElement("button");
      ((n.type = "button"),
        (n.className =
          "mode-toggle" + (roomState.serverId === u.id ? " active" : "")),
        (n.textContent = u.name),
        (n.title = u.desc || ""),
        n.addEventListener("click", () => {
          ((roomState.serverId = u.id),
            saveServerId(u.id),
            renderServerPicker());
        }),
        t.appendChild(n));
    }
  }
}

renderServerPicker();

for (let e of dom.modeToggles)
  e.addEventListener("click", () => setPickedGame(e.dataset.mode));

for (let e of dom.preToggles)
  e.addEventListener("click", () => {
    roomState.preMode = e.dataset.pre;
    for (let t of dom.preToggles) t.classList.toggle("active", t === e);
  });

for (let e of dom.wildToggles)
  e.addEventListener("click", () => {
    roomState.wildCount = Number(e.dataset.wildc) || 0;
    for (let t of dom.wildToggles) t.classList.toggle("active", t === e);
  });

for (let e of dom.hiddenToggles)
  e.addEventListener("click", () => {
    roomState.hiddenRoom = Number(e.dataset.hidden) === 1 ? 1 : 0;
    for (let t of dom.hiddenToggles) t.classList.toggle("active", t === e);
  });

for (let e of dom.diffToggles)
  e.addEventListener("click", () => {
    roomState.botDifficulty = ["easy", "normal", "hard"].includes(
      e.dataset.diff,
    )
      ? e.dataset.diff
      : "hard";
    for (let t of dom.diffToggles) t.classList.toggle("active", t === e);
  });

function startDdzMatch() {
  if (roomState.roomId) return;
  if (!roomState.session) {
    (toast(
      "\u5728\u7EBF\u5339\u914D\u9700\u8981\u5148\u767B\u5F55\uFF0C\u767B\u5F55\u540E\u81EA\u52A8\u4FDD\u5B58\u724C\u5C40\u8BB0\u5F55\u5E76\u7ED3\u7B97\u6B22\u4E50\u8C46",
    ),
      setLoginVisible(true),
      dom.inputUser && dom.inputUser.focus());
    return;
  }
  let e = currentRoomType();
  if ((roomState.beans ?? 0) < (e.minBeans || 0))
    return toast(
      `\u6B22\u4E50\u8C46\u4E0D\u8DB3\uFF1A${e.name}\u9700\u8981 ${formatBeans(e.minBeans)}\uFF0C\u4F60\u53EA\u6709 ${formatBeans(roomState.beans)}`,
    );
  (setPickedGame("ddz"), startMatchmaking());
}

dom.ddzMatchBtn && dom.ddzMatchBtn.addEventListener("click", startDdzMatch);

dom.cardGuandan &&
  dom.cardGuandan.addEventListener("click", () => {
    if (roomState.roomId) return;
    if (!roomState.session) {
      (toast(
        "\u63BC\u86CB\u5728\u7EBF\u5339\u914D\u9700\u8981\u5148\u767B\u5F55\uFF0C\u767B\u5F55\u540E\u81EA\u52A8\u4FDD\u5B58\u724C\u5C40\u8BB0\u5F55\u5E76\u7ED3\u7B97\u6B22\u4E50\u8C46",
      ),
        setLoginVisible(true),
        dom.inputUser && dom.inputUser.focus());
      return;
    }
    let e = currentRoomType();
    if ((roomState.beans ?? 0) < (e.minBeans || 0))
      return toast(
        `\u6B22\u4E50\u8C46\u4E0D\u8DB3\uFF1A${e.name}\u9700\u8981 ${formatBeans(e.minBeans)}\uFF0C\u4F60\u53EA\u6709 ${formatBeans(roomState.beans)}`,
      );
    (setPickedGame("gd"), startMatchmaking());
  });

dom.tabLogin.addEventListener("click", () => switchAuthTab("login"));

dom.tabRegister.addEventListener("click", () => switchAuthTab("register"));

dom.btnAuth.addEventListener("click", submitAuth);

dom.inputPass.addEventListener("keydown", (e) => {
  e.key === "Enter" && submitAuth();
});

dom.inputUser.addEventListener("keydown", (e) => {
  e.key === "Enter" && dom.inputPass.focus();
});

export var userChipEl = document.getElementById("userChip");

function setUserMenu(open) {
  dom.userMenu &&
    ((dom.userMenu.hidden = !open),
    dom.userMenu.classList.toggle("open", open),
    userChipEl &&
      userChipEl.setAttribute("aria-expanded", String(open)));
}

function closeUserMenu() {
  setUserMenu(false);
}

dom.userDrawer &&
  document.addEventListener("click", (e) => {
    dom.userMenu &&
      !dom.userMenu.hidden &&
      (!dom.userDrawer.contains(e.target) ||
        (e.target.closest &&
          e.target.closest(".user-menu__item") &&
          e.target.closest(".user-menu__item") !== dom.userRename)) &&
      closeUserMenu();
  });

document.addEventListener("keydown", (e) => {
  e.key === "Escape" && !dom.userMenu?.hidden && closeUserMenu();
});

userChipEl &&
  ((userChipEl.style.cursor = "pointer"),
  userChipEl.addEventListener("click", () =>
    setUserMenu(dom.userMenu ? dom.userMenu.hidden : false),
  ),
  userChipEl.addEventListener("keydown", (e) => {
    (e.key === "Enter" || e.key === " ") &&
      (e.preventDefault(),
      setUserMenu(dom.userMenu ? dom.userMenu.hidden : false));
  }),
  userChipEl.setAttribute("role", "button"),
  userChipEl.setAttribute("tabindex", "0"),
  userChipEl.setAttribute("aria-haspopup", "menu"),
  userChipEl.setAttribute("aria-expanded", "false"),
  userChipEl.setAttribute("aria-controls", "user-menu"));

dom.userRename &&
  dom.userRename.addEventListener("click", () => {
    (closeUserMenu(), openRenameModal());
  });

dom.btnLogout.addEventListener("click", () => {
  (closeUserMenu(), logout());
});

export var renameFormEl = document.getElementById("renameForm");

renameFormEl && renameFormEl.addEventListener("submit", submitRename);

dom.btnHistory.addEventListener("click", () => {
  (closeUserMenu(), openHistory());
});

dom.btnSignin.addEventListener("click", function () {
  openCheckinModal();
});

document
  .querySelectorAll("#topRankBtn")
  .forEach((e) => e.addEventListener("click", () => openLeaderboard()));

dom.lbClose?.addEventListener("click", () =>
  dom.lbOverlay?.classList.remove("show"),
);

dom.btnFriends && dom.btnFriends.addEventListener("click", openFriendsModal);

for (let e of [dom.lbTabs, dom.lbSubTabs])
  e &&
    e.addEventListener("click", (t) => {
      let u = t.target.closest("[data-lb]");
      u && openLeaderboard(u.dataset.lb);
    });

dom.histClose?.addEventListener("click", () =>
  dom.histOverlay?.classList.remove("show"),
);

dom.rpPrev?.addEventListener("click", () => {
  (stopReplayAuto(), stepReplay(-1));
});

dom.rpNext?.addEventListener("click", () => {
  (stopReplayAuto(), stepReplay(1));
});

dom.rpAuto?.addEventListener("click", toggleReplayAuto);

dom.rpClose?.addEventListener("click", () => {
  (stopReplayAuto(), dom.rpOverlay?.classList.remove("show"));
});

dom.matchCancel.addEventListener("click", cancelMatchmaking);

dom.inputUser.addEventListener("input", () => {
  dom.name &&
    !dom.name.value &&
    (dom.name.value = dom.inputUser.value.trim().slice(0, 12));
});

dom.room.addEventListener("keydown", (e) => {
  e.key === "Enter" && dom.enter.click();
});

dom.name.addEventListener("keydown", (e) => {
  e.key === "Enter" && dom.room.focus();
});
