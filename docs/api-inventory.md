# Ink & Blades API 接口契约盘点（阶段 0）

> 本文件基于 `Ink & Blades-前端源码/public/platform-client.js` 及全站前端脚本（`qq-home.js`、`feed.js`、`groups.js`、`community.js`、`columns.js`、`results.js`、`ui.js`、`review/app.js`）与服务端模块（`platform.mjs`、`group-chat.mjs`、`community-feed.mjs`、`columns.mjs`、`teams-social.mjs`、`complete-rules.mjs`、`field-actions.mjs`、`test-platform.mjs`）实际源码整理。

---

## 一、`public/platform-client.js` 全部接口调用盘点（共 12 条）

`platform-client.js` 是传统多页页面 `signup.html`、`profile.html`、`chat.html` 共用的平台核心客户端脚本。

| # | Method | Path | 请求头与入参 | 返回结构 | 被哪个页面使用 | 对应服务端模块 |
|---:|---|---|---|---|---|---|
| 1 | `GET` | `/api/platform/session`（L376） | 无 Query/Body；`cache: 'no-store'`；依赖 Cookie `__Host-sjd-session`（阶段 1 需扩展支持 `Authorization: Bearer`） | `{ user: { qq: string, nickname: string, role: 'member' \| 'player' \| 'judge' \| 'admin', uid: number, xp: number, level: number, hasAvatar: boolean } \| null }` | `signup.html`、`profile.html`、`chat.html`（另 `index.html`、`feed.html`、`groups.html`、`friends.html`、`member.html`、`columns.html`、`column.html`、`compose.html`、`post.html`、`notifications.html` 均各自独立调用） | `platform.mjs` (`platformApi`, `platformIdentity`) |
| 2 | `POST` | `/api/platform/login`（L144） | Header：`Content-Type: application/json`, `X-SJD-Request: 1`；Body：`{ qq: string, password: string, remember: boolean, mode?: 'login' }`（`qq` 为 5–20 位首位非 0 数字；`password` 为 8–128 位字符串） | `200`: `{ ok: true }` + `Set-Cookie: __Host-sjd-session=<64hex>; Path=/; Secure; HttpOnly; SameSite=Strict[; Max-Age=2592000]`；错误 `400/401/429`: `{ error: string }` | `signup.html`（另 `index.html` / `qq-home.js` 也调用） | `platform.mjs` (`platformApi` -> `newSession`) |
| 3 | `POST` | `/api/platform/register`（L144） | Header：`Content-Type: application/json`, `X-SJD-Request: 1`；Body：`{ qq: string, password: string, nickname: string, remember: boolean, mode?: 'register' }`（`nickname` 1–24 字、非纯数字、无控制字符） | `200`: `{ ok: true }` + `Set-Cookie`；错误 `400/409/429`: `{ error: string }` | `signup.html`（另 `index.html` / `qq-home.js` 也调用） | `platform.mjs` (`platformApi` -> `newSession`) |
| 4 | `POST` | `/api/platform/logout`（L165） | Header：`Content-Type: application/json`, `X-SJD-Request: 1`；Body：`{}` | `200`: `{ ok: true }` + `Set-Cookie: __Host-sjd-session=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0` | `signup.html`、`profile.html`（另 `index.html` / `qq-home.js`、`review/index.html` 也调用） | `platform.mjs` (`platformApi`) |
| 5 | `GET` | `/api/registration`（L232） | 无 Query/Body；`cache: 'no-store'`；依赖登录 Cookie | `{ phase: 'upcoming' \| 'open' \| 'closed', canCancel: boolean, editable: boolean, registration: { id: number, status: 'pending' \| 'approved' \| 'rejected', team: string, operator: string } \| null, team: { name: string, size: number, captain: boolean, matching: boolean, operator: string } \| null }` | `signup.html` | `teams-social.mjs` (`signupState`) + `site.mjs` 路由 |
| 6 | `POST` | `/api/registration`（提交或修改报名，L195） | Header：`Content-Type: application/json`, `X-SJD-Request: 1`；Body：`{ team: '单人' \| '双人' \| '三人', operator: '威龙' \| '骇爪' \| '乌鲁鲁' \| '蜂医', teamName?: string, teammate1?: string, teammate2?: string, matching: boolean }` | `200`: 同 `GET /api/registration` 返回结构（最新 `signupState`）；错误 `400/403/409`: `{ error: string }` | `signup.html` | `teams-social.mjs` (`saveSignup`) |
| 7 | `POST` | `/api/registration`（取消报名，L215） | Header：`Content-Type: application/json`, `X-SJD-Request: 1`；Body：`{ action: 'cancel', id: number }` | `200`: `{ members: number }`；错误 `404/409`: `{ error: string }` | `signup.html` | `teams-social.mjs` (`cancelSignup` -> `cancelTeam`) |
| 8 | `POST` | `/api/platform/avatar`（L357） | Header：`Content-Type: application/json`, `X-SJD-Request: 1`；Body：`{ avatar: string \| null }`（前端裁剪为 128×128 PNG base64；后端校验 base64 长度 ≤ 190000 且 PNG 宽高在 1–256px） | `200`: `{ ok: true }`；错误 `400/401/403`: `{ error: string }` | `profile.html` | `platform.mjs` (`platformApi`) |
| 9 | `GET` | `/api/platform/avatar/:uid`（L312, L431） | Path 参数：`uid`（4–14 位数字）；需登录态（`<img src>` 直接请求，未登录返回 `401`） | `200`: `image/png` 二进制流（`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`）；无头像返回 `404` | `signup.html`、`profile.html`、`chat.html`（以及全站所有展示头像的页面：`index.html`、`feed.html`、`post.html`、`groups.html`、`friends.html`、`member.html`、`columns.html`、`column.html`、`notifications.html`） | `platform.mjs` (`platformApi`) |
| 10 | `GET` | `/api/community/profile?uid=:uid`（L406） | Query：`uid`（4–14 位数字）；`cache: 'no-store'`；需登录态 | `{ profile: { uid: number, nickname: string, level: number, hasAvatar: boolean, followersCount: number, followingCount: number, postsCount: number, bookmarksCount: number, following: boolean, friendState: 'none' \| 'friends' \| 'outgoing' \| 'incoming' } }` | `profile.html`（另 `member.html` / `community.js` 也调用） | `teams-social.mjs` (`socialApi`) |
| 11 | `GET` | `/api/platform/chat`（L528） | 无 Query/Body；`cache: 'no-store'`；需登录态 | `{ messages: Array<{ id: number, body: string, posted: number, nickname: string, uid: number, hasAvatar: boolean, level: number }> }`（最新 80 条，按 `id` 升序） | `chat.html`（另 `index.html` / `qq-home.js` 也调用） | `platform.mjs` (`platformApi`) |
| 12 | `POST` | `/api/platform/chat`（L639） | Header：`Content-Type: application/json`, `X-SJD-Request: 1`；Body：`{ body: string }`（1–500 字，2 秒冷却，每日最多前 20 条每条 +5 XP） | `200`: `{ ok: true }`；错误 `400/401/403/429`: `{ error: string }` | `chat.html`（另 `index.html` / `qq-home.js` 也调用） | `platform.mjs` (`platformApi`) |

---

## 二、全站其余模块接口完整契约

### 2.1 平台管理补充（`platform.mjs`）

| Method | Path | 请求头与入参 | 返回结构 | 被哪个页面使用 | 对应服务端模块 |
|---|---|---|---|---|---|
| `POST` | `/api/platform/grant-judge` | Header：`Content-Type: application/json`, `X-SJD-Request: 1`；需 `admin` 角色；Body：`{ qq: string }` | `200`: `{ ok: true }`；错误 `400/403/409`: `{ error: string }` | `review/index.html` (`review/app.js`) | `platform.mjs` (`platformApi`) |

### 2.2 群聊模块（`group-chat.mjs`）

| Method | Path | 请求头与入参 | 返回结构 | 被哪个页面使用 | 对应服务端模块 |
|---|---|---|---|---|---|
| `GET` | `/api/groups` | 需登录态 | `{ groups: Array<{ id: number, name: string, groupNo: number, hasAvatar: boolean, announcement: string, muteAll: number, isOwner: number, createdAt: number, alias: string, remark: string, pinned: number, muted: number, ownerUid: number, ownerNickname: string, unread: number, memberCount: number, lastBody: string \| null, lastPosted: number \| null }> }` | `index.html` (`qq-home.js`)、`groups.html` (`groups.js`) | `group-chat.mjs` (`groupChatApi`) |
| `POST` | `/api/groups` | Header：`X-SJD-Request: 1`；Body：`{ name: string, uids?: Array<number \| string> }`（群名 1–32 字，最多初始邀请 49 人） | `200`: `{ id: number, groupNo: number }`；错误 `400/401/404`: `{ error: string }` | `index.html` (`qq-home.js`)、`groups.html` (`groups.js`) | `group-chat.mjs` (`groupChatApi`) |
| `GET` | `/api/groups/detail?id=:id` | Query：`id`（群 ID）；需群成员身份 | `{ group: { id: number, name: string, groupNo: number, hasAvatar: boolean, announcement: string, muteAll: number, isOwner: number, createdAt: number, ownerUid: number, myAlias: string, myRemark: string, myPinned: number, myMuted: number }, members: Array<{ uid: number, nickname: string, hasAvatar: boolean, level: number, isOwner: number, joinedAt: number, alias: string }> }` | `index.html` (`qq-home.js`)、`groups.html` (`groups.js`) | `group-chat.mjs` (`groupChatApi`) |
| `GET` | `/api/groups/messages?id=:id[&before=:msgId]` | Query：`id`（群 ID）、可选 `before`（消息 ID 游标）；若无 `before` 且带 Header `X-SJD-Request: 1`，后端自动推进 `last_read_id` 清零未读 | `{ messages: Array<{ id: number, body: string, posted: number, mine: number, uid: number, nickname: string, hasAvatar: boolean, level: number, senderAlias: string }>, hasMore: boolean }`（每次最多 80 条，升序） | `index.html` (`qq-home.js`)、`groups.html` (`groups.js`) | `group-chat.mjs` (`groupChatApi`) |
| `POST` | `/api/groups/messages` | Header：`X-SJD-Request: 1`；Body：`{ id: number, body: string }`（1–1000 字，1 秒冷却，校验 `mute_all`） | `200`: `{ id: number }`；错误 `400/403/429`: `{ error: string }` | `index.html` (`qq-home.js`)、`groups.html` (`groups.js`) | `group-chat.mjs` (`groupChatApi`) |
| `GET` | `/api/groups/invitations` | 需登录态 | `{ invitations: Array<{ id: number, name: string, groupNo: number, hasAvatar: boolean, inviter: string }> }` | `index.html` (`qq-home.js`)、全站顶栏 (`ui.js`) | `group-chat.mjs` (`groupChatApi`) |
| `POST` | `/api/groups/invitations` | Header：`X-SJD-Request: 1`；Body：`{ id: number, action: 'accept' \| 'decline' }` | `200`: `{}`；错误 `400/404/409`: `{ error: string }` | `index.html` (`qq-home.js`)、全站顶栏 (`ui.js`) | `group-chat.mjs` (`groupChatApi`) |
| `POST` | `/api/groups/invite` | Header：`X-SJD-Request: 1`；Body：`{ id: number, uids: Array<number \| string> }`（群上限 100 人） | `200`: `{ added: number }` | `index.html` (`qq-home.js`)、`groups.html` (`groups.js`) | `group-chat.mjs` (`groupChatApi`) |
| `POST` | `/api/groups/rename` | Header：`X-SJD-Request: 1`；仅群主；Body：`{ id: number, name: string }` | `200`: `{ name: string }` | `groups.html` (`groups.js`) | `group-chat.mjs` (`groupChatApi`) |
| `POST` | `/api/groups/leave` | Header：`X-SJD-Request: 1`；Body：`{ id: number, uid?: number \| string }`（无 `uid` 为自己退群，有 `uid` 为群主移出成员；最后一人退出则删除群） | `200`: `{ dissolved: boolean }` | `index.html` (`qq-home.js`)、`groups.html` (`groups.js`) | `group-chat.mjs` (`groupChatApi`) |
| `GET` | `/api/groups/avatar?id=:id` | Query：`id`（群 ID）；需登录态 | `200`: `image/png` 二进制流；无头像返回 `404` | `index.html` (`qq-home.js`) | `group-chat.mjs` (`groupChatApi`) |
| `POST` | `/api/groups/avatar` | Header：`X-SJD-Request: 1`；仅群主；Body：`{ id: number, avatar: string \| null }`（PNG base64 ≤ 190000，宽高 1–256px） | `200`: `{ ok: true, hasAvatar: boolean }` | `index.html` (`qq-home.js`) | `group-chat.mjs` (`groupChatApi`) |
| `POST` | `/api/groups/settings` | Header：`X-SJD-Request: 1`；Body：`{ id: number, alias?: string, remark?: string, pinned?: boolean, muted?: boolean, name?: string, announcement?: string, muteAll?: boolean }`（后三项仅群主可改） | `200`: `{ ok: true }` | `index.html` (`qq-home.js`) | `group-chat.mjs` (`groupChatApi`) |

### 2.3 好友、私聊、队伍与招募（`teams-social.mjs`）

| Method | Path | 请求头与入参 | 返回结构 | 被哪个页面使用 | 对应服务端模块 |
|---|---|---|---|---|---|
| `GET` | `/api/community/friends` | 需登录态 | `{ friends: Array<{ uid: number, nickname: string, level: number, hasAvatar: boolean, accepted: boolean, outgoing: boolean, unread: number, categoryId: number \| null }>, categories: Array<{ id: number, name: string, position: number }> }` | `index.html` (`qq-home.js`)、`friends.html` (`community.js`)、`feed.html` (`feed.js`)、`groups.html` (`groups.js`) | `teams-social.mjs` (`socialApi`) |
| `POST` | `/api/community/friends` | Header：`X-SJD-Request: 1`；按 `action` 分发：<br>1. `request` / `accept` / `remove`: `{ action, uid }`<br>2. `move-category`: `{ action, uid, categoryId: number \| null }`<br>3. `create-category`: `{ action, name }`<br>4. `rename-category`: `{ action, categoryId, name }`<br>5. `delete-category`: `{ action, categoryId }` | 1/2：`{}`<br>3：`{ id: number, name: string }`<br>4/5：`{ ok: true }` | `index.html` (`qq-home.js`)、`friends.html` (`community.js`)、`member.html` (`community.js`) | `teams-social.mjs` (`socialApi`) |
| `GET` | `/api/community/messages?uid=:uid[&before=:msgId][&read=1]` | Query：`uid`（必须为已接受的双向好友）、可选 `before`、可选 `read=1`（无 `before` 且 `read=1` 时将对应 `dm` 通知标为已读） | `{ messages: Array<{ id: number, body: string, posted: number, mine: number }> }`（最新 100 条，升序） | `index.html` (`qq-home.js`)、`friends.html` (`community.js`) | `teams-social.mjs` (`socialApi`) |
| `POST` | `/api/community/messages` | Header：`X-SJD-Request: 1`；仅双向好友；Body：`{ uid: number, body: string }`（1–1000 字，1 秒冷却，写 `dm` 通知） | `200`: `{}`；错误 `400/403/429`: `{ error: string }` | `index.html` (`qq-home.js`)、`friends.html` (`community.js`) | `teams-social.mjs` (`socialApi`) |
| `GET` | `/api/community/team` | 需登录态 | `{ editable: boolean, team: { id, name, size, matching, captain, members, outgoing } \| null, invitations: Array<{ id, name, nickname }> }` | `team.html` (`community.js`) | `teams-social.mjs` (`teamApi`) |
| `POST` | `/api/community/team` | Header：`X-SJD-Request: 1`；Body：`{ action: 'accept' \| 'decline' \| 'operator' \| 'invite' \| 'remove' \| 'match', team?, operator?, uids?, uid? }` | `200`: `{}` | `team.html` (`community.js`) | `teams-social.mjs` (`teamApi`) |
| `GET` | `/api/community/recruitment` | 需登录态 | `{ available: boolean, mine: object \| null, listings: Array<{ id, name, size, uid, nickname, playerId, operator, posted, members }> }` | `recruitment.html` (`community.js`) | `teams-social.mjs` (`recruitmentApi`) |
| `POST` | `/api/community/recruitment` | Header：`X-SJD-Request: 1`；Body：`{ action: 'publish' \| 'remove' }` | `200`: `{}` | `recruitment.html` (`community.js`) | `teams-social.mjs` (`recruitmentApi`) |

### 2.4 社区广场、旧版好友圈、评论、互动与通知（`community-feed.mjs`）

| Method | Path | 请求头与入参 | 返回结构 | 被哪个页面使用 | 对应服务端模块 |
|---|---|---|---|---|---|
| `GET` | `/api/feed` | Query：`scope=blog \| friends \| following \| bookmarks`、`q`、`author`（UID）、`sort=latest \| hot`、`before`（帖子 ID）、`offset`（hot 模式，0–1000）；`friends/following/bookmarks` 需登录 | `{ posts: Array<{ id: number, scope: 'blog' \| 'friends', body: string, posted: number, hasImage: number, images: string[], columns: Array<{ id: number, title: string }>, mine: number, uid: number, nickname: string, hasAvatar: number, level: number, likes: number, liked: number, bookmarked: number, following: number, comments: number }>, hasMore: boolean }` | `feed.html` (`feed.js`)、`member.html` (`community.js`)、`column.html` (`columns.js`) | `community-feed.mjs` (`feedApi`) |
| `POST` | `/api/feed` | Header：`X-SJD-Request: 1`；Body：`{ scope: 'blog' \| 'friends', body?: string, image?: string, images?: string[], columnId?: number }`（最多 9 张 JPEG base64，单张 ≤ 180000 字符；正文 ≤ 3000 字；3 秒冷却） | `200`: `{ id: number }` | `compose.html` (`feed.js`)、`feed.html` (`feed.js`) | `community-feed.mjs` (`feedApi`) |
| `GET` | `/api/feed/post?id=:id` | Query：`id`；按 `visible` 校验（`blog` 或作者或好友） | `{ post: object }` | `post.html` (`feed.js`) | `community-feed.mjs` (`feedApi`) |
| `GET` | `/api/feed/search?q=:q` | Query：`q` | `{ posts: Array<object>, users: Array<{ uid, nickname, hasAvatar, level, followersCount, following }> }` | `feed.html` (`feed.js`) | `community-feed.mjs` (`feedApi`) |
| `GET` | `/api/feed/image?kind=post\|comment\|post_img&id=:id` | Query：`kind`、`id`；按所属帖子 `visible` 校验 | `200`: `image/jpeg` 二进制流（`Cache-Control: private, no-store`）；不可见/不存在返回 `404` | `feed.html`、`post.html`、`column.html` | `community-feed.mjs` (`feedApi`) |
| `GET` | `/api/feed/comments?id=:postId[&before=:commentId]` | Query：`id`、`before` | `{ comments: Array<{ id: number, parentId: number \| null, body: string, posted: number, hasImage: number, mine: number, uid: number, nickname: string, hasAvatar: number, level: number, replyToUid: number \| null, replyToNickname: string \| null }>, hasMore: boolean }`（每页 40 条，倒序） | `feed.html` (`feed.js`)、`post.html` (`feed.js`) | `community-feed.mjs` (`feedApi`) |
| `POST` | `/api/feed/comments` | Header：`X-SJD-Request: 1`；Body：`{ id: number, body?: string, image?: string \| null, parentId?: number \| null }`（正文 ≤ 1000 字，最多 1 张 JPEG，1.5 秒冷却；自动解析 `@好友昵称` 发通知） | `200`: `{}` | `feed.html` (`feed.js`)、`post.html` (`feed.js`) | `community-feed.mjs` (`feedApi`) |
| `POST` | `/api/feed/like` | Header：`X-SJD-Request: 1`；Body：`{ id: number, liked: boolean }` | `200`: `{ likes: number }` | `feed.html` (`feed.js`)、`post.html` (`feed.js`) | `community-feed.mjs` (`feedApi`) |
| `POST` | `/api/feed/bookmark` | Header：`X-SJD-Request: 1`；Body：`{ id: number, bookmarked: boolean }` | `200`: `{ bookmarked: boolean }` | `feed.html` (`feed.js`)、`post.html` (`feed.js`) | `community-feed.mjs` (`feedApi`) |
| `POST` | `/api/feed/remove` | Header：`X-SJD-Request: 1`；Body：`{ id: number, commentId?: number }` | `200`: `{}` | `feed.html` (`feed.js`)、`post.html` (`feed.js`) | `community-feed.mjs` (`feedApi`) |
| `POST` | `/api/feed/follow` | Header：`X-SJD-Request: 1`；Body：`{ uid: number, following: boolean }` | `200`: `{ following: boolean, followersCount: number }` | `feed.html`、`post.html`、`member.html`、`column.html` | `community-feed.mjs` (`feedApi`) |
| `GET` | `/api/feed/notifications` | Query：`count=1` 或 `category=space \| friend` | `count=1`: `{ unread, spaceUnread, friendUnread, groups, invitations, direct }`；否则附带 `notifications: Array<{ id, kind, targetId, snippet, read, createdAt, actorUid, actorNickname, actorHasAvatar }>`（最近 60 条） | `index.html` (`qq-home.js`)、`notifications.html` (`feed.js`)、全站顶栏 (`ui.js`) | `community-feed.mjs` (`feedApi`) |
| `POST` | `/api/feed/notifications/read` | Header：`X-SJD-Request: 1`；Body：`{ id?: number, category?: 'space' \| 'friend' }`（空对象 `{}` 表示全部已读） | `200`: `{ unread: number }` | `index.html` (`qq-home.js`)、`notifications.html` (`feed.js`) | `community-feed.mjs` (`feedApi`) |

### 2.5 创作者专栏模块（`columns.mjs`）

| Method | Path | 请求头与入参 | 返回结构 | 被哪个页面使用 | 对应服务端模块 |
|---|---|---|---|---|---|
| `GET` | `/api/columns` | Query：`mine=1`、`author`（UID）、`q` | `{ columns: Array<{ id, title, description, hasCover, createdAt, updatedAt, mine, uid, nickname, hasAvatar, level, articleCount, totalLikes }> }` | `columns.html` (`columns.js`)、`member.html` (`community.js`)、`feed.html`、`compose.html` (`feed.js`) | `columns.mjs` (`columnsApi`) |
| `GET` | `/api/columns/cover?id=:id` | Query：`id` | `200`: `image/jpeg` 二进制流（`Cache-Control: public, max-age=120`） | `columns.html`、`column.html`、`member.html` | `columns.mjs` (`columnsApi`) |
| `GET` | `/api/columns/detail?id=:id` | Query：`id` | `{ column: object & { following: boolean }, articles: Array<{ id, body, posted, hasImage, position, addedAt, likes, comments, thumb: string \| null }> }` | `column.html` (`columns.js`) | `columns.mjs` (`columnsApi`) |
| `POST` | `/api/columns` | Header：`X-SJD-Request: 1`；Body：`{ title: string, description?: string, cover?: string \| null }`（每人上限 20 个，标题 1–40 字，简介 ≤ 300 字，JPEG 封面 base64 ≤ 180000） | `200`: `{ id: number }` | `columns.html` (`columns.js`) | `columns.mjs` (`columnsApi`) |
| `POST` | `/api/columns/update` | Header：`X-SJD-Request: 1`；Body：`{ id: number, title: string, description?: string, cover?: string \| null }` | `200`: `{ ok: true }` | `columns.html`、`column.html` (`columns.js`) | `columns.mjs` (`columnsApi`) |
| `POST` | `/api/columns/remove` | Header：`X-SJD-Request: 1`；Body：`{ id: number }`（仅删专栏，不删原动态） | `200`: `{ ok: true }` | `column.html` (`columns.js`) | `columns.mjs` (`columnsApi`) |
| `POST` | `/api/columns/items` | Header：`X-SJD-Request: 1`；Body：`{ columnId: number, postId: number, action: 'add' \| 'remove' }`（仅允许收录自己的 `scope='blog'` 帖子） | `200`: `{ ok: true }` | `column.html` (`columns.js`)、`feed.html` (`feed.js`) | `columns.mjs` (`columnsApi`) |

### 2.6 赛事成绩与工作台（`complete-rules.mjs` / `field-actions.mjs` / `site.mjs`）

| Method | Path | 请求头与入参 | 返回结构 | 被哪个页面使用 | 对应服务端模块 |
|---|---|---|---|---|---|
| `GET` | `/api/rankings` | 公开接口 | `{ published: boolean, people?: Array<{ match, team, id, nickname, carried, prize }>, teams?: Array<{ match, team, carried }>, heartClues?: string[] }` | `results.html` (`results.js`) | `complete-rules.mjs` (`rankings`) + `site.mjs` |
| `GET` | `/review/api/me` | 需登录态 | `{ role, name, ... }` | `review/index.html` (`review/app.js`) | `site.mjs` |
| `GET` | `/review/api/player` | 需 `player` 角色 | `{ assignments, ... }` | `review/index.html` (`review/app.js`) | `site.mjs` |
| `POST` | `/review/api/submit` | Header：`X-SJD-Request: 1`；Body：`{ round, kind, skill, explanation, example }` | `{ ... }` | `review/index.html` (`review/app.js`) | `site.mjs` |
| `GET` | `/review/api/review` | 需 `judge` / `admin` 角色 | 评委待评列表 | `review/index.html` (`review/app.js`) | `site.mjs` |
| `POST` | `/review/api/score` | Header：`X-SJD-Request: 1`；Body：`{ code, decision, base, spirit, comment }` | `{ ... }` | `review/index.html` (`review/app.js`) | `site.mjs` |
| `GET` | `/review/api/admin` | 需 `admin` 角色 | 管理员总览数据 | `review/index.html` (`review/app.js`) | `site.mjs` |
| `POST` | `/review/api/lock` / `gameStart` / `gameSettle` / `gameNext` | Header：`X-SJD-Request: 1`；需 `admin` 角色；Body：`{ round }` / `{}` / `{ match, round }` | `{ ... }` | `review/index.html` (`review/app.js`) | `site.mjs` + `field-actions.mjs` + `complete-rules.mjs` |
| `GET` | `/review/api/results` | 需 `admin` 角色 | 评分结果统计 | `review/index.html` (`review/app.js`) | `site.mjs` |
| `GET` / `POST` | `/review/api/registrations` / `registrationDecision` / `approveRegistrations` / `organizerAddMember` / `cancelContestTeam` | 需 `admin` 角色；POST 需 `X-SJD-Request: 1` | 报名审核、批量通过、主办加人、强制取消队伍 | `review/index.html` (`review/app.js`) | `site.mjs` + `teams-social.mjs` |
| `GET` / `POST` | `/review/api/questionBank` / `saveQuestionBank` / `submissionDetails` / `manualScores` | 需 `admin` 角色；POST 需 `X-SJD-Request: 1` | 题库管理、作品详情与人工补分 | `review/index.html` (`review/app.js`) | `site.mjs` |
| `GET` / `POST` | `/review/api/gameStatus` / `gameMove` / `gameSwitch` / `gameWithdraw` / `gameDrop` / `gameRescue` | 需登录态；POST 需 `X-SJD-Request: 1` | 行动期战局状态、选格移动、拉闸、撤离、丢包撤离、救援 | `review/index.html` (`review/app.js`) | `site.mjs` + `field-actions.mjs` + `complete-rules.mjs` |
| `GET` / `POST` | `/review/api/gameHeartMark` / `gameAppeal` / `gameAppeals` / `gameResolveAppeal` / `gamePublish` | POST 需 `X-SJD-Request: 1` | 非洲之心标记、申诉提交/查阅/裁决、成绩最终公示 | `review/index.html` (`review/app.js`) | `complete-rules.mjs` (`competitionApi`) |
