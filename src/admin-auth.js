/**
 * 管理后台鉴权：单一环境变量 ADMIN_KEY（≥128 位强度，由部署生成 256 bit 随机量）
 * 换取短时管理会话（HMAC-SHA256 派生、默认 12 小时），不建管理员账号表。
 * 见 docs/adr/0002-admin-auth-env-key.md。
 */

const encoder = new TextEncoder();
export const ADMIN_SESSION_TTL = 12 * 3600 * 1000;

export function b64urlEncode(input) {
  const bytes = typeof input === "string" ? encoder.encode(input) : new Uint8Array(input);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function b64urlDecode(str) {
  const bin = atob(String(str).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return new Uint8Array(sig);
}

function constantTimeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

/** 常量时间比较管理员密钥：先各自 SHA-256 再等长比较，避免提前返回泄露长度/前缀。 */
export async function adminKeyMatches(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string" || !expected || !provided) return false;
  const a = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(provided)));
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(expected)));
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function signAdminSession(secret, ttlMs = ADMIN_SESSION_TTL, now = Date.now()) {
  const nonce = new Uint8Array(12);
  crypto.getRandomValues(nonce);
  const payload = b64urlEncode(JSON.stringify({ iat: now, exp: now + ttlMs, n: b64urlEncode(nonce) }));
  const sig = b64urlEncode(await hmac(secret, payload));
  return { token: `${payload}.${sig}`, expires_at: now + ttlMs };
}

export async function verifyAdminSession(secret, token, now = Date.now()) {
  if (!secret) return { ok: false, reason: "not_configured" };
  if (typeof token !== "string" || !token) return { ok: false, reason: "missing" };
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, reason: "malformed" };
  const [payload, sig] = parts;
  const expected = b64urlEncode(await hmac(secret, payload));
  if (!constantTimeEqualStr(sig, expected)) return { ok: false, reason: "bad_signature" };
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (!data || !Number.isFinite(data.exp)) return { ok: false, reason: "malformed" };
  if (data.exp <= now) return { ok: false, reason: "expired", expires_at: data.exp };
  return { ok: true, expires_at: data.exp, issued_at: data.iat || 0 };
}

/** 从请求头取管理会话令牌：优先 Authorization: Bearer <token>。 */
export function getAdminToken(request) {
  const auth = (request && request.headers && request.headers.get("authorization")) || "";
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  if (m) return m[1].trim();
  const x = request && request.headers && request.headers.get("x-admin-token");
  return x ? String(x).trim() : "";
}
