#!/usr/bin/env node
/**
 * 部署前给静态资源 URL 加内容哈希版本号，配合 public/_headers 的 immutable
 * 长缓存：app.js / style.css / local-fonts.css 内容一变，URL 就变 → 浏览器
 * 立即拉新；内容没变，URL 不变 → 重复访问直接命中磁盘缓存（0 请求、0 往返）。
 *
 * 对 286KB 的 app.js 尤其关键：跨国链路实测只有 ~34-100KB/s，旧的
 * max-age=0 must-revalidate 让每次刷新都要重新验证 + 可能全量重拉。
 *
 * 幂等：每次运行先剥掉旧的 ?v= 再按当前文件哈希重写。deploy 脚本自动执行；
 * 本地 dev 不需要跑（静态资产按路径匹配，带不带 query 都能命中）。
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const htmlPath = join(root, "public", "index.html");

const ASSETS = ["app.js", "captcha-gate.js", "style.css", "local-fonts.css"];
const hashOf = (file) =>
  createHash("sha256").update(readFileSync(join(root, "public", file))).digest("hex").slice(0, 8);

let html = readFileSync(htmlPath, "utf8");
const before = html;
for (const file of ASSETS) {
  const v = hashOf(file);
  // 先剥旧版本号再写新的，保证幂等
  html = html.replace(new RegExp(`/${file.replace(".", "\\.")}(\\?v=[0-9a-f]{8})?`, "g"), `/${file}?v=${v}`);
}
if (html !== before) {
  writeFileSync(htmlPath, html);
  console.log("version-assets: index.html updated");
} else {
  console.log("version-assets: index.html already up to date");
}
for (const file of ASSETS) {
  const m = html.match(new RegExp(`/${file.replace(".", "\\.")}\\?v=([0-9a-f]{8})`));
  console.log(`  /${file} -> v=${m ? m[1] : "?"}`);
}
