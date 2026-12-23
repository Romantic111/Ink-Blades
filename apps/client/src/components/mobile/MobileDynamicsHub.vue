<script setup lang="ts">
/**
 * 移动端「动态」聚合分栏页（对标 QQ 动态页布局）
 * 顶部搜索框 + 分组列表行，点击各项推入对应的广场 / 朋友圈 / 精华 / 专栏 / 收藏子页。
 */
import {
  Award,
  Bookmark,
  BookOpen,
  Camera,
  ChevronRight,
  Compass,
  PenSquare,
  Search,
  Users,
} from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';
import type { PlazaChannel } from '@/stores/plaza';

defineProps<{
  spaceUnread: number;
  hasUnreadMoments: boolean;
}>();

const emit = defineEmits<{
  openSearch: [];
  openPlaza: [channel: PlazaChannel];
  openMoments: [];
  openComposer: [];
}>();
</script>

<template>
  <div
    class="mobile-dock-scroll flex min-h-0 flex-1 flex-col overflow-y-auto bg-canvas px-[var(--space-2)] py-[var(--space-2)] space-y-3"
    data-testid="mobile-dynamics-hub"
  >
    <!-- 顶部 QQ 风格圆角搜索入口 -->
    <button
      type="button"
      class="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] border border-hairline bg-well px-3 text-[length:var(--text-sm)] text-ink-3 transition-colors active:bg-subtle"
      data-testid="mobile-dynamics-search-btn"
      @click="emit('openSearch')"
    >
      <Search class="size-4" aria-hidden="true" />
      <span>搜索广场、话题、帖子或作者</span>
    </button>

    <!-- 第一组：核心动态入口（广场 / 朋友圈 / 精华） -->
    <section
      aria-label="社区动态"
      class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface divide-y divide-hairline shadow-sm"
    >
      <button
        type="button"
        class="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors active:bg-subtle"
        data-testid="mobile-dynamics-plaza"
        @click="emit('openPlaza', 'blog')"
      >
        <span class="flex min-w-0 items-center gap-3">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent-soft text-accent">
            <Compass class="size-5" aria-hidden="true" />
          </span>
          <span class="min-w-0">
            <span class="block text-[length:var(--text-base)] font-semibold text-ink-1">公开广场</span>
            <span class="block truncate text-[length:var(--text-xs)] text-ink-3">全站 DIY 武将讨论、评测与分享</span>
          </span>
        </span>
        <span class="flex shrink-0 items-center gap-2">
          <span v-if="spaceUnread > 0" class="text-[length:var(--text-xs)] text-accent font-medium">新互动</span>
          <AppBadge v-if="spaceUnread > 0" variant="dot" />
          <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
        </span>
      </button>

      <button
        type="button"
        class="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors active:bg-subtle"
        data-testid="mobile-dynamics-moments"
        @click="emit('openMoments')"
      >
        <span class="flex min-w-0 items-center gap-3">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent-soft text-accent">
            <Camera class="size-5" aria-hidden="true" />
          </span>
          <span class="min-w-0">
            <span class="block text-[length:var(--text-base)] font-semibold text-ink-1">朋友圈</span>
            <span class="block truncate text-[length:var(--text-xs)] text-ink-3">仅双向好友可见的日常与创作瞬间</span>
          </span>
        </span>
        <span class="flex shrink-0 items-center gap-2">
          <span v-if="hasUnreadMoments" class="text-[length:var(--text-xs)] text-accent font-medium">新发表</span>
          <AppBadge v-if="hasUnreadMoments" variant="dot" />
          <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
        </span>
      </button>

      <button
        type="button"
        class="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors active:bg-subtle"
        data-testid="mobile-dynamics-featured"
        @click="emit('openPlaza', 'featured')"
      >
        <span class="flex min-w-0 items-center gap-3">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent-soft text-accent">
            <Award class="size-5" aria-hidden="true" />
          </span>
          <span class="min-w-0">
            <span class="block text-[length:var(--text-base)] font-semibold text-ink-1">精华专区</span>
            <span class="block truncate text-[length:var(--text-xs)] text-ink-3">精选高质量 DIY 武将与深度攻略</span>
          </span>
        </span>
        <ChevronRight class="size-4 shrink-0 text-ink-3" aria-hidden="true" />
      </button>
    </section>

    <!-- 第二组：关注、专栏与收藏 -->
    <section
      aria-label="专栏与收藏"
      class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface divide-y divide-hairline shadow-sm"
    >
      <button
        type="button"
        class="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:bg-subtle"
        data-testid="mobile-dynamics-following"
        @click="emit('openPlaza', 'following')"
      >
        <span class="flex items-center gap-3">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-well text-accent">
            <Users class="size-4.5" aria-hidden="true" />
          </span>
          <span class="text-[length:var(--text-base)] font-medium text-ink-1">关注动态</span>
        </span>
        <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:bg-subtle"
        data-testid="mobile-dynamics-columns"
        @click="emit('openPlaza', 'columns')"
      >
        <span class="flex items-center gap-3">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-well text-accent">
            <BookOpen class="size-4.5" aria-hidden="true" />
          </span>
          <span class="text-[length:var(--text-base)] font-medium text-ink-1">作者专栏</span>
        </span>
        <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:bg-subtle"
        data-testid="mobile-dynamics-bookmarks"
        @click="emit('openPlaza', 'bookmarks')"
      >
        <span class="flex items-center gap-3">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-well text-accent">
            <Bookmark class="size-4.5" aria-hidden="true" />
          </span>
          <span class="text-[length:var(--text-base)] font-medium text-ink-1">我的收藏</span>
        </span>
        <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
      </button>
    </section>

    <!-- 第三组：快捷发帖 -->
    <section
      aria-label="快捷发布"
      class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface shadow-sm"
    >
      <button
        type="button"
        class="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:bg-subtle"
        data-testid="mobile-dynamics-compose"
        @click="emit('openComposer')"
      >
        <span class="flex items-center gap-3">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent text-accent-ink">
            <PenSquare class="size-4" aria-hidden="true" />
          </span>
          <span class="text-[length:var(--text-base)] font-semibold text-accent">发布一条广场动态</span>
        </span>
        <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
      </button>
    </section>
  </div>
</template>
