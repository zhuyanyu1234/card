/**
 * 服务器列表、来源与 token 存取、服务器可达性缓存。
 */
export var SERVERS = [
    {
      id: "cf",
      name: "\u2601\uFE0F \u5B98\u65B9\u4E91\u670D",
      desc: "Cloudflare \u5168\u7403\u8282\u70B9\uFF08\u8D26\u53F7/\u8C46\u5B50\u603B\u8D26\uFF09",
      origin: "",
    },
  ],
  DEFAULT_SERVER_ID = "cf";

export function loadServerId() {
  try {
    let e = localStorage.getItem("ddz_server");
    if (e && SERVERS.some((t) => t.id === e)) return e;
  } catch {}
  return DEFAULT_SERVER_ID;
}

export function saveServerId(e) {
  try {
    localStorage.setItem("ddz_server", e);
  } catch {}
}

export function saveServerOrigin(e, t) {
  try {
    sessionStorage.setItem(`ddz_srv_origin_${e}`, t);
  } catch {}
}

export function isBuiltinServer(e) {
  return SERVERS.some((t) => t.id === e);
}

export function serverVerifyKey(e, t) {
  let u = "";
  try {
    u = new URL(t).host;
  } catch {
    return "";
  }
  return u ? `${e}@${u}` : "";
}

export function isServerVerified(e, t) {
  let u = serverVerifyKey(e, t);
  if (!u) return false;
  try {
    return sessionStorage.getItem(`ddz_srv_ok_${u}`) === "1";
  } catch {
    return false;
  }
}

export function markServerVerified(e, t) {
  let u = serverVerifyKey(e, t);
  if (u)
    try {
      sessionStorage.setItem(`ddz_srv_ok_${u}`, "1");
    } catch {}
}

export function getServerOrigin(e) {
  if (e === DEFAULT_SERVER_ID) return "";
  let t = SERVERS.find((u) => u.id === e);
  if (t) return String(t.origin || "").replace(/\/$/, "");
  try {
    let u = sessionStorage.getItem(`ddz_srv_origin_${e}`);
    if (u) return u.replace(/\/$/, "");
  } catch {}
  return "";
}

export function serverTokenKey(e, t) {
  return `ddz_token_${e === DEFAULT_SERVER_ID ? "" : `${e}_`}${t}`;
}
