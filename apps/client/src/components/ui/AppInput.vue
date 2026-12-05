<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { Eye, EyeOff } from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    label?: string;
    type?: string;
    name?: string;
    autocomplete?: string;
    inputmode?: 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search';
    enterkeyhint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
    placeholder?: string;
    required?: boolean;
    maxlength?: number;
    error?: string;
    disabled?: boolean;
  }>(),
  {
    label: '',
    type: 'text',
    name: '',
    autocomplete: 'off',
    inputmode: 'text',
    enterkeyhint: 'done',
    placeholder: '',
    required: false,
    error: '',
    disabled: false,
  }
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
  blur: [];
}>();

const id = useId();
const errId = `${id}-err`;
const showPassword = ref(false);
const isPassword = computed(() => props.type === 'password');
const actualType = computed(() => (isPassword.value ? (showPassword.value ? 'text' : 'password') : props.type));

function onInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  emit('update:modelValue', target.value);
}
</script>

<template>
  <div class="flex flex-col gap-[var(--space-half)]">
    <label
      v-if="label"
      :for="id"
      class="text-[length:var(--text-sm)] leading-[var(--leading-sm)] font-medium text-ink-1"
    >
      {{ label }}
    </label>
    <div class="relative flex items-center">
      <input
        :id="id"
        :name="name || undefined"
        :type="actualType"
        :value="modelValue"
        :autocomplete="autocomplete"
        :inputmode="inputmode"
        :enterkeyhint="enterkeyhint"
        :placeholder="placeholder"
        :required="required"
        :maxlength="maxlength"
        :disabled="disabled"
        :aria-invalid="Boolean(error)"
        :aria-describedby="error ? errId : undefined"
        spellcheck="false"
        autocapitalize="off"
        class="h-10 w-full rounded-[var(--radius-sm)] border bg-surface px-[var(--space-2)] text-[length:var(--text-base)] text-ink-1 placeholder:text-ink-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent disabled:opacity-50"
        :class="[
          error ? 'border-accent' : 'border-line hover:border-ink-3',
          isPassword ? 'pr-10' : '',
        ]"
        @input="onInput"
        @blur="emit('blur')"
      />
      <button
        v-if="isPassword"
        type="button"
        class="absolute right-2 inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
        :aria-label="showPassword ? '隐藏密码' : '显示密码'"
        @click="showPassword = !showPassword"
      >
        <EyeOff v-if="showPassword" class="size-4" />
        <Eye v-else class="size-4" />
      </button>
    </div>
    <p v-if="error" :id="errId" class="m-0 text-[length:var(--text-xs)] leading-[var(--leading-xs)] text-accent">
      {{ error }}
    </p>
  </div>
</template>
