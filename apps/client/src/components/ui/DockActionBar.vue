<script setup lang="ts">
/**
 * 弹性快捷操作坞（基于 LeiBox `spring-dock / quick-actions` 交互体验重构）
 * 特性：用于广场侧栏、个人页等高频创作入口，图标微抬 + 强调微光 + 双风格质感；
 * 全量使用设计 Token，无硬编码色值。
 */
import type { Component } from 'vue';

export interface DockActionItem {
  key: string;
  label: string;
  hint?: string;
  icon: Component;
  primary?: boolean;
  testId?: string;
}

withDefaults(
  defineProps<{
    items: DockActionItem[];
    columns?: 1 | 2;
  }>(),
  {
    columns: 2,
  },
);

const emit = defineEmits<{
  trigger: [key: string];
}>();
</script>

<template>
  <div
    class="grid gap-1.5"
    :class="columns === 1 ? 'grid-cols-1' : 'grid-cols-2'"
  >
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      :data-testid="item.testId"
      class="ib-dock-btn group flex min-h-[48px] cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border px-2.5 py-2 text-left transition-all duration-200 focus-visible:outline-2 focus-visible:outline-accent"
      :class="
        item.primary
          ? 'border-accent/40 bg-accent-soft text-accent hover:border-accent'
          : 'border-hairline bg-well/70 text-ink-1 hover:border-accent/35 hover:bg-subtle'
      "
      @click="emit('trigger', item.key)"
    >
      <span
        class="ib-dock-icon flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105"
        :class="item.primary ? 'bg-accent text-accent-ink shadow-sm' : 'bg-surface text-accent border border-hairline'"
        aria-hidden="true"
      >
        <component :is="item.icon" class="size-4" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-[length:var(--text-xs)] font-semibold leading-tight">
          {{ item.label }}
        </span>
        <span v-if="item.hint" class="mt-0.5 block truncate text-[11px] leading-tight text-ink-3">
          {{ item.hint }}
        </span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.ib-dock-btn:active {
  transform: scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .ib-dock-btn,
  .ib-dock-icon {
    transition-duration: 0.01ms !important;
    transform: none !important;
  }
}
</style>
