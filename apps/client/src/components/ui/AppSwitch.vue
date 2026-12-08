<script setup lang="ts">
/**
 * 通用开关控件（纯语义 Token 配色）
 */
const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    disabled?: boolean;
    ariaLabel?: string;
  }>(),
  {
    disabled: false,
    ariaLabel: undefined,
  }
);

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
}>();

function toggle(): void {
  if (props.disabled) return;
  emit('update:modelValue', !props.modelValue);
}
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="modelValue"
    :aria-label="ariaLabel"
    :disabled="disabled"
    class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-[var(--radius-full)] border transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-accent"
    :class="[
      modelValue ? 'border-accent bg-accent' : 'border-line bg-line',
      disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
    ]"
    @click="toggle"
  >
    <span
      aria-hidden="true"
      class="inline-block size-4 rounded-[var(--radius-full)] bg-surface shadow-sm transition-transform duration-200"
      :class="modelValue ? 'translate-x-[22px]' : 'translate-x-[3px]'"
    />
  </button>
</template>
