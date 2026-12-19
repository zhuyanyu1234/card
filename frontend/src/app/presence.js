/**
 * 在线人数心跳（/presence/ping）与活跃窗口上报。
 */
import { storage, dom } from "./dom-cache.js";
import { makeTimeoutSignal } from "./api.js";
import { roomState } from "./table-core.js";

export var presenceId = storage.get("presence_id");

if (!presenceId || !/^[A-Za-z0-9_-]{6,40}$/.test(presenceId)) {
  let e = crypto.getRandomValues(new Uint8Array(12));
  ((presenceId = Array.from(e, (t) => t.toString(36))
    .join("")
    .slice(0, 20)),
    storage.set("presence_id", presenceId));
}

export async function pingPresence() {
  let e = makeTimeoutSignal(6e3);
  try {
    let t = await (
      await fetch("/api/presence/ping", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: presenceId,
          token: roomState.session ? roomState.session.token : void 0,
        }),
        signal: e.signal,
      })
    ).json();
    if (typeof t.online == "number" && dom.onlinePill) {
      dom.onlinePill.textContent = String(t.online);
      let u = document.getElementById("statOnline");
      u && (u.textContent = String(t.online));
    }
  } catch {
  } finally {
    e.done();
  }
}

pingPresence();

setInterval(() => {
  document.hidden || pingPresence();
}, 3e4);

document.addEventListener("visibilitychange", () => {
  document.hidden || pingPresence();
});
