<script setup lang="ts">
/**
 * 信息流首屏骨架屏（广场 & 朋友圈）
 * 对齐真实卡片的头像、昵称、正文与附图排版，使用 1.3s 线性扫光并严格适配 prefers-reduced-motion。
 */
withDefaults(
  defineProps<{
    variant: 'plaza' | 'moments';
    count?: number;
  }>(),
  {
    count: 3,
  }
);
</script>

<template>
  <div
    role="status"
    aria-busy="true"
    aria-label="正在加载内容"
    data-testid="feed-skeleton"
  >
    <!-- 广场卡片骨架 -->
    <div v-if="variant === 'plaza'" class="space-y-[var(--space-2)]">
      <div
        v-for="idx in count"
        :key="idx"
        class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] shadow-sm space-y-[var(--space-2)]"
      >
        <div class="flex items-center justify-between gap-[var(--space-2)]">
          <div class="flex items-center gap-[var(--space-1)]">
            <div class="skeleton-block size-10 shrink-0 rounded-[var(--radius-full)]" />
            <div class="space-y-1.5">
              <div class="skeleton-block h-3.5 w-24 rounded-[var(--radius-sm)]" />
              <div class="skeleton-block h-3 w-36 rounded-[var(--radius-sm)]" />
            </div>
          </div>
          <div class="skeleton-block h-7 w-16 rounded-[var(--radius-sm)]" />
        </div>

        <div class="space-y-2">
          <div class="skeleton-block h-3.5 w-full rounded-[var(--radius-sm)]" />
          <div class="skeleton-block h-3.5 w-11/12 rounded-[var(--radius-sm)]" />
          <div class="skeleton-block h-3.5 w-3/5 rounded-[var(--radius-sm)]" />
        </div>

        <div
          v-if="idx % 2 === 1"
          class="skeleton-block h-40 w-full max-w-md rounded-[var(--radius-sm)]"
        />
        <div v-else class="grid max-w-md grid-cols-2 gap-[var(--space-1)]">
          <div class="skeleton-block h-28 rounded-[var(--radius-sm)]" />
          <div class="skeleton-block h-28 rounded-[var(--radius-sm)]" />
        </div>

        <div class="flex items-center gap-[var(--space-2)] pt-[var(--space-half)]">
          <div class="skeleton-block h-7 w-16 rounded-[var(--radius-sm)]" />
          <div class="skeleton-block h-7 w-16 rounded-[var(--radius-sm)]" />
          <div class="skeleton-block h-7 w-16 rounded-[var(--radius-sm)]" />
        </div>
      </div>
    </div>

    <!-- 朋友圈紧凑时间线骨架 -->
    <div
      v-else
      class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface divide-y divide-line shadow-sm"
    >
      <div
        v-for="idx in count"
        :key="idx"
        class="flex items-start gap-[var(--space-2)] p-[var(--space-2)] md:p-[var(--space-3)]"
      >
        <div class="skeleton-block size-10 shrink-0 rounded-[var(--radius-full)]" />
        <div class="min-w-0 flex-1 space-y-[var(--space-1)]">
          <div class="skeleton-block h-4 w-24 rounded-[var(--radius-sm)]" />
          <div class="space-y-1.5">
            <div class="skeleton-block h-3.5 w-5/6 rounded-[var(--radius-sm)]" />
            <div class="skeleton-block h-3.5 w-2/3 rounded-[var(--radius-sm)]" />
          </div>
          <div
            v-if="idx % 2 === 1"
            class="grid max-w-xs grid-cols-3 gap-[var(--space-1)] pt-[var(--space-half)]"
          >
            <div class="skeleton-block aspect-square rounded-[var(--radius-sm)]" />
            <div class="skeleton-block aspect-square rounded-[var(--radius-sm)]" />
            <div class="skeleton-block aspect-square rounded-[var(--radius-sm)]" />
          </div>
          <div v-else class="skeleton-block h-32 w-48 rounded-[var(--radius-sm)]" />
          <div class="flex items-center justify-between pt-[var(--space-half)]">
            <div class="skeleton-block h-3 w-20 rounded-[var(--radius-sm)]" />
            <div class="flex items-center gap-2">
              <div class="skeleton-block h-6 w-12 rounded-[var(--radius-sm)]" />
              <div class="skeleton-block h-6 w-12 rounded-[var(--radius-sm)]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.skeleton-block {
  background: linear-gradient(
    90deg,
    var(--neutral-2) 0%,
    color-mix(in oklab, var(--surface) 74%, var(--neutral-2)) 50%,
    var(--neutral-2) 100%
  );
  background-size: 200% 100%;
  animation: feed-skeleton-shimmer 1.3s linear infinite;
}

@keyframes feed-skeleton-shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-block {
    animation: none;
    background: var(--neutral-2);
  }
}
</style>
