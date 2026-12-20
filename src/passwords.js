/**
 * 密码哈希（PBKDF2-SHA256）：供玩家注册/登录与管理员重置密码共用。
 */
const encoder = new TextEncoder();

export function toB64(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromB64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function hashPassword(pass, saltB64, iterations = 60000) {
  const salt = fromB64(saltB64);
  const key = await crypto.subtle.importKey("raw", encoder.encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    256,
  );
  return toB64(bits);
}

export async function makePasswordHash(pass) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const saltB64 = toB64(salt);
  const hash = await hashPassword(pass, saltB64);
  return `pbkdf2$60000$${saltB64}$${hash}`;
}

export async function verifyPassword(pass, stored) {
  const [scheme, iters, saltB64, expected] = String(stored || "").split("$");
  if (scheme !== "pbkdf2" || !saltB64 || !expected) return false;
  const actual = await hashPassword(pass, saltB64, Number(iters) || 60000);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
