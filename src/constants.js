/** Room tiers replicated from card.ffobb.top /api/rooms. */
export const ROOMS = [
  { id: "novice", name: "初级场", icon: "🌱", base: 100, cap: 10000, minBeans: 0, wild: false, desc: "底分 100 · 封顶 1 万" },
  { id: "mid", name: "中级场", icon: "🌿", base: 1000, cap: 480000, minBeans: 10000, wild: false, desc: "底分 1000 · 封顶 48 万" },
  { id: "high", name: "高级场", icon: "🌳", base: 10000, cap: 1000000, minBeans: 100000, wild: false, desc: "底分 1 万 · 封顶 100 万" },
  { id: "wild", name: "癞子场", icon: "🃏", base: 1000, cap: 10000, minBeans: 10000, wild: true, desc: "底分 1000 · 癞子系数 0.25 · 封顶 1 万" },
];

export function roomConfig(id) {
  return ROOMS.find((r) => r.id === id) || ROOMS[0];
}

export const CARD_GAMES = ["ddz", "ddz4", "2v2", "pdk", "gd"];
export const CASUAL_GAMES = ["c24", "gomoku", "xiangqi", "banqi", "junqi", "junqi_std", "go", "chess", "fly", "mahjong"];

export const GAME_NAMES = {
  ddz: "斗地主",
  ddz4: "四人斗地主",
  "2v2": "2V2组队",
  pdk: "跑得快",
  gd: "掼蛋",
  c24: "24点",
  gomoku: "五子棋",
  xiangqi: "中国象棋",
  banqi: "象棋翻棋",
  junqi: "军棋暗棋",
  junqi_std: "军棋经典",
  go: "围棋",
  chess: "国际象棋",
  fly: "飞行棋",
  mahjong: "四川麻将",
};

export function seatsForGame(game, playerCount) {
  if (["ddz4", "2v2", "gd"].includes(game)) return 4;
  if (game === "ddz" || game === "pdk") return 3;
  if (["gomoku", "xiangqi", "banqi", "junqi", "junqi_std", "go", "chess"].includes(game)) return 2;
  if (game === "fly" || game === "mahjong" || game === "c24") return playerCount === 2 ? 2 : 4;
  return 2;
}

/** Coarse rank buckets used by leaderboard rows. */
export const RANKS = [
  { name: "青铜", color: "#c98d5a", min: -Infinity },
  { name: "白银", color: "#c8d2dc", min: 8000 },
  { name: "黄金", color: "#e7b95a", min: 30000 },
  { name: "铂金", color: "#8fd7ff", min: 80000 },
  { name: "钻石", color: "#9bb8ff", min: 200000 },
  { name: "王者", color: "#ff8b6b", min: 500000 },
];

export function rankForBeans(beans) {
  let rank = RANKS[0];
  for (const r of RANKS) if (beans >= r.min) rank = r;
  return { name: rank.name, color: rank.color };
}

export function seasonInfo(now = Date.now()) {
  const d = new Date(now + 8 * 3600 * 1000);
  const year = d.getUTCFullYear();
  const quarter = Math.floor(d.getUTCMonth() / 3) + 1;
  const quarterEndMonth = quarter * 3; // 3, 6, 9, 12 (1-based)
  const endMs = Date.UTC(year, quarterEndMonth, 1) - 8 * 3600 * 1000;
  return {
    key: `${year}Q${quarter}`,
    label: `${year} 第 ${quarter} 赛季`,
    endsAt: endMs,
    daysLeft: Math.max(0, Math.ceil((endMs - now) / 86400000)),
  };
}

export const VALID_NAME_RE = /^[\u4e00-\u9fa5A-Za-z0-9_]{2,16}$/u;
export const VALID_ROOM_RE = /^[A-Za-z0-9_-]{1,24}$/;
export const VALID_PRESENCE_RE = /^[A-Za-z0-9_-]{6,40}$/;
