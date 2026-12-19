/**
 * 四川麻将 · 血战到底（完整服务端规则）
 *  - 108 张（万/条/筒 1-9 各 4 张），每人 13 张，庄家先摸
 *  - 定缺 → 必须先打光缺门牌，缺门牌不能碰杠，胡牌时手中不能有缺门牌
 *  - 碰、明杠（直杠/刮风）、暗杠（下雨）、补杠（巴杠）、抢杠胡
 *  - 点炮（可一炮多响）、自摸、杠上开花、金钩钓、七对/龙七对、清一色、对对胡、将对、带幺九、根
 *  - 血战到底：胡牌者离场，其余继续；三家胡完或牌墙摸完结束；流局查花猪、查大叫
 *  - 结算单位：番（同时记入 state.score 与 over ranking.value）
 */
const SUITS = ["w", "s", "t"]; // w=万, s=条, t=筒（与前端 ho 映射一致）
const SEAT_NAMES = ["东家", "南家", "西家", "北家"];

const tileType = (t) => Math.floor((t % 108) / 4);
const tileSuit = (t) => Math.floor(tileType(t) / 9);
const tileNum = (t) => (tileType(t) % 9) + 1;

function sortTiles(arr) { return arr.slice().sort((a, b) => a - b); }

function countsOfTiles(hand) {
  const c = new Array(27).fill(0);
  for (const t of hand) c[tileType(t)]++;
  return c;
}

/** 递归拆分为面子（刻子/顺子），可关闭顺子。 */
function canFormMelds(counts, allowSeq = true) {
  let first = -1;
  for (let i = 0; i < 27; i++) if (counts[i] > 0) { first = i; break; }
  if (first < 0) return true;
  if (counts[first] >= 3) {
    counts[first] -= 3;
    if (canFormMelds(counts, allowSeq)) { counts[first] += 3; return true; }
    counts[first] += 3;
  }
  if (allowSeq) {
    const n = first % 9, suitStart = first - n;
    if (n <= 6 && counts[first + 1] > 0 && counts[first + 2] > 0) {
      counts[first]--; counts[first + 1]--; counts[first + 2]--;
      if (canFormMelds(counts, allowSeq)) { counts[first]++; counts[first + 1]++; counts[first + 2]++; return true; }
      counts[first]++; counts[first + 1]++; counts[first + 2]++;
    }
    void suitStart;
  }
  return false;
}

/** 标准胡型：n 张牌 = 若干面子 + 一对将；七对单独处理。 */
function canStandardWin(hand, meldsCount) {
  const expected = 14 - meldsCount * 3;
  if (hand.length !== expected) return false;
  const counts = countsOfTiles(hand);
  for (let i = 0; i < 27; i++) {
    if (counts[i] < 2) continue;
    counts[i] -= 2;
    const ok = canFormMelds(counts, true);
    counts[i] += 2;
    if (ok) return true;
  }
  return false;
}

function isSevenPairs(hand, meldsCount) {
  if (meldsCount !== 0 || hand.length !== 14) return false;
  const counts = countsOfTiles(hand);
  let pairCount = 0;
  for (const c of counts) {
    if (c % 2 !== 0) return false;
    pairCount += c / 2;
  }
  return pairCount === 7;
}

/** 带幺九：每个面子（刻子/顺子）及将牌都含 1 或 9。 */
function isYaoJiu(counts) {
  let first = -1;
  for (let i = 0; i < 27; i++) if (counts[i] > 0) { first = i; break; }
  if (first < 0) return true;
  const n = first % 9;
  if ((n === 0 || n === 8) && counts[first] >= 3) {
    counts[first] -= 3;
    if (isYaoJiu(counts)) { counts[first] += 3; return true; }
    counts[first] += 3;
  }
  if (n === 0 && counts[first + 1] > 0 && counts[first + 2] > 0) {
    counts[first]--; counts[first + 1]--; counts[first + 2]--;
    if (isYaoJiu(counts)) { counts[first]++; counts[first + 1]++; counts[first + 2]++; return true; }
    counts[first]++; counts[first + 1]++; counts[first + 2]++;
  }
  if (n === 6 && counts[first] > 0 && counts[first + 1] > 0 && counts[first + 2] > 0) {
    counts[first]--; counts[first + 1]--; counts[first + 2]--;
    if (isYaoJiu(counts)) { counts[first]++; counts[first + 1]++; counts[first + 2]++; return true; }
    counts[first]++; counts[first + 1]++; counts[first + 2]++;
  }
  return false;
}

/** 带幺九胡型：将牌为 1/9，其余拆成含幺九的顺子或 1/9 刻子。 */
function canYaoJiuWin(hand, melds) {
  for (const m of melds) {
    const n = tileNum(m.tile);
    if (m.type === "gang") {
      if (n !== 1 && n !== 9) return false;
    } else {
      if (n !== 1 && n !== 9) return false;
    }
  }
  const counts = countsOfTiles(hand);
  for (let i = 0; i < 27; i++) {
    if (counts[i] < 2) continue;
    const n = i % 9;
    if (n !== 0 && n !== 8) continue;
    counts[i] -= 2;
    const ok = isYaoJiu(counts);
    counts[i] += 2;
    if (ok) return true;
  }
  return false;
}

/** 清一色/对对胡等判定。 */
function isAllTripletsWin(hand, melds) {
  for (const m of melds) if (m.type === "peng") {
    // 碰是刻子；杠也是刻子 → 均可
  }
  const counts = countsOfTiles(hand);
  for (let i = 0; i < 27; i++) {
    if (counts[i] < 2) continue;
    counts[i] -= 2;
    const ok = canFormMelds(counts, false);
    counts[i] += 2;
    if (ok) return true;
  }
  return false;
}

function allSameSuit(hand, melds) {
  const suits = new Set();
  for (const t of hand) suits.add(tileSuit(t));
  for (const m of melds) suits.add(tileSuit(m.tile));
  return suits.size === 1;
}

function allRank258(hand, melds) {
  for (const t of hand) if (![2, 5, 8].includes(tileNum(t))) return false;
  for (const m of melds) if (![2, 5, 8].includes(tileNum(m.tile))) return false;
  return true;
}

function rootsOf(hand, melds) {
  const counts = countsOfTiles(hand);
  let roots = 0;
  for (const m of melds) if (m.type === "gang") roots++;
  for (const c of counts) if (c === 4) roots++;
  return roots;
}

/** 返回 {fan, patterns}；opts: {selfDraw, gangFlower, robGang, lastTile, fresh?} */
export function scoreSichuanHu(hand, melds, opts = {}) {
  const patterns = [];
  let fan = 0;
  const seven = isSevenPairs(hand, melds.length);
  const flush = allSameSuit(hand, melds);
  const roots = rootsOf(hand, melds);
  if (seven) {
    fan += 4;
    patterns.push("七对");
    if (roots >= 1) {
      fan += 4 + Math.max(0, roots - 1);
      patterns.push(roots > 1 ? `龙七对·根×${roots}` : "龙七对");
    }
    if (flush) { fan += 4; patterns.push("清一色"); }
  } else {
    const allTriplets = isAllTripletsWin(hand, melds);
    const jinGou = melds.length === 4 && hand.length === 2;
    const jiangDui = allTriplets && allRank258(hand, melds);
    const yaoJiu = canYaoJiuWin(hand, melds);
    if (jinGou) {
      fan += 4; patterns.push("金钩钓");
      if (flush) { fan += 4; patterns.push("清一色"); }
    } else if (jiangDui) {
      fan += 8; patterns.push("将对");
      if (flush) { fan += 4; patterns.push("清一色"); }
    } else {
      fan += 1; patterns.push("平胡");
      if (allTriplets) { fan += 2; patterns.push("对对胡"); }
      if (flush) { fan += 4; patterns.push("清一色"); }
      if (yaoJiu) { fan += 4; patterns.push("带幺九"); }
    }
    if (roots > 0 && !(jiangDui || jinGou && roots === 0)) {
      // 根：每 4 张相同牌 +1 番（金钩钓/将对同样计根）
      fan += roots;
      patterns.push(`根×${roots}`);
    }
  }
  if (opts.selfDraw) { fan += 1; patterns.push("自摸"); }
  if (opts.gangFlower) { fan += 1; patterns.push("杠上开花"); }
  if (opts.robGang) { fan += 1; patterns.push("抢杠胡"); }
  if (opts.lastTile) { fan += 1; patterns.push("海底捞月"); }
  if (opts.tianHu) { fan += 8; patterns.push("天胡"); }
  fan = Math.min(fan, 32);
  return { fan, patterns };
}

export class MahjongGame {
  constructor(players) {
    this.players = players.slice().sort((a, b) => a.seat - b.seat).map((p) => ({ ...p }));
    this.sides = {};
    this.players.forEach((p, i) => { this.sides[p.id] = i; });
    this.wall = [];
    for (let s = 0; s < 3; s++) for (let n = 0; n < 9; n++) for (let k = 0; k < 4; k++) this.wall.push((s * 9 + n) * 4 + k);
    for (let i = this.wall.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.wall[i], this.wall[j]] = [this.wall[j], this.wall[i]];
    }
    this.hands = [[], [], [], []];
    for (let k = 0; k < 13; k++) for (let s = 0; s < 4; s++) this.hands[s].push(this.wall.pop());
    this.hands = this.hands.map((h) => sortTiles(h));
    this.melds = [[], [], [], []];
    this.discards = [[], [], [], []];
    this.score = [0, 0, 0, 0];
    this.que = [null, null, null, null];
    this.hu = [false, false, false, false];
    this.dead = [false, false, false, false];
    this.fanDetail = [null, null, null, null];
    this.phase = "que";
    this.drawn = false;
    this.turn = 0;
    this.dealer = 0;
    this.lastDiscard = null;
    this.claim = null; // internal {tile, eligible:[], responses:Map, from, robGang, gangTile}
    this.gangFlower = false;
    this.lastEvent = "";
    this.history = [];
    this.over = false;
    this.winnerSeat = -1;
    this.resultReason = "";
    this.deadline = Date.now() + 120000;
    this.pendingGang = null;
    this.isFreshDealerDraw = true; // 天胡判定用
  }

  activeSeats(includeHu = false, includeDead = false) {
    const out = [];
    for (let s = 0; s < 4; s++) {
      if (!includeDead && this.dead[s]) continue;
      if (!includeHu && this.hu[s]) continue;
      out.push(s);
    }
    return out;
  }

  nextActive(seat) {
    for (let i = 1; i <= 4; i++) {
      const s = (seat + i) % 4;
      if (!this.hu[s] && !this.dead[s]) return s;
    }
    return -1;
  }

  logEvent(text) {
    this.lastEvent = text;
    this.history.push({ n: this.history.length + 1, text, ts: Date.now() });
    if (this.history.length > 100) this.history.splice(0, this.history.length - 100);
  }

  queCleared(seat, hand = this.hands[seat]) {
    const q = this.que[seat];
    if (!q) return true;
    for (const t of hand) if (SUITS[tileSuit(t)] === q) return false;
    for (const m of this.melds[seat]) if (SUITS[tileSuit(m.tile)] === q) return false;
    return true;
  }

  canHuWith(seat, hand, extraTile = null) {
    const all = extraTile == null ? hand.slice() : [...hand, extraTile];
    if (!this.queCleared(seat, all)) return false;
    return canStandardWin(all, this.melds[seat].length) || isSevenPairs(all, this.melds[seat].length);
  }

  isReady(seat) {
    // 听牌检测：缺门牌未打完则未听；枚举 27 种牌看能否胡。
    if (!this.queCleared(seat)) return false;
    for (let type = 0; type < 27; type++) {
      if (SUITS[Math.floor(type / 9)] === this.que[seat]) continue;
      const t = type * 4;
      if (this.canHuWith(seat, this.hands[seat], t)) return true;
    }
    return false;
  }

  scoreHuFor(seat, winTile, opts) {
    const hand = winTile == null ? this.hands[seat] : [...this.hands[seat], winTile];
    return scoreSichuanHu(hand, this.melds[seat], opts);
  }

  pay(from, to, points) {
    if (!points || from === to) return;
    this.score[from] -= points;
    this.score[to] += points;
  }

  /* --------------------------------- 定缺 --------------------------------- */
  startPlayAfterQue() {
    this.phase = "play";
    this.isFreshDealerDraw = true;
    this.logEvent("全部定缺完毕，东家（庄）先手");
    this.turn = this.dealer;
    this.drawFor(this.dealer, false);
    this.deadline = Date.now() + 120000;
  }

  handleQue(id, msg) {
    const seat = this.sides[id];
    if (seat == null) return { ok: false, error: "不在房间" };
    if (msg.t !== "que") return { ok: false, error: "请先定缺" };
    if (!SUITS.includes(msg.suit)) return { ok: false, error: "定缺花色不合法" };
    if (this.que[seat]) return { ok: false, error: "你已经定缺" };
    this.que[seat] = msg.suit;
    const suitName = { w: "万", s: "条", t: "筒" }[msg.suit];
    this.logEvent(`${SEAT_NAMES[seat]}定缺 ${suitName}`);
    this.history.push({ seat, event: `定缺 ${suitName}` });
    if (this.que.every((q) => q)) this.startPlayAfterQue();
    return { ok: true, board: true, bots: this.pendingBotIds() };
  }

  /* --------------------------------- 摸牌 --------------------------------- */
  drawFor(seat, gangDraw = false) {
    if (!this.wall.length) return false;
    const tile = this.wall.pop();
    this.hands[seat].push(tile); // 新摸的牌放在末尾（前端会把最后一张分开显示）
    this.turn = seat;
    this.drawn = true;
    this.gangFlower = !!gangDraw;
    this.deadline = Date.now() + 120000;
    if (this.phase === "play") this.drawnTile = tile;
    return true;
  }

  /* --------------------------------- 出牌 --------------------------------- */
  discardTile(seat, tile) {
    const hand = this.hands[seat];
    const i = hand.indexOf(tile);
    if (i < 0) return false;
    hand.splice(i, 1);
    this.hands[seat] = sortTiles(hand);
    this.discards[seat].push(tile);
    this.drawn = false;
    this.gangFlower = false;
    this.drawnTile = null;
    this.isFreshDealerDraw = false;
    this.lastDiscard = { seat, tile };
    this.logEvent(`${SEAT_NAMES[seat]} 打出 ${this.tileLabel(tile)}`);
    return true;
  }

  tileLabel(tile) {
    return `${tileNum(tile)}${["万", "条", "筒"][tileSuit(tile)]}`;
  }

  handleDiscard(id, msg) {
    const seat = this.sides[id];
    if (seat == null) return { ok: false, error: "不在房间" };
    if (this.claim) return { ok: false, error: "等待其他玩家响应" };
    if (this.turn !== seat) return { ok: false, error: "还没轮到你出牌" };
    if (!this.hu[seat] && this.drawn === false && this.pengPending !== seat) {
      // 正常情况只有刚摸牌（含碰后未摸牌）可出牌；这里不做严格拒绝，仅校验牌在手中
    }
    const tile = Number(msg.tile);
    if (!Number.isInteger(tile) || !this.hands[seat].includes(tile)) return { ok: false, error: "手牌中没有这张牌" };
    const q = this.que[seat];
    if (q) {
      const hasQue = this.hands[seat].some((t) => SUITS[tileSuit(t)] === q);
      if (hasQue && SUITS[tileSuit(tile)] !== q) return { ok: false, error: "必须先打光定缺花色的牌" };
    }
    this.pengPending = -1;
    if (!this.discardTile(seat, tile)) return { ok: false, error: "出牌失败" };
    return this.afterDiscard(seat, tile);
  }

  afterDiscard(seat, tile) {
    const eligible = [];
    const type = tileType(tile);
    const suit = SUITS[tileSuit(tile)];
    for (const s of this.activeSeats()) {
      if (s === seat) continue;
      let can = false;
      // 点炮胡
      const testHand = [...this.hands[s], tile];
      if (this.queCleared(s, testHand) && (canStandardWin(testHand, this.melds[s].length) || isSevenPairs(testHand, this.melds[s].length))) can = true;
      // 碰 / 明杠（缺门牌不能碰杠）
      if (this.que[s] !== suit) {
        const cnt = this.hands[s].filter((t) => tileType(t) === type).length;
        if (cnt >= 2) can = true;
        if (cnt >= 3 && this.wall.length > 0) can = true;
      }
      if (can) eligible.push(s);
    }
    this.claim = eligible.length
      ? { tile, eligible, responses: new Map(), from: seat, robGang: false, gangTile: tile }
      : null;
    if (this.claim) {
      this.pendingBotIdsCache = null;
      return { ok: true, board: true, bots: eligible.filter((s) => this.players[s] && this.players[s].isBot).map((s) => this.players[s].id) };
    }
    return this.advanceAfterNoClaim(seat);
  }

  advanceAfterNoClaim(discarder) {
    const next = this.nextActive(discarder);
    if (next < 0) return this.finishGame("blood");
    if (!this.drawFor(next, false)) return this.drawEnd("liuju");
    return { ok: true, board: true, bots: this.pendingBotIds() };
  }

  /* ------------------------------ 响应（碰杠胡） --------------------------- */
  handleClaim(id, msg) {
    const seat = this.sides[id];
    if (!this.claim) return { ok: false, error: "当前没有可响应的牌" };
    if (!this.claim.eligible.includes(seat)) return { ok: false, error: "你无法响应这张牌" };
    if (this.claim.responses.has(seat)) return { ok: false, error: "你已经响应过了" };
    const action = ["hu", "gang", "peng", "pass"].includes(msg.action) ? msg.action : "pass";
    let finalAction = action;
    if (action !== "pass" && action !== "hu" && this.claim.robGang) finalAction = "pass"; // 抢杠只能胡或过
    const type = tileType(this.claim.tile);
    const suit = SUITS[tileSuit(this.claim.tile)];
    if (finalAction === "hu") {
      if (!this.canHuWith(seat, this.hands[seat], this.claim.tile)) return { ok: false, error: "当前牌型不能胡" };
    } else if (finalAction === "gang") {
      const cnt = this.hands[seat].filter((t) => tileType(t) === type).length;
      if (this.claim.robGang) return { ok: false, error: "抢杠只能胡或过" };
      if (cnt < 3 || this.wall.length === 0) return { ok: false, error: "不能杠这张牌" };
      if (this.que[seat] === suit) return { ok: false, error: "定缺花色不能杠" };
    } else if (finalAction === "peng") {
      const cnt = this.hands[seat].filter((t) => tileType(t) === type).length;
      if (this.claim.robGang) return { ok: false, error: "抢杠只能胡或过" };
      if (cnt < 2) return { ok: false, error: "不能碰这张牌" };
      if (this.que[seat] === suit) return { ok: false, error: "定缺花色不能碰" };
    }
    this.claim.responses.set(seat, finalAction);
    const allDone = this.claim.eligible.every((s) => this.claim.responses.has(s));
    if (!allDone) return { ok: true, board: false, bots: [] };
    return this.resolveClaim();
  }

  removeDiscardOf(discarder, tile) {
    const d = this.discards[discarder];
    const i = d.lastIndexOf(tile);
    if (i >= 0) d.splice(i, 1);
  }

  resolveClaim() {
    const claim = this.claim;
    this.claim = null;
    const tile = claim.tile;
    const type = tileType(tile);
    const responses = claim.responses;
    const eligible = claim.eligible;

    // 1) 胡：按出牌者下家顺序，一炮多响全部生效；抢杠胡由被抢杠者付款。
    const huSeats = eligible.filter((s) => responses.get(s) === "hu");
    if (huSeats.length) {
      if (claim.robGang) {
        // 被抢的牌仍在补杠者手中（按牌型删除任意一张同牌）
        const gangSeat = claim.from;
        const hi = this.hands[gangSeat].findIndex((t) => tileType(t) === tileType(tile));
        if (hi >= 0) this.hands[gangSeat].splice(hi, 1);
        this.pendingGang = null;
      } else {
        this.removeDiscardOf(claim.from, tile);
      }
      const payer = claim.robGang ? claim.from : claim.from;
      let totalFan = 0;
      for (const w of huSeats) {
        this.hands[w] = sortTiles([...this.hands[w], tile]);
        const sc = scoreSichuanHu(this.hands[w], this.melds[w], { selfDraw: false, robGang: !!claim.robGang, lastTile: this.wall.length === 0 });
        this.hu[w] = true;
        this.fanDetail[w] = sc;
        this.pay(payer, w, sc.fan);
        totalFan += sc.fan;
        this.logEvent(`${SEAT_NAMES[w]} ${claim.robGang ? "抢杠胡" : "胡牌"} ${this.tileLabel(tile)}（${sc.patterns.join("、")} ${sc.fan} 番）`);
        this.history.push({ seat: w, event: `胡 ${this.tileLabel(tile)}`, fan: sc.fan, patterns: sc.patterns });
      }
      this.hands = this.hands.map((h, s) => (this.hu[s] ? h : h));
      this.drawn = false;
      this.gangFlower = false;
      this.lastDiscard = { seat: claim.from, tile, claimed: "hu" };
      // 血战到底：胡牌者离场；若只剩一家未胡或牌墙已空，结束本局。
      const active = this.activeSeats();
      if (active.length <= 1) return this.finishGame("blood");
      if (this.wall.length === 0) return this.drawEnd("liuju");
      const next = this.nextActive(claim.from);
      if (next < 0) return this.finishGame("blood");
      this.drawFor(next, false);
      return { ok: true, board: true, bots: this.pendingBotIds(), info: `本张牌共 ${huSeats.length} 家胡牌` };
    }

    // 2) 抢杠无人胡：补杠完成
    if (claim.robGang) {
      const res = this.completeBuGang(claim.from, tile);
      return res;
    }

    // 3) 杠（明杠：放杠者付 2 分）
    const gangSeat = eligible.find((s) => responses.get(s) === "gang");
    if (gangSeat != null) {
      this.removeDiscardOf(claim.from, tile);
      const hand = this.hands[gangSeat];
      let removed = 0;
      this.hands[gangSeat] = hand.filter((t) => {
        if (tileType(t) === type && removed < 3) { removed++; return false; }
        return true;
      });
      this.melds[gangSeat].push({ type: "gang", tile: type * 4, from: claim.from, kind: "ming" });
      this.pay(claim.from, gangSeat, 2); // 直杠/刮风：放杠者付 2 分
      this.history.push({ seat: gangSeat, event: `直杠 ${this.tileLabel(tile)}` });
      this.logEvent(`${SEAT_NAMES[gangSeat]} 直杠 ${this.tileLabel(tile)}（${SEAT_NAMES[claim.from]} 付 2 分）`);
      this.drawn = false;
      this.gangFlower = false;
      this.lastDiscard = { seat: claim.from, tile, claimed: "gang" };
      if (!this.drawFor(gangSeat, true)) return this.drawEnd("liuju");
      return { ok: true, board: true, bots: this.pendingBotIds() };
    }

    // 4) 碰
    const pengSeat = eligible.find((s) => responses.get(s) === "peng");
    if (pengSeat != null) {
      this.removeDiscardOf(claim.from, tile);
      const hand = this.hands[pengSeat];
      let removed = 0;
      this.hands[pengSeat] = hand.filter((t) => {
        if (tileType(t) === type && removed < 2) { removed++; return false; }
        return true;
      });
      this.melds[pengSeat].push({ type: "peng", tile: type * 4, from: claim.from });
      this.turn = pengSeat;
      this.drawn = false;
      this.gangFlower = false;
      this.pengPending = pengSeat;
      this.lastDiscard = { seat: claim.from, tile, claimed: "peng" };
      this.history.push({ seat: pengSeat, event: `碰 ${this.tileLabel(tile)}` });
      this.logEvent(`${SEAT_NAMES[pengSeat]} 碰 ${this.tileLabel(tile)}`);
      return { ok: true, board: true, bots: this.pendingBotIds() };
    }

    // 5) 全部过：下家摸牌
    this.lastDiscard = { seat: claim.from, tile, claimed: "pass" };
    return this.advanceAfterNoClaim(claim.from);
  }

  /* -------------------------------- 自摸/杠 ------------------------------- */
  handleSelfHu(id) {
    const seat = this.sides[id];
    if (!this.drawn || this.turn !== seat) return { ok: false, error: "当前不能自摸胡" };
    if (!this.canHuWith(seat, this.hands[seat])) return { ok: false, error: "当前牌型不能胡" };
    const sc = scoreSichuanHu(this.hands[seat], this.melds[seat], {
      selfDraw: true, gangFlower: this.gangFlower, lastTile: this.wall.length === 0,
      tianHu: this.isFreshDealerDraw && seat === this.dealer && this.discards.every((d) => d.length === 0) && this.melds.every((m) => m.length === 0),
    });
    this.fanDetail[seat] = sc;
    const payers = this.activeSeats().filter((s) => s !== seat);
    for (const p of payers) this.pay(p, seat, sc.fan);
    this.hu[seat] = true;
    this.drawn = false;
    this.gangFlower = false;
    this.logEvent(`${SEAT_NAMES[seat]} 自摸（${sc.patterns.join("、")} ${sc.fan} 番）`);
    this.history.push({ seat, event: "自摸", fan: sc.fan, patterns: sc.patterns });
    const active = this.activeSeats();
    if (active.length <= 1) return this.finishGame("blood");
    if (this.wall.length === 0) return this.drawEnd("liuju");
    const next = this.nextActive(seat);
    this.drawFor(next, false);
    return { ok: true, board: true, bots: this.pendingBotIds() };
  }

  handleGang(id, msg) {
    const seat = this.sides[id];
    if (this.claim) return { ok: false, error: "请先响应打出的牌" };
    if (this.turn !== seat || !this.drawn) return { ok: false, error: "当前不能杠牌" };
    const type = Math.floor(Number(msg.tile) / 4);
    if (!Number.isInteger(type) || type < 0 || type > 26) return { ok: false, error: "杠牌参数不合法" };
    const suit = SUITS[Math.floor(type / 9)];
    if (this.que[seat] === suit) return { ok: false, error: "定缺花色不能杠" };
    if (this.wall.length === 0) return { ok: false, error: "牌墙已空，不能杠牌" };
    const tile = type * 4;
    const actualTile = this.hands[seat].find((t) => tileType(t) === type);
    if (actualTile == null) return { ok: false, error: "手牌中没有这张牌" };
    const same = this.hands[seat].filter((t) => tileType(t) === type).length;
    const peng = this.melds[seat].find((m) => m.type === "peng" && tileType(m.tile) === type);
    if (same >= 4) {
      // 暗杠：立即完成，三家各付 2 分
      let removed = 0;
      this.hands[seat] = this.hands[seat].filter((t) => {
        if (tileType(t) === type && removed < 4) { removed++; return false; }
        return true;
      });
      this.hands[seat] = sortTiles(this.hands[seat]);
      this.melds[seat].push({ type: "gang", tile, kind: "an" });
      for (const p of this.activeSeats()) if (p !== seat) this.pay(p, seat, 2);
      this.history.push({ seat, event: `暗杠 ${this.tileLabel(tile)}` });
      this.logEvent(`${SEAT_NAMES[seat]} 暗杠（下雨，每家 2 分）`);
      this.drawn = false;
      this.gangFlower = false;
      if (!this.drawFor(seat, true)) return this.drawEnd("liuju");
      return { ok: true, board: true, bots: this.pendingBotIds() };
    }
    if (same >= 1 && peng) {
      // 补杠（巴杠）：先检查其他玩家能否抢杠胡
      const eligible = [];
      for (const s of this.activeSeats()) {
        if (s === seat) continue;
        if (this.canHuWith(s, this.hands[s], actualTile)) eligible.push(s);
      }
      if (eligible.length) {
        this.claim = { tile: actualTile, eligible, responses: new Map(), from: seat, robGang: true, gangTile: actualTile };
        this.pendingGang = { seat, tile: actualTile, type };
        this.drawn = false; // 抢杠响应期间，补杠者不能摸打
        this.logEvent(`${SEAT_NAMES[seat]} 补杠 ${this.tileLabel(actualTile)}，等待抢杠响应`);
        return { ok: true, board: true, bots: eligible.filter((s) => this.players[s] && this.players[s].isBot).map((s) => this.players[s].id) };
      }
      return this.completeBuGang(seat, actualTile);
    }
    return { ok: false, error: "没有可杠的牌" };
  }

  completeBuGang(seat, tile) {
    const type = tileType(tile);
    const idx = this.hands[seat].findIndex((t) => tileType(t) === type);
    if (idx < 0) return { ok: false, error: "手牌中没有补杠的牌" };
    this.hands[seat].splice(idx, 1);
    const peng = this.melds[seat].find((m) => m.type === "peng" && tileType(m.tile) === type);
    if (!peng) return { ok: false, error: "没有对应的碰牌" };
    peng.type = "gang";
    peng.kind = "bu";
    peng.tile = type * 4;
    for (const p of this.activeSeats()) if (p !== seat) this.pay(p, seat, 1); // 巴杠：每家 1 分
    this.history.push({ seat, event: `补杠 ${this.tileLabel(tile)}` });
    this.logEvent(`${SEAT_NAMES[seat]} 补杠 ${this.tileLabel(tile)}（每家 1 分）`);
    this.drawn = false;
    this.gangFlower = false;
    this.claim = null;
    this.pendingGang = null;
    this.turn = seat;
    if (!this.drawFor(seat, true)) return this.drawEnd("liuju");
    return { ok: true, board: true, bots: this.pendingBotIds() };
  }

  /* ------------------------------ 流局与结算 ------------------------------ */
  drawEnd(reason = "liuju") {
    // 查花猪 + 查大叫（剩余未胡且未离场玩家）
    const remain = this.activeSeats();
    const flower = new Map();
    for (const s of remain) flower.set(s, !this.queCleared(s));
    const ready = new Map();
    for (const s of remain) if (!flower.get(s)) ready.set(s, this.isReady(s));
    // 查花猪：花猪赔给其余所有未离场玩家（含已胡玩家）16 分
    for (const s of remain) {
      if (!flower.get(s)) continue;
      for (let p = 0; p < 4; p++) {
        if (p === s || this.dead[p]) continue;
        this.pay(s, p, 16);
      }
      this.fanDetail[s] = { fan: -16, patterns: ["花猪"] };
      this.history.push({ seat: s, event: "花猪", fan: -16, patterns: ["花猪"] });
    }
    // 查大叫：未听牌的未胡玩家赔给听牌玩家 8 分（花猪不再重复赔）
    for (const s of remain) {
      if (flower.get(s) || ready.get(s)) continue;
      for (const w of remain) {
        if (w !== s && !flower.get(w) && ready.get(w)) {
          this.pay(s, w, 8);
        }
      }
      this.history.push({ seat: s, event: "未听牌（查大叫）" });
    }
    return this.finishGame(reason);
  }

  finishGame(reason = "blood") {
    if (this.phase === "over") return { ok: true, board: false, over: this.overPayload(reason) };
    this.phase = "over";
    this.over = true;
    this.resultReason = reason;
    this.claim = null;
    this.pendingGang = null;
    this.drawn = false;
    this.deadline = 0;
    this.lastEvent = reason === "blood" ? "血战到底，本局结束" : "牌墙摸完，流局结算";
    return { ok: true, board: true, over: this.overPayload(reason) };
  }

  overPayload(reason) {
    const rows = this.players.map((p, i) => ({
      id: p.id, name: p.name, seat: i, value: this.score[i] || 0,
      fan: { patterns: this.fanDetail[i] ? this.fanDetail[i].patterns : [] },
    })).sort((a, b) => b.value - a.value || a.seat - b.seat);
    const winSeat = rows.length ? rows[0].seat : 0;
    this.winnerSeat = rows[0] ? rows[0].id : "";
    return {
      t: "over", game: "mahjong", reason,
      winner: rows[0] ? rows[0].id : "", winnerSeat: winSeat,
      ranking: rows,
    };
  }

  resign(playerId) {
    const seat = this.sides[playerId];
    if (seat == null || this.over) return { ok: false, error: "当前不能认输" };
    this.dead[seat] = true;
    this.logEvent(`${SEAT_NAMES[seat]} 认输离场`);
    if (this.claim) this.claim.eligible = this.claim.eligible.filter((s) => s !== seat);
    if (this.claim && this.claim.eligible.length && this.claim.eligible.every((s) => this.claim.responses.has(s))) {
      const res = this.resolveClaim();
      return res.ok ? res : { ok: true, board: true };
    }
    if (this.claim && this.claim.eligible.length === 0) {
      const from = this.claim.from;
      this.claim = null;
      return { ok: true, board: true, bots: this.pendingBotIds() };
    }
    if (this.phase === "que") {
      if (this.que.every((q, s) => q || this.dead[s])) this.startPlayAfterQue();
      return { ok: true, board: true, bots: this.pendingBotIds() };
    }
    const active = this.activeSeats();
    if (active.length <= 1) return this.finishGame("blood");
    if (this.turn === seat && !this.claim) {
      const next = this.nextActive(seat);
      if (next < 0) return this.finishGame("blood");
      if (!this.drawFor(next, false)) return this.drawEnd("liuju");
    }
    return { ok: true, board: true, bots: this.pendingBotIds() };
  }

  /* ------------------------------- 对外协议 ------------------------------- */
  handle(playerId, msg) {
    if (this.over) return { ok: false, error: "对局已结束" };
    if (!msg || typeof msg.t !== "string") return { ok: false, error: "无效消息" };
    if (msg.t === "resign") return this.resign(playerId);
    if (this.phase === "que") return this.handleQue(playerId, msg);
    if (this.claim) {
      if (msg.t === "claim") return this.handleClaim(playerId, msg);
      return { ok: false, error: "请先响应打出的牌" };
    }
    const seat = this.sides[playerId];
    if (msg.t === "hu") return this.handleSelfHu(playerId);
    if (msg.t === "mjgang") return this.handleGang(playerId, msg);
    if (msg.t === "discard") return this.handleDiscard(playerId, msg);
    if (msg.t === "claim") return { ok: false, error: "当前没有需要响应的牌" };
    void seat;
    return { ok: false, error: "未知操作" };
  }

  boardFor(playerId) {
    const mySeat = this.sides[playerId] ?? 0;
    const claim = this.claim
      ? { tile: this.claim.tile, eligible: this.claim.eligible.filter((s) => !this.claim.responses.has(s)), robGang: !!this.claim.robGang }
      : null;
    const pendingClaimTiles = {};
    const state = {
      phase: this.phase === "over" ? "over" : this.phase,
      drawn: this.drawn,
      turn: this.turn,
      dealer: this.dealer,
      players: this.players.map((p, i) => ({
        seat: i,
        que: this.que[i],
        hu: this.hu[i],
        dead: this.dead[i],
        handCount: this.hands[i].length,
        melds: this.melds[i].map((m) => ({ ...m })),
        discards: this.discards[i].slice(),
        hand: i === mySeat ? this.hands[i].slice() : [],
      })),
      wallCount: this.wall.length,
      lastDiscard: this.lastDiscard ? { ...this.lastDiscard } : null,
      claim,
      gangFlower: this.gangFlower,
      score: this.score.slice(),
      que: this.que.slice(),
      hu: this.hu.slice(),
      dead: this.dead.slice(),
      fanDetail: this.fanDetail.map((f) => (f ? { patterns: f.patterns.slice(), fan: f.fan } : null)),
      lastEvent: this.lastEvent,
      history: this.history.slice(-60),
      mySeat,
      deadline: this.over ? 0 : Date.now() + 120000,
    };
    void pendingClaimTiles;
    return {
      t: "board", game: "mahjong", sides: { ...this.sides }, turn: this.turn,
      winner: this.over ? (this.overPayload(this.resultReason || "blood").winnerSeat ?? -1) : -1,
      reason: this.over ? this.resultReason : "", state, deadline: state.deadline,
    };
  }

  pendingBotIds() {
    const out = [];
    const isBot = (s) => this.players[s] && this.players[s].isBot;
    if (this.over) return out;
    if (this.phase === "que") {
      for (let s = 0; s < 4; s++) if (isBot(s) && !this.que[s] && !this.dead[s]) out.push(this.players[s].id);
      return out;
    }
    if (this.claim) {
      for (const s of this.claim.eligible) if (isBot(s) && !this.claim.responses.has(s)) out.push(this.players[s].id);
      return out;
    }
    if (isBot(this.turn) && !this.hu[this.turn] && !this.dead[this.turn]) out.push(this.players[this.turn].id);
    return out;
  }

  /* --------------------------------- 机器人 ------------------------------- */
  botMove(playerId) {
    const seat = this.sides[playerId];
    if (seat == null || this.over) return null;
    if (this.phase === "que") {
      if (this.que[seat]) return null;
      const cnt = [0, 0, 0];
      for (const t of this.hands[seat]) cnt[tileSuit(t)]++;
      let best = 0;
      for (let s = 1; s < 3; s++) if (cnt[s] < cnt[best]) best = s;
      return { t: "que", suit: SUITS[best] };
    }
    if (this.claim) {
      if (!this.claim.eligible.includes(seat) || this.claim.responses.has(seat)) return null;
      const tile = this.claim.tile;
      const type = tileType(tile);
      const suit = SUITS[tileSuit(tile)];
      if (this.canHuWith(seat, this.hands[seat], tile)) return { t: "claim", action: "hu" };
      if (this.claim.robGang) return { t: "claim", action: "pass" };
      const cnt = this.hands[seat].filter((t) => tileType(t) === type).length;
      if (this.que[seat] !== suit && this.wall.length > 0 && cnt >= 3) return { t: "claim", action: "gang" };
      // 碰：只在手牌较少或对子不拆听牌时碰；简化策略：非缺门且有 2 张即碰
      if (this.que[seat] !== suit && cnt >= 2) return { t: "claim", action: "peng" };
      return { t: "claim", action: "pass" };
    }
    if (this.turn !== seat) return null;
    const hand = this.hands[seat];
    if (this.drawn) {
      if (this.canHuWith(seat, hand)) return { t: "hu" };
      // 暗杠 / 补杠
      if (this.wall.length > 0) {
        const counts = new Map();
        for (const t of hand) counts.set(tileType(t), (counts.get(tileType(t)) || 0) + 1);
        for (const [type, c] of counts) {
          if (SUITS[Math.floor(type / 9)] === this.que[seat]) continue;
          const hasPeng = this.melds[seat].some((m) => m.type === "peng" && tileType(m.tile) === type);
          if (c >= 4 || (c >= 1 && hasPeng)) {
            if (Math.random() < 0.8) return { t: "mjgang", tile: type * 4 };
          }
        }
      }
    }
    return { t: "discard", tile: this.chooseDiscard(seat) };
  }

  chooseDiscard(seat) {
    const hand = this.hands[seat];
    const q = this.que[seat];
    const queTiles = hand.filter((t) => SUITS[tileSuit(t)] === q);
    if (queTiles.length) {
      // 优先打缺门牌里最孤立/最大的一张
      return queTiles.slice().sort((a, b) => tileNum(b) - tileNum(a))[0];
    }
    const counts = new Map();
    for (const t of hand) counts.set(tileType(t), (counts.get(tileType(t)) || 0) + 1);
    let worst = hand[0], worstScore = Infinity;
    for (const t of hand) {
      const type = tileType(t), n = type % 9;
      let score = (counts.get(type) || 0) * 10;
      // 邻接牌价值
      const base = type - n;
      for (let d = -2; d <= 2; d++) {
        if (d === 0) continue;
        const nn = n + d;
        if (nn < 0 || nn > 8) continue;
        score += (counts.get(base + nn) || 0) * (Math.abs(d) === 1 ? 3 : 1);
      }
      if (n === 0 || n === 8) score -= 1.5;
      if (score < worstScore || (score === worstScore && tileNum(t) > tileNum(worst))) { worstScore = score; worst = t; }
    }
    return worst;
  }
}
