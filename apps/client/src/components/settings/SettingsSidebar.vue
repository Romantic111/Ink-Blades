<script setup lang="ts">
/**
 * 独立设置页面左侧导航栏（按 Windows / Android / Web 展示专属分类）
 */
import { computed } from 'vue';
import { Bell, HardDrive, Info, KeyRound, Keyboard, SlidersHorizontal } from 'lucide-vue-next';
import { getClientPlatform } from '@/adapters/runtime';
import {
  SETTINGS_PLATFORM_LABELS,
  getSettingsNavItems,
  type SettingsSection,
} from './settingsConfig';

export type { SettingsSection };

defineProps<{
  section: SettingsSection;
}>();

const emit = defineEmits<{
  'update:section': [value: SettingsSection];
}>();

const platform = computed(() => getClientPlatform());
const platformLabel = computed(() => SETTINGS_PLATFORM_LABELS[platform.value]);
const items = computed(() => getSettingsNavItems(platform.value));
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-surface">
    <div class="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line px-[var(--space-2)]">
      <h1 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">设置</h1>
      <span
        data-testid="settings-platform-badge"
        class="inline-flex shrink-0 items-center rounded-[var(--radius-sm)] border border-line bg-canvas px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-ink-2"
      >
        {{ platformLabel }}
      </span>
    </div>

    <nav class="min-h-0 flex-1 space-y-1 overflow-y-auto p-[var(--space-2)]" aria-label="设置分类">
      <button
        v-for="item in items"
        :key="item.key"
        type="button"
        :data-testid="`settings-nav-${item.key}`"
        class="flex w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] font-medium transition-colors"
        :class="section === item.key ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-1 hover:bg-subtle'"
        @click="emit('update:section', item.key)"
      >
        <SlidersHorizontal v-if="item.key === 'general'" class="size-4 shrink-0" />
        <Bell v-else-if="item.key === 'notifications'" class="size-4 shrink-0" />
        <HardDrive v-else-if="item.key === 'storage'" class="size-4 shrink-0" />
        <Keyboard v-else-if="item.key === 'shortcuts'" class="size-4 shrink-0" />
        <KeyRound v-else-if="item.key === 'login'" class="size-4 shrink-0" />
        <Info v-else class="size-4 shrink-0" />
        <span class="truncate">{{ item.label }}</span>
      </button>
    </nav>
  </div>
</template>
