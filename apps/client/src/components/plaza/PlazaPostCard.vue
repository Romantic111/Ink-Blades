<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import {
  Award,
  Bookmark,
  Check,
  Columns2,
  Flag,
  LayoutGrid,
  MessageCircle,
  PenTool,
  Pin,
  Repeat2,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppMediaImage from '@/components/ui/AppMediaImage.vue';
import MotionLikeButton from '@/components/motion/MotionLikeButton.vue';
import RollingCounter from '@/components/motion/RollingCounter.vue';
import DesignerHoverCard from '@/components/ui/DesignerHoverCard.vue';
import ElasticImageCompare from '@/components/ui/ElasticImageCompare.vue';
import StackedMetaPills, { type StackedMetaItem } from '@/components/ui/StackedMetaPills.vue';
import TextSelectionBar from '@/components/ui/TextSelectionBar.vue';
import PostCommentsPanel from './PostCommentsPanel.vue';
import type { FeedPost, PlazaRepostSource, PostSkillNote, StrengthStance } from '@/api/schemas';
import { useAuthStore } from '@/stores/auth';
import { useLightboxStore } from '@/stores/lightbox';
import { usePlazaStore } from '@/stores/plaza';
import { useProfileModalStore } from '@/stores/profileModal';
import { useToastStore } from '@/stores/toast';
import { parseSgsSkills } from '@/utils/sgsLinter';
import { openStudioWithPrefill } from '@/utils/studioPrefill';

const props = defineProps<{
  post: FeedPost;
  topics?: string[];
  repostCount?: number;
  repostSource?: PlazaRepostSource | null;
  reported?: boolean;
  pinned?: boolean;
  featured?: boolean;
  compact?: boolean;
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
const profileModal = useProfileModalStore();
const toast = useToastStore();
const canModerate = computed(() => auth.user?.role === 'admin' || Boolean(auth.user?.isModerator));

const parsedSkills = computed(() => parseSgsSkills(props.post.body));
const diyMeta = computed(() => store.diyMetaByPost[String(props.post.id)]);
const showStrengthBar = computed(
  () => parsedSkills.value.length > 0 || (diyMeta.value?.strength.total ?? 0) > 0
);
const strengthOptions: Array<{ key: StrengthStance; label: string }> = [
  { key: 'weak', label: '偏弱' },
  { key: 'balanced', label: '平衡' },
  { key: 'strong', label: '偏强' },
  { key: 'op', label: '超模' },
];
const strengthBusy = ref(false);
const activeSkillIdx = ref<number | null>(null);
const noteDraft = ref('');
const noteBusy = ref(false);
const noteFeedback = ref('');

const activeSkill = computed(() =>
  activeSkillIdx.value === null
    ? null
    : parsedSkills.value.find((s) => s.index === activeSkillIdx.value) ?? null
);

function notesForSkill(idx: number, name: string): PostSkillNote[] {
  const all = diyMeta.value?.skillNotes ?? [];
  return all.filter((n) => n.skillIndex === idx || n.skillName === name);
}

async function handleVoteStrength(stance: StrengthStance): Promise<void> {
  if (strengthBusy.value) return;
  strengthBusy.value = true;
  try {
    await store.voteStrength(props.post.id, stance);
  } finally {
    strengthBusy.value = false;
  }
}

function toggleSkillPanel(idx: number): void {
  activeSkillIdx.value = activeSkillIdx.value === idx ? null : idx;
  noteFeedback.value = '';
}

async function handleSubmitSkillNote(): Promise<void> {
  const skill = activeSkill.value;
  const body = noteDraft.value.trim();
  if (!skill || !body || noteBusy.value) return;
  noteBusy.value = true;
  noteFeedback.value = '';
  try {
    await store.addSkillNote({
      postId: props.post.id,
      skillIndex: skill.index,
      skillName: skill.name,
      body,
    });
    noteDraft.value = '';
  } catch (err) {
    noteFeedback.value = err instanceof Error ? err.message : '发送批注失败。';
  } finally {
    noteBusy.value = false;
  }
}

async function handleAdoptNote(noteId: number): Promise<void> {
  if (noteBusy.value) return;
  noteBusy.value = true;
  noteFeedback.value = '';
  try {
    const res = await store.adoptSkillNote(props.post.id, noteId);
    noteFeedback.value = res.xpAwarded
      ? `已采纳，已为批注者发放 +${res.xpAwarded} XP${res.medalGranted ? ' 并授予「审稿达人」勋章' : ''}`
      : '已采纳该条批注';
    toast.push({
      title: '已采纳技能批注',
      body: noteFeedback.value,
      tone: 'success',
    });
  } catch (err) {
    noteFeedback.value = err instanceof Error ? err.message : '采纳失败。';
  } finally {
    noteBusy.value = false;
  }
}

async function handleDeleteNote(noteId: number): Promise<void> {
  if (noteBusy.value) return;
  noteBusy.value = true;
  noteFeedback.value = '';
  try {
    await store.deleteSkillNote(props.post.id, noteId);
  } catch (err) {
    noteFeedback.value = err instanceof Error ? err.message : '删除批注失败。';
  } finally {
    noteBusy.value = false;
  }
}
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

const stackedMetaPills = computed<StackedMetaItem[]>(() => {
  const list: StackedMetaItem[] = [];
  for (const tag of props.topics ?? []) {
    list.push({
      id: `t:${tag}`,
      label: `#${tag}#`,
      tone: 'accent',
      clickable: true,
      title: `按话题 #${tag}# 筛选`,
    });
  }
  for (const col of props.post.columns) {
    list.push({
      id: `c:${col.id}`,
      label: `专栏：${col.title}`,
      tone: 'brass',
      clickable: true,
      title: `打开专栏「${col.title}」`,
    });
  }
  return list;
});

function handleMetaPillSelect(item: StackedMetaItem): void {
  if (item.id.startsWith('t:')) {
    emit('selectTopic', item.id.slice(2));
  } else if (item.id.startsWith('c:')) {
    const colId = Number(item.id.slice(2));
    if (Number.isFinite(colId) && colId > 0) {
      emit('openColumn', colId);
    }
  }
}

const lightbox = useLightboxStore();
const compareImagesMode = ref(false);
const compareLeftIdx = ref(0);
const compareRightIdx = ref(1);

function openPostGallery(startIdx: number): void {
  if (props.post.images.length >= 2) {
    lightbox.open(
      props.post.images.map((src, i) => ({
        src,
        title: `${props.post.nickname} 的配图 (${i + 1}/${props.post.images.length})`,
      })),
      startIdx,
    );
  } else if (props.post.images[startIdx]) {
    emit('previewImage', props.post.images[startIdx]);
  }
}

function handleSelectionAnnotate(quote: string): void {
  if (!parsedSkills.value.length) return;
  // 优先定位包含所划文本的对应技能，否则落到首个技能并带入引用
  const matched =
    parsedSkills.value.find(
      (sk) => sk.body.includes(quote) || quote.includes(sk.name),
    ) ?? parsedSkills.value[0];
  if (!matched) return;
  activeSkillIdx.value = matched.index;
  noteFeedback.value = '';
  noteDraft.value = `「${quote}」 `;
}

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

async function handleToggleBookmark(): Promise<void> {
  await store.toggleBookmark(props.post);
  toast.push({
    title: props.post.bookmarked ? '已加入我的收藏' : '已移出我的收藏',
    body: props.post.bookmarked ? '可在「我的收藏」或个人中心随时回看' : undefined,
    tone: props.post.bookmarked ? 'accent' : 'info',
    durationMs: 2600,
  });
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
        <DesignerHoverCard :uid="post.uid" :nickname="post.nickname" :has-avatar="post.hasAvatar">
          <button
            type="button"
            class="shrink-0 cursor-pointer rounded-[var(--radius-full)] focus-visible:outline-2 focus-visible:outline-accent"
            aria-label="查看作者主页"
            @click.stop="profileModal.open(post.uid)"
          >
            <AppAvatar
              size="md"
              :src="post.hasAvatar ? `/api/platform/avatar/${post.uid}` : null"
              :has-image="post.hasAvatar"
              :name="post.nickname"
            />
          </button>
        </DesignerHoverCard>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5">
            <DesignerHoverCard :uid="post.uid" :nickname="post.nickname" :has-avatar="post.hasAvatar">
              <button
                type="button"
                class="cursor-pointer truncate text-left text-[length:var(--text-base)] font-semibold text-ink-1 hover:text-accent hover:underline"
                @click.stop="profileModal.open(post.uid)"
              >
                {{ post.nickname }}
              </button>
            </DesignerHoverCard>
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

    <!-- 正文（自动解析 #话题#，支持划词悬浮高亮与直达逐技能批注） -->
    <TextSelectionBar
      v-if="post.body"
      :can-annotate="parsedSkills.length > 0"
      annotate-label="引用写批注"
      @annotate="handleSelectionAnnotate"
    >
      <p
        :id="bodyId"
        ref="bodyElement"
        class="m-0 text-[length:var(--text-base)] leading-[var(--leading-base)] text-ink-1 whitespace-pre-wrap break-words"
        :class="compact && !expanded ? 'line-clamp-2' : ''"
        :style="expanded || compact ? undefined : { maxHeight: `calc(${previewLines} * var(--leading-base))`, overflow: 'hidden' }"
      >
        <template v-if="(overflows || compact) && !expanded">{{ post.body }}</template>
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
    </TextSelectionBar>
    <button v-if="overflows || (compact && post.body.length > 68)" ref="bodyToggle" type="button" :aria-controls="bodyId" :aria-expanded="expanded"
      class="rounded-[var(--radius-sm)] text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
      @click="toggleBody">
      {{ expanded ? '收起' : '展开全文' }}
    </button>

    <!-- 话题标签与所属专栏条（多标签自动叠放，悬停/聚焦/点击弹簧舒展） -->
    <div v-if="stackedMetaPills.length" class="flex flex-wrap items-center">
      <StackedMetaPills
        :items="stackedMetaPills"
        :gap="10"
        aria-label="动态话题与专栏标签"
        @select="handleMetaPillSelect"
      />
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

    <!-- 1–9 张动态图片九宫格 / 双图弹性对比模式 -->
    <div v-if="post.images.length && (!compact || expanded)" class="space-y-1.5">
      <div v-if="post.images.length >= 2 || (compact && expanded)" class="flex flex-wrap items-center justify-between gap-2">
        <div
          v-if="post.images.length >= 2"
          class="inline-flex items-center rounded-[var(--radius-sm)] border border-line bg-canvas p-0.5 text-[11px]"
        >
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-1 rounded-[calc(var(--radius-sm)-2px)] px-2 py-0.5 font-medium transition-colors"
            :class="!compareImagesMode ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:text-ink-1'"
            @click="compareImagesMode = false"
          >
            <LayoutGrid class="size-3" />
            <span>九宫格</span>
          </button>
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-1 rounded-[calc(var(--radius-sm)-2px)] px-2 py-0.5 font-medium transition-colors"
            :class="compareImagesMode ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:text-ink-1'"
            :data-testid="`plaza-compare-toggle-${post.id}`"
            @click="compareImagesMode = true"
          >
            <Columns2 class="size-3" />
            <span>双图对比</span>
          </button>
        </div>

        <div class="ml-auto flex flex-wrap items-center gap-2">
          <div v-if="compareImagesMode && post.images.length > 2" class="flex items-center gap-1.5 text-[11px] text-ink-3">
            <span>左</span>
            <select
              v-model.number="compareLeftIdx"
              aria-label="左侧对比图"
              class="h-6 rounded-[var(--radius-sm)] border border-line bg-canvas px-1.5 text-[11px] text-ink-1"
            >
              <option v-for="(_, i) in post.images" :key="`l:${i}`" :value="i">图 {{ i + 1 }}</option>
            </select>
            <span>右</span>
            <select
              v-model.number="compareRightIdx"
              aria-label="右侧对比图"
              class="h-6 rounded-[var(--radius-sm)] border border-line bg-canvas px-1.5 text-[11px] text-ink-1"
            >
              <option v-for="(_, i) in post.images" :key="`r:${i}`" :value="i">图 {{ i + 1 }}</option>
            </select>
          </div>

          <button
            v-if="compact && expanded"
            type="button"
            class="cursor-pointer rounded-[var(--radius-sm)] px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-accent hover:bg-accent-soft transition-colors"
            @click="toggleBody"
          >
            收起附图
          </button>
        </div>
      </div>

      <ElasticImageCompare
        v-if="compareImagesMode && post.images.length >= 2"
        :before-src="post.images[compareLeftIdx] || post.images[0]"
        :after-src="post.images[compareRightIdx] || post.images[1]"
        :before-label="`图 ${compareLeftIdx + 1}`"
        :after-label="`图 ${compareRightIdx + 1}`"
        height-class="h-72 sm:h-80 max-w-xl"
      />

      <div
        v-else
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
          @click="openPostGallery(idx)"
        >
          <AppMediaImage
            :src="imgSrc"
            :alt="`动态附图 ${idx + 1}`"
            :img-class="post.images.length === 1 ? 'max-h-80 w-full object-cover' : 'size-full object-cover'"
          />
        </button>
      </div>
    </div>
    <div v-else-if="post.images.length && compact && !expanded" class="flex items-center">
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-hairline bg-canvas px-2.5 py-1 text-[length:var(--text-xs)] font-medium text-accent hover:border-accent hover:bg-accent-soft transition-colors"
        :data-testid="`plaza-expand-images-btn-${post.id}`"
        @click="toggleBody"
      >
        <LayoutGrid class="size-3.5" />
        <span>展开查看 {{ post.images.length }} 张附图{{ post.images.length >= 2 ? ' / 双图对比' : '' }}</span>
      </button>
    </div>

    <!-- DIY 强度体感快评与技能逐条批注（自动识别武将技能文本） -->
    <div
      v-if="showStrengthBar || parsedSkills.length"
      class="space-y-2 border-t border-hairline pt-2"
      data-testid="plaza-diy-review-strip"
    >
      <div v-if="showStrengthBar" class="flex flex-wrap items-center gap-1.5 text-[length:var(--text-xs)]">
        <span class="text-ink-3">强度体感</span>
        <button
          v-for="opt in strengthOptions"
          :key="opt.key"
          type="button"
          :disabled="strengthBusy"
          class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2 py-0.5 transition-colors disabled:opacity-50"
          :class="
            diyMeta?.strength.viewerStance === opt.key
              ? 'border-accent bg-accent-soft font-semibold text-accent'
              : 'border-hairline bg-canvas text-ink-2 hover:border-accent/50 hover:text-ink-1'
          "
          :data-testid="`strength-vote-${post.id}-${opt.key}`"
          @click="handleVoteStrength(opt.key)"
        >
          <span>{{ opt.label }}</span>
          <RollingCounter v-if="(diyMeta?.strength[opt.key] ?? 0) > 0" :value="diyMeta?.strength[opt.key] ?? 0" />
        </button>
      </div>

      <div v-if="parsedSkills.length" class="flex flex-wrap items-center gap-1.5 text-[length:var(--text-xs)]">
        <span class="text-ink-3">技能批注</span>
        <button
          v-for="sk in parsedSkills"
          :key="sk.index"
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border px-2 py-0.5 transition-colors"
          :class="
            activeSkillIdx === sk.index
              ? 'border-accent bg-accent-soft font-semibold text-accent'
              : 'border-hairline bg-well text-ink-1 hover:border-accent/50'
          "
          :data-testid="`skill-note-pill-${post.id}-${sk.index}`"
          @click="toggleSkillPanel(sk.index)"
        >
          <span>【{{ sk.name }}】</span>
          <span v-if="notesForSkill(sk.index, sk.name).length > 0" class="text-accent font-[family-name:var(--font-mono)]">
            {{ notesForSkill(sk.index, sk.name).length }}
          </span>
        </button>
      </div>

      <!-- 展开的单技能逐条批注面板 -->
      <div
        v-if="activeSkill"
        class="rounded-[var(--radius-sm)] border border-hairline bg-canvas p-2.5 space-y-2 text-[length:var(--text-xs)]"
        :data-testid="`skill-note-drawer-${post.id}-${activeSkill.index}`"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="font-semibold text-ink-1">针对【{{ activeSkill.name }}】的逐条批注</span>
          <button type="button" class="cursor-pointer text-ink-3 hover:text-ink-1" @click="activeSkillIdx = null">
            收起
          </button>
        </div>

        <p v-if="noteFeedback" class="m-0 font-medium text-[var(--profile-jade)]">{{ noteFeedback }}</p>

        <ul
          v-if="notesForSkill(activeSkill.index, activeSkill.name).length"
          class="m-0 list-none divide-y divide-hairline p-0"
        >
          <li
            v-for="note in notesForSkill(activeSkill.index, activeSkill.name)"
            :key="note.id"
            class="flex items-start justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
          >
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  class="cursor-pointer font-semibold text-ink-1 hover:text-accent hover:underline"
                  @click.stop="profileModal.open(note.authorUid)"
                >
                  {{ note.authorNickname }}
                </button>
                <span
                  v-if="note.adopted"
                  class="inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent"
                >
                  <Award class="size-3" />
                  <span>作者已采纳</span>
                </span>
                <span class="text-ink-3">{{ formatPosted(note.createdAt) }}</span>
              </div>
              <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-1">{{ note.body }}</p>
            </div>

            <div class="flex shrink-0 items-center gap-1">
              <button
                v-if="post.mine && !note.adopted && note.authorUid !== auth.user?.uid"
                type="button"
                :disabled="noteBusy"
                class="inline-flex cursor-pointer items-center gap-0.5 rounded-[var(--radius-sm)] border border-accent/40 bg-accent-soft px-1.5 py-0.5 font-medium text-accent hover:bg-accent hover:text-accent-ink disabled:opacity-50"
                :data-testid="`adopt-skill-note-${note.id}`"
                @click="handleAdoptNote(note.id)"
              >
                <Check class="size-3" />
                <span>采纳 (+15 XP)</span>
              </button>
              <button
                v-if="note.authorUid === auth.user?.uid || post.mine || canModerate"
                type="button"
                :disabled="noteBusy"
                class="cursor-pointer rounded-[var(--radius-sm)] p-1 text-ink-3 hover:text-accent disabled:opacity-50"
                aria-label="删除技能批注"
                @click="handleDeleteNote(note.id)"
              >
                <Trash2 class="size-3.5" />
              </button>
            </div>
          </li>
        </ul>
        <p v-else class="m-0 text-ink-3">暂无针对此技能的批注，写下你的结算或数值建议吧。</p>

        <form class="flex items-center gap-1.5" @submit.prevent="handleSubmitSkillNote">
          <input
            v-model="noteDraft"
            type="text"
            maxlength="300"
            :placeholder="`针对【${activeSkill.name}】给出措辞、时机或强度建议...`"
            :data-testid="`skill-note-input-${post.id}`"
            class="h-8 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 text-[length:var(--text-xs)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          />
          <AppButton type="submit" size="sm" :disabled="noteBusy || noteDraft.trim().length < 2">
            <Send class="size-3" />
            <span>批注</span>
          </AppButton>
        </form>
      </div>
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

      <!-- 广场帖子一键带入设计工坊制卡（自动解析武将与技能文案） -->
      <button
        v-if="post.body?.trim()"
        type="button"
        class="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-sm)] text-ink-2 hover:bg-accent-soft hover:text-accent cursor-pointer"
        title="将此帖文案一键载入设计工坊制卡"
        :data-testid="`plaza-studio-btn-${post.id}`"
        @click="
          openStudioWithPrefill({
            sourceLabel: `广场动态 · ${post.nickname}`,
            designer: post.nickname,
            skills: parsedSkills.length ? parsedSkills.map((s) => ({ name: s.name, body: s.body })) : undefined,
            rawText: post.body,
          })
        "
      >
        <PenTool class="size-4" aria-hidden="true" />
        <span class="hidden sm:inline">工坊制卡</span>
      </button>

      <MotionLikeButton
        :liked="post.liked"
        :count="post.likes"
        label="点赞"
        size="md"
        :test-id="`like-post-btn-${post.id}`"
        @click="store.toggleLike(post)"
      />

      <button
        type="button"
        class="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-sm)] transition-colors cursor-pointer"
        :class="post.bookmarked ? 'text-accent font-medium bg-accent-soft' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
        :data-testid="`bookmark-btn-${post.id}`"
        @click="handleToggleBookmark"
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
