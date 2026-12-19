/**
 * DOM 基础助手：按 id 查询、HTML 转义、安全颜色、元素创建。
 */
export var byId = (e) => document.getElementById(e);

export var escapeHtml = (e) =>
  String(e ?? "").replace(
    /[&<>"']/g,
    (t) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        t
      ],
  );

export var safeCssColor = (e) =>
  /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(String(e || "")) ? e : "#888";

export var createEl = (e, t, u) => {
  let n = document.createElement(e);
  return (t && (n.className = t), u != null && (n.textContent = u), n);
};
