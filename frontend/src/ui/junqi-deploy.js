/**
 * 军棋布阵页面组件：棋子托盘点选、棋盘落子、随机布阵、方案存取与提交。
 */
import {
  JQ_PIECE_NAMES,
  JQ_PIECE_COUNTS,
  jqDeployableCells,
  JQ_PIECE_POOL,
  jqMapFromDeploy,
  validateJunqiDeploy,
} from "../games/junqi-std.js";
import {
  SIDE_FULL_NAMES,
  SIDE_SHORT_NAMES,
  otherSide,
  escapeHtmlOld,
} from "../games/junqi-labels.js";
import { JF_PIECE_NAMES } from "../games/junqi-flip.js";
import { JQ_THEMES, loadJqTheme, applyJqTheme } from "./board-junqi-std.js";

export function validateJunqiDeployCell(e, t, u) {
  if (!jqDeployableCells(e).includes(u))
    return "\u884C\u8425\u91CC\u4E0D\u80FD\u5E03\u5B50";
  let n = u % 5,
    a = Math.floor(u / 5);
  if (
    t === "junqi" &&
    !(e === "b"
      ? a === 0 && (n === 1 || n === 3)
      : a === 11 && (n === 1 || n === 3))
  )
    return "\u519B\u65D7\u53EA\u80FD\u653E\u5728\u5927\u672C\u8425";
  let i = e === "b" ? a <= 1 : a >= 10;
  return t === "dilei" && !i
    ? "\u5730\u96F7\u53EA\u80FD\u653E\u5728\u672C\u65B9\u540E\u4E24\u6392"
    : t === "zhadan" && a === (e === "b" ? 5 : 6)
      ? "\u70B8\u5F39\u4E0D\u80FD\u653E\u5728\u7B2C\u4E00\u6392"
      : null;
}

export var deployIndexToRC = (e, t) => ({
    r: e === "b" ? Math.floor(t / 5) : 11 - Math.floor(t / 5),
    c: t % 5,
  }),
  deployRCToIndex = (e, t, u) => (e === "b" ? t : 11 - t) * 5 + u,
  JQ_DEPLOY_PIECE_TYPES = [...new Set(JQ_PIECE_POOL)];

export function createJunqiDeployPage(e) {
  let t = e.game === "junqi_std",
    u = e.send || (() => {}),
    n = e.toast || (() => {}),
    a = e.boardView || null,
    i = e.schemes || null,
    l = document.createElement("div");
  ((l.className = "jqx" + (t ? " jqx--std" : " jqx--an")),
    (l.innerHTML = `
    <div class="jqx__status">
      <div class="jqx__player jqx__player--foe"></div>
      <div class="jqx__state">
        <span class="jqx__state-txt">\u540C\u6B65\u4E2D\u2026</span>
        <span class="pill pill--timer jqx__timer" id="co-timer" hidden>--</span>
      </div>
      <div class="jqx__player jqx__player--me"></div>
    </div>
    <div class="jqx__main"><div class="bd-stage jqx-stage"></div></div>
    <div class="jqx__deploy" hidden></div>
    <div class="jqx__actions"></div>
    <aside class="jqx__side" aria-label="\u6218\u51B5">
      <div class="jqx__sheet-head"><b>\u6218\u51B5</b><button type="button" class="jqx__sheet-close">\u6536\u8D77</button></div>
      <section class="jqx__box"><h4>\u6218\u62A5</h4><ol class="jqx__log"></ol></section>
      <section class="jqx__box"><h4>\u6218\u635F</h4><div class="jqx__loss"></div></section>
    </aside>`));
  let s = (A) => l.querySelector(A),
    o = s(".jqx__player--foe"),
    p = s(".jqx__player--me"),
    m = s(".jqx__state-txt"),
    h = s(".jqx__timer"),
    f = s(".jqx-stage"),
    F = s(".jqx__deploy"),
    g = s(".jqx__actions"),
    E = s(".jqx__log"),
    y = s(".jqx__loss");
  (a && f.appendChild(a.el),
    s(".jqx__sheet-close").addEventListener("click", () =>
      l.classList.remove("is-log-open"),
    ));
  let C = null,
    k = [],
    v = "",
    q = null,
    b = "",
    T = "",
    S = 0,
    R = [],
    U = [],
    Z = [],
    ue = 0,
    N = { map: {}, sel: null, submitted: false, tray: null },
    he = (A) => {
      let H = k.find((M) => M.id === A);
      return (H && H.side) || "";
    },
    de = () => k.find((A) => A.id === q) || null;
  function Be(A, H) {
    if (!A) return "";
    let M = H ? (H === "b" ? "is-blue" : "is-red") : "is-none",
      D = (w, _) => `<b class="jqx__tag ${_}">${w}</b>`;
    return (
      `<span class="jqx__avatar ${M}">${H ? SIDE_SHORT_NAMES[H] : "\u89C2"}</span><span class="jqx__pname">${escapeHtmlOld(A.name)}` +
      (A.id === q ? D("\u4F60", "is-you") : "") +
      (A.host ? D("\u623F\u4E3B", "is-host") : "") +
      (A.bot ? D("\u4EBA\u673A", "is-bot") : "") +
      (A.connected === false ? D("\u79BB\u7EBF", "is-off") : "") +
      "</span>"
    );
  }
  function Te() {
    let A = C || {},
      H = A.board ? A.board.turn : "",
      M = A.board ? A.board.winner : "",
      D = k.find((I) => I.side && I.side !== v) || null;
    ((o.innerHTML = Be(D, D ? D.side : "")), (p.innerHTML = Be(de(), v)));
    let w = A.phase === "deploy" ? "" : H;
    (o.classList.toggle("is-turn", !!w && w !== v && !M),
      p.classList.toggle("is-turn", !!w && w === v && !M),
      (h.hidden = A.phase !== "deploy"));
    let _;
    if (A.phase === "deploy") {
      let I = !!(A.deploy && A.deploy.submitted && A.deploy.submitted[v]);
      _ = v
        ? I
          ? "\u5DF2\u63D0\u4EA4\u5E03\u9635\uFF0C\u7B49\u5F85\u5BF9\u65B9\u2026"
          : "\u6392\u5175\u5E03\u9635"
        : "\u89C2\u6218\u4E2D \xB7 \u5BF9\u5C40\u65B9\u6B63\u5728\u5E03\u9635";
    } else
      M
        ? (_ =
            M === "draw"
              ? "\u548C\u68CB"
              : v
                ? M === v
                  ? "\u4F60\u8D62\u4E86 \u{1F389}"
                  : "\u4F60\u8F93\u4E86"
                : `${SIDE_FULL_NAMES[M] || ""}\u83B7\u80DC`)
        : v
          ? (_ =
              H === v
                ? "\u8F6E\u5230\u4F60\u8D70"
                : "\u7B49\u5BF9\u65B9\u8D70\u68CB\u2026")
          : (_ = "\u89C2\u6218\u4E2D");
    ((m.textContent = T || _),
      m.classList.toggle("is-myturn", !T && !!v && !M && w === v),
      m.classList.toggle("is-warn", !!T));
  }
  function Me(A, H, M) {
    ((ue += 1),
      R.unshift({ n: ue, side: A, text: H, kind: M }),
      R.length > 40 && (R.length = 40));
  }
  function we() {
    if (!R.length) {
      E.innerHTML =
        '<li class="jqx__log-empty">\u5BF9\u5C40\u5F00\u59CB\u540E\u7684\u6BCF\u4E00\u6B65\u4F1A\u8BB0\u5728\u8FD9\u91CC</li>';
      return;
    }
    E.innerHTML = R.map(
      (A) =>
        `<li class="jqx__log-item is-${A.kind || "n"}"><span class="jqx__log-no">${A.n}</span><span class="jqx__log-side ${A.side ? (A.side === "b" ? "is-blue" : "is-red") : "is-none"}">${A.side ? SIDE_SHORT_NAMES[A.side] : "\xB7"}</span><span>${escapeHtmlOld(A.text)}</span></li>`,
    ).join("");
  }
  let Se = (A) => {
    let H = A.hidden ? "?" : JQ_PIECE_NAMES[A.k] || JF_PIECE_NAMES[A.k] || A.k;
    return `<i class="jqx-mini ${A.side === "b" ? "is-blue" : "is-red"}${A.hidden ? " is-hidden" : ""}">${escapeHtmlOld(H)}</i>`;
  };
  function W() {
    let A = (H, M) =>
      `<div class="jqx__loss-row"><span class="jqx__loss-label">${H}</span><div class="jqx__minis">${M.length ? M.map(Se).join("") : "<em>\u6682\u65E0</em>"}</div></div>`;
    y.innerHTML = A("\u6211\u65B9", U) + A("\u654C\u65B9", Z);
  }
  function G(A) {
    let H = A.mover.s === v,
      M = H ? JQ_PIECE_NAMES[A.mover.k] : "",
      D = A.defender && A.defender.s === v ? JQ_PIECE_NAMES[A.defender.k] : "",
      w,
      _ = "n";
    (A.defender
      ? A.outcome === "win"
        ? ((w = H
            ? `\u6211\u65B9 ${M} \u8FDB\u653B\uFF0C\u6B7C\u706D\u654C\u519B`
            : `\u654C\u65B9\u8FDB\u653B\uFF0C\u6211\u65B9 ${D} \u9635\u4EA1`),
          (_ = H ? "ok" : "bad"),
          A.defender.s === v
            ? U.push({ k: A.defender.k, side: v })
            : Z.push({
                k: "",
                side: A.mover.s === "r" ? "b" : "r",
                hidden: true,
              }))
        : A.outcome === "lose"
          ? ((w = H
              ? `\u6211\u65B9 ${M} \u8FDB\u653B\u53D7\u632B\uFF0C\u9635\u4EA1`
              : `\u654C\u65B9\u8FDB\u653B\uFF0C\u6211\u65B9 ${D} \u9632\u5B88\u6210\u529F`),
            (_ = H ? "bad" : "ok"),
            H
              ? U.push({ k: A.mover.k, side: v })
              : Z.push({ k: "", side: otherSide(v), hidden: true }))
          : ((w = H
              ? `\u6211\u65B9 ${M} \u4E0E\u654C\u519B\u540C\u5F52\u4E8E\u5C3D`
              : `\u654C\u65B9\u4E0E\u6211\u65B9 ${D} \u540C\u5F52\u4E8E\u5C3D`),
            (_ = "mutual"),
            U.push(
              A.mover.s === v
                ? { k: A.mover.k, side: v }
                : { k: A.defender.k, side: v },
            ),
            Z.push({ k: "", side: otherSide(v), hidden: true }))
      : (w = H ? `\u6211\u65B9 ${M} \u884C\u519B` : "\u654C\u65B9\u884C\u519B"),
      Me(A.by, w, _),
      A.flag && Me(A.by, "\u519B\u65D7\u88AB\u593A", "flag"));
  }
  function ne(A) {
    let H = (A.log || []).slice(-25);
    ((R = H.map((M, D) => {
      let w = M.side,
        _,
        I = "n";
      if (M.type === "flip")
        _ = `${SIDE_FULL_NAMES[w]}\u7FFB\u5F00 \xB7 ${SIDE_FULL_NAMES[M.owner]} ${JF_PIECE_NAMES[M.k]}`;
      else if (!M.defK)
        _ = `${SIDE_FULL_NAMES[w]} ${JF_PIECE_NAMES[M.k]} \u79FB\u52A8`;
      else {
        let J = otherSide(w),
          V =
            M.text === "\u540C\u5F52\u4E8E\u5C3D"
              ? "mutual"
              : (M.text === "\u88AB\u5403" ||
                    M.text === "\u78B0\u96F7\u9635\u4EA1") ==
                  (w === v)
                ? "bad"
                : "ok";
        ((_ = `${SIDE_FULL_NAMES[w]} ${JF_PIECE_NAMES[M.k]} \u653B\u51FB ${SIDE_FULL_NAMES[J]} ${JF_PIECE_NAMES[M.defK]}\uFF1A${M.text}`),
          (I = V));
      }
      return { n: A.moveCount - (H.length - 1 - D), side: w, text: _, kind: I };
    }).reverse()),
      (U = []),
      (Z = []));
    for (let M of H) {
      if (M.type !== "move" || !M.defK) continue;
      let D = otherSide(M.side),
        w = (_, I) => (_ === v ? U : Z).push({ k: JF_PIECE_NAMES[I], side: _ });
      M.text === "\u540C\u5F52\u4E8E\u5C3D"
        ? (w(M.side, M.k), w(D, M.defK))
        : M.text === "\u88AB\u5403" || M.text === "\u78B0\u96F7\u9635\u4EA1"
          ? w(M.side, M.k)
          : w(D, M.defK);
    }
  }
  function te() {
    g.innerHTML = "";
    let A = !!v && C.phase !== "deploy" && !(C.board && C.board.winner),
      H = document.createElement("button");
    if (
      ((H.type = "button"),
      (H.className = "ghost jqx__logbtn"),
      (H.textContent = "\u6218\u51B5"),
      H.addEventListener("click", () => l.classList.toggle("is-log-open")),
      g.appendChild(H),
      A)
    ) {
      let M = document.createElement("button");
      ((M.type = "button"),
        (M.className = "ghost"),
        (M.id = "co-resign"),
        (M.textContent = "\u8BA4\u8F93"),
        M.addEventListener("click", () => {
          window.confirm("\u786E\u5B9A\u8BA4\u8F93\u5417\uFF1F") &&
            u({ t: "resign" });
        }),
        g.appendChild(M));
    }
    if (t) {
      let M = document.createElement("div");
      ((M.className = "jqx__themes"),
        M.setAttribute("aria-label", "\u68CB\u76D8\u914D\u8272"));
      for (let D of JQ_THEMES) {
        let w = document.createElement("button");
        ((w.type = "button"),
          (w.className =
            "jqx__theme-btn" + (loadJqTheme() === D.id ? " on" : "")),
          (w.textContent = D.label),
          w.addEventListener("click", () => {
            applyJqTheme(D.id);
            for (let _ of M.children) _.classList.toggle("on", _ === w);
          }),
          M.appendChild(w));
      }
      g.appendChild(M);
    }
  }
  let $ = (A) =>
      (JQ_PIECE_COUNTS[A] || 0) -
      Object.values(N.map).filter((H) => H === A).length,
    O = () =>
      Object.keys(JQ_PIECE_COUNTS).reduce((A, H) => A + Math.max(0, $(H)), 0);
  function L() {
    if (!a) return;
    let A = v,
      H = new Array(60).fill(null);
    for (let M in N.map) H[Number(M)] = { k: N.map[M], s: A, o: 1 };
    (a.setDeployHint(
      N.submitted ? null : N.sel,
      (M, D) => !validateJunqiDeployCell(A, M, D),
    ),
      a.update(
        {
          game: "junqi_std",
          mode: "deploy",
          mySide: A,
          state: { board: H, turn: A, winner: "", last: null, moveCount: 0 },
        },
        A,
      ));
  }
  function P(A) {
    if (!t) {
      F.hidden = true;
      return;
    }
    if (!v) {
      ((F.hidden = false),
        (F.innerHTML =
          '<div class="jqd__tip">\u23F3 \u5BF9\u5C40\u65B9\u6B63\u5728\u6392\u5175\u5E03\u9635\u2026</div>'),
        L());
      return;
    }
    let H = !!(A.deploy && A.deploy.submitted && A.deploy.submitted[v]);
    ((N.submitted = H), N.tray || Q(), (F.hidden = false));
    let M = !!(
        A.deploy &&
        A.deploy.submitted &&
        A.deploy.submitted[otherSide(v)]
      ),
      D = O();
    for (let J of N.tray.querySelectorAll(".jqd__pc")) {
      let V = J.dataset.kind,
        j = $(V);
      (J.classList.toggle("is-sel", N.sel === V),
        J.classList.toggle("is-off", j <= 0),
        (J.disabled = H || j <= 0),
        (J.querySelector("b").textContent = `\xD7${Math.max(0, j)}`));
    }
    for (let J of [
      "jqd-random",
      "jqd-clear",
      "jqd-load",
      "jqd-save",
      "jqd-submit",
    ]) {
      let V = N.tray.querySelector("#" + J);
      V && (V.disabled = H);
    }
    let w = N.tray.querySelector("#jqd-del");
    w && (w.disabled = H || !i || !i.load().length);
    let _ = N.tray.querySelector("#jqd-submit");
    _ &&
      (_.textContent = H
        ? "\u5DF2\u63D0\u4EA4\uFF0C\u7B49\u5F85\u5BF9\u65B9\u2026"
        : "\u63D0\u4EA4\u5E03\u9635");
    let I = N.tray.querySelector(".jqd__tip");
    (I &&
      (I.innerHTML = H
        ? `\u2705 \u5DF2\u63D0\u4EA4\uFF0C\u7B49\u5F85\u5BF9\u65B9${M ? "\uFF08\u5BF9\u65B9\u5DF2\u5C31\u7EEA\uFF09" : ""}\u2026`
        : D
          ? N.sel
            ? `\u70B9\u68CB\u76D8\u4E0A\u7684<b>\u9AD8\u4EAE\u4F4D\u7F6E</b>\u653E\u7F6E\u300C${escapeHtmlOld(JQ_PIECE_NAMES[N.sel])}\u300D \xB7 \u8FD8\u5DEE <b>${D}</b> \u679A`
            : `\u4ECE\u519B\u8854\u724C\u91CC\u9009\u4E00\u679A\uFF0C\u518D\u70B9\u68CB\u76D8\u653E\u7F6E \xB7 \u8FD8\u5DEE <b>${D}</b> \u679A \xB7 \u5BF9\u65B9${M ? "\u5DF2\u5E03\u597D" : "\u5E03\u9635\u4E2D"}`
          : "\u5168\u90E8\u5C31\u4F4D\uFF0C\u68C0\u67E5\u65E0\u8BEF\u540E\u63D0\u4EA4\u5E03\u9635"),
      L());
  }
  function Q() {
    let A = document.createElement("div");
    ((A.className = "jqd"),
      (A.innerHTML = `
      <div class="jqd__head"><b>\u6392\u5175\u5E03\u9635</b><span class="jqd__tip"></span></div>
      <div class="jqd__tray"></div>
      <div class="jqd__tools">
        <button type="button" class="ghost" id="jqd-random">\u968F\u673A\u5E03\u9635</button>
        <button type="button" class="ghost" id="jqd-clear">\u6E05\u7A7A</button>
      </div>
      ${
        i
          ? `<div class="jqd__tools jqd__tools--schemes">
        <select class="jqd__sel" id="jqd-schemes" aria-label="\u90E8\u7F72\u65B9\u6848"></select>
        <button type="button" class="ghost" id="jqd-load">\u8F7D\u5165</button>
        <button type="button" class="ghost" id="jqd-save">\u5B58\u4E3A\u65B9\u6848</button>
        <button type="button" class="ghost" id="jqd-del">\u5220\u9664</button>
      </div>`
          : ""
      }
      <button type="button" class="primary" id="jqd-submit">\u63D0\u4EA4\u5E03\u9635</button>
      <div class="jqd__ask" id="jqd-ask" hidden>
        <input id="jqd-ask-name" maxlength="16" placeholder="\u7ED9\u8FD9\u5957\u65B9\u6848\u8D77\u4E2A\u540D\u5B57" />
        <button type="button" class="primary" id="jqd-ask-ok">\u4FDD\u5B58</button>
        <button type="button" class="ghost" id="jqd-ask-no">\u53D6\u6D88</button>
      </div>`));
    let H = A.querySelector(".jqd__tray");
    for (let D of JQ_DEPLOY_PIECE_TYPES) {
      let w = document.createElement("button");
      ((w.type = "button"),
        (w.className = "jqd__pc"),
        (w.dataset.kind = D),
        (w.innerHTML = `<span>${escapeHtmlOld(JQ_PIECE_NAMES[D])}</span><b></b>`),
        w.addEventListener("click", () => {
          N.submitted || ((N.sel = N.sel === D ? null : D), P(C));
        }),
        H.appendChild(w));
    }
    (A.querySelector("#jqd-random").addEventListener("click", () => {
      N.submitted || ((N.map = jqMapFromDeploy(v)), (N.sel = null), P(C));
    }),
      A.querySelector("#jqd-clear").addEventListener("click", () => {
        N.submitted || ((N.map = {}), (N.sel = null), P(C));
      }),
      A.querySelector("#jqd-submit").addEventListener("click", () => {
        if (N.submitted) return;
        let D = validateJunqiDeploy(v, N.map);
        if (D) {
          n(D, "warn");
          return;
        }
        ((N.submitted = true), P(C), u({ t: "deploy", layout: N.map }));
      }));
    let M = A.querySelector("#jqd-schemes");
    if (i && M) {
      let D = () => {
        let V = i.load();
        ((M.innerHTML = ""),
          V.forEach((re, Y) => {
            let se = document.createElement("option");
            ((se.value = String(Y)),
              (se.textContent = `${re.name}\uFF08${new Date(re.ts).toLocaleDateString()}\uFF09`),
              M.appendChild(se));
          }),
          (M.disabled = !V.length));
        let j = A.querySelector("#jqd-load");
        j.disabled = N.submitted || !V.length;
        let X = A.querySelector("#jqd-del");
        X.disabled = N.submitted || !V.length;
      };
      A.querySelector("#jqd-load").addEventListener("click", () => {
        let V = i.load()[Number(M.value)];
        if (!V) return;
        let j = {};
        for (let X in V.map)
          j[deployRCToIndex(v, (Number(X) / 5) | 0, Number(X) % 5)] = V.map[X];
        ((N.map = j), (N.sel = null), P(C));
      });
      let w = A.querySelector("#jqd-ask"),
        _ = A.querySelector("#jqd-ask-name");
      A.querySelector("#jqd-save").addEventListener("click", () => {
        let V = validateJunqiDeploy(v, N.map);
        if (V) {
          n(`\u65B9\u6848\u4E0D\u5B8C\u6574\uFF1A${V}`, "warn");
          return;
        }
        ((_.value = `\u65B9\u6848 ${i.load().length + 1}`),
          (w.hidden = false),
          _.focus(),
          _.select());
      });
      let I = () => {
        w.hidden = true;
      };
      A.querySelector("#jqd-ask-no").addEventListener("click", I);
      let J = () => {
        let V = _.value.trim();
        if (!V) {
          _.focus();
          return;
        }
        let j = {};
        for (let re in N.map) {
          let { r: Y, c: se } = deployIndexToRC(v, Number(re));
          j[Y * 5 + se] = N.map[re];
        }
        let X = i.load();
        (X.push({ name: V.slice(0, 16), ts: Date.now(), map: j }),
          i.save(X),
          I(),
          D(),
          (M.value = String(i.load().length - 1)),
          n("\u90E8\u7F72\u65B9\u6848\u5DF2\u4FDD\u5B58", "info"));
      };
      (A.querySelector("#jqd-ask-ok").addEventListener("click", J),
        _.addEventListener("keydown", (V) => {
          V.key === "Enter" && (V.preventDefault(), J());
        }),
        A.querySelector("#jqd-del").addEventListener("click", () => {
          let V = Number(M.value),
            j = i.load();
          if (!j[V]) {
            n("\u5148\u9009\u62E9\u8981\u5220\u9664\u7684\u65B9\u6848");
            return;
          }
          (j.splice(V, 1), i.save(j), D());
        }),
        (N.refreshSel = D));
    }
    ((F.textContent = ""),
      F.appendChild(A),
      (N.tray = A),
      N.refreshSel && N.refreshSel());
  }
  function ie(A) {
    if (N.submitted) {
      n("\u5DF2\u63D0\u4EA4\u5E03\u9635\uFF0C\u7B49\u5F85\u5BF9\u65B9");
      return;
    }
    if (!v) return;
    let H = N.map[A];
    if (H) {
      (delete N.map[A], (N.sel = H), P(C));
      return;
    }
    let M = N.sel;
    if (!M) {
      n("\u5148\u9009\u4E00\u679A\u68CB\u5B50");
      return;
    }
    if ($(M) <= 0) {
      n(`${JQ_PIECE_NAMES[M]}\u5DF2\u7ECF\u7528\u5B8C\u4E86`);
      return;
    }
    let D = validateJunqiDeployCell(v, M, A);
    if (D) {
      n(D, "warn");
      return;
    }
    ((N.map[A] = M), $(M) <= 0 && (N.sel = null), P(C));
  }
  function ce(A) {
    ((C = A || {}),
      C.myId != null && (q = C.myId),
      C.players && (k = C.players));
    let H = C.mySide || he(q) || (C.deploy ? C.deploy.mySide : "") || v,
      M = C.phase || b;
    ((M !== b || H !== v) &&
      (M === "deploy" && ((N.map = {}), (N.sel = null), (N.submitted = false)),
      M !== "deploy" && ((R = []), (U = []), (Z = []), (ue = 0)),
      a && a.setDeployHint && a.setDeployHint(null),
      l.classList.remove("is-log-open")),
      (v = H),
      (b = M),
      (l.dataset.phase = b),
      l.classList.toggle("side-b", v === "b"),
      b === "deploy" && t
        ? P(C)
        : ((F.hidden = true),
          C.board &&
            a &&
            (!t && C.board.state && ne(C.board.state),
            a.update(C.board, v),
            we(),
            W())),
      Te(),
      te());
  }
  function De(A) {
    ((T = A || ""),
      Te(),
      clearTimeout(S),
      (S = setTimeout(() => {
        ((T = ""), l.isConnected && Te());
      }, 2200)));
  }
  return {
    el: l,
    update: ce,
    note: De,
    deployCell: ie,
    stdMove: G,
    destroy() {
      (clearTimeout(S), a && a.destroy && a.destroy(), l.remove());
    },
  };
}
