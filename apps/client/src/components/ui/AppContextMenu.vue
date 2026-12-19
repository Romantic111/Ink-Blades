<script setup lang="ts">
/**
 * 桌面端原生级右键上下文菜单（基于 reka-ui ContextMenu）
 * 统一适配「墨刃默认」与「霜琉璃 · 液态玻璃」双风格，支持键盘方向键与 Esc 关闭。
 */
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from 'reka-ui';

export type ContextMenuEntry =
  | {
      kind: 'separator';
      id: string;
    }
  | {
      kind?: 'item';
      id: string;
      label: string;
      hint?: string;
      danger?: boolean;
      disabled?: boolean;
      action: () => void;
    };

defineProps<{
  items: ContextMenuEntry[];
  disabled?: boolean;
}>();
</script>

<template>
  <ContextMenuRoot>
    <ContextMenuTrigger as-child :disabled="disabled || !items.length">
      <slot />
    </ContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent
        :collision-padding="10"
        class="ib-context-menu z-50 min-w-44 rounded-[var(--radius-md)] border border-line bg-surface p-1 text-ink-1 shadow-lg outline-none"
      >
        <template v-for="entry in items" :key="entry.id">
          <ContextMenuSeparator
            v-if="entry.kind === 'separator'"
            class="my-1 h-px bg-hairline"
          />
          <ContextMenuItem
            v-else
            :disabled="entry.disabled"
            class="flex cursor-pointer select-none items-center justify-between gap-4 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[length:var(--text-xs)] font-medium outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-45"
            :class="
              entry.danger
                ? 'text-accent data-[highlighted]:bg-accent data-[highlighted]:text-accent-ink'
                : 'text-ink-1 data-[highlighted]:bg-accent-soft data-[highlighted]:text-accent'
            "
            @select="entry.action()"
          >
            <span>{{ entry.label }}</span>
            <span v-if="entry.hint" class="text-[10px] opacity-65 font-[family-name:var(--font-mono)]">
              {{ entry.hint }}
            </span>
          </ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>

<style scoped>
.ib-context-menu {
  animation: ib-ctx-in 130ms var(--ease-snappy);
}

@keyframes ib-ctx-in {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ib-context-menu {
    animation: none;
  }
}
</style>
