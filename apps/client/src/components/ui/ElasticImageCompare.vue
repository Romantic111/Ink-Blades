<script setup lang="ts">
/**
 * 弹性双图对比滑杆（改编自 LeiBox image-compare 弯曲分隔线与快甩惯性物理模型）
 * 支持卡面改版前后、插画精修对比，自动解析鉴权媒体地址，双风格全 Token 配色。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { fetchAuthorizedMedia } from '@/adapters/media';

const props = withDefaults(
  defineProps<{
    beforeSrc: string;
    afterSrc: string;
    beforeLabel?: string;
    afterLabel?: string;
    heightClass?: string;
    ariaLabel?: string;
  }>(),
  {
    beforeLabel: '图 1',
    afterLabel: '图 2',
    heightClass: 'h-72 sm:h-80',
    ariaLabel: '双图对比滑杆',
  },
);

const sliderRef = ref<HTMLElement | null>(null);
const resolvedBefore = ref('');
const resolvedAfter = ref('');
const width = ref(480);
const height = ref(320);
const held = ref(false);
const reducedMotion = ref(false);

const position = ref(0.5);
const bendPx = ref(0);

let destination: number | null = null;
let ends = 0.5;
let velocity = 0;
let previousTime = 0;
let rafId = 0;
let resizeObserver: ResizeObserver | null = null;
let mediaQuery: MediaQueryList | null = null;

interface DragInfo {
  pointerId: number;
  speed: number;
  time: number;
  last: number;
}
let drag: DragInfo | null = null;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

const dividerX = computed(() => position.value * width.value);

const dividerPath = computed(() => {
  const x = dividerX.value;
  const h = height.value;
  const bend = bendPx.value;
  const top = (x - bend).toFixed(2);
  const ctrl = (x + bend).toFixed(2);
  return `M ${top} 0 Q ${ctrl} ${(h / 2).toFixed(2)} ${top} ${h.toFixed(2)}`;
});

const clipPathStyle = computed(() => {
  const x = dividerX.value;
  const h = height.value;
  const bend = bendPx.value;
  const top = (x - bend).toFixed(2);
  const ctrl = (x + bend).toFixed(2);
  return {
    clipPath: `path("M 0 0 L ${top} 0 Q ${ctrl} ${(h / 2).toFixed(2)} ${top} ${h.toFixed(2)} L 0 ${h.toFixed(2)} Z")`,
  };
});

const leftTagOpacity = computed(() => clamp((position.value - 0.14) * 4, 0, 1));
const rightTagOpacity = computed(() => clamp((0.86 - position.value) * 4, 0, 1));
const ariaPercent = computed(() => Math.round(position.value * 100));

function updateVisualBend(): void {
  bendPx.value = reducedMotion.value
    ? 0
    : clamp((position.value - ends) * width.value * 0.42, -12, 12);
}

function settle(): void {
  if (rafId) {
    window.cancelAnimationFrame(rafId);
    rafId = 0;
  }
  position.value = destination ?? position.value;
  destination = null;
  ends = position.value;
  velocity = 0;
  updateVisualBend();
}

function step(now: number): void {
  rafId = 0;
  const dt = Math.min(0.033, Math.max(0, (now - previousTime) / 1000));
  previousTime = now;

  if (destination !== null) {
    position.value += (destination - position.value) * (1 - Math.pow(4e-4, dt));
    if (Math.abs(destination - position.value) < 5e-4) {
      position.value = destination;
      destination = null;
    }
  }

  velocity += ((position.value - ends) * 620 - velocity * 44) * dt;
  ends += velocity * dt;
  updateVisualBend();

  if (
    destination === null &&
    Math.abs(position.value - ends) < 6e-4 &&
    Math.abs(velocity) < 2e-3
  ) {
    settle();
    return;
  }
  rafId = window.requestAnimationFrame(step);
}

function wake(): void {
  if (typeof window === 'undefined') return;
  if (reducedMotion.value || document.hidden) {
    settle();
    return;
  }
  if (rafId) return;
  previousTime = window.performance.now();
  rafId = window.requestAnimationFrame(step);
}

function glide(target: number): void {
  destination = clamp(target, 0, 1);
  wake();
}

function ratioFromClientX(clientX: number): number {
  const el = sliderRef.value;
  if (!el) return 0.5;
  const rect = el.getBoundingClientRect();
  if (!rect.width) return 0.5;
  return clamp((clientX - rect.left) / rect.width, 0, 1);
}

function endDrag(): void {
  if (!drag) return;
  const pointerId = drag.pointerId;
  drag = null;
  held.value = false;
  if (sliderRef.value?.hasPointerCapture(pointerId)) {
    sliderRef.value.releasePointerCapture(pointerId);
  }
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || drag) return;
  event.preventDefault();
  const value = ratioFromClientX(event.clientX);
  drag = {
    pointerId: event.pointerId,
    speed: 0,
    time: window.performance.now(),
    last: value,
  };
  held.value = true;
  sliderRef.value?.setPointerCapture(event.pointerId);
  glide(value);
}

function onPointerMove(event: PointerEvent): void {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const value = ratioFromClientX(event.clientX);
  const now = window.performance.now();
  drag.speed = (value - drag.last) / Math.max(1, now - drag.time);
  drag.last = value;
  drag.time = now;
  destination = null;
  position.value = value;
  updateVisualBend();
  wake();
}

function onPointerUp(event: PointerEvent): void {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const { speed, time } = drag;
  endDrag();
  // 快甩惯性吸附到左右边缘
  if (window.performance.now() - time <= 85 && Math.abs(speed) > 24e-4) {
    glide(speed > 0 ? 1 : 0);
  }
}

function onPointerCancel(event: PointerEvent): void {
  if (drag && drag.pointerId === event.pointerId) {
    endDrag();
  }
}

function onKeyDown(event: KeyboardEvent): void {
  const base = destination ?? position.value;
  let next: number | null = null;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = base - 0.1;
  else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = base + 0.1;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = 1;
  if (next === null) return;
  event.preventDefault();
  glide(next);
}

async function resolveSrc(src: string): Promise<string> {
  if (!src) return '';
  if (!src.startsWith('/api/')) return src;
  return (await fetchAuthorizedMedia(src)) || '';
}

watch(
  () => [props.beforeSrc, props.afterSrc] as const,
  async ([b, a], _prev, onCleanup) => {
    let alive = true;
    onCleanup(() => {
      alive = false;
    });
    const [rb, ra] = await Promise.all([resolveSrc(b), resolveSrc(a)]);
    if (!alive) return;
    resolvedBefore.value = rb;
    resolvedAfter.value = ra;
  },
  { immediate: true },
);

function onReducedMotionChange(event: MediaQueryListEvent): void {
  reducedMotion.value = event.matches;
  if (reducedMotion.value) settle();
}

onMounted(() => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion.value = mediaQuery.matches;
    mediaQuery.addEventListener('change', onReducedMotionChange);
  }
  if (sliderRef.value) {
    const rect = sliderRef.value.getBoundingClientRect();
    if (rect.width > 0) width.value = rect.width;
    if (rect.height > 0) height.value = rect.height;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.contentRect.width > 0) width.value = entry.contentRect.width;
        if (entry.contentRect.height > 0) height.value = entry.contentRect.height;
      });
      resizeObserver.observe(sliderRef.value);
    }
  }
});

onBeforeUnmount(() => {
  if (rafId) window.cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();
  mediaQuery?.removeEventListener('change', onReducedMotionChange);
});
</script>

<template>
  <div
    ref="sliderRef"
    class="ib-img-compare relative w-full overflow-hidden rounded-[var(--radius-md)] border border-line bg-well select-none touch-none cursor-ew-resize focus-visible:outline-2 focus-visible:outline-accent"
    :class="heightClass"
    role="slider"
    tabindex="0"
    :aria-label="ariaLabel"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="ariaPercent"
    :aria-valuetext="`已展示 ${ariaPercent}% 左侧对比图`"
    :data-held="held ? 'true' : 'false'"
    data-testid="elastic-image-compare"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture="endDrag"
    @keydown="onKeyDown"
  >
    <!-- 右侧 / 底层对照图 -->
    <img
      v-if="resolvedAfter"
      :src="resolvedAfter"
      :alt="afterLabel"
      draggable="false"
      class="pointer-events-none absolute inset-0 size-full object-contain"
    />

    <!-- 左侧 / 顶层裁剪图（随弯曲贝塞尔路径实时裁剪） -->
    <div
      class="pointer-events-none absolute inset-0"
      :style="clipPathStyle"
    >
      <img
        v-if="resolvedBefore"
        :src="resolvedBefore"
        :alt="beforeLabel"
        draggable="false"
        class="size-full object-contain"
      />
    </div>

    <!-- 左右角标 -->
    <span
      class="ib-cmp-tag left-2.5"
      :style="{ opacity: String(leftTagOpacity) }"
    >
      {{ beforeLabel }}
    </span>
    <span
      class="ib-cmp-tag right-2.5"
      :style="{ opacity: String(rightTagOpacity) }"
    >
      {{ afterLabel }}
    </span>

    <!-- 弹性弯曲中轴线 -->
    <svg
      class="pointer-events-none absolute inset-0 size-full"
      :viewBox="`0 0 ${width} ${height}`"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        class="ib-cmp-line-shadow"
        :d="dividerPath"
      />
      <path
        class="ib-cmp-line-stroke"
        :d="dividerPath"
      />
    </svg>

    <!-- 中央拖拽圆钮 -->
    <span
      class="ib-cmp-knob"
      :style="{ left: `${dividerX}px` }"
      aria-hidden="true"
    >
      <svg width="16" height="10" viewBox="0 0 16 10">
        <path
          d="M5 1 1 5l4 4M11 1l4 4-4 4"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </span>
  </div>
</template>

<style scoped>
.ib-cmp-tag {
  position: absolute;
  top: 10px;
  z-index: 4;
  pointer-events: none;
  border-radius: var(--radius-full);
  border: 1px solid var(--neutral-3);
  background-color: color-mix(in oklab, var(--surface) 84%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  padding: 2px 9px;
  font-size: 11px;
  font-weight: 600;
  color: var(--ink-1);
  transition: opacity 140ms ease;
}

.ib-cmp-line-shadow {
  fill: none;
  stroke: color-mix(in oklab, var(--ink-1) 36%, transparent);
  stroke-width: 5px;
}

.ib-cmp-line-stroke {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2.2px;
}

.ib-cmp-knob {
  position: absolute;
  top: 50%;
  z-index: 5;
  display: inline-flex;
  width: 34px;
  height: 34px;
  transform: translate(-50%, -50%);
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  border: 2px solid var(--accent);
  background-color: var(--surface);
  color: var(--accent);
  box-shadow: var(--shadow-md);
  pointer-events: none;
  transition: transform 160ms var(--ease-snappy);
}

.ib-img-compare[data-held='true'] .ib-cmp-knob {
  transform: translate(-50%, -50%) scale(1.08);
  background-color: var(--accent);
  color: var(--accent-ink);
}
</style>
