<script setup lang="ts">
/**
 * 会话内历史消息、图片与文件检索抽屉
 */
import { computed, ref, watch } from 'vue';
import { Download, FileText, History, Image as ImageIcon, Search, X } from 'lucide-vue-next';
import { downloadAuthorizedFile } from '@/adapters/media';
import { platformApi } from '@/api/client';
import type { ChatSearchHit } from '@/api/schemas';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppMediaImage from '@/components/ui/AppMediaImage.vue';
import { summarizeChatBody, type ConversationType } from '@/stores/conversations';
import { useLightboxStore } from '@/stores/lightbox';

const props = defineProps<{
  open: boolean;
  scope: ConversationType;
  target?: number;
  title: string;
}>();

const emit = defineEmits<{
  close: [];
  jumpToMessage: [msgId: number];
}>();

const lightbox = useLightboxStore();

const kind = ref<'all' | 'image' | 'file'>('all');
const query = ref('');
const loading = ref(false);
const hits = ref<ChatSearchHit[]>([]);
const errorMsg = ref('');

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function extractImages(body: string): Array<{ id: number; filename: string }> {
  const list: Array<{ id: number; filename: string }> = [];
  for (const m of body.matchAll(/\[\[img:(\d+):([^\]]+)\]\]/g)) {
    list.push({ id: Number(m[1]), filename: m[2] });
  }
  return list;
}

function extractFiles(body: string): Array<{ id: number; filename: string; size: number }> {
  const list: Array<{ id: number; filename: string; size: number }> = [];
  for (const m of body.matchAll(/\[\[file:(\d+):([^\]:]+):(\d+)\]\]/g)) {
    list.push({ id: Number(m[1]), filename: m[2], size: Number(m[3]) });
  }
  return list;
}

const tabs: Array<{ key: 'all' | 'image' | 'file'; label: string }> = [
  { key: 'all', label: '全部记录' },
  { key: 'image', label: '图片' },
  { key: 'file', label: '文件' },
];

const totalImageItems = computed(() => {
  const arr: Array<{ src: string; title: string; filename: string }> = [];
  for (const hit of hits.value) {
    for (const img of extractImages(hit.body)) {
      arr.push({
        src: `/api/chat/attachment/${img.id}`,
        title: `${hit.sender} · ${img.filename}`,
        filename: img.filename,
      });
    }
  }
  return arr;
});

function previewHitImage(imgId: number): void {
  const idx = totalImageItems.value.findIndex((it) => it.src.endsWith(`/${imgId}`));
  lightbox.open(totalImageItems.value, Math.max(0, idx));
}

async function runSearch(): Promise<void> {
  if (!props.open) return;
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await platformApi.searchChatHistory({
      scope: props.scope,
      target: props.scope === 'public' ? undefined : props.target,
      q: query.value.trim(),
      kind: kind.value,
    });
    hits.value = res.results;
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '搜索聊天记录失败。';
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.open, props.scope, props.target, kind.value] as const,
  ([isOpen]) => {
    if (isOpen) {
      void runSearch();
    }
  },
  { immediate: true }
);
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-40 flex justify-end bg-ink-1/40"
    role="dialog"
    aria-modal="true"
    aria-label="聊天记录检索"
    data-testid="chat-history-drawer"
    @click.self="emit('close')"
  >
    <div class="flex h-full w-full max-w-md flex-col border-l border-line bg-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-lg">
      <!-- 顶栏 -->
      <div class="flex h-14 shrink-0 items-center justify-between border-b border-line px-[var(--space-2)]">
        <div class="flex min-w-0 items-center gap-2">
          <History class="size-4 shrink-0 text-accent" />
          <span class="truncate text-[length:var(--text-md)] font-semibold text-ink-1">
            {{ title }} · 聊天记录
          </span>
        </div>
        <button
          type="button"
          class="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle"
          aria-label="关闭搜索抽屉"
          @click="emit('close')"
        >
          <X class="size-4" />
        </button>
      </div>

      <!-- 搜索框与分类 -->
      <div class="shrink-0 space-y-[var(--space-1)] border-b border-line bg-canvas p-[var(--space-2)]">
        <form class="flex gap-1.5" @submit.prevent="runSearch">
          <label class="relative flex-1">
            <Search class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <input
              v-model="query"
              type="search"
              placeholder="搜关键词或文件名..."
              data-testid="chat-history-search-input"
              class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-surface pl-8 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
            />
          </label>
          <AppButton type="submit" size="sm" :loading="loading" data-testid="chat-history-search-submit">
            搜索
          </AppButton>
        </form>

        <div class="flex items-center gap-1">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            type="button"
            class="cursor-pointer rounded-[var(--radius-sm)] px-2.5 py-1 text-[length:var(--text-xs)] font-medium transition-colors"
            :class="kind === tab.key ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-2 hover:bg-subtle'"
            :data-testid="`chat-history-tab-${tab.key}`"
            @click="kind = tab.key"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>

      <!-- 结果列表 -->
      <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-[var(--space-1)]">
        <p v-if="errorMsg" class="m-0 text-[length:var(--text-xs)] text-accent">{{ errorMsg }}</p>
        <ShimmerSkeleton
          v-else-if="loading && !hits.length"
          variant="rows"
          :count="5"
          compact
          label="正在检索历史消息"
        />
        <p v-else-if="!hits.length" class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
          没有找到匹配的记录
        </p>

        <div
          v-for="hit in hits"
          :key="hit.id"
          class="space-y-1.5 rounded-[var(--radius-md)] border border-line bg-canvas p-[var(--space-2)]"
          :data-testid="`chat-history-hit-${hit.id}`"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex min-w-0 items-center gap-2">
              <AppAvatar
                size="sm"
                :src="hit.hasAvatar ? `/api/platform/avatar/${hit.uid}` : null"
                :has-image="hit.hasAvatar"
                :name="hit.sender"
              />
              <span class="truncate text-[length:var(--text-xs)] font-semibold text-ink-1">{{ hit.sender }}</span>
              <span class="shrink-0 text-[length:var(--text-xs)] text-ink-3">{{ formatTime(hit.posted) }}</span>
            </div>
            <button
              type="button"
              class="shrink-0 cursor-pointer text-[length:var(--text-xs)] text-accent hover:underline"
              @click="
                emit('jumpToMessage', hit.id);
                emit('close');
              "
            >
              定位到消息
            </button>
          </div>

          <p class="m-0 text-[length:var(--text-sm)] text-ink-1 break-words">
            {{ summarizeChatBody(hit.body) }}
          </p>

          <!-- 附带图片预览缩略图 -->
          <div v-if="extractImages(hit.body).length" class="flex flex-wrap gap-1.5 pt-1">
            <button
              v-for="img in extractImages(hit.body)"
              :key="img.id"
              type="button"
              class="relative size-16 cursor-pointer overflow-hidden rounded-[var(--radius-sm)] border border-line bg-surface"
              @click="previewHitImage(img.id)"
            >
              <AppMediaImage :src="`/api/chat/attachment/${img.id}`" :alt="img.filename" />
              <ImageIcon class="pointer-events-none absolute right-1 bottom-1 size-3 text-accent-ink" />
            </button>
          </div>

          <!-- 附带文件快捷下载 -->
          <div v-if="extractFiles(hit.body).length" class="space-y-1 pt-1">
            <div
              v-for="f in extractFiles(hit.body)"
              :key="f.id"
              class="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-line bg-surface px-2 py-1"
            >
              <span class="flex min-w-0 items-center gap-1.5 text-[length:var(--text-xs)] text-ink-1">
                <FileText class="size-3.5 shrink-0 text-accent" />
                <span class="truncate">{{ f.filename }}</span>
              </span>
              <button
                type="button"
                class="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[length:var(--text-xs)] text-accent hover:underline"
                @click="downloadAuthorizedFile(`/api/chat/attachment/${f.id}`, f.filename)"
              >
                <Download class="size-3" />
                <span>下载</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
