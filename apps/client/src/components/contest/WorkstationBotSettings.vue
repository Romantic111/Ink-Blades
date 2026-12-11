<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { platformApi } from '@/api/client';
import type { BotSettings } from '@/api/schemas';
import AppButton from '@/components/ui/AppButton.vue';

const settings = ref<BotSettings | null>(null);
const model = ref('');
const providerReady = ref(false);
const busy = ref(false);
const error = ref('');
const message = ref('');
const channels = [
  { label: '公共聊天室', mode: 'chatMode', min: 'chatMin', max: 'chatMax' },
  { label: '公开广场', mode: 'postMode', min: 'postMin', max: 'postMax' },
] as const;

async function load() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const result = await platformApi.getBotSettings();
    settings.value = result.settings;
    model.value = result.model;
    providerReady.value = result.providerReady;
  } catch (err) {
    error.value = err instanceof Error ? err.message : '读取机器人设置失败。';
  } finally {
    busy.value = false;
  }
}

async function save() {
  if (!settings.value || busy.value) return;
  message.value = '';
  error.value = '';
  if (settings.value.chatMin > settings.value.chatMax || settings.value.postMin > settings.value.postMax) {
    error.value = '最短间隔不能大于最长间隔。';
    return;
  }
  busy.value = true;
  try {
    settings.value = (await platformApi.saveBotSettings(settings.value)).settings;
    message.value = '已保存，新设置将在下一次检查时生效。';
  } catch (err) {
    error.value = err instanceof Error ? err.message : '保存机器人设置失败。';
  } finally {
    busy.value = false;
  }
}

onMounted(load);
defineExpose({ load });
</script>

<template>
  <section class="space-y-4 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
    <header class="space-y-1">
      <h4 class="m-0 font-bold text-ink-1">貂蝉的发言设置</h4>
      <p v-if="settings" class="m-0 text-sm text-ink-2">
        {{ providerReady ? `已配置模型 ${model}` : '服务器模型尚未启用。可以先保存设置。' }}
      </p>
    </header>

    <form v-if="settings" class="space-y-4" @submit.prevent="save">
      <fieldset :disabled="busy" class="m-0 grid gap-4 border-0 p-0 sm:grid-cols-2">
        <label class="grid gap-1 text-sm text-ink-1">
          人设
          <textarea v-model="settings.persona" rows="5" maxlength="2000"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas p-2" />
        </label>
        <label class="grid gap-1 text-sm text-ink-1">
          说话风格
          <textarea v-model="settings.style" rows="5" maxlength="2000"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas p-2" />
        </label>
        <fieldset v-for="channel in channels" :key="channel.mode" class="m-0 grid gap-2 rounded-[var(--radius-sm)] border border-line p-3 text-sm text-ink-1">
          <legend class="px-1 font-medium">{{ channel.label }}</legend>
          <label class="grid gap-1">
            发言模式
            <select v-model="settings[channel.mode]" class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2">
              <option value="off">关闭发言</option>
              <option value="mentions">仅回复 @貂蝉</option>
              <option value="active">允许主动发言并回复提及</option>
            </select>
          </label>
          <div v-if="settings[channel.mode] === 'active'" class="grid grid-cols-2 gap-2">
            <label v-for="[field, label] in [[channel.min, '最短间隔（分钟）'], [channel.max, '最长间隔（分钟）']] as const"
              :key="field" class="grid gap-1">
              {{ label }}
              <input v-model.number="settings[field]" type="number" min="1" max="1440" required
                class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2" />
            </label>
          </div>
        </fieldset>
        <label class="grid max-w-xs gap-1 text-sm text-ink-1">
          回复提及的冷却时间（分钟）
          <input v-model.number="settings.mentionCooldown" type="number" min="1" max="1440" required
            class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2" />
        </label>
      </fieldset>
      <AppButton type="submit" :loading="busy">保存设置</AppButton>
    </form>
    <AppButton v-else-if="!busy" variant="secondary" @click="load">重新加载</AppButton>

    <p v-if="error" role="alert" class="m-0 text-sm text-accent">{{ error }}</p>
    <p v-if="message" role="status" class="m-0 text-sm text-ink-2">{{ message }}</p>
  </section>
</template>
