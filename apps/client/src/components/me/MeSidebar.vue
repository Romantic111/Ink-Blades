<script setup lang="ts">
import { Award, BookmarkCheck, Settings, User } from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import { useAuthStore } from '@/stores/auth';

export type MeSection = 'profile' | 'portfolio' | 'my-posts';

defineProps<{
  section: MeSection;
}>();

const emit = defineEmits<{
  'update:section': [value: MeSection];
  openSettings: [];
}>();

const auth = useAuthStore();

const items: Array<{ key: MeSection; label: string }> = [
  { key: 'profile', label: '个人资料' },
  { key: 'portfolio', label: '作品集与勋章' },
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
        class="flex w-full items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] font-medium transition-colors cursor-pointer"
        :class="section === item.key ? 'bg-accent-soft text-accent' : 'text-ink-1 hover:bg-subtle'"
        :data-testid="`me-nav-${item.key}`"
        @click="emit('update:section', item.key)"
      >
        <User v-if="item.key === 'profile'" class="size-4 shrink-0" />
        <Award v-else-if="item.key === 'portfolio'" class="size-4 shrink-0" />
        <BookmarkCheck v-else class="size-4 shrink-0" />
        <span>{{ item.label }}</span>
      </button>
    </nav>

    <!-- 底部系统设置入口 -->
    <div class="border-t border-line p-[var(--space-2)]">
      <button
        type="button"
        class="flex w-full items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] font-medium text-ink-1 transition-colors hover:bg-subtle cursor-pointer"
        data-testid="me-open-settings-btn"
        @click="emit('openSettings')"
      >
        <Settings class="size-4 shrink-0 text-accent" />
        <span>系统设置</span>
      </button>
    </div>
  </div>
</template>
