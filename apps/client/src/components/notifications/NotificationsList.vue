<script setup lang="ts">
import { Bell, CheckCheck } from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import type { NotificationItem } from '@/api/schemas';
import { useNotificationsStore, type NotificationCategory } from '@/stores/notifications';

const emit = defineEmits<{
  navigate: [item: NotificationItem];
}>();

const store = useNotificationsStore();

const categories: Array<{ key: NotificationCategory; label: string }> = [
  { key: 'all', label: '全部通知' },
  { key: 'space', label: '动态互动' },
  { key: 'friend', label: '好友通知' },
];

function kindLabel(kind: NotificationItem['kind']): string {
  switch (kind) {
    case 'like':
      return '赞了你的动态';
    case 'comment':
      return '评论了你的动态';
    case 'reply':
      return '回复或 @ 了你';
    case 'follow':
      return '关注了你';
    case 'friend_req':
      return '请求添加你为好友';
    case 'friend_ok':
      return '通过了你的好友申请';
    case 'dm':
      return '给你发送了私聊消息';
    default:
      return '新通知';
  }
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function handleItemClick(item: NotificationItem): Promise<void> {
  if (!item.read) {
    await store.markRead(item.id);
  }
  emit('navigate', item);
}
</script>

<template>
  <div class="flex flex-col gap-[var(--space-2)]">
    <!-- 分类筛选与一键已读 -->
    <div class="flex flex-wrap items-center justify-between gap-[var(--space-1)]">
      <div class="flex items-center gap-1">
        <button
          v-for="cat in categories"
          :key="cat.key"
          type="button"
          class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-[var(--space-1)] py-1 text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
          :class="
            store.activeCategory === cat.key
              ? 'bg-accent-soft text-accent'
              : 'bg-canvas text-ink-2 hover:text-ink-1'
          "
          @click="store.loadNotifications(cat.key)"
        >
          <span>{{ cat.label }}</span>
          <AppBadge
            v-if="cat.key === 'all' && store.unread > 0"
            :count="store.unread"
          />
          <AppBadge
            v-else-if="cat.key === 'space' && store.spaceUnread > 0"
            :count="store.spaceUnread"
          />
          <AppBadge
            v-else-if="cat.key === 'friend' && store.friendUnread > 0"
            :count="store.friendUnread"
          />
        </button>
      </div>

      <AppButton
        variant="ghost"
        size="sm"
        :disabled="store.unread === 0"
        data-testid="notifications-mark-all-btn"
        @click="store.markCategoryRead(store.activeCategory)"
      >
        <CheckCheck class="size-3.5" />
        <span>全部已读</span>
      </AppButton>
    </div>

    <p v-if="store.error" class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-1)] text-[length:var(--text-xs)] text-accent">
      {{ store.error }}
    </p>

    <p v-if="store.loading && !store.items.length" class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
      正在加载通知中心...
    </p>

    <div
      v-else-if="!store.items.length"
      class="flex flex-col items-center gap-[var(--space-1)] rounded-[var(--radius-md)] border border-line bg-canvas p-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3"
    >
      <Bell class="size-6 text-ink-3" />
      <span>暂无通知记录</span>
    </div>

    <div v-else class="space-y-1.5">
      <button
        v-for="item in store.items"
        :key="item.id"
        type="button"
        class="flex w-full items-start gap-[var(--space-1)] rounded-[var(--radius-sm)] border p-[var(--space-2)] text-left transition-colors cursor-pointer"
        :class="
          item.read
            ? 'border-line bg-canvas text-ink-2 hover:bg-subtle'
            : 'border-accent bg-accent-soft/60 text-ink-1'
        "
        :data-testid="`notification-item-${item.id}`"
        @click="handleItemClick(item)"
      >
        <AppAvatar
          size="sm"
          :src="item.actorHasAvatar ? `/api/platform/avatar/${item.actorUid}` : null"
          :has-image="item.actorHasAvatar"
          :name="item.actorNickname"
        />
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2 text-[length:var(--text-xs)]">
            <span class="truncate font-semibold text-ink-1">
              {{ item.actorNickname }}
              <span class="font-normal text-ink-2">{{ kindLabel(item.kind) }}</span>
            </span>
            <span class="flex shrink-0 items-center gap-1 text-ink-3">
              <AppBadge v-if="!item.read" variant="dot" />
              <time>{{ formatTime(item.createdAt) }}</time>
            </span>
          </div>
          <p v-if="item.snippet" class="mt-[var(--space-half)] mb-0 truncate text-[length:var(--text-xs)] text-ink-2">
            {{ item.snippet }}
          </p>
        </div>
      </button>
    </div>
  </div>
</template>
