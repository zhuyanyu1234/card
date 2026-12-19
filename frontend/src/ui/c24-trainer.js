/**
 * 单机 24 点练习组件（DOM 渲染/选牌/撤销/提示/本地最佳成绩）。
 */
import {
  formatDuration,
  makeEl,
  C24_MAX_OPTIONS,
  getById,
  localStore,
} from "../core/utils.js";
import { generate24Puzzle, Rational, ARITH_OPS } from "../games/c24.js";

export function createC24Trainer({ onExit: e, toast: t }) {
  let u = getById("c24-cards"),
    n = getById("c24-ops"),
    a = getById("c24-log"),
    i = getById("c24-tip"),
    l = getById("c24-timer"),
    s = getById("c24-streak"),
    o = getById("c24-solved"),
    p = getById("c24-diff"),
    m = getById("c24-new"),
    h = getById("c24-undo"),
    f = getById("c24-reset"),
    F = getById("c24-answer"),
    g = getById("c24-back"),
    E = C24_MAX_OPTIONS.includes(Number(localStore.get("ddz_24_max", "10")))
      ? Number(localStore.get("ddz_24_max", "10"))
      : 10,
    y = [],
    C = null,
    k = null,
    v = [],
    q = null,
    b = 0,
    T = null,
    S = false,
    R = null,
    U = Number(localStore.get("ddz_24_streak", "0")) || 0,
    Z = Number(localStore.get("ddz_24_solved", "0")) || 0;
  function ue() {
    if (p)
      for (let L of p.children)
        L.classList.toggle("active", Number(L.dataset.max) === E);
  }
  function N() {
    (s && (s.textContent = `\u8FDE\u80DC ${U}`),
      o && (o.textContent = `\u5DF2\u89E3 ${Z}`));
  }
  function he() {
    return y.filter((L) => L.f);
  }
  function de() {
    u.innerHTML = "";
    for (let L of y) {
      if (!L.f) continue;
      let P = makeEl("button", "c24-card", L.label);
      ((P.dataset.id = String(L.id)),
        L.id === C && P.classList.add("sel"),
        u.appendChild(P));
    }
    if (n)
      for (let L of n.children) L.classList.toggle("sel", L.dataset.op === k);
    h && (h.disabled = !v.length);
  }
  function Be() {
    (v.push(JSON.stringify({ tiles: y, selTile: C, selOp: k })),
      v.length > 300 && v.shift());
  }
  function Te() {
    T && (clearInterval(T), (T = null));
  }
  function Me(L = 0) {
    (Te(),
      (b = Date.now() - L),
      l &&
        ((l.textContent = formatDuration(L)),
        (T = setInterval(() => {
          S || (l.textContent = formatDuration(Date.now() - b));
        }, 250))));
  }
  function we(L, P) {
    if (!a) return;
    let Q = makeEl("div", "c24-log__line" + (P ? " " + P : ""), L);
    for (a.insertBefore(Q, a.firstChild); a.children.length > 12;)
      a.removeChild(a.lastChild);
  }
  function Se() {
    ((q = generate24Puzzle(E)),
      (y = q.nums.map((L, P) => ({
        id: P + 1,
        f: new Rational(L),
        label: String(L),
      }))),
      (C = null),
      (k = null),
      (v = []),
      (S = false),
      (R = null),
      a && (a.innerHTML = ""),
      i &&
        ((i.textContent =
          "\u70B9\u4E00\u5F20\u724C \u2192 \u9009\u8FD0\u7B97\u7B26 \u2192 \u518D\u70B9\u4E00\u5F20\u724C"),
        i.classList.remove("win")),
      m && m.classList.remove("primary"),
      Me(),
      de(),
      N());
  }
  function W() {
    let L = he();
    if (L.length === 1) {
      if (L[0].f.is(24)) {
        ((S = true), Te());
        let P = formatDuration(Date.now() - b);
        R ||
          ((R = {
            prevStreak: U,
            prevSolved: Z,
            bestBefore: Number(localStore.get("ddz_24_best", "0")) || 0,
          }),
          (U += 1),
          (Z += 1),
          localStore.set("ddz_24_streak", String(U)),
          localStore.set("ddz_24_solved", String(Z)));
        let Q = Number(localStore.get("ddz_24_best", "0")) || 0,
          ie = Date.now() - b;
        (R &&
          (!Q || ie < Q) &&
          Q === R.bestBefore &&
          localStore.set("ddz_24_best", String(ie)),
          i &&
            ((i.textContent = `\u{1F389} \u7B97\u51FA 24\uFF01\u7528\u65F6 ${P}${Q === R.bestBefore && (!Q || ie < Q) ? " \xB7 \u65B0\u7EAA\u5F55" : ""}`),
            i.classList.add("win")),
          m && m.classList.add("primary"),
          we(`\u{1F389} \u6210\u529F = 24\uFF08${P}\uFF09`, "win"),
          N(),
          t &&
            t("\u7B97\u51FA 24\uFF01\u4E0B\u4E00\u9898\u7EE7\u7EED", "info"));
      } else
        (i &&
          (i.textContent = `\u53EA\u5269 ${L[0].f.toString()} \u4E86\uFF0C\u4E0D\u662F 24 \u2014\u2014 \u64A4\u9500\u8BD5\u8BD5`),
          we("\u2717 \u7ED3\u679C\u4E0D\u662F 24", "bad"));
      de();
    }
  }
  function G(L, P, Q) {
    let ie = y.find((H) => H.id === L),
      ce = y.find((H) => H.id === P);
    if (!ie || !ce || !ie.f || !ce.f) return;
    let De = ARITH_OPS[Q],
      A;
    try {
      A = De.fn(ie.f, ce.f);
    } catch {
      (t && t("\u4E0D\u80FD\u9664\u4EE5 0"), (k = null), de());
      return;
    }
    if (Math.abs(A.val) > 1e5) {
      (t && t("\u6570\u5B57\u592A\u5927\u5566\uFF0C\u64A4\u9500\u91CD\u6765"),
        (k = null),
        de());
      return;
    }
    (Be(),
      we(`${ie.label} ${De.sym} ${ce.label} = ${A.toString()}`),
      (ie.f = A),
      (ie.label = A.toString()),
      (ce.f = null),
      (ce.label = ""),
      (C = null),
      (k = null),
      de(),
      W());
  }
  function ne(L) {
    if (S) return;
    let P = y.find((Q) => Q.id === L);
    if (!(!P || !P.f)) {
      if (C == null) {
        ((C = L), (k = null), de());
        return;
      }
      if (C === L) {
        ((C = null), de());
        return;
      }
      if (k) {
        G(C, L, k);
        return;
      }
      ((C = L), de());
    }
  }
  function te(L) {
    if (!S) {
      if (C == null) {
        t && t("\u5148\u70B9\u4E00\u5F20\u724C");
        return;
      }
      ((k = k === L ? null : L), de());
    }
  }
  function $() {
    if (!v.length) return;
    let L = JSON.parse(v.pop());
    ((y = (L.tiles || []).map((Q) => ({
      id: Q.id,
      f: Q.f ? new Rational(Q.f.n, Q.f.d) : null,
      label: Q.label,
    }))),
      (C = L.selTile),
      (k = L.selOp));
    let P = S;
    ((S = false),
      P &&
        R &&
        ((U = R.prevStreak),
        (Z = R.prevSolved),
        localStore.set("ddz_24_streak", String(U)),
        localStore.set("ddz_24_solved", String(Z)),
        (R = null),
        N()),
      P && Me(Date.now() - b),
      i &&
        ((i.textContent =
          "\u70B9\u4E00\u5F20\u724C \u2192 \u9009\u8FD0\u7B97\u7B26 \u2192 \u518D\u70B9\u4E00\u5F20\u724C"),
        i.classList.remove("win")),
      m && m.classList.remove("primary"),
      de());
  }
  function O() {
    q &&
      (i && (i.textContent = `\u53C2\u8003\u7B54\u6848\uFF1A${q.solution}`),
      we(`\u7B54\u6848\uFF1A${q.solution}`, "ans"));
  }
  return (
    u &&
      u.addEventListener("click", (L) => {
        let P = L.target.closest(".c24-card");
        P && ne(Number(P.dataset.id));
      }),
    n &&
      n.addEventListener("click", (L) => {
        let P = L.target.closest("button[data-op]");
        P && te(P.dataset.op);
      }),
    p &&
      p.addEventListener("click", (L) => {
        let P = L.target.closest("button[data-max]");
        if (!P) return;
        let Q = Number(P.dataset.max);
        C24_MAX_OPTIONS.includes(Q) &&
          ((E = Q), localStore.set("ddz_24_max", String(E)), ue(), Se());
      }),
    m && m.addEventListener("click", Se),
    h && h.addEventListener("click", $),
    f &&
      f.addEventListener("click", () => {
        ((v = []), Se());
      }),
    F && F.addEventListener("click", O),
    g &&
      g.addEventListener("click", () => {
        (Te(), e && e());
      }),
    ue(),
    N(),
    {
      open() {
        Se();
      },
      close() {
        Te();
      },
    }
  );
}

export var c24TrainerInstance = null;

export function openC24Trainer(e) {
  (c24TrainerInstance || (c24TrainerInstance = createC24Trainer(e)),
    c24TrainerInstance.open());
}
