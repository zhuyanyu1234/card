/**
 * 后台规则（纯函数，便于单测）：处置原因校验、封禁时长换算、改豆计算、
 * 临时密码生成、封禁判断与提示文案。与 Worker/D1 解耦。
 */

export const MAX_BEANS = 1_000_000_000;
/** 永久封禁的到期时间占位（9999-12-31 23:59:59 UTC），保证 banned_until > now 恒成立。 */
export const PERMANENT_UNTIL = 253402300799000;

export const BAN_PRESETS = {
  "1d": { label: "1 天", ms: 1 * 24 * 3600 * 1000 },
  "7d": { label: "7 天", ms: 7 * 24 * 3600 * 1000 },
  "30d": { label: "30 天", ms: 30 * 24 * 3600 * 1000 },
  "365d": { label: "365 天", ms: 365 * 24 * 3600 * 1000 },
  permanent: { label: "永久", ms: null },
};

const TEMP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

export function normalizeReason(reason, { min = 2, max = 200 } = {}) {
  const value = typeof reason === "string" ? reason.trim() : "";
  if (value.length < min) return { ok: false, error: `请填写处置原因（至少 ${min} 个字）`, code: "BAD_REASON" };
  if (value.length > max) return { ok: false, error: `处置原因不能超过 ${max} 个字`, code: "BAD_REASON" };
  return { ok: true, value };
}

export function computeBanUntil(duration, now = Date.now()) {
  if (duration === "permanent") return { ok: true, until: PERMANENT_UNTIL, label: "永久" };
  const preset = BAN_PRESETS[duration];
  if (!preset || !preset.ms) return { ok: false, error: "封禁时长不合法", code: "BAD_DURATION" };
  return { ok: true, until: now + preset.ms, label: preset.label };
}

export function computeBeansEdit(current, mode, amount) {
  const before = Number(current);
  const amt = Number(amount);
  if (!Number.isFinite(before) || before < 0) return { ok: false, error: "账号欢乐豆数据异常", code: "BAD_DATA" };
  if (!Number.isInteger(amt)) return { ok: false, error: "欢乐豆数量必须是整数", code: "BAD_AMOUNT" };
  if (mode !== "set" && mode !== "delta") return { ok: false, error: "改豆方式只能是设为或增减", code: "BAD_MODE" };
  if (Math.abs(amt) > MAX_BEANS) return { ok: false, error: "欢乐豆数量超出范围", code: "BAD_AMOUNT" };
  const after = mode === "set" ? amt : before + amt;
  if (after < 0) return { ok: false, error: "扣减后欢乐豆不能小于 0", code: "BAD_AMOUNT" };
  if (after > MAX_BEANS) return { ok: false, error: `欢乐豆不能超过 ${MAX_BEANS.toLocaleString("en-US")}`, code: "BAD_AMOUNT" };
  return { ok: true, before, after, mode, amount: amt };
}

export function isValidNewPassword(pass) {
  return typeof pass === "string" && pass.length >= 6 && pass.length <= 64;
}

export function generateTempPassword(len = 12) {
  const n = Math.max(8, Math.min(32, Number(len) || 12));
  const out = [];
  const buf = new Uint8Array(n * 2);
  crypto.getRandomValues(buf);
  // 拒绝采样避免取模偏差
  let i = 0;
  while (out.length < n) {
    if (i >= buf.length) {
      crypto.getRandomValues(buf);
      i = 0;
    }
    const v = buf[i++];
    if (v >= 256 - (256 % TEMP_ALPHABET.length)) continue;
    out.push(TEMP_ALPHABET[v % TEMP_ALPHABET.length]);
  }
  return out.join("");
}

export function isBanned(user, now = Date.now()) {
  return !!user && Number(user.banned_until || 0) > now;
}

export function formatBeijing(ts) {
  if (!ts) return "";
  return new Date(ts + 8 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ");
}

export function banInfo(user, now = Date.now()) {
  const until = Number(user && user.banned_until) || 0;
  const banned = until > now;
  return {
    banned,
    until: banned ? until : 0,
    permanent: banned && until >= PERMANENT_UNTIL,
    reason: banned ? String((user && user.ban_reason) || "") : "",
    banned_at: Number(user && user.banned_at) || 0,
  };
}

export function bannedMessage(user, now = Date.now()) {
  const info = banInfo(user, now);
  if (!info.banned) return "";
  const when = info.permanent ? "永久" : `至 ${formatBeijing(info.until)}（北京时间）`;
  return `账号已被封禁（${when}）${info.reason ? `：${info.reason}` : ""}`;
}
