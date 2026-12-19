/**
 * 随机房间号/字节、设备 ID、浏览器指纹计算与缓存。
 */
import { ROOM_CODE_ALPHABET } from "./dom-cache.js";

export function generateRoomCode(e = 8) {
  let t = randomBytes(e);
  return Array.from(
    t,
    (u) => ROOM_CODE_ALPHABET[u % ROOM_CODE_ALPHABET.length],
  ).join("");
}

export var RANDOM_CHUNK = 65536;

export function randomBytes(e) {
  let t = new Uint8Array(e);
  for (let u = 0; u < e; u += RANDOM_CHUNK)
    crypto.getRandomValues(t.subarray(u, Math.min(u + RANDOM_CHUNK, e)));
  return t;
}

export function randomFloats(e) {
  let t = new Float64Array(e),
    u = 16384,
    n = new Uint32Array(Math.min(e, u));
  for (let a = 0; a < e; a += u) {
    let i = Math.min(u, e - a),
      l = i === n.length ? n : n.subarray(0, i);
    crypto.getRandomValues(l);
    for (let s = 0; s < i; s++) t[a + s] = l[s] / 4294967296;
  }
  return t;
}

export function getDeviceId() {
  try {
    let e = localStorage.getItem("ddz_dev");
    if (e && /^[0-9a-f]{16,64}$/.test(e)) return e;
    let t = new Uint8Array(16);
    return (
      crypto.getRandomValues(t),
      (e = [...t].map((u) => u.toString(16).padStart(2, "0")).join("")),
      localStorage.setItem("ddz_dev", e),
      e
    );
  } catch {
    return "";
  }
}

export var fpCache = "",
  fpFailedAt = 0;

export function fnvHash(e) {
  let t = (u) => {
    let n = u >>> 0;
    for (let a = 0; a < e.length; a++)
      ((n ^= e.charCodeAt(a)), (n = Math.imul(n, 16777619) >>> 0));
    return n >>> 0;
  };
  return [2166136261, 16777619, 2654435769, 2246822507]
    .map((u) => t(u).toString(16).padStart(8, "0"))
    .join("");
}

export async function computeFingerprint() {
  if (fpCache) return fpCache;
  if (fpFailedAt && Date.now() - fpFailedAt < 6e4) return "";
  try {
    let e = () => {
        try {
          let n = document.createElement("canvas");
          ((n.width = 200), (n.height = 40));
          let a = n.getContext("2d");
          return (
            (a.textBaseline = "top"),
            (a.font = "16px Arial"),
            (a.fillStyle = "#f60"),
            a.fillRect(0, 0, 200, 40),
            (a.fillStyle = "#069"),
            a.fillText("ddz-fp", 2, 2),
            n.toDataURL()
          );
        } catch {
          return "";
        }
      },
      t = () => {
        try {
          let n = document.createElement("canvas").getContext("webgl");
          if (!n) return "";
          let a = n.getExtension("WEBGL_debug_renderer_info");
          return (
            n.getParameter(n.VERSION) +
            "|" +
            (a ? n.getParameter(a.UNMASKED_RENDERER_WEBGL) : "")
          );
        } catch {
          return "";
        }
      },
      u = [
        navigator.platform || "",
        navigator.hardwareConcurrency || 0,
        `${screen.width}x${screen.height}x${screen.colorDepth}x${devicePixelRatio || 1}`,
        (() => {
          try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
          } catch {
            return "";
          }
        })(),
        (navigator.languages || [navigator.language]).join(","),
        navigator.maxTouchPoints || 0,
        e(),
        t(),
      ].join("|");
    if (
      typeof crypto > "u" ||
      !crypto.subtle ||
      typeof crypto.subtle.digest != "function"
    )
      fpCache = fnvHash(u);
    else {
      let n = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(u),
      );
      fpCache = [...new Uint8Array(n)]
        .map((a) => a.toString(16).padStart(2, "0"))
        .join("")
        .slice(0, 32);
    }
    return fpCache;
  } catch {
    return ((fpFailedAt = Date.now()), "");
  }
}

computeFingerprint().catch(() => {});
