import { defineStore } from 'pinia';
import { ref } from 'vue';
import { platformApi } from '@/api/client';
import type { NotificationItem } from '@/api/schemas';

export type NotificationCategory = 'all' | 'space' | 'friend';

export const useNotificationsStore = defineStore('notifications', () => {
  const items = ref<NotificationItem[]>([]);
  const unread = ref(0);
  const spaceUnread = ref(0);
  const friendUnread = ref(0);
  const activeCategory = ref<NotificationCategory>('all');
  const loading = ref(false);
  const error = ref('');

  async function loadNotifications(category?: NotificationCategory): Promise<void> {
    const targetCat = category ?? activeCategory.value;
    activeCategory.value = targetCat;
    loading.value = true;
    error.value = '';
    try {
      const res = await platformApi.getNotifications(targetCat);
      unread.value = res.unread;
      spaceUnread.value = res.spaceUnread;
      friendUnread.value = res.friendUnread;
      items.value = res.notifications;
    } catch (err) {
      error.value = err instanceof Error ? err.message : '加载通知失败。';
    } finally {
      loading.value = false;
    }
  }

  async function markRead(id: number): Promise<void> {
    const res = await platformApi.markNotificationsRead({ id });
    unread.value = res.unread;
    items.value = items.value.map((n) => (n.id === id ? { ...n, read: true } : n));
    await loadNotifications();
  }

  async function markCategoryRead(category: NotificationCategory = activeCategory.value): Promise<void> {
    const payload = category === 'all' ? {} : { category };
    const res = await platformApi.markNotificationsRead(payload);
    unread.value = res.unread;
    await loadNotifications();
  }

  function reset(): void {
    items.value = [];
    unread.value = 0;
    spaceUnread.value = 0;
    friendUnread.value = 0;
    activeCategory.value = 'all';
    error.value = '';
  }

  return {
    items,
    unread,
    spaceUnread,
    friendUnread,
    activeCategory,
    loading,
    error,
    loadNotifications,
    markRead,
    markCategoryRead,
    reset,
  };
});
