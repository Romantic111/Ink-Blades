<script setup lang="ts">
/**
 * 顶部下拉刷新滚动容器
 * - 仅在 scrollTop <= 0 时响应向下拖拽，阈值默认 70px
 * - 实时展示下拉进度环形反馈，刷新中禁止重复触发
 * - 刷新完成保持 400ms 提示「N 条已更新」后平滑收起
 * - 尊重 prefers-reduced-motion，底部继续承载翻页加载更多逻辑
 */
import { computed, onUnmounted, ref } from 'vue';
import { Check } from 'lucide-vue-next';

export type PullPhase = 'idle' | 'pulling' | 'ready' | 'refreshing' | 'done';

const props = withDefaults(
  defineProps<{
    threshold?: number;
    disabled?: boolean;
    onRefresh: () => Promise<number>;
    contentClass?: string;
  }>(),
  {
    threshold: 70,
    disabled: false,
    contentClass: '',
  }
);

const scrollRef = ref<HTMLElement | null>(null);
const phase = ref<PullPhase>('idle');
const pullY = ref(0);
const updatedCount = ref(0);

const RING_CIRCUMFERENCE = 2 * Math.PI * 8; // 50.265

let tracking = false;
let startY = 0;
let startX = 0;
let horizontalCancelled = false;
let activePointerId: number | null = null;
let inFlight = false;
let dwellTimer: ReturnType<typeof setTimeout> | null = null;

const progress = computed(() => Math.min(1, pullY.value / props.threshold));
const ringDashOffset = computed(() => RING_CIRCUMFERENCE * (1 - progress.value));
const isDragging = computed(() => tracking && (phase.value === 'pulling' || phase.value === 'ready'));
const indicatorHeight = computed(() => (phase.value === 'idle' ? 0 : pullY.value));

const statusText = computed(() => {
  if (phase.value === 'pulling') return `继续下拉刷新 · ${Math.round(progress.value * 100)}%`;
  if (phase.value === 'ready') return '松手立即刷新';
  if (phase.value === 'refreshing') return '正在获取最新内容...';
  if (phase.value === 'done') return `${updatedCount.value} 条已更新`;
  return '';
});

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('button, a, input, textarea, select, label, dialog, [role="button"]'));
}

function canStartPull(target: EventTarget | null): boolean {
  if (props.disabled || inFlight || phase.value === 'refreshing' || phase.value === 'done') {
    return false;
  }
  const el = scrollRef.value;
  if (!el || el.scrollTop > 0) return false;
  return !isInteractiveTarget(target);
}

function updatePullDistance(deltaY: number): void {
  if (deltaY <= 0) {
    pullY.value = 0;
    phase.value = 'idle';
    return;
  }
  const t = props.threshold;
  const damped = deltaY <= t ? deltaY : t + (deltaY - t) * 0.45;
  pullY.value = Math.min(116, Math.round(damped));
  phase.value = pullY.value >= t ? 'ready' : 'pulling';
}

function handleTouchStart(event: TouchEvent): void {
  if (event.touches.length !== 1) return;
  if (!canStartPull(event.target)) return;
  tracking = true;
  horizontalCancelled = false;
  startY = event.touches[0].clientY;
  startX = event.touches[0].clientX;
}

function handleTouchMove(event: TouchEvent): void {
  if (!tracking || horizontalCancelled || event.touches.length !== 1) return;
  const el = scrollRef.value;
  if (!el || el.scrollTop > 0 || inFlight) {
    tracking = false;
    pullY.value = 0;
    phase.value = 'idle';
    return;
  }
  const dy = event.touches[0].clientY - startY;
  const dx = event.touches[0].clientX - startX;
  if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
    horizontalCancelled = true;
    pullY.value = 0;
    phase.value = 'idle';
    return;
  }
  if (dy > 0) {
    if (event.cancelable) event.preventDefault();
    updatePullDistance(dy);
  }
}

function bindWindowRelease(): void {
  window.addEventListener('pointerup', releasePull);
  window.addEventListener('pointercancel', releasePull);
}

function unbindWindowRelease(): void {
  window.removeEventListener('pointerup', releasePull);
  window.removeEventListener('pointercancel', releasePull);
}

function handlePointerDown(event: PointerEvent): void {
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  if (!canStartPull(event.target)) return;
  tracking = true;
  horizontalCancelled = false;
  activePointerId = event.pointerId;
  startY = event.clientY;
  startX = event.clientX;
  bindWindowRelease();
}

function handlePointerMove(event: PointerEvent): void {
  if (!tracking || event.pointerId !== activePointerId) return;
  const el = scrollRef.value;
  if (!el || el.scrollTop > 0 || inFlight) {
    tracking = false;
    activePointerId = null;
    pullY.value = 0;
    phase.value = 'idle';
    return;
  }
  const dy = event.clientY - startY;
  const dx = event.clientX - startX;
  if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
    horizontalCancelled = true;
    tracking = false;
    activePointerId = null;
    pullY.value = 0;
    phase.value = 'idle';
    return;
  }
  if (dy > 0) {
    updatePullDistance(dy);
  }
}

function releasePull(): void {
  unbindWindowRelease();
  if (!tracking) return;
  tracking = false;
  activePointerId = null;
  if (pullY.value >= props.threshold && !inFlight && !props.disabled) {
    void executeRefresh();
  } else if (!inFlight) {
    pullY.value = 0;
    phase.value = 'idle';
  }
}

async function executeRefresh(): Promise<void> {
  if (inFlight || props.disabled) return;
  inFlight = true;
  phase.value = 'refreshing';
  pullY.value = 44;

  try {
    const count = await props.onRefresh();
    updatedCount.value = Math.max(0, Number.isFinite(count) ? Math.floor(count) : 0);
    phase.value = 'done';
    pullY.value = 44;
    await new Promise<void>((resolve) => {
      dwellTimer = setTimeout(resolve, 400);
    });
  } catch {
    // 刷新失败由列表层展示错误卡片与重试按钮
  } finally {
    if (dwellTimer) {
      clearTimeout(dwellTimer);
      dwellTimer = null;
    }
    pullY.value = 0;
    phase.value = 'idle';
    inFlight = false;
  }
}

function triggerRefresh(): void {
  if (inFlight || props.disabled) return;
  scrollRef.value?.scrollTo({ top: 0, behavior: 'smooth' });
  void executeRefresh();
}

onUnmounted(() => {
  unbindWindowRelease();
  if (dwellTimer) clearTimeout(dwellTimer);
});

defineExpose({
  triggerRefresh,
  get phase() {
    return phase.value;
  },
  get scrollElement() {
    return scrollRef.value;
  },
});
</script>

<template>
  <div
    ref="scrollRef"
    class="min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
    :class="[contentClass, isDragging ? 'select-none' : '']"
    data-testid="ptr-container"
    @touchstart="handleTouchStart"
    @touchmove="handleTouchMove"
    @touchend="releasePull"
    @touchcancel="releasePull"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerup="releasePull"
    @pointercancel="releasePull"
  >
    <!-- 下拉刷新指示条（高精进度环 / 完成状态提示 / 禁止重复触发） -->
    <div
      class="ptr-indicator flex items-center justify-center overflow-hidden"
      :class="isDragging ? 'transition-none' : 'transition-[height,opacity] duration-200 ease-out'"
      :style="{
        height: `${indicatorHeight}px`,
        opacity: indicatorHeight > 4 ? 1 : 0,
      }"
      :data-phase="phase"
      data-testid="ptr-indicator"
    >
      <div class="flex items-center gap-2 rounded-[var(--radius-full)] border border-line bg-surface px-3 py-1 text-[length:var(--text-xs)] text-ink-2 shadow-sm">
        <span
          v-if="phase === 'done'"
          class="inline-flex size-4 items-center justify-center rounded-[var(--radius-full)] bg-accent-soft text-accent"
        >
          <Check class="size-3" />
        </span>

        <span
          v-else-if="phase === 'refreshing'"
          class="ptr-loading-bar h-1.5 w-8 overflow-hidden rounded-[var(--radius-full)] bg-subtle"
          aria-hidden="true"
        >
          <span class="ptr-loading-fill block h-full w-1/2 rounded-[var(--radius-full)] bg-accent" />
        </span>

        <svg
          v-else
          class="size-4 -rotate-90 text-accent"
          viewBox="0 0 20 20"
          aria-hidden="true"
        >
          <circle
            cx="10"
            cy="10"
            r="8"
            fill="none"
            stroke="currentColor"
            stroke-opacity="0.2"
            stroke-width="2"
          />
          <circle
            cx="10"
            cy="10"
            r="8"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            :stroke-dasharray="RING_CIRCUMFERENCE"
            :stroke-dashoffset="ringDashOffset"
          />
        </svg>

        <span
          class="font-medium"
          :class="phase === 'done' || phase === 'ready' ? 'text-accent' : 'text-ink-2'"
          data-testid="ptr-status-text"
        >
          {{ statusText }}
        </span>
      </div>
    </div>

    <slot />
  </div>
</template>

<style scoped>
.ptr-loading-fill {
  animation: ptr-slide 1s ease-in-out infinite;
}

@keyframes ptr-slide {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(200%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ptr-indicator {
    transition-duration: 0.01ms !important;
  }
  .ptr-loading-fill {
    animation: none;
    width: 100%;
  }
}
</style>
