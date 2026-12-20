/**
 * 站点公告与意见反馈：
 *  - 大厅顶栏「公告」按钮（未读徽标），公告浮窗展示已发布且未过期的公告，已读 id 存 localStorage；
 *  - 页脚「意见反馈」入口，反馈表单提交到 /api/feedback/submit（登录玩家自动关联账号）。
 */
import { apiRequest } from "./api.js";
import { roomState, toast } from "./table-core.js";

const READ_KEY = "pc_ann_read_v1";
const MAX_READ_IDS = 300;
let announcements = [];
let announcementsFetched = false;

function byId(id) {
  return document.getElementById(id);
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

function setOverlay(id, open) {
  const el = byId(id);
  if (!el) return;
  el.hidden = !open;
  el.style.display = open ? "flex" : "none";
}

function fmtTime(ts) {
  if (!ts) return "";
  return new Date(Number(ts) + 8 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ");
}

function readIds() {
  try {
    const raw = localStorage.getItem(READ_KEY);
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list.filter(function (n) { return Number.isInteger(n) && n > 0; }) : [];
  } catch {
    return [];
  }
}

function saveReadIds(ids) {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify(ids.slice(-MAX_READ_IDS)));
  } catch {}
}

function unseenAnnouncements() {
  const read = new Set(readIds());
  return announcements.filter(function (a) { return !read.has(a.id); });
}

function refreshBadge() {
  const badge = byId("annBadge");
  if (!badge) return;
  const unseen = unseenAnnouncements().length;
  badge.hidden = unseen <= 0;
  badge.textContent = unseen > 99 ? "99+" : String(unseen);
}

async function fetchAnnouncements() {
  const data = await apiRequest("/announcements/list", { limit: 20 });
  announcements = Array.isArray(data && data.items) ? data.items : [];
  announcementsFetched = true;
  return announcements;
}

function isHomePage() {
  const path = location.pathname || "/";
  if (path !== "/" && path !== "/index.html") return false;
  const params = new URLSearchParams(location.search || "");
  if (params.get("online") || params.get("room")) return false;
  return true;
}

let autoOpenChecked = false;
function maybeAutoOpenAnnouncements() {
  if (autoOpenChecked) return;
  autoOpenChecked = true;
  if (!isHomePage() || !unseenAnnouncements().length) return;
  setTimeout(function () {
    if (!unseenAnnouncements().length) return;
    openAnnouncementsModal();
  }, 350);
}

async function loadAnnouncementsForBadge() {
  try {
    await fetchAnnouncements();
  } catch {}
  refreshBadge();
  maybeAutoOpenAnnouncements();
}

function renderAnnouncements(list) {
  const box = byId("annList");
  if (!box) return;
  if (!list || !list.length) {
    box.innerHTML = '<div class="ann-empty">暂无公告，之后有新的站点消息会显示在这里。</div>';
    return;
  }
  box.innerHTML = list
    .map(function (a) {
      const when = fmtTime(a.published_at);
      const until = a.expires_at ? " · 有效期至 " + esc(fmtTime(a.expires_at)) : "";
      return (
        '<article class="ann-item' + (a.pinned ? " is-pinned" : "") + '">' +
        '<div class="ann-item__head">' +
        (a.pinned ? '<span class="ann-pin">置顶</span>' : "") +
        "<h4>" + esc(a.title) + "</h4>" +
        '<time class="ann-item__time">' + esc(when) + until + "</time>" +
        "</div>" +
        '<div class="ann-item__body">' + esc(a.body) + "</div>" +
        "</article>"
      );
    })
    .join("");
}

export async function openAnnouncementsModal() {
  setOverlay("annOverlay", true);
  const box = byId("annList");
  if (box && !announcementsFetched) {
    box.innerHTML = '<div class="ann-empty">公告加载中…</div>';
  }
  let list = announcements;
  try {
    list = await fetchAnnouncements();
  } catch {
    if (box) box.innerHTML = '<div class="ann-empty">公告加载失败，请稍后重试。</div>';
    toast("公告加载失败，请稍后重试");
    return;
  }
  renderAnnouncements(list);
  const read = new Set(readIds());
  list.forEach(function (a) { read.add(a.id); });
  saveReadIds(Array.from(read));
  refreshBadge();
}

function feedbackNoteText() {
  const session = roomState.session;
  const name = session && (session.nick || session.name);
  return name
    ? "当前以账号「" + name + "」提交，处理时会关联到你的账号。"
    : "当前以游客身份提交，登录后会关联到你的账号。";
}

function setFeedbackError(msg) {
  const el = byId("feedbackErr");
  if (!el) return;
  el.hidden = !msg;
  el.textContent = msg || "";
}

export function openFeedbackModal() {
  if (!byId("feedbackOverlay")) return;
  setFeedbackError("");
  const note = byId("feedbackNote");
  if (note) note.textContent = feedbackNoteText();
  const btn = byId("feedbackSubmitBtn");
  if (btn) {
    btn.disabled = false;
    btn.textContent = "提交反馈";
  }
  setOverlay("feedbackOverlay", true);
  const content = byId("feedbackContent");
  if (content) setTimeout(function () { content.focus(); }, 60);
}

async function submitFeedback(ev) {
  ev.preventDefault();
  const contentEl = byId("feedbackContent");
  const contactEl = byId("feedbackContact");
  const categoryEl = byId("feedbackCategory");
  const btn = byId("feedbackSubmitBtn");
  const content = (contentEl && contentEl.value ? contentEl.value : "").trim();
  const contact = (contactEl && contactEl.value ? contactEl.value : "").trim();
  const category = categoryEl ? categoryEl.value : "other";
  if (content.length < 2) return setFeedbackError("请填写反馈内容（至少 2 个字）");
  if (content.length > 1000) return setFeedbackError("反馈内容不能超过 1000 个字");
  if (contact.length > 64) return setFeedbackError("联系方式不能超过 64 个字");
  setFeedbackError("");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "提交中…";
  }
  try {
    const session = roomState.session;
    await apiRequest("/feedback/submit", {
      token: session && session.token ? session.token : "",
      category: category,
      content: content,
      contact: contact,
      page: location.pathname || "/",
    });
    if (contentEl) contentEl.value = "";
    if (contactEl) contactEl.value = "";
    setOverlay("feedbackOverlay", false);
    toast("反馈已提交，感谢你的建议", "info");
  } catch (err) {
    setFeedbackError(err && err.message ? err.message : "提交失败，请稍后重试");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "提交反馈";
    }
  }
}

const annBtn = byId("btnAnnouncements");
if (annBtn) annBtn.addEventListener("click", openAnnouncementsModal);

document.querySelectorAll("[data-open-feedback]").forEach(function (el) {
  el.addEventListener("click", function (ev) {
    if (ev) ev.preventDefault();
    openFeedbackModal();
  });
});

const feedbackForm = byId("feedbackForm");
if (feedbackForm) feedbackForm.addEventListener("submit", submitFeedback);

loadAnnouncementsForBadge();
