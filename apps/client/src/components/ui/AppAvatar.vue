<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchAuthorizedMedia } from '@/adapters/media';

const props = withDefaults(
  defineProps<{
    src?: string | null;
    name?: string;
    size?: 'sm' | 'md' | 'lg';
    hasImage?: boolean;
  }>(),
  {
    src: null,
    name: 'D',
    size: 'md',
    hasImage: false,
  }
);

const resolvedUrl = ref<string | null>(null);

watch(
  () => [props.src, props.hasImage] as const,
  async ([src, hasImage], _prev, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    if (!src || !hasImage) {
      resolvedUrl.value = null;
      return;
    }
    const url = await fetchAuthorizedMedia(src);
    if (active) {
      resolvedUrl.value = url;
    }
  },
  { immediate: true }
);

const initial = computed(() => {
  const chars = Array.from((props.name || 'D').trim());
  return chars[0] || 'D';
});

const sizeClass = computed(() => {
  if (props.size === 'sm') return 'size-8 text-[length:var(--text-xs)]';
  if (props.size === 'lg') return 'size-12 text-[length:var(--text-md)]';
  return 'size-10 text-[length:var(--text-base)]';
});
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-full)] border border-line bg-subtle font-semibold text-ink-1 select-none"
    :class="sizeClass"
  >
    <img
      v-if="resolvedUrl"
      :src="resolvedUrl"
      :alt="name"
      class="size-full object-cover"
      @error="resolvedUrl = null"
    />
    <span v-else aria-hidden="true">{{ initial }}</span>
  </span>
</template>
