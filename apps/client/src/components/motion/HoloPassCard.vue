<script setup lang="ts">
/**
 * 全息通行证光折射与微倾斜容器（对应 xiaxia-motion-library 21-diffuse-pass）
 * 特性：
 * - 仅在精细指针（桌面鼠标）悬停时响应微幅 3D 倾斜与斜向全息镀膜扫光，不干扰移动端触控滚动
 * - 墨刃态呈现古铜金箔 + 朱砂苍青宣纸暗纹光泽；霜琉璃态呈现冰川极光折射膜
 * - 严格基于 CSS Token 与 color-mix，自动遵循 prefers-reduced-motion 与高对比模式
 */
import { computed, onBeforeUnmount, ref } from 'vue';

const props = withDefaults(
  defineProps<{
    intensity?: 'subtle' | 'normal';
    disabled?: boolean;
  }>(),
  {
    intensity: 'subtle',
    disabled: false,
  },
);

const rootRef = ref<HTMLElement | null>(null);
const active = ref(false);
const px = ref(50);
const py = ref(50);
const tiltX = ref(0);
const tiltY = ref(0);
const sheenAngle = ref(118);

let rafId = 0;
let pendingEvent: PointerEvent | null = null;

function isReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

function flushPointer(): void {
  rafId = 0;
  const ev = pendingEvent;
  pendingEvent = null;
  const el = rootRef.value;
  if (!ev || !el) return;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const rx = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
  const ry = Math.min(1, Math.max(0, (ev.clientY - rect.top) / rect.height));
  const maxDeg = props.intensity === 'normal' ? 4.8 : 2.6;

  px.value = rx * 100;
  py.value = ry * 100;
  tiltY.value = (rx - 0.5) * maxDeg * 2;
  tiltX.value = (0.5 - ry) * maxDeg * 2;
  sheenAngle.value = 104 + (rx - 0.5) * 44;
  active.value = true;
}

function handlePointerMove(event: PointerEvent): void {
  if (props.disabled || event.pointerType !== 'mouse' || isReducedMotion()) return;
  pendingEvent = event;
  if (!rafId && typeof window !== 'undefined') {
    rafId = window.requestAnimationFrame(flushPointer);
  }
}

function handlePointerLeave(): void {
  if (rafId && typeof window !== 'undefined') {
    window.cancelAnimationFrame(rafId);
    rafId = 0;
  }
  pendingEvent = null;
  active.value = false;
  tiltX.value = 0;
  tiltY.value = 0;
}

const wrapperStyle = computed(() => ({
  '--holo-x': `${px.value.toFixed(1)}%`,
  '--holo-y': `${py.value.toFixed(1)}%`,
  '--holo-angle': `${sheenAngle.value.toFixed(1)}deg`,
  '--holo-tilt-x': `${tiltX.value.toFixed(2)}deg`,
  '--holo-tilt-y': `${tiltY.value.toFixed(2)}deg`,
  '--holo-opacity': active.value ? (props.intensity === 'normal' ? '0.92' : '0.68') : '0',
}));

onBeforeUnmount(() => {
  if (rafId && typeof window !== 'undefined') {
    window.cancelAnimationFrame(rafId);
  }
});
</script>

<template>
  <div
    ref="rootRef"
    class="ib-holo-pass relative"
    :class="{ 'is-active': active }"
    :style="wrapperStyle"
    @pointermove="handlePointerMove"
    @pointerleave="handlePointerLeave"
  >
    <div class="ib-holo-stage relative rounded-[inherit]">
      <slot />

      <!-- 斜向全息镀膜折射光斑层（pointer-events-none，零文字对比度损耗） -->
      <span class="ib-holo-foil pointer-events-none absolute inset-0 rounded-[inherit]" aria-hidden="true" />
      <!-- 边沿微弱镜面高光描边 -->
      <span class="ib-holo-rim pointer-events-none absolute inset-0 rounded-[inherit]" aria-hidden="true" />
    </div>
  </div>
</template>

<style scoped>
.ib-holo-pass {
  perspective: 1100px;
}

.ib-holo-stage {
  transform-style: preserve-3d;
  transform: rotateX(var(--holo-tilt-x, 0deg)) rotateY(var(--holo-tilt-y, 0deg));
  transition: transform 340ms var(--ease-snappy, cubic-bezier(0.22, 1, 0.36, 1));
}

.ib-holo-pass.is-active .ib-holo-stage {
  transition: transform 90ms linear;
}

.ib-holo-foil {
  z-index: 2;
  opacity: var(--holo-opacity, 0);
  background:
    radial-gradient(
      circle 260px at var(--holo-x, 50%) var(--holo-y, 50%),
      var(--motion-holo-a) 0%,
      var(--motion-holo-b) 36%,
      var(--motion-holo-c) 64%,
      transparent 82%
    ),
    linear-gradient(
      var(--holo-angle, 118deg),
      transparent 18%,
      var(--motion-holo-a) 42%,
      var(--motion-holo-c) 54%,
      transparent 78%
    );
  mix-blend-mode: soft-light;
  transition: opacity 280ms ease;
}

.ib-holo-rim {
  z-index: 2;
  opacity: var(--holo-opacity, 0);
  box-shadow: inset 0 0 0 1px var(--motion-holo-rim);
  transition: opacity 260ms ease;
}

@media (prefers-reduced-motion: reduce) {
  .ib-holo-stage {
    transform: none !important;
    transition: none;
  }

  .ib-holo-foil,
  .ib-holo-rim {
    display: none;
  }
}

@media (forced-colors: active) {
  .ib-holo-foil,
  .ib-holo-rim {
    display: none;
  }
}
</style>
