<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { AlertCircle, Bot, CheckCircle2, Compass, MessageSquare, Sparkles } from 'lucide-vue-next';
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
  { label: '公共聊天室', icon: 'chat', mode: 'chatMode', min: 'chatMin', max: 'chatMax' },
  { label: '公开广场', icon: 'plaza', mode: 'postMode', min: 'postMin', max: 'postMax' },
] as const;

const modeOptions = [
  { value: 'off', label: '关闭发言' },
  { value: 'mentions', label: '仅回复 @' },
  { value: 'active', label: '主动+回复' },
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
  <section class="space-y-4 rounded-[var(--radius-md)] border border-hairline bg-surface p-[var(--space-3)] shadow-sm">
    <header class="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
      <div class="flex items-center gap-2">
        <div class="flex size-8 items-center justify-center rounded-[var(--radius-sm)] bg-accent-soft text-accent">
          <Bot class="size-4" />
        </div>
        <div>
          <h4 class="m-0 font-bold text-ink-1">貂蝉的发言设置</h4>
          <p class="m-0 text-[length:var(--text-xs)] text-ink-3">控制社区 AI 群友的人设口吻、触发模式与发言节律</p>
        </div>
      </div>

      <div
        v-if="settings"
        class="inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border px-2.5 py-1 text-[11px] font-medium"
        :class="
          providerReady
            ? 'border-accent/45 bg-accent-soft text-accent'
            : 'border-hairline bg-well text-ink-2'
        "
      >
        <span v-if="providerReady" class="ib-pulse-dot" aria-hidden="true" />
        <Sparkles v-else class="size-3.5 text-ink-3" />
        <span>{{ providerReady ? `模型就绪 · ${model}` : '模型尚未启用 · 可先预存设置' }}</span>
      </div>
    </header>

    <form v-if="settings" class="space-y-4" @submit.prevent="save">
      <fieldset :disabled="busy" class="m-0 grid gap-4 border-0 p-0 sm:grid-cols-2">
        <label class="grid gap-1.5 text-[length:var(--text-sm)] text-ink-1">
          <span class="flex items-center justify-between gap-2">
            <span class="font-medium">人设</span>
            <span class="font-[family-name:var(--font-mono)] text-[11px] tabular-nums text-ink-3">
              {{ settings.persona.length }} / 2000
            </span>
          </span>
          <textarea
            v-model="settings.persona"
            rows="6"
            maxlength="2000"
            class="rounded-[var(--radius-sm)] border border-hairline bg-well p-2.5 text-[length:var(--text-sm)] leading-relaxed text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
          />
        </label>
        <label class="grid gap-1.5 text-[length:var(--text-sm)] text-ink-1">
          <span class="flex items-center justify-between gap-2">
            <span class="font-medium">说话风格</span>
            <span class="font-[family-name:var(--font-mono)] text-[11px] tabular-nums text-ink-3">
              {{ settings.style.length }} / 2000
            </span>
          </span>
          <textarea
            v-model="settings.style"
            rows="6"
            maxlength="2000"
            class="rounded-[var(--radius-sm)] border border-hairline bg-well p-2.5 text-[length:var(--text-sm)] leading-relaxed text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
          />
        </label>

        <label class="grid gap-2">聊天室人设补充
          <textarea v-model="settings.chatPersona" maxlength="600" rows="3" class="rounded-lg bg-well p-3" placeholder="像群友一样接梗，不要逐句点评" />
        </label>
        <label class="grid gap-2">广场人设补充
          <textarea v-model="settings.postPersona" maxlength="600" rows="3" class="rounded-lg bg-well p-3" placeholder="像老玩家试读新武将，举具体回合" />
        </label>
        <label class="grid gap-2">语气示例
          <textarea v-model="settings.examples" maxlength="600" rows="3" class="rounded-lg bg-well p-3" placeholder="例如：等等，这个每回合一次，八人场岂不是能摸八张？" />
        </label>
        <div class="space-y-2">
          <div>主动发言休息时段 · 北京时间</div>
          <div class="flex gap-2 items-center">
            <input v-model.number="settings.sleepFrom" type="number" min="0" max="23" aria-label="开始小时" class="w-16 bg-well p-2" /> 时至
            <input v-model.number="settings.sleepTo" type="number" min="0" max="23" aria-label="结束小时" class="w-16 bg-well p-2" /> 时
          </div>
          <small>跨夜有效，同一小时表示不休息。休息期间仍按设置回复 @。</small>
        </div>
        <fieldset
          v-for="channel in channels"
          :key="channel.mode"
          class="m-0 grid gap-2.5 rounded-[var(--radius-md)] border border-hairline bg-well p-3 text-[length:var(--text-sm)] text-ink-1"
        >
          <legend class="inline-flex items-center gap-1.5 px-1.5 font-semibold text-ink-1">
            <MessageSquare v-if="channel.icon === 'chat'" class="size-3.5 text-accent" />
            <Compass v-else class="size-3.5 text-accent" />
            <span>{{ channel.label }}</span>
          </legend>

          <div class="grid gap-1.5">
            <span class="text-[length:var(--text-xs)] text-ink-2">发言模式</span>
            <div class="grid grid-cols-3 gap-0.5 rounded-[var(--radius-sm)] border border-hairline bg-surface p-0.5">
              <button
                v-for="opt in modeOptions"
                :key="opt.value"
                type="button"
                :aria-pressed="settings[channel.mode] === opt.value"
                class="min-h-[32px] rounded-[var(--radius-sm)] px-1.5 py-1 text-center text-[length:var(--text-xs)] font-medium transition-all cursor-pointer"
                :class="
                  settings[channel.mode] === opt.value
                    ? 'bg-accent-soft text-accent font-semibold shadow-sm'
                    : 'text-ink-2 hover:text-ink-1'
                "
                @click="settings[channel.mode] = opt.value"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>

          <Transition name="ib-fade-slide">
            <div v-if="settings[channel.mode] === 'active'" class="grid grid-cols-2 gap-2 pt-0.5">
              <label
                v-for="[field, label] in [[channel.min, '最短间隔（分钟）'], [channel.max, '最长间隔（分钟）']] as const"
                :key="field"
                class="grid gap-1 text-[length:var(--text-xs)] text-ink-2"
              >
                <span>{{ label }}</span>
                <input
                  v-model.number="settings[field]"
                  type="number"
                  min="1"
                  max="1440"
                  required
                  class="h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 text-[length:var(--text-sm)] text-ink-1 font-[family-name:var(--font-mono)] tabular-nums focus-visible:outline-2 focus-visible:outline-accent"
                />
              </label>
            </div>
          </Transition>
        </fieldset>

        <label class="grid max-w-xs gap-1.5 text-[length:var(--text-sm)] text-ink-1 sm:col-span-2">
          <span class="text-[length:var(--text-xs)] font-medium text-ink-2">回复 @貂蝉 的冷却时间（分钟）</span>
          <input
            v-model.number="settings.mentionCooldown"
            type="number"
            min="1"
            max="1440"
            required
            class="h-9 rounded-[var(--radius-sm)] border border-hairline bg-well px-2.5 text-[length:var(--text-sm)] text-ink-1 font-[family-name:var(--font-mono)] tabular-nums focus-visible:outline-2 focus-visible:outline-accent"
          />
        </label>
      </fieldset>
      <div class="flex flex-wrap items-center gap-2 pt-1">
        <AppButton type="submit" :loading="busy">保存设置</AppButton>
      </div>
    </form>
    <AppButton v-else-if="!busy" variant="secondary" @click="load">重新加载</AppButton>

    <Transition name="ib-fade-slide">
      <p
        v-if="error"
        role="alert"
        class="m-0 flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-2 text-[length:var(--text-xs)] text-accent"
      >
        <AlertCircle class="size-4 shrink-0" />
        <span>{{ error }}</span>
      </p>
    </Transition>
    <Transition name="ib-fade-slide">
      <p
        v-if="message"
        role="status"
        class="m-0 flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-hairline bg-well px-3 py-2 text-[length:var(--text-xs)] text-ink-1"
      >
        <CheckCircle2 class="size-4 shrink-0 text-accent" />
        <span>{{ message }}</span>
      </p>
    </Transition>
  </section>
</template>
