import { apiRequest } from '@/adapters/http';
import {
  authResponseSchema,
  chatMetaResponseSchema,
  chatStateResponseSchema,
  createGroupResponseSchema,
  directMessagesResponseSchema,
  dmSettingsResponseSchema,
  friendsResponseSchema,
  groupDetailResponseSchema,
  groupInvitationsResponseSchema,
  groupMessagesResponseSchema,
  groupsResponseSchema,
  leaveGroupResponseSchema,
  mentionsResponseSchema,
  notificationCountSchema,
  okResponseSchema,
  publicChatResponseSchema,
  readResponseSchema,
  recallResponseSchema,
  sendGroupMessageResponseSchema,
  sessionResponseSchema,
} from './schemas';

export const platformApi = {
  /** 登录（返回 Bearer Token 并兼容 Cookie） */
  login(payload: { qq: string; password: string; remember: boolean }) {
    return apiRequest('/api/platform/login', {
      method: 'POST',
      body: payload,
      schema: authResponseSchema,
      skipUnauthorizedHook: true,
    });
  },

  /** 注册并登录 */
  register(payload: { qq: string; password: string; nickname: string; remember: boolean }) {
    return apiRequest('/api/platform/register', {
      method: 'POST',
      body: payload,
      schema: authResponseSchema,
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
  getPublicChat() {
    return apiRequest('/api/platform/chat', {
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
};
