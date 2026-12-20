# ADR 0004：反馈与公告

## 背景

站点已有管理后台（`/admin`）与全量业务事件记录，但玩家没有站内反馈入口，运营也无法向玩家发布站点公告。
需要在不大改现有架构的前提下补上「反馈」与「公告」两项社区能力。

## 决定

1. **存储**：新增两张 D1 表（迁移 `migrations/0003_feedback_and_announcements.sql`），并在 `src/db.js` 中与 0001/0002 一同懒初始化。
   - `feedback`：提交人（可空，游客可为空）、分类、内容、可选联系方式、来源页面、处理状态、管理员备注与时间戳。
   - `announcements`：标题、正文、置顶标记、发布状态（`draft` / `published`）、发布时间与可选过期时间。
2. **玩家端接口**（`src/community.js`，经 `src/api.js` 路由）：
   - `POST /api/feedback/submit`：登录玩家与游客均可提交；携带有效 token 时关联账号，被封禁账号由 `authUser` 拦截。分类、正文长度（2~1000 字）与联系方式（≤64 字）在 `src/community-rules.js` 校验。
   - `POST /api/announcements/list`：返回已发布、已设发布时间且未过期的公告，置顶优先、按发布时间倒序；官方不记录阅读行为，玩家端用本地已读 id 显示未读徽标，并在访问首页且存在未读公告时自动弹出公告浮窗（直达房间 / 休闲房链接不打断）。
3. **管理后台接口**（`src/admin.js`，沿用 `ADMIN_KEY` 管理会话）：
   - `POST /api/admin/feedback`：按状态 / 分类 / 关键词分页筛选反馈。
   - `POST /api/admin/feedback/update`：更新处理状态（`pending` / `processing` / `resolved` / `closed`）与可选管理员备注。
   - `POST /api/admin/announcements`：公告分页列表（草稿 / 已发布 / 已过期）。
   - `POST /api/admin/announcement/save`：新建或编辑公告，支持置顶、定时过期与草稿 / 发布切换。
   - `POST /api/admin/announcement/delete`：删除公告。
4. **事件记录**：提交反馈记录 `feedback.submit`；后台处理反馈、保存公告、删除公告分别记录 `admin.feedback`、`admin.announcement.save`、`admin.announcement.delete`，与现有管理员操作事件同表。反馈正文与联系方式不写入事件 `meta`，只在业务表中保存并仅管理员可见。
5. **玩家端入口**：大厅顶栏「公告」按钮（带未读徽标）打开公告浮窗；页脚「意见反馈」打开反馈表单浮窗。公告正文按纯文本渲染（转义后以 `white-space: pre-wrap` 展示），不解析 HTML。

## 影响

- 现有的概览统计新增「待处理反馈」与「已发布公告」计数。
- 提交反馈不会影响主流程；公告列表无需登录即可读取，便于游客查看维护通知。
- 暂不支持管理员回复直发玩家、反馈附件与公告已读回执；如后续需要，可在现有表结构上扩展。
