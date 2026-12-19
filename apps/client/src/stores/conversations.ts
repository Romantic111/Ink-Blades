import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { isDesktopTauri } from '@/adapters/desktop';
import { readChatSnapshot, writeChatSnapshot } from '@/adapters/chatCache';
import { platformApi } from '@/api/client';
import type {
  ChatMetaResponse,
  ChatPinItem,
  ChatStateResponse,
  FriendItem,
  GroupDetail,
  GroupInvitation,
  GroupItem,
  GroupMember,
  GroupReader,
  NotificationCounts,
} from '@/api/schemas';
import { compressImageToJpeg } from '@/utils/imageCompress';
import { useAuthStore } from './auth';
import { useDesktopStore } from './desktop';

export type ConversationType = 'public' | 'group' | 'dm';

const RECALL_LIMIT_MS = 120_000;
const RECALLED_TEXT = '[已撤回]';
const QUOTE_LINE_RE = /^\[\[quote:(\d+)\|([^|\]]+)\|([^\]]*|\[消息\])\]\]\r?\n?([\s\S]*)$/;

export interface ParsedQuoteInfo {
  id: number;
  sender: string;
  snippet: string;
}

/** 解析聊天消息前部的 [[quote:id|sender|snippet]] 引用标记 */
export function parseQuotePrefix(rawBody: string): { quote: ParsedQuoteInfo | null; body: string } {
  const m = rawBody.match(QUOTE_LINE_RE);
  if (!m) return { quote: null, body: rawBody };
  return {
    quote: {
      id: Number(m[1]),
      sender: m[2],
      snippet: m[3] || '[消息]',
    },
    body: m[4] ?? '',
  };
}

/** 构造聊天消息引用前缀 */
export function formatQuotePrefix(msgId: number, sender: string, rawBody: string): string {
  const safeSender = sender.replace(/[|\[\]\r\n]/g, ' ').trim().slice(0, 24) || '成员';
  const cleanSnippet = summarizeChatBody(rawBody).replace(/[|\[\]\r\n]/g, ' ').trim().slice(0, 56) || '[消息]';
  return `[[quote:${msgId}|${safeSender}|${cleanSnippet}]]`;
}

/** 将聊天附件与引用占位符转换为列表摘要与通知可读文案 */
const faces: Record<string,string> = {赞同:'👍',疑惑:'🧐',惊喜:'🤩',无语:'😶',加油:'💪'};
export function inlineFaces(text:string) {
  return text.replace(/[ \t\r\n]*【贴纸：(赞同|疑惑|惊喜|无语|加油)】/g, (_, name:string) => faces[name]);
}

export function summarizeChatBody(raw: string): string {
  if (!raw) return '';
  const { quote, body } = parseQuotePrefix(raw);
  const cleanBody = inlineFaces(body)
    .replace(/\[\[img:(\d+):([^\]]+)\]\]/g, '[图片]')
    .replace(/\[\[file:(\d+):([^\]:]+):(\d+)\]\]/g, (_m, _id, name) => `[文件] ${name}`)
    .replace(/\s+/g, ' ')
    .trim();
  if (quote) {
    return cleanBody ? `回复 ${quote.sender}：${cleanBody}` : `回复 ${quote.sender}：${quote.snippet}`;
  }
  return cleanBody;
}

export interface ConversationItem {
  key: string;
  type: ConversationType;
  id: number;
  title: string;
  subtitle: string;
  lastPosted: number;
  unread: number;
  unreadMentions: number;
  pinned: boolean;
  muted: boolean;
  hasAvatar: boolean;
  avatarPath: string | null;
  tag: string;
  memberCount?: number;
  isOwner?: boolean;
  muteAll?: boolean;
  groupNo?: number | null;
  announcement?: string;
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
  recalled: boolean;
  mentionsMe: boolean;
  receiptLabel: string;
  readByNames: string[];
}

interface ConversationSnapshot {
  conversations: ConversationItem[];
  activeKey: string | null;
  messages: Array<[string, ChatBubbleMessage[]]>;
}

const CACHED_CONVERSATIONS = 100;
const CACHED_THREADS = 8;
const CACHED_MESSAGES = 30;

export interface MentionCandidate {
  uid: number;
  nickname: string;
  alias?: string;
  hasAvatar: boolean;
}

export const useConversationsStore = defineStore('conversations', () => {
  const conversations = ref<ConversationItem[]>([]);
  const invitations = ref<GroupInvitation[]>([]);
  const acceptedFriends = ref<FriendItem[]>([]);
  const activeKey = ref<string | null>(null);
  const messages = ref<ChatBubbleMessage[]>([]);
  const activeGroupDetail = ref<GroupDetail | null>(null);
  const activeGroupMembers = ref<GroupMember[]>([]);
  const activePins = ref<ChatPinItem[]>([]);
  const pinBusy = ref(false);
  const lastState = ref<ChatStateResponse | null>(null);
  const counts = ref<NotificationCounts>({
    unread: 0,
    spaceUnread: 0,
    friendUnread: 0,
    groups: 0,
    invitations: 0,
    direct: 0,
  });

  const hasMoreOlder = ref(false);
  const loadingOlder = ref(false);
  const loadingList = ref(false);
  const loadingMessages = ref(false);
  const sending = ref(false);
  const listError = ref('');
  const messageError = ref('');

  let pollTimer: number | null = null;
  let pollInFlight = false;
  let visibilityBound = false;
  let snapshotKey: string | null = null;
  let lastSnapshot = '';
  let displayingCachedMessages = false;
  const cachedMessages = new Map<string, ChatBubbleMessage[]>();

  async function restoreSnapshot(): Promise<void> {
    const auth = useAuthStore();
    const sessionToken = auth.token;
    const user = auth.user;
    if (!user || !sessionToken) return;
    const key = `ink-blades-chat-v1:${auth.serverUrl}:${user.uid}`;
    if (snapshotKey === key) return;
    const raw = await readChatSnapshot(key);
    if (auth.token !== sessionToken || auth.user?.uid !== user.uid) return;
    snapshotKey = key;
    if (!raw) return;
    try {
      const snapshot = JSON.parse(raw) as ConversationSnapshot;
      if (!Array.isArray(snapshot.conversations) || !Array.isArray(snapshot.messages)) return;
      const threads = new Map(snapshot.messages);
      for (const [threadKey, list] of threads) {
        if (Array.isArray(list)) cachedMessages.set(threadKey, list);
      }
      conversations.value = snapshot.conversations;
      activeKey.value = conversations.value.find((item) => item.key === snapshot.activeKey)?.key
        ?? conversations.value[0]?.key ?? null;
      showCachedMessages(activeKey.value);
      lastSnapshot = raw;
    } catch {
      // 缓存不可读时由在线请求重新填充。
    }
  }

  function showCachedMessages(key: string | null): void {
    messages.value = (key && cachedMessages.get(key)) || [];
    displayingCachedMessages = messages.value.length > 0;
  }

  function saveSnapshot(): void {
    if (!snapshotKey || !useAuthStore().user) return;
    const recent = conversations.value.slice(0, CACHED_CONVERSATIONS);
    const active = activeConversation.value;
    if (active && !recent.includes(active)) recent[recent.length - 1] = active;
    const snapshot: ConversationSnapshot = {
      conversations: recent,
      activeKey: activeKey.value,
      messages: [...cachedMessages].filter(([key]) => recent.some((item) => item.key === key)),
    };
    const json = JSON.stringify(snapshot);
    if (json === lastSnapshot) return;
    lastSnapshot = json;
    const key = snapshotKey;
    void writeChatSnapshot(key, json).catch(() => {
      if (snapshotKey === key && lastSnapshot === json) lastSnapshot = '';
    });
  }

  function cacheActiveMessages(key: string): void {
    if (!snapshotKey) return;
    cachedMessages.delete(key);
    cachedMessages.set(key, messages.value.slice(-CACHED_MESSAGES));
    if (cachedMessages.size > CACHED_THREADS) {
      const oldest = cachedMessages.keys().next();
      if (!oldest.done) cachedMessages.delete(oldest.value);
    }
    saveSnapshot();
  }

  const activeConversation = computed(
    () => conversations.value.find((item) => item.key === activeKey.value) ?? null
  );

  const totalMessageUnread = computed(() =>
    conversations.value.reduce((sum, item) => sum + (item.muted ? 0 : item.unread), 0)
  );

  /** 当前会话可用的 @ 候选人列表（群聊取群成员，公共聊天室取最近发言人） */
  const mentionCandidates = computed<MentionCandidate[]>(() => {
    const auth = useAuthStore();
    const myUid = auth.user?.uid;
    const conv = activeConversation.value;
    if (!conv || conv.type === 'dm') return [];

    if (conv.type === 'group') {
      return activeGroupMembers.value
        .filter((m) => m.uid !== myUid)
        .map((m) => ({
          uid: m.uid,
          nickname: m.nickname,
          alias: m.alias || undefined,
          hasAvatar: m.hasAvatar,
        }));
    }

    const seen = new Map<number, MentionCandidate>();
    for (let i = messages.value.length - 1; i >= 0; i -= 1) {
      const msg = messages.value[i];
      if (!msg.uid || msg.uid === myUid || seen.has(msg.uid)) continue;
      seen.set(msg.uid, {
        uid: msg.uid,
        nickname: msg.sender,
        hasAvatar: msg.hasAvatar,
      });
    }
    return [...seen.values()];
  });

  function computeReceipt(
    conv: ConversationItem,
    msgId: number,
    mine: boolean,
    recalled: boolean,
    state: ChatStateResponse | null
  ): { receiptLabel: string; readByNames: string[] } {
    if (!mine || recalled || !state || conv.type === 'public') {
      return { receiptLabel: '', readByNames: [] };
    }
    if (conv.type === 'dm') {
      const peerLastReadId = state.receipts.peerLastReadId ?? 0;
      return {
        receiptLabel: peerLastReadId >= msgId ? '已读' : '未读',
        readByNames: [],
      };
    }
    const readers: GroupReader[] = state.receipts.readers ?? [];
    const readReaders = readers.filter((r) => r.lastReadId >= msgId);
    if (!readReaders.length) {
      return { receiptLabel: '未读', readByNames: [] };
    }
    const otherTotal = Math.max(1, (conv.memberCount ?? 1) - 1);
    const label = readReaders.length >= otherTotal ? '全部已读' : `${readReaders.length}人已读`;
    return {
      receiptLabel: label,
      readByNames: readReaders.map((r) => r.nickname),
    };
  }

  function applyStateToMessages(
    rawList: Array<{
      id: number;
      sender: string;
      uid?: number;
      hasAvatar: boolean;
      avatarPath: string | null;
      level?: number;
      body: string;
      posted: number;
      mine: boolean;
      recalled?: boolean;
    }>,
    conv: ConversationItem,
    state: ChatStateResponse | null
  ): ChatBubbleMessage[] {
    const recalledSet = new Set(state?.recalledIds ?? []);
    const mentionSet = new Set(state?.unreadMentionIds ?? []);
    return rawList.map((m) => {
      const recalled = Boolean(m.recalled || recalledSet.has(m.id));
      const { receiptLabel, readByNames } = computeReceipt(conv, m.id, m.mine, recalled, state);
      return {
        ...m,
        body: recalled ? RECALLED_TEXT : m.body,
        recalled,
        mentionsMe: !recalled && mentionSet.has(m.id),
        receiptLabel,
        readByNames,
      };
    });
  }

  function canRecallMessage(msg: ChatBubbleMessage): boolean {
    if (msg.recalled) return false;
    const conv = activeConversation.value;
    if (!conv) return false;
    if (conv.type === 'group' && conv.isOwner) return true;
    if (!msg.mine) return false;
    return Date.now() - msg.posted <= RECALL_LIMIT_MS;
  }

  /** 从真实服务端接口并发拉取：公共聊天室 + 群聊 + 好友 + 群邀请 + 消息增强元信息 */
  async function loadConversations(options: { silent?: boolean } = {}): Promise<void> {
    const auth = useAuthStore();
    if (!auth.user) return;
    const sessionToken = auth.token;
    if (!options.silent) loadingList.value = true;
    listError.value = '';
    try {
      const [publicRes, groupsRes, friendsRes, countRes, inviteRes, metaRes] = await Promise.all([
        platformApi.getPublicChat(),
        platformApi.getGroups(),
        platformApi.getFriends(),
        platformApi.getNotificationCounts(),
        platformApi.getGroupInvitations(),
        platformApi.getChatMeta(),
      ]);
      if (!auth.user || auth.token !== sessionToken) return;

      const meta: ChatMetaResponse = metaRes;
      invitations.value = inviteRes.invitations;
      acceptedFriends.value = friendsRes.friends.filter((f) => f.accepted);

      counts.value = {
        unread: countRes.unread ?? 0,
        spaceUnread: countRes.spaceUnread ?? 0,
        friendUnread: countRes.friendUnread ?? 0,
        groups: countRes.groups ?? 0,
        invitations: countRes.invitations ?? 0,
        direct: countRes.direct ?? 0,
      };

      const items: ConversationItem[] = [];

      // 1. 全站公共聊天室
      const lastPublic = publicRes.messages.at(-1);
      const pubPreview = meta.publicMeta.lastRecalled ? RECALLED_TEXT : summarizeChatBody(lastPublic?.body ?? '');
      items.push({
        key: 'public:0',
        type: 'public',
        id: 0,
        title: '公共聊天室',
        subtitle: lastPublic ? `${lastPublic.nickname}：${pubPreview}` : '大家都在这聊天，进来看看',
        lastPosted: lastPublic?.posted ?? 0,
        unread: 0,
        unreadMentions: meta.publicMeta.unreadMentions ?? 0,
        pinned: true,
        muted: false,
        hasAvatar: false,
        avatarPath: null,
        tag: '大厅',
      });

      // 2. 已加入群聊
      for (const g of groupsRes.groups as GroupItem[]) {
        const gMeta = meta.groupMeta[String(g.id)];
        const lastBodyText = gMeta?.lastRecalled ? RECALLED_TEXT : summarizeChatBody(g.lastBody ?? '');
        items.push({
          key: `group:${g.id}`,
          type: 'group',
          id: g.id,
          title: g.remark ? `${g.remark} (${g.name})` : g.name,
          subtitle: lastBodyText || `${g.memberCount} 人群聊`,
          lastPosted: g.lastPosted ?? g.createdAt,
          unread: g.unread,
          unreadMentions: gMeta?.unreadMentions ?? 0,
          pinned: g.pinned,
          muted: g.muted,
          hasAvatar: g.hasAvatar,
          avatarPath: g.hasAvatar ? `/api/groups/avatar?id=${g.id}` : null,
          tag: '群聊',
          memberCount: g.memberCount,
          isOwner: g.isOwner,
          muteAll: Boolean(g.muteAll),
          groupNo: g.groupNo ?? null,
          announcement: g.announcement,
        });
      }

      // 3. 双向好友私聊
      for (const f of acceptedFriends.value) {
        const dMeta = meta.dmMeta[String(f.uid)];
        const dmPreview = dMeta?.lastBody ? summarizeChatBody(dMeta.lastBody) : '';
        items.push({
          key: `dm:${f.uid}`,
          type: 'dm',
          id: f.uid,
          title: f.nickname,
          subtitle: dmPreview || (f.uid===9178 ? '直接发文字聊天，无需 @' : `UID ${f.uid} · Lv${f.level}`),
          lastPosted: dMeta?.lastPosted ?? 0,
          unread: f.unread,
          unreadMentions: 0,
          pinned: dMeta?.pinned ?? false,
          muted: dMeta?.muted ?? false,
          hasAvatar: f.hasAvatar,
          avatarPath: f.hasAvatar ? `/api/platform/avatar/${f.uid}` : null,
          tag: f.uid===9178 ? 'AI' : '好友',
        });
      }

      // 排序：公共大厅固定首行 -> 置顶 -> 最近活跃时间倒序
      items.sort((a, b) => {
        if (a.type === 'public') return -1;
        if (b.type === 'public') return 1;
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.lastPosted - a.lastPosted;
      });

      const prevUnreadByKey = new Map(conversations.value.map((c) => [c.key, c.unread]));
      conversations.value = items;
      const available = new Set(items.map((item) => item.key));
      for (const key of cachedMessages.keys()) {
        if (!available.has(key)) cachedMessages.delete(key);
      }
      if (activeKey.value && !available.has(activeKey.value) && snapshotKey) {
        activeKey.value = null;
        showCachedMessages(null);
        hasMoreOlder.value = false;
        lastState.value = null;
      }
      saveSnapshot();

      if (options.silent && prevUnreadByKey.size > 0) {
        const desktop = useDesktopStore();
        const isHidden = typeof document !== 'undefined' && document.visibilityState !== 'visible';
        for (const item of items) {
          if (item.muted) continue;
          const prev = prevUnreadByKey.get(item.key) ?? 0;
          if (item.unread > prev && (isHidden || item.key !== activeKey.value)) {
            void desktop.notifyIncomingMessage(
              item.key,
              item.title,
              item.subtitle || `收到 ${item.unread} 条新消息`,
              item.type,
            );
            break;
          }
        }
      }
    } catch (error) {
      if (!options.silent) {
        listError.value = error instanceof Error ? error.message : '加载会话列表失败。';
      }
    } finally {
      if (!options.silent) loadingList.value = false;
    }
  }

  async function loadGroupDetail(groupId: number): Promise<void> {
    try {
      const detail = await platformApi.getGroupDetail(groupId);
      activeGroupDetail.value = detail.group;
      activeGroupMembers.value = detail.members;
    } catch {
      activeGroupDetail.value = null;
      activeGroupMembers.value = [];
    }
  }

  const pinnedMsgIdSet = computed(() => new Set(activePins.value.map((p) => p.msgId)));

  /** 拉取当前会话的置顶消息列表 */
  async function loadActivePins(): Promise<void> {
    const conv = activeConversation.value;
    if (!conv) {
      activePins.value = [];
      return;
    }
    const reqKey = conv.key;
    try {
      const res = await platformApi.getChatPins(conv.type, conv.type === 'public' ? undefined : conv.id);
      if (activeKey.value === reqKey) {
        activePins.value = res.pins;
      }
    } catch {
      if (activeKey.value === reqKey) activePins.value = [];
    }
  }

  /** 置顶或取消置顶当前会话中的一条消息 */
  async function togglePinMessage(msgId: number): Promise<void> {
    const conv = activeConversation.value;
    if (!conv || pinBusy.value) return;
    pinBusy.value = true;
    const isPinned = pinnedMsgIdSet.value.has(msgId);
    try {
      const res = await platformApi.toggleChatPin({
        scope: conv.type,
        ...(conv.type === 'public' ? {} : { target: conv.id }),
        msgId,
        action: isPinned ? 'unpin' : 'pin',
      });
      activePins.value = res.pins;
    } catch (error) {
      messageError.value = error instanceof Error ? error.message : '操作置顶消息失败。';
    } finally {
      pinBusy.value = false;
    }
  }

  /** 选中会话并从服务端拉取最新消息、撤回集合与已读回执 */
  async function selectConversation(key: string): Promise<void> {
    const switching = activeKey.value !== key;
    activeKey.value = key;
    if (switching) {
      showCachedMessages(key);
      hasMoreOlder.value = false;
      lastState.value = null;
      activeGroupDetail.value = null;
      activeGroupMembers.value = [];
      activePins.value = [];
    }
    saveSnapshot();
    await Promise.all([loadActiveMessages({ markRead: true }), loadActivePins()]);
    const conv = activeConversation.value;
    if (conv?.type === 'group') {
      await loadGroupDetail(conv.id);
    }
  }

  async function loadActiveMessages(
    options: { silent?: boolean; markRead?: boolean } = {}
  ): Promise<void> {
    const auth = useAuthStore();
    const conv = activeConversation.value;
    if (!conv || !auth.user) return;
    const sessionToken = auth.token;
    if (!options.silent && !displayingCachedMessages) loadingMessages.value = true;
    messageError.value = '';
    const requestKey = conv.key;

    try {
      let rawMessages: Array<{
        id: number;
        sender: string;
        uid?: number;
        hasAvatar: boolean;
        avatarPath: string | null;
        level?: number;
        body: string;
        posted: number;
        mine: boolean;
      }> = [];
      let latestHasMore = false;

      if (conv.type === 'public') {
        const [chatRes, stateRes] = await Promise.all([
          platformApi.getPublicChat(),
          platformApi.getChatState('public'),
        ]);
        if (activeKey.value !== requestKey || auth.token !== sessionToken) return;
        lastState.value = stateRes;
        latestHasMore = chatRes.hasMore;
        rawMessages = chatRes.messages.map((m) => ({
          id: m.id,
          sender: m.nickname,
          uid: m.uid,
          hasAvatar: Boolean(m.hasAvatar),
          avatarPath: m.hasAvatar ? `/api/platform/avatar/${m.uid}` : null,
          level: m.level,
          body: m.body,
          recalled: m.recalled,
          posted: m.posted,
          mine: Number(m.uid) === Number(auth.user?.uid),
        }));
        if (options.markRead || (stateRes.unreadMentionIds.length > 0 && document.visibilityState === 'visible')) {
          const lastId = rawMessages.at(-1)?.id;
          if (lastId) {
            await platformApi.markChatRead('public', undefined, lastId).catch(() => {});
            conv.unreadMentions = 0;
          }
        }
      } else if (conv.type === 'group') {
        const shouldMarkRead = Boolean(options.markRead);
        const [chatRes, stateRes] = await Promise.all([
          platformApi.getGroupMessages(conv.id, shouldMarkRead),
          platformApi.getChatState('group', conv.id),
        ]);
        if (activeKey.value !== requestKey || auth.token !== sessionToken) return;
        lastState.value = stateRes;
        latestHasMore = Boolean(chatRes.hasMore);
        rawMessages = chatRes.messages.map((m) => ({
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
        const newestId = rawMessages.at(-1)?.id ?? 0;
        const hasNewInWindow =
          newestId > 0 && (!messages.value.length || newestId > (messages.value.at(-1)?.id ?? 0));
        if ((shouldMarkRead || hasNewInWindow) && newestId > 0) {
          await platformApi.markChatRead('group', conv.id, newestId).catch(() => {});
          conv.unread = 0;
          conv.unreadMentions = 0;
        }
      } else {
        const shouldMarkRead = Boolean(options.markRead);
        const [chatRes, stateRes] = await Promise.all([
          platformApi.getDirectMessages(conv.id, shouldMarkRead),
          platformApi.getChatState('dm', conv.id),
        ]);
        if (activeKey.value !== requestKey || auth.token !== sessionToken) return;
        lastState.value = stateRes;
        latestHasMore = chatRes.messages.length >= 100;
        rawMessages = chatRes.messages.map((m) => ({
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
        const newestId = rawMessages.at(-1)?.id ?? 0;
        const hasNewInWindow =
          newestId > 0 && (!messages.value.length || newestId > (messages.value.at(-1)?.id ?? 0));
        if ((shouldMarkRead || hasNewInWindow) && newestId > 0) {
          await platformApi.markChatRead('dm', conv.id, newestId).catch(() => {});
          conv.unread = 0;
        }
      }

      // 若已向上翻页加载过历史消息，则保留更早的消息并融合最新窗口，避免轮询丢失历史滚动位置
      const firstNewId = rawMessages[0]?.id ?? Number.MAX_SAFE_INTEGER;
      if (!auth.user || auth.token !== sessionToken || activeKey.value !== requestKey) return;
      const olderPreserved = displayingCachedMessages ? [] : messages.value.filter((old) => old.id < firstNewId);
      const mergedRaw = [
        ...olderPreserved.map((old) => ({
          id: old.id,
          sender: old.sender,
          uid: old.uid,
          hasAvatar: old.hasAvatar,
          avatarPath: old.avatarPath,
          level: old.level,
          body: old.body,
          posted: old.posted,
          mine: old.mine,
          recalled: old.recalled,
        })),
        ...rawMessages,
      ];

      if (!olderPreserved.length) {
        hasMoreOlder.value = latestHasMore;
      }
      messages.value = applyStateToMessages(mergedRaw, conv, lastState.value);
      displayingCachedMessages = false;
      cacheActiveMessages(requestKey);
    } catch (error) {
      if (!options.silent) {
        messageError.value = error instanceof Error ? error.message : '加载消息记录失败。';
      }
    } finally {
      if (!options.silent) loadingMessages.value = false;
    }
  }

  /** 游标向上加载更早历史消息 */
  async function loadOlderMessages(): Promise<number> {
    const auth = useAuthStore();
    const conv = activeConversation.value;
    if (!conv || !auth.user || !hasMoreOlder.value || loadingOlder.value || !messages.value.length) {
      return 0;
    }
    const oldestId = messages.value[0].id;
    const sessionToken = auth.token;
    loadingOlder.value = true;
    const requestKey = conv.key;

    try {
      let olderRaw: Array<{
        id: number;
        sender: string;
        uid?: number;
        hasAvatar: boolean;
        avatarPath: string | null;
        level?: number;
        body: string;
        posted: number;
        mine: boolean;
      }> = [];

      if (conv.type === 'public') {
        const res = await platformApi.getPublicChat(oldestId);
        if (activeKey.value !== requestKey || auth.token !== sessionToken) return 0;
        hasMoreOlder.value = res.hasMore;
        olderRaw = res.messages.map((m) => ({
          id: m.id,
          sender: m.nickname,
          uid: m.uid,
          hasAvatar: m.hasAvatar,
          avatarPath: m.hasAvatar ? `/api/platform/avatar/${m.uid}` : null,
          level: m.level,
          body: m.body,
          recalled: m.recalled,
          posted: m.posted,
          mine: m.uid === auth.user?.uid,
        }));
      } else if (conv.type === 'group') {
        const res = await platformApi.getGroupMessages(conv.id, false, oldestId);
        if (activeKey.value !== requestKey || auth.token !== sessionToken) return 0;
        hasMoreOlder.value = Boolean(res.hasMore);
        olderRaw = res.messages.map((m) => ({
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
      } else if (conv.type === 'dm') {
        const res = await platformApi.getDirectMessages(conv.id, false, oldestId);
        if (activeKey.value !== requestKey || auth.token !== sessionToken) return 0;
        hasMoreOlder.value = res.messages.length >= 100;
        olderRaw = res.messages.map((m) => ({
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
      }

      const existingIds = new Set(messages.value.map((m) => m.id));
      const uniqueOlder = olderRaw.filter((m) => !existingIds.has(m.id));
      if (!uniqueOlder.length) {
        hasMoreOlder.value = false;
        return 0;
      }
      const mappedOlder = applyStateToMessages(uniqueOlder, conv, lastState.value);
      messages.value = [...mappedOlder, ...messages.value];
      return mappedOlder.length;
    } finally {
      loadingOlder.value = false;
    }
  }

  /** 发送消息并附带 @ 提醒 */
  async function sendToActive(text: string, mentionUids: number[] = []): Promise<void> {
    const conv = activeConversation.value;
    const body = text.trim();
    if (!conv || !body) return;
    sending.value = true;
    messageError.value = '';
    try {
      // 将正文中手打的 @昵称 也并入提醒列表
      const resolvedUids = new Set(mentionUids);
      for (const candidate of mentionCandidates.value) {
        const nickTag = `@${candidate.nickname}`;
        const aliasTag = candidate.alias ? `@${candidate.alias}` : '';
        if (body.includes(nickTag) || (aliasTag && body.includes(aliasTag))) {
          resolvedUids.add(candidate.uid);
        }
      }
      const finalMentions = [...resolvedUids];

      if (conv.type === 'public') {
        await platformApi.sendPublicChat(body);
        if (finalMentions.length) {
          await platformApi.sendMentions({ scope: 'public', mentionUids: finalMentions }).catch(() => {});
        }
      } else if (conv.type === 'group') {
        const res = await platformApi.sendGroupMessage(conv.id, body);
        if (finalMentions.length) {
          await platformApi
            .sendMentions({ scope: 'group', target: conv.id, msgId: res.id, mentionUids: finalMentions })
            .catch(() => {});
        }
      } else {
        await platformApi.sendDirectMessage(conv.id, body);
      }

      await Promise.all([loadActiveMessages({ silent: true, markRead: true }), loadConversations({ silent: true })]);
    } catch (error) {
      messageError.value = error instanceof Error ? error.message : '发送消息失败。';
      throw error;
    } finally {
      sending.value = false;
    }
  }

  /** 将 File 读取为 Base64 字符串 */
  async function readFileAsBase64(file: File): Promise<string> {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  /** 压缩图片/校验普通文件后上传至受保护附件接口，并合并为消息体发送 */
  async function sendWithAttachments(
    text: string,
    files: File[],
    mentionUids: number[] = [],
  ): Promise<void> {
    const conv = activeConversation.value;
    if (!conv) return;
    if (!files.length) {
      await sendToActive(text, mentionUids);
      return;
    }

    sending.value = true;
    messageError.value = '';
    try {
      const tokens: string[] = [];
      for (const file of files) {
        const isImage = file.type.startsWith('image/');
        if (isImage) {
          const compressed = await compressImageToJpeg(file, {
            maxLongEdge: 1920,
            quality: 0.85,
            maxBase64Length: 240_000,
          });
          const jpgName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
          const uploaded = await platformApi.uploadChatAttachment({
            scope: conv.type,
            ...(conv.type === 'public' ? {} : { channelId: conv.id }),
            kind: 'image',
            filename: jpgName || 'pasted.jpg',
            mime: 'image/jpeg',
            contentBase64: compressed.base64,
          });
          tokens.push(uploaded.token);
        } else {
          if (file.size <= 0) {
            throw new Error(`文件 "${file.name}" 内容为空。`);
          }
          if (file.size > 2 * 1024 * 1024) {
            throw new Error(`文件 "${file.name}" 超过 2 MB 限制。`);
          }
          const contentBase64 = await readFileAsBase64(file);
          const uploaded = await platformApi.uploadChatAttachment({
            scope: conv.type,
            ...(conv.type === 'public' ? {} : { channelId: conv.id }),
            kind: 'file',
            filename: file.name || 'attachment.bin',
            mime: file.type || 'application/octet-stream',
            contentBase64,
          });
          tokens.push(uploaded.token);
        }
      }

      const combined = [text.trim(), ...tokens].filter(Boolean).join('\n');
      if (activeConversation.value?.key !== conv.key) throw new Error('会话已变化，附件未发送。');
      await sendToActive(combined, mentionUids);
    } catch (error) {
      messageError.value = error instanceof Error ? error.message : '附件发送失败。';
      throw error;
    } finally {
      sending.value = false;
    }
  }

  /** 撤回指定消息 */
  async function recallMessage(msgId: number): Promise<void> {
    const conv = activeConversation.value;
    if (!conv) return;
    messageError.value = '';
    try {
      await platformApi.recallMessage(conv.type, msgId);
      messages.value = messages.value.map((m) =>
        m.id === msgId ? { ...m, recalled: true, body: RECALLED_TEXT, mentionsMe: false, receiptLabel: '' } : m
      );
      await Promise.all([loadActiveMessages({ silent: true }), loadConversations({ silent: true })]);
    } catch (error) {
      messageError.value = error instanceof Error ? error.message : '撤回失败。';
      throw error;
    }
  }

  /** 置顶 / 取消置顶（支持群聊与私聊） */
  async function togglePin(conv: ConversationItem): Promise<void> {
    if (conv.type === 'public') return;
    const next = !conv.pinned;
    if (conv.type === 'group') {
      await platformApi.updateGroupSettings({ id: conv.id, pinned: next });
    } else {
      await platformApi.updateDmSettings(conv.id, { pinned: next });
    }
    await loadConversations({ silent: true });
    if (activeKey.value === conv.key && conv.type === 'group') {
      await loadGroupDetail(conv.id);
    }
  }

  /** 开启 / 关闭免打扰（支持群聊与私聊） */
  async function toggleMute(conv: ConversationItem): Promise<void> {
    if (conv.type === 'public') return;
    const next = !conv.muted;
    if (conv.type === 'group') {
      await platformApi.updateGroupSettings({ id: conv.id, muted: next });
    } else {
      await platformApi.updateDmSettings(conv.id, { muted: next });
    }
    await loadConversations({ silent: true });
    if (activeKey.value === conv.key && conv.type === 'group') {
      await loadGroupDetail(conv.id);
    }
  }

  async function respondGroupInvitation(groupId: number, action: 'accept' | 'decline'): Promise<void> {
    await platformApi.respondGroupInvitation(groupId, action);
    await loadConversations({ silent: true });
    if (action === 'accept') {
      await selectConversation(`group:${groupId}`);
    }
  }

  async function createGroup(name: string, uids: number[]): Promise<number> {
    const res = await platformApi.createGroup({ name, uids });
    await loadConversations({ silent: true });
    await selectConversation(`group:${res.id}`);
    return res.id;
  }

  async function saveGroupSettings(payload: {
    id: number;
    alias?: string;
    remark?: string;
    pinned?: boolean;
    muted?: boolean;
    name?: string;
    announcement?: string;
    muteAll?: boolean;
  }): Promise<void> {
    await platformApi.updateGroupSettings(payload);
    await Promise.all([loadConversations({ silent: true }), loadGroupDetail(payload.id)]);
  }

  async function inviteToGroup(groupId: number, uids: number[]): Promise<void> {
    await platformApi.inviteGroupMembers(groupId, uids);
    await loadGroupDetail(groupId);
  }

  async function leaveOrKickGroup(groupId: number, uid?: number): Promise<void> {
    await platformApi.leaveOrKickGroup(groupId, uid);
    if (uid === undefined) {
      if (activeKey.value === `group:${groupId}`) {
        activeKey.value = 'public:0';
        await loadConversations({ silent: true });
        await loadActiveMessages({ silent: true, markRead: true });
        return;
      }
    }
    await Promise.all([loadConversations({ silent: true }), loadGroupDetail(groupId)]);
  }

  async function pollTick(): Promise<void> {
    if (pollInFlight) return;
    if (!isDesktopTauri() && document.visibilityState !== 'visible') return;
    const auth = useAuthStore();
    if (!auth.user) return;
    pollInFlight = true;
    try {
      await loadConversations({ silent: true });
      if (activeConversation.value && document.visibilityState === 'visible') {
        await loadActiveMessages({ silent: true, markRead: false });
      } else if (snapshotKey && !activeKey.value && conversations.value[0]) {
        await selectConversation(conversations.value[0].key);
      }
    } finally {
      pollInFlight = false;
    }
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      void pollTick();
    }
  }

  function startPolling(intervalMs = 4000): void {
    stopPolling();
    pollTimer = window.setInterval(() => {
      void pollTick();
    }, intervalMs);
    if (!visibilityBound) {
      document.addEventListener('visibilitychange', onVisibilityChange);
      visibilityBound = true;
    }
  }

  function stopPolling(): void {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    if (visibilityBound) {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      visibilityBound = false;
    }
  }

  function reset(): void {
    stopPolling();
    snapshotKey = null;
    lastSnapshot = '';
    displayingCachedMessages = false;
    cachedMessages.clear();
    conversations.value = [];
    invitations.value = [];
    acceptedFriends.value = [];
    activeKey.value = null;
    messages.value = [];
    activeGroupDetail.value = null;
    activeGroupMembers.value = [];
    activePins.value = [];
    lastState.value = null;
    hasMoreOlder.value = false;
    listError.value = '';
    messageError.value = '';
  }

  return {
    conversations,
    invitations,
    acceptedFriends,
    activeKey,
    activeConversation,
    messages,
    activeGroupDetail,
    activeGroupMembers,
    activePins,
    pinnedMsgIdSet,
    pinBusy,
    mentionCandidates,
    counts,
    totalMessageUnread,
    hasMoreOlder,
    loadingOlder,
    loadingList,
    loadingMessages,
    sending,
    listError,
    messageError,
    canRecallMessage,
    restoreSnapshot,
    loadConversations,
    loadGroupDetail,
    selectConversation,
    loadActiveMessages,
    loadOlderMessages,
    sendToActive,
    sendWithAttachments,
    recallMessage,
    loadActivePins,
    togglePinMessage,
    togglePin,
    toggleMute,
    respondGroupInvitation,
    createGroup,
    saveGroupSettings,
    inviteToGroup,
    leaveOrKickGroup,
    startPolling,
    stopPolling,
    reset,
  };
});
