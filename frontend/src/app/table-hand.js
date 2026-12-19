/**
 * 手牌布局与手势：叠牌间距、移动端换行、拖选/点选、触控滚动/长按多选、桌面端点选与提示同步。
 */
import { toast, roomState } from "./table-core.js";
import { sortGdCards } from "../games/guandan.js";
import { createCardEl, sortCardsAsc } from "../core/cards.js";
import { dom } from "./dom-cache.js";
import { updatePlayLabel, playSelectedCards } from "./table-render.js";
import {
  gdLargestTributeCard,
  checkGdReturnCard,
  renderPhaseActions,
  cardFullLabel,
} from "./table-seats.js";

export function renderMyHand() {
  let e = roomState.view;
  if (!e) return;
  let t = e.gameType === "gd",
    u = t ? sortGdCards(e.myHand || [], e.level) : sortCardsAsc(e.myHand || []);
  (dom.myHand.classList.toggle("hand--many", u.length > 20),
    dom.myHandVp &&
      dom.myHandVp.classList.toggle("hand-vp--many", u.length > 20));
  let n = u.join(","),
    a = n !== lastHandSig;
  ((lastHandSig = n), (dom.myHand.innerHTML = ""));
  let i = canPickInPhase(e);
  ((handPickState.pairs = u.map((o) => ({ c: o, el: null }))),
    (handPickState.view = e),
    (handPickState.picking = i),
    (handPickState.drag = {
      active: false,
      target: false,
      last: null,
      lastEl: null,
    }));
  let l = (o, p) => {
    if (roomState.selected.has(o) === p) return;
    if (p) {
      if (
        (i && t && roomState.selected.clear(),
        (i && e.phase === "swap3" && roomState.selected.size >= 3) ||
          (i && e.phase === "discard3" && roomState.selected.size >= 3) ||
          (i && e.phase === "discard4" && roomState.selected.size >= 1))
      )
        return;
      roomState.selected.add(o);
    } else roomState.selected.delete(o);
    let m = handPickState.pairs.find((h) => h.c === o);
    if ((m && m.el && m.el.classList.toggle("selected", p), i && t && p))
      for (let h of handPickState.pairs)
        h.el &&
          h.c !== o &&
          h.el.classList.toggle("selected", roomState.selected.has(h.c));
  };
  handPickState.applyPick = l;
  let s = roomState.dealing && roomState.dealGameId === e.gameId;
  if (s && !roomState.dealRevealFaces) {
    for (let o = 0; o < handPickState.pairs.length; o++) {
      let p = document.createElement("div");
      ((p.className = "card card--back"),
        p.style.setProperty("--rot", (roomState.dealRots[o] || 0) + "deg"),
        o >= roomState.dealRevealed && (p.style.visibility = "hidden"),
        dom.myHand.appendChild(p));
    }
    (layoutHand(), a && handScroller.reset());
    return;
  }
  for (let o = 0; o < handPickState.pairs.length; o++) {
    let p = handPickState.pairs[o],
      m = createCardEl(
        p.c,
        t ? { wildIds: e.wildIds } : { wild: e.wildValue, wild2: e.wildValue2 },
      );
    (roomState.selected.has(p.c) && m.classList.add("selected"),
      s &&
        (m.classList.add("deal-in"),
        (m.style.animationDelay =
          Math.round(
            roomState.dealStart +
              roomState.dealRevealStart +
              o * 45 -
              Date.now(),
          ) + "ms")),
      m.addEventListener("dblclick", () => {
        !hasFinePointer ||
          pointerKind !== "mouse" ||
          roomState.dealing ||
          (roomState.view &&
            roomState.view.phase === "playing" &&
            roomState.view.currentSeat === roomState.view.mySeat &&
            ((roomState.selected = /* @__PURE__ */ new Set([p.c])),
            renderMyHand(),
            updatePlayLabel(),
            playSelectedCards()));
      }),
      (p.el = m),
      dom.myHand.appendChild(m));
  }
  (layoutHand(),
    a && handScroller.reset(),
    typeof updatePlayLabel == "function" && updatePlayLabel());
}

export var HAND_MIN_STEP = 20;

export function layoutHand() {
  let e = dom.myHand,
    t = dom.myHandVp || e.parentElement,
    u = [...e.children],
    n = u.length;
  for (let a of u) a.style.marginLeft = "";
  if (n >= 2 && isNarrowScreen()) {
    let a = u[0].offsetWidth,
      i = getComputedStyle(t),
      l =
        t.clientWidth -
        (parseFloat(i.paddingLeft) || 0) -
        (parseFloat(i.paddingRight) || 0);
    if (a && l && n * a > l) {
      let s =
        (Math.max((l - a) / (n - 1), HAND_MIN_STEP) - a).toFixed(2) + "px";
      for (let o = 1; o < n; o++) u[o].style.marginLeft = s;
    }
  }
  handScroller.measure();
}

export var resizeTimer = 0;

export function scheduleRelayout() {
  (clearTimeout(resizeTimer),
    (resizeTimer = setTimeout(() => {
      roomState.view &&
        (layoutHand(),
        layoutPlayedCards(dom.playedLeft),
        layoutPlayedCards(dom.playedRight),
        layoutPlayedCards(dom.playedMe));
    }, 120)));
}

window.addEventListener("resize", scheduleRelayout);

export var narrowMedia =
    typeof window.matchMedia == "function"
      ? window.matchMedia("(max-width: 560px)")
      : null,
  isNarrowScreen = () =>
    narrowMedia ? narrowMedia.matches : window.innerWidth <= 560;

narrowMedia &&
  narrowMedia.addEventListener &&
  narrowMedia.addEventListener("change", scheduleRelayout);

export function layoutPlayedCards(e) {
  let t = [...e.children],
    u = t.length;
  for (let p of t) p.style.marginLeft = "";
  if (u < 2 || !isNarrowScreen()) return;
  let n = e.clientWidth,
    a = t[0].offsetWidth;
  if (!n || !a || u * a + (u - 1) * 2 <= n) return;
  let i = Math.ceil(u / 2);
  if (i < 2) return;
  let l = Math.min(0, (n - a - 2) / (i - 1) - a - 2),
    s = l < 0 ? l.toFixed(2) + "px" : "",
    o = 0;
  for (let p = 0; p < u; p++)
    (o > 0 && s && (t[p].style.marginLeft = s), ++o === i && (o = 0));
}

export var handPickState = {
    pairs: [],
    view: null,
    picking: false,
    drag: null,
    applyPick: null,
  },
  handScroller = { measure() {}, reset() {}, stop() {} },
  lastHandSig = "";

export function vibrate(e = 8) {
  try {
    navigator.vibrate && navigator.vibrate(e);
  } catch {}
}

export var finePointerMedia =
    typeof window.matchMedia == "function"
      ? window.matchMedia("(hover: hover) and (pointer: fine)")
      : null,
  hasFinePointer = !!finePointerMedia && finePointerMedia.matches,
  pointerKind = "mouse";

finePointerMedia &&
  finePointerMedia.addEventListener &&
  finePointerMedia.addEventListener("change", (e) => {
    hasFinePointer = e.matches;
  });

export function endHandDrag() {
  let e = handPickState.drag;
  !e ||
    !e.active ||
    ((e.active = false),
    (e.last = null),
    (e.lastEl = null),
    updatePlayLabel(),
    renderPhaseActions(handPickState.view));
}

export function bindHandGestures() {
  let e = dom.myHand,
    t = dom.myHandVp || e.parentElement,
    u = false,
    n = 0,
    a = null,
    i = 0,
    l = {
      x: 0,
      max: 0,
      padX: 0,
      id: -1,
      moving: false,
      picking: false,
      startX: 0,
      startY: 0,
      startScroll: 0,
      lastX: 0,
      lastT: 0,
      vx: 0,
      raf: 0,
      focusEl: null,
      pickTarget: false,
      pickLast: -1,
    },
    s = () => (typeof performance < "u" ? performance.now() : Date.now()),
    o = (y) => Math.max(0, Math.min(l.max, y));
  function p() {
    ((e.style.transform = `translate3d(${(l.padX - l.x).toFixed(2)}px, 0, 0)`),
      t.classList.toggle("can-left", l.x > 1),
      t.classList.toggle("can-right", l.x < l.max - 1));
  }
  function m() {
    let y = getComputedStyle(t),
      C =
        t.clientWidth -
        (parseFloat(y.paddingLeft) || 0) -
        (parseFloat(y.paddingRight) || 0),
      k = e.scrollWidth;
    ((l.max = Math.max(0, k - C)),
      (l.padX = l.max > 1 ? 0 : Math.max(0, (C - k) / 2)),
      t.classList.toggle("is-scrollable", l.max > 1),
      l.x > l.max && (l.x = l.max),
      l.x < 0 && (l.x = 0),
      p());
  }
  function h() {
    l.raf && (cancelAnimationFrame(l.raf), (l.raf = 0));
  }
  function f() {
    l.raf = 0;
    let y = l.x < 0 ? 0 : l.x > l.max ? l.max : null;
    if (y !== null) {
      if (((l.x += (y - l.x) * 0.24), (l.vx = 0), Math.abs(y - l.x) < 0.5)) {
        ((l.x = y), p());
        return;
      }
      (p(), (l.raf = requestAnimationFrame(f)));
      return;
    }
    if (((l.x += l.vx), (l.vx *= 0.94), l.x < 0 || l.x > l.max)) {
      ((l.x = o(l.x)), p());
      return;
    }
    (p(), Math.abs(l.vx) > 0.3 && (l.raf = requestAnimationFrame(f)));
  }
  function F(y) {
    (h(),
      !(!(l.max > 0) || Math.abs(y) < 0.6) &&
        ((l.vx = y), (l.raf = requestAnimationFrame(f))));
  }
  function g(y) {
    if ((h(), l.x < 0 || l.x > l.max)) {
      ((l.vx = 0), (l.raf = requestAnimationFrame(f)));
      return;
    }
    F(y);
  }
  function E(y) {
    y !== l.focusEl &&
      (l.focusEl && l.focusEl.classList && l.focusEl.classList.remove("focus"),
      (l.focusEl = y && y.classList ? y : null),
      l.focusEl && l.focusEl.classList.add("focus"));
  }
  if (
    ((handScroller.measure = m),
    (handScroller.reset = () => {
      (h(), (l.x = 0), E(null), m());
    }),
    (handScroller.stop = () => {
      (h(), E(null));
    }),
    e.addEventListener("pointerdown", (y) => {
      if (
        (y.pointerType && (pointerKind = y.pointerType),
        y.pointerType === "mouse")
      ) {
        if (y.button !== 0) return;
        let k = y.target.closest(".card");
        if (!k || !handPickState.applyPick) return;
        let v = handPickState.pairs.find((b) => b.el === k);
        if (!v) return;
        u = true;
        let q = handPickState.drag;
        ((q.active = true),
          (q.target = !roomState.selected.has(v.c)),
          (q.last = v.c),
          (q.lastEl = k),
          handPickState.applyPick(v.c, q.target));
        try {
          e.setPointerCapture(y.pointerId);
        } catch {}
        return;
      }
      if (y.pointerType !== "touch" || l.id !== -1) return;
      (h(),
        E(null),
        (l.id = y.pointerId),
        (l.moving = false),
        (l.picking = false),
        (l.startX = y.clientX),
        (l.startY = y.clientY),
        (l.startScroll = l.x),
        (l.lastX = y.clientX),
        (l.lastT = s()),
        (l.vx = 0));
      let C = y.target.closest ? y.target.closest(".card") : null;
      ((a = {
        id: y.pointerId,
        el: C,
        x: y.clientX,
        y: y.clientY,
        t: Date.now(),
      }),
        clearTimeout(i),
        (i = setTimeout(() => {
          if (l.id !== y.pointerId || l.moving) return;
          let k = document.elementFromPoint(y.clientX, y.clientY),
            v = (k && k.closest && k.closest(".card")) || C,
            q = v && handPickState.pairs.find((b) => b.el === v);
          q &&
            ((l.picking = true),
            vibrate(),
            (l.pickTarget = !roomState.selected.has(q.c)),
            (l.pickLast = q.c),
            handPickState.applyPick &&
              handPickState.applyPick(q.c, l.pickTarget),
            E(v));
        }, 320)));
    }),
    e.addEventListener("pointermove", (y) => {
      if (y.pointerType === "mouse") {
        let S = handPickState.drag;
        if (!S || !S.active) return;
        if ((y.buttons & 1) === 0) {
          endHandDrag();
          return;
        }
        let R = document.elementFromPoint(y.clientX, y.clientY),
          U = R && R.closest ? R.closest(".card") : null;
        if (!U || U === S.lastEl) return;
        let Z = handPickState.pairs.find((ue) => ue.el === U);
        if (!Z || Z.c === S.last) return;
        ((S.last = Z.c),
          (S.lastEl = U),
          handPickState.applyPick(Z.c, S.target));
        return;
      }
      if (y.pointerType !== "touch" || l.id !== y.pointerId) return;
      let C = y.clientX - l.startX,
        k = y.clientY - l.startY;
      if (l.picking) {
        let S = document.elementFromPoint(y.clientX, y.clientY),
          R = S && S.closest ? S.closest(".card") : null;
        if (!R) return;
        let U = handPickState.pairs.find((Z) => Z.el === R);
        if (!U || U.c === l.pickLast) return;
        ((l.pickLast = U.c),
          handPickState.applyPick && handPickState.applyPick(U.c, l.pickTarget),
          E(R));
        return;
      }
      if (!l.moving) {
        if (C * C + k * k < 36) return;
        if (Math.abs(k) > Math.abs(C) * 1.2) {
          (clearTimeout(i), (l.id = -1), (a = null));
          return;
        }
        ((l.moving = true), clearTimeout(i), (a = null));
        try {
          e.setPointerCapture(y.pointerId);
        } catch {}
      }
      if (l.max <= 0) return;
      let v = l.startScroll - C;
      (v < 0 ? (v *= 0.35) : v > l.max && (v = l.max + (v - l.max) * 0.35),
        (l.x = v),
        p());
      let q = Math.max(1, s() - l.lastT),
        b = ((y.clientX - l.lastX) / q) * 16.7;
      ((l.vx = l.vx * 0.72 + b * 0.28), (l.lastX = y.clientX), (l.lastT = s()));
      let T = document.elementFromPoint(y.clientX, y.clientY);
      E(T && T.closest ? T.closest(".card") : null);
    }),
    e.addEventListener("pointerup", (y) => {
      if ((clearTimeout(i), y.pointerType === "mouse")) {
        endHandDrag();
        return;
      }
      if (y.pointerType !== "touch" || l.id !== y.pointerId) return;
      let C = l.moving,
        k = l.picking,
        v = l.vx;
      if (((l.id = -1), (l.moving = false), (l.picking = false), C)) {
        (g(v), E(null));
        return;
      }
      if (k) {
        (E(null), updatePlayLabel(), renderPhaseActions(handPickState.view));
        return;
      }
      if (a && a.id === y.pointerId) {
        let q = a;
        a = null;
        let b = y.clientX - q.x,
          T = y.clientY - q.y;
        if (b * b + T * T <= 196 && Date.now() - q.t <= 500) {
          let S = document.elementFromPoint(y.clientX, y.clientY),
            R = (S && S.closest && S.closest(".card")) || q.el,
            U =
              handPickState.pairs.find((Z) => Z.el === R) ||
              handPickState.pairs.find((Z) => Z.el === q.el);
          ((n = Date.now()), U && toggleHandCard(U.c));
        }
      }
      (E(null), endHandDrag());
    }),
    e.addEventListener("pointercancel", (y) => {
      if (y.pointerType === "touch" && l.id >= 0 && l.id !== y.pointerId) {
        E(null);
        return;
      }
      if ((clearTimeout(i), (a = null), l.id >= 0)) {
        let C = l.vx;
        ((l.id = -1), (l.moving = false), (l.picking = false), g(C));
      }
      (E(null), endHandDrag());
    }),
    e.addEventListener("lostpointercapture", () => {
      ((u = false), endHandDrag());
    }),
    t.addEventListener(
      "wheel",
      (y) => {
        if (l.max <= 0) return;
        let C =
          Math.abs(y.deltaX) > Math.abs(y.deltaY)
            ? y.deltaX
            : y.shiftKey
              ? y.deltaY
              : 0;
        C && (y.preventDefault(), h(), (l.x = o(l.x + C)), p());
      },
      { passive: false },
    ),
    e.addEventListener("click", (y) => {
      if (u) {
        u = false;
        return;
      }
      if (Date.now() - n < 700) return;
      let C = y.target.closest(".card");
      if (!C) return;
      let k = handPickState.pairs.find((v) => v.el === C);
      k && toggleHandCard(k.c);
    }),
    typeof ResizeObserver == "function")
  )
    try {
      new ResizeObserver(() => m()).observe(t);
    } catch {}
  m();
}

export function canPickInPhase(e) {
  return e
    ? e.phase === "swap3"
      ? !!e.swapPicked && !e.swapPicked[e.mySeat]
      : e.phase === "discard3" || e.phase === "discard4"
        ? !!e.discardPicked && !e.discardPicked[e.mySeat]
        : e.gameType === "gd" && (e.phase === "tribute" || e.phase === "return")
          ? e.actionSeat === e.mySeat
          : false
    : false;
}

export function toggleHandCard(e) {
  if (roomState.dealing) return;
  let t = roomState.view,
    u = canPickInPhase(t),
    n = u || (t && t.phase === "playing" && t.currentSeat === t.mySeat);
  if (!(!t || !n)) {
    if (
      u &&
      t.phase === "swap3" &&
      !roomState.selected.has(e) &&
      roomState.selected.size >= 3
    ) {
      toast("\u6362\u4E09\u5F20\u6700\u591A\u9009 3 \u5F20");
      return;
    }
    if (
      u &&
      t.phase === "discard3" &&
      !roomState.selected.has(e) &&
      roomState.selected.size >= 3
    ) {
      toast("\u5F03\u4E09\u5F20\u6700\u591A\u5F03 3 \u5F20");
      return;
    }
    if (
      u &&
      t.phase === "discard4" &&
      !roomState.selected.has(e) &&
      roomState.selected.size >= 1
    ) {
      toast("2V2 \u5F03\u724C\u6700\u591A\u5F03 1 \u5F20");
      return;
    }
    if (u && t.gameType === "gd") {
      if (roomState.selected.has(e)) roomState.selected.delete(e);
      else if (
        ((roomState.selected = /* @__PURE__ */ new Set([e])),
        t.phase === "tribute")
      ) {
        let a = gdLargestTributeCard(t);
        e !== a &&
          toast(
            `\u8FDB\u8D21\u5FC5\u987B\u8D21\u624B\u4E2D\u6700\u5927\u7684\u5355\u5F20${a != null ? `\uFF08${cardFullLabel(a)}\uFF09` : ""}\uFF0C\u9022\u4EBA\u914D\u4E0D\u53C2\u4E0E`,
          );
      } else {
        let a = checkGdReturnCard(t, e);
        a.ok || toast(a.reason);
      }
      (renderMyHand(), updatePlayLabel(), renderPhaseActions(t));
      return;
    }
    (roomState.selected.has(e)
      ? roomState.selected.delete(e)
      : roomState.selected.add(e),
      renderMyHand(),
      updatePlayLabel(),
      renderPhaseActions(t));
  }
}

bindHandGestures();
