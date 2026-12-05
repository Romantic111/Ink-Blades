import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { platformApi } from '@/api/client';
import type { FriendItem, GroupItem, NotificationCounts } from '@/api/schemas';
import { useAuthStore } from './auth';

export type ConversationType = 'public' | 'group' | 'dm';

export interface ConversationItem {
  key: string;
  type: ConversationType;
  id: number;
  title: string;
  subtitle: string;
  lastPosted: number;
  unread: number;
  pinned: boolean;
  muted: boolean;
  hasAvatar: boolean;
  avatarPath: string | null;
  tag: string;
  memberCount?: number;
}

export interface ChatBubbleMessage {
  id: number;
  sender: string;
  uid?: number;
  hasAvatar: boolean;
  avatarPath: string | null;
  level?: number;
  body: string;
  posted: number;
  mine: boolean;
}

export const useConversationsStore = defineStore('conversations', () => {
  const conversations = ref<ConversationItem[]>([]);
  const activeKey = ref<string | null>(null);
  const messages = ref<ChatBubbleMessage[]>([]);
  const counts = ref<NotificationCounts>({
    unread: 0,
    spaceUnread: 0,
    friendUnread: 0,
    groups: 0,
    invitations: 0,
    direct: 0,
  });
  const loadingList = ref(false);
  const loadingMessages = ref(false);
  const sending = ref(false);
  const listError = ref('');
  const messageError = ref('');

  const activeConversation = computed(
    () => conversations.value.find(item => item.key === activeKey.value) ?? null
  );

  const totalMessageUnread = computed(() =>
    conversations.value.reduce((sum, item) => sum + (item.muted ? 0 : item.unread), 0)
  );

  /** 从真实服务端接口并发拉取：公共聊天室 + 群聊列表 + 好友列表 + 通知未读计数 */
  async function loadConversations(): Promise<void> {
    const auth = useAuthStore();
    if (!auth.user) return;
    loadingList.value = true;
    listError.value = '';
    try {
      const [publicRes, groupsRes, friendsRes, countRes] = await Promise.all([
        platformApi.getPublicChat(),
        platformApi.getGroups(),
        platformApi.getFriends(),
        platformApi.getNotificationCounts(),
      ]);

      const mappedCounts: NotificationCounts = {
        unread: countRes.unread ?? 0,
        spaceUnread: countRes.spaceUnread ?? 0,
        friendUnread: countRes.friendUnread ?? 0,
        groups: countRes.groups ?? 0,
        invitations: countRes.invitations ?? 0,
        direct: countRes.direct ?? 0,
      };
      counts.value = mappedCounts;
      const items: ConversationItem[] = [];

      // 1. 全站公共聊天室（来自 /api/platform/chat）
      const lastPublic = publicRes.messages.at(-1);
      items.push({
        key: 'public:0',
        type: 'public',
        id: 0,
        title: '公共聊天室',
        subtitle: lastPublic ? `${lastPublic.nickname}：${lastPublic.body}` : '全站公共频道 · 点击发言',
        lastPosted: lastPublic?.posted ?? 0,
        unread: 0,
        pinned: true,
        muted: false,
        hasAvatar: false,
        avatarPath: null,
        tag: '大厅',
      });

      // 2. 已加入群聊（来自 /api/groups）
      for (const g of groupsRes.groups as GroupItem[]) {
        items.push({
          key: `group:${g.id}`,
          type: 'group',
          id: g.id,
          title: g.remark ? `${g.remark} (${g.name})` : g.name,
          subtitle: g.lastBody || `${g.memberCount} 人群聊`,
          lastPosted: g.lastPosted ?? g.createdAt,
          unread: g.unread,
          pinned: g.pinned,
          muted: g.muted,
          hasAvatar: g.hasAvatar,
          avatarPath: g.hasAvatar ? `/api/groups/avatar?id=${g.id}` : null,
          tag: '群聊',
          memberCount: g.memberCount,
        });
      }

      // 3. 双向好友私聊（来自 /api/community/friends 中 accepted=true）
      for (const f of friendsRes.friends as FriendItem[]) {
        if (!f.accepted) continue;
        items.push({
          key: `dm:${f.uid}`,
          type: 'dm',
          id: f.uid,
          title: f.nickname,
          subtitle: `UID ${f.uid} · Lv${f.level}`,
          lastPosted: 0,
          unread: f.unread,
          pinned: false,
          muted: false,
          hasAvatar: f.hasAvatar,
          avatarPath: f.hasAvatar ? `/api/platform/avatar/${f.uid}` : null,
          tag: '好友',
        });
      }

      // 排序：公共大厅置顶 -> 群置顶 -> 最新消息时间倒序
      items.sort((a, b) => {
        if (a.type === 'public') return -1;
        if (b.type === 'public') return 1;
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.lastPosted - a.lastPosted;
      });

      conversations.value = items;
    } catch (error) {
      listError.value = error instanceof Error ? error.message : '加载会话列表失败。';
    } finally {
      loadingList.value = false;
    }
  }

  /** 选中会话并从服务端拉取该会话真实消息记录 */
  async function selectConversation(key: string): Promise<void> {
    activeKey.value = key;
    await loadActiveMessages();
  }

  async function loadActiveMessages(): Promise<void> {
    const auth = useAuthStore();
    const conv = activeConversation.value;
    if (!conv || !auth.user) return;
    loadingMessages.value = true;
    messageError.value = '';
    try {
      if (conv.type === 'public') {
        const res = await platformApi.getPublicChat();
        messages.value = res.messages.map(m => ({
          id: m.id,
          sender: m.nickname,
          uid: m.uid,
          hasAvatar: Boolean(m.hasAvatar),
          avatarPath: m.hasAvatar ? `/api/platform/avatar/${m.uid}` : null,
          level: m.level,
          body: m.body,
          posted: m.posted,
          mine: m.uid === auth.user?.uid,
        }));
      } else if (conv.type === 'group') {
        const res = await platformApi.getGroupMessages(conv.id, true);
        messages.value = res.messages.map(m => ({
          id: m.id,
          sender: m.senderAlias || m.nickname,
          uid: m.uid,
          hasAvatar: Boolean(m.hasAvatar),
          avatarPath: m.hasAvatar ? `/api/platform/avatar/${m.uid}` : null,
          level: m.level,
          body: m.body,
          posted: m.posted,
          mine: Boolean(m.mine),
        }));
        conv.unread = 0;
      } else {
        const res = await platformApi.getDirectMessages(conv.id, true);
        messages.value = res.messages.map(m => ({
          id: m.id,
          sender: m.mine ? auth.user!.nickname : conv.title,
          uid: m.mine ? auth.user!.uid : conv.id,
          hasAvatar: m.mine ? auth.user!.hasAvatar : conv.hasAvatar,
          avatarPath: m.mine
            ? (auth.user!.hasAvatar ? `/api/platform/avatar/${auth.user!.uid}` : null)
            : conv.avatarPath,
          level: m.mine ? auth.user!.level : undefined,
          body: m.body,
          posted: m.posted,
          mine: Boolean(m.mine),
        }));
        conv.unread = 0;
      }
    } catch (error) {
      messageError.value = error instanceof Error ? error.message : '加载消息记录失败。';
      messages.value = [];
    } finally {
      loadingMessages.value = false;
    }
  }

  /** 发送消息到当前选中的真实会话 */
  async function sendToActive(text: string): Promise<void> {
    const conv = activeConversation.value;
    const body = text.trim();
    if (!conv || !body) return;
    sending.value = true;
    messageError.value = '';
    try {
      if (conv.type === 'public') {
        await platformApi.sendPublicChat(body);
      } else if (conv.type === 'group') {
        await platformApi.sendGroupMessage(conv.id, body);
      } else {
        await platformApi.sendDirectMessage(conv.id, body);
      }
      await Promise.all([loadActiveMessages(), loadConversations()]);
    } catch (error) {
      messageError.value = error instanceof Error ? error.message : '发送消息失败。';
      throw error;
    } finally {
      sending.value = false;
    }
  }

  function reset(): void {
    conversations.value = [];
    activeKey.value = null;
    messages.value = [];
    listError.value = '';
    messageError.value = '';
  }

  return {
    conversations,
    activeKey,
    activeConversation,
    messages,
    counts,
    totalMessageUnread,
    loadingList,
    loadingMessages,
    sending,
    listError,
    messageError,
    loadConversations,
    selectConversation,
    loadActiveMessages,
    sendToActive,
    reset,
  };
});
