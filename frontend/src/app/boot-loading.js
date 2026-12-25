/**
 * 首屏启动加载面收起：应用模块初始化完成后等两帧再淡出并移除 #bootScreen。
 */

export function hideBootLoading() {
  const el = document.getElementById("bootScreen");
  if (!el || el.classList.contains("is-leaving")) return;
  const start = () => {
    if (!el.isConnected) return;
    el.classList.add("is-leaving");
    el.setAttribute("aria-hidden", "true");
    el.setAttribute("aria-busy", "false");
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 420);
  };
  const raf =
    typeof requestAnimationFrame === "function"
      ? requestAnimationFrame
      : (cb) => setTimeout(cb, 16);
  raf(() => raf(start));
}

hideBootLoading();
