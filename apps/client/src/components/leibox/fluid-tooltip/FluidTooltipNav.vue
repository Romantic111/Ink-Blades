<script setup lang="ts">
/**
 * 桌面端左侧流体提示导航栏（基于 LeiBox `fluid-tooltip` 设计规范升级适配）
 * 特性：
 * - 极简窄轨图标列 + 弹簧滑动激活胶囊（active pill 垂直滑移）；
 * - 流体悬浮提示胶囊随指针平滑滑移、自适应宽度并裁切切换文案；
 * - 全量采用 CSS Design Token，兼顾墨刃默认与霜琉璃液态玻璃双风格。
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import {
  Camera,
  Compass,
  MessageSquare,
  PenTool,
  Settings,
  Trophy,
  User,
  Users,
} from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';

export type DesktopNavKey =
  | 'messages'
  | 'studio'
  | 'contest'
  | 'plaza'
  | 'moments'
  | 'contacts'
  | 'me'
  | 'settings';

export type DesktopActiveNavKey = DesktopNavKey | 'admin' | null;

export interface DesktopNavItem {
  key: DesktopNavKey;
  label: string;
  shortcut?: string;
  count?: number;
  dot?: boolean;
  dotTestId?: string;
  badgeTestId?: string;
}

const props = defineProps<{
  items: DesktopNavItem[];
  activeKey: DesktopActiveNavKey;
  uiVersion: string;
}>();

const emit = defineEmits<{
  select: [key: DesktopNavKey];
}>();

const itemRefs = ref<Array<HTMLButtonElement | null>>([]);
const activeTooltipIndex = ref(-1);
const tooltipTop = ref(0);
const capsuleWidth = ref(68);
const activePillTop = ref(0);
const activePillHeight = ref(44);
const ITEM_HEIGHT = 32;

const tooltipVisible = computed(
  () => activeTooltipIndex.value >= 0 && activeTooltipIndex.value < props.items.length,
);

const activeIndex = computed(() =>
  props.items.findIndex((item) => item.key === props.activeKey),
);

// 根据中文字符数与快捷键提示推算胶囊宽度，配合横竖平滑动效产生流体变宽效果
function computeLabelWidth(label: string, shortcut?: string): number {
  const charCount = [...label].length;
  const shortcutWidth = shortcut ? Math.max(40, shortcut.length * 7 + 14) : 0;
  return Math.max(68, 28 + charCount * 14 + shortcutWidth);
}

function syncActivePill(): void {
  const idx = activeIndex.value;
  if (idx < 0) return;
  const btn = itemRefs.value[idx];
  if (!btn) return;
  activePillTop.value = btn.offsetTop;
  activePillHeight.value = btn.offsetHeight;
}

function showTooltipAt(index: number): void {
  const item = props.items[index];
  const btn = itemRefs.value[index];
  if (!item || !btn) return;
  activeTooltipIndex.value = index;
  tooltipTop.value = btn.offsetTop + btn.offsetHeight / 2;
  capsuleWidth.value = computeLabelWidth(item.label, item.shortcut);
}

function hideTooltip(): void {
  activeTooltipIndex.value = -1;
}

function setItemRef(index: number, el: unknown): void {
  itemRefs.value[index] = el instanceof HTMLButtonElement ? el : null;
}

function handleKeydown(event: KeyboardEvent, index: number): void {
  if (event.key === 'Escape') {
    hideTooltip();
    return;
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    const next = (index + 1) % props.items.length;
    itemRefs.value[next]?.focus();
    showTooltipAt(next);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    const prev = (index - 1 + props.items.length) % props.items.length;
    itemRefs.value[prev]?.focus();
    showTooltipAt(prev);
  }
}

watch(
  () => [props.activeKey, props.items.length],
  async () => {
    await nextTick();
    syncActivePill();
  },
);

onMounted(async () => {
  await nextTick();
  syncActivePill();
});
</script>

<template>
  <aside
    class="ib-workspace-rail relative z-30 hidden md:flex w-16 shrink-0 flex-col items-center justify-between overflow-visible border-r border-line bg-surface py-[var(--space-2)]"
    data-testid="desktop-fluid-rail"
  >
    <nav
      class="relative flex w-full flex-col items-center gap-1.5 px-[var(--space-1)]"
      aria-label="主导航"
      @mouseleave="hideTooltip"
    >
      <!-- 弹簧垂直滑移激活指示胶囊 -->
      <span
        v-if="activeIndex >= 0"
        aria-hidden="true"
        class="fluid-active-pill pointer-events-none absolute right-[var(--space-1)] left-[var(--space-1)] top-0 rounded-[var(--radius-sm)] bg-accent-soft"
        :style="{
          height: `${activePillHeight}px`,
          transform: `translate3d(0, ${activePillTop}px, 0)`,
        }"
      >
        <span class="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-r-[var(--radius-full)] bg-accent" />
      </span>

      <button
        v-for="(item, index) in items"
        :key="item.key"
        :ref="(el) => setItemRef(index, el)"
        type="button"
        :aria-label="item.label"
        :aria-current="activeKey === item.key ? 'page' : undefined"
        class="relative z-10 flex h-11 w-full items-center justify-center rounded-[var(--radius-sm)] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
        :class="
          activeKey === item.key
            ? 'text-accent'
            : 'text-ink-2 hover:bg-subtle/80 hover:text-ink-1'
        "
        :data-testid="`desktop-nav-${item.key}`"
        @mouseenter="showTooltipAt(index)"
        @focus="showTooltipAt(index)"
        @blur="hideTooltip"
        @keydown="handleKeydown($event, index)"
        @click="emit('select', item.key)"
      >
        <MessageSquare
          v-if="item.key === 'messages'"
          class="size-5 transition-transform duration-200"
          :class="activeTooltipIndex === index ? 'scale-110' : ''"
        />
        <PenTool
          v-else-if="item.key === 'studio'"
          class="size-5 transition-transform duration-200"
          :class="activeTooltipIndex === index ? 'scale-110' : ''"
        />
        <Trophy
          v-else-if="item.key === 'contest'"
          class="size-5 transition-transform duration-200"
          :class="activeTooltipIndex === index ? 'scale-110' : ''"
        />
        <Compass
          v-else-if="item.key === 'plaza'"
          class="size-5 transition-transform duration-200"
          :class="activeTooltipIndex === index ? 'scale-110' : ''"
        />
        <Camera
          v-else-if="item.key === 'moments'"
          class="size-5 transition-transform duration-200"
          :class="activeTooltipIndex === index ? 'scale-110' : ''"
        />
        <Users
          v-else-if="item.key === 'contacts'"
          class="size-5 transition-transform duration-200"
          :class="activeTooltipIndex === index ? 'scale-110' : ''"
        />
        <User
          v-else
          class="size-5 transition-transform duration-200"
          :class="activeTooltipIndex === index ? 'scale-110' : ''"
        />

        <AppBadge
          v-if="item.count && item.count > 0"
          class="absolute top-0.5 right-0.5"
          :count="item.count"
          :data-testid="item.badgeTestId"
        />
        <AppBadge
          v-else-if="item.dot"
          variant="dot"
          class="absolute top-2 right-2"
          :data-testid="item.dotTestId"
        />
      </button>

      <!-- 流体提示胶囊：使用显式像素行高与内层裁切盒，确保与根字号解耦无偏移 -->
      <div
        role="tooltip"
        aria-hidden="true"
        class="fluid-tooltip-shell pointer-events-none absolute left-[calc(100%+10px)] top-0 z-50 rounded-[var(--radius-full)] border border-line bg-ink-1 text-surface shadow-md transition-[transform,width,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
        :style="{
          width: `${capsuleWidth}px`,
          opacity: tooltipVisible ? 1 : 0,
          transform: `translate3d(${tooltipVisible ? '0px' : '-6px'}, ${Math.round(tooltipTop - (ITEM_HEIGHT + 2) / 2)}px, 0) scale(${tooltipVisible ? 1 : 0.94})`,
        }"
        data-testid="desktop-fluid-tooltip"
      >
        <div
          class="w-full overflow-hidden rounded-[var(--radius-full)]"
          :style="{ height: `${ITEM_HEIGHT}px` }"
        >
          <div
            class="fluid-tooltip-track flex flex-col transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
            :style="{
              transform: `translate3d(0, ${Math.max(0, activeTooltipIndex) * -ITEM_HEIGHT}px, 0)`,
            }"
          >
            <div
              v-for="item in items"
              :key="item.key"
              class="flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-3 text-[length:var(--text-xs)] font-semibold tracking-wide"
              :style="{ height: `${ITEM_HEIGHT}px`, lineHeight: `${ITEM_HEIGHT}px` }"
              :data-testid="`desktop-fluid-label-${item.key}`"
            >
              <span>{{ item.label }}</span>
              <span
                v-if="item.shortcut"
                class="rounded-[var(--radius-sm)] bg-surface/15 px-1.5 py-0.5 text-[10px] leading-none font-medium opacity-80 font-[family-name:var(--font-mono)]"
              >
                {{ item.shortcut }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </nav>

    <div class="flex w-full flex-col items-center gap-1.5 px-[var(--space-1)]">
      <button
        type="button"
        aria-label="设置"
        title="设置 (Alt+,)"
        :aria-current="activeKey === 'settings' ? 'page' : undefined"
        class="flex h-10 w-full items-center justify-center rounded-[var(--radius-sm)] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
        :class="
          activeKey === 'settings'
            ? 'bg-accent-soft text-accent'
            : 'text-ink-2 hover:bg-subtle hover:text-ink-1'
        "
        data-testid="desktop-nav-settings"
        @click="emit('select', 'settings')"
      >
        <Settings class="size-5 transition-transform duration-300 hover:rotate-45" />
      </button>
      <div class="text-center text-[11px] text-ink-3 font-[family-name:var(--font-mono)]">
        v{{ uiVersion }}
      </div>
    </div>
  </aside>
</template>

<style scoped>
.fluid-active-pill {
  transition:
    transform 300ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1)),
    height 220ms ease;
  will-change: transform;
}

@media (prefers-reduced-motion: reduce) {
  .fluid-active-pill,
  .fluid-tooltip-shell,
  .fluid-tooltip-track {
    transition-duration: 0.01ms !important;
  }
}
</style>
