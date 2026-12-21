<script setup lang="ts">
/**
 * 指针追光质感卡片（基于 LeiBox `spotlight-card` 与 Modern Web Guidance 容器查询卡片规范打造）
 * 特性：
 * - 使用语义化 <article> 与 container-type: inline-size，子内容可按卡片自身宽度响应；
 * - 鼠标悬停时以极克制的 CSS 变量坐标绘制柔和微光，不干扰正文对比度；
 * - 触屏设备与 prefers-reduced-motion 自动静默降级；全量基于 CSS Token，双风格通配。
 */
import { ref } from 'vue';

withDefaults(
  defineProps<{
    padding?: 'none' | 'sm' | 'md' | 'lg';
    elevated?: boolean;
    interactive?: boolean;
  }>(),
  {
    padding: 'md',
    elevated: false,
    interactive: false,
  },
);

const cardRef = ref<HTMLElement | null>(null);
const spotX = ref(-200);
const spotY = ref(-200);
const active = ref(false);

function handlePointerMove(event: PointerEvent): void {
  if (event.pointerType === 'touch') return;
  const el = cardRef.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  spotX.value = event.clientX - rect.left;
  spotY.value = event.clientY - rect.top;
  active.value = true;
}

function handlePointerLeave(): void {
  active.value = false;
}
</script>

<template>
  <article
    ref="cardRef"
    class="ib-spotlight-card relative overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface"
    :class="[
      padding === 'sm' ? 'p-[var(--space-2)]' : padding === 'md' ? 'p-[var(--space-3)]' : padding === 'lg' ? 'p-[var(--space-4)]' : '',
      elevated ? 'shadow-md' : 'shadow-sm',
      interactive ? 'ib-spotlight-card--interactive' : '',
    ]"
    :style="{
      '--spot-x': `${spotX}px`,
      '--spot-y': `${spotY}px`,
      '--spot-opacity': active ? '1' : '0',
    }"
    @pointermove="handlePointerMove"
    @pointerleave="handlePointerLeave"
  >
    <span class="ib-spotlight-glow pointer-events-none absolute inset-0" aria-hidden="true" />
    <div class="relative z-10 min-w-0">
      <slot />
    </div>
  </article>
</template>

<style scoped>
.ib-spotlight-card {
  container-type: inline-size;
  transition:
    border-color 200ms ease,
    box-shadow 220ms ease,
    transform 240ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1));
}

.ib-spotlight-card:hover {
  border-color: color-mix(in oklab, var(--accent) 34%, var(--neutral-3));
}

.ib-spotlight-card--interactive:hover {
  transform: translate3d(0, -1px, 0);
  box-shadow: var(--shadow-md);
}

.ib-spotlight-glow {
  opacity: var(--spot-opacity, 0);
  transition: opacity 260ms ease;
  background: radial-gradient(
    240px circle at var(--spot-x, -200px) var(--spot-y, -200px),
    color-mix(in oklab, var(--accent) 10%, transparent),
    transparent 70%
  );
}

@media (hover: none), (prefers-reduced-motion: reduce) {
  .ib-spotlight-glow {
    display: none;
  }

  .ib-spotlight-card--interactive:hover {
    transform: none;
  }
}
</style>
