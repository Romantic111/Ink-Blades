<script setup lang="ts">
import { computed, useAttrs } from 'vue';
import { cva } from 'class-variance-authority';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

defineOptions({ inheritAttrs: false });

const attrs = useAttrs();

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-medium transition-colors select-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-accent-ink hover:bg-accent-hover shadow-sm',
        secondary: 'bg-subtle text-ink-1 border border-line hover:bg-canvas',
        ghost: 'bg-transparent text-ink-2 hover:bg-subtle hover:text-ink-1',
        danger: 'bg-accent-soft text-accent border border-accent hover:bg-accent hover:text-accent-ink',
      },
      size: {
        sm: 'h-8 px-3 text-[length:var(--text-sm)] rounded-[var(--radius-sm)]',
        md: 'h-10 px-4 text-[length:var(--text-base)] rounded-[var(--radius-sm)]',
        lg: 'h-12 px-6 text-[length:var(--text-md)] rounded-[var(--radius-md)]',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    size?: 'sm' | 'md' | 'lg';
    type?: 'button' | 'submit' | 'reset';
    loading?: boolean;
    disabled?: boolean;
    block?: boolean;
  }>(),
  {
    variant: 'primary',
    size: 'md',
    type: 'button',
    loading: false,
    disabled: false,
    block: false,
  }
);

const restAttrs = computed(() => {
  const { class: _class, ...rest } = attrs;
  return rest;
});

const classes = computed(() =>
  twMerge(
    clsx(
      buttonVariants({ variant: props.variant, size: props.size }),
      props.block && 'w-full',
      attrs.class as string | string[] | Record<string, boolean> | undefined
    )
  )
);
</script>

<template>
  <button
    v-bind="restAttrs"
    :type="type"
    :disabled="disabled || loading"
    :aria-busy="loading"
    :class="[classes, loading && 'ib-btn-shimmer-loading relative overflow-hidden']"
  >
    <slot />
  </button>
</template>

<style scoped>
.ib-btn-shimmer-loading::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    110deg,
    transparent 20%,
    color-mix(in oklab, currentColor 24%, transparent) 50%,
    transparent 80%
  );
  transform: translate3d(-115%, 0, 0);
}

@media (prefers-reduced-motion: no-preference) {
  .ib-btn-shimmer-loading::after {
    animation: ib-btn-sweep 1.25s cubic-bezier(0.35, 0, 0.25, 1) infinite;
    will-change: transform;
  }
}

@keyframes ib-btn-sweep {
  0% {
    transform: translate3d(-115%, 0, 0);
  }
  100% {
    transform: translate3d(115%, 0, 0);
  }
}
</style>
