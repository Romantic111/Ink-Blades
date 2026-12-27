<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { Flag, ImagePlus, Send, Trash2, X } from 'lucide-vue-next';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppMediaImage from '@/components/ui/AppMediaImage.vue';
import type { FeedComment } from '@/api/schemas';
import { usePlazaStore } from '@/stores/plaza';
import { compressImageToJpeg } from '@/utils/imageCompress';

const props = defineProps<{
  postId: number;
}>();

const emit = defineEmits<{
  reportComment: [commentId: number];
  previewImage: [src: string];
}>();

const store = usePlazaStore();
const draft = ref('');
const replyTarget = ref<FeedComment | null>(null);
const imageBase64 = ref<string | null>(null);
const imagePreviewUrl = ref<string | null>(null);
const submitting = ref(false);
const errorText = ref('');
const fileInputRef = ref<HTMLInputElement | null>(null);
const commentInput = ref<HTMLInputElement | null>(null);

const comments = computed(() => store.commentsByPost[props.postId] ?? []);
const loading = computed(() => Boolean(store.loadingComments[props.postId]));
const hasMore = computed(() => Boolean(store.commentsHasMore[props.postId]));

async function selectReply(comment: FeedComment): Promise<void> {
  if (submitting.value) return;
  replyTarget.value = comment;
  await nextTick();
  commentInput.value?.focus();
}

async function handlePickImage(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  errorText.value = '';
  try {
    const compressed = await compressImageToJpeg(file);
    imageBase64.value = compressed.base64;
    imagePreviewUrl.value = compressed.dataUrl;
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '图片压缩失败。';
  }
}

function clearImage(): void {
  imageBase64.value = null;
  imagePreviewUrl.value = null;
}

async function handleSubmit(): Promise<void> {
  const body = draft.value.trim();
  if (submitting.value || (!body && !imageBase64.value)) return;
  submitting.value = true;
  errorText.value = '';
  try {
    await store.addComment({
      postId: props.postId,
      body,
      ...(imageBase64.value ? { image: imageBase64.value } : {}),
      ...(replyTarget.value ? { parentId: replyTarget.value.id } : {}),
    });
    draft.value = '';
    replyTarget.value = null;
    clearImage();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '发表评论失败。';
  } finally {
    submitting.value = false;
  }
}

async function handleDelete(commentId: number): Promise<void> {
  try {
    await store.deleteComment(props.postId, commentId);
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '删除评论失败。';
  }
}
</script>

<template>
  <div class="mt-[var(--space-2)] border-t border-line pt-[var(--space-2)] space-y-[var(--space-2)]">
    <!-- 评论输入框 -->
    <div class="space-y-[var(--space-1)]">
      <div
        v-if="replyTarget"
        class="flex items-center justify-between rounded-[var(--radius-sm)] bg-accent-soft px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-accent"
      >
        <span class="min-w-0 truncate">回复 {{ replyTarget.nickname }}：{{ replyTarget.body || '[图片]' }}</span>
        <button type="button" class="ml-2 shrink-0 cursor-pointer hover:opacity-80" @click="replyTarget = null">
          取消
        </button>
      </div>

      <div v-if="imagePreviewUrl" class="relative inline-block">
        <img
          :src="imagePreviewUrl"
          alt="评论配图预览"
          class="h-16 w-24 rounded-[var(--radius-sm)] border border-line object-cover"
        />
        <button
          type="button"
          class="absolute -top-1.5 -right-1.5 inline-flex size-5 items-center justify-center rounded-[var(--radius-full)] bg-accent text-accent-ink cursor-pointer"
          aria-label="移除评论配图"
          @click="clearImage"
        >
          <X class="size-3" />
        </button>
      </div>

      <form class="flex items-center gap-[var(--space-1)]" @submit.prevent="handleSubmit">
        <input
          ref="fileInputRef"
          type="file"
          accept="image/*"
          class="hidden"
          @change="handlePickImage"
        />
        <button
          type="button"
          class="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-line bg-canvas text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
          title="添加评论配图"
          aria-label="添加评论配图"
          @click="fileInputRef?.click()"
        >
          <ImagePlus class="size-4" />
        </button>
        <input
          ref="commentInput"
          v-model="draft"
          type="text"
          maxlength="1000"
          :placeholder="replyTarget ? `回复 ${replyTarget.nickname}...` : '写下你的评论，支持 @好友...'"
          data-testid="comment-input"
          class="h-9 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-[var(--space-2)] text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
        />
        <AppButton
          type="submit"
          size="sm"
          :loading="submitting"
          :disabled="!draft.trim() && !imageBase64"
          data-testid="comment-submit-btn"
        >
          <Send class="size-3.5" />
          <span>发送</span>
        </AppButton>
      </form>

      <p v-if="errorText" class="m-0 text-[length:var(--text-xs)] text-accent">{{ errorText }}</p>
    </div>

    <!-- 评论列表 -->
    <ShimmerSkeleton
      v-if="loading && !comments.length"
      variant="comments"
      :count="2"
      label="正在加载评论"
    />
    <p v-else-if="!comments.length" class="m-0 py-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3">
      还没有评论，来抢个沙发吧。
    </p>
    <div v-else class="rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 py-1">
      <div
        v-for="c in comments"
        :key="c.id"
        class="flex items-start gap-1 py-1"
      >
        <div class="min-w-0 flex-1">
          <button type="button" :title="`回复 ${c.nickname}`" :disabled="submitting"
            class="max-w-full cursor-pointer rounded text-left text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-accent"
            @click="selectReply(c)"><span class="font-medium text-accent">{{ c.nickname }}</span><template v-if="c.replyToNickname"><span class="text-ink-2"> 回复 </span><span class="font-medium text-accent">{{ c.replyToNickname }}</span></template><span class="text-ink-1">：{{ c.body || '[图片]' }}</span></button>
          <button
            v-if="c.hasImage"
            type="button"
            class="mt-[var(--space-1)] block overflow-hidden rounded-[var(--radius-sm)] border border-line cursor-pointer"
            @click="emit('previewImage', `/api/feed/image?kind=comment&id=${c.id}`)"
          >
            <AppMediaImage
              :src="`/api/feed/image?kind=comment&id=${c.id}`"
              alt="评论图片"
              img-class="max-h-36 w-auto object-cover"
            />
          </button>
        </div>
        <div class="shrink-0 text-ink-3">
            <button
              v-if="c.mine"
              type="button"
              class="grid size-7 cursor-pointer place-items-center hover:text-accent"
              aria-label="删除评论"
              @click="handleDelete(c.id)"
            >
              <Trash2 class="size-3" />
            </button>
            <button
              v-else
              type="button"
              class="grid size-7 cursor-pointer place-items-center hover:text-accent"
              aria-label="举报评论"
              @click="emit('reportComment', c.id)"
            >
              <Flag class="size-3" />
            </button>
        </div>
      </div>

      <div v-if="hasMore" class="flex justify-center pt-[var(--space-half)]">
        <AppButton variant="ghost" size="sm" :loading="loading" @click="store.loadComments(postId, true)">
          加载更多评论
        </AppButton>
      </div>
    </div>
  </div>
</template>
