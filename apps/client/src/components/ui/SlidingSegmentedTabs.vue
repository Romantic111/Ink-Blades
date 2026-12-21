<script setup lang="ts">
/**
 * 弹簧滑块分段导航器（基于 LeiBox `sliding-pill / morphing-tabs` 交互范式适配）
 * 特性：通过 ResizeObserver 精确测量激活项几何位置，仅用 transform/width 驱动纯合成层滑块；
 * 支持横向轻滑不折行、未读小红点、键盘左右键切换、双主题（墨刃默认 / 霜琉璃）自适应。
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

export interface SegmentedTabItem {
  key: string;
  label: string;
  badge?: number;
  dot?: boolean;
  testId?: string;
}

const props = withDefaults(
  defineProps<{
    modelValue: string;
    items: SegmentedTabItem[];
    size?: 'sm' | 'md';
    stretch?: boolean;
    ariaLabel?: string;
    scrollable?: boolean;
  }>(),
  {
    size: 'md',
    stretch: false,
    ariaLabel: '切换分区',
    scrollable: false,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
}>();

const trackRef = ref<HTMLElement | null>(null);
const itemRefs = ref<Record<string, HTMLButtonElement | null>>({});
const pillLeft = ref(0);
const pillWidth = ref(0);
const pillReady = ref(false);
let resizeObserver: ResizeObserver | null = null;

function setItemRef(key: string, el: unknown): void {
  itemRefs.value[key] = el instanceof HTMLButtonElement ? el : null;
}

function measureActive(): void {
  const track = trackRef.value;
  const activeBtn = itemRefs.value[props.modelValue];
  if (!track || !activeBtn) {
    pillReady.value = false;
    return;
  }
  pillLeft.value = activeBtn.offsetLeft;
  pillWidth.value = activeBtn.offsetWidth;
  pillReady.value = activeBtn.offsetWidth > 0;
}

function selectItem(key: string): void {
  if (key !== props.modelValue) {
    emit('update:modelValue', key);
  }
  nextTick(() => {
    measureActive();
    if (props.scrollable) {
      itemRefs.value[key]?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  });
}

function handleKeydown(event: KeyboardEvent, index: number): void {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
  event.preventDefault();
  const delta = event.key === 'ArrowRight' ? 1 : -1;
  const next = props.items[(index + delta + props.items.length) % props.items.length];
  if (!next) return;
  selectItem(next.key);
  itemRefs.value[next.key]?.focus();
}

watch(
  () => [props.modelValue, props.items.length, props.items.map((i) => i.label).join('|')],
  async () => {
    await nextTick();
    measureActive();
  },
);

onMounted(async () => {
  await nextTick();
  measureActive();
  if (typeof ResizeObserver !== 'undefined' && trackRef.value) {
    resizeObserver = new ResizeObserver(() => measureActive());
    resizeObserver.observe(trackRef.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});
</script>

<template>
  <div
    class="ib-seg-shell relative min-w-0 max-w-full"
    :class="stretch ? 'w-full' : 'inline-flex'"
  >
    <div
      ref="trackRef"
      role="tablist"
      :aria-label="ariaLabel"
      class="ib-seg-track relative flex items-center gap-0.5 rounded-[var(--radius-md)] border border-hairline bg-well p-1"
      :class="[
        stretch ? 'w-full' : 'inline-flex',
        scrollable ? 'overflow-x-auto no-scrollbar max-w-full' : '',
      ]"
    >
      <!-- 物理弹簧滑动激活胶囊 -->
      <span
        v-if="pillReady"
        aria-hidden="true"
        class="ib-seg-pill pointer-events-none absolute top-1 bottom-1 left-0 rounded-[calc(var(--radius-sm)+1px)] bg-surface shadow-sm"
        :style="{
          width: `${pillWidth}px`,
          transform: `translate3d(${pillLeft}px, 0, 0)`,
        }"
      />

      <button
        v-for="(item, index) in items"
        :key="item.key"
        :ref="(el) => setItemRef(item.key, el)"
        type="button"
        role="tab"
        :aria-selected="modelValue === item.key"
        :tabindex="modelValue === item.key ? 0 : -1"
        :data-testid="item.testId"
        class="relative z-10 inline-flex shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-[var(--radius-sm)] font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-accent"
        :class="[
          stretch ? 'flex-1 min-w-0' : '',
          size === 'sm' ? 'min-h-[30px] px-2.5 py-1 text-[length:var(--text-xs)]' : 'min-h-[36px] px-3 py-1.5 text-[length:var(--text-xs)]',
          modelValue === item.key ? 'text-accent font-semibold' : 'text-ink-2 hover:text-ink-1',
        ]"
        @click="selectItem(item.key)"
        @keydown="handleKeydown($event, index)"
      >
        <slot name="icon" :item="item" :active="modelValue === item.key" />
        <span class="truncate">{{ item.label }}</span>
        <span
          v-if="item.badge && item.badge > 0"
          class="inline-flex h-4 min-w-4 items-center justify-center rounded-[var(--radius-full)] bg-accent px-1 text-[10px] font-bold leading-none text-accent-ink"
        >
          {{ item.badge > 99 ? '99+' : item.badge }}
        </span>
        <span
          v-else-if="item.dot"
          aria-hidden="true"
          class="size-1.5 shrink-0 rounded-[var(--radius-full)] bg-accent"
        />
      </button>
    </div>
  </div>
</template>

<style scoped>
.ib-seg-pill {
  border: 1px solid color-mix(in oklab, var(--neutral-3) 65%, transparent);
  transition:
    transform 320ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1)),
    width 280ms var(--ease-snappy, cubic-bezier(0.22, 1, 0.36, 1));
  will-change: transform, width;
}

.no-scrollbar {
  scrollbar-width: none;
}
.no-scrollbar::-webkit-scrollbar {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  .ib-seg-pill {
    transition-duration: 0.01ms !important;
  }
}
</style>
