/**
 * Durable Object 状态快照工具。
 * 把对局引擎与房间数据转换成可写入 Durable Object storage 的纯 JSON 结构，
 * 再把 Map / Set 与引擎原型恢复回来，使对象被回收后仍可继续对局。
 */
import { createCardEngine } from "./games/other.js";
import { CasualGame } from "./games/casual.js";
import { MahjongGame } from "./games/mahjong.js";

export const SNAPSHOT_VERSION = 1;
const TYPE_KEY = "__ddzSnapshotType";

/** 递归编码：Map / Set 转成带标记的普通对象，去掉函数与 undefined。 */
export function encodeValue(value) {
  if (value instanceof Map) {
    return {
      [TYPE_KEY]: "Map",
      entries: [...value.entries()].map(([k, v]) => [encodeValue(k), encodeValue(v)]),
    };
  }
  if (value instanceof Set) {
    return { [TYPE_KEY]: "Set", values: [...value.values()].map((v) => encodeValue(v)) };
  }
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : encodeValue(item)));
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (val === undefined || typeof val === "function" || typeof val === "symbol") continue;
      out[key] = encodeValue(val);
    }
    return out;
  }
  if (typeof value === "number" && !Number.isFinite(value)) return null;
  return value;
}

/** 递归解码：恢复 Map / Set 实例。 */
export function decodeValue(value) {
  if (Array.isArray(value)) return value.map((item) => decodeValue(item));
  if (value && typeof value === "object") {
    const tag = value[TYPE_KEY];
    if (tag === "Map" && Array.isArray(value.entries)) {
      return new Map(value.entries.map(([k, v]) => [decodeValue(k), decodeValue(v)]));
    }
    if (tag === "Set" && Array.isArray(value.values)) {
      return new Set(value.values.map((v) => decodeValue(v)));
    }
    const out = {};
    for (const [key, val] of Object.entries(value)) out[key] = decodeValue(val);
    return out;
  }
  return value;
}

/** 棋牌引擎快照（斗地主 / 跑得快 / 四人斗地主 / 2V2 / 掼蛋）。 */
export function snapshotCardEngine(engine) {
  if (!engine) return null;
  return { game: engine.gameType || "ddz", data: encodeValue(engine) };
}

/** 从快照恢复棋牌引擎；失败返回 null，由调用方回退到大厅状态。 */
export function restoreCardEngine(snap, opts = {}) {
  if (!snap || !snap.data) return null;
  try {
    const engine = createCardEngine(snap.game || opts.game || "ddz", opts);
    const data = decodeValue(snap.data);
    if (!data || typeof data !== "object") return null;
    Object.assign(engine, data);
    return engine;
  } catch (err) {
    console.error("restoreCardEngine failed", err);
    return null;
  }
}

/** 休闲玩法引擎快照（含 MahjongGame 实例与 24 点的 Map / Set）。 */
export function snapshotCasualEngine(engine) {
  if (!engine) return null;
  const data = encodeValue(engine);
  // mj 与 mahjong 指向同一实例，只存一份，恢复时重建别名。
  if (engine.game === "mahjong" && data && typeof data === "object") delete data.mj;
  return { game: engine.game, data };
}

/** 从快照恢复休闲引擎；mahjong 需还原嵌套实例原型。 */
export function restoreCasualEngine(snap, game, players, opts = {}) {
  if (!snap || !snap.data) return null;
  try {
    const engine = new CasualGame(snap.game || game, players, opts);
    const data = decodeValue(snap.data);
    if (!data || typeof data !== "object") return null;
    Object.assign(engine, data);
    if (engine.game === "mahjong" && engine.mahjong) {
      Object.setPrototypeOf(engine.mahjong, MahjongGame.prototype);
      engine.mj = engine.mahjong;
    }
    return engine;
  } catch (err) {
    console.error("restoreCasualEngine failed", err);
    return null;
  }
}
