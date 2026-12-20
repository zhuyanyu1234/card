/**
 * REST 请求封装（超时/错误码）、会话读取/保存/恢复与 /auth/me 校验。
 */
import { roomState } from "./table-core.js";
import { refreshAccountBeans, renderAuthState } from "./auth.js";
import { getDeviceId, computeFingerprint, fpCache } from "./identity.js";

export function makeTimeoutSignal(e) {
  if (typeof AbortSignal < "u" && typeof AbortSignal.timeout == "function")
    return { signal: AbortSignal.timeout(e), done: () => {} };
  let t = new AbortController(),
    u = setTimeout(() => t.abort(), e);
  return { signal: t.signal, done: () => clearTimeout(u) };
}

export function isAbortError(e) {
  return !!e && (e.name === "AbortError" || e.name === "TimeoutError");
}

export async function apiRequest(e, t) {
  let u = makeTimeoutSignal(12e3),
    n,
    payload = t && typeof t === "object" ? t : {};
  // 每条业务请求统一附带设备号与浏览器指纹，供服务端事件记录使用（仅辅助识别）。
  try {
    let dev = getDeviceId(),
      fp = fpCache || (await computeFingerprint().catch(() => ""));
    payload = { ...payload, ...(dev ? { dev } : {}), ...(fp ? { fp } : {}) };
  } catch {}
  try {
    n = await fetch("/api" + e, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: u.signal,
    });
  } catch (i) {
    throw isAbortError(i)
      ? Object.assign(
          new Error("\u7F51\u7EDC\u8D85\u65F6\uFF0C\u8BF7\u91CD\u8BD5"),
          { code: "TIMEOUT" },
        )
      : Object.assign(
          new Error(
            "\u7F51\u7EDC\u5F02\u5E38\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC\u540E\u91CD\u8BD5",
          ),
          { code: "NETWORK" },
        );
  } finally {
    u.done();
  }
  let a = await n.json().catch(() => ({}));
  if (!n.ok) {
    let i = Object.assign(new Error(a.error || "\u8BF7\u6C42\u5931\u8D25"), {
      code: a.code,
      status: n.status,
    });
    throw i;
  }
  return a;
}

export function loadSession() {
  try {
    let e = sessionStorage.getItem("ddz_session");
    if (e) return JSON.parse(e) || null;
    let t = localStorage.getItem("ddz_session");
    if (!t) return null;
    let u = JSON.parse(t);
    return u
      ? (u.remember ||
          (sessionStorage.setItem("ddz_session", t),
          localStorage.removeItem("ddz_session")),
        u)
      : null;
  } catch {
    return null;
  }
}

export function saveSession(e) {
  try {
    if (e) {
      let t = JSON.stringify(e);
      (sessionStorage.setItem("ddz_session", t),
        e.remember
          ? localStorage.setItem("ddz_session", t)
          : localStorage.removeItem("ddz_session"));
    } else
      (sessionStorage.removeItem("ddz_session"),
        localStorage.removeItem("ddz_session"));
  } catch {}
  roomState.session = e;
}

export async function restoreSession() {
  let e = loadSession();
  if (((roomState.session = e), !e)) {
    renderAuthState();
    return;
  }
  try {
    let t = await apiRequest("/auth/me", { token: e.token }),
      u = loadSession();
    if (!u || u.token !== e.token) return;
    ((roomState.session = { ...e, name: t.name, nick: t.nick || t.name }),
      saveSession(roomState.session),
      await refreshAccountBeans(),
      renderAuthState());
  } catch (t) {
    if (t.code === "NOAUTH") {
      let u = loadSession();
      u && u.token === e.token && saveSession(null);
    }
    renderAuthState();
  }
}
