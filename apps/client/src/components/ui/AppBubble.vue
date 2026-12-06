<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { AtSign, Copy, Download, FileText, RotateCcw } from 'lucide-vue-next';
import { downloadAuthorizedFile, fetchAuthorizedMedia } from '@/adapters/media';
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
  previewImage: [payload: { src: string; filename: string }];
}>();

const showReaders = ref(false);
const copied = ref(false);
const imageSrcMap = reactive<Record<number, string>>({});
const imageFailedMap = reactive<Record<number, boolean>>({});
const downloadingId = ref<number | null>(null);

type BodyPart =
  | { kind: 'text'; text: string; isMention: boolean }
  | { kind: 'image'; id: number; filename: string }
  | { kind: 'file'; id: number; filename: string; size: number };

const TOKEN_RE = /(\[\[img:\d+:[^\]]+\]\]|\[\[file:\d+:[^\]:]+:\d+\]\])/g;

function splitTextMentions(text: string): BodyPart[] {
  if (!text) return [];
  return text
    .split(/(@[^\s@]{1,24})/g)
    .filter((p) => p.length > 0)
    .map((p) => ({
      kind: 'text',
      text: p,
      isMention: p.startsWith('@') && p.length > 1,
    }));
}

/** 安全切分正文中的 @昵称、图片附件 token 与文件卡片 token，禁止拼接 HTML 字符串 */
const bodyParts = computed<BodyPart[]>(() => {
  const parts: BodyPart[] = [];
  const chunks = props.body.split(TOKEN_RE);
  for (const chunk of chunks) {
    if (!chunk) continue;
    const imgMatch = chunk.match(/^\[\[img:(\d+):([^\]]+)\]\]$/);
    if (imgMatch) {
      parts.push({
        kind: 'image',
        id: Number(imgMatch[1]),
        filename: imgMatch[2],
      });
      continue;
    }
    const fileMatch = chunk.match(/^\[\[file:(\d+):([^\]:]+):(\d+)\]\]$/);
    if (fileMatch) {
      parts.push({
        kind: 'file',
        id: Number(fileMatch[1]),
        filename: fileMatch[2],
        size: Number(fileMatch[3]),
      });
      continue;
    }
    parts.push(...splitTextMentions(chunk));
  }
  return parts;
});

watch(
  bodyParts,
  (parts) => {
    for (const part of parts) {
      if (part.kind !== 'image') continue;
      if (imageSrcMap[part.id] || imageFailedMap[part.id]) continue;
      void fetchAuthorizedMedia(`/api/chat/attachment/${part.id}`).then((url) => {
        if (url) {
          imageSrcMap[part.id] = url;
        } else {
          imageFailedMap[part.id] = true;
        }
      });
    }
  },
  { immediate: true }
);

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function handleDownloadFile(id: number, filename: string): Promise<void> {
  if (downloadingId.value === id) return;
  downloadingId.value = id;
  try {
    await downloadAuthorizedFile(`/api/chat/attachment/${id}`, filename);
  } finally {
    downloadingId.value = null;
  }
}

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
          class="rounded-[var(--radius-md)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-base)] leading-[var(--leading-base)] whitespace-pre-wrap break-words space-y-[var(--space-1)]"
          :class="[
            mine
              ? 'bg-accent text-accent-ink shadow-sm'
              : mentionsMe
                ? 'bg-surface text-ink-1 border border-accent shadow-sm'
                : 'bg-surface text-ink-1 border border-line shadow-sm',
          ]"
        >
          <template v-for="(part, idx) in bodyParts" :key="idx">
            <div v-if="part.kind === 'image'" class="pt-[var(--space-half)]" data-testid="chat-bubble-image">
              <button
                v-if="imageSrcMap[part.id]"
                type="button"
                class="block overflow-hidden rounded-[var(--radius-sm)] border border-line bg-canvas cursor-pointer"
                :title="part.filename"
                @click="emit('previewImage', { src: imageSrcMap[part.id], filename: part.filename })"
              >
                <img
                  :src="imageSrcMap[part.id]"
                  :alt="part.filename"
                  class="max-h-56 max-w-64 object-contain"
                />
              </button>
              <span
                v-else-if="imageFailedMap[part.id]"
                class="inline-block rounded-[var(--radius-sm)] bg-subtle px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-3"
              >
                [图片加载失败：{{ part.filename }}]
              </span>
              <span
                v-else
                class="inline-block rounded-[var(--radius-sm)] bg-subtle px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-3"
              >
                正在加载图片...
              </span>
            </div>

            <div
              v-else-if="part.kind === 'file'"
              class="flex min-w-52 items-center justify-between gap-[var(--space-2)] rounded-[var(--radius-sm)] border border-line bg-surface px-[var(--space-2)] py-[var(--space-1)] text-ink-1"
              data-testid="chat-bubble-file"
            >
              <div class="flex min-w-0 items-center gap-[var(--space-1)]">
                <FileText class="size-4 shrink-0 text-accent" />
                <div class="min-w-0">
                  <div class="truncate text-[length:var(--text-sm)] font-medium">{{ part.filename }}</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">{{ formatFileSize(part.size) }}</div>
                </div>
              </div>
              <button
                type="button"
                class="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-1 hover:bg-subtle cursor-pointer"
                :disabled="downloadingId === part.id"
                @click="handleDownloadFile(part.id, part.filename)"
              >
                <Download class="size-3.5 text-accent" />
                <span>{{ downloadingId === part.id ? '下载中' : '下载' }}</span>
              </button>
            </div>

            <span
              v-else-if="part.isMention"
              :class="
                mine
                  ? 'font-semibold underline underline-offset-2'
                  : 'rounded-[var(--radius-sm)] bg-accent-soft px-1 font-semibold text-accent'
              "
            >{{ part.text }}</span>
            <template v-else>{{ part.text }}</template>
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
