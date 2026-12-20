#!/usr/bin/env node
/**
 * 清理测试账户（默认只预览，不删除）。
 *
 * 用法：
 *   node scripts/cleanup-test-accounts.mjs --local                 # 预览本地开发库候选账户
 *   node scripts/cleanup-test-accounts.mjs --local --apply         # 删除本地候选账户
 *   node scripts/cleanup-test-accounts.mjs --remote                # 预览远程 D1 候选账户
 *   node scripts/cleanup-test-accounts.mjs --remote --apply        # 删除远程候选账户（不可恢复，谨慎）
 *   node scripts/cleanup-test-accounts.mjs --remote --name foo --apply   # 额外指定精确账号名
 *
 * 候选规则（大小写不敏感）：test、zsectest_*、smoke*、ws<纯数字>、fa<6位字母数字>、fb<6位字母数字>
 * 即冒烟脚本与历史人工测试使用的账户；正式玩家昵称不会命中。
 * 删除时会一并清理该账户的 sessions / signins / reliefs / history / match_queue / friends /
 * friend_requests / messages / invites 关联行（users 为最后一步）。
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const wranglerBin = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const argv = process.argv.slice(2);
const target = argv.includes("--remote") ? "--remote" : argv.includes("--local") ? "--local" : null;
const apply = argv.includes("--apply");
const extraNames = [];
for (let i = 0; i < argv.length; i++) if (argv[i] === "--name" && argv[i + 1]) extraNames.push(argv[++i]);

if (!target) {
  console.error("请指定目标：--local 或 --remote（例如：node scripts/cleanup-test-accounts.mjs --remote）");
  process.exit(1);
}
if (target === "--remote" && !apply) {
  console.log(">> 远程预览模式（不会修改任何数据）。确认无误后追加 --apply 才会真正删除。\n");
}

const TEST_NAME_RE = /^(?:test|zsectest_.*|smoke.*|ws\d+|fa[a-z0-9]{6}|fb[a-z0-9]{6})$/i;
const extraSet = new Set(extraNames.map((n) => n.toLowerCase()));

function runsql(sql) {
  const r = spawnSync(process.execPath, [wranglerBin, "d1", "execute", "DB", target, "--json", "--command", sql], {
    cwd: root,
    encoding: "utf8",
    timeout: 180000,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
  if (r.error) throw r.error;
  if (r.status !== 0) {
    throw new Error("wrangler d1 execute 失败：\n" + String(r.stderr || r.stdout || "").slice(-800));
  }
  const out = r.stdout || "";
  const start = out.indexOf("[");
  const data = JSON.parse(out.slice(start));
  return data[0]?.results ?? [];
}

const users = runsql("SELECT id, name, nick, beans, games, wins, created_at FROM users ORDER BY id");
const candidates = users.filter((u) => TEST_NAME_RE.test(u.name) || extraSet.has(String(u.name).toLowerCase()));

console.log(`数据库目标：${target === "--remote" ? "远程 D1（线上）" : "本地 D1"} · 用户总数 ${users.length} · 命中测试账户 ${candidates.length}`);
if (!candidates.length) {
  console.log("没有需要清理的测试账户。");
  process.exit(0);
}

const idList = candidates.map((u) => u.id).join(",");
const related = [
  ["sessions", `SELECT COUNT(*) AS c FROM sessions WHERE user_id IN (${idList})`],
  ["signins", `SELECT COUNT(*) AS c FROM signins WHERE user_id IN (${idList})`],
  ["reliefs", `SELECT COUNT(*) AS c FROM reliefs WHERE user_id IN (${idList})`],
  ["history", `SELECT COUNT(*) AS c FROM history WHERE user_id IN (${idList})`],
  ["match_queue", `SELECT COUNT(*) AS c FROM match_queue WHERE user_id IN (${idList})`],
  ["friends", `SELECT COUNT(*) AS c FROM friends WHERE user_id IN (${idList}) OR friend_id IN (${idList})`],
  ["friend_requests", `SELECT COUNT(*) AS c FROM friend_requests WHERE from_id IN (${idList}) OR to_id IN (${idList})`],
  ["messages", `SELECT COUNT(*) AS c FROM messages WHERE from_id IN (${idList}) OR to_id IN (${idList})`],
  ["invites", `SELECT COUNT(*) AS c FROM invites WHERE from_id IN (${idList}) OR to_id IN (${idList})`],
];
const counts = related.map(([name, sql]) => {
  try {
    return [name, Number(runsql(sql)[0]?.c || 0)];
  } catch {
    return [name, null];
  }
});

console.log("\n将要清理的账户：");
for (const u of candidates) {
  const d = new Date(u.created_at + 8 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
  console.log(`  #${String(u.id).padStart(3)}  ${String(u.name).padEnd(20)} beans=${String(u.beans).padStart(7)} games=${String(u.games).padStart(3)} 注册于 ${d}`);
}
console.log("\n关联数据行数：" + counts.map(([n, c]) => `${n}=${c == null ? "?" : c}`).join(" · "));
const untouched = users.filter((u) => !candidates.includes(u));
if (untouched.length) {
  console.log("\n保留的账户（未命中测试规则，不会改动）：" + untouched.map((u) => `${u.name}(#${u.id})`).join("、"));
}

if (!apply) {
  console.log("\n预览结束，未执行删除。加 --apply 才会真正清理。");
  process.exit(0);
}

const deletes = [
  ["messages", `DELETE FROM messages WHERE from_id IN (${idList}) OR to_id IN (${idList})`],
  ["invites", `DELETE FROM invites WHERE from_id IN (${idList}) OR to_id IN (${idList})`],
  ["friend_requests", `DELETE FROM friend_requests WHERE from_id IN (${idList}) OR to_id IN (${idList})`],
  ["friends", `DELETE FROM friends WHERE user_id IN (${idList}) OR friend_id IN (${idList})`],
  ["match_queue", `DELETE FROM match_queue WHERE user_id IN (${idList})`],
  ["history", `DELETE FROM history WHERE user_id IN (${idList})`],
  ["reliefs", `DELETE FROM reliefs WHERE user_id IN (${idList})`],
  ["signins", `DELETE FROM signins WHERE user_id IN (${idList})`],
  ["sessions", `DELETE FROM sessions WHERE user_id IN (${idList})`],
  ["users", `DELETE FROM users WHERE id IN (${idList})`],
];
console.log("\n开始删除…");
for (const [name, sql] of deletes) {
  try {
    runsql(sql);
    console.log(`  ✓ ${name}`);
  } catch (e) {
    console.error(`  ✗ ${name}：${String(e.message).split("\n")[0]}`);
    process.exitCode = 1;
  }
}
if (!process.exitCode) {
  const left = runsql(`SELECT COUNT(*) AS c FROM users WHERE id IN (${idList})`)[0]?.c || 0;
  console.log(`\n完成：已清理 ${candidates.length} 个测试账户（剩余 ${left} 个）。`);
}
