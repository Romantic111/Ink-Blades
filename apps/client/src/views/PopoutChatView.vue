<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ExternalLink, RefreshCw, Upload, X } from 'lucide-vue-next';
import { focusMainWindow } from '@/adapters/desktop';
import ChatComposer from '@/components/chat/ChatComposer.vue';
import VirtualMessageList from '@/components/chat/VirtualMessageList.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBrandLogo from '@/components/ui/AppBrandLogo.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useConversationsStore, type ChatBubbleMessage } from '@/stores/conversations';
import { useDesktopStore } from '@/stores/desktop';

const route = useRoute();
const store = useConversationsStore();
const desktopStore = useDesktopStore();

const composerRef = ref<InstanceType<typeof ChatComposer> | null>(null);
const dragActive = ref(false);
const previewLightbox = ref<{ src: string; filename: string } | null>(null);

const targetKey = computed(() => {
  const raw = String(route.params.key ?? '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
});
const target = computed(() => store.activeConversation?.key === targetKey.value ? store.activeConversation : null);

const isComposerDisabled = computed(() => {
  const conv = target.value;
  if (!conv) return true;
  return conv.type === 'group' && Boolean(conv.muteAll) && !conv.isOwner;
});

async function handleSend(payload: { text: string; files: File[]; mentionUids: number[] }): Promise<void> {
  try {
    if (!target.value || isComposerDisabled.value) return;
    await store.sendWithAttachments(payload.text, payload.files, payload.mentionUids);
  } catch {
    // 错误提示由 store.messageError 统一展示
  }
}

async function handleRecall(msgId: number): Promise<void> {
  try {
    await store.recallMessage(msgId);
  } catch {
    // 错误由 store.messageError 展示
  }
}

function handleBubbleMention(msg: ChatBubbleMessage): void {
  if (!msg.uid || store.activeConversation?.type === 'dm') return;
  composerRef.value?.insertMention({
    uid: msg.uid,
    nickname: msg.sender,
    hasAvatar: msg.hasAvatar,
  });
}

function handleDragOver(event: DragEvent): void {
  if (event.dataTransfer?.types.includes('Files')) {
    event.preventDefault();
    dragActive.value = true;
  }
}

function handleDragLeave(event: DragEvent): void {
  if (event.currentTarget === event.target) {
    dragActive.value = false;
  }
}

function handleDrop(event: DragEvent): void {
  event.preventDefault();
  dragActive.value = false;
  if (event.dataTransfer?.files?.length) {
    composerRef.value?.addExternalFiles(event.dataTransfer.files);
  }
}

onMounted(async () => {
  await desktopStore.initDesktopSettings();
  await store.loadConversations();
  await store.selectConversation(targetKey.value);
  store.startPolling(4000);
});

onUnmounted(() => {
  store.stopPolling();
});
</script>

<template>
  <div
    class="relative flex h-full flex-col bg-canvas text-ink-1"
    data-testid="popout-chat-view"
    @dragover="handleDragOver"
    @dragleave="handleDragLeave"
    @drop="handleDrop"
  >
    <!-- 独立聊天窗口顶栏 -->
    <header class="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-[var(--space-2)]">
      <div class="flex min-w-0 items-center gap-[var(--space-1)]">
        <AppBrandLogo size="sm" />
        <AppAvatar
          v-if="target"
          size="sm"
          :src="target.avatarPath"
          :has-image="target.hasAvatar"
          :name="target.title"
        />
        <div class="min-w-0">
          <h1 class="m-0 truncate text-[length:var(--text-md)] font-semibold" data-testid="popout-chat-title">
            {{ target?.title || '独立会话窗口' }}
          </h1>
          <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
            独立窗口模式 · 实时同步主会话
          </p>
        </div>
      </div>

      <div class="flex items-center gap-[var(--space-1)]">
        <AppButton
          variant="ghost"
          size="sm"
          :loading="store.loadingMessages"
          aria-label="刷新独立窗口消息"
          @click="async () => { await store.loadConversations(); await store.selectConversation(targetKey); }"
        >
          <RefreshCw class="size-4" />
        </AppButton>
        <AppButton
          variant="secondary"
          size="sm"
          @click="focusMainWindow(`chat:${targetKey}`)"
        >
          <ExternalLink class="size-3.5" />
          <span>回到主窗口</span>
        </AppButton>
      </div>
    </header>

    <p
      v-if="store.messageError"
      class="mx-[var(--space-2)] mt-[var(--space-2)] mb-0 shrink-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
    >
      {{ store.messageError }}
    </p>

    <p v-if="!target && !store.loadingList" role="status" class="p-4">目标会话不可用，请刷新或返回主窗口。</p>
    <VirtualMessageList
      v-if="target"
      :messages="store.messages"
      :conversation-key="target.key"
      :conversation-type="target.type"
      :has-more-older="store.hasMoreOlder"
      :loading-older="store.loadingOlder"
      :loading="store.loadingMessages"
      :can-recall="store.canRecallMessage"
      :on-load-older="store.loadOlderMessages"
      @recall="handleRecall"
      @mention="handleBubbleMention"
      @preview-image="previewLightbox = $event"
    />

    <ChatComposer
      v-if="target"
      ref="composerRef"
      :disabled="isComposerDisabled"
      disabled-reason="本群已开启全员禁言，仅群主可发言"
      :sending="store.sending"
      :allow-mentions="target.type !== 'dm'"
      :candidates="store.mentionCandidates"
      :maxlength="target.type === 'public' ? 500 : 1000"
      @send="handleSend"
    />

    <!-- 拖拽发文件蒙层 -->
    <div
      v-if="dragActive"
      class="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-[var(--space-1)] border-2 border-dashed border-accent bg-surface/90 text-accent"
    >
      <Upload class="size-8" />
      <p class="m-0 text-[length:var(--text-md)] font-semibold">松开即可添加图片或文件（≤ 2 MB）</p>
    </div>

    <!-- 图片灯箱预览 -->
    <div
      v-if="previewLightbox"
      class="fixed inset-0 z-50 flex flex-col items-center justify-center gap-[var(--space-2)] bg-ink-1/80 p-[var(--space-3)]"
      @click.self="previewLightbox = null"
    >
      <div class="flex w-full max-w-3xl items-center justify-between text-accent-ink">
        <span class="truncate text-[length:var(--text-sm)]">{{ previewLightbox.filename }}</span>
        <button
          type="button"
          class="inline-flex size-8 items-center justify-center rounded-[var(--radius-full)] bg-surface/20 hover:bg-surface/40 cursor-pointer"
          @click="previewLightbox = null"
        >
          <X class="size-4" />
        </button>
      </div>
      <img
        :src="previewLightbox.src"
        :alt="previewLightbox.filename"
        class="max-h-[80vh] max-w-full rounded-[var(--radius-md)] object-contain shadow-lg"
      />
    </div>
  </div>
</template>
