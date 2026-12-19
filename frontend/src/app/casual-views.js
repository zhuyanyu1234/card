/**
 * 休闲玩法视图挂载与切换：布阵/对局页路由、棋盘/牌桌更新、升变选择与提示。
 */
import {
  renderCasualHud,
  startCasualTimer,
  syncCasualChrome,
  casualRoom,
  getCasualBody,
  sendCasual,
  stopCasualTimer,
} from "./casual-session.js";
import { MAHJONG_GAMES, BOARD_COMPONENT_GAMES } from "./casual-meta.js";
import { renderC24Page } from "./casual-c24.js";
import { renderMahjongBoard, renderMahjongPage } from "./casual-mahjong.js";
import { createBoardView } from "../ui/board-router.js";
import { createJunqiDeployPage } from "../ui/junqi-deploy.js";
import { createFlyPage } from "../ui/board-fly.js";
import { MJ_SEAT_NAMES } from "../games/mahjong.js";
import { byId, createEl } from "./dom.js";
import { maybeRequestEngineMove } from "./casual-engine.js";

export function showCasualPlaying() {
  if (
    (syncCasualChrome(),
    (getCasualBody().dataset.game = casualRoom.game),
    BOARD_COMPONENT_GAMES.includes(casualRoom.game))
  ) {
    showJunqiPlayView();
    return;
  }
  let e =
    casualRoom.game === "c24"
      ? "play-c24"
      : MAHJONG_GAMES.includes(casualRoom.game)
        ? "play-mahjong"
        : "play-board";
  if (casualRoom.viewName === e) {
    renderCasualHud();
    return;
  }
  ((casualRoom.viewName = e),
    casualRoom.game === "c24"
      ? renderC24Page()
      : MAHJONG_GAMES.includes(casualRoom.game)
        ? renderMahjongPage()
        : renderBoardPlayView(),
    renderCasualHud());
}

export var FLY_TEAM_LABELS = [
    "\u7EA2\u65B9",
    "\u9EC4\u65B9",
    "\u84DD\u65B9",
    "\u7EFF\u65B9",
  ],
  FLY_TEAM_LETTERS = ["r", "y", "b", "g"],
  isBoardComponentGame = (e) => BOARD_COMPONENT_GAMES.includes(e);

export function destroyCasualPage() {
  if (casualRoom) {
    if (casualRoom.page) {
      try {
        casualRoom.page.destroy();
      } catch {}
      casualRoom.page = null;
    }
    if (casualRoom.boardView) {
      try {
        casualRoom.boardView.destroy();
      } catch {}
      casualRoom.boardView = null;
    }
  }
}

export function getCasualPlayers() {
  let e =
    (casualRoom.board && casualRoom.board.sides) ||
    (casualRoom.deployInfo && casualRoom.deployInfo.sides) ||
    {};
  return ((casualRoom.lobby && casualRoom.lobby.players) || []).map((t) => ({
    id: t.id,
    name: t.name,
    host: !!t.host,
    bot: !!t.isBot,
    connected: !!t.connected,
    side: e[t.id] ?? "",
  }));
}

export function mountJunqiDeploy() {
  let e = createBoardView(casualRoom.game, {
    onPlace: () => {},
    onFlip: (t) => sendCasual({ t: "flip", idx: t }),
    onMove: (t, u) => {
      if (t < 0) {
        casualRoom.page && casualRoom.page.deployCell(u);
        return;
      }
      sendCasual({ t: "move", from: t, to: u });
    },
    onNote: (t) => {
      casualRoom.page && casualRoom.page.note(t);
    },
    onMoveFx: (t) => {
      casualRoom.page && casualRoom.page.stdMove(t);
    },
  });
  ((casualRoom.page = createJunqiDeployPage({
    game: casualRoom.game,
    boardView: e,
    send: (t) => sendCasual(t),
    toast: (t, u) => casualRoom.toast(t, u),
    schemes:
      casualRoom.game === "junqi_std"
        ? { load: loadJunqiLayouts, save: saveJunqiLayouts }
        : null,
  })),
    getCasualBody().appendChild(casualRoom.page.el));
}

export function mountFlyPage() {
  ((casualRoom.page = createFlyPage({
    on: {
      roll: () => sendCasual({ t: "roll" }),
      move: (e, t) => sendCasual({ t: "flymove", plane: t }),
      resign: () => sendCasual({ t: "resign" }),
    },
  })),
    getCasualBody().appendChild(casualRoom.page.el));
}

export function showJunqiDeployView() {
  (syncCasualChrome(),
    (getCasualBody().dataset.game = casualRoom.game),
    casualRoom.viewName !== "deploy-jstd" &&
      (destroyCasualPage(),
      (casualRoom.viewName = "deploy-jstd"),
      (getCasualBody().innerHTML = ""),
      mountJunqiDeploy()));
  let e = casualRoom.deployInfo || {};
  (e.sides &&
    casualRoom.myId &&
    (casualRoom.mySide = e.sides[casualRoom.myId] ?? ""),
    (casualRoom.deadline = e.deadline || 0),
    casualRoom.page.update({
      phase: "deploy",
      myId: casualRoom.myId,
      mySide: casualRoom.mySide,
      players: getCasualPlayers(),
      board: null,
      deploy: e,
    }),
    startCasualTimer());
}

export function showJunqiPlayView() {
  let e = "play-" + casualRoom.game;
  if (
    (casualRoom.viewName !== e &&
      (destroyCasualPage(),
      (casualRoom.viewName = e),
      (getCasualBody().innerHTML = ""),
      casualRoom.game === "fly" ? mountFlyPage() : mountJunqiDeploy()),
    !!casualRoom.page)
  ) {
    if (casualRoom.game === "fly") {
      casualRoom.page.update({
        board: casualRoom.board,
        myId: casualRoom.myId,
        players: getCasualPlayers(),
      });
      let t = casualRoom.board && casualRoom.board.state;
      ((casualRoom.deadline =
        t && t.phase !== "over" && casualRoom.board.deadline
          ? casualRoom.board.deadline
          : 0),
        casualRoom.deadline ? startCasualTimer() : stopCasualTimer());
      return;
    }
    casualRoom.page.update({
      phase: casualRoom.board && casualRoom.board.winner ? "over" : "playing",
      myId: casualRoom.myId,
      mySide: casualRoom.mySide,
      players: getCasualPlayers(),
      board: casualRoom.board,
      deploy: null,
    });
  }
}

export var JQ_LAYOUTS_KEY = "ddz_jstd_layouts";

export function loadJunqiLayouts() {
  try {
    let e = JSON.parse(localStorage.getItem(JQ_LAYOUTS_KEY) || "[]");
    return Array.isArray(e) ? e.filter((t) => t && t.name && t.map) : [];
  } catch {
    return [];
  }
}

export function saveJunqiLayouts(e) {
  try {
    localStorage.setItem(JQ_LAYOUTS_KEY, JSON.stringify(e.slice(-12)));
  } catch {}
}

export function normalizeGoSide(e, t) {
  return e !== "go" ? t : t === "b" ? "r" : t === "w" ? "b" : t;
}

export function sideName(e, t) {
  if (t == null || t === "") return "\u89C2\u6218";
  if (e === "fly") {
    let u = Number(t);
    return Number.isInteger(u) && u >= 0 && u < 4
      ? `${FLY_TEAM_LABELS[u]}\uFF08${u === 0 ? "\u5148\u624B" : "\u540E\u624B"}\uFF09`
      : "\u89C2\u6218";
  }
  if (MAHJONG_GAMES.includes(e)) {
    let u = Number(t);
    return Number.isInteger(u) && u >= 0 && u < 4
      ? `${MJ_SEAT_NAMES[u]}\u5BB6${u === 0 ? "\uFF08\u5E84\uFF09" : ""}`
      : "\u89C2\u6218";
  }
  return e === "chess"
    ? t === "w"
      ? "\u767D\u65B9\uFF08\u5148\u624B\uFF09"
      : "\u9ED1\u65B9"
    : e === "gomoku"
      ? t === "r"
        ? "\u9ED1\u68CB\uFF08\u5148\u624B\uFF09"
        : "\u767D\u68CB"
      : e === "go"
        ? t === "r"
          ? "\u6267\u9ED1\uFF08\u5148\u624B\uFF09"
          : "\u6267\u767D"
        : t === "r"
          ? "\u7EA2\u65B9\uFF08\u5148\u624B\uFF09"
          : "\u9ED1\u65B9";
}

export function renderBoardPlayView() {
  ((getCasualBody().innerHTML = `
    <div class="co-playhead"><div class="co-hud" id="co-hud"></div></div>
    <div class="bd-stage" id="co-board"></div>
    <div class="co-actions">
      <button class="ghost" id="co-resign">\u8BA4\u8F93</button>
      <button class="ghost" id="co-pass" style="display:none">\u865A\u7740</button>
      <span class="co-actions__hint" id="co-board-hint">\u70B9\u81EA\u5DF1\u7684\u68CB\u5B50\u9009\u4E2D\uFF0C\u518D\u70B9\u9AD8\u4EAE\u7684\u4F4D\u7F6E\u843D\u5B50</span>
    </div>`),
    (casualRoom.boardView = createBoardView(casualRoom.game, {
      onPlace: (n) => sendCasual({ t: "place", idx: n }),
      onMove: (n, a) => {
        if (casualRoom.game === "chess") {
          let i = casualRoom.board && casualRoom.board.state,
            l = i && i.board ? i.board[n] : "",
            s = Math.floor(a / 8);
          if ((l === "P" && s === 0) || (l === "p" && s === 7)) {
            showPromotionPicker(l === "P" ? "w" : "b", (o) =>
              sendCasual({ t: "move", from: n, to: a, promo: o }),
            );
            return;
          }
        }
        sendCasual({ t: "move", from: n, to: a });
      },
      onFlip: (n) => sendCasual({ t: "flip", idx: n }),
    })),
    byId("co-board").appendChild(casualRoom.boardView.el));
  let e = byId("co-resign");
  e &&
    e.addEventListener("click", () => {
      window.confirm("\u786E\u5B9A\u8BA4\u8F93\u5417\uFF1F") &&
        sendCasual({ t: "resign" });
    });
  let t = byId("co-board-hint");
  t &&
    ((t.textContent =
      casualRoom.game === "go"
        ? "\u70B9\u51FB\u7A7A\u4F4D\u843D\u5B50\uFF1B\u53CC\u65B9\u8FDE\u7EED\u865A\u7740\u4E24\u6B21\u5373\u7EC8\u5C40\u6570\u5B50"
        : casualRoom.game === "gomoku"
          ? "\u70B9\u51FB\u68CB\u76D8\u4EA4\u53C9\u70B9\u76F4\u63A5\u843D\u5B50\uFF0C\u5148\u8FDE\u6210\u4E94\u5B50\u8005\u80DC"
          : casualRoom.game === "banqi"
            ? "\u5148\u7FFB\u4E00\u679A\u5B9A\u8272\uFF1B\u4E4B\u540E\u70B9\u81EA\u5DF1\u7684\u660E\u5B50\u8D70\u4E00\u683C\uFF0C\u70AE\u8981\u9694\u4E00\u679A\u68CB\u5B50\u8DF3\u5403"
            : casualRoom.game === "junqi_std"
              ? "\u70B9\u5DF1\u65B9\u68CB\u5B50\u9009\u4E2D\uFF0C\u518D\u70B9\u76EE\u6807\u4F4D\u7F6E\u8D70\u5B50"
              : casualRoom.game === "chess"
                ? "\u70B9\u5DF1\u65B9\u68CB\u5B50\u9009\u4E2D\uFF0C\u518D\u70B9\u9AD8\u4EAE\u4F4D\u7F6E\u8D70\u5B50\uFF1B\u5175\u5230\u5E95\u7EBF\u53EF\u9009\u62E9\u5347\u53D8"
                : casualRoom.game === "xiangqi"
                  ? "\u70B9\u81EA\u5DF1\u7684\u68CB\u5B50\u9009\u4E2D\uFF0C\u518D\u70B9\u9AD8\u4EAE\u7684\u4F4D\u7F6E\u843D\u5B50\uFF1B\u6BCF\u6B65\u9650\u65F6 60 \u79D2\uFF0C\u8D85\u65F6\u5224\u8D1F"
                  : "\u70B9\u81EA\u5DF1\u7684\u68CB\u5B50\u9009\u4E2D\uFF0C\u518D\u70B9\u9AD8\u4EAE\u7684\u4F4D\u7F6E\u843D\u5B50"),
    casualRoom.actServerEngine &&
      (t.textContent = `\u2694\uFE0F \u6D3B\u52A8\u5C40 \xB7 \u80DC +5 \u4E07 | ${t.textContent}`),
    (casualRoom.boardHintBase = t.textContent),
    t.classList.remove("is-warn"));
  let u = byId("co-pass");
  if (
    (u &&
      ((u.style.display = casualRoom.game === "go" ? "" : "none"),
      (u.onclick = () => {
        window.confirm(
          "\u786E\u5B9A\u865A\u7740\uFF08\u505C\u4E00\u624B\uFF09\u5417\uFF1F\u53CC\u65B9\u8FDE\u7EED\u865A\u7740\u4E24\u6B21\u5373\u7EC8\u5C40\u6570\u5B50\u3002",
        ) && sendCasual({ t: "pass" });
      })),
    casualRoom.game === "xiangqi")
  ) {
    let n = createEl(
      "button",
      "ghost",
      casualRoom.showPath
        ? "\u8F68\u8FF9\uFF1A\u5F00"
        : "\u8F68\u8FF9\uFF1A\u5173",
    );
    ((n.type = "button"),
      (n.id = "co-path-toggle"),
      n.addEventListener("click", () => {
        ((casualRoom.showPath = !casualRoom.showPath),
          (n.textContent = casualRoom.showPath
            ? "\u8F68\u8FF9\uFF1A\u5F00"
            : "\u8F68\u8FF9\uFF1A\u5173"),
          casualRoom.boardView &&
            casualRoom.boardView.setShowPath(casualRoom.showPath));
      }));
    let a = document.querySelector("#co-body .co-actions");
    a && a.appendChild(n);
  }
  casualRoom.board &&
    casualRoom.boardView.update(casualRoom.board, casualRoom.mySide);
}

export function showPromotionPicker(e, t) {
  let u = document.getElementById("promo-picker");
  u && u.remove();
  let n = createEl("div", "promo-picker");
  n.id = "promo-picker";
  let a = { q: "\u540E", r: "\u8F66", b: "\u8C61", n: "\u9A6C" };
  for (let i of ["q", "r", "b", "n"]) {
    let l = createEl("button", "primary promo-btn", a[i]);
    ((l.type = "button"),
      l.addEventListener("click", () => {
        (n.remove(), t(i));
      }),
      n.appendChild(l));
  }
  (document.querySelector(".bd-stage") || getCasualBody()).appendChild(n);
}

export function applyCasualBoard(e) {
  casualRoom.board = e;
  try {
    let t = (window.__boardTrace = window.__boardTrace || []);
    (t.push(
      `${e.state ? `turn=${e.state.turn} mc=${e.state.moveCount}` : "no-state"}@${/* @__PURE__ */ new Date().toISOString().slice(11, 19)}`,
    ),
      t.length > 8 && t.splice(0, t.length - 8));
  } catch {}
  if (
    (e.sides &&
      casualRoom.myId &&
      (casualRoom.mySide = e.sides[casualRoom.myId] ?? ""),
    maybeRequestEngineMove(e),
    isBoardComponentGame(e.game))
  ) {
    (e.game === "junqi_std" &&
      casualRoom.viewName === "deploy-jstd" &&
      ((casualRoom.deployInfo = null), (casualRoom.viewName = "")),
      showCasualPlaying());
    return;
  }
  if (e.game === "mahjong") {
    casualRoom.viewName === "play-mahjong"
      ? (renderMahjongBoard(), renderCasualHud())
      : showCasualPlaying();
    return;
  }
  (casualRoom.boardView && casualRoom.boardView.update(e, casualRoom.mySide),
    casualRoom.viewName === "play-board" && renderCasualHud(),
    updateBoardHint(e));
}

export function updateBoardHint(e) {
  let t = byId("co-board-hint");
  if (!t) return;
  let u = e && e.rep;
  if (u && u.count >= 2 && !e.winner && !(e.state && e.state.winner)) {
    let n = Math.max(1, (u.limit || 3) - u.count);
    ((t.textContent = `\u26A0\uFE0F \u5F53\u524D\u5C40\u9762\u5DF2\u91CD\u590D ${u.count} \u6B21\uFF0C\u518D\u91CD\u590D ${n} \u6B21\u5373\u5224\u548C`),
      t.classList.add("is-warn"));
  } else
    ((t.textContent = casualRoom.boardHintBase || ""),
      t.classList.remove("is-warn"));
}
