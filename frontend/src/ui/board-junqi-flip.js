/**
 * 军棋翻棋棋盘渲染组件（SVG 棋盘 + 棋子翻转/移动动画）。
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
import { JF_COLS, JF_PIECE_NAMES, JF_ROWS } from "../games/junqi-flip.js";
import { buildCornerBrackets } from "./board-junqi-std.js";

export var JF_BOARD_METRICS = { cw: 112, ch: 148, padX: 64, padY: 80 },
  JF_ICON_W = 98,
  JF_ICON_H = 130,
  JF_CANVAS = {
    land: JF_BOARD_METRICS.padX * 2 + 5 * JF_BOARD_METRICS.cw,
    port: JF_BOARD_METRICS.padX * 2 + 3 * JF_BOARD_METRICS.cw,
  },
  JF_CANVAS_H = {
    land: JF_BOARD_METRICS.padY * 2 + 3 * JF_BOARD_METRICS.ch,
    port: JF_BOARD_METRICS.padY * 2 + 5 * JF_BOARD_METRICS.ch,
  },
  JF_PIECE_ICONS = {
    dilei: () => {
      let e = svgGroup({ class: "ja-ico" });
      e.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 6.2 }));
      for (let t = 0; t < 8; t++) {
        let u = (t * Math.PI) / 4;
        e.appendChild(
          svgEl("line", {
            x1: Math.cos(u) * 7.5,
            y1: Math.sin(u) * 7.5,
            x2: Math.cos(u) * 10.5,
            y2: Math.sin(u) * 10.5,
          }),
        );
      }
      return e;
    },
    zhadan: () => {
      let e = svgGroup({ class: "ja-ico" });
      return (
        e.appendChild(svgEl("circle", { cx: -0.5, cy: 2.5, r: 8 })),
        e.appendChild(
          svgEl("path", {
            d: "M3,-4.5 Q6,-9 10,-8",
            fill: "none",
            "stroke-width": 2.2,
            "stroke-linecap": "round",
          }),
        ),
        e.appendChild(
          svgEl("path", {
            d: starPath(3.6, 1.6),
            transform: "translate(11 -9)",
          }),
        ),
        e
      );
    },
    junqi: () => {
      let e = svgGroup({ class: "ja-ico" });
      return (
        e.appendChild(
          svgEl("line", {
            x1: -4,
            y1: -11,
            x2: -4,
            y2: 11,
            "stroke-width": 2.4,
            "stroke-linecap": "round",
          }),
        ),
        e.appendChild(svgEl("path", { d: "M-4,-11 L10,-7 L-4,-3 Z" })),
        e
      );
    },
  };

export function createJunqiFlipBoard({ onPoint: e } = {}) {
  let t = svgEl("svg", {
      viewBox: `0 0 ${JF_CANVAS.land} ${JF_CANVAS_H.land}`,
      class: "bd-svg bd-svg--junqi",
    }),
    u = svgEl("defs");
  ((u.innerHTML = `
    <linearGradient id="jag-red" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" class="jag-red-a"/><stop offset="1" class="jag-red-b"/>
    </linearGradient>
    <linearGradient id="jag-blue" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" class="jag-blue-a"/><stop offset="1" class="jag-blue-b"/>
    </linearGradient>
    <linearGradient id="jag-back" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" class="jag-back-a"/><stop offset="1" class="jag-back-b"/>
    </linearGradient>
    <linearGradient id="jag-board" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" class="jag-board-a"/><stop offset="1" class="jag-board-b"/>
    </linearGradient>
    <clipPath id="ja-clip"></clipPath>`),
    t.appendChild(u));
  let n = svgGroup({ class: "ja-static" }),
    a = svgGroup({ class: "jx-layer" }),
    i = svgGroup({ class: "jx-layer" }),
    l = svgGroup({ class: "jx-layer", "pointer-events": "none" }),
    s = svgGroup({ class: "jx-layer", "pointer-events": "none" });
  (t.appendChild(n),
    t.appendChild(a),
    t.appendChild(i),
    t.appendChild(l),
    t.appendChild(s));
  let o = svgEl("rect", { class: "jx-hot" });
  t.appendChild(o);
  let p = false,
    m = null,
    h = null,
    f = null,
    F = /* @__PURE__ */ new Map(),
    g = /* @__PURE__ */ new Map(),
    E = /* @__PURE__ */ new Map(),
    y = /* @__PURE__ */ new Set(),
    C = [],
    k = [],
    v = null,
    q = null,
    b = (W) => {
      let G = W % JF_COLS,
        ne = Math.floor(W / JF_COLS),
        te = p ? ne : G,
        $ = p ? G : ne;
      return [
        JF_BOARD_METRICS.padX + te * JF_BOARD_METRICS.cw,
        JF_BOARD_METRICS.padY + $ * JF_BOARD_METRICS.ch,
      ];
    };
  function T(W) {
    if (W === p && n.childNodes.length) return false;
    p = W;
    let G = p ? JF_CANVAS.port : JF_CANVAS.land,
      ne = p ? JF_CANVAS_H.port : JF_CANVAS_H.land;
    (t.setAttribute("viewBox", `0 0 ${G} ${ne}`),
      (u.querySelector("#ja-clip").innerHTML =
        `<rect x="10" y="10" width="${G - 20}" height="${ne - 20}" rx="14"/>`),
      (n.textContent = ""),
      n.appendChild(
        svgEl("rect", {
          x: 1.5,
          y: 1.5,
          width: G - 3,
          height: ne - 3,
          rx: 20,
          class: "ja-frame",
        }),
      ),
      n.appendChild(
        svgEl("rect", {
          x: 6.5,
          y: 6.5,
          width: G - 13,
          height: ne - 13,
          rx: 16,
          class: "ja-frame-key",
        }),
      ),
      n.appendChild(
        svgEl("rect", {
          x: 10,
          y: 10,
          width: G - 20,
          height: ne - 20,
          rx: 14,
          class: "ja-board",
        }),
      ));
    let te = svgGroup({ class: "ja-weave", "clip-path": "url(#ja-clip)" });
    for (let $ = 0, O = 10; O < ne; O += 22, $++)
      te.appendChild(
        svgEl("line", {
          x1: 10,
          y1: O,
          x2: G - 10,
          y2: O + ($ % 2 ? 2 : -2),
          class: "ja-weave-line",
        }),
      );
    n.appendChild(te);
    for (let $ = 0; $ < JF_COLS * JF_ROWS; $++) {
      let [O, L] = b($);
      n.appendChild(
        svgEl("rect", {
          x: O - JF_ICON_W / 2 - 4,
          y: L - JF_ICON_H / 2 - 4,
          width: JF_ICON_W + 8,
          height: JF_ICON_H + 8,
          rx: 16,
          class: "ja-slot",
        }),
      );
    }
    return (
      o.setAttribute("x", 10),
      o.setAttribute("y", 10),
      o.setAttribute("width", G - 20),
      o.setAttribute("height", ne - 20),
      F.clear(),
      (i.textContent = ""),
      g.clear(),
      E.clear(),
      true
    );
  }
  function S() {
    let W = v;
    if (!W) return;
    let G = getComputedStyle(W),
      ne =
        W.clientWidth -
        (parseFloat(G.paddingLeft) || 0) -
        (parseFloat(G.paddingRight) || 0),
      te =
        W.clientHeight -
        (parseFloat(G.paddingTop) || 0) -
        (parseFloat(G.paddingBottom) || 0);
    if (ne <= 0 || te <= 0) return;
    let $ = Math.min(ne / JF_CANVAS.land, te / JF_CANVAS_H.land),
      O = Math.min(ne / JF_CANVAS.port, te / JF_CANVAS_H.port) > $ * 1.04;
    (T(O) && m && Se(m, h, true),
      fitSvgToBox(
        t,
        p ? JF_CANVAS.port : JF_CANVAS.land,
        p ? JF_CANVAS_H.port : JF_CANVAS_H.land,
        W,
      ));
  }
  function R() {
    let W = t.closest(".jqx-stage, .bd-stage");
    !W ||
      W === v ||
      ((v = W),
      q && q.disconnect(),
      typeof ResizeObserver < "u" &&
        ((q = new ResizeObserver(() => S())), q.observe(W)),
      S());
  }
  let U = (W, G) => {
    ((W.textContent = ""), G.clear());
  };
  function Z() {
    for (let W of k) clearTimeout(W);
    k = [];
    for (let W of C) {
      try {
        W.anim && W.anim.cancel();
      } catch {}
      try {
        W.el.remove();
      } catch {}
    }
    ((C = []), y.clear());
    for (let W of F.values()) W.el.classList.remove("is-hide");
  }
  let ue = (W, G) => k.push(setTimeout(W, G));
  function N(W, G, ne) {
    let te = W.animate ? W.animate(G, ne) : null;
    return (C.push({ el: W, anim: te }), te);
  }
  function he(W, G, ne, te) {
    let $ = W - JF_ICON_W / 2,
      O = G - JF_ICON_H / 2,
      L = svgGroup({ class: te });
    if (
      (L.appendChild(
        svgEl("rect", {
          x: $ + 1,
          y: O + 3,
          width: JF_ICON_W,
          height: JF_ICON_H,
          rx: 12,
          class: "ja-card__shadow",
        }),
      ),
      L.appendChild(
        svgEl("rect", {
          x: $,
          y: O,
          width: JF_ICON_W,
          height: JF_ICON_H,
          rx: 12,
          class: "ja-card__body",
        }),
      ),
      L.appendChild(
        svgEl("rect", {
          x: $ + 5,
          y: O + 5,
          width: JF_ICON_W - 10,
          height: JF_ICON_H - 10,
          rx: 9,
          class: "ja-card__key",
        }),
      ),
      L.appendChild(
        svgEl("rect", {
          x: $ + 8,
          y: O + 7,
          width: JF_ICON_W - 16,
          height: JF_ICON_H * 0.36,
          rx: 7,
          class: "ja-card__gloss",
        }),
      ),
      ne.o)
    ) {
      L.appendChild(
        svgText(W, G - 14, JF_PIECE_NAMES[ne.k] || "?", "ja-card__txt"),
      );
      let P = {
        siling: 9,
        junzhang: 8,
        shizhang: 7,
        lvzhang: 6,
        tuanzhang: 5,
        yingzhang: 4,
        lianzhang: 3,
        paizhang: 2,
        gongbing: 1,
      }[ne.k];
      if (P) {
        let Q = svgGroup({ class: "ja-pips" });
        for (let ie = 0; ie < 9; ie++) {
          let ce = W - 32 + ie * 8;
          Q.appendChild(
            svgEl("rect", {
              x: ce - 2,
              y: G + 30,
              width: 4,
              height: 9,
              rx: 1.4,
              class: ie < P ? "ja-pip is-on" : "ja-pip",
            }),
          );
        }
        L.appendChild(Q);
      } else if (JF_PIECE_ICONS[ne.k]) {
        let Q = JF_PIECE_ICONS[ne.k]();
        (Q.setAttribute("transform", `translate(${W} ${G + 33})`),
          L.appendChild(Q));
      }
    } else {
      (L.appendChild(
        svgEl("circle", { cx: W, cy: G, r: 27, class: "ja-card__seal" }),
      ),
        L.appendChild(svgText(W, G + 1, "\u519B", "ja-card__sealtxt")));
      for (let [P, Q] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        L.appendChild(
          svgEl("circle", {
            cx: W + P * (JF_ICON_W / 2 - 13),
            cy: G + Q * (JF_ICON_H / 2 - 13),
            r: 2.2,
            class: "ja-card__stud",
          }),
        );
    }
    return L;
  }
  function de(W, G, ne, te) {
    let $ = centerTransform(
      svgText(W, G - JF_ICON_H / 2 - 6, ne, `jx-float is-${te}`),
    );
    (s.appendChild($),
      N(
        $,
        [
          { transform: "translateY(6px)", opacity: 0 },
          { transform: "translateY(0px)", opacity: 1, offset: 0.18 },
          { transform: "translateY(-4px)", opacity: 1, offset: 0.72 },
          { transform: "translateY(-14px)", opacity: 0 },
        ],
        { duration: 1050, easing: "ease-out", fill: "forwards" },
      ));
  }
  function Be(W, G) {
    let ne = centerTransform(
      svgEl("circle", { cx: W, cy: G, r: 22, class: "jx-ring" }),
    );
    (s.appendChild(ne),
      N(
        ne,
        [
          { transform: "scale(.3)", opacity: 1 },
          { transform: "scale(2.2)", opacity: 0 },
        ],
        { duration: 440, easing: "cubic-bezier(.1,.7,.3,1)", fill: "forwards" },
      ));
  }
  function Te(W) {
    return !f || !W.last || W.moveCount !== f.moveCount + 1
      ? null
      : { last: W.last, prevCells: f.cells };
  }
  function Me(W, G) {
    let ne = F.get("c" + G.idx);
    if (!ne) return;
    let te = ne.el;
    centerTransform(te);
    let [$, O] = b(G.idx),
      L = centerTransform(he($, O, { o: 0 }, "ja-card is-back is-ghost"));
    (s.appendChild(L),
      N(L, [{ transform: "scaleX(1)" }, { transform: "scaleX(0.06)" }], {
        duration: 150,
        easing: "ease-in",
        fill: "forwards",
      }),
      ue(() => {
        (L.remove(),
          y.delete(G.idx),
          te.classList.remove("is-hide"),
          N(
            te,
            [
              { transform: "scaleX(0.06)", opacity: 0.4 },
              { transform: "scaleX(1)", opacity: 1 },
            ],
            { duration: 240, easing: "cubic-bezier(.2,.9,.3,1.15)" },
          ));
      }, 150));
  }
  function we(W, G) {
    let ne = G.prevCells[G.from],
      te = G.prevCells[G.to];
    if (!ne) return null;
    let [$, O] = b(G.from),
      [L, P] = b(G.to),
      Q = ["ja-card", ne.s === "r" ? "is-red" : "is-blue", "is-ghost"],
      ie = centerTransform(he($, O, ne, Q.join(" ")));
    s.appendChild(ie);
    let ce = L - $,
      De = P - O;
    (N(
      ie,
      [
        { transform: "translate(0px, 0px) scale(1)" },
        {
          transform: `translate(${ce / 2}px, ${De / 2}px) scale(1.1)`,
          offset: 0.5,
        },
        { transform: `translate(${ce}px, ${De}px) scale(1)` },
      ],
      {
        duration: 260,
        easing: "cubic-bezier(.45,.05,.25,1)",
        fill: "forwards",
      },
    ),
      W.cells[G.to] && W.cells[G.to].s === ne.s && y.add(G.to));
    let A = null;
    (te &&
      !W.cells[G.to] &&
      ((A = centerTransform(
        he(L, P, te, `ja-card ${te.s === "r" ? "is-red" : "is-blue"} is-ghost`),
      )),
      s.appendChild(A)),
      ue(() => {
        if ((te && Be(L, P), te && !W.cells[G.to]))
          (N(
            ie,
            [
              { opacity: 1 },
              {
                opacity: 0,
                transform: `translate(${ce}px, ${De}px) scale(.6)`,
              },
            ],
            { duration: 240, fill: "forwards" },
          ),
            N(A, [{ opacity: 1 }, { opacity: 0, transform: "scale(.6)" }], {
              duration: 240,
              fill: "forwards",
            }));
        else if (te)
          N(
            ie,
            [
              { opacity: 1 },
              {
                opacity: 0,
                transform: `translate(${ce}px, ${De}px) scale(.7)`,
              },
            ],
            { duration: 220, fill: "forwards" },
          );
        else {
          (ie.remove(), y.delete(G.to));
          let H = F.get("c" + G.to);
          H &&
            (H.el.classList.remove("is-hide"),
            H.el.animate &&
              H.el.animate([{ opacity: 0 }, { opacity: 1 }], {
                duration: 170,
                easing: "ease-out",
              }));
        }
        if (te) {
          let H =
              G.text === "\u88AB\u5403" ||
              G.text === "\u78B0\u96F7\u9635\u4EA1",
            M = ne.s === (m && m.mySide),
            D =
              G.text === "\u540C\u5F52\u4E8E\u5C3D"
                ? "mutual"
                : H === M
                  ? "bad"
                  : "ok";
          de(L, P, G.text || "\u4EA4\u6218", D);
        }
      }, 270));
  }
  function Se(W, G = {}, ne = false) {
    ((m = W), (h = G), R());
    let te = W.state;
    if (!te || !te.cells) {
      (U(i, F), U(a, g), U(l, E), (f = null));
      return;
    }
    let $ = W.mySide || "",
      O = !!$ && !W.winner && te.turn === $;
    (t.classList.toggle("is-over", !!W.winner),
      t.classList.toggle("is-myturn", O),
      (o.style.cursor = O ? "pointer" : "default"));
    let L = ne ? null : Te(te);
    (ne || Z(),
      L &&
        !prefersReducedMotion() &&
        (L.last.type === "flip" ? y.add(L.last.idx) : we(te, L.last)));
    let P = [],
      Q = te.last,
      ie = Q ? (Q.type === "flip" ? Q.idx : Q.to) : -1;
    if (ie >= 0) {
      let [M, D] = b(ie);
      P.push({
        key: "l",
        sig: `${ie}${p ? "p" : "l"}`,
        build: () =>
          svgEl("rect", {
            x: M - JF_ICON_W / 2 - 7,
            y: D - JF_ICON_H / 2 - 7,
            width: JF_ICON_W + 14,
            height: JF_ICON_H + 14,
            rx: 18,
            class: "ja-last",
          }),
      });
    }
    patchKeyedNodes(a, g, P);
    let ce = G.selected,
      De = G.tips || [],
      A = [];
    for (let M = 0; M < te.cells.length; M++) {
      let D = te.cells[M];
      if (!D) continue;
      let [w, _] = b(M);
      A.push({
        key: "c" + M,
        sig: `${D.k || ""}|${D.s || ""}|${D.o ? 1 : 0}|${M === ce ? 1 : 0}|${M === ie ? 1 : 0}|${y.has(M) ? 1 : 0}|${w},${_}`,
        build: () => {
          let I = [
            "ja-card",
            D.o ? (D.s === "r" ? "is-red" : "is-blue") : "is-back",
          ];
          (D.o && D.s === $ && I.push("is-mine"),
            M === ce && I.push("is-sel"),
            M === ie && I.push("is-last"),
            y.has(M) && I.push("is-hide"));
          let J = he(w, _, D, I.join(" "));
          return ((J.dataset.cell = M), J);
        },
      });
    }
    patchKeyedNodes(i, F, A);
    let H = [];
    if (ce >= 0) {
      let [M, D] = b(ce);
      H.push({
        key: "sel",
        sig: `${ce}${p ? "p" : "l"}`,
        build: () =>
          buildCornerBrackets(
            M - JF_ICON_W / 2 - 7,
            D - JF_ICON_H / 2 - 7,
            JF_ICON_W + 14,
            JF_ICON_H + 14,
            13,
          ),
      });
    }
    for (let M of De) {
      let [D, w] = b(M),
        _ = !!te.cells[M];
      H.push({
        key: "t" + M,
        sig: `${_ ? "c" : "e"}${p ? "p" : "l"}`,
        build: () =>
          _
            ? centerTransform(
                svgEl("rect", {
                  x: D - JF_ICON_W / 2 - 6,
                  y: w - JF_ICON_H / 2 - 6,
                  width: JF_ICON_W + 12,
                  height: JF_ICON_H + 12,
                  rx: 17,
                  class: "jx-aim",
                }),
              )
            : svgEl("circle", { cx: D, cy: w, r: 10, class: "jx-dot" }),
      });
    }
    (patchKeyedNodes(l, E, H),
      L && L.last.type === "flip" && !prefersReducedMotion() && Me(te, L.last),
      (f = { moveCount: te.moveCount, cells: te.cells }));
  }
  return (
    o.addEventListener("click", (W) => {
      let G = t.getBoundingClientRect();
      if (!G.width) return;
      let ne = t.viewBox.baseVal,
        te = (W.clientX - G.left) * (ne.width / G.width),
        $ = (W.clientY - G.top) * (ne.width / G.width),
        O = Math.max(
          0,
          Math.min(
            p ? 3 : 5,
            Math.round((te - JF_BOARD_METRICS.padX) / JF_BOARD_METRICS.cw),
          ),
        ),
        L = Math.max(
          0,
          Math.min(
            p ? 5 : 3,
            Math.round(($ - JF_BOARD_METRICS.padY) / JF_BOARD_METRICS.ch),
          ),
        ),
        P = p ? L : O;
      e && e((p ? O : L) * JF_COLS + P);
    }),
    T(false),
    {
      root: t,
      paint: Se,
      refit: S,
      destroy() {
        (q && q.disconnect(), Z());
      },
    }
  );
}
