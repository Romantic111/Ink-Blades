<script setup lang="ts">
/**
 * 移动端 QQ 风格侧滑主人主页抽屉
 * 使用顶层模态 <dialog> 承载，采用纯合成层 transform 弹簧滑入与 1:1 跟手左滑关闭，
 * 避免不同 WebView 内核下 scroll-snap / IntersectionObserver 竞态误关抽屉的问题。
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import {
  Award,
  Bookmark,
  ChevronRight,
  Download,
  FileText,
  LogOut,
  Moon,
  Settings,
  Shield,
  Sun,
  User,
  X,
} from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import type { MeSection } from '@/components/me/MeSidebar.vue';

const props = defineProps<{
  open: boolean;
  uid: number;
  nickname: string;
  hasAvatar: boolean;
  avatarSrc: string | null;
  level: number;
  xp: number;
  roleLabel: string;
  canModerate: boolean;
  isDark: boolean;
  isWebBrowser: boolean;
  hasUpdate: boolean;
  friendCount: number;
  unreadNotifications: number;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  openFriends: [];
  openNotifications: [];
  openMe: [section: MeSection];
  openSettings: [];
  openAdmin: [];
  openDownload: [];
  toggleTheme: [];
  logout: [];
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const sheetRef = ref<HTMLElement | null>(null);
const shown = ref(false);
const dragging = ref(false);
const dragOffset = ref(0);

let closeTimer: number | null = null;
let touchStart: { x: number; y: number; time: number; lockedAxis: 'x' | 'y' | null } | null = null;

const xpPercent = computed(() => {
  if (props.level >= 99) return 100;
  return props.xp % 100;
});

const backdropOpacity = computed(() => {
  if (!shown.value) return 0;
  if (!dragging.value) return 1;
  const width = sheetRef.value?.offsetWidth || 300;
  return Math.max(0, Math.min(1, 1 + dragOffset.value / width));
});

const sheetTransform = computed(() => {
  if (!shown.value) return 'translate3d(-100%, 0, 0)';
  if (dragging.value && dragOffset.value < 0) {
    return `translate3d(${dragOffset.value}px, 0, 0)`;
  }
  return 'translate3d(0, 0, 0)';
});

function clearCloseTimer(): void {
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }
}

function openDrawer(): void {
  const dialog = dialogRef.value;
  if (!dialog) return;
  clearCloseTimer();
  dragging.value = false;
  dragOffset.value = 0;
  if (!dialog.open) {
    dialog.showModal();
  }
  // 先保持在左侧收起态一帧，再触发合成层平滑滑入
  shown.value = false;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (props.open && dialog.open) {
        shown.value = true;
      }
    });
  });
}

let pendingAction: (() => void) | null = null;
function closeDrawer(): void {
  const dialog = dialogRef.value;
  clearCloseTimer();
  dragging.value = false;
  dragOffset.value = 0;
  shown.value = false;
  if (!dialog || !dialog.open) {
    if (props.open) emit('update:open', false);
    return;
  }
  closeTimer = window.setTimeout(() => {
    closeTimer = null;
    if (dialog.open) dialog.close();
    if (props.open) emit('update:open', false);
    const action = pendingAction;
    pendingAction = null;
    action?.();
  }, 240);
}

function handleBackdropClick(event: MouseEvent): void {
  if (event.target === dialogRef.value || (event.target as HTMLElement)?.dataset?.drawerBackdrop === '1') {
    closeDrawer();
  }
}

function handleCancel(event: Event): void {
  event.preventDefault();
  closeDrawer();
}

function handleTouchStart(event: TouchEvent): void {
  const touch = event.touches[0];
  if (!touch || !shown.value) return;
  touchStart = { x: touch.clientX, y: touch.clientY, time: Date.now(), lockedAxis: null };
}

function handleTouchMove(event: TouchEvent): void {
  if (!touchStart) return;
  const touch = event.touches[0];
  if (!touch) return;
  const dx = touch.clientX - touchStart.x;
  const dy = touch.clientY - touchStart.y;
  if (!touchStart.lockedAxis) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    touchStart.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
  }
  if (touchStart.lockedAxis !== 'x') return;
  if (dx < 0) {
    dragging.value = true;
    dragOffset.value = dx;
  } else if (dragging.value) {
    dragOffset.value = 0;
  }
}

function handleTouchEnd(): void {
  if (!touchStart) return;
  const elapsed = Math.max(1, Date.now() - touchStart.time);
  const delta = dragOffset.value;
  const width = sheetRef.value?.offsetWidth || 300;
  const velocity = Math.abs(delta) / elapsed;
  touchStart = null;
  if (dragging.value && (Math.abs(delta) > width * 0.28 || (delta < -32 && velocity > 0.35))) {
    closeDrawer();
  } else {
    dragging.value = false;
    dragOffset.value = 0;
  }
}

function runAndClose(action: () => void): void {
  if (pendingAction || !props.open) return;
  pendingAction = action;
  closeDrawer();
}

watch(
  () => props.open,
  async (next) => {
    await nextTick();
    if (next) openDrawer();
    else if (dialogRef.value?.open) {
      pendingAction = null;
      closeDrawer();
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  clearCloseTimer();
  if (dialogRef.value?.open) {
    dialogRef.value.close();
  }
});

defineExpose({ closeDrawer });
</script>

<template>
  <dialog
    ref="dialogRef"
    class="qq-drawer md:hidden"
    aria-label="个人主页侧边栏"
    data-testid="mobile-profile-drawer"
    @cancel="handleCancel"
    @click="handleBackdropClick"
    @touchstart.passive="handleTouchStart"
    @touchmove.passive="handleTouchMove"
    @touchend.passive="handleTouchEnd"
  >
    <!-- 同步渐变的背景遮罩（点击外部关闭） -->
    <div
      data-drawer-backdrop="1"
      class="qq-drawer-backdrop fixed inset-0"
      :class="dragging ? 'transition-none' : 'transition-opacity duration-250 ease-out'"
      :style="{ opacity: backdropOpacity }"
    />

    <!-- 左侧滑出主人主页抽屉面板 -->
    <aside
      ref="sheetRef"
      class="qq-drawer-sheet relative z-10 flex h-full flex-col bg-surface text-ink-1 shadow-lg"
      :class="dragging ? 'transition-none' : 'qq-drawer-sheet--animated'"
      :style="{ transform: sheetTransform }"
    >
      <!-- 顶部主人名片区 -->
      <div class="qq-drawer-hero relative border-b border-hairline px-4 pt-[calc(var(--space-3)+env(safe-area-inset-top))] pb-4">
        <div class="flex items-start justify-between gap-2">
          <button
            type="button"
            class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
            data-testid="drawer-open-profile-hero"
            @click="runAndClose(() => emit('openMe', 'profile'))"
          >
            <div class="shrink-0 rounded-[var(--radius-full)] border-2 border-surface shadow-sm">
              <AppAvatar
                size="lg"
                :src="avatarSrc"
                :has-image="hasAvatar"
                :name="nickname"
              />
            </div>
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex items-center gap-1.5">
                <span class="truncate text-[length:var(--text-md)] font-bold text-ink-1">
                  {{ nickname }}
                </span>
                <AppBadge variant="accent" :label="`Lv${level}`" />
              </div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3 font-[family-name:var(--font-mono)]">
                <span>UID #{{ uid }}</span>
                <span v-if="roleLabel" class="rounded-[var(--radius-sm)] bg-accent-soft px-1.5 py-0.5 text-accent font-sans font-medium">
                  {{ roleLabel }}
                </span>
              </div>
            </div>
          </button>

          <button
            type="button"
            class="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-full)] text-ink-2 hover:bg-subtle hover:text-ink-1"
            aria-label="关闭侧边栏"
            @click="closeDrawer"
          >
            <X class="size-4" aria-hidden="true" />
          </button>
        </div>

        <!-- 经验条与快捷计数 -->
        <div class="mt-3 space-y-2">
          <div class="flex items-center justify-between text-[11px] text-ink-3">
            <span>成长经验 XP {{ xp }}</span>
            <span>{{ level >= 99 ? '已满级' : `${xpPercent}/100` }}</span>
          </div>
          <div class="h-1.5 w-full overflow-hidden rounded-[var(--radius-full)] bg-well">
            <div
              class="h-full rounded-[var(--radius-full)] bg-accent transition-[width] duration-300"
              :style="{ width: `${xpPercent}%` }"
            />
          </div>
          <div class="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-sm)] border border-hairline bg-canvas/80 px-2.5 py-1.5 text-left"
              @click="runAndClose(() => emit('openFriends'))"
            >
              <span class="text-[11px] text-ink-3">好友</span>
              <span class="text-[length:var(--text-sm)] font-bold text-ink-1 font-[family-name:var(--font-mono)] tabular-nums">
                {{ friendCount }}
              </span>
            </button>
            <button
              type="button"
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-sm)] border border-hairline bg-canvas/80 px-2.5 py-1.5 text-left"
              @click="runAndClose(() => emit('openNotifications'))"
            >
              <span class="text-[11px] text-ink-3">未读通知</span>
              <span
                class="text-[length:var(--text-sm)] font-bold font-[family-name:var(--font-mono)] tabular-nums"
                :class="unreadNotifications > 0 ? 'text-accent' : 'text-ink-1'"
              >
                {{ unreadNotifications }}
              </span>
            </button>
          </div>
        </div>
      </div>

      <!-- 中部主人主页导航菜单 -->
      <nav class="flex-1 overflow-y-auto px-3 py-3 space-y-1" aria-label="个人主页功能">
        <button
          type="button"
          class="flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
          data-testid="drawer-item-profile"
          @click="runAndClose(() => emit('openMe', 'profile'))"
        >
          <span class="flex items-center gap-3">
            <User class="size-4.5 text-accent" aria-hidden="true" />
            <span>个人主页</span>
          </span>
          <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
        </button>

        <button
          type="button"
          class="flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
          data-testid="drawer-item-portfolio"
          @click="runAndClose(() => emit('openMe', 'portfolio'))"
        >
          <span class="flex items-center gap-3">
            <Award class="size-4.5 text-accent" aria-hidden="true" />
            <span>作品集与勋章</span>
          </span>
          <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
        </button>

        <button
          type="button"
          class="flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
          data-testid="drawer-item-submissions"
          @click="runAndClose(() => emit('openMe', 'submissions'))"
        >
          <span class="flex items-center gap-3">
            <FileText class="size-4.5 text-accent" aria-hidden="true" />
            <span>我的赛事投稿</span>
          </span>
          <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
        </button>

        <button
          type="button"
          class="flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
          data-testid="drawer-item-posts"
          @click="runAndClose(() => emit('openMe', 'my-posts'))"
        >
          <span class="flex items-center gap-3">
            <Bookmark class="size-4.5 text-accent" aria-hidden="true" />
            <span>我的动态与收藏</span>
          </span>
          <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
        </button>

        <button
          v-if="canModerate"
          type="button"
          class="flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
          data-testid="drawer-item-admin"
          @click="runAndClose(() => emit('openAdmin'))"
        >
          <span class="flex items-center gap-3">
            <Shield class="size-4.5 text-accent" aria-hidden="true" />
            <span>站内管理后台</span>
          </span>
          <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
        </button>

        <button
          v-if="isWebBrowser"
          type="button"
          class="flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
          data-testid="drawer-item-download"
          @click="runAndClose(() => emit('openDownload'))"
        >
          <span class="flex items-center gap-3">
            <Download class="size-4.5 text-accent" aria-hidden="true" />
            <span>下载客户端</span>
          </span>
          <ChevronRight class="size-4 text-ink-3" aria-hidden="true" />
        </button>
      </nav>

      <!-- QQ 风格底部快捷功能栏（设置 / 夜间模式 / 退出） -->
      <footer
        class="grid grid-cols-3 gap-1 border-t border-hairline px-3 pt-2"
        :class="isWebBrowser ? 'pb-2' : 'pb-[calc(var(--space-2)+min(env(safe-area-inset-bottom,0px),20px))]'"
      >
        <button
          type="button"
          class="relative flex min-h-[52px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] text-[length:var(--text-xs)] font-medium text-ink-2 hover:bg-subtle hover:text-ink-1"
          data-testid="drawer-action-settings"
          @click="runAndClose(() => emit('openSettings'))"
        >
          <Settings class="size-4.5" aria-hidden="true" />
          <span>设置</span>
          <AppBadge v-if="hasUpdate" variant="dot" class="absolute top-2 right-5" />
        </button>

        <button
          type="button"
          class="flex min-h-[52px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] text-[length:var(--text-xs)] font-medium text-ink-2 hover:bg-subtle hover:text-ink-1"
          data-testid="drawer-action-theme"
          @click="emit('toggleTheme')"
        >
          <Sun v-if="isDark" class="size-4.5 text-accent" aria-hidden="true" />
          <Moon v-else class="size-4.5 text-accent" aria-hidden="true" />
          <span>{{ isDark ? '日间' : '夜间' }}</span>
        </button>

        <button
          type="button"
          class="flex min-h-[52px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] text-[length:var(--text-xs)] font-medium text-ink-2 hover:bg-subtle hover:text-accent"
          data-testid="drawer-action-logout"
          @click="runAndClose(() => emit('logout'))"
        >
          <LogOut class="size-4.5" aria-hidden="true" />
          <span>退出</span>
        </button>
      </footer>
    </aside>
  </dialog>
</template>

<style scoped>
.qq-drawer {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  overflow: hidden;
}

.qq-drawer::backdrop {
  background: transparent;
}

.qq-drawer-backdrop {
  background: color-mix(in oklab, var(--ink-1) 46%, transparent);
}

.qq-drawer-sheet {
  width: min(20.5rem, 82dvw, calc(100dvw - 44px));
  height: 100dvh;
  border-right: 1px solid var(--neutral-3);
  overflow: hidden;
  will-change: transform;
}

.qq-drawer-sheet--animated {
  transition: transform 260ms var(--ease-snappy, cubic-bezier(0.22, 1, 0.36, 1));
}

.qq-drawer-hero {
  background: linear-gradient(
    160deg,
    color-mix(in oklab, var(--accent) 12%, var(--surface)),
    var(--surface) 75%
  );
}

@media (prefers-reduced-motion: reduce) {
  .qq-drawer-sheet--animated {
    transition-duration: 0.01ms !important;
  }
}
</style>
