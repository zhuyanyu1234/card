/**
 * 军棋阵营名称与 HTML 转义辅助。
 */
export var SIDE_FULL_NAMES = { r: "\u7EA2\u65B9", b: "\u9ED1\u65B9" },
  SIDE_SHORT_NAMES = { r: "\u7EA2", b: "\u9ED1" },
  otherSide = (e) => (e === "r" ? "b" : "r"),
  escapeHtmlOld = (e) =>
    String(e ?? "").replace(
      /[&<>"']/g,
      (t) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[t],
    );
