/**
 * 飞行棋对局页组件（SVG 棋盘、骰子动画、棋子移动与结算交互）。
 */
import {
  FLY_TRACK_POINTS,
  FLY_TEAM_SHORT_NAMES,
  FLY_TEAM_NAMES,
  FLY_GRID_STEP,
  flySlotPoint,
  FLY_BOARD_PAD,
  flyMovablePlanes,
  FLY_FINISH_POINTS,
  FLY_AREA_SIZE,
  FLY_PLANE_PATH,
  flyFinishPoint,
  rotatePoint,
  TEAM_COLORS_DARK,
  escapeHtmlForFly,
  TEAM_COLORS,
  flyYardSeatPoint,
  FLY_CELL_HALF,
  flyGridPoint,
  FLY_TRACK_OFFSETS,
  FLY_CENTER_POINTS,
  flyTrackSeat,
  flySlotBasePoint,
  flySlotAngle,
  flyTrackIndex,
  FLY_DICE_PIPS,
  FLY_BASE_LANES,
  FLY_CELL_SIZE,
  flyLaunchTargets,
  TEAM_COLOR_KEYS,
} from "../games/fly.js";
import { prefersReducedMotion, svgText, svgGroup, svgEl } from "./svg.js";
import { randomFloat } from "../core/utils.js";

export function buildFlyRenderState(e) {
  let t = e.seat,
    u = [],
    n = (l) => u.push(flySlotPoint(t, l, e.plane)),
    a = e.from;
  if (a === -1) (n(0), (a = 0));
  else {
    let l = a + e.dice;
    if (l > 56) {
      for (let s = a + 1; s <= 56; s++) n(s);
      for (let s = 55; s >= e.to; s--) n(s);
      return u;
    }
    for (let s = a + 1; s <= l; s++)
      (s === 50 && u.push(FLY_TRACK_POINTS[(FLY_TRACK_OFFSETS[t] + 50) % 52]),
        n(s));
    a = l;
  }
  let i = e.event || "";
  return (
    i.includes("\u540C\u8272\u8DF3") && (a += 4),
    i.includes("\u98DE\u884C\u822A\u7EBF") && (a += 12),
    a !== e.to && n(e.to),
    u
  );
}

export function createFlyPage(e) {
  let t = Object.assign({ roll() {}, move() {}, resign() {} }, e && e.on),
    u = document.createElement("div");
  ((u.className = "flyx"),
    (u.innerHTML = `
    <div class="flyx__board"><svg class="fly-svg" viewBox="-12 -12 ${FLY_CELL_SIZE + 24} ${FLY_CELL_SIZE + 24}" aria-label="\u98DE\u884C\u68CB\u68CB\u76D8"></svg></div>
    <aside class="flyx__side">
      <ol class="flyx__players" aria-label="\u73A9\u5BB6"></ol>
      <div class="flyx__ctl">
        <button type="button" class="flyx__dice" id="fly-dice" aria-label="\u9AB0\u5B50" disabled>
          <svg class="fly-dice" viewBox="-64 -64 128 128" aria-hidden="true"></svg>
        </button>        <div class="flyx__msg">
          <div class="flyx__msg-top"><b class="flyx__msg-main">\u540C\u6B65\u4E2D\u2026</b><span class="pill pill--timer flyx__timer" id="co-timer" hidden>--</span></div>
          <span class="flyx__msg-sub"></span>
        </div>
      </div>
      <ol class="flyx__log" aria-label="\u822A\u73ED\u65E5\u5FD7"></ol>
      <div class="flyx__actions">
        <button type="button" class="ghost" id="co-resign">\u8BA4\u8F93</button>
      </div>
    </aside>`));
  let n = (D) => u.querySelector(D),
    a = n(".fly-svg"),
    i = n(".flyx__players"),
    l = n("#fly-dice"),
    s = n(".fly-dice"),
    o = n(".flyx__msg-main"),
    p = n(".flyx__msg-sub"),
    m = n("#co-timer"),
    h = n(".flyx__log"),
    f = n("#co-resign");
  (f.addEventListener("click", () => {
    window.confirm(
      "\u786E\u5B9A\u8BA4\u8F93\u5417\uFF1F\u4F60\u5C06\u6392\u5230\u6700\u540E\u4E00\u540D\u3002",
    ) && t.resign();
  }),
    l.addEventListener("click", () => {
      l.classList.contains("is-myroll") && t.roll();
    }));
  let F = svgEl("defs");
  ((F.innerHTML =
    TEAM_COLOR_KEYS.map(
      (D, w) => `
    <linearGradient id="flyg-${D}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${TEAM_COLORS[w]}"/><stop offset="1" stop-color="${TEAM_COLORS_DARK[w]}"/>
    </linearGradient>`,
    ).join("") +
    `
    <linearGradient id="flyg-paper" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="#fbf5e6"/><stop offset="1" stop-color="#eadcba"/>
    </linearGradient>
    <linearGradient id="flyg-frame" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1a5a3a"/><stop offset="1" stop-color="#0a2a1a"/>
    </linearGradient>`),
    a.appendChild(F));
  let g = svgGroup({ class: "fly-static", "pointer-events": "none" }),
    E = svgGroup({ class: "fly-layer" }),
    y = svgGroup({ class: "fly-layer", "pointer-events": "none" }),
    C = svgGroup({ class: "fly-layer", "pointer-events": "none" });
  (a.appendChild(g), a.appendChild(E), a.appendChild(y), a.appendChild(C));
  let k = 0,
    v = (D) => rotatePoint(D, k),
    q = (D) => D + k * 90;
  function b(D, w, _, I, J) {
    let V = svgGroup({
      class: I,
      transform: `translate(${D.toFixed(2)} ${w.toFixed(2)}) rotate(${_.toFixed(1)}) scale(${J})`,
    });
    return (V.appendChild(svgEl("path", { d: FLY_PLANE_PATH })), V);
  }
  function T(D) {
    g.textContent = "";
    for (let [j, X, re] of [
      [10, 18, 0.1],
      [8, 14, 0.12],
      [6, 10, 0.16],
    ]) {
      let Y = svgEl("rect", {
        x: 4 + j,
        y: 4 + X,
        width: FLY_CELL_SIZE - 8,
        height: FLY_CELL_SIZE - 8,
        rx: 30,
        class: "fly-frame__shadow",
      });
      ((Y.style.opacity = String(re)), g.appendChild(Y));
    }
    (g.appendChild(
      svgEl("rect", {
        x: 4,
        y: 4,
        width: FLY_CELL_SIZE - 8,
        height: FLY_CELL_SIZE - 8,
        rx: 26,
        class: "fly-frame",
      }),
    ),
      g.appendChild(
        svgEl("rect", {
          x: 10,
          y: 10,
          width: FLY_CELL_SIZE - 20,
          height: FLY_CELL_SIZE - 20,
          rx: 22,
          class: "fly-frame-key",
        }),
      ),
      g.appendChild(
        svgEl("rect", {
          x: 13,
          y: 13,
          width: FLY_CELL_SIZE - 26,
          height: FLY_CELL_SIZE - 26,
          rx: 19,
          class: "fly-paper",
        }),
      ));
    let w = svgGroup({ class: "fly-grid" });
    for (
      let j = FLY_BOARD_PAD + FLY_GRID_STEP;
      j < FLY_CELL_SIZE - FLY_BOARD_PAD;
      j += FLY_GRID_STEP
    )
      (w.appendChild(
        svgEl("line", { x1: j, y1: 15, x2: j, y2: FLY_CELL_SIZE - 15 }),
      ),
        w.appendChild(
          svgEl("line", { x1: 15, y1: j, x2: FLY_CELL_SIZE - 15, y2: j }),
        ));
    g.appendChild(w);
    for (let [j, X] of FLY_FINISH_POINTS) {
      let [re, Y] = v([j, X]),
        se = svgGroup({
          class: "fly-rose",
          transform: `translate(${re} ${Y})`,
        });
      (se.appendChild(svgEl("circle", { r: 15 })),
        se.appendChild(svgEl("circle", { r: 3, class: "fly-rose__hub" })),
        se.appendChild(
          svgEl("path", {
            d: "M0,-14 L2.6,-2.6 L14,0 L2.6,2.6 L0,14 L-2.6,2.6 L-14,0 L-2.6,-2.6 Z",
            class: "fly-rose__star",
          }),
        ),
        g.appendChild(se));
    }
    for (let [j, X] of FLY_CENTER_POINTS) {
      let [re, Y] = v(flyGridPoint(j, X));
      g.appendChild(
        svgEl("rect", {
          x: re - 6,
          y: Y - 6,
          width: 12,
          height: 12,
          class: "fly-elbow",
          transform: `rotate(45 ${re} ${Y})`,
        }),
      );
    }
    let _ = (j, X) => {
      let [re, Y] = v(j),
        se = svgGroup({ class: `fly-cell is-${TEAM_COLOR_KEYS[X]}` });
      (se.appendChild(
        svgEl("rect", {
          x: re - 18,
          y: Y - 18,
          width: 36,
          height: 36,
          rx: 6.5,
        }),
      ),
        se.appendChild(
          svgEl("rect", {
            x: re - 14.5,
            y: Y - 15,
            width: 29,
            height: 11,
            rx: 4,
            class: "fly-cell__gloss",
          }),
        ),
        g.appendChild(se));
    };
    for (let j = 0; j < FLY_TRACK_POINTS.length; j++)
      _(FLY_TRACK_POINTS[j], flyTrackSeat(j));
    for (let j = 0; j < 4; j++)
      for (let X = 0; X < 6; X++) _(FLY_BASE_LANES[j][X], j);
    for (let j = 0; j < 4; j++) {
      let { trigger: X, dest: re } = flyLaunchTargets(j),
        [Y, se] = v(FLY_TRACK_POINTS[X]),
        [Fe, pe] = v(FLY_TRACK_POINTS[re]),
        je = Math.hypot(Fe - Y, pe - se) || 1,
        _e = (Fe - Y) / je,
        Je = (pe - se) / je,
        St = -Je,
        oe = _e,
        ke = Y + _e * 15,
        Dt = se + Je * 15,
        ct = Fe - _e * 17,
        At = pe - Je * 17;
      (g.appendChild(
        svgEl("line", {
          x1: ke,
          y1: Dt,
          x2: ct - _e * 9,
          y2: At - Je * 9,
          class: "fly-line-key",
        }),
      ),
        g.appendChild(
          svgEl("line", {
            x1: ke,
            y1: Dt,
            x2: ct - _e * 9,
            y2: At - Je * 9,
            class: `fly-line is-${TEAM_COLOR_KEYS[j]}`,
          }),
        ),
        g.appendChild(
          svgEl("polygon", {
            points: `${ct},${At} ${ct - _e * 9 + St * 4.2},${At - Je * 9 + oe * 4.2} ${ct - _e * 9 - St * 4.2},${At - Je * 9 - oe * 4.2}`,
            class: `fly-arrow is-${TEAM_COLOR_KEYS[j]}`,
          }),
        ));
    }
    for (let j = 0; j < 4; j++) {
      let X = FLY_TRACK_OFFSETS[j],
        [re, Y] = v(FLY_TRACK_POINTS[X]),
        [se, Fe] = v(FLY_TRACK_POINTS[(X + 1) % 52]),
        pe = (se - re) / FLY_GRID_STEP,
        je = (Fe - Y) / FLY_GRID_STEP,
        _e = (Math.atan2(pe, -je) * 180) / Math.PI;
      (g.appendChild(
        svgEl("rect", {
          x: re - pe * 13 - je * 9.5,
          y: Y - je * 13 + pe * 9.5,
          width: Math.max(3, Math.abs(je) * 19),
          height: Math.max(3, Math.abs(pe) * 19),
          class: "fly-threshold",
        }),
      ),
        g.appendChild(b(re + pe * 2, Y + je * 2, _e, "fly-mark", 0.5)));
    }
    let I = svgGroup({ class: "fly-pin" }),
      J = [
        [-60, -60],
        [60, -60],
        [60, 60],
        [-60, 60],
      ];
    for (let j = 0; j < 4; j++) {
      let X = v([
          FLY_CELL_HALF + J[(j + 3) % 4][0],
          FLY_CELL_HALF + J[(j + 3) % 4][1],
        ]),
        re = v([FLY_CELL_HALF + J[j][0], FLY_CELL_HALF + J[j][1]]);
      I.appendChild(
        svgEl("polygon", {
          points: `${X[0]},${X[1]} ${re[0]},${re[1]} ${FLY_CELL_HALF},${FLY_CELL_HALF}`,
          class: `fly-pin__blade is-${TEAM_COLOR_KEYS[j]}`,
        }),
      );
    }
    g.appendChild(I);
    for (let j = 0; j < 4; j++) {
      let [X, re] = v(flySlotBasePoint(j)),
        Y = X - FLY_AREA_SIZE / 2,
        se = re - FLY_AREA_SIZE / 2,
        Fe = j < D,
        pe = svgGroup({
          class: `fly-hangar is-${TEAM_COLOR_KEYS[j]}${Fe ? "" : " is-idle"}`,
        });
      (pe.appendChild(
        svgEl("rect", {
          x: Y,
          y: se,
          width: FLY_AREA_SIZE,
          height: FLY_AREA_SIZE,
          rx: 20,
        }),
      ),
        pe.appendChild(
          svgEl("rect", {
            x: Y,
            y: se,
            width: FLY_AREA_SIZE,
            height: FLY_AREA_SIZE,
            rx: 20,
            class: "fly-hangar__key",
          }),
        ),
        pe.appendChild(
          svgEl("rect", {
            x: Y + 8,
            y: se + 8,
            width: FLY_AREA_SIZE - 16,
            height: FLY_AREA_SIZE - 16,
            rx: 14,
            class: "fly-hangar__inset",
          }),
        ));
      for (let St = 0; St < 4; St++) {
        let [oe, ke] = v(flyYardSeatPoint(j, St));
        (pe.appendChild(
          svgEl("circle", { cx: oe, cy: ke, r: 26, class: "fly-hangar__pad" }),
        ),
          Fe &&
            pe.appendChild(
              b(oe, ke, q(flySlotAngle(j, -1, St)), "fly-hangar__ghost", 0.6),
            ));
      }
      let [je, _e] = v(flyFinishPoint(j)),
        Je = svgGroup({ class: "fly-hangar__tag" + (Fe ? "" : " is-idle") });
      (Je.appendChild(
        svgEl("rect", {
          x: je - 50,
          y: _e - 12,
          width: 100,
          height: 24,
          rx: 12,
        }),
      ),
        Je.appendChild(
          svgText(
            je,
            _e + 0.5,
            Fe
              ? `${FLY_TEAM_SHORT_NAMES[j]}\u65B9\u673A\u573A`
              : "\u672A\u53C2\u6218",
            "fly-hangar__tagtxt",
          ),
        ),
        pe.appendChild(Je),
        g.appendChild(pe));
    }
    let V = svgGroup({ class: "fly-hub" });
    (V.appendChild(
      svgEl("circle", { cx: FLY_CELL_HALF, cy: FLY_CELL_HALF, r: 14 }),
    ),
      V.appendChild(
        svgEl("path", {
          d: "M0,-10 L2.4,-2.4 L10,0 L2.4,2.4 L0,10 L-2.4,2.4 L-10,0 L-2.4,-2.4 Z",
          class: "fly-hub__star",
          transform: `translate(${FLY_CELL_HALF} ${FLY_CELL_HALF})`,
        }),
      ),
      g.appendChild(V));
  }
  let S = /* @__PURE__ */ new Map(),
    R = /* @__PURE__ */ new Map(),
    U = /* @__PURE__ */ new Set(),
    Z = [],
    ue = [],
    N = [];
  function he(D, w) {
    let _ = `s${D}p${w}`,
      I = S.get(_);
    if (I) return I;
    ((I = svgGroup({
      class: `fly-plane is-${TEAM_COLOR_KEYS[D]}`,
      "data-seat": D,
      "data-plane": w,
    })),
      I.appendChild(svgEl("circle", { r: 31, class: "fly-plane__halo2" })),
      I.appendChild(svgEl("circle", { r: 25, class: "fly-plane__halo" })),
      I.appendChild(
        svgEl("path", {
          d: FLY_PLANE_PATH,
          class: "fly-plane__shadow",
          transform: "translate(1.6 2.8)",
        }),
      ),
      I.appendChild(
        svgEl("path", { d: FLY_PLANE_PATH, class: "fly-plane__body" }),
      ),
      I.appendChild(
        svgEl("ellipse", {
          cx: 0,
          cy: -8.6,
          rx: 1.8,
          ry: 3.6,
          class: "fly-plane__cockpit",
        }),
      ),
      I.appendChild(
        svgEl("path", {
          d: "M4.2,-0.6 L12.8,4.8 M-4.2,-0.6 L-12.8,4.8",
          class: "fly-plane__stripe",
        }),
      ));
    let J = svgEl("circle", { r: 25, class: "fly-hit" });
    return (
      J.addEventListener("click", (V) => {
        (V.stopPropagation(),
          I.classList.contains("is-movable") && t.move(D, w));
      }),
      I.appendChild(J),
      S.set(_, I),
      E.appendChild(I),
      I
    );
  }
  let de = (D) =>
      `translate(${D.x.toFixed(2)}px, ${D.y.toFixed(2)}px) rotate(${D.a.toFixed(2)}deg) scale(${D.s.toFixed(3)})`,
    Be = (D, w) => {
      D.style.transform = de(w);
    };
  function Te(D, w, _) {
    let [I, J] = v(flySlotPoint(D, w, _)),
      V = w === -1 ? 1.1 : w === 56 ? 0.46 : 1;
    return { x: I, y: J, a: q(flySlotAngle(D, w, _)), s: V };
  }
  function Me(D) {
    let w = /* @__PURE__ */ new Map(),
      _ = /* @__PURE__ */ new Map();
    for (let J = 0; J < D.players; J++)
      for (let V = 0; V < 4; V++) {
        let j = D.planes[J][V];
        if ((w.set(`s${J}p${V}`, Te(J, j, V)), j >= 0 && j <= 49)) {
          let X = flyTrackIndex(J, j);
          _.set(X, (_.get(X) || []).concat([`s${J}p${V}`]));
        }
      }
    let I = [
      [-6, -6],
      [6, 6],
      [7, -7],
      [-7, 7],
    ];
    for (let J of _.values())
      J.length < 2 ||
        J.forEach((V, j) => {
          let X = w.get(V);
          ((X.x += I[j][0]),
            (X.y += I[j][1]),
            (X.s = J.length === 2 ? 0.78 : 0.66),
            (X.stack = j === J.length - 1 ? J.length : 1));
        });
    return w;
  }
  function we() {
    for (let D of Z)
      try {
        D.cancel();
      } catch {}
    Z = [];
    for (let D of ue) clearTimeout(D);
    ue = [];
    for (let D of N) D.remove();
    ((N = []), U.clear());
  }
  function Se(D, w) {
    for (; w - D > 180;) w -= 360;
    for (; w - D < -180;) w += 360;
    return w;
  }
  function W(D, w, _, I) {
    let J = svgEl("circle", {
      cx: D,
      cy: w,
      r: I ? 20 : 13,
      class: `fly-burst is-${TEAM_COLOR_KEYS[_]}`,
    });
    ((J.style.transformBox = "fill-box"),
      (J.style.transformOrigin = "center"),
      C.appendChild(J),
      N.push(J));
    let V = J.animate(
      [
        { transform: "scale(.3)", opacity: 1 },
        { transform: `scale(${I ? 3 : 2.2})`, opacity: 0 },
      ],
      { duration: I ? 520 : 420, easing: "cubic-bezier(.1,.7,.3,1)" },
    );
    (Z.push(V),
      V.finished
        .catch(() => {})
        .then(() => {
          ((Z = Z.filter((j) => j !== V)),
            J.remove(),
            (N = N.filter((j) => j !== J)));
        }));
  }
  function G(D, w, _, I) {
    let J = `s${D.dataset.seat}p${D.dataset.plane}`,
      V = D.animate(w, { duration: _, easing: "linear" });
    (Z.push(V),
      U.add(J),
      V.finished
        .catch(() => {})
        .then(() => {
          ((Z = Z.filter((j) => j !== V)), U.delete(J), I && I());
        }));
  }
  function ne(D, w, _) {
    let I = D.seat,
      J = D.plane,
      V = `s${I}p${J}`,
      j = R.get(V),
      X = w.get(V),
      re = S.get(V);
    if (!j || !X || !re) return;
    E.appendChild(re);
    let Y = [j];
    for (let oe of buildFlyRenderState(D)) {
      let ke = v(oe);
      Y.push({ x: ke[0], y: ke[1], s: 1 });
    }
    (Y.length > 1 &&
      Math.hypot(Y[Y.length - 1].x - X.x, Y[Y.length - 1].y - X.y) < 1.5 &&
      Y.pop(),
      Y.push(X));
    for (let oe = 1; oe < Y.length - 1; oe++)
      Y[oe].a =
        (Math.atan2(Y[oe + 1].x - Y[oe].x, -(Y[oe + 1].y - Y[oe].y)) * 180) /
        Math.PI;
    let se = [];
    for (let oe = 1; oe < Y.length; oe++) {
      let ke = Math.hypot(Y[oe].x - Y[oe - 1].x, Y[oe].y - Y[oe - 1].y),
        Dt = ke > FLY_GRID_STEP * 1.6;
      se.push({ dur: Dt ? 340 : Math.max(64, ke / 0.55), leap: Dt });
    }
    let Fe = se.reduce((oe, ke) => oe + ke.dur, 0) || 1,
      pe = [{ transform: de(j), offset: 0, easing: "ease-in" }],
      je = 0,
      _e = j.a;
    for (let oe = 1; oe < Y.length; oe++) {
      let ke = se[oe - 1],
        Dt = oe === Y.length - 1,
        ct = Se(_e, Dt ? X.a : Y[oe].a);
      if (ke.leap) {
        let At = {
          x: (Y[oe - 1].x + Y[oe].x) / 2,
          y: (Y[oe - 1].y + Y[oe].y) / 2,
          a: _e + (ct - _e) / 2,
          s: 1.3,
        };
        pe.push({
          transform: de(At),
          offset: (je + ke.dur * 0.5) / Fe,
          easing: "ease-out",
        });
      }
      ((je += ke.dur),
        pe.push({
          transform: de({ ...Y[oe], a: ct }),
          offset: je / Fe,
          easing: Dt ? "ease-out" : "linear",
        }),
        (_e = ct));
    }
    let Je = Math.min(1300, Math.max(460, Fe));
    G(re, pe, Je, () => {
      D.to === 56 && W(X.x, X.y, I, true);
    });
    let St = 760;
    for (let oe = 0; oe < A.planes.length; oe++)
      if (oe !== I)
        for (let ke = 0; ke < 4; ke++) {
          let Dt = A.planes[oe][ke];
          if (!(Dt >= 0 && Dt <= 49 && _.planes[oe] && _.planes[oe][ke] === -1))
            continue;
          let ct = `s${oe}p${ke}`,
            At = S.get(ct),
            It = R.get(ct),
            lu = w.get(ct);
          if (!At || !It || !lu) continue;
          E.appendChild(At);
          let da = Je / (Je + St),
            kl = {
              x: (It.x + lu.x) / 2 + (lu.y - It.y) * 0.16,
              y: (It.y + lu.y) / 2 - (lu.x - It.x) * 0.16,
              a: It.a + 200,
              s: 1.38,
            },
            ca = lu.a + 360;
          for (; ca < kl.a + 160;) ca += 360;
          (G(
            At,
            [
              { transform: de(It), offset: 0, easing: "linear" },
              { transform: de(It), offset: da, easing: "ease-in" },
              {
                transform: de(kl),
                offset: da + (1 - da) * 0.5,
                easing: "ease-out",
              },
              { transform: de({ ...lu, a: ca }), offset: 1 },
            ],
            Je + St,
            null,
          ),
            ue.push(setTimeout(() => W(It.x, It.y, oe, false), Je)));
        }
  }
  let te = false,
    $ = "",
    O = 0;
  function L(D, w, _) {
    s.textContent = "";
    let I = svgGroup({ class: `fly-dice__g is-${_}` });
    if (
      (I.style.setProperty("--dc", w != null ? TEAM_COLORS_DARK[w] : "#b9a98a"),
      I.appendChild(
        svgEl("rect", {
          x: -59,
          y: -59,
          width: 118,
          height: 118,
          rx: 29,
          class: "fly-dice__ring",
        }),
      ),
      I.appendChild(
        svgEl("rect", {
          x: -50,
          y: -50,
          width: 100,
          height: 100,
          rx: 22,
          class: "fly-dice__body",
        }),
      ),
      I.appendChild(
        svgEl("rect", {
          x: -45,
          y: -45,
          width: 90,
          height: 38,
          rx: 17,
          class: "fly-dice__gloss",
        }),
      ),
      D)
    )
      for (let [J, V] of FLY_DICE_PIPS[D] || FLY_DICE_PIPS[1])
        I.appendChild(
          svgEl("circle", { cx: J, cy: V, r: 8.6, class: "fly-dice__pip" }),
        );
    else
      I.appendChild(
        svgEl("path", {
          d: "M0,-17 L4,-4 L17,0 L4,4 L0,17 L-4,4 L-17,0 L-4,-4 Z",
          class: "fly-dice__idle",
        }),
      );
    s.appendChild(I);
  }
  function P(D, w) {
    (clearInterval(O),
      l.classList.remove("is-rolling"),
      l.offsetWidth,
      l.classList.add("is-rolling"));
    let _ = 0;
    O = setInterval(() => {
      if (((_ += 1), _ >= 5)) {
        (clearInterval(O),
          (O = 0),
          L(D, w, "set"),
          l.classList.remove("is-rolling"));
        return;
      }
      L(1 + Math.floor(randomFloat() * 6), w, "rolling");
    }, 90);
  }
  function Q(D, w) {
    let _ = (D.board && D.board.sides) || {};
    return D.players.find((I) => _[I.id] === w || I.side === w) || null;
  }
  function ie(D, w) {
    let _ = [];
    for (let I = 0; I < w.players; I++) {
      let J = Q(D, I) || { name: `${FLY_TEAM_NAMES[I]}\u73A9\u5BB6`, id: "" },
        V = w.planes[I].filter((pe) => pe === 56).length,
        j = D.myId != null && J.id === D.myId,
        X = w.phase !== "over" && w.turn === I,
        re =
          w.phase === "over" &&
          Array.isArray(w.ranking) &&
          w.ranking.includes(I)
            ? w.ranking.indexOf(I) + 1
            : 0,
        Y = [0, 1, 2, 3]
          .map((pe) => `<i class="flyx__dot${pe < V ? " is-on" : ""}"></i>`)
          .join(""),
        se =
          (j ? '<b class="flyx__tag is-you">\u4F60</b>' : "") +
          (J.host ? '<b class="flyx__tag is-host">\u623F\u4E3B</b>' : "") +
          (J.bot ? '<b class="flyx__tag is-bot">\u4EBA\u673A</b>' : "") +
          (J.connected === false
            ? '<b class="flyx__tag is-off">\u79BB\u7EBF</b>'
            : "") +
          (re ? `<b class="flyx__tag is-rank">\u7B2C ${re} \u540D</b>` : ""),
        Fe = w.phase === "over" && w.winner === I;
      _.push(`<li class="flyx__player is-${TEAM_COLOR_KEYS[I]}${X ? " is-turn" : ""}${j ? " is-me" : ""}${Fe ? " is-won" : ""}" data-seat="${I}">
        <span class="flyx__swatch"><svg viewBox="-20 -20 40 40"><path d="${FLY_PLANE_PATH}" transform="rotate(45) scale(.92)"/></svg></span>
        <span class="flyx__pname"><b class="flyx__seat">${FLY_TEAM_SHORT_NAMES[I]}</b>${escapeHtmlForFly(J.name)}<span class="flyx__tags">${se}</span></span>
        <span class="flyx__prog"><span class="flyx__dots">${Y}</span><b>${V}/4</b></span>
      </li>`);
    }
    i.innerHTML = _.join("");
  }
  function ce(D) {
    let w = (D.history || []).slice(-8).reverse();
    h.innerHTML =
      w
        .map(
          (_) =>
            `<li class="flyx__log-item is-${TEAM_COLOR_KEYS[_.seat]}"><span class="flyx__log-side">${FLY_TEAM_SHORT_NAMES[_.seat]}</span><span>${escapeHtmlForFly(_.plane < 0 ? `\u63B7\u51FA ${_.dice} \u70B9\uFF0C\u65E0\u53EF\u8D77\u98DE\u7684\u98DE\u673A` : `${_.plane + 1} \u53F7\u673A ${_.event}`)}</span></li>`,
        )
        .join("") ||
      '<li class="flyx__log-empty">\u8D77\u98DE\u540E\u7684\u6BCF\u4E00\u6B65\u4F1A\u8BB0\u5728\u8FD9\u91CC</li>';
  }
  function De(D, w) {
    let _ = (D.board && D.board.sides) || {},
      I = D.myId != null ? _[D.myId] : null,
      J = (re) => {
        let Y = Q(D, re);
        return Y ? Y.name : `${FLY_TEAM_NAMES[re]}\u73A9\u5BB6`;
      },
      V = "",
      j = w.phase === "over" ? "" : w.lastEvent || "",
      X = "";
    if (w.phase === "over")
      ((V =
        I != null && w.winner === I
          ? "\u4F60\u8D62\u4E86\uFF01\u56DB\u673A\u5168\u90E8\u5230\u8FBE"
          : I != null
            ? "\u672C\u5C40\u7ED3\u675F"
            : `${FLY_TEAM_NAMES[w.winner] || ""}\u83B7\u80DC`),
        I != null &&
          w.winner !== I &&
          (j = `${J(w.winner)} \u56DB\u673A\u5168\u90E8\u5230\u8FBE`),
        (X = "over"));
    else if (w.phase === "rolling")
      I != null && w.turn === I
        ? ((V = "\u8F6E\u5230\u4F60\u63B7\u9AB0"),
          (j =
            "\u63B7\u5230 6 \u624D\u80FD\u8D77\u98DE\uFF1B\u63B7\u51FA 6 \u8D70\u5B8C\u540E\u8FD8\u80FD\u518D\u63B7\u4E00\u6B21"),
          (X = "mine"))
        : (V = `\u7B49 ${J(w.turn)} \u63B7\u9AB0\u2026`);
    else {
      let re = I != null && w.turn === I;
      ((V = re
        ? `\u63B7\u51FA ${w.dice} \u70B9\uFF0C\u9009\u4E00\u67B6\u98DE\u673A`
        : `${J(w.turn)} \u63B7\u51FA ${w.dice} \u70B9`),
        re &&
          (j =
            (w.sixStreak > 1
              ? `\u5DF2\u8FDE\u63B7 ${w.sixStreak} \u4E2A 6 \xB7 `
              : "") + "\u70B9\u5E26\u91D1\u8272\u5149\u73AF\u7684\u98DE\u673A"),
        (X = re ? "mine" : ""));
    }
    ((o.textContent = V),
      (o.className = `flyx__msg-main${X ? ` is-${X}` : ""}`),
      (p.textContent = j),
      (te = w.phase === "rolling" && I != null && w.turn === I),
      (l.disabled = !te),
      l.classList.toggle("is-myroll", te),
      l.setAttribute(
        "aria-label",
        te
          ? "\u63B7\u9AB0\u5B50\uFF08\u8F6E\u5230\u4F60\uFF09"
          : "\u9AB0\u5B50",
      ),
      (f.disabled = w.phase === "over"));
  }
  let A = null,
    H = 4;
  function M(D) {
    let w = D.board;
    if (!w || !w.state) return;
    let _ = w.state,
      I = w.sides || {},
      J = D.myId != null && I[D.myId] != null ? I[D.myId] : null,
      V = J != null ? (((3 - J) % 4) + 4) % 4 : 0,
      j =
        A && _.history && A.history && _.history.length === A.history.length + 1
          ? _.history[_.history.length - 1]
          : null;
    (V !== k || _.players !== H) &&
      ((k = V), (H = _.players), we(), T(H), R.clear(), ($ = ""));
    for (let se = 0; se < H; se++) for (let Fe = 0; Fe < 4; Fe++) he(se, Fe);
    let X = Me(_);
    if (j) {
      we();
      for (let [se, Fe] of S) {
        let pe = X.get(se);
        pe && Be(Fe, pe);
      }
      j.plane >= 0 && !prefersReducedMotion() && ne(j, X, _);
    } else
      for (let [se, Fe] of S) {
        if (U.has(se)) continue;
        let pe = X.get(se);
        pe && Be(Fe, pe);
      }
    let re = J != null ? flyMovablePlanes(_, J) : [];
    y.textContent = "";
    for (let [se, Fe] of S) {
      let pe = X.get(se),
        je = Number(se[1]);
      if (!pe || je >= H) {
        Fe.remove();
        continue;
      }
      if (
        (Fe.parentNode !== E && E.appendChild(Fe),
        Fe.classList.toggle(
          "is-movable",
          je === J && re.includes(Number(se[3])),
        ),
        pe.stack > 1)
      ) {
        let _e = svgGroup({
          class: `fly-badge is-${TEAM_COLOR_KEYS[je]}`,
          transform: `translate(${(pe.x + 16).toFixed(1)} ${(pe.y - 16).toFixed(1)})`,
        });
        (_e.appendChild(svgEl("circle", { r: 11 })),
          _e.appendChild(svgText(0, 0.5, `\xD7${pe.stack}`, "fly-badge__txt")),
          y.appendChild(_e));
      }
    }
    let Y = `${_.turn}:${_.dice}:${_.history ? _.history.length : 0}`;
    (j && j.plane < 0
      ? (clearInterval(O),
        (O = 0),
        l.classList.remove("is-rolling"),
        L(j.dice, j.seat, "skip"),
        ($ = Y))
      : _.phase !== "rolling"
        ? $ !== Y &&
          (A && _.phase === "moving"
            ? P(_.dice, _.turn)
            : L(_.dice, _.turn, "set"),
          ($ = Y))
        : $ !== Y &&
          (clearInterval(O),
          (O = 0),
          l.classList.remove("is-rolling"),
          L(
            j && j.dice ? j.dice : (A && A.dice) || 0,
            j ? j.seat : _.turn,
            "idle",
          ),
          ($ = Y)),
      ie(D, _),
      ce(_),
      De(D, _),
      (m.hidden = !(w.deadline && _.phase !== "over")),
      R.clear());
    for (let [se, Fe] of X) R.set(se, { ...Fe });
    A = _;
  }
  return {
    el: u,
    update: M,
    destroy() {
      (we(), clearInterval(O), u.remove());
    },
  };
}
