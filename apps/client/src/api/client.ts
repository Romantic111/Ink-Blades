import { apiRequest } from '@/adapters/http';
import {
  accountSessionsResponseSchema,
  adminOverviewSchema,
  adminPostsResponseSchema,
  adminReportsResponseSchema,
  adminUsersResponseSchema,
  authResponseSchema,
  bindTopicsResponseSchema,
  bookmarkFeedResponseSchema,
  botSettingsResponseSchema,
  type BotSettings,
  cancelRegistrationResponseSchema,
  centerNotificationCountsSchema,
  changePasswordResponseSchema,
  chatAttachmentResponseSchema,
  chatMetaResponseSchema,
  chatPinsResponseSchema,
  chatSearchResponseSchema,
  clientUpdateResponseSchema,
  chatStateResponseSchema,
  columnDetailResponseSchema,
  columnsResponseSchema,
  createColumnResponseSchema,
  createFeedPostResponseSchema,
  createFriendCategoryResponseSchema,
  createGroupResponseSchema,
  designerLeaderboardResponseSchema,
  directMessagesResponseSchema,
  dmSettingsResponseSchema,
  feedCommentsResponseSchema,
  feedResponseSchema,
  feedSearchResponseSchema,
  feedSinglePostResponseSchema,
  followResponseSchema,
  friendsResponseSchema,
  gameStatusResponseSchema,
  generateRecoveryCodeResponseSchema,
  genericOkSchema,
  globalSearchResponseSchema,
  groupDetailResponseSchema,
  groupInvitationsResponseSchema,
  groupMessagesResponseSchema,
  groupsResponseSchema,
  issueResetCodeResponseSchema,
  leaveGroupResponseSchema,
  likeFeedResponseSchema,
  markNotificationsReadResponseSchema,
  mentionsResponseSchema,
  momentsSummaryResponseSchema,
  notificationCenterResponseSchema,
  notificationCountSchema,
  notificationsResponseSchema,
  okResponseSchema,
  plazaMetaResponseSchema,
  plazaDiyMetaResponseSchema,
  plazaTopicsResponseSchema,
  strengthVoteResponseSchema,
  createSkillNoteResponseSchema,
  adoptSkillNoteResponseSchema,
  deleteSkillNoteResponseSchema,
  diyCheckResponseSchema,
  portfolioResponseSchema,
  publicChatResponseSchema,
  rankingsResponseSchema,
  readResponseSchema,
  recallResponseSchema,
  recoverPasswordResponseSchema,
  recoveryCodeStatusSchema,
  recruitmentResponseSchema,
  seasonArchivesResponseSchema,
  seasonsResponseSchema,
  siteAnnouncementsResponseSchema,
  teamPublicationSchema,
  registrationStateSchema,
  reportResponseSchema,
  repostResponseSchema,
  reviewAdminResponseSchema,
  reviewJudgeResponseSchema,
  reviewMeSchema,
  reviewPlayerResponseSchema,
  reviewQuestionBankResponseSchema,
  reviewRegistrationsResponseSchema,
  reviewResultsResponseSchema,
  reviewSubmissionDetailsSchema,
  sendGroupMessageResponseSchema,
  sessionResponseSchema,
  teamActionResponseSchema,
  teamResponseSchema,
  userProfileResponseSchema,
} from './schemas';

export const platformApi = {
  /** 登录（返回 Bearer Token 并兼容 Cookie） */
  login(payload: { qq: string; password: string; remember: boolean }) {
    return apiRequest('/api/platform/login', {
      method: 'POST',
      body: payload,
      schema: authResponseSchema,
      anonymous: true,
      skipUnauthorizedHook: true,
    });
  },

  /** 注册并登录 */
  register(payload: { qq: string; password: string; nickname: string; remember: boolean }) {
    return apiRequest('/api/platform/register', {
      method: 'POST',
      body: payload,
      schema: authResponseSchema,
      anonymous: true,
      skipUnauthorizedHook: true,
    });
  },

  /** 获取当前登录用户信息 */
  getSession() {
    return apiRequest('/api/platform/session', {
      method: 'GET',
      schema: sessionResponseSchema,
      skipUnauthorizedHook: true,
    });
  },

  updateNickname(nickname: string) {
    return apiRequest('/api/platform/nickname', {
      method: 'POST',
      body: { nickname },
      schema: sessionResponseSchema,
    });
  },

  /** 退出登录并吊销服务端会话 */
  logout() {
    return apiRequest('/api/platform/logout', {
      method: 'POST',
      body: {},
      schema: okResponseSchema,
      skipUnauthorizedHook: true,
    });
  },

  /** 获取公共聊天室最近 80 条消息 */
  getPublicChat(before?: number) {
    const query = before === undefined ? '' : `?before=${encodeURIComponent(before)}`;
    return apiRequest(`/api/platform/chat${query}`, {
      method: 'GET',
      schema: publicChatResponseSchema,
    });
  },

  /** 发送公共聊天室消息 */
  sendPublicChat(body: string) {
    return apiRequest('/api/platform/chat', {
      method: 'POST',
      body: { body },
      schema: okResponseSchema,
    });
  },

  /** 获取已加入的群聊列表 */
  getGroups() {
    return apiRequest('/api/groups', {
      method: 'GET',
      schema: groupsResponseSchema,
    });
  },

  /** 创建群聊 */
  createGroup(payload: { name: string; uids: number[] }) {
    return apiRequest('/api/groups', {
      method: 'POST',
      body: payload,
      schema: createGroupResponseSchema,
    });
  },

  /** 获取群聊详情与成员列表 */
  getGroupDetail(groupId: number) {
    return apiRequest(`/api/groups/detail?id=${encodeURIComponent(String(groupId))}`, {
      method: 'GET',
      schema: groupDetailResponseSchema,
    });
  },

  /** 获取待处理群聊邀请 */
  getGroupInvitations() {
    return apiRequest('/api/groups/invitations', {
      method: 'GET',
      schema: groupInvitationsResponseSchema,
    });
  },

  /** 接受或拒绝群聊邀请 */
  respondGroupInvitation(groupId: number, action: 'accept' | 'decline') {
    return apiRequest('/api/groups/invitations', {
      method: 'POST',
      body: { id: groupId, action },
      schema: okResponseSchema,
    });
  },

  /** 邀请好友入群 */
  inviteGroupMembers(groupId: number, uids: number[]) {
    return apiRequest('/api/groups/invite', {
      method: 'POST',
      body: { id: groupId, uids },
      schema: okResponseSchema,
    });
  },

  /** 退群或群主踢人 */
  leaveOrKickGroup(groupId: number, uid?: number) {
    return apiRequest('/api/groups/leave', {
      method: 'POST',
      body: uid !== undefined ? { id: groupId, uid } : { id: groupId },
      schema: leaveGroupResponseSchema,
    });
  },

  /** 更新群设置（个人置顶/免打扰/群昵称/备注，或群主修改群名/公告/全员禁言） */
  updateGroupSettings(payload: {
    id: number;
    alias?: string;
    remark?: string;
    pinned?: boolean;
    muted?: boolean;
    name?: string;
    announcement?: string;
    muteAll?: boolean;
  }) {
    return apiRequest('/api/groups/settings', {
      method: 'POST',
      body: payload,
      schema: okResponseSchema,
    });
  },

  /** 获取指定群聊消息（支持 before 游标分页；后台刷新时不触发已读） */
  getGroupMessages(groupId: number, markRead = false, before?: number) {
    const query = new URLSearchParams({ id: String(groupId) });
    if (before !== undefined) query.set('before', String(before));
    return apiRequest(`/api/groups/messages?${query.toString()}`, {
      method: 'GET',
      schema: groupMessagesResponseSchema,
      headers: markRead && before === undefined ? { 'X-SJD-Request': '1' } : { 'X-SJD-Request': '0' },
    });
  },

  /** 发送群聊消息（返回新建消息 ID） */
  sendGroupMessage(groupId: number, body: string) {
    return apiRequest('/api/groups/messages', {
      method: 'POST',
      body: { id: groupId, body },
      schema: sendGroupMessageResponseSchema,
    });
  },

  /** 获取好友列表与分组 */
  getFriends() {
    return apiRequest('/api/community/friends', {
      method: 'GET',
      schema: friendsResponseSchema,
    });
  },

  /** 获取好友私聊记录（支持 before 游标分页） */
  getDirectMessages(uid: number, markRead = false, before?: number) {
    const query = new URLSearchParams({ uid: String(uid) });
    if (markRead && before === undefined) query.set('read', '1');
    if (before !== undefined) query.set('before', String(before));
    return apiRequest(`/api/community/messages?${query.toString()}`, {
      method: 'GET',
      schema: directMessagesResponseSchema,
    });
  },

  /** 发送私聊消息 */
  sendDirectMessage(uid: number, body: string) {
    return apiRequest('/api/community/messages', {
      method: 'POST',
      body: { uid, body },
      schema: okResponseSchema,
    });
  },

  /** 获取未读通知角标汇总 */
  getNotificationCounts() {
    return apiRequest('/api/feed/notifications?count=1', {
      method: 'GET',
      schema: notificationCountSchema,
    });
  },

  /** 获取阶段 2 会话聚合元信息（私聊摘要、置顶免打扰、未读@提醒、撤回标记） */
  getChatMeta() {
    return apiRequest('/api/chat/meta', {
      method: 'GET',
      schema: chatMetaResponseSchema,
    });
  },

  /** 获取当前会话的撤回集合、已读回执、@高亮状态 */
  getChatState(scope: 'public' | 'group' | 'dm', target?: number | string) {
    const query = new URLSearchParams({ scope });
    if (target !== undefined) query.set('target', String(target));
    return apiRequest(`/api/chat/state?${query.toString()}`, {
      method: 'GET',
      schema: chatStateResponseSchema,
    });
  },

  /** 撤回消息（发送者 2 分钟内，或群主撤回群成员消息） */
  recallMessage(scope: 'public' | 'group' | 'dm', id: number) {
    return apiRequest('/api/chat/recall', {
      method: 'POST',
      body: { scope, id },
      schema: recallResponseSchema,
    });
  },

  /** 上报已读回执并清理当前会话未读 @ 提醒 */
  markChatRead(scope: 'public' | 'group' | 'dm', target?: number, lastMsgId?: number) {
    return apiRequest('/api/chat/read', {
      method: 'POST',
      body: {
        scope,
        ...(target !== undefined ? { target } : {}),
        ...(lastMsgId !== undefined ? { lastMsgId } : {}),
      },
      schema: readResponseSchema,
    });
  },

  /** 更新好友私聊置顶 / 免打扰设置 */
  updateDmSettings(uid: number, settings: { pinned?: boolean; muted?: boolean }) {
    return apiRequest('/api/chat/dm-settings', {
      method: 'POST',
      body: { uid, ...settings },
      schema: dmSettingsResponseSchema,
    });
  },

  /** 绑定发送消息中的 @ 提醒成员 */
  sendMentions(payload: {
    scope: 'public' | 'group';
    target?: number;
    msgId?: number;
    mentionUids: number[];
  }) {
    return apiRequest('/api/chat/mentions', {
      method: 'POST',
      body: payload,
      schema: mentionsResponseSchema,
    });
  },

  /** 上传聊天图片或文件附件（按会话范围隔离读取权限） */
  uploadChatAttachment(payload: {
    scope: 'public' | 'group' | 'dm';
    channelId?: number;
    kind: 'image' | 'file';
    filename: string;
    mime: string;
    contentBase64: string;
  }) {
    return apiRequest('/api/chat/attachments', {
      method: 'POST',
      body: payload,
      schema: chatAttachmentResponseSchema,
    });
  },

  /** 获取动态流（支持 blog/following/friends/bookmarks、排序、搜索、分页） */
  getFeed(options: {
    scope?: 'blog' | 'following' | 'friends' | 'bookmarks' | 'featured';
    sectionId?: number;
    sort?: 'latest' | 'hot';
    q?: string;
    author?: number;
    before?: number;
    offset?: number;
  } = {}) {
    const query = new URLSearchParams();
    query.set('scope', options.scope ?? 'blog');
    if (options.sort) query.set('sort', options.sort);
    if (options.sectionId !== undefined) query.set('section', String(options.sectionId));
    if (options.q) query.set('q', options.q);
    if (options.author !== undefined) query.set('author', String(options.author));
    if (options.before !== undefined) query.set('before', String(options.before));
    if (options.offset !== undefined) query.set('offset', String(options.offset));
    return apiRequest(`/api/feed?${query.toString()}`, {
      method: 'GET',
      schema: feedResponseSchema,
    });
  },

  /** 获取单条动态详情 */
  getFeedPost(postId: number) {
    return apiRequest(`/api/feed/post?id=${encodeURIComponent(String(postId))}`, {
      method: 'GET',
      schema: feedSinglePostResponseSchema,
    });
  },

  /** 发布公开广场 / 好友动态 */
  createFeedPost(payload: {
    scope: 'blog' | 'friends';
    body: string;
    images?: string[];
    columnId?: number;
  }) {
    return apiRequest('/api/feed', {
      method: 'POST',
      body: payload,
      schema: createFeedPostResponseSchema,
    });
  },

  /** 点赞或取消点赞 */
  toggleFeedLike(postId: number, liked: boolean) {
    return apiRequest('/api/feed/like', {
      method: 'POST',
      body: { id: postId, liked },
      schema: likeFeedResponseSchema,
    });
  },

  /** 收藏或取消收藏 */
  toggleFeedBookmark(postId: number, bookmarked: boolean) {
    return apiRequest('/api/feed/bookmark', {
      method: 'POST',
      body: { id: postId, bookmarked },
      schema: bookmarkFeedResponseSchema,
    });
  },

  /** 关注或取关作者 */
  toggleFollow(uid: number, following: boolean) {
    return apiRequest('/api/feed/follow', {
      method: 'POST',
      body: { uid, following },
      schema: followResponseSchema,
    });
  },

  /** 删除自己的动态或评论 */
  removeFeedItem(postId: number, commentId?: number) {
    return apiRequest('/api/feed/remove', {
      method: 'POST',
      body: commentId !== undefined ? { id: postId, commentId } : { id: postId },
      schema: okResponseSchema,
    });
  },

  /** 获取动态评论列表 */
  getComments(postId: number, before?: number) {
    const query = new URLSearchParams({ id: String(postId) });
    if (before !== undefined) query.set('before', String(before));
    return apiRequest(`/api/feed/comments?${query.toString()}`, {
      method: 'GET',
      schema: feedCommentsResponseSchema,
    });
  },

  /** 发表评论或楼中楼回复 */
  createComment(payload: {
    id: number;
    body: string;
    image?: string;
    parentId?: number;
  }) {
    return apiRequest('/api/feed/comments', {
      method: 'POST',
      body: payload,
      schema: okResponseSchema,
    });
  },

  /** 获取专栏列表（全部 / 我的 / 指定作者） */
  getColumns(options: { mine?: boolean; author?: number; q?: string } = {}) {
    const query = new URLSearchParams();
    if (options.mine) query.set('mine', '1');
    if (options.author !== undefined) query.set('author', String(options.author));
    if (options.q) query.set('q', options.q);
    const qs = query.toString();
    return apiRequest(`/api/columns${qs ? '?' + qs : ''}`, {
      method: 'GET',
      schema: columnsResponseSchema,
    });
  },

  /** 获取专栏详情与收录文章目录 */
  getColumnDetail(columnId: number) {
    return apiRequest(`/api/columns/detail?id=${encodeURIComponent(String(columnId))}`, {
      method: 'GET',
      schema: columnDetailResponseSchema,
    });
  },

  /** 创建专栏 */
  createColumn(payload: { title: string; description?: string; cover?: string | null }) {
    return apiRequest('/api/columns', {
      method: 'POST',
      body: payload,
      schema: createColumnResponseSchema,
    });
  },

  /** 编辑专栏 */
  updateColumn(payload: { id: number; title: string; description?: string; cover?: string | null }) {
    return apiRequest('/api/columns/update', {
      method: 'POST',
      body: payload,
      schema: okResponseSchema,
    });
  },

  /** 删除专栏 */
  removeColumn(id: number) {
    return apiRequest('/api/columns/remove', {
      method: 'POST',
      body: { id },
      schema: okResponseSchema,
    });
  },

  /** 专栏收录或移出文章 */
  updateColumnItem(payload: { columnId: number; postId: number; action: 'add' | 'remove' }) {
    return apiRequest('/api/columns/items', {
      method: 'POST',
      body: payload,
      schema: okResponseSchema,
    });
  },

  /** 获取热门话题标签排行 */
  getPlazaTopics(q?: string) {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    return apiRequest(`/api/plaza/topics${qs}`, {
      method: 'GET',
      schema: plazaTopicsResponseSchema,
    });
  },

  /** 按话题查看公开广场动态 */
  getPlazaTopicPosts(options: {
    topic: string;
    sort?: 'latest' | 'hot';
    before?: number;
    offset?: number;
  }) {
    const query = new URLSearchParams({ topic: options.topic });
    if (options.sort) query.set('sort', options.sort);
    if (options.before !== undefined) query.set('before', String(options.before));
    if (options.offset !== undefined) query.set('offset', String(options.offset));
    return apiRequest(`/api/plaza/posts?${query.toString()}`, {
      method: 'GET',
      schema: feedResponseSchema,
    });
  },

  /** 批量获取广场动态的话题、转发与举报状态 */
  getPlazaMeta(ids: number[]) {
    return apiRequest(`/api/plaza/meta?ids=${ids.join(',')}`, {
      method: 'GET',
      schema: plazaMetaResponseSchema,
    });
  },

  /** 绑定公开动态的话题标签 */
  bindPlazaTopics(postId: number, topics: string[]) {
    return apiRequest('/api/plaza/topics/bind', {
      method: 'POST',
      body: { postId, topics },
      schema: bindTopicsResponseSchema,
    });
  },

  /** 转发公开动态 */
  repostPlazaPost(sourcePostId: number, comment?: string) {
    return apiRequest('/api/plaza/repost', {
      method: 'POST',
      body: { sourcePostId, comment },
      schema: repostResponseSchema,
    });
  },

  /** 举报公开动态或评论 */
  reportPlazaContent(payload: {
    targetType: 'post' | 'comment';
    targetId: number;
    reason: string;
    detail?: string;
  }) {
    return apiRequest('/api/plaza/report', {
      method: 'POST',
      body: payload,
      schema: reportResponseSchema,
    });
  },

  /** 批量获取广场动态 DIY 强度快评与技能逐条批注 */
  getPlazaDiyMeta(postIds: number[]) {
    return apiRequest(`/api/plaza/diy-meta?postIds=${postIds.join(',')}`, {
      method: 'GET',
      schema: plazaDiyMetaResponseSchema,
    });
  },

  /** 对广场 DIY 动态投出或取消强度体感 */
  votePostStrength(payload: { postId: number; stance: 'weak' | 'balanced' | 'strong' | 'op' | '' }) {
    return apiRequest('/api/plaza/strength-vote', {
      method: 'POST',
      body: payload,
      schema: strengthVoteResponseSchema,
    });
  },

  /** 对广场 DIY 技能发表逐条批注 */
  addPostSkillNote(payload: { postId: number; skillIndex: number; skillName: string; body: string }) {
    return apiRequest('/api/plaza/skill-note', {
      method: 'POST',
      body: payload,
      schema: createSkillNoteResponseSchema,
    });
  },

  /** 作者采纳技能批注（给予批注者 +15 XP） */
  adoptPostSkillNote(noteId: number) {
    return apiRequest('/api/plaza/skill-note/adopt', {
      method: 'POST',
      body: { noteId },
      schema: adoptSkillNoteResponseSchema,
    });
  },

  /** 删除技能批注 */
  deletePostSkillNote(noteId: number) {
    return apiRequest('/api/plaza/skill-note/delete', {
      method: 'POST',
      body: { noteId },
      schema: deleteSkillNoteResponseSchema,
    });
  },

  /** 武将名与技能名撞名查重 */
  checkDiyDuplicate(terms: string[]) {
    const qs = new URLSearchParams({ terms: terms.join(',') }).toString();
    return apiRequest(`/api/plaza/diy-check?${qs}`, {
      method: 'GET',
      schema: diyCheckResponseSchema,
    });
  },

  /** 获取独立朋友圈双向好友摘要与统计 */
  getMomentsSummary() {
    return apiRequest('/api/moments/summary', {
      method: 'GET',
      schema: momentsSummaryResponseSchema,
    });
  },

  /** 获取独立朋友圈时间线（严格仅好友可见 scope='friends'） */
  getMomentsTimeline(options: { author?: number; q?: string; before?: number } = {}) {
    const query = new URLSearchParams();
    if (options.author !== undefined) query.set('author', String(options.author));
    if (options.q) query.set('q', options.q);
    if (options.before !== undefined) query.set('before', String(options.before));
    const qs = query.toString();
    return apiRequest(`/api/moments/timeline${qs ? '?' + qs : ''}`, {
      method: 'GET',
      schema: feedResponseSchema,
    });
  },

  /** 上传或清空当前账号 PNG 头像 */
  uploadAvatar(avatarBase64: string | null) {
    return apiRequest('/api/platform/avatar', {
      method: 'POST',
      body: { avatar: avatarBase64 },
      schema: okResponseSchema,
    });
  },

  /** 获取指定 UID 用户的社区档案 */
  getUserProfile(uid: number) {
    return apiRequest(`/api/community/profile?uid=${encodeURIComponent(String(uid))}`, {
      method: 'GET',
      schema: userProfileResponseSchema,
    });
  },

  /** 搜索全站用户与公开动态 */
  searchCommunity(q: string) {
    return apiRequest(`/api/feed/search?q=${encodeURIComponent(q)}`, {
      method: 'GET',
      schema: feedSearchResponseSchema,
    });
  },

  /** 好友关系与分组管理 */
  manageFriend(payload: {
    action: 'request' | 'accept' | 'remove' | 'move-category' | 'chat-bot';
    uid: number;
    categoryId?: number | null;
  }) {
    return apiRequest('/api/community/friends', {
      method: 'POST',
      body: payload,
      schema: okResponseSchema,
    });
  },

  createFriendCategory(name: string) {
    return apiRequest('/api/community/friends', {
      method: 'POST',
      body: { action: 'create-category', name },
      schema: createFriendCategoryResponseSchema,
    });
  },

  renameFriendCategory(categoryId: number, name: string) {
    return apiRequest('/api/community/friends', {
      method: 'POST',
      body: { action: 'rename-category', categoryId, name },
      schema: okResponseSchema,
    });
  },

  deleteFriendCategory(categoryId: number) {
    return apiRequest('/api/community/friends', {
      method: 'POST',
      body: { action: 'delete-category', categoryId },
      schema: okResponseSchema,
    });
  },

  /** 获取通知中心列表 */
  getNotifications(category?: 'all' | 'space' | 'friend') {
    const qs = category && category !== 'all' ? `?category=${encodeURIComponent(category)}` : '';
    return apiRequest(`/api/feed/notifications${qs}`, {
      method: 'GET',
      schema: notificationsResponseSchema,
    });
  },

  /** 标记单条、分类或全部通知为已读 */
  markNotificationsRead(payload: { id?: number; category?: 'space' | 'friend' } = {}) {
    return apiRequest('/api/feed/notifications/read', {
      method: 'POST',
      body: payload,
      schema: markNotificationsReadResponseSchema,
    });
  },

  /** 获取当前赛事队伍与收到的入队邀请 */
  getMyTeam() {
    return apiRequest('/api/community/team', {
      method: 'GET',
      schema: teamResponseSchema,
    });
  },

  /** 执行赛事队伍操作（转让队长 / 退队 / 解散 / 移出 / 切换干员 / 邀请 / 匹配 / 应答邀请） */
  teamAction(
    payload:
      | { action: 'transfer'; team: number; uid: number }
      | { action: 'leave' | 'disband'; team: number }
      | { action: 'remove'; uid: number }
      | { action: 'operator'; operator: string }
      | { action: 'invite'; uids: Array<string | number> }
      | { action: 'match' }
      | { action: 'accept'; team: number; operator: string }
      | { action: 'decline'; team: number }
  ) {
    return apiRequest('/api/community/team', {
      method: 'POST',
      body: payload,
      schema: teamActionResponseSchema,
    });
  },
  /** 获取服务端热更新清单与双端安装包版本 */
  getClientUpdate() {
    return apiRequest('/api/client/update', {
      method: 'GET',
      schema: clientUpdateResponseSchema,
    });
  },

  /** 获取当前赛事报名状态 */
  getRegistration() {
    return apiRequest('/api/registration', {
      method: 'GET',
      schema: registrationStateSchema,
    });
  },

  /** 提交或修改赛事报名 */
  saveRegistration(payload: {
    team: '单人' | '双人' | '三人';
    operator: string;
    teamName?: string;
    teammate1?: string;
    teammate2?: string;
    matching: boolean;
  }) {
    return apiRequest('/api/registration', {
      method: 'POST',
      body: payload,
      schema: registrationStateSchema,
    });
  },

  /** 取消赛事报名 */
  cancelRegistration(id: number) {
    return apiRequest('/api/registration', {
      method: 'POST',
      body: { action: 'cancel', id },
      schema: cancelRegistrationResponseSchema,
    });
  },

  getTeamPublication() {
    return apiRequest('/api/community/team-publication', {
      method: 'GET',
      schema: teamPublicationSchema,
    });
  },

  /** 获取组队招募大厅与我的招募状态 */
  getRecruitment() {
    return apiRequest('/api/community/recruitment', {
      method: 'GET',
      schema: recruitmentResponseSchema,
    });
  },

  /** 发布或撤下队伍招募 */
  recruitmentAction(action: 'publish' | 'remove') {
    return apiRequest('/api/community/recruitment', {
      method: 'POST',
      body: { action },
      schema: genericOkSchema,
    });
  },

  /** 获取赛事公开成绩榜 */
  getRankings() {
    return apiRequest('/api/rankings', {
      method: 'GET',
      schema: rankingsResponseSchema,
    });
  },

  /** 获取当前账号在赛事工作台的身份与权限 */
  getReviewMe() {
    return apiRequest('/review/api/me', {
      method: 'GET',
      schema: reviewMeSchema,
    });
  },

  /** 评委获取阅卷作品列表 */
  getReviewJudge() {
    return apiRequest('/review/api/review', {
      method: 'GET',
      schema: reviewJudgeResponseSchema,
    });
  },

  /** 评委提交评分 */
  submitJudgeScore(payload: {
    code: string;
    decision: 'qualified' | 'disqualified';
    base: number;
    spirit: number;
    comment: string;
  }) {
    return apiRequest('/review/api/score', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  /** 选手获取自己的投稿列表 */
  getReviewPlayer() {
    return apiRequest('/review/api/player', {
      method: 'GET',
      schema: reviewPlayerResponseSchema,
    });
  },

  /** 选手确认并提交投稿设计（提交后无法修改） */
  submitPlayerDesign(payload: {
    round: number;
    kind: string;
    prompt?: string;
    generalName: string;
    hp: string;
    title?: string;
    skill: string;
    faq?: string;
    designIdea?: string;
  }) {
    return apiRequest('/review/api/submit', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  /** 获取选手或主办当前战局实时状态 */
  getReviewGameStatus(match?: number) {
    const qs = match !== undefined ? `?match=${encodeURIComponent(String(match))}` : '';
    return apiRequest(`/review/api/gameStatus${qs}`, {
      method: 'GET',
      schema: gameStatusResponseSchema,
    });
  },

  /** 通用 POST 调用 /review/api/* */
  reviewPost<T = Record<string, unknown>>(route: string, body: Record<string, unknown> = {}) {
    return apiRequest(`/review/api/${route}`, {
      method: 'POST',
      body,
      schema: genericOkSchema,
    }) as Promise<T>;
  },

  /** 主办总览数据（选手、轮次、投稿列表） */
  getReviewAdmin() {
    return apiRequest('/review/api/admin', {
      method: 'GET',
      schema: reviewAdminResponseSchema,
    });
  },

  /** 主办获取全部报名名单 */
  getReviewRegistrations() {
    return apiRequest('/review/api/registrations', {
      method: 'GET',
      schema: reviewRegistrationsResponseSchema,
    });
  },

  /** 主办获取单篇投稿详情与各评委打分 */
  getReviewSubmissionDetails(code: string) {
    return apiRequest(`/review/api/submissionDetails?code=${encodeURIComponent(code)}`, {
      method: 'GET',
      schema: reviewSubmissionDetailsSchema,
    });
  },

  /** 主办获取赛事题库与行动报酬设置 */
  getReviewQuestionBank() {
    return apiRequest('/review/api/questionBank', {
      method: 'GET',
      schema: reviewQuestionBankResponseSchema,
    });
  },

  /** 主办导出全部投稿作品明细 */
  getReviewResults() {
    return apiRequest('/review/api/results', {
      method: 'GET',
      schema: reviewResultsResponseSchema,
    });
  },

  /** 主办授予已注册账号评委权限 */
  grantJudge(qq: string) {
    return apiRequest('/api/platform/grant-judge', {
      method: 'POST',
      body: { qq },
      schema: okResponseSchema,
    });
  },

  // -------------------- 平台扩展能力（安全、聊天置顶/检索、通知中心、全局搜索、作品集、多届赛事、管理后台） --------------------

  /** 修改当前账号密码 */
  changePassword(payload: { currentPassword: string; newPassword: string; revokeOthers?: boolean }) {
    return apiRequest('/api/account/password', {
      method: 'POST',
      body: payload,
      schema: changePasswordResponseSchema,
    });
  },

  /** 获取当前账号已登录设备列表 */
  getAccountSessions() {
    return apiRequest('/api/account/sessions', {
      method: 'GET',
      schema: accountSessionsResponseSchema,
    });
  },

  /** 下线指定设备或其他全部设备 */
  revokeAccountSession(payload: { digest?: string; others?: boolean }) {
    return apiRequest('/api/account/sessions/revoke', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  /** 读取当前会话置顶消息 */
  getChatPins(scope: 'public' | 'group' | 'dm', target?: number) {
    const qs = new URLSearchParams({ scope });
    if (target !== undefined) qs.set('target', String(target));
    return apiRequest(`/api/chat/pins?${qs.toString()}`, {
      method: 'GET',
      schema: chatPinsResponseSchema,
    });
  },

  /** 置顶或取消置顶聊天消息 */
  toggleChatPin(payload: { scope: 'public' | 'group' | 'dm'; target?: number; msgId: number; action: 'pin' | 'unpin' }) {
    return apiRequest('/api/chat/pin', {
      method: 'POST',
      body: payload,
      schema: chatPinsResponseSchema,
    });
  },

  /** 会话内消息、图片与文件检索 */
  searchChatHistory(params: { scope: 'public' | 'group' | 'dm'; target?: number; q?: string; kind?: 'all' | 'image' | 'file' }) {
    const qs = new URLSearchParams({ scope: params.scope });
    if (params.target !== undefined) qs.set('target', String(params.target));
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.kind) qs.set('kind', params.kind);
    return apiRequest(`/api/chat/search?${qs.toString()}`, {
      method: 'GET',
      schema: chatSearchResponseSchema,
    });
  },

  /** 获取全站统一互动通知中心 */
  getNotificationCenter(filter: 'all' | 'social' | 'mention' | 'friend' | 'system' = 'all') {
    return apiRequest(`/api/notifications/center?filter=${encodeURIComponent(filter)}`, {
      method: 'GET',
      schema: notificationCenterResponseSchema,
    });
  },

  /** 标记统一通知中心已读 */
  markNotificationCenterRead(payload: {
    category?: 'all' | 'social' | 'mention' | 'friend' | 'system';
    sourceType?: string;
    id?: number;
  }) {
    return apiRequest('/api/notifications/center/read', {
      method: 'POST',
      body: payload,
      schema: notificationCenterResponseSchema.extend({
        ok: okResponseSchema.shape.ok,
        counts: centerNotificationCountsSchema,
      }),
    });
  },

  /** 全站统一搜索（用户 / 帖子 / 专栏 / 聊天 / 作品） */
  globalSearch(params: {
    q?: string;
    type?: 'all' | 'users' | 'posts' | 'columns' | 'chat' | 'works';
    topic?: string;
    faction?: string;
    season?: string;
  }) {
    const qs = new URLSearchParams();
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.type) qs.set('type', params.type);
    if (params.topic) qs.set('topic', params.topic);
    if (params.faction) qs.set('faction', params.faction);
    if (params.season) qs.set('season', params.season);
    return apiRequest(`/api/search?${qs.toString()}`, {
      method: 'GET',
      schema: globalSearchResponseSchema,
    });
  },

  /** 获取个人作品集、荣誉勋章与参赛履历 */
  getPortfolio(uid?: number) {
    const qs = uid !== undefined ? `?uid=${encodeURIComponent(String(uid))}` : '';
    return apiRequest(`/api/portfolio${qs}`, {
      method: 'GET',
      schema: portfolioResponseSchema,
    });
  },

  /** 保存（新增或编辑）DIY 武将作品卡 */
  savePortfolioCard(payload: {
    id?: number;
    title: string;
    generalName: string;
    faction: '魏' | '蜀' | '吴' | '群' | '神' | '晋';
    hp: string;
    skills: string;
    notes?: string;
    tags?: string;
    seasonLabel?: string;
    image?: string | null;
  }) {
    return apiRequest('/api/portfolio/cards', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  /** 删除 DIY 武将作品卡 */
  deletePortfolioCard(id: number) {
    return apiRequest('/api/portfolio/cards/delete', {
      method: 'POST',
      body: { id },
      schema: okResponseSchema,
    });
  },

  /** 获取多届赛事列表 */
  getSeasons() {
    return apiRequest('/api/seasons', {
      method: 'GET',
      schema: seasonsResponseSchema,
    });
  },

  /** 获取指定届次赛事档案馆获奖作品 */
  getSeasonArchives(seasonId: number) {
    return apiRequest(`/api/seasons/${encodeURIComponent(String(seasonId))}/archives`, {
      method: 'GET',
      schema: seasonArchivesResponseSchema,
    });
  },

  /** 获取跨届赛事设计师荣誉榜 */
  getSeasonLeaderboard() {
    return apiRequest('/api/seasons/leaderboard', {
      method: 'GET',
      schema: designerLeaderboardResponseSchema,
    });
  },

  /** 获取全站有效公告 */
  getSiteAnnouncements() {
    return apiRequest('/api/announcements', {
      method: 'GET',
      schema: siteAnnouncementsResponseSchema,
    });
  },

  /** 管理员：数据概览 */
  getBotSettings() {
    return apiRequest('/api/admin/bot/settings', { schema: botSettingsResponseSchema });
  },

  saveBotSettings(body: BotSettings) {
    return apiRequest('/api/admin/bot/settings', { method: 'POST', body, schema: botSettingsResponseSchema });
  },

  getAdminOverview() {
    return apiRequest('/api/admin/overview', {
      method: 'GET',
      schema: adminOverviewSchema,
    });
  },

  /** 管理员：举报工单列表与处理 */
  getAdminReports(status: 'pending' | 'reviewed' | 'dismissed' | 'all' = 'pending') {
    return apiRequest(`/api/admin/reports?status=${encodeURIComponent(status)}`, {
      method: 'GET',
      schema: adminReportsResponseSchema,
    });
  },

  resolveAdminReport(payload: { id: number; action: 'dismiss' | 'reviewed' | 'delete_target' }) {
    return apiRequest('/api/admin/reports/resolve', {
      method: 'POST',
      body: payload,
      schema: okResponseSchema,
    });
  },

  /** 管理员：帖子列表与置顶/加精/删除 */
  getAdminPosts(q = '') {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    return apiRequest(`/api/admin/posts${qs}`, {
      method: 'GET',
      schema: adminPostsResponseSchema,
    });
  },

  saveFeaturedSection(payload: { id?: number; name: string }) {
    return apiRequest('/api/admin/featured-sections', { method: 'POST', body: payload, schema: okResponseSchema });
  },

  moderateAdminPost(payload: { postId: number; action: 'pin' | 'unpin' | 'feature' | 'unfeature' | 'delete'; sectionId?: number | null }) {
    return apiRequest('/api/admin/posts/moderate', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  /** 管理员：用户管控与勋章授勋 */
  getAdminUsers(q = '') {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    return apiRequest(`/api/admin/users${qs}`, {
      method: 'GET',
      schema: adminUsersResponseSchema,
    });
  },

  moderateAdminUser(payload: { uid: number; action: 'mute' | 'unmute' | 'ban' | 'unban'; hours?: number; reason?: string }) {
    return apiRequest('/api/admin/users/moderate', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  /** 版主：任命或撤销平台管理员 */
  setAdminModerator(payload: { uid: number; grant: boolean }) {
    return apiRequest('/api/admin/moderators/set', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  grantAdminMedal(payload: { uid: number; label: string; tier: 'gold' | 'silver' | 'bronze' | 'judge' | 'featured' | 'special'; seasonName?: string; reason?: string; code?: string }) {
    return apiRequest('/api/admin/medals/grant', {
      method: 'POST',
      body: payload,
      schema: okResponseSchema,
    });
  },

  revokeAdminMedal(id: number) {
    return apiRequest('/api/admin/medals/revoke', {
      method: 'POST',
      body: { id },
      schema: okResponseSchema,
    });
  },

  /** 管理员：全站公告管理 */
  getAdminAnnouncements() {
    return apiRequest('/api/admin/announcements', {
      method: 'GET',
      schema: siteAnnouncementsResponseSchema,
    });
  },

  createAdminAnnouncement(payload: { title: string; body: string; level: 'info' | 'warning' | 'contest' }) {
    return apiRequest('/api/admin/announcements', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  toggleAdminAnnouncement(id: number) {
    return apiRequest('/api/admin/announcements/toggle', {
      method: 'POST',
      body: { id },
      schema: genericOkSchema,
    });
  },

  deleteAdminAnnouncement(id: number) {
    return apiRequest('/api/admin/announcements/delete', {
      method: 'POST',
      body: { id },
      schema: okResponseSchema,
    });
  },

  /** 管理员：多届赛事与归档管理 */
  createAdminSeason(payload: { name: string; subtitle?: string; theme?: string; status: 'upcoming' | 'active' | 'archived'; startDate?: string; endDate?: string; championSummary?: string; rulesSummary?: string }) {
    return apiRequest('/api/admin/seasons/create', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  updateAdminSeason(payload: { id: number; name?: string; subtitle?: string; theme?: string; status?: 'upcoming' | 'active' | 'archived'; startDate?: string; endDate?: string; championSummary?: string; rulesSummary?: string }) {
    return apiRequest('/api/admin/seasons/update', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  addAdminArchiveEntry(payload: { seasonId: number; rankLabel?: string; awardTitle?: string; authorName: string; authorUid?: number; workTitle: string; title?: string; hp?: string; faction?: string; summary?: string; skills?: Array<{ name: string; desc: string }>; score?: string }) {
    return apiRequest('/api/admin/seasons/archive-entry', {
      method: 'POST',
      body: payload,
      schema: genericOkSchema,
    });
  },

  updateAdminArchiveEntry(payload: { id: number; rankLabel?: string; awardTitle?: string; authorName?: string; authorUid?: number | null; workTitle?: string; title?: string; hp?: string; faction?: string; summary?: string; skills?: Array<{ name: string; desc: string }>; score?: string }) {
    return apiRequest('/api/admin/seasons/archive-entry/update', {
      method: 'POST',
      body: payload,
      schema: okResponseSchema,
    });
  },

  deleteAdminArchiveEntry(id: number) {
    return apiRequest('/api/admin/seasons/archive-entry/delete', {
      method: 'POST',
      body: { id },
      schema: okResponseSchema,
    });
  },

  /** 获取本人一次性恢复码状态 */
  getRecoveryCodeStatus() {
    return apiRequest('/api/account/recovery-code', {
      method: 'GET',
      schema: recoveryCodeStatusSchema,
    });
  },

  /** 生成或重置本人一次性恢复码 */
  generateRecoveryCode() {
    return apiRequest('/api/account/recovery-code/generate', {
      method: 'POST',
      body: {},
      schema: generateRecoveryCodeResponseSchema,
    });
  },

  /** 无手机/邮箱找回密码：凭恢复码或 15 分钟重置码重设密码 */
  recoverPassword(payload: { qq: string; code: string; newPassword: string }) {
    return apiRequest('/api/account/recover', {
      method: 'POST',
      body: payload,
      schema: recoverPasswordResponseSchema,
      anonymous: true,
      skipUnauthorizedHook: true,
    });
  },

  /** 版主或管理员：为用户签发 15 分钟一次性密码重置码 */
  issueAdminResetCode(uid: number) {
    return apiRequest('/api/admin/users/reset-code', {
      method: 'POST',
      body: { uid },
      schema: issueResetCodeResponseSchema,
    });
  },
};
