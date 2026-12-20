// 管理后台 + 业务事件记录 端到端冒烟（仅本地开发服务器：先 npm run dev）。
// 运行：node scripts/smoke-admin.mjs
// 管理员密钥从本地 .dev.vars 读取（gitignore），不会打印到日志。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertLocalBase } from "./_local-only.mjs";

const BASE = assertLocalBase(process.env.BASE || "http://127.0.0.1:8899");
const WS_BASE = BASE.replace(/^http/, "ws");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function readLocalAdminKey() {
  const p = path.join(root, ".dev.vars");
  const txt = fs.readFileSync(p, "utf8");
  const m = /^ADMIN_KEY=(.+)$/m.exec(txt);
  if (!m) throw new Error(".dev.vars 中缺少 ADMIN_KEY");
  return m[1].trim();
}
const ADMIN_KEY = readLocalAdminKey();

let pass = 0;
let fail = 0;
const failures = [];
function check(cond, label, extra) {
  if (cond) {
    pass++;
    console.log("  ✓ " + label);
  } else {
    fail++;
    failures.push(label + (extra ? ` — ${extra}` : ""));
    console.log("  ✗ " + label + (extra ? ` — ${extra}` : ""));
  }
}
function section(t) {
  console.log("\n## " + t);
}

async function api(p, body, adminToken) {
  const headers = { "content-type": "application/json" };
  if (adminToken) headers.authorization = "Bearer " + adminToken;
  const r = await fetch(BASE + "/api" + p, { method: "POST", headers, body: JSON.stringify(body || {}) });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, body: data };
}

async function findEvent(adminToken, filter, pred) {
  const r = await api("/admin/events", { page_size: 60, ...filter }, adminToken);
  return (r.body.items || []).find(pred) || null;
}

function makeWs(url) {
  const ws = new WebSocket(url);
  const seen = [];
  let onMsg = null;
  ws.addEventListener("message", (ev) => {
    let m;
    try {
      m = JSON.parse(ev.data);
    } catch {
      return;
    }
    seen.push(m);
    if (onMsg) onMsg(m);
  });
  return {
    ws,
    seen,
    waitOpen: () =>
      new Promise((res, rej) => {
        ws.addEventListener("open", () => res(), { once: true });
        ws.addEventListener("error", () => rej(new Error("ws open error")), { once: true });
      }),
    waitMsg: (pred, ms = 6000) =>
      new Promise((res, rej) => {
        const hit = seen.find(pred);
        if (hit) return res(hit);
        const t = setTimeout(() => {
          onMsg = null;
          rej(new Error("ws wait timeout"));
        }, ms);
        onMsg = (m) => {
          if (pred(m)) {
            clearTimeout(t);
            onMsg = null;
            res(m);
          }
        };
      }),
    send: (o) => ws.send(JSON.stringify(o)),
    close: () => {
      try {
        ws.close();
      } catch {}
    },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = Date.now().toString(36).slice(-6);
const ua = "ad" + stamp + "a";
const ub = "ad" + stamp + "b";
const DEV = "dev-smoke-" + stamp;
const FP = "fp-smoke-" + stamp;

async function main() {
  section("健康检查");
  const health = await fetch(BASE + "/api/health").then((r) => r.json());
  check(health && health.ok === true, "GET /api/health 正常");

  section("管理员登录与鉴权");
  const badLogin = await api("/admin/login", { key: ADMIN_KEY + "-wrong" });
  check(badLogin.status === 401 && badLogin.body.code === "BAD_ADMIN_KEY", "错误密钥返回 401 BAD_ADMIN_KEY");
  const login = await api("/admin/login", { key: ADMIN_KEY });
  check(login.status === 200 && typeof login.body.token === "string" && login.body.expires_at > Date.now(), "正确密钥换取管理会话");
  const adminToken = login.body.token;
  const noAuth = await api("/admin/overview", {});
  check(noAuth.status === 401 && noAuth.body.code === "ADMIN_AUTH", "无会话访问后台接口 401");
  const badAuth = await api("/admin/overview", {}, "bad.token");
  check(badAuth.status === 401 && badAuth.body.code === "ADMIN_AUTH", "伪造会话访问后台接口 401");

  section("注册 / 登录事件（含 IP、设备号、浏览器指纹）");
  const regA = await api("/auth/register", { name: ua, pass: "pass1234", dev: DEV, fp: FP });
  check(regA.status === 200 && !!regA.body.token, "注册玩家 A 成功");
  const regDup = await api("/auth/register", { name: ua, pass: "pass1234", dev: DEV, fp: FP });
  check(regDup.status === 409 && regDup.body.code === "NAME_TAKEN", "重复注册 409 NAME_TAKEN");
  const regBad = await api("/auth/register", { name: "bad" + stamp, pass: "123", dev: DEV, fp: FP });
  check(regBad.status === 400 && regBad.body.code === "BADPASS", "弱密码注册 400 BADPASS");

  const evReg = await findEvent(adminToken, { kind: "auth.register", q: ua }, (e) => e.actor_name === ua && e.result === "ok");
  check(!!evReg, "事件流存在 auth.register ok");
  check(!!evReg && evReg.device_id === DEV && evReg.fp === FP, "注册事件保留 device_id 与浏览器指纹");
  check(!!evReg && "ip" in evReg && "ua" in evReg && "country" in evReg && "ray_id" in evReg, "注册事件包含 ip/ua/country/ray_id 字段");
  check(!!evReg && !JSON.stringify(evReg).includes("pass1234"), "事件不包含密码明文");
  const evRegDup = await findEvent(adminToken, { kind: "auth.register" }, (e) => e.actor_name === ua && e.reason === "NAME_TAKEN");
  check(!!evRegDup, "重复注册失败记入 auth.register fail NAME_TAKEN");

  const loginFail = await api("/auth/login", { name: ua, pass: "wrongpass", dev: DEV, fp: FP });
  check(loginFail.status === 401 && loginFail.body.code === "BADAUTH", "错误密码 401");
  check(loginFail.body.error === "用户名或密码错误", "对外仍统一提示用户名或密码错误");
  const evBadPass = await findEvent(adminToken, { kind: "auth.login", result: "fail", q: ua }, (e) => e.actor_name === ua && e.reason === "BAD_PASS");
  check(!!evBadPass, "登录失败记录 BAD_PASS（内部区分）");
  const loginNoUser = await api("/auth/login", { name: "nouser" + stamp, pass: "pass1234" });
  check(loginNoUser.status === 401, "不存在账号登录 401");
  const evNoUser = await findEvent(adminToken, { kind: "auth.login", result: "fail" }, (e) => e.actor_name === "nouser" + stamp && e.reason === "NO_USER");
  check(!!evNoUser, "登录失败记录 NO_USER");

  const loginA = await api("/auth/login", { name: ua, pass: "pass1234", dev: DEV, fp: FP });
  check(loginA.status === 200 && !!loginA.body.token, "玩家 A 登录成功");
  let tokenA = loginA.body.token;
  const evLoginOk = await findEvent(adminToken, { kind: "auth.login", result: "ok", q: ua }, (e) => e.actor_name === ua && e.actor_id === evReg.actor_id);
  check(!!evLoginOk, "事件流存在 auth.login ok");

  section("账号 / 欢乐豆 / 好友事件");
  const signin = await api("/beans/signin", { token: tokenA, dev: DEV, fp: FP });
  check(signin.status === 200, "玩家 A 签到成功");
  const evSignin = await findEvent(adminToken, { kind: "beans.signin", q: ua }, (e) => e.actor_name === ua && e.result === "ok");
  check(!!evSignin && evSignin.device_id === DEV, "签到事件落库且带指纹");

  const regB = await api("/auth/register", { name: ub, pass: "pass1234", dev: DEV + "b", fp: FP + "b" });
  const tokenB = regB.body.token;
  const fr = await api("/friends/request", { token: tokenA, name: ub, dev: DEV, fp: FP });
  check(fr.status === 200 && fr.body.pending === true, "A 向 B 发好友请求");
  const evFr = await findEvent(adminToken, { kind: "friend.request", q: ua }, (e) => e.actor_name === ua && e.target_name === ub);
  check(!!evFr, "friend.request 事件落库");
  const syncB = await api("/friends/sync", { token: tokenB });
  const pending = (syncB.body.pending || [])[0];
  check(!!pending, "B 收到好友请求");
  if (pending) {
    const acc = await api("/friends/accept", { token: tokenB, k: pending.k });
    check(acc.status === 200, "B 通过好友请求");
    const evAcc = await findEvent(adminToken, { kind: "friend.accept", q: ub }, (e) => e.actor_name === ub && e.actor_id !== undefined);
    check(!!evAcc, "friend.accept 事件落库");
  }

  section("后台概览 / 玩家查询");
  const ov = await api("/admin/overview", {}, adminToken);
  check(ov.status === 200 && ov.body.stats && typeof ov.body.stats.loginFail === "number", "概览接口返回统计");
  check(Array.isArray(ov.body.failTopName) && Array.isArray(ov.body.recentAdmin), "概览包含登录失败 Top 与最近管理员操作");
  check(ov.body.stats.register >= 2 && ov.body.stats.loginOk >= 1 && ov.body.stats.loginFail >= 2, "概览统计含本次注册/登录成功/失败");

  const users = await api("/admin/users", { q: ua }, adminToken);
  const userA = (users.body.items || []).find((u) => u.name === ua);
  check(!!userA, "后台玩家搜索命中 A");
  check(!!userA && !("pass_hash" in userA), "玩家接口不回传 pass_hash");
  const uid = userA && userA.id;
  const detail = await api("/admin/user", { id: uid }, adminToken);
  check(detail.status === 200 && detail.body.user && detail.body.user.name === ua, "玩家详情接口正常");
  check(Array.isArray(detail.body.events) && detail.body.events.length > 0, "玩家详情含关联事件");
  check(detail.body.sessions && detail.body.sessions.count >= 1, "玩家详情含有效会话数");

  section("账号处置：改欢乐豆");
  const beansBad = await api("/admin/user/beans", { id: uid, mode: "delta", amount: 100, reason: "" }, adminToken);
  check(beansBad.status === 400 && beansBad.body.code === "BAD_REASON", "未填原因改豆被拒绝");
  const evBeansFail = await findEvent(adminToken, { kind: "admin.beans", result: "fail", q: ua }, () => true);
  check(!!evBeansFail, "失败的改豆尝试也记入事件");
  const beansOk = await api("/admin/user/beans", { id: uid, mode: "delta", amount: 500, reason: "冒烟测试补偿" }, adminToken);
  check(beansOk.status === 200 && beansOk.body.after === beansOk.body.before + 500, "改豆 +500 生效");
  const beansNeg = await api("/admin/user/beans", { id: uid, mode: "delta", amount: -999999, reason: "冒烟测试扣成负数" }, adminToken);
  check(beansNeg.status === 400 && beansNeg.body.code === "BAD_AMOUNT", "扣减到负数被拒绝");
  const evBeansOk = await findEvent(adminToken, { kind: "admin.beans", result: "ok", q: ua }, (e) => e.target_id === uid);
  check(!!evBeansOk && evBeansOk.meta && evBeansOk.meta.after === beansOk.body.after && !!evBeansOk.reason, "admin.beans ok 记录 before/after 与原因");

  section("账号处置：封禁 / 解封（立即踢下线 + 全接口拦截）");
  const banned = await api("/admin/user/ban", { id: uid, duration: "1d", reason: "冒烟测试封禁" }, adminToken);
  check(banned.status === 200 && banned.body.user.banned === true && banned.body.sessions_kicked >= 1, "封禁成功并踢下线");
  const meBlocked = await api("/auth/me", { token: tokenA });
  check(meBlocked.status === 401 && meBlocked.body.code === "NOAUTH", "封禁踢下线后原会话立即失效（401）");
  const loginBlocked = await api("/auth/login", { name: ua, pass: "pass1234" });
  check(loginBlocked.status === 403 && loginBlocked.body.code === "BANNED" && /封禁/.test(loginBlocked.body.error || ""), "封禁后登录被拦截且提示原因");
  const evLoginBanned = await findEvent(adminToken, { kind: "auth.login", result: "fail", q: ua }, (e) => e.reason === "BANNED");
  check(!!evLoginBanned, "封禁期间登录失败记 reason=BANNED");
  const evBan = await findEvent(adminToken, { kind: "admin.ban", q: ua }, (e) => e.target_id === uid && e.meta && e.meta.sessions_kicked >= 1);
  check(!!evBan, "admin.ban 事件记录踢下线数");
  const unbanned = await api("/admin/user/unban", { id: uid, reason: "冒烟测试解封" }, adminToken);
  check(unbanned.status === 200 && unbanned.body.user.banned === false, "解封成功");
  const loginAgain = await api("/auth/login", { name: ua, pass: "pass1234", dev: DEV, fp: FP });
  check(loginAgain.status === 200 && !!loginAgain.body.token, "解封后可正常登录");
  tokenA = loginAgain.body.token;
  const evUnban = await findEvent(adminToken, { kind: "admin.unban", q: ua }, (e) => e.target_id === uid);
  check(!!evUnban && evUnban.meta.was_banned === true, "admin.unban 事件记录 was_banned");

  section("账号处置：踢下线");
  const kick = await api("/admin/user/kick", { id: uid, reason: "冒烟测试踢下线" }, adminToken);
  check(kick.status === 200 && kick.body.sessions_kicked >= 1, "踢下线成功");
  const meAfterKick = await api("/auth/me", { token: tokenA });
  check(meAfterKick.status === 401 && meAfterKick.body.code === "NOAUTH", "被踢后原会话失效 401");
  const deniedList = await api("/admin/events", { kind: "auth.denied", result: "fail", page_size: 10 }, adminToken);
  const evDenied = (deniedList.body.items || []).find((e) => e.meta && e.meta.path === "/auth/me" && e.reason === "invalid_session");
  check(!!evDenied, "失效会话访问记入 auth.denied（invalid_session）");
  const evKick = await findEvent(adminToken, { kind: "admin.kick", q: ua }, (e) => e.target_id === uid);
  check(!!evKick, "admin.kick 事件落库");

  section("账号处置：重置密码（只做后台重置）");
  const loginA2 = await api("/auth/login", { name: ua, pass: "pass1234", dev: DEV, fp: FP });
  tokenA = loginA2.body.token;
  const reset = await api("/admin/user/reset-password", { id: uid, mode: "generate", reason: "冒烟测试重置密码" }, adminToken);
  check(reset.status === 200 && typeof reset.body.temp_password === "string" && reset.body.temp_password.length === 12, "生成 12 位临时密码");
  check(reset.body.sessions_kicked >= 1, "重置密码后旧会话被踢下线");
  const tempPass = reset.body.temp_password;
  const meAfterReset = await api("/auth/me", { token: tokenA });
  check(meAfterReset.status === 401, "重置后旧会话失效");
  const oldPassLogin = await api("/auth/login", { name: ua, pass: "pass1234" });
  check(oldPassLogin.status === 401 && oldPassLogin.body.code === "BADAUTH", "旧密码不能再登录");
  const tempLogin = await api("/auth/login", { name: ua, pass: tempPass, dev: DEV, fp: FP });
  check(tempLogin.status === 200 && !!tempLogin.body.token, "临时密码可登录");
  tokenA = tempLogin.body.token;
  const evReset = await findEvent(adminToken, { kind: "admin.reset_password", q: ua }, (e) => e.target_id === uid);
  check(!!evReset && evReset.meta && evReset.meta.mode === "generate", "admin.reset_password 事件落库");
  check(!!evReset && !JSON.stringify(evReset).includes(tempPass), "事件记录中不含临时密码");
  const resetSet = await api("/admin/user/reset-password", { id: uid, mode: "set", password: "newpass88", reason: "冒烟测试指定密码" }, adminToken);
  check(resetSet.status === 200 && !resetSet.body.temp_password, "指定新密码重置成功");
  const newPassLogin = await api("/auth/login", { name: ua, pass: "newpass88", dev: DEV, fp: FP });
  check(newPassLogin.status === 200 && !!newPassLogin.body.token, "指定新密码可登录");
  tokenA = newPassLogin.body.token;

  section("事件流筛选与导出");
  const evList = await api("/admin/events", { kind: "auth.login", result: "fail", page_size: 10, q: ua }, adminToken);
  check(evList.status === 200 && evList.body.items.length >= 1 && evList.body.total >= 1, "事件流按类型+结果+关键字筛选");
  check(evList.body.items.every((e) => e.kind.startsWith("auth.login") && e.result === "fail"), "筛选结果符合条件");
  const evRange = await api("/admin/events", { from: Date.now() - 3600e3, page_size: 5 }, adminToken);
  check(evRange.status === 200 && evRange.body.items.every((e) => e.ts >= Date.now() - 3600e3), "事件流按时间范围筛选");

  const exHeaders = { "content-type": "application/json", authorization: "Bearer " + adminToken };
  const jsonlRes = await fetch(BASE + "/api/admin/export", { method: "POST", headers: exHeaders, body: JSON.stringify({ format: "jsonl", q: ua }) });
  const jsonlText = await jsonlRes.text();
  const jsonlLines = jsonlText.trim().split("\n").filter(Boolean);
  let parsedOk = true;
  for (const line of jsonlLines) {
    try {
      const o = JSON.parse(line);
      if (!o.kind || !o.ts) parsedOk = false;
    } catch {
      parsedOk = false;
    }
  }
  check(jsonlRes.status === 200 && jsonlLines.length >= 3 && parsedOk, "JSONL 导出成功且每行可解析");
  check(/attachment; filename="paperclub-events-.*\.jsonl"/.test(jsonlRes.headers.get("content-disposition") || ""), "JSONL 导出带下载文件名");
  const csvRes = await fetch(BASE + "/api/admin/export", { method: "POST", headers: exHeaders, body: JSON.stringify({ format: "csv", kind: "auth" }) });
  const csvText = await csvRes.text();
  check(csvRes.status === 200 && csvText.startsWith("id,ts,kind,result,reason,actor_id,actor_name"), "CSV 导出表头正确");
  const evExport = await findEvent(adminToken, { kind: "admin.export" }, (e) => e.result === "ok");
  check(!!evExport, "导出操作记入 admin.export 事件");

  section("房间 / 休闲房 WebSocket 事件");
  const roomId = "smoke-" + stamp + "-r";
  const rws = makeWs(`${WS_BASE}/api/room/${roomId}/ws`);
  await rws.waitOpen();
  rws.send({ t: "join", name: "SmokeA", session: tokenA, room: "novice", game: "ddz", difficulty: "easy", dev: DEV, fp: FP });
  const joined = await rws.waitMsg((m) => m.t === "joined");
  check(joined.t === "joined", "牌桌 WS 加入成功");
  const evRoomJoin = await findEvent(adminToken, { kind: "room.join", q: roomId }, (e) => e.target_name === roomId && e.result === "ok");
  check(!!evRoomJoin && evRoomJoin.device_id === DEV && evRoomJoin.fp === FP, "room.join 事件带设备号/指纹");
  rws.send({ t: "leave" });
  await sleep(350);
  rws.close();
  const evRoomLeave = await findEvent(adminToken, { kind: "room.leave", q: roomId }, (e) => e.target_name === roomId);
  check(!!evRoomLeave, "room.leave 事件落库");

  const casualId = "smoke-" + stamp + "-c";
  const cws = makeWs(`${WS_BASE}/api/casual/${casualId}/ws`);
  await cws.waitOpen();
  cws.send({ t: "join", name: "SmokeC", game: "c24", dev: DEV, fp: FP });
  const cjoined = await cws.waitMsg((m) => m.t === "joined");
  check(cjoined.t === "joined", "休闲房 WS 加入成功");
  await sleep(150);
  const evCasualJoin = await findEvent(adminToken, { kind: "casual.join", q: casualId }, (e) => e.target_name === casualId && e.result === "ok");
  check(!!evCasualJoin && evCasualJoin.device_id === DEV && evCasualJoin.fp === FP, "casual.join 事件带设备号/指纹");
  cws.send({ t: "leave" });
  await sleep(350);
  cws.close();
  const evCasualLeave = await findEvent(adminToken, { kind: "casual.leave", q: casualId }, (e) => e.target_name === casualId);
  check(!!evCasualLeave, "casual.leave 事件落库");

  section("结果");
  console.log(`通过 ${pass} 项，失败 ${fail} 项`);
  if (fail) {
    console.log("失败项：\n - " + failures.join("\n - "));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("smoke-admin 异常：", err && err.stack ? err.stack : err);
  process.exit(1);
});
