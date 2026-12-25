/**
 * 人机验证（Cap）服务端校验与启动凭据。
 *
 * - 前端启动门禁在 Cap widget 解出 token 后调用 POST /api/captcha/verify；
 * - Worker 使用环境变量 CAP_SECRET 请求 Cap 独立服务的 siteverify 校验令牌；
 * - 校验通过后签发短期 HMAC HttpOnly Cookie，作为 /api/* 与 WebSocket 的访问凭据；
 * - 本地开发可在 .dev.vars 设置 CAP_DEV_BYPASS=1（仅未配置 CAP_SECRET 时生效）。
 */

export const CAP_SITE_KEY = "47be8fcbf1";
export const CAP_VERIFY_URL = `https://cap.zhuyanyu.dpdns.org/${CAP_SITE_KEY}/siteverify`;
export const CAP_PASS_COOKIE = "pc_human_pass";
export const CAP_PASS_TTL_MS = 24 * 60 * 60 * 1000;
export const CAP_VERIFY_TIMEOUT_MS = 10 * 1000;
const CAP_TOKEN_MAX_LENGTH = 4096;
const encoder = new TextEncoder();

function ensureBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export function getCapSecret(env) {
  return env && typeof env.CAP_SECRET === "string" ? env.CAP_SECRET.trim() : "";
}

export function normalizeCapToken(token) {
  if (typeof token !== "string") return "";
  const value = token.trim();
  if (!value || value.length > CAP_TOKEN_MAX_LENGTH) return "";
  if (!/^[\x21-\x7e]+$/.test(value)) return "";
  return value;
}

/**
 * 校验 Cap token。返回 { ok, status?, code?, error?, devBypass? }，
 * 永不包含 secret 或 token 内容。
 */
export async function verifyCapToken(env, token, { fetchImpl = fetch, timeoutMs = CAP_VERIFY_TIMEOUT_MS } = {}) {
  const response = normalizeCapToken(token);
  if (!response) {
    return { ok: false, status: 400, code: "CAP_TOKEN_MISSING", error: "缺少人机验证令牌，请重试" };
  }
  const secret = getCapSecret(env);
  if (!secret) {
    if (env && env.CAP_DEV_BYPASS === "1") return { ok: true, devBypass: true };
    return { ok: false, status: 503, code: "CAP_NOT_CONFIGURED", error: "人机验证服务暂不可用，请稍后重试" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(CAP_VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret, response }),
      signal: controller.signal,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {}
    if (res.ok && data && data.success === true) return { ok: true };

    const upstreamError = data && typeof data.error === "string" ? data.error : "";
    if (/invalid site key or secret/i.test(upstreamError)) {
      return { ok: false, status: 503, code: "CAP_CONFIG", error: "人机验证服务暂不可用，请稍后重试" };
    }
    if (/missing required parameters|token not found|token expired|action mismatch/i.test(upstreamError)) {
      return { ok: false, status: 403, code: "CAP_REJECTED", error: "人机验证未通过，请重新验证" };
    }
    if (res.status === 429) {
      return { ok: false, status: 503, code: "CAP_RATE_LIMITED", error: "验证请求过于频繁，请稍后重试" };
    }
    return { ok: false, status: 502, code: "CAP_UPSTREAM", error: "验证服务暂时不可用，请稍后重试" };
  } catch (err) {
    if (err && err.name === "AbortError") {
      return { ok: false, status: 504, code: "CAP_UPSTREAM", error: "验证服务超时，请重试" };
    }
    return { ok: false, status: 502, code: "CAP_UPSTREAM", error: "验证服务暂时不可用，请稍后重试" };
  } finally {
    clearTimeout(timer);
  }
}

async function hmacSign(secret, data) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return ensureBase64Url(new Uint8Array(signature));
}

async function hmacVerify(secret, data, signature) {
  const bytes = decodeBase64Url(signature);
  if (!bytes) return false;
  try {
    const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("HMAC", key, bytes, encoder.encode(data));
  } catch {
    return false;
  }
}

export async function issuePassToken(secret, now = Date.now(), ttlMs = CAP_PASS_TTL_MS) {
  if (!secret) return "";
  const exp = now + ttlMs;
  const nonce = new Uint8Array(12);
  crypto.getRandomValues(nonce);
  const payload = `${exp}.${ensureBase64Url(nonce)}`;
  const signature = await hmacSign(secret, `pc-cap-pass:${payload}`);
  return `${payload}.${signature}`;
}

export async function verifyPassToken(secret, token, now = Date.now()) {
  if (!secret || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const exp = Number(parts[0]);
  if (!Number.isFinite(exp) || exp <= now) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(parts[1])) return false;
  return hmacVerify(secret, `pc-cap-pass:${parts[0]}.${parts[1]}`, parts[2]);
}

export function readCookie(header, name) {
  if (typeof header !== "string" || !header) return "";
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const raw = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return "";
}

export function buildPassCookie(token, { secure = true, maxAge = Math.floor(CAP_PASS_TTL_MS / 1000) } = {}) {
  const parts = [
    `${CAP_PASS_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

/** 请求是否已携带有效的人机验证通过凭据（CAP_DEV_BYPASS 仅用于本地开发）。 */
export async function isHumanVerified(request, env, now = Date.now()) {
  if (env && env.CAP_DEV_BYPASS === "1" && !getCapSecret(env)) return true;
  const secret = getCapSecret(env);
  if (!secret) return false;
  const token = readCookie(request.headers.get("cookie"), CAP_PASS_COOKIE);
  if (!token) return false;
  return verifyPassToken(secret, token, now);
}
