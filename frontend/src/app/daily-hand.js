/**
 * 大厅首屏「今日手牌」：按 设备号 + 北京日期 确定性生成每日牌扇。
 * 同一设备同一天固定不变，不同设备/不同日期各不相同；纯函数，无 DOM/存储依赖。
 */
export const DAILY_HAND_SLOTS = 5;

/** 北京时间（UTC+8）的日期串，作为每日切换点。 */
export function beijingDayKey(now = Date.now()) {
  return new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/** FNV-1a 32 位哈希，把种子串压成 PRNG 初始状态。 */
export function hashSeed(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = [
  { s: "♠", red: false },
  { s: "♥", red: true },
  { s: "♣", red: false },
  { s: "♦", red: true },
];
const RANK_ORDER = { A: 14, K: 13, Q: 12, J: 11, "10": 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2 };

/**
 * 依据种子生成 5 张牌：普通牌 0~1 张王（20% 概率），同局不重复，按点数从小到大排列、王固定在最后。
 * @returns Array<{ rank: string, suit: string, red: boolean, joker: boolean, big?: boolean }>
 */
export function pickDailyCards(seed) {
  const rnd = mulberry32(hashSeed(seed));
  const used = new Set();
  const cards = [];
  const hasJoker = rnd() < 0.2;
  const normalCount = DAILY_HAND_SLOTS - (hasJoker ? 1 : 0);
  let guard = 0;
  while (cards.length < normalCount && guard++ < 200) {
    const rank = RANKS[Math.floor(rnd() * RANKS.length)];
    const suit = SUITS[Math.floor(rnd() * SUITS.length)];
    const key = rank + suit.s;
    if (used.has(key)) continue;
    used.add(key);
    cards.push({ rank, suit: suit.s, red: suit.red, joker: false });
  }
  if (hasJoker) {
    const big = rnd() < 0.5;
    cards.push({ rank: big ? "大" : "小", suit: "", red: false, joker: true, big });
  }
  cards.sort(
    (x, y) =>
      (x.joker ? 99 : RANK_ORDER[x.rank]) - (y.joker ? 99 : RANK_ORDER[y.rank]),
  );
  return cards;
}

const CROWN_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M3 8.5l3.6 3L12 5l5.4 6.5 3.6-3-1.6 9H4.6z"/><path d="M6 20.5h12"/></svg>';

/** 生成单张牌的 HTML（复用大厅牌扇的 card__corner / card__center 结构与 c1~c5 槽位）。 */
export function dailyHandCardHtml(card, slot) {
  const slotCls = slot < 4 ? ` c${slot + 1}` : " c5";
  if (card.joker) {
    const label = card.big ? "大" : "小";
    return `<div class="pcard joker${card.big ? " red" : ""}${slotCls}"><span class="card__corner">${label}</span><span class="card__center">${CROWN_SVG}</span><span class="card__corner card__corner--br">${label}</span></div>`;
  }
  return `<div class="pcard${card.red ? " red" : ""}${slotCls}"><span class="card__corner">${card.rank}<i>${card.suit}</i></span><span class="card__center">${card.suit}</span><span class="card__corner card__corner--br">${card.rank}<i>${card.suit}</i></span></div>`;
}

/** 把今日手牌渲染进牌扇容器（保持 fan-chip 等兄弟元素不动）。 */
export function renderDailyHand(container, seed) {
  if (!container) return;
  const cards = pickDailyCards(seed);
  container.innerHTML = cards.map(dailyHandCardHtml).join("");
}
