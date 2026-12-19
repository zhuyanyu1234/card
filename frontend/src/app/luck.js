/**
 * 手牌牌力估算与历史牌力统计（localStorage）。
 */
import { roomState } from "./table-core.js";
import { cardPower } from "../core/cards.js";
import { storage } from "./dom-cache.js";

export function estimateHandStrength(e) {
  if (!e || !e.length) return 0;
  let t = 0,
    u = 0,
    n = /* @__PURE__ */ new Map();
  for (let i of e) {
    let l = ((i % 54) + 54) % 54;
    if (l === 52) {
      ((t += 4), u++);
      continue;
    }
    if (l === 53) {
      ((t += 5), u++);
      continue;
    }
    let s = Math.floor(l / 4);
    (n.set(s, (n.get(s) || 0) + 1),
      s === 12
        ? (t += 3.5)
        : s === 11
          ? (t += 2)
          : s === 10
            ? (t += 1)
            : s === 9 && (t += 0.5));
  }
  u === 2 && (t += 12);
  for (let i of n.values()) i === 4 && (t += 6);
  let a = roomState.view && roomState.view.wildValue;
  if (a != null) for (let i of e) cardPower(i) === a && (t += 3.5);
  return Math.max(0, Math.min(99, Math.round(t * 3.2)));
}

export function loadLuckData() {
  try {
    return JSON.parse(storage.get("ddz_luck")) || { str: [], flags: [] };
  } catch {
    return { str: [], flags: [] };
  }
}

export function pushLuckData(e, t) {
  let u = loadLuckData();
  for (
    u.str.push(e),
      u.flags = Array.isArray(u.flags) ? u.flags : [],
      u.flags.push(t ? 1 : 0);
    u.str.length > 50;
  )
    (u.str.shift(), u.flags.length > 50 && u.flags.shift());
  storage.set("ddz_luck", JSON.stringify(u));
}
