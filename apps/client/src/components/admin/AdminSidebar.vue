<script setup lang="ts">
/**
 * 站内管理后台左侧导航栏（仅平台主办/管理员可见）
 */
import { computed } from 'vue';
import { Award, Bot, Calendar, FileText, Flag, Megaphone, Shield } from 'lucide-vue-next';

export type AdminSection = 'reports' | 'posts' | 'users' | 'announcements' | 'seasons' | 'bot';

const props = withDefaults(
  defineProps<{
    section: AdminSection;
    pendingReports?: number;
    isOwner?: boolean;
  }>(),
  {
    pendingReports: 0,
    isOwner: false,
  }
);

const emit = defineEmits<{
  'update:section': [value: AdminSection];
}>();

const allItems: Array<{ key: AdminSection; label: string; ownerOnly?: boolean }> = [
  { key: 'reports', label: '举报工单' },
  { key: 'posts', label: '帖子管控' },
  { key: 'users', label: '用户与管理员' },
  { key: 'announcements', label: '全站公告', ownerOnly: true },
  { key: 'seasons', label: '多届赛事管理', ownerOnly: true },
  { key: 'bot', label: 'AI 机器人', ownerOnly: true },
];

const items = computed(() => allItems.filter((it) => !it.ownerOnly || props.isOwner));
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-surface">
    <div class="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
      <Shield class="size-4 shrink-0 text-accent" aria-hidden="true" />
      <h1 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">站内管理后台</h1>
    </div>

    <nav class="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-[var(--space-2)]" aria-label="管理后台菜单">
      <button
        v-for="item in items"
        :key="item.key"
        type="button"
        :aria-current="section === item.key ? 'page' : undefined"
        class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-[length:var(--text-sm)] font-medium transition-colors"
        :class="section === item.key ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-1 hover:bg-subtle'"
        :data-testid="`admin-nav-${item.key}`"
        @click="emit('update:section', item.key)"
      >
        <span class="flex items-center gap-2">
          <Flag v-if="item.key === 'reports'" class="size-4 shrink-0" />
          <FileText v-else-if="item.key === 'posts'" class="size-4 shrink-0" />
          <Award v-else-if="item.key === 'users'" class="size-4 shrink-0" />
          <Megaphone v-else-if="item.key === 'announcements'" class="size-4 shrink-0" />
          <Bot v-else-if="item.key === 'bot'" class="size-4 shrink-0" />
          <Calendar v-else class="size-4 shrink-0" />
          <span>{{ item.label }}</span>
        </span>
        <span
          v-if="item.key === 'reports' && (pendingReports ?? 0) > 0"
          class="rounded-[var(--radius-full)] bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-ink"
        >
          {{ pendingReports }}
        </span>
      </button>
    </nav>
  </div>
</template>
