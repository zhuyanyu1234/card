/**
 * 每日签到浮窗：展示 1~7 天连签奖励阶梯、当前连签进度与断签规则，并支持在浮窗内直接领取。
 */
import { roomState } from "./table-core.js";
import { apiRequest } from "./api.js";
import { claimSignin } from "./auth.js";
import { setLoginVisible } from "./bootstrap.js";

var DEFAULT_REWARDS = [1000, 1200, 1400, 1600, 1800, 2000, 2200],
  guestState = function () {
    return {
      guest: true,
      signed: false,
      currentStreak: 0,
      nextStreak: 1,
      todayAmount: DEFAULT_REWARDS[0],
      cycleDay: 1,
      rewards: DEFAULT_REWARDS,
      error: false,
    };
  },
  state = guestState();

function byId(e) {
  return document.getElementById(e);
}

function fmtBeans(e) {
  return Number(e || 0).toLocaleString("zh-CN");
}

function setOpen(e) {
  var t = byId("checkinOverlay");
  !t ||
    (e
      ? ((t.hidden = !1), (t.style.display = "flex"))
      : ((t.hidden = !0), (t.style.display = "none")));
}

export function closeCheckinModal() {
  setOpen(!1);
}

async function loadState() {
  if (!roomState.session) return guestState();
  try {
    let e = await apiRequest("/beans/signin/status", {
      token: roomState.session.token,
    });
    return {
      guest: !1,
      signed: !!e.signed,
      currentStreak: Math.max(0, Number(e.currentStreak) || 0),
      nextStreak: Math.max(1, Number(e.nextStreak) || 1),
      todayAmount: Number(e.todayAmount) || DEFAULT_REWARDS[0],
      cycleDay: Math.min(7, Math.max(1, Number(e.cycleDay) || 1)),
      rewards:
        Array.isArray(e.rewards) && e.rewards.length >= 7
          ? e.rewards.slice(0, 7).map(Number)
          : DEFAULT_REWARDS,
      error: !1,
    };
  } catch (e) {
    let t = guestState();
    return ((t.guest = !1), (t.error = !0), t);
  }
}

export async function renderCheckinModal() {
  var e = await loadState();
  state = e;
  let t = byId("checkinStreak"),
    u = byId("checkinDays"),
    n = byId("checkinClaimBtn"),
    a = byId("checkinNote");
  if (
    (t &&
      (t.innerHTML = e.guest
        ? "登录后即可签到，<b>连续签到</b>每天多领 200 欢乐豆"
        : e.signed
          ? "已连续签到 <b>" +
            e.currentStreak +
            "</b> 天，今天已领 <b>" +
            fmtBeans(e.todayAmount) +
            "</b> 欢乐豆"
          : e.currentStreak > 0
            ? "已连签 <b>" +
              e.currentStreak +
              "</b> 天，今天签到是第 <b>" +
              e.nextStreak +
              "</b> 天"
            : "今天签到从<b>第 1 天</b>开始，连签越久领得越多"),
    u)
  ) {
    let i = e.signed ? e.cycleDay : e.cycleDay - 1;
    u.innerHTML = e.rewards
      .map((s, o) => {
        let l = o + 1,
          c = l <= i,
          d = l === e.cycleDay && !e.signed,
          f = e.signed && l === e.cycleDay,
          g =
            "chk-day" +
            (c || f ? " is-done" : "") +
            (d ? " is-today" : "") +
            (f ? " is-signed" : ""),
          p = f ? "已领 ✓" : d ? "今天" : c ? "已领" : l === 7 ? "封顶" : "待领";
        return (
          '<div class="' +
          g +
          '"><small>第' +
          l +
          "天</small><b>" +
          fmtBeans(s) +
          "</b><small>" +
          p +
          "</small></div>"
        );
      })
      .join("");
  }
  n &&
    ((n.dataset.busy = ""),
    e.guest
      ? ((n.disabled = !1),
        (n.textContent = "登录后签到"),
        (n.dataset.action = "login"))
      : e.signed
        ? ((n.disabled = !0),
          (n.textContent = "今日已签到 ✓"),
          (n.dataset.action = ""))
        : ((n.disabled = !1),
          (n.textContent = "领取今日 " + fmtBeans(e.todayAmount) + " 欢乐豆"),
          (n.dataset.action = "claim")));
  a &&
    (a.textContent = e.error
      ? "签到状态读取失败，点击下方按钮重试"
      : e.signed
        ? "明天记得回来，连续签到奖励更高"
        : "第 7 天起每日 2,200 欢乐豆封顶 · 断签后从第 1 天重新计算");
}

async function onClaimClick() {
  let e = byId("checkinClaimBtn");
  !e ||
    e.dataset.busy ||
    (state.guest
      ? (closeCheckinModal(), setLoginVisible(!0))
      : state.signed ||
        ((e.dataset.busy = "1"),
        (e.disabled = !0),
        (e.textContent = "领取中…"),
        await claimSignin().finally(function () {
          delete e.dataset.busy;
        }),
        await renderCheckinModal()));
}

export async function openCheckinModal() {
  var e = byId("checkinOverlay");
  if (e) {
    setOpen(!0);
    let t = byId("checkinClaimBtn");
    t &&
      !t.dataset.bound &&
      ((t.dataset.bound = "1"),
      t.addEventListener("click", onClaimClick));
    await renderCheckinModal();
  }
}
