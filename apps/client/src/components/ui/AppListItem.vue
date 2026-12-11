<script setup lang="ts">
import { BellOff, Pin } from 'lucide-vue-next';
import AppBadge from './AppBadge.vue';

withDefaults(
  defineProps<{
    title: string;
    subtitle?: string;
    time?: string;
    active?: boolean;
    pinned?: boolean;
    muted?: boolean;
    unread?: number;
    mentionCount?: number;
    tag?: string;
  }>(),
  {
    subtitle: '',
    time: '',
    active: false,
    pinned: false,
    muted: false,
    unread: 0,
    mentionCount: 0,
    tag: '',
  }
);

defineEmits<{
  select: [];
}>();
</script>

<template>
  <div
    class="group relative flex w-full items-center gap-[var(--space-1)] rounded-none md:rounded-[var(--radius-sm)] transition-colors"
    :class="active ? 'bg-accent-soft text-ink-1' : 'bg-transparent text-ink-1 hover:bg-subtle'"
  >
    <!-- Oat Margin 极简朱砂状态色标 -->
    <span
      aria-hidden="true"
      class="absolute left-0.5 top-2.5 bottom-2.5 w-[3px] rounded-[var(--radius-full)] transition-colors"
      :class="
        active
          ? 'bg-accent'
          : unread > 0 || mentionCount > 0
            ? 'bg-accent/55'
            : 'bg-transparent'
      "
    />
    <button
      type="button"
      class="flex min-h-[60px] min-w-0 flex-1 items-center gap-[var(--space-2)] pl-3 pr-[var(--space-2)] py-[var(--space-1)] text-left cursor-pointer"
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
            <BellOff v-if="muted" class="size-3.5 shrink-0 text-ink-3" aria-label="免打扰" />
          </div>
          <span
            v-if="time"
            class="shrink-0 text-[length:var(--text-xs)] leading-[var(--leading-xs)] text-ink-3 font-[family-name:var(--font-mono)] tabular-nums"
          >
            {{ time }}
          </span>
        </div>
        <div class="mt-[var(--space-half)] flex items-center justify-between gap-2">
          <span class="flex min-w-0 flex-1 items-center gap-1.5 truncate text-[length:var(--text-sm)] leading-[var(--leading-sm)] text-ink-2">
            <AppBadge v-if="mentionCount > 0" variant="accent" label="[有人@我]" />
            <span class="truncate">{{ subtitle || '暂无消息' }}</span>
          </span>
          <AppBadge v-if="muted && unread > 0" variant="dot" />
          <AppBadge v-else-if="unread > 0" :count="unread" />
        </div>
      </div>
    </button>
    <div
      v-if="$slots.actions"
      class="hidden md:flex items-center absolute right-[var(--space-1)] top-1/2 -translate-y-1/2 rounded-[var(--radius-sm)] bg-surface/95 p-0.5 shadow-sm opacity-0 pointer-events-none transition-opacity group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto"
    >
      <slot name="actions" />
    </div>
  </div>
</template>
