/**
 * SVG 与尺寸工具：SVG 元素创建/文本/分组、按 key 差量更新节点、星形路径、reduced-motion 检测、自适应缩放。
 */
export var SVG_NS = "http://www.w3.org/2000/svg";

export function svgEl(e, t = {}) {
  let u = document.createElementNS(SVG_NS, e);
  for (let [n, a] of Object.entries(t)) u.setAttribute(n, a);
  return u;
}

export function svgGroup(e = {}) {
  return svgEl("g", e);
}

export function svgText(e, t, u, n) {
  let a = svgEl("text", {
    x: e,
    y: t,
    "text-anchor": "middle",
    "dominant-baseline": "central",
  });
  return (n && a.setAttribute("class", n), (a.textContent = u), a);
}

export function patchKeyedNodes(e, t, u) {
  let n = /* @__PURE__ */ new Set();
  for (let a of u) {
    n.add(a.key);
    let i = t.get(a.key);
    if (i && i.sig === a.sig) {
      a.update && a.update(i.el);
      continue;
    }
    let l = a.build();
    (i ? e.replaceChild(l, i.el) : e.appendChild(l),
      t.set(a.key, { sig: a.sig, el: l }));
  }
  for (let [a, i] of t)
    n.has(a) || (i.el.parentNode === e && e.removeChild(i.el), t.delete(a));
}

export function starPath(e, t = e * 0.382) {
  let u = [];
  for (let n = 0; n < 10; n++) {
    let a = -Math.PI / 2 + (n * Math.PI) / 5,
      i = n % 2 ? t : e;
    u.push(`${(i * Math.cos(a)).toFixed(2)},${(i * Math.sin(a)).toFixed(2)}`);
  }
  return `M${u.join(" L")} Z`;
}

export function prefersReducedMotion() {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function centerTransform(e) {
  return (
    (e.style.transformBox = "fill-box"),
    (e.style.transformOrigin = "center"),
    e
  );
}

export function fitSvgToBox(e, t, u, n) {
  if (!n) return false;
  let a = getComputedStyle(n),
    i =
      n.clientWidth -
      (parseFloat(a.paddingLeft) || 0) -
      (parseFloat(a.paddingRight) || 0),
    l =
      n.clientHeight -
      (parseFloat(a.paddingTop) || 0) -
      (parseFloat(a.paddingBottom) || 0);
  if (i <= 0 || l <= 0) return false;
  let s = Math.min(i / t, l / u);
  return (
    (e.style.width = `${Math.floor(t * s)}px`),
    (e.style.height = `${Math.floor(u * s)}px`),
    true
  );
}
