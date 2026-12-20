import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_SESSION_TTL,
  adminKeyMatches,
  getAdminToken,
  signAdminSession,
  verifyAdminSession,
} from "../src/admin-auth.js";
import {
  MAX_BEANS,
  PERMANENT_UNTIL,
  banInfo,
  bannedMessage,
  computeBanUntil,
  computeBeansEdit,
  generateTempPassword,
  isBanned,
  isValidNewPassword,
  normalizeReason,
} from "../src/admin-rules.js";
import { clientMeta, recordEvent, requestMeta, sanitizeMeta } from "../src/events.js";

const SECRET = "test-admin-key-0123456789abcdef0123456789abcdef";

test("adminKeyMatches：正确密钥通过，错误/空值不通过", async () => {
  assert.equal(await adminKeyMatches(SECRET, SECRET), true);
  assert.equal(await adminKeyMatches(SECRET + "x", SECRET), false);
  assert.equal(await adminKeyMatches("", SECRET), false);
  assert.equal(await adminKeyMatches(SECRET, ""), false);
  assert.equal(await adminKeyMatches(null, SECRET), false);
  assert.equal(await adminKeyMatches(SECRET, null), false);
});

test("管理会话签发与校验：正常、过期、篡改、错误密钥、缺失", async () => {
  const now = 1_800_000_000_000;
  const { token, expires_at } = await signAdminSession(SECRET, ADMIN_SESSION_TTL, now);
  assert.equal(expires_at, now + ADMIN_SESSION_TTL);
  assert.equal(token.split(".").length, 2);

  const ok = await verifyAdminSession(SECRET, token, now + 1000);
  assert.equal(ok.ok, true);
  assert.equal(ok.expires_at, expires_at);

  const expired = await verifyAdminSession(SECRET, token, expires_at + 1);
  assert.equal(expired.ok, false);
  assert.equal(expired.reason, "expired");

  const [payload, sig] = token.split(".");
  const tampered = await verifyAdminSession(SECRET, `${payload}.${sig.slice(0, -2)}xx`, now);
  assert.equal(tampered.ok, false);
  assert.equal(tampered.reason, "bad_signature");

  const wrongSecret = await verifyAdminSession(SECRET + "!", token, now);
  assert.equal(wrongSecret.ok, false);
  assert.equal(wrongSecret.reason, "bad_signature");

  assert.equal((await verifyAdminSession(SECRET, "", now)).reason, "missing");
  assert.equal((await verifyAdminSession(SECRET, "not-a-token", now)).reason, "malformed");
  assert.equal((await verifyAdminSession("", token, now)).reason, "not_configured");
});

test("getAdminToken：Bearer 优先、x-admin-token 兜底", () => {
  const req1 = new Request("http://x/api/admin/overview", { headers: { authorization: "Bearer abc.def" } });
  assert.equal(getAdminToken(req1), "abc.def");
  const req2 = new Request("http://x/api/admin/overview", { headers: { "x-admin-token": "xyz" } });
  assert.equal(getAdminToken(req2), "xyz");
  const req3 = new Request("http://x/api/admin/overview");
  assert.equal(getAdminToken(req3), "");
});

test("normalizeReason：必填、去空格、长度边界", () => {
  assert.equal(normalizeReason("  ").ok, false);
  assert.equal(normalizeReason("a").ok, false);
  assert.equal(normalizeReason("ab").ok, true);
  assert.equal(normalizeReason("  违规刷豆  ").value, "违规刷豆");
  assert.equal(normalizeReason("x".repeat(201)).ok, false);
  assert.equal(normalizeReason("x".repeat(200)).ok, true);
});

test("computeBanUntil：预设时长与永久", () => {
  const now = 1_700_000_000_000;
  assert.equal(computeBanUntil("1d", now).until, now + 86400000);
  assert.equal(computeBanUntil("7d", now).until, now + 7 * 86400000);
  assert.equal(computeBanUntil("30d", now).until, now + 30 * 86400000);
  assert.equal(computeBanUntil("365d", now).until, now + 365 * 86400000);
  assert.equal(computeBanUntil("permanent", now).until, PERMANENT_UNTIL);
  assert.equal(computeBanUntil("forever", now).ok, false);
});

test("computeBeansEdit：设为/增减、越界与非法输入", () => {
  assert.deepEqual(computeBeansEdit(3000, "delta", 500), { ok: true, before: 3000, after: 3500, mode: "delta", amount: 500 });
  assert.equal(computeBeansEdit(3000, "delta", -500).after, 2500);
  assert.equal(computeBeansEdit(3000, "set", 0).after, 0);
  assert.equal(computeBeansEdit(3000, "delta", -5000).ok, false);
  assert.equal(computeBeansEdit(3000, "set", -1).ok, false);
  assert.equal(computeBeansEdit(3000, "set", MAX_BEANS + 1).ok, false);
  assert.equal(computeBeansEdit(3000, "delta", 1.5).ok, false);
  assert.equal(computeBeansEdit(3000, "bad", 10).ok, false);
  assert.equal(computeBeansEdit(3000, "delta", "100").after, 3100);
});

test("重置密码：校验与一次性临时密码", () => {
  assert.equal(isValidNewPassword("12345"), false);
  assert.equal(isValidNewPassword("123456"), true);
  assert.equal(isValidNewPassword("x".repeat(65)), false);
  const a = generateTempPassword();
  const b = generateTempPassword();
  assert.equal(a.length, 12);
  assert.equal(b.length, 12);
  assert.match(a, /^[A-Za-z2-9]+$/);
  assert.notEqual(a, b);
  assert.equal(generateTempPassword(200).length, 32);
  assert.equal(generateTempPassword(1).length, 8);
});

test("封禁判断与提示：未封禁、限时、过期自动恢复、永久", () => {
  const now = 1_800_000_000_000;
  assert.equal(isBanned({ banned_until: 0 }, now), false);
  assert.equal(isBanned({ banned_until: now - 1 }, now), false);
  assert.equal(isBanned({ banned_until: now + 1 }, now), true);
  const info = banInfo({ banned_until: now + 3600e3, ban_reason: "外挂", banned_at: now }, now);
  assert.equal(info.banned, true);
  assert.equal(info.permanent, false);
  assert.equal(info.reason, "外挂");
  assert.match(bannedMessage({ banned_until: now + 3600e3, ban_reason: "外挂" }, now), /账号已被封禁（至 .+（北京时间））：外挂/);
  const perm = banInfo({ banned_until: PERMANENT_UNTIL, ban_reason: "攻击站点" }, now);
  assert.equal(perm.permanent, true);
  assert.match(bannedMessage({ banned_until: PERMANENT_UNTIL, ban_reason: "攻击站点" }, now), /永久/);
  assert.equal(banInfo({ banned_until: now - 5 }, now).banned, false);
  assert.equal(bannedMessage({ banned_until: 0 }, now), "");
});

test("sanitizeMeta：剔除敏感键、嵌套清理、无 meta 返回 null", () => {
  assert.equal(sanitizeMeta(null), null);
  assert.equal(sanitizeMeta({}), null);
  assert.equal(
    sanitizeMeta({ password: "p", token: "t", nested: { pass_hash: "h", keep: 1, auth: "a" }, ok: true }),
    JSON.stringify({ nested: { keep: 1 }, ok: true }),
  );
  assert.equal(sanitizeMeta({ list: [1, "a", { secret: "x", y: 2 }] }), JSON.stringify({ list: [1, "a", { y: 2 }] }));
  assert.ok(sanitizeMeta({ big: "x".repeat(1000) }).length < 4000);
});

test("clientMeta：截断与控制字符清理", () => {
  assert.deepEqual(clientMeta({ dev: "abc", fp: "fff" }), { device_id: "abc", fp: "fff" });
  assert.deepEqual(clientMeta({}), { device_id: null, fp: null });
  const long = clientMeta({ dev: "d".repeat(100), fp: "f\n".repeat(50) });
  assert.equal(long.device_id.length, 64);
  assert.equal(long.fp.length, 64);
  assert.ok(!/\n/.test(long.fp));
});

test("requestMeta：从 CF 头与 request.cf 提取来源信息", () => {
  const req = {
    headers: new Headers({
      "cf-connecting-ip": "203.0.113.9",
      "user-agent": "Mozilla/5.0 test",
      "cf-ray": "8d1f2e3a4b5c6d7e-SIN",
      "cf-ipcountry": "cn",
    }),
    cf: { colo: "SIN" },
  };
  assert.deepEqual(requestMeta(req), {
    ip: "203.0.113.9",
    ua: "Mozilla/5.0 test",
    country: "CN",
    colo: "SIN",
    ray_id: "8d1f2e3a4b5c6d7e",
  });
  assert.deepEqual(requestMeta({ headers: new Headers() }), {
    ip: null,
    ua: null,
    country: null,
    colo: null,
    ray_id: null,
  });
});

test("recordEvent：异常输入与无 DB 时都不抛错（事件写入失败不应影响主流程）", async () => {
  await assert.doesNotReject(recordEvent(null, { kind: "auth.login" }));
  await assert.doesNotReject(recordEvent({}, { kind: "auth.login" }));
  await assert.doesNotReject(recordEvent({ DB: null }, { kind: "auth.login" }));
  let called = 0;
  const env = {
    DB: {
      prepare() {
        return {
          bind() {
            return this;
          },
          async run() {
            called++;
            throw new Error("disk full");
          },
        };
      },
    },
  };
  await assert.doesNotReject(recordEvent(env, { kind: "auth.login", result: "ok", actor_name: "a" }));
  assert.equal(called, 1);
  // 非法 kind 直接跳过，不调用 DB
  await recordEvent(env, { kind: "Bad Kind!" });
  assert.equal(called, 1);
});
