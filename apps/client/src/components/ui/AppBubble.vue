<script setup lang="ts">
import AppBadge from './AppBadge.vue';

withDefaults(
  defineProps<{
    sender: string;
    body: string;
    time: string;
    mine?: boolean;
    level?: number;
  }>(),
  {
    mine: false,
    level: undefined,
  }
);
</script>

<template>
  <div class="flex items-start gap-[var(--space-1)]" :class="mine ? 'flex-row-reverse' : 'flex-row'">
    <slot name="avatar" />
    <div class="flex max-w-[74%] flex-col gap-[var(--space-half)]" :class="mine ? 'items-end' : 'items-start'">
      <div class="flex items-center gap-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3" :class="mine ? 'flex-row-reverse' : 'flex-row'">
        <span class="font-medium text-ink-2">{{ sender }}</span>
        <AppBadge v-if="level" variant="neutral" :label="'Lv' + level" />
        <time>{{ time }}</time>
      </div>
      <div
        class="rounded-[var(--radius-md)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-base)] leading-[var(--leading-base)] whitespace-pre-wrap break-words"
        :class="
          mine
            ? 'bg-accent text-accent-ink shadow-sm'
            : 'bg-surface text-ink-1 border border-line shadow-sm'
        "
      >
        {{ body }}
      </div>
    </div>
  </div>
</template>
