/**
 * 军棋标准棋盘渲染组件：主题切换、静态沙盘绘制、棋子 token 与交互层，返回 update/destroy 接口。
 */
import {
  starPath,
  fitSvgToBox,
  prefersReducedMotion,
  svgText,
  patchKeyedNodes,
  centerTransform,
  svgGroup,
  svgEl,
} from "./svg.js";
import {
  jqLegalMoves,
  JQ_HQS,
  JQ_PIECE_NAMES,
  jqDeployableCells,
  JQ_COLS,
  JQ_CAMPS,
  JQ_ROWS,
} from "../games/junqi-std.js";

export var JQ_THEME_KEY = "ddz_jstd_theme",
  JQ_THEMES = [
    { id: "war", label: "\u4F5C\u6218\u6C99\u76D8" },
    { id: "classic", label: "\u7ECF\u5178" },
    { id: "dark", label: "\u6697\u591C" },
  ],
  LEGACY_JQ_THEMES = { bright: "classic", retro: "classic" };

export function loadJqTheme() {
  try {
    let e = localStorage.getItem(JQ_THEME_KEY),
      t = LEGACY_JQ_THEMES[e] || e;
    if (t && JQ_THEMES.some((u) => u.id === t)) return t;
  } catch {}
  return "war";
}

export function applyJqTheme(e) {
  if (JQ_THEMES.some((t) => t.id === e)) {
    try {
      localStorage.setItem(JQ_THEME_KEY, e);
    } catch {}
    document.querySelectorAll(".bd-svg--jstd").forEach((t) => {
      for (let u of JQ_THEMES) t.classList.remove("t-" + u.id);
      t.classList.add("t-" + e);
    });
  }
}

export var JQ_METRICS = { cw: 76, ch: 52, px: 48, py: 36 },
  JQ_W = JQ_METRICS.px * 2 + 4 * JQ_METRICS.cw,
  JQ_H = JQ_METRICS.py * 2 + 11 * JQ_METRICS.ch,
  JQ_TOKEN_W = 64,
  JQ_TOKEN_H = 38,
  JQ_BOARD_RECT = { x: 10, y: 10, w: JQ_W - 20, h: JQ_H - 20 },
  jqCellX = (e) => JQ_METRICS.px + e * JQ_METRICS.cw,
  jqCellY = (e) => JQ_METRICS.py + e * JQ_METRICS.ch,
  JQ_SHOW_CAMP_DIAGS = false;

export function hillBlobPath(e, t, u, n) {
  let a = [];
  for (let i = 0; i < 64; i++) {
    let l = (i / 64) * Math.PI * 2,
      s =
        u * (1 + 0.13 * Math.sin(3 * l + n) + 0.07 * Math.sin(5 * l + n * 1.7));
    a.push(
      `${(e + s * Math.cos(l)).toFixed(1)},${(t + s * Math.sin(l)).toFixed(1)}`,
    );
  }
  return `M${a.join(" L")} Z`;
}

export function drawRailLine(e, t, u, n, a) {
  let i = u - e,
    l = n - t,
    s = Math.hypot(i, l) || 1,
    o = i / s,
    p = l / s,
    m = -p,
    h = o,
    f = e - o * 8,
    F = t - p * 8,
    g = u + o * 8,
    E = n + p * 8;
  (a.appendChild(
    svgEl("line", { x1: f, y1: F, x2: g, y2: E, class: "jx-rail-bed" }),
  ),
    a.appendChild(
      svgEl("line", { x1: f, y1: F, x2: g, y2: E, class: "jx-rail-tie" }),
    ));
  for (let y of [-1, 1])
    a.appendChild(
      svgEl("line", {
        x1: f + m * 3 * y,
        y1: F + h * 3 * y,
        x2: g + m * 3 * y,
        y2: E + h * 3 * y,
        class: "jx-rail",
      }),
    );
}

export function buildJqStaticBoard() {
  let e = svgGroup({ class: "jx-static" }),
    t = JQ_BOARD_RECT;
  (e.appendChild(
    svgEl("rect", {
      x: 1.5,
      y: 1.5,
      width: JQ_W - 3,
      height: JQ_H - 3,
      rx: 15,
      class: "jx-frame",
    }),
  ),
    e.appendChild(
      svgEl("rect", {
        x: 6.5,
        y: 6.5,
        width: JQ_W - 13,
        height: JQ_H - 13,
        rx: 11,
        class: "jx-frame-key",
      }),
    ),
    e.appendChild(
      svgEl("rect", {
        x: t.x,
        y: t.y,
        width: t.w,
        height: t.h,
        rx: 7,
        class: "jx-field",
      }),
    ));
  let u = svgGroup({ class: "jx-hills", "clip-path": "url(#jx-clip)" });
  for (let [o, p, m] of [
    [jqCellX(0.3), jqCellY(3.1), 0.7],
    [jqCellX(3.7), jqCellY(7.9), 2.3],
  ])
    for (let h of [34, 58, 86, 118])
      u.appendChild(
        svgEl("path", { d: hillBlobPath(o, p, h, m), class: "jx-contour" }),
      );
  e.appendChild(u);
  let n = (jqCellY(5) + jqCellY(6)) / 2;
  e.appendChild(
    svgEl("line", {
      x1: t.x + 2,
      y1: n,
      x2: t.x + t.w - 2,
      y2: n,
      class: "jx-frontline",
    }),
  );
  for (let o of [1, 3])
    (e.appendChild(
      svgEl("rect", {
        x: jqCellX(o) - 16,
        y: n - 6.5,
        width: 32,
        height: 13,
        rx: 4,
        class: "jx-front-tag",
      }),
    ),
      e.appendChild(
        svgText(jqCellX(o) + 1.5, n + 0.5, "\u524D\u7EBF", "jx-front-txt"),
      ));
  let a = svgGroup({ class: "jx-roads" }),
    i = /* @__PURE__ */ new Set(),
    l = (o, p) => {
      let m = o < p ? `${o}-${p}` : `${p}-${o}`;
      i.has(m) ||
        (i.add(m),
        a.appendChild(
          svgEl("line", {
            x1: jqCellX(o % 5),
            y1: jqCellY(Math.floor(o / 5)),
            x2: jqCellX(p % 5),
            y2: jqCellY(Math.floor(p / 5)),
            class: "jx-road",
          }),
        ));
    };
  for (let o = 0; o < JQ_ROWS; o++)
    for (let p = 0; p < JQ_COLS; p++) {
      let m = o * 5 + p;
      if (
        (p < 4 && l(m, m + 1),
        o < 11 && l(m, m + 5),
        JQ_SHOW_CAMP_DIAGS && JQ_CAMPS.has(m))
      )
        for (let h = -1; h <= 1; h++)
          for (let f = -1; f <= 1; f++) {
            let F = p + f,
              g = o + h;
            (!f && !h) ||
              F < 0 ||
              F >= 5 ||
              g < 0 ||
              g >= 12 ||
              l(m, g * 5 + F);
          }
    }
  e.appendChild(a);
  for (let o = 0; o < JQ_ROWS; o++)
    for (let p = 0; p < JQ_COLS; p++) {
      let m = o * 5 + p,
        h = jqCellX(p),
        f = jqCellY(o);
      JQ_CAMPS.has(m)
        ? (e.appendChild(
            svgEl("circle", { cx: h, cy: f, r: 21, class: "jx-camp" }),
          ),
          e.appendChild(
            svgEl("circle", { cx: h, cy: f, r: 16, class: "jx-camp-key" }),
          ),
          e.appendChild(svgText(h, f + 0.5, "\u884C\u8425", "jx-camp-txt")))
        : JQ_HQS.has(m)
          ? (e.appendChild(
              svgEl("path", {
                d: `M${h - 35},${f - 23} H${h + 35} V${f + 8} Q${h + 35},${f + 23} ${h},${f + 23} Q${h - 35},${f + 23} ${h - 35},${f + 8} Z`,
                class: "jx-hq",
              }),
            ),
            e.appendChild(svgText(h, f + 1, "\u5927\u672C\u8425", "jx-hq-txt")))
          : e.appendChild(
              svgEl("rect", {
                x: h - 23,
                y: f - 15,
                width: 46,
                height: 30,
                rx: 6,
                class: "jx-slot",
              }),
            );
    }
  let s = svgGroup({ class: "jx-rails" });
  return (
    drawRailLine(jqCellX(0), jqCellY(5), jqCellX(4), jqCellY(5), s),
    drawRailLine(jqCellX(0), jqCellY(6), jqCellX(4), jqCellY(6), s),
    drawRailLine(jqCellX(0), jqCellY(1), jqCellX(0), jqCellY(10), s),
    drawRailLine(jqCellX(4), jqCellY(1), jqCellX(4), jqCellY(10), s),
    drawRailLine(jqCellX(2), jqCellY(3), jqCellX(2), jqCellY(8), s),
    e.appendChild(s),
    e
  );
}

export function buildJqToken(e, t, u, n) {
  let a = e - JQ_TOKEN_W / 2,
    i = t - JQ_TOKEN_H / 2,
    l = svgGroup({ class: n });
  return (
    l.appendChild(
      svgEl("rect", {
        x: a + 0.5,
        y: i + 2.6,
        width: JQ_TOKEN_W,
        height: JQ_TOKEN_H,
        rx: 7,
        class: "jx-tok__shadow",
      }),
    ),
    l.appendChild(
      svgEl("rect", {
        x: a,
        y: i,
        width: JQ_TOKEN_W,
        height: JQ_TOKEN_H,
        rx: 7,
        class: "jx-tok__body",
      }),
    ),
    l.appendChild(
      svgEl("rect", {
        x: a + 2,
        y: i + 2,
        width: JQ_TOKEN_W - 4,
        height: JQ_TOKEN_H - 4,
        rx: 6,
        class: "jx-tok__key",
      }),
    ),
    l.appendChild(
      svgEl("rect", {
        x: a + 5,
        y: i + 3.5,
        width: JQ_TOKEN_W - 10,
        height: JQ_TOKEN_H * 0.38,
        rx: 4,
        class: "jx-tok__gloss",
      }),
    ),
    u.hidden
      ? l.appendChild(
          svgEl("path", {
            d: starPath(11),
            transform: `translate(${e} ${t})`,
            class: "jx-tok__star",
          }),
        )
      : l.appendChild(
          svgText(e, t + 1, JQ_PIECE_NAMES[u.k] || "?", "jx-tok__txt"),
        ),
    l
  );
}

export function buildCornerBrackets(e, t, u, n, a = 9) {
  let i = `M${e + a},${t} H${e} V${t + a} M${e + u - a},${t} H${e + u} V${t + a} M${e},${t + n - a} V${t + n} H${e + a} M${e + u},${t + n - a} V${t + n} H${e + u - a}`;
  return svgEl("path", { d: i, class: "jx-sel" });
}

export function createJunqiStdBoard({
  onMove: e,
  onNote: t,
  onMoveFx: u,
} = {}) {
  let n = svgEl("svg", {
      viewBox: `0 0 ${JQ_W} ${JQ_H}`,
      class: `bd-svg bd-svg--jstd t-${loadJqTheme()}`,
    }),
    a = svgEl("defs");
  ((a.innerHTML = `
    <linearGradient id="jxg-red" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" class="jxg-red-a"/><stop offset="1" class="jxg-red-b"/>
    </linearGradient>
    <linearGradient id="jxg-blue" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" class="jxg-blue-a"/><stop offset="1" class="jxg-blue-b"/>
    </linearGradient>
    <linearGradient id="jxg-redback" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" class="jxg-redback-a"/><stop offset="1" class="jxg-redback-b"/>
    </linearGradient>
    <linearGradient id="jxg-blueback" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" class="jxg-blueback-a"/><stop offset="1" class="jxg-blueback-b"/>
    </linearGradient>
    <linearGradient id="jxg-field" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" class="jxg-field-a"/><stop offset="1" class="jxg-field-b"/>
    </linearGradient>
    <linearGradient id="jxg-frame" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" class="jxg-frame-a"/><stop offset="1" class="jxg-frame-b"/>
    </linearGradient>
    <clipPath id="jx-clip"><rect x="${JQ_BOARD_RECT.x}" y="${JQ_BOARD_RECT.y}" width="${JQ_BOARD_RECT.w}" height="${JQ_BOARD_RECT.h}" rx="7"/></clipPath>`),
    n.appendChild(a),
    n.appendChild(buildJqStaticBoard()));
  let i = svgGroup({ class: "jx-layer" }),
    l = svgGroup({ class: "jx-layer" }),
    s = svgGroup({ class: "jx-layer", "pointer-events": "none" }),
    o = svgGroup({ class: "jx-layer", "pointer-events": "none" });
  (n.appendChild(i), n.appendChild(l), n.appendChild(s), n.appendChild(o));
  let p = svgEl("rect", {
    x: JQ_BOARD_RECT.x,
    y: JQ_BOARD_RECT.y,
    width: JQ_BOARD_RECT.w,
    height: JQ_BOARD_RECT.h,
    class: "jx-hot",
  });
  n.appendChild(p);
  let m = "",
    h = false,
    f = -1,
    F = null,
    g = null,
    E = null,
    y = null,
    C = /* @__PURE__ */ new Map(),
    k = /* @__PURE__ */ new Map(),
    v = /* @__PURE__ */ new Map(),
    q = /* @__PURE__ */ new Set(),
    b = [],
    T = [],
    S = null,
    R = null;
  function U() {
    fitSvgToBox(n, JQ_W, JQ_H, S);
  }
  function Z() {
    let $ = n.closest(".jqx-stage, .bd-stage");
    !$ ||
      $ === S ||
      ((S = $),
      R && R.disconnect(),
      typeof ResizeObserver < "u"
        ? ((R = new ResizeObserver(() => U())), R.observe($))
        : n.addEventListener("resize", U),
      U());
  }
  let ue = ($) => {
      let O = $ % 5,
        L = Math.floor($ / 5);
      return [jqCellX(O), jqCellY(h ? 11 - L : L)];
    },
    N = ($, O) => {
      (($.textContent = ""), O.clear());
    };
  function he() {
    for (let $ of T) clearTimeout($);
    T = [];
    for (let $ of b) {
      try {
        $.anim && $.anim.cancel();
      } catch {}
      try {
        $.el.remove();
      } catch {}
    }
    ((b = []), q.clear());
    for (let $ of C.values()) $.el.classList.remove("is-hide");
  }
  let de = ($, O) => T.push(setTimeout($, O));
  function Be($, O, L) {
    let P = $.animate ? $.animate(O, L) : null;
    return (b.push({ el: $, anim: P }), P);
  }
  function Te($) {
    q.delete($);
    let O = C.get("c" + $);
    O &&
      (O.el.classList.remove("is-hide"),
      O.el.animate &&
        O.el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 170,
          easing: "ease-out",
        }));
  }
  function Me($) {
    if (!y || !$.last || $.moveCount == null || $.moveCount !== y.moveCount + 1)
      return null;
    let { from: O, to: L, by: P } = $.last;
    if (O === L || !y.board[O]) return null;
    let Q = y.board[O],
      ie = y.board[L] || null,
      ce = "move";
    return (
      ie &&
        ($.board[L] && $.board[L].s === P
          ? (ce = "win")
          : $.board[L]
            ? (ce = "lose")
            : (ce = "both")),
      {
        from: O,
        to: L,
        by: P,
        mover: Q,
        defender: ie,
        outcome: ce,
        flag: !!($.winner && $.reason === "flag"),
      }
    );
  }
  function we($, O, L = []) {
    let P = ["jx-tok", $.s === "r" ? "is-red" : "is-blue"];
    return (
      $.s === m && P.push("is-mine"),
      $.hidden && P.push("is-hidden"),
      O === f && P.push("is-sel"),
      q.has(O) && P.push("is-hide"),
      P.concat(L).join(" ")
    );
  }
  function Se($) {
    let [O, L] = ue($.from),
      [P, Q] = ue($.to);
    ($.outcome === "move" || $.outcome === "win") && q.add($.to);
    let ie = centerTransform(
      buildJqToken(O, L, $.mover, we($.mover, $.from, ["is-ghost"])),
    );
    (o.appendChild(ie),
      Be(
        ie,
        [
          { transform: "translate(0px, 0px) scale(1)" },
          {
            transform: `translate(${(P - O) / 2}px, ${(Q - L) / 2}px) scale(1.12)`,
            offset: 0.5,
          },
          { transform: `translate(${P - O}px, ${Q - L}px) scale(1)` },
        ],
        {
          duration: 280,
          easing: "cubic-bezier(.45,.05,.25,1)",
          fill: "forwards",
        },
      ));
    let ce = null;
    ($.outcome === "both" &&
      ((ce = centerTransform(
        buildJqToken(P, Q, $.defender, we($.defender, $.to, ["is-ghost"])),
      )),
      o.appendChild(ce)),
      de(() => {
        if (($.defender && W(P, Q, $.flag), $.outcome === "lose")) {
          Be(
            ie,
            [
              { opacity: 1 },
              {
                opacity: 0,
                transform: `translate(${P - O}px, ${Q - L}px) scale(.7)`,
              },
            ],
            { duration: 220, fill: "forwards" },
          );
          let De = C.get("c" + $.to);
          (De &&
            (De.el.classList.add("is-hit"),
            de(() => De.el.classList.remove("is-hit"), 420)),
            G(P, Q, "\u9632\u5B88\u6210\u529F", "ok"));
        } else
          $.outcome === "both"
            ? (Be(
                ie,
                [
                  { opacity: 1 },
                  {
                    opacity: 0,
                    transform: `translate(${P - O}px, ${Q - L}px) scale(.6)`,
                  },
                ],
                { duration: 240, fill: "forwards" },
              ),
              Be(ce, [{ opacity: 1 }, { opacity: 0, transform: "scale(.6)" }], {
                duration: 240,
                fill: "forwards",
              }),
              G(P, Q, "\u540C\u5F52\u4E8E\u5C3D", "mutual"))
            : (ie.remove(),
              Te($.to),
              $.outcome === "win" &&
                G(
                  P,
                  Q,
                  $.mover.s === m
                    ? "\u8FDB\u653B\u5F97\u624B"
                    : "\u6211\u65B9\u5931\u5B88",
                  $.mover.s === m ? "ok" : "bad",
                ));
        $.flag && de(() => G(P, Q, "\u519B\u65D7\u88AB\u593A", "flag"), 520);
      }, 290));
  }
  function W($, O, L) {
    let P = centerTransform(
      svgEl("circle", {
        cx: $,
        cy: O,
        r: 11,
        class: "jx-ring" + (L ? " is-flag" : ""),
      }),
    );
    (o.appendChild(P),
      Be(
        P,
        [
          { transform: "scale(.3)", opacity: 1 },
          { transform: "scale(3.4)", opacity: 0 },
        ],
        { duration: 460, easing: "cubic-bezier(.1,.7,.3,1)", fill: "forwards" },
      ));
    let Q = centerTransform(svgGroup({ class: "jx-sparks" }));
    for (let ie = 0; ie < 8; ie++) {
      let ce = (ie * Math.PI) / 4 + Math.PI / 8;
      Q.appendChild(
        svgEl("line", {
          x1: $ + Math.cos(ce) * 8,
          y1: O + Math.sin(ce) * 8,
          x2: $ + Math.cos(ce) * 20,
          y2: O + Math.sin(ce) * 20,
          class: "jx-spark",
          transform: `rotate(0 ${$} ${O})`,
        }),
      );
    }
    ((Q.style.transformOrigin = `${$}px ${O}px`),
      (Q.style.transformBox = "view-box"),
      o.appendChild(Q),
      Be(
        Q,
        [
          { transform: "scale(.3)", opacity: 1 },
          { transform: "scale(1.5)", opacity: 0 },
        ],
        { duration: 420, easing: "ease-out", fill: "forwards" },
      ));
  }
  function G($, O, L, P) {
    let Q = centerTransform(svgText($, O - 28, L, `jx-float is-${P}`));
    (o.appendChild(Q),
      Be(
        Q,
        [
          { transform: "translateY(6px)", opacity: 0 },
          { transform: "translateY(0px)", opacity: 1, offset: 0.18 },
          { transform: "translateY(-4px)", opacity: 1, offset: 0.72 },
          { transform: "translateY(-14px)", opacity: 0 },
        ],
        { duration: 1050, easing: "ease-out", fill: "forwards" },
      ));
  }
  function ne($, O = {}) {
    ((g = $), (E = O), Z());
    let L = $.state || {};
    if (!L.board) {
      (N(l, C), N(i, k), N(s, v), (y = null));
      return;
    }
    let P = $.mySide || m;
    P !== m && ((m = P), (f = -1));
    let Q = m === "b";
    Q !== h && ((h = Q), (f = -1));
    let ie = $.mode === "deploy",
      ce = !ie && !L.winner && !!m && L.turn === m;
    (n.classList.toggle("is-over", !!L.winner),
      n.classList.toggle("is-myturn", ce),
      (p.style.cursor = ce || (ie && m) ? "pointer" : "default"));
    let De = Me(L);
    (he(),
      De &&
        (u && u(De),
        prefersReducedMotion() ||
          ((De.outcome === "move" || De.outcome === "win") && q.add(De.to),
          Se(De))));
    let A = [],
      H = L.last;
    if (H && !ie && Number.isInteger(H.to)) {
      if (Number.isInteger(H.from) && H.from !== H.to) {
        let [J, V] = ue(H.from);
        A.push({
          key: "lf",
          sig: `${H.from}${h ? "f" : ""}`,
          build: () =>
            svgEl("rect", {
              x: J - 26,
              y: V - 15,
              width: 52,
              height: 30,
              rx: 6,
              class: "jx-from",
            }),
        });
      }
      let [_, I] = ue(H.to);
      A.push({
        key: "lt",
        sig: `${H.to}${h ? "f" : ""}`,
        build: () =>
          svgEl("rect", {
            x: _ - JQ_TOKEN_W / 2 - 3,
            y: I - JQ_TOKEN_H / 2 - 3,
            width: JQ_TOKEN_W + 6,
            height: JQ_TOKEN_H + 6,
            rx: 9,
            class: "jx-last",
          }),
      });
    }
    if (ie && m) {
      let _ = F && F.kind;
      for (let I of jqDeployableCells(m)) {
        if (L.board[I]) continue;
        let [J, V] = ue(I),
          j = _ ? F.ok(_, I) : true;
        (_ && !j) ||
          A.push({
            key: "d" + I,
            sig: _ ? "k" : "a",
            build: () =>
              svgEl("rect", {
                x: J - JQ_TOKEN_W / 2 - 2,
                y: V - JQ_TOKEN_H / 2 - 2,
                width: JQ_TOKEN_W + 4,
                height: JQ_TOKEN_H + 4,
                rx: 8,
                class: _ ? "jx-ok" : "jx-any",
              }),
          });
      }
    }
    if (f >= 0) {
      let [_, I] = ue(f);
      A.push({
        key: "halo",
        sig: `${f}${h ? "f" : ""}`,
        build: () =>
          svgEl("rect", {
            x: _ - JQ_TOKEN_W / 2 - 6,
            y: I - JQ_TOKEN_H / 2 - 5,
            width: JQ_TOKEN_W + 12,
            height: JQ_TOKEN_H + 12,
            rx: 11,
            class: "jx-halo",
          }),
      });
    }
    patchKeyedNodes(i, k, A);
    let M = [];
    for (let _ = 0; _ < JQ_COLS * JQ_ROWS; _++) {
      let I = L.board[_];
      if (!I) continue;
      let [J, V] = ue(_),
        j = !ie && !!H && H.to === _;
      M.push({
        key: "c" + _,
        sig: `${I.k || ""}|${I.s}|${I.hidden ? 1 : 0}|${_ === f ? 1 : 0}|${j ? 1 : 0}|${q.has(_) ? 1 : 0}|${I.s === m ? 1 : 0}|${h ? "f" : ""}`,
        build: () => {
          let X = we(I, _, j ? ["is-last"] : []),
            re = buildJqToken(J, V, I, X);
          return ((re.dataset.cell = _), re);
        },
      });
    }
    patchKeyedNodes(l, C, M);
    let D = [],
      w = [];
    if ((f >= 0 && ce && w.push(...jqLegalMoves(L.board, f)), f >= 0)) {
      let [_, I] = ue(f);
      D.push({
        key: "sel",
        sig: `${f}${h ? "f" : ""}`,
        build: () =>
          buildCornerBrackets(
            _ - JQ_TOKEN_W / 2 - 5,
            I - JQ_TOKEN_H / 2 - 5,
            JQ_TOKEN_W + 10,
            JQ_TOKEN_H + 10,
          ),
      });
    }
    for (let _ of w) {
      let [I, J] = ue(_),
        V = !!L.board[_];
      D.push({
        key: "t" + _,
        sig: V ? "c" : "e",
        build: () =>
          V
            ? centerTransform(
                svgEl("ellipse", {
                  cx: I,
                  cy: J,
                  rx: JQ_TOKEN_W / 2 + 5,
                  ry: JQ_TOKEN_H / 2 + 5,
                  class: "jx-aim",
                }),
              )
            : svgEl("circle", { cx: I, cy: J, r: 6.5, class: "jx-dot" }),
      });
    }
    (patchKeyedNodes(s, v, D),
      (y = { moveCount: L.moveCount, board: L.board }));
  }
  p.addEventListener("click", ($) => {
    let O = n.getBoundingClientRect();
    if (!O.width || !g) return;
    let L = ($.clientX - O.left) * (JQ_W / O.width),
      P = ($.clientY - O.top) * (JQ_W / O.width),
      Q = Math.max(
        0,
        Math.min(4, Math.round((L - JQ_METRICS.px) / JQ_METRICS.cw)),
      ),
      ie = Math.max(
        0,
        Math.min(11, Math.round((P - JQ_METRICS.py) / JQ_METRICS.ch)),
      );
    te((h ? 11 - ie : ie) * 5 + Q);
  });
  function te($) {
    if (!g || g.winner) return;
    let O = g.state || {};
    if (g.mode === "deploy") {
      e && e(-1, $);
      return;
    }
    if (!m) return;
    let L = O.board && O.board[$];
    if (L && L.s === m && !L.hidden) {
      if (
        ((f = f === $ ? -1 : $),
        f >= 0 && O.turn === m && !jqLegalMoves(O.board, f).length)
      ) {
        let P =
          L.k === "dilei"
            ? "\u5730\u96F7\u4E0D\u80FD\u79FB\u52A8"
            : L.k === "junqi"
              ? "\u519B\u65D7\u4E0D\u80FD\u79FB\u52A8"
              : JQ_HQS.has($)
                ? "\u5927\u672C\u8425\u91CC\u7684\u68CB\u5B50\u4E0D\u80FD\u518D\u79FB\u52A8"
                : "\u8FD9\u679A\u68CB\u5B50\u73B0\u5728\u6CA1\u6709\u53EF\u8D70\u7684\u4F4D\u7F6E";
        t && t(P);
      }
      ne(g, E);
      return;
    }
    if (f >= 0) {
      let P = f;
      ((f = -1),
        O.turn === m && jqLegalMoves(O.board, P).includes($) && e && e(P, $),
        ne(g, E));
    }
  }
  return {
    root: n,
    paint: ne,
    setDeployHint($, O) {
      ((F = $ ? { kind: $, ok: O } : null), g && ne(g, E));
    },
    refit: U,
    destroy() {
      (R && R.disconnect(), he());
    },
  };
}
