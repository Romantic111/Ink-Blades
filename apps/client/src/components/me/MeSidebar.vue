<script setup lang="ts">
import { Bell, BookmarkCheck, User } from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import { useAuthStore } from '@/stores/auth';
import { useNotificationsStore } from '@/stores/notifications';

export type MeSection = 'profile' | 'notifications' | 'my-posts';

defineProps<{
  section: MeSection;
}>();

const emit = defineEmits<{
  'update:section': [value: MeSection];
}>();

const auth = useAuthStore();
const notifications = useNotificationsStore();

const items: Array<{ key: MeSection; label: string }> = [
  { key: 'profile', label: '个人资料与设置' },
  { key: 'notifications', label: '通知中心' },
  { key: 'my-posts', label: '我的动态与收藏' },
];
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- 用户摘要卡片 -->
    <div v-if="auth.user" class="flex items-center gap-[var(--space-2)] border-b border-line p-[var(--space-2)]">
      <AppAvatar
        size="md"
        :src="auth.user.hasAvatar ? `/api/platform/avatar/${auth.user.uid}?v=${auth.avatarVersion}` : null"
        :has-image="auth.user.hasAvatar"
        :name="auth.user.nickname"
      />
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1.5">
          <span class="truncate font-semibold text-[length:var(--text-base)] text-ink-1">
            {{ auth.user.nickname }}
          </span>
          <AppBadge variant="accent" :label="'Lv' + auth.user.level" />
        </div>
        <div class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
          UID #{{ auth.user.uid }}
        </div>
      </div>
    </div>

    <!-- 功能菜单 -->
    <nav class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-1" aria-label="个人中心导航">
      <button
        v-for="item in items"
        :key="item.key"
        type="button"
        class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] font-medium transition-colors cursor-pointer"
        :class="section === item.key ? 'bg-accent-soft text-accent' : 'text-ink-1 hover:bg-subtle'"
        :data-testid="`me-nav-${item.key}`"
        @click="emit('update:section', item.key)"
      >
        <span class="flex items-center gap-[var(--space-1)]">
          <User v-if="item.key === 'profile'" class="size-4 shrink-0" />
          <Bell v-else-if="item.key === 'notifications'" class="size-4 shrink-0" />
          <BookmarkCheck v-else class="size-4 shrink-0" />
          <span>{{ item.label }}</span>
        </span>
        <AppBadge
          v-if="item.key === 'notifications' && notifications.unread > 0"
          :count="notifications.unread"
        />
      </button>
    </nav>
  </div>
</template>
