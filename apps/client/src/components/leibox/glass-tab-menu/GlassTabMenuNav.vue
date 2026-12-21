<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Briefcase, MessageSquarePlus, Moon, Plus, Sun, Compass, MessageSquare, PenTool, Trophy, User } from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';

export type MobileNavKey = 'messages' | 'contest' | 'plaza' | 'moments' | 'contacts' | 'me' | 'settings';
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
}>();

const primaryTabs = computed<Array<{ key: PrimaryTabKey; label: string; count?: number; dot?: boolean }>>(() => [
  { key: 'messages', label: '消息', count: props.messageUnread, dot: props.contactsDot || props.contactsPending > 0 },
  { key: 'contest', label: '赛事' },
  { key: 'plaza', label: '广场', dot: props.plazaDot || props.momentsDot },
  { key: 'me', label: '我的', dot: props.hasUpdate },
]);

const current = computed(() => {
  if (props.activeTab === 'contacts') return 'messages';
  if (props.activeTab === 'moments') return 'plaza';
  if (props.activeTab === 'settings') return 'me';
  return props.activeTab;
});

const activePrimaryIndex = computed(() => primaryTabs.value.findIndex(item => item.key === current.value));
const menuOpen = ref(false);
const actions = computed(() => [
  { key: 'studio', label: '设计工坊', icon: PenTool, run: () => emit('openStudio') },
  { key: 'workstation', label: '赛事工作台', icon: Briefcase, run: () => emit('openWorkstation') },
  { key: 'group', label: '发起群聊', icon: MessageSquarePlus, run: () => emit('createGroup') },
  { key: 'theme', label: props.isDark ? '切换浅色' : '切换暗色', icon: props.isDark ? Sun : Moon, run: () => emit('toggleTheme') },
]);

function closeMenu(): boolean {
  const wasOpen = menuOpen.value;
  menuOpen.value = false;
  return wasOpen;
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
      class="fixed inset-0 z-20 bg-ink-1/12 backdrop-blur-[2px]"
      aria-hidden="true"
      @click="menuOpen = false"
    />

    <!-- 展开的六宫格磨砂菜单 -->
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
        class="glass-surface absolute right-[var(--space-1)] bottom-full left-[var(--space-1)] z-30 mx-auto mb-[var(--space-1)] max-h-[65dvh] overflow-y-auto w-auto max-w-md rounded-[var(--radius-md)] border border-line p-[var(--space-1)] shadow-lg"
        role="group"
        aria-label="扩展功能菜单"
        data-testid="mobile-glass-menu"
      >
        <div class="grid grid-cols-2 gap-1">
          <button v-for="action in actions" :key="action.key" type="button"
            class="flex min-h-[52px] items-center justify-center gap-2 rounded-[var(--radius-sm)] text-sm font-medium text-ink-1 active:bg-subtle"
            :data-testid="'mobile-glass-action-' + action.key"
            @click="closeMenu(); action.run()">
            <component :is="action.icon" class="size-5 text-accent" aria-hidden="true" />
            {{ action.label }}
          </button>
        </div>
      </div>
    </Transition>

    <!-- 底部主胶囊 + 圆形扩展钮（Scarlet Dock 比例与锚点） -->
    <div class="relative z-30 mx-auto flex w-full max-w-md items-center gap-[var(--space-1)]">
      <nav
        class="glass-surface relative grid flex-1 grid-cols-4 items-center rounded-[var(--radius-full)] border border-line p-1 shadow-md"
        aria-label="底部主导航"
      >
        <!-- 平滑滑动高亮胶囊 -->
        <span
          aria-hidden="true"
          class="pointer-events-none absolute top-1 bottom-1 left-1 rounded-[var(--radius-full)] bg-accent-soft transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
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
          @click="closeMenu(); emit('selectTab', item.key)"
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
        :class="menuOpen ? 'border-accent text-accent' : 'border-line text-ink-1 hover:text-accent'"
        :aria-expanded="menuOpen"
        :aria-label="menuOpen ? '收起快捷操作' : '展开快捷操作'"
        data-testid="mobile-glass-more-btn"
        @click="menuOpen = !menuOpen"
      >
        <Plus
          class="size-5 transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
          :class="menuOpen ? 'rotate-45' : 'rotate-0'"
        />
      </button>
    </div>
  </div>
</template>

<style scoped>
.glass-surface {
  background: color-mix(in oklab, var(--surface) 86%, transparent);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
}
</style>
