<script setup lang="ts">
import { ref } from 'vue';
import { PenTool, Camera, Compass, MessageSquare, Settings, Trophy, User, Users } from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';

export type DesktopNavKey = 'messages' | 'studio' | 'contest' | 'plaza' | 'moments' | 'contacts' | 'me' | 'settings';

export interface DesktopNavItem {
  key: DesktopNavKey;
  label: string;
  count?: number;
  dot?: boolean;
  dotTestId?: string;
  badgeTestId?: string;
}

const props = defineProps<{
  items: DesktopNavItem[];
  activeKey: DesktopNavKey;
  uiVersion: string;
}>();

const emit = defineEmits<{
  select: [key: DesktopNavKey];
}>();

const itemRefs = ref<Array<HTMLButtonElement | null>>([]);

function setItemRef(index: number, el: unknown): void {
  itemRefs.value[index] = el instanceof HTMLButtonElement ? el : null;
}

function handleKeydown(event: KeyboardEvent, index: number): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    const next = (index + 1) % props.items.length;
    itemRefs.value[next]?.focus();
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    const prev = (index - 1 + props.items.length) % props.items.length;
    itemRefs.value[prev]?.focus();
  }
}
</script>

<template>
  <aside
    class="ib-workspace-rail relative z-30 hidden md:flex w-16 shrink-0 flex-col items-center justify-between overflow-y-auto border-r border-line bg-surface py-[var(--space-2)]"
    data-testid="desktop-fluid-rail"
  >
    <nav
      class="relative flex w-full flex-col items-center gap-[var(--space-1)] px-[var(--space-1)]"
      aria-label="主导航"
    >
      <button
        v-for="(item, index) in items"
        :key="item.key"
        :ref="(el) => setItemRef(index, el)"
        type="button"
        :aria-label="item.label"
        :aria-current="activeKey === item.key ? 'page' : undefined"
        class="relative flex flex-col gap-1 h-[52px] w-full items-center justify-center rounded-[var(--radius-sm)] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
        :class="
          activeKey === item.key
            ? 'bg-accent-soft text-accent'
            : 'text-ink-2 hover:bg-subtle hover:text-ink-1'
        "
        :data-testid="`desktop-nav-${item.key}`"
        @keydown="handleKeydown($event, index)"
        @click="emit('select', item.key)"
      >
        <MessageSquare v-if="item.key === 'messages'" class="size-5" />
        <PenTool v-else-if="item.key === 'studio'" class="size-5" />
        <Trophy v-else-if="item.key === 'contest'" class="size-5" />
        <Compass v-else-if="item.key === 'plaza'" class="size-5" />
        <Camera v-else-if="item.key === 'moments'" class="size-5" />
        <Users v-else-if="item.key === 'contacts'" class="size-5" />
        <User v-else class="size-5" />

        <span class="text-[12px] leading-none">{{ item.key === 'studio' ? '工坊' : item.label }}</span>
        <AppBadge
          v-if="item.count && item.count > 0"
          class="absolute top-0.5 right-0.5"
          :count="item.count"
          :data-testid="item.badgeTestId"
        />
        <AppBadge
          v-else-if="item.dot"
          variant="dot"
          class="absolute top-2 right-2"
          :data-testid="item.dotTestId"
        />
      </button>

    </nav>

    <div class="flex w-full flex-col items-center gap-1.5 px-[var(--space-1)]">
      <button
        type="button"
        aria-label="设置"
        title="设置 (Alt+,)"
        :aria-current="activeKey === 'settings' ? 'page' : undefined"
        class="flex h-12 flex-col gap-1 w-full items-center justify-center rounded-[var(--radius-sm)] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
        :class="
          activeKey === 'settings'
            ? 'bg-accent-soft text-accent'
            : 'text-ink-2 hover:bg-subtle hover:text-ink-1'
        "
        data-testid="desktop-nav-settings"
        @click="emit('select', 'settings')"
      >
        <Settings class="size-5" /><span class="text-[12px] leading-none">设置</span>
      </button>
      <div class="text-center text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
        v{{ uiVersion }}
      </div>
    </div>
  </aside>
</template>
