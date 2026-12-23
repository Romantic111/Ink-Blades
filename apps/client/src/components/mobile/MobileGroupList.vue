<script setup lang="ts">
/**
 * 移动端统一分组列表卡片（对标 QQ / 微信原生分组条目规范）
 * 统一规范：56px 行高、36px 图标胶囊、hairline 分割线、一致的左右留白与按压反馈；
 * 全量基于 CSS Design Token，无缝适配「墨刃默认」与「霜琉璃」双风格及明暗模式。
 */
import type { Component } from 'vue';
import { ChevronRight } from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';

export interface MobileListRow {
  key: string;
  label: string;
  desc?: string;
  icon: Component;
  tone?: 'solid' | 'soft' | 'subtle';
  badge?: number;
  dot?: boolean;
  hint?: string;
  accentLabel?: boolean;
  testId?: string;
}

const props = withDefaults(
  defineProps<{
    title?: string;
    ariaLabel?: string;
    items: MobileListRow[];
  }>(),
  {
    title: '',
    ariaLabel: '',
  },
);

const emit = defineEmits<{
  select: [key: string];
}>();
</script>

<template>
  <div class="space-y-1.5">
    <div
      v-if="title"
      class="px-1.5 text-[11px] font-semibold tracking-wide text-ink-3"
    >
      {{ title }}
    </div>
    <section
      :aria-label="props.ariaLabel || props.title || '功能分组'"
      class="ib-mobile-group overflow-hidden rounded-[var(--radius-md)] border border-hairline bg-surface divide-y divide-hairline shadow-sm"
    >
      <button
        v-for="item in items"
        :key="item.key"
        type="button"
        :data-testid="item.testId"
        class="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors active:bg-subtle"
        @click="emit('select', item.key)"
      >
        <span class="flex min-w-0 items-center gap-3">
          <span
            class="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)]"
            :class="
              item.tone === 'solid'
                ? 'bg-accent text-accent-ink shadow-sm'
                : item.tone === 'subtle'
                  ? 'border border-hairline bg-well text-accent'
                  : 'bg-accent-soft text-accent'
            "
            aria-hidden="true"
          >
            <component :is="item.icon" class="size-4.5" />
          </span>
          <span class="min-w-0 flex-1">
            <span
              class="block truncate text-[length:var(--text-sm)] font-semibold leading-snug"
              :class="item.accentLabel ? 'text-accent' : 'text-ink-1'"
            >
              {{ item.label }}
            </span>
            <span
              v-if="item.desc"
              class="mt-0.5 block truncate text-[length:var(--text-xs)] leading-snug text-ink-3"
            >
              {{ item.desc }}
            </span>
          </span>
        </span>

        <span class="flex shrink-0 items-center gap-2">
          <span
            v-if="item.hint"
            class="text-[length:var(--text-xs)] font-medium text-accent"
          >
            {{ item.hint }}
          </span>
          <AppBadge v-if="item.badge && item.badge > 0" :count="item.badge" />
          <AppBadge v-else-if="item.dot" variant="dot" />
          <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
        </span>
      </button>
    </section>
  </div>
</template>
