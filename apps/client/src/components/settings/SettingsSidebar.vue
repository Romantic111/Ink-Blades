<script setup lang="ts">
/**
 * 独立设置页面左侧导航栏（参考 QQ NT 设置分区结构）
 */
import { Bell, HardDrive, Info, KeyRound, Keyboard, SlidersHorizontal } from 'lucide-vue-next';

export type SettingsSection =
  | 'general'
  | 'notifications'
  | 'storage'
  | 'shortcuts'
  | 'login'
  | 'about';

defineProps<{
  section: SettingsSection;
}>();

const emit = defineEmits<{
  'update:section': [value: SettingsSection];
}>();

const items: Array<{ key: SettingsSection; label: string }> = [
  { key: 'general', label: '通用' },
  { key: 'notifications', label: '消息通知' },
  { key: 'storage', label: '存储管理' },
  { key: 'shortcuts', label: '快捷键' },
  { key: 'login', label: '登录与连接' },
  { key: 'about', label: '关于 Ink & Blades' },
];
</script>

<template>
  <nav class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-[var(--space-2)]" aria-label="设置分类">
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      class="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-3 py-2 text-left text-[length:var(--text-sm)] transition-colors cursor-pointer"
      :class="
        section === item.key
          ? 'bg-accent-soft text-accent font-semibold'
          : 'text-ink-1 hover:bg-subtle'
      "
      :data-testid="`settings-nav-${item.key}`"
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
</template>
