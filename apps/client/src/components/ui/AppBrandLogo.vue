<script setup lang="ts">
import { computed } from 'vue';
import brandLogoUrl from '@/assets/ink-blades-logo.png';

const props = withDefaults(
  defineProps<{
    size?: 'sm' | 'md' | 'lg';
  }>(),
  {
    size: 'sm',
  }
);

const boxClass = computed(() => {
  if (props.size === 'lg') return 'size-14 rounded-[var(--radius-md)]';
  if (props.size === 'md') return 'size-9 rounded-[var(--radius-sm)]';
  return 'size-8 rounded-[var(--radius-sm)]';
});
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center overflow-hidden border border-line bg-surface shadow-sm select-none"
    :class="boxClass"
  >
    <img
      :src="brandLogoUrl"
      alt="Ink & Blades"
      class="size-full scale-[1.08] object-cover"
      data-testid="brand-logo-img"
    />
  </span>
</template>
