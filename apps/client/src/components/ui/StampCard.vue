<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = withDefaults(
  defineProps<{
    selected?: boolean;
    interactive?: boolean;
    compact?: boolean;
    ariaLabel?: string;
    as?: 'div' | 'button' | 'article';
  }>(),
  {
    selected: false,
    interactive: true,
    compact: false,
    ariaLabel: undefined,
    as: 'div',
  },
);

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void;
}>();

const rootRef = ref<HTMLElement | null>(null);
const wrapRef = ref<HTMLElement | null>(null);
const maskUrl = ref('');
const reducedMotion = ref(false);

const mx = ref(50);
const my = ref(50);
const engaged = ref(false);
const lift = ref(0);
const transformCss = ref('');

// 阻尼弹簧倾斜参数（源自 LeiBox perforated-stamp-cards 力学模型，去除了演示插画）
let hover = false;
let focus = false;
let nx = 0.5;
let ny = 0.5;
let rx = 0;
let ry = 0;
let ty = 0;
let sc = 1;
let sh = 0;
let vrx = 0;
let vry = 0;
let vty = 0;
let vsc = 0;
let vsh = 0;
let trx = 0;
let tryVal = 0;
let tty = 0;
let tsc = 1;
let tsh = 0;
let rafId = 0;
let lastTime: number | null = null;
let resizeObserver: ResizeObserver | null = null;
let mediaQuery: MediaQueryList | null = null;

// 程序化生成透明邮票齿孔 SVG 遮罩（任意尺寸自适应，不依赖外部图片与硬编码色值）
function buildPerforationMask(width: number, height: number): void {
  const w = Math.max(80, Math.round(width));
  const h = Math.max(56, Math.round(height));
  const step = props.compact ? 11 : 13;
  const r = props.compact ? 2.6 : 3.1;
  const inset = -0.6;
  const holes: string[] = [];
  const pushHole = (x: number, y: number) => {
    holes.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`);
  };

  const countX = Math.max(4, Math.floor((w - 10) / step));
  const gapX = (w - 10) / countX;
  for (let i = 0; i <= countX; i++) {
    const x = 5 + i * gapX;
    pushHole(x, inset);
    pushHole(x, h - inset);
  }

  const countY = Math.max(3, Math.floor((h - 14) / step));
  const gapY = (h - 14) / countY;
  for (let i = 0; i <= countY; i++) {
    const y = 7 + i * gapY;
    pushHole(inset, y);
    pushHole(w - inset, y);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="white"/><g fill="black">${holes.join('')}</g></mask></defs><rect width="${w}" height="${h}" fill="white" mask="url(#m)"/></svg>`;
  maskUrl.value = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function stepSpring(
  value: number,
  velocity: number,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): [number, number] {
  const nextVel = (velocity + (target - value) * stiffness * dt) * Math.exp(-damping * dt);
  return [value + nextVel * dt, nextVel];
}

function isMoving(): boolean {
  return (
    Math.abs(rx - trx) >= 0.01 ||
    Math.abs(vrx) >= 0.01 ||
    Math.abs(ry - tryVal) >= 0.01 ||
    Math.abs(vry) >= 0.01 ||
    Math.abs(ty - tty) >= 0.01 ||
    Math.abs(vty) >= 0.01 ||
    Math.abs(sc - tsc) >= 0.0005 ||
    Math.abs(vsc) >= 0.0005 ||
    Math.abs(sh - tsh) >= 0.005 ||
    Math.abs(vsh) >= 0.005
  );
}

function paint(): void {
  if (rx === 0 && ry === 0 && ty === 0 && sc === 1 && sh === 0) {
    transformCss.value = '';
    lift.value = 0;
  } else {
    transformCss.value = `translateY(${ty.toFixed(2)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
    lift.value = Math.max(0, Math.min(1, sh));
  }
}

function snap(): void {
  rx = trx;
  ry = tryVal;
  ty = tty;
  sc = tsc;
  sh = tsh;
  vrx = vry = vty = vsc = vsh = 0;
  paint();
}

function stopLoop(): void {
  if (rafId) {
    window.cancelAnimationFrame(rafId);
    rafId = 0;
  }
  lastTime = null;
}

function tick(now: number): void {
  rafId = 0;
  const dt = lastTime === null ? 0 : Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
  lastTime = now;
  [rx, vrx] = stepSpring(rx, vrx, trx, 180, 15, dt);
  [ry, vry] = stepSpring(ry, vry, tryVal, 180, 15, dt);
  [ty, vty] = stepSpring(ty, vty, tty, 200, 16, dt);
  [sc, vsc] = stepSpring(sc, vsc, tsc, 200, 16, dt);
  [sh, vsh] = stepSpring(sh, vsh, tsh, 160, 15, dt);
  if (isMoving()) {
    paint();
    rafId = window.requestAnimationFrame(tick);
  } else {
    snap();
    lastTime = null;
  }
}

function updateTargets(): void {
  const active = props.interactive && (hover || focus);
  engaged.value = active;
  mx.value = Number((nx * 100).toFixed(1));
  my.value = Number((ny * 100).toFixed(1));

  const maxTilt = props.compact ? 4.5 : 5.5;
  trx = reducedMotion.value || !props.interactive ? 0 : hover ? (0.5 - ny) * maxTilt : 0;
  tryVal = reducedMotion.value || !props.interactive ? 0 : hover ? (nx - 0.5) * maxTilt : 0;
  tty = reducedMotion.value || !props.interactive ? 0 : hover ? -3 : focus ? -2 : 0;
  tsc = reducedMotion.value || !props.interactive ? 1 : hover ? 1.012 : focus ? 1.008 : 1;
  tsh = reducedMotion.value || !props.interactive ? 0 : hover ? 1 : focus ? 0.8 : 0;

  if (reducedMotion.value || typeof window === 'undefined') {
    stopLoop();
    snap();
  } else if (!rafId && isMoving()) {
    lastTime = window.performance.now();
    rafId = window.requestAnimationFrame(tick);
  }
}

function onPointerMove(event: PointerEvent): void {
  if (!props.interactive || event.pointerType === 'touch' || !rootRef.value) return;
  const rect = rootRef.value.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
  hover = true;
  updateTargets();
}

function onPointerLeave(): void {
  hover = false;
  updateTargets();
}

function onFocus(): void {
  focus = true;
  updateTargets();
}

function onBlur(): void {
  focus = false;
  updateTargets();
}

function onReducedMotionChange(event: MediaQueryListEvent): void {
  reducedMotion.value = event.matches;
  updateTargets();
}

const wrapStyle = computed(() => ({
  transform: transformCss.value || undefined,
  '--stamp-lift': String(lift.value),
}));

const surfaceStyle = computed(() => ({
  WebkitMaskImage: maskUrl.value || undefined,
  maskImage: maskUrl.value || undefined,
  '--mx': `${mx.value}%`,
  '--my': `${my.value}%`,
}));

onMounted(() => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion.value = mediaQuery.matches;
    mediaQuery.addEventListener('change', onReducedMotionChange);
  }
  if (wrapRef.value) {
    const rect = wrapRef.value.getBoundingClientRect();
    buildPerforationMask(rect.width, rect.height);
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        buildPerforationMask(entry.contentRect.width, entry.contentRect.height);
      });
      resizeObserver.observe(wrapRef.value);
    }
  }
});

onBeforeUnmount(() => {
  stopLoop();
  resizeObserver?.disconnect();
  mediaQuery?.removeEventListener('change', onReducedMotionChange);
});
</script>

<template>
  <component
    :is="as"
    ref="rootRef"
    :type="as === 'button' ? 'button' : undefined"
    class="ib-stamp-slot"
    :class="{ 'ib-stamp-slot--interactive': interactive }"
    :aria-label="ariaLabel"
    :aria-pressed="as === 'button' ? selected : undefined"
    :data-selected="String(selected)"
    :data-engaged="String(engaged)"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
    @focus="onFocus"
    @blur="onBlur"
    @click="emit('click', $event)"
  >
    <div ref="wrapRef" class="ib-stamp-wrap" :style="wrapStyle">
      <div
        class="ib-stamp-surface"
        :class="[
          compact ? 'ib-stamp-surface--compact' : 'ib-stamp-surface--regular',
          selected ? 'ib-stamp-surface--selected' : '',
        ]"
        :style="surfaceStyle"
      >
        <div class="ib-stamp-sheen" aria-hidden="true" />
        <div class="ib-stamp-frame">
          <slot />
        </div>
      </div>
    </div>
  </component>
</template>

<style scoped>
.ib-stamp-slot {
  display: block;
  width: 100%;
  text-align: left;
  background: transparent;
  border: 0;
  padding: 0;
  perspective: 900px;
  outline: none;
}

.ib-stamp-slot--interactive {
  cursor: pointer;
}

.ib-stamp-slot:focus-visible .ib-stamp-frame {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.ib-stamp-wrap {
  width: 100%;
  transform-style: preserve-3d;
  will-change: transform, filter;
  filter: drop-shadow(
    0 calc(2px + var(--stamp-lift, 0) * 10px) calc(4px + var(--stamp-lift, 0) * 14px)
      color-mix(in oklab, var(--ink-1) calc(8% + var(--stamp-lift, 0) * 14%), transparent)
  );
}

.ib-stamp-surface {
  position: relative;
  overflow: hidden;
  background-color: var(--stamp-paper);
  mask-size: 100% 100%;
  mask-repeat: no-repeat;
  -webkit-mask-size: 100% 100%;
  -webkit-mask-repeat: no-repeat;
  transition: background-color 180ms ease;
}

.ib-stamp-surface--regular {
  padding: 8px;
}

.ib-stamp-surface--compact {
  padding: 6px;
}

.ib-stamp-surface--selected {
  background-color: color-mix(in oklab, var(--accent) 8%, var(--stamp-paper));
}

.ib-stamp-frame {
  position: relative;
  z-index: 1;
  border-radius: calc(var(--radius-sm) - 2px);
  border: 1px solid var(--stamp-border);
  background-color: var(--surface);
  padding: 10px 12px;
  transition: border-color 180ms ease;
}

.ib-stamp-surface--compact .ib-stamp-frame {
  padding: 8px 10px;
}

.ib-stamp-surface--selected .ib-stamp-frame {
  border-color: var(--accent);
}

.ib-stamp-sheen {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    circle 140px at var(--mx, 50%) var(--my, 50%),
    var(--stamp-sheen),
    transparent 70%
  );
  transition: opacity 220ms ease;
}

.ib-stamp-slot[data-engaged='true'] .ib-stamp-sheen {
  opacity: 1;
}

@media (forced-colors: active) {
  .ib-stamp-surface {
    mask-image: none !important;
    -webkit-mask-image: none !important;
  }

  .ib-stamp-frame {
    border: 1px solid CanvasText;
  }

  .ib-stamp-surface--selected .ib-stamp-frame {
    border: 2px solid Highlight;
  }
}
</style>
