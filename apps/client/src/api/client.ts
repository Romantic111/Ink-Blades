import { apiRequest } from '@/adapters/http';
import {
  authResponseSchema,
  directMessagesResponseSchema,
  friendsResponseSchema,
  groupMessagesResponseSchema,
  groupsResponseSchema,
  notificationCountSchema,
  okResponseSchema,
  publicChatResponseSchema,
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

  /** 获取指定群聊消息（后台聚合时不带 X-SJD-Request 以免误清未读；打开窗口时带该头触发已读） */
  getGroupMessages(groupId: number, markRead = false) {
    return apiRequest(`/api/groups/messages?id=${encodeURIComponent(String(groupId))}`, {
      method: 'GET',
      schema: groupMessagesResponseSchema,
      headers: markRead ? { 'X-SJD-Request': '1' } : { 'X-SJD-Request': '0' },
    });
  },

  /** 发送群聊消息 */
  sendGroupMessage(groupId: number, body: string) {
    return apiRequest('/api/groups/messages', {
      method: 'POST',
      body: { id: groupId, body },
      schema: okResponseSchema,
    });
  },

  /** 获取好友列表与分组 */
  getFriends() {
    return apiRequest('/api/community/friends', {
      method: 'GET',
      schema: friendsResponseSchema,
    });
  },

  /** 获取好友私聊记录 */
  getDirectMessages(uid: number, markRead = false) {
    const query = `uid=${encodeURIComponent(String(uid))}${markRead ? '&read=1' : ''}`;
    return apiRequest(`/api/community/messages?${query}`, {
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
};
