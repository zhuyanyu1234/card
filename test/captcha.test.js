import test from "node:test";
import assert from "node:assert/strict";
import {
  CAP_PASS_COOKIE,
  CAP_VERIFY_URL,
  buildPassCookie,
  isHumanVerified,
  issuePassToken,
  normalizeCapToken,
  readCookie,
  verifyCapToken,
  verifyPassToken,
} from "../src/captcha.js";

const TOKEN = "47be8fcbf1:abc123:signature";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("normalizeCapToken：仅接受非空可见字符字符串并限制长度", () => {
  assert.equal(normalizeCapToken(`  ${TOKEN}  `), TOKEN);
  assert.equal(normalizeCapToken(""), "");
  assert.equal(normalizeCapToken("   "), "");
  assert.equal(normalizeCapToken(null), "");
  assert.equal(normalizeCapToken(123), "");
  assert.equal(normalizeCapToken("bad token"), "");
  assert.equal(normalizeCapToken("bad\ntoken"), "");
  assert.equal(normalizeCapToken("x".repeat(4097)), "");
  assert.equal(normalizeCapToken("x".repeat(4096)), "x".repeat(4096));
});

test("verifyCapToken：缺令牌直接拒绝，不请求上游", async () => {
  let called = false;
  const result = await verifyCapToken(
    { CAP_SECRET: "secret" },
    "",
    { fetchImpl: async () => { called = true; return jsonResponse({ success: true }); } },
  );
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, "CAP_TOKEN_MISSING");
  assert.equal(called, false);
});

test("verifyCapToken：未配置 CAP_SECRET 时失败封闭；仅显式本地 bypass 放行", async () => {
  const missing = await verifyCapToken({}, TOKEN, { fetchImpl: async () => jsonResponse({ success: true }) });
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 503);
  assert.equal(missing.code, "CAP_NOT_CONFIGURED");

  const bypass = await verifyCapToken({ CAP_DEV_BYPASS: "1" }, TOKEN);
  assert.equal(bypass.ok, true);
  assert.equal(bypass.devBypass, true);

  // 一旦配置了 CAP_SECRET，不再因 bypass 跳过真实校验
  let called = false;
  const strict = await verifyCapToken(
    { CAP_SECRET: "secret", CAP_DEV_BYPASS: "1" },
    TOKEN,
    { fetchImpl: async () => { called = true; return jsonResponse({ success: true }); } },
  );
  assert.equal(strict.ok, true);
  assert.equal(called, true);
  assert.equal(strict.devBypass, undefined);
});

test("verifyCapToken：成功时使用 CAP_SECRET 调用 siteverify 并校验请求体", async () => {
  const calls = [];
  const result = await verifyCapToken(
    { CAP_SECRET: "top-secret" },
    ` ${TOKEN} `,
    {
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return jsonResponse({ success: true });
      },
    },
  );
  assert.deepEqual(result, { ok: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, CAP_VERIFY_URL);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["content-type"], "application/json");
  assert.ok(calls[0].init.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(calls[0].init.body), { secret: "top-secret", response: TOKEN });
  assert.equal(JSON.stringify(result).includes("top-secret"), false);
  assert.equal(JSON.stringify(result).includes(TOKEN), false);
});

test("verifyCapToken：上游错误映射为稳定错误码，不泄露上游细节", async () => {
  const cases = [
    [{ success: false, error: "Invalid site key or secret" }, 403, 503, "CAP_CONFIG"],
    [{ success: false, error: "Token not found" }, 404, 403, "CAP_REJECTED"],
    [{ success: false, error: "Token expired" }, 403, 403, "CAP_REJECTED"],
    [{ success: false, error: "Missing required parameters" }, 400, 403, "CAP_REJECTED"],
    [{ success: false, error: "Action mismatch" }, 403, 403, "CAP_REJECTED"],
    [{ success: false, error: "weird upstream error" }, 400, 502, "CAP_UPSTREAM"],
    [{ success: false, error: "slow down" }, 429, 503, "CAP_RATE_LIMITED"],
  ];
  for (const [body, upstreamStatus, expectedStatus, expectedCode] of cases) {
    const result = await verifyCapToken(
      { CAP_SECRET: "s" },
      TOKEN,
      { fetchImpl: async () => jsonResponse(body, upstreamStatus) },
    );
    assert.equal(result.ok, false, JSON.stringify(body));
    assert.equal(result.status, expectedStatus, JSON.stringify(body));
    assert.equal(result.code, expectedCode, JSON.stringify(body));
    assert.equal(JSON.stringify(result).includes("top-secret"), false);
  }

  const nonJson = await verifyCapToken(
    { CAP_SECRET: "s" },
    TOKEN,
    { fetchImpl: async () => new Response("oops", { status: 502 }) },
  );
  assert.equal(nonJson.code, "CAP_UPSTREAM");
  assert.equal(nonJson.status, 502);

  const network = await verifyCapToken(
    { CAP_SECRET: "s" },
    TOKEN,
    { fetchImpl: async () => { throw new TypeError("fetch failed"); } },
  );
  assert.equal(network.code, "CAP_UPSTREAM");
  assert.equal(network.status, 502);
});

test("verifyCapToken：上游超时返回超时错误", async () => {
  const fetchImpl = (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => {
        const err = new Error("aborted");
        err.name = "AbortError";
        reject(err);
      });
    });
  const result = await verifyCapToken(
    { CAP_SECRET: "s" },
    TOKEN,
    { fetchImpl, timeoutMs: 5 },
  );
  assert.equal(result.ok, false);
  assert.equal(result.code, "CAP_UPSTREAM");
  assert.equal(result.status, 504);
  assert.match(result.error, /超时/);
});

test("通过凭据：签发/校验、过期、篡改、错误密钥", async () => {
  const secret = "pass-secret";
  const now = 1_800_000_000_000;
  const token = await issuePassToken(secret, now, 60_000);
  const parts = token.split(".");
  assert.equal(parts.length, 3);
  assert.equal(Number(parts[0]), now + 60_000);

  assert.equal(await verifyPassToken(secret, token, now + 1), true);
  assert.equal(await verifyPassToken(secret, token, now + 60_000 - 1), true);
  assert.equal(await verifyPassToken(secret, token, now + 60_000), false);
  assert.equal(await verifyPassToken("wrong-secret", token, now + 1), false);
  assert.equal(await verifyPassToken(secret, `${Number(parts[0]) + 1}.${parts[1]}.${parts[2]}`, now + 1), false);
  assert.equal(await verifyPassToken(secret, `${parts[0]}.${parts[1]}x.${parts[2]}`, now + 1), false);
  assert.equal(await verifyPassToken(secret, `${parts[0]}.${parts[1]}.${parts[2]}x`, now + 1), false);
  assert.equal(await verifyPassToken(secret, "bad", now + 1), false);
  assert.equal(await verifyPassToken(secret, "", now + 1), false);
  assert.equal(await issuePassToken("", now, 60_000), "");
});

test("Cookie 凭据：构建、解析与 isHumanVerified 判定", async () => {
  const secret = "cookie-secret";
  const now = 1_800_000_000_000;
  const token = await issuePassToken(secret, now, 60_000);
  const cookie = buildPassCookie(token, { secure: true, maxAge: 60 });
  assert.ok(cookie.startsWith(`${CAP_PASS_COOKIE}=${encodeURIComponent(token)}`));
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Max-Age=60/);
  assert.match(cookie, /Secure/);
  assert.equal(readCookie(cookie, CAP_PASS_COOKIE), token);

  const secureFalse = buildPassCookie(token, { secure: false });
  assert.equal(/(^|; )Secure($|;)/.test(secureFalse), false);
  assert.equal(readCookie("foo=bar; " + CAP_PASS_COOKIE + "=" + encodeURIComponent(token), CAP_PASS_COOKIE), token);
  assert.equal(readCookie("foo=bar", CAP_PASS_COOKIE), "");
  assert.equal(readCookie(null, CAP_PASS_COOKIE), "");

  const withCookie = new Request("https://example.com/api/auth/me", {
    headers: { cookie: `foo=bar; ${CAP_PASS_COOKIE}=${encodeURIComponent(token)}` },
  });
  const withoutCookie = new Request("https://example.com/api/auth/me");
  const env = { CAP_SECRET: secret };

  assert.equal(await isHumanVerified(withCookie, env, now + 1000), true);
  assert.equal(await isHumanVerified(withCookie, env, now + 60_000), false);
  assert.equal(await isHumanVerified(withoutCookie, env, now + 1000), false);
  assert.equal(await isHumanVerified(withCookie, { CAP_SECRET: "other" }, now + 1000), false);
  assert.equal(await isHumanVerified(withCookie, {}, now + 1000), false);
  assert.equal(await isHumanVerified(withoutCookie, {}, now + 1000), false);

  // 显式本地 bypass 仅在没有 CAP_SECRET 时生效
  assert.equal(await isHumanVerified(withoutCookie, { CAP_DEV_BYPASS: "1" }, now + 1000), true);
  assert.equal(
    await isHumanVerified(withoutCookie, { CAP_SECRET: secret, CAP_DEV_BYPASS: "1" }, now + 1000),
    false,
  );
});
