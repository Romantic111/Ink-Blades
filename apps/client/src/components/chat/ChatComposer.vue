<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref } from 'vue';
import { AtSign, FileText, Lock, Paperclip, Reply, Send, Smile, X } from 'lucide-vue-next';
import FoldedEmojiScroll from '@/components/leibox/folded-emoji-scroll/FoldedEmojiScroll.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import type { MentionCandidate } from '@/stores/conversations';
import { useDesktopStore } from '@/stores/desktop';

interface PendingAttachmentItem {
  id: string;
  file: File;
  isImage: boolean;
  previewUrl: string | null;
}

const props = withDefaults(
  defineProps<{
    disabled?: boolean;
    disabledReason?: string;
    sending?: boolean;
    allowMentions?: boolean;
    candidates?: MentionCandidate[];
    placeholder?: string;
    maxlength?: number;
    replyTarget?: { id: number; sender: string; snippet: string } | null;
  }>(),
  {
    disabled: false,
    disabledReason: '',
    sending: false,
    allowMentions: true,
    candidates: () => [],
    placeholder: '说点什么...（支持 @人、贴图或拖入文件）',
    maxlength: 1000,
    replyTarget: null,
  }
);

const emit = defineEmits<{
  send: [payload: { text: string; files: File[]; mentionUids: number[] }];
  clearReply: [];
}>();

const desktop = useDesktopStore();
const emojiPickerOptions = {
  foldSize: 36,
  onSelect: (emoji: string) => appendEmoji(emoji),
};

const textareaRef = ref<HTMLTextAreaElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const draft = ref('');
const showEmojiPicker = ref(false);
const selectedMentions = ref<Array<{ uid: number; label: string }>>([]);
const pendingFiles = ref<PendingAttachmentItem[]>([]);
const attachError = ref('');

// @ 自动补全状态
const mentionOpen = ref(false);
const mentionQuery = ref('');
const mentionAnchorPos = ref(-1);
const mentionActiveIndex = ref(0);

const canSubmit = computed(
  () => !props.disabled && !props.sending && (draft.value.trim().length > 0 || pendingFiles.value.length > 0)
);

const filteredCandidates = computed(() => {
  if (!props.allowMentions || !props.candidates.length) return [];
  const q = mentionQuery.value.trim().toLowerCase();
  if (!q) return props.candidates.slice(0, 8);
  return props.candidates
    .filter(
      (c) =>
        c.nickname.toLowerCase().includes(q) ||
        (c.alias && c.alias.toLowerCase().includes(q)) ||
        String(c.uid).includes(q)
    )
    .slice(0, 8);
});

function resizeTextarea(): void {
  const el = textareaRef.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 136)}px`;
}

function updateMentionTrigger(): void {
  if (!props.allowMentions || !props.candidates.length) {
    mentionOpen.value = false;
    return;
  }
  const el = textareaRef.value;
  if (!el) return;
  const cursor = el.selectionStart ?? draft.value.length;
  const before = draft.value.slice(0, cursor);
  const match = before.match(/(?:^|\s)@([^\s@]{0,20})$/);
  if (match) {
    mentionOpen.value = true;
    mentionQuery.value = match[1] ?? '';
    mentionAnchorPos.value = cursor - mentionQuery.value.length - 1;
    mentionActiveIndex.value = 0;
  } else {
    mentionOpen.value = false;
  }
}

function handleInput(): void {
  resizeTextarea();
  updateMentionTrigger();
}

function addExternalFiles(incoming: FileList | File[]): void {
  if (props.disabled) return;
  attachError.value = '';
  const list = Array.from(incoming);
  for (const file of list) {
    if (pendingFiles.value.length >= 6) {
      attachError.value = '一次最多发 6 个附件';
      break;
    }
    const isImage = file.type.startsWith('image/');
    if (!isImage && file.size > 2 * 1024 * 1024) {
      attachError.value = `文件「${file.name}」超过 2 MB 上限。`;
      continue;
    }
    if (file.size <= 0) {
      attachError.value = `文件「${file.name}」为空文件。`;
      continue;
    }
    pendingFiles.value.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      isImage,
      previewUrl: isImage ? URL.createObjectURL(file) : null,
    });
  }
}

function removePendingFile(id: string): void {
  const idx = pendingFiles.value.findIndex((item) => item.id === id);
  if (idx < 0) return;
  const [removed] = pendingFiles.value.splice(idx, 1);
  if (removed?.previewUrl) {
    URL.revokeObjectURL(removed.previewUrl);
  }
}

function clearPendingFiles(): void {
  for (const item of pendingFiles.value) {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  }
  pendingFiles.value = [];
}

function handleFileInputChange(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  if (input?.files?.length) {
    addExternalFiles(input.files);
    input.value = '';
  }
}

function handlePaste(event: ClipboardEvent): void {
  if (props.disabled) return;
  const items = event.clipboardData?.items;
  if (!items) return;
  const pastedImages: File[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) pastedImages.push(file);
    }
  }
  if (pastedImages.length > 0) {
    event.preventDefault();
    addExternalFiles(pastedImages);
  }
}

function selectCandidate(candidate: MentionCandidate): void {
  const label = candidate.alias || candidate.nickname;
  const el = textareaRef.value;
  const cursor = el?.selectionStart ?? draft.value.length;

  if (mentionOpen.value && mentionAnchorPos.value >= 0) {
    const prefix = draft.value.slice(0, mentionAnchorPos.value);
    const suffix = draft.value.slice(cursor);
    const insertion = `@${label} `;
    draft.value = `${prefix}${insertion}${suffix}`;
    mentionOpen.value = false;
    void nextTick(() => {
      if (el) {
        const nextPos = prefix.length + insertion.length;
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
        resizeTextarea();
      }
    });
  } else {
    draft.value = `${draft.value}${draft.value && !draft.value.endsWith(' ') ? ' ' : ''}@${label} `;
    void nextTick(() => {
      el?.focus();
      resizeTextarea();
    });
  }

  if (!selectedMentions.value.some((m) => m.uid === candidate.uid)) {
    selectedMentions.value.push({ uid: candidate.uid, label });
  }
}

function appendEmoji(emoji: string): void {
  const el = textareaRef.value;
  const start = el?.selectionStart ?? draft.value.length;
  const end = el?.selectionEnd ?? start;
  draft.value = `${draft.value.slice(0, start)}${emoji}${draft.value.slice(end)}`;
  showEmojiPicker.value = false;
  void nextTick(() => {
    if (el) {
      const nextPos = start + emoji.length;
      el.focus();
      el.setSelectionRange(nextPos, nextPos);
      resizeTextarea();
    }
  });
}

function toggleSendHotkey(): void {
  const next = desktop.sendHotkey === 'enter' ? 'ctrl_enter' : 'enter';
  void desktop.setSendHotkey(next);
}

function submitMessage(): void {
  if (!canSubmit.value) return;
  const text = draft.value.trim();
  const files = pendingFiles.value.map((p) => p.file);
  const activeUids = selectedMentions.value
    .filter((m) => text.includes(`@${m.label}`))
    .map((m) => m.uid);
  emit('send', { text, files, mentionUids: activeUids });
  draft.value = '';
  clearPendingFiles();
  attachError.value = '';
  selectedMentions.value = [];
  mentionOpen.value = false;
  showEmojiPicker.value = false;
  void nextTick(() => resizeTextarea());
}

function handleKeydown(event: KeyboardEvent): void {
  if (mentionOpen.value && filteredCandidates.value.length > 0) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      mentionActiveIndex.value = (mentionActiveIndex.value + 1) % filteredCandidates.value.length;
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      mentionActiveIndex.value =
        (mentionActiveIndex.value - 1 + filteredCandidates.value.length) % filteredCandidates.value.length;
      return;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      const chosen = filteredCandidates.value[mentionActiveIndex.value];
      if (chosen) selectCandidate(chosen);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      mentionOpen.value = false;
      return;
    }
  }

  if (event.key === 'Enter') {
    const enterOnly = desktop.sendHotkey === 'enter';
    const shouldSend = enterOnly ? !event.shiftKey && !event.ctrlKey && !event.metaKey : event.ctrlKey || event.metaKey;
    if (shouldSend) {
      event.preventDefault();
      submitMessage();
    }
  }
}

function insertMention(candidate: MentionCandidate): void {
  if (props.disabled) return;
  mentionOpen.value = false;
  selectCandidate(candidate);
}

onUnmounted(() => {
  clearPendingFiles();
});

defineExpose({ insertMention, addExternalFiles });
</script>

<template>
  <div class="relative shrink-0 border-t border-line bg-surface px-[var(--space-2)] pt-[var(--space-2)] pb-[max(var(--space-2),env(safe-area-inset-bottom))]">
    <!-- @成员自动补全浮层 -->
    <div
      v-if="mentionOpen && filteredCandidates.length > 0"
      role="listbox"
      aria-label="选择要提醒的成员"
      class="absolute bottom-full left-[var(--space-2)] z-20 mb-[var(--space-1)] w-64 max-h-56 overflow-y-auto rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-half)] shadow-lg"
    >
      <button
        v-for="(c, idx) in filteredCandidates"
        :key="c.uid"
        type="button"
        role="option"
        :aria-selected="idx === mentionActiveIndex"
        class="flex w-full items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] transition-colors cursor-pointer"
        :class="idx === mentionActiveIndex ? 'bg-accent-soft text-accent' : 'text-ink-1 hover:bg-subtle'"
        @mousedown.prevent="selectCandidate(c)"
      >
        <AppAvatar
          size="sm"
          :src="c.hasAvatar ? `/api/platform/avatar/${c.uid}` : null"
          :has-image="c.hasAvatar"
          :name="c.alias || c.nickname"
        />
        <span class="truncate font-medium">{{ c.alias || c.nickname }}</span>
        <span class="ml-auto shrink-0 text-[length:var(--text-xs)] text-ink-3">#{{ c.uid }}</span>
      </button>
    </div>

    <!-- 折边滚动表情选择器浮层 -->
    <div
      v-if="showEmojiPicker"
      class="absolute bottom-full left-[var(--space-2)] z-20 mb-[var(--space-1)] w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-[var(--radius-md)] shadow-lg"
      data-testid="chat-emoji-popover"
    >
      <FoldedEmojiScroll :options="emojiPickerOptions" />
    </div>

    <!-- 禁言遮罩提示 -->
    <div
      v-if="disabled"
      class="flex items-center justify-center gap-[var(--space-1)] rounded-[var(--radius-sm)] border border-line bg-subtle px-[var(--space-2)] py-[var(--space-2)] text-[length:var(--text-sm)] text-ink-2"
    >
      <Lock class="size-4 text-ink-3" />
      <span>{{ disabledReason || '当前会话已开启全员禁言' }}</span>
    </div>

    <div v-else class="flex flex-col gap-[var(--space-1)]">
      <!-- 引用回复预览条 -->
      <div
        v-if="replyTarget"
        class="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border-l-2 border-accent bg-canvas px-[var(--space-2)] py-1.5 text-[length:var(--text-xs)]"
        data-testid="chat-reply-preview"
      >
        <div class="flex min-w-0 items-center gap-1.5 text-ink-2">
          <Reply class="size-3.5 shrink-0 text-accent" />
          <span class="shrink-0 font-semibold text-ink-1">回复 {{ replyTarget.sender }}：</span>
          <span class="truncate">{{ replyTarget.snippet }}</span>
        </div>
        <button
          type="button"
          class="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-full)] text-ink-3 hover:bg-subtle hover:text-ink-1"
          aria-label="取消引用回复"
          data-testid="chat-reply-cancel-btn"
          @click="emit('clearReply')"
        >
          <X class="size-3.5" />
        </button>
      </div>

      <!-- 待发送图片与文件队列 -->
      <div v-if="pendingFiles.length > 0" class="flex flex-wrap gap-[var(--space-1)] pb-[var(--space-half)]">
        <div
          v-for="item in pendingFiles"
          :key="item.id"
          class="relative flex items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] border border-line bg-canvas px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-1"
          data-testid="chat-pending-attachment"
        >
          <img
            v-if="item.isImage && item.previewUrl"
            :src="item.previewUrl"
            :alt="item.file.name"
            class="size-9 rounded-[var(--radius-sm)] object-cover"
          />
          <FileText v-else class="size-4 shrink-0 text-accent" />
          <span class="max-w-36 truncate">{{ item.file.name }}</span>
          <button
            type="button"
            class="inline-flex size-5 items-center justify-center rounded-[var(--radius-full)] text-ink-3 hover:bg-subtle hover:text-accent cursor-pointer"
            aria-label="移除附件"
            @click="removePendingFile(item.id)"
          >
            <X class="size-3.5" />
          </button>
        </div>
      </div>

      <p v-if="attachError" class="m-0 text-[length:var(--text-xs)] text-accent">
        {{ attachError }}
      </p>

      <!-- 工具栏 -->
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-[var(--space-half)]">
          <input
            ref="fileInputRef"
            type="file"
            multiple
            class="hidden"
            data-testid="chat-file-input"
            @change="handleFileInputChange"
          />
          <button
            type="button"
            class="inline-flex min-h-[34px] items-center gap-1 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
            aria-label="插入表情"
            data-testid="chat-emoji-trigger"
            @click="showEmojiPicker = !showEmojiPicker"
          >
            <Smile class="size-4" aria-hidden="true" />
            <span class="hidden min-[380px]:inline">表情</span>
          </button>
          <button
            type="button"
            class="inline-flex min-h-[34px] items-center gap-1 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
            aria-label="上传图片或文件"
            data-testid="chat-attach-btn"
            @click="fileInputRef?.click()"
          >
            <Paperclip class="size-4" aria-hidden="true" />
            <span class="hidden min-[380px]:inline">图片/文件</span>
          </button>
          <button
            v-if="allowMentions && candidates.length > 0"
            type="button"
            class="inline-flex min-h-[34px] items-center gap-1 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
            aria-label="提及成员"
            @click="
              draft += '@';
              textareaRef?.focus();
              updateMentionTrigger();
            "
          >
            <AtSign class="size-4" aria-hidden="true" />
            <span class="hidden min-[380px]:inline">提及</span>
          </button>
        </div>

        <button
          type="button"
          class="hidden md:inline-flex rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-3 hover:bg-subtle hover:text-ink-1 cursor-pointer"
          data-testid="chat-hotkey-toggle"
          @click="toggleSendHotkey"
        >
          {{ desktop.sendHotkey === 'enter' ? 'Enter 发送 · Shift+Enter 换行' : 'Ctrl+Enter 发送 · Enter 换行' }}
        </button>
      </div>

      <!-- 输入与发送按钮 -->
      <div class="flex items-end gap-[var(--space-1)]">
        <textarea
          ref="textareaRef"
          v-model="draft"
          rows="1"
          :maxlength="maxlength"
          :placeholder="placeholder"
          data-testid="chat-composer-input"
          class="max-h-36 min-h-10 flex-1 resize-none rounded-[var(--radius-sm)] border border-hairline bg-well px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-base)] leading-[var(--leading-base)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          @input="handleInput"
          @keydown="handleKeydown"
          @paste="handlePaste"
        />
        <AppButton
          type="button"
          :loading="sending"
          :disabled="!canSubmit"
          data-testid="chat-send-button"
          @click="submitMessage"
        >
          <Send class="size-4" />
          <span>发送</span>
        </AppButton>
      </div>
    </div>
  </div>
</template>
