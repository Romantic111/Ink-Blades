<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { AtSign, Copy, Download, FileText, Pin, Reply, RotateCcw } from 'lucide-vue-next';
import { downloadAuthorizedFile, fetchAuthorizedMedia } from '@/adapters/media';
import { inlineFaces, parseQuotePrefix } from '@/stores/conversations';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppBadge from './AppBadge.vue';

const props = withDefaults(
  defineProps<{
    sender: string;
    body: string;
    time: string;
    mine?: boolean;
    level?: number;
    showHeader?: boolean;
    recalled?: boolean;
    canRecall?: boolean;
    pinned?: boolean;
    canPin?: boolean;
    highlighted?: boolean;
    mentionsMe?: boolean;
    senderClickable?: boolean;
    receiptLabel?: string;
    readByNames?: string[];
  }>(),
  {
    mine: false,
    level: undefined,
    showHeader: true,
    recalled: false,
    canRecall: false,
    pinned: false,
    canPin: false,
    highlighted: false,
    mentionsMe: false,
    senderClickable: false,
    receiptLabel: '',
    readByNames: () => [],
  }
);

const emit = defineEmits<{
  recall: [];
  mention: [];
  quote: [];
  pin: [];
  clickSender: [];
  jumpToMessage: [msgId: number];
  copy: [];
  previewImage: [payload: { src: string; filename: string }];
}>();

const showReaders = ref(false);
const copied = ref(false);
const expanded = ref(false);
const mobileActionsOpen = ref(false);
const imageSrcMap = reactive<Record<number, string>>({});
const imageFailedMap = reactive<Record<number, boolean>>({});
const downloadingId = ref<number | null>(null);

type TextSegment = { text: string; isMention: boolean; isEmoji: boolean };

// 保留肤色、旗帜、键帽和连字表情的完整序列。
const emojiPattern = /(\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)/gu;
type AttachmentSegment =
  | { kind: 'image'; id: number; filename: string }
  | { kind: 'file'; id: number; filename: string; size: number };

const TOKEN_RE = /(\[\[img:\d+:[^\]]+\]\]|\[\[file:\d+:[^\]:]+:\d+\]\])/g;

function splitTextMentions(text: string): TextSegment[] {
  if (!text) return [];
  return text
    .split(/(@[^\s@]{1,24})/g)
    .filter((p) => p.length > 0)
    .flatMap(p => {
      const isMention = p.startsWith('@') && p.length > 1;
      return p.split(emojiPattern).map((text,i) => ({
        text, isMention: isMention && i===0, isEmoji: i%2===1,
      })).filter(part => part.text.length>0);
    });
}

/** 拆分引用头、正文文本与独立展示的图片/文件附件 */
const parsedBody = computed<{
  quote: { id: number; sender: string; snippet: string } | null;
  textSegments: TextSegment[];
  plainText: string;
  attachments: AttachmentSegment[];
}>(() => {
  const { quote, body: bodyWithoutQuote } = parseQuotePrefix(props.body);
  const rawTextChunks: string[] = [];
  const attachments: AttachmentSegment[] = [];
  const chunks = bodyWithoutQuote.split(TOKEN_RE);

  for (const chunk of chunks) {
    if (!chunk) continue;
    const imgMatch = chunk.match(/^\[\[img:(\d+):([^\]]+)\]\]$/);
    if (imgMatch) {
      attachments.push({
        kind: 'image',
        id: Number(imgMatch[1]),
        filename: imgMatch[2],
      });
      continue;
    }
    const fileMatch = chunk.match(/^\[\[file:(\d+):([^\]:]+):(\d+)\]\]$/);
    if (fileMatch) {
      attachments.push({
        kind: 'file',
        id: Number(fileMatch[1]),
        filename: fileMatch[2],
        size: Number(fileMatch[3]),
      });
      continue;
    }
    rawTextChunks.push(chunk);
  }

  const rawText=rawTextChunks.join('').trim();
  const cleanText = inlineFaces(rawText);
  const textSegments = cleanText ? splitTextMentions(cleanText) : [];
  return { quote, textSegments, plainText: cleanText, attachments };
});

/** Graphite Query 长消息折叠判定（避免长武将卡或 FAQ 占据整屏） */
const isLongText = computed(() => {
  const text = parsedBody.value.plainText;
  if (!text) return false;
  return text.length > 260 || text.split('\n').length > 7;
});

function handleBubbleTap(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest('button, a')) return;
  mobileActionsOpen.value = !mobileActionsOpen.value;
}

watch(
  () => parsedBody.value.attachments,
  (attachments) => {
    for (const part of attachments) {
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

  <!-- 正常消息气泡（群聊/大厅仅在对方消息上方展示昵称，私聊不重复展示昵称与等级） -->
  <div
    v-else
    class="group flex items-start gap-[var(--space-1)]"
    :class="mine ? 'flex-row-reverse' : 'flex-row'"
  >
    <slot name="avatar" />
    <div class="flex max-w-[84%] sm:max-w-[78%] flex-col gap-[var(--space-half)]" :class="mine ? 'items-end' : 'items-start'">
      <div
        v-if="showHeader && !mine"
        class="flex items-center gap-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3"
        data-testid="chat-bubble-sender"
      >
        <button
          v-if="senderClickable"
          type="button"
          class="cursor-pointer font-medium text-ink-2 hover:text-accent hover:underline"
          @click.stop="emit('clickSender')"
        >
          {{ sender }}
        </button>
        <span v-else class="font-medium text-ink-2">{{ sender }}</span>
        <AppBadge v-if="mentionsMe" variant="accent" label="@了我" />
      </div>

      <div class="flex items-end gap-[var(--space-1)]" :class="mine ? 'flex-row-reverse' : 'flex-row'">
        <div class="flex flex-col gap-[var(--space-1)]" :class="mine ? 'items-end' : 'items-start'">
          <!-- 引用块 + 纯文本消息气泡（Porcelain Deck 材质 + 长消息可折叠） -->
          <div
            v-if="parsedBody.quote || parsedBody.textSegments.length > 0"
            class="rounded-[var(--radius-md)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-base)] leading-[var(--leading-base)] whitespace-pre-wrap break-words space-y-1.5 transition-shadow"
            :class="[
              mine
                ? 'rounded-tr-[4px] bg-accent text-accent-ink shadow-sm'
                : mentionsMe
                  ? 'rounded-tl-[4px] bg-surface text-ink-1 border border-accent shadow-sm'
                  : 'rounded-tl-[4px] bg-surface text-ink-1 border border-hairline shadow-sm',
              highlighted ? 'ring-2 ring-accent ring-offset-2 ring-offset-canvas' : '',
            ]"
            @click="handleBubbleTap"
          >
            <button
              v-if="parsedBody.quote"
              type="button"
              class="block w-full cursor-pointer rounded-[var(--radius-sm)] border-l-2 px-2 py-1 text-left text-[length:var(--text-xs)] transition-opacity hover:opacity-85"
              :class="
                mine
                  ? 'border-accent-ink/70 bg-ink-1/15 text-accent-ink/90'
                  : 'border-accent bg-well text-ink-2'
              "
              data-testid="chat-bubble-quote-block"
              @click="emit('jumpToMessage', parsedBody.quote.id)"
            >
              <div class="font-semibold">{{ parsedBody.quote.sender }}</div>
              <div class="truncate opacity-85">{{ inlineFaces(parsedBody.quote.snippet) }}</div>
            </button>
            <div
              v-if="parsedBody.textSegments.length > 0"
              :class="isLongText && !expanded ? 'line-clamp-6' : ''"
            >
              <template v-for="(seg, idx) in parsedBody.textSegments" :key="idx">
                <span
                  v-if="seg.isMention"
                  :class="
                    mine
                      ? 'font-semibold underline underline-offset-2'
                      : 'rounded-[var(--radius-sm)] bg-accent-soft px-1 font-semibold text-accent'
                  "
                >{{ seg.text }}</span>
                <span v-else-if="seg.isEmoji" class="chat-face">{{ seg.text }}</span>
                <template v-else>{{ seg.text }}</template>
              </template>
            </div>
            <button
              v-if="isLongText"
              type="button"
              class="inline-flex items-center gap-1 pt-0.5 text-[length:var(--text-xs)] font-medium cursor-pointer hover:underline"
              :class="mine ? 'text-accent-ink/90' : 'text-accent'"
              @click="expanded = !expanded"
            >
              {{ expanded ? '收起' : `展开全文（共 ${parsedBody.plainText.length} 字）` }}
            </button>
          </div>

          <!-- 独立图片与文件卡片（不套红色/气泡外框，直接清晰呈现） -->
          <template v-for="part in parsedBody.attachments" :key="`${part.kind}-${part.id}`">
            <div v-if="part.kind === 'image'" data-testid="chat-bubble-image">
              <button
                v-if="imageSrcMap[part.id]"
                type="button"
                class="block overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface shadow-sm cursor-pointer"
                :title="part.filename"
                @click="emit('previewImage', { src: imageSrcMap[part.id], filename: part.filename })"
              >
                <img
                  :src="imageSrcMap[part.id]"
                  :alt="part.filename"
                  class="max-h-60 max-w-64 object-contain"
                />
              </button>
              <span
                v-else-if="imageFailedMap[part.id]"
                class="inline-block rounded-[var(--radius-sm)] border border-line bg-surface px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3"
              >
                [图片加载失败：{{ part.filename }}]
              </span>
              <div
                v-else
                class="h-36 w-48 overflow-hidden rounded-[var(--radius-md)] border border-hairline"
              >
                <ShimmerSkeleton variant="media" label="正在加载聊天图片" />
              </div>
            </div>

            <div
              v-else
              class="flex min-w-56 items-center justify-between gap-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface px-[var(--space-2)] py-[var(--space-2)] text-ink-1 shadow-sm"
              data-testid="chat-bubble-file"
            >
              <div class="flex min-w-0 items-center gap-[var(--space-1)]">
                <div class="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-subtle text-accent">
                  <FileText class="size-5" />
                </div>
                <div class="min-w-0">
                  <div class="truncate text-[length:var(--text-sm)] font-medium text-ink-1">{{ part.filename }}</div>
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
          </template>
        </div>

        <!-- 快捷操作栏（桌面悬停/聚焦显示，移动端点击气泡切换显示） -->
        <div
          class="flex shrink-0 items-center gap-0.5 transition-opacity"
          :class="
            mobileActionsOpen
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none md:pointer-events-auto md:group-hover:opacity-100 md:focus-within:opacity-100'
          "
        >
          <button
            type="button"
            class="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] text-ink-3 hover:bg-subtle hover:text-ink-1 cursor-pointer"
            title="引用回复"
            aria-label="引用回复"
            data-testid="chat-bubble-quote-btn"
            @click="emit('quote')"
          >
            <Reply class="size-3.5" />
          </button>
          <button
            v-if="canPin"
            type="button"
            class="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] hover:bg-subtle cursor-pointer"
            :class="pinned ? 'text-accent' : 'text-ink-3 hover:text-ink-1'"
            :title="pinned ? '取消置顶消息' : '置顶此消息'"
            :aria-label="pinned ? '取消置顶消息' : '置顶此消息'"
            data-testid="chat-bubble-pin-btn"
            @click="emit('pin')"
          >
            <Pin class="size-3.5" />
          </button>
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

<style scoped>
.chat-face {
  font-family: "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif;
  font-size: 1.28em;
  line-height: 1;
  vertical-align: -0.08em;
}
</style>
