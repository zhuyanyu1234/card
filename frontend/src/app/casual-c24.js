/**
 * 休闲 24 点抢答对局逻辑与 DOM 操作（选牌、运算符、撤销、日志、提交）。
 */
import {
  renderCasualHud,
  startCasualTimer,
  casualRoom,
  getCasualBody,
  sendCasual,
  stopCasualTimer,
} from "./casual-session.js";
import { showCasualPlaying } from "./casual-views.js";
import { Rational, ARITH_OPS } from "../games/c24.js";
import { byId, createEl } from "./dom.js";

export function resetC24Round() {
  ((casualRoom.tiles = []),
    (casualRoom.selTile = null),
    (casualRoom.selOp = null),
    (casualRoom.hist = []),
    (casualRoom.roundClosed = false),
    (casualRoom.solvedThisRound = false),
    (casualRoom.gaveUp = false));
}

export function onC24Round(e) {
  ((casualRoom.deadline = Date.now() + (e.limitMs || 9e4)),
    (casualRoom.nums0 = e.nums.slice()),
    resetC24Round(),
    (casualRoom.tiles = e.nums.map((t, u) => ({
      id: u + 1,
      f: new Rational(t),
      label: String(t),
      expr: String(t),
    }))),
    casualRoom.$tip &&
      ((casualRoom.$tip.textContent =
        "\u70B9\u4E00\u5F20\u724C \u2192 \u9009\u8FD0\u7B97\u7B26 \u2192 \u518D\u70B9\u4E00\u5F20\u724C\uFF1B\u51D1\u5230 24 \u7ACB\u5373\u62A2\u7B54"),
      casualRoom.$tip.classList.remove("win")),
    showCasualPlaying(),
    renderC24Board(),
    startCasualTimer(),
    appendC24Log(
      `\u2014\u2014 \u7B2C ${e.index + 1}/${e.total} \u9898\uFF1A${e.nums.join("  ")} \u2014\u2014`,
    ));
}

export function onC24Solved(e) {
  let t = e.id === casualRoom.myId;
  (appendC24Log(
    `${e.name} \u62A2\u7B54\u6210\u529F +${e.points}${e.expr ? "\uFF08" + e.expr + "\uFF09" : ""}`,
    t ? "win" : "",
  ),
    t &&
      (casualRoom.$tip &&
        ((casualRoom.$tip.textContent = `\u2705 \u62A2\u7B54\u6210\u529F +${e.points} \u5206\uFF0C\u7B49\u5176\u4ED6\u4EBA\u6216\u4E0B\u4E00\u9898`),
        casualRoom.$tip.classList.add("win")),
      (casualRoom.solvedThisRound = true),
      (casualRoom.roundClosed = true),
      stopCasualTimer(),
      renderC24Board()));
}

export function onC24Giveup(e) {
  let t = e.id === casualRoom.myId;
  (appendC24Log(`${e.name} \u653E\u5F03\u4E86\u672C\u9898`, t ? "warn" : ""),
    t &&
      ((casualRoom.gaveUp = true),
      casualRoom.$tip &&
        ((casualRoom.$tip.textContent =
          "\u5DF2\u653E\u5F03\u672C\u9898\uFF0C\u7B49\u5F85\u5176\u4ED6\u4EBA\u6216\u4E0B\u4E00\u9898"),
        casualRoom.$tip.classList.remove("win")),
      renderC24Board()));
}

export function onC24RoundEnd(e) {
  ((casualRoom.roundClosed = true),
    stopCasualTimer(),
    casualRoom.$tip &&
      ((casualRoom.$tip.textContent = `\u672C\u8F6E\u7B54\u6848\uFF1A${e.answer}`),
      casualRoom.$tip.classList.remove("win")),
    appendC24Log(`\u{1F4A1} \u7B54\u6848\uFF1A${e.answer}`, "ans"),
    renderC24Board());
}

export function renderC24Page() {
  ((getCasualBody().innerHTML = `
    <div class="co-playhead"><div class="co-hud" id="co-hud"></div></div>
    <div class="c24-wrap">
      <div class="c24-tip" id="co-tip2">\u70B9\u4E00\u5F20\u724C \u2192 \u9009\u8FD0\u7B97\u7B26 \u2192 \u518D\u70B9\u4E00\u5F20\u724C\uFF1B\u51D1\u5230 24 \u7ACB\u5373\u62A2\u7B54</div>
      <div class="c24-cards" id="co-cards"></div>
      <div class="c24-ops" id="co-ops">
        <button data-op="+">\uFF0B</button><button data-op="-">\u2212</button>
        <button data-op="*">\xD7</button><button data-op="/">\xF7</button>
      </div>
      <div class="c24-actions">
        <button class="ghost" id="co-undo">\u64A4\u9500</button>
        <button class="ghost" id="co-reset">\u91CD\u6765</button>
        <button class="ghost" id="co-giveup">\u653E\u5F03</button>
      </div>
      <div class="c24-log" id="co-log"></div>
    </div>`),
    (casualRoom.$tip = byId("co-tip2")),
    byId("co-cards").addEventListener("click", (e) => {
      let t = e.target.closest(".c24-card");
      t && onC24TileClick(Number(t.dataset.id));
    }),
    byId("co-ops").addEventListener("click", (e) => {
      let t = e.target.closest("button[data-op]");
      t && onC24OpClick(t.dataset.op);
    }),
    byId("co-undo").addEventListener("click", undo24Move),
    byId("co-reset").addEventListener("click", () => {
      ((casualRoom.hist = []), resetC24Tiles(), renderC24Board());
    }),
    byId("co-giveup").addEventListener("click", () => {
      casualRoom.gaveUp ||
        casualRoom.solvedThisRound ||
        casualRoom.roundClosed ||
        (sendCasual({ t: "giveup" }),
        (casualRoom.gaveUp = true),
        casualRoom.$tip &&
          ((casualRoom.$tip.textContent =
            "\u5DF2\u653E\u5F03\u672C\u9898\uFF0C\u7B49\u5F85\u5176\u4ED6\u4EBA\u6216\u4E0B\u4E00\u9898"),
          casualRoom.$tip.classList.remove("win")),
        renderC24Board());
    }),
    renderC24Board(),
    renderCasualHud());
}

export function resetC24Tiles() {
  casualRoom.nums0 &&
    ((casualRoom.tiles = casualRoom.nums0.map((e, t) => ({
      id: t + 1,
      f: new Rational(e),
      label: String(e),
      expr: String(e),
    }))),
    (casualRoom.selTile = null),
    (casualRoom.selOp = null));
}

export function renderC24Board() {
  let e = byId("co-cards");
  if (!e) return;
  e.innerHTML = "";
  for (let i of casualRoom.tiles) {
    if (!i.f) continue;
    let l = createEl("button", "c24-card", i.label);
    ((l.dataset.id = String(i.id)),
      i.id === casualRoom.selTile && l.classList.add("sel"),
      casualRoom.solvedThisRound && (l.disabled = true),
      e.appendChild(l));
  }
  let t = byId("co-ops");
  if (t) {
    for (let i of t.children)
      i.classList.toggle("sel", i.dataset.op === casualRoom.selOp);
    for (let i of t.children)
      i.disabled = casualRoom.solvedThisRound || casualRoom.roundClosed;
  }
  let u = byId("co-undo");
  u &&
    (u.disabled =
      !casualRoom.hist.length ||
      casualRoom.solvedThisRound ||
      casualRoom.roundClosed);
  let n = byId("co-reset");
  n && (n.disabled = casualRoom.solvedThisRound || casualRoom.roundClosed);
  let a = byId("co-giveup");
  a &&
    (a.disabled =
      casualRoom.solvedThisRound ||
      casualRoom.roundClosed ||
      !!casualRoom.gaveUp);
}

export function pushC24History() {
  (casualRoom.hist.push(
    JSON.stringify({
      tiles: casualRoom.tiles,
      selTile: casualRoom.selTile,
      selOp: casualRoom.selOp,
    }),
  ),
    casualRoom.hist.length > 200 && casualRoom.hist.shift());
}

export function onC24TileClick(e) {
  if (casualRoom.solvedThisRound || casualRoom.roundClosed) return;
  let t = casualRoom.tiles.find((u) => u.id === e);
  if (!(!t || !t.f)) {
    if (casualRoom.selTile == null) {
      ((casualRoom.selTile = e), (casualRoom.selOp = null), renderC24Board());
      return;
    }
    if (casualRoom.selTile === e) {
      ((casualRoom.selTile = null), renderC24Board());
      return;
    }
    if (casualRoom.selOp) {
      applyC24Operation(casualRoom.selTile, e, casualRoom.selOp);
      return;
    }
    ((casualRoom.selTile = e), renderC24Board());
  }
}

export function onC24OpClick(e) {
  if (!(casualRoom.solvedThisRound || casualRoom.roundClosed)) {
    if (casualRoom.selTile == null) {
      casualRoom.toast("\u5148\u70B9\u4E00\u5F20\u724C");
      return;
    }
    ((casualRoom.selOp = casualRoom.selOp === e ? null : e), renderC24Board());
  }
}

export function applyC24Operation(e, t, u) {
  let n = casualRoom.tiles.find((o) => o.id === e),
    a = casualRoom.tiles.find((o) => o.id === t);
  if (!n || !a || !n.f || !a.f) return;
  let i = ARITH_OPS[u],
    l;
  try {
    l = i.fn(n.f, a.f);
  } catch {
    (casualRoom.toast("\u4E0D\u80FD\u9664\u4EE5 0"),
      (casualRoom.selOp = null),
      renderC24Board());
    return;
  }
  if (Math.abs(l.val) > 1e5) {
    (casualRoom.toast(
      "\u6570\u5B57\u592A\u5927\u5566\uFF0C\u64A4\u9500\u91CD\u6765",
    ),
      (casualRoom.selOp = null),
      renderC24Board());
    return;
  }
  (pushC24History(),
    appendC24Log(`${n.label} ${i.sym} ${a.label} = ${l.toString()}`),
    (n.f = l),
    (n.label = l.toString()),
    (n.expr = `(${n.expr}${u}${a.expr})`),
    (a.f = null),
    (a.label = ""),
    (casualRoom.selTile = null),
    (casualRoom.selOp = null),
    renderC24Board());
  let s = casualRoom.tiles.filter((o) => o.f);
  s.length === 1 &&
    (s[0].f.is(24)
      ? ((casualRoom.solvedThisRound = true),
        casualRoom.$tip &&
          ((casualRoom.$tip.textContent =
            "\u5DF2\u63D0\u4EA4\uFF0C\u7B49\u5F85\u5224\u5B9A\u2026"),
          casualRoom.$tip.classList.add("win")),
        renderC24Board(),
        sendCasual({ t: "answer", expr: s[0].expr }))
      : (casualRoom.$tip &&
          ((casualRoom.$tip.textContent = `\u53EA\u5269 ${s[0].f.toString()}\uFF0C\u4E0D\u662F 24 \u2014\u2014 \u64A4\u9500\u8BD5\u8BD5`),
          casualRoom.$tip.classList.remove("win")),
        appendC24Log("\u2717 \u7ED3\u679C\u4E0D\u662F 24", "bad")));
}

export function undo24Move() {
  if (!casualRoom.hist.length) return;
  let e = JSON.parse(casualRoom.hist.pop());
  ((casualRoom.tiles = (e.tiles || []).map((t) => ({
    id: t.id,
    f: t.f ? new Rational(t.f.n, t.f.d) : null,
    label: t.label,
    expr: t.expr,
  }))),
    (casualRoom.selTile = e.selTile),
    (casualRoom.selOp = e.selOp),
    (casualRoom.solvedThisRound = false),
    casualRoom.$tip &&
      ((casualRoom.$tip.textContent =
        "\u70B9\u4E00\u5F20\u724C \u2192 \u9009\u8FD0\u7B97\u7B26 \u2192 \u518D\u70B9\u4E00\u5F20\u724C"),
      casualRoom.$tip.classList.remove("win")),
    renderC24Board());
}

export function appendC24Log(e, t) {
  let u = byId("co-log");
  if (!u) return;
  let n = createEl("div", "c24-log__line" + (t ? " " + t : ""), e);
  for (u.insertBefore(n, u.firstChild); u.children.length > 14;)
    u.removeChild(u.lastChild);
}
