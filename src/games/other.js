import {
  D, rankOf, isRed, makeDeck, shuffle, sortHand, analyze, beats, removeCards, findHint, hasBeatingPlay,
} from "./cards.js";
import { DdzEngine } from "./ddz.js";
import {
  T, resolvePlay, findHintFor, gdIsSpecial, gdTier, gdValue, gdLevelRank,
  removeFromHand,
} from "./combos.js";

/* ------------------------------ 跑得快 (PDK) ------------------------------ */

export class PdkEngine extends DdzEngine {
  constructor(opts) {
    super({ ...opts, players: 3 });
    this.gameType = "pdk";
    this.leader = 0;
    this.firstTrick = true;
    this.startPdk();
  }

  // Override deal so no DDZ bottom/calling state is used.
  deal() {
    this.hands = [[], [], []];
    this.bottom = [];
  }

  startPdk() {
    // 48 cards: remove both jokers, three 2s and one A (♠A).
    const full = makeDeck(1).filter((c) => c < 52);
    const twos = full.filter((c) => rankOf(c) === 15);
    const aces = full.filter((c) => rankOf(c) === 14);
    const remove = new Set([...twos.slice(0, 3), aces[aces.length - 1]]);
    const deck = shuffle(full.filter((c) => !remove.has(c)));
    this.hands = [sortHand(deck.slice(0, 16)), sortHand(deck.slice(16, 32)), sortHand(deck.slice(32, 48))];
    this.leader = this.hands.findIndex((h) => h.includes(3));
    if (this.leader < 0) this.leader = 0;
    this.phase = "playing";
    this.currentSeat = this.leader;
    this.actionSeat = this.leader;
    this.landlord = -1;
    this.lastPlay = null;
    this.prevCombo = null;
    this.firstTrick = true;
    this.passCount = 0;
    this.multiplier = 1;
    this.bombCount = 0;
    this.bombMultiplier = 1;
    this.playedCards = [];
    this.playCounts = [0, 0, 0];
    this.spring = false;
    this.scoreDelta = null;
    this.beansDelta = null;
    this.finalMultiplier = 1;
    this.winnerSeat = -1;
    this.gameId = "g" + crypto.randomUUID().replaceAll("-", "");
    this.replayMoves = [{ type: "bid_end", landlord: -1 }];
    this.history = [];
  }

  canPassFor(seat) {
    if (this.phase !== "playing" || seat !== this.actionSeat) return false;
    if (!this.lastPlay || this.lastPlay.seat === seat) return false;
    if (this.firstTrick) return !hasBeatingPlay(this.hands[seat], this.prevCombo);
    return !hasBeatingPlay(this.hands[seat], this.prevCombo);
  }

  viewFor(seat) {
    const v = super.viewFor(seat);
    v.gameType = "pdk";
    v.phase = this.phase;
    v.leader = this.leader;
    v.landlord = -1;
    v.myRole = null;
    v.firstTrick = this.firstTrick;
    v.canPass = this.canPassFor(seat);
    v.callSeat = -1;
    v.grabSeat = -1;
    v.doubleDone = [true, true, true];
    v.doubleChoices = [1, 1, 1];
    v.actionSeat = this.phase === "settled" ? -1 : this.actionSeat;
    v.currentSeat = this.phase === "playing" ? this.actionSeat : this.phase === "settled" ? this.winnerSeat : this.currentSeat;
    v.prevCombo = this.prevCombo;
    return v;
  }

  handle(seat, msg) {
    if (!msg || typeof msg.t !== "string") return { ok: false, error: "无效消息" };
    if (msg.t === "play") return this.onPlay(seat, msg.cards);
    if (msg.t === "pass") return this.onPass(seat);
    if (msg.t === "hint") return this.onHint(seat);
    return { ok: false, error: "未知操作" };
  }

  onPlay(seat, cards) {
    if (this.phase !== "playing" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你出牌" };
    if (!Array.isArray(cards) || !cards.length) return { ok: false, error: "请选择要出的牌" };
    if (new Set(cards).size !== cards.length) return { ok: false, error: "提交了重复的牌" };
    const hand = this.hands[seat];
    if (cards.some((c) => !Number.isInteger(c) || !hand.includes(c))) return { ok: false, error: "手牌中没有这些牌" };
    if (this.firstTrick && !cards.includes(3)) return { ok: false, error: "首手必须包含 ♠3" };
    if (this.firstTrick && !hand.includes(3)) return { ok: false, error: "首手必须包含 ♠3" };
    const combo = analyze(cards);
    if (combo.type === D.INVALID) return { ok: false, error: "牌型不合法" };
    const mustBeat = this.lastPlay && this.lastPlay.seat !== seat;
    if (mustBeat && !beats(combo, this.prevCombo)) {
      if (this.firstTrick) {
        // Leading ♠3 is always allowed when it is the first play of the game.
        if (!(this.firstTrick && !mustBeat)) return { ok: false, error: "牌不够大或牌型不匹配" };
      } else return { ok: false, error: "牌不够大或牌型不匹配" };
    }
    if (this.firstTrick && !mustBeat) {
      if (!cards.includes(3)) return { ok: false, error: "首手必须包含 ♠3" };
    }
    this.hands[seat] = sortHand(removeCards(hand, cards));
    this.lastPlay = { seat, cards: cards.slice(), combo: { type: combo.type, value: combo.value, length: combo.length } };
    // First trick only applies to the opening play; a follow-up player may beat it without ♠3.
    this.prevCombo = this.lastPlay.combo;
    this.playedCards.push(...cards);
    this.playCounts[seat]++;
    this.passCount = 0;
    this.firstTrick = false;
    this.currentSeat = seat;
    this.replayMoves.push({ type: "play", seat, cards: cards.slice() });
    if (combo.type === D.BOMB || combo.type === D.ROCKET) {
      this.bombCount++;
      this.bombMultiplier = 2 ** this.bombCount;
      this.multiplier = this.bombMultiplier;
    }
    if (this.hands[seat].length === 0) {
      this.settlePdk(seat);
      return { ok: true, settle: true, botSeats: [] };
    }
    const next = this.nextSeat(seat);
    this.actionSeat = next;
    return { ok: true, botSeats: [next], cards };
  }

  onPass(seat) {
    if (this.phase !== "playing" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你操作" };
    if (!this.lastPlay || this.lastPlay.seat === seat) return { ok: false, error: "首出必须出牌" };
    if (hasBeatingPlay(this.hands[seat], this.prevCombo)) return { ok: false, error: "有大必出：能压过上家时必须出牌" };
    this.replayMoves.push({ type: "pass", seat });
    this.passCount++;
    const leader = this.lastPlay.seat;
    if (this.passCount >= 2) {
      this.passCount = 0;
      this.lastPlay = null;
      this.prevCombo = null;
      this.actionSeat = leader;
      return { ok: true, botSeats: [leader] };
    }
    const next = this.nextSeat(seat);
    this.actionSeat = next;
    return { ok: true, botSeats: [next] };
  }

  settlePdk(winnerSeat) {
    this.phase = "settled";
    this.winnerSeat = winnerSeat;
    this.actionSeat = -1;
    this.currentSeat = winnerSeat;
    const mult = Math.max(1, this.multiplier);
    const delta = [0, 0, 0];
    for (let s = 0; s < 3; s++) {
      if (s === winnerSeat) continue;
      const left = this.hands[s].length;
      const pay = Math.min(this.cap, (left <= 1 ? 1 : left) * this.base * mult);
      delta[s] = -pay;
      delta[winnerSeat] += pay;
    }
    this.scoreDelta = delta;
    this.beansDelta = delta.slice();
    this.finalMultiplier = mult;
    this.stake = Math.abs(delta[0]);
    this.revealed = {};
    for (let s = 0; s < 3; s++) this.revealed[s] = this.hands[s].slice();
  }

  botMove(seat) {
    if (this.phase === "settled") return null;
    if (this.phase === "playing" && this.actionSeat === seat) {
      const previous = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
      if (this.firstTrick && seat === this.leader) {
        const c3 = this.hands[seat].find((c) => c === 3);
        if (c3 != null) {
          // Lead ♠3 together with the lowest single that keeps the combo legal.
          const others = this.hands[seat].filter((c) => c !== c3).sort((a, b) => rankOf(a) - rankOf(b));
          for (const o of others) {
            const combo = analyze([c3, o]);
            if (combo.type !== D.INVALID) return { t: "play", cards: [c3, o] };
          }
          return { t: "play", cards: [c3] };
        }
      }
      if (previous && !hasBeatingPlay(this.hands[seat], previous)) return { t: "pass" };
      const hint = findHint(this.hands[seat], previous);
      if (!hint) return { t: "pass" };
      return { t: "play", cards: hint.cards };
    }
    return null;
  }

  replayData(players) {
    return {
      multiplier: this.multiplier,
      finalMultiplier: this.finalMultiplier,
      spring: false,
      wildValue: null,
      winnerSeat: this.winnerSeat,
      bottomCards: [],
      winnerTeam: "pdk",
      players: players.map((p) => ({ name: p.name })),
      history: this.replayMoves.map((m) =>
        m.type === "bid_end" ? { type: "bid_end", landlord: -1 } : m,
      ),
    };
  }
}

/* ============================ 四人斗地主 (DDZ4) ============================ */

export class Ddz4Engine {
  constructor({ roomId, base = 1, cap = 10000 }) {
    this.roomId = roomId;
    this.gameType = "ddz4";
    this.mode = "ddz4";
    this.base = base;
    this.cap = cap;
    this.playerCount = 4;
    this.handleMode = "ddz4";
    this.reset();
  }

  reset() {
    this.gameId = "g" + crypto.randomUUID().replaceAll("-", "");
    this.deal();
  }

  deal() {
    const deck = shuffle(makeDeck(2));
    this.hands = [0, 1, 2, 3].map((s) => sortHand(deck.slice(s * 25, (s + 1) * 25)));
    this.bottom = sortHand(deck.slice(100, 108));
    this.bottomCards = null;
    this.phase = "bidding";
    this.bidSeat = 0;
    this.bidHistory = [];
    this.highestBid = { seat: -1, score: 0 };
    this.landlord = -1;
    this.currentSeat = -1;
    this.actionSeat = 0;
    this.lastPlay = null;
    this.prevCombo = null;
    this.multiplier = 1;
    this.bombMultiplier = 1;
    this.bombFactor = 1;
    this.bombCount = 0;
    this.bottomMultiplier = 1;
    this.bottomLabel = "";
    this.doubleChoices = [1, 1, 1, 1];
    this.doubleDone = [true, true, true, true];
    this.winnerSeat = -1;
    this.scoreDelta = null;
    this.beansDelta = null;
    this.stake = 0;
    this.spring = false;
    this.forfeited = false;
    this.finalMultiplier = 1;
    this.newRound = false;
    this.upgrade = 0;
    this.upgradeTeam = -1;
    this.passA = false;
    this.matchOver = false;
    this.playedCards = [];
    this.revealed = {};
    this.passCount = 0;
    this.playCounts = [0, 0, 0, 0];
    this.replayMoves = [];
    this.history = [];
    this.ctx = { mode: "ddz4" };
  }

  nextSeat(seat) {
    return (seat + 1) % 4;
  }

  activeCount() {
    return 4;
  }

  handCounts() {
    return this.hands.map((h) => h.length);
  }

  viewFor(seat) {
    const settled = this.phase === "settled";
    const revealed = {};
    if (settled) for (let s = 0; s < 4; s++) revealed[s] = this.hands[s].slice();
    const prev = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
    return {
      phase: this.phase,
      roomId: this.roomId,
      gameId: this.gameId,
      base: this.base,
      gameType: "ddz4",
      mode: "ddz4",
      playerCount: 4,
      dealStyle: "normal",
      mySeat: seat,
      myRole: seat === this.landlord ? "landlord" : "farmer",
      myHand: this.hands[seat].slice(),
      handCounts: this.handCounts(),
      revealed,
      teams: null,
      myTeam: null,
      teammateSeat: -1,
      teammateHand: null,
      bidSeat: this.phase === "bidding" ? this.bidSeat : -1,
      bidHistory: this.bidHistory,
      highestBid: this.highestBid,
      discardPicked: null,
      firstTeam: 0,
      discarders: null,
      landlord: this.landlord,
      currentSeat: this.phase === "playing" ? this.actionSeat : this.currentSeat,
      actionSeat: this.phase === "settled" ? -1 : this.actionSeat,
      lastPlay: this.lastPlay,
      prevCombo: this.prevCombo,
      multiplier: this.multiplier,
      bombMultiplier: this.bombMultiplier,
      bombCount: this.bombCount,
      bottomMultiplier: this.bottomMultiplier,
      bottomLabel: this.bottomLabel,
      bottomCards: this.landlord >= 0 ? this.bottomCards : null,
      winnerSeat: this.winnerSeat,
      winTeam: null,
      scoreDelta: this.scoreDelta,
      beansDelta: this.beansDelta,
      stake: this.stake,
      spring: this.spring,
      forfeited: this.forfeited,
      finalMultiplier: this.finalMultiplier,
      newRound: this.newRound,
      wildValue: null,
      wildValue2: null,
      swapPicked: null,
      preMultiplier: 1,
      callHistory: [],
      grabHistory: [],
      grabMultiplier: 1,
      ming: {},
      mingMultiplier: 1,
      doubleChoices: this.doubleChoices.slice(),
      doubleDone: this.doubleDone.slice(),
      canPass: this.phase === "playing" && !!prev,
      playedCards: this.playedCards,
      level: 0,
      levels: null,
      dealNo: 0,
      wildIds: [],
      tribute: null,
      finishOrder: [],
      positions: null,
      upgrade: this.upgrade,
      upgradeTeam: this.upgradeTeam,
      passA: this.passA,
      matchOver: this.matchOver,
    };
  }

  handle(seat, msg) {
    if (!msg || typeof msg.t !== "string") return { ok: false, error: "无效消息" };
    if (msg.t === "bid") return this.onBid(seat, Number(msg.score));
    if (msg.t === "play") return this.onPlay(seat, msg.cards);
    if (msg.t === "pass") return this.onPass(seat);
    if (msg.t === "hint") {
      if (this.phase !== "playing" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你出牌" };
      const prev = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
      const hint = findHintFor(this.hands[seat], prev, this.ctx);
      return hint ? { ok: true, hint: hint.cards } : { ok: false, error: "没有能压过的牌，只能不出" };
    }
    return { ok: false, error: "未知操作" };
  }

  onBid(seat, score) {
    if (this.phase !== "bidding" || seat !== this.bidSeat) return { ok: false, error: "还没轮到你叫分" };
    const s = [0, 1, 2, 3].includes(score) ? score : 0;
    if (s !== 0 && s <= this.highestBid.score) return { ok: false, error: "叫分必须高于当前最高分" };
    this.bidHistory.push({ seat, score: s });
    this.replayMoves.push({ type: "bid", seat, score: s });
    if (s > this.highestBid.score) this.highestBid = { seat, score: s };
    if (this.bidHistory.length >= 4 || this.highestBid.score === 3) {
      if (this.highestBid.seat < 0) {
        this.deal();
        return { ok: true, info: "四家都不叫，重新发牌", botSeats: [this.actionSeat], redeal: true };
      }
      this.landlord = this.highestBid.seat;
      this.hands[this.landlord] = sortHand([...this.hands[this.landlord], ...this.bottom]);
      this.bottomCards = this.bottom.slice();
      this.phase = "playing";
      this.bidSeat = -1;
      this.currentSeat = this.landlord;
      this.actionSeat = this.landlord;
      this.lastPlay = null;
      this.prevCombo = null;
      this.passCount = 0;
      this.multiplier = Math.max(1, this.highestBid.score);
      this.bombFactor = 1;
      this.bombMultiplier = 1;
      this.replayMoves.push({ type: "bid_end", landlord: this.landlord });
      return { ok: true, info: `地主是 ${this.landlord + 1} 号位（${this.highestBid.score} 分）`, botSeats: [this.actionSeat], playing: true };
    }
    this.bidSeat = this.nextSeat(this.bidSeat);
    this.actionSeat = this.bidSeat;
    return { ok: true, info: `${seat + 1}号位 ${s ? `叫 ${s} 分` : "不叫"}`, botSeats: [this.bidSeat] };
  }

  onPlay(seat, cards) {
    if (this.phase !== "playing" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你出牌" };
    if (!Array.isArray(cards) || !cards.length) return { ok: false, error: "请选择要出的牌" };
    const hand = this.hands[seat];
    if (new Set(cards).size !== cards.length || cards.some((c) => !hand.includes(c))) {
      return { ok: false, error: "手牌中没有这些牌" };
    }
    const mustBeat = this.lastPlay && this.lastPlay.seat !== seat;
    const combo = resolvePlay(cards, this.ctx, mustBeat ? this.prevCombo : null);
    if (!combo || combo.type === D.INVALID) {
      return { ok: false, error: mustBeat ? "牌不够大或牌型不匹配" : "牌型不合法" };
    }
    this.hands[seat] = sortHand(removeFromHand(hand, cards));
    const cv = { type: combo.type, value: combo.value, length: combo.length };
    if (combo.tier != null) cv.tier = combo.tier;
    if (combo.bombKind) cv.bombKind = combo.bombKind;
    this.lastPlay = { seat, cards: cards.slice(), combo: cv };
    this.prevCombo = cv;
    this.playedCards.push(...cards);
    this.playCounts[seat]++;
    this.passCount = 0;
    this.currentSeat = seat;
    this.replayMoves.push({ type: "play", seat, cards: cards.slice() });
    if (combo.type === D.BOMB || combo.type === D.ROCKET) {
      this.bombCount++;
      this.bombFactor = 2 ** this.bombCount;
      this.bombMultiplier = this.bombFactor;
      this.multiplier = Math.max(1, this.highestBid.score) * this.bombFactor;
    }
    if (this.hands[seat].length === 0) {
      this.settle(seat);
      return { ok: true, settle: true, botSeats: [] };
    }
    const next = this.nextSeat(seat);
    this.actionSeat = next;
    return { ok: true, info: `${seat + 1}号位 出牌`, botSeats: [next], cards };
  }

  onPass(seat) {
    if (this.phase !== "playing" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你操作" };
    if (!this.lastPlay || this.lastPlay.seat === seat) return { ok: false, error: "首出必须出牌" };
    this.replayMoves.push({ type: "pass", seat });
    this.passCount++;
    const leader = this.lastPlay.seat;
    if (this.passCount >= 3) {
      this.passCount = 0;
      this.lastPlay = null;
      this.prevCombo = null;
      this.actionSeat = leader;
      return { ok: true, info: `${seat + 1}号位 不出`, botSeats: [leader], newTrick: true };
    }
    const next = this.nextSeat(seat);
    this.actionSeat = next;
    return { ok: true, info: `${seat + 1}号位 不出`, botSeats: [next] };
  }

  settle(winnerSeat) {
    this.phase = "settled";
    this.winnerSeat = winnerSeat;
    this.currentSeat = winnerSeat;
    this.actionSeat = -1;
    this.passCount = 0;
    this.spring = winnerSeat === this.landlord
      ? this.playCounts.every((c, s) => s === this.landlord || c === 0)
      : this.playCounts[this.landlord] <= 1;
    this.finalMultiplier = Math.max(1, this.highestBid.score) * (this.bombFactor || 1) * (this.spring ? 2 : 1);
    this.multiplier = Math.max(1, this.highestBid.score) * (this.bombFactor || 1);
    const unit = Math.min(this.cap, this.base * this.finalMultiplier);
    const delta = [0, 0, 0, 0];
    if (winnerSeat === this.landlord) {
      delta[this.landlord] = unit * 3;
      for (let s = 0; s < 4; s++) if (s !== this.landlord) delta[s] = -unit;
    } else {
      delta[this.landlord] = -unit * 3;
      for (let s = 0; s < 4; s++) if (s !== this.landlord) delta[s] = unit;
    }
    this.stake = unit;
    this.scoreDelta = delta;
    this.beansDelta = delta.slice();
    this.revealed = {};
    for (let s = 0; s < 4; s++) this.revealed[s] = this.hands[s].slice();
  }

  handStrength(hand) {
    let s = 0;
    const counts = new Map();
    for (const c of hand) {
      const r = rankOf(c);
      counts.set(r, (counts.get(r) || 0) + 1);
      if (r === 17) s += 3;
      else if (r === 16) s += 2;
      else if (r === 15) s += 1;
      else if (r === 14) s += 0.4;
    }
    for (const c of counts.values()) if (c >= 4) s += 3;
    return s;
  }

  botMove(seat) {
    if (this.phase === "settled") return null;
    if (this.phase === "bidding" && this.bidSeat === seat) {
      const s = this.handStrength(this.hands[seat]);
      const cur = this.highestBid.score;
      let bid = 0;
      if (s >= 15 && cur < 3) bid = Math.min(3, cur + (s >= 20 ? 2 : 1));
      else if (s >= 9 && cur < 1) bid = 1;
      else if (s >= 12 && cur < 2) bid = cur + 1;
      return { t: "bid", score: Math.max(bid, cur + 1 <= 3 && s >= cur * 5 + 8 ? cur + 1 : 0) };
    }
    if (this.phase === "playing" && this.actionSeat === seat) {
      const prev = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
      const hint = findHintFor(this.hands[seat], prev, this.ctx);
      return hint ? { t: "play", cards: hint.cards } : { t: "pass" };
    }
    return null;
  }

  replayData(players) {
    return {
      multiplier: this.multiplier,
      finalMultiplier: this.finalMultiplier,
      spring: this.spring,
      wildValue: null,
      winnerSeat: this.winnerSeat,
      bottomCards: this.bottomCards || [],
      players: players.map((p) => ({ name: p.name })),
      history: this.replayMoves.map((m) => (m.type === "bid" ? { type: "note", text: "叫分" } : m)),
      winnerTeam: this.winnerSeat === this.landlord ? "landlord" : "farmers",
    };
  }
}

/* ================================== 2V2 ================================== */

export const TWO_V_TWO_TEAMS = [0, 1, 0, 1];

export class TwoVTwoEngine {
  constructor({ roomId, base = 1, cap = 10000 }) {
    this.roomId = roomId;
    this.gameType = "2v2";
    this.mode = "2v2";
    this.base = base;
    this.cap = cap;
    this.playerCount = 4;
    this.teams = TWO_V_TWO_TEAMS.slice();
    this.reset();
  }

  reset() {
    this.gameId = "g" + crypto.randomUUID().replaceAll("-", "");
    this.deal();
  }

  buildDeck() {
    // 两副牌去掉 3/4/5 共 24 张 → 84 张，每人 21 张。
    return makeDeck(2).filter((c) => ![3, 4, 5].includes(rankOf(c)));
  }

  deal() {
    const deck = shuffle(this.buildDeck());
    this.hands = [0, 1, 2, 3].map((s) => sortHand(deck.slice(s * 21, (s + 1) * 21)));
    this.firstTeam = Math.random() < 0.5 ? 0 : 1;
    this.discarders = [0, 1, 2, 3].filter((s) => this.teams[s] !== this.firstTeam);
    this.discardPicked = [0, 1, 2, 3].map((s) => this.teams[s] === this.firstTeam);
    this.discardChoices = [null, null, null, null];
    this.phase = "discard4";
    this.landlord = -1;
    this.currentSeat = -1;
    this.actionSeat = -2;
    this.lastPlay = null;
    this.prevCombo = null;
    this.passCount = 0;
    this.multiplier = 1;
    this.bombMultiplier = 1;
    this.bombCount = 0;
    this.bottomMultiplier = 1;
    this.bottomLabel = "";
    this.finalMultiplier = 1;
    this.spring = false;
    this.forfeited = false;
    this.newRound = false;
    this.upgrade = 0;
    this.upgradeTeam = -1;
    this.passA = false;
    this.matchOver = false;
    this.winnerSeat = -1;
    this.winTeam = null;
    this.scoreDelta = null;
    this.beansDelta = null;
    this.stake = 0;
    this.playedCards = [];
    this.revealed = {};
    this.playCounts = [0, 0, 0, 0];
    this.bidHistory = [];
    this.highestBid = { seat: -1, score: 0 };
    this.replayMoves = [];
    this.history = [];
    this.ctx = { mode: "2v2" };
  }

  nextSeat(seat) {
    return (seat + 1) % 4;
  }

  teammateOf(seat) {
    return (seat + 2) % 4;
  }

  handCounts() {
    return this.hands.map((h) => h.length);
  }

  viewFor(seat) {
    const settled = this.phase === "settled";
    const revealed = {};
    if (settled) for (let s = 0; s < 4; s++) revealed[s] = this.hands[s].slice();
    const prev = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
    const canDiscard = this.phase === "discard4" && this.discarders.includes(seat) && !this.discardPicked[seat];
    return {
      phase: this.phase,
      roomId: this.roomId,
      gameId: this.gameId,
      base: this.base,
      gameType: "2v2",
      mode: "2v2",
      playerCount: 4,
      dealStyle: "normal",
      mySeat: seat,
      myRole: null,
      myHand: this.hands[seat].slice(),
      handCounts: this.handCounts(),
      revealed,
      teams: this.teams.slice(),
      myTeam: this.teams[seat],
      teammateSeat: this.teammateOf(seat),
      teammateHand: this.hands[this.teammateOf(seat)].slice(),
      bidSeat: -1,
      bidHistory: [],
      highestBid: { seat: -1, score: 0 },
      discardPicked: this.discardPicked.slice(),
      firstTeam: this.firstTeam,
      discarders: this.discarders.slice(),
      landlord: -1,
      currentSeat: this.phase === "playing" ? this.actionSeat : this.currentSeat,
      actionSeat: this.phase === "settled" ? -1 : canDiscard ? -1 : this.phase === "discard4" ? -2 : this.actionSeat,
      lastPlay: this.lastPlay,
      prevCombo: this.prevCombo,
      multiplier: this.multiplier,
      bombMultiplier: this.bombMultiplier,
      bombCount: this.bombCount,
      bottomMultiplier: this.bottomMultiplier,
      bottomLabel: this.bottomLabel,
      bottomCards: null,
      winnerSeat: this.winnerSeat,
      winTeam: this.winTeam,
      scoreDelta: this.scoreDelta,
      beansDelta: this.beansDelta,
      stake: this.stake,
      spring: this.spring,
      forfeited: this.forfeited,
      finalMultiplier: this.finalMultiplier,
      newRound: this.newRound,
      wildValue: null,
      wildValue2: null,
      swapPicked: null,
      preMultiplier: 1,
      callHistory: [],
      grabHistory: [],
      grabMultiplier: 1,
      ming: {},
      mingMultiplier: 1,
      doubleChoices: [1, 1, 1, 1],
      doubleDone: [true, true, true, true],
      canPass: this.phase === "playing" && !!prev,
      playedCards: this.playedCards,
      level: 0,
      levels: null,
      dealNo: 0,
      wildIds: [],
      tribute: null,
      finishOrder: [],
      positions: null,
      upgrade: 0,
      upgradeTeam: -1,
      passA: false,
      matchOver: false,
    };
  }

  handle(seat, msg) {
    if (!msg || typeof msg.t !== "string") return { ok: false, error: "无效消息" };
    if (msg.t === "discard4") return this.onDiscard(seat, msg.cards);
    if (msg.t === "play") return this.onPlay(seat, msg.cards);
    if (msg.t === "pass") return this.onPass(seat);
    if (msg.t === "hint") {
      if (this.phase !== "playing" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你出牌" };
      const prev = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
      const hint = findHintFor(this.hands[seat], prev, this.ctx);
      return hint ? { ok: true, hint: hint.cards } : { ok: false, error: "没有能压过的牌，只能不出" };
    }
    return { ok: false, error: "未知操作" };
  }

  onDiscard(seat, cards) {
    if (this.phase !== "discard4" || !this.discarders.includes(seat)) return { ok: false, error: "当前不需要你弃牌" };
    if (this.discardPicked[seat]) return { ok: false, error: "你已经弃过牌了" };
    const list = Array.isArray(cards) ? cards : [];
    if (list.length > 1) return { ok: false, error: "2V2 弃牌最多选 1 张" };
    if (new Set(list).size !== list.length || list.some((c) => !this.hands[seat].includes(c))) {
      return { ok: false, error: "手牌中没有这些牌" };
    }
    if (list.length) {
      this.hands[seat] = sortHand(removeFromHand(this.hands[seat], list));
      this.discardChoices[seat] = list[0];
      this.replayMoves.push({ type: "discard", seat, cards: list.slice() });
    }
    this.discardPicked[seat] = true;
    const pending = this.discarders.filter((s) => !this.discardPicked[s]);
    if (pending.length) {
      return { ok: true, info: `${seat + 1}号位 已弃牌`, botSeats: pending.slice(0, 1) };
    }
    this.phase = "playing";
    const first = [0, 1, 2, 3].find((s) => this.teams[s] === this.firstTeam);
    this.currentSeat = first;
    this.actionSeat = first;
    this.passCount = 0;
    return { ok: true, info: "弃牌结束，先手队开始出牌", botSeats: [first], playing: true };
  }

  onPlay(seat, cards) {
    if (this.phase !== "playing" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你出牌" };
    if (!Array.isArray(cards) || !cards.length) return { ok: false, error: "请选择要出的牌" };
    const hand = this.hands[seat];
    if (new Set(cards).size !== cards.length || cards.some((c) => !hand.includes(c))) {
      return { ok: false, error: "手牌中没有这些牌" };
    }
    const mustBeat = this.lastPlay && this.lastPlay.seat !== seat;
    const combo = resolvePlay(cards, this.ctx, mustBeat ? this.prevCombo : null);
    if (!combo || combo.type === D.INVALID) {
      return { ok: false, error: mustBeat ? "牌不够大或牌型不匹配" : "牌型不合法" };
    }
    this.hands[seat] = sortHand(removeFromHand(hand, cards));
    const cv = { type: combo.type, value: combo.value, length: combo.length };
    if (combo.tier != null) cv.tier = combo.tier;
    if (combo.bombKind) cv.bombKind = combo.bombKind;
    this.lastPlay = { seat, cards: cards.slice(), combo: cv };
    this.prevCombo = cv;
    this.playedCards.push(...cards);
    this.playCounts[seat]++;
    this.passCount = 0;
    this.currentSeat = seat;
    this.replayMoves.push({ type: "play", seat, cards: cards.slice() });
    if (combo.type === D.BOMB || combo.type === D.ROCKET) {
      this.bombCount++;
      this.bombMultiplier = 2 ** this.bombCount;
      this.multiplier = this.bombMultiplier;
    }
    if (this.hands[seat].length === 0) {
      this.settle(seat);
      return { ok: true, settle: true, botSeats: [] };
    }
    const next = this.nextSeat(seat);
    this.actionSeat = next;
    return { ok: true, info: `${seat + 1}号位 出牌`, botSeats: [next], cards };
  }

  onPass(seat) {
    if (this.phase !== "playing" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你操作" };
    if (!this.lastPlay || this.lastPlay.seat === seat) return { ok: false, error: "首出必须出牌" };
    this.replayMoves.push({ type: "pass", seat });
    this.passCount++;
    const leader = this.lastPlay.seat;
    if (this.passCount >= 3) {
      this.passCount = 0;
      this.lastPlay = null;
      this.prevCombo = null;
      this.actionSeat = leader;
      return { ok: true, info: `${seat + 1}号位 不出`, botSeats: [leader], newTrick: true };
    }
    const next = this.nextSeat(seat);
    this.actionSeat = next;
    return { ok: true, info: `${seat + 1}号位 不出`, botSeats: [next] };
  }

  settle(winnerSeat) {
    this.phase = "settled";
    this.winnerSeat = winnerSeat;
    this.winTeam = this.teams[winnerSeat];
    this.currentSeat = winnerSeat;
    this.actionSeat = -1;
    this.finalMultiplier = this.bombMultiplier;
    const unit = Math.min(this.cap, this.base * this.finalMultiplier);
    const delta = [0, 0, 0, 0];
    for (let s = 0; s < 4; s++) delta[s] = this.teams[s] === this.winTeam ? unit : -unit;
    this.stake = unit;
    this.scoreDelta = delta;
    this.beansDelta = delta.slice();
    this.finishOrder = [winnerSeat];
    this.positions = [0, 0, 0, 0];
    let pos = 1;
    for (let s = 0; s < 4; s++) if (s === winnerSeat) this.positions[s] = pos++;
    for (let s = 0; s < 4; s++) if (this.teams[s] === this.winTeam && s !== winnerSeat) this.positions[s] = pos++;
    for (let s = 0; s < 4; s++) if (!this.positions[s]) this.positions[s] = pos++;
    this.revealed = {};
    for (let s = 0; s < 4; s++) this.revealed[s] = this.hands[s].slice();
  }

  botMove(seat) {
    if (this.phase === "settled") return null;
    if (this.phase === "discard4") {
      if (!this.discarders.includes(seat) || this.discardPicked[seat]) return null;
      // Discard the lowest single card (guaranteed legal; optional discard is allowed by rules).
      const sorted = this.hands[seat].slice().sort((a, b) => rankOf(a) - rankOf(b) || a - b);
      return { t: "discard4", cards: sorted.length ? [sorted[0]] : [] };
    }
    if (this.phase === "playing" && this.actionSeat === seat) {
      const prev = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
      const hint = findHintFor(this.hands[seat], prev, this.ctx);
      return hint ? { t: "play", cards: hint.cards } : { t: "pass" };
    }
    return null;
  }

  replayData(players) {
    return {
      multiplier: this.multiplier,
      finalMultiplier: this.finalMultiplier,
      spring: false,
      wildValue: null,
      winnerSeat: this.winnerSeat,
      bottomCards: [],
      players: players.map((p) => ({ name: p.name })),
      history: this.replayMoves.map((m) => (m.type === "discard" ? { type: "note", text: "弃牌" } : m)),
      winnerTeam: this.winTeam,
    };
  }
}

/* ================================= 掼蛋 ================================= */

const GD_UPGRADE_NAMES = { 3: "双下", 2: "单下", 1: "末游" };

export class GuandanEngine {
  constructor({ roomId, base = 1, cap = 10000, levels = null, dealNo = 0 } = {}) {
    this.roomId = roomId || "gd";
    this.gameType = "gd";
    this.mode = "gd";
    this.base = base;
    this.cap = cap;
    this.playerCount = 4;
    this.teams = TWO_V_TWO_TEAMS.slice();
    this.levels = Array.isArray(levels) && levels.length === 2 ? levels.slice() : [2, 2];
    this.dealNo = 0;
    this.matchOver = false;
    this.levelTeam = 0;
    this.startDeal({ initial: true });
  }

  wildIdsForLevel(level) {
    const n = gdLevelRank(level);
    const base = (n - 3) * 4 + 2; // hearts = suit index 2
    return [base, base + 54];
  }

  startDeal({ initial = false } = {}) {
    this.gameId = "g" + crypto.randomUUID().replaceAll("-", "");
    const deck = shuffle(makeDeck(2));
    this.hands = [0, 1, 2, 3].map((s) => sortHand(deck.slice(s * 27, (s + 1) * 27)));
    this.wildValue = null;
    this.wildValue2 = null;
    this.landlord = -1;
    this.teams = TWO_V_TWO_TEAMS.slice();
    this.currentSeat = -1;
    this.actionSeat = -1;
    this.lastPlay = null;
    this.prevCombo = null;
    this.multiplier = 1;
    this.finalMultiplier = 1;
    this.bombMultiplier = 1;
    this.bombCount = 0;
    this.bottomMultiplier = 1;
    this.bottomLabel = "";
    this.bottomCards = null;
    this.winnerSeat = -1;
    this.winTeam = null;
    this.scoreDelta = null;
    this.beansDelta = null;
    this.stake = 0;
    this.spring = false;
    this.forfeited = false;
    this.newRound = false;
    this.upgrade = 0;
    this.upgradeTeam = -1;
    this.passA = false;
    this.positions = null;
    this.finishOrder = [];
    this.playedCards = [];
    this.revealed = {};
    this.playCounts = [0, 0, 0, 0];
    this.passCount = 0;
    this.bidHistory = [];
    this.highestBid = { seat: -1, score: 0 };
    this.replayMoves = [];
    this.history = [];
    this.level = this.levels[this.levelTeam];
    this.wildIds = this.wildIdsForLevel(this.level);
    this.levelRank = gdLevelRank(this.level);
    this.ctx = { mode: "gd", wildIds: this.wildIds.slice(), levelRank: this.levelRank, level: this.level };
    this.tribute = { plan: null, picked: { tribute: {}, ret: {} }, public: [], anti: false };
    this.returnIndex = 0;
    this.payIndex = 0;
    this.nextTribute = null;

    if (initial) {
      this.phase = "playing";
      this.leaderSeat = 0;
      this.currentSeat = 0;
      this.actionSeat = 0;
      return;
    }
    // 新一副：按上一副名次确定进贡/还贡与抗贡。
    const plan = this.pendingPlan;
    const payers = plan ? plan.payers : [];
    const anti = this.checkAnti(plan);
    this.tribute.plan = plan;
    this.tribute.anti = anti;
    if (!plan || anti) {
      this.phase = "playing";
      this.currentSeat = this.leaderSeat;
      this.actionSeat = this.leaderSeat;
      if (anti) this.replayMoves.push({ type: "note", text: "抗贡" });
      return;
    }
    this.phase = "tribute";
    this.payIndex = 0;
    this.actionSeat = plan.payers[0];
    this.replayMoves.push({ type: "tribute_start", plan });
  }

  checkAnti(plan) {
    if (!plan) return false;
    const bigJokers = (seat) => this.hands[seat].filter((c) => rankOf(c) === 17).length;
    if (plan.mode === "single") return bigJokers(plan.payers[0]) >= 2;
    return plan.payers.reduce((n, s) => n + bigJokers(s), 0) >= 2;
  }

  nextSeat(seat) { return (seat + 1) % 4; }
  partnerOf(seat) { return (seat + 2) % 4; }
  nextActive(seat) {
    let s = seat;
    for (let i = 0; i < 4; i++) {
      s = this.nextSeat(s);
      if (!this.finishOrder.includes(s)) return s;
    }
    return -1;
  }
  handCounts() { return this.hands.map((h) => h.length); }
  isWildCard(c) { return this.wildIds.includes(c); }

  highestTributeCard(hand) {
    let best = null, bestVal = -1;
    for (const c of hand) {
      if (this.isWildCard(c)) continue;
      const v = gdValue(rankOf(c), this.levelRank);
      if (v > bestVal) { best = c; bestVal = v; }
    }
    return best;
  }

  viewFor(seat) {
    const settled = this.phase === "settled";
    const revealed = {};
    if (settled) for (let s = 0; s < 4; s++) revealed[s] = this.hands[s].slice();
    const prev = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
    return {
      phase: this.phase,
      roomId: this.roomId,
      gameId: this.gameId,
      base: this.base,
      gameType: "gd",
      mode: "gd",
      playerCount: 4,
      dealStyle: "normal",
      mySeat: seat,
      myRole: null,
      myHand: this.hands[seat].slice(),
      handCounts: this.handCounts(),
      revealed,
      teams: this.teams.slice(),
      myTeam: this.teams[seat],
      teammateSeat: this.partnerOf(seat),
      teammateHand: null,
      bidSeat: -1,
      bidHistory: [],
      highestBid: { seat: -1, score: 0 },
      discardPicked: null,
      firstTeam: 0,
      discarders: null,
      landlord: -1,
      currentSeat: this.phase === "playing" ? this.actionSeat : this.currentSeat,
      actionSeat: settled ? -1 : this.actionSeat,
      lastPlay: this.lastPlay,
      prevCombo: this.prevCombo,
      multiplier: this.multiplier,
      bombMultiplier: this.bombMultiplier,
      bombCount: this.bombCount,
      bottomMultiplier: this.bottomMultiplier,
      bottomLabel: this.bottomLabel,
      bottomCards: null,
      winnerSeat: this.winnerSeat,
      winTeam: this.winTeam,
      scoreDelta: this.scoreDelta,
      beansDelta: this.beansDelta,
      stake: this.stake,
      spring: false,
      forfeited: this.forfeited,
      finalMultiplier: this.finalMultiplier,
      newRound: this.newRound,
      wildValue: null,
      wildValue2: null,
      swapPicked: null,
      preMultiplier: 1,
      callHistory: [],
      grabHistory: [],
      grabMultiplier: 1,
      ming: {},
      mingMultiplier: 1,
      doubleChoices: [1, 1, 1, 1],
      doubleDone: [true, true, true, true],
      canPass: this.phase === "playing" && !!prev,
      playedCards: this.playedCards,
      level: this.level,
      levels: this.levels.slice(),
      dealNo: this.dealNo,
      wildIds: this.wildIds.slice(),
      tribute: this.tribute,
      finishOrder: this.finishOrder.slice(),
      positions: this.positions ? this.positions.slice() : null,
      upgrade: this.upgrade,
      upgradeTeam: this.upgradeTeam,
      passA: this.passA,
      matchOver: this.matchOver,
      nextTribute: this.nextTribute || undefined,
    };
  }

  handle(seat, msg) {
    if (!msg || typeof msg.t !== "string") return { ok: false, error: "无效消息" };
    if (this.phase === "tribute") return this.onTribute(seat, msg);
    if (this.phase === "return") return this.onReturn(seat, msg);
    if (this.phase !== "playing") return { ok: false, error: "当前阶段不能操作" };
    if (msg.t === "play") return this.onPlay(seat, msg.cards);
    if (msg.t === "pass") return this.onPass(seat);
    if (msg.t === "hint") {
      if (seat !== this.actionSeat) return { ok: false, error: "还没轮到你出牌" };
      const prev = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
      const hint = findHintFor(this.hands[seat], prev, this.ctx);
      return hint ? { ok: true, hint: hint.cards } : { ok: false, error: "没有能压过的牌，只能不出" };
    }
    return { ok: false, error: "未知操作" };
  }

  onTribute(seat, msg) {
    if (msg.t !== "tribute") return { ok: false, error: "当前阶段请先完成进贡" };
    if (seat !== this.actionSeat) return { ok: false, error: "还没轮到你进贡" };
    const card = Number(msg.card);
    if (!Number.isInteger(card) || !this.hands[seat].includes(card)) return { ok: false, error: "手中没有这张牌" };
    const best = this.highestTributeCard(this.hands[seat]);
    if (best == null || gdValue(rankOf(card), this.levelRank) < gdValue(rankOf(best), this.levelRank)) {
      return { ok: false, error: "进贡必须进手中最大的单张（红桃级牌逢人配不参与）" };
    }
    const plan = this.tribute.plan;
    const idx = plan.payers.indexOf(seat);
    const receiver = plan.receivers[idx];
    this.hands[seat] = this.hands[seat].filter((c) => c !== card);
    this.hands[receiver] = sortHand([...this.hands[receiver], card]);
    this.tribute.picked.tribute[seat] = card;
    this.tribute.public.push({ seat, card, kind: "tribute" });
    this.replayMoves.push({ type: "tribute", seat, to: receiver, card });
    const broke = this.checkImmediateWin(); // 27 cards cannot be emptied by tribute here
    void broke;
    this.payIndex++;
    if (this.payIndex < plan.payers.length) {
      this.actionSeat = plan.payers[this.payIndex];
      return { ok: true, info: `${seat + 1}号位 进贡 ${gdCardName(card, this.levelRank)}`, botSeats: [this.actionSeat] };
    }
    this.phase = "return";
    this.returnIndex = 0;
    this.actionSeat = plan.receivers[0];
    return { ok: true, info: "进贡完成，开始还贡", botSeats: [this.actionSeat] };
  }

  onReturn(seat, msg) {
    if (msg.t !== "greturn") return { ok: false, error: "当前阶段请先完成还贡" };
    if (seat !== this.actionSeat) return { ok: false, error: "还没轮到你还贡" };
    const card = Number(msg.card);
    const hand = this.hands[seat];
    if (!Number.isInteger(card) || !hand.includes(card)) return { ok: false, error: "手中没有这张牌" };
    const rank = rankOf(card);
    if (rank >= 16) return { ok: false, error: "还贡不能还大小王" };
    if (rank > 10 && hand.some((c) => c % 54 < 52 && rankOf(c) <= 10)) {
      return { ok: false, error: "还贡必须还点数不大于 10 的牌（手中无 ≤10 的牌时可还任意非王牌）" };
    }
    const plan = this.tribute.plan;
    const idx = plan.receivers.indexOf(seat);
    const payer = plan.payers[idx];
    this.hands[seat] = sortHand(hand.filter((c) => c !== card));
    this.hands[payer] = sortHand([...this.hands[payer], card]);
    this.tribute.picked.ret[seat] = card;
    this.tribute.public.push({ seat, card, kind: "return" });
    this.replayMoves.push({ type: "return", seat, to: payer, card });
    this.returnIndex++;
    if (this.returnIndex < plan.receivers.length) {
      this.actionSeat = plan.receivers[this.returnIndex];
      return { ok: true, info: `${seat + 1}号位 还贡 ${gdCardName(card, this.levelRank)}`, botSeats: [this.actionSeat] };
    }
    this.phase = "playing";
    this.currentSeat = this.leaderSeat;
    this.actionSeat = this.leaderSeat;
    this.lastPlay = null;
    this.prevCombo = null;
    this.passCount = 0;
    this.playCounts = [0, 0, 0, 0];
    this.bombCount = 0;
    this.bombMultiplier = 1;
    this.multiplier = 1;
    return { ok: true, info: `${this.leaderSeat + 1}号位（头游）先出牌`, botSeats: [this.leaderSeat], playing: true };
  }

  checkImmediateWin() { return false; }

  onPlay(seat, cards) {
    if (seat !== this.actionSeat) return { ok: false, error: "还没轮到你出牌" };
    if (!Array.isArray(cards) || !cards.length) return { ok: false, error: "请选择要出的牌" };
    const hand = this.hands[seat];
    if (new Set(cards).size !== cards.length || cards.some((c) => !hand.includes(c))) {
      return { ok: false, error: "手牌中没有这些牌" };
    }
    const mustBeat = this.lastPlay && this.lastPlay.seat !== seat;
    const combo = resolvePlay(cards, this.ctx, mustBeat ? this.prevCombo : null);
    if (!combo || combo.type === D.INVALID) {
      return { ok: false, error: mustBeat ? "牌不够大或牌型不匹配" : "牌型不合法" };
    }
    this.hands[seat] = sortHand(removeFromHand(hand, cards));
    const cv = { type: combo.type, value: combo.value, length: combo.length };
    if (combo.tier != null) cv.tier = combo.tier;
    this.lastPlay = { seat, cards: cards.slice(), combo: cv };
    this.prevCombo = cv;
    this.playedCards.push(...cards);
    this.playCounts[seat]++;
    this.passCount = 0;
    this.currentSeat = seat;
    this.replayMoves.push({ type: "play", seat, cards: cards.slice() });
    if (gdIsSpecial(combo)) {
      this.bombCount++;
      this.bombMultiplier = 2 ** this.bombCount;
      this.multiplier = this.bombMultiplier;
    }
    if (this.hands[seat].length === 0 && !this.finishOrder.includes(seat)) {
      this.finishOrder.push(seat);
      if (this.finishOrder.length === 2 && this.teams[this.finishOrder[0]] === this.teams[this.finishOrder[1]]) {
        // 双下：对手按剩余张数排定三、四游，本副结束。
        const rest = [0, 1, 2, 3].filter((s) => !this.finishOrder.includes(s))
          .sort((a, b) => this.hands[a].length - this.hands[b].length || a - b);
        this.finishOrder.push(...rest);
        this.settleDeal(this.finishOrder);
        return { ok: true, settle: true, botSeats: [] };
      }
      const active = 4 - this.finishOrder.length;
      if (active <= 1) {
        const last = [0, 1, 2, 3].find((s) => !this.finishOrder.includes(s));
        if (last != null) this.finishOrder.push(last);
        this.settleDeal(this.finishOrder);
        return { ok: true, settle: true, botSeats: [] };
      }
      const next = this.nextActive(seat);
      this.actionSeat = next;
      return { ok: true, info: `${seat + 1}号位 出完（第 ${this.finishOrder.length} 位）`, botSeats: [next], cards };
    }
    const next = this.nextActive(seat);
    this.actionSeat = next;
    return { ok: true, info: `${seat + 1}号位 出牌`, botSeats: [next], cards };
  }

  onPass(seat) {
    if (seat !== this.actionSeat) return { ok: false, error: "还没轮到你操作" };
    if (!this.lastPlay || this.lastPlay.seat === seat) return { ok: false, error: "首出必须出牌" };
    this.replayMoves.push({ type: "pass", seat });
    this.passCount++;
    const active = 4 - this.finishOrder.length;
    const leaderFinished = this.finishOrder.includes(this.lastPlay.seat);
    const needed = active - (leaderFinished ? 0 : 1);
    if (this.passCount >= needed) {
      this.passCount = 0;
      const leader = leaderFinished ? this.nextActive(this.lastPlay.seat) : this.lastPlay.seat;
      this.lastPlay = null;
      this.prevCombo = null;
      this.actionSeat = leader;
      return { ok: true, info: `${seat + 1}号位 不出`, botSeats: [leader], newTrick: true };
    }
    const next = this.nextActive(seat);
    this.actionSeat = next;
    return { ok: true, info: `${seat + 1}号位 不出`, botSeats: [next] };
  }

  settleDeal(finishOrder) {
    this.phase = "settled";
    this.finishOrder = finishOrder.slice();
    this.positions = [0, 0, 0, 0];
    finishOrder.forEach((s, i) => { this.positions[s] = i + 1; });
    this.winnerSeat = finishOrder[0];
    this.winTeam = this.teams[this.winnerSeat];
    this.actionSeat = -1;
    this.currentSeat = this.winnerSeat;
    const partner = this.partnerOf(this.winnerSeat);
    const partnerPos = this.positions[partner];
    const upgrade = partnerPos === 2 ? 3 : partnerPos === 3 ? 2 : 1;
    this.upgrade = upgrade;
    this.upgradeTeam = this.winTeam;
    const teamLevel = this.levels[this.winTeam];
    let newLevel;
    if (teamLevel >= 14) {
      newLevel = 14;
      if (upgrade === 3) { this.passA = true; this.matchOver = true; }
    } else {
      newLevel = Math.min(14, teamLevel + upgrade);
    }
    this.levels[this.winTeam] = newLevel;
    this.bombMultiplier = 2 ** this.bombCount;
    this.multiplier = this.bombMultiplier;
    this.finalMultiplier = this.bombMultiplier * upgrade;
    const unit = Math.min(this.cap, this.base * this.finalMultiplier);
    const delta = [0, 0, 0, 0];
    for (let s = 0; s < 4; s++) delta[s] = this.teams[s] === this.winTeam ? unit : -unit;
    this.stake = unit;
    this.scoreDelta = delta;
    this.beansDelta = delta.slice();
    this.revealed = {};
    for (let s = 0; s < 4; s++) this.revealed[s] = this.hands[s].slice();
    // 下一副的进贡预案（头游的搭档为二游 → 双下双贡，否则单贡给头游）。
    const opponents = [0, 1, 2, 3].filter((s) => this.teams[s] !== this.winTeam)
      .sort((a, b) => this.positions[b] - this.positions[a]); // 末游在前
    const plan = partnerPos === 2
      ? { mode: "double", payers: [opponents[0], opponents[1]], receivers: [this.winnerSeat, partner] }
      : { mode: "single", payers: [opponents[0]], receivers: [this.winnerSeat] };
    this.nextTribute = this.matchOver ? null : plan;
    this.pendingPlan = this.matchOver ? null : plan;
    this.leaderSeat = this.winnerSeat;
    this.levelTeam = this.winTeam;
    this.newRound = true;
  }

  /** Called by RoomDO ~6s after settlement to start the next deal (unless match is over). */
  startNextDeal() {
    if (this.phase !== "settled" || this.matchOver) return null;
    this.dealNo++;
    this.startDeal({ initial: false });
    const msgs = [];
    msgs.push({
      t: "info",
      msg: `🀄 掼蛋第 ${this.dealNo + 1} 副：本局打 ${gdLevelLabel(this.level)}` +
        (this.tribute.anti ? " · 对方抗贡成功，免进贡" : this.phase === "tribute" ? " · 进贡阶段" : ""),
    });
    if (this.tribute.plan) {
      const p = this.tribute.plan;
      msgs.push({
        t: "info",
        msg: p.mode === "double"
          ? `双下双贡：${p.payers.map((s) => `${s + 1}号位`).join("、")} 分别向 ${p.receivers.map((s) => `${s + 1}号位`).join("、")} 进贡`
          : `${p.payers[0] + 1}号位 向 ${p.receivers[0] + 1}号位 进贡`,
      });
    }
    return msgs;
  }

  botMove(seat) {
    if (this.phase === "settled") return null;
    if (this.phase === "tribute") {
      if (seat !== this.actionSeat) return null;
      const card = this.highestTributeCard(this.hands[seat]);
      return card == null ? null : { t: "tribute", card };
    }
    if (this.phase === "return") {
      if (seat !== this.actionSeat) return null;
      const hand = this.hands[seat];
      const nonJokers = hand.filter((c) => c % 54 < 52);
      const small = nonJokers.filter((c) => rankOf(c) <= 10);
      const pool = small.length ? small : nonJokers;
      if (!pool.length) return { t: "greturn", card: hand[0] };
      const pick = pool.slice().sort((a, b) => gdValue(rankOf(a), this.levelRank) - gdValue(rankOf(b), this.levelRank) || a - b)[0];
      return { t: "greturn", card: pick };
    }
    if (this.phase === "playing" && this.actionSeat === seat) {
      const prev = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
      const hint = findHintFor(this.hands[seat], prev, this.ctx);
      return hint ? { t: "play", cards: hint.cards } : { t: "pass" };
    }
    return null;
  }

  replayData(players) {
    return {
      multiplier: this.bombMultiplier,
      finalMultiplier: this.finalMultiplier,
      spring: false,
      wildValue: null,
      winnerSeat: this.winnerSeat,
      bottomCards: [],
      players: players.map((p) => ({ name: p.name })),
      history: this.replayMoves.map((m) => (m.type === "play" || m.type === "pass" ? m : { type: "note", text: "进贡/还贡" })),
      winnerTeam: this.winTeam,
    };
  }
}

function gdLevelLabel(level) {
  return ({ 11: "J", 12: "Q", 13: "K", 14: "A" })[level] || String(level);
}
function gdCardName(card, levelRank) {
  const r = rankOf(card);
  if (r === 17) return "大王";
  if (r === 16) return "小王";
  if (r === levelRank) return `级牌${gdLevelLabel(r)}`;
  return ({ 11: "J", 12: "Q", 13: "K", 14: "A", 15: "2" })[r] || String(r);
}

export function createCardEngine(game, opts) {
  if (game === "pdk") return new PdkEngine(opts);
  if (game === "ddz4") return new Ddz4Engine(opts);
  if (game === "2v2") return new TwoVTwoEngine(opts);
  if (game === "gd") return new GuandanEngine(opts);
  return new DdzEngine(opts);
}
