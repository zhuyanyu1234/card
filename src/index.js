import { handleApi } from "./api.js";
import { HttpError, errorResponse, json } from "./http.js";
import { recordEvent, requestMeta } from "./events.js";
import { isHumanVerified } from "./captcha.js";
import { RoomDO } from "./room.js";
import { CasualDO } from "./casual.js";

export { RoomDO, CasualDO };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/room/") && url.pathname.endsWith("/ws")) {
        if (!(await isHumanVerified(request, env))) {
          return json({ error: "请先完成人机验证", code: "CAP_REQUIRED" }, 403);
        }
        const id = decodeURIComponent(url.pathname.split("/")[3] || "room");
        return env.ROOM.get(env.ROOM.idFromName(id)).fetch(request);
      }
      if (url.pathname.startsWith("/api/casual/") && url.pathname.endsWith("/ws")) {
        if (!(await isHumanVerified(request, env))) {
          return json({ error: "请先完成人机验证", code: "CAP_REQUIRED" }, 403);
        }
        const id = decodeURIComponent(url.pathname.split("/")[3] || "casual");
        return env.CASUAL.get(env.CASUAL.idFromName(id)).fetch(request);
      }
      if (url.pathname.startsWith("/api/")) {
        return await handleApi(request, env, ctx);
      }
      // Static assets are served by the Workers Assets binding.
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return json({ error: "静态资源绑定缺失", code: "NO_ASSETS" }, 500);
    } catch (err) {
      if (url.pathname.startsWith("/api/")) {
        try {
          const status = err instanceof HttpError ? err.status : 500;
          const code = (err && err.code) || "INTERNAL";
          const meta = requestMeta(request);
          const apiPath = url.pathname.replace(/^\/api/, "");
          const extra = (err && err.extra) || {};
          if (code === "NOAUTH") {
            await recordEvent(env, {
              ...meta,
              kind: "auth.denied",
              result: "fail",
              reason: extra.reason || "NOAUTH",
              target_name: null,
              meta: { path: apiPath, status },
            });
          } else if (code === "BANNED") {
            await recordEvent(env, {
              ...meta,
              kind: "auth.blocked",
              result: "fail",
              reason: "BANNED",
              actor_id: extra.actor_id,
              actor_name: extra.actor_name,
              meta: { path: apiPath, status, banned_until: extra.banned_until, ban_reason: extra.ban_reason },
            });
          }
          if (!(err instanceof HttpError) || status >= 500 || code === "NOTFOUND" || code === "METHOD") {
            await recordEvent(env, {
              ...meta,
              kind: "api.error",
              result: "fail",
              reason: code,
              meta: { path: apiPath, status },
            });
          }
        } catch {}
        return errorResponse(err);
      }
      console.error("fetch error", err && err.stack ? err.stack : err);
      return new Response("Internal Server Error", { status: 500 });
    }
  },
};
