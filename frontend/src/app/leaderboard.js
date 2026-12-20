/**
 * 排行榜弹窗：榜单页签（财富/段位/Elo/周胜率/赛季）、数据拉取与渲染、赛后星级更新。
 */
import { formatBeans, roomState, BEAN_ICON } from "./table-core.js";
import { dom } from "./dom-cache.js";
import { apiRequest } from "./api.js";
import { escapeHtmlBasic, safeColorOrGray } from "./table-render.js";
import { refreshAccountBeans, renderAuthState } from "./auth.js";

export var GAME_SHORT_NAMES = {
  xiangqi: "\u8C61\u68CB",
  gomoku: "\u4E94\u5B50\u68CB",
  go: "\u56F4\u68CB",
  chess: "\u56FD\u8C61",
  banqi: "\u6697\u68CB",
  junqi: "\u519B\u68CB",
  junqi_std: "\u519B\u68CB\u7ECF\u5178",
  ddz: "\u6597\u5730\u4E3B",
};

export function leaderboardMeta(e) {
  let t = e.split(":")[1] || "",
    u = GAME_SHORT_NAMES[t] || t;
  return e.startsWith("elo:")
    ? {
        title: `${u}\u6BB5\u4F4D\u699C`,
        sub: "\u7EC8\u8EAB Elo \xB7 \u6309\u68CB\u529B\u6392\u540D \xB7 \u6253\u6EE1 1 \u5C40\u4E0A\u699C",
      }
    : e.startsWith("selo:")
      ? {
          title: `${u}\u8D5B\u5B63\u699C`,
          sub: "\u672C\u5B63 Elo \xB7 \u6BCF\u5B63\u6309\u7EC8\u8EAB\u5206\u8F6F\u91CD\u7F6E\uFF08\u4FDD\u7559\u4E00\u534A\u4F18\u52BF\uFF09",
        }
      : e.startsWith("week:")
        ? {
            title: `${u}\u5468\u80DC\u7387\u699C`,
            sub: "\u672C\u5468\u771F\u4EBA\u5C40\u80DC\u7387\uFF08\u81F3\u5C11 5 \u5C40\u4E0A\u699C\uFF09\xB7 \u6BCF\u5468\u4E00 0 \u70B9\u91CD\u7F6E",
          }
        : e === "stars"
          ? {
              title: "\u6597\u5730\u4E3B\u6BB5\u4F4D\u699C",
              sub: "\u7EC8\u8EAB\u661F\uFF1A\u8D62 +1\u2605 \u8F93 \u22121\u2605 \xB7 \u4E0D\u4F1A\u6E05\u96F6",
            }
          : e === "season"
            ? {
                title: "\u8D5B\u5B63\u661F\u699C",
                sub: "\u6BCF\u5B63\u6E05\u96F6 \xB7 \u8D62 +1\u2605 \u8F93 \u22121\u2605 \xB7 \u6309\u6BB5\u4F4D\u53D1\u5B9A\u7EA7\u661F",
              }
            : {
                title: "\u8D22\u5BCC\u699C",
                sub: "\u6309\u6B22\u4E50\u8C46\u6392\u540D \xB7 \u6BB5\u4F4D\u4E0E\u80DC\u7387\u4E3A\u672C\u8D5B\u5B63\u6570\u636E",
              };
}

export async function openLeaderboard(e) {
  typeof e == "string" && e && (roomState.lbTab = e);
  let t = roomState.lbTab || "beans",
    u = t.startsWith("selo:")
      ? "selo"
      : t.startsWith("elo:")
        ? "elo"
        : t.startsWith("week:")
          ? "week"
          : t;
  if (
    (dom.lbTabs &&
      [...dom.lbTabs.querySelectorAll("[data-lb]")].forEach((a) =>
        a.classList.toggle("active", a.dataset.lb === t),
      ),
    dom.lbSubTabs)
  )
    if (u === "elo" || u === "week" || u === "selo") {
      let a = t.split(":")[1];
      ((dom.lbSubTabs.hidden = false),
        (dom.lbSubTabs.innerHTML = `
        <button class="lb-tab${u === "elo" ? " active" : ""}" type="button" data-lb="elo:${a}">\u603B\u5206\u699C</button>
        <button class="lb-tab${u === "selo" ? " active" : ""}" type="button" data-lb="selo:${a}">\u8D5B\u5B63</button>
        <button class="lb-tab${u === "week" ? " active" : ""}" type="button" data-lb="week:${a}">\u5468\u80DC\u7387</button>`));
    } else dom.lbSubTabs.hidden = true;
  ((dom.lbList.innerHTML =
    '<div class="hist-empty">\u52A0\u8F7D\u4E2D\u2026</div>'),
    dom.lbOverlay.classList.add("show"),
    (dom.lbOverlay.hidden = false),
    (dom.lbOverlay.style.display = ""));
  let n = document.getElementById("lb-me");
  n && (n.hidden = true);
  try {
    let a = await apiRequest("/leaderboard", {
        token: roomState.session ? roomState.session.token : void 0,
        tab: t,
      }),
      i = leaderboardMeta(t),
      l = document.getElementById("rankTitle"),
      s = document.getElementById("rankSub");
    if (
      (l &&
        (l.textContent = `${i.title} \xB7 \u5171 ${a.total ?? a.items.length} \u4EBA`),
      s)
    ) {
      let p = a.season;
      s.textContent =
        (u === "season" || u === "selo") && p
          ? `${p.label} \xB7 \u5269 ${p.daysLeft} \u5929 \xB7 ${i.sub}`
          : i.sub;
    }
    if (n)
      if (a.me) {
        let p = a.me;
        if (u === "elo" || u === "selo")
          n.innerHTML = `
            <b>\u6211\u7684\u6392\u540D #${p.pos}</b>
            <span class="lb-me__name">${escapeHtmlBasic(p.name)}</span>
            <span class="lb-rank" style="color:${safeColorOrGray(p.tierColor)}">${escapeHtmlBasic(p.tierName)}</span>
            <span class="lb-elo">${p.rating}\u5206</span>
            <span class="lb-wl">${p.wins}\u80DC${p.losses}\u8D1F${p.games - p.wins - p.losses > 0 ? `${p.games - p.wins - p.losses}\u548C` : ""}</span>`;
        else if (u === "week")
          n.innerHTML = `
            <b>\u6211\u7684\u6392\u540D #${p.pos}</b>
            <span class="lb-me__name">${escapeHtmlBasic(p.name)}</span>
            <span class="lb-elo">\u80DC\u7387 ${p.rate}%</span>
            <span class="lb-wl">${p.win}\u80DC/${p.games}\u5C40</span>`;
        else if (u === "season") {
          let m = (p.titles || [])
            .map((h) => `<span class="lb-title">${escapeHtmlBasic(h)}</span>`)
            .join("");
          n.innerHTML = `
            <b>\u6211\u7684\u6392\u540D #${p.pos}</b>
            <span class="lb-me__name">${escapeHtmlBasic(p.name)}</span>
            <span class="lb-rank" style="color:${safeColorOrGray(p.rankColor)}">${escapeHtmlBasic(p.rankName)} ${p.seasonStars}\u2605</span>
            ${p.granted ? `<span class="lb-seed" title="\u6309\u4E0A\u8D5B\u5B63\u5386\u53F2\u6BB5\u4F4D\u53D1\u653E\u7684\u5B9A\u7EA7\u661F">\u5B9A\u7EA7 +${p.granted}\u2605</span>` : ""}
            <span class="lb-wl">${p.wins}\u80DC${p.losses}\u8D1F</span>
            ${m}`;
        } else {
          let m = p.games
            ? `${Math.round((p.wins / p.games) * 100)}%`
            : "\u2014";
          n.innerHTML = `
            <b>\u6211\u7684\u6392\u540D #${p.pos}</b>
            <span class="lb-me__name">${escapeHtmlBasic(p.name)}</span>
            <span class="lb-rank" style="color:${safeColorOrGray(p.rankColor)}">${escapeHtmlBasic(p.rankName)} ${p.stars}\u2605</span>
            <span class="lb-rate">\u80DC\u7387 ${m}</span>
            <span class="lb-beans">${BEAN_ICON} ${formatBeans(p.beans)}</span>`;
        }
        n.hidden = false;
      } else
        roomState.session &&
          ((n.innerHTML =
            '<span class="lb-me__none">\u8FD8\u6CA1\u6709\u4F60\u7684\u6392\u540D\u2014\u2014\u6253\u4E00\u5C40\u5C31\u6709\u5566</span>'),
          (n.hidden = false));
    if (((dom.lbList.innerHTML = ""), !a.items.length)) {
      dom.lbList.innerHTML =
        '<div class="hist-empty">\u8FD8\u6CA1\u6709\u4E0A\u699C\u73A9\u5BB6\uFF0C\u5FEB\u6765\u62A2\u7B2C\u4E00\uFF01</div>';
      return;
    }
    let o = ["\u{1F947}", "\u{1F948}", "\u{1F949}"];
    for (let p = 0; p < a.items.length; p++) {
      let m = a.items[p],
        h = a.me && p === a.me.pos - 1,
        f = document.createElement("div");
      f.className = "hist-row lb-row" + (h ? " lb-row--me" : "");
      let F = p < 3 ? o[p] : `#${p + 1}`;
      if (u === "elo" || u === "selo") {
        let g = m.games - m.wins - m.losses;
        f.innerHTML = `
          <span class="lb-no">${F}</span>
          <span class="lb-name">${escapeHtmlBasic(m.name)}${h ? "\uFF08\u6211\uFF09" : ""}</span>
          <span class="lb-rank" style="color:${safeColorOrGray(m.tierColor)}">${escapeHtmlBasic(m.tierName)}</span>
          <span class="lb-elo">${m.rating}\u5206</span>
          <span class="lb-wl">${m.wins}\u80DC${m.losses}\u8D1F${g > 0 ? `${g}\u548C` : ""}</span>`;
      } else if (u === "week")
        f.innerHTML = `
          <span class="lb-no">${F}</span>
          <span class="lb-name">${escapeHtmlBasic(m.name)}${h ? "\uFF08\u6211\uFF09" : ""}</span>
          <span class="lb-elo">\u80DC\u7387 ${m.rate}%</span>
          <span class="lb-wl">${m.win}\u80DC/${m.games}\u5C40</span>`;
      else if (u === "season")
        f.innerHTML = `
          <span class="lb-no">${F}</span>
          <span class="lb-name">${escapeHtmlBasic(m.name)}${h ? "\uFF08\u6211\uFF09" : ""}</span>
          <span class="lb-rank" style="color:${safeColorOrGray(m.rankColor)}">${escapeHtmlBasic(m.rankName)}</span>
          <span class="lb-elo">${m.seasonStars}\u2605</span>
          <span class="lb-wl">${m.wins}\u80DC${m.losses}\u8D1F</span>`;
      else {
        let g = m.games ? `${Math.round((m.wins / m.games) * 100)}%` : "\u2014";
        f.innerHTML = `
          <span class="lb-no">${F}</span>
          <span class="lb-name">${escapeHtmlBasic(m.name)}${h ? "\uFF08\u6211\uFF09" : ""}</span>
          <span class="lb-rank" style="color:${safeColorOrGray(m.rankColor)}">${escapeHtmlBasic(m.rankName)} ${m.stars}\u2605</span>
          <span class="lb-rate">\u80DC\u7387 ${g}</span>
          <span class="lb-beans">${BEAN_ICON} ${formatBeans(m.beans)}</span>`;
      }
      dom.lbList.appendChild(f);
    }
    if (a.me && a.me.pos > 20) {
      let p = dom.lbList.children[a.me.pos - 1];
      p &&
        setTimeout(() => {
          try {
            p.scrollIntoView({ block: "center" });
          } catch {}
        }, 60);
    }
  } catch (a) {
    dom.lbList.innerHTML = `<div class="hist-empty">${escapeHtmlBasic(a.message)}</div>`;
  }
}

export async function updatePostGameStars(e) {
  if (!roomState.session) return;
  dom.resRank.textContent = "";
  let t = roomState.stars;
  await refreshAccountBeans();
  let u = roomState.rankInfo;
  if (u && roomState.stars != null && t != null && roomState.stars !== t) {
    let n = roomState.stars - t;
    dom.resRank.innerHTML = `<span style="color:${safeColorOrGray(u.color)}">${escapeHtmlBasic(u.name)} ${roomState.stars}\u2605</span><span class="${n > 0 ? "pos" : "neg"}" style="margin-left:8px">${n > 0 ? `+${n}\u2605 \u5347\u661F\uFF01` : `${n}\u2605`}</span>`;
  }
  renderAuthState();
}
