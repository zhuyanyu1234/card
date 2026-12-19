import { D, rankOf, makeDeck, shuffle, sortHand, removeCards } from "./cards.js";
import { resolvePlay, findHintFor } from "./combos.js";

/** Classic 3-player Dou Dizhu engine with server-authoritative turns and a simple bot. */
export class DdzEngine {
  constructor({ roomId, base = 1, cap = 10000, wildCount = 0, players = 3 }) {
    this.roomId = roomId;
    this.gameType = "ddz";
    this.base = base;
    this.cap = cap;
    this.wildCount = [0, 1, 2].includes(Number(wildCount)) ? Number(wildCount) : 0;
    this.wildRoom = this.wildCount > 0;
    this.wildValue = null;
    this.wildValue2 = null;
    this.wildRanks = [];
    this.longBomb = this.wildCount >= 2;
    this.ctx = { mode: "classic", wildRanks: [], longBomb: this.longBomb };
    this.bombFactor = 1;
    this.playerCount = players;
    this.phase = "calling";
    this.gameId = "g" + crypto.randomUUID().replaceAll("-", "");
    this.hands = [];
    this.bottom = [];
    this.revealed = {};
    this.ming = {};
    this.mingMultiplier = 1;
    this.mingOrder = [];
    this.callSeat = 0;
    this.callStart = 0;
    this.callHistory = [];
    this.grabSeat = -1;
    this.grabHistory = [];
    this.grabOrder = [];
    this.grabMultiplier = 1;
    this.canGrab = false;
    this.landlordCandidate = -1;
    this.landlord = -1;
    this.currentSeat = -1;
    this.actionSeat = 0;
    this.lastPlay = null;
    this.prevCombo = null;
    this.multiplier = 1;
    this.bombMultiplier = 1;
    this.bottomMultiplier = 1;
    this.bottomLabel = "";
    this.doubleDone = [];
    this.doubleChoices = [];
    this.doublingLeft = 0;
    this.bombCount = 0;
    this.bottomCards = null;
    this.winnerSeat = -1;
    this.scoreDelta = null;
    this.beansDelta = null;
    this.stake = 0;
    this.spring = false;
    this.forfeited = false;
    this.finalMultiplier = 1;
    this.newRound = false;
    this.wildValue = null;
    this.wildValue2 = null;
    this.swapPicked = null;
    this.discardPicked = null;
    this.preMultiplier = 1;
    this.playedCards = [];
    this.passCount = 0;
    this.playCounts = [0, 0, 0];
    this.history = [];
    this.replayMoves = [];
    this.bidEnded = false;
    this.deal();
  }

  deal() {
    const deck = shuffle(makeDeck(1));
    this.hands = [sortHand(deck.slice(0, 17)), sortHand(deck.slice(17, 34)), sortHand(deck.slice(34, 51))];
    this.bottom = sortHand(deck.slice(51, 54));
    this.assignWilds();
    this.phase = "calling";
    this.callStart = Math.floor(Math.random() * 3);
    this.callSeat = this.callStart;
    this.callHistory = [];
    this.grabSeat = -1;
    this.grabHistory = [];
    this.grabOrder = [];
    this.grabMultiplier = 1;
    this.landlordCandidate = -1;
    this.landlord = -1;
    this.currentSeat = -1;
    this.actionSeat = this.callSeat;
    this.lastPlay = null;
    this.prevCombo = null;
    this.multiplier = 1;
    this.bombMultiplier = 1;
    this.bombFactor = 1;
    this.bottomMultiplier = 1;
    this.bottomLabel = "";
    this.bombCount = 0;
    this.bottomCards = null;
    this.doubleDone = [false, false, false];
    this.doubleChoices = [1, 1, 1];
    this.doublingLeft = 0;
    this.revealed = {};
    this.ming = {};
    this.mingMultiplier = 1;
    this.mingOrder = [];
    this.winnerSeat = -1;
    this.scoreDelta = null;
    this.beansDelta = null;
    this.stake = 0;
    this.spring = false;
    this.forfeited = false;
    this.finalMultiplier = 1;
    this.playedCards = [];
    this.passCount = 0;
    this.playCounts = [0, 0, 0];
    this.replayMoves = [];
    this.bidEnded = false;
    this.history = [];
  }

  /** Pick one (癞子) or two (天地癞子) natural ranks in 3..15 as wild cards. */
  assignWilds() {
    if (!this.wildCount) {
      this.wildValue = null;
      this.wildValue2 = null;
      this.wildRanks = [];
    } else {
      const pool = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
      const picked = shuffle(pool).slice(0, this.wildCount);
      this.wildValue = picked[0];
      this.wildValue2 = this.wildCount >= 2 ? picked[1] : null;
      this.wildRanks = picked.slice();
    }
    this.longBomb = this.wildCount >= 2;
    this.ctx = { mode: "classic", wildRanks: this.wildRanks.slice(), longBomb: this.longBomb };
  }

  recalcMultiplier() {
    const pre = this.grabMultiplier * this.mingMultiplier * this.doubleChoices.reduce((a, b) => a * b, 1);
    this.multiplier = Math.max(1, pre * (this.bombFactor || 1));
    this.bombMultiplier = this.bombFactor || 1;
  }

  nextSeat(seat, step = 1) {
    return (seat + step + this.playerCount) % this.playerCount;
  }

  comboView(combo) {
    if (!combo) return null;
    const out = { type: combo.type, value: combo.value, length: combo.length };
    if (combo.bombKind) out.bombKind = combo.bombKind;
    if (combo.tier != null) out.tier = combo.tier;
    return out;
  }

  viewFor(seat) {
    const isMing = !!this.ming[seat];
    const revealed = {};
    if (this.phase === "settled") {
      for (let s = 0; s < this.playerCount; s++) revealed[s] = this.hands[s].slice();
    } else {
      for (const s of Object.keys(this.revealed)) revealed[s] = this.revealed[s].slice();
    }
    const myHand = seat >= 0 && seat < this.playerCount ? this.hands[seat].slice() : [];
    const bottomVisible = this.landlord >= 0;
    return {
      phase: this.phase,
      roomId: this.roomId,
      gameId: this.gameId,
      base: this.base,
      gameType: "ddz",
      dealStyle: this.wildCount >= 2 ? "wild2" : this.wildRoom ? "wild" : "normal",
      mySeat: seat,
      myRole: this.landlord < 0 ? null : seat === this.landlord ? "landlord" : "farmer",
      myHand,
      handCounts: this.hands.map((h) => h.length),
      revealed,
      mingMultiplier: this.mingMultiplier,
      callSeat: this.phase === "calling" ? this.callSeat : -1,
      callHistory: this.callHistory,
      callStart: this.callStart,
      grabSeat: this.phase === "grabbing" ? this.grabSeat : -1,
      grabHistory: this.grabHistory,
      grabOrder: this.grabOrder,
      grabMultiplier: this.grabMultiplier,
      canGrab: this.phase === "grabbing" && this.grabSeat === seat,
      landlordCandidate: this.landlordCandidate,
      ming: this.ming,
      mingOrder: this.mingOrder,
      mingFactorNow: this.ming ? (isMing ? 2 : 5) : 5,
      iMinged: isMing,
      landlord: this.landlord,
      currentSeat: this.phase === "playing" ? this.actionSeat : this.currentSeat,
      actionSeat: this.actionSeat,
      lastPlay: this.lastPlay,
      prevCombo: this.prevCombo,
      multiplier: this.multiplier,
      bombMultiplier: this.bombMultiplier,
      bottomMultiplier: this.bottomMultiplier,
      bottomLabel: this.bottomLabel,
      doubleDone: this.doubleDone.slice(),
      myDouble: this.doubleChoices[seat] || 1,
      doubleChoices: this.doubleChoices.slice(),
      doublingLeft: this.doublingLeft,
      bombCount: this.bombCount,
      bottomCards: bottomVisible ? this.bottomCards : null,
      winnerSeat: this.winnerSeat,
      scoreDelta: this.scoreDelta,
      beansDelta: this.beansDelta,
      stake: this.stake,
      spring: this.spring,
      forfeited: this.forfeited,
      finalMultiplier: this.finalMultiplier,
      newRound: this.newRound,
      wildValue: this.wildValue,
      wildValue2: this.wildValue2,
      swapPicked: this.swapPicked,
      discardPicked: this.discardPicked,
      preMultiplier: this.preMultiplier,
      playedCards: this.playedCards,
    };
  }

  /** Returns {ok, error?, changed?, info?, botSeats?: number[], settle?: boolean} */
  handle(seat, msg) {
    if (!msg || typeof msg.t !== "string") return { ok: false, error: "无效消息" };
    switch (msg.t) {
      case "call":
        return this.onCall(seat, !!msg.call);
      case "grab":
        return this.onGrab(seat, !!msg.grab);
      case "double":
        return this.onDouble(seat, Number(msg.factor));
      case "play":
        return this.onPlay(seat, msg.cards);
      case "pass":
        return this.onPass(seat);
      case "hint":
        return this.onHint(seat);
      case "ming":
        return this.onMing(seat);
      default:
        return { ok: false, error: "未知操作" };
    }
  }

  onCall(seat, call) {
    if (this.phase !== "calling" || seat !== this.callSeat) return { ok: false, error: "还没轮到你叫地主" };
    this.callHistory.push({ seat, call });
    this.replayMoves.push({ type: "call", seat, call });
    if (call) {
      this.landlordCandidate = seat;
      this.grabOrder = [this.nextSeat(seat), this.nextSeat(seat, 2), seat];
      this.grabSeat = this.grabOrder[0];
      this.grabHistory = [];
      this.phase = "grabbing";
      this.actionSeat = this.grabSeat;
      return { ok: true, info: `${seat + 1}号位 叫地主`, botSeats: [this.grabSeat] };
    }
    const next = this.nextSeat(seat);
    if (this.callHistory.length >= this.playerCount) {
      // Everyone passed: redeal.
      this.deal();
      return { ok: true, info: "三家都不叫，重新发牌", botSeats: [this.callSeat], redeal: true };
    }
    this.callSeat = next;
    this.actionSeat = next;
    return { ok: true, info: `${seat + 1}号位 不叫`, botSeats: [next] };
  }

  onGrab(seat, grab) {
    if (this.phase !== "grabbing" || seat !== this.grabSeat) return { ok: false, error: "还没轮到你抢地主" };
    this.grabHistory.push({ seat, grab });
    this.replayMoves.push({ type: "grab", seat, grab });
    if (grab && seat !== this.landlordCandidate) {
      this.landlordCandidate = seat;
      this.grabMultiplier *= 2;
    }
    const idx = this.grabOrder.indexOf(seat);
    const next = this.grabOrder[idx + 1];
    if (next == null) {
      this.finishGrab();
      return { ok: true, info: `${seat + 1}号位 ${grab ? "抢地主" : "不抢"}`, botSeats: [this.actionSeat] };
    }
    this.grabSeat = next;
    this.actionSeat = next;
    return { ok: true, info: `${seat + 1}号位 ${grab ? "抢地主" : "不抢"}`, botSeats: [next] };
  }

  finishGrab() {
    this.landlord = this.landlordCandidate;
    this.hands[this.landlord] = sortHand([...this.hands[this.landlord], ...this.bottom]);
    this.bottomCards = this.bottom.slice();
    this.bidEnded = true;
    this.replayMoves.push({ type: "bid_end", landlord: this.landlord });
    this.phase = "doubling";
    this.doubleDone = [false, false, false];
    this.doubleChoices = [1, 1, 1];
    this.doublingLeft = 3;
    this.doubleOrder = [this.landlord, this.nextSeat(this.landlord), this.nextSeat(this.landlord, 2)];
    this.doubleIdx = 0;
    this.actionSeat = this.landlord;
  }

  onDouble(seat, factor) {
    if (this.phase !== "doubling" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你选择加倍" };
    return this.applyDouble(seat, factor);
  }

  applyDouble(seat, factor) {
    const f = [1, 2, 4].includes(factor) ? factor : 1;
    this.doubleDone[seat] = true;
    this.doubleChoices[seat] = f;
    this.doublingLeft = this.doubleDone.filter((x) => !x).length;
    const idx = this.doubleOrder.indexOf(seat);
    const next = this.doubleOrder[idx + 1];
    if (next != null) {
      this.actionSeat = next;
      return { ok: true, info: `${seat + 1}号位 ${f === 1 ? "不加倍" : `加倍 ×${f}`}`, botSeats: [next] };
    }
    this.startPlaying();
    return { ok: true, info: "开始出牌", botSeats: [this.actionSeat], playing: true };
  }

  startPlaying() {
    const doubleProduct = this.doubleChoices.reduce((a, b) => a * b, 1);
    this.bombFactor = 1;
    this.bombMultiplier = 1;
    this.recalcMultiplier();
    this.phase = "playing";
    this.currentSeat = this.landlord;
    this.actionSeat = this.landlord;
    this.lastPlay = null;
    this.prevCombo = null;
    this.passCount = 0;
    this.playCounts = [0, 0, 0];
  }

  onMing(seat) {
    if (this.phase !== "playing") return { ok: false, error: "只能在对局中明牌" };
    if (this.ming[seat]) return { ok: false, error: "已经明牌了" };
    this.ming[seat] = true;
    this.mingOrder.push(seat);
    this.revealed[seat] = this.hands[seat].slice();
    const factor = this.mingOrder.length === 1 ? 5 : 2;
    this.mingMultiplier = Math.max(this.mingMultiplier, factor);
    this.recalcMultiplier();
    return { ok: true, info: `${seat + 1}号位 明牌` };
  }

  onHint(seat) {
    if (this.phase !== "playing" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你出牌" };
    const h = findHintFor(this.hands[seat], this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null, this.ctx);
    if (!h) return { ok: false, error: "没有能压过的牌，只能不出" };
    return { ok: true, hint: h.cards };
  }

  onPlay(seat, cards) {
    if (this.phase !== "playing" || seat !== this.actionSeat) return { ok: false, error: "还没轮到你出牌" };
    if (!Array.isArray(cards) || !cards.length) return { ok: false, error: "请选择要出的牌" };
    if (new Set(cards).size !== cards.length) return { ok: false, error: "提交了重复的牌" };
    const hand = this.hands[seat];
    if (cards.some((c) => !Number.isInteger(c) || !hand.includes(c))) return { ok: false, error: "手牌中没有这些牌" };
    const mustBeat = this.lastPlay && this.lastPlay.seat !== seat;
    const combo = resolvePlay(cards, this.ctx, mustBeat ? this.prevCombo : null);
    if (!combo || combo.type === D.INVALID) {
      return { ok: false, error: mustBeat ? "牌不够大或牌型不匹配" : "牌型不合法" };
    }
    if (combo.type === D.BOMB && !combo.bombKind) combo.bombKind = "hard";
    this.hands[seat] = sortHand(removeCards(hand, cards));
    this.lastPlay = { seat, cards: cards.slice(), combo: this.comboView(combo) };
    this.prevCombo = this.lastPlay.combo;
    this.playedCards.push(...cards);
    this.playCounts[seat]++;
    this.passCount = 0;
    this.currentSeat = seat;
    this.history.push({ type: "play", seat, cards: cards.slice() });
    this.replayMoves.push({ type: "play", seat, cards: cards.slice() });
    if (combo.type === D.BOMB || combo.type === D.ROCKET) {
      this.bombCount++;
      // 癞子场：软炸×2、硬炸×4、纯癞子炸×4、王炸×4；经典场统一×2。
      const factor = this.wildRoom
        ? (combo.type === D.ROCKET || combo.bombKind === "hard" || combo.bombKind === "pure" ? 4 : 2)
        : 2;
      this.bombFactor = (this.bombFactor || 1) * factor;
      this.bombMultiplier = this.bombFactor;
      this.recalcMultiplier();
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
    if (!this.lastPlay || this.lastPlay.seat === seat) return { ok: false, error: "你是本轮首出，必须出牌" };
    this.history.push({ type: "pass", seat });
    this.replayMoves.push({ type: "pass", seat });
    this.passCount++;
    const leader = this.lastPlay.seat;
    if (this.passCount >= this.playerCount - 1) {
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

  settle(winnerSeat, forfeited = false) {
    this.phase = "settled";
    this.winnerSeat = winnerSeat;
    this.forfeited = forfeited;
    this.currentSeat = winnerSeat;
    this.actionSeat = -1;
    this.spring = winnerSeat === this.landlord ? this.playCounts.every((c, s) => s === this.landlord || c === 0) : this.playCounts[this.landlord] <= 1;
    this.finalMultiplier = this.multiplier * (this.spring ? 2 : 1);
    // 癞子场：积分在常规倍数基础上乘以癞子系数 0.25，并受封顶限制。
    const rawUnit = this.base * this.finalMultiplier;
    const unit = this.wildRoom
      ? Math.min(this.cap, Math.max(rawUnit > 0 ? 1 : 0, Math.round(rawUnit * 0.25)))
      : Math.min(this.cap, rawUnit);
    const delta = [0, 0, 0];
    if (winnerSeat === this.landlord) {
      delta[this.landlord] = unit * 2;
      for (let s = 0; s < 3; s++) if (s !== this.landlord) delta[s] = -unit;
    } else {
      delta[this.landlord] = -unit * 2;
      for (let s = 0; s < 3; s++) if (s !== this.landlord) delta[s] = unit;
    }
    this.stake = unit;
    this.scoreDelta = delta;
    this.beansDelta = delta.slice();
    this.revealed = {};
    for (let s = 0; s < 3; s++) this.revealed[s] = this.hands[s].slice();
  }

  replayData(players) {
    const winnerTeam = this.winnerSeat === this.landlord ? "landlord" : "farmers";
    return {
      multiplier: this.multiplier,
      finalMultiplier: this.finalMultiplier,
      spring: this.spring,
      wildValue: this.wildValue,
      wildValue2: this.wildValue2,
      winnerSeat: this.winnerSeat,
      bottomCards: this.bottomCards || this.bottom,
      players: players.map((p) => ({ name: p.name })),
      history: this.replayMoves.map((m) => {
        if (m.type === "bid_end") return { type: "bid_end", landlord: m.landlord };
        if (m.type === "call" || m.type === "grab") return { type: "note", text: "叫抢地主" };
        return m;
      }),
      winnerTeam,
    };
  }

  nextBots() {
    return [];
  }

  /** Bot decision for the seat; returns a message object to feed into handle(). */
  botMove(seat) {
    const hand = this.hands[seat] || [];
    if (this.phase === "calling" && this.callSeat === seat) {
      const score = this.handStrength(hand);
      return { t: "call", call: score >= 6 };
    }
    if (this.phase === "grabbing" && this.grabSeat === seat) {
      return { t: "grab", grab: this.handStrength(hand) >= 8 && Math.random() < 0.75 };
    }
    if (this.phase === "doubling" && this.actionSeat === seat) {
      const s = this.handStrength(hand);
      return { t: "double", factor: s >= 10 ? 4 : s >= 7 ? 2 : 1 };
    }
    if (this.phase === "playing" && this.actionSeat === seat) {
      const previous = this.lastPlay && this.lastPlay.seat !== seat ? this.prevCombo : null;
      const hint = findHintFor(hand, previous, this.ctx);
      if (!hint) return { t: "pass" };
      return { t: "play", cards: hint.cards };
    }
    return null;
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
    if (this.wildRoom) for (const c of hand) if (this.wildRanks.includes(rankOf(c))) s += 3.5;
    return s;
  }
}
