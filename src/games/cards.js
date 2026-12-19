/**
 * Shared card model and combo evaluator.
 * Card ids follow the original client: value = floor(id/4)+3 (3..15 where 15 = 2),
 * id 52 = small joker (BJ), id 53 = big joker (RJ). Suit = id % 4 (♦ ♣ ♥ ♠).
 */
export const D = {
  INVALID: "invalid",
  SINGLE: "single",
  PAIR: "pair",
  TRIPLE: "triple",
  TRIPLE_ONE: "triple_one",
  TRIPLE_TWO: "triple_two",
  STRAIGHT: "straight",
  STRAIGHT_PAIR: "straight_pair",
  PLANE: "plane",
  PLANE_ONE: "plane_one",
  PLANE_TWO: "plane_two",
  FOUR_TWO: "four_two",
  FOUR_TWO_PAIR: "four_two_pair",
  BOMB: "bomb",
  ROCKET: "rocket",
};

export function rankOf(card) {
  const c = card % 54;
  if (c === 52) return 16;
  if (c === 53) return 17;
  return Math.floor(c / 4) + 3;
}

export function isRed(card) {
  const c = card % 54;
  return c < 52 && (c % 4 === 0 || c % 4 === 2);
}

export function cardLabel(card) {
  const names = { 11: "J", 12: "Q", 13: "K", 14: "A", 15: "2", 16: "小王", 17: "大王" };
  return names[rankOf(card)] || String(rankOf(card));
}

export function makeDeck(copies = 1) {
  const cards = [];
  for (let c = 0; c < copies; c++) for (let i = 0; i < 54; i++) cards.push(i + c * 54);
  return cards;
}

export function shuffle(array) {
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sortHand(cards) {
  return cards.slice().sort((a, b) => rankOf(a) - rankOf(b) || (a % 54) - (b % 54));
}

export function countRanks(cards) {
  const m = new Map();
  for (const c of cards) m.set(rankOf(c), (m.get(rankOf(c)) || 0) + 1);
  return m;
}

function consecutive(ranks) {
  for (let i = 1; i < ranks.length; i++) if (ranks[i] !== ranks[i - 1] + 1) return false;
  return true;
}

function runs(ranks) {
  const out = [];
  let cur = [];
  for (const r of ranks) {
    if (!cur.length || r === cur[cur.length - 1] + 1) cur.push(r);
    else {
      if (cur.length >= 2) out.push(cur);
      cur = [r];
    }
  }
  if (cur.length >= 2) out.push(cur);
  return out;
}

/**
 * Evaluate a list of card ids. `opts.longBomb` enables 4+ bombs (for multi-deck modes).
 * Returns {type, value, length}; INVALID when the cards do not form a legal combo.
 */
export function analyze(cards, opts = {}) {
  const invalid = { type: D.INVALID, value: 0, length: 0 };
  const n = cards.length;
  if (!n || new Set(cards).size !== n) return invalid;
  const count = countRanks(cards);
  const entries = [...count.entries()].sort((a, b) => a[0] - b[0]);
  const ranks = entries.map((e) => e[0]);
  const counts = entries.map((e) => e[1]);
  const maxCount = Math.max(...counts);
  const byCount = (c) => ranks.filter((r) => count.get(r) === c);

  if (n === 2 && count.get(16) === 1 && count.get(17) === 1) return { type: D.ROCKET, value: 100, length: 1 };
  if (n >= 4 && count.size === 1 && (n === 4 || opts.longBomb)) return { type: D.BOMB, value: ranks[0], length: n };
  if (n === 1) return { type: D.SINGLE, value: ranks[0], length: 1 };
  if (n === 2 && count.size === 1 && maxCount === 2) return { type: D.PAIR, value: ranks[0], length: 1 };
  if (n === 3 && count.size === 1 && maxCount === 3) return { type: D.TRIPLE, value: ranks[0], length: 1 };
  if (n === 4 && byCount(3).length === 1 && byCount(1).length === 1) return { type: D.TRIPLE_ONE, value: byCount(3)[0], length: 1 };
  if (n === 5 && byCount(3).length === 1 && byCount(2).length === 1 && byCount(2)[0] <= 15) {
    return { type: D.TRIPLE_TWO, value: byCount(3)[0], length: 1 };
  }
  const allOne = counts.every((c) => c === 1);
  const allTwo = counts.every((c) => c === 2);
  if (n >= 5 && allOne && consecutive(ranks) && ranks[ranks.length - 1] <= 14) {
    return { type: D.STRAIGHT, value: ranks[ranks.length - 1], length: n };
  }
  if (n >= 6 && n % 2 === 0 && allTwo && ranks.length >= 3 && consecutive(ranks) && ranks[ranks.length - 1] <= 14) {
    return { type: D.STRAIGHT_PAIR, value: ranks[ranks.length - 1], length: ranks.length };
  }
  const triples = ranks.filter((r) => count.get(r) === 3 && r <= 14).sort((a, b) => a - b);
  for (const run of runs(triples)) {
    const w = run.length;
    if (w < 2) continue;
    const base = w * 3;
    if (n === base) return { type: D.PLANE, value: run[w - 1], length: w };
    if (n === base + w || n === base + 2 * w) {
      const rest = new Map(count);
      for (const r of run) rest.set(r, rest.get(r) - 3);
      for (const [r, c] of [...rest]) if (c <= 0) rest.delete(r);
      const restCounts = [...rest.values()];
      const restRanks = [...rest.keys()];
      const total = restCounts.reduce((a, b) => a + b, 0);
      const singlesOk =
        n === base + w &&
        total === w &&
        restCounts.every((c) => c <= 2) &&
        !(rest.size === 2 && rest.get(16) === 1 && rest.get(17) === 1);
      const pairsOk =
        n === base + 2 * w &&
        total === 2 * w &&
        restCounts.length > 0 &&
        restCounts.every((c) => c === 2) &&
        !restRanks.some((r) => r >= 16);
      if (singlesOk) return { type: D.PLANE_ONE, value: run[w - 1], length: w };
      if (pairsOk) return { type: D.PLANE_TWO, value: run[w - 1], length: w };
    }
  }
  const quads = byCount(4);
  for (const q of quads) {
    const rest = new Map(count);
    rest.delete(q);
    const restCounts = [...rest.values()];
    const total = restCounts.reduce((a, b) => a + b, 0);
    const jokerPair = rest.size === 2 && rest.get(16) === 1 && rest.get(17) === 1;
    if (n === 6 && total === 2 && !jokerPair) return { type: D.FOUR_TWO, value: q, length: 1 };
    if (n === 8 && total === 4 && restCounts.length > 0 && restCounts.every((c) => c === 2) && ![...rest.keys()].some((r) => r >= 16)) {
      return { type: D.FOUR_TWO_PAIR, value: q, length: 1 };
    }
  }
  return invalid;
}

/** Can `candidate` be played on top of `previous`? `previous` may be null (free lead). */
export function beats(candidate, previous) {
  if (!candidate || candidate.type === D.INVALID) return false;
  if (!previous) return true;
  if (previous.type === D.INVALID) return true;
  if (previous.type === D.ROCKET) return false;
  if (candidate.type === D.ROCKET) return true;
  if (candidate.type === D.BOMB) {
    if (previous.type !== D.BOMB) return true;
    const a = Math.max(4, candidate.length || 4);
    const b = Math.max(4, previous.length || 4);
    if (a !== b) return a > b;
    return candidate.value > previous.value;
  }
  if (previous.type === D.BOMB) return false;
  if (candidate.type !== previous.type) return false;
  // In standard DDZ, single/pair/triple etc have length=1; straights compare card length.
  if ((candidate.length || 1) !== (previous.length || 1)) return false;
  return candidate.value > previous.value;
}

export function comboName(combo) {
  return {
    [D.SINGLE]: "单张",
    [D.PAIR]: "对子",
    [D.TRIPLE]: "三张",
    [D.TRIPLE_ONE]: "三带一",
    [D.TRIPLE_TWO]: "三带二",
    [D.STRAIGHT]: "顺子",
    [D.STRAIGHT_PAIR]: "连对",
    [D.PLANE]: "飞机",
    [D.PLANE_ONE]: "飞机带单",
    [D.PLANE_TWO]: "飞机带对",
    [D.FOUR_TWO]: "四带二",
    [D.FOUR_TWO_PAIR]: "四带两对",
    [D.BOMB]: "炸弹",
    [D.ROCKET]: "王炸",
  }[combo && combo.type] || "出牌";
}

/** Remove cards from hand by id; returns new hand or null when not owned. */
export function removeCards(hand, cards) {
  const pool = hand.slice();
  for (const c of cards) {
    const i = pool.indexOf(c % 54 === c ? c : c);
    if (i < 0) return null;
    pool.splice(i, 1);
  }
  return pool;
}

/** Does the hand contain a beating play? Used for "must beat" rules and simple hints. */
export function hasBeatingPlay(hand, previous, opts = {}) {
  if (!previous) return hand.length > 0;
  const groups = new Map();
  for (const c of hand) {
    const r = rankOf(c);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(c);
  }
  const tryPlay = (cards) => beats(analyze(cards, opts), previous);
  if (previous.type !== D.BOMB && previous.type !== D.ROCKET) {
    for (const [r, cs] of groups) {
      if (previous.type === D.SINGLE) {
        const c = cs.find((x) => rankOf(x) > previous.value);
        if (c != null) return true;
      } else if (previous.type === D.PAIR && cs.length >= 2 && r > previous.value) return true;
      else if (previous.type === D.TRIPLE && cs.length >= 3 && r > previous.value) return true;
    }
    if (previous.type === D.STRAIGHT || previous.type === D.STRAIGHT_PAIR) {
      const need = previous.length;
      const take = previous.type === D.STRAIGHT ? 1 : 2;
      const avail = [...groups.entries()]
        .filter(([r, cs]) => r >= 3 && r <= 14 && cs.length >= take)
        .map(([r]) => r)
        .sort((a, b) => a - b);
      for (let i = 0; i + need <= avail.length; i++) {
        const window = avail.slice(i, i + need);
        if (window[need - 1] > previous.value && consecutive(window)) {
          const cards = window.flatMap((r) => groups.get(r).slice(0, take));
          if (tryPlay(cards)) return true;
        }
      }
    }
  }
  for (const [r, cs] of groups) {
    if (cs.length >= 4) {
      if (previous.type !== D.BOMB || previous.type === D.BOMB) {
        if (tryPlay(cs.slice(0, Math.max(4, previous.type === D.BOMB ? previous.length : 4)))) return true;
      }
    }
  }
  if (previous.type !== D.ROCKET && groups.has(16) && groups.has(17)) return true;
  return false;
}

/** Generate a simple legal hint that beats `previous` (or leads with the lowest card). */
export function findHint(hand, previous, opts = {}) {
  if (!hand.length) return null;
  const groups = new Map();
  for (const c of hand) {
    const r = rankOf(c);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(c);
  }
  const sortedRanks = [...groups.keys()].sort((a, b) => a - b);
  const candidates = [];
  const push = (cards) => {
    const combo = analyze(cards, opts);
    if (beats(combo, previous)) candidates.push({ cards, combo });
  };
  if (!previous) {
    push([groups.get(sortedRanks[0])[0]]);
    return candidates[0] || { cards: [hand[0]], combo: analyze([hand[0]], opts) };
  }
  if (previous.type === D.SINGLE) {
    for (const r of sortedRanks) if (r > previous.value) { push([groups.get(r)[0]]); if (candidates.length) return candidates[0]; }
  } else if (previous.type === D.PAIR) {
    for (const r of sortedRanks) if (r > previous.value && groups.get(r).length >= 2) { push(groups.get(r).slice(0, 2)); if (candidates.length) return candidates[0]; }
  } else if (previous.type === D.TRIPLE) {
    for (const r of sortedRanks) if (r > previous.value && groups.get(r).length >= 3) { push(groups.get(r).slice(0, 3)); if (candidates.length) return candidates[0]; }
  } else if (previous.type === D.TRIPLE_ONE || previous.type === D.TRIPLE_TWO) {
    const need = previous.type === D.TRIPLE_ONE ? 1 : 2;
    for (const r of sortedRanks) {
      if (r <= previous.value || groups.get(r).length < 3) continue;
      const wing = sortedRanks.find((x) => x !== r && groups.get(x).length >= need);
      if (wing != null) { push([...groups.get(r).slice(0, 3), ...groups.get(wing).slice(0, need)]); return candidates[0]; }
    }
  } else if (previous.type === D.STRAIGHT || previous.type === D.STRAIGHT_PAIR) {
    const take = previous.type === D.STRAIGHT ? 1 : 2;
    const avail = sortedRanks.filter((r) => r >= 3 && r <= 14 && groups.get(r).length >= take);
    const need = previous.length;
    for (let i = 0; i + need <= avail.length; i++) {
      const w = avail.slice(i, i + need);
      if (consecutive(w) && w[need - 1] > previous.value) {
        push(w.flatMap((r) => groups.get(r).slice(0, take)));
        return candidates[0];
      }
    }
  }
  // bombs & rockets
  for (const r of sortedRanks) if (groups.get(r).length >= 4) { push(groups.get(r).slice(0, Math.max(4, previous.type === D.BOMB ? previous.length : 4))); if (candidates.length) return candidates[0]; }
  if (groups.has(16) && groups.has(17) && previous.type !== D.ROCKET) { push([groups.get(16)[0], groups.get(17)[0]]); return candidates[0]; }
  return null;
}
