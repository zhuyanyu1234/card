import { DurableObject } from "cloudflare:workers";
import { CASUAL_GAMES, GAME_NAMES } from "./constants.js";
import { CasualGame } from "./games/casual.js";
import {
  SNAPSHOT_VERSION,
  encodeValue,
  decodeValue,
  snapshotCasualEngine,
  restoreCasualEngine,
} from "./snapshot.js";
import { hasConnectedHuman, normalizeCasualLobbyPlayers } from "./lifecycle.js";
import { ensureDb } from "./db.js";
import { recordEvent, requestMeta } from "./events.js";
import { computeCasualDeltas } from "./casual-rewards.js";

const STORAGE_KEY = "casual-state";
const OVER_RETURN_DELAY = 2200;
const LOBBY_REAP_DELAY = 8000;
const EMPTY_PLAYING_GRACE = 30000;
const PERSIST_DEBOUNCE = 120;

const BOT_NAMES = ["AI·小惠", "AI·小勇", "AI·小静", "AI·小强", "AI·小美", "AI·小刚"];

function randHex(bytes = 8) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

function maxPlayersFor(game) {
  return ["c24", "fly", "mahjong"].includes(game) ? 4 : 2;
}

export class CasualDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.room = null;
    this.players = [];
    this.sockets = new Map();
    this.socketIds = new Map();
    this.socketMeta = new Map();
    this.engine = null;
    this.botTimers = new Map();
    this.gameTimers = new Set();
    this.pendingRoundTimer = null;
    this.pendingOver = null;
    this.persistTimer = null;
    this.overTimer = null;
    this.emptyCleanupTimer = null;
    // 从 Durable Object storage 恢复房间与对局；阻塞并发请求直到恢复完成。
    this.ctx.blockConcurrencyWhile(async () => {
      await this.restoreState();
    });
  }

  async restoreState() {
    try {
      const snap = await this.ctx.storage.get(STORAGE_KEY);
      if (!snap || snap.v !== SNAPSHOT_VERSION) return;
      const room = decodeValue(snap.room);
      const players = decodeValue(snap.players);
      if (!room || typeof room.roomId !== "string" || !Array.isArray(players)) {
        await this.ctx.storage.delete(STORAGE_KEY);
        return;
      }
      this.room = room;
      this.players = players.filter((p) => p && p.id);
      if (!this.players.length) {
        this.room = null;
        await this.ctx.storage.delete(STORAGE_KEY);
        return;
      }
      for (const p of this.players) if (!p.isBot) p.connected = false;
      this.engine = restoreCasualEngine(snap.engine, this.room.game, this.players, {
        goSize: this.room.goSize,
        botDifficulty: this.room.botDifficulty,
      });
      if (this.room.phase === "playing" && !this.engine) this.room.phase = "lobby";
      if (this.room.phase === "playing" && this.engine) {
        if (snap.pendingOver && snap.pendingOver.over) {
          // 结算广播前的短暂延迟内对象被回收：按剩余时间补发结算。
          this.pendingOver = decodeValue(snap.pendingOver);
          const remain = Math.max(0, Number(this.pendingOver.due || 0) - Date.now());
          const timer = setTimeout(() => {
            this.gameTimers.delete(timer);
            const over = this.pendingOver && this.pendingOver.over;
            if (over) this.finishOver(over).catch((err) => console.error("casual finishOver failed", err));
          }, remain);
          this.gameTimers.add(timer);
        } else {
          this.scheduleBots(this.currentBotIds());
          this.scheduleEngineFallback();
          if (this.room.game === "c24" && snap.pendingRoundTimer && typeof snap.pendingRoundTimer.kind === "string") {
            const remain = Math.max(0, Number(snap.pendingRoundTimer.due || 0) - Date.now());
            this.scheduleRoundTimer(snap.pendingRoundTimer.kind, remain);
          }
        }
        if (!hasConnectedHuman(this.players)) this.scheduleEmptyCleanup(EMPTY_PLAYING_GRACE);
      } else if (this.room.phase === "over") {
        if (this.engine) this.engine.over = true;
        const hasDue = Number.isFinite(Number(this.room.overDue));
        const remain = hasDue ? Math.max(0, Number(this.room.overDue) - Date.now()) : 0;
        this.scheduleReturnToLobby(remain);
        if (!hasConnectedHuman(this.players)) this.scheduleEmptyCleanup(LOBBY_REAP_DELAY);
      } else if (this.room.phase === "lobby") {
        for (const p of this.players) {
          if (!p.isBot && !p.connected) this.scheduleLobbyReap(p);
        }
        if (!this.players.some((p) => !p.isBot)) this.scheduleEmptyCleanup(1000);
        else if (!hasConnectedHuman(this.players)) this.scheduleEmptyCleanup(LOBBY_REAP_DELAY);
      }
    } catch (err) {
      console.error("casual restore failed", err);
    }
  }

  async persist() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    try {
      // Durable Object 默认的输出闸门会把后续 WebSocket 消息扣到落盘确认之后，
      // 每次走子都落盘会明显放大操作延迟；这里允许先发消息再异步确认，
      // 高频对局动作再由 persistSoon() 合并写入。
      const opts = { allowUnconfirmed: true };
      if (!this.room) {
        await this.ctx.storage.delete(STORAGE_KEY, opts);
        return;
      }
      await this.ctx.storage.put(STORAGE_KEY, {
        v: SNAPSHOT_VERSION,
        room: encodeValue(this.room),
        players: encodeValue(this.players),
        engine: snapshotCasualEngine(this.engine),
        pendingRoundTimer: this.pendingRoundTimer ? { ...this.pendingRoundTimer } : null,
        pendingOver: this.pendingOver ? encodeValue(this.pendingOver) : null,
      }, opts);
    } catch (err) {
      console.error("casual persist failed", err);
    }
  }

  persistSoon(delay = PERSIST_DEBOUNCE) {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persist().catch((err) => console.error("casual persist failed", err));
    }, delay);
  }

  cancelEmptyCleanup() {
    if (this.emptyCleanupTimer) {
      clearTimeout(this.emptyCleanupTimer);
      this.emptyCleanupTimer = null;
    }
  }

  scheduleEmptyCleanup(delay = LOBBY_REAP_DELAY) {
    this.cancelEmptyCleanup();
    const timer = setTimeout(() => {
      if (this.emptyCleanupTimer !== timer) return;
      this.emptyCleanupTimer = null;
      if (!this.room || hasConnectedHuman(this.players)) return;
      this.clearRoom().catch((err) => console.error("casual empty cleanup failed", err));
    }, Math.max(0, delay));
    this.emptyCleanupTimer = timer;
  }

  clearOverTimer() {
    if (this.overTimer) {
      clearTimeout(this.overTimer);
      this.overTimer = null;
    }
  }

  scheduleReturnToLobby(delay = OVER_RETURN_DELAY) {
    this.clearOverTimer();
    const timer = setTimeout(() => {
      if (this.overTimer !== timer) return;
      this.overTimer = null;
      this.returnToLobby().catch((err) => console.error("casual returnToLobby failed", err));
    }, Math.max(0, delay));
    this.overTimer = timer;
  }

  async clearRoom() {
    this.cancelEmptyCleanup();
    this.clearOverTimer();
    this.clearTimers();
    for (const ws of this.sockets.values()) {
      try { ws.close(1000, "room closed"); } catch {}
    }
    this.sockets.clear();
    this.socketIds.clear();
    this.room = null;
    this.players = [];
    this.engine = null;
    await this.persist();
  }

  scheduleLobbyReap(p, delay = LOBBY_REAP_DELAY) {
    if (!p || p.isBot) return;
    const timer = setTimeout(() => {
      this.gameTimers.delete(timer);
      if (!p.connected && this.room && (this.room.phase === "lobby" || this.room.phase === "over")) {
        this.removePlayer(p.id, null).catch((err) => console.error("casual lobby cleanup failed", err));
      }
    }, delay);
    this.gameTimers.add(timer);
  }

  scheduleRoundTimer(kind, delay) {
    const timer = setTimeout(async () => {
      this.gameTimers.delete(timer);
      if (this.pendingRoundTimer && this.pendingRoundTimer.kind === kind) this.pendingRoundTimer = null;
      if (!this.engine || !this.room || this.room.phase !== "playing") return;
      try {
        const next = this.engine.onRoundTimer(kind);
        if (next) await this.handleTimerResult(next);
        else this.persistSoon();
      } catch (err) {
        console.error("casual round timer failed", err);
      }
    }, Math.max(0, delay));
    this.pendingRoundTimer = { kind, due: Date.now() + Math.max(0, delay) };
    this.gameTimers.add(timer);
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
    const roomId = decodeURIComponent(url.pathname.split("/")[3] || "casual");
    if (!this.room) {
      this.room = {
        roomId, game: "c24", hostId: "", phase: "lobby", goSize: 13,
        botDifficulty: "hard", roundIndex: 0, roundTotal: 5, solved: [],
      };
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    this.socketMeta.set(server, { ...requestMeta(request) });
    server.addEventListener("message", (ev) => {
      this.onMessage(server, ev.data).catch((err) => {
        console.error("casual message error", err && err.stack ? err.stack : err);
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
    for (const p of this.players) {
      if (p.isBot) continue;
      const ws = this.sockets.get(p.id);
      if (ws) this.send(ws, obj);
    }
  }

  playerByWs(ws) {
    const id = this.socketIds.get(ws);
    return id ? this.players.find((p) => p.id === id) || null : null;
  }

  playerByToken(token) {
    if (!token) return null;
    return this.players.find((p) => p.token === token) || null;
  }

  lobbyPayload() {
    const r = this.room;
    return {
      t: "lobby",
      game: r.game,
      phase: r.phase === "lobby" ? "lobby" : r.phase,
      hostId: r.hostId,
      maxPlayers: maxPlayersFor(r.game),
      goSize: r.goSize,
      botDifficulty: r.botDifficulty,
      roundIndex: r.roundIndex || 0,
      roundTotal: r.roundTotal || 5,
      solved: r.solved || [],
      players: this.players.slice().sort((a, b) => a.seat - b.seat).map((p) => ({
        id: p.id, name: p.name, seat: p.seat, ready: !!p.ready, host: p.host,
        connected: !!p.connected, score: p.score || 0, found: p.found || 0,
        isBot: !!p.isBot, ...(this.room.game === "mahjong" ? { beans: typeof p.beans === "number" ? p.beans : 3000 } : {}),
      })),
    };
  }

  sendLobby() {
    this.broadcast(this.lobbyPayload());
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
    const me = this.playerByWs(ws);
    if (!me) return this.send(ws, { t: "error", msg: "请先加入房间" });

    if (msg.t === "ready") {
      if (this.room.phase !== "lobby") return;
      me.ready = !me.ready;
      this.sendLobby();
      await this.record(ws, {
        kind: "casual.ready",
        result: "ok",
        actor_name: me.name,
        target_name: this.room.roomId,
        meta: { game: this.room.game, roomId: this.room.roomId, ready: me.ready },
      });
      if (this.players.length >= 2 && this.players.every((p) => p.ready || p.isBot)) await this.beginGame();
      else this.persistSoon();
      return;
    }
    if (msg.t === "opts") {
      if (me.id !== this.room.hostId || this.room.phase !== "lobby") return;
      if ([9, 13, 19].includes(Number(msg.goSize))) this.room.goSize = Number(msg.goSize);
      if (["easy", "normal", "hard"].includes(msg.difficulty)) {
        this.room.botDifficulty = msg.difficulty;
        for (const p of this.players) if (p.isBot) p.botDifficulty = msg.difficulty;
      }
      this.sendLobby();
      this.persistSoon();
      return;
    }
    if (msg.t === "addbot") {
      if (me.id !== this.room.hostId || this.room.phase !== "lobby") return;
      this.addBot();
      return;
    }
    if (msg.t === "start") {
      if (me.id !== this.room.hostId || this.room.phase !== "lobby") return;
      await this.beginGame();
      return;
    }
    if (msg.t === "again") {
      if (me.id !== this.room.hostId || this.room.phase !== "over") return;
      await this.beginGame(true);
      return;
    }
    if (msg.t === "leave") return this.removePlayer(me.id, ws);
    if (msg.t === "emote") {
      const text = String(msg.text || "").slice(0, 30);
      if (text) {
        this.broadcast({ t: "emote", name: me.name, text });
        await this.record(ws, {
          kind: "casual.emote",
          result: "ok",
          actor_name: me.name,
          target_name: this.room.roomId,
          meta: { game: this.room.game, roomId: this.room.roomId, text },
        });
      }
      return;
    }
    if (this.room.phase !== "playing" || !this.engine) {
      return this.send(ws, { t: "error", msg: "当前不在对局中" });
    }
    const g = this.room.game;
    if (g === "xiangqi" || g === "chess") {
      if (msg.t === "bot-engine-on") {
        this.broadcast({
          t: "info",
          msg: g === "xiangqi" ? "🚀 本局 AI 由客户端皮卡鱼引擎驱动" : "🚀 本局 AI 由客户端 Stockfish 引擎驱动",
        });
        return;
      }
      if (msg.t === "bot-move") {
        const turnSide = this.engine.state.turn;
        const bot = this.players.find((p) => p.isBot && this.engine.sides[p.id] === turnSide);
        if (!bot) return; // stale engine output after the position already changed
        if (this.fallbackTimer) { clearTimeout(this.fallbackTimer); this.fallbackTimer = null; }
        const res = this.engine.handle(bot.id, { t: "move", from: msg.from, to: msg.to, promo: msg.promo });
        if (res && res.ok) { await this.dispatch(res, bot, true); }
        else if (res && !res.ok) { console.warn("client engine move rejected", res.error, msg); }
        return;
      }
    }
    const res = this.engine.handle(me.id, msg);
    await this.record(ws, {
      kind: "game.action",
      result: res && res.ok ? "ok" : "fail",
      reason: res && !res.ok ? res.error || "REJECTED" : undefined,
      actor_name: me.name,
      target_name: this.room.roomId,
      meta: { game: this.room.game, roomId: this.room.roomId, act: msg && msg.t, bot: false },
    });
    await this.dispatch(res, me);
  }

  async onJoin(ws, msg) {
    const name = String(msg.name || "玩家").trim().slice(0, 12) || "玩家";
    this.socketMeta.set(ws, {
      ...(this.socketMeta.get(ws) || {}),
      device_id: msg.dev || null,
      fp: msg.fp || null,
    });
    let p = this.playerByToken(msg.token);
    if (p) {
      const old = this.sockets.get(p.id);
      if (old && old !== ws) {
        this.socketIds.delete(old);
        try { old.close(); } catch {}
      }
      p.connected = true;
      this.sockets.set(p.id, ws);
      this.socketIds.set(ws, p.id);
      this.send(ws, { t: "hello", roomId: this.room.roomId, game: this.room.phase === "lobby" ? this.room.game : null });
      this.cancelEmptyCleanup();
      this.send(ws, {
        t: "joined", playerId: p.id, token: p.token, seat: p.seat, name: p.name,
        host: p.host, game: this.room.game,
        ...(p.id === this.room.hostId ? { host: true } : {}),
      });
      this.sendLobby();
      this.broadcast({ t: "info", msg: `${p.name} 重新连接了` });
      if (this.room.phase === "playing" && this.engine) this.sendBoardTo(p);
      await this.record(ws, {
        kind: "casual.join",
        result: "ok",
        actor_name: p.name,
        target_name: this.room.roomId,
        meta: { game: this.room.game, roomId: this.room.roomId, seat: p.seat, reconnect: true },
      });
      await this.persist();
      return;
    }
    if (this.room.phase !== "lobby") {
      await this.record(ws, {
        kind: "casual.join",
        result: "fail",
        reason: "IN_GAME",
        actor_name: name,
        target_name: this.room.roomId,
        meta: { game: this.room.game, roomId: this.room.roomId },
      });
      this.send(ws, { t: "error", msg: "房间已开局，请稍后再加入" });
      return;
    }
    if (msg.game && CASUAL_GAMES.includes(msg.game) && this.players.length === 0) this.room.game = msg.game;
    if (this.players.length >= maxPlayersFor(this.room.game)) {
      await this.record(ws, {
        kind: "casual.join",
        result: "fail",
        reason: "ROOM_FULL",
        actor_name: name,
        target_name: this.room.roomId,
        meta: { game: this.room.game, roomId: this.room.roomId },
      });
      this.send(ws, { t: "error", msg: "房间已满" });
      return;
    }
    const used = new Set(this.players.map((x) => x.seat));
    let seat = 0;
    while (used.has(seat)) seat++;
    const host = this.players.length === 0;
    // 解析登录会话：休闲局也结算欢乐豆，需要知道玩家账号（游客不结算）。
    let account = null;
    if (msg.session) {
      try {
        await ensureDb(this.env);
        account = await this.env.DB.prepare(
          "SELECT u.id, u.beans FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?",
        )
          .bind(String(msg.session), Date.now())
          .first();
      } catch {}
    }
    p = {
      id: "c" + randHex(14), token: randHex(14), name, seat,
      ready: false, host, connected: true, score: 0, found: 0, isBot: false,
      botDifficulty: this.room.botDifficulty,
      userId: account ? account.id : null,
      beans: account ? Number(account.beans) || 0 : undefined,
    };
    this.players.push(p);
    this.cancelEmptyCleanup();
    if (host) this.room.hostId = p.id;
    this.sockets.set(p.id, ws);
    this.socketIds.set(ws, p.id);
    this.send(ws, { t: "hello", roomId: this.room.roomId, game: null });
    this.send(ws, {
      t: "joined", playerId: p.id, token: p.token, seat: p.seat, name: p.name,
      host, game: this.room.game, ...(this.room.game === "mahjong" ? { beans: typeof p.beans === "number" ? p.beans : 3000 } : {}),
    });
    this.broadcast({ t: "info", msg: `${name} 进入了房间` });
    this.sendLobby();
    await this.record(ws, {
      kind: "casual.join",
      result: "ok",
      actor_name: p.name,
      target_name: this.room.roomId,
      meta: { game: this.room.game, roomId: this.room.roomId, seat: p.seat, host, reconnect: false },
    });
    await this.persist();
  }

  addBot() {
    if (this.players.length >= maxPlayersFor(this.room.game)) return null;
    const used = new Set(this.players.map((x) => x.seat));
    let seat = 0;
    while (used.has(seat)) seat++;
    const bot = {
      id: "b" + randHex(14), token: randHex(14),
      name: BOT_NAMES[this.players.length % BOT_NAMES.length], seat,
      ready: true, host: false, connected: true, score: 0, found: 0,
      isBot: true, botDifficulty: this.room.botDifficulty,
    };
    this.players.push(bot);
    this.broadcast({ t: "info", msg: `${bot.name}（人机）加入了房间` });
    this.sendLobby();
    this.persistSoon();
    return bot;
  }

  async beginGame(replay = false) {
    if (!this.room) return;
    this.clearOverTimer();
    this.cancelEmptyCleanup();
    delete this.room.overDue;
    if (!replay && this.players.length < maxPlayersFor(this.room.game)) {
      while (this.players.length < maxPlayersFor(this.room.game)) {
        if (!this.addBot()) break;
      }
    }
    if (this.players.length < 2) return;
    this.clearTimers();
    this.room.phase = "playing";
    this.room.roundIndex = 0;
    this.room.solved = [];
    if (replay) {
      for (const p of this.players) { p.score = 0; p.found = 0; }
    }
    this.players.sort((a, b) => a.seat - b.seat);
    this.sendLobby();
    this.engine = new CasualGame(this.room.game, this.players, {
      goSize: this.room.goSize,
      botDifficulty: this.room.botDifficulty,
    });
    await this.record(this.sockets.get(this.room.hostId), {
      kind: "game.start",
      result: "ok",
      actor_name: (this.players.find((p) => p.id === this.room.hostId) || {}).name,
      target_name: this.room.roomId,
      meta: {
        game: this.room.game,
        roomId: this.room.roomId,
        replay: !!replay,
        players: this.players.length,
        bots: this.players.filter((p) => p.isBot).length,
        goSize: this.room.goSize,
      },
    });
    if (this.room.game === "c24") {
      this.broadcast({ t: "start", game: "c24", total: this.room.roundTotal });
      this.startC24Round();
    } else {
      // Xiangqi / chess bots are driven by the browser Pikafish / Stockfish workers
      // (source-site architecture). Tell the client before "start" so it warms the engine.
      if (this.room.game === "xiangqi" || this.room.game === "chess") {
        this.broadcast({ t: "activity", id: null, serverEngine: false });
      }
      this.broadcast({ t: "start", game: this.room.game });
      if (this.room.game === "junqi_std") {
        // 军棋经典：先进入布阵阶段，向真人发送各自 mySide 的 deploy，机器人由定时器自动布阵。
        for (const p of this.players) {
          if (p.isBot) continue;
          const ws = this.sockets.get(p.id);
          if (ws) this.send(ws, this.engine.jstdDeployFor(p.id));
        }
      } else {
        this.broadcastBoard();
      }
      this.scheduleBots(this.currentBotIds());
      this.scheduleEngineFallback();
      // 前端协议：board 消息本身不会重建棋盘视图，只有随后的 lobby(playing)
      // 才会让 sd() → Jn() → Bd() 用已收到的 c.board 建视图并绘制。
      // 军棋经典（junqi_std）不能发：会把布阵界面提前切成对局界面。
      if (["gomoku", "xiangqi", "banqi", "junqi", "go", "chess"].includes(this.room.game)) {
        this.sendLobby();
      }
    }
    await this.persist();
  }

  startC24Round() {
    const r = this.engine.start();
    this.room.roundIndex = r.round.index;
    const payload = { t: "round", ...r.round };
    this.broadcast(payload);
    this.scheduleBots(this.engine.ids.filter((id) => this.engine.player(id).isBot));
    return { nums: r.round.nums };
  }

  broadcastBoard() {
    if (!this.engine) return;
    for (const p of this.players) {
      if (!p.isBot) this.sendBoardTo(p);
    }
  }

  sendBoardTo(p) {
    const board = this.engine && this.engine.boardFor(p.id);
    if (board) this.send(this.sockets.get(p.id), board);
  }

  currentBotIds() {
    if (!this.engine) return [];
    if (this.room.game === "c24") {
      return this.engine.players.filter((p) => p.isBot).map((p) => p.id);
    }
    if (typeof this.engine.pendingBotIds === "function") return this.engine.pendingBotIds();
    return [];
  }

  scheduleBots(ids) {
    if (!this.engine) return;
    for (const id of ids || []) {
      const p = this.players.find((x) => x.id === id);
      if (!p || !p.isBot) continue;
      if (this.botTimers.has(id)) continue;
      const delay = this.engine.botDelay(id);
      const timer = setTimeout(() => {
        this.botTimers.delete(id);
        this.runBot(id).catch((err) => console.error("casual bot error", err));
      }, delay);
      this.botTimers.set(id, timer);
    }
  }

  async runBot(id) {
    if (!this.engine || this.room.phase !== "playing") return;
    const p = this.players.find((x) => x.id === id);
    if (!p || !p.isBot) return;
    const msg = this.engine.botMove(id);
    if (!msg) return;
    const res = this.engine.handle(id, msg);
    await this.record(null, {
      kind: "game.action",
      result: res && res.ok ? "ok" : "fail",
      reason: res && !res.ok ? res.error || "REJECTED" : undefined,
      actor_name: p.name,
      target_name: this.room.roomId,
      meta: { game: this.room.game, roomId: this.room.roomId, act: msg && msg.t, bot: true },
    });
    await this.dispatch(res, p, true);
  }

  async dispatch(res, actor, fromBot = false) {
    if (!res) return;
    if (!res.ok) {
      if (!fromBot) this.send(this.sockets.get(actor.id), { t: "error", msg: res.error || "操作失败" });
      else if (this.engine && this.engine.botMove) {
        // Try a legal fallback for bots that produced an invalid move.
        const fallback = actor && this.room.phase === "playing" ? this.fallbackBot(actor) : null;
        if (fallback) {
          const r2 = this.engine.handle(actor.id, fallback);
          if (r2 && r2.ok) return this.dispatch(r2, actor, true);
        }
      }
      return;
    }
    if (res.info) this.broadcast({ t: "info", msg: res.info });
    if (Array.isArray(res.broadcasts)) {
      for (const b of res.broadcasts) this.broadcast(b);
    }
    if (Array.isArray(res.perPlayer)) {
      for (const item of res.perPlayer) {
        const ws = this.sockets.get(item.id);
        if (ws) this.send(ws, item.msg);
      }
    }
    if (Array.isArray(res.broadcast)) {
      for (const b of res.broadcast) {
        if (b.t === "solved") this.room.solved.push(b.id);
        this.broadcast(b);
      }
    }
    if (res.round) {
      this.room.roundIndex = res.round.index;
      this.room.solved = [];
      this.broadcast({ t: "round", ...res.round });
      if (this.engine) this.scheduleBots(this.engine.ids.filter((id) => this.engine.player(id).isBot));
    }
    if (res.board) this.broadcastBoard();
    if (res.roundTimer) {
      const { delay, kind } = res.roundTimer;
      this.scheduleRoundTimer(kind, delay);
    }
    if (res.over) {
      const over = res.over;
      const delay = res.delayBeforeOver || 600;
      this.pendingOver = { over, due: Date.now() + delay };
      await this.persist();
      await new Promise((r) => setTimeout(r, delay));
      await this.finishOver(over);
      return;
    }
    if (Array.isArray(res.bots)) this.scheduleBots(res.bots);
    if (this.room.phase === "playing" && this.engine && !fromBot) {
      // Keep bot turns moving after human actions even when a handler forgot to list them.
      this.scheduleBots(this.currentBotIds().filter((id) => !this.botTimers.has(id) && id !== actor.id));
      this.scheduleEngineFallback();
    }
    this.persistSoon();
  }

  /** Fallback only: if no browser engine submits a move in time, play a legal server move. */
  scheduleEngineFallback() {
    const g = this.room && this.room.game;
    if (g !== "xiangqi" && g !== "chess") return;
    if (this.fallbackTimer) { clearTimeout(this.fallbackTimer); this.fallbackTimer = null; }
    if (!this.engine || this.room.phase !== "playing") return;
    const st = this.engine.state;
    if (st.winner || this.engine.over) return;
    const bot = this.players.find((p) => p.isBot && this.engine.sides[p.id] === st.turn);
    if (!bot) return;
    this.fallbackTimer = setTimeout(async () => {
      this.fallbackTimer = null;
      if (!this.engine || this.room.phase !== "playing") return;
      const s = this.engine.state;
      if (s.winner || this.engine.over) return;
      const b = this.players.find((p) => p.isBot && this.engine.sides[p.id] === s.turn);
      if (!b) return;
      const msg = this.engine.botMove(b.id);
      if (!msg) return;
      const res = this.engine.handle(b.id, msg);
      if (res && res.ok && !res.over) await this.dispatch(res, b, true);
    }, 15000);
  }

  fallbackBot(actor) {
    if (!this.engine) return null;
    if (this.room.game === "c24") return { t: "giveup" };
    if (this.room.game === "fly") return this.engine.state.phase === "rolling" ? { t: "roll" } : null;
    if (this.room.game === "mahjong" && this.engine.state.phase === "playing") {
      const tile = this.engine.hands[actor.seat] && this.engine.hands[actor.seat][0];
      return tile != null ? { t: "discard", tile } : null;
    }
    return { t: "resign" };
  }

  async handleTimerResult(next) {
    if (Array.isArray(next.broadcast)) this.broadcastAll(next.broadcast);
    if (next.round) {
      this.room.roundIndex = next.round.index;
      this.room.solved = [];
      this.broadcast({ t: "round", ...next.round });
      this.scheduleBots(next.bots || []);
    }
    if (next.roundTimer) {
      const { delay, kind } = next.roundTimer;
      this.scheduleRoundTimer(kind, delay);
    }
    if (next.over) {
      const over = next.over;
      const delay = next.delayBeforeOver || 400;
      this.pendingOver = { over, due: Date.now() + delay };
      const timer = setTimeout(() => {
        this.gameTimers.delete(timer);
        const cur = this.pendingOver && this.pendingOver.over;
        if (cur) this.finishOver(cur).catch((err) => console.error("casual finishOver failed", err));
      }, delay);
      this.gameTimers.add(timer);
    }
    if (next.over) await this.persist();
    else this.persistSoon();
  }

  broadcastAll(list) {
    for (const b of list) {
      if (b.t === "solved") this.room.solved.push(b.id);
      this.broadcast(b);
    }
  }

  async finishOver(over) {
    if (!this.engine || !this.room) return;
    this.clearTimers();
    this.room.phase = "over";
    this.engine.over = true;
    // 小额欢乐豆结算：赢家 +300，其余真人平摊 -300；仅登录玩家入账。
    const allDeltas = computeCasualDeltas(over, this.players);
    const settled = [];
    if (allDeltas.length) {
      for (const d of allDeltas) {
        const p = this.players.find((x) => x.id === d.id);
        if (!p || p.isBot || !p.userId) continue;
        try {
          await ensureDb(this.env);
          await this.env.DB.prepare("UPDATE users SET beans = MAX(0, beans + ?) WHERE id = ?").bind(d.delta, p.userId).run();
          const row = await this.env.DB.prepare("SELECT beans FROM users WHERE id = ?").bind(p.userId).first();
          p.beans = row ? Number(row.beans) || 0 : Math.max(0, (Number(p.beans) || 0) + d.delta);
          settled.push({ id: p.id, name: p.name, delta: d.delta });
        } catch (err) {
          console.error("casual beans settle failed", err);
        }
      }
    }
    await this.record(null, {
      kind: "game.over",
      result: "ok",
      target_name: this.room.roomId,
      meta: {
        game: this.room.game,
        roomId: this.room.roomId,
        round_index: this.room.roundIndex || 0,
        winner: (over && (over.winner || over.winnerId)) || undefined,
        ranking: Array.isArray(over && over.ranking)
          ? over.ranking.map((r) => ({
              id: r.id,
              name: (this.players.find((p) => p.id === r.id) || {}).name || "",
              value: r.value,
            }))
          : undefined,
        beans: settled.length ? settled.map((x) => ({ name: x.name, delta: x.delta })) : undefined,
      },
    });
    const delay = OVER_RETURN_DELAY;
    this.room.overDue = Date.now() + delay;
    this.broadcast(
      settled.length
        ? { ...over, beansDelta: Object.fromEntries(settled.map((x) => [x.id, x.delta])) }
        : over,
    );
    // Reflect updated scores in the in-memory player rows for a subsequent replay.
    if (Array.isArray(over.ranking)) {
      for (const row of over.ranking) {
        const p = this.players.find((x) => x.id === row.id);
        if (p && typeof row.value === "number") p.score = row.value;
      }
    }
    // 结算画面短暂展示后自动回到房间大厅（清掉人机、重置准备状态）。
    this.scheduleReturnToLobby(delay);
    await this.persist();
  }

  async returnToLobby() {
    if (!this.room || this.room.phase !== "over") return;
    this.clearOverTimer();
    this.clearTimers();
    this.cancelEmptyCleanup();
    this.room.phase = "lobby";
    this.room.roundIndex = 0;
    this.room.solved = [];
    delete this.room.overDue;
    const roster = normalizeCasualLobbyPlayers(this.players, this.room.hostId);
    this.players = roster.players;
    this.room.hostId = roster.hostId;
    this.engine = null;
    if (!hasConnectedHuman(this.players)) {
      this.scheduleEmptyCleanup(LOBBY_REAP_DELAY);
    } else {
      for (const p of this.players) {
        if (!p.connected) this.scheduleLobbyReap(p, LOBBY_REAP_DELAY);
      }
    }
    this.sendLobby();
    await this.persist();
  }

  clearTimers() {
    if (this.fallbackTimer) { clearTimeout(this.fallbackTimer); this.fallbackTimer = null; }
    this.pendingRoundTimer = null;
    this.pendingOver = null;
    for (const t of this.botTimers.values()) clearTimeout(t);
    this.botTimers.clear();
    for (const t of this.gameTimers) clearTimeout(t);
    this.gameTimers.clear();
  }

  async removePlayer(id, ws) {
    const p = this.players.find((x) => x.id === id);
    if (ws) {
      this.socketIds.delete(ws);
      if (this.sockets.get(id) === ws) this.sockets.delete(id);
    }
    if (!p) return;
    await this.record(ws, {
      kind: "casual.leave",
      result: "ok",
      actor_name: p.name,
      target_name: this.room && this.room.roomId,
      meta: {
        game: this.room && this.room.game,
        roomId: this.room && this.room.roomId,
        phase: this.room && this.room.phase,
        seat: p.seat,
      },
    });
    if (this.room && (this.room.phase === "lobby" || this.room.phase === "over")) {
      this.players = this.players.filter((x) => x.id !== id);
      if (ws) { try { ws.close(1000, "leave"); } catch {} }
      if (!hasConnectedHuman(this.players)) {
        // 没有任何在线真人（哪怕还留着人机/离线玩家）就整间清掉，避免幽灵房间常驻。
        await this.clearRoom();
        return;
      }
      this.fixHost();
      this.sendLobby();
      await this.persist();
      return;
    }
    p.connected = false;
    p.trustee = true;
    if (this.engine && this.room && this.room.phase === "playing") this.scheduleBots(this.currentBotIds());
    if (!hasConnectedHuman(this.players)) this.scheduleEmptyCleanup(EMPTY_PLAYING_GRACE);
    await this.persist();
  }

  fixHost() {
    if (!this.room) return;
    const host = this.players.find((p) => p.id === this.room.hostId);
    if (!host || host.connected === false) {
      const next = this.players.find((p) => !p.isBot && p.connected) || this.players[0];
      if (next) {
        for (const p of this.players) p.host = p.id === next.id;
        this.room.hostId = next.id;
      }
    }
  }

  async onClose(ws) {
    const id = this.socketIds.get(ws);
    this.socketIds.delete(ws);
    if (!id) return;
    if (this.sockets.get(id) !== ws) return;
    this.sockets.delete(id);
    const p = this.players.find((x) => x.id === id);
    if (!p || !this.room) return;
    p.connected = false;
    await this.record(ws, {
      kind: "casual.disconnect",
      result: "ok",
      actor_name: p.name,
      target_name: this.room.roomId,
      meta: { game: this.room.game, roomId: this.room.roomId, phase: this.room.phase, seat: p.seat },
    });
    this.socketMeta.delete(ws);
    if (this.room.phase === "lobby") {
      this.scheduleLobbyReap(p);
      if (!hasConnectedHuman(this.players)) this.scheduleEmptyCleanup(LOBBY_REAP_DELAY);
    } else if (this.room.phase === "over") {
      if (!hasConnectedHuman(this.players)) this.scheduleEmptyCleanup(LOBBY_REAP_DELAY);
    } else if (this.room.phase === "playing") {
      p.ready = false;
      if (this.engine) this.scheduleBots(this.currentBotIds());
      if (!hasConnectedHuman(this.players)) this.scheduleEmptyCleanup(EMPTY_PLAYING_GRACE);
    }
    await this.persist();
  }
}
