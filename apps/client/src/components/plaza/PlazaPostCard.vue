<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import {
  Bookmark,
  BookOpen,
  Flag,
  Heart,
  MessageCircle,
  Pin,
  Repeat2,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppMediaImage from '@/components/ui/AppMediaImage.vue';
import PostCommentsPanel from './PostCommentsPanel.vue';
import type { FeedPost, PlazaRepostSource } from '@/api/schemas';
import { useAuthStore } from '@/stores/auth';
import { usePlazaStore } from '@/stores/plaza';

const props = defineProps<{
  post: FeedPost;
  topics?: string[];
  repostCount?: number;
  repostSource?: PlazaRepostSource | null;
  reported?: boolean;
  pinned?: boolean;
  featured?: boolean;
}>();

const emit = defineEmits<{
  selectTopic: [topic: string];
  openColumn: [columnId: number];
  repost: [post: FeedPost];
  report: [payload: { targetType: 'post' | 'comment'; targetId: number; preview: string }];
  previewImage: [src: string];
  togglePin: [post: FeedPost];
  modDelete: [postId: number];
}>();

import {useTools} from '@/api/tools';
import {z as hubSchema} from 'zod';
const blockApi=useTools(hubSchema.object({ok:hubSchema.boolean()}));
async function blockAuthor(uid:number){
 if(!window.confirm('在广场和设计社区屏蔽这位作者？可在设计社区的名片中解除。'))return;
 if(await blockApi.send({op:'hub',action:'block',target:uid}))store.posts=store.posts.filter(p=>p.uid!==uid);
 else window.alert(blockApi.message.value);
}
const auth = useAuthStore();
const store = usePlazaStore();
const canModerate = computed(() => auth.user?.role === 'admin' || Boolean(auth.user?.isModerator));
const commentsOpen = ref(false);
const confirmDelete = ref(false);
const confirmModDelete = ref(false);
const busy = ref(false);
const previewLines = 7;
const bodyId = useId();
const bodyElement = ref<HTMLElement | null>(null);
const bodyToggle = ref<HTMLButtonElement | null>(null);
const expanded = ref(false);
const overflows = ref(false);

function measureBody(): void {
  const element = bodyElement.value;
  if (!element || !element.clientWidth) return;
  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
  overflows.value = element.scrollHeight > Math.ceil(lineHeight * previewLines);
}

watch(bodyElement, (element, _, onCleanup) => {
  if (!element) return;
  measureBody();
  const observer = new ResizeObserver(measureBody);
  observer.observe(element);
  onCleanup(() => observer.disconnect());
}, { flush: 'post' });
watch(() => props.post.body, measureBody, { flush: 'post' });

async function toggleBody(): Promise<void> {
  expanded.value = !expanded.value;
  if (!expanded.value) {
    await nextTick();
    bodyToggle.value?.scrollIntoView({ block: 'nearest' });
  }
}

interface BodySegment {
  text: string;
  topic: string | null;
}

/** 安全切分正文中的 #话题# 标签，避免使用 v-html */
const bodySegments = computed<BodySegment[]>(() => {
  const parts = props.post.body.split(/(#[^#\s]{1,20}#)/g);
  return parts
    .filter((p) => p.length > 0)
    .map((p) => {
      const m = p.match(/^#([^#\s]{1,20})#$/);
      return {
        text: p,
        topic: m ? m[1] : null,
      };
    });
});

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

async function handleDeletePost(): Promise<void> {
  if (!confirmDelete.value) {
    confirmDelete.value = true;
    return;
  }
  busy.value = true;
  try {
    await store.deletePost(props.post.id);
  } finally {
    busy.value = false;
    confirmDelete.value = false;
  }
}
</script>

<template>
  <article
    class="rounded-[var(--radius-md)] border border-hairline bg-surface p-[var(--space-2)] shadow-sm space-y-[var(--space-2)]"
    :data-testid="`plaza-post-card-${post.id}`"
  >
    <!-- 顶部作者信息与关注/删除/举报 -->
    <div class="flex flex-wrap items-center justify-between gap-x-[var(--space-2)] gap-y-[var(--space-1)]">
      <div class="flex min-w-[160px] flex-1 items-center gap-[var(--space-1)]">
        <AppAvatar
          size="md"
          class="shrink-0"
          :src="post.hasAvatar ? `/api/platform/avatar/${post.uid}` : null"
          :has-image="post.hasAvatar"
          :name="post.nickname"
        />
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5">
            <span class="truncate text-[length:var(--text-base)] font-semibold text-ink-1">
              {{ post.nickname }}
            </span>
            <span
              v-if="pinned"
              class="shrink-0 rounded-[var(--radius-sm)] bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-accent-ink"
              data-testid="plaza-post-pinned-badge"
            >
              置顶
            </span>
            <span
              v-if="featured"
              class="shrink-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent"
              data-testid="plaza-post-featured-badge"
            >
              精选
            </span>
          </div>
          <div class="flex items-center gap-1.5 whitespace-nowrap text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)] tabular-nums">
            <time>{{ formatPosted(post.posted) }}</time>
          </div>
        </div>
      </div>

      <div class="ml-auto flex flex-wrap items-center justify-end gap-1">
        <AppButton
          v-if="!post.mine"
          :variant="post.following ? 'secondary' : 'ghost'"
          size="sm"
          class="h-7 gap-1 px-2 text-[length:var(--text-xs)] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[length:var(--text-sm)]"
          @click="store.toggleFollow(post.uid, post.following)"
        >
          <UserCheck v-if="post.following" class="size-3.5 text-accent" />
          <UserPlus v-else class="size-3.5" />
          <span>{{ post.following ? '已关注' : '关注' }}</span>
        </AppButton>

        <button v-if="!post.mine" class="text-xs text-ink-3 px-1" @click.stop="blockAuthor(post.uid)">屏蔽</button>
        <template v-if="post.mine">
          <AppButton
            v-if="confirmDelete"
            variant="secondary"
            size="sm"
            class="h-7 gap-1 px-2 text-[length:var(--text-xs)] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[length:var(--text-sm)]"
            @click="confirmDelete = false"
          >
            取消
          </AppButton>
          <AppButton
            :variant="confirmDelete ? 'danger' : 'ghost'"
            size="sm"
            class="h-7 gap-1 px-2 text-[length:var(--text-xs)] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[length:var(--text-sm)]"
            :loading="busy"
            @click="handleDeletePost"
          >
            <Trash2 class="size-3.5" />
            <span>{{ confirmDelete ? '确认删除' : '删除' }}</span>
          </AppButton>
        </template>

        <AppButton
          v-if="canModerate && post.scope === 'blog'"
          :variant="pinned ? 'secondary' : 'ghost'"
          size="sm"
          class="h-7 gap-1 px-2 text-[length:var(--text-xs)] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[length:var(--text-sm)]"
          :data-testid="`plaza-pin-post-btn-${post.id}`"
          @click="emit('togglePin', post)"
        >
          <Pin class="size-3.5" :class="pinned ? 'text-accent' : ''" />
          <span>{{ pinned ? '取消置顶' : '置顶' }}</span>
        </AppButton>

        <template v-if="canModerate && !post.mine">
          <AppButton
            v-if="confirmModDelete"
            variant="secondary"
            size="sm"
            class="h-7 gap-1 px-2 text-[length:var(--text-xs)] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[length:var(--text-sm)]"
            @click="confirmModDelete = false"
          >
            取消
          </AppButton>
          <AppButton
            :variant="confirmModDelete ? 'danger' : 'ghost'"
            size="sm"
            class="h-7 gap-1 px-2 text-[length:var(--text-xs)] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[length:var(--text-sm)]"
            :data-testid="`plaza-mod-delete-btn-${post.id}`"
            @click="
              confirmModDelete
                ? (emit('modDelete', post.id), (confirmModDelete = false))
                : (confirmModDelete = true)
            "
          >
            <Trash2 class="size-3.5" />
            <span>{{ confirmModDelete ? '确认管理删帖' : '管理删帖' }}</span>
          </AppButton>
        </template>

        <AppButton
          v-else-if="!post.mine"
          variant="ghost"
          size="sm"
          class="h-7 gap-1 px-2 text-[length:var(--text-xs)] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[length:var(--text-sm)]"
          :disabled="reported"
          :data-testid="`report-post-btn-${post.id}`"
          @click="emit('report', { targetType: 'post', targetId: post.id, preview: post.body })"
        >
          <Flag class="size-3.5" :class="reported ? 'text-accent' : ''" />
          <span>{{ reported ? '已举报' : '举报' }}</span>
        </AppButton>
      </div>
    </div>

    <!-- 正文（自动解析 #话题#） -->
    <p
      v-if="post.body"
      :id="bodyId"
      ref="bodyElement"
      class="m-0 text-[length:var(--text-base)] leading-[var(--leading-base)] text-ink-1 whitespace-pre-wrap break-words"
      :style="expanded ? undefined : { maxHeight: `calc(${previewLines} * var(--leading-base))`, overflow: 'hidden' }"
    >
      <template v-if="overflows && !expanded">{{ post.body }}</template>
      <template v-else v-for="(seg, idx) in bodySegments" :key="idx">
        <button
          v-if="seg.topic"
          type="button"
          class="inline font-medium text-accent hover:underline cursor-pointer"
          @click="emit('selectTopic', seg.topic)"
        >
          {{ seg.text }}
        </button>
        <template v-else>{{ seg.text }}</template>
      </template>
    </p>
    <button v-if="overflows" ref="bodyToggle" type="button" :aria-controls="bodyId" :aria-expanded="expanded"
      class="rounded-[var(--radius-sm)] text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
      @click="toggleBody">
      {{ expanded ? '收起' : '展开全文' }}
    </button>

    <!-- 话题标签与所属专栏条 -->
    <div v-if="(topics && topics.length) || post.columns.length" class="flex flex-wrap items-center gap-[var(--space-1)]">
      <button
        v-for="tag in topics ?? []"
        :key="`t:${tag}`"
        type="button"
        class="inline-flex items-center rounded-[var(--radius-sm)] bg-accent-soft px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] font-medium text-accent hover:opacity-85 cursor-pointer"
        @click="emit('selectTopic', tag)"
      >
        #{{ tag }}#
      </button>
      <button
        v-for="col in post.columns"
        :key="`c:${col.id}`"
        type="button"
        class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-2 hover:border-accent hover:text-accent cursor-pointer"
        @click="emit('openColumn', col.id)"
      >
        <BookOpen class="size-3" />
        <span>专栏：{{ col.title }}</span>
      </button>
    </div>

    <!-- 转发原帖引用卡片 -->
    <div
      v-if="repostSource"
      class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] space-y-[var(--space-1)]"
      data-testid="repost-quote-card"
    >
      <div class="flex items-center gap-1.5 text-[length:var(--text-xs)] text-ink-2">
        <span class="font-semibold text-ink-1">@{{ repostSource.nickname }}</span>
        <span class="text-ink-3">#{{ repostSource.uid }}</span>
        <span class="ml-auto text-ink-3">{{ formatPosted(repostSource.posted) }}</span>
      </div>
      <div class="flex items-start gap-[var(--space-2)]">
        <p class="m-0 min-w-0 flex-1 text-[length:var(--text-sm)] text-ink-2 line-clamp-3 whitespace-pre-wrap">
          {{ repostSource.body }}
        </p>
        <button
          v-if="repostSource.thumb"
          type="button"
          class="size-16 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-line cursor-pointer"
          @click="emit('previewImage', repostSource.thumb)"
        >
          <AppMediaImage :src="repostSource.thumb" alt="原帖缩略图" />
        </button>
      </div>
    </div>

    <!-- 1–9 张动态图片九宫格 -->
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
          :alt="`动态附图 ${idx + 1}`"
          :img-class="post.images.length === 1 ? 'max-h-80 w-full object-cover' : 'size-full object-cover'"
        />
      </button>
    </div>

    <!-- 底部互动栏：转发 / 评论 / 点赞 / 收藏 -->
    <div class="flex items-center justify-between border-t border-hairline pt-[var(--space-1)] tabular-nums">
      <button
        type="button"
        class="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-sm)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
        :data-testid="`repost-btn-${post.id}`"
        @click="emit('repost', post)"
      >
        <Repeat2 class="size-4" aria-hidden="true" />
        <span>{{ repostCount && repostCount > 0 ? repostCount : '转发' }}</span>
      </button>

      <button
        type="button"
        class="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-sm)] transition-colors cursor-pointer"
        :class="commentsOpen ? 'text-accent bg-accent-soft' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
        :data-testid="`comments-toggle-btn-${post.id}`"
        @click="handleToggleComments"
      >
        <MessageCircle class="size-4" aria-hidden="true" />
        <span>{{ post.comments > 0 ? post.comments : '评论' }}</span>
      </button>

      <button
        type="button"
        class="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-sm)] transition-colors cursor-pointer"
        :class="post.liked ? 'text-accent font-medium bg-accent-soft' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
        :data-testid="`like-post-btn-${post.id}`"
        @click="store.toggleLike(post)"
      >
        <Heart class="size-4" :class="post.liked ? 'fill-current' : ''" aria-hidden="true" />
        <span>{{ post.likes > 0 ? post.likes : '点赞' }}</span>
      </button>

      <button
        type="button"
        class="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-sm)] transition-colors cursor-pointer"
        :class="post.bookmarked ? 'text-accent font-medium bg-accent-soft' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
        :data-testid="`bookmark-btn-${post.id}`"
        @click="store.toggleBookmark(post)"
      >
        <Bookmark class="size-4" :class="post.bookmarked ? 'fill-current' : ''" aria-hidden="true" />
        <span>{{ post.bookmarked ? '已收藏' : '收藏' }}</span>
      </button>
    </div>

    <!-- 展开的评论区 -->
    <PostCommentsPanel
      v-if="commentsOpen"
      :post-id="post.id"
      @preview-image="emit('previewImage', $event)"
      @report-comment="emit('report', { targetType: 'comment', targetId: $event, preview: '广场评论' })"
    />
  </article>
</template>
