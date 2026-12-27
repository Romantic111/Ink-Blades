<script setup lang="ts">
/**
 * 通用双风格扫光骨架屏（对应 xiaxia-motion-library 28-skeleton-shimmer）
 * - 支持全站常见版式轮廓（会话列表 / 聊天消息 / 卡片网格 / 常规列表 / 排行榜 / 个人主页 / 名片卡 / 评论 / 话题 / 媒体图 / 设计工坊）
 * - 使用纯合成层 transform 斜向扫光（.ib-shimmer），自动错峰波形延迟，零布局偏移
 * - 遵循 Modern Web Guidance：无障碍状态播报与占位 DOM 分离，支持 prefers-reduced-motion 与 forced-colors
 */
import { computed } from 'vue';

export type ShimmerVariant =
  | 'conversations'
  | 'messages'
  | 'cards'
  | 'rows'
  | 'leaderboard'
  | 'profile'
  | 'hovercard'
  | 'comments'
  | 'topics'
  | 'media'
  | 'studio';

const props = withDefaults(
  defineProps<{
    variant?: ShimmerVariant;
    count?: number;
    label?: string;
    compact?: boolean;
  }>(),
  {
    variant: 'rows',
    count: undefined,
    label: '正在加载内容',
    compact: false,
  },
);

const itemCount = computed(() => {
  if (props.count !== undefined && props.count > 0) return props.count;
  switch (props.variant) {
    case 'conversations':
      return 6;
    case 'messages':
      return 5;
    case 'cards':
      return 4;
    case 'leaderboard':
      return 6;
    case 'comments':
      return 2;
    case 'topics':
      return 6;
    default:
      return 4;
  }
});

function staggerStyle(idx: number) {
  return { '--skeleton-delay': `${Math.min(idx * 85, 510)}ms` };
}
</script>

<template>
  <div class="w-full" data-testid="shimmer-skeleton">
    <span class="sr-only" role="status">{{ label }}</span>

    <div aria-busy="true" aria-hidden="true" inert>
      <!-- 1. 左侧会话列表骨架 -->
      <div v-if="variant === 'conversations'" class="space-y-1 p-[var(--space-1)]">
        <div
          v-for="idx in itemCount"
          :key="idx"
          :style="staggerStyle(idx - 1)"
          class="flex items-center gap-2.5 rounded-[var(--radius-sm)] px-2 py-2.5"
        >
          <div class="ib-shimmer size-10 shrink-0 rounded-[var(--radius-full)]" />
          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <div class="ib-shimmer h-3.5 rounded-[var(--radius-sm)]" :class="idx % 2 === 0 ? 'w-24' : 'w-32'" />
              <div class="ib-shimmer h-3 w-10 shrink-0 rounded-[var(--radius-sm)]" />
            </div>
            <div class="ib-shimmer h-3 rounded-[var(--radius-sm)]" :class="idx % 3 === 0 ? 'w-3/5' : 'w-4/5'" />
          </div>
        </div>
      </div>

      <!-- 2. 聊天消息流骨架 -->
      <div v-else-if="variant === 'messages'" class="space-y-4 px-2 py-3">
        <div class="flex justify-center">
          <div class="ib-shimmer h-5 w-24 rounded-[var(--radius-full)]" />
        </div>
        <div
          v-for="idx in itemCount"
          :key="idx"
          :style="staggerStyle(idx - 1)"
          class="flex items-start gap-2.5"
          :class="idx % 3 === 0 ? 'flex-row-reverse' : ''"
        >
          <div class="ib-shimmer size-9 shrink-0 rounded-[var(--radius-full)]" />
          <div class="max-w-[70%] space-y-1.5" :class="idx % 3 === 0 ? 'items-end flex flex-col' : ''">
            <div class="ib-shimmer h-3 w-16 rounded-[var(--radius-sm)]" />
            <div
              class="ib-shimmer rounded-[var(--radius-md)]"
              :class="
                idx % 2 === 0
                  ? 'h-14 w-52 sm:w-64'
                  : idx % 3 === 0
                    ? 'h-10 w-40 sm:w-48'
                    : 'h-20 w-56 sm:w-72'
              "
            />
          </div>
        </div>
      </div>

      <!-- 3. 双列卡片网格骨架（作品集 / 归档作品 / 专栏 / 队伍） -->
      <div v-else-if="variant === 'cards'" class="grid gap-[var(--space-2)] sm:grid-cols-2">
        <div
          v-for="idx in itemCount"
          :key="idx"
          :style="staggerStyle(idx - 1)"
          class="space-y-2.5 rounded-[var(--radius-md)] border border-hairline bg-surface p-[var(--space-2)] shadow-sm"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <div class="ib-shimmer h-5 w-12 rounded-[var(--radius-sm)]" />
              <div class="ib-shimmer h-4 w-28 rounded-[var(--radius-sm)]" />
            </div>
            <div class="ib-shimmer h-5 w-14 rounded-[var(--radius-full)]" />
          </div>
          <div class="space-y-1.5">
            <div class="ib-shimmer h-3 w-full rounded-[var(--radius-sm)]" />
            <div class="ib-shimmer h-3 w-11/12 rounded-[var(--radius-sm)]" />
            <div class="ib-shimmer h-3 w-2/3 rounded-[var(--radius-sm)]" />
          </div>
          <div class="flex items-center justify-between pt-1">
            <div class="ib-shimmer h-3 w-20 rounded-[var(--radius-sm)]" />
            <div class="ib-shimmer h-6 w-16 rounded-[var(--radius-sm)]" />
          </div>
        </div>
      </div>

      <!-- 4. 排行榜骨架（荣誉榜 / 三角D三榜） -->
      <div v-else-if="variant === 'leaderboard'" class="space-y-2">
        <div
          v-for="idx in itemCount"
          :key="idx"
          :style="staggerStyle(idx - 1)"
          class="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-hairline bg-canvas p-3"
        >
          <div class="flex min-w-0 flex-1 items-center gap-2.5">
            <div class="ib-shimmer size-7 shrink-0 rounded-[var(--radius-sm)]" />
            <div class="min-w-0 flex-1 space-y-1.5">
              <div class="ib-shimmer h-3.5 rounded-[var(--radius-sm)]" :class="idx <= 3 ? 'w-32' : 'w-24'" />
              <div class="ib-shimmer h-2.5 w-44 max-w-full rounded-[var(--radius-sm)]" />
            </div>
          </div>
          <div class="ib-shimmer h-6 w-16 shrink-0 rounded-[var(--radius-full)]" />
        </div>
      </div>

      <!-- 5. 设计师完整主页骨架 -->
      <div
        v-else-if="variant === 'profile'"
        class="overflow-hidden rounded-[var(--radius-md)] border border-hairline bg-surface shadow-sm"
      >
        <div class="ib-shimmer h-24 sm:h-28 w-full" />
        <div class="space-y-4 px-4 sm:px-6 pb-5">
          <div class="flex items-end justify-between gap-3 -mt-10">
            <div class="rounded-[var(--radius-full)] bg-surface p-1">
              <div class="ib-shimmer size-16 rounded-[var(--radius-full)]" />
            </div>
            <div class="flex gap-2 pt-2">
              <div class="ib-shimmer h-8 w-20 rounded-[var(--radius-sm)]" />
              <div class="ib-shimmer h-8 w-16 rounded-[var(--radius-sm)]" />
            </div>
          </div>
          <div class="space-y-2">
            <div class="flex items-center gap-2">
              <div class="ib-shimmer h-5 w-32 rounded-[var(--radius-sm)]" />
              <div class="ib-shimmer h-5 w-12 rounded-[var(--radius-sm)]" />
            </div>
            <div class="ib-shimmer h-3.5 w-2/3 rounded-[var(--radius-sm)]" />
          </div>
          <div class="grid grid-cols-3 gap-3 border-t border-hairline pt-3">
            <div v-for="n in 3" :key="n" :style="staggerStyle(n)" class="space-y-1">
              <div class="ib-shimmer h-4 w-12 rounded-[var(--radius-sm)]" />
              <div class="ib-shimmer h-3 w-16 rounded-[var(--radius-sm)]" />
            </div>
          </div>
        </div>
      </div>

      <!-- 6. 悬浮名片卡骨架 -->
      <div v-else-if="variant === 'hovercard'" class="space-y-2 py-1">
        <div class="grid grid-cols-3 gap-1.5 rounded-[var(--radius-sm)] border border-hairline bg-canvas p-1.5">
          <div v-for="n in 3" :key="n" :style="staggerStyle(n - 1)" class="flex flex-col items-center gap-1 py-0.5">
            <div class="ib-shimmer h-4 w-8 rounded-[var(--radius-sm)]" />
            <div class="ib-shimmer h-2.5 w-10 rounded-[var(--radius-sm)]" />
          </div>
        </div>
        <div class="flex gap-1.5">
          <div class="ib-shimmer h-5 w-16 rounded-[var(--radius-sm)]" />
          <div class="ib-shimmer h-5 w-20 rounded-[var(--radius-sm)]" />
        </div>
      </div>

      <!-- 7. 紧凑评论列表骨架 -->
      <div v-else-if="variant === 'comments'" class="space-y-2 py-1">
        <div
          v-for="idx in itemCount"
          :key="idx"
          :style="staggerStyle(idx - 1)"
          class="flex items-start gap-2 rounded-[var(--radius-sm)] bg-canvas p-2"
        >
          <div class="ib-shimmer size-7 shrink-0 rounded-[var(--radius-full)]" />
          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="ib-shimmer h-3 w-20 rounded-[var(--radius-sm)]" />
            <div class="ib-shimmer h-3 rounded-[var(--radius-sm)]" :class="idx % 2 === 0 ? 'w-4/5' : 'w-11/12'" />
          </div>
        </div>
      </div>

      <!-- 8. 话题 / 筛选胶囊组骨架 -->
      <div v-else-if="variant === 'topics'" class="flex flex-wrap gap-1.5 px-[var(--space-1)] py-1">
        <div
          v-for="idx in itemCount"
          :key="idx"
          :style="staggerStyle(idx - 1)"
          class="ib-shimmer h-7 rounded-[var(--radius-full)]"
          :class="idx % 3 === 0 ? 'w-24' : idx % 2 === 0 ? 'w-16' : 'w-20'"
        />
      </div>

      <!-- 9. 图片 / 媒体占位骨架 -->
      <div
        v-else-if="variant === 'media'"
        class="ib-shimmer size-full min-h-24 rounded-[inherit]"
      />

      <!-- 10. 设计工坊加载骨架 -->
      <div
        v-else-if="variant === 'studio'"
        class="flex h-full min-h-[420px] flex-1 flex-col gap-3 bg-canvas p-3"
      >
        <div class="flex h-12 items-center justify-between rounded-[var(--radius-md)] border border-hairline bg-surface px-3">
          <div class="flex items-center gap-2">
            <div class="ib-shimmer size-7 rounded-[var(--radius-sm)]" />
            <div class="ib-shimmer h-4 w-28 rounded-[var(--radius-sm)]" />
          </div>
          <div class="flex items-center gap-2">
            <div class="ib-shimmer h-7 w-16 rounded-[var(--radius-sm)]" />
            <div class="ib-shimmer h-7 w-20 rounded-[var(--radius-sm)]" />
          </div>
        </div>
        <div class="grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-[220px_1fr_260px]">
          <div class="hidden md:flex flex-col gap-2 rounded-[var(--radius-md)] border border-hairline bg-surface p-3">
            <div v-for="n in 6" :key="n" :style="staggerStyle(n - 1)" class="ib-shimmer h-8 w-full rounded-[var(--radius-sm)]" />
          </div>
          <div class="flex items-center justify-center rounded-[var(--radius-md)] border border-hairline bg-surface/60 p-4">
            <div class="ib-shimmer aspect-[7/10] h-full max-h-[520px] rounded-[var(--radius-md)]" />
          </div>
          <div class="hidden md:flex flex-col gap-2.5 rounded-[var(--radius-md)] border border-hairline bg-surface p-3">
            <div class="ib-shimmer h-5 w-24 rounded-[var(--radius-sm)]" />
            <div v-for="n in 5" :key="n" :style="staggerStyle(n)" class="ib-shimmer h-9 w-full rounded-[var(--radius-sm)]" />
          </div>
        </div>
      </div>

      <!-- 11. 通用列表条目骨架（通知 / 搜索 / 聊天检索 / 队伍 / 登录设备） -->
      <div v-else :class="compact ? 'space-y-1.5 py-1' : 'space-y-2 py-1'">
        <div
          v-for="idx in itemCount"
          :key="idx"
          :style="staggerStyle(idx - 1)"
          class="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-hairline bg-surface"
          :class="compact ? 'p-2' : 'p-3'"
        >
          <div class="ib-shimmer size-8 shrink-0 rounded-[var(--radius-full)]" />
          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <div class="ib-shimmer h-3.5 rounded-[var(--radius-sm)]" :class="idx % 2 === 0 ? 'w-32' : 'w-40'" />
              <div class="ib-shimmer h-3 w-12 shrink-0 rounded-[var(--radius-sm)]" />
            </div>
            <div class="ib-shimmer h-3 rounded-[var(--radius-sm)]" :class="idx % 3 === 0 ? 'w-3/4' : 'w-11/12'" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
