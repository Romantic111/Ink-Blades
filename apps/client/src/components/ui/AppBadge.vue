<script setup lang="ts">
import { computed } from 'vue';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const props = withDefaults(
  defineProps<{
    variant?: 'count' | 'dot' | 'accent' | 'neutral';
    count?: number;
    label?: string;
  }>(),
  {
    variant: 'count',
    count: 0,
    label: '',
  }
);

const displayText = computed(() => {
  if (props.label) return props.label;
  if (props.count > 99) return '99+';
  return String(props.count);
});

const classes = computed(() =>
  twMerge(
    clsx(
      'inline-flex shrink-0 items-center justify-center whitespace-nowrap font-semibold leading-none select-none',
      props.variant === 'dot' && 'size-2 rounded-[var(--radius-full)] bg-accent',
      props.variant === 'count' &&
        'min-w-[18px] h-[18px] px-1.5 rounded-[var(--radius-full)] bg-accent text-accent-ink text-[length:var(--text-xs)]',
      props.variant === 'accent' &&
        'px-2 py-0.5 rounded-[var(--radius-sm)] bg-accent-soft text-accent text-[length:var(--text-xs)]',
      props.variant === 'neutral' &&
        'px-2 py-0.5 rounded-[var(--radius-sm)] bg-subtle text-ink-2 border border-line text-[length:var(--text-xs)]'
    )
  )
);
</script>

<template>
  <span v-if="variant !== 'count' || count > 0 || label" :class="classes">
    <template v-if="variant !== 'dot'">{{ displayText }}</template>
  </span>
</template>
