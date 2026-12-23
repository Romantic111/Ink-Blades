<script setup lang="ts">
/**
 * 移动端 QQ / 微信风格四栏底部导航栏（基于 LeiBox `glass-tab-menu` 滑块胶囊动效适配）
 * 仅保留 4 项核心入口：消息、联系人、动态、发现；取消赛事底栏与额外加号浮钮。
 * 全量采用 CSS Design Token，兼顾墨刃默认与霜琉璃液态玻璃双风格及安全区适配。
 */
import { computed } from 'vue';
import { Compass, MessageSquare, Sparkles, Users } from 'lucide-vue-next';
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
    class="relative z-30 flex md:hidden shrink-0 border-t border-line bg-surface/95 px-[var(--space-2)] pt-1.5 pb-[calc(var(--space-1)+env(safe-area-inset-bottom))]"
    data-testid="mobile-glass-nav"
  >
    <nav
      class="glass-dock relative mx-auto grid w-full max-w-md grid-cols-4 items-center rounded-[var(--radius-full)] border border-hairline bg-well/75 p-1"
      aria-label="底部主导航"
    >
      <!-- 弹簧滑动高亮胶囊 -->
      <span
        aria-hidden="true"
        class="dock-active-pill pointer-events-none absolute top-1 bottom-1 left-1 rounded-[var(--radius-full)] bg-surface shadow-sm"
        :style="{
          width: 'calc((100% - 8px) / 4)',
          opacity: activeIndex >= 0 ? 1 : 0,
          transform: `translate3d(${Math.max(0, activeIndex) * 100}%, 0, 0)`,
        }"
      />

      <button
        v-for="item in tabs"
        :key="item.key"
        type="button"
        class="relative z-10 flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-full)] py-1 text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
        :class="activeTab === item.key ? 'text-accent font-semibold' : 'text-ink-2 hover:text-ink-1'"
        :data-testid="`mobile-glass-tab-${item.key}`"
        :aria-current="activeTab === item.key ? 'page' : undefined"
        @click="emit('selectTab', item.key)"
      >
        <MessageSquare v-if="item.key === 'messages'" class="size-4.5" aria-hidden="true" />
        <Users v-else-if="item.key === 'contacts'" class="size-4.5" aria-hidden="true" />
        <Sparkles v-else-if="item.key === 'dynamics'" class="size-4.5" aria-hidden="true" />
        <Compass v-else class="size-4.5" aria-hidden="true" />
        <span class="leading-none">{{ item.label }}</span>
        <AppBadge v-if="item.count && item.count > 0" class="absolute top-0.5 right-3" :count="item.count" />
        <AppBadge v-else-if="item.dot" variant="dot" class="absolute top-1.5 right-4" />
      </button>
    </nav>
  </div>
</template>

<style scoped>
.glass-dock {
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
}

.dock-active-pill {
  border: 1px solid color-mix(in oklab, var(--neutral-3) 65%, transparent);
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
