/**
 * 业务事件记录：同步写入 D1 `events` 表（只追加），写失败只记录错误日志、不影响主流程。
 *
 * 约定（见 GLOSSARY.md / docs/adr/0001）：
 *  - 每条事件都带来源信息：IP、UA、CF 国家/机房代码、Ray ID，以及客户端上报的设备号与浏览器指纹；
 *  - 密码、会话 token 及其哈希永不写入事件；meta 仅保留白名单式清理后的业务摘要。
 */

const META_BAD_KEY = /(^|[_-])(pass|password|pwd|token|secret|auth|cookie|session|hash|key)([_-]|$)/i;
const MAX_META_JSON = 4000;

function cleanStr(value, max) {
  if (value == null) return null;
  const s = String(value).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

function cleanId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function sanitizeValue(value, depth) {
  if (value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value.slice(0, 300);
  if (depth <= 0) return null;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitizeValue(v, depth - 1));
  if (typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).slice(0, 30)) {
      if (META_BAD_KEY.test(key)) continue;
      const v = sanitizeValue(value[key], depth - 1);
      if (v !== undefined) out[key.slice(0, 40)] = v;
    }
    return out;
  }
  return null;
}

export function sanitizeMeta(meta) {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return null;
  const raw = JSON.stringify(sanitizeValue(meta, 3));
  if (!raw || raw === "{}") return null;
  return raw.length > MAX_META_JSON ? raw.slice(0, MAX_META_JSON) : raw;
}

/** 从请求中提取来源信息（Cloudflare 边缘头；本地开发时可能为空）。 */
export function requestMeta(request) {
  try {
    const h = request.headers;
    const cf = request.cf || {};
    const ray = h.get("cf-ray") || "";
    let rayId = "";
    let colo = cf.colo || "";
    if (ray) {
      const i = ray.lastIndexOf("-");
      if (i > 0) {
        rayId = ray.slice(0, i);
        if (!colo) colo = ray.slice(i + 1);
      } else rayId = ray;
    }
    const xff = (h.get("x-forwarded-for") || "").split(",")[0].trim();
    const ip = h.get("cf-connecting-ip") || h.get("x-real-ip") || xff || null;
    const country = cf.country || h.get("cf-ipcountry") || "";
    return {
      ip: cleanStr(ip, 64),
      ua: cleanStr(h.get("user-agent"), 256),
      country: cleanStr(String(country).toUpperCase(), 8),
      colo: cleanStr(String(colo).toUpperCase(), 8),
      ray_id: cleanStr(rayId, 64),
    };
  } catch {
    return { ip: null, ua: null, country: null, colo: null, ray_id: null };
  }
}

/** 客户端上报的设备号与浏览器指纹（登录/注册及普通请求统一附带 dev / fp 字段）。 */
export function clientMeta(body) {
  return {
    device_id: cleanStr(body && body.dev, 64),
    fp: cleanStr(body && body.fp, 64),
  };
}

/** 同步写入一条事件；任何失败只打 console.error，不抛出。 */
export async function recordEvent(env, evt) {
  try {
    if (!env || !env.DB || !evt) return;
    const kind = String(evt.kind || "").slice(0, 64);
    if (!/^[a-z0-9_.]{1,64}$/.test(kind)) {
      console.error("event record skipped: bad kind", evt.kind);
      return;
    }
    const ts = Number.isFinite(evt.ts) ? Math.trunc(evt.ts) : Date.now();
    const result = evt.result === "fail" ? "fail" : "ok";
    await env.DB.prepare(
      `INSERT INTO events (ts, kind, result, reason, actor_id, actor_name, target_id, target_name, ip, ua, country, colo, ray_id, device_id, fp, meta)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        ts,
        kind,
        result,
        cleanStr(evt.reason, 120),
        cleanId(evt.actor_id),
        cleanStr(evt.actor_name, 32),
        cleanId(evt.target_id),
        cleanStr(evt.target_name, 32),
        cleanStr(evt.ip, 64),
        cleanStr(evt.ua, 256),
        cleanStr(evt.country, 8),
        cleanStr(evt.colo, 8),
        cleanStr(evt.ray_id, 64),
        cleanStr(evt.device_id, 64),
        cleanStr(evt.fp, 64),
        sanitizeMeta(evt.meta),
      )
      .run();
  } catch (err) {
    console.error("event record failed", err && err.message ? err.message : err);
  }
}
