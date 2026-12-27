<script setup lang="ts">
/**
 * 移动端统一四栏底部导航栏（升级融合 37-nav-ink 墨滴相连 & 37-nav-lens 磨砂透镜）
 * - 仅保留 4 项核心入口：消息、联系人、动态、发现
 * - 墨刃默认态：切换/滑动时呈现粘滞墨滴拉伸与墨迹连接桥（37-nav-ink）
 * - 霜琉璃态：磨砂液态透镜胶囊随指尖滑移，透镜下方图标自然光学放大（37-nav-lens）
 * - 支持横向指尖拖拽滑选（Pointer Scrubbing）与点按直达，兼容 safe-area 策略
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Compass, MessageSquare, Sparkles, Users } from 'lucide-vue-next';
import { isTauri } from '@/adapters/runtime';
import AppBadge from '@/components/ui/AppBadge.vue';

export type MobileRootTab = 'messages' | 'contacts' | 'dynamics' | 'discover';

const props = defineProps<{
  activeTab: MobileRootTab;
  messageUnread: number;
  contactsPending: number;
  contactsDot: boolean;
  dynamicsDot: boolean;
  discoverDot: boolean;
}>();

const emit = defineEmits<{
  selectTab: [key: MobileRootTab];
}>();

const needsSafeBottom =
  isTauri() ||
  (typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches));

const tabs = computed<Array<{ key: MobileRootTab; label: string; count?: number; dot?: boolean }>>(() => [
  { key: 'messages', label: '消息', count: props.messageUnread },
  { key: 'contacts', label: '联系人', count: props.contactsPending, dot: props.contactsDot },
  { key: 'dynamics', label: '动态', dot: props.dynamicsDot },
  { key: 'discover', label: '发现', dot: props.discoverDot },
]);

const activeIndex = computed(() => Math.max(0, tabs.value.findIndex((item) => item.key === props.activeTab)));

// 墨滴拉伸/透镜滑移物理状态
const navRef = ref<HTMLElement | null>(null);
const dragging = ref(false);
const dragRatio = ref<number | null>(null);
const stretchBoost = ref(0);
const bridgeLeftPct = ref(0);
const bridgeWidthPct = ref(0);
const bridgeVisible = ref(false);

let activePointerId: number | null = null;
let dragStartX = 0;
let dragMoved = false;
let suppressNextClick = false;
let lastPointerX = 0;
let bridgeTimer: ReturnType<typeof setTimeout> | null = null;

function clearBridgeTimer(): void {
  if (bridgeTimer) {
    clearTimeout(bridgeTimer);
    bridgeTimer = null;
  }
}

watch(
  activeIndex,
  (next, prev) => {
    if (prev === undefined || next === prev || dragging.value) return;
    const minIdx = Math.min(prev, next);
    const span = Math.abs(next - prev);
    bridgeLeftPct.value = minIdx * 25 + 4;
    bridgeWidthPct.value = span * 25 + 17;
    bridgeVisible.value = true;
    stretchBoost.value = Math.min(0.26, 0.1 + span * 0.06);
    clearBridgeTimer();
    bridgeTimer = setTimeout(() => {
      bridgeVisible.value = false;
      stretchBoost.value = 0;
      bridgeTimer = null;
    }, 280);
  },
);

const visualIndex = computed(() => {
  if (dragging.value && dragRatio.value !== null) {
    return Math.min(3, Math.max(0, Math.round(dragRatio.value * 3)));
  }
  return activeIndex.value;
});

const indicatorTranslatePct = computed(() => {
  if (dragging.value && dragRatio.value !== null) {
    return dragRatio.value * 300;
  }
  return activeIndex.value * 100;
});

const indicatorStyle = computed(() => {
  const sx = 1 + stretchBoost.value;
  const sy = Math.max(0.88, 1 - stretchBoost.value * 0.35);
  return {
    width: '25%',
    opacity: 1,
    transform: `translate3d(${indicatorTranslatePct.value}%, 0, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
  };
});

function ratioFromClientX(clientX: number): number {
  const el = navRef.value;
  if (!el) return activeIndex.value / 3;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0) return activeIndex.value / 3;
  const slotW = rect.width / 4;
  const clamped = Math.min(rect.width - slotW / 2, Math.max(slotW / 2, clientX - rect.left));
  return (clamped - slotW / 2) / (rect.width - slotW);
}

function handlePointerDown(event: PointerEvent): void {
  if (event.button !== 0 && event.pointerType === 'mouse') return;
  activePointerId = event.pointerId;
  dragStartX = event.clientX;
  lastPointerX = event.clientX;
  dragMoved = false;
}

function handlePointerMove(event: PointerEvent): void {
  if (activePointerId !== event.pointerId) return;
  const dx = Math.abs(event.clientX - dragStartX);
  if (!dragMoved && dx > 10) {
    dragMoved = true;
    dragging.value = true;
    navRef.value?.setPointerCapture?.(event.pointerId);
  }
  if (!dragMoved) return;
  const velocity = Math.min(28, Math.abs(event.clientX - lastPointerX));
  lastPointerX = event.clientX;
  dragRatio.value = ratioFromClientX(event.clientX);
  stretchBoost.value = Math.min(0.24, velocity * 0.01);
}

function finishPointer(event: PointerEvent, commit: boolean): void {
  if (activePointerId !== event.pointerId) return;
  const wasDrag = dragMoved;
  const targetIdx = visualIndex.value;
  activePointerId = null;
  dragMoved = false;
  dragging.value = false;
  dragRatio.value = null;
  stretchBoost.value = 0;

  if (wasDrag) {
    suppressNextClick = true;
    setTimeout(() => {
      suppressNextClick = false;
    }, 60);
    if (commit) {
      const targetTab = tabs.value[targetIdx]?.key;
      if (targetTab && targetTab !== props.activeTab) {
        emit('selectTab', targetTab);
      }
    }
  }
}

function handleTabClick(key: MobileRootTab): void {
  if (suppressNextClick) return;
  emit('selectTab', key);
}

onBeforeUnmount(clearBridgeTimer);
</script>

<template>
  <div
    class="mobile-bottom-bar relative z-30 flex md:hidden shrink-0 border-t border-hairline bg-surface/94 px-2 pt-1"
    :class="needsSafeBottom ? 'pb-[calc(4px+min(env(safe-area-inset-bottom,0px),20px))]' : 'pb-1'"
    data-testid="mobile-glass-nav"
  >
    <nav
      ref="navRef"
      class="relative mx-auto grid w-full max-w-md grid-cols-4 items-center touch-pan-y select-none"
      aria-label="底部主导航"
      @pointerdown="handlePointerDown"
      @pointermove="handlePointerMove"
      @pointerup="finishPointer($event, true)"
      @pointercancel="finishPointer($event, false)"
    >
      <!-- 墨刃态切换连接墨桥 / 霜琉璃态光晕过渡尾迹 -->
      <span
        aria-hidden="true"
        class="ib-nav-ink-bridge pointer-events-none absolute top-2 bottom-2 rounded-[var(--radius-full)]"
        :class="{ 'is-visible': bridgeVisible }"
        :style="{
          left: `${bridgeLeftPct}%`,
          width: `${bridgeWidthPct}%`,
        }"
      />

      <!-- 墨刃粘滞墨滴胶囊 / 霜琉璃磨砂放大透镜 -->
      <span
        aria-hidden="true"
        class="ib-nav-indicator dock-active-pill pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-[var(--radius-md)]"
        :class="{ 'is-dragging': dragging }"
        :style="indicatorStyle"
      />

      <button
        v-for="(item, idx) in tabs"
        :key="item.key"
        type="button"
        class="ib-nav-tab relative z-10 flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-md)] py-1 text-[11px] font-medium transition-colors cursor-pointer"
        :class="
          visualIndex === idx
            ? 'is-focused text-accent font-semibold'
            : 'text-ink-2 hover:text-ink-1'
        "
        :data-testid="`mobile-glass-tab-${item.key}`"
        :aria-current="activeTab === item.key ? 'page' : undefined"
        @click="handleTabClick(item.key)"
      >
        <span class="ib-nav-icon inline-flex items-center justify-center">
          <MessageSquare v-if="item.key === 'messages'" class="size-5" aria-hidden="true" />
          <Users v-else-if="item.key === 'contacts'" class="size-5" aria-hidden="true" />
          <Sparkles v-else-if="item.key === 'dynamics'" class="size-5" aria-hidden="true" />
          <Compass v-else class="size-5" aria-hidden="true" />
        </span>
        <span class="leading-none">{{ item.label }}</span>
        <AppBadge v-if="item.count && item.count > 0" class="absolute top-0.5 right-3" :count="item.count" />
        <AppBadge v-else-if="item.dot" variant="dot" class="absolute top-1.5 right-4" />
      </button>
    </nav>
  </div>
</template>

<style scoped>
.mobile-bottom-bar {
  backdrop-filter: blur(20px) saturate(165%);
  -webkit-backdrop-filter: blur(20px) saturate(165%);
}

.ib-nav-indicator {
  border: 1px solid var(--motion-nav-ink-edge);
  background: var(--motion-nav-ink-drop);
  transform-origin: center;
  transition:
    transform 340ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1)),
    opacity 180ms ease;
  will-change: transform;
}

.ib-nav-indicator.is-dragging {
  transition: transform 48ms linear;
}

.ib-nav-ink-bridge {
  background: color-mix(in oklab, var(--accent) 18%, transparent);
  opacity: 0;
  transform: scaleY(0.45);
  transition:
    opacity 220ms ease,
    transform 240ms var(--ease-snappy, cubic-bezier(0.22, 1, 0.36, 1));
}

.ib-nav-ink-bridge.is-visible {
  opacity: 0.9;
  transform: scaleY(0.75);
}

.ib-nav-icon {
  transition: transform 280ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1));
}

.ib-nav-tab.is-focused .ib-nav-icon {
  transform: translate3d(0, -1px, 0) scale(1.12);
}

@media (prefers-reduced-motion: reduce) {
  .ib-nav-indicator,
  .ib-nav-ink-bridge,
  .ib-nav-icon {
    transition: none;
  }

  .ib-nav-tab.is-focused .ib-nav-icon {
    transform: none;
  }
}
</style>
