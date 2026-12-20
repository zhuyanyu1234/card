/**
 * 休闲房间结算界面：名次/胜率、段位 Elo 变化、滚动播报与退出清理。
 */
import {
  casualRoom,
  getCasualBody,
  sendCasual,
  leaveCasualRoom,
  stopCasualTimer,
} from "./casual-session.js";
import { escapeHtml, safeCssColor, byId, createEl } from "./dom.js";
import { refreshAccountBeans } from "./auth.js";
import {
  destroyCasualPage,
  FLY_TEAM_LABELS,
  FLY_TEAM_LETTERS,
} from "./casual-views.js";
import {
  CASUAL_GAME_NAMES,
  MAHJONG_GAMES,
  isInteractiveBoardGame,
} from "./casual-meta.js";

export var OVER_REASON_LABELS = {
  checkmate: "\u5C06\u6B7B",
  stalemate: "\u56F0\u6BD9\uFF08\u65E0\u68CB\u53EF\u8D70\uFF09",
  resign: "\u8BA4\u8F93",
  leave: "\u5BF9\u624B\u6389\u7EBF\u8D85\u65F6",
  timeout: "\u8D85\u65F6\u5224\u8D1F",
  flag: "\u593A\u65D7",
  wipe: "\u5168\u519B\u8986\u6CA1",
  noaction: "\u65E0\u5B50\u53EF\u52A8",
  draw: "\u53CC\u65B9\u548C\u68CB",
  "captured-all": "\u5403\u5149\u5BF9\u65B9\u68CB\u5B50\uFF0C\u83B7\u80DC",
  "no-move": "\u65E0\u68CB\u53EF\u8D70\uFF0C\u5224\u8D1F",
  repetition:
    "\u540C\u4E00\u5C40\u9762\u91CD\u590D\u4E09\u6B21\uFF0C\u5224\u548C",
  perpetual_check: "\u957F\u5C06\u5224\u8D1F",
  idle: "\u957F\u671F\u65E0\u5403\u5B50\uFF0C\u5224\u548C",
  fifty:
    "50 \u56DE\u5408\u65E0\u5403\u5B50\u3001\u65E0\u5175\u52A8\uFF0C\u5224\u548C",
  material: "\u5B50\u529B\u4E0D\u8DB3\uFF0C\u5224\u548C",
  "all-captured": "\u53CC\u65B9\u540C\u5F52\u4E8E\u5C3D\uFF0C\u5224\u548C",
  score: "\u53CC\u65B9\u865A\u7740\uFF0C\u6570\u5B50\u5B9A\u80DC\u8D1F",
  bothleave: "\u53CC\u65B9\u79BB\u5F00\uFF0C\u5BF9\u5C40\u4F5C\u5E9F",
  blood: "\u8840\u6218\u5230\u5E95\uFF08\u6709\u4EBA\u80E1\u5B8C\uFF09",
  liuju: "\u6D41\u5C40\uFF08\u67E5\u5927\u53EB/\u82B1\u732A\uFF09",
};

export function overReasonText(e) {
  return OVER_REASON_LABELS[e] || "";
}

export function onCasualElo(e) {
  if (
    !(!e || e.game !== casualRoom.game) &&
    ((casualRoom.lastElo = e),
    casualRoom.viewName === "over" && renderCasualElo(),
    casualRoom.onOver)
  )
    try {
      casualRoom.onOver(e);
    } catch {}
}

export function renderCasualElo() {
  let e = byId("co-elo");
  if (!e) return;
  let t = casualRoom.lastElo;
  if (!t || !Array.isArray(t.players) || !t.players.length) {
    e.hidden = true;
    return;
  }
  ((e.hidden = false),
    (e.innerHTML = t.players
      .map((u) => {
        if (typeof u.rating != "number") return "";
        let n = typeof u.delta == "number" ? u.delta : 0,
          a = n > 0 ? "up" : n < 0 ? "down" : "",
          i = n > 0 ? `+${n}` : n < 0 ? `${n}` : "\xB10",
          l =
            u.tier && u.tier.name
              ? `<b style="color:${safeCssColor(u.tier.color)}">${escapeHtml(u.tier.name)}</b>`
              : "";
        return `<span class="co-elo__item">${u.name ? `${escapeHtml(u.name)} ` : ""}${l} ${u.rating}\u5206 <b class="co-elo__delta ${a}">${i}</b></span>`;
      })
      .join("")));
}

export function flySeatTagHtml(e) {
  let t = FLY_TEAM_LETTERS[e];
  return t
    ? '<b class="co-flyseat is-' +
        t +
        '">' +
        escapeHtml((FLY_TEAM_LABELS[e] || "").slice(0, 1)) +
        "</b>"
    : "";
}

export function showCasualOver(e) {
  ((casualRoom.lastOver = e),
    (casualRoom.viewName = "over"),
    stopCasualTimer(),
    destroyCasualPage());
  // 本局欢乐豆变动（服务端在终局时对登录玩家结算后随 over 下发，显示在名称旁）
  let bd =
    e.beansDelta && typeof e.beansDelta === "object" ? e.beansDelta : null;
  let beanBadge = (id) => {
    if (!bd || typeof bd[id] !== "number" || bd[id] === 0) return "";
    let v = bd[id];
    return `<b class="co-beandelta ${v > 0 ? "pos" : "neg"}">${v > 0 ? "+" : ""}${v}</b>`;
  };
  refreshAccountBeans().catch(() => {});
  let t = e.ranking || [],
    u = ["\u{1F947}", "\u{1F948}", "\u{1F949}"],
    n = isInteractiveBoardGame(e.game),
    a = MAHJONG_GAMES.includes(e.game),
    i = e.game === "fly",
    l = t
      .map((F, g) => {
        let E = n
            ? F.result === "win"
              ? "\u80DC"
              : F.result === "draw"
                ? "\u548C"
                : "\u8D1F"
            : a
              ? `${Number(F.value) > 0 ? "+" : ""}${Number(F.value) || 0} \u756A${F.fan && F.fan.patterns && F.fan.patterns.length ? ` \xB7 ${F.fan.patterns.map(escapeHtml).join(" ")}` : ""}`
              : e.game === "c24"
                ? `${F.value} \u5206`
                : i
                  ? `${Number(F.value) || 0}/4 \u67B6\u5230\u8FBE`
                  : String(F.value == null ? "" : F.value),
          y = !n && F.connected === false;
        return `<div class="co-rank${F.id === casualRoom.myId ? " me" : ""}${y ? " co-rank--off" : ""}${n ? ` co-rank--${["win", "lose", "draw"].includes(F.result) ? F.result : "lose"}` : ""}">
      <span class="co-rank__no">${u[g] || g + 1}</span>
      <span class="co-rank__name">${i ? flySeatTagHtml(F.seat) : ""}${escapeHtml(F.name)}${beanBadge(F.id)}${y ? '<b class="co-off">\u79BB\u7EBF</b>' : ""}${F.id === casualRoom.myId ? '<b class="co-you">\u4F60</b>' : ""}</span>
      <span class="co-rank__val">${E}</span>
    </div>`;
      })
      .join(""),
    s = t.find((F) => F.id === casualRoom.myId),
    o = n && e.winner === "draw",
    p = !o && !!s && (n ? s.result === "win" : s.rank === 1),
    m = casualRoom.lobby && casualRoom.lobby.hostId === casualRoom.myId,
    h = n
      ? `${CASUAL_GAME_NAMES[casualRoom.game]}${e.reason ? ` \xB7 ${overReasonText(e.reason)}` : ""}`
      : `${CASUAL_GAME_NAMES[casualRoom.game]} \xB7 \u6700\u7EC8\u6392\u540D`;
  getCasualBody().innerHTML = `
    <div class="co-center">
      <div class="co-card co-card--over">
        <div class="co-card__title">${o ? "\u{1F91D} \u548C\u68CB" : p ? "\u{1F389} \u4F60\u8D62\u5566\uFF01" : "\u672C\u5C40\u7ED3\u675F"}</div>
        <div class="co-card__sub">${h}</div>
        <div class="co-ranklist">${l || '<div class="co-rank">\u6682\u65E0\u6570\u636E</div>'}</div>
        <div class="co-elo" id="co-elo" hidden></div>
        <div class="row" style="gap:10px;justify-content:center;flex-wrap:wrap">
          ${m ? '<button class="primary" id="co-again">\u518D\u6765\u4E00\u5C40</button>' : ""}
          <button class="ghost" id="co-over-leave">\u9000\u51FA\u623F\u95F4</button>
        </div>
        ${m ? "" : '<div class="co-card__tip">\u7B49\u5F85\u623F\u4E3B\u5F00\u65B0\u4E00\u5C40\u2026</div>'}
      </div>
    </div>`;
  let f = byId("co-again");
  (f && f.addEventListener("click", () => sendCasual({ t: "again" })),
    byId("co-over-leave").addEventListener("click", () => {
      exitCasualRoom();
    }),
    renderCasualElo());
}

export function pushCasualFeed(e) {
  let t = byId("co-feed");
  if (!t || !e) return;
  let u = createEl("div", "co-feed__item", e);
  for (
    t.appendChild(u),
      setTimeout(() => {
        try {
          t.removeChild(u);
        } catch {}
      }, 4200);
    t.children.length > 5;
  )
    t.removeChild(t.firstChild);
}

export function exitCasualRoom() {
  let e = casualRoom;
  if (!e) return;
  let t = e.onExit;
  (leaveCasualRoom(), t());
}

export function abortCasualRoom(e) {
  let t = casualRoom,
    u = t ? t.onExit : null,
    n = t ? t.toast : null;
  (leaveCasualRoom(), n && e && n(e, "warn"), u && u());
}
