<script setup lang="ts">
/**
 * 滚动数字计数器（基于 LeiBox `number-ticker` 视觉动效理念改造）
 * 特性：数值变化时以柔和三次缓出插值过渡，强制等宽数字（tabular-nums）防抖动；
 * 遵循 prefers-reduced-motion 自动直出结果，零第三方依赖。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    value: number;
    decimals?: number;
    duration?: number;
    prefix?: string;
    suffix?: string;
  }>(),
  {
    decimals: 0,
    duration: 520,
    prefix: '',
    suffix: '',
  },
);

const displayed = ref(props.value);
let rafId = 0;

function stop(): void {
  if (rafId) {
    window.cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

function animateTo(target: number): void {
  stop();
  const safeTarget = Number.isFinite(target) ? target : 0;
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced || typeof window === 'undefined' || props.duration <= 0) {
    displayed.value = safeTarget;
    return;
  }
  const from = Number.isFinite(displayed.value) ? displayed.value : 0;
  if (Math.abs(safeTarget - from) < 1e-4) {
    displayed.value = safeTarget;
    return;
  }
  const start = window.performance.now();
  const step = (now: number) => {
    const progress = Math.min(1, (now - start) / props.duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    displayed.value = from + (safeTarget - from) * eased;
    if (progress < 1) {
      rafId = window.requestAnimationFrame(step);
    } else {
      displayed.value = safeTarget;
      rafId = 0;
    }
  };
  rafId = window.requestAnimationFrame(step);
}

const formatted = computed(() => {
  const n = Number.isFinite(displayed.value) ? displayed.value : 0;
  return props.decimals > 0 ? n.toFixed(props.decimals) : String(Math.round(n));
});

watch(
  () => props.value,
  (next) => animateTo(next),
);

onMounted(() => {
  const target = Number.isFinite(props.value) ? props.value : 0;
  displayed.value = 0;
  animateTo(target);
});

onBeforeUnmount(stop);
</script>

<template>
  <span class="tabular-nums font-[family-name:var(--font-mono)]">{{ prefix }}{{ formatted }}{{ suffix }}</span>
</template>
