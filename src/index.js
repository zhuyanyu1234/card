import { handleApi } from "./api.js";
import { errorResponse, json } from "./http.js";
import { RoomDO } from "./room.js";
import { CasualDO } from "./casual.js";

export { RoomDO, CasualDO };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/room/") && url.pathname.endsWith("/ws")) {
        const id = decodeURIComponent(url.pathname.split("/")[3] || "room");
        return env.ROOM.get(env.ROOM.idFromName(id)).fetch(request);
      }
      if (url.pathname.startsWith("/api/casual/") && url.pathname.endsWith("/ws")) {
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
      if (url.pathname.startsWith("/api/")) return errorResponse(err);
      console.error("fetch error", err && err.stack ? err.stack : err);
      return new Response("Internal Server Error", { status: 500 });
    }
  },
};
