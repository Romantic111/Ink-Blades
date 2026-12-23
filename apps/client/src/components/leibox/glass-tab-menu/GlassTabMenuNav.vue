<script setup lang="ts">
/**
 * 移动端统一四栏底部导航栏（QQ / 微信原生紧凑比例 + 弹簧滑块动效）
 * 仅保留 4 项核心入口：消息、联系人、动态、发现。
 * 区分普通移动网页（浏览器自有底栏，无需叠加 safe-area 留白）与原生 Tauri / PWA（按需留出底部手势安全区）。
 */
import { computed } from 'vue';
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

const activeIndex = computed(() => tabs.value.findIndex((item) => item.key === props.activeTab));
</script>

<template>
  <div
    class="mobile-bottom-bar relative z-30 flex md:hidden shrink-0 border-t border-hairline bg-surface/94 px-2 pt-1"
    :class="needsSafeBottom ? 'pb-[calc(4px+min(env(safe-area-inset-bottom,0px),20px))]' : 'pb-1'"
    data-testid="mobile-glass-nav"
  >
    <nav
      class="relative mx-auto grid w-full max-w-md grid-cols-4 items-center"
      aria-label="底部主导航"
    >
      <!-- 轻盈弹簧滑动激活胶囊（去除多层套框） -->
      <span
        aria-hidden="true"
        class="dock-active-pill pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-[var(--radius-md)] bg-accent-soft"
        :style="{
          width: '25%',
          opacity: activeIndex >= 0 ? 1 : 0,
          transform: `translate3d(${Math.max(0, activeIndex) * 100}%, 0, 0)`,
        }"
      />

      <button
        v-for="item in tabs"
        :key="item.key"
        type="button"
        class="relative z-10 flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-md)] py-1 text-[11px] font-medium transition-colors cursor-pointer"
        :class="activeTab === item.key ? 'text-accent font-semibold' : 'text-ink-2 hover:text-ink-1'"
        :data-testid="`mobile-glass-tab-${item.key}`"
        :aria-current="activeTab === item.key ? 'page' : undefined"
        @click="emit('selectTab', item.key)"
      >
        <MessageSquare v-if="item.key === 'messages'" class="size-5" aria-hidden="true" />
        <Users v-else-if="item.key === 'contacts'" class="size-5" aria-hidden="true" />
        <Sparkles v-else-if="item.key === 'dynamics'" class="size-5" aria-hidden="true" />
        <Compass v-else class="size-5" aria-hidden="true" />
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

.dock-active-pill {
  transition:
    transform 280ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1)),
    opacity 180ms ease;
}

@media (prefers-reduced-motion: reduce) {
  .dock-active-pill {
    transition-duration: 0.01ms !important;
  }
}
</style>
