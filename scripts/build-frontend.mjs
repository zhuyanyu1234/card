#!/usr/bin/env node
/**
 * 前端构建脚本：frontend/ 源码 → public/ 静态产物。
 *
 *   frontend/src/main.js            → public/app.js        （esbuild 打包为 IIFE 并压缩）
 *   frontend/src/gate.js            → public/captcha-gate.js（启动门禁：人机验证通过后才加载 app.js）
 *   frontend/styles/site/*.css      → public/style.css     （按文件名顺序拼接 + 压缩）
 *   frontend/styles/theme/*.css     → public/index.html    （拼成内联 <style>）
 *   frontend/index.html + partials  → public/index.html    （展开 <!-- @include partials/xxx.html -->）
 *
 * 本地 dev / 线上 deploy 前由 npm 的 predev / predeploy 自动执行。
 */
import { build, transformSync } from "esbuild";
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const frontend = join(root, "frontend");
const pub = join(root, "public");

const cssFiles = (dir) =>
  readdirSync(join(frontend, "styles", dir))
    .filter((f) => f.endsWith(".css"))
    .sort()
    .map((f) => join(frontend, "styles", dir, f));

const concatCss = (files) => files.map((f) => readFileSync(f, "utf8")).join("\n");
const minifyCss = (css) => transformSync(css, { loader: "css", minify: true, legalComments: "none" }).code;

// 1) JS：打包为 IIFE（与原 app.js 形态一致：单个自执行函数，无全局变量泄漏）
await build({
  entryPoints: [join(frontend, "src", "main.js")],
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: true,
  legalComments: "none",
  outfile: join(pub, "app.js"),
  logLevel: "warning",
});

await build({
  entryPoints: [join(frontend, "src", "gate.js")],
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: true,
  legalComments: "none",
  outfile: join(pub, "captcha-gate.js"),
  logLevel: "warning",
});

// 2) 站点样式表 style.css（顺序即层叠顺序，文件名前缀编号决定先后）
const siteCss = minifyCss(concatCss(cssFiles("site")));
writeFileSync(
  join(pub, "style.css"),
  `/* © doudizhu — 构建产物，源码见 frontend/ */\n${siteCss}\n`,
);

// 3) 首页：内联主题样式 + 展开 HTML 分片
const themeCss = minifyCss(concatCss(cssFiles("theme")));
const template = readFileSync(join(frontend, "index.html"), "utf8");
const html = template
  .replace("/* @include:theme-css */", () => themeCss)
  .replace(/^[ \t]*<!-- @include partials\/([\w.-]+)\.html -->[ \t]*$/gm, (_, name) =>
    readFileSync(join(frontend, "partials", `${name}.html`), "utf8").replace(/\n$/, ""),
  );
writeFileSync(join(pub, "index.html"), html);

// 4) 管理后台：frontend/admin/{index.html,admin.css,admin.js} → public/admin/index.html（单文件内联，独立入口）
const adminDir = join(frontend, "admin");
let adminBuiltSize = 0;
try {
  readFileSync(join(adminDir, "index.html"), "utf8");
  const adminCss = minifyCss(readFileSync(join(adminDir, "admin.css"), "utf8"));
  const adminJs = transformSync(readFileSync(join(adminDir, "admin.js"), "utf8"), {
    loader: "js",
    minify: true,
    target: "es2020",
    legalComments: "none",
  }).code;
  const adminHtml = readFileSync(join(adminDir, "index.html"), "utf8")
    .replace("/* @include admin.css */", () => adminCss)
    .replace("// @include admin.js", () => adminJs);
  mkdirSync(join(pub, "admin"), { recursive: true });
  writeFileSync(join(pub, "admin", "index.html"), adminHtml);
  adminBuiltSize = Buffer.byteLength(adminHtml);
} catch (err) {
  console.warn("admin build skipped:", err && err.message);
}

const kb = (n) => `${(n / 1024).toFixed(1)}KB`;
console.log("build-frontend:");
console.log(`  app.js     ${kb(readFileSync(join(pub, "app.js")).length)}`);
console.log(`  gate.js    ${kb(readFileSync(join(pub, "captcha-gate.js")).length)}`);
console.log(`  style.css  ${kb(readFileSync(join(pub, "style.css")).length)}`);
console.log(`  index.html ${kb(readFileSync(join(pub, "index.html")).length)}`);
if (adminBuiltSize) console.log(`  admin      ${kb(adminBuiltSize)}`);
