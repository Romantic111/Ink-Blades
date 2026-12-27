<script setup lang="ts">
/**
 * 全站流体通知岛 & 纸卡堆栈（对应 xiaxia-motion-library 08-rm16-01 & 08-rm16-02）
 * - 墨刃默认态：立体层叠宣纸卡堆栈（纸卡堆栈），多条提醒呈阶梯错层叠放，悬停/点击柔和展开
 * - 霜琉璃态：居中液态玻璃流体通知岛（流体通知岛），带折射高光内折线与微呼吸指示点
 * 遵循 Modern Web Guidance（persistent-toast-notifications）：
 * - 原生 popover="manual" 渐进增强，遇原生模态框 dialog[open] 自动让位隐藏
 * - 悬停或键盘聚焦期间暂停自动消失计时；每条均提供键盘可聚焦关闭按钮与 aria-live 兜底
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Bell, CheckCircle2, Sparkles, AlertTriangle, X } from 'lucide-vue-next';
import { useToastStore, type ToastNotice, type ToastTone } from '@/stores/toast';

const toast = useToastStore();
const regionRef = ref<HTMLElement | null>(null);
const expanded = ref(false);
const modalBlocking = ref(false);

const supportsPopover =
  typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

let modalObserver: MutationObserver | null = null;

function checkOpenModal(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('dialog[open]'));
}

function syncPopoverState(): void {
  const el = regionRef.value as (HTMLElement & {
    showPopover?: () => void;
    hidePopover?: () => void;
  }) | null;
  if (!el || !supportsPopover) return;
  const shouldShow = toast.items.length > 0 && !modalBlocking.value;
  try {
    const isOpen = el.matches(':popover-open');
    if (shouldShow && !isOpen) {
      el.showPopover?.();
    } else if (!shouldShow && isOpen) {
      el.hidePopover?.();
    }
  } catch {
    // 浏览器环境不支持顶层切换时回退至固定定位渲染
  }
}

const visibleItems = computed(() => (modalBlocking.value ? [] : toast.items));

watch(
  () => [toast.items.length, modalBlocking.value] as const,
  async () => {
    if (toast.items.length <= 1) {
      expanded.value = false;
    }
    await nextTick();
    syncPopoverState();
  },
  { immediate: true },
);

function handleEnter(): void {
  toast.pauseAll();
  if (toast.items.length > 1) {
    expanded.value = true;
  }
}

function handleLeave(): void {
  expanded.value = false;
  toast.resumeAll();
}

function handleFocusIn(): void {
  toast.pauseAll();
  if (toast.items.length > 1) {
    expanded.value = true;
  }
}

function handleFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null;
  if (next && regionRef.value?.contains(next)) return;
  expanded.value = false;
  toast.resumeAll();
}

function handleAction(notice: ToastNotice): void {
  notice.onAction?.();
  toast.dismiss(notice.id);
}

function handleDismiss(id: number): void {
  toast.dismiss(id);
}

function toneStripeClass(tone: ToastTone): string {
  if (tone === 'success') return 'ib-tone-success';
  if (tone === 'warn') return 'ib-tone-warn';
  if (tone === 'accent') return 'ib-tone-accent';
  return 'ib-tone-info';
}

function cardStackStyle(index: number) {
  if (expanded.value || index === 0) {
    return {
      zIndex: 40 - index,
      transform: 'translate3d(0, 0, 0) scale(1)',
      opacity: 1,
    };
  }
  const offsetY = index * 9;
  const scale = Math.max(0.88, 1 - index * 0.045);
  const opacity = Math.max(0.55, 1 - index * 0.18);
  return {
    zIndex: 40 - index,
    transform: `translate3d(0, ${offsetY}px, 0) scale(${scale})`,
    opacity,
  };
}

onMounted(() => {
  modalBlocking.value = checkOpenModal();
  syncPopoverState();
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    modalObserver = new MutationObserver(() => {
      const blocked = checkOpenModal();
      if (blocked !== modalBlocking.value) {
        modalBlocking.value = blocked;
      }
    });
    modalObserver.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open'],
    });
  }
});

onBeforeUnmount(() => {
  modalObserver?.disconnect();
  modalObserver = null;
});
</script>

<template>
  <!-- 屏幕阅读器无障碍兜底播报区域（始终挂载在 DOM 中） -->
  <div class="sr-only" aria-live="polite" aria-atomic="true">
    {{ toast.liveAnnouncement }}
  </div>

  <div
    ref="regionRef"
    :popover="supportsPopover ? 'manual' : undefined"
    role="region"
    aria-label="站内实时提醒"
    data-testid="fluid-notice-island"
    class="ib-notice-island pointer-events-none fixed top-3 left-1/2 z-[70] w-[min(92vw,372px)] -translate-x-1/2"
    :class="{ 'is-empty': visibleItems.length === 0 }"
  >
    <TransitionGroup
      name="ib-island-card"
      tag="div"
      class="relative flex flex-col"
      :class="expanded ? 'gap-2' : ''"
      @mouseenter="handleEnter"
      @mouseleave="handleLeave"
      @focusin="handleFocusIn"
      @focusout="handleFocusOut"
    >
      <article
        v-for="(item, idx) in visibleItems"
        :key="item.id"
        class="ib-notice-card pointer-events-auto flex items-start gap-2.5 rounded-[var(--radius-md)] border px-3 py-2.5 text-ink-1 shadow-lg"
        :class="[
          !expanded && idx > 0 ? 'absolute inset-x-0 top-0' : 'relative',
          toneStripeClass(item.tone),
        ]"
        :style="cardStackStyle(idx)"
        :data-testid="`toast-notice-${item.id}`"
        @click="visibleItems.length > 1 && !expanded ? (expanded = true) : undefined"
      >
        <!-- 墨刃竖向朱砂印记条 / 霜琉璃微光圆点 -->
        <span class="ib-notice-seal mt-0.5 h-4 w-1 shrink-0 rounded-[var(--radius-full)]" aria-hidden="true" />

        <div class="mt-0.5 shrink-0 text-accent" aria-hidden="true">
          <CheckCircle2 v-if="item.tone === 'success'" class="size-4 ib-tone-icon" />
          <AlertTriangle v-else-if="item.tone === 'warn'" class="size-4 ib-tone-icon" />
          <Sparkles v-else-if="item.tone === 'accent'" class="size-4 ib-tone-icon" />
          <Bell v-else class="size-4 ib-tone-icon" />
        </div>

        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="flex items-center justify-between gap-2">
            <p class="m-0 truncate text-[length:var(--text-sm)] font-semibold leading-snug text-ink-1">
              {{ item.title }}
            </p>
            <span
              v-if="!expanded && idx === 0 && visibleItems.length > 1"
              class="shrink-0 rounded-[var(--radius-full)] bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold font-[family-name:var(--font-mono)] text-accent"
            >
              +{{ visibleItems.length - 1 }}
            </span>
          </div>
          <p
            v-if="item.body"
            class="m-0 line-clamp-2 break-words text-[length:var(--text-xs)] leading-snug text-ink-2"
          >
            {{ item.body }}
          </p>
          <div v-if="item.actionLabel" class="pt-1">
            <button
              type="button"
              class="cursor-pointer rounded-[var(--radius-sm)] bg-accent-soft px-2 py-0.5 text-[length:var(--text-xs)] font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-ink focus-visible:outline-2 focus-visible:outline-accent"
              @click.stop="handleAction(item)"
            >
              {{ item.actionLabel }}
            </button>
          </div>
        </div>

        <button
          type="button"
          aria-label="关闭提醒"
          class="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-ink-3 transition-colors hover:bg-subtle hover:text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
          @click.stop="handleDismiss(item.id)"
        >
          <X class="size-3.5" aria-hidden="true" />
        </button>
      </article>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.ib-notice-island {
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  overflow: visible;
  inset: auto;
  top: max(12px, env(safe-area-inset-top, 0px));
  left: 50%;
}

.ib-notice-island.is-empty {
  display: none;
}

.ib-notice-card {
  border-color: var(--motion-island-border);
  background: var(--motion-island-bg);
  transform-origin: top center;
  transition:
    transform 340ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1)),
    opacity 220ms ease,
    box-shadow 220ms ease;
}

.ib-tone-info .ib-notice-seal,
.ib-tone-accent .ib-notice-seal {
  background-color: var(--motion-island-stripe);
}

.ib-tone-info .ib-tone-icon,
.ib-tone-accent .ib-tone-icon {
  color: var(--accent);
}

.ib-tone-success .ib-notice-seal {
  background-color: var(--motion-island-success);
}

.ib-tone-success .ib-tone-icon {
  color: var(--motion-island-success);
}

.ib-tone-warn .ib-notice-seal {
  background-color: var(--motion-island-warn);
}

.ib-tone-warn .ib-tone-icon {
  color: var(--motion-island-warn);
}

/* 进出场物理弹簧动画（仅驱动 transform / opacity） */
.ib-island-card-enter-active {
  transition:
    transform 360ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1)),
    opacity 220ms ease;
}

.ib-island-card-leave-active {
  transition:
    transform 220ms var(--ease-snappy, cubic-bezier(0.22, 1, 0.36, 1)),
    opacity 180ms ease;
}

.ib-island-card-enter-from {
  opacity: 0;
  transform: translate3d(0, -18px, 0) scale(0.92);
}

.ib-island-card-leave-to {
  opacity: 0;
  transform: translate3d(0, -10px, 0) scale(0.94);
}

@media (prefers-reduced-motion: reduce) {
  .ib-notice-card,
  .ib-island-card-enter-active,
  .ib-island-card-leave-active {
    transition: opacity 120ms ease;
  }

  .ib-island-card-enter-from,
  .ib-island-card-leave-to {
    transform: none;
  }
}
</style>
