/**
 * 四川麻将渲染与交互：牌面 SVG、手牌/副露/牌河、动作按钮（碰/杠/胡/过）与事件绑定。
 */
import {
  mjSuitOf,
  mjTileLabel,
  MJ_SUIT_NAMES,
  mjEvaluateWin,
  mjNumberTile,
} from "../games/mahjong.js";
import {
  renderCasualHud,
  syncCasualChrome,
  casualRoom,
  getCasualBody,
  sendCasual,
} from "./casual-session.js";
import { escapeHtml, byId, createEl } from "./dom.js";
import { sideName } from "./casual-views.js";

export var MJ_HONOR_NUMERALS = [
    "",
    "\u4E00",
    "\u4E8C",
    "\u4E09",
    "\u56DB",
    "\u4E94",
    "\u516D",
    "\u4E03",
    "\u516B",
    "\u4E5D",
  ],
  MJ_BAMBOO_COLORS = ["#1a5fb4", "#c01c28", "#26803c"],
  MJ_DOT_LAYOUTS = {
    1: [[0.5, 0.5]],
    2: [
      [0.5, 0.28],
      [0.5, 0.72],
    ],
    3: [
      [0.26, 0.22],
      [0.5, 0.5],
      [0.74, 0.78],
    ],
    4: [
      [0.3, 0.26],
      [0.7, 0.26],
      [0.3, 0.74],
      [0.7, 0.74],
    ],
    5: [
      [0.28, 0.24],
      [0.72, 0.24],
      [0.5, 0.5],
      [0.28, 0.76],
      [0.72, 0.76],
    ],
    6: [
      [0.32, 0.2],
      [0.68, 0.2],
      [0.32, 0.5],
      [0.68, 0.5],
      [0.32, 0.8],
      [0.68, 0.8],
    ],
    7: [
      [0.26, 0.16],
      [0.5, 0.2],
      [0.74, 0.24],
      [0.32, 0.58],
      [0.68, 0.58],
      [0.32, 0.84],
      [0.68, 0.84],
    ],
    8: [
      [0.32, 0.16],
      [0.68, 0.16],
      [0.32, 0.39],
      [0.68, 0.39],
      [0.32, 0.62],
      [0.68, 0.62],
      [0.32, 0.85],
      [0.68, 0.85],
    ],
    9: [
      [0.26, 0.2],
      [0.5, 0.2],
      [0.74, 0.2],
      [0.26, 0.5],
      [0.5, 0.5],
      [0.74, 0.5],
      [0.26, 0.8],
      [0.5, 0.8],
      [0.74, 0.8],
    ],
  },
  MJ_BAMBOO_LAYOUTS = {
    2: [
      [0.5, 0.28],
      [0.5, 0.72],
    ],
    3: [
      [0.5, 0.22],
      [0.32, 0.72],
      [0.68, 0.72],
    ],
    4: [
      [0.32, 0.26],
      [0.68, 0.26],
      [0.32, 0.74],
      [0.68, 0.74],
    ],
    5: [
      [0.28, 0.24],
      [0.72, 0.24],
      [0.5, 0.5],
      [0.28, 0.76],
      [0.72, 0.76],
    ],
    6: [
      [0.26, 0.26],
      [0.5, 0.26],
      [0.74, 0.26],
      [0.26, 0.74],
      [0.5, 0.74],
      [0.74, 0.74],
    ],
    7: [
      [0.5, 0.16],
      [0.26, 0.5],
      [0.5, 0.5],
      [0.74, 0.5],
      [0.26, 0.84],
      [0.5, 0.84],
      [0.74, 0.84],
    ],
    8: [
      [0.2, 0.26],
      [0.4, 0.26],
      [0.6, 0.26],
      [0.8, 0.26],
      [0.2, 0.74],
      [0.4, 0.74],
      [0.6, 0.74],
      [0.8, 0.74],
    ],
    9: [
      [0.26, 0.2],
      [0.5, 0.2],
      [0.74, 0.2],
      [0.26, 0.5],
      [0.5, 0.5],
      [0.74, 0.5],
      [0.26, 0.8],
      [0.5, 0.8],
      [0.74, 0.8],
    ],
  };

export function mjBambooStickSvg(e, t, u, n) {
  return `<rect x="${e - 7 / 2}" y="${t - u / 2}" width="7" height="${u}" rx="3" fill="${n}"/><line x1="${e - 7 / 2}" y1="${t - u / 6}" x2="${e + 7 / 2}" y2="${t - u / 6}" stroke="#fffdf6" stroke-width="1.4"/><line x1="${e - 7 / 2}" y1="${t + u / 6}" x2="${e + 7 / 2}" y2="${t + u / 6}" stroke="#fffdf6" stroke-width="1.4"/>`;
}

export function mjTileFaceSvg(e) {
  let t = mjSuitOf(e),
    u = mjNumberTile(e),
    n = "";
  if (t === "t") {
    let a = MJ_DOT_LAYOUTS[u] || MJ_DOT_LAYOUTS[1],
      i = u === 1 ? 17 : u <= 4 ? 9 : u <= 6 ? 8 : 6.5;
    u === 1
      ? (n =
          '<circle cx="30" cy="40" r="17" fill="none" stroke="#1a5fb4" stroke-width="4"/><circle cx="30" cy="40" r="10" fill="none" stroke="#26803c" stroke-width="3"/><circle cx="30" cy="40" r="4.5" fill="#c01c28"/>')
      : (n = a
          .map(([l, s], o) => {
            let p = MJ_BAMBOO_COLORS[o % 3];
            return `<circle cx="${l * 60}" cy="${s * 80}" r="${i}" fill="${p}"/><circle cx="${l * 60}" cy="${s * 80}" r="${i * 0.42}" fill="#fffdf6"/>`;
          })
          .join(""));
  } else if (t === "s")
    if (u === 1)
      n =
        '<path d="M30 14 C36 18 38 26 34 32 L40 40 L34 40 L36 52 L30 46 L24 52 L26 40 L20 40 L26 32 C22 26 24 18 30 14 Z" fill="#26803c"/><circle cx="30" cy="20" r="2.4" fill="#c01c28"/><path d="M30 52 L26 66 L30 62 L34 66 Z" fill="#c01c28"/>';
    else {
      let a = MJ_BAMBOO_LAYOUTS[u] || MJ_BAMBOO_LAYOUTS[2],
        i = u <= 4 ? 22 : u <= 6 ? 18 : 15;
      n = a
        .map(([l, s]) => {
          let o =
            u % 2 === 1 && Math.abs(l - 0.5) < 0.01 && Math.abs(s - 0.5) < 0.2;
          return mjBambooStickSvg(l * 60, s * 80, i, o ? "#c01c28" : "#26803c");
        })
        .join("");
    }
  else
    n = `<text x="30" y="32" text-anchor="middle" font-size="26" font-family="'Songti SC','SimSun',serif" font-weight="700" fill="#1a3a8f">${MJ_HONOR_NUMERALS[u]}</text><text x="30" y="68" text-anchor="middle" font-size="26" font-family="'Songti SC','SimSun',serif" font-weight="700" fill="#c01c28">\u842C</text>`;
  return `<svg viewBox="0 0 60 80" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${n}</svg>`;
}

export function mjTileHtml(e, t = "") {
  let u = t.includes("mj-tile--play");
  return `<span class="mj-tile mj-tile--face${t ? " " + t : ""}"${u ? ` data-id="${e}"` : ""}>${mjTileFaceSvg(e)}</span>`;
}

export function mjTileBackHtml(e = "") {
  return `<span class="mj-tile mj-tile--back${e ? " " + e : ""}"></span>`;
}

export function mjMeldHtml(e) {
  let t = e.type === "gang" ? 4 : 3,
    u = "";
  for (let n = 0; n < t; n++) u += mjTileHtml(e.tile, "mj-tile--sm");
  return `<span class="mj-meld mj-meld--${e.type}">${u}</span>`;
}

export function renderMahjongPage() {
  (syncCasualChrome(),
    (getCasualBody().innerHTML = `
    <div class="co-playhead"><div class="co-hud" id="co-hud"></div></div>
    <div class="mj-wrap">
      <div class="mj-table">
        <div class="mj-msg" id="mj-msg">\u2014</div>
        <div class="mj-seat mj-seat--top" id="mj-seat-top"></div>
        <div class="mj-seat mj-seat--left" id="mj-seat-left"></div>
        <div class="mj-seat mj-seat--right" id="mj-seat-right"></div>
        <div class="mj-river">
          <div class="mj-river__q mj-river__q--top" id="mj-riv-top"></div>
          <div class="mj-river__q mj-river__q--left" id="mj-riv-left"></div>
          <div class="mj-center" id="mj-center"></div>
          <div class="mj-river__q mj-river__q--right" id="mj-riv-right"></div>
          <div class="mj-river__q mj-river__q--bottom" id="mj-riv-bottom"></div>
        </div>
        <div class="mj-actions" id="mj-actions"></div>
        <div class="mj-me">
          <div class="mj-me__melds" id="mj-melds"></div>
          <div class="mj-hand" id="mj-hand"></div>
        </div>
      </div>
    </div>
    <div class="co-actions">
      <button class="ghost" id="co-resign">\u8BA4\u8F93</button>
      <span class="co-actions__hint">\u70B9\u624B\u724C\u6253\u51FA\uFF1B\u53EF\u78B0/\u6760/\u80E1\u65F6\u6309\u94AE\u4F1A\u4EAE\u8D77</span>
    </div>`));
  let e = byId("co-resign");
  (e &&
    e.addEventListener("click", () => {
      window.confirm(
        "\u786E\u5B9A\u8BA4\u8F93\u5417\uFF1F\u4F60\u5C06\u79BB\u573A\uFF08\u5DF2\u4ED8\u7684\u5206\u4FDD\u7559\uFF0C\u4E0D\u518D\u53C2\u4E0E\u540E\u7EED\uFF09\u3002",
      ) && sendCasual({ t: "resign" });
    }),
    renderMahjongBoard(),
    renderCasualHud());
}

export function getMahjongActions(e, t) {
  let u = e.players ? e.players[t] : null;
  if (!u)
    return {
      que: null,
      peng: false,
      gang: false,
      hu: false,
      huSelf: false,
      gangs: [],
      canDiscard: false,
    };
  let n = u.hand || [],
    a = u.melds || [],
    i = u.que || null,
    l = {
      que: i,
      peng: false,
      gang: false,
      hu: false,
      huSelf: false,
      gangs: [],
      canDiscard: false,
    },
    s = e.claim;
  if (s && s.eligible.includes(t)) {
    let p = s.tile,
      m = n.filter((h) => Math.floor(h / 4) === Math.floor(p / 4)).length;
    ((e.wallCount || 0) > 0 && m >= 3 && (l.gang = true),
      m >= 2 && (l.peng = true),
      (l.hu = !!mjEvaluateWin([...n, p], a, i, false, false, false)));
  }
  let o = e.turn === t;
  if (o && e.drawn) {
    if (
      ((l.huSelf = !!mjEvaluateWin(n, a, i, true, !!e.gangFlower, false)),
      (e.wallCount || 0) > 0)
    ) {
      let p = /* @__PURE__ */ new Set();
      for (let m of n) {
        let h = Math.floor(m / 4);
        if (p.has(h)) continue;
        p.add(h);
        let f = n.filter((F) => Math.floor(F / 4) === h).length;
        (f >= 4 ||
          (f === 1 &&
            a.some(
              (F) => F.type === "peng" && Math.floor(F.tile / 4) === h,
            ))) &&
          l.gangs.push(Math.floor(m / 4) * 4);
      }
    }
    l.canDiscard = true;
  } else o && !e.drawn && !s && (l.canDiscard = true);
  return l;
}

export function createMjActionButton(e, t, u) {
  let n = createEl("button", `primary mj-btn${t ? " " + t : ""}`, e);
  return ((n.type = "button"), n.addEventListener("click", u), n);
}

export function mjDiceSvg(e) {
  let t = {
    1: [[0, 0]],
    2: [
      [-8, -8],
      [8, 8],
    ],
    3: [
      [-8, -8],
      [0, 0],
      [8, 8],
    ],
    4: [
      [-8, -8],
      [8, -8],
      [-8, 8],
      [8, 8],
    ],
    5: [
      [-8, -8],
      [8, -8],
      [0, 0],
      [-8, 8],
      [8, 8],
    ],
    6: [
      [-8, -8],
      [8, -8],
      [-8, 0],
      [8, 0],
      [-8, 8],
      [8, 8],
    ],
  };
  return `<svg viewBox="-16 -16 32 32"><rect x="-14" y="-14" width="28" height="28" rx="6" fill="#fffdf6" stroke="#c9c9c9"/>${(t[e] || t[1]).map(([u, n]) => `<circle cx="${u}" cy="${n}" r="3" fill="#c01c28"/>`).join("")}</svg>`;
}

export function renderMahjongBoard() {
  let e = casualRoom.board;
  if (!e || !e.state) return;
  let t = e.state,
    u = t.mySeat,
    n = t.players || [],
    a = ["bottom", "right", "top", "left"],
    i = {
      top: byId("mj-seat-top"),
      left: byId("mj-seat-left"),
      right: byId("mj-seat-right"),
    },
    l = {
      top: byId("mj-riv-top"),
      left: byId("mj-riv-left"),
      right: byId("mj-riv-right"),
      bottom: byId("mj-riv-bottom"),
    };
  for (let f in i) i[f] && (i[f].innerHTML = "");
  for (let f in l) l[f] && (l[f].innerHTML = "");
  let s = getMahjongActions(t, u);
  for (let f of n) {
    let F = u == null ? f.seat : (f.seat - u + 4) % 4,
      g = a[F],
      E = (f.melds || []).map(mjMeldHtml).join(""),
      y = (f.discards || []).map((T) => mjTileHtml(T, "mj-tile--sm")).join("");
    if ((l[g] && (l[g].innerHTML = y), g === "bottom")) {
      let T = byId("mj-melds");
      T && (T.innerHTML = E);
      continue;
    }
    let C = i[g];
    if (!C) continue;
    let k = g !== "top",
      v = Array.from({ length: f.handCount || 0 }, () =>
        mjTileBackHtml(k ? "mj-tile--v" : ""),
      ).join(""),
      q = f.hu
        ? "\u5DF2\u80E1"
        : f.dead
          ? "\u5DF2\u79BB\u573A"
          : `${f.handCount} \u5F20`,
      b = t.turn === f.seat && t.phase !== "over";
    C.innerHTML = `
      <div class="mj-seat__head${b ? " is-turn" : ""}">
        <b>${escapeHtml(sideName("mahjong", f.seat))}</b><span>${q}</span>
      </div>
      <div class="mj-seat__backs${k ? " mj-seat__backs--v" : ""}">${v}</div>
      <div class="mj-seat__melds">${E}</div>`;
  }
  let o = byId("mj-center");
  if (o) {
    let f = t.turn != null ? sideName("mahjong", t.turn) : "\u2014",
      F =
        t.claim && t.lastDiscard
          ? mjTileHtml(t.lastDiscard.tile, "mj-tile--sm mj-tile--claim")
          : "";
    o.innerHTML = `
      <div class="mj-center__wall">\u4F59 ${t.wallCount ?? 0}</div>
      <div class="mj-center__dice">${mjDiceSvg(((t.dealer ?? 0) % 6) + 1)}</div>
      <div class="mj-center__turn${t.turn === u ? " is-me" : ""}">${escapeHtml(f)}</div>
      ${F ? `<div class="mj-center__claim">${F}</div>` : ""}`;
  }
  let p = byId("mj-msg");
  p && (p.textContent = t.lastEvent || "\u2014");
  let m = byId("mj-actions");
  if (m) {
    if (((m.innerHTML = ""), t.phase === "que" && u != null && !s.que)) {
      m.appendChild(createEl("span", "mj-actions__label", "\u5B9A\u7F3A"));
      for (let f of ["t", "s", "w"]) {
        let F = createEl("button", "primary mj-btn", MJ_SUIT_NAMES[f]);
        ((F.type = "button"),
          F.addEventListener("click", () => sendCasual({ t: "que", suit: f })),
          m.appendChild(F));
      }
      m.appendChild(
        createEl(
          "span",
          "co-actions__hint",
          "\u9009\u4E00\u95E8\u4E0D\u6253\u7684\u82B1\u8272\uFF08\u5148\u6253\u5149\u7F3A\u95E8\u724C\u624D\u80FD\u80E1\uFF09",
        ),
      );
    }
    if (t.claim && t.claim.eligible.includes(u))
      (s.hu &&
        m.appendChild(
          createMjActionButton("\u80E1", "mj-btn--hu", () =>
            sendCasual({ t: "claim", action: "hu" }),
          ),
        ),
        s.gang &&
          m.appendChild(
            createMjActionButton("\u6760", "mj-btn--gang", () =>
              sendCasual({ t: "claim", action: "gang" }),
            ),
          ),
        s.peng &&
          m.appendChild(
            createMjActionButton("\u78B0", "mj-btn--peng", () =>
              sendCasual({ t: "claim", action: "peng" }),
            ),
          ),
        m.appendChild(
          createMjActionButton("\u8FC7", "", () =>
            sendCasual({ t: "claim", action: "pass" }),
          ),
        ));
    else if (t.turn === u && t.drawn) {
      s.huSelf &&
        m.appendChild(
          createMjActionButton("\u81EA\u6478\u80E1\uFF01", "mj-btn--hu", () =>
            sendCasual({ t: "hu" }),
          ),
        );
      for (let f of s.gangs)
        m.appendChild(
          createMjActionButton(`\u6760 ${mjTileLabel(f)}`, "mj-btn--gang", () =>
            sendCasual({ t: "mjgang", tile: f }),
          ),
        );
    }
  }
  let h = byId("mj-hand");
  if (h) {
    let f = n[u],
      F = f ? f.hand || [] : [],
      g = f ? f.que : null,
      E = s.canDiscard,
      y = E && t.drawn && t.turn === u && F.length > 0,
      C = y ? F.slice(0, -1) : F,
      k = y ? F[F.length - 1] : null,
      v = (q) => {
        let b = g && mjSuitOf(q) === g;
        return mjTileHtml(
          q,
          `mj-tile--hand${E ? " mj-tile--play" : ""}${b ? " mj-tile--que" : ""}`,
        );
      };
    if (
      ((h.innerHTML =
        C.map(v).join("") +
          (k != null ? `<span class="mj-hand__gap"></span>${v(k)}` : "") ||
        '<span class="mj-none">\u7B49\u5F85\u5F00\u5C40\u2026</span>'),
      E)
    )
      for (let q of h.querySelectorAll(".mj-tile--play"))
        q.addEventListener("click", () => {
          let b = Number(q.dataset.id);
          Number.isInteger(b) && sendCasual({ t: "discard", tile: b });
        });
  }
}
