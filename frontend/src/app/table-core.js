/**
 * 牌桌全局状态（roomState）、横幅特效、toast、阶段/加倍文案与欢乐豆格式化。
 */
import { getEl, dom } from "./dom-cache.js";
import { randomFloat } from "../core/utils.js";

export var roomState = {
    ws: null,
    mySeat: -1,
    view: null,
    seated: [],
    selected: /* @__PURE__ */ new Set(),
    turnDeadline: 0,
    timerHandle: null,
    roomId: "",
    name: "",
    lastHintIndex: 0,
    hints: [],
    resultDismissed: false,
    iWantRematch: false,
    lastResultGameId: null,
    reconnectAttempts: 0,
    intentionalClose: false,
    mode: "custom",
    autoStartPending: false,
    session: null,
    beans: null,
    stars: null,
    rankInfo: null,
    rooms: [],
    roomType: "novice",
    pickedGame: "ddz",
    hiddenRoom: 0,
    botDifficulty: "hard",
    gameMode: "ddz",
    preMode: "none",
    wildCount: 0,
    roomMeta: null,
    matchTimer: null,
    matchGen: 0,
    matchQueued: false,
    connGen: 0,
    dealTimers: [],
    lastPlaySig: "",
    gdPickSig: "",
    gdCountdownGameId: null,
    gdNextAt: 0,
    gdNextTimer: null,
    everSynced: false,
    springFired: false,
    actionSoundFired: "",
    resultSoundFired: false,
    strengthAtDeal: null,
    matchPollJoinNeeded: true,
    serverId: "cf",
    lbTab: "beans",
    myRoom: null,
    friendsData: null,
    dm: { peer: "", name: "", timer: 0, sig: "" },
    inviteSeen: {},
  },
  fxClearTimer = 0,
  fxShakeTimer = 0;

export function playFx(e) {
  let t = document.getElementById("fx-layer");
  if (!t) return;
  let u = {
    bomb: { text: "\u{1F4A3} \u70B8\u5F39\uFF01", cls: "fx-bomb" },
    rocket: { text: "\u{1F451} \u738B\u70B8\uFF01\uFF01", cls: "fx-rocket" },
    gdrocket: {
      text: "\u{1F451} \u5929\u738B\u70B8\uFF01\uFF01",
      cls: "fx-rocket",
    },
    gdflush: { text: "\u{1F30A} \u540C\u82B1\u987A\uFF01", cls: "fx-bomb" },
    spring: { text: "\u{1F338} \u6625\u5929 \xD72", cls: "fx-spring" },
    grab: { text: "\u2694\uFE0F \u62A2\u5730\u4E3B\uFF01", cls: "fx-grab" },
    superx: {
      text: "\u{1F4A5} \u8D85\u7EA7\u52A0\u500D\uFF01",
      cls: "fx-grab",
    },
  }[e];
  if (!u) return;
  (clearTimeout(fxClearTimer), (t.innerHTML = ""));
  let n = document.createElement("div");
  ((n.className = `fx-flash ${u.cls}`), t.appendChild(n));
  let a = document.createElement("div");
  ((a.className = `fx-bigtext ${u.cls}`),
    (a.textContent = u.text),
    t.appendChild(a));
  let i = e === "rocket" || e === "gdrocket";
  if (e !== "spring") {
    let o = i ? 2 : 1;
    for (let p = 0; p < o; p++) {
      let m = document.createElement("div");
      ((m.className = `fx-ring ${u.cls}`),
        (m.style.animationDelay = `${p * 0.18}s`),
        t.appendChild(m));
    }
  }
  let l = i ? 26 : e === "bomb" ? 18 : 16;
  for (let o = 0; o < l; o++) {
    let p = document.createElement("span");
    if (((p.className = `fx-particle ${u.cls}`), e === "spring"))
      ((p.textContent = ["\u{1F338}", "\u{1F338}", "\u{1F33A}", "\u2728"][
        o % 4
      ]),
        p.style.setProperty("--dx", `${(randomFloat() - 0.5) * 600}px`),
        p.style.setProperty("--dy", `${window.innerHeight + 80}px`),
        (p.style.left = `${randomFloat() * 100}%`),
        (p.style.top = "-30px"));
    else {
      let m = randomFloat() * Math.PI * 2,
        h = 130 + randomFloat() * 260;
      (p.style.setProperty("--dx", `${Math.cos(m) * h}px`),
        p.style.setProperty("--dy", `${Math.sin(m) * h}px`));
    }
    ((p.style.animationDelay = `${randomFloat() * 0.2}s`), t.appendChild(p));
  }
  if (i)
    for (let o = 0; o < 4; o++) {
      let p = document.createElement("div");
      ((p.className = "fx-bolt"),
        (p.style.left = `${12 + randomFloat() * 76}%`),
        (p.style.animationDelay = `${o * 0.12}s`),
        t.appendChild(p));
    }
  let s = getEl("table");
  (s &&
    e !== "spring" &&
    (s.classList.remove("fx-shake", "fx-shake-hard"),
    s.offsetWidth,
    s.classList.add(i ? "fx-shake-hard" : "fx-shake"),
    clearTimeout(fxShakeTimer),
    (fxShakeTimer = setTimeout(() => {
      ((fxShakeTimer = 0), s.classList.remove("fx-shake", "fx-shake-hard"));
    }, 700))),
    (fxClearTimer = setTimeout(() => {
      ((fxClearTimer = 0), (t.innerHTML = ""));
    }, 1700)));
}

window.__fx = playFx;

export function toast(e, t = "error") {
  let u = document.createElement("div");
  ((u.className = "toast" + (t === "info" ? " info" : "")),
    (u.textContent = e),
    dom.toasts.appendChild(u),
    setTimeout(() => {
      ((u.style.transition = "opacity .25s ease"),
        (u.style.opacity = "0"),
        setTimeout(() => u.remove(), 260));
    }, 2400));
}

export var PHASE_NAMES = {
    waiting: "\u7B49\u5F85\u4E2D",
    swap3: "\u6362\u4E09\u5F20",
    discard3: "\u5F03\u4E09\u5F20",
    bidding: "\u53EB\u5206\u4E2D",
    discard4: "\u5F03\u724C",
    calling: "\u53EB\u5730\u4E3B",
    grabbing: "\u62A2\u5730\u4E3B",
    doubling: "\u52A0\u500D\u4E2D",
    tribute: "\u8FDB\u8D21",
    return: "\u8FD8\u8D21",
    playing: "\u5BF9\u5C40\u4E2D",
    settled: "\u5DF2\u7ED3\u675F",
  },
  PHASE_ACTION_NAMES = {
    swap3: "\u6362\u4E09\u5F20",
    discard3: "\u5F03\u4E09\u5F20",
    bidding: "\u53EB\u5206",
    discard4: "\u5F03\u724C",
    calling: "\u53EB\u5730\u4E3B",
    grabbing: "\u62A2\u5730\u4E3B",
    doubling: "\u9009\u62E9\u52A0\u500D",
    tribute: "\u8FDB\u8D21",
    return: "\u8FD8\u8D21",
    playing: "\u51FA\u724C",
  },
  DOUBLE_NAMES = {
    1: "\u4E0D\u52A0\u500D",
    2: "\u52A0\u500D",
    4: "\u8D85\u7EA7\u52A0\u500D",
  },
  GUEST_BEANS = 3e3;

/** 欢乐豆图标：按 🫘 emoji 造型内联 SVG 绘制（红腰豆），避免系统缺少 Emoji 14 字体时显示方框 */
export var BEAN_ICON =
  '<svg class="bean-ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="#C94F38" stroke="#8C2C1A" stroke-width="1.2" stroke-linejoin="round" d="M16.1 3.2c3.8-.4 6.8 2.3 6.6 5.9-.2 2.9-2.6 4.4-4 6.5-1.5 2.2-2.7 5-6 5.3-3.5.4-6.4-2.3-6.2-5.7.2-2.6 2.1-3.8 3.2-5.9 1.1-2.1 2.3-5.6 6.4-6.1z"/><path fill="#FFB39B" d="M15.4 5.3c-2.2-.4-4.6.8-5.7 2.9-.4.8.7 1.3 1.3.7 1-1.1 2.4-1.8 3.9-1.8.9 0 1.3-1.6.5-1.8z"/><path fill="none" stroke="#8C2C1A" stroke-opacity=".55" stroke-width="1.3" stroke-linecap="round" d="M7 14.6c.6 2.2 2.2 3.6 4.3 3.8"/></svg>';

export function formatBeans(e) {
  let t = Number(e) || 0;
  return Math.abs(t) >= 1e4
    ? `${(t / 1e4).toFixed(t % 1e4 === 0 ? 0 : 1)}\u4E07`
    : String(t);
}
