/**
 * 顶层页面切换 showScreen（大厅/牌桌/24点/联机/自定义/自建房大厅）。
 */
import { stopHallPolling, startHallPolling } from "./hall.js";
import { SCREENS } from "./dom-cache.js";

export function showScreen(e) {
  for (let [t, u] of Object.entries(SCREENS))
    u.classList.toggle("active", t === e);
  e === "hall" ? startHallPolling() : stopHallPolling();
}
