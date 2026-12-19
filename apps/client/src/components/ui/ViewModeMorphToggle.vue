<script setup lang="ts">
/**
 * 列表 / 卡片视图切换分段胶囊（与 useLayoutMorph 配套使用，双风格自适应）
 */
import { LayoutGrid, List } from 'lucide-vue-next';

export type CollectionViewMode = 'cards' | 'list';

withDefaults(
  defineProps<{
    modelValue: CollectionViewMode;
    cardsLabel?: string;
    listLabel?: string;
    ariaLabel?: string;
  }>(),
  {
    cardsLabel: '卡片',
    listLabel: '列表',
    ariaLabel: '切换展示视图',
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', mode: CollectionViewMode): void;
}>();
</script>

<template>
  <div
    class="inline-flex items-center rounded-[var(--radius-sm)] border border-line bg-canvas p-0.5 text-[length:var(--text-xs)]"
    role="radiogroup"
    :aria-label="ariaLabel"
    data-testid="view-mode-morph-toggle"
  >
    <button
      type="button"
      role="radio"
      :aria-checked="modelValue === 'cards'"
      class="inline-flex cursor-pointer items-center gap-1 rounded-[calc(var(--radius-sm)-2px)] px-2 py-0.5 font-medium transition-colors"
      :class="
        modelValue === 'cards'
          ? 'bg-accent text-accent-ink shadow-sm'
          : 'text-ink-2 hover:text-ink-1'
      "
      data-testid="view-mode-cards-btn"
      @click="modelValue !== 'cards' && emit('update:modelValue', 'cards')"
    >
      <LayoutGrid class="size-3.5" aria-hidden="true" />
      <span>{{ cardsLabel }}</span>
    </button>
    <button
      type="button"
      role="radio"
      :aria-checked="modelValue === 'list'"
      class="inline-flex cursor-pointer items-center gap-1 rounded-[calc(var(--radius-sm)-2px)] px-2 py-0.5 font-medium transition-colors"
      :class="
        modelValue === 'list'
          ? 'bg-accent text-accent-ink shadow-sm'
          : 'text-ink-2 hover:text-ink-1'
      "
      data-testid="view-mode-list-btn"
      @click="modelValue !== 'list' && emit('update:modelValue', 'list')"
    >
      <List class="size-3.5" aria-hidden="true" />
      <span>{{ listLabel }}</span>
    </button>
  </div>
</template>
