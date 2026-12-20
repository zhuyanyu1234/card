/**
 * 牌桌座位与阶段 UI：座位布局/头像/明牌揭示、掼蛋级牌横幅与进贡面板、操作栏（叫/抢/加倍/弃牌）、倍数明细。
 */
import { formatBeans, DOUBLE_NAMES, toast, roomState, BEAN_ICON } from "./table-core.js";
import { tableEl, dom } from "./dom-cache.js";
import { seatName, escapeHtmlBasic } from "./table-render.js";
import {
  createCardEl,
  sortCardsAsc,
  cardRankText,
  cardSuitText,
} from "../core/cards.js";
import {
  levelToRank,
  isWildId,
  GD_ACE,
  gdRankOfCard,
  gdPowerOfCard,
  GD_RETURN_MAX,
  GD_TYPES,
} from "../games/guandan.js";
import { sendRoom } from "./room-connection.js";

export function getSeatCount() {
  let e = roomState.gameMode;
  return e === "ddz4" ||
    e === "2v2" ||
    e === "gd" ||
    (roomState.view && roomState.view.gameType === "gd")
    ? 4
    : 3;
}

export function getSeatLayout() {
  let e = roomState.mySeat;
  if (e < 0) return { left: null, right: null, top: null };
  let t = {};
  for (let u of roomState.seated) t[u.seat] = u;
  return getSeatCount() === 4
    ? {
        right: t[(e + 1) % 4] || null,
        top: t[(e + 2) % 4] || null,
        left: t[(e + 3) % 4] || null,
      }
    : {
        right: t[(e + 1) % 3] || null,
        left: t[(e + 2) % 3] || null,
        top: null,
      };
}

export function renderWaitingHint() {
  if (roomState.view) return;
  (clearInterval(roomState.timerHandle), (roomState.timerHandle = null));
  let e = roomState.seated.length,
    t = getSeatCount();
  if (e >= t) {
    dom.timer.textContent = "";
    return;
  }
  let u = roomState.seated.map((a) => a.name).join("\u3001"),
    n =
      e === 1 && t > 1
        ? roomState.session
          ? "\u3000\xB7\u3000<b>\u4EBA\u673A\u5C40</b>\uFF1A\u8865\u673A\u5668\u4EBA\u540E\u8F93\u8D62\u90FD\u7ED3\u7B97\u6B22\u4E50\u8C46\uFF08\u6BCF\u65E5\u4E0A\u9650 10 \u4E07\uFF09"
          : "\u3000\xB7\u3000\u5F53\u524D\u672A\u767B\u5F55\uFF1A\u4EBA\u673A\u5C40\u53EA\u8BB0\u5206\uFF0C\u4E0D\u7ED3\u7B97\u6B22\u4E50\u8C46"
        : "";
  dom.timer.innerHTML =
    e === 0
      ? "\u6B63\u5728\u52A0\u5165\u623F\u95F4\u2026"
      : `\u5DF2\u8FDB\u5165\u623F\u95F4\uFF1A<b>${e}</b>/${t} \u4EBA\uFF08${escapeHtmlBasic(u)}\uFF09\uFF0C\u8FD8\u9700 <b>${t - e}</b> \u4EBA\u5F00\u5C40\uFF0C\u6216\u70B9\u53F3\u4E0A\u89D2\u300C\u8865\u673A\u5668\u4EBA\u5F00\u5C40\u300D\u76F4\u63A5\u5F00\u59CB${n}`;
}

export var AVATAR_SVG =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 20c1.1-3.6 3.9-5.4 7.2-5.4s6.1 1.8 7.2 5.4"/></svg>',
  LANDLORD_SVG =
    '<svg viewBox="0 0 24 24" width="22" height="18" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M5 15.5c.3-4.2 2.6-7.5 7-7.5s6.7 3.3 7 7.5z" fill="#f3b34a" stroke="#8e5a12" stroke-width="1.2"/><path d="M3.6 15.5h16.8v2.6H3.6z" fill="#d1791f" stroke="#8e5a12" stroke-width="1.2"/><circle cx="12" cy="6" r="1.7" fill="#e05252" stroke="#8e5a12" stroke-width="1"/><path d="M12 7.4v2" stroke="#8e5a12" stroke-width="1.2"/></svg>';

export function setSeatAvatar(e, t, u) {
  let a = e && e.querySelector(".seat__avatar");
  a &&
    (u || (t && /机器人/.test(t))
      ? (a.classList.add("bot"),
        (a.style.position = ""),
        (a.innerHTML = "\u{1F916}"))
      : (a.classList.remove("bot"),
        (a.style.position = ""),
        (a.innerHTML = AVATAR_SVG)));
}

export function renderSeatRevealCards(e, t, u) {
  let n = e.querySelector(".seat__reveal");
  if (
    (n ||
      ((n = document.createElement("div")),
      (n.className = "seat__reveal"),
      e.appendChild(n)),
    (n.innerHTML = ""),
    !t || !t.length)
  ) {
    n.style.display = "none";
    return;
  }
  n.style.display = "";
  for (let a of sortCardsAsc(t)) {
    let i = createCardEl(a, {
      small: true,
      wild: u,
      wild2: roomState.view && roomState.view.wildValue2,
    });
    (i.classList.add("card--static", "card--tiny"), n.appendChild(i));
  }
}

export var GD_RANK_NAMES = {
    1: "\u5934\u6E38",
    2: "\u4E8C\u6E38",
    3: "\u4E09\u6E38",
    4: "\u672B\u6E38",
  },
  GD_TYPE_LABELS = {
    [GD_TYPES.INVALID]: "\u724C\u578B\u4E0D\u5408\u6CD5",
    [GD_TYPES.SINGLE]: "\u5355\u5F20",
    [GD_TYPES.PAIR]: "\u5BF9\u5B50",
    [GD_TYPES.TRIPLE]: "\u4E09\u5F20",
    [GD_TYPES.TRIPLE_TWO]: "\u4E09\u5E26\u4E8C",
    [GD_TYPES.STRAIGHT]: "\u987A\u5B50",
    [GD_TYPES.PAIR_SEQ]: "\u8FDE\u5BF9",
    [GD_TYPES.PLATE]: "\u94A2\u677F",
    [GD_TYPES.BOMB]: "\u70B8\u5F39 \u{1F4A3}",
    [GD_TYPES.FLUSH]: "\u540C\u82B1\u987A \u{1F30A}",
    [GD_TYPES.ROCKET]: "\u5929\u738B\u70B8 \u{1F451}",
  };

export function levelLabel(e) {
  return e === 2
    ? "2"
    : e <= 10
      ? String(e)
      : { 11: "J", 12: "Q", 13: "K", 14: "A" }[e] || String(e);
}

export function teamName(e, t) {
  return e && e.mySeat >= 0 && e.myTeam != null
    ? t === e.myTeam
      ? "\u6211\u65B9"
      : "\u5BF9\u65B9"
    : `\u961F${t + 1}`;
}

export function cardFullLabel(e) {
  let t = cardRankText(e);
  return t === "BJ"
    ? "\u5C0F\u738B"
    : t === "RJ"
      ? "\u5927\u738B"
      : `${cardSuitText(e)}${t}`;
}

export function gdRankOf(e, t) {
  if (!e || e.gameType !== "gd") return 0;
  if (e.positions && e.positions[t]) return e.positions[t];
  let u = (e.finishOrder || []).indexOf(t);
  return u >= 0 ? u + 1 : 0;
}

export function gdLargestTributeCard(e) {
  let t = null;
  for (let u of e.myHand || [])
    isWildId(u, e.wildIds) ||
      ((t === null || gdPowerOfCard(u, e.level) > gdPowerOfCard(t, e.level)) &&
        (t = u));
  return t;
}

export function checkGdReturnCard(e, t) {
  return t == null
    ? { ok: false, reason: "\u8BF7\u5148\u9009\u4E00\u5F20\u724C" }
    : t % 54 >= 52
      ? { ok: false, reason: "\u5927\u5C0F\u738B\u4E0D\u53EF\u8FD8\u8D21" }
      : gdRankOfCard(t) <= GD_RETURN_MAX
        ? { ok: true }
        : (e.myHand || []).some(
              (u) => u % 54 < 52 && gdRankOfCard(u) <= GD_RETURN_MAX,
            )
          ? {
              ok: false,
              reason: `\u8FD8\u8D21\u53EA\u80FD\u8FD8\u70B9\u6570 \u2264${GD_RETURN_MAX} \u7684\u724C`,
            }
          : { ok: true };
}

export function gdPlayLabel(e) {
  return e
    ? e.type === GD_TYPES.BOMB
      ? `${e.length}\u5F20\u70B8\u5F39 \u{1F4A3}`
      : GD_TYPE_LABELS[e.type] || "\u51FA\u724C"
    : "\u51FA\u724C";
}

export function autoSelectGdCard(e) {
  if (!e || e.gameType !== "gd") return;
  let t =
      (e.phase === "tribute" || e.phase === "return") &&
      e.actionSeat === e.mySeat,
    u = `${e.gameId}:${e.phase}:${e.dealNo}:${e.actionSeat}`;
  if (!t) {
    ((e.phase === "tribute" || e.phase === "return") &&
      roomState.selected.size &&
      roomState.selected.clear(),
      (roomState.gdPickSig = u));
    return;
  }
  if (roomState.gdPickSig === u) return;
  roomState.gdPickSig = u;
  let n = null;
  if (e.phase === "tribute") n = gdLargestTributeCard(e);
  else {
    let a = e.myHand || [],
      i = a
        .filter((l) => l % 54 < 52 && gdRankOfCard(l) <= GD_RETURN_MAX)
        .sort((l, s) => gdRankOfCard(l) - gdRankOfCard(s) || l - s);
    n = i.length
      ? i[0]
      : a
          .filter((l) => l % 54 < 52)
          .sort((l, s) => gdRankOfCard(l) - gdRankOfCard(s) || l - s)[0];
  }
  roomState.selected =
    n != null ? /* @__PURE__ */ new Set([n]) : /* @__PURE__ */ new Set();
}

export function computeGdNextTribute(e) {
  if (e.nextTribute && Array.isArray(e.nextTribute.payers))
    return e.nextTribute;
  if (!e.positions || e.winnerSeat == null || e.winnerSeat < 0 || !e.teams)
    return null;
  let t = e.winnerSeat,
    u = [0, 1, 2, 3].find((a) => a !== t && e.teams[a] === e.teams[t]);
  if (u == null) return null;
  let n = [0, 1, 2, 3]
    .filter((a) => e.teams[a] !== e.teams[t])
    .sort((a, i) => e.positions[i] - e.positions[a]);
  return e.positions[u] === 2
    ? { mode: "double", payers: [n[0], n[1]], receivers: [t, u] }
    : { mode: "single", payers: [n[0]], receivers: [t] };
}

export function stopGdAutoTimer() {
  roomState.gdNextTimer &&
    (clearInterval(roomState.gdNextTimer), (roomState.gdNextTimer = null));
}

export function renderGdNextLine(e) {
  let t = dom.gdNextLine;
  if (!t) return;
  if (e.matchOver) {
    ((t.hidden = true), stopGdAutoTimer());
    return;
  }
  if (((t.hidden = false), roomState.gdCountdownGameId === e.gameId)) return;
  ((roomState.gdCountdownGameId = e.gameId),
    (roomState.gdNextAt = Date.now() + 6e3),
    stopGdAutoTimer());
  let u = computeGdNextTribute(e),
    n = u
      ? `\u4E0B\u4E00\u526F\u9884\u8BA1\uFF1A${u.payers.map((i) => seatName(i)).join("\u3001")} \u8FDB\u8D21\u7ED9 ${u.receivers.map((i) => seatName(i)).join("\u3001")}\uFF08\u6301\u53CC\u5927\u738B\u53EF\u6297\u8D21\uFF09`
      : "",
    a = () => {
      let i = Math.max(0, Math.ceil((roomState.gdNextAt - Date.now()) / 1e3));
      ((t.textContent =
        i > 0
          ? `\u23F3 \u4E0B\u4E00\u526F ${i} \u79D2\u540E\u81EA\u52A8\u5F00\u59CB${n ? " \xB7 " + n : ""}`
          : "\u6B63\u5728\u5F00\u59CB\u4E0B\u4E00\u526F\u2026"),
        i <= 0 && stopGdAutoTimer());
    };
  (a(), (roomState.gdNextTimer = setInterval(a, 250)));
}

export function renderGdBanner(e) {
  let t = dom.gdBanner;
  if (!t) return;
  if (!e || e.gameType !== "gd") {
    ((t.hidden = true), (t.innerHTML = ""));
    return;
  }
  t.hidden = false;
  let u = levelLabel(e.level),
    n = (p) => {
      let m = Math.max(0, Math.min(12, p - 2)),
        h = '<span class="gd-progress">';
      for (let f = 0; f < 13; f++) {
        let F = f < m ? "done" : f === m ? "cur" : "";
        h += `<i class="${F}"></i>`;
      }
      return h + "</span>";
    },
    a = e.myTeam,
    i = (p, m) => {
      let h = (e.levels && e.levels[p]) || 2;
      return `<span class="gd-team${p === a ? " gd-team--mine" : ""}">
      <b>${m}</b>${n(h)}<em>\u6253${levelLabel(h)}</em></span>`;
    },
    l = (levelToRank(e.level) - 3) * 4 + 2,
    s = [];
  (s.push(
    `<span class="gd-chip gd-chip--deal">\u7B2C ${(e.dealNo || 0) + 1} \u526F</span>`,
  ),
    s.push(
      `<span class="gd-chip gd-chip--level">\u672C\u5C40\u6253 <b>${u}</b></span>`,
    ),
    e.level === GD_ACE &&
      s.push(
        '<span class="gd-chip gd-chip--warn">\u6253A \xB7 \u987B\u53CC\u4E0B\u624D\u8FC7A</span>',
      ),
    e.tribute &&
      e.tribute.anti &&
      s.push(
        '<span class="gd-chip gd-chip--anti">\u{1F6E1} \u6297\u8D21 \xB7 \u514D\u8D21</span>',
      ),
    (t.innerHTML = `
    <div class="gd-banner__chips">${s.join("")}</div>
    <div class="gd-banner__teams">${i(0, teamName(e, 0))}${i(1, teamName(e, 1))}</div>
    <div class="gd-banner__wild" title="\u9022\u4EBA\u914D\uFF1A\u4E24\u5F20\u7EA2\u6843\u7EA7\u724C\u53EF\u5F53\u9664\u5927\u5C0F\u738B\u5916\u4EFB\u610F\u724C">
      <span class="gd-wild-label">\u9022\u4EBA\u914D</span><span class="gd-wild-card" data-card="${l}"></span>
    </div>`));
  let o = t.querySelector(".gd-wild-card");
  if (o) {
    let p = createCardEl(l, { small: true, wildIds: e.wildIds });
    (p.classList.add("card--static", "card--tiny"), o.replaceWith(p));
  }
}

export function renderGdTribute(e) {
  let t = dom.gdTribute;
  if (!t) return;
  if (!(
    e &&
    e.gameType === "gd" &&
    (e.phase === "tribute" || e.phase === "return")
  )) {
    ((t.hidden = true), (t.innerHTML = ""));
    return;
  }
  t.hidden = false;
  let u = e.tribute || {},
    n = u.plan,
    a = e.phase === "tribute",
    i = a ? u.picked && u.picked.tribute : u.picked && u.picked.ret,
    l = [];
  if (n && n.payers)
    for (let m = 0; m < n.payers.length; m++) {
      let h = n.payers[m],
        f = n.receivers[m],
        F = i && i[h] != null,
        g = e.actionSeat === h;
      l.push(`<div class="gd-tribute__row${g ? " acting" : ""}">
        <span class="gd-tribute__who">${escapeHtmlBasic(seatName(h))}</span>
        <span class="gd-tribute__arrow">${a ? "\u8D21 \u2192" : "\u8FD8 \u2192"}</span>
        <span class="gd-tribute__who">${escapeHtmlBasic(seatName(f))}</span>
        <span class="gd-tribute__state">${F ? "\u2713 \u5DF2\u4EA4" : g ? "\u8FDB\u884C\u4E2D\u2026" : "\u7B49\u5F85"}</span>
      </div>`);
    }
  let s = (u.public || [])
      .map((m) => {
        let h = document.createElement("div");
        h.className = "gd-tribute__pub";
        let f = createCardEl(m.card, { small: true, wildIds: e.wildIds });
        (f.classList.add("card--static"), h.appendChild(f));
        let F = document.createElement("span");
        return (
          (F.className = "gd-tribute__publab"),
          (F.textContent = `${seatName(m.seat)} ${m.kind === "tribute" ? "\u8D21" : "\u8FD8"}`),
          h.appendChild(F),
          h.outerHTML
        );
      })
      .join(""),
    o = e.actionSeat === e.mySeat,
    p = o
      ? a
        ? "\u8F6E\u5230\u4F60\u8FDB\u8D21\uFF1A\u9009\u624B\u4E2D\u6700\u5927\u7684\u5355\u5F20\uFF08\u9022\u4EBA\u914D\u9664\u5916\uFF09\uFF0C\u70B9\u4E0B\u65B9\u6309\u94AE\u63D0\u4EA4"
        : `\u8F6E\u5230\u4F60\u8FD8\u8D21\uFF1A\u9009\u4E00\u5F20\u70B9\u6570 \u2264${GD_RETURN_MAX} \u7684\u724C\uFF0C\u70B9\u4E0B\u65B9\u6309\u94AE\u63D0\u4EA4`
      : `\u7B49\u5F85 ${escapeHtmlBasic(seatName(e.actionSeat))} ${a ? "\u8FDB\u8D21" : "\u8FD8\u8D21"}\u2026`;
  t.innerHTML = `
    <div class="gd-tribute__title">${a ? "\u{1F381} \u8FDB\u8D21" : "\u21A9\uFE0F \u8FD8\u8D21"}${n && n.mode === "double" ? " \xB7 \u53CC\u4E0B" : ""}</div>
    <div class="gd-tribute__rows">${l.join("")}</div>
    ${s ? `<div class="gd-tribute__public">${s}</div>` : ""}
    <div class="gd-tribute__status${o ? " mine" : ""}">${p}</div>`;
}

export function renderSeatStatus(e, t, u, n) {
  let {
    nameEl: a,
    beansEl: i,
    doubleEl: l,
    mingEl: s,
    countEl: o,
    badgeEl: p,
    bubbleEl: m,
  } = u;
  if (!e) {
    ((a.textContent = "\u7B49\u5F85\u52A0\u5165"),
      (i.textContent = "\u2014"),
      (l.style.display = "none"),
      (s.style.display = "none"),
      (o.textContent = "\u2014"),
      (p.style.display = "none"),
      p.classList.remove("badge--rank"));
    let C = t.querySelector(".chip--team");
    (C && (C.style.display = "none"),
      m && m.classList.remove("show"),
      t.classList.add("empty"),
      t.classList.remove("offline", "turn"),
      setSeatAvatar(t, null, false),
      renderSeatRevealCards(t, null, null));
    return;
  }
  t.classList.remove("empty");
  let h = n && e.seat === n.mySeat,
    f = n && n.landlord >= 0 && e.seat === n.landlord;
  ((a.textContent = e.name),
    (i.innerHTML =
      e.beans == null
        ? `${BEAN_ICON} \u2014`
        : `${BEAN_ICON} ${formatBeans(e.beans)}${e.connected ? "" : " \xB7 \u79BB\u7EBF"}`),
    (o.textContent = n ? String(n.handCounts[e.seat] ?? 0) : "\u2014"),
    t.classList.toggle("offline", !e.connected),
    t.classList.toggle(
      "turn",
      !!n && n.actionSeat === e.seat && n.phase !== "settled",
    ),
    setSeatAvatar(t, e.name, e.isBot));
  let F = n && n.doubleChoices ? n.doubleChoices[e.seat] : 0;
  n && n.phase !== "doubling" && F > 1
    ? ((l.style.display = ""),
      (l.textContent = DOUBLE_NAMES[F] || "\u52A0\u500D"),
      l.classList.toggle("chip--super", F === 4))
    : (l.style.display = "none");
  let g = !!(n && n.ming && n.ming[e.seat]);
  ((s.style.display = g ? "" : "none"),
    n && n.revealed && n.revealed[e.seat] && !h
      ? renderSeatRevealCards(t, n.revealed[e.seat], n.wildValue)
      : renderSeatRevealCards(t, null, null));
  let E = n && n.gameType === "gd";
  if (E) {
    let C = gdRankOf(n, e.seat);
    (p.classList.toggle("badge--rank", !!C),
      (p.style.display = C ? "" : "none"),
      (p.innerHTML = ""),
      (p.textContent = C ? GD_RANK_NAMES[C] : ""));
  } else
    (p.classList.remove("badge--rank"),
      (p.style.display = f ? "" : "none"),
      (p.innerHTML = LANDLORD_SVG));
  let y = t.querySelector(".chip--team");
  if (!y) {
    ((y = document.createElement("span")), (y.className = "chip chip--team"));
    let C = t.querySelector(".seat__chips");
    C && C.appendChild(y);
  }
  if (E && n.teammateSeat != null) {
    let C = e.seat === n.teammateSeat;
    ((y.style.display = ""),
      (y.textContent = C ? "\u{1F91D} \u961F\u53CB" : "\u2694 \u5BF9\u624B"),
      y.classList.toggle("chip--team-mate", C));
  } else y.style.display = "none";
}

export function renderSeats(e) {
  let t = roomState.view,
    u = e || getSeatLayout(),
    { left: n, right: a, top: i } = u,
    l = getSeatCount() === 4;
  ((dom.seatTop.style.display = l ? "" : "none"),
    tableEl && tableEl.classList.toggle("table--four", l));
  let s = {
      nameEl: dom.nameLeft,
      beansEl: dom.beansLeft,
      doubleEl: dom.doubleLeft,
      mingEl: dom.mingLeft,
      countEl: dom.countLeft,
      badgeEl: dom.badgeLeft,
      bubbleEl: dom.bubbleLeft,
    },
    o = {
      nameEl: dom.nameRight,
      beansEl: dom.beansRight,
      doubleEl: dom.doubleRight,
      mingEl: dom.mingRight,
      countEl: dom.countRight,
      badgeEl: dom.badgeRight,
      bubbleEl: dom.bubbleRight,
    },
    p = {
      nameEl: dom.nameTop,
      beansEl: dom.beansTop,
      doubleEl: dom.doubleTop,
      mingEl: dom.mingTop,
      countEl: dom.countTop,
      badgeEl: dom.badgeTop,
      bubbleEl: dom.bubbleTop,
    };
  (renderSeatStatus(n, dom.seatLeft, s, t),
    renderSeatStatus(a, dom.seatRight, o, t),
    renderSeatStatus(i, dom.seatTop, p, t));
  let m = t && t.mySeat;
  if (t && t.gameType === "gd") {
    let h = gdRankOf(t, m);
    (dom.badgeMe.classList.toggle("badge--rank", !!h),
      (dom.badgeMe.style.display = h ? "" : "none"),
      (dom.badgeMe.innerHTML = ""),
      (dom.badgeMe.textContent = h ? GD_RANK_NAMES[h] : ""));
  } else {
    let h = t && t.landlord >= 0 && m === t.landlord;
    (dom.badgeMe.classList.remove("badge--rank"),
      (dom.badgeMe.style.display = h ? "" : "none"),
      h && (dom.badgeMe.innerHTML = LANDLORD_SVG));
  }
  renderSeatBubbles(t, e);
}

export function renderSeatBubbles(e, t) {
  let u = t || getSeatLayout(),
    n = roomState.mySeat,
    a = (s) =>
      s === n
        ? dom.bubbleMe
        : s === u.left?.seat
          ? dom.bubbleLeft
          : s === u.right?.seat
            ? dom.bubbleRight
            : s === u.top?.seat
              ? dom.bubbleTop
              : null,
    i = (s, o) => {
      s &&
        (o
          ? ((s.textContent = o), s.classList.add("show"))
          : s.classList.remove("show"));
    };
  if (
    (i(dom.bubbleLeft, ""),
    i(dom.bubbleRight, ""),
    i(dom.bubbleTop, ""),
    i(dom.bubbleMe, ""),
    !e)
  )
    return;
  let l = getSeatCount() === 4;
  if (l && e.phase === "bidding" && e.bidHistory) {
    let s = e.bidHistory[e.bidHistory.length - 1];
    if (
      (s &&
        i(a(s.seat), s.score > 0 ? `\u53EB ${s.score} \u5206` : "\u4E0D\u53EB"),
      e.bidSeat >= 0 && e.bidSeat !== n)
    ) {
      let o = a(e.bidSeat);
      o && !o.classList.contains("show") && i(o, "\u601D\u8003\u4E2D\u2026");
    }
  }
  if (!l && (e.phase === "calling" || e.phase === "grabbing")) {
    let s = (e.callHistory || [])[e.callHistory.length - 1];
    s && i(a(s.seat), s.call ? "\u53EB\u5730\u4E3B" : "\u4E0D\u53EB");
    let o = (e.grabHistory || [])[e.grabHistory.length - 1];
    o && i(a(o.seat), o.grab ? "\u62A2\u5730\u4E3B" : "\u4E0D\u62A2");
    let p = e.phase === "calling" ? e.callSeat : e.grabSeat;
    if (p >= 0 && p !== n) {
      let m = a(p);
      m && !m.classList.contains("show") && i(m, "\u601D\u8003\u4E2D\u2026");
    }
  }
  if (e.phase === "doubling" && e.doubleChoices) {
    let s = getSeatCount();
    for (let o = 0; o < s; o++) {
      let p = e.doubleChoices[o];
      p >= 1 && i(a(o), DOUBLE_NAMES[p] || "\u52A0\u500D");
    }
  }
  if (e.phase === "swap3" && e.swapPicked)
    for (let s = 0; s < 3; s++)
      e.swapPicked[s] && i(a(s), "\u5DF2\u9009\u597D");
  if (e.phase === "discard3" && e.discardPicked)
    for (let s = 0; s < 3; s++)
      e.discardPicked[s] && i(a(s), "\u5DF2\u5F03\u724C");
  if (e.phase === "discard4" && e.discardPicked)
    for (let s = 0; s < 4; s++)
      e.discardPicked[s] && i(a(s), "\u5DF2\u5F03\u724C");
}

export function renderPhaseActions(e) {
  let t = dom.phaseBar,
    u = [],
    n = "";
  if (e.phase === "calling" && e.callSeat === e.mySeat) {
    let a = (e.callHistory || [])
      .map((i) => `${seatName(i.seat)}${i.call ? "\u53EB" : "\u4E0D\u53EB"}`)
      .join(" \xB7 ");
    ((n = a
      ? `\u5DF2\u53EB\u8FC7\uFF1A${a}`
      : "\u8F6E\u5230\u4F60\u53EB\u5730\u4E3B"),
      (u = [
        {
          label: "\u4E0D\u53EB",
          cls: "act-btn act-btn--no",
          msg: { t: "call", call: false },
        },
        {
          label: "\u53EB\u5730\u4E3B",
          cls: "act-btn act-btn--yes",
          msg: { t: "call", call: true },
        },
      ]));
  } else if (e.canGrab) {
    let a = (e.grabHistory || [])
      .map((i) => `${seatName(i.seat)}${i.grab ? "\u62A2" : "\u4E0D\u62A2"}`)
      .join(" \xB7 ");
    ((n = a
      ? `\u5DF2\u62A2\u8FC7\uFF1A${a}`
      : `${seatName(e.landlordCandidate)} \u53EB\u4E86\u5730\u4E3B`),
      (u = [
        {
          label: "\u4E0D\u62A2",
          cls: "act-btn act-btn--no",
          msg: { t: "grab", grab: false },
        },
        {
          label: "\u62A2\u5730\u4E3B",
          cls: "act-btn act-btn--yes",
          msg: { t: "grab", grab: true },
        },
      ]));
  } else if (e.phase === "doubling" && e.doubleDone && !e.doubleDone[e.mySeat])
    ((n = `\u6E38\u620F\u500D\u6570 ${e.multiplier}\uFF0C\u52A0\u500D\u4F1A\u540C\u65F6\u653E\u5927\u8F93\u8D62`),
      (u = [
        {
          label: "\u4E0D\u52A0\u500D",
          cls: "act-btn act-btn--no",
          msg: { t: "double", factor: 1 },
        },
        {
          label: "\u52A0\u500D \xD72",
          cls: "act-btn act-btn--mid",
          msg: { t: "double", factor: 2 },
        },
        {
          label: "\u8D85\u7EA7\u52A0\u500D \xD74",
          cls: "act-btn act-btn--yes",
          msg: { t: "double", factor: 4 },
        },
      ]));
  else if (e.phase === "swap3" && e.swapPicked && !e.swapPicked[e.mySeat])
    ((n = `\u6362\u4E09\u5F20\uFF1A\u5728\u624B\u724C\u4E2D\u9009 3 \u5F20\u6362\u51FA\uFF08\u5DF2\u9009 ${roomState.selected.size}/3\uFF09\uFF0C\u4EA4\u9F50\u540E\u968F\u673A\u4E92\u6362`),
      (u = [
        {
          label: `\u786E\u5B9A\u6362\u724C\uFF08${roomState.selected.size}/3\uFF09`,
          cls: "act-btn act-btn--yes",
          msg: { t: "swap3", cards: [...roomState.selected] },
          need: "swap3",
        },
      ]));
  else if (
    e.phase === "discard3" &&
    e.discardPicked &&
    !e.discardPicked[e.mySeat]
  )
    ((n = `\u5F03\u4E09\u5F20\uFF1A\u9009 0~3 \u5F20\u5F03\u6389\uFF08\u5F03 J/Q/K/A \xD72 \xB7 2 \xD73 \xB7 \u738B \xD74\uFF09\uFF0C\u5DF2\u9009 ${roomState.selected.size} \u5F20`),
      (u = [
        {
          label: `\u786E\u5B9A\u5F03\u724C\uFF08${roomState.selected.size}\uFF09`,
          cls: "act-btn act-btn--yes",
          msg: { t: "discard3", cards: [...roomState.selected] },
          need: "discard3",
        },
      ]));
  else if (e.phase === "bidding" && e.bidSeat === e.mySeat) {
    let a = (e.bidHistory || [])
      .map(
        (l) =>
          `${seatName(l.seat)}${l.score > 0 ? ` \u53EB${l.score}\u5206` : " \u4E0D\u53EB"}`,
      )
      .join(" \xB7 ");
    n = a
      ? `\u5DF2\u53EB\u5206\uFF1A${a}`
      : "\u8F6E\u5230\u4F60\u53EB\u5206\uFF08\u53EB 3 \u5206\u76F4\u63A5\u6210\u4E3A\u5730\u4E3B\uFF09";
    let i = (e.highestBid && e.highestBid.score) || 0;
    u = [
      {
        label: "\u4E0D\u53EB",
        cls: "act-btn act-btn--no",
        msg: { t: "bid", score: 0 },
      },
      ...(i < 1
        ? [
            {
              label: "1 \u5206",
              cls: "act-btn act-btn--mid",
              msg: { t: "bid", score: 1 },
            },
          ]
        : []),
      ...(i < 2
        ? [
            {
              label: "2 \u5206",
              cls: "act-btn act-btn--mid",
              msg: { t: "bid", score: 2 },
            },
          ]
        : []),
      ...(i < 3
        ? [
            {
              label: "3 \u5206",
              cls: "act-btn act-btn--yes",
              msg: { t: "bid", score: 3 },
            },
          ]
        : []),
    ];
  } else if (
    e.phase === "discard4" &&
    e.discardPicked &&
    !e.discardPicked[e.mySeat]
  )
    ((n =
      "2V2 \u5F03\u724C\uFF1A\u53EF\u9009 1 \u5F20\u5F03\u6389\uFF08\u4E5F\u53EF\u4EE5\u4E0D\u5F03\uFF09\uFF0C\u5DF2\u9009 0/1 \u5F20"),
      (u = [
        {
          label: "\u4E0D\u5F03",
          cls: "act-btn act-btn--no",
          msg: { t: "discard4", cards: [] },
        },
        {
          label: `\u786E\u5B9A\u5F03\u724C\uFF08${roomState.selected.size}\uFF09`,
          cls: "act-btn act-btn--yes",
          msg: { t: "discard4", cards: [...roomState.selected] },
          need: "one",
        },
      ]));
  else if (
    e.gameType === "gd" &&
    (e.phase === "tribute" || e.phase === "return") &&
    e.actionSeat === e.mySeat
  ) {
    let a = e.phase === "tribute",
      i = [...roomState.selected][0],
      l = e.tribute && e.tribute.plan,
      s = "";
    if (l && l.payers) {
      let p = a ? l.payers.indexOf(e.mySeat) : l.receivers.indexOf(e.mySeat),
        m = a ? l.receivers[p] : l.payers[p];
      s = m != null ? seatName(m) : "";
    }
    let o = i != null ? `\uFF08${cardFullLabel(i)}\uFF09` : "";
    ((n = a
      ? `\u8FDB\u8D21\u7ED9 ${s}\uFF1A\u5FC5\u987B\u8D21\u624B\u4E2D\u6700\u5927\u7684\u5355\u5F20\uFF0C\u7EA2\u6843\u7EA7\u724C\uFF08\u9022\u4EBA\u914D\uFF09\u4E0D\u53C2\u4E0E`
      : `\u8FD8\u8D21\u7ED9 ${s}\uFF1A\u70B9\u6570 \u2264${GD_RETURN_MAX} \u7684\u975E\u738B\u724C\uFF08\u624B\u4E2D\u65E0 \u226410 \u65F6\u53EF\u8FD8\u4EFB\u610F\u975E\u738B\u724C\uFF09`),
      (u = [
        {
          label: `${a ? "\u8FDB\u8D21" : "\u8FD8\u8D21"}${o}`,
          cls: "act-btn act-btn--yes",
          gdSubmit: a ? "tribute" : "return",
        },
      ]));
  }
  if (!u.length) {
    (t.classList.remove("show"), (t.innerHTML = ""));
    return;
  }
  if (((t.innerHTML = ""), n)) {
    let a = document.createElement("span");
    ((a.className = "phase-actions__tip"),
      (a.textContent = n),
      t.appendChild(a));
  }
  for (let a of u) {
    let i = document.createElement("button");
    ((i.className = a.cls),
      (i.textContent = a.label),
      i.addEventListener("click", () => {
        if (a.gdSubmit) {
          let l = roomState.view;
          if (!l || l.actionSeat !== l.mySeat) return;
          let s = [...roomState.selected][0];
          if (s == null)
            return toast(
              "\u8BF7\u5148\u5728\u624B\u724C\u4E2D\u9009\u4E00\u5F20\u724C",
            );
          if (a.gdSubmit === "tribute") {
            let o = gdLargestTributeCard(l);
            if (s !== o)
              return toast(
                `\u8FDB\u8D21\u5FC5\u987B\u8D21\u624B\u4E2D\u6700\u5927\u7684\u5355\u5F20${o != null ? `\uFF08${cardFullLabel(o)}\uFF09` : ""}\uFF0C\u9022\u4EBA\u914D\u4E0D\u53C2\u4E0E`,
              );
          } else {
            let o = checkGdReturnCard(l, s);
            if (!o.ok) return toast(o.reason);
          }
          ((i.disabled = true),
            sendRoom({
              t: a.gdSubmit === "tribute" ? "tribute" : "greturn",
              card: s,
            }),
            roomState.selected.clear(),
            t.classList.remove("show"),
            (t.innerHTML = ""));
          return;
        }
        if (a.need === "swap3" && roomState.selected.size !== 3)
          return toast(
            `\u6362\u4E09\u5F20\u9700\u8981\u6070\u597D\u9009 3 \u5F20\uFF0C\u5F53\u524D ${roomState.selected.size} \u5F20`,
          );
        if (a.need === "one" && roomState.selected.size > 1)
          return toast("2V2 \u5F03\u724C\u6700\u591A\u9009 1 \u5F20");
        (sendRoom(a.msg),
          roomState.selected.clear(),
          t.classList.remove("show"),
          (t.innerHTML = ""));
      }),
      t.appendChild(i));
  }
  t.classList.add("show");
}

export function renderMultiplierRows(e) {
  if (!e) {
    dom.multRows.innerHTML = "";
    return;
  }
  let t = [],
    u = (n, a, i) => {
      !a ||
        a === 1 ||
        t.push(
          `<div class="mult-row"><span>${n}</span><b>\xD7${a}</b>${i ? `<i>${i}</i>` : ""}</div>`,
        );
    };
  if (e.gameType === "gd") {
    (u(
      "\u70B8\u5F39",
      e.bombMultiplier,
      e.bombCount ? `${e.bombCount} \u4E2A\uFF08\u6BCF\u4E2A \xD72\uFF09` : "",
    ),
      e.phase === "settled" &&
        u("\u5347\u7EA7", e.upgrade, e.upgrade === 3 ? "\u53CC\u4E0B" : ""),
      t.length ||
        t.push(
          '<div class="mult-row mult-row--empty">\u5C1A\u65E0\u7FFB\u500D</div>',
        ),
      t.push(
        `<div class="mult-row mult-row--total"><span>\u672C\u526F\u500D\u6570</span><b>${e.finalMultiplier || e.multiplier}</b></div>`,
      ),
      (dom.multRows.innerHTML = t.join("")));
    return;
  }
  (u(
    "\u62A2\u5730\u4E3B",
    e.grabMultiplier,
    e.grabHistory ? `${e.grabHistory.filter((n) => n.grab).length} \u6B21` : "",
  ),
    u("\u660E\u724C", e.mingMultiplier, "\u53D6\u6700\u5927\u4E0D\u53E0\u52A0"),
    u(
      "\u5F03\u724C",
      e.preMultiplier && e.preMultiplier > 1 ? e.preMultiplier : null,
      "\u5F03\u4E09\u5F20",
    ),
    u(
      "\u5E95\u724C",
      e.bottomMultiplier,
      e.bottomLabel ? escapeHtmlBasic(e.bottomLabel) : "",
    ),
    u(
      "\u70B8\u5F39",
      e.bombMultiplier,
      e.bombCount ? `${e.bombCount} \u4E2A` : "",
    ),
    u("\u6625\u5929", e.spring ? 2 : 1, ""),
    t.length ||
      t.push(
        '<div class="mult-row mult-row--empty">\u5C1A\u65E0\u7FFB\u500D</div>',
      ),
    t.push(
      `<div class="mult-row mult-row--total"><span>\u6E38\u620F\u500D\u6570</span><b>${e.finalMultiplier || e.multiplier}</b></div>`,
    ),
    (dom.multRows.innerHTML = t.join("")));
}
