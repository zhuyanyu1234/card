# ADR 0005：Cap 人机验证启动门禁

## 背景

站点此前按要求不实现人机验证，入口直接加载 `app.js`。现在需要在访问入口先运行一次 Cap（工作量证明型 CAPTCHA）人机验证，并实时展示验证进度；
同时要求「没过验证不启动应用」且令牌必须由服务端校验，Cap widget 脚本改为自托管，避免依赖外部 CDN。改动在独立分支
`feat/cap-verification` 开发，便于回滚。

## 决定

1. **客户端脚本自托管**：将 `@cap.js/widget@0.1.69` 的 `cap.min.js` 原样放到
   `public/vendor/cap/widget-0.1.69.js`（同时保留 Apache-2.0 `LICENSE`），通过 `/vendor/cap/widget-0.1.69.js` 的版本化路径
   引用，沿用 `_headers` 对 `/vendor/*` 的 immutable 缓存；不再从 jsDelivr 加载。
2. **启动加载面**：新增 `frontend/partials/captcha-gate.html`（插在 `<body>` 首节点，CSS 在
   `frontend/styles/site/27-captcha-gate.css`），首屏即显示纸间主题的全屏加载面与进度条；`frontend/index.html` 不再直接
   引用 `/app.js`。
3. **独立门禁脚本**：`frontend/src/gate.js` 单独由 esbuild 打包为 `public/captcha-gate.js`（带内容哈希版本号，加入 `public/_headers`）。
   它在加载面内运行 Cap 验证，监听 `progress` 事件实时更新百分比/进度条；解出 token 后调用服务端校验接口。
4. **服务端校验**：`src/captcha.js` 读取 Worker 密钥 `CAP_SECRET`，向
   `https://cap.zhuyanyu.dpdns.org/47be8fcbf1/siteverify` 提交 `{ secret, response: token }` 校验。
   接口为 `POST /api/captcha/verify`（`src/api.js` 路由），结果写入 `captcha.verify` 事件（只记结果/错误码，不记令牌或密钥）。
   错误文案不透传上游细节。
5. **通过凭据**：校验通过后签发 24 小时 HMAC HttpOnly Cookie `pc_human_pass`（`Path=/; SameSite=Lax`，HTTPS 下加 `Secure`），
   前端收到成功响应后才动态插入 `/app.js` 脚本启动应用。`/api/*` 与 `/api/room/*/ws`、`/api/casual/*/ws` 同时校验该 Cookie；
   `POST /api/captcha/verify`、`/api/admin/*`、`/api/health` 例外（后台沿用 `ADMIN_KEY` 管理会话）。
6. **失败封闭与本地开发**：未配置 `CAP_SECRET` 时校验接口返回 `CAP_NOT_CONFIGURED`，入口不可进入且业务 API 返回
   `CAP_REQUIRED`；本地 `.dev.vars` 可用 `CAP_DEV_BYPASS=1` 在未配置 `CAP_SECRET` 时跳过服务端密钥校验（仅开发环境，不写入线上配置）。
7. **前端错误与重试**：CDN/上游不可达、超时、令牌被拒等情况在加载面展示错误文案与「重试」按钮；重试会重建 Cap 实例获取新挑战
   （Cap 令牌一次性，不能复用）。应用脚本加载失败可单独重试。

## 影响

- 部署前必须执行 `npx wrangler secret put CAP_SECRET`；未配置时站点入口与业务接口不可用。
- 首次进入或每次整页加载都会运行人机验证并刷新 24 小时通过凭据；直接调用 API/WebSocket 不再绕过校验。
- 新增第三方运行依赖 `cap.zhuyanyu.dpdns.org`（仍需该服务允许站点跨域与可达）；验证服务故障时入口按失败封闭并展示重试，
  不会悄悄跳过验证。
- 管理后台 `/admin` 静态页不受启动门禁影响，后台接口沿用 `ADMIN_KEY` 鉴权。
- 回滚：切回 `main` 分支重新部署即可恢复原「直接加载 app.js」行为，无需数据库迁移。
