<script setup lang="ts">
import { Award, BookmarkCheck, Files, LogOut, User } from 'lucide-vue-next';

export type MeSection = 'profile' | 'portfolio' | 'my-posts' | 'submissions';

defineProps<{
  section: MeSection;
}>();

const emit = defineEmits<{
  'update:section': [value: MeSection];
  logout: [];
}>();

const items: Array<{ key: MeSection; label: string }> = [
  { key: 'profile', label: '个人主页' },
  { key: 'submissions', label: '我的投稿' },
  { key: 'portfolio', label: '作品集与勋章' },
  { key: 'my-posts', label: '我的动态与收藏' },
];
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- 个人中心标题栏 -->
    <div class="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
      <User class="size-4 shrink-0 text-accent" aria-hidden="true" />
      <h1 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">个人中心</h1>
    </div>

    <!-- 功能菜单 -->
    <nav class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-0.5" aria-label="个人中心导航">
      <button
        v-for="item in items"
        :key="item.key"
        type="button"
        :aria-current="section === item.key ? 'page' : undefined"
        class="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-[length:var(--text-sm)] font-medium transition-colors cursor-pointer"
        :class="section === item.key ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-1 hover:bg-subtle'"
        :data-testid="`me-nav-${item.key}`"
        @click="emit('update:section', item.key)"
      >
        <User v-if="item.key === 'profile'" class="size-4 shrink-0" />
        <Award v-else-if="item.key === 'portfolio'" class="size-4 shrink-0" />
        <Files v-else-if="item.key === 'submissions'" class="size-4 shrink-0" />
        <BookmarkCheck v-else class="size-4 shrink-0" />
        <span>{{ item.label }}</span>
      </button>
    </nav>

    <!-- 底部退出账号入口 -->
    <div class="border-t border-line p-[var(--space-2)]">
      <button
        type="button"
        class="flex w-full items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] font-medium text-ink-2 transition-colors hover:bg-subtle hover:text-accent cursor-pointer"
        data-testid="me-logout-btn"
        @click="emit('logout')"
      >
        <LogOut class="size-4 shrink-0" />
        <span>退出账号</span>
      </button>
    </div>
  </div>
</template>
