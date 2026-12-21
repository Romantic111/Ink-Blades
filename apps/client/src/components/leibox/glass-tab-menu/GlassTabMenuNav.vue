<script setup lang="ts">
/**
 * 移动端玻璃标签栏与展开六宫格菜单（基于 LeiBox `glass-tab-menu` 设计参考升级适配）
 * 特性：
 * - 4 项磨砂玻璃胶囊底栏（物理弹簧滑动高亮药丸）+ 右侧圆形 + 号旋转展开毛玻璃面板；
 * - 顶部大卡片突出「设计工坊」核心创作入口，下方 3×2 快捷六宫格涵盖朋友圈、通讯录、工作台、建群、明暗与设置；
 * - 保留 closeMenu 暴露与 activeTab 自动收起，完美配合安卓物理返回键。
 */
import { computed, ref, watch } from 'vue';
import {
  Briefcase,
  Camera,
  Compass,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  PenTool,
  Plus,
  Settings,
  Sun,
  Trophy,
  User,
  Users,
} from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';

export type MobileNavKey =
  | 'messages'
  | 'contest'
  | 'plaza'
  | 'moments'
  | 'contacts'
  | 'me'
  | 'settings';
export type PrimaryTabKey = 'messages' | 'contest' | 'plaza' | 'me';

const props = defineProps<{
  activeTab: MobileNavKey;
  messageUnread: number;
  plazaDot: boolean;
  momentsDot: boolean;
  contactsPending: number;
  contactsDot: boolean;
  isDark: boolean;
  hasUpdate?: boolean;
}>();

const emit = defineEmits<{
  selectTab: [key: MobileNavKey];
  openStudio: [];
  openWorkstation: [];
  createGroup: [];
  toggleTheme: [];
  openSettings: [];
}>();

const menuOpen = ref(false);

const primaryTabs = computed<Array<{ key: PrimaryTabKey; label: string; count?: number; dot?: boolean }>>(() => [
  { key: 'messages', label: '消息', count: props.messageUnread, dot: props.contactsDot || props.contactsPending > 0 },
  { key: 'contest', label: '赛事' },
  { key: 'plaza', label: '广场', dot: props.plazaDot || props.momentsDot },
  { key: 'me', label: '我的', dot: Boolean(props.hasUpdate) },
]);

const current = computed(() => {
  if (props.activeTab === 'contacts') return 'messages';
  if (props.activeTab === 'moments') return 'plaza';
  if (props.activeTab === 'settings') return 'me';
  return props.activeTab;
});

const activePrimaryIndex = computed(() =>
  primaryTabs.value.findIndex((item) => item.key === current.value),
);

const secondaryActive = computed(
  () => props.activeTab === 'moments' || props.activeTab === 'contacts' || props.activeTab === 'settings',
);

const hasSecondaryUnread = computed(
  () => props.momentsDot || props.contactsPending > 0 || props.contactsDot,
);

function closeMenu(): boolean {
  const wasOpen = menuOpen.value;
  menuOpen.value = false;
  return wasOpen;
}

function chooseTab(key: MobileNavKey): void {
  menuOpen.value = false;
  emit('selectTab', key);
}

function triggerAction(
  action: 'moments' | 'contacts' | 'studio' | 'workstation' | 'group' | 'theme' | 'settings',
): void {
  menuOpen.value = false;
  if (action === 'moments') emit('selectTab', 'moments');
  else if (action === 'contacts') emit('selectTab', 'contacts');
  else if (action === 'studio') emit('openStudio');
  else if (action === 'workstation') emit('openWorkstation');
  else if (action === 'group') emit('createGroup');
  else if (action === 'theme') emit('toggleTheme');
  else if (action === 'settings') emit('openSettings');
}

watch(() => props.activeTab, closeMenu);
defineExpose({ closeMenu });
</script>

<template>
  <div
    class="relative z-30 flex md:hidden shrink-0 flex-col bg-canvas/70 px-[var(--space-1)] pt-[var(--space-1)] pb-[calc(var(--space-1)+env(safe-area-inset-bottom))]"
    data-testid="mobile-glass-nav"
    @keydown.escape="menuOpen = false"
  >
    <!-- 点击外部关闭快捷菜单遮罩 -->
    <div
      v-if="menuOpen"
      class="fixed inset-0 z-20 bg-ink-1/16 backdrop-blur-[2px]"
      aria-hidden="true"
      @click="menuOpen = false"
    />

    <!-- 展开的磨砂六宫格 + 工坊快捷面板 -->
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-y-2 scale-95 opacity-0"
      enter-to-class="translate-y-0 scale-100 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 scale-100 opacity-100"
      leave-to-class="translate-y-2 scale-95 opacity-0"
    >
      <div
        v-if="menuOpen"
        class="glass-surface absolute right-[var(--space-1)] bottom-full left-[var(--space-1)] z-30 mx-auto mb-[var(--space-1)] max-h-[68dvh] overflow-y-auto w-auto max-w-md rounded-[var(--radius-md)] border border-line p-2.5 shadow-lg"
        role="menu"
        aria-label="扩展功能菜单"
        data-testid="mobile-glass-menu"
      >
        <div class="mx-auto mb-2 h-1 w-8 rounded-[var(--radius-full)] bg-line" aria-hidden="true" />
        <div class="mb-2 flex items-center justify-between px-1">
          <span class="text-[11px] font-semibold tracking-wide text-ink-3">快捷创作与导航</span>
          <span class="text-[11px] text-ink-3">Ink &amp; Blades</span>
        </div>

        <!-- 主推创作横幅：设计工坊 -->
        <button
          type="button"
          role="menuitem"
          class="mb-2 flex min-h-[48px] w-full cursor-pointer items-center justify-between rounded-[var(--radius-sm)] border border-accent/35 bg-accent-soft px-3 py-2 text-left text-accent transition-opacity active:opacity-85"
          data-testid="mobile-glass-action-studio"
          @click="triggerAction('studio')"
        >
          <span class="flex items-center gap-2.5">
            <span class="flex size-8 items-center justify-center rounded-[var(--radius-sm)] bg-accent text-accent-ink shadow-sm">
              <PenTool class="size-4" aria-hidden="true" />
            </span>
            <span>
              <span class="block text-[length:var(--text-sm)] font-bold leading-tight">武将卡设计工坊</span>
              <span class="block text-[11px] text-ink-2">自由排版 · PSD 导入 · 一键投稿</span>
            </span>
          </span>
        </button>

        <!-- 六宫格功能网格 -->
        <div class="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            role="menuitem"
            class="relative flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-hairline/70 py-1.5 text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
            :class="activeTab === 'moments' ? 'border-accent/40 bg-accent-soft text-accent font-semibold' : 'bg-well/50 text-ink-1 hover:bg-subtle'"
            data-testid="mobile-glass-action-moments"
            @click="triggerAction('moments')"
          >
            <Camera class="size-4.5 text-accent" aria-hidden="true" />
            <span>朋友圈</span>
            <AppBadge v-if="momentsDot" variant="dot" class="absolute top-1.5 right-3.5" />
          </button>

          <button
            type="button"
            role="menuitem"
            class="relative flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-hairline/70 py-1.5 text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
            :class="activeTab === 'contacts' ? 'border-accent/40 bg-accent-soft text-accent font-semibold' : 'bg-well/50 text-ink-1 hover:bg-subtle'"
            data-testid="mobile-glass-action-contacts"
            @click="triggerAction('contacts')"
          >
            <Users class="size-4.5 text-accent" aria-hidden="true" />
            <span>通讯录</span>
            <AppBadge v-if="contactsPending > 0" :count="contactsPending" class="absolute top-1 right-2" />
            <AppBadge v-else-if="contactsDot" variant="dot" class="absolute top-1.5 right-3.5" />
          </button>

          <button
            type="button"
            role="menuitem"
            class="flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-hairline/70 bg-well/50 py-1.5 text-[length:var(--text-xs)] font-medium text-ink-1 transition-colors hover:bg-subtle cursor-pointer"
            data-testid="mobile-glass-action-workstation"
            @click="triggerAction('workstation')"
          >
            <Briefcase class="size-4.5 text-accent" aria-hidden="true" />
            <span>赛事工作台</span>
          </button>

          <button
            type="button"
            role="menuitem"
            class="flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-hairline/70 bg-well/50 py-1.5 text-[length:var(--text-xs)] font-medium text-ink-1 transition-colors hover:bg-subtle cursor-pointer"
            data-testid="mobile-glass-action-group"
            @click="triggerAction('group')"
          >
            <MessageSquarePlus class="size-4.5 text-accent" aria-hidden="true" />
            <span>发起群聊</span>
          </button>

          <button
            type="button"
            role="menuitem"
            class="flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-hairline/70 bg-well/50 py-1.5 text-[length:var(--text-xs)] font-medium text-ink-1 transition-colors hover:bg-subtle cursor-pointer"
            data-testid="mobile-glass-action-theme"
            @click="triggerAction('theme')"
          >
            <Sun v-if="isDark" class="size-4.5 text-accent" aria-hidden="true" />
            <Moon v-else class="size-4.5 text-accent" aria-hidden="true" />
            <span>{{ isDark ? '切换浅色' : '切换暗色' }}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            class="relative flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-hairline/70 py-1.5 text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
            :class="activeTab === 'settings' ? 'border-accent/40 bg-accent-soft text-accent font-semibold' : 'bg-well/50 text-ink-1 hover:bg-subtle'"
            data-testid="mobile-glass-action-settings"
            @click="triggerAction('settings')"
          >
            <Settings class="size-4.5 text-accent" aria-hidden="true" />
            <span>系统设置</span>
            <AppBadge v-if="hasUpdate" variant="dot" class="absolute top-1.5 right-3.5" />
          </button>
        </div>
      </div>
    </Transition>

    <!-- 底部主胶囊 + 圆形扩展钮 -->
    <div class="relative z-30 mx-auto flex w-full max-w-md items-center gap-[var(--space-1)]">
      <nav
        class="glass-surface relative grid flex-1 grid-cols-4 items-center rounded-[var(--radius-full)] border border-line p-1 shadow-md"
        aria-label="底部主导航"
      >
        <!-- 平滑滑动高亮胶囊 -->
        <span
          aria-hidden="true"
          class="dock-active-pill pointer-events-none absolute top-1 bottom-1 left-1 rounded-[var(--radius-full)] bg-accent-soft"
          :style="{
            width: 'calc((100% - 8px) / 4)',
            opacity: activePrimaryIndex >= 0 ? 1 : 0,
            transform: `translate3d(${Math.max(0, activePrimaryIndex) * 100}%, 0, 0)`,
          }"
        />

        <button
          v-for="item in primaryTabs"
          :key="item.key"
          type="button"
          class="relative z-10 flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-full)] py-1 text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
          :class="current === item.key ? 'text-accent font-semibold' : 'text-ink-2 hover:text-ink-1'"
          :data-testid="`mobile-glass-tab-${item.key}`"
          :aria-current="current === item.key ? 'page' : undefined"
          @click="chooseTab(item.key)"
        >
          <MessageSquare v-if="item.key === 'messages'" class="size-4" aria-hidden="true" />
          <Trophy v-else-if="item.key === 'contest'" class="size-4" aria-hidden="true" />
          <Compass v-else-if="item.key === 'plaza'" class="size-4" aria-hidden="true" />
          <User v-else class="size-4" aria-hidden="true" />
          <span class="leading-none">{{ item.label }}</span>
          <span
            aria-hidden="true"
            class="h-[2px] w-4 rounded-[var(--radius-full)] transition-opacity"
            :class="current === item.key ? 'bg-accent opacity-100' : 'opacity-0'"
          />
          <AppBadge v-if="item.count && item.count > 0" class="absolute top-0.5 right-3" :count="item.count" />
          <AppBadge v-else-if="item.dot" variant="dot" class="absolute top-1 right-4" />
        </button>
      </nav>

      <button
        type="button"
        class="glass-surface relative flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-full)] border shadow-md transition-colors cursor-pointer"
        :class="secondaryActive || menuOpen ? 'border-accent text-accent' : 'border-line text-ink-1 hover:text-accent'"
        :aria-expanded="menuOpen"
        :aria-label="menuOpen ? '收起快捷操作' : '展开更多页面与快捷操作'"
        data-testid="mobile-glass-more-btn"
        @click="menuOpen = !menuOpen"
      >
        <Plus
          class="size-5 transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
          :class="menuOpen ? 'rotate-45' : 'rotate-0'"
        />
        <AppBadge v-if="hasSecondaryUnread && !menuOpen" variant="dot" class="absolute top-1.5 right-1.5" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.glass-surface {
  background: color-mix(in oklab, var(--surface) 88%, transparent);
  backdrop-filter: blur(20px) saturate(165%);
  -webkit-backdrop-filter: blur(20px) saturate(165%);
}

.dock-active-pill {
  transition:
    transform 300ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1)),
    opacity 180ms ease;
}

@media (prefers-reduced-motion: reduce) {
  .dock-active-pill {
    transition-duration: 0.01ms !important;
  }
}
</style>
