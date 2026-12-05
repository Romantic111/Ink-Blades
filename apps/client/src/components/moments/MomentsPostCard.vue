<script setup lang="ts">
import { ref } from 'vue';
import { Heart, Lock, MessageCircle, Trash2 } from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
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

function formatPosted(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', {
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
  <article
    class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] shadow-sm space-y-[var(--space-2)]"
    :data-testid="`moments-post-card-${post.id}`"
  >
    <!-- 顶部作者与仅好友可见标志 -->
    <div class="flex items-start justify-between gap-[var(--space-2)]">
      <div class="flex min-w-0 items-center gap-[var(--space-1)]">
        <AppAvatar
          size="md"
          :src="post.hasAvatar ? `/api/platform/avatar/${post.uid}` : null"
          :has-image="post.hasAvatar"
          :name="post.nickname"
        />
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="truncate text-[length:var(--text-base)] font-semibold text-ink-1">
              {{ post.nickname }}
            </span>
            <AppBadge variant="neutral" :label="'Lv' + post.level" />
            <span class="inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] bg-subtle px-1.5 py-0.5 text-[length:var(--text-xs)] text-ink-2">
              <Lock class="size-3" />
              <span>仅好友</span>
            </span>
          </div>
          <div class="flex items-center gap-1.5 text-[length:var(--text-xs)] text-ink-3">
            <span>#{{ post.uid }}</span>
            <span>·</span>
            <time>{{ formatPosted(post.posted) }}</time>
          </div>
        </div>
      </div>

      <div v-if="post.mine" class="flex shrink-0 items-center gap-[var(--space-1)]">
        <AppButton v-if="confirmDelete" variant="secondary" size="sm" @click="confirmDelete = false">
          取消
        </AppButton>
        <AppButton
          :variant="confirmDelete ? 'danger' : 'ghost'"
          size="sm"
          :loading="busy"
          @click="handleDelete"
        >
          <Trash2 class="size-3.5" />
          <span>{{ confirmDelete ? '确认删除' : '删除' }}</span>
        </AppButton>
      </div>
    </div>

    <!-- 纯文本正文（独立朋友圈不参与公开话题解析） -->
    <p
      v-if="post.body"
      class="m-0 text-[length:var(--text-base)] leading-[var(--leading-base)] text-ink-1 whitespace-pre-wrap break-words"
    >
      {{ post.body }}
    </p>

    <!-- 1–9 张附图 -->
    <div
      v-if="post.images.length"
      class="grid gap-[var(--space-1)]"
      :class="
        post.images.length === 1
          ? 'grid-cols-1 max-w-md'
          : post.images.length === 2 || post.images.length === 4
            ? 'grid-cols-2 max-w-lg'
            : 'grid-cols-3 max-w-xl'
      "
    >
      <button
        v-for="(imgSrc, idx) in post.images"
        :key="imgSrc"
        type="button"
        class="overflow-hidden rounded-[var(--radius-sm)] border border-line bg-subtle cursor-pointer"
        :class="post.images.length === 1 ? 'max-h-80' : 'aspect-square'"
        @click="emit('previewImage', imgSrc)"
      >
        <AppMediaImage
          :src="imgSrc"
          :alt="`朋友圈配图 ${idx + 1}`"
          :img-class="post.images.length === 1 ? 'max-h-80 w-full object-cover' : 'size-full object-cover'"
        />
      </button>
    </div>

    <!-- 点赞与评论栏（无转发按钮） -->
    <div class="flex items-center gap-[var(--space-3)] border-t border-line pt-[var(--space-1)]">
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-sm)] transition-colors cursor-pointer"
        :class="post.liked ? 'text-accent font-medium bg-accent-soft' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
        :data-testid="`moments-like-btn-${post.id}`"
        @click="store.toggleLike(post)"
      >
        <Heart class="size-4" :class="post.liked ? 'fill-current' : ''" />
        <span>{{ post.likes > 0 ? post.likes : '点赞' }}</span>
      </button>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-sm)] transition-colors cursor-pointer"
        :class="commentsOpen ? 'text-accent bg-accent-soft' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
        :data-testid="`moments-comments-btn-${post.id}`"
        @click="handleToggleComments"
      >
        <MessageCircle class="size-4" />
        <span>{{ post.comments > 0 ? post.comments : '评论' }}</span>
      </button>
    </div>

    <MomentsCommentsPanel
      v-if="commentsOpen"
      :post-id="post.id"
      @preview-image="emit('previewImage', $event)"
    />
  </article>
</template>
