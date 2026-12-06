<script setup lang="ts">
import { ref } from 'vue';
import { Heart, MessageCircle, Trash2 } from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppMediaImage from '@/components/ui/AppMediaImage.vue';
import MomentsCommentsPanel from './MomentsCommentsPanel.vue';
import type { FeedPost } from '@/api/schemas';
import { useMomentsStore } from '@/stores/moments';

const props = defineProps<{
  post: FeedPost;
}>();

const emit = defineEmits<{
  previewImage: [src: string];
}>();

const store = useMomentsStore();
const commentsOpen = ref(false);
const confirmDelete = ref(false);
const busy = ref(false);

function formatMomentsTime(ts: number): string {
  const diffMs = Date.now() - ts;
  if (diffMs >= 0 && diffMs < 60_000) return '刚刚';
  if (diffMs >= 0 && diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}分钟前`;
  const date = new Date(ts);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function handleToggleComments(): Promise<void> {
  commentsOpen.value = !commentsOpen.value;
  if (commentsOpen.value && !store.commentsByPost[props.post.id]) {
    await store.loadComments(props.post.id, false);
  }
}

async function handleDelete(): Promise<void> {
  if (!confirmDelete.value) {
    confirmDelete.value = true;
    return;
  }
  busy.value = true;
  try {
    await store.deleteMoment(props.post.id);
  } finally {
    busy.value = false;
    confirmDelete.value = false;
  }
}
</script>

<template>
  <!-- P4 微信朋友圈紧凑时间线条目：左头像右正文，不展示等级与 UID -->
  <article
    class="flex items-start gap-[var(--space-2)] p-[var(--space-2)] md:p-[var(--space-3)]"
    :data-testid="`moments-post-card-${post.id}`"
  >
    <AppAvatar
      size="md"
      :src="post.hasAvatar ? `/api/platform/avatar/${post.uid}` : null"
      :has-image="post.hasAvatar"
      :name="post.nickname"
    />

    <div class="min-w-0 flex-1 space-y-[var(--space-1)]">
      <!-- 仅展示作者昵称 -->
      <div class="truncate text-[length:var(--text-base)] font-semibold text-ink-1">
        {{ post.nickname }}
      </div>

      <!-- 正文 -->
      <p
        v-if="post.body"
        class="m-0 text-[length:var(--text-base)] leading-[var(--leading-base)] text-ink-1 whitespace-pre-wrap break-words"
      >
        {{ post.body }}
      </p>

      <!-- 1–9 张附图 -->
      <div
        v-if="post.images.length"
        class="grid gap-[var(--space-1)] pt-[var(--space-half)]"
        :class="
          post.images.length === 1
            ? 'grid-cols-1 max-w-xs'
            : post.images.length === 2 || post.images.length === 4
              ? 'grid-cols-2 max-w-sm'
              : 'grid-cols-3 max-w-md'
        "
      >
        <button
          v-for="(imgSrc, idx) in post.images"
          :key="imgSrc"
          type="button"
          class="overflow-hidden rounded-[var(--radius-sm)] border border-line bg-subtle cursor-pointer"
          :class="post.images.length === 1 ? 'max-h-72' : 'aspect-square'"
          @click="emit('previewImage', imgSrc)"
        >
          <AppMediaImage
            :src="imgSrc"
            :alt="`朋友圈配图 ${idx + 1}`"
            :img-class="post.images.length === 1 ? 'max-h-72 w-full object-cover' : 'size-full object-cover'"
          />
        </button>
      </div>

      <!-- 时间、删除与互动操作 -->
      <div class="flex items-center justify-between pt-[var(--space-half)] text-[length:var(--text-xs)] text-ink-3">
        <div class="flex items-center gap-[var(--space-2)]">
          <time>{{ formatMomentsTime(post.posted) }}</time>
          <template v-if="post.mine">
            <button
              v-if="confirmDelete"
              type="button"
              class="text-ink-2 hover:text-ink-1 cursor-pointer"
              @click="confirmDelete = false"
            >
              取消
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-0.5 hover:text-accent cursor-pointer"
              :class="confirmDelete ? 'text-accent font-medium' : ''"
              :disabled="busy"
              @click="handleDelete"
            >
              <Trash2 class="size-3" />
              <span>{{ confirmDelete ? '确认删除' : '删除' }}</span>
            </button>
          </template>
        </div>

        <div class="flex items-center gap-[var(--space-2)]">
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-0.5 transition-colors cursor-pointer"
            :class="post.liked ? 'text-accent font-medium bg-accent-soft' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
            :data-testid="`moments-like-btn-${post.id}`"
            @click="store.toggleLike(post)"
          >
            <Heart class="size-3.5" :class="post.liked ? 'fill-current' : ''" />
            <span>{{ post.likes > 0 ? post.likes : '赞' }}</span>
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-0.5 transition-colors cursor-pointer"
            :class="commentsOpen ? 'text-accent bg-accent-soft' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
            :data-testid="`moments-comments-btn-${post.id}`"
            @click="handleToggleComments"
          >
            <MessageCircle class="size-3.5" />
            <span>{{ post.comments > 0 ? post.comments : '评论' }}</span>
          </button>
        </div>
      </div>

      <!-- 微信式缩进灰底赞评区 -->
      <div
        v-if="post.likes > 0 || commentsOpen"
        class="rounded-[var(--radius-sm)] bg-subtle px-[var(--space-2)] py-[var(--space-1)] space-y-[var(--space-1)]"
      >
        <div v-if="post.likes > 0" class="flex items-center gap-1 text-[length:var(--text-xs)] text-accent font-medium">
          <Heart class="size-3 fill-current" />
          <span>{{ post.likes }} 人赞了这条动态</span>
        </div>
        <MomentsCommentsPanel
          v-if="commentsOpen"
          :post-id="post.id"
          @preview-image="emit('previewImage', $event)"
        />
      </div>
    </div>
  </article>
</template>
