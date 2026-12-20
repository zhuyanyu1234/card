/**
 * 牌桌主渲染（renderTable）、记牌器/结算面板/聊天/出牌按钮与提示交互。
 */
import {
  formatBeans,
  toast,
  PHASE_ACTION_NAMES,
  playFx,
  PHASE_NAMES,
  roomState,
  BEAN_ICON,
} from "./table-core.js";
import {
  renderGdBanner,
  renderMultiplierRows,
  autoSelectGdCard,
  renderWaitingHint,
  teamName,
  renderSeats,
  stopGdAutoTimer,
  GD_RANK_NAMES,
  renderPhaseActions,
  gdPlayLabel,
  getSeatLayout,
  renderGdTribute,
  renderGdNextLine,
  levelLabel,
} from "./table-seats.js";
import { dom } from "./dom-cache.js";
import {
  canPickInPhase,
  renderMyHand,
  layoutPlayedCards,
} from "./table-hand.js";
import { normalizeCardId, createCardEl, sortCardsAsc } from "../core/cards.js";
import {
  levelToRank,
  nextLevelRank,
  sortGdCards,
  checkGdWildPlay,
} from "../games/guandan.js";
import { loadLuckData, estimateHandStrength, pushLuckData } from "./luck.js";
import { playSfx } from "./audio.js";
import { updatePostGameStars } from "./leaderboard.js";
import { evaluateDdzCombo, checkWildPlay, DDZ_TYPES } from "../games/ddz.js";
import { PDK_TYPES, evaluatePdkCombo } from "../games/pdk.js";
import { evaluateVariantCombo } from "../games/ddz-variants.js";
import { resetRematchButton } from "./events-room.js";
import { sendRoom } from "./room-connection.js";

export function renderTable() {
  let e = roomState.view,
    t = getSeatLayout();
  if (!e) {
    ((dom.tbPhase.textContent = "\u7B49\u5F85\u73A9\u5BB6"),
      (dom.tbMult.textContent = "\u500D\u6570 1"),
      (dom.start.style.display = roomState.mySeat >= 0 ? "" : "none"),
      (dom.play.disabled = true),
      (dom.pass.disabled = true),
      (dom.hint.disabled = true),
      (dom.clear.disabled = true),
      (dom.play.textContent = "\u51FA\u724C"),
      (dom.ming.style.display = "none"),
      dom.multPanel.classList.remove("show"),
      (dom.bottomLabel.textContent = ""),
      renderGdBanner(null),
      renderGdTribute(null),
      stopGdAutoTimer(),
      (roomState.gdCountdownGameId = null),
      dom.gdNextLine && (dom.gdNextLine.hidden = true),
      renderSeats(t),
      renderWaitingHint());
    return;
  }
  ((dom.start.style.display = "none"),
    (dom.tbPhase.textContent = PHASE_NAMES[e.phase] || e.phase),
    (dom.tbMult.textContent = `\u500D\u6570 ${e.multiplier}`),
    (dom.tbBase.textContent = `\u5E95\u5206 ${e.base ?? 1}`),
    roomState.roomMeta &&
      (dom.tbRoomType.textContent = roomState.roomMeta.name));
  let u = e.gameType === "pdk",
    n = e.gameType === "2v2",
    a = e.gameType === "gd";
  ((dom.myRole.textContent = a
    ? `\u63BC\u86CB \xB7 \u6253${levelLabel(e.level)}`
    : u
      ? "\u8DD1\u5F97\u5FEB"
      : n
        ? "2V2 \u7EC4\u961F"
        : e.myRole === "landlord"
          ? "\u5730\u4E3B"
          : e.myRole === "farmer"
            ? "\u519C\u6C11"
            : "\u2014"),
    dom.myRole.classList.toggle(
      "is-landlord",
      !u && !n && !a && e.myRole === "landlord",
    ));
  let i = roomState.seated.find((f) => f.seat === e.mySeat);
  ((dom.beansMe.innerHTML = i
    ? `${BEAN_ICON} ${formatBeans(i.beans)}`
    : "\u2014"),
    dom.trustee &&
      ((dom.trustee.textContent =
        i && i.trustee ? "\u53D6\u6D88\u6258\u7BA1" : "\u6258\u7BA1"),
      dom.trustee.classList.toggle("active-trustee", !!(i && i.trustee))),
    e.mingFactorNow > 0 && !e.iMinged
      ? ((dom.ming.style.display = ""),
        (dom.mingFactor.textContent = String(e.mingFactorNow)))
      : (dom.ming.style.display = "none"),
    renderSeats(t),
    renderMultiplierRows(e));
  let l = e.gameType === "pdk",
    s = n || a;
  if (
    (dom.bottomRow && (dom.bottomRow.style.display = l || s ? "none" : ""),
    (dom.bottomCards.style.display = l || s ? "none" : ""),
    (dom.bottomLabel.textContent = e.bottomLabel
      ? `\uFF08${e.bottomLabel} \xD7${e.bottomMultiplier}\uFF09`
      : ""),
    (dom.bottomCards.innerHTML = ""),
    e.bottomCards && e.bottomCards.length)
  )
    for (let f of sortCardsAsc(e.bottomCards)) {
      let F = createCardEl(f, {
        small: true,
        wild: e.wildValue,
        wild2: e.wildValue2,
      });
      (F.classList.add("card--static"), dom.bottomCards.appendChild(F));
    }
  else if (!l && !s) {
    let f = e.gameType === "ddz4" ? 8 : 3;
    for (let F = 0; F < f; F++) {
      let g = document.createElement("div");
      ((g.className = "card card--small card--static card--back"),
        dom.bottomCards.appendChild(g));
    }
  }
  if (n && e.teammateSeat != null && e.teammateSeat >= 0) {
    let f =
      roomState.seated.find((g) => g.seat === e.teammateSeat)?.name ||
      `\u5EA7\u4F4D${e.teammateSeat + 1}`;
    ((dom.teammateBox.style.display = ""),
      (dom.teammateBox.innerHTML = `<span class="teammate__label">\u{1F91D} \u961F\u53CB ${escapeHtmlBasic(f)}\uFF08${(e.teammateHand || []).length} \u5F20\uFF09</span>`));
    let F = document.createElement("div");
    F.className = "teammate__cards";
    for (let g of sortCardsAsc(e.teammateHand || [])) {
      let E = createCardEl(g, { small: true });
      (E.classList.add("card--static", "card--tiny"), F.appendChild(E));
    }
    dom.teammateBox.appendChild(F);
  } else
    ((dom.teammateBox.style.display = "none"),
      (dom.teammateBox.innerHTML = ""));
  if (
    ((dom.playedLeft.innerHTML = ""),
    (dom.playedRight.innerHTML = ""),
    (dom.playedMe.innerHTML = ""),
    (dom.lastplay.innerHTML = ""),
    e.lastPlay && e.lastPlay.cards && e.lastPlay.cards.length)
  ) {
    let f = e.mySeat,
      F =
        e.lastPlay.seat === f
          ? dom.playedMe
          : e.lastPlay.seat === t.left?.seat
            ? dom.playedLeft
            : e.lastPlay.seat === t.right?.seat
              ? dom.playedRight
              : dom.lastplay,
      g = a
        ? sortGdCards(e.lastPlay.cards, e.level)
        : sortCardsAsc(e.lastPlay.cards);
    for (let E of g) {
      let y = createCardEl(
        E,
        a
          ? { small: true, wildIds: e.wildIds }
          : { small: true, wild: e.wildValue, wild2: e.wildValue2 },
      );
      (y.classList.add("card--static"), F.appendChild(y));
    }
  } else if (e.phase === "playing" && e.newRound) {
    let f = document.createElement("span");
    ((f.className = "pass-tag"),
      (f.textContent = "\u65B0\u7684\u4E00\u8F6E"),
      dom.lastplay.appendChild(f));
  }
  (layoutPlayedCards(dom.playedLeft),
    layoutPlayedCards(dom.playedRight),
    layoutPlayedCards(dom.playedMe),
    renderGdBanner(e),
    renderGdTribute(e),
    a && autoSelectGdCard(e),
    renderCardCounter(),
    renderMyHand());
  let o = e.phase === "playing" && e.currentSeat === e.mySeat,
    p = canPickInPhase(e);
  dom.play.disabled = !o;
  let m = u || a;
  ((dom.pass.disabled = !o || (m ? !e.canPass : !e.prevCombo)),
    (dom.pass.title =
      m && o && !e.canPass
        ? a
          ? "\u9996\u51FA\u6216\u63A5\u98CE\uFF1A\u5FC5\u987B\u51FA\u724C"
          : "\u6709\u5927\u5FC5\u51FA\uFF1A\u80FD\u538B\u8FC7\u4E0A\u5BB6\u5C31\u5FC5\u987B\u51FA\u724C"
        : ""),
    (dom.hint.disabled = !o),
    (dom.clear.disabled = !o && !p),
    p &&
      ((dom.play.textContent = "\u51FA\u724C"), (dom.clear.disabled = false)),
    startTurnTimer(),
    renderPhaseActions(e));
  let h = roomState.gameMode === "ddz4" ? 25 : 17;
  if (
    (e.phase === "calling" || e.phase === "bidding") &&
    (e.myHand || []).length === h
  ) {
    (roomState.strengthAtDeal == null &&
      (roomState.strengthAtDeal = estimateHandStrength(e.myHand)),
      (dom.strengthChip.style.display = ""));
    let f = roomState.strengthAtDeal;
    ((dom.strengthChip.textContent = `\u{1F0CF} \u724C\u529B ${f}`),
      (dom.strengthChip.style.color =
        f >= 60 ? "#ff9a4d" : f >= 35 ? "#ffd35c" : "#9fb0a6"));
  } else dom.strengthChip.style.display = "none";
  if (e.phase === "settled" && e.scoreDelta) {
    if (
      (e.spring &&
        !roomState.springFired &&
        ((roomState.springFired = true), playFx("spring"), playSfx("spring")),
      !roomState.resultSoundFired && (roomState.resultSoundFired = true))
    ) {
      let f = isMyWin(e);
      (playSfx(f ? "win" : "lose"), updatePostGameStars(e));
    }
    roomState.resultDismissed || showResultOverlay(e);
  } else
    (dom.resOverlay.classList.remove("show"),
      (roomState.resultDismissed = false),
      (roomState.springFired = false),
      (roomState.resultSoundFired = false),
      stopGdAutoTimer(),
      (roomState.gdCountdownGameId = null),
      dom.gdNextLine && (dom.gdNextLine.hidden = true));
}

export function seatName(e) {
  return e === roomState.mySeat
    ? "\u6211"
    : roomState.seated.find((t) => t.seat === e)?.name ||
        `\u5EA7\u4F4D${e + 1}`;
}

export function isMyWin(e) {
  return e.gameType === "pdk"
    ? e.winnerSeat === e.mySeat
    : e.gameType === "ddz4" || e.gameType === "2v2" || e.gameType === "gd"
      ? (e.beansDelta && e.beansDelta[e.mySeat] != null
          ? e.beansDelta[e.mySeat]
          : e.scoreDelta
            ? (e.scoreDelta[e.mySeat] ?? 0)
            : 0) > 0
      : (e.myRole === "landlord" && e.winnerSeat === e.landlord) ||
        (e.myRole === "farmer" && e.winnerSeat !== e.landlord);
}

export var DDZ_COMBO_NAMES = {
    [DDZ_TYPES.INVALID]: "\u724C\u578B\u4E0D\u5408\u6CD5",
    [DDZ_TYPES.SINGLE]: "\u5355\u5F20",
    [DDZ_TYPES.PAIR]: "\u5BF9\u5B50",
    [DDZ_TYPES.TRIPLE]: "\u4E09\u5F20",
    [DDZ_TYPES.TRIPLE_ONE]: "\u4E09\u5E26\u4E00",
    [DDZ_TYPES.TRIPLE_TWO]: "\u4E09\u5E26\u4E8C",
    [DDZ_TYPES.STRAIGHT]: "\u987A\u5B50",
    [DDZ_TYPES.STRAIGHT_PAIR]: "\u8FDE\u5BF9",
    [DDZ_TYPES.PLANE]: "\u98DE\u673A",
    [DDZ_TYPES.PLANE_ONE]: "\u98DE\u673A\u5E26\u5355",
    [DDZ_TYPES.PLANE_TWO]: "\u98DE\u673A\u5E26\u5BF9",
    [DDZ_TYPES.FOUR_TWO]: "\u56DB\u5E26\u4E8C",
    [DDZ_TYPES.FOUR_TWO_PAIR]: "\u56DB\u5E26\u4E24\u5BF9",
    [DDZ_TYPES.BOMB]: "\u70B8\u5F39 \u{1F4A3}",
    [DDZ_TYPES.ROCKET]: "\u738B\u70B8 \u{1F451}",
  },
  PDK_COMBO_NAMES = {
    [PDK_TYPES.INVALID]: "\u724C\u578B\u4E0D\u5408\u6CD5",
    [PDK_TYPES.SINGLE]: "\u5355\u5F20",
    [PDK_TYPES.PAIR]: "\u5BF9\u5B50",
    [PDK_TYPES.TRIPLE]: "\u4E09\u5F20",
    [PDK_TYPES.TRIPLE_TWO]: "\u4E09\u5E26\u4E8C",
    [PDK_TYPES.STRAIGHT]: "\u987A\u5B50",
    [PDK_TYPES.STRAIGHT_PAIR]: "\u8FDE\u5BF9",
    [PDK_TYPES.PLANE]: "\u98DE\u673A",
    [PDK_TYPES.PLANE_TWO]: "\u98DE\u673A\u5E26\u7FC5",
    [PDK_TYPES.BOMB]: "\u70B8\u5F39 \u{1F4A3}",
  };

export function updatePlayLabel() {
  let e = roomState.view;
  if (!e) return;
  let t = [...roomState.selected];
  if (t.length === 0) {
    dom.play.textContent = "\u51FA\u724C";
    return;
  }
  if (e.gameType === "gd") {
    if (e.phase !== "playing") {
      dom.play.textContent = "\u51FA\u724C";
      return;
    }
    let n = checkGdWildPlay(t, e.prevCombo || null, e.level, e.wildIds);
    if (!n.ok) {
      dom.play.textContent = e.prevCombo
        ? "\u538B\u4E0D\u8FC7"
        : "\u4E0D\u5408\u6CD5";
      return;
    }
    dom.play.textContent = gdPlayLabel(n.combo);
    return;
  }
  if (e.phase === "swap3" || e.phase === "discard3" || e.phase === "discard4")
    return;
  if (e.gameType === "pdk") {
    let n = evaluatePdkCombo(t);
    dom.play.textContent = PDK_COMBO_NAMES[n.type] || "\u51FA\u724C";
    return;
  }
  if (e.gameType === "ddz4" || e.gameType === "2v2") {
    let n = evaluateVariantCombo(t, e.gameType),
      a = DDZ_COMBO_NAMES[n.type] || "\u51FA\u724C";
    (n.type === DDZ_TYPES.BOMB &&
      n.length > 4 &&
      (a = `${n.length}\u5F20\u70B8\u5F39 \u{1F4A3}`),
      n.type === DDZ_TYPES.ROCKET &&
        e.gameType === "2v2" &&
        (a =
          n.length === 4
            ? "\u56DB\u738B\u70B8 \u{1F451}"
            : `${n.length}\u738B\u70B8 \u{1F451}`),
      n.type === DDZ_TYPES.ROCKET &&
        e.gameType === "ddz4" &&
        (a = "\u5929\u5C0A \u{1F451}"),
      (dom.play.textContent = a));
    return;
  }
  if (e.wildValue != null) {
    let n = checkWildPlay(
      t,
      e.prevCombo || null,
      e.wildValue,
      e.wildValue2 ?? null,
    );
    if (!n.ok) {
      dom.play.textContent = "\u51FA\u724C";
      return;
    }
    let a = DDZ_COMBO_NAMES[n.combo.type] || "\u51FA\u724C";
    (n.combo.type === DDZ_TYPES.BOMB &&
      n.combo.length > 4 &&
      (a = `${n.combo.length}\u5F20\u70B8\u5F39 \u{1F4A3}`),
      (dom.play.textContent = a));
    return;
  }
  let u = evaluateDdzCombo(t);
  dom.play.textContent = DDZ_COMBO_NAMES[u.type] || "\u51FA\u724C";
}

export function startTurnTimer() {
  clearInterval(roomState.timerHandle);
  let e = roomState.view;
  if (!e || !roomState.turnDeadline || e.phase === "settled") {
    dom.timer.textContent = "";
    return;
  }
  let t = () => {
    let u = Math.max(0, Math.ceil((roomState.turnDeadline - Date.now()) / 1e3)),
      n =
        e.actionSeat >= 0
          ? roomState.seated.find((l) => l.seat === e.actionSeat)
          : null,
      a = e.actionSeat === e.mySeat,
      i = PHASE_ACTION_NAMES[e.phase] || "\u64CD\u4F5C";
    dom.timer.innerHTML = `${i} \u5012\u8BA1\u65F6 <b>${u}</b> \u79D2 ${a ? "\uFF08\u4F60\uFF09" : n ? escapeHtmlBasic(n.name) : ""}`;
  };
  (t(), (roomState.timerHandle = setInterval(t, 500)));
}

export function showResultOverlay(e) {
  e.gameId &&
    e.gameId !== roomState.lastResultGameId &&
    ((roomState.lastResultGameId = e.gameId), resetRematchButton());
  let t = e.gameType === "gd",
    u = isMyWin(e);
  (t && e.matchOver
    ? (dom.resTitle.textContent = u
        ? "\u8FC7A\uFF01\u672C\u573A\u83B7\u80DC"
        : "\u5BF9\u624B\u8FC7A \xB7 \u672C\u573A\u7ED3\u675F")
    : (dom.resTitle.textContent = u ? "\u80DC \u5229" : "\u5931 \u8D25"),
    (dom.resTitle.className = u ? "win" : "lose"));
  let n = [];
  if (t) {
    if (
      (n.push(
        `\u7B2C ${(e.dealNo || 0) + 1} \u526F \xB7 \u6253${levelLabel(e.level)}`,
      ),
      e.forfeited)
    ) {
      let l = (e.positions || []).findIndex(
        (s, o) => s === 4 && ((e.scoreDelta && e.scoreDelta[o]) || 0) < 0,
      );
      n.push(
        l >= 0
          ? `${seatName(l)} \u9003\u8DD1\u5224\u8D1F\uFF08\u22122\xD7 \u66FF\u5168\u961F\u4E70\u5355\uFF09`
          : "\u9003\u8DD1\u5224\u8D1F",
      );
    }
    (e.upgrade > 0 &&
      e.upgradeTeam >= 0 &&
      n.push(
        `${teamName(e, e.upgradeTeam)}\u5347${e.upgrade}\u7EA7${e.upgrade === 3 ? "\uFF08\u53CC\u4E0B\uFF09" : ""}`,
      ),
      e.passA && n.push("\u{1F3C6} \u8FC7A"),
      e.bombCount > 0 && n.push(`\u70B8\u5F39 \xD7${e.bombCount}`),
      n.push(`\u672C\u526F\u500D\u6570 ${e.finalMultiplier}`),
      e.matchOver &&
        n.push(
          "\u70B9\u300C\u518D\u6765\u4E00\u5C40\u300D\u91CD\u5F00\u4E00\u573A\uFF08\u7EA7\u6570\u5F52 2\uFF09",
        ));
  } else {
    (e.forfeited && n.push("\u9003\u8DD1\u5224\u8D1F"),
      e.spring &&
        n.push(
          e.gameType === "ddz4" && e.myRole === "landlord"
            ? "\u6625\u5929"
            : e.gameType === "ddz4"
              ? "\u53CD\u6625"
              : "\u6625\u5929",
        ),
      e.bombCount > 0 && n.push(`\u70B8\u5F39 \xD7${e.bombCount}`),
      n.push(`\u6E38\u620F\u500D\u6570 ${e.finalMultiplier}`));
  }
  ((dom.resSub.textContent = n.join(" \xB7 ")), (dom.resScores.innerHTML = ""));
  let a = [...roomState.seated].sort((l, s) => l.seat - s.seat);
  t &&
    e.positions &&
    (a = a.sort(
      (l, s) =>
        (e.positions[l.seat] || 9) - (e.positions[s.seat] || 9) ||
        l.seat - s.seat,
    ));
  for (let l of a) {
    let s = document.createElement("div");
    s.className = "score-row";
    let o =
        e.beansDelta && e.beansDelta[l.seat] != null
          ? e.beansDelta[l.seat]
          : null,
      p = o ?? e.scoreDelta[l.seat] ?? 0;
    let h = l.beans,
      f =
        t && e.teams
          ? ` <b style="opacity:.75">${e.mySeat >= 0 ? (e.teams[l.seat] === e.teams[e.mySeat] ? "\u961F\u53CB" : "\u5BF9\u624B") : e.teams[l.seat] === e.winTeam ? "\u80DC\u961F" : "\u8D1F\u961F"}</b>`
          : l.seat === e.landlord
            ? " <b>\u5730\u4E3B</b>"
            : e.gameType === "2v2" && e.teams
              ? ` <b style="opacity:.75">${e.mySeat >= 0 ? (e.teams[l.seat] === e.teams[e.mySeat] ? "\u961F\u53CB" : "\u5BF9\u624B") : e.teams[l.seat] === e.winTeam ? "\u80DC\u961F" : "\u8D1F\u961F"}</b>`
              : "",
      F = t && e.positions ? e.positions[l.seat] : 0,
      g = F
        ? `<b class="gd-rank gd-rank--${F}">${GD_RANK_NAMES[F] || ""}</b>`
        : "";
    ((s.innerHTML = `
      <span class="name">${g}${escapeHtmlBasic(l.name)}${f}${l.seat === e.mySeat ? "\uFF08\u6211\uFF09" : ""}</span>
      <span class="row-right">
        <span class="beans-mini">${BEAN_ICON} ${formatBeans(h)}</span>
        <span class="delta ${p >= 0 ? "pos" : "neg"}">${p >= 0 ? "+" : ""}${p}</span>
      </span>`),
      dom.resScores.appendChild(s));
  }
  ((dom.resBreakdown.innerHTML = renderResultBreakdown(e)),
    roomState.strengthAtDeal != null &&
      (pushLuckData(roomState.strengthAtDeal, u),
      (roomState.strengthAtDeal = null)));
  let i = loadLuckData();
  if (i.str.length) {
    let l = i.str.slice(-20),
      s = (l.reduce((f, F) => f + F, 0) / l.length).toFixed(1),
      o = (i.flags || []).slice(-i.str.length),
      p = o.length === i.str.length,
      m = i.str.length,
      h = p ? `${Math.round((o.filter(Boolean).length / m) * 100)}%` : "\u2014";
    dom.resLuck.textContent = `\u672C\u5C40\u724C\u529B ${i.str[i.str.length - 1]} \xB7 \u6700\u8FD1 ${l.length} \u5C40\u5E73\u5747\u724C\u529B ${s} \xB7 ${m} \u5C40\u80DC\u7387 ${h}`;
  }
  (t
    ? e.matchOver
      ? (stopGdAutoTimer(),
        dom.gdNextLine && (dom.gdNextLine.hidden = true),
        dom.again && (dom.again.style.display = ""))
      : (dom.again && (dom.again.style.display = "none"), renderGdNextLine(e))
    : (dom.again && (dom.again.style.display = ""),
      dom.gdNextLine && (dom.gdNextLine.hidden = true)),
    dom.resOverlay.classList.add("show"));
}

export function renderResultBreakdown(e) {
  if (e.gameType === "gd") {
    let l = [];
    if (e.upgrade > 0 && e.upgradeTeam >= 0) {
      let m = (e.levels && e.levels[e.upgradeTeam]) || 2,
        h = m;
      for (let f = 0; f < e.upgrade; f++) h = nextLevelRank(h);
      l.push(
        `<span class="mb-item">${teamName(e, e.upgradeTeam)}\u5347\u7EA7 \xD7${e.upgrade}${e.upgrade === 3 ? "\uFF08\u53CC\u4E0B\uFF09" : ""} \xB7 \u6253${levelLabel(m)}\u2192\u6253${levelLabel(h)}</span>`,
      );
    }
    e.bombMultiplier > 1 &&
      l.push(
        `<span class="mb-item">\u70B8\u5F39 \xD7${e.bombMultiplier}\uFF08${e.bombCount || 0} \u4E2A\uFF0C\u6BCF\u4E2A \xD72\uFF09</span>`,
      );
    let s = `\u672C\u526F\u500D\u6570 <b>${e.finalMultiplier}</b> \xB7 \u5E95\u5206 <b>${e.base}</b>`,
      o = `\u4E24\u961F\u7EA7\u6570\uFF1A${teamName(e, 0)} \u6253${levelLabel((e.levels && e.levels[0]) || 2)} / ${teamName(e, 1)} \u6253${levelLabel((e.levels && e.levels[1]) || 2)}`,
      p = e.matchOver
        ? " \xB7 \u{1F3C6} \u5DF2\u8FC7A\uFF0C\u672C\u573A\u7ED3\u675F"
        : e.forfeited
          ? " \xB7 \u9003\u8DD1\u8005 \u22122\xD7 \u66FF\u5168\u961F\u4E70\u5355\uFF0C\u5BF9\u624B\u5347 1 \u7EA7"
          : "";
    return `<div class="mb-head">${s}</div><div class="mb-items">${l.join("") || '<span class="mb-item">\u65E0\u7FFB\u500D</span>'}</div><div class="mb-dbl">${o}${p}</div>`;
  }
  let t = [],
    u = (l, s) => {
      s && s !== 1 && t.push(`<span class="mb-item">${l} \xD7${s}</span>`);
    };
  (u("\u62A2\u5730\u4E3B", e.grabMultiplier),
    u("\u660E\u724C", e.mingMultiplier),
    u("\u5E95\u724C", e.bottomMultiplier),
    u("\u70B8\u5F39", e.bombMultiplier),
    u("\u6625\u5929", e.spring ? 2 : 1));
  let n = e.doubleChoices || [],
    a = `\u6E38\u620F\u500D\u6570 <b>${e.finalMultiplier}</b> \xB7 \u5E95\u5206 <b>${e.base}</b>`,
    i = n.some((l) => l > 1)
      ? `\u52A0\u500D\u7CFB\u6570\uFF1A${n.map((l, s) => `${s === e.mySeat ? "\u6211" : escapeHtmlBasic(seatName(s))} \xD7${l}`).join(" / ")}`
      : "\u65E0\u4EBA\u52A0\u500D";
  return `<div class="mb-head">${a}</div><div class="mb-items">${t.join("") || '<span class="mb-item">\u65E0\u7FFB\u500D</span>'}</div><div class="mb-dbl">${i}</div>`;
}

export function escapeHtmlBasic(e) {
  return String(e).replace(
    /[&<>"']/g,
    (t) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        t
      ],
  );
}

export function safeColorOrGray(e) {
  return /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(String(e || ""))
    ? String(e)
    : "#888";
}

export function appendChatMessage(e, t) {
  let u = document.createElement("div");
  for (
    u.textContent = `${e}\uFF1A${t}`, dom.chatLog.appendChild(u);
    dom.chatLog.children.length > 3;
  )
    dom.chatLog.removeChild(dom.chatLog.firstChild);
  playSfx("msg");
}

export var COUNTER_RANKS = [
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
  "A",
  "2",
];

export function renderCardCounter() {
  let e = dom.counter,
    t = roomState.view;
  if (roomState.counterOff) {
    e.style.display = "none";
    return;
  }
  if (!t || (t.phase !== "playing" && t.phase !== "settled")) {
    e.style.display = "none";
    return;
  }
  e.style.display = "";
  let u = /* @__PURE__ */ new Map(),
    n = /* @__PURE__ */ new Set(),
    a = (g) => {
      for (let E of g || []) {
        if (n.has(E)) continue;
        n.add(E);
        let y = normalizeCardId(E),
          C = y === 52 ? 16 : y === 53 ? 17 : Math.floor(y / 4) + 3;
        u.set(C, (u.get(C) || 0) + 1);
      }
    };
  (a(t.myHand),
    a(t.playedCards),
    a(t.bottomCards),
    t.gameType === "gd" &&
      a(((t.tribute && t.tribute.public) || []).map((g) => g.card)));
  let i = t.gameType === "pdk",
    l = t.gameType === "gd",
    s = t.gameType === "ddz4" || t.gameType === "2v2" || l,
    o = t.gameType === "2v2" ? 6 : 3,
    p = (g) =>
      i
        ? g === 15
          ? 1
          : g === 14
            ? 3
            : 4
        : s
          ? g >= 16
            ? 2
            : 8
          : g >= 16
            ? 1
            : 4,
    m = (g) => p(g) - (u.get(g) || 0);
  e.innerHTML = "";
  let h = document.createElement("div");
  ((h.className = "counter__title"),
    (h.textContent = l
      ? `\u8BB0\u724C\u5668 \xB7 \u6253${levelLabel(t.level)}`
      : t.wildValue != null
        ? `\u8BB0\u724C\u5668 \u{1F0CF}${COUNTER_RANKS[t.wildValue - 3] || "\u765E"}`
        : "\u8BB0\u724C\u5668"),
    e.appendChild(h));
  let f = document.createElement("div");
  f.className = "counter__grid";
  let F = l ? levelToRank(t.level) : -1;
  for (let g = o; g <= 15; g++) {
    let E = document.createElement("span");
    ((E.className =
      "counter__cell" +
      (m(g) === 0 ? " counter__cell--out" : "") +
      (g === F ? " counter__cell--gdlevel" : "")),
      (E.textContent = `${COUNTER_RANKS[g - 3]}:${m(g)}`),
      f.appendChild(E));
  }
  if (!i)
    for (let [g, E] of [
      [16, "\u5C0F\u738B"],
      [17, "\u5927\u738B"],
    ]) {
      let y = document.createElement("span");
      ((y.className =
        "counter__cell" + (m(g) === 0 ? " counter__cell--out" : "")),
        (y.textContent = `${E}:${m(g)}`),
        f.appendChild(y));
    }
  (e.appendChild(f),
    e.__aligned || ((e.scrollLeft = e.scrollWidth), (e.__aligned = true)),
    e.__fadeHooked ||
      ((e.__fadeHooked = true),
      e.addEventListener("scroll", updateCounterFade, { passive: true }),
      window.addEventListener("resize", updateCounterFade, { passive: true })),
    updateCounterFade());
}

export function updateCounterFade() {
  let e = dom.counter;
  if (!e || e.style.display === "none") return;
  let t = e.scrollWidth - e.clientWidth;
  (e.classList.toggle("fade-l", t > 2 && e.scrollLeft > 2),
    e.classList.toggle("fade-r", t > 2 && e.scrollLeft < t - 2));
}

export function playSelectedCards() {
  if (roomState.dealing) return;
  let e = [...roomState.selected];
  if (e.length === 0)
    return toast("\u8BF7\u5148\u9009\u62E9\u8981\u51FA\u7684\u724C");
  (sendRoom({ t: "play", cards: e }), (roomState.hints = []));
}

export function showNextHint() {
  if (!roomState.hints.length)
    return toast(
      "\u6CA1\u6709\u80FD\u538B\u8FC7\u7684\u724C\uFF0C\u53EA\u80FD\u4E0D\u51FA",
      "info",
    );
  let e = roomState.hints[roomState.lastHintIndex % roomState.hints.length];
  (roomState.lastHintIndex++,
    (roomState.selected = new Set(e.cards)),
    renderMyHand(),
    updatePlayLabel());
}
