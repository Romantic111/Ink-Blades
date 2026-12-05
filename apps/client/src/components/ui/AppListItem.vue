<script setup lang="ts">
import { Pin } from 'lucide-vue-next';
import AppBadge from './AppBadge.vue';

withDefaults(
  defineProps<{
    title: string;
    subtitle?: string;
    time?: string;
    active?: boolean;
    pinned?: boolean;
    unread?: number;
    tag?: string;
  }>(),
  {
    subtitle: '',
    time: '',
    active: false,
    pinned: false,
    unread: 0,
    tag: '',
  }
);

defineEmits<{
  select: [];
}>();
</script>

<template>
  <button
    type="button"
    class="flex w-full items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left transition-colors cursor-pointer"
    :class="active ? 'bg-accent-soft text-ink-1' : 'bg-transparent text-ink-1 hover:bg-subtle'"
    @click="$emit('select')"
  >
    <slot name="leading" />
    <div class="min-w-0 flex-1">
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-1.5">
          <span class="truncate text-[length:var(--text-base)] leading-[var(--leading-base)] font-semibold">
            {{ title }}
          </span>
          <AppBadge v-if="tag" variant="neutral" :label="tag" />
          <Pin v-if="pinned" class="size-3.5 shrink-0 text-accent" aria-label="置顶" />
        </div>
        <span v-if="time" class="shrink-0 text-[length:var(--text-xs)] leading-[var(--leading-xs)] text-ink-3">
          {{ time }}
        </span>
      </div>
      <div class="mt-[var(--space-half)] flex items-center justify-between gap-2">
        <span class="truncate text-[length:var(--text-sm)] leading-[var(--leading-sm)] text-ink-2">
          {{ subtitle || '暂无消息' }}
        </span>
        <AppBadge :count="unread" />
      </div>
    </div>
  </button>
</template>
