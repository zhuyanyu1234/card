/**
 * 牌局记录与回放：历史列表读取、回放数据加载、逐手回放渲染与自动播放。
 */
import { toast, roomState } from "./table-core.js";
import { dom } from "./dom-cache.js";
import { apiRequest } from "./api.js";
import { escapeHtmlBasic, COUNTER_RANKS } from "./table-render.js";
import { createCardEl, sortCardsAsc } from "../core/cards.js";

export async function openHistory() {
  if (!roomState.session)
    return toast(
      "\u767B\u5F55\u540E\u624D\u80FD\u67E5\u770B\u724C\u5C40\u8BB0\u5F55",
      "warn",
    );
  ((dom.histList.innerHTML =
    '<div class="hist-empty">\u52A0\u8F7D\u4E2D\u2026</div>'),
    dom.histOverlay.classList.add("show"));
  try {
    let e = await apiRequest("/history", { token: roomState.session.token });
    if (((dom.histList.innerHTML = ""), !e.items.length)) {
      dom.histList.innerHTML =
        '<div class="hist-empty">\u8FD8\u6CA1\u6709\u724C\u5C40\u8BB0\u5F55\uFF0C\u6765\u4E00\u5C40\u5427\uFF01</div>';
      return;
    }
    let t = e.items.filter((n) => n.win).length,
      u = document.createElement("div");
    ((u.className = "hist-summary"),
      (u.textContent = `\u5171 ${e.items.length} \u5C40 \xB7 \u80DC ${t} \xB7 \u8D1F ${e.items.length - t} \xB7 \u80DC\u7387 ${Math.round((t / e.items.length) * 100)}%`),
      dom.histList.appendChild(u));
    for (let n of e.items) {
      let a = document.createElement("div");
      a.className = "hist-row" + (n.win ? " hist-row--win" : "");
      let i = new Date(n.ts),
        l = [
          `<span class="hist-time">${`${i.getMonth() + 1}/${i.getDate()} ${String(i.getHours()).padStart(2, "0")}:${String(i.getMinutes()).padStart(2, "0")}`}</span>`,
          n.pve
            ? '<span class="hist-pve">\u4EBA\u673A</span>'
            : `<span>${n.mode === "match" ? "\u5339\u914D" : "\u623F\u95F4"}</span>`,
          `<span class="${n.role === "landlord" ? "hist-role" : ""}">${n.role === "landlord" ? "\u5730\u4E3B" : n.role === "team" ? "\u7EC4\u961F" : "\u519C\u6C11"}</span>`,
          `<span class="hist-result ${n.win ? "pos" : "neg"}">${n.win ? "\u80DC" : "\u8D1F"}</span>`,
          `<span class="${n.delta >= 0 ? "pos" : "neg"}">${n.delta >= 0 ? "+" : ""}${n.delta}</span>`,
          `<span class="hist-mult">\xD7${n.multiplier}${n.spring ? " \xB7 \u6625\u5929" : ""}</span>`,
        ];
      if (
        ((a.innerHTML = l.join("")),
        (a.title = n.players
          ? `\u540C\u5C40\uFF1A${n.players.join("\u3001")}`
          : ""),
        n.rid)
      ) {
        let s = document.createElement("button");
        ((s.className = "hist-replay"),
          (s.textContent = "\u56DE\u653E"),
          s.addEventListener("click", (o) => {
            (o.stopPropagation(), openReplay(n.rid));
          }),
          a.appendChild(s));
      }
      dom.histList.appendChild(a);
    }
  } catch (e) {
    dom.histList.innerHTML = `<div class="hist-empty">${escapeHtmlBasic(e.message)}</div>`;
  }
}

export var replayState = { data: null, idx: 0, timer: null };

export function stopReplayAuto() {
  (clearInterval(replayState.timer),
    (replayState.timer = null),
    (dom.rpAuto.textContent = "\u81EA\u52A8\u64AD\u653E"));
}

export async function openReplay(e) {
  (dom.rpOverlay.classList.add("show"),
    (dom.rpMeta.textContent = "\u52A0\u8F7D\u4E2D\u2026"),
    (dom.rpStage.innerHTML = ""),
    (dom.rpProgress.textContent = ""),
    stopReplayAuto());
  try {
    let t = await apiRequest("/replay/get", {
      token: roomState.session.token,
      rid: e,
    });
    ((replayState.data = t.data), (replayState.idx = 0), renderReplay());
  } catch (t) {
    ((dom.rpMeta.textContent = t.message), (replayState.data = null));
  }
}

export function replayLandlordAt(e) {
  let t = -1,
    u = replayState.data;
  for (let n = 0; n <= e && n < u.history.length; n++) {
    let a = u.history[n];
    a.type === "bid_end" && a.landlord >= 0 && (t = a.landlord);
  }
  return t;
}

export function renderReplay() {
  let e = replayState.data;
  if (!e) return;
  let t = Math.max(0, Math.min(replayState.idx, e.history.length)),
    u = replayLandlordAt(t),
    n = e.players.map(
      (s, o) => `${s.name}${o === u ? " \xB7 \u5730\u4E3B" : ""}`,
    );
  dom.rpMeta.innerHTML = "";
  let a = document.createElement("div");
  if (
    ((a.innerHTML =
      `\u500D\u6570 \xD7${e.multiplier}${e.spring ? " \xB7 \u6625\u5929" : ""}` +
      (e.wildValue != null
        ? ` \xB7 \u765E\u5B50 ${COUNTER_RANKS[e.wildValue - 3] || ""}`
        : "") +
      ` \xB7 \u80DC\u8005\uFF1A<b>${escapeHtmlBasic(n[e.winnerSeat] || "\u2014")}</b>`),
    dom.rpMeta.appendChild(a),
    u >= 0 && e.bottomCards && e.bottomCards.length)
  ) {
    let s = document.createElement("div");
    ((s.className = "rp-bottom"),
      s.appendChild(document.createTextNode("\u5E95\u724C ")));
    for (let o of sortCardsAsc(e.bottomCards)) {
      let p = createCardEl(o, { small: true, wild: e.wildValue });
      (p.classList.add("card--static", "card--tiny"), s.appendChild(p));
    }
    dom.rpMeta.appendChild(s);
  }
  dom.rpStage.innerHTML = "";
  let i = Math.max(3, e.players.length),
    l = new Array(i).fill(null);
  for (let s = 0; s <= t && s < e.history.length; s++) {
    let o = e.history[s];
    (o.type === "play" || o.type === "pass") && (l[o.seat] = s);
  }
  for (let s = 0; s < i; s++) {
    let o = document.createElement("div");
    o.className = "rp-seat" + (s === u ? " rp-seat--landlord" : "");
    let p = document.createElement("div");
    ((p.className = "rp-seat__name"),
      (p.textContent = n[s] || `\u5EA7\u4F4D${s + 1}`),
      o.appendChild(p));
    let m = document.createElement("div");
    m.className = "rp-seat__cards";
    let h = l[s];
    if (h != null) {
      let f = e.history[h];
      if (f.type === "pass") {
        let F = document.createElement("span");
        ((F.className = "pass-tag"),
          (F.textContent = "\u4E0D\u51FA"),
          m.appendChild(F));
      } else
        for (let F of sortCardsAsc(f.cards)) {
          let g = createCardEl(F, { small: true, wild: e.wildValue });
          (g.classList.add("card--static"), m.appendChild(g));
        }
    } else {
      let f = document.createElement("span");
      ((f.className = "rp-wait"), (f.textContent = "\u2026"), m.appendChild(f));
    }
    (o.appendChild(m), dom.rpStage.appendChild(o));
  }
  ((dom.rpProgress.textContent = `\u7B2C ${t} / ${e.history.length} \u6B65`),
    (dom.rpPrev.disabled = t <= 0),
    (dom.rpNext.disabled = t >= e.history.length),
    t >= e.history.length && stopReplayAuto());
}

export function stepReplay(e) {
  replayState.data &&
    ((replayState.idx = Math.max(
      0,
      Math.min(replayState.idx + e, replayState.data.history.length),
    )),
    renderReplay());
}

export function toggleReplayAuto() {
  if (replayState.timer) return stopReplayAuto();
  replayState.data &&
    (replayState.idx >= replayState.data.history.length &&
      (replayState.idx = 0),
    (dom.rpAuto.textContent = "\u6682\u505C"),
    (replayState.timer = setInterval(() => stepReplay(1), 750)));
}
