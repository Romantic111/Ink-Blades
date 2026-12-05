# Ink & Blades 页面映射与能力复用盘点（阶段 0）

## 一、旧页面 → 新 UI 页面 → 复用服务端模块（三列映射）

新客户端采用**统一单页应用（SPA）信息架构**：
- **桌面端（1440px）**：左侧主导航栏（消息 / 广场 / 通讯录 / 我的 + 独立朋友圈入口、赛事中心与设置）+ 中间列表栏 + 右侧内容区。
- **移动端（375px）**：底部 Tab 栏（消息 / 广场 / 通讯录 / 我的）+ 二级推入详情页。

| 旧页面（`public/`） | 新 UI 页面与路由 | 复用的服务端模块 |
|---|---|---|
| `index.html`（`qq-home.js` 主壳 + 登录态） | 登录页 `/login` + 主框架 `/messages`（三栏/底部 Tab 容器） | `platform.mjs` (`platformApi`)、`group-chat.mjs` (`groupChatApi`)、`teams-social.mjs` (`socialApi`)、`community-feed.mjs` (`feedApi`) |
| `chat.html`（独立公共聊天室） | 消息页 `/messages/room/public`（会话列表置顶公共大厅） | `platform.mjs` (`platformApi`: `GET/POST /api/platform/chat`)、`ai-bot.mjs`（貂蝉自动/提及回复） |
| `groups.html`（独立群聊页） | 消息页 `/messages/group/:id` + 群资料/设置抽屉 | `group-chat.mjs` (`groupChatApi`) |
| `friends.html`（独立好友与私聊页） | 消息页 `/messages/dm/:uid`（私聊）+ 通讯录页 `/contacts`（好友分组、申请与管理） | `teams-social.mjs` (`socialApi`: `friends` / `messages`) |
| `feed.html`（博客/朋友圈/收藏/关注综合流） | 广场页 `/plaza`（公开博客流、关注流、收藏夹、全站搜索） | `community-feed.mjs` (`feedApi`) |
| `compose.html`（发布动态页） | 广场发帖弹窗/页 `/plaza/compose`（公开动态）+ 朋友圈发帖入口 `/moments/compose`（阶段 4） | `community-feed.mjs` (`POST /api/feed`)；阶段 4 新增 `moments.mjs` |
| `post.html`（单帖详情与楼中楼） | 广场详情页 `/plaza/post/:id`（侧边抽屉或二级页） | `community-feed.mjs` (`GET /api/feed/post`, `comments`, `like`, `bookmark`, `follow`, `remove`) |
| `columns.html`（专栏广场与管理） | 广场 → 专栏子视图 `/plaza/columns` | `columns.mjs` (`columnsApi`: `GET/POST /api/columns`, `update`, `cover`) |
| `column.html`（专栏详情与文章目录） | 广场 → 专栏详情页 `/plaza/columns/:id` | `columns.mjs` (`columnsApi`: `detail`, `items`, `remove`)、`community-feed.mjs` (`follow`) |
| `notifications.html`（空间/好友通知中心） | 独立通知中心 `/notifications`（可从消息/广场/我的进入） | `community-feed.mjs` (`GET /api/feed/notifications`, `POST /api/feed/notifications/read`)、`group-chat.mjs` (`invitations`) |
| `profile.html`（个人主页与头像设置） | 我的页 `/me`（等级/XP/统计/头像/主题与系统设置 `/settings`） | `platform.mjs` (`session`, `avatar`)、`teams-social.mjs` (`profile`) |
| `member.html`（他人主页） | 通用用户档案页 `/user/:uid`（可从广场/通讯录/聊天跳转） | `teams-social.mjs` (`profile`)、`community-feed.mjs` (`feed`, `follow`)、`columns.mjs` (`columns`) |
| `signup.html`（赛事报名页） | 我的 / 赛事中心 → 报名页 `/events/signup` | `teams-social.mjs` (`signupState`, `saveSignup`, `cancelSignup`) |
| `team.html`（我的队伍） | 我的 / 赛事中心 → 我的队伍 `/events/team` | `teams-social.mjs` (`teamApi`) |
| `recruitment.html`（组队招募大厅） | 我的 / 赛事中心 → 招募大厅 `/events/recruitment` | `teams-social.mjs` (`recruitmentApi`) |
| `announcements.html`（赛事公告） | 赛事中心 → 公告页 `/events/announcements` | 静态内容迁入客户端（或服务端保留只读接口/页面兜底） |
| `operators.html`（干员档案） | 赛事中心 → 干员介绍 `/events/operators` | 静态内容迁入客户端（原 `operators.js` 数据） |
| `map.html`（比赛地图） | 赛事中心 → 比赛地图 `/events/map` | 静态内容迁入客户端 + 地图资源 |
| `rules.html`（规则细则） | 赛事中心 → 规则细则 `/events/rules` | 静态内容迁入客户端 |
| `people.html`（赛事人员） | 赛事中心 → 赛事人员 `/events/people` | 静态内容迁入客户端 |
| `results.html`（赛事成绩） | 赛事中心 → 赛事成绩 `/events/results` | `complete-rules.mjs` (`rankings`: `GET /api/rankings`) |
| `review/index.html`（赛事工作台） | 独立工作台入口 `/events/review`（或保留独立原生/Web 入口，按角色展示） | `site.mjs` (`/review/api/*`)、`field-actions.mjs`、`complete-rules.mjs`、`platform.mjs` (`grant-judge`) |
| *（新增独立页面）* | **私人空间 / 朋友圈 `/moments`**（仅双向关注好友可见，绝不与广场混流） | **阶段 4 新增 `moments.mjs` + 复用现有 `platform_follow`（`0014_social_community.sql`）** |

---

## 二、已有可直接复用 vs 缺失需新建（基于 SQL 迁移 `0000~0018` 与服务端 `.mjs` 实测核对）

> 严格原则：已在 `0000~0018` SQL 与服务端模块中存在的能力均归入「已有可直接复用」，绝不误判为新建。

### 2.1 消息模块

| 能力项 | 现状结论 | 现有表与服务端依据 / 缺失补齐说明 |
|---|---|---|
| 公共聊天室（收发、等级经验、AI 貂蝉互动） | **已有可直接复用** | `platform_chat`（`0007`），`platform.mjs`（`GET/POST /api/platform/chat`），`ai-bot.mjs` |
| 群聊创建、群号分配、邀请/同意/拒绝、退群/踢人、解散 | **已有可直接复用** | `chat_group`、`chat_group_member`、`chat_group_invite`（`0015`, `0017`, `0018`），`group-chat.mjs` |
| 群置顶、群免打扰、群未读计数、群内昵称、群备注 | **已有可直接复用** | `chat_group_member` 已含 `pinned`、`muted`、`last_read_id`、`alias`、`remark`（`0017`, `0018`），`group-chat.mjs` (`settings`, `groups`) |
| 群公告、全员禁言、群头像上传与获取、历史游标分页 | **已有可直接复用** | `chat_group` 已含 `announcement`、`mute_all`、`avatar`（`0018`），`GET /api/groups/messages?before=...` 每次 80 条 |
| 双向好友私聊收发、游标分页、私聊未读计数与清零 | **已有可直接复用** | `platform_dm`（`0011`）+ `user_notification(kind='dm')`（`0014`），`teams-social.mjs` (`GET/POST /api/community/messages`) |
| 消息撤回（群聊 / 私聊 / 公共频道） | **缺失需新建** | 当前无 `recalled_at` / `deleted` 字段与撤回接口，阶段 2 需增量 `ALTER TABLE` 添加撤回字段与撤回接口 |
| 单条消息已读回执列表（谁已读 / 私聊对方已读状态） | **缺失需新建** | 群聊仅在 `chat_group_member.last_read_id` 记录个人游标，未对外暴露成员已读状态；私聊仅有 `user_notification.read`，未返回发送者视角的“对方已读”游标 |
| 群聊 / 私聊 `@提醒` 服务端解析与强提醒通知 | **缺失需新建** | 目前仅 `community-feed.mjs` 的评论支持解析 `@好友` 并写入通知；`group-chat.mjs` 与 `platform.mjs` 未解析 `@昵称` 与推送 `@` 通知 |
| 私聊会话最后一条消息摘要、私聊置顶与免打扰 | **缺失需新建** | `GET /api/community/friends` 目前不返回私聊 `lastBody` / `lastPosted`，也无私聊 `pinned` / `muted` 持久化字段 |
| 统一会话聚合接口与实时增量拉取/推送 | **缺失需新建** | 目前客户端需并发轮询 `chat` + `groups` + `invitations` + `friends`；阶段 2 需补齐轻量增量同步或统一会话摘要端点 |

### 2.2 公开广场模块

| 能力项 | 现状结论 | 现有表与服务端依据 / 缺失补齐说明 |
|---|---|---|
| 公开动态流、最新/热门排序、关键词与作者搜索 | **已有可直接复用** | `feed_post(scope='blog')`（`0013`），`community-feed.mjs` (`GET /api/feed`, `GET /api/feed/search`) |
| 发布多图动态（最多 9 张 JPEG）、点赞、收藏、删除 | **已有可直接复用** | `feed_image`、`feed_like`、`feed_bookmark`（`0013`, `0014`），`community-feed.mjs` |
| 评论、楼中楼回复（`parent_id`）、评论带图、评论 `@好友` | **已有可直接复用** | `feed_comment(parent_id)`（`0013`, `0014`），`community-feed.mjs` |
| 创作者专栏（建专栏、封面、简介、文章收录与移出） | **已有可直接复用** | `creator_column`、`creator_column_item`（`0016`），`columns.mjs` |
| 单向关注关系与关注流 | **已有可直接复用** | `platform_follow`（`0014`），`community-feed.mjs` (`POST /api/feed/follow`, `scope=following`) |
| 话题标签系统（`#话题#` 解析、话题广场/聚合页） | **缺失需新建** | 数据库与 `community-feed.mjs` 均无 `topic` 相关表与筛选参数，阶段 3 需新建话题表与关联表 |
| 动态转发（`repost` / 引用转发） | **缺失需新建** | `feed_post` 无 `repost_of` 等引用字段，阶段 3 需增量扩展 |
| 动态 / 评论举报（`report`） | **缺失需新建** | 当前无举报表与举报接口，阶段 3 需新建举报表与提交接口 |

### 2.3 私人空间（朋友圈）模块

| 能力项 | 现状结论 | 现有表与服务端依据 / 缺失补齐说明 |
|---|---|---|
| 关注关系底层表（用于判定双向互关） | **已有可直接复用** | `platform_follow(follower, followee, created_at)`（`0014_social_community.sql`），**禁止新建重复的关注或好友表** |
| 旧版基于好友关系的 `feed_post(scope='friends')` | **已有（迁移期兼容保留）** | 供旧前端 `feed.html?scope=friends` 继续使用，不得破坏或修改其字段语义 |
| 独立朋友圈（`moments` 表 + 双向关注互关可见性 + 独立时间线/点赞/评论接口） | **缺失需新建（阶段 4）** | 新客户端需求要求“仅双向关注的好友可见”且“独立入口不与广场混流”，阶段 4 需新增 `moments` 系列表与 `/api/moments/*` 接口 |

### 2.4 通讯录 / 我的 / 通知中心 / 基建

| 能力项 | 现状结论 | 现有表与服务端依据 / 缺失补齐说明 |
|---|---|---|
| 双向好友关系（申请/接受/删除）与好友分组 CRUD | **已有可直接复用** | `platform_friend`（`0011`）、`friend_category`、`friend_category_member`（`0018`），`teams-social.mjs` |
| 个人基础信息、等级 XP、统计数、头像上传与读取 | **已有可直接复用** | `platform_user`（`0007`, `0008`），`platform.mjs` + `teams-social.mjs` (`profile`) |
| 分类消息通知（赞/评论/回复/关注/好友/私聊）与已读标记 | **已有可直接复用** | `user_notification`（`0014`），`community-feed.mjs` |
| 关注列表 / 粉丝列表 / 互关好友列表查询接口 | **缺失需新建（阶段 4/5）** | 当前仅返回 `followersCount` / `followingCount` 计数，需新增列表查询接口 |
| 修改个人昵称 / 密码 / 个人签名接口 | **缺失需新建（阶段 5）** | 当前 `platform.mjs` 仅支持注册设昵称与修改头像，无资料编辑接口 |
| Bearer Token 双通道鉴权、CORS、客户端 Tauri 2 + Vue 3 工程、`design-tokens.css` | **缺失需新建（阶段 1）** | 当前服务端仅认 `__Host-sjd-session` Cookie，无 CORS，前端仍内嵌于 `site.mjs` |
