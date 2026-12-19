<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

export interface StackedMetaItem {
  id: string;
  label: string;
  tone?: 'default' | 'accent' | 'brass';
  clickable?: boolean;
  title?: string;
}

const props = withDefaults(
  defineProps<{
    items: StackedMetaItem[];
    overlap?: number;
    gap?: number;
    ariaLabel?: string;
  }>(),
  {
    overlap: -6,
    gap: 10,
    ariaLabel: '标签信息',
  },
);

const emit = defineEmits<{
  (e: 'select', item: StackedMetaItem): void;
}>();

// 解析阻尼弹簧参数（源自 LeiBox stacked-metadata：mass=1, stiffness=175, damping=20）
const SPRING_STIFFNESS = 175;
const SPRING_DAMPING = 20;
const SPRING_DECAY = SPRING_DAMPING / 2;
const SPRING_FREQ = Math.sqrt(SPRING_STIFFNESS - SPRING_DECAY * SPRING_DECAY);

const containerRef = ref<HTMLElement | null>(null);
const hovered = ref(false);
const focused = ref(false);
const pinned = ref(false);
const progress = ref(0);
const reducedMotion = ref(false);

let springValue = 0;
let springVelocity = 0;
let springTarget = 0;
let rafId = 0;
let lastTime: number | null = null;
let mediaQuery: MediaQueryList | null = null;

const canStack = computed(() => props.items.length > 1);
const isExpanded = computed(
  () => !canStack.value || hovered.value || focused.value || pinned.value,
);

function advanceSpring(seconds: number): void {
  const offset = springValue - springTarget;
  const envelope = Math.exp(-SPRING_DECAY * seconds);
  const cos = Math.cos(SPRING_FREQ * seconds);
  const sin = Math.sin(SPRING_FREQ * seconds);
  const vel = springVelocity;
  springValue =
    springTarget +
    envelope * (offset * cos + ((vel + SPRING_DECAY * offset) / SPRING_FREQ) * sin);
  springVelocity =
    envelope *
    (vel * cos - ((SPRING_DECAY * vel + SPRING_STIFFNESS * offset) / SPRING_FREQ) * sin);
  if (Math.abs(springValue - springTarget) < 1e-4 && Math.abs(springVelocity) < 1e-3) {
    springValue = springTarget;
    springVelocity = 0;
  }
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
  if (lastTime === null) {
    lastTime = now;
  }
  const dt = Math.min(Math.max(0, (now - lastTime) / 1000), 0.05);
  lastTime = now;
  advanceSpring(dt);
  progress.value = Math.max(0, Math.min(1.06, springValue));
  if (springValue !== springTarget || springVelocity !== 0) {
    rafId = window.requestAnimationFrame(tick);
  } else {
    lastTime = null;
  }
}

function syncSpring(): void {
  springTarget = isExpanded.value ? 1 : 0;
  if (reducedMotion.value || typeof window === 'undefined') {
    stopLoop();
    springValue = springTarget;
    springVelocity = 0;
    progress.value = springTarget;
    return;
  }
  if (!rafId && (springValue !== springTarget || springVelocity !== 0)) {
    lastTime = window.performance.now();
    rafId = window.requestAnimationFrame(tick);
  }
}

function pillStyle(index: number): Record<string, string> {
  if (!canStack.value || index === 0) {
    return { zIndex: String(props.items.length) };
  }
  // 保持不重叠的安全呼吸间距（默认 6px），悬停/聚焦/点击时按弹簧平滑舒展到更宽松间距（10px）
  const p = progress.value;
  const collapsedGap = Math.max(6, -props.overlap);
  const expandedGap = Math.max(collapsedGap + 4, props.gap);
  const marginLeft = collapsedGap + (expandedGap - collapsedGap) * p;
  const translateY = -1 * Math.min(1, p);
  return {
    marginLeft: `${marginLeft.toFixed(2)}px`,
    transform: `translateY(${translateY.toFixed(2)}px)`,
    zIndex: String(props.items.length - index),
  };
}

function onPointerEnter(event: PointerEvent): void {
  if (event.pointerType === 'touch') return;
  hovered.value = true;
}

function onPointerLeave(event: PointerEvent): void {
  if (event.pointerType === 'touch') return;
  hovered.value = false;
}

function onFocusIn(): void {
  focused.value = true;
}

function onFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null;
  if (next && containerRef.value?.contains(next)) return;
  focused.value = false;
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    hovered.value = false;
    focused.value = false;
    pinned.value = false;
  }
}

function onItemClick(item: StackedMetaItem, event: MouseEvent): void {
  if (item.clickable) {
    event.stopPropagation();
    emit('select', item);
    return;
  }
  if (canStack.value) {
    event.stopPropagation();
    pinned.value = !pinned.value;
  }
}

function onReducedMotionChange(event: MediaQueryListEvent): void {
  reducedMotion.value = event.matches;
  syncSpring();
}

watch(isExpanded, () => {
  syncSpring();
});

watch(
  () => props.items.length,
  async () => {
    await nextTick();
    syncSpring();
  },
);

onMounted(() => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion.value = mediaQuery.matches;
    mediaQuery.addEventListener('change', onReducedMotionChange);
  }
  progress.value = isExpanded.value ? 1 : 0;
  springValue = progress.value;
  springTarget = progress.value;
});

onBeforeUnmount(() => {
  stopLoop();
  mediaQuery?.removeEventListener('change', onReducedMotionChange);
});
</script>

<template>
  <div
    ref="containerRef"
    class="ib-stacked-pills"
    role="group"
    :aria-label="ariaLabel"
    :data-expanded="String(isExpanded)"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
    @keydown="onKeyDown"
  >
    <template v-for="(item, idx) in items" :key="item.id">
      <button
        v-if="item.clickable"
        type="button"
        class="ib-stacked-pill ib-stacked-pill--interactive"
        :class="`ib-stacked-pill--${item.tone || 'default'}`"
        :style="pillStyle(idx)"
        :title="item.title || item.label"
        @click="onItemClick(item, $event)"
      >
        {{ item.label }}
      </button>
      <span
        v-else
        class="ib-stacked-pill"
        :class="[
          `ib-stacked-pill--${item.tone || 'default'}`,
          canStack ? 'cursor-pointer' : '',
        ]"
        :style="pillStyle(idx)"
        :title="item.title || item.label"
        :tabindex="canStack && idx === 0 ? 0 : undefined"
        @click="onItemClick(item, $event)"
      >
        {{ item.label }}
      </span>
    </template>
  </div>
</template>

<style scoped>
.ib-stacked-pills {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  row-gap: 6px;
  max-width: 100%;
}

.ib-stacked-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  border-radius: var(--radius-sm);
  border: 1px solid var(--neutral-3);
  padding: 3px 10px;
  font-size: 11px;
  line-height: 16px;
  transform-origin: left center;
  will-change: transform, margin-left;
  box-shadow: 0 1px 2px color-mix(in oklab, var(--ink-1) 6%, transparent);
  transition:
    border-color 160ms ease,
    background-color 160ms ease,
    color 160ms ease;
}

.ib-stacked-pill--default {
  background-color: var(--neutral-2);
  color: var(--ink-2);
  border-color: var(--neutral-3);
}

.ib-stacked-pill--accent {
  background-color: var(--accent-soft);
  color: var(--accent);
  border-color: color-mix(in oklab, var(--accent) 34%, transparent);
}

.ib-stacked-pill--brass {
  background-color: color-mix(in oklab, var(--style-brass) 13%, var(--surface));
  color: var(--ink-1);
  border-color: color-mix(in oklab, var(--style-brass) 38%, var(--neutral-3));
}

.ib-stacked-pill--interactive {
  cursor: pointer;
}

.ib-stacked-pill--interactive:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.ib-stacked-pill:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

@media (forced-colors: active) {
  .ib-stacked-pill {
    border: 1px solid CanvasText;
    box-shadow: none;
  }
}
</style>
