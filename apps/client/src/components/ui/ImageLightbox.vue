<script setup lang="ts">
/**
 * 高清卡图灯箱查看器：支持双指/滚轮缩放、拖拽平移、左右翻页与一键保存原图
 */
import { computed, onUnmounted, ref, watch } from 'vue';
import { ChevronLeft, ChevronRight, Columns2, Download, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-vue-next';
import { downloadAuthorizedFile, fetchAuthorizedMedia } from '@/adapters/media';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import ElasticImageCompare from '@/components/ui/ElasticImageCompare.vue';
import { useLightboxStore } from '@/stores/lightbox';

const store = useLightboxStore();

const resolvedSrc = ref<string | null>(null);
const loading = ref(false);
const saving = ref(false);
const compareMode = ref(false);
const scale = ref(1);

const nextCompareItem = computed(() => {
  if (store.items.length < 2) return null;
  return store.items[(store.index + 1) % store.items.length] ?? null;
});
const translateX = ref(0);
const translateY = ref(0);
const dragging = ref(false);

let dragStartX = 0;
let dragStartY = 0;
let dragOriginX = 0;
let dragOriginY = 0;
let pinchStartDist = 0;
let pinchStartScale = 1;

const imageTransformStyle = computed(() => ({
  transform: `translate(${translateX.value}px, ${translateY.value}px) scale(${scale.value})`,
  transition: dragging.value ? 'none' : 'transform 140ms ease-out',
}));

const displayTitle = computed(() => {
  const item = store.currentItem;
  if (!item) return '';
  return item.title || item.filename || '高清大图预览';
});

function resetTransform(): void {
  scale.value = 1;
  translateX.value = 0;
  translateY.value = 0;
}

function zoomBy(delta: number): void {
  const next = Math.min(4, Math.max(0.5, Number((scale.value + delta).toFixed(2))));
  scale.value = next;
  if (next <= 1) {
    translateX.value = 0;
    translateY.value = 0;
  }
}

function handleWheel(event: WheelEvent): void {
  event.preventDefault();
  zoomBy(event.deltaY < 0 ? 0.2 : -0.2);
}

function handlePointerDown(event: PointerEvent): void {
  if (scale.value <= 1) return;
  dragging.value = true;
  dragStartX = event.clientX;
  dragStartY = event.clientY;
  dragOriginX = translateX.value;
  dragOriginY = translateY.value;
}

function handlePointerMove(event: PointerEvent): void {
  if (!dragging.value) return;
  translateX.value = dragOriginX + (event.clientX - dragStartX);
  translateY.value = dragOriginY + (event.clientY - dragStartY);
}

function handlePointerUp(): void {
  dragging.value = false;
}

function touchDistance(touches: TouchList): number {
  if (touches.length < 2) return 0;
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
}

function handleTouchStart(event: TouchEvent): void {
  if (event.touches.length === 2) {
    pinchStartDist = touchDistance(event.touches);
    pinchStartScale = scale.value;
  }
}

function handleTouchMove(event: TouchEvent): void {
  if (event.touches.length === 2 && pinchStartDist > 0) {
    event.preventDefault();
    const ratio = touchDistance(event.touches) / pinchStartDist;
    scale.value = Math.min(4, Math.max(0.5, Number((pinchStartScale * ratio).toFixed(2))));
  }
}

async function handleDownload(): Promise<void> {
  const item = store.currentItem;
  if (!item || saving.value) return;
  saving.value = true;
  const name = item.filename || `ink-blades-card-${Date.now()}.png`;
  try {
    if (item.src.startsWith('/api/')) {
      await downloadAuthorizedFile(item.src, name);
      return;
    }
    const href = resolvedSrc.value || item.src;
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    saving.value = false;
  }
}

function handleKeydown(event: KeyboardEvent): void {
  if (!store.isOpen) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    store.close();
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    store.prev();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    store.next();
  } else if (event.key === '+' || event.key === '=') {
    event.preventDefault();
    zoomBy(0.25);
  } else if (event.key === '-') {
    event.preventDefault();
    zoomBy(-0.25);
  } else if (event.key === '0') {
    event.preventDefault();
    resetTransform();
  }
}

watch(
  () => [store.isOpen, store.currentItem?.src] as const,
  async ([open, src], _prev, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    resetTransform();
    if (!open || !src) {
      resolvedSrc.value = null;
      compareMode.value = false;
      return;
    }
    if (!src.startsWith('/api/')) {
      resolvedSrc.value = src;
      loading.value = false;
      return;
    }
    loading.value = true;
    resolvedSrc.value = null;
    const blobUrl = await fetchAuthorizedMedia(src);
    if (active) {
      resolvedSrc.value = blobUrl;
      loading.value = false;
    }
  },
  { immediate: true }
);

watch(
  () => store.isOpen,
  (open) => {
    if (open) {
      window.addEventListener('keydown', handleKeydown);
    } else {
      window.removeEventListener('keydown', handleKeydown);
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <div
    v-if="store.isOpen"
    class="fixed inset-0 z-50 flex flex-col bg-ink-1/90 text-accent-ink select-none"
    role="dialog"
    aria-modal="true"
    aria-label="高清卡图查看器"
    data-testid="image-lightbox-modal"
    @click.self="store.close()"
    @pointermove="handlePointerMove"
    @pointerup="handlePointerUp"
  >
    <!-- 顶部工具栏 -->
    <div class="flex shrink-0 items-center justify-between gap-3 border-b border-surface/15 px-[var(--space-2)] py-2.5 sm:px-[var(--space-3)]">
      <div class="min-w-0 flex items-center gap-2">
        <span class="truncate text-[length:var(--text-sm)] font-medium">{{ displayTitle }}</span>
        <span
          v-if="store.items.length > 1"
          class="shrink-0 rounded-[var(--radius-sm)] bg-surface/15 px-2 py-0.5 text-[length:var(--text-xs)] font-[family-name:var(--font-mono)]"
        >
          {{ store.index + 1 }} / {{ store.items.length }}
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <button
          v-if="store.items.length >= 2"
          type="button"
          class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-2.5 text-[length:var(--text-xs)] transition-colors"
          :class="compareMode ? 'bg-accent text-accent-ink font-semibold' : 'bg-surface/15 hover:bg-surface/25'"
          data-testid="lightbox-compare-toggle"
          @click="compareMode = !compareMode"
        >
          <Columns2 class="size-3.5" />
          <span class="hidden sm:inline">{{ compareMode ? '退出对比' : '双图对比' }}</span>
        </button>
        <button
          v-if="!compareMode"
          type="button"
          class="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] bg-surface/15 hover:bg-surface/25"
          aria-label="缩小"
          data-testid="lightbox-zoom-out"
          @click="zoomBy(-0.25)"
        >
          <ZoomOut class="size-4" />
        </button>
        <span
          v-if="!compareMode"
          class="min-w-12 text-center text-[length:var(--text-xs)] font-[family-name:var(--font-mono)]"
          data-testid="lightbox-scale-label"
        >
          {{ Math.round(scale * 100) }}%
        </span>
        <button
          v-if="!compareMode"
          type="button"
          class="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] bg-surface/15 hover:bg-surface/25"
          aria-label="放大"
          data-testid="lightbox-zoom-in"
          @click="zoomBy(0.25)"
        >
          <ZoomIn class="size-4" />
        </button>
        <button
          v-if="!compareMode"
          type="button"
          class="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] bg-surface/15 hover:bg-surface/25"
          aria-label="重置缩放"
          data-testid="lightbox-zoom-reset"
          @click="resetTransform"
        >
          <RotateCcw class="size-4" />
        </button>
        <button
          type="button"
          class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] bg-surface/15 px-2.5 text-[length:var(--text-xs)] hover:bg-surface/25"
          :disabled="saving"
          data-testid="lightbox-download-btn"
          @click="handleDownload"
        >
          <Download class="size-3.5" />
          <span class="hidden sm:inline">保存原图</span>
        </button>
        <button
          type="button"
          class="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] bg-surface/15 hover:bg-surface/25"
          aria-label="关闭大图预览"
          data-testid="lightbox-close-btn"
          @click="store.close()"
        >
          <X class="size-4" />
        </button>
      </div>
    </div>

    <!-- 中央视口 -->
    <div
      class="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-[var(--space-2)]"
      @wheel="handleWheel"
      @click.self="store.close()"
      @touchstart="handleTouchStart"
      @touchmove="handleTouchMove"
    >
      <button
        v-if="store.items.length > 1"
        type="button"
        class="absolute left-3 z-10 inline-flex size-10 cursor-pointer items-center justify-center rounded-[var(--radius-full)] bg-surface/20 hover:bg-surface/35"
        aria-label="上一张"
        data-testid="lightbox-prev-btn"
        @click.stop="store.prev()"
      >
        <ChevronLeft class="size-5" />
      </button>

      <div
        v-if="compareMode && store.currentItem && nextCompareItem"
        class="w-full max-w-4xl px-12"
        @click.stop
      >
        <ElasticImageCompare
          :before-src="store.currentItem.src"
          :after-src="nextCompareItem.src"
          :before-label="`图 ${store.index + 1}`"
          :after-label="`图 ${((store.index + 1) % store.items.length) + 1}`"
          height-class="h-[74vh]"
          aria-label="灯箱双图对比滑杆"
        />
      </div>
      <div
        v-else-if="loading"
        class="h-[62vh] w-[min(78vw,460px)] overflow-hidden rounded-[var(--radius-md)] border border-hairline shadow-lg"
      >
        <ShimmerSkeleton variant="media" label="正在加载高清原图" />
      </div>
      <img
        v-else-if="resolvedSrc"
        :src="resolvedSrc"
        :alt="displayTitle"
        :style="imageTransformStyle"
        class="max-h-[82vh] max-w-[92vw] rounded-[var(--radius-md)] object-contain shadow-lg"
        :class="scale > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'"
        draggable="false"
        @dblclick="scale > 1 ? resetTransform() : zoomBy(1)"
        @pointerdown.stop="handlePointerDown"
      />
      <div v-else class="text-[length:var(--text-sm)] text-accent-ink/70">图片加载失败或已失效</div>

      <button
        v-if="store.items.length > 1"
        type="button"
        class="absolute right-3 z-10 inline-flex size-10 cursor-pointer items-center justify-center rounded-[var(--radius-full)] bg-surface/20 hover:bg-surface/35"
        aria-label="下一张"
        data-testid="lightbox-next-btn"
        @click.stop="store.next()"
      >
        <ChevronRight class="size-5" />
      </button>
    </div>
  </div>
</template>
