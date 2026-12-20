/**
 * 管理后台 API：/api/admin/*
 *  - 鉴权：环境变量 ADMIN_KEY 换短时管理会话（HMAC），见 src/admin-auth.js
 *  - 只读：概览、事件流（筛选/分页/搜索）、玩家查询与详情、事件导出
 *  - 账号处置：改豆、封禁/解封、踢下线、重置密码（必填原因；每次动作写管理员操作事件）
 */
import { ensureDb } from "./db.js";
import { HttpError, json } from "./http.js";
import { recordEvent, requestMeta } from "./events.js";
import {
  ADMIN_SESSION_TTL,
  adminKeyMatches,
  getAdminToken,
  signAdminSession,
  verifyAdminSession,
} from "./admin-auth.js";
import {
  BAN_PRESETS,
  PERMANENT_UNTIL,
  banInfo,
  computeBanUntil,
  computeBeansEdit,
  generateTempPassword,
  isValidNewPassword,
  normalizeReason,
} from "./admin-rules.js";
import { makePasswordHash } from "./passwords.js";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_STATUSES,
  decorateAnnouncement,
  decorateFeedback,
  normalizeAnnouncement,
  normalizeFeedbackUpdate,
} from "./community-rules.js";

const ADMIN_NAME = "管理员";
const MAX_PAGE_SIZE = 100;
const EXPORT_MAX_ROWS = 200000;

function nowMs() {
  return Date.now();
}

function parseMeta(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return { raw: String(raw).slice(0, 500) };
  }
}

function parseEvent(r) {
  if (!r) return null;
  return {
    id: r.id,
    ts: r.ts,
    kind: r.kind,
    result: r.result,
    reason: r.reason || "",
    actor_id: r.actor_id || null,
    actor_name: r.actor_name || "",
    target_id: r.target_id || null,
    target_name: r.target_name || "",
    ip: r.ip || "",
    ua: r.ua || "",
    country: r.country || "",
    colo: r.colo || "",
    ray_id: r.ray_id || "",
    device_id: r.device_id || "",
    fp: r.fp || "",
    meta: parseMeta(r.meta),
  };
}

function decorateUser(r, now = nowMs()) {
  if (!r) return null;
  const info = banInfo(r, now);
  return {
    id: r.id,
    name: r.name,
    nick: r.nick || r.name,
    beans: r.beans,
    stars: r.stars,
    games: r.games,
    wins: r.wins,
    created_at: r.created_at,
    banned: info.banned,
    banned_forever: info.permanent,
    banned_until: info.until,
    ban_reason: info.reason,
    banned_at: info.banned_at || 0,
  };
}

function pageParams(body, defaultSize = 30) {
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(body.page_size, 10) || defaultSize));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

function likeArg(q) {
  return `%${String(q).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

function buildEventFilter(body) {
  const where = [];
  const binds = [];
  const kind = typeof body.kind === "string" ? body.kind.trim().toLowerCase() : "";
  if (kind && /^[a-z0-9_.]{1,40}$/.test(kind)) {
    where.push("kind LIKE ?");
    binds.push(`${kind}%`);
  }
  if (body.result === "ok" || body.result === "fail") {
    where.push("result = ?");
    binds.push(body.result);
  }
  const from = Number(body.from);
  const to = Number(body.to);
  if (Number.isFinite(from) && from > 0) {
    where.push("ts >= ?");
    binds.push(Math.trunc(from));
  }
  if (Number.isFinite(to) && to > 0) {
    where.push("ts <= ?");
    binds.push(Math.trunc(to));
  }
  const q = typeof body.q === "string" ? body.q.trim().slice(0, 64) : "";
  if (q) {
    const like = likeArg(q);
    where.push(
      "(actor_name LIKE ? ESCAPE '\\' OR target_name LIKE ? ESCAPE '\\' OR reason LIKE ? ESCAPE '\\' OR kind LIKE ? ESCAPE '\\' OR ip LIKE ? ESCAPE '\\' OR device_id LIKE ? ESCAPE '\\' OR fp LIKE ? ESCAPE '\\')",
    );
    for (let i = 0; i < 7; i++) binds.push(like);
  }
  return { clause: where.length ? `WHERE ${where.join(" AND ")}` : "", binds };
}

function csvCell(v) {
  const s = v == null ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportFileName(ext) {
  const d = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 19).replace(/[-:T]/g, "");
  return `paperclub-events-${d}.${ext}`;
}

/**
 * @param {Request} request
 * @param {any} env
 * @param {string} path 去掉 /api 前缀后的路径（/admin/...）
 * @param {any} body 已解析的 JSON body
 * @returns {Promise<Response>}
 */
export async function handleAdmin(request, env, path, body) {
  await ensureDb(env);
  const meta = requestMeta(request);
  const now = nowMs();

  /* ------------------------------ 登录（无需会话） ------------------------------ */
  if (path === "/admin/login") {
    const key = typeof body.key === "string" ? body.key : "";
    if (!key) {
      await recordEvent(env, { ...meta, kind: "admin.login", result: "fail", reason: "NO_KEY", actor_name: ADMIN_NAME });
      throw new HttpError(400, "请输入管理员密钥", "NO_KEY");
    }
    if (!env.ADMIN_KEY) {
      throw new HttpError(503, "后台尚未配置管理员密钥（ADMIN_KEY）", "ADMIN_NOT_CONFIGURED");
    }
    const ok = await adminKeyMatches(key, env.ADMIN_KEY);
    if (!ok) {
      await recordEvent(env, { ...meta, kind: "admin.login", result: "fail", reason: "BAD_KEY", actor_name: ADMIN_NAME });
      throw new HttpError(401, "管理员密钥不正确", "BAD_ADMIN_KEY");
    }
    const sess = await signAdminSession(env.ADMIN_KEY, ADMIN_SESSION_TTL, now);
    await recordEvent(env, {
      ...meta,
      kind: "admin.login",
      result: "ok",
      actor_name: ADMIN_NAME,
      meta: { expires_at: sess.expires_at },
    });
    return json({ token: sess.token, expires_at: sess.expires_at });
  }

  /* ------------------------------ 会话校验 ------------------------------ */
  if (!env.ADMIN_KEY) {
    throw new HttpError(503, "后台尚未配置管理员密钥（ADMIN_KEY）", "ADMIN_NOT_CONFIGURED");
  }
  const session = await verifyAdminSession(env.ADMIN_KEY, getAdminToken(request), now);
  if (!session.ok) {
    throw new HttpError(
      401,
      session.reason === "expired" ? "管理会话已过期，请重新输入管理员密钥" : "管理会话无效，请重新输入管理员密钥",
      "ADMIN_AUTH",
    );
  }

  /* ------------------------------ 概览 ------------------------------ */
  if (path === "/admin/me") {
    return json({ ok: true, expires_at: session.expires_at, issued_at: session.issued_at || 0 });
  }

  if (path === "/admin/overview") {
    const since = now - 24 * 3600 * 1000;
    const one = async (sql, ...binds) => {
      const row = await env.DB.prepare(sql).bind(...binds).first();
      return row ? Number(row.c || 0) : 0;
    };
    const [
      register,
      loginOk,
      loginFail,
      adminActions,
      online,
      bannedUsers,
      totalUsers,
      totalEvents,
      feedbackPending,
      announcementsActive,
      failTopIpRows,
      failTopNameRows,
      recentAdminRows,
      recentEventRows,
    ] = await Promise.all([
      one("SELECT COUNT(*) AS c FROM events WHERE kind = 'auth.register' AND result = 'ok' AND ts >= ?", since),
      one("SELECT COUNT(*) AS c FROM events WHERE kind = 'auth.login' AND result = 'ok' AND ts >= ?", since),
      one("SELECT COUNT(*) AS c FROM events WHERE kind = 'auth.login' AND result = 'fail' AND ts >= ?", since),
      one("SELECT COUNT(*) AS c FROM events WHERE kind LIKE 'admin.%' AND kind != 'admin.login' AND result = 'ok' AND ts >= ?", since),
      one("SELECT COUNT(*) AS c FROM presence WHERE last_seen >= ?", now - 60000),
      one("SELECT COUNT(*) AS c FROM users WHERE banned_until > ?", now),
      one("SELECT COUNT(*) AS c FROM users"),
      one("SELECT COUNT(*) AS c FROM events"),
      one("SELECT COUNT(*) AS c FROM feedback WHERE status IN ('pending', 'processing')"),
      one(
        "SELECT COUNT(*) AS c FROM announcements WHERE status = 'published' AND published_at > 0 AND (expires_at = 0 OR expires_at > ?)",
        now,
      ),
      env.DB.prepare(
        "SELECT ip, COUNT(*) AS c FROM events WHERE kind = 'auth.login' AND result = 'fail' AND ts >= ? AND ip IS NOT NULL AND ip != '' GROUP BY ip ORDER BY c DESC LIMIT 5",
      ).bind(since).all(),
      env.DB.prepare(
        "SELECT actor_name AS name, COUNT(*) AS c FROM events WHERE kind = 'auth.login' AND result = 'fail' AND ts >= ? AND actor_name IS NOT NULL AND actor_name != '' GROUP BY actor_name ORDER BY c DESC LIMIT 5",
      ).bind(since).all(),
      env.DB.prepare("SELECT * FROM events WHERE kind LIKE 'admin.%' ORDER BY id DESC LIMIT 10").all(),
      env.DB.prepare("SELECT * FROM events ORDER BY id DESC LIMIT 12").all(),
    ]);
    return json({
      now,
      since,
      stats: {
        register,
        loginOk,
        loginFail,
        adminActions,
        online,
        bannedUsers,
        totalUsers,
        totalEvents,
        feedbackPending,
        announcementsActive,
      },
      failTopIp: (failTopIpRows.results || []).map((r) => ({ ip: r.ip, count: Number(r.c || 0) })),
      failTopName: (failTopNameRows.results || []).map((r) => ({ name: r.name, count: Number(r.c || 0) })),
      recentAdmin: (recentAdminRows.results || []).map(parseEvent),
      recentEvents: (recentEventRows.results || []).map(parseEvent),
      banPresets: Object.entries(BAN_PRESETS).map(([key, v]) => ({ key, label: v.label })),
    });
  }

  /* ------------------------------ 事件流 ------------------------------ */
  if (path === "/admin/events") {
    const { page, pageSize, offset } = pageParams(body, 30);
    const { clause, binds } = buildEventFilter(body);
    const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS c FROM events ${clause}`).bind(...binds).first();
    const rows = await env.DB.prepare(`SELECT * FROM events ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset)
      .all();
    return json({
      items: (rows.results || []).map(parseEvent),
      total: totalRow ? Number(totalRow.c || 0) : 0,
      page,
      page_size: pageSize,
    });
  }

  /* ------------------------------ 事件导出 ------------------------------ */
  if (path === "/admin/export") {
    const format = body.format === "csv" ? "csv" : "jsonl";
    const { clause, binds } = buildEventFilter(body);
    const lines = [];
    if (format === "csv") {
      lines.push(
        "id,ts,kind,result,reason,actor_id,actor_name,target_id,target_name,ip,ua,country,colo,ray_id,device_id,fp,meta",
      );
    }
    let cursor = 0;
    let rowsOut = 0;
    let truncated = false;
    while (rowsOut < EXPORT_MAX_ROWS) {
      const extra = clause ? `${clause} AND id > ?` : "WHERE id > ?";
      const rows = await env.DB.prepare(`SELECT * FROM events ${extra} ORDER BY id ASC LIMIT 1000`)
        .bind(...binds, cursor)
        .all();
      const list = rows.results || [];
      if (!list.length) break;
      for (const r of list) {
        cursor = r.id;
        const e = parseEvent(r);
        if (format === "csv") {
          lines.push(
            [
              e.id,
              e.ts,
              e.kind,
              e.result,
              e.reason,
              e.actor_id == null ? "" : e.actor_id,
              e.actor_name,
              e.target_id == null ? "" : e.target_id,
              e.target_name,
              e.ip,
              e.ua,
              e.country,
              e.colo,
              e.ray_id,
              e.device_id,
              e.fp,
              e.meta ? JSON.stringify(e.meta) : "",
            ]
              .map(csvCell)
              .join(","),
          );
        } else {
          lines.push(JSON.stringify(e));
        }
        rowsOut++;
        if (rowsOut >= EXPORT_MAX_ROWS) {
          truncated = true;
          break;
        }
      }
      if (list.length < 1000) break;
    }
    await recordEvent(env, {
      ...meta,
      kind: "admin.export",
      result: "ok",
      actor_name: ADMIN_NAME,
      reason: "事件导出",
      meta: {
        format,
        rows: rowsOut,
        truncated,
        filters: { kind: body.kind || "", result: body.result || "", q: body.q || "", from: body.from || 0, to: body.to || 0 },
      },
    });
    return new Response(lines.join("\n") + (lines.length ? "\n" : ""), {
      status: 200,
      headers: {
        "content-type": format === "csv" ? "text/csv; charset=utf-8" : "application/x-ndjson; charset=utf-8",
        "content-disposition": `attachment; filename="${exportFileName(format)}"`,
        "cache-control": "no-store",
      },
    });
  }

  /* ------------------------------ 玩家查询 ------------------------------ */
  if (path === "/admin/users") {
    const { page, pageSize, offset } = pageParams(body, 20);
    const where = [];
    const binds = [];
    const q = typeof body.q === "string" ? body.q.trim().slice(0, 40) : "";
    if (q) {
      if (/^\d+$/.test(q)) {
        where.push("(id = ? OR name LIKE ? ESCAPE '\\' OR nick LIKE ? ESCAPE '\\')");
        const like = likeArg(q);
        binds.push(Number(q), like, like);
      } else {
        where.push("(name LIKE ? ESCAPE '\\' OR nick LIKE ? ESCAPE '\\')");
        const like = likeArg(q);
        binds.push(like, like);
      }
    }
    if (body.status === "banned") {
      where.push("banned_until > ?");
      binds.push(now);
    } else if (body.status === "normal") {
      where.push("banned_until <= ?");
      binds.push(now);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS c FROM users ${clause}`).bind(...binds).first();
    const rows = await env.DB.prepare(`SELECT * FROM users ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset)
      .all();
    return json({
      items: (rows.results || []).map((r) => decorateUser(r, now)),
      total: totalRow ? Number(totalRow.c || 0) : 0,
      page,
      page_size: pageSize,
    });
  }

  if (path === "/admin/user") {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "缺少玩家 ID", "BAD_USER");
    const row = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
    if (!row) throw new HttpError(404, "玩家不存在", "USER_NOT_FOUND");
    const [sessRow, evRows] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS c, MAX(expires_at) AS max_exp FROM sessions WHERE user_id = ? AND expires_at > ?")
        .bind(id, now)
        .first(),
      env.DB.prepare("SELECT * FROM events WHERE actor_id = ? OR target_id = ? ORDER BY id DESC LIMIT 40")
        .bind(id, id)
        .all(),
    ]);
    return json({
      user: decorateUser(row, now),
      sessions: { count: sessRow ? Number(sessRow.c || 0) : 0, max_expires_at: (sessRow && sessRow.max_exp) || 0 },
      events: (evRows.results || []).map(parseEvent),
      banPresets: Object.entries(BAN_PRESETS).map(([key, v]) => ({ key, label: v.label })),
    });
  }

  /* ------------------------------ 账号处置 ------------------------------ */
  const actionFail = async (kind, target, code, message) => {
    await recordEvent(env, {
      ...meta,
      kind,
      result: "fail",
      reason: code,
      actor_name: ADMIN_NAME,
      target_id: target && target.id,
      target_name: target && target.name,
    });
    throw new HttpError(400, message, code);
  };

  const loadTarget = async () => {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "缺少玩家 ID", "BAD_USER");
    const row = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
    if (!row) throw new HttpError(404, "玩家不存在", "USER_NOT_FOUND");
    return row;
  };

  if (path === "/admin/user/beans") {
    const u = await loadTarget();
    const mode = body.mode === "delta" ? "delta" : body.mode === "set" ? "set" : "";
    if (!mode) await actionFail("admin.beans", u, "BAD_MODE", "改豆方式只能是设为或增减");
    const reason = normalizeReason(body.reason);
    if (!reason.ok) await actionFail("admin.beans", u, reason.code, reason.error);
    const calc = computeBeansEdit(u.beans, mode, body.amount);
    if (!calc.ok) await actionFail("admin.beans", u, calc.code, calc.error);
    await env.DB.prepare("UPDATE users SET beans = ? WHERE id = ?").bind(calc.after, u.id).run();
    await recordEvent(env, {
      ...meta,
      kind: "admin.beans",
      result: "ok",
      reason: reason.value,
      actor_name: ADMIN_NAME,
      target_id: u.id,
      target_name: u.name,
      meta: { mode, amount: calc.amount, before: calc.before, after: calc.after },
    });
    return json({ ok: true, user: decorateUser({ ...u, beans: calc.after }, now), before: calc.before, after: calc.after });
  }

  if (path === "/admin/user/ban") {
    const u = await loadTarget();
    const reason = normalizeReason(body.reason);
    if (!reason.ok) await actionFail("admin.ban", u, reason.code, reason.error);
    const calc = computeBanUntil(body.duration, now);
    if (!calc.ok) await actionFail("admin.ban", u, calc.code, calc.error);
    await env.DB.prepare("UPDATE users SET banned_until = ?, ban_reason = ?, banned_at = ? WHERE id = ?")
      .bind(calc.until, reason.value, now, u.id)
      .run();
    const kick = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id).run();
    const kicked = Number(kick && kick.meta && kick.meta.changes) || 0;
    await recordEvent(env, {
      ...meta,
      kind: "admin.ban",
      result: "ok",
      reason: reason.value,
      actor_name: ADMIN_NAME,
      target_id: u.id,
      target_name: u.name,
      meta: { duration: body.duration, label: calc.label, until: calc.until, permanent: calc.until >= PERMANENT_UNTIL, sessions_kicked: kicked },
    });
    const fresh = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(u.id).first();
    return json({ ok: true, user: decorateUser(fresh || { ...u, banned_until: calc.until, ban_reason: reason.value, banned_at: now }, now), sessions_kicked: kicked });
  }

  if (path === "/admin/user/unban") {
    const u = await loadTarget();
    const reason = normalizeReason(body.reason);
    if (!reason.ok) await actionFail("admin.unban", u, reason.code, reason.error);
    const wasBanned = banInfo(u, now).banned;
    await env.DB.prepare("UPDATE users SET banned_until = 0, ban_reason = '' WHERE id = ?").bind(u.id).run();
    await recordEvent(env, {
      ...meta,
      kind: "admin.unban",
      result: "ok",
      reason: reason.value,
      actor_name: ADMIN_NAME,
      target_id: u.id,
      target_name: u.name,
      meta: { was_banned: wasBanned, previous_until: Number(u.banned_until) || 0 },
    });
    const fresh = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(u.id).first();
    return json({ ok: true, user: decorateUser(fresh || { ...u, banned_until: 0, ban_reason: "" }, now), was_banned: wasBanned });
  }

  if (path === "/admin/user/kick") {
    const u = await loadTarget();
    const reason = normalizeReason(body.reason);
    if (!reason.ok) await actionFail("admin.kick", u, reason.code, reason.error);
    const kick = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id).run();
    const kicked = Number(kick && kick.meta && kick.meta.changes) || 0;
    await recordEvent(env, {
      ...meta,
      kind: "admin.kick",
      result: "ok",
      reason: reason.value,
      actor_name: ADMIN_NAME,
      target_id: u.id,
      target_name: u.name,
      meta: { sessions_kicked: kicked },
    });
    return json({ ok: true, sessions_kicked: kicked });
  }

  if (path === "/admin/user/reset-password") {
    const u = await loadTarget();
    const reason = normalizeReason(body.reason);
    if (!reason.ok) await actionFail("admin.reset_password", u, reason.code, reason.error);
    const mode = body.mode === "set" ? "set" : "generate";
    let newPass;
    if (mode === "set") {
      if (!isValidNewPassword(body.password)) {
        await actionFail("admin.reset_password", u, "BADPASS", "新密码需为 6~64 位");
      }
      newPass = body.password;
    } else {
      newPass = generateTempPassword(12);
    }
    const hash = await makePasswordHash(newPass);
    await env.DB.prepare("UPDATE users SET pass_hash = ? WHERE id = ?").bind(hash, u.id).run();
    const kick = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id).run();
    const kicked = Number(kick && kick.meta && kick.meta.changes) || 0;
    await recordEvent(env, {
      ...meta,
      kind: "admin.reset_password",
      result: "ok",
      reason: reason.value,
      actor_name: ADMIN_NAME,
      target_id: u.id,
      target_name: u.name,
      meta: { mode, sessions_kicked: kicked, password_length: newPass.length },
    });
    return json({
      ok: true,
      mode,
      temp_password: mode === "generate" ? newPass : undefined,
      sessions_kicked: kicked,
    });
  }

  /* ------------------------------ 反馈管理 ------------------------------ */
  if (path === "/admin/feedback") {
    const { page, pageSize, offset } = pageParams(body, 20);
    const where = [];
    const binds = [];
    const status = typeof body.status === "string" ? body.status.trim() : "";
    if (status && Object.prototype.hasOwnProperty.call(FEEDBACK_STATUSES, status)) {
      where.push("status = ?");
      binds.push(status);
    }
    const category = typeof body.category === "string" ? body.category.trim() : "";
    if (category && Object.prototype.hasOwnProperty.call(FEEDBACK_CATEGORIES, category)) {
      where.push("category = ?");
      binds.push(category);
    }
    const q = typeof body.q === "string" ? body.q.trim().slice(0, 64) : "";
    if (q) {
      const like = likeArg(q);
      where.push(
        "(user_name LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\' OR contact LIKE ? ESCAPE '\\' OR page LIKE ? ESCAPE '\\')",
      );
      for (let i = 0; i < 4; i++) binds.push(like);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS c FROM feedback ${clause}`).bind(...binds).first();
    const rows = await env.DB.prepare(`SELECT * FROM feedback ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset)
      .all();
    return json({
      items: (rows.results || []).map(decorateFeedback),
      total: totalRow ? Number(totalRow.c || 0) : 0,
      page,
      page_size: pageSize,
    });
  }

  if (path === "/admin/feedback/update") {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "缺少反馈 ID", "BAD_FEEDBACK");
    const row = await env.DB.prepare("SELECT * FROM feedback WHERE id = ?").bind(id).first();
    if (!row) throw new HttpError(404, "反馈不存在", "FEEDBACK_NOT_FOUND");
    const fail = async (code, message) => {
      await recordEvent(env, {
        ...meta,
        kind: "admin.feedback",
        result: "fail",
        reason: code,
        actor_name: ADMIN_NAME,
        target_id: row.user_id || null,
        target_name: row.user_name || null,
        meta: { feedback_id: id },
      });
      throw new HttpError(400, message, code);
    };
    const normalized = normalizeFeedbackUpdate(body);
    if (!normalized.ok) await fail(normalized.code, normalized.error);
    const v = normalized.value;
    const handledAt = v.status === "resolved" || v.status === "closed" ? now : 0;
    await env.DB.prepare("UPDATE feedback SET status = ?, admin_note = ?, updated_at = ?, handled_at = ? WHERE id = ?")
      .bind(v.status, v.admin_note, now, handledAt, id)
      .run();
    const fresh = await env.DB.prepare("SELECT * FROM feedback WHERE id = ?").bind(id).first();
    await recordEvent(env, {
      ...meta,
      kind: "admin.feedback",
      result: "ok",
      reason: v.admin_note ? v.admin_note.slice(0, 120) : `反馈 #${id} → ${FEEDBACK_STATUSES[v.status]}`,
      actor_name: ADMIN_NAME,
      target_id: row.user_id || null,
      target_name: row.user_name || null,
      meta: { feedback_id: id, status: v.status, status_label: FEEDBACK_STATUSES[v.status], has_note: !!v.admin_note },
    });
    return json({
      ok: true,
      item: decorateFeedback(
        fresh || { ...row, status: v.status, admin_note: v.admin_note, updated_at: now, handled_at: handledAt },
      ),
    });
  }

  /* ------------------------------ 公告管理 ------------------------------ */
  if (path === "/admin/announcements") {
    const { page, pageSize, offset } = pageParams(body, 20);
    const where = [];
    const binds = [];
    const status = typeof body.status === "string" ? body.status.trim() : "";
    if (status === "draft" || status === "published") {
      where.push("status = ?");
      binds.push(status);
    }
    const q = typeof body.q === "string" ? body.q.trim().slice(0, 64) : "";
    if (q) {
      const like = likeArg(q);
      where.push("(title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\')");
      binds.push(like, like);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS c FROM announcements ${clause}`).bind(...binds).first();
    const rows = await env.DB.prepare(`SELECT * FROM announcements ${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset)
      .all();
    return json({
      items: (rows.results || []).map((r) => decorateAnnouncement(r, now)),
      total: totalRow ? Number(totalRow.c || 0) : 0,
      page,
      page_size: pageSize,
      now,
    });
  }

  if (path === "/admin/announcement/save") {
    const rawId = body.id;
    const id = rawId === undefined || rawId === null || rawId === "" ? 0 : Number(rawId);
    if (!Number.isInteger(id) || id < 0) throw new HttpError(400, "公告 ID 不合法", "BAD_ANNOUNCEMENT");
    let existing = null;
    if (id > 0) {
      existing = await env.DB.prepare("SELECT * FROM announcements WHERE id = ?").bind(id).first();
      if (!existing) throw new HttpError(404, "公告不存在", "ANNOUNCEMENT_NOT_FOUND");
    }
    const normalized = normalizeAnnouncement(body);
    if (!normalized.ok) {
      await recordEvent(env, {
        ...meta,
        kind: "admin.announcement.save",
        result: "fail",
        reason: normalized.code,
        actor_name: ADMIN_NAME,
        meta: { announcement_id: id || null, action: id > 0 ? "update" : "create" },
      });
      throw new HttpError(400, normalized.error, normalized.code);
    }
    const v = normalized.value;
    const publishedAt =
      v.status === "published"
        ? existing && existing.status === "published" && Number(existing.published_at) > 0
          ? Number(existing.published_at)
          : now
        : existing
          ? Number(existing.published_at) || 0
          : 0;
    let savedId = id;
    if (id > 0) {
      await env.DB.prepare(
        "UPDATE announcements SET title = ?, body = ?, pinned = ?, status = ?, published_at = ?, expires_at = ?, updated_at = ? WHERE id = ?",
      )
        .bind(v.title, v.body, v.pinned, v.status, publishedAt, v.expires_at, now, id)
        .run();
    } else {
      const res = await env.DB.prepare(
        `INSERT INTO announcements (title, body, pinned, status, published_at, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(v.title, v.body, v.pinned, v.status, publishedAt, v.expires_at, now, now)
        .run();
      savedId = Number(res && res.meta && res.meta.last_row_id) || 0;
    }
    const fresh = savedId
      ? await env.DB.prepare("SELECT * FROM announcements WHERE id = ?").bind(savedId).first()
      : null;
    const item = decorateAnnouncement(
      fresh || {
        id: savedId,
        title: v.title,
        body: v.body,
        pinned: v.pinned,
        status: v.status,
        published_at: publishedAt,
        expires_at: v.expires_at,
        created_at: existing ? existing.created_at : now,
        updated_at: now,
      },
      now,
    );
    await recordEvent(env, {
      ...meta,
      kind: "admin.announcement.save",
      result: "ok",
      reason: v.title.slice(0, 120),
      actor_name: ADMIN_NAME,
      meta: {
        announcement_id: savedId,
        action: id > 0 ? "update" : "create",
        status: v.status,
        pinned: !!v.pinned,
        expires_at: v.expires_at,
      },
    });
    return json({ ok: true, item });
  }

  if (path === "/admin/announcement/delete") {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "缺少公告 ID", "BAD_ANNOUNCEMENT");
    const row = await env.DB.prepare("SELECT * FROM announcements WHERE id = ?").bind(id).first();
    if (!row) throw new HttpError(404, "公告不存在", "ANNOUNCEMENT_NOT_FOUND");
    await env.DB.prepare("DELETE FROM announcements WHERE id = ?").bind(id).run();
    await recordEvent(env, {
      ...meta,
      kind: "admin.announcement.delete",
      result: "ok",
      reason: String(row.title || "").slice(0, 120),
      actor_name: ADMIN_NAME,
      meta: { announcement_id: id, status: row.status || "draft", pinned: !!row.pinned },
    });
    return json({ ok: true });
  }

  throw new HttpError(404, "接口不存在", "NOTFOUND");
}
