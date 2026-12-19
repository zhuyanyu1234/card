# card.ffobb.top 复刻版（Cloudflare Workers）

一个可在 Cloudflare Workers 上运行的全栈复刻：前端沿用原站页面与样式（`public/`），后端完全重写为
Worker + Durable Objects + D1。按要求不实现 ACE 反作弊、请求限速与人机验证；任务、成就、限时活动与观战功能已从前后端彻底移除。

## 快速开始（本地）

```bash
npm install
npm run dev          # http://127.0.0.1:8787
npm test             # 牌型 / 玩法规则单元测试
```

`wrangler.jsonc` 里的 D1 绑定 `DB` 已指向数据库 `card`（`database_id = 1a51a681-b5a2-4970-a202-c16fdedda2db`），
并带 `"remote": true`，因此本地 `wrangler dev` 会直接读写线上 D1。首次请求会自动执行幂等建表 DDL（`src/db.js`），
也可以显式跑迁移（见下）。注册不需要验证码。

端到端冒烟脚本（需先启动 `npm run dev`）：

```bash
node scripts/smoke-ws.mjs            # 斗地主整局 + 24 点整场
node scripts/smoke-card-games.mjs    # 跑得快 / 四人斗地主 / 2V2 / 掼蛋
node scripts/smoke-casual.mjs        # 五子棋 / 围棋 / 象棋 / 国象 / 飞行棋 / 翻棋 / 麻将 / 军棋经典
node scripts/smoke-social.mjs        # 好友 / 私聊 / 房间邀请
```

## 部署到 Cloudflare Workers

```bash
npx wrangler login
npm run db:migrate:remote   # 对线上 D1 应用 migrations/0001_init.sql
npm run deploy              # 发布 Worker 与 public/ 下的全部静态资源
```

`wrangler.jsonc` 已配置：

- `assets.directory = ./public`：静态页面（`/`、`/app.js`、`/style.css`、`/local-fonts.css`、`/vendor/*` 引擎资产）
- `run_worker_first: ["/api/*"]`：API 与 WebSocket 请求先进入 Worker
- D1 绑定 `DB`、Durable Object 绑定 `ROOM` / `CASUAL`（SQLite-backed，免费计划可用）
- WebSocket 路由：`/api/room/:roomId/ws`（棋牌房间）、`/api/casual/:roomId/ws`（休闲房间）

绑定自定义域名（可选）：在 Cloudflare Dashboard 的 Workers → 该 Worker → Settings → Domains & Routes 添加；
或取消 `wrangler.jsonc` 中 `routes` 的注释并填写自己的域名。

## 功能范围

### 前端与账号

- **前端复刻**：`public/index.html`、`style.css`、`app.js` 及 `/vendor/*` 引擎资源镜像自原站，仅移除了 Cloudflare 注入脚本、
  外部字体、ACE 触发入口，以及任务 / 成就 / 限时活动 / 观战相关的 DOM 与逻辑；页面与视觉保持原样。
- **账号**：注册（送 3000 欢乐豆）、登录、登出、会话恢复、改昵称；PBKDF2-SHA256 密码哈希，30 天会话。
- **欢乐豆经济**：每日签到、破产救济、排行榜（财富 / 段位 / 赛季）、对局结算写库。
- **匹配与房间**：初级/中级/高级/癞子场；真实双人匹配、等待 5 秒自动补机器人开局；自建房 6~24 位房间码、
  公开/隐藏、机器人补位、断线托管（`trustee`）、再来一局。
- **好友与消息**：加好友、接受/拒绝、删除、私聊轮询、未读数、房间邀请。
- **历史与回放**：战绩列表、回放数据存取。
- **在线人数**：`/api/presence/ping`（60 秒活跃窗口）。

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

### 棋类引擎（客户端 WASM）

`public/vendor/` 已镜像 `pikafish`（`pikafish.js`、`pikafish.wasm`、`pikafish.nnue.zip.p0/p1`）与
`stockfish`（`stockfish.js`、`stockfish.wasm`、`stockfish.nnue.zip.p0~p7`）。前端通过
`/pikafish-worker.js`、`/stockfish-worker.js` 在浏览器 Worker 中加载引擎与 NNUE 权重，搜索出着法后经
WebSocket `bot-move` 提交，由服务端做轮次与合法性权威校验。

### 明确未实现（按需求）

- ACE 反作弊（服务端不产生作弊事件，前端已删除 ACE 触发入口与 overlay 代码）。
- 请求限速、人机验证（`/api/captcha/config` 返回 `disabled: true`，注册 / 登录 / 开局直接通过）。
- 任务与成就系统、限时活动、观战（前后端代码与接口均已移除）。

## 目录

```
public/                      前端镜像（index.html / style.css / app.js / local-fonts.css / *-worker.js / vendor/*）
migrations/0001_init.sql     D1 表结构
src/index.js                 Worker 入口：路由、静态资源、WebSocket 分发
src/api.js                   账号 / 豆 / 排行榜 / 匹配 / 好友 / 历史等 REST API
src/room.js                  RoomDO：棋牌房间 Durable Object
src/casual.js                CasualDO：休闲房间 Durable Object
src/games/cards.js           牌 id 模型、经典牌型求值、比较、提示
src/games/combos.js          癞子 / 2V2 / 掼蛋多副牌型求值与提示
src/games/ddz.js             三人斗地主引擎（含癞子场）
src/games/other.js           跑得快、四人斗地主、2V2、掼蛋引擎
src/games/casual.js          24 点、五子棋、围棋、象棋、国象、飞行棋、翻棋、军棋经典
src/games/mahjong.js         四川麻将血战到底
test/                        Node 单元测试（牌型、癞子、2V2、掼蛋、24 点）
scripts/                     本地端到端冒烟脚本
```

## 已知限制

- 房间状态保存在 Durable Object 内存中（依赖活跃 WebSocket 保活），对象被回收后房间不会恢复；刷新页面短时间内可用
  localStorage 保存的 token 重连。
- 房间码允许自定，未做敏感词与防猜限制（不设限速是有意为之）。
- 棋类人机依赖浏览器 Worker 计算：极旧的浏览器不支持 module worker 时会退回服务端引擎 / 等待策略。
- 机器人思考时间 0.62 秒，四人棋牌整局时间较长，冒烟脚本对四人局需放宽超时。
