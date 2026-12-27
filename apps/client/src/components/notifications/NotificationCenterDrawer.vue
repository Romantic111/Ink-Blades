<script setup lang="ts">
/**
 * 全站统一互动通知中心抽屉：聚合社交互动、@提及、好友/队伍邀请与系统赛事提醒
 */
import { ref, watch } from 'vue';
import { AtSign, Award, Bell, CheckCheck, Heart, Megaphone, UserPlus, X } from 'lucide-vue-next';
import type { CenterNotificationItem } from '@/api/schemas';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useNotificationsStore, type NotificationCenterFilter } from '@/stores/notifications';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
  navigate: [payload: { tab: string; target: string; kind: string }];
}>();

const store = useNotificationsStore();
const filter = ref<NotificationCenterFilter>('all');

const tabs: Array<{ key: NotificationCenterFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'social', label: '互动' },
  { key: 'mention', label: '@提及' },
  { key: 'friend', label: '好友与队伍' },
  { key: 'system', label: '系统赛事' },
];

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function countForTab(key: NotificationCenterFilter): number {
  const c = store.centerCounts;
  if (key === 'all') return c.totalUnread;
  if (key === 'social') return c.socialUnread;
  if (key === 'mention') return c.mentionUnread;
  if (key === 'friend') return c.friendUnread;
  return c.systemUnread;
}

async function handleSelectItem(item: CenterNotificationItem): Promise<void> {
  if (!item.read && item.sourceType !== 'contest_invite') {
    await store.markCenterRead({ sourceType: item.sourceType, id: item.id }).catch(() => {});
  }
  if (item.linkTab) {
    emit('navigate', { tab: item.linkTab, target: item.linkTarget, kind: item.kind });
  }
  emit('close');
}

watch(
  () => [props.open, filter.value] as const,
  ([isOpen, f]) => {
    if (isOpen) {
      void store.loadCenter(f);
    }
  },
  { immediate: true }
);
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-40 flex justify-end bg-ink-1/40"
    role="dialog"
    aria-modal="true"
    aria-label="互动通知中心"
    data-testid="notification-center-drawer"
    @click.self="emit('close')"
  >
    <div class="flex h-full w-full max-w-md flex-col border-l border-line bg-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-lg">
      <!-- 顶部栏 -->
      <div class="flex h-14 shrink-0 items-center justify-between border-b border-line px-[var(--space-2)]">
        <div class="flex items-center gap-2">
          <Bell class="size-4 text-accent" />
          <h2 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">互动通知中心</h2>
          <span
            v-if="store.centerCounts.totalUnread > 0"
            class="rounded-[var(--radius-full)] bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-ink"
          >
            {{ store.centerCounts.totalUnread }}
          </span>
        </div>
        <div class="flex items-center gap-1">
          <AppButton
            v-if="store.centerCounts.totalUnread > 0"
            variant="ghost"
            size="sm"
            data-testid="notification-center-read-all"
            @click="store.markCenterRead({ category: filter })"
          >
            <CheckCheck class="size-3.5" />
            <span>全部已读</span>
          </AppButton>
          <button
            type="button"
            class="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle"
            aria-label="关闭通知中心"
            @click="emit('close')"
          >
            <X class="size-4" />
          </button>
        </div>
      </div>

      <!-- 分类 Tab -->
      <div class="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-canvas px-[var(--space-2)] py-2">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          class="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 text-[length:var(--text-xs)] font-medium transition-colors"
          :class="filter === tab.key ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-2 hover:bg-subtle'"
          :data-testid="`notification-tab-${tab.key}`"
          @click="filter = tab.key"
        >
          <span>{{ tab.label }}</span>
          <span v-if="countForTab(tab.key) > 0" class="text-[11px] font-semibold text-accent">
            {{ countForTab(tab.key) }}
          </span>
        </button>
      </div>

      <!-- 通知条目 -->
      <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-1.5">
        <ShimmerSkeleton
          v-if="store.centerLoading && !store.centerItems.length"
          variant="rows"
          :count="5"
          compact
          label="正在加载站内通知"
        />
        <p v-else-if="!store.centerItems.length" class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
          暂时没有新的通知
        </p>

        <button
          v-for="item in store.centerItems"
          :key="`${item.sourceType}-${item.id}`"
          type="button"
          class="flex w-full cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] border p-[var(--space-2)] text-left transition-colors"
          :class="
            item.read
              ? 'border-line bg-canvas hover:bg-subtle/60'
              : 'border-accent/40 bg-accent-soft/40 hover:bg-accent-soft/70'
          "
          :data-testid="`notification-item-${item.sourceType}-${item.id}`"
          @click="handleSelectItem(item)"
        >
          <div class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-full)] bg-surface border border-line text-accent">
            <AtSign v-if="item.category === 'mention'" class="size-4" />
            <UserPlus v-else-if="item.category === 'friend'" class="size-4" />
            <Award v-else-if="item.kind === 'medal'" class="size-4" />
            <Megaphone v-else-if="item.category === 'system'" class="size-4" />
            <Heart v-else class="size-4" />
          </div>

          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex items-center justify-between gap-2">
              <span class="truncate text-[length:var(--text-sm)] font-medium text-ink-1">
                {{ item.title }}
              </span>
              <span
                v-if="!item.read"
                class="size-2 shrink-0 rounded-[var(--radius-full)] bg-accent"
                aria-label="未读"
              />
            </div>
            <p v-if="item.snippet" class="m-0 line-clamp-2 text-[length:var(--text-xs)] text-ink-2">
              {{ item.snippet }}
            </p>
            <div class="text-[11px] text-ink-3">{{ formatTime(item.createdAt) }}</div>
          </div>
        </button>
      </div>
    </div>
  </div>
</template>
