/**
 * Mode-complete card combination evaluator for the replica:
 *  - classic: 3-player Dou Dizhu (optionally with laizi wild substitution)
 *  - ddz4:    4-player Dou Dizhu (two decks)
 *  - 2v2:     2V2 team Dou Dizhu (two decks without 3/4/5, bomb ladder)
 *  - gd:      Guandan (two decks, level cards, heart-level wilds, flush/plate)
 *
 * Combo objects returned here mirror what the live frontend expects in
 * `lastPlay.combo` / `prevCombo` / `bombKind`.
 */
import { D, rankOf, isRed } from "./cards.js";

export const T = {
  ...D,
  PAIR_SEQ: "pair_seq",
  PLATE: "plate",
  FLUSH: "flush",
};
const INVALID = Object.freeze({ type: D.INVALID, value: 0, length: 0 });
const GD_LEVEL_UP = (levelRank) => levelRank;

/* ----------------------------- shared helpers ---------------------------- */

function consecutive(ranks) {
  for (let i = 1; i < ranks.length; i++) if (ranks[i] !== ranks[i - 1] + 1) return false;
  return true;
}
function runsOf(ranks) {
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
function countsFromRanks(ranks) {
  const m = new Map();
  for (const r of ranks) m.set(r, (m.get(r) || 0) + 1);
  return m;
}
function countMap(cards) {
  return countsFromRanks(cards.map(rankOf));
}

/** Does `hand` contain a multiset of card ids (all distinct)? */
export function handContains(hand, cards) {
  if (!Array.isArray(cards) || !cards.length) return false;
  if (new Set(cards).size !== cards.length) return false;
  const pool = hand.slice();
  for (const c of cards) {
    const i = pool.indexOf(c);
    if (i < 0) return false;
    pool.splice(i, 1);
  }
  return true;
}

export function removeFromHand(hand, cards) {
  const pool = hand.slice();
  for (const c of cards) {
    const i = pool.indexOf(c);
    if (i < 0) return null;
    pool.splice(i, 1);
  }
  return pool;
}

/* -------------------------- classic Dou Dizhu ---------------------------- */

/** Classic single-deck evaluation on natural ranks (3..15, 16 small joker, 17 big joker). */
export function evalClassicRanks(ranks, { longBomb = false } = {}) {
  const n = ranks.length;
  if (!n) return INVALID;
  const count = countsFromRanks(ranks);
  const sorted = [...count.keys()].sort((a, b) => a - b);
  const counts = sorted.map((r) => count.get(r));
  const maxCount = Math.max(...counts);
  const byCount = (c) => sorted.filter((r) => count.get(r) === c);

  if (n === 2 && count.get(16) === 1 && count.get(17) === 1) return { type: D.ROCKET, value: 100, length: 1 };
  if (n >= 4 && count.size === 1 && (n === 4 || longBomb)) return { type: D.BOMB, value: sorted[0], length: n };
  if (n === 1) return { type: D.SINGLE, value: sorted[0], length: 1 };
  if (n === 2 && count.size === 1 && maxCount === 2) return { type: D.PAIR, value: sorted[0], length: 1 };
  if (n === 3 && count.size === 1 && maxCount === 3) return { type: D.TRIPLE, value: sorted[0], length: 1 };
  if (n === 4 && byCount(3).length === 1 && byCount(1).length === 1) return { type: D.TRIPLE_ONE, value: byCount(3)[0], length: 1 };
  if (n === 5 && byCount(3).length === 1 && byCount(2).length === 1 && byCount(2)[0] <= 15) {
    return { type: D.TRIPLE_TWO, value: byCount(3)[0], length: 1 };
  }
  const allOne = counts.every((c) => c === 1);
  const allTwo = counts.every((c) => c === 2);
  if (n >= 5 && allOne && consecutive(sorted) && sorted[n - 1] <= 14) {
    return { type: D.STRAIGHT, value: sorted[n - 1], length: n };
  }
  if (n >= 6 && n % 2 === 0 && allTwo && sorted.length >= 3 && consecutive(sorted) && sorted[sorted.length - 1] <= 14) {
    return { type: D.STRAIGHT_PAIR, value: sorted[sorted.length - 1], length: sorted.length };
  }
  const triples = sorted.filter((r) => count.get(r) === 3 && r <= 14);
  for (const run of runsOf(triples)) {
    const w = run.length;
    if (w < 2) continue;
    const base = w * 3;
    if (n === base) return { type: D.PLANE, value: run[w - 1], length: w };
    if (n === base + w || n === base + 2 * w) {
      const rest = new Map(count);
      for (const r of run) rest.set(r, rest.get(r) - 3);
      for (const [r, c] of [...rest]) if (c <= 0) rest.delete(r);
      const restCounts = [...rest.values()];
      const total = restCounts.reduce((a, b) => a + b, 0);
      const singlesOk = n === base + w && total === w && restCounts.every((c) => c <= 2) &&
        !(rest.size === 2 && rest.get(16) === 1 && rest.get(17) === 1);
      const pairsOk = n === base + 2 * w && total === 2 * w && restCounts.length > 0 &&
        restCounts.every((c) => c === 2) && ![...rest.keys()].some((r) => r >= 16);
      if (singlesOk) return { type: D.PLANE_ONE, value: run[w - 1], length: w };
      if (pairsOk) return { type: D.PLANE_TWO, value: run[w - 1], length: w };
    }
  }
  for (const q of byCount(4)) {
    const rest = new Map(count);
    rest.delete(q);
    const restCounts = [...rest.values()];
    const total = restCounts.reduce((a, b) => a + b, 0);
    const jokerPair = rest.size === 2 && rest.get(16) === 1 && rest.get(17) === 1;
    if (n === 6 && total === 2 && !jokerPair) return { type: D.FOUR_TWO, value: q, length: 1 };
    if (n === 8 && total === 4 && restCounts.length > 0 && restCounts.every((c) => c === 2) &&
        ![...rest.keys()].some((r) => r >= 16)) {
      return { type: D.FOUR_TWO_PAIR, value: q, length: 1 };
    }
  }
  return INVALID;
}

/** Compare two classic combos (wild bombKind aware). prev may be null. */
export function beatsClassic(cand, prev) {
  if (!cand || cand.type === D.INVALID) return false;
  if (!prev || prev.type === D.INVALID) return true;
  if (prev.type === D.ROCKET) return false;
  if (cand.type === D.ROCKET) return true;
  if (cand.type === D.BOMB || prev.type === D.BOMB) {
    if (cand.type !== D.BOMB) return false;
    if (prev.type !== D.BOMB) return true;
    const a = Math.max(4, cand.length || 4), b = Math.max(4, prev.length || 4);
    if (a !== b) return a > b;
    const order = { soft: 0, hard: 1, pure: 2 };
    const ka = order[cand.bombKind ?? "hard"], kb = order[prev.bombKind ?? "hard"];
    if (ka !== kb) return ka > kb;
    return cand.value > prev.value;
  }
  if (cand.type !== prev.type) return false;
  if ((cand.length || 1) !== (prev.length || 1)) return false;
  return cand.value > prev.value;
}

/* ------------------------------ 2v2 & ddz4 ------------------------------- */

export function tierForTwoVTwo(combo) {
  if (combo.type === D.ROCKET) return combo.length === 2 ? 2 : combo.length === 3 ? 5 : 8;
  if (combo.type === D.BOMB) return ({ 4: 1, 5: 3, 6: 4, 7: 6, 8: 7 })[combo.length] || 0;
  return 0;
}

export function evalTwoVTwoRanks(ranks) {
  const n = ranks.length;
  if (!n) return INVALID;
  const count = countsFromRanks(ranks);
  const sorted = [...count.keys()].sort((a, b) => a - b);
  const counts = sorted.map((r) => count.get(r));
  const byCount = (c) => sorted.filter((r) => count.get(r) === c);
  const jokerCount = (count.get(16) || 0) + (count.get(17) || 0);

  if (jokerCount === n && n >= 2 && n <= 4 && count.size > 1) {
    return { type: D.ROCKET, value: 100, length: n, tier: n === 2 ? 2 : n === 3 ? 5 : 8 };
  }
  if (n >= 4 && n <= 8 && count.size === 1) {
    const tier = ({ 4: 1, 5: 3, 6: 4, 7: 6, 8: 7 })[n];
    return { type: D.BOMB, value: sorted[0], length: n, tier };
  }
  if (n === 1) return { type: D.SINGLE, value: sorted[0], length: 1 };
  if (n === 2 && count.size === 1) return { type: D.PAIR, value: sorted[0], length: 1 };
  if (n === 3 && count.size === 1) return { type: D.TRIPLE, value: sorted[0], length: 1 };
  if (n === 4 && byCount(3).length === 1 && byCount(1).length === 1) {
    return { type: D.TRIPLE_ONE, value: byCount(3)[0], length: 1 };
  }
  if (n === 5 && byCount(3).length === 1 && byCount(2).length === 1) {
    return { type: D.TRIPLE_TWO, value: byCount(3)[0], length: 1 };
  }
  const allOne = counts.every((c) => c === 1);
  const allTwo = counts.every((c) => c === 2);
  if (n >= 5 && allOne && consecutive(sorted) && sorted[sorted.length - 1] <= 14) {
    return { type: D.STRAIGHT, value: sorted[sorted.length - 1], length: n };
  }
  if (n >= 6 && n % 2 === 0 && sorted.length === n / 2 && allTwo && sorted.length >= 3 &&
      consecutive(sorted) && sorted[sorted.length - 1] <= 14) {
    return { type: D.STRAIGHT_PAIR, value: sorted[sorted.length - 1], length: sorted.length };
  }
  const triples = sorted.filter((r) => count.get(r) === 3 && r <= 14);
  for (const run of runsOf(triples)) {
    const g = run.length;
    if (g < 2) continue;
    const base = g * 3;
    if (n === base) return { type: D.PLANE, value: run[g - 1], length: g };
    const rest = new Map(count);
    for (const r of run) rest.set(r, rest.get(r) - 3);
    for (const [r, c] of [...rest]) if (c <= 0) rest.delete(r);
    // Wings cannot reuse a rank that is part of the plane body (frontend valueHas check).
    if (run.some((r) => (rest.get(r) || 0) > 0)) continue;
    const restCounts = [...rest.values()];
    const total = restCounts.reduce((a, b) => a + b, 0);
    const jokerPair = rest.size === 2 && rest.get(16) === 1 && rest.get(17) === 1;
    if (n === base + g && total === g && restCounts.every((c) => c <= 2) && !jokerPair) {
      return { type: D.PLANE_ONE, value: run[g - 1], length: g };
    }
    if (n === base + 2 * g && total === 2 * g && restCounts.every((c) => c === 2) &&
        ![...rest.keys()].some((r) => r >= 16)) {
      return { type: D.PLANE_TWO, value: run[g - 1], length: g };
    }
  }
  if (n === 6 || n === 8) {
    for (const q of byCount(4)) {
      const rest = new Map(count);
      rest.set(q, rest.get(q) - 4);
      if (rest.get(q) > 0) continue; // valueHas: wings must not include the quad rank
      rest.delete(q);
      const restCounts = [...rest.values()];
      const total = restCounts.reduce((a, b) => a + b, 0);
      const jokerPair = rest.size === 2 && rest.get(16) === 1 && rest.get(17) === 1;
      if (n === 6 && total === 2 && restCounts.every((c) => c <= 2) && !jokerPair) {
        return { type: D.FOUR_TWO, value: q, length: 1 };
      }
      if (n === 8 && total === 4 && restCounts.every((c) => c === 2) &&
          ![...rest.keys()].some((r) => r >= 16)) {
        return { type: D.FOUR_TWO_PAIR, value: q, length: 1 };
      }
    }
  }
  return INVALID;
}

export function beatsTwoVTwo(cand, prev) {
  if (!cand || cand.type === D.INVALID) return false;
  if (!prev || prev.type === D.INVALID) return true;
  const cs = cand.type === D.BOMB || cand.type === D.ROCKET;
  const ps = prev.type === D.BOMB || prev.type === D.ROCKET;
  if (cs && !ps) return true;
  if (!cs && ps) return false;
  if (cs && ps) {
    const ct = cand.tier ?? tierForTwoVTwo(cand), pt = prev.tier ?? tierForTwoVTwo(prev);
    if (ct !== pt) return ct > pt;
    return cand.value > prev.value;
  }
  return cand.type === prev.type && (cand.length || 1) === (prev.length || 1) && cand.value > prev.value;
}

export function evalDdz4Ranks(ranks) {
  const n = ranks.length;
  if (!n) return INVALID;
  const count = countsFromRanks(ranks);
  const sorted = [...count.keys()].sort((a, b) => a - b);
  const counts = sorted.map((r) => count.get(r));
  const byCount = (c) => sorted.filter((r) => count.get(r) === c);
  const jokerCount = (count.get(16) || 0) + (count.get(17) || 0);

  if (jokerCount === n && n === 4 && count.size > 1) return { type: D.ROCKET, value: 100, length: 4, tier: 9 };
  if (n >= 4 && n <= 8 && count.size === 1) return { type: D.BOMB, value: sorted[0], length: n, tier: n };
  if (n === 1) return { type: D.SINGLE, value: sorted[0], length: 1 };
  if (n === 2 && count.size === 1) return { type: D.PAIR, value: sorted[0], length: 1 };
  if (n === 3 && count.size === 1) return { type: D.TRIPLE, value: sorted[0], length: 1 };
  if (n === 5 && byCount(3).length === 1 && byCount(2).length === 1) {
    return { type: D.TRIPLE_TWO, value: byCount(3)[0], length: 1 };
  }
  const allOne = counts.every((c) => c === 1);
  const allTwo = counts.every((c) => c === 2);
  if (n >= 5 && allOne && consecutive(sorted) && sorted[sorted.length - 1] <= 14) {
    return { type: D.STRAIGHT, value: sorted[sorted.length - 1], length: n };
  }
  if (n >= 6 && n % 2 === 0 && sorted.length === n / 2 && allTwo && sorted.length >= 3 &&
      consecutive(sorted) && sorted[sorted.length - 1] <= 14) {
    return { type: D.STRAIGHT_PAIR, value: sorted[sorted.length - 1], length: sorted.length };
  }
  const triples = sorted.filter((r) => count.get(r) === 3 && r <= 14);
  for (const run of runsOf(triples)) {
    const g = run.length;
    if (g < 2) continue;
    const base = g * 3;
    if (n === base) return { type: D.PLANE, value: run[g - 1], length: g };
    if (n !== base + 2 * g) continue;
    const rest = new Map(count);
    for (const r of run) rest.set(r, rest.get(r) - 3);
    for (const [r, c] of [...rest]) if (c <= 0) rest.delete(r);
    if (run.some((r) => (rest.get(r) || 0) > 0)) continue;
    const restCounts = [...rest.values()];
    const total = restCounts.reduce((a, b) => a + b, 0);
    if (total === 2 * g && restCounts.every((c) => c === 2) && ![...rest.keys()].some((r) => r >= 16)) {
      return { type: D.PLANE_TWO, value: run[g - 1], length: g };
    }
  }
  return INVALID;
}

export function beatsDdz4(cand, prev) {
  if (!cand || cand.type === D.INVALID) return false;
  if (!prev || prev.type === D.INVALID) return true;
  const cs = cand.type === D.BOMB || cand.type === D.ROCKET;
  const ps = prev.type === D.BOMB || prev.type === D.ROCKET;
  if (cs && !ps) return true;
  if (!cs && ps) return false;
  if (cs && ps) {
    const ct = cand.tier ?? (cand.type === D.ROCKET ? 9 : cand.length);
    const pt = prev.tier ?? (prev.type === D.ROCKET ? 9 : prev.length);
    if (ct !== pt) return ct > pt;
    return cand.value > prev.value;
  }
  return cand.type === prev.type && (cand.length || 1) === (prev.length || 1) && cand.value > prev.value;
}

/* -------------------------------- Guandan -------------------------------- */

/** Natural rank of the current level: level 2 -> 15 (2s), ..., A -> 14. */
export function gdLevelRank(level) {
  return level === 2 ? 15 : level;
}
/** Rank ordering value in Guandan: level cards 16 < small joker 17 < big joker 18. */
export function gdValue(naturalRank, levelRank) {
  if (naturalRank === 16) return 17;
  if (naturalRank === 17) return 18;
  if (naturalRank === levelRank) return 16;
  return naturalRank;
}
export function gdTier(combo) {
  if (!combo) return 0;
  if (combo.type === T.ROCKET) return 7;
  if (combo.type === T.FLUSH) return 2;
  if (combo.type === T.BOMB) return ({ 4: 1, 5: 3, 6: 4, 7: 5, 8: 6 })[combo.length] || 0;
  return 0;
}
export function gdIsSpecial(combo) {
  return !!combo && (combo.type === T.BOMB || combo.type === T.FLUSH || combo.type === T.ROCKET);
}

/** Evaluate natural ranks under Guandan rules. value fields are already level-adjusted. */
export function evalGuandanRanks(ranks, levelRank, flushEligible = false) {
  const n = ranks.length;
  if (!n) return INVALID;
  const count = countsFromRanks(ranks);
  const sorted = [...count.keys()].sort((a, b) => a - b);
  const counts = sorted.map((r) => count.get(r));
  const byCount = (c) => sorted.filter((r) => count.get(r) === c);
  const lv = gdLevelRank(levelRank);
  const jokerCount = (count.get(16) || 0) + (count.get(17) || 0);

  if (n === 4 && jokerCount === 4) return { type: T.ROCKET, value: 100, length: 4, tier: 7 };
  if (n >= 4 && n <= 8 && count.size === 1) {
    const tier = ({ 4: 1, 5: 3, 6: 4, 7: 5, 8: 6 })[n];
    return { type: T.BOMB, value: gdValue(sorted[0], lv), length: n, tier };
  }
  if (n === 1) return { type: T.SINGLE, value: gdValue(sorted[0], lv), length: 1 };
  if (n === 2) {
    if (count.size === 1) return { type: T.PAIR, value: gdValue(sorted[0], lv), length: 1 };
    if (count.get(16) === 1 && count.get(17) === 1) return { type: T.PAIR, value: 18, length: 1 };
    return INVALID;
  }
  if (n === 3 && count.size === 1) return { type: T.TRIPLE, value: gdValue(sorted[0], lv), length: 1 };
  if (n === 5) {
    const triples = byCount(3);
    if (triples.length === 1) {
      const b = triples[0];
      const rest = new Map(count);
      rest.set(b, rest.get(b) - 3);
      if (rest.get(b) <= 0) rest.delete(b);
      const restKeys = [...rest.keys()];
      const twoJokers = rest.size === 2 && rest.get(16) === 1 && rest.get(17) === 1;
      const pair = rest.size === 1 && rest.get(restKeys[0]) === 2;
      if (pair || twoJokers) return { type: T.TRIPLE_TWO, value: gdValue(b, lv), length: 1 };
    }
  }
  const allOne = counts.every((c) => c === 1);
  const allTwo = counts.every((c) => c === 2);
  const allThree = counts.every((c) => c === 3);
  if (n === 5 && allOne && consecutive(sorted) && sorted[4] <= 14) {
    if (flushEligible) return { type: T.FLUSH, value: sorted[4], length: 5, tier: 2 };
    return { type: T.STRAIGHT, value: sorted[4], length: 5 };
  }
  if (n >= 6 && n % 2 === 0 && sorted.length === n / 2 && allTwo && consecutive(sorted) &&
      sorted[sorted.length - 1] <= 14) {
    return { type: T.PAIR_SEQ, value: sorted[sorted.length - 1], length: n / 2 };
  }
  if (n >= 6 && n % 3 === 0 && allThree && consecutive(sorted) && sorted[sorted.length - 1] <= 14) {
    return { type: T.PLATE, value: sorted[sorted.length - 1], length: n / 3 };
  }
  return INVALID;
}

export function beatsGuandan(cand, prev) {
  if (!cand || cand.type === D.INVALID) return false;
  if (!prev || prev.type === D.INVALID) return true;
  const cs = gdIsSpecial(cand), ps = gdIsSpecial(prev);
  if (cs && !ps) return true;
  if (!cs && ps) return false;
  if (cs && ps) {
    const ct = cand.tier ?? gdTier(cand), pt = prev.tier ?? gdTier(prev);
    if (ct !== pt) return ct > pt;
    return cand.value > prev.value;
  }
  return cand.type === prev.type && (cand.length || 1) === (prev.length || 1) && cand.value > prev.value;
}

/* ---------------------------- wild resolution ----------------------------- */

function classifyBombKind(cards, combo, wildPredicate) {
  if (!combo || combo.type !== D.BOMB) return combo;
  const used = cards.reduce((n, c) => n + (wildPredicate(c) ? 1 : 0), 0);
  return { ...combo, bombKind: used === 0 ? "hard" : used === cards.length ? "pure" : "soft" };
}

function classicWildResolve(cards, wildRanks, { previous = null, longBomb = false } = {}) {
  const isWild = (c) => wildRanks.includes(rankOf(c));
  const wilds = cards.filter(isWild);
  const normals = cards.filter((c) => !isWild(c)).map(rankOf);
  const allWild = normals.length === 0;
  const prev = previous || null;
  const matches = [];
  const consider = (ranks) => {
    const combo = evalClassicRanks(ranks, { longBomb });
    if (combo.type === D.INVALID) return;
    const withKind = classifyBombKind(cards, combo, isWild);
    if (beatsClassic(withKind, prev)) matches.push(withKind);
  };
  const k = wilds.length;
  const maxPer = longBomb ? Math.max(4, cards.length) : 4;
  const counts = new Map();
  for (const r of normals) counts.set(r, (counts.get(r) || 0) + 1);
  if (allWild) {
    // All selected cards are laizi: any rank 3..15 may be represented (same as frontend `ar`).
    if (k <= 3) {
      const assign = [];
      const dfs = (i) => {
        if (i === k) { consider(assign.slice()); return; }
        for (let r = 3; r <= 15; r++) { assign.push(r); dfs(i + 1); assign.pop(); }
      };
      dfs(0);
    } else {
      // Pure laizi bombs (4+ cards; >4 only when long bombs / two wild ranks are enabled).
      for (let r = 3; r <= 15; r++) if (k <= maxPer) consider(Array(k).fill(r));
    }
  } else {
    // Fast path: bombs (including pure wild bombs handled above).
    const nonJokerRanks = normals.filter((r) => r <= 15);
    if (nonJokerRanks.every((r) => r === nonJokerRanks[0])) {
      if ((counts.get(nonJokerRanks[0]) || 0) + k <= maxPer) consider([...normals, ...Array(k).fill(nonJokerRanks[0])]);
    }
    if (k <= 5) {
      const assign = [];
      const dfs = (i) => {
        if (i === k) { consider([...normals, ...assign]); return; }
        for (let r = 3; r <= 15; r++) {
          if ((counts.get(r) || 0) + assign.filter((x) => x === r).length + 1 > maxPer) continue;
          assign.push(r);
          dfs(i + 1);
          assign.pop();
        }
      };
      dfs(0);
    } else {
      // Many wild cards: only same-rank bombs can be formed; the fast path above covers them.
      for (let r = 3; r <= 15; r++) {
        if ((counts.get(r) || 0) + k <= maxPer) consider([...normals, ...Array(k).fill(r)]);
      }
    }
  }
  if (!matches.length) return null;
  const score = (c) => (c.type === D.ROCKET ? 1e6 : c.type === D.BOMB ? 1e4 + c.length * 100 + ({ soft: 0, hard: 10, pure: 20 })[c.bombKind || "hard"] + c.value : c.value);
  matches.sort((a, b) => score(b) - score(a));
  return matches[0];
}

function guandanWildResolve(cards, wildIds, levelRank, previous = null) {
  const isWild = (c) => wildIds.includes(c);
  const wilds = cards.filter(isWild);
  const normals = cards.filter((c) => !isWild(c));
  const normalCardsUnder52 = normals.filter((c) => c % 54 < 52);
  const flushEligible = normalCardsUnder52.length === normals.length &&
    new Set(normalCardsUnder52.map((c) => (c % 54) % 4)).size <= 1;
  const normalRanks = normals.map(rankOf);
  const k = wilds.length;
  const prev = previous || null;
  const matches = [];
  const consider = (ranks) => {
    // Max 8 of a kind (two decks).
    const cnt = countsFromRanks(ranks);
    for (const c of cnt.values()) if (c > 8) return;
    const combo = evalGuandanRanks(ranks, levelRank, flushEligible);
    if (combo.type === D.INVALID) return;
    if (beatsGuandan(combo, prev)) matches.push(combo);
  };
  if (k === 0) {
    consider(normalRanks);
  } else {
    // Fast path for bombs.
    if (normalRanks.length && normalRanks.every((r) => r === normalRanks[0])) {
      consider([...normalRanks, ...Array(k).fill(normalRanks[0])]);
    }
    if (k <= 2) {
      const assign = [];
      const dfs = (i) => {
        if (i === k) { consider([...normalRanks, ...assign]); return; }
        for (let r = 3; r <= 15; r++) { assign.push(r); dfs(i + 1); assign.pop(); }
      };
      dfs(0);
    } else {
      // at most 2 wild cards exist in Guandan, defensive only
      assignLoop: for (const a of [3,4,5,6,7,8,9,10,11,12,13,14,15]) {
        for (const b of [3,4,5,6,7,8,9,10,11,12,13,14,15]) {
          consider([...normalRanks, a, b]);
          if (k === 3) break assignLoop;
        }
      }
    }
  }
  if (!matches.length) return null;
  const score = (c) => gdIsSpecial(c) ? 10000 + (c.tier || 0) * 100 + c.value : c.value;
  matches.sort((a, b) => score(b) - score(a));
  return matches[0];
}

/* ------------------------------- unified API ----------------------------- */

export function contextForEngine({ mode, wildRanks = [], wildIds = [], levelRank = 0, longBomb = false }) {
  return { mode, wildRanks, wildIds, levelRank, longBomb };
}

/**
 * Validate `cards` in the given context and against `previous` (if any).
 * Returns a combo object (INVALID if illegal or cannot beat), or null for local errors.
 */
export function resolvePlay(cards, ctx, previous = null) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  const ranks = cards.map(rankOf);
  if (ctx.mode === "classic") {
    if (ctx.wildRanks && ctx.wildRanks.length) {
      if (!cards.some((c) => ctx.wildRanks.includes(rankOf(c)))) {
        const combo = evalClassicRanks(ranks, { longBomb: ctx.longBomb });
        if (combo.type === D.INVALID) return INVALID;
        if (combo.type === D.BOMB) combo.bombKind = "hard";
        return beatsClassic(combo, previous) ? combo : INVALID;
      }
      const c = classicWildResolve(cards, ctx.wildRanks, { previous, longBomb: ctx.longBomb });
      return c || INVALID;
    }
    const combo = evalClassicRanks(ranks, { longBomb: false });
    if (combo.type === D.INVALID) return INVALID;
    return beatsClassic(combo, previous) ? combo : INVALID;
  }
  if (ctx.mode === "ddz4") {
    const combo = evalDdz4Ranks(ranks);
    if (combo.type === D.INVALID) return INVALID;
    return beatsDdz4(combo, previous) ? combo : INVALID;
  }
  if (ctx.mode === "2v2") {
    const combo = evalTwoVTwoRanks(ranks);
    if (combo.type === D.INVALID) return INVALID;
    return beatsTwoVTwo(combo, previous) ? combo : INVALID;
  }
  if (ctx.mode === "gd") {
    const c = guandanWildResolve(cards, ctx.wildIds || [], ctx.levelRank, previous);
    return c || INVALID;
  }
  return INVALID;
}

export function beatsForMode(cand, prev, mode) {
  if (mode === "gd") return beatsGuandan(cand, prev);
  if (mode === "2v2") return beatsTwoVTwo(cand, prev);
  if (mode === "ddz4") return beatsDdz4(cand, prev);
  return beatsClassic(cand, prev);
}

/* --------------------------- hints / candidates -------------------------- */

function poolsFor(hand, ctx) {
  const wildSet = new Set();
  if (ctx.mode === "classic" && ctx.wildRanks && ctx.wildRanks.length) {
    for (const c of hand) if (ctx.wildRanks.includes(rankOf(c))) wildSet.add(c);
  } else if (ctx.mode === "gd" && ctx.wildIds && ctx.wildIds.length) {
    for (const c of hand) if (ctx.wildIds.includes(c)) wildSet.add(c);
  }
  const wilds = hand.filter((c) => wildSet.has(c));
  const pools = new Map();
  for (const c of hand) {
    if (wildSet.has(c)) continue;
    const r = rankOf(c);
    if (!pools.has(r)) pools.set(r, []);
    pools.get(r).push(c);
  }
  return { wilds, pools };
}

function buildNeed(need, pools, wilds) {
  let deficit = 0;
  const picked = [];
  for (const [r, n] of need) {
    if (n <= 0) continue;
    const avail = pools.get(r) || [];
    const take = Math.min(n, avail.length);
    for (let i = 0; i < take; i++) picked.push(avail[i]);
    const d = n - take;
    if (d > 0) {
      if (r >= 16) return null; // wild cards can never replace jokers
      deficit += d;
    }
  }
  if (deficit > wilds.length) return null;
  return [...picked, ...wilds.slice(0, deficit)];
}

function mergeNeed(...parts) {
  const m = new Map();
  for (const p of parts) for (const [r, n] of p) m.set(r, (m.get(r) || 0) + n);
  return m;
}

/**
 * Find a legal hint for the current turn (or null when nothing beats `previous`).
 * Returns {cards, combo} or null. Uses the same resolver as gameplay so it is always accepted.
 */
export function findHintFor(hand, previous, ctx) {
  if (!hand || !hand.length) return null;
  const prev = previous && previous.type !== D.INVALID ? previous : null;
  const { wilds, pools } = poolsFor(hand, ctx);
  const valueOfRank = (r) => (ctx.mode === "gd" ? gdValue(r, ctx.levelRank) : r);
  const sortedRanks = [...pools.keys()].sort((a, b) => valueOfRank(a) - valueOfRank(b) || a - b);
  const tryCards = (cards) => {
    if (!cards || !cards.length) return null;
    if (cards.length !== new Set(cards).size) return null;
    const combo = resolvePlay(cards, ctx, prev);
    if (combo && combo.type !== D.INVALID) return { cards, combo };
    return null;
  };
  const tryNeed = (need, extra = []) => {
    const core = buildNeed(need, pools, wilds);
    if (!core) return null;
    const cards = [...core];
    for (const e of extra) cards.push(e);
    return tryCards(cards);
  };
  // helper to take remaining cards after `used`
  const remainingCards = (used) => {
    const left = hand.slice();
    for (const c of used) { const i = left.indexOf(c); if (i >= 0) left.splice(i, 1); }
    return left.sort((a, b) => valueOfRank(rankOf(a)) - valueOfRank(rankOf(b)) || a - b);
  };
  const pickWings = (used, count, size) => {
    const rem = remainingCards(used);
    if (size === 1) {
      if (rem.length >= count) return rem.slice(0, count);
      return null;
    }
    // pairs, allowing a single remaining wild to complete a pair
    const wildsLeft = rem.filter((c) => wilds.includes(c));
    const byRank = new Map();
    for (const c of rem) {
      if (wilds.includes(c)) continue;
      const r = rankOf(c);
      if (!byRank.has(r)) byRank.set(r, []);
      byRank.get(r).push(c);
    }
    const ranksSorted = [...byRank.keys()].sort((a, b) => valueOfRank(a) - valueOfRank(b));
    const wings = [];
    let wi = 0;
    for (const r of ranksSorted) {
      if (wings.length >= count * 2) break;
      if (r >= 16) continue;
      const cs = byRank.get(r);
      if (cs.length >= 2) { wings.push(cs[0], cs[1]); }
      else if (cs.length === 1 && wi < wildsLeft.length) { wings.push(cs[0], wildsLeft[wi++]); }
    }
    return wings.length === count * 2 ? wings : null;
  };

  // Leading: lowest single card (natural value; laizi single follows its own rank).
  if (!prev) {
    for (const c of hand.slice().sort((a, b) => valueOfRank(rankOf(a)) - valueOfRank(rankOf(b)) || a - b)) {
      const hit = tryCards([c]);
      if (hit) return hit;
    }
    return null;
  }

  const type = prev.type;
  const winRank = (r) => valueOfRank(r) > prev.value;
  const tryBombs = (maxLen) => {
    const lens = [];
    if (ctx.mode === "classic") {
      lens.push(4);
      if (ctx.longBomb) for (let n = 5; n <= Math.min(8, hand.length); n++) lens.push(n);
    } else {
      for (let n = 4; n <= Math.min(8, hand.length); n++) lens.push(n);
    }
    for (const n of lens) {
      for (const r of [...pools.keys()].filter((x) => x <= 15).sort((a, b) => a - b)) {
        // natural + wild must be able to reach n; try only when helpful (or both queens)
        const nat = (pools.get(r) || []).length;
        const w = wilds.length;
        if (nat + w < n) continue;
        // For classic non-wild this is just natural count === n? buildNeed ignores surplus natural cards (takes n).
        if (ctx.mode === "classic" && !(ctx.wildRanks && ctx.wildRanks.length) && nat < n) continue;
        const need = new Map([[r, n]]);
        // When natural count < n, wilds fill deficit automatically.
        const hit = tryNeed(need);
        if (hit) return hit;
      }
    }
    // rockets / all-joker combos
    const has16 = (pools.get(16) || []).length;
    const has17 = (pools.get(17) || []).length;
    const jokerRocketCounts = [];
    if (ctx.mode === "classic" || ctx.mode === "gd") jokerRocketCounts.push([1, 1]);
    else if (ctx.mode === "2v2") {
      for (let n = 2; n <= 4; n++) for (let a = Math.max(0, n - 4); a <= Math.min(n, 4); a++) if (a > 0 && n - a > 0) jokerRocketCounts.push([a, n - a]);
      jokerRocketCounts.sort((x, y) => x[0] + x[1] - (y[0] + y[1]));
    } else if (ctx.mode === "ddz4") jokerRocketCounts.push([2, 2], [1, 3], [3, 1]);
    if (ctx.mode === "gd") jokerRocketCounts.length = 0, jokerRocketCounts.push([2, 2], [1, 3], [3, 1]);
    for (const [a, b] of jokerRocketCounts) {
      if (has16 < a || has17 < b) continue;
      const hit = tryNeed(new Map([[16, a], [17, b]]));
      if (hit) return hit;
    }
    return null;
  };

  const singleRanks = sortedRanks.filter((r) => winRank(r));
  if (type === D.SINGLE) {
    for (const r of singleRanks) if (pools.get(r).length >= 1) { const hit = tryNeed(new Map([[r, 1]])); if (hit) return hit; }
    for (const w of wilds) { const hit = tryCards([w]); if (hit) return hit; }
  } else if (type === D.PAIR) {
    for (const r of singleRanks) {
      const avail = (pools.get(r) || []).length;
      if (r >= 16) { const hit = tryNeed(new Map([[r, 2]])); if (hit) return hit; continue; }
      if (avail >= 1 && (avail >= 2 || wilds.length >= 1)) { const hit = tryNeed(new Map([[r, 2]])); if (hit) return hit; }
    }
    if (wilds.length >= 2) { const hit = tryCards(wilds.slice(0, 2)); if (hit) return hit; }
    // joker pair (16+17) handled by tryNeed when allowed by the evaluator
    { const hit = tryNeed(new Map([[16, 1], [17, 1]])); if (hit) return hit; }
  } else if (type === D.TRIPLE) {
    for (const r of singleRanks.filter((x) => x <= 15)) {
      const avail = (pools.get(r) || []).length;
      if (avail + wilds.length < 3) continue;
      const hit = tryNeed(new Map([[r, 3]])); if (hit) return hit;
    }
  } else if (type === D.TRIPLE_ONE || type === D.TRIPLE_TWO) {
    for (const r of singleRanks.filter((x) => x <= 15)) {
      const core = buildNeed(new Map([[r, 3]]), pools, wilds);
      if (!core) continue;
      const wings = pickWings(core, 1, type === D.TRIPLE_ONE ? 1 : 2);
      if (wings) { const hit = tryCards([...core, ...wings]); if (hit) return hit; }
      // triple_two may use a joker pair as wings in Guandan
      if (type === D.TRIPLE_TWO && ctx.mode === "gd" && (pools.get(16) || []).length && (pools.get(17) || []).length && !core.includes(pools.get(16)[0]) && !core.includes(pools.get(17)[0])) {
        const hit = tryCards([...core, pools.get(16)[0], pools.get(17)[0]]); if (hit) return hit;
      }
      // If the core used wilds, we might instead need natural-only triple and save wilds for wings; try natural triple path.
      const natCore = [...(pools.get(r) || []).slice(0, 3)];
      const deficit = 3 - natCore.length;
      if (deficit === 0) {
        const leftWilds = wilds;
        const wings2 = (() => {
          if (type === D.TRIPLE_ONE) return leftWilds.length ? [leftWilds[0]] : null;
          return leftWilds.length >= 1 ? (leftWilds.length >= 2 ? [leftWilds[0], leftWilds[1]] : [leftWilds[0]]) : null;
        })();
        void wings2;
      }
    }
  } else if (type === D.STRAIGHT || type === T.STRAIGHT) {
    const len = prev.length;
    for (let start = 3; start + len - 1 <= 14; start++) {
      if (valueOfRank(start + len - 1) <= prev.value) continue;
      const need = new Map();
      for (let r = start; r < start + len; r++) need.set(r, 1);
      const hit = tryNeed(need); if (hit) return hit;
    }
  } else if (type === D.STRAIGHT_PAIR || type === T.PAIR_SEQ) {
    const len = prev.length;
    for (let start = 3; start + len - 1 <= 14; start++) {
      if (start + len - 1 <= prev.value) continue;
      const need = new Map();
      for (let r = start; r < start + len; r++) need.set(r, 2);
      const hit = tryNeed(need); if (hit) return hit;
    }
    if (ctx.mode === "2v2" && prev.type === D.STRAIGHT_PAIR) {
      // same
    }
  } else if (type === D.PLANE || type === T.PLATE || type === D.PLANE_ONE || type === D.PLANE_TWO) {
    const w = prev.length;
    for (let start = 3; start + w - 1 <= 14; start++) {
      if (start + w - 1 <= prev.value) continue;
      const coreNeed = new Map();
      for (let r = start; r < start + w; r++) coreNeed.set(r, 3);
      const core = buildNeed(coreNeed, pools, wilds);
      if (!core) continue;
      if (type === D.PLANE || type === T.PLATE) { const hit = tryCards(core); if (hit) return hit; continue; }
      const wings = pickWings(core, w, type === D.PLANE_ONE ? 1 : 2);
      if (wings) { const hit = tryCards([...core, ...wings]); if (hit) return hit; }
      // Wings as single jokers etc. are included by remainingCards ordering (value ascending).
    }
  } else if (type === D.FOUR_TWO || type === D.FOUR_TWO_PAIR) {
    for (const r of sortedRanks.filter((x) => x <= 15)) {
      const core = buildNeed(new Map([[r, 4]]), pools, wilds);
      if (!core) continue;
      const wings = pickWings(core, 2, type === D.FOUR_TWO ? 1 : 2);
      if (wings) { const hit = tryCards([...core, ...wings]); if (hit) return hit; }
    }
  }
  // Fall back to bombs / rockets.
  return tryBombs(8);
}

/* ----------------------------- small utilities --------------------------- */

/** Card ids sorted for display given level/wild context (not required by server logic). */
export function sortHandFor(cards, mode, levelRank) {
  const val = (c) => {
    const r = rankOf(c);
    return mode === "gd" ? gdValue(r, levelRank) : r;
  };
  return cards.slice().sort((a, b) => val(a) - val(b) || (a % 54) - (b % 54));
}

export { countMap, isRed };
