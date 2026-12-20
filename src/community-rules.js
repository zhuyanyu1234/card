/**
 * 反馈与公告的纯规则函数（便于单测）：分类 / 状态枚举、输入校验与展示字段整理。
 * 与 Worker / D1 解耦；后台与玩家接口共用同一套校验。
 */
export const FEEDBACK_CATEGORIES = {
  bug: "故障反馈",
  suggestion: "功能建议",
  game: "对局 / 玩法",
  account: "账号问题",
  other: "其他",
};

export const FEEDBACK_STATUSES = {
  pending: "待处理",
  processing: "处理中",
  resolved: "已解决",
  closed: "已关闭",
};

export const ANNOUNCEMENT_STATUSES = {
  draft: "草稿",
  published: "已发布",
};

export const MAX_FEEDBACK_CONTENT = 1000;
export const MAX_FEEDBACK_CONTACT = 64;
export const MAX_FEEDBACK_PAGE = 120;
export const MAX_FEEDBACK_NOTE = 500;
export const MAX_ANNOUNCEMENT_TITLE = 80;
export const MAX_ANNOUNCEMENT_BODY = 2000;
export const MAX_EXPIRES_AT = 4102444800000; // 2100-01-01 UTC

function cleanSingleLine(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanMultiline(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .trim();
}

function has(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** 校验并整理玩家反馈提交体。 */
export function normalizeFeedback(body) {
  const src = body && typeof body === "object" ? body : {};
  const rawCategory = typeof src.category === "string" ? src.category.trim() : "";
  const category = rawCategory || "other";
  if (!has(FEEDBACK_CATEGORIES, category)) {
    return { ok: false, code: "BAD_CATEGORY", error: "反馈类型不合法" };
  }
  const content = cleanMultiline(src.content);
  if (content.length < 2) {
    return { ok: false, code: "BAD_CONTENT", error: "请填写反馈内容（至少 2 个字）" };
  }
  if (content.length > MAX_FEEDBACK_CONTENT) {
    return { ok: false, code: "BAD_CONTENT", error: `反馈内容不能超过 ${MAX_FEEDBACK_CONTENT} 个字` };
  }
  const contact = cleanSingleLine(src.contact);
  if (contact.length > MAX_FEEDBACK_CONTACT) {
    return { ok: false, code: "BAD_CONTACT", error: `联系方式不能超过 ${MAX_FEEDBACK_CONTACT} 个字` };
  }
  const page = cleanSingleLine(src.page).slice(0, MAX_FEEDBACK_PAGE);
  return { ok: true, value: { category, content, contact, page } };
}

/** 校验并整理后台对反馈的处理更新。 */
export function normalizeFeedbackUpdate(body) {
  const src = body && typeof body === "object" ? body : {};
  const status = typeof src.status === "string" ? src.status.trim() : "";
  if (!has(FEEDBACK_STATUSES, status)) {
    return { ok: false, code: "BAD_STATUS", error: "处理状态不合法" };
  }
  const adminNote = cleanMultiline(src.admin_note);
  if (adminNote.length > MAX_FEEDBACK_NOTE) {
    return { ok: false, code: "BAD_NOTE", error: `处理备注不能超过 ${MAX_FEEDBACK_NOTE} 个字` };
  }
  return { ok: true, value: { status, admin_note: adminNote } };
}

/** 校验并整理后台新建 / 编辑公告。 */
export function normalizeAnnouncement(body) {
  const src = body && typeof body === "object" ? body : {};
  const title = cleanSingleLine(src.title);
  if (title.length < 2) {
    return { ok: false, code: "BAD_TITLE", error: "请填写公告标题（至少 2 个字）" };
  }
  if (title.length > MAX_ANNOUNCEMENT_TITLE) {
    return { ok: false, code: "BAD_TITLE", error: `公告标题不能超过 ${MAX_ANNOUNCEMENT_TITLE} 个字` };
  }
  const bodyText = cleanMultiline(src.body);
  if (bodyText.length < 2) {
    return { ok: false, code: "BAD_BODY", error: "请填写公告正文（至少 2 个字）" };
  }
  if (bodyText.length > MAX_ANNOUNCEMENT_BODY) {
    return { ok: false, code: "BAD_BODY", error: `公告正文不能超过 ${MAX_ANNOUNCEMENT_BODY} 个字` };
  }
  const statusRaw = typeof src.status === "string" ? src.status.trim() : "";
  const status = statusRaw || "draft";
  if (!has(ANNOUNCEMENT_STATUSES, status)) {
    return { ok: false, code: "BAD_STATUS", error: "公告状态不合法" };
  }
  const pinned = src.pinned === true || src.pinned === 1 || src.pinned === "1" ? 1 : 0;
  let expiresAt = 0;
  if (src.expires_at !== undefined && src.expires_at !== null && src.expires_at !== "" && src.expires_at !== 0) {
    const n = Number(src.expires_at);
    if (!Number.isInteger(n) || n <= 0 || n > MAX_EXPIRES_AT) {
      return { ok: false, code: "BAD_EXPIRES", error: "过期时间不合法" };
    }
    expiresAt = n;
  }
  return { ok: true, value: { title, body: bodyText, pinned, status, expires_at: expiresAt } };
}

/** 公告是否对玩家可见：已发布、已设发布时间且未过期。 */
export function isAnnouncementActive(row, now = Date.now()) {
  if (!row || row.status !== "published") return false;
  if (!(Number(row.published_at) > 0)) return false;
  const expiresAt = Number(row.expires_at) || 0;
  return expiresAt === 0 || expiresAt > now;
}

export function decorateFeedback(row) {
  if (!row) return null;
  const category = String(row.category || "other");
  const status = String(row.status || "pending");
  return {
    id: row.id,
    user_id: row.user_id || null,
    user_name: row.user_name || "",
    category,
    category_label: FEEDBACK_CATEGORIES[category] || category,
    content: row.content || "",
    contact: row.contact || "",
    page: row.page || "",
    status,
    status_label: FEEDBACK_STATUSES[status] || status,
    admin_note: row.admin_note || "",
    created_at: Number(row.created_at) || 0,
    updated_at: Number(row.updated_at) || 0,
    handled_at: Number(row.handled_at) || 0,
  };
}

export function decorateAnnouncement(row, now = Date.now()) {
  if (!row) return null;
  const status = row.status === "published" ? "published" : "draft";
  const expiresAt = Number(row.expires_at) || 0;
  const publishedAt = Number(row.published_at) || 0;
  const expired = status === "published" && expiresAt > 0 && expiresAt <= now;
  const active = isAnnouncementActive(row, now);
  const state = status === "draft" ? "draft" : expired ? "expired" : "published";
  const stateLabel = state === "draft" ? "草稿" : state === "expired" ? "已过期" : "已发布";
  return {
    id: row.id,
    title: row.title || "",
    body: row.body || "",
    pinned: !!row.pinned,
    status,
    state,
    state_label: stateLabel,
    active,
    expired,
    published_at: publishedAt,
    expires_at: expiresAt,
    created_at: Number(row.created_at) || 0,
    updated_at: Number(row.updated_at) || 0,
  };
}

/** 玩家端公告列表只暴露展示所需字段。 */
export function publicAnnouncement(row, now = Date.now()) {
  const item = decorateAnnouncement(row, now);
  if (!item || !item.active) return null;
  return {
    id: item.id,
    title: item.title,
    body: item.body,
    pinned: item.pinned,
    published_at: item.published_at,
    expires_at: item.expires_at,
    updated_at: item.updated_at,
  };
}
