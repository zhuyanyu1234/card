# 棋牌与休闲游戏站（Cloudflare Workers）

一个可在 Cloudflare Workers 上运行的全栈项目：功能与页面结构复刻自 `card.ffobb.top`，前端视觉已重做为自有主题
「纸间俱乐部 · PAPER CLUB」（`frontend/styles/site/25-paperclub.css`：奶油纸底 + 墨棕文字 + 珊瑚主色 + 粉彩色块，
牌面沿用原 `.card` 样式；当前站点域名为 `card.zhuyanyu.dpdns.org`），后端完全重写为 Worker + Durable Objects + D1。
按要求不实现 ACE 反作弊与请求限速；任务、成就、限时活动、观战以及 AI 托管均已从前后端移除。站点入口使用基于 Cap 的启动加载面做人机验证（widget 脚本自托管于 `public/vendor/cap/`，令牌由 Worker 调用 `siteverify` 做服务端校验，未通过不加载 `/app.js`）。

## 快速开始（本地）

```bash
npm install
npm run dev          # http://127.0.0.1:8899，仅使用本地状态（predev 会先构建前端）
npm test             # 牌型 / 玩法规则 / DO 快照恢复单元测试
npm run build        # 仅构建前端：frontend/ → public/（app.js / style.css / index.html）
```

`wrangler.jsonc` 里的 D1 绑定 `DB` 指向数据库 `card`（`database_id = 1a51a681-b5a2-4970-a202-c16fdedda2db`），
本地 `npm run dev`（`wrangler dev --local --port 8899`）默认只读写 `.wrangler/state` 下的本地 D1，不会触碰线上数据。
首次请求会自动执行幂等建表 DDL（`src/db.js`），也可以先显式跑迁移 `npm run db:migrate:local`。注册 / 登录表单不单独要求验证码。
站点入口默认先显示人机验证加载面；本地开发若未配置 `CAP_SECRET`，请在 `.dev.vars` 追加 `CAP_DEV_BYPASS=1`（仅在未配置 `CAP_SECRET` 时生效，线上不要设置），否则校验接口会按失败封闭处理。

端到端冒烟脚本（需先启动本地 `npm run dev`）：

```bash
node scripts/smoke-ws.mjs            # 斗地主整局 + 24 点整场
node scripts/smoke-card-games.mjs    # 跑得快 / 四人斗地主 / 2V2 / 掼蛋
node scripts/smoke-casual.mjs        # 五子棋 / 围棋 / 象棋 / 国象 / 飞行棋 / 翻棋 / 麻将 / 军棋经典
node scripts/smoke-social.mjs        # 好友 / 私聊 / 房间邀请
node scripts/smoke-admin.mjs         # 后台鉴权、事件记录、封禁/改豆/踢下线/重置密码、导出、WS 事件
```

运行 `smoke-admin.mjs` 前需在本地 `.dev.vars`（已 gitignore）写入 `ADMIN_KEY=<至少 128 位随机密钥>`；
后台本地入口为 `http://127.0.0.1:8899/admin`（`npm run dev` 会自动读取 `.dev.vars`）。

冒烟脚本只允许访问本机地址（`http://127.0.0.1:8899` / `localhost` / `[::1]`），`BASE` 指向远程或线上域名会直接拒绝运行，
避免在远程 D1 留下测试账户。历史测试账户可用清理脚本处理（默认只预览，加 `--apply` 才删除）：

```bash
node scripts/cleanup-test-accounts.mjs --local            # 预览本地开发库候选测试账户
node scripts/cleanup-test-accounts.mjs --remote           # 预览远程 D1 候选测试账户（只读）
node scripts/cleanup-test-accounts.mjs --remote --apply   # 删除远程候选测试账户及其关联数据（不可恢复）
```

候选规则：`test`、`zsectest_*`、`smoke*`、`ws<数字>`、`fa<6位随机>`、`fb<6位随机>`；其他账户（如正式玩家）不会命中，可用 `--name <精确名>` 追加。

## 部署到 Cloudflare Workers

```bash
npx wrangler login
npm run db:migrate:remote   # 对线上 D1 应用 migrations/（0001_init.sql、0002_events_and_bans.sql）
npx wrangler secret put ADMIN_KEY   # 线上管理员密钥（≥128 位随机量；本地同值写在 .dev.vars，勿提交）
npx wrangler secret put CAP_SECRET  # Cap 站点 47be8fcbf1 的 secret（用于 /siteverify 服务端校验；未配置时入口会失败封闭）
npm run deploy              # predeploy 自动构建前端（含 /admin 后台页），再发布 Worker 与 public/ 下的全部静态资源
```

未配置 `ADMIN_KEY` 时后台接口返回 503 `ADMIN_NOT_CONFIGURED`，不影响主站与玩家接口。

`wrangler.jsonc` 已配置：

- `assets.directory = ./public`：静态页面（`/`、`/app.js`、`/style.css`、`/local-fonts.css`、`/vendor/*` 引擎资产）
- `run_worker_first: ["/api/*"]`：API 与 WebSocket 请求先进入 Worker
- D1 绑定 `DB`、Durable Object 绑定 `ROOM` / `CASUAL`（SQLite-backed，免费计划可用）
- WebSocket 路由：`/api/room/:roomId/ws`（棋牌房间）、`/api/casual/:roomId/ws`（休闲房间）
- 自定义域名路由：`card.zhuyanyu.dpdns.org`（`custom_domain: true`）；换成自己的域名时修改 `routes` 里的 `pattern` 即可

## 功能范围

### 前端与账号

- **前端源码（frontend/）**：把原先压缩的 `public/app.js`、`public/style.css` 与 `index.html` 内联样式还原为多文件源码：
  - `frontend/src/**`：58 个 ES 模块（core / games / ui / app / legacy），顶层函数与变量已还原为语义化命名并附中文文件头注释，构建时由 esbuild 打包压缩回 `public/app.js`（IIFE）。
  - `frontend/styles/site/01~24-*.css`：站点样式按原层叠顺序编号拆分，拼接压缩为 `public/style.css`；`frontend/styles/theme/01~11-*.css` 为首页内联主题，拼成 `index.html` 的 `<style>`。
  - `frontend/styles/site/25-paperclub.css`：**「纸间俱乐部」视觉主题覆盖层**（最后加载）：重映射颜色 / 字体 / 圆角 / 阴影令牌，并覆盖大厅、弹窗、榜单单、好友、牌桌（纸桌与墨色牌背）、休闲房间、棋类 / 麻将 / 飞行棋 / 军棋面板等组件；原 01~24 号文件保持不动，方便回退或调色。
  - `frontend/index.html` + `frontend/partials/*.html`：页面模板与 21 个 HTML 分片（原型页、弹窗、各 screen、结算浮层），构建时展开并注入内联主题。
  - 构建脚本 `scripts/build-frontend.mjs`：`npm run dev` / `npm run deploy` 前自动执行；日常改前端只需改 `frontend/`，勿直接改 `public/` 下三个产物。
  - 还原过程保持逻辑零改动：所有顶层短名（如 `En`/`ji`/`Vt`）已语义化，函数内部局部短名保留原压缩形态；并已通过旧/新产物同脚本交互对比与整页截图校验。
- **人机验证启动门禁**：`frontend/partials/captcha-gate.html` + `frontend/styles/site/27-captcha-gate.css` + `frontend/src/gate.js`（独立打包为 `public/captcha-gate.js`）。页面初始只渲染全屏加载面，不加载 `app.js`；自托管 Cap widget（`public/vendor/cap/widget-0.1.69.js`，Apache-2.0）在加载面内解算挑战并实时显示百分比进度；令牌提交 `POST /api/captcha/verify`，Worker 使用 `CAP_SECRET` 调用 `https://cap.zhuyanyu.dpdns.org/47be8fcbf1/siteverify` 校验；通过后签发 24 小时 HMAC HttpOnly Cookie `pc_human_pass`，前端才动态插入 `/app.js` 启动应用；`/api/*` 与两个 WebSocket 路由同时校验该凭据（`/api/captcha/verify`、`/api/admin/*`、`/api/health` 例外）。校验实现见 `src/captcha.js`。
- **前端页面与主题**：交互逻辑、DOM 标识与 `/vendor/*` 引擎资源沿用复刻版本；视觉由 `25-paperclub.css` 统一换成
  「纸间俱乐部」主题（品牌名 `纸间俱乐部 / PAPER CLUB`、首屏文案与牌扇、牌桌状态条在顶部、纸色棋盘与麻将桌、
  新 favicon 三件套），并移除了 Cloudflare 注入脚本、外部字体、ACE 触发入口、任务 / 成就 / 限时活动 / 观战相关
  的 DOM 与逻辑，清理了旧版 CAPTCHA 验证码区域与重试、AI 托管按钮与协议分支、农场（`pve`）遗留 UI 分支。
- **账号**：注册（送 3000 欢乐豆）、登录、登出、会话恢复、改昵称；PBKDF2-SHA256 密码哈希，30 天会话。
- **欢乐豆经济**：场次底分对齐欢乐斗地主量级（初级场底分 100 / 中级场 1000 / 高级场 1 万，癞子场 1000×0.25 系数；单注封顶 1 万 / 48 万 / 100 万，入场门槛 0 / 1 万 / 10 万豆），一局常见倍数下农民可赢数百到数千豆；每日签到（点击弹出 1~7 天连签浮窗：第 1 天 1,000、每天 +200、第 7 天起 2,200 封顶，断签重算；`POST /api/beans/signin/status` 查进度）、破产救济、排行榜（财富 / 段位 / 赛季）、对局结算写库。休闲玩法（24 点 / 棋类 / 麻将 / 飞行棋）为固定结算：赢家 +3,000，其余真人玩家平摊 -3,000（2 人各 -3,000、3 人各 -1,500、4 人各 -1,000），和棋与流局不结算，游客不结算，结算界面的 ±变动显示在玩家名称旁。
- **用户协议**：登录弹窗与大厅页脚均有《用户协议》入口，弹窗说明游玩行为定义、禁止的作弊/外挂/刷豆行为、明确的禁止网络攻击条款（DDoS、扫描、注入、撞库、接口滥用等）及处置措施，以及网站归属、内容权利与责任说明。
- **匹配与房间**：初级/中级/高级/癞子场；真实双人匹配、等待 5 秒自动补机器人开局；自建房 6~24 位房间码、
  公开/隐藏、机器人补位、断线托管（`trustee`）、再来一局。
- **好友与消息**：加好友、接受/拒绝、删除、私聊轮询、未读数、房间邀请。
- **历史与回放**：战绩列表、回放数据存取。
- **在线人数**：`/api/presence/ping`（60 秒活跃窗口）。
- **反馈与公告**：大厅顶栏「公告」按钮（带未读徽标）打开公告浮窗，仅展示已发布且未过期的公告（置顶优先）；访问首页且存在未读新公告时会自动弹出公告浮窗，已读 id 存 localStorage，读过后不再重复弹出。大厅页脚「意见反馈」打开反馈表单，登录玩家或游客均可提交（分类、内容 2~1000 字、可选联系方式），登录账号自动关联并记录 `feedback.submit` 事件。公告与反馈接口见 `src/community.js`，规则校验见 `src/community-rules.js`，表结构见 `migrations/0003_feedback_and_announcements.sql`，决策见 `docs/adr/0004-feedback-and-announcements.md`。
- **管理后台（`/admin`，独立静态页，不打包进主站 `app.js`、不进导航）**：
  - 鉴权：单一环境变量 `ADMIN_KEY`（256 bit 随机）换 12 小时管理会话（HMAC-SHA256，前端只存 `sessionStorage` 并用 `Authorization: Bearer`）；不做登录限流（沿用站点约定），所有登录成败记事件；不建管理员账号表。见 `docs/adr/0002-admin-auth-env-key.md`。
  - 概览：近 24h 注册 / 登录成功 / 登录失败 / 管理员处置次数、当前在线、封禁中账号、总玩家、事件累计、待处理反馈、已发布公告；登录失败 Top IP 与 Top 账号；最近管理员操作与最近 12 条事件。
  - 事件流：筛选（类型前缀 / 结果 / 时间范围）+ 全文搜索（玩家名 / IP / 设备号 / 指纹 / 原因 / 类型）+ 分页 + 点击展开完整来源信息；支持 JSONL / CSV 导出（导出本身记 `admin.export`）。
  - 玩家：搜索 / 状态筛选 / 详情（资料、欢乐豆、有效会话、最近 40 条关联事件）；账号处置（均必填原因、弹窗二次确认、写管理员操作事件）：改欢乐豆（设为 / 增减）、封禁（1 天 / 7 天 / 30 天 / 365 天 / 永久，立即清空会话踢下线，登录与接口拦截并提示原因，到期自动恢复）、解封、踢下线、重置密码（仅后台：生成 12 位一次性临时密码或指定新密码，不记密码值，同时踢下线；主站不提供自助改密）。见 `docs/adr/0003-account-ban-and-admin-reset-password.md`。
  - 反馈：按状态（待处理 / 处理中 / 已解决 / 已关闭）/ 分类 / 关键词筛选分页，查看提交人、内容与联系方式，弹窗更新处理状态与可选备注；每次处理写 `admin.feedback` 事件（不把反馈正文写入事件 meta）。
  - 公告：列表（草稿 / 已发布 / 已过期）、搜索 / 状态筛选；新建 / 编辑（标题 2~80 字、正文 2~2000 字、草稿 / 发布、置顶、可选过期时间）与删除；保存 / 删除分别写 `admin.announcement.save` / `admin.announcement.delete` 事件。见 `docs/adr/0004-feedback-and-announcements.md`。
- **业务事件记录（永久保留，只追加）**：
  - 表 `migrations/0002_events_and_bans.sql` 的 `events`：`ts/kind/result/reason/actor_id/actor_name/target_id/target_name/ip/ua/country/colo/ray_id/device_id/fp/meta`（索引 ts、kind+ts、actor、target、ip）。`users` 增加 `banned_until/ban_reason/banned_at`。
  - 全量业务事件：认证（注册/登录/登出/改昵称/未授权拒绝/封禁拦截，登录失败内部区分 `NO_USER`/`BAD_PASS` 对外仍统一提示）、人机验证（`captcha.verify`，仅记结果与错误码，不记令牌/密钥）、欢乐豆（签到/救济）、好友私聊（请求/通过/拒绝/删除/私聊/邀请）、匹配、牌桌房间与对局（进入/离开/断线/聊天/快捷语/添加人机/开局/每个出牌等动作/结算/再来一局）、休闲房（进入/离开/断线/准备/开局/动作/结算）、反馈提交（`feedback.submit`）、管理员操作（`admin.*`，含反馈处理与公告保存/删除）、接口异常（`api.error`，404/405/5xx）。不记逐张手牌点数明细（战绩与回放已有）。见 `docs/adr/0001-events-sync-d1-permanent-retention.md`。
  - 每条事件都由服务端写入：来源信息取 Cloudflare 边缘头（`CF-Connecting-IP`、UA、`CF-IPCountry`、`cf-ray`/`colo`）；前端每次 API 请求与 WS 加入自动附带 `dev`（设备号）与 `fp`（浏览器指纹哈希）。密码、会话 token 及其哈希永不落库，`meta` 按敏感键规则清洗。
  - 写入全部为同步 `await`（写失败仅 `console.error` 不阻断主流程）；不自动过期、不自动清理；不接 R2，备份靠后台「导出 CSV / JSONL」下载本地文件。术语见 `GLOSSARY.md`。

### 棋牌（完整规则）

- **斗地主（3 人）**：叫地主 → 抢地主 → 加倍 → 出牌 → 结算；标准牌型、提示、明牌、炸弹 / 王炸 / 春天倍数、封顶、托管机器人。
- **癞子场**：服务端随机指定 1 张（普通癞子）或 2 张（天地癞子）点数作癞子，可替代任意牌参与牌型求值；
  区分软炸 ×2 / 硬炸 ×4 / 纯癞子炸 ×4 / 王炸 ×4，赛季面板展示癞子点数；癞子场积分在常规倍数上乘以癞子系数 0.25 并封顶 1 万。
- **跑得快**：48 张牌、持 ♠3 先出且首手含 ♠3、有大必出、剩余张数结算、炸弹翻倍。
- **四人斗地主**：四人抢地主、底牌、叫分 / 加倍、出牌与结算（支持连对、飞机带翅膀、四带二等完整牌型）。
- **2V2**：两组队伍、队友看牌、共享胜负结算、完整牌型与炸弹阶梯。
- **掼蛋**：两副牌、级牌与逢人配、进贡 / 还贡 / 抗贡、炸弹与其他牌型、名次计分与升级、打过 A 结束整场；
  同一房间内自动进入下一副（`scheduleGdNextDeal`）。
- **经典炸/火箭倍数、封顶与结算** 与源站一致；房间对象带机器人看门狗，漏掉的机器人回合会自动补调度。

### 休闲玩法（完整规则）

- **24 点**：5 题抢答、表达式安全求值、机器人作答、积分结算。
- **五子棋**：15×15、连五判胜、认输、机器人。
- **围棋**：9/13/19 路、提子、禁入点、打劫、虚着、数子终局、机器人。
- **中国象棋**：完整走子（马腿、象眼、炮架、过河兵、九宫、将帅照面）、将军 / 将死 / 困毙；人机由客户端 **Pikafish WASM** 引擎搜索并提交 `bot-move`。
- **国际象棋**：完整走子、王车易位、吃过路兵、升变、将军 / 将死 / 逼和、50 回合与三次重复；人机由客户端 **Stockfish WASM** 引擎搜索并提交 `bot-move`。
- **飞行棋**：起飞、跳跃、撞子、终点与名次结算。
- **象棋翻棋 / 军棋翻棋**：32 枚暗棋翻转与走子/吃子/大小比较、翻棋定阵营；暗棋含炮隔子打、帅兵特殊吃法；军棋含工兵挖雷、炸弹同归、夺旗。
- **四川麻将（血战到底）**：定缺、摸打、碰、明杠 / 暗杠 / 补杠、抢杠胡、点炮 / 自摸 / 一炮多响、番型计算、查花猪 / 查大叫、刮风下雨结算。
- **军棋经典（junqi_std）**：双方布阵协议（`deploy` 提交 25 枚棋子布局）、铁路 / 公路移动、行营与兵站、工兵挖雷、炸弹同归、司令阵亡亮旗、夺旗判胜。

### 棋类引擎与兜底

`public/vendor/` 已镜像 `pikafish`（`pikafish.js`、`pikafish.wasm`、`pikafish.nnue.zip.p0/p1`）与
`stockfish`（`stockfish.js`、`stockfish.wasm`、`stockfish.nnue.zip.p0~p7`）。前端通过
`/pikafish-worker.js`、`/stockfish-worker.js` 在浏览器 Worker 中加载引擎与 NNUE 权重，搜索出着法后经
WebSocket `bot-move` 提交，由服务端做轮次与合法性权威校验。

服务端不包含 Pikafish / Stockfish 等棋类搜索引擎，也没有「服务端 4.5 秒搜索」。若浏览器引擎 15 秒内未提交 `bot-move`，
`CasualDO.scheduleEngineFallback()` 会调用对应棋类规则的 `botMove()` 走一步合法兜底着法，避免对局卡死。

### 明确未实现（按需求）

- ACE 反作弊（服务端不产生作弊事件，前端已删除 ACE 触发入口与 overlay 逻辑）。
- 请求限速（站点入口的人机验证启动门禁与服务端校验见上文；注册 / 登录接口本身不单独校验验证码）。
- AI 托管（前端按钮与状态、后端 `ai` / `ai-test` / `aitrustee` 分支及相关样式均已删除；断线时的系统托管 `trustee` 保留）。
- 任务与成就系统、限时活动、观战（前后端代码与接口均已移除）。

## 目录

```
frontend/                    前端源码（唯一改动入口）
  index.html                 页面模板（内联主题占位 + partials 引用；不直接引用 app.js，由 captcha-gate 加载）
  partials/*.html            页面分片（原型页 / 弹窗 / 大厅 / 牌桌 / 休闲 / 结算；captcha-gate.html 为启动加载面）
  admin/                     管理后台源码（index.html / admin.css / admin.js，构建为 public/admin/index.html 单文件）
  styles/site/*.css          站点样式源（编号即层叠顺序，构建为 public/style.css；25-paperclub.css 为纸间主题层，27-captcha-gate.css 为加载面）
  styles/theme/*.css         首页内联主题源（构建进 public/index.html 的 <style>）
  src/main.js                入口（按依赖顺序导入全部模块）
  src/gate.js                启动门禁独立入口（构建为 public/captcha-gate.js）
  src/core|games|ui|legacy|app/*.js  58 个语义化 ES 模块
public/                      静态产物与资源（app.js / captcha-gate.js / style.css / index.html 由构建生成；favicon / local-fonts.css / *-worker.js / vendor/* 为静态资源）
public/vendor/cap/           自托管 Cap widget 0.1.69（widget-0.1.69.js，Apache-2.0，含 LICENSE）
scripts/build-frontend.mjs   frontend/ → public/ 构建脚本（含 /admin 单文件产物与启动门禁）
scripts/smoke-admin.mjs     后台与事件记录端到端冒烟（只允许本机）
scripts/smoke-*.mjs          端到端冒烟脚本（强制仅本机 BASE；公共守卫 scripts/_local-only.mjs）
scripts/cleanup-test-accounts.mjs  测试账户清理工具（--local/--remote，默认预览，--apply 删除）
migrations/0001_init.sql     D1 表结构
src/index.js                 Worker 入口：路由、静态资源、WebSocket 分发
src/api.js                   账号 / 豆 / 排行榜 / 匹配 / 好友 / 历史等 REST API
src/constants.js             房间档位、游戏列表、段位等常量
src/db.js                    D1 幂等建表
src/http.js                  JSON 响应与 HttpError
src/events.js                事件记录（requestMeta / clientMeta / recordEvent / meta 清洗）
src/admin.js                 后台 API：/api/admin/*（登录、概览、事件、导出、玩家查询与处置）
src/admin-auth.js            ADMIN_KEY 常量时间比较、管理会话 HMAC 签发与校验
src/admin-rules.js           后台规则纯函数（原因校验、封禁时长、改豆、临时密码、封禁文案）
src/community.js             玩家侧反馈提交与公告列表接口
src/community-rules.js       反馈 / 公告校验与展示字段纯函数
src/captcha.js               Cap 令牌服务端校验、通过凭据 HMAC 签发/校验与 Cookie 门禁
src/passwords.js             PBKDF2-SHA256 密码哈希（玩家与后台重置密码共用）
migrations/0002_events_and_bans.sql  事件表与封禁字段
migrations/0003_feedback_and_announcements.sql  反馈与公告表
GLOSSARY.md / docs/adr/      领域术语表与架构决策记录（ADR 0001~0005）
docs/agents/                 Agent skills 配置（domain 文档消费规则、triage 标签映射）
src/snapshot.js              Durable Object 状态快照编解码与引擎恢复
src/room.js                  RoomDO：棋牌房间 Durable Object
src/casual.js                CasualDO：休闲房间 Durable Object
src/games/cards.js           牌 id 模型、经典牌型求值、比较、提示
src/games/combos.js          癞子 / 2V2 / 掼蛋多副牌型求值与提示
src/games/ddz.js             三人斗地主引擎（含癞子场）
src/games/other.js           跑得快、四人斗地主、2V2、掼蛋引擎
src/games/casual.js          24 点、五子棋、围棋、象棋、国象、飞行棋、翻棋、军棋经典
src/games/mahjong.js         四川麻将血战到底
test/                        Node 单元测试（牌型、癞子、2V2、掼蛋、24 点、快照恢复、人机验证）
scripts/                     本地端到端冒烟脚本
```

## 已知限制

- 房间与对局状态通过 `src/snapshot.js` 快照持久化到 Durable Object storage，对象被回收 / 重启后会从快照恢复座位与对局引擎：
  所有 WebSocket 需客户端重连，非机器人座位恢复为离线；棋牌房间对局中的离线座位会自动启用系统托管（`trustee`），
  客户端用 localStorage 中保存的 token 重连后自动取消。大厅内未重连的座位会在 20 秒（棋牌）/ 8 秒（休闲）后被清理，
  空房间的快照同时删除。快照不保存连接；24 点回合剩余时间与结算广播延迟按剩余时间重建，其余瞬时节奏（如机器人思考延迟）按当前规则重新调度。
- 房间码允许自定，未做敏感词与防猜限制（不设限速是有意为之）。
- 人机验证通过凭据为 24 小时有效的 HttpOnly Cookie（`pc_human_pass`）；每次整页加载都会重新运行加载面验证。未配置 `CAP_SECRET` 时入口与 `/api/*` 会失败封闭（本地 `.dev.vars` 可用 `CAP_DEV_BYPASS=1` 仅跳过服务端密钥校验）。
- 棋类人机依赖浏览器 Worker 计算：浏览器不支持 module worker 或引擎 15 秒内未返回时，退回服务端规则级 `botMove()` 合法兜底着法（不是完整搜索）。
- 机器人思考时间：棋牌房间约 0.62 秒；休闲玩法普通约 0.6~1.0 秒，24 点按难度约 1.8~6.3 秒；四人棋牌整局时间较长，冒烟脚本对四人局需放宽超时。

## License

[MIT](./LICENSE) © 2026 zhuyanyu1234
