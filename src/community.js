/**
 * 玩家侧社区接口（经 src/api.js 路由）：
 *  - POST /api/feedback/submit：登录玩家或游客提交反馈，写 feedback 表并记录 feedback.submit 事件；
 *  - POST /api/announcements/list：读取已发布且未过期的公告（置顶优先、按发布时间倒序）。
 */
import { HttpError } from "./http.js";
import { clientMeta, recordEvent } from "./events.js";
import { normalizeFeedback, publicAnnouncement } from "./community-rules.js";

export async function submitFeedback(env, body, user, meta) {
  const normalized = normalizeFeedback(body);
  if (!normalized.ok) throw new HttpError(400, normalized.error, normalized.code);
  const v = normalized.value;
  const now = Date.now();
  const res = await env.DB.prepare(
    `INSERT INTO feedback (user_id, user_name, category, content, contact, page, status, admin_note, created_at, updated_at, handled_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', '', ?, ?, 0)`,
  )
    .bind(user ? Number(user.id) : null, user ? String(user.name || "") : "游客", v.category, v.content, v.contact, v.page, now, now)
    .run();
  const id = Number(res && res.meta && res.meta.last_row_id) || 0;
  await recordEvent(env, {
    ...meta,
    ...clientMeta(body),
    kind: "feedback.submit",
    result: "ok",
    actor_id: user ? user.id : null,
    actor_name: user ? user.name : "游客",
    meta: { feedback_id: id, category: v.category, length: v.content.length, has_contact: !!v.contact, page: v.page },
  });
  return { ok: true, id };
}

export async function listAnnouncements(env, body) {
  const limitRaw = Number(body && body.limit);
  const limit = Number.isInteger(limitRaw) ? Math.min(50, Math.max(1, limitRaw)) : 20;
  const now = Date.now();
  const rows = await env.DB.prepare(
    `SELECT * FROM announcements
      WHERE status = 'published' AND published_at > 0 AND (expires_at = 0 OR expires_at > ?)
      ORDER BY pinned DESC, published_at DESC, id DESC
      LIMIT ?`,
  )
    .bind(now, limit)
    .all();
  const items = (rows.results || []).map((r) => publicAnnouncement(r, now)).filter(Boolean);
  return { items, now };
}
