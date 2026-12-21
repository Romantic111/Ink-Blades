<script setup lang="ts">
import { computed } from 'vue';
import { Compass, MessageSquare, PenTool, Trophy, User } from 'lucide-vue-next';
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
  hasUpdate?: boolean;
}>();

const emit = defineEmits<{
  selectTab: [key: MobileNavKey];
  openStudio: [];
}>();

const tabs = computed(() => [
  { key: 'messages', label: '消息', icon: MessageSquare, count: props.messageUnread, dot: props.contactsDot || props.contactsPending > 0 },
  { key: 'contest', label: '赛事', icon: Trophy },
  { key: 'studio', label: '工坊', icon: PenTool },
  { key: 'plaza', label: '广场', icon: Compass, dot: props.plazaDot || props.momentsDot },
  { key: 'me', label: '我的', icon: User, dot: props.hasUpdate },
] as const);

const current = computed(() => {
  if (props.activeTab === 'contacts') return 'messages';
  if (props.activeTab === 'moments') return 'plaza';
  if (props.activeTab === 'settings') return 'me';
  return props.activeTab;
});
</script>

<template>
  <nav aria-label="主导航" class="grid grid-cols-5 shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
    <button
      v-for="item in tabs" :key="item.key" type="button"
      :data-testid="item.key === 'studio' ? 'mobile-glass-action-studio' : 'mobile-glass-tab-' + item.key"
      :aria-current="current === item.key ? 'page' : undefined"
      :class="current === item.key ? 'text-accent font-semibold' : 'text-ink-2'"
      class="flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs active:bg-subtle"
      @click="item.key === 'studio' ? emit('openStudio') : emit('selectTab', item.key)"
    >
      <span class="relative">
        <component :is="item.icon" class="size-[21px]" aria-hidden="true" />
        <AppBadge v-if="'count' in item && item.count" class="absolute -top-1 left-4" :count="item.count" />
        <AppBadge v-else-if="'dot' in item && item.dot" variant="dot" class="absolute -top-1 -right-2" />
      </span>
      {{ item.label }}
    </button>
  </nav>
</template>
