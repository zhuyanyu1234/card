import { ensureDb, beijingDay } from "./db.js";
import { HttpError, json, readJson, isUniqueViolation } from "./http.js";
import { makePasswordHash, verifyPassword } from "./passwords.js";
import { recordEvent, requestMeta, clientMeta } from "./events.js";
import { handleAdmin } from "./admin.js";
import { bannedMessage } from "./admin-rules.js";
import { submitFeedback, listAnnouncements } from "./community.js";
import {
  verifyCapToken,
  issuePassToken,
  getCapSecret,
  buildPassCookie,
  isHumanVerified,
} from "./captcha.js";
import {
  ROOMS,
  roomConfig,
  rankForBeans,
  seasonInfo,
  VALID_NAME_RE,
  VALID_PRESENCE_RE,
  CARD_GAMES,
  GAME_NAMES,
} from "./constants.js";

const SESSION_TTL = 30 * 24 * 3600 * 1000;

function randomToken(bytes = 24) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function createSession(env, userId) {
  const token = randomToken(24);
  const now = Date.now();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(token, userId, now, now + SESSION_TTL)
    .run();
  return token;
}

async function authUser(env, body, { required = true } = {}) {
  const token = typeof body.token === "string" ? body.token : "";
  if (!token) {
    if (required) throw new HttpError(401, "未登录", "NOAUTH", { reason: "no_token" });
    return null;
  }
  const row = await env.DB.prepare(
    `SELECT u.id, u.name, u.nick, u.beans, u.stars, u.games, u.wins, u.banned_until, u.ban_reason, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > ?`,
  )
    .bind(token, Date.now())
    .first();
  if (!row) {
    if (required) throw new HttpError(401, "未登录", "NOAUTH", { reason: "invalid_session" });
    return null;
  }
  if (Number(row.banned_until || 0) > Date.now()) {
    throw new HttpError(403, bannedMessage(row), "BANNED", {
      banned_until: row.banned_until,
      ban_reason: row.ban_reason || "",
      actor_id: row.id,
      actor_name: row.name,
    });
  }
  return row;
}

function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    nick: row.nick || row.name,
    beans: row.beans,
    stars: row.stars,
    games: row.games,
    wins: row.wins,
  };
}

function validateName(name) {
  if (typeof name !== "string" || !VALID_NAME_RE.test(name)) {
    throw new HttpError(400, "昵称需 2~16 位，仅限中文/字母/数字/下划线", "BADNAME");
  }
  return name;
}

function validatePass(pass) {
  if (typeof pass !== "string" || pass.length < 6 || pass.length > 64) {
    throw new HttpError(400, "密码至少需要 6 位", "BADPASS");
  }
  return pass;
}

function leaderboardRow(row) {
  const rank = rankForBeans(row.beans);
  return {
    name: row.name,
    beans: row.beans,
    stars: row.stars,
    games: row.games,
    wins: row.wins,
    rankName: rank.name,
    rankColor: rank.color,
  };
}

function seasonRow(row) {
  const rank = rankForBeans(row.beans);
  return {
    name: row.name,
    beans: row.beans,
    stars: row.stars,
    seasonStars: row.stars,
    games: row.games,
    wins: row.wins,
    losses: Math.max(0, row.games - row.wins),
    rankName: rank.name,
    rankColor: rank.color,
    granted: 0,
    titles: [],
  };
}

async function handleAuth(env, path, body, meta = {}) {
  const now = Date.now();
  const cm = clientMeta(body);

  if (path === "/auth/register") {
    let name = "";
    let pass = "";
    try {
      name = validateName((body.name || "").trim());
      pass = validatePass(body.pass || "");
    } catch (err) {
      await recordEvent(env, {
        ...meta,
        ...cm,
        kind: "auth.register",
        result: "fail",
        reason: err.code || "BAD_INPUT",
        actor_name: String(body.name || "").trim().slice(0, 32),
      });
      throw err;
    }
    const nick = name;
    const passHash = await makePasswordHash(pass);
    let result;
    try {
      result = await env.DB.prepare(
        "INSERT INTO users (name, nick, pass_hash, beans, stars, games, wins, created_at) VALUES (?, ?, ?, 3000, 0, 0, 0, ?)",
      )
        .bind(name, nick, passHash, now)
        .run();
    } catch (err) {
      if (isUniqueViolation(err)) {
        await recordEvent(env, { ...meta, ...cm, kind: "auth.register", result: "fail", reason: "NAME_TAKEN", actor_name: name });
        throw new HttpError(409, "用户名已被注册", "NAME_TAKEN");
      }
      await recordEvent(env, { ...meta, ...cm, kind: "auth.register", result: "fail", reason: "ERROR", actor_name: name });
      throw err;
    }
    const userId = Number(result.meta.last_row_id);
    const token = await createSession(env, userId);
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "auth.register",
      result: "ok",
      actor_id: userId,
      actor_name: name,
      meta: { nick },
    });
    return { token, name, nick };
  }

  if (path === "/auth/login") {
    const name = String(body.name || "").trim();
    const pass = String(body.pass || "");
    const row = await env.DB.prepare("SELECT * FROM users WHERE name = ? COLLATE NOCASE").bind(name).first();
    const passOk = !!row && (await verifyPassword(pass, row.pass_hash));
    if (!passOk) {
      await recordEvent(env, {
        ...meta,
        ...cm,
        kind: "auth.login",
        result: "fail",
        reason: row ? "BAD_PASS" : "NO_USER",
        actor_id: row ? row.id : undefined,
        actor_name: name.slice(0, 32),
      });
      throw new HttpError(401, "用户名或密码错误", "BADAUTH");
    }
    if (Number(row.banned_until || 0) > now) {
      await recordEvent(env, {
        ...meta,
        ...cm,
        kind: "auth.login",
        result: "fail",
        reason: "BANNED",
        actor_id: row.id,
        actor_name: row.name,
        meta: { banned_until: row.banned_until, ban_reason: row.ban_reason || "" },
      });
      throw new HttpError(403, bannedMessage(row), "BANNED", {
        banned_until: row.banned_until,
        ban_reason: row.ban_reason || "",
      });
    }
    const token = await createSession(env, row.id);
    await recordEvent(env, { ...meta, ...cm, kind: "auth.login", result: "ok", actor_id: row.id, actor_name: row.name });
    return { token, name: row.name, nick: row.nick || row.name };
  }

  if (path === "/auth/me") {
    const user = await authUser(env, body);
    return { name: user.name, nick: user.nick || user.name };
  }

  if (path === "/auth/rename") {
    const user = await authUser(env, body);
    const nick = validateName((body.nick || "").trim());
    if (nick === (user.nick || user.name)) return { nick, unchanged: true };
    await env.DB.prepare("UPDATE users SET nick = ? WHERE id = ?").bind(nick, user.id).run();
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "auth.rename",
      result: "ok",
      actor_id: user.id,
      actor_name: user.name,
      meta: { from: user.nick || user.name, to: nick },
    });
    return { nick, unchanged: false };
  }

  if (path === "/auth/logout") {
    if (typeof body.token === "string" && body.token) {
      const srow = await env.DB.prepare(
        "SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?",
      )
        .bind(body.token)
        .first();
      await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(body.token).run();
      if (srow) {
        await recordEvent(env, { ...meta, ...cm, kind: "auth.logout", result: "ok", actor_id: srow.id, actor_name: srow.name });
      }
    }
    return { ok: true };
  }

  throw new HttpError(404, "接口不存在", "NOTFOUND");
}

async function handleBeans(env, path, body, meta = {}) {
  const user = await authUser(env, body);
  const today = beijingDay();
  const cm = clientMeta(body);

  if (path === "/beans/get") {
    let beans = user.beans;
    let relief = null;
    // 欢乐豆不足 1000 时自动发放救济金（每日最多 3 次），随余额一并下发提示信息。
    if (beans < 1000) {
      const granted = await grantRelief(env, user, today, meta, cm, true);
      if (granted && granted.granted) {
        beans = granted.beans;
        relief = { amount: granted.amount, left: granted.left };
      } else {
        relief = { exhausted: true, left: 0 };
      }
    }
    const rank = rankForBeans(beans);
    return { beans, stars: user.stars, rank, debt: 0, relief };
  }

  if (path === "/beans/signin/status") {
    const last = await env.DB.prepare("SELECT day, amount, streak FROM signins WHERE user_id = ? ORDER BY day DESC LIMIT 1")
      .bind(user.id)
      .first();
    const y = beijingDay(Date.now() - 86400000);
    const signed = !!last && last.day === today;
    const activeRun = last && (signed || last.day === y) ? last.streak || 1 : 0;
    const nextStreak = signed ? activeRun : activeRun > 0 ? Math.min(30, activeRun + 1) : 1;
    const reward = (s) => 1000 + Math.min(6, Math.max(0, s - 1)) * 200;
    const rewards = [1000, 1200, 1400, 1600, 1800, 2000, 2200];
    return {
      signed,
      currentStreak: activeRun,
      nextStreak,
      todayAmount: signed ? last.amount || reward(activeRun) : reward(nextStreak),
      cycleDay: ((nextStreak - 1) % 7) + 1,
      rewards,
      today,
    };
  }

  if (path === "/beans/signin") {
    const existing = await env.DB.prepare("SELECT * FROM signins WHERE user_id = ? AND day = ?")
      .bind(user.id, today)
      .first();
    if (existing) throw new HttpError(409, "今天已经签到过了", "SIGNED");
    const prev = await env.DB.prepare("SELECT day, streak FROM signins WHERE user_id = ? ORDER BY day DESC LIMIT 1")
      .bind(user.id)
      .first();
    let streak = 1;
    if (prev) {
      const y = beijingDay(Date.now() - 86400000);
      if (prev.day === y) streak = Math.min(30, (prev.streak || 1) + 1);
    }
    const amount = 1000 + Math.min(6, streak - 1) * 200;
    await env.DB.batch([
      env.DB.prepare("INSERT INTO signins (user_id, day, amount, streak, created_at) VALUES (?, ?, ?, ?, ?)").bind(
        user.id,
        today,
        amount,
        streak,
        Date.now(),
      ),
      env.DB.prepare("UPDATE users SET beans = beans + ? WHERE id = ?").bind(amount, user.id),
    ]);
    const row = await env.DB.prepare("SELECT beans FROM users WHERE id = ?").bind(user.id).first();
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "beans.signin",
      result: "ok",
      actor_id: user.id,
      actor_name: user.name,
      meta: { amount, streak, day: today },
    });
    return { beans: row.beans, amount, streak, day: today };
  }

  if (path === "/beans/claim") {
    if (user.beans >= 1000) {
      throw new HttpError(400, "欢乐豆不少于 1000 时不能领取救济金", "NOT_BROKE");
    }
    const r = await grantRelief(env, user, today, meta, cm);
    if (!r || !r.granted) throw new HttpError(429, "今日救济金已领完（每日 3 次）", "RELIEF_LIMIT");
    return { beans: r.beans, amount: r.amount, left: r.left };
  }

  throw new HttpError(404, "接口不存在", "NOTFOUND");
}

/**
 * 破产救济：欢乐豆 < 1000 时发放 1000 豆，每日最多 3 次。
 * 返回 null 表示无需救济；{ granted: false } 表示今日次数已用完。
 */
async function grantRelief(env, user, today, meta = {}, cm = {}, auto = false) {
  if (Number(user.beans) >= 1000) return null;
  const used = await env.DB.prepare("SELECT count FROM reliefs WHERE user_id = ? AND day = ?")
    .bind(user.id, today)
    .first();
  const count = used ? used.count : 0;
  if (count >= 3) return { granted: false, left: 0 };
  const amount = 1000;
  const next = count + 1;
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO reliefs (user_id, day, count) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1",
    ).bind(user.id, today),
    env.DB.prepare("UPDATE users SET beans = beans + ? WHERE id = ?").bind(amount, user.id),
  ]);
  const row = await env.DB.prepare("SELECT beans FROM users WHERE id = ?").bind(user.id).first();
  const left = Math.max(0, 3 - next);
  await recordEvent(env, {
    ...meta,
    ...cm,
    kind: "beans.relief",
    result: "ok",
    actor_id: user.id,
    actor_name: user.name,
    meta: { amount, left, nth: next, ...(auto ? { auto: true } : {}) },
  });
  return { granted: true, amount, beans: row.beans, left };
}

async function handleLeaderboard(env, body) {
  const tab = typeof body.tab === "string" && body.tab ? body.tab : "beans";
  const me = await authUser(env, body, { required: false });
  const info = seasonInfo();
  if (tab.startsWith("elo:") || tab.startsWith("selo:") || tab.startsWith("week:")) {
    return { tab, items: [], total: 0, me: null, season: info };
  }
  const seasonMode = tab === "season";
  const order = seasonMode || tab === "stars" ? "stars DESC, beans DESC, created_at ASC" : "beans DESC, stars DESC, created_at ASC";
  const rows = await env.DB.prepare(
    `SELECT id, name, beans, stars, games, wins FROM users ORDER BY ${order} LIMIT 100`,
  ).all();
  const totalRow = await env.DB.prepare("SELECT COUNT(*) AS c FROM users").first();
  const items = (rows.results || []).map((r) => (seasonMode ? seasonRow(r) : leaderboardRow(r)));
  let meOut = null;
  if (me) {
    const posRow = seasonMode
      ? await env.DB.prepare(
          "SELECT COUNT(*) AS c FROM users WHERE stars > ? OR (stars = ? AND beans > ?) OR (stars = ? AND beans = ? AND created_at < (SELECT created_at FROM users WHERE id = ?))",
        )
          .bind(me.stars, me.stars, me.beans, me.stars, me.beans, me.id)
          .first()
      : await env.DB.prepare(
          "SELECT COUNT(*) AS c FROM users WHERE beans > ? OR (beans = ? AND stars > ?) OR (beans = ? AND stars = ? AND created_at < (SELECT created_at FROM users WHERE id = ?))",
        )
          .bind(me.beans, me.beans, me.stars, me.beans, me.stars, me.id)
          .first();
    const pos = (posRow.c || 0) + 1;
    meOut = seasonMode
      ? { pos, ...seasonRow(me) }
      : tab === "stars"
        ? { pos, ...leaderboardRow(me) }
        : { pos, posRatio: null, ...leaderboardRow(me) };
    if (tab === "stars") meOut = { pos, ...leaderboardRow(me) };
  }
  return { tab, items, total: totalRow ? totalRow.c : items.length, me: meOut, season: info };
}

async function handleHistory(env, path, body) {
  const user = await authUser(env, body);
  if (path === "/history") {
    const rows = await env.DB.prepare(
      "SELECT ts, win, role, delta, multiplier, spring, pve, mode, rid, players FROM history WHERE user_id = ? ORDER BY ts DESC LIMIT 50",
    )
      .bind(user.id)
      .all();
    const items = (rows.results || []).map((r) => ({
      ts: r.ts,
      win: !!r.win,
      role: r.role,
      delta: r.delta,
      multiplier: r.multiplier,
      spring: !!r.spring,
      pve: !!r.pve,
      mode: r.mode,
      rid: r.rid,
      players: (() => {
        try {
          return r.players ? JSON.parse(r.players) : undefined;
        } catch {
          return undefined;
        }
      })(),
    }));
    return { items };
  }
  if (path === "/replay/get") {
    const rid = String(body.rid || "");
    const row = await env.DB.prepare("SELECT data FROM replays WHERE rid = ?").bind(rid).first();
    if (!row) throw new HttpError(404, "回放不存在或已过期", "NO_REPLAY");
    let data;
    try {
      data = JSON.parse(row.data);
    } catch {
      throw new HttpError(500, "回放数据损坏", "BAD_REPLAY");
    }
    return { data };
  }
  throw new HttpError(404, "接口不存在", "NOTFOUND");
}

async function handlePresence(env, path, body) {
  if (path === "/presence/ping") {
    const id = String(body.id || "");
    if (!VALID_PRESENCE_RE.test(id)) throw new HttpError(400, "presence id 不合法", "BAD_ID");
    const now = Date.now();
    await env.DB.prepare(
      "INSERT INTO presence (id, last_seen) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen",
    )
      .bind(id, now)
      .run();
    await env.DB.prepare("DELETE FROM presence WHERE last_seen < ?").bind(now - 90000).run();
    const row = await env.DB.prepare("SELECT COUNT(*) AS c FROM presence WHERE last_seen >= ?").bind(now - 60000).first();
    return { online: row ? row.c : 1 };
  }
  if (path === "/custom/rooms") {
    const now = Date.now();
    await env.DB.prepare("DELETE FROM rooms_meta WHERE updated_at < ?").bind(now - 2 * 3600 * 1000).run();
    const rows = await env.DB.prepare(
      "SELECT room_id, game, host_name, players, max_players, hidden FROM rooms_meta WHERE hidden = 0 AND players > 0 AND players < max_players AND updated_at > ? ORDER BY updated_at DESC LIMIT 60",
    )
      .bind(now - 45 * 60 * 1000)
      .all();
    return {
      rooms: (rows.results || []).map((r) => ({
        roomId: r.room_id,
        game: r.game,
        host: r.host_name,
        players: r.players,
        max: r.max_players,
        hidden: !!r.hidden,
      })),
    };
  }
  throw new HttpError(404, "接口不存在", "NOTFOUND");
}

/* ------------------------------ matchmaking ------------------------------ */

async function cleanMatchQueue(env, now) {
  await env.DB.prepare("DELETE FROM match_queue WHERE status = 'waiting' AND joined_at < ?").bind(now - 30000).run();
  await env.DB.prepare("DELETE FROM match_queue WHERE status = 'matched' AND joined_at < ?").bind(now - 10 * 60000).run();
}

function matchRoomId() {
  return `m${randomToken(8)}-${randomToken(3)}`;
}

async function matchJoin(env, body, meta = {}) {
  const user = await authUser(env, body);
  const now = Date.now();
  const cm = clientMeta(body);
  await cleanMatchQueue(env, now);
  const game = CARD_GAMES.includes(body.game) ? body.game : "ddz";
  const rc = roomConfig(body.room);
  if (user.beans < rc.minBeans) {
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "match.join",
      result: "fail",
      reason: "POOR",
      actor_id: user.id,
      actor_name: user.name,
      meta: { game, roomType: rc.id, minBeans: rc.minBeans },
    });
    throw new HttpError(400, `${rc.name}需要 ${rc.minBeans} 欢乐豆入场`, "POOR");
  }
  const old = await env.DB.prepare("SELECT * FROM match_queue WHERE user_id = ?").bind(user.id).first();
  if (old && old.status === "matched" && now - old.joined_at < 120000) {
    return { status: "matched", roomId: old.room_id, withBots: !!old.with_bots, waiting: 0 };
  }
  if (old) await env.DB.prepare("DELETE FROM match_queue WHERE user_id = ?").bind(user.id).run();
  const peer = await env.DB.prepare(
    "SELECT * FROM match_queue WHERE status = 'waiting' AND room_type = ? AND game = ? AND user_id != ? AND joined_at > ? ORDER BY joined_at ASC LIMIT 1",
  )
    .bind(rc.id, game, user.id, now - 15000)
    .first();
  if (peer) {
    const roomId = matchRoomId();
    await env.DB.batch([
      env.DB.prepare("UPDATE match_queue SET status = 'matched', room_id = ?, with_bots = 0 WHERE user_id = ?").bind(roomId, peer.user_id),
      env.DB.prepare(
        "INSERT INTO match_queue (user_id, name, room_type, game, joined_at, status, room_id, with_bots) VALUES (?, ?, ?, ?, ?, 'matched', ?, 0)",
      ).bind(user.id, user.nick || user.name, rc.id, game, now, roomId),
    ]);
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "match.join",
      result: "ok",
      actor_id: user.id,
      actor_name: user.name,
      meta: { game, roomType: rc.id, status: "matched", roomId, withBots: false, peer: peer.user_id },
    });
    return { status: "matched", roomId, withBots: false, waiting: 0 };
  }
  await env.DB.prepare(
    "INSERT INTO match_queue (user_id, name, room_type, game, joined_at, status, room_id, with_bots) VALUES (?, ?, ?, ?, ?, 'waiting', NULL, 0)",
  )
    .bind(user.id, user.nick || user.name, rc.id, game, now)
    .run();
  const cnt = await env.DB.prepare("SELECT COUNT(*) AS c FROM match_queue WHERE status = 'waiting' AND room_type = ? AND game = ?")
    .bind(rc.id, game)
    .first();
  const waiting = cnt ? cnt.c : 1;
  await recordEvent(env, {
    ...meta,
    ...cm,
    kind: "match.join",
    result: "ok",
    actor_id: user.id,
    actor_name: user.name,
    meta: { game, roomType: rc.id, status: "waiting", waiting },
  });
  return { status: "waiting", waiting };
}

async function matchPoll(env, body) {
  const user = await authUser(env, body);
  const now = Date.now();
  await cleanMatchQueue(env, now);
  const row = await env.DB.prepare("SELECT * FROM match_queue WHERE user_id = ?").bind(user.id).first();
  if (!row) {
    // The queue entry expired while the client was polling: transparently re-enter.
    return matchJoin(env, body);
  }
  if (row.status === "matched") {
    return { status: "matched", roomId: row.room_id, withBots: !!row.with_bots, waiting: 0 };
  }
  if (now - row.joined_at >= 5000) {
    const roomId = matchRoomId();
    await env.DB.prepare("UPDATE match_queue SET status = 'matched', room_id = ?, with_bots = 1 WHERE user_id = ?")
      .bind(roomId, user.id)
      .run();
    return { status: "matched", roomId, withBots: true, waiting: 0 };
  }
  const cnt = await env.DB.prepare("SELECT COUNT(*) AS c FROM match_queue WHERE status = 'waiting' AND room_type = ? AND game = ?")
    .bind(row.room_type, row.game)
    .first();
  return { status: "waiting", waiting: cnt ? cnt.c : 1 };
}

async function matchCancel(env, body, meta = {}) {
  const user = await authUser(env, body, { required: false });
  if (user) {
    await env.DB.prepare("DELETE FROM match_queue WHERE user_id = ?").bind(user.id).run();
    await recordEvent(env, {
      ...meta,
      ...clientMeta(body),
      kind: "match.cancel",
      result: "ok",
      actor_id: user.id,
      actor_name: user.name,
    });
  }
  return { ok: true };
}

/* -------------------------------- friends -------------------------------- */

async function listFriendsData(env, user) {
  const friendsRows = await env.DB.prepare(
    `SELECT u.id, u.name, u.nick FROM friends f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? ORDER BY u.name COLLATE NOCASE`,
  )
    .bind(user.id)
    .all();
  const pendingRows = await env.DB.prepare(
    `SELECT r.id, u.name, u.nick FROM friend_requests r JOIN users u ON u.id = r.from_id WHERE r.to_id = ? AND r.status = 'pending' ORDER BY r.id DESC`,
  )
    .bind(user.id)
    .all();
  const inviteRows = await env.DB.prepare(
    `SELECT i.id, i.room_id, i.game, i.hidden, u.name, u.id AS from_id FROM invites i JOIN users u ON u.id = i.from_id WHERE i.to_id = ? AND i.dismissed = 0 AND i.created_at > ? ORDER BY i.id DESC`,
  )
    .bind(user.id, Date.now() - 3600 * 1000)
    .all();
  const unreadRows = await env.DB.prepare(
    "SELECT from_id, COUNT(*) AS c FROM messages WHERE to_id = ? AND read = 0 GROUP BY from_id",
  )
    .bind(user.id)
    .all();
  const peers = {};
  let unread = 0;
  for (const r of unreadRows.results || []) {
    peers[String(r.from_id)] = r.c;
    unread += r.c;
  }
  return {
    friends: (friendsRows.results || []).map((r) => ({ k: String(r.id), name: r.nick || r.name, online: false })),
    pending: (pendingRows.results || []).map((r) => ({ k: String(r.id), name: r.nick || r.name })),
    invites: (inviteRows.results || []).map((r) => ({
      id: String(r.id),
      from: r.name,
      game: r.game,
      roomId: r.room_id,
      hidden: !!r.hidden,
    })),
    chat: { unread, peers },
  };
}

async function handleFriends(env, path, body, meta = {}) {
  const user = await authUser(env, body);
  const now = Date.now();
  const cm = clientMeta(body);

  if (path === "/friends/sync") return listFriendsData(env, user);

  if (path === "/friends/request") {
    const name = String(body.name || "").trim();
    const target = await env.DB.prepare("SELECT id, name, nick FROM users WHERE name = ? COLLATE NOCASE").bind(name).first();
    if (!target) {
      await recordEvent(env, {
        ...meta,
        ...cm,
        kind: "friend.request",
        result: "fail",
        reason: "NO_USER",
        actor_id: user.id,
        actor_name: user.name,
        meta: { target: name.slice(0, 32) },
      });
      throw new HttpError(404, "没有找到这个用户名", "NO_USER");
    }
    if (target.id === user.id) throw new HttpError(400, "不能添加自己为好友", "SELF");
    const already = await env.DB.prepare("SELECT 1 AS x FROM friends WHERE user_id = ? AND friend_id = ?")
      .bind(user.id, target.id)
      .first();
    if (already) {
      await recordEvent(env, {
        ...meta,
        ...cm,
        kind: "friend.request",
        result: "ok",
        actor_id: user.id,
        actor_name: user.name,
        target_id: target.id,
        target_name: target.name,
        meta: { status: "already_friends" },
      });
      return { friends: true, name: target.nick || target.name };
    }
    // If the other side already asked us, accept it directly.
    const reverse = await env.DB.prepare(
      "SELECT id FROM friend_requests WHERE from_id = ? AND to_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1",
    )
      .bind(target.id, user.id)
      .first();
    if (reverse) {
      await env.DB.batch([
        env.DB.prepare("UPDATE friend_requests SET status = 'accepted' WHERE id = ?").bind(reverse.id),
        env.DB.prepare("INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)").bind(user.id, target.id, now),
        env.DB.prepare("INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)").bind(target.id, user.id, now),
      ]);
      await recordEvent(env, {
        ...meta,
        ...cm,
        kind: "friend.accept",
        result: "ok",
        actor_id: user.id,
        actor_name: user.name,
        target_id: target.id,
        target_name: target.name,
        meta: { auto: true },
      });
      return { friends: true, name: target.nick || target.name };
    }
    const existing = await env.DB.prepare(
      "SELECT id FROM friend_requests WHERE from_id = ? AND to_id = ? AND status = 'pending'",
    )
      .bind(user.id, target.id)
      .first();
    if (!existing) {
      await env.DB.prepare("INSERT INTO friend_requests (from_id, to_id, status, created_at) VALUES (?, ?, 'pending', ?)")
        .bind(user.id, target.id, now)
        .run();
    }
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "friend.request",
      result: "ok",
      actor_id: user.id,
      actor_name: user.name,
      target_id: target.id,
      target_name: target.name,
      meta: { status: existing ? "pending_exists" : "pending" },
    });
    return { pending: true, name: target.nick || target.name };
  }

  if (path === "/friends/accept" || path === "/friends/decline") {
    const k = Number(body.k);
    const req = await env.DB.prepare("SELECT * FROM friend_requests WHERE id = ? AND to_id = ? AND status = 'pending'")
      .bind(k, user.id)
      .first();
    if (!req) throw new HttpError(404, "好友请求不存在或已处理", "NO_REQUEST");
    const other = await env.DB.prepare("SELECT id, name, nick FROM users WHERE id = ?").bind(req.from_id).first();
    if (path === "/friends/accept") {
      await env.DB.batch([
        env.DB.prepare("UPDATE friend_requests SET status = 'accepted' WHERE id = ?").bind(req.id),
        env.DB.prepare("INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)").bind(user.id, req.from_id, now),
        env.DB.prepare("INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)").bind(req.from_id, user.id, now),
      ]);
      await recordEvent(env, {
        ...meta,
        ...cm,
        kind: "friend.accept",
        result: "ok",
        actor_id: user.id,
        actor_name: user.name,
        target_id: req.from_id,
        target_name: (other && other.name) || "",
      });
      return { name: (other && (other.nick || other.name)) || "好友" };
    }
    await env.DB.prepare("UPDATE friend_requests SET status = 'declined' WHERE id = ?").bind(req.id).run();
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "friend.decline",
      result: "ok",
      actor_id: user.id,
      actor_name: user.name,
      target_id: req.from_id,
      target_name: (other && other.name) || "",
    });
    return { ok: true };
  }

  if (path === "/friends/remove") {
    const k = Number(body.k);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM friends WHERE user_id = ? AND friend_id = ?").bind(user.id, k),
      env.DB.prepare("DELETE FROM friends WHERE user_id = ? AND friend_id = ?").bind(k, user.id),
    ]);
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "friend.remove",
      result: "ok",
      actor_id: user.id,
      actor_name: user.name,
      target_id: Number.isInteger(k) && k > 0 ? k : undefined,
    });
    return { ok: true };
  }

  if (path === "/friends/msg/list") {
    const peer = Number(body.with);
    if (!peer) throw new HttpError(400, "缺少聊天对象", "BAD_PEER");
    const rows = await env.DB.prepare(
      "SELECT id, from_id, to_id, text, ts FROM messages WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?) ORDER BY id DESC LIMIT 120",
    )
      .bind(user.id, peer, peer, user.id)
      .all();
    await env.DB.prepare("UPDATE messages SET read = 1 WHERE from_id = ? AND to_id = ? AND read = 0").bind(peer, user.id).run();
    const messages = (rows.results || [])
      .reverse()
      .map((r) => ({ id: r.id, from: String(r.from_id), text: r.text, ts: r.ts }));
    return { messages, me: String(user.id) };
  }

  if (path === "/friends/msg/send") {
    const to = Number(body.to);
    const text = String(body.text || "").trim().slice(0, 500);
    if (!to || !text) throw new HttpError(400, "消息不能为空", "BAD_MSG");
    const isFriend = await env.DB.prepare("SELECT 1 AS x FROM friends WHERE user_id = ? AND friend_id = ?").bind(user.id, to).first();
    if (!isFriend) throw new HttpError(403, "只能给好友发私聊消息", "NOT_FRIEND");
    await env.DB.prepare("INSERT INTO messages (from_id, to_id, text, ts, read) VALUES (?, ?, ?, ?, 0)")
      .bind(user.id, to, text, now)
      .run();
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "friend.msg",
      result: "ok",
      actor_id: user.id,
      actor_name: user.name,
      target_id: to,
      meta: { chars: text.length },
    });
    return { ok: true };
  }

  if (path === "/friends/invite") {
    const ids = Array.isArray(body.to) ? body.to.map(Number).filter(Number.isInteger) : [];
    const roomId = String(body.roomId || "").slice(0, 24);
    const room = await env.DB.prepare("SELECT game, hidden FROM rooms_meta WHERE room_id = ?").bind(roomId).first();
    const sent = [];
    for (const to of ids.slice(0, 20)) {
      const isFriend = await env.DB.prepare("SELECT 1 AS x FROM friends WHERE user_id = ? AND friend_id = ?").bind(user.id, to).first();
      const target = await env.DB.prepare("SELECT name, nick FROM users WHERE id = ?").bind(to).first();
      if (!target) {
        sent.push({ ok: false, error: "用户不存在" });
        continue;
      }
      if (!isFriend) {
        sent.push({ ok: false, name: target.nick || target.name, error: "对方不是你的好友" });
        continue;
      }
      await env.DB.prepare("INSERT INTO invites (from_id, to_id, room_id, game, hidden, created_at, dismissed) VALUES (?, ?, ?, ?, ?, ?, 0)")
        .bind(user.id, to, roomId, (room && room.game) || "ddz", room ? room.hidden : 0, now)
        .run();
      sent.push({ ok: true, name: target.nick || target.name });
    }
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "friend.invite",
      result: sent.some((x) => x.ok) ? "ok" : "fail",
      reason: sent.some((x) => x.ok) ? undefined : "NONE_SENT",
      actor_id: user.id,
      actor_name: user.name,
      meta: { roomId, targets: ids.length, sent_ok: sent.filter((x) => x.ok).length },
    });
    return { sent };
  }

  if (path === "/friends/invite/dismiss") {
    const id = Number(body.id);
    await env.DB.prepare("UPDATE invites SET dismissed = 1 WHERE id = ? AND to_id = ?").bind(id, user.id).run();
    await recordEvent(env, {
      ...meta,
      ...cm,
      kind: "friend.invite_dismiss",
      result: "ok",
      actor_id: user.id,
      actor_name: user.name,
      meta: { invite_id: Number.isInteger(id) ? id : 0 },
    });
    return { ok: true };
  }

  throw new HttpError(404, "接口不存在", "NOTFOUND");
}

/* --------------------------------- router -------------------------------- */

export async function handleApi(request, env, ctx) {
  await ensureDb(env);
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, "") || "/";

  if (request.method === "GET" || request.method === "HEAD") {
    if (path === "/health") return handleGetApi(env, path);
    if (!path.startsWith("/admin/") && !(await isHumanVerified(request, env))) {
      throw new HttpError(403, "请先完成人机验证", "CAP_REQUIRED");
    }
    if (path === "/rooms") return json(ROOMS);
    return handleGetApi(env, path);
  }

  if (request.method !== "POST") return json({ error: "方法不允许", code: "METHOD" }, 405);
  const body = await readJson(request);
  const now = Date.now();
  const meta = requestMeta(request);

  if (path === "/captcha/verify") {
    const result = await verifyCapToken(env, body.token);
    await recordEvent(env, {
      ...meta,
      ...clientMeta(body),
      kind: "captcha.verify",
      result: result.ok ? "ok" : "fail",
      reason: result.code || "CAP_OK",
      meta: { status: result.status || 200, dev_bypass: result.devBypass === true },
    });
    if (!result.ok) {
      throw new HttpError(result.status || 403, result.error || "人机验证未通过", result.code || "CAP_REJECTED");
    }
    if (result.devBypass) return json({ ok: true, dev_bypass: true });
    const passToken = await issuePassToken(getCapSecret(env));
    const headers = passToken ? { "set-cookie": buildPassCookie(passToken, { secure: url.protocol === "https:" }) } : {};
    return json({ ok: true }, 200, headers);
  }
  if (path.startsWith("/admin/")) return handleAdmin(request, env, path, body);
  if (!(await isHumanVerified(request, env))) {
    throw new HttpError(403, "请先完成人机验证", "CAP_REQUIRED");
  }
  if (path === "/feedback/submit") {
    const user = await authUser(env, body, { required: false });
    return json(await submitFeedback(env, body, user, meta));
  }
  if (path === "/announcements/list") return json(await listAnnouncements(env, body));
  if (path === "/presence/ping" || path === "/custom/rooms") return json(await handlePresence(env, path, body));
  if (path.startsWith("/auth/")) return json(await handleAuth(env, path, body, meta));
  if (path.startsWith("/beans/")) return json(await handleBeans(env, path, body, meta));
  if (path === "/leaderboard") return json(await handleLeaderboard(env, body));
  if (path === "/history" || path === "/replay/get") return json(await handleHistory(env, path, body));
  if (path === "/match/join") return json(await matchJoin(env, body, meta));
  if (path === "/match/poll") return json(await matchPoll(env, body));
  if (path === "/match/cancel") return json(await matchCancel(env, body, meta));
  if (path.startsWith("/friends/")) return json(await handleFriends(env, path, body, meta));

  throw new HttpError(404, "接口不存在", "NOTFOUND");
}

async function handleGetApi(env, path) {
  if (path === "/health") return json({ ok: true, ts: Date.now() });
  throw new HttpError(404, "接口不存在", "NOTFOUND");
}

export { GAME_NAMES };
