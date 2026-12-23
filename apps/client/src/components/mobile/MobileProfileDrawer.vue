<script setup lang="ts">
/**
 * 移动端 QQ 风格侧滑主人主页抽屉
 * 遵循 Modern Web Guidance `navigation-drawer` 规范：
 * 顶层模态 <dialog> + 原生横向 CSS scroll-snap 双停靠点手势滑动 + 滚动驱动背景遮罩渐变 + IntersectionObserver 闭环。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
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
  openMe: [section: MeSection];
  openSettings: [];
  openAdmin: [];
  openDownload: [];
  toggleTheme: [];
  logout: [];
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const scrollerRef = ref<HTMLDivElement | null>(null);
const sheetRef = ref<HTMLElement | null>(null);
const backdropProgress = ref(0);

let observer: IntersectionObserver | null = null;
let closingProgrammatically = false;

const xpPercent = computed(() => {
  if (props.level >= 99) return 100;
  return props.xp % 100;
});

function syncBackdropFallback(): void {
  const scroller = scrollerRef.value;
  const sheet = sheetRef.value;
  if (!scroller || !sheet || !sheet.offsetWidth) return;
  const ratio = 1 - Math.min(1, Math.max(0, scroller.scrollLeft / sheet.offsetWidth));
  backdropProgress.value = ratio;
}

function openDrawer(): void {
  const dialog = dialogRef.value;
  const scroller = scrollerRef.value;
  const sheet = sheetRef.value;
  if (!dialog || !scroller || !sheet) return;
  closingProgrammatically = false;
  if (!dialog.open) {
    dialog.showModal();
  }
  // 先置于关闭停靠位，再平滑滑入，兼容未支持 scroll-initial-target 的内核
  scroller.scrollTo({ left: sheet.offsetWidth, behavior: 'instant' as ScrollBehavior });
  backdropProgress.value = 0;
  requestAnimationFrame(() => {
    scroller.scrollTo({ left: 0, behavior: 'smooth' });
    backdropProgress.value = 1;
  });
}

function closeDrawer(): void {
  const dialog = dialogRef.value;
  const scroller = scrollerRef.value;
  const sheet = sheetRef.value;
  if (!dialog || !dialog.open) {
    emit('update:open', false);
    return;
  }
  if (!scroller || !sheet) {
    dialog.close();
    emit('update:open', false);
    return;
  }
  closingProgrammatically = true;
  scroller.scrollTo({ left: sheet.offsetWidth, behavior: 'smooth' });
  backdropProgress.value = 0;
  // 若系统开启减少动画或滚动事件未触发，兜底关闭顶层 dialog
  window.setTimeout(() => {
    if (closingProgrammatically && dialog.open) {
      dialog.close();
      closingProgrammatically = false;
      emit('update:open', false);
    }
  }, 360);
}

function handleBackdropClick(event: MouseEvent): void {
  if (event.target === scrollerRef.value) {
    closeDrawer();
  }
}

function handleCancel(event: Event): void {
  event.preventDefault();
  closeDrawer();
}

function runAndClose(action: () => void): void {
  closeDrawer();
  window.setTimeout(action, 90);
}

watch(
  () => props.open,
  async (next) => {
    await nextTick();
    if (next) openDrawer();
    else if (dialogRef.value?.open) closeDrawer();
  },
);

onMounted(() => {
  const scroller = scrollerRef.value;
  const sheet = sheetRef.value;
  if (scroller && sheet && typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.intersectionRatio <= 0.02 && dialogRef.value?.open) {
          closingProgrammatically = false;
          dialogRef.value.close();
          backdropProgress.value = 0;
          emit('update:open', false);
        }
      },
      { root: scroller, threshold: [0, 0.05, 0.95, 1] },
    );
    observer.observe(sheet);
  }
  if (props.open) {
    openDrawer();
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
});

defineExpose({ closeDrawer });
</script>

<template>
  <dialog
    ref="dialogRef"
    class="qq-drawer md:hidden"
    aria-label="个人主页侧边栏"
    data-testid="mobile-profile-drawer"
    :style="{ '--drawer-backdrop-fallback': String(backdropProgress) }"
    @cancel="handleCancel"
  >
    <div
      ref="scrollerRef"
      class="qq-drawer-scroller"
      @scroll.passive="syncBackdropFallback"
      @click="handleBackdropClick"
    >
      <aside ref="sheetRef" class="qq-drawer-sheet bg-surface text-ink-1 shadow-lg">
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
              autofocus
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
                @click="runAndClose(() => emit('openMe', 'profile'))"
              >
                <span class="text-[11px] text-ink-3">好友</span>
                <span class="text-[length:var(--text-sm)] font-bold text-ink-1 font-[family-name:var(--font-mono)] tabular-nums">
                  {{ friendCount }}
                </span>
              </button>
              <button
                type="button"
                class="flex cursor-pointer items-center justify-between rounded-[var(--radius-sm)] border border-hairline bg-canvas/80 px-2.5 py-1.5 text-left"
                @click="runAndClose(() => emit('openMe', 'my-posts'))"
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
            class="qq-drawer-row flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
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
            class="qq-drawer-row flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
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
            class="qq-drawer-row flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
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
            class="qq-drawer-row flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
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
            class="qq-drawer-row flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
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
            class="qq-drawer-row flex w-full min-h-[48px] cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle"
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
        <footer class="grid grid-cols-3 gap-1 border-t border-hairline px-3 pt-2.5 pb-[calc(var(--space-2)+env(safe-area-inset-bottom))]">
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
    </div>
  </dialog>
</template>

<style scoped>
.qq-drawer {
  --drawer-width: min(20.5rem, 82dvw, calc(100dvw - 44px));
  --drawer-backdrop: var(--drawer-backdrop-fallback, 0);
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
  overflow: visible;
}

.qq-drawer::backdrop {
  background: color-mix(in oklab, var(--ink-1) 48%, transparent);
  opacity: var(--drawer-backdrop);
}

.qq-drawer-scroller {
  position: relative;
  display: grid;
  grid-template-columns: var(--drawer-width) 100%;
  width: 100%;
  height: 100%;
  overflow-x: scroll;
  overflow-y: hidden;
  overscroll-behavior: none;
  scrollbar-width: none;
  scroll-snap-type: x mandatory;
}

.qq-drawer-scroller::-webkit-scrollbar {
  display: none;
}

.qq-drawer-scroller::after {
  content: '';
  scroll-snap-align: end;
}

.qq-drawer-sheet {
  display: flex;
  flex-direction: column;
  height: 100svh;
  border-right: 1px solid var(--neutral-3);
  scroll-snap-align: start;
  overflow: hidden;
}

.qq-drawer-hero {
  background: linear-gradient(
    160deg,
    color-mix(in oklab, var(--accent) 12%, var(--surface)),
    var(--surface) 75%
  );
}

@supports (animation-timeline: scroll()) {
  .qq-drawer {
    timeline-scope: --qq-drawer-fade;
    animation: qq-drawer-backdrop-fade linear both;
    animation-timeline: --qq-drawer-fade;
  }

  .qq-drawer-scroller {
    scroll-timeline: --qq-drawer-fade x;
  }

  @keyframes qq-drawer-backdrop-fade {
    0% {
      --drawer-backdrop: 1;
    }
    100% {
      --drawer-backdrop: 0;
    }
  }
}

@media (prefers-reduced-motion: no-preference) {
  .qq-drawer-scroller {
    scroll-behavior: smooth;
  }
}
</style>
