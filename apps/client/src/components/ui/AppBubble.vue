<script setup lang="ts">
import { computed, ref } from 'vue';
import { AtSign, Copy, RotateCcw } from 'lucide-vue-next';
import AppBadge from './AppBadge.vue';

const props = withDefaults(
  defineProps<{
    sender: string;
    body: string;
    time: string;
    mine?: boolean;
    level?: number;
    recalled?: boolean;
    canRecall?: boolean;
    mentionsMe?: boolean;
    receiptLabel?: string;
    readByNames?: string[];
  }>(),
  {
    mine: false,
    level: undefined,
    recalled: false,
    canRecall: false,
    mentionsMe: false,
    receiptLabel: '',
    readByNames: () => [],
  }
);

const emit = defineEmits<{
  recall: [];
  mention: [];
  copy: [];
}>();

const showReaders = ref(false);
const copied = ref(false);

interface BodySegment {
  text: string;
  isMention: boolean;
}

/** 安全切分正文中的 @昵称 片段，禁止拼接 HTML 字符串 */
const bodySegments = computed<BodySegment[]>(() => {
  const parts = props.body.split(/(@[^\s@]{1,24})/g);
  return parts
    .filter((p) => p.length > 0)
    .map((p) => ({
      text: p,
      isMention: p.startsWith('@') && p.length > 1,
    }));
});

function handleCopy(): void {
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(props.body);
  }
  copied.value = true;
  window.setTimeout(() => {
    copied.value = false;
  }, 1200);
  emit('copy');
}
</script>

<template>
  <!-- 已撤回消息居中提示 -->
  <div v-if="recalled" class="flex justify-center py-[var(--space-half)]">
    <span class="rounded-[var(--radius-sm)] bg-subtle px-[var(--space-2)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-3">
      {{ mine ? '你' : sender }}撤回了一条消息
    </span>
  </div>

  <!-- 正常消息气泡 -->
  <div
    v-else
    class="group flex items-start gap-[var(--space-1)]"
    :class="mine ? 'flex-row-reverse' : 'flex-row'"
  >
    <slot name="avatar" />
    <div class="flex max-w-[78%] flex-col gap-[var(--space-half)]" :class="mine ? 'items-end' : 'items-start'">
      <div
        class="flex items-center gap-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3"
        :class="mine ? 'flex-row-reverse' : 'flex-row'"
      >
        <span class="font-medium text-ink-2">{{ sender }}</span>
        <AppBadge v-if="level" variant="neutral" :label="'Lv' + level" />
        <AppBadge v-if="mentionsMe && !mine" variant="accent" label="@了我" />
        <time>{{ time }}</time>
      </div>

      <div class="flex items-end gap-[var(--space-1)]" :class="mine ? 'flex-row-reverse' : 'flex-row'">
        <div
          class="rounded-[var(--radius-md)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-base)] leading-[var(--leading-base)] whitespace-pre-wrap break-words"
          :class="[
            mine
              ? 'bg-accent text-accent-ink shadow-sm'
              : mentionsMe
                ? 'bg-surface text-ink-1 border border-accent shadow-sm'
                : 'bg-surface text-ink-1 border border-line shadow-sm',
          ]"
        >
          <template v-for="(seg, idx) in bodySegments" :key="idx">
            <span
              v-if="seg.isMention"
              :class="
                mine
                  ? 'font-semibold underline underline-offset-2'
                  : 'rounded-[var(--radius-sm)] bg-accent-soft px-1 font-semibold text-accent'
              "
            >{{ seg.text }}</span>
            <template v-else>{{ seg.text }}</template>
          </template>
        </div>

        <!-- 快捷操作栏（悬停或键盘聚焦显示） -->
        <div
          class="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
        >
          <button
            type="button"
            class="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] text-ink-3 hover:bg-subtle hover:text-ink-1 cursor-pointer"
            :title="copied ? '已复制' : '复制消息'"
            aria-label="复制消息"
            @click="handleCopy"
          >
            <Copy class="size-3.5" />
          </button>
          <button
            v-if="!mine"
            type="button"
            class="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] text-ink-3 hover:bg-subtle hover:text-ink-1 cursor-pointer"
            title="@Ta"
            aria-label="提及发送者"
            @click="$emit('mention')"
          >
            <AtSign class="size-3.5" />
          </button>
          <button
            v-if="canRecall"
            type="button"
            class="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] text-ink-3 hover:bg-accent-soft hover:text-accent cursor-pointer"
            title="撤回消息"
            aria-label="撤回消息"
            @click="$emit('recall')"
          >
            <RotateCcw class="size-3.5" />
          </button>
        </div>
      </div>

      <!-- 已读回执（仅己方私聊/群聊消息） -->
      <div v-if="mine && receiptLabel" class="relative flex flex-col items-end">
        <button
          v-if="readByNames.length > 0"
          type="button"
          class="text-[length:var(--text-xs)] text-ink-3 hover:text-accent cursor-pointer"
          @click="showReaders = !showReaders"
        >
          {{ receiptLabel }}
        </button>
        <span v-else class="text-[length:var(--text-xs)] text-ink-3">
          {{ receiptLabel }}
        </span>
        <div
          v-if="showReaders && readByNames.length > 0"
          class="mt-[var(--space-half)] max-w-56 rounded-[var(--radius-sm)] border border-line bg-surface px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-2 shadow-md"
        >
          已读成员：{{ readByNames.join('、') }}
        </div>
      </div>
    </div>
  </div>
</template>
