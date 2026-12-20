import { DurableObject } from "cloudflare:workers";
import { ensureDb } from "./db.js";
import { CARD_GAMES, GAME_NAMES, ROOMS, roomConfig, seatsForGame } from "./constants.js";
import { createCardEngine } from "./games/other.js";
import {
  SNAPSHOT_VERSION,
  encodeValue,
  decodeValue,
  snapshotCardEngine,
  restoreCardEngine,
} from "./snapshot.js";
import { hasConnectedHuman } from "./lifecycle.js";
import { recordEvent, requestMeta } from "./events.js";

const STORAGE_KEY = "room-state";
const EMPTY_PLAYING_GRACE = 30000;
const PERSIST_DEBOUNCE = 120;

const BOT_NAMES = ["机器人·赵云", "机器人·吕布", "机器人·马超", "机器人·黄忠", "机器人·张飞", "机器人·关羽"];
const GAME_INFO = {
  ddz: "经典三人场：叫地主 → 抢地主 → 加倍 → 出牌。",
  ddz4: "四人斗地主：两副牌每人 25 张 + 8 张底牌，叫分定地主（1 打 3）。",
  "2v2": "2V2 组队：两副牌去 3/4/5，对家组队，任一队员出完即全队胜。",
  pdk: "跑得快：48 张牌每人 16 张，持 ♠3 者先出（首手必须含 ♠3）。",
  gd: "掼蛋：两副牌 4 人 2 队，对家搭档，先出完者所在队获胜。",
};

function randHex(bytes = 8) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

function maxPlayersFor(game) {
  return ["ddz4", "2v2", "gd"].includes(game) ? 4 : 3;
}

export class RoomDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.room = null;
    this.seats = [];
    this.seatSockets = new Map();
    this.socketSeats = new Map();
    this.socketMeta = new Map();
    this.engine = null;
    this.botTimer = null;
    this.botScheduledAt = 0;
    this.botWatch = null;
    this.matchTimer = null;
    this.gdNextTimer = null;
    this.rematchVotes = new Set();
    this.persistTimer = null;
    this.lobbyCleanupTimers = new Map();
    this.emptyCleanupTimer = null;
    // 从 Durable Object storage 恢复房间与牌局；阻塞并发请求直到恢复完成。
    this.ctx.blockConcurrencyWhile(async () => {
      await this.restoreState();
    });
  }

  async restoreState() {
    try {
      const snap = await this.ctx.storage.get(STORAGE_KEY);
      if (!snap || snap.v !== SNAPSHOT_VERSION) return;
      const room = decodeValue(snap.room);
      const seats = decodeValue(snap.seats);
      if (!room || typeof room.roomId !== "string" || !Array.isArray(seats)) {
        await this.ctx.storage.delete(STORAGE_KEY);
        return;
      }
      this.room = room;
      this.seats = seats.filter((s) => s && s.id && Number.isInteger(s.seat));
      if (!this.seats.length) {
        this.room = null;
        await this.ctx.storage.delete(STORAGE_KEY);
        return;
      }
      for (const s of this.seats) {
        if (s.isBot) continue;
        s.connected = false;
        // 对局中对象被回收时，离线座位先由系统托管，重连后会自动取消。
        if (this.room.status === "playing") s.trustee = true;
      }
      this.rematchVotes = new Set(Array.isArray(snap.rematchVotes) ? snap.rematchVotes : []);
      const rc = this.rc();
      this.engine = restoreCardEngine(snap.engine, {
        roomId: this.room.roomId,
        base: rc.base,
        cap: rc.cap,
        wildCount: this.room.game === "ddz" ? this.room.wildCount : 0,
      });
      if (this.room.status === "playing" && !this.engine) {
        this.room.status = "lobby";
        this.room.turnDeadline = 0;
      }
      this.fixHost();
      if (this.room.status === "playing" && this.engine) {
        this.startBotWatch();
        if (this.engine.phase === "settled") this.scheduleGdNextDeal();
        else this.scheduleBots(this.initialBotSeats());
        if (!hasConnectedHuman(this.seats)) this.scheduleEmptyCleanup(EMPTY_PLAYING_GRACE);
      } else {
        for (const s of this.seats) {
          if (!s.isBot && !s.connected) this.scheduleLobbySeatCleanup(s);
        }
        if (!this.seats.some((s) => !s.isBot)) this.scheduleEmptyCleanup(1000);
        else if (!hasConnectedHuman(this.seats)) this.scheduleEmptyCleanup(20000);
      }
    } catch (err) {
      console.error("room restore failed", err);
    }
  }

  async persist() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    try {
      // allowUnconfirmed 让出牌/走子广播不被 DO 存储输出闸门阻塞；高频动作由 persistSoon 合并落盘。
      const opts = { allowUnconfirmed: true };
      if (!this.room) {
        await this.ctx.storage.delete(STORAGE_KEY, opts);
        return;
      }
      await this.ctx.storage.put(STORAGE_KEY, {
        v: SNAPSHOT_VERSION,
        room: encodeValue(this.room),
        seats: encodeValue(this.seats),
        engine: snapshotCardEngine(this.engine),
        rematchVotes: [...this.rematchVotes],
      }, opts);
    } catch (err) {
      console.error("room persist failed", err);
    }
  }

  persistSoon(delay = PERSIST_DEBOUNCE) {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persist().catch((err) => console.error("room persist failed", err));
    }, delay);
  }

  cancelLobbySeatCleanup(seatOrId) {
    const id = typeof seatOrId === "string" ? seatOrId : seatOrId && seatOrId.id;
    if (!id) return;
    const timer = this.lobbyCleanupTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.lobbyCleanupTimers.delete(id);
    }
  }

  clearLobbySeatCleanups() {
    for (const timer of this.lobbyCleanupTimers.values()) clearTimeout(timer);
    this.lobbyCleanupTimers.clear();
  }

  cancelEmptyCleanup() {
    if (this.emptyCleanupTimer) {
      clearTimeout(this.emptyCleanupTimer);
      this.emptyCleanupTimer = null;
    }
  }

  scheduleEmptyCleanup(delay = 20000) {
    this.cancelEmptyCleanup();
    const timer = setTimeout(() => {
      if (this.emptyCleanupTimer !== timer) return;
      this.emptyCleanupTimer = null;
      if (!this.room || hasConnectedHuman(this.seats)) return;
      this.clearRoom().catch((err) => console.error("room empty cleanup failed", err));
    }, Math.max(0, delay));
    this.emptyCleanupTimer = timer;
  }

  clearRoomTimers() {
    if (this.botTimer) { clearTimeout(this.botTimer); this.botTimer = null; }
    this.botScheduledAt = 0;
    if (this.botWatch) { clearInterval(this.botWatch); this.botWatch = null; }
    if (this.matchTimer) { clearTimeout(this.matchTimer); this.matchTimer = null; }
    if (this.gdNextTimer) { clearTimeout(this.gdNextTimer); this.gdNextTimer = null; }
    this.clearLobbySeatCleanups();
    this.cancelEmptyCleanup();
  }

  async clearRoom() {
    const roomId = this.room && this.room.roomId;
    this.clearRoomTimers();
    for (const ws of this.seatSockets.values()) {
      try { ws.close(1000, "room closed"); } catch {}
    }
    this.seatSockets.clear();
    this.socketSeats.clear();
    this.rematchVotes.clear();
    this.room = null;
    this.seats = [];
    this.engine = null;
    await this.persist();
    // 若清房期间同一房间号已有新玩家建房，则保留新房间写入的 rooms_meta。
    if (roomId && !(this.room && this.room.roomId === roomId)) {
      try {
        await ensureDb(this.env);
        await this.env.DB.prepare("DELETE FROM rooms_meta WHERE room_id = ?").bind(roomId).run();
      } catch (err) {
        console.error("room meta cleanup failed", err);
      }
    }
  }

  scheduleLobbySeatCleanup(seat, delay = 20000) {
    if (!seat || seat.isBot || !seat.id) return;
    if (this.lobbyCleanupTimers.has(seat.id)) return;
    const timer = setTimeout(() => {
      this.lobbyCleanupTimers.delete(seat.id);
      this.cleanupLobbySeat(seat).catch((err) => console.error("room lobby cleanup failed", err));
    }, delay);
    this.lobbyCleanupTimers.set(seat.id, timer);
  }

  async cleanupLobbySeat(seat) {
    if (!this.room || this.room.status !== "lobby" || !seat || seat.isBot || seat.connected) return;
    if (!this.seats.some((s) => s.id === seat.id)) return;
    this.cancelLobbySeatCleanup(seat);
    this.seats = this.seats.filter((s) => s.id !== seat.id);
    if (!hasConnectedHuman(this.seats)) {
      // 最后一位真人离开后整间清除（包括残留的人机座位），不再留下无人房。
      await this.clearRoom();
      return;
    }
    this.fixHost();
    this.broadcast(this.lobbyPayload());
    this.broadcastCurrentStateLobby();
    await this.touchMeta(this.seats.filter((s) => s.connected).length);
    await this.persist();
  }

  async record(ws, evt) {
    try {
      await ensureDb(this.env);
      const m = (ws && this.socketMeta.get(ws)) || {};
      await recordEvent(this.env, { ...m, ...evt });
    } catch {}
  }

  async fetch(request) {
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }
    const url = new URL(request.url);
    const roomId = decodeURIComponent(url.pathname.split("/")[3] || url.searchParams.get("roomId") || "room");
    if (!this.room) {
      this.room = {
        roomId,
        game: "ddz",
        roomType: "novice",
        hostId: "",
        hidden: false,
        difficulty: "easy",
        fromMatch: false,
        wildCount: 0,
        preMode: "normal",
        status: "lobby",
        turnDeadline: 0,
      };
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    this.socketMeta.set(server, { ...requestMeta(request) });
    server.addEventListener("message", (ev) => {
      this.onMessage(server, ev.data).catch((err) => {
        console.error("room message error", err && err.stack ? err.stack : err);
        this.send(server, { t: "error", msg: "服务器内部错误" });
      });
    });
    server.addEventListener("close", () => this.onClose(server));
    server.addEventListener("error", () => this.onClose(server));
    return new Response(null, { status: 101, webSocket: client });
  }

  send(ws, obj) {
    try {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
    } catch {}
  }

  broadcast(obj) {
    for (const ws of this.seatSockets.values()) this.send(ws, obj);
  }

  toSeat(seatId, obj) {
    const ws = this.seatSockets.get(seatId);
    if (ws) this.send(ws, obj);
  }

  seatByToken(token) {
    if (!token) return null;
    return this.seats.find((s) => s.token === token) || null;
  }

  socketSeat(ws) {
    const id = this.socketSeats.get(ws);
    return id ? this.seats.find((s) => s.id === id) || null : null;
  }

  meta(s) {
    return {
      name: s.name,
      seat: s.seat,
      connected: !!s.connected,
      score: s.score || 0,
      beans: s.beans,
      isBot: !!s.isBot,
      trustee: !!s.trustee,
    };
  }

  seatsMeta() {
    return this.seats.slice().sort((a, b) => a.seat - b.seat).map((s) => this.meta(s));
  }

  rc() {
    return roomConfig(this.room && this.room.roomType);
  }

  lobbyPayload() {
    const rc = this.rc();
    return {
      t: "lobby",
      roomType: rc.id,
      roomTypeName: rc.name,
      base: rc.base,
      cap: rc.cap,
      gameMode: this.room.game,
      seated: this.seatsMeta(),
    };
  }

  async touchMeta(players) {
    if (!this.room) return;
    const rc = this.rc();
    try {
      await ensureDb(this.env);
      if (players > 0) {
        await this.env.DB.prepare(
          `INSERT INTO rooms_meta (room_id, game, host_name, hidden, players, max_players, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(room_id) DO UPDATE SET game = excluded.game, host_name = excluded.host_name,
             hidden = excluded.hidden, players = excluded.players, max_players = excluded.max_players, updated_at = excluded.updated_at`,
        )
          .bind(
            this.room.roomId,
            this.room.game,
            (this.seats.find((s) => s.id === this.room.hostId) || this.seats[0] || {}).name || "房主",
            this.room.hidden ? 1 : 0,
            players,
            maxPlayersFor(this.room.game),
            Date.now(),
          )
          .run();
      } else {
        await this.env.DB.prepare("DELETE FROM rooms_meta WHERE room_id = ?").bind(this.room.roomId).run();
      }
    } catch (err) {
      console.error("touchMeta failed", err);
    }
  }

  async resolveUser(sessionToken) {
    if (!sessionToken) return null;
    try {
      await ensureDb(this.env);
      return await this.env.DB.prepare(
        "SELECT u.id, u.name, u.nick, u.beans FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?",
      )
        .bind(sessionToken, Date.now())
        .first();
    } catch {
      return null;
    }
  }

  async onMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    if (msg.t === "ping") return this.send(ws, { t: "pong" });
    if (msg.t === "join") return this.onJoin(ws, msg);
    const seat = this.socketSeat(ws);
    if (!seat) return this.send(ws, { t: "error", msg: "请先加入房间" });

    if (msg.t === "start") return this.onStart(ws, seat);
    if (msg.t === "addbot") return this.onAddBot(ws, seat, 1);
    if (msg.t === "opts") {
      if (seat.id === this.room.hostId && this.room.status === "lobby") {
        if (msg.difficulty && ["easy", "normal", "hard"].includes(msg.difficulty)) this.room.difficulty = msg.difficulty;
        this.broadcast(this.lobbyPayload());
        this.persistSoon();
      }
      return;
    }
    if (msg.t === "rematch") return this.onRematch(ws, seat);
    if (msg.t === "leave") return this.onLeave(ws, seat);
    if (msg.t === "emote") {
      const text = String(msg.text || "").slice(0, 30);
      if (text) {
        this.broadcast({ t: "emote", name: seat.name, text });
        await this.record(ws, {
          kind: "room.emote",
          result: "ok",
          actor_id: seat.userId || undefined,
          actor_name: seat.name,
          target_name: this.room.roomId,
          meta: { game: this.room.game, text },
        });
      }
      return;
    }
    if (msg.t === "chat") {
      const text = String(msg.text || "").trim().slice(0, 120);
      if (text) {
        this.broadcast({ t: "info", msg: `${seat.name}：${text}` });
        await this.record(ws, {
          kind: "room.chat",
          result: "ok",
          actor_id: seat.userId || undefined,
          actor_name: seat.name,
          target_name: this.room.roomId,
          meta: { game: this.room.game, text },
        });
      }
      return;
    }
    if (msg.t === "trustee") {
      seat.trustee = !!msg.on;
      if (this.engine && this.room.status === "playing") {
        this.broadcastCurrentState();
        this.scheduleBots([seat.seat]);
      }
      this.persistSoon();
      return;
    }

    if (!this.engine || this.room.status !== "playing") {
      return this.send(ws, { t: "error", msg: "当前不在对局中" });
    }
    if (msg.t === "hint") {
      const res = this.engine.handle(seat.seat, msg);
      if (res && res.ok && Array.isArray(res.hint)) {
        this.send(ws, { t: "hint", hints: [{ cards: res.hint }] });
      } else if (res && res.ok && res.hints) {
        this.send(ws, { t: "hint", hints: res.hints });
      } else {
        this.send(ws, { t: "error", msg: (res && res.error) || "没有可出的牌" });
      }
      return;
    }
    await this.applyEngineAction(seat, msg, ws);
  }

  async onJoin(ws, msg) {
    await ensureDb(this.env);
    if (!this.room) this.room = { roomId: "room", game: "ddz", roomType: "novice", hostId: "", hidden: false, difficulty: "easy", status: "lobby" };
    const name = String(msg.name || "玩家").trim().slice(0, 12) || "玩家";
    this.socketMeta.set(ws, {
      ...(this.socketMeta.get(ws) || {}),
      device_id: msg.dev || null,
      fp: msg.fp || null,
    });
    let seat = this.seatByToken(msg.token);
    if (seat) {
      // Reconnect with the saved token.
      const old = this.seatSockets.get(seat.id);
      if (old && old !== ws) {
        this.socketSeats.delete(old);
        try { old.close(); } catch {}
      }
      seat.connected = true;
      seat.trustee = false;
      this.cancelLobbySeatCleanup(seat);
      this.cancelEmptyCleanup();
      this.seatSockets.set(seat.id, ws);
      this.socketSeats.set(ws, seat.id);
      this.send(ws, { t: "hello", roomId: this.room.roomId, roomType: this.room.roomType, gameMode: this.room.game, seated: this.seatsMeta() });
      this.send(ws, {
        t: "joined",
        playerId: seat.id,
        token: seat.token,
        seat: seat.seat,
        name: seat.name,
        gameMode: this.room.game,
        reconnected: true,
      });
      if (this.engine) this.send(ws, { t: "state", ...this.buildStatePayload(seat.seat), seats: this.seatsMeta() });
      else {
        this.send(ws, this.lobbyPayload());
        this.broadcast({ t: "state", ...this.buildStatePayload(seat.seat), seats: this.seatsMeta() });
      }
      await this.record(ws, {
        kind: "room.join",
        result: "ok",
        actor_id: seat.userId || undefined,
        actor_name: seat.name,
        target_name: this.room.roomId,
        meta: {
          game: this.room.game,
          roomType: this.room.roomType,
          roomId: this.room.roomId,
          seat: seat.seat,
          reconnect: true,
        },
      });
      await this.persist();
      return;
    }

    if (this.room.status !== "lobby") {
      await this.record(ws, {
        kind: "room.join",
        result: "fail",
        reason: "IN_GAME",
        actor_name: name,
        target_name: this.room.roomId,
        meta: { game: this.room.game, roomType: this.room.roomType, roomId: this.room.roomId },
      });
      this.send(ws, { t: "error", msg: "房间已开局，请等待本局结束或换一个房间" });
      return;
    }
    const max = maxPlayersFor(this.room.game);
    if (this.seats.length >= max) {
      await this.record(ws, {
        kind: "room.join",
        result: "fail",
        reason: "ROOM_FULL",
        actor_name: name,
        target_name: this.room.roomId,
        meta: { game: this.room.game, roomType: this.room.roomType, roomId: this.room.roomId },
      });
      this.send(ws, { t: "error", msg: "房间已满" });
      return;
    }

    if (msg.fromMatch) this.room.fromMatch = true;
    if (msg.room && ROOMS.some((r) => r.id === msg.room)) this.room.roomType = msg.room;
    if (CARD_GAMES.includes(msg.game)) this.room.game = msg.game;
    this.room.hidden = !!msg.hidden;
    if (msg.difficulty && ["easy", "normal", "hard"].includes(msg.difficulty)) this.room.difficulty = msg.difficulty;
    this.room.wildCount = msg.wild2 ? 2 : msg.wild ? 1 : 0;
    // 癞子场按场次固定启用 1 个癞子点数（使用天地癞子建房时以 wild2 为准）。
    if (this.room.roomType === "wild" && !this.room.wildCount) this.room.wildCount = 1;
    this.room.preMode = msg.noshuffle ? "noshuffle" : msg.swap3 ? "swap3" : msg.discard3 ? "discard3" : "normal";

    const user = await this.resolveUser(msg.session);
    const used = new Set(this.seats.map((s) => s.seat));
    let seatNo = 0;
    while (used.has(seatNo)) seatNo++;
    seat = {
      id: "p" + randHex(14),
      token: randHex(14),
      name,
      seat: seatNo,
      connected: true,
      score: 0,
      beans: user ? user.beans : 3000,
      isBot: false,
      userId: user ? user.id : null,
      trustee: false,
    };
    this.seats.push(seat);
    this.cancelEmptyCleanup();
    if (!this.room.hostId) this.room.hostId = seat.id;
    this.seatSockets.set(seat.id, ws);
    this.socketSeats.set(ws, seat.id);

    this.send(ws, { t: "hello", roomId: this.room.roomId, roomType: this.room.roomType, gameMode: this.room.game, seated: this.seatsMeta() });
    this.send(ws, {
      t: "joined",
      playerId: seat.id,
      token: seat.token,
      seat: seat.seat,
      name: seat.name,
      gameMode: this.room.game,
    });
    this.broadcast(this.lobbyPayload());
    for (const s of this.seats) this.send(this.seatSockets.get(s.id), { t: "state", ...this.buildStatePayload(s.seat), seats: this.seatsMeta(), view: null, handsLeft: null, turnDeadline: 0 });
    await this.touchMeta(this.seats.filter((s) => s.connected).length);
    if (this.room.fromMatch && !this.engine) this.scheduleMatchStart();
    await this.record(ws, {
      kind: "room.join",
      result: "ok",
      actor_id: user ? user.id : undefined,
      actor_name: seat.name,
      target_name: this.room.roomId,
      meta: {
        game: this.room.game,
        roomType: this.room.roomType,
        roomId: this.room.roomId,
        seat: seat.seat,
        host: seat.id === this.room.hostId,
        fromMatch: !!this.room.fromMatch,
      },
    });
    await this.persist();
  }

  scheduleMatchStart() {
    if (this.matchTimer) return;
    this.matchTimer = setTimeout(() => {
      this.matchTimer = null;
      if (this.room && this.room.status === "lobby" && this.seats.some((s) => s.connected && !s.isBot)) {
        this.beginStart();
      }
    }, 1200);
  }

  async onStart(ws, seat) {
    if (this.room.status !== "lobby") return;
    if (seat.id !== this.room.hostId) {
      if (!this.room.fromMatch) this.send(ws, { t: "error", msg: "只有房主可以开始游戏" });
      return;
    }
    if (this.room.fromMatch) {
      // Give a matched human peer a brief moment to complete the handshake.
      this.send(ws, this.lobbyPayload());
      this.scheduleMatchStart();
      return;
    }
    await this.beginStart();
  }

  botSeatFree(startAt = 1) {
    const used = new Set(this.seats.map((s) => s.seat));
    for (let i = startAt; i < 8; i++) if (!used.has(i)) return i;
    return -1;
  }

  async beginStart() {
    if (!this.room || this.room.status !== "lobby") return;
    this.cancelEmptyCleanup();
    const hostSeat = this.seats.find((s) => s.id === this.room.hostId);
    const max = maxPlayersFor(this.room.game);
    let added = 0;
    while (this.seats.length < max) {
      const seatNo = this.botSeatFree(1);
      if (seatNo < 0) break;
      this.seats.push({
        id: "b" + randHex(12),
        token: randHex(14),
        name: BOT_NAMES[(added + seatNo) % BOT_NAMES.length],
        seat: seatNo,
        connected: true,
        score: 0,
        beans: 3000,
        isBot: true,
        userId: null,
        trustee: false,
      });
      added++;
    }
    this.seats.sort((a, b) => a.seat - b.seat);
    this.broadcast(this.lobbyPayload());
    if (added > 0) this.broadcast({ t: "info", msg: `已加入 ${added} 个机器人，开始人机对局（欢乐豆按每日额度结算）` });
    const rc = this.rc();
    this.room.status = "playing";
    this.engine = createCardEngine(this.room.game, {
      roomId: this.room.roomId,
      base: rc.base,
      cap: rc.cap,
      wildCount: this.room.game === "ddz" ? this.room.wildCount : 0,
    });
    this.rematchVotes.clear();
    this.broadcast({ t: "info", msg: GAME_INFO[this.room.game] || GAME_INFO.ddz });
    await this.touchMeta(0);
    await this.persist();
    await this.record(this.seatSockets.get(this.room.hostId), {
      kind: "game.start",
      result: "ok",
      actor_id: hostSeat && hostSeat.userId ? hostSeat.userId : undefined,
      actor_name: hostSeat ? hostSeat.name : undefined,
      target_name: this.room.roomId,
      meta: {
        game: this.room.game,
        roomId: this.room.roomId,
        roomType: this.room.roomType,
        bots_added: added,
        humans: this.seats.filter((s) => !s.isBot).length,
        fromMatch: !!this.room.fromMatch,
      },
    });
    this.broadcastCurrentState();
    this.startBotWatch();
    this.scheduleBots(this.initialBotSeats());
  }

  initialBotSeats() {
    const e = this.engine;
    if (!e) return [];
    if (e.phase === "grabbing") return [e.grabSeat];
    if (e.phase === "discard4") return (e.discarders || []).filter((s) => !e.discardPicked[s]);
    if (e.phase === "tribute" || e.phase === "return") return [e.actionSeat];
    if (e.phase === "calling" || e.phase === "bidding" || e.phase === "playing" || e.phase === "doubling") return [e.actionSeat];
    return [];
  }

  async onAddBot(ws, seat) {
    if (this.room.status !== "lobby") return;
    if (seat.id !== this.room.hostId) return this.send(ws, { t: "error", msg: "只有房主可以添加机器人" });
    if (this.seats.length >= maxPlayersFor(this.room.game)) return this.send(ws, { t: "error", msg: "房间已满" });
    const seatNo = this.botSeatFree(1);
    if (seatNo < 0) return;
    this.seats.push({
      id: "b" + randHex(12),
      token: randHex(14),
      name: BOT_NAMES[this.seats.length % BOT_NAMES.length],
      seat: seatNo,
      connected: true,
      score: 0,
      beans: 3000,
      isBot: true,
      userId: null,
      trustee: false,
    });
    this.seats.sort((a, b) => a.seat - b.seat);
    this.broadcast(this.lobbyPayload());
    await this.record(ws, {
      kind: "room.addbot",
      result: "ok",
      actor_id: seat.userId || undefined,
      actor_name: seat.name,
      target_name: this.room.roomId,
      meta: { game: this.room.game, seats: this.seats.length },
    });
    this.persistSoon();
  }

  buildStatePayload(forSeat) {
    const rc = this.rc();
    const game = this.room.game;
    if (!this.engine) {
      return {
        t: "state",
        view: null,
        roomType: rc.id,
        roomTypeName: rc.name,
        seats: this.seatsMeta(),
        base: rc.base,
        cap: rc.cap,
        turnDeadline: 0,
        handsLeft: null,
        gameMode: game,
      };
    }
    const view = this.engine.viewFor(forSeat);
    const handCounts = view.handCounts || [];
    const playing = this.engine.phase !== "settled";
    if (playing) this.room.turnDeadline = Date.now() + 30000;
    else this.room.turnDeadline = 0;
    return {
      t: "state",
      view,
      roomType: rc.id,
      roomTypeName: rc.name,
      seats: this.seatsMeta(),
      base: rc.base,
      cap: rc.cap,
      turnDeadline: this.room.turnDeadline,
      handsLeft: handCounts,
      gameMode: game,
    };
  }

  broadcastCurrentState() {
    for (const s of this.seats) {
      const ws = this.seatSockets.get(s.id);
      if (ws) this.send(ws, { ...this.buildStatePayload(s.seat), seats: this.seatsMeta() });
    }
  }

  /** 看门狗：任何漏掉的机器人回合都会在 0.9 秒内被重新调度。 */
  startBotWatch() {
    if (this.botWatch) return;
    this.botWatch = setInterval(() => {
      try {
        if (!this.engine || !this.room || this.room.status !== "playing" || this.engine.phase === "settled") return;
        if (this.botTimer) {
          // 正常计时器 0.62s 触发；超过 1.8s 仍未触发说明定时器丢失，清掉后重新调度。
          if (Date.now() - this.botScheduledAt < 1800) return;
          clearTimeout(this.botTimer);
          this.botTimer = null;
        }
        this.scheduleBots(this.initialBotSeats());
      } catch {}
    }, 900);
  }

  scheduleBots(seats) {
    if (this.botTimer) return;
    if (!this.engine || this.engine.phase === "settled") return;
    const candidates = (Array.isArray(seats) ? seats : [seats]).filter((n) => {
      const s = this.seats.find((x) => x.seat === n);
      return s && (s.isBot || s.trustee);
    });
    if (!candidates.length) return;
    const seatNo = candidates[0];
    this.botScheduledAt = Date.now();
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      this.botScheduledAt = 0;
      this.runBot(seatNo).catch((err) => console.error("bot error", err));
    }, 620);
  }

  async runBot(seatNo) {
    if (!this.engine || this.room.status !== "playing" || this.engine.phase === "settled") return;
    const seat = this.seats.find((s) => s.seat === seatNo);
    if (!seat || !(seat.isBot || seat.trustee)) return;
    const msg = this.engine.botMove(seatNo);
    if (!msg) return;
    const res = this.engine.handle(seatNo, msg);
    if (!res.ok) {
      // A bot should never get stuck: fall back to pass when possible.
      const fallback = msg.t === "play" ? { t: "pass" } : null;
      if (fallback) {
        const r2 = this.engine.handle(seatNo, fallback);
        if (r2 && r2.ok) return this.afterEngineResult(seat, r2);
      }
      console.error("bot rejected", seatNo, msg, res.error);
      return;
    }
    await this.record(null, {
      kind: "game.action",
      result: "ok",
      actor_name: seat.name,
      target_name: this.room.roomId,
      meta: {
        game: this.room.game,
        roomId: this.room.roomId,
        act: msg && msg.t,
        cards: Array.isArray(msg && msg.cards) ? msg.cards.length : undefined,
        phase: this.engine.phase,
        bot: true,
      },
    });
    await this.afterEngineResult(seat, res);
  }

  async applyEngineAction(seat, msg, ws) {
    const res = this.engine.handle(seat.seat, msg);
    await this.record(ws, {
      kind: "game.action",
      result: res.ok ? "ok" : "fail",
      reason: res.ok ? undefined : res.error || "REJECTED",
      actor_id: seat.userId || undefined,
      actor_name: seat.name,
      target_name: this.room.roomId,
      meta: {
        game: this.room.game,
        roomId: this.room.roomId,
        act: msg && msg.t,
        cards: Array.isArray(msg && msg.cards) ? msg.cards.length : undefined,
        phase: this.engine && this.engine.phase,
        bot: false,
      },
    });
    if (!res.ok) {
      this.send(ws, { t: "error", msg: res.error || "操作失败" });
      return;
    }
    await this.afterEngineResult(seat, res);
  }

  async afterEngineResult(seat, res) {
    if (!this.engine) return;
    if (res.info) this.broadcast({ t: "info", msg: res.info });
    if (res.settle || this.engine.phase === "settled") {
      await this.finalizeSettlement();
      this.broadcastCurrentState();
      this.scheduleGdNextDeal();
      await this.persist();
      return;
    }
    this.broadcastCurrentState();
    if (res.playing) {
      this.scheduleBots(this.initialBotSeats());
    } else if (Array.isArray(res.botSeats)) {
      this.scheduleBots(res.botSeats);
    }
    this.persistSoon();
  }

  scheduleGdNextDeal() {
    if (this.gdNextTimer) { clearTimeout(this.gdNextTimer); this.gdNextTimer = null; }
    if (!this.room || this.room.game !== "gd" || !this.engine) return;
    if (this.engine.phase !== "settled" || this.engine.matchOver) return;
    const eng = this.engine;
    this.gdNextTimer = setTimeout(() => {
      this.gdNextTimer = null;
      if (this.engine !== eng || !this.room || this.room.status !== "playing") return;
      if (eng.phase !== "settled" || eng.matchOver) return;
      const msgs = eng.startNextDeal();
      if (!msgs) return;
      for (const m of msgs) this.broadcast(m);
      this.broadcastCurrentState();
      this.startBotWatch();
      this.scheduleBots(this.initialBotSeats());
      this.persistSoon();
    }, 6000);
  }

  async finalizeSettlement() {
    const e = this.engine;
    if (!e) return;
    const delta = e.scoreDelta || e.seats && [];
    const scoreDelta = e.scoreDelta || [0, 0, 0, 0];
    void delta;
    const anyHuman = this.seats.some((s) => !s.isBot);
    const pve = this.seats.some((s) => s.isBot);
    const names = this.seats.slice().sort((a, b) => a.seat - b.seat).map((s) => s.name);
    await this.record(null, {
      kind: "game.over",
      result: "ok",
      target_name: this.room.roomId,
      meta: {
        game: this.room.game,
        roomId: this.room.roomId,
        roomType: this.room.roomType,
        pve,
        fromMatch: !!this.room.fromMatch,
        multiplier: e.finalMultiplier || e.multiplier || 1,
        spring: !!e.spring,
        landlord_seat: Number.isInteger(e.landlord) ? e.landlord : undefined,
        seats: this.seats
          .slice()
          .sort((a, b) => a.seat - b.seat)
          .map((s) => ({
            seat: s.seat,
            name: s.name,
            bot: !!s.isBot,
            delta: Number(scoreDelta[s.seat] || 0),
            beans_after: Math.max(0, (Number(s.beans) || 0) + Number(scoreDelta[s.seat] || 0)),
          })),
      },
    });
    let replaySaved = false;
    for (const s of this.seats) {
      const d = Number(scoreDelta[s.seat] || 0);
      s.score = (s.score || 0) + d;
      s.beans = Math.max(0, (s.beans || 0) + d);
      if (s.isBot || !s.userId) continue;
      const won = d > 0;
      let role = "farmer";
      if (this.room.game === "ddz" || this.room.game === "ddz4") role = s.seat === e.landlord ? "landlord" : "farmer";
      else if (this.room.game === "2v2" || this.room.game === "gd") role = "team";
      try {
        if (!replaySaved) {
          await this.env.DB.prepare("INSERT OR REPLACE INTO replays (rid, data, created_at) VALUES (?, ?, ?)")
            .bind(e.gameId, JSON.stringify(e.replayData(this.seats.slice().sort((a, b) => a.seat - b.seat))), Date.now())
            .run();
          replaySaved = true;
        }
        await this.env.DB.batch([
          this.env.DB.prepare(
            "UPDATE users SET beans = MAX(0, beans + ?), stars = MAX(0, stars + ?), games = games + 1, wins = wins + ? WHERE id = ?",
          ).bind(d, won ? 1 : -1, won ? 1 : 0, s.userId),
          this.env.DB.prepare(
            "INSERT INTO history (user_id, ts, win, role, delta, multiplier, spring, pve, mode, rid, game, players) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          ).bind(
            s.userId,
            Date.now(),
            won ? 1 : 0,
            role,
            d,
            e.finalMultiplier || e.multiplier || 1,
            e.spring ? 1 : 0,
            pve ? 1 : 0,
            this.room.fromMatch ? "match" : "room",
            e.gameId,
            this.room.game,
            JSON.stringify(names),
          ),
        ]);
        const row = await this.env.DB.prepare("SELECT beans FROM users WHERE id = ?").bind(s.userId).first();
        if (row) s.beans = row.beans;
      } catch (err) {
        console.error("settlement persist failed", err);
      }
    }
    try {
      await this.env.DB.prepare("DELETE FROM match_queue WHERE room_id = ?").bind(this.room.roomId).run();
    } catch {}
    void anyHuman;
  }

  async onRematch(ws, seat) {
    if (!this.engine || this.engine.phase !== "settled") return;
    if (seat.isBot) return;
    this.rematchVotes.add(seat.id);
    const humans = this.seats.filter((s) => !s.isBot && s.connected);
    if (!humans.every((s) => this.rematchVotes.has(s.id))) return;
    // All connected humans agreed: start a fresh deal in the same room.
    this.cancelEmptyCleanup();
    if (this.gdNextTimer) { clearTimeout(this.gdNextTimer); this.gdNextTimer = null; }
    const rc = this.rc();
    this.engine = createCardEngine(this.room.game, {
      roomId: this.room.roomId,
      base: rc.base,
      cap: rc.cap,
      wildCount: this.room.game === "ddz" ? this.room.wildCount : 0,
    });
    this.rematchVotes.clear();
    this.room.status = "playing";
    this.broadcast({ t: "info", msg: "新的一局开始" });
    await this.record(ws, {
      kind: "game.rematch",
      result: "ok",
      actor_id: seat.userId || undefined,
      actor_name: seat.name,
      target_name: this.room.roomId,
      meta: { game: this.room.game, roomId: this.room.roomId },
    });
    this.broadcastCurrentState();
    this.startBotWatch();
    this.scheduleBots(this.initialBotSeats());
    await this.persist();
  }

  async onLeave(ws, seat) {
    await this.record(ws, {
      kind: "room.leave",
      result: "ok",
      actor_id: seat.userId || undefined,
      actor_name: seat.name,
      target_name: this.room && this.room.roomId,
      meta: {
        game: this.room && this.room.game,
        roomId: this.room && this.room.roomId,
        lobby: !!(this.room && this.room.status === "lobby"),
        seat: seat.seat,
      },
    });
    if (this.room && this.room.status === "lobby") {
      this.cancelLobbySeatCleanup(seat);
      this.seats = this.seats.filter((s) => s.id !== seat.id);
      this.seatSockets.delete(seat.id);
      this.socketSeats.delete(ws);
      try { ws.close(1000, "leave"); } catch {}
      if (!hasConnectedHuman(this.seats)) {
        // 人机/离线座位不算“有人”，最后一位真人离开即整间清除。
        await this.clearRoom();
        return;
      }
      this.fixHost();
      this.broadcast(this.lobbyPayload());
      this.broadcastCurrentStateLobby();
      await this.touchMeta(this.seats.filter((s) => s.connected).length);
      await this.persist();
      return;
    }
    // In a running game leaving hands the seat to the built-in trustee.
    seat.connected = false;
    seat.trustee = true;
    this.seatSockets.delete(seat.id);
    this.socketSeats.delete(ws);
    try { ws.close(1000, "leave"); } catch {}
    if (this.engine && this.engine.phase !== "settled") {
      this.scheduleBots([seat.seat]);
    }
    if (!hasConnectedHuman(this.seats)) this.scheduleEmptyCleanup(EMPTY_PLAYING_GRACE);
    await this.persist();
  }

  broadcastCurrentStateLobby() {
    for (const s of this.seats) {
      const ws = this.seatSockets.get(s.id);
      if (ws) this.send(ws, { t: "state", ...this.buildStatePayload(s.seat), seats: this.seatsMeta(), view: null, handsLeft: null, turnDeadline: 0 });
    }
  }

  fixHost() {
    if (!this.room) return;
    if (!this.seats.some((s) => s.id === this.room.hostId)) {
      const next = this.seats.find((s) => s.connected && !s.isBot) || this.seats[0];
      this.room.hostId = next ? next.id : "";
    }
  }

  async onClose(ws) {
    const seat = this.socketSeat(ws);
    this.socketSeats.delete(ws);
    if (!seat) return;
    await this.record(ws, {
      kind: "room.disconnect",
      result: "ok",
      actor_id: seat.userId || undefined,
      actor_name: seat.name,
      target_name: this.room && this.room.roomId,
      meta: {
        game: this.room && this.room.game,
        roomId: this.room && this.room.roomId,
        status: this.room && this.room.status,
        phase: this.engine && this.engine.phase,
        seat: seat.seat,
      },
    });
    this.socketMeta.delete(ws);
    if (this.seatSockets.get(seat.id) === ws) this.seatSockets.delete(seat.id);
    seat.connected = false;
    if (!this.room) return;
    if (this.room.status === "lobby") {
      // Keep the seat for a short grace period so a refresh can reconnect with the saved token.
      this.scheduleLobbySeatCleanup(seat);
      if (!hasConnectedHuman(this.seats)) this.scheduleEmptyCleanup(20000);
    } else {
      if (this.engine && this.engine.phase !== "settled") {
        seat.trustee = true;
        this.scheduleBots([seat.seat]);
      }
      if (!hasConnectedHuman(this.seats)) this.scheduleEmptyCleanup(EMPTY_PLAYING_GRACE);
    }
    await this.persist();
    this.touchMeta(0).catch(() => {});
  }
}
