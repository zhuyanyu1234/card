/**
 * 冒烟脚本公共保护：只允许访问本机 `wrangler dev --local`（127.0.0.1 / localhost / [::1]）。
 * 冒烟测试会注册临时账户并写入对局数据，若把 BASE 指向远程或线上站点，会污染远程 D1，
 * 因此这里直接拒绝运行并提示改用本地开发服务器。
 */
export function assertLocalBase(base = process.env.BASE || "http://127.0.0.1:8899") {
  let url = null;
  try {
    url = new URL(base);
  } catch {}
  const host = url && url.hostname;
  const ok = url && url.protocol === "http:" && (host === "127.0.0.1" || host === "localhost" || host === "[::1]");
  if (!ok) {
    console.error(`[smoke] 拒绝运行：BASE=${base} 不是本地地址。`);
    console.error("[smoke] 冒烟测试会注册临时账号，只允许在 `npm run dev`（wrangler dev --local --port 8899）上运行；");
    console.error("[smoke] 不允许指向远程 / 线上环境（避免污染远程数据库）。如需清理历史测试账号，见 scripts/cleanup-test-accounts.mjs。");
    process.exit(1);
  }
  return base.replace(/\/+$/, "");
}
