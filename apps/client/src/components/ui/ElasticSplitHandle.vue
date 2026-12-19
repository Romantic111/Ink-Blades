<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = withDefaults(
  defineProps<{
    modelValue: number;
    min?: number;
    max?: number;
    defaultWidth?: number;
    ariaLabel?: string;
    controlsId?: string;
  }>(),
  {
    min: 220,
    max: 420,
    defaultWidth: 288,
    ariaLabel: '拖拽调整侧边栏宽度',
    controlsId: undefined,
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: number): void;
  (e: 'commit', value: number): void;
  (e: 'drag-state', dragging: boolean): void;
}>();

const handleRef = ref<HTMLElement | null>(null);
const hovered = ref(false);
const focused = ref(false);
const dragging = ref(false);
const reducedMotion = ref(false);

// 弹性贝塞尔弯曲曲线状态（源自 LeiBox elastic-panel-resize 物理模型）
const bend = ref(0);
const offset = ref(0);
const reveal = ref(0);
const thickness = ref(3.5);
const length = ref(44);
const liveAnnouncement = ref('');

let bendVel = 0;
let offsetVel = 0;
let rafId = 0;
let lastTime = 0;
let hideTimer = 0;
let visible = false;
let mediaQuery: MediaQueryList | null = null;

interface DragSession {
  pointerId: number;
  startX: number;
  startWidth: number;
  rawWidth: number;
  lastRawWidth: number;
  speed: number;
  lastEventTime: number;
}

let dragSession: DragSession | null = null;

function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

function clampWidth(value: number): number {
  return Math.round(clamp(value, props.min, props.max));
}

const svgPath = computed(() => {
  const x = 20 + offset.value;
  const half = length.value / 2;
  const ctrlX = x + bend.value * 2;
  return `M ${x.toFixed(2)} ${(60 - half).toFixed(2)} Q ${ctrlX.toFixed(2)} 60 ${x.toFixed(2)} ${(60 + half).toFixed(2)}`;
});

const strokeColor = computed(() =>
  dragging.value || hovered.value || focused.value
    ? 'var(--split-handle-active)'
    : 'var(--split-handle-idle)',
);

function stopLoop(): void {
  if (rafId) {
    window.cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

function tick(now: number): void {
  rafId = 0;
  const dt = Math.min(Math.max(0, (now - lastTime) / 1000) || 1 / 60, 1 / 30);
  lastTime = now;

  const active = dragSession;
  const excess = active ? active.rawWidth - clampWidth(active.rawWidth) : 0;
  const pull = clamp(Math.abs(excess) / 72, 0, 1);
  const speed = active && now - active.lastEventTime < 75 ? active.speed : 0;
  const direction = clamp(speed / 950, -1, 1);

  const bendTarget = direction * 4.5 * (1 - pull);
  const offsetTarget = direction * 5.5 * (1 - pull) + Math.sign(excess) * 4.5 * pull;
  const motion = Math.max(Math.abs(direction) * (1 - pull), pull);

  const revealTarget = visible ? 1 : 0.35;
  const thicknessTarget = visible ? 4.8 - 1.4 * motion - 0.6 * pull : 2.6;
  const lengthTarget = visible ? 52 + 24 * motion + 14 * pull : 34;

  if (reducedMotion.value) {
    bend.value = 0;
    offset.value = 0;
    bendVel = 0;
    offsetVel = 0;
    reveal.value = revealTarget;
    thickness.value = visible ? 4.4 : 2.6;
    length.value = visible ? 52 : 34;
    return;
  }

  // 四步子步积分保持弯曲弹性稳定不发散
  for (let i = 0; i < 4; i++) {
    const step = dt / 4;
    bendVel += ((bendTarget - bend.value) * 680 - bendVel * 34) * step;
    bend.value += bendVel * step;
    offsetVel += ((offsetTarget - offset.value) * 680 - offsetVel * 34) * step;
    offset.value += offsetVel * step;
  }

  const alpha = 1 - Math.exp(-28 * dt);
  reveal.value += (revealTarget - reveal.value) * alpha;
  thickness.value += (thicknessTarget - thickness.value) * alpha;
  length.value += (lengthTarget - length.value) * alpha;

  const shaping =
    Math.abs(bendTarget - bend.value) > 0.02 ||
    Math.abs(bendVel) > 0.04 ||
    Math.abs(offsetTarget - offset.value) > 0.02 ||
    Math.abs(offsetVel) > 0.04;
  const morphing =
    Math.abs(thicknessTarget - thickness.value) > 0.02 ||
    Math.abs(lengthTarget - length.value) > 0.05 ||
    Math.abs(revealTarget - reveal.value) > 0.005;

  if (shaping || morphing || (active && Math.abs(speed) > 1)) {
    rafId = window.requestAnimationFrame(tick);
  } else {
    bend.value = active ? bendTarget : 0;
    offset.value = active ? offsetTarget : 0;
    bendVel = 0;
    offsetVel = 0;
    reveal.value = revealTarget;
    thickness.value = thicknessTarget;
    length.value = lengthTarget;
  }
}

function wake(): void {
  if (typeof window === 'undefined') return;
  if (reducedMotion.value) {
    stopLoop();
    tick(window.performance.now());
    return;
  }
  if (!rafId) {
    lastTime = window.performance.now();
    rafId = window.requestAnimationFrame(tick);
  }
}

function showHandle(): void {
  window.clearTimeout(hideTimer);
  visible = true;
  wake();
}

function hideLater(): void {
  window.clearTimeout(hideTimer);
  if (hovered.value || focused.value || dragging.value) return;
  hideTimer = window.setTimeout(() => {
    visible = false;
    wake();
  }, 360);
}

function finishDrag(cancelled: boolean): void {
  if (!dragSession) return;
  const prev = dragSession;
  dragSession = null;
  dragging.value = false;
  emit('drag-state', false);

  if (handleRef.value?.hasPointerCapture(prev.pointerId)) {
    handleRef.value.releasePointerCapture(prev.pointerId);
  }

  const finalWidth = cancelled ? prev.startWidth : clampWidth(prev.rawWidth);
  emit('update:modelValue', finalWidth);
  emit('commit', finalWidth);
  liveAnnouncement.value = `侧边栏宽度已调整为 ${finalWidth} 像素`;
  hideLater();
  wake();
}

function onPointerEnter(event: PointerEvent): void {
  if (event.pointerType === 'touch') return;
  hovered.value = true;
  showHandle();
}

function onPointerLeave(): void {
  hovered.value = false;
  hideLater();
}

function onFocus(): void {
  focused.value = true;
  showHandle();
}

function onBlur(): void {
  focused.value = false;
  hideLater();
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || dragSession) return;
  event.preventDefault();
  const now = window.performance.now();
  dragSession = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startWidth: props.modelValue,
    rawWidth: props.modelValue,
    lastRawWidth: props.modelValue,
    speed: 0,
    lastEventTime: now,
  };
  dragging.value = true;
  emit('drag-state', true);
  handleRef.value?.setPointerCapture(event.pointerId);
  showHandle();
}

function onWindowPointerMove(event: PointerEvent): void {
  if (!dragSession || event.pointerId !== dragSession.pointerId) return;
  const now = window.performance.now();
  const rawWidth = dragSession.startWidth + (event.clientX - dragSession.startX);
  const elapsed = Math.max((now - dragSession.lastEventTime) / 1000, 0.008);
  dragSession.speed = clamp((rawWidth - dragSession.lastRawWidth) / elapsed, -2200, 2200);
  dragSession.lastRawWidth = rawWidth;
  dragSession.rawWidth = rawWidth;
  dragSession.lastEventTime = now;

  emit('update:modelValue', clampWidth(rawWidth));
  wake();
}

function onWindowPointerUp(event: PointerEvent): void {
  if (dragSession && event.pointerId === dragSession.pointerId) {
    finishDrag(false);
  }
}

function onWindowPointerCancel(event: PointerEvent): void {
  if (dragSession && event.pointerId === dragSession.pointerId) {
    finishDrag(true);
  }
}

function onLostPointerCapture(): void {
  if (dragSession) finishDrag(false);
}

function onDoubleClick(): void {
  const next = clampWidth(props.defaultWidth);
  emit('update:modelValue', next);
  emit('commit', next);
  liveAnnouncement.value = `侧边栏宽度已重置为 ${next} 像素`;
  showHandle();
  hideLater();
}

function onKeyDown(event: KeyboardEvent): void {
  const step = event.shiftKey ? 28 : 12;
  let next: number | null = null;
  if (event.key === 'ArrowLeft') next = clampWidth(props.modelValue - step);
  else if (event.key === 'ArrowRight') next = clampWidth(props.modelValue + step);
  else if (event.key === 'Home') next = props.min;
  else if (event.key === 'End') next = props.max;
  else if (event.key === 'Escape') {
    if (dragSession) {
      event.preventDefault();
      finishDrag(true);
      return;
    }
    next = clampWidth(props.defaultWidth);
  }
  if (next === null) return;
  event.preventDefault();
  emit('update:modelValue', next);
  emit('commit', next);
  liveAnnouncement.value = `侧边栏宽度 ${next} 像素`;
  showHandle();
  hideLater();
}

function onReducedMotionChange(event: MediaQueryListEvent): void {
  reducedMotion.value = event.matches;
  wake();
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    if (window.matchMedia) {
      mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      reducedMotion.value = mediaQuery.matches;
      mediaQuery.addEventListener('change', onReducedMotionChange);
    }
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
  }
  wake();
});

onBeforeUnmount(() => {
  stopLoop();
  window.clearTimeout(hideTimer);
  mediaQuery?.removeEventListener('change', onReducedMotionChange);
  if (typeof window !== 'undefined') {
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerup', onWindowPointerUp);
    window.removeEventListener('pointercancel', onWindowPointerCancel);
  }
});
</script>

<template>
  <div
    ref="handleRef"
    class="ib-split-handle"
    role="separator"
    tabindex="0"
    aria-orientation="vertical"
    :aria-label="ariaLabel"
    :aria-controls="controlsId"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuenow="modelValue"
    :aria-valuetext="`${modelValue} 像素`"
    :data-dragging="String(dragging)"
    title="拖拽调整分栏宽度（双击恢复默认）"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @pointerdown="onPointerDown"
    @lostpointercapture="onLostPointerCapture"
    @dblclick="onDoubleClick"
    @focus="onFocus"
    @blur="onBlur"
    @keydown="onKeyDown"
  >
    <svg
      class="ib-split-svg"
      viewBox="0 0 40 120"
      aria-hidden="true"
      :style="{ opacity: String(reveal) }"
    >
      <path
        class="ib-split-outline"
        :d="svgPath"
        :stroke-width="thickness + 2.2 * reveal"
      />
      <path
        class="ib-split-ink"
        :d="svgPath"
        :stroke-width="thickness"
        :style="{ stroke: strokeColor }"
      />
    </svg>
    <span class="sr-only" aria-live="polite">{{ liveAnnouncement }}</span>
  </div>
</template>

<style scoped>
.ib-split-handle {
  position: relative;
  z-index: 15;
  width: 10px;
  margin-left: -5px;
  margin-right: -5px;
  flex-shrink: 0;
  cursor: col-resize;
  touch-action: none;
  user-select: none;
  outline: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.ib-split-handle::before {
  content: '';
  position: absolute;
  inset-block: 0;
  left: 50%;
  width: 1px;
  transform: translateX(-50%);
  background-color: transparent;
  transition: background-color 160ms ease;
}

.ib-split-handle:hover::before,
.ib-split-handle[data-dragging='true']::before {
  background-color: color-mix(in oklab, var(--accent) 42%, transparent);
}

.ib-split-handle:focus-visible::after {
  content: '';
  position: absolute;
  inset-block: 24px;
  left: 50%;
  width: 6px;
  transform: translateX(-50%);
  border-radius: var(--radius-full);
  border: 2px solid var(--accent);
}

.ib-split-svg {
  width: 40px;
  height: 120px;
  overflow: visible;
  pointer-events: none;
}

.ib-split-outline,
.ib-split-ink {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.ib-split-outline {
  stroke: var(--neutral-1);
}

@media (forced-colors: active) {
  .ib-split-ink {
    stroke: CanvasText !important;
  }
}
</style>
