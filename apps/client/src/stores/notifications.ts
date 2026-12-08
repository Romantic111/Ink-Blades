import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { getStoredItem, setStoredItem } from '@/adapters/storage';
import { platformApi } from '@/api/client';
import type {
  CenterNotificationCounts,
  CenterNotificationItem,
  NotificationCounts,
  NotificationItem,
} from '@/api/schemas';

export type NotificationCategory = 'all' | 'space' | 'friend';
export type NotificationCenterFilter = 'all' | 'social' | 'mention' | 'friend' | 'system';

const MOMENTS_SEEN_KEY = 'ink-blades-moments-seen-at';

/** 各入口上下文红点状态管理（替代集中式通知中心） */
export const useNotificationsStore = defineStore('notifications', () => {
  const items = ref<NotificationItem[]>([]);
  const unread = ref(0);
  const spaceUnread = ref(0);
  const friendUnread = ref(0);
  const loading = ref(false);

  const centerItems = ref<CenterNotificationItem[]>([]);
  const centerCounts = ref<CenterNotificationCounts>({
    totalUnread: 0,
    socialUnread: 0,
    mentionUnread: 0,
    friendUnread: 0,
    systemUnread: 0,
  });
  const centerLoading = ref(false);

  const latestMomentAt = ref(0);
  const seenMomentAt = ref(0);
  let seenLoaded = false;

  const hasUnreadMoments = computed(
    () => latestMomentAt.value > 0 && latestMomentAt.value > seenMomentAt.value
  );

  const unreadSpaceItems = computed(() =>
    items.value.filter(
      (n) => !n.read && ['like', 'comment', 'reply', 'follow'].includes(n.kind)
    )
  );

  async function ensureSeenLoaded(): Promise<void> {
    if (seenLoaded) return;
    seenLoaded = true;
    const saved = await getStoredItem(MOMENTS_SEEN_KEY);
    if (saved) {
      const num = Number(saved);
      if (Number.isFinite(num) && num > 0) {
        seenMomentAt.value = num;
      }
    }
  }

  function syncLatestMoment(ts: number | null | undefined): void {
    if (ts && ts > latestMomentAt.value) {
      latestMomentAt.value = ts;
    }
  }

  async function markMomentsSeen(ts?: number): Promise<void> {
    await ensureSeenLoaded();
    const target = Math.max(ts ?? 0, latestMomentAt.value, seenMomentAt.value);
    if (target > seenMomentAt.value) {
      seenMomentAt.value = target;
      await setStoredItem(MOMENTS_SEEN_KEY, String(target));
    }
  }

  function syncFromCounts(counts: NotificationCounts): void {
    unread.value = counts.unread;
    spaceUnread.value = counts.spaceUnread;
    friendUnread.value = counts.friendUnread;
  }

  async function loadNotifications(category: NotificationCategory = 'all'): Promise<void> {
    await ensureSeenLoaded();
    loading.value = true;
    try {
      const res = await platformApi.getNotifications(category);
      unread.value = res.unread;
      spaceUnread.value = res.spaceUnread;
      friendUnread.value = res.friendUnread;
      items.value = res.notifications;
    } finally {
      loading.value = false;
    }
  }

  async function markCategoryRead(category: 'space' | 'friend'): Promise<void> {
    const res = await platformApi.markNotificationsRead({ category });
    unread.value = res.unread;
    if (category === 'space') {
      spaceUnread.value = 0;
      items.value = items.value.map((n) =>
        ['like', 'comment', 'reply', 'follow'].includes(n.kind) ? { ...n, read: true } : n
      );
    } else {
      friendUnread.value = 0;
      items.value = items.value.map((n) =>
        ['friend_req', 'friend_ok'].includes(n.kind) ? { ...n, read: true } : n
      );
    }
  }

  async function loadCenter(filter: NotificationCenterFilter = 'all'): Promise<void> {
    centerLoading.value = true;
    try {
      const res = await platformApi.getNotificationCenter(filter);
      centerItems.value = res.items;
      centerCounts.value = res.counts;
    } finally {
      centerLoading.value = false;
    }
  }

  async function markCenterRead(payload: {
    category?: NotificationCenterFilter;
    sourceType?: string;
    id?: number;
  }): Promise<void> {
    const res = await platformApi.markNotificationCenterRead(payload);
    centerCounts.value = res.counts;
    centerItems.value = res.items;
    unread.value = res.counts.socialUnread + res.counts.friendUnread;
    spaceUnread.value = res.counts.socialUnread;
    friendUnread.value = res.counts.friendUnread;
  }

  function reset(): void {
    items.value = [];
    unread.value = 0;
    spaceUnread.value = 0;
    friendUnread.value = 0;
    centerItems.value = [];
    centerCounts.value = {
      totalUnread: 0,
      socialUnread: 0,
      mentionUnread: 0,
      friendUnread: 0,
      systemUnread: 0,
    };
    latestMomentAt.value = 0;
    seenMomentAt.value = 0;
    seenLoaded = false;
  }

  return {
    items,
    unread,
    spaceUnread,
    friendUnread,
    centerItems,
    centerCounts,
    centerLoading,
    latestMomentAt,
    hasUnreadMoments,
    unreadSpaceItems,
    loading,
    syncLatestMoment,
    markMomentsSeen,
    syncFromCounts,
    loadNotifications,
    markCategoryRead,
    loadCenter,
    markCenterRead,
    reset,
  };
});
