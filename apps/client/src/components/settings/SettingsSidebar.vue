<script setup lang="ts">
/**
 * 独立设置页面左侧导航栏（按 Windows / Android / Web 展示专属分类）
 */
import { computed } from 'vue';
import { Bell, HardDrive, Info, KeyRound, Keyboard, Settings, SlidersHorizontal } from 'lucide-vue-next';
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
    <div class="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
      <div class="flex items-center gap-2">
        <Settings class="size-4 shrink-0 text-accent" aria-hidden="true" />
        <h1 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">设置</h1>
      </div>
      <span
        data-testid="settings-platform-badge"
        class="inline-flex shrink-0 items-center rounded-[var(--radius-sm)] border border-line bg-canvas px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-ink-2"
      >
        {{ platformLabel }}
      </span>
    </div>

    <nav class="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-[var(--space-2)]" aria-label="设置分类">
      <button
        v-for="item in items"
        :key="item.key"
        type="button"
        :aria-current="section === item.key ? 'page' : undefined"
        :data-testid="`settings-nav-${item.key}`"
        class="flex w-full cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-[length:var(--text-sm)] font-medium transition-colors"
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
