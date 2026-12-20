// 将本地 .dev.vars 中的 ADMIN_KEY 同步为 Cloudflare 线上 secret（一键更新云配置）。
// 运行：npm run secret:admin
// 说明：.dev.vars 只对本地 wrangler dev 生效，线上 secret 需单独设置；
//       本脚本把 .dev.vars 的值经 stdin 管道传给 wrangler secret put，密钥不打印、不落日志。
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function readLocalAdminKey() {
  const p = path.join(root, ".dev.vars");
  const txt = fs.readFileSync(p, "utf8");
  const m = /^ADMIN_KEY=(.+)$/m.exec(txt);
  if (!m) throw new Error(".dev.vars 中缺少 ADMIN_KEY");
  const key = m[1].trim().replace(/\r/g, "");
  if (key.length < 32) throw new Error(`ADMIN_KEY 长度 ${key.length} 字符，至少 32 字符（128 bit）`);
  return key;
}

const key = readLocalAdminKey();
console.log(`读取 .dev.vars：ADMIN_KEY=${key.length} 字符 ✓`);

console.log("同步到 Cloudflare（wrangler secret put ADMIN_KEY）…");
const r = spawnSync("npx wrangler secret put ADMIN_KEY", {
  input: key, // 无换行，避免 CRLF 混入
  shell: true,
  stdio: ["pipe", "inherit", "inherit"],
});

if (r.status !== 0) {
  console.error("同步失败，wrangler 退出码：" + r.status);
  process.exit(r.status ?? 1);
}

console.log("完成：线上 ADMIN_KEY 已与 .dev.vars 一致（新版本即时生效）。");
console.log("提示：浏览器里旧的登录会话会失效，请用 .dev.vars 中的密钥重新登录 /admin。");
