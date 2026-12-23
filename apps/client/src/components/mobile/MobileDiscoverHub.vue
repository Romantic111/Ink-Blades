<script setup lang="ts">
/**
 * 移动端「发现」聚合分栏页（对标微信发现页分组风格）
 * 收纳赛事入口（发现 -> 赛事 -> 概览/工作台/指南等）、设计工坊、创作空间（设计库/草稿箱/每日一题）与站内工具。
 */
import {
  Bell,
  ChevronRight,
  Edit3,
  Layers,
  PenTool,
  Search,
  Sparkles,
  Trophy,
} from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';
import type { PlazaChannel } from '@/stores/plaza';

defineProps<{
  unreadNotifications: number;
}>();

const emit = defineEmits<{
  openContestHub: [];
  openStudio: [];
  openPlaza: [channel: PlazaChannel];
  openSearch: [];
  openNotifications: [];
}>();
</script>

<template>
  <div
    class="mobile-dock-scroll flex min-h-0 flex-1 flex-col overflow-y-auto bg-canvas px-[var(--space-2)] py-[var(--space-2)] space-y-3"
    data-testid="mobile-discover-hub"
  >
    <!-- 第一组：赛事中心 -->
    <section
      aria-label="赛事中心"
      class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface shadow-sm"
    >
      <button
        type="button"
        class="flex min-h-[58px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors active:bg-subtle"
        data-testid="mobile-discover-contest"
        @click="emit('openContestHub')"
      >
        <span class="flex min-w-0 items-center gap-3">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent-soft text-accent">
            <Trophy class="size-5" aria-hidden="true" />
          </span>
          <span class="min-w-0">
            <span class="block text-[length:var(--text-base)] font-semibold text-ink-1">赛事</span>
            <span class="block truncate text-[length:var(--text-xs)] text-ink-3">三角D行动 · 概览 · 工作台 · 指南 · 殿堂</span>
          </span>
        </span>
        <ChevronRight class="size-4 shrink-0 text-ink-3" aria-hidden="true" />
      </button>
    </section>

    <!-- 第二组：设计工坊与创作工具 -->
    <section
      aria-label="设计工坊与创作"
      class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface divide-y divide-hairline shadow-sm"
    >
      <button
        type="button"
        class="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors active:bg-subtle"
        data-testid="mobile-discover-studio"
        @click="emit('openStudio')"
      >
        <span class="flex min-w-0 items-center gap-3">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent text-accent-ink shadow-sm">
            <PenTool class="size-4.5" aria-hidden="true" />
          </span>
          <span class="min-w-0">
            <span class="block text-[length:var(--text-base)] font-semibold text-ink-1">武将卡设计工坊</span>
            <span class="block truncate text-[length:var(--text-xs)] text-ink-3">自由变换 · PSD 导入 · 模板制作与投稿</span>
          </span>
        </span>
        <ChevronRight class="size-4 shrink-0 text-ink-3" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:bg-subtle"
        data-testid="mobile-discover-library"
        @click="emit('openPlaza', 'library')"
      >
        <span class="flex items-center gap-3">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-well text-accent">
            <Layers class="size-4.5" aria-hidden="true" />
          </span>
          <span class="text-[length:var(--text-base)] font-medium text-ink-1">设计库</span>
        </span>
        <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:bg-subtle"
        data-testid="mobile-discover-drafts"
        @click="emit('openPlaza', 'drafts')"
      >
        <span class="flex items-center gap-3">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-well text-accent">
            <Edit3 class="size-4.5" aria-hidden="true" />
          </span>
          <span class="text-[length:var(--text-base)] font-medium text-ink-1">草稿箱</span>
        </span>
        <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:bg-subtle"
        data-testid="mobile-discover-interact"
        @click="emit('openPlaza', 'interact')"
      >
        <span class="flex items-center gap-3">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-well text-accent">
            <Sparkles class="size-4.5" aria-hidden="true" />
          </span>
          <span class="text-[length:var(--text-base)] font-medium text-ink-1">每日一题与互动</span>
        </span>
        <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
      </button>
    </section>

    <!-- 第三组：全站搜索与通知 -->
    <section
      aria-label="站内工具"
      class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface divide-y divide-hairline shadow-sm"
    >
      <button
        type="button"
        class="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:bg-subtle"
        data-testid="mobile-discover-search"
        @click="emit('openSearch')"
      >
        <span class="flex items-center gap-3">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-well text-accent">
            <Search class="size-4.5" aria-hidden="true" />
          </span>
          <span class="text-[length:var(--text-base)] font-medium text-ink-1">全站搜一搜</span>
        </span>
        <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:bg-subtle"
        data-testid="mobile-discover-notifications"
        @click="emit('openNotifications')"
      >
        <span class="flex items-center gap-3">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-well text-accent">
            <Bell class="size-4.5" aria-hidden="true" />
          </span>
          <span class="text-[length:var(--text-base)] font-medium text-ink-1">互动通知中心</span>
        </span>
        <span class="flex items-center gap-2">
          <AppBadge v-if="unreadNotifications > 0" :count="unreadNotifications" />
          <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
        </span>
      </button>
    </section>
  </div>
</template>
