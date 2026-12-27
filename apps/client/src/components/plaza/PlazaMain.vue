<script setup lang="ts">
import CommunityHub from '@/components/CommunityHub.vue';
import { computed, onMounted, ref } from 'vue';
import { z } from 'zod';
import { ArrowLeft, Bell, BookOpen, Flame, Hash, PenSquare, PenTool, RefreshCw, Search, Send, Sparkles, X } from 'lucide-vue-next';
import { apiRequest } from '@/adapters/http';
import { hydratePref, readSyncPref, savePref } from '@/utils/viewPrefs';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import DockActionBar, { type DockActionItem } from '@/components/ui/DockActionBar.vue';
import FeedSkeletonList from '@/components/ui/FeedSkeletonList.vue';
import MagneticSpotlightCard from '@/components/ui/MagneticSpotlightCard.vue';
import NumberTicker from '@/components/ui/NumberTicker.vue';
import PullToRefreshContainer from '@/components/ui/PullToRefreshContainer.vue';
import SlidingSegmentedTabs, { type SegmentedTabItem } from '@/components/ui/SlidingSegmentedTabs.vue';
import ViewModeMorphToggle, { type CollectionViewMode } from '@/components/ui/ViewModeMorphToggle.vue';
import { useLayoutMorph } from '@/composables/useLayoutMorph';
import ColumnsView from './ColumnsView.vue';
import PlazaPostCard from './PlazaPostCard.vue';
import PostComposerDialog from './PostComposerDialog.vue';
import ReportDialog from './ReportDialog.vue';
import RepostDialog from './RepostDialog.vue';
import type { FeedPost, NotificationItem } from '@/api/schemas';
import { platformApi } from '@/api/client';
import { useLightboxStore } from '@/stores/lightbox';
import { useNotificationsStore } from '@/stores/notifications';
import { usePlazaStore, type PlazaChannel } from '@/stores/plaza';

const emit = defineEmits<{
  openStudio: [];
  openSearch: [];
}>();

const store = usePlazaStore();
const notifications = useNotificationsStore();
const lightbox = useLightboxStore();

const PLAZA_VIEW_MODE_KEY = 'ink-blades-plaza-view-mode';
const VIEW_MODE_OPTIONS = ['cards', 'list'] as const;

const composerOpen = ref(false);
const showSpaceUpdates = ref(false);
const feedListRef = ref<HTMLElement | null>(null);
const feedViewMode = ref<CollectionViewMode>(
  readSyncPref(PLAZA_VIEW_MODE_KEY, VIEW_MODE_OPTIONS, 'cards'),
);
const { morph: morphFeedLayout } = useLayoutMorph(feedListRef);

function handleFeedViewModeChange(next: CollectionViewMode): void {
  savePref(PLAZA_VIEW_MODE_KEY, next);
  void morphFeedLayout(() => {
    feedViewMode.value = next;
  });
}
const ptrRef = ref<InstanceType<typeof PullToRefreshContainer> | null>(null);
const spaceUpdateItems = ref<NotificationItem[]>([]);
const repostSource = ref<FeedPost | null>(null);
const repostOpen = ref(false);
const reportTarget = ref<{ targetType: 'post' | 'comment'; targetId: number; preview: string } | null>(null);
const reportOpen = ref(false);
const modNotice = ref('');

const sortTabs: SegmentedTabItem[] = [
  { key: 'latest', label: '最新' },
  { key: 'hot', label: '热门' },
];

const quickDockItems: DockActionItem[] = [
  { key: 'studio', label: '设计工坊', hint: '制卡 / 排版', icon: PenTool, primary: true, testId: 'plaza-dock-studio' },
  { key: 'compose', label: '发布动态', hint: '分享 DIY', icon: PenSquare, testId: 'plaza-dock-compose' },
  { key: 'interact', label: '每日一题', hint: '灵感命题', icon: Sparkles, testId: 'plaza-dock-interact' },
  { key: 'search', label: '全站检索', hint: 'Ctrl+K', icon: Search, testId: 'plaza-dock-search' },
];

function handleDockTrigger(key: string): void {
  if (key === 'studio') emit('openStudio');
  else if (key === 'compose') openComposer();
  else if (key === 'interact') store.selectChannel('interact');
  else if (key === 'search') emit('openSearch');
}

function handleSortSelect(key: string): void {
  store.setSort(key === 'hot' ? 'hot' : 'latest');
}

const isHubChannel = computed(
  () => !store.activeTopic && (store.channel === 'library' || store.channel === 'drafts' || store.channel === 'interact')
);
const hubTabForChannel = computed(() => {
  if (store.channel === 'drafts') return '草稿箱';
  if (store.channel === 'interact') return '互动';
  return '设计库';
});

const dailyPrompt = ref('');
const dailyExpanded = ref(false);
const dailyDraft = ref('');
const dailyBusy = ref(false);
const dailyNotice = ref('');

async function loadDailyPrompt(): Promise<void> {
  try {
    const res = await apiRequest('/api/tools', {
      method: 'POST',
      body: { op: 'hub', action: 'list' },
      schema: z.object({ prompt: z.string().optional() }),
      retries: 0,
      timeoutMs: 12000,
    });
    if (res.prompt) dailyPrompt.value = res.prompt;
  } catch {
    // 静默忽略未登录或网络波动
  }
}

async function submitDailyQuickReply(): Promise<void> {
  const body = dailyDraft.value.trim();
  if (!body || !dailyPrompt.value || dailyBusy.value) return;
  dailyBusy.value = true;
  dailyNotice.value = '';
  try {
    const res = await apiRequest('/api/tools', {
      method: 'POST',
      body: { op: 'hub', action: 'daily', title: dailyPrompt.value, body },
      schema: z.object({ ok: z.boolean().optional(), xpAwarded: z.number().optional() }),
      retries: 0,
      timeoutMs: 15000,
    });
    dailyDraft.value = '';
    dailyExpanded.value = false;
    dailyNotice.value = res.xpAwarded ? `已参与今日一题（+${res.xpAwarded} XP）` : '已参与今日一题';
  } catch (err) {
    dailyNotice.value = err instanceof Error ? err.message : '提交失败。';
  } finally {
    dailyBusy.value = false;
  }
}

const rankedColumns = computed(() =>
  [...store.columns]
    .sort((a, b) => b.totalLikes + b.articleCount * 3 - (a.totalLikes + a.articleCount * 3))
    .slice(0, 6)
);

function handleSearch(): void {
  void store.loadFeed();
}

function openComposer(): void {
  void store.loadMyColumns();
  composerOpen.value = true;
}

async function handlePullRefresh(): Promise<number> {
  const [feedRes] = await Promise.all([
    store.loadFeed(),
    store.loadTopics().catch(() => undefined),
    store.loadColumns().catch(() => undefined),
  ]);
  if (!feedRes.ok) {
    throw new Error(store.feedError || '加载广场动态失败。');
  }
  return feedRes.updatedCount;
}

function handleOpenRepost(post: FeedPost): void {
  repostSource.value = post;
  repostOpen.value = true;
}

function handleOpenReport(payload: {
  targetType: 'post' | 'comment';
  targetId: number;
  preview: string;
}): void {
  reportTarget.value = payload;
  reportOpen.value = true;
}

async function handleOpenColumn(columnId: number): Promise<void> {
  store.channel = 'columns';
  store.activeTopic = null;
  await store.loadColumnDetail(columnId);
}

async function handleFocusSinglePost(postId: number): Promise<void> {
  const res = await platformApi.getFeedPost(postId);
  store.channel = 'blog';
  store.closeColumnDetail();
  store.posts = [res.post];
  store.hasMore = false;
}

function openLightbox(src: string): void {
  lightbox.open({ src, title: '广场配图预览' });
}

async function handleTogglePinPost(post: FeedPost): Promise<void> {
  modNotice.value = '';
  const curFlag = store.postFlagsByPost[String(post.id)];
  const nextPinned = !curFlag?.pinned;
  try {
    const res = await platformApi.moderateAdminPost({
      postId: post.id,
      action: nextPinned ? 'pin' : 'unpin',
    });
    const pinnedRes = typeof (res as { pinned?: boolean }).pinned === 'boolean' ? Boolean((res as { pinned?: boolean }).pinned) : nextPinned;
    store.postFlagsByPost = {
      ...store.postFlagsByPost,
      [String(post.id)]: {
        pinned: pinnedRes,
        featured: curFlag?.featured ?? false,
      },
    };
    const count = (res as { pinnedCount?: number }).pinnedCount;
    modNotice.value = pinnedRes
      ? `已置顶该帖（当前已置顶 ${count ?? 1} / 3 篇）`
      : '已取消置顶';
  } catch (err) {
    modNotice.value = err instanceof Error ? err.message : '操作置顶失败。';
  }
}

async function handleModDeletePost(postId: number): Promise<void> {
  modNotice.value = '';
  try {
    await platformApi.moderateAdminPost({ postId, action: 'delete' });
    store.posts = store.posts.filter((p) => p.id !== postId);
    modNotice.value = '管理员已移除该违规帖子';
  } catch (err) {
    modNotice.value = err instanceof Error ? err.message : '管理员删帖失败。';
  }
}

function spaceKindText(kind: NotificationItem['kind']): string {
  if (kind === 'like') return '赞了你的动态';
  if (kind === 'comment') return '评论了你的动态';
  if (kind === 'reply') return '回复了你';
  if (kind === 'follow') return '关注了你';
  return '新互动';
}

async function handleOpenSpaceUpdates(): Promise<void> {
  if (showSpaceUpdates.value) {
    showSpaceUpdates.value = false;
    return;
  }
  await notifications.loadNotifications('space');
  spaceUpdateItems.value = notifications.items.filter(
    (n) => !n.read && ['like', 'comment', 'reply', 'follow'].includes(n.kind)
  );
  showSpaceUpdates.value = true;
  if (notifications.spaceUnread > 0) {
    await notifications.markCategoryRead('space');
  }
}

onMounted(async () => {
  void hydratePref(PLAZA_VIEW_MODE_KEY, VIEW_MODE_OPTIONS, (saved) => {
    feedViewMode.value = saved;
  });
  await Promise.all([
    store.loadFeed(),
    store.loadTopics(),
    store.loadColumns(),
    store.loadMyColumns(),
    loadDailyPrompt(),
  ]);
});

defineExpose({ openComposer });
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-canvas">
    <!-- 顶部栏（桌面全频道常驻 h-14 顶栏，含专栏/话题统一返回键与设计库快捷工坊；移动端在创作空间隐藏避免叠层） -->
    <div
      :class="isHubChannel ? 'hidden md:flex h-14' : 'flex h-12 md:h-14'"
      class="shrink-0 items-center justify-between gap-2 border-b border-hairline md:border-line bg-surface px-3 md:px-[var(--space-3)]"
    >
      <div
        :class="store.activeTopic || store.activeColumnDetail ? 'flex' : 'hidden md:flex'"
        class="min-w-0 items-center gap-1.5"
      >
        <AppButton
          v-if="store.channel === 'columns' && store.activeColumnDetail"
          variant="ghost"
          size="sm"
          class="-ml-1 hidden md:inline-flex shrink-0 px-2"
          aria-label="返回专栏列表"
          @click="store.closeColumnDetail()"
        >
          <ArrowLeft class="size-4" aria-hidden="true" />
          <span>专栏</span>
        </AppButton>
        <AppButton
          v-else-if="store.activeTopic"
          variant="ghost"
          size="sm"
          class="-ml-1 hidden md:inline-flex shrink-0 px-2"
          aria-label="返回广场"
          @click="store.selectTopic(null)"
        >
          <ArrowLeft class="size-4" aria-hidden="true" />
          <span>广场</span>
        </AppButton>

        <h2 class="m-0 truncate text-[length:var(--text-md)] font-semibold text-ink-1">
          <template v-if="store.activeTopic">
            #{{ store.activeTopic }}#
          </template>
          <template v-else-if="store.channel === 'columns' && store.activeColumnDetail">
            {{ store.activeColumnDetail.title }}
          </template>
          <template v-else-if="store.channel === 'featured'">精华</template>
          <template v-else-if="store.channel === 'following'">关注动态</template>
          <template v-else-if="store.channel === 'bookmarks'">我的收藏</template>
          <template v-else-if="store.channel === 'columns'">作者专栏</template>
          <template v-else-if="store.channel === 'library'">设计库</template>
          <template v-else-if="store.channel === 'drafts'">草稿箱</template>
          <template v-else-if="store.channel === 'interact'">每日一题与互动</template>
          <template v-else>公开广场</template>
        </h2>

        <button
          v-if="store.activeTopic"
          type="button"
          class="inline-flex md:hidden shrink-0 items-center gap-0.5 rounded-[var(--radius-sm)] bg-accent-soft px-1.5 py-0.5 text-[length:var(--text-xs)] text-accent cursor-pointer"
          @click="store.selectTopic(null)"
        >
          <span>退出话题</span>
          <X class="size-3" />
        </button>
      </div>

      <!-- 居中圆角搜索框（信息流与专栏频道显示） -->
      <form
        v-if="!isHubChannel"
        :class="{ 'hidden md:block': store.activeTopic }"
        class="relative min-w-0 flex-1 max-w-md"
        @submit.prevent="handleSearch"
      >
        <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
        <input
          v-model="store.searchQuery"
          type="search"
          placeholder="搜索广场"
          data-testid="plaza-top-search-input"
          class="h-9 w-full rounded-[var(--radius-full)] border border-hairline bg-well pl-9 pr-4 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          @search="handleSearch"
        />
      </form>

      <div class="flex shrink-0 items-center gap-[var(--space-1)]">
        <template v-if="isHubChannel">
          <AppButton size="sm" @click="emit('openStudio')">
            <PenTool class="size-4" aria-hidden="true" />
            <span>打开设计工坊</span>
          </AppButton>
        </template>
        <template v-else>
          <AppButton size="sm" data-testid="open-composer-btn" @click="openComposer">
            <PenSquare class="size-4" />
            <span>发帖</span>
          </AppButton>
          <AppButton
            variant="ghost"
            size="sm"
            aria-label="刷新动态流"
            :disabled="store.loadingFeed"
            data-testid="plaza-refresh-btn"
            @click="ptrRef?.triggerRefresh()"
          >
            <RefreshCw class="size-4" />
          </AppButton>
        </template>
      </div>
    </div>

    <!-- 移动端热门话题快捷筛选（仅在广场流展示，不再堆叠冗余的 8 频道条） -->
    <div
      v-if="!isHubChannel && store.topics.length && store.channel !== 'columns' && store.channel !== 'featured'"
      class="flex md:hidden shrink-0 items-center gap-1.5 overflow-x-auto border-b border-hairline bg-surface px-3 py-1.5"
    >
      <button
        v-for="t in store.topics.slice(0, 6)"
        :key="t.id"
        type="button"
        class="inline-flex shrink-0 items-center gap-0.5 rounded-[var(--radius-full)] border px-2.5 py-0.5 text-[length:var(--text-xs)] transition-colors cursor-pointer"
        :class="
          store.activeTopic === t.name
            ? 'border-accent bg-accent-soft text-accent font-medium'
            : 'border-hairline bg-well text-ink-2 hover:text-ink-1'
        "
        @click="store.selectTopic(t.name)"
      >
        <Hash class="size-3" />
        <span>{{ t.name }}</span>
      </button>
    </div>

    <!-- P5/P6 贴吧双栏主体：中间信息流（支持下拉刷新与骨架屏） + 右侧热门榜单栏 -->
    <PullToRefreshContainer
      ref="ptrRef"
      :threshold="70"
      :disabled="store.channel === 'columns' || isHubChannel"
      :on-refresh="handlePullRefresh"
      content-class="mobile-dock-scroll p-[var(--space-2)] md:p-[var(--space-3)]"
    >
      <div class="mx-auto flex max-w-6xl items-start gap-[var(--space-3)]">
        <!-- 中间信息流 -->
        <div class="min-w-0 flex-1 space-y-[var(--space-2)]">
          <nav v-if="store.channel === 'featured'" aria-label="精华二级板块" class="flex flex-wrap items-center gap-2 pb-1">
            <button v-for="section in [{ id: null, name: '全部' }, ...store.featuredSections]" :key="section.id ?? 'all'"
              type="button" :aria-pressed="store.featuredSectionId === section.id"
              class="shrink-0 rounded-[var(--radius-full)] px-3 py-1.5 text-sm font-medium"
              :class="store.featuredSectionId === section.id ? 'bg-accent-soft text-accent' : 'bg-well text-ink-2 hover:text-ink-1'"
              @click="store.selectFeaturedSection(section.id)">
              {{ section.name }}
            </button>
          </nav>
          <!-- 排序与视图密度胶囊条 -->
          <div
            v-if="store.channel !== 'columns' && !isHubChannel"
            class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-hairline bg-surface px-[var(--space-2)] py-1.5 shadow-sm whitespace-nowrap"
          >
            <SlidingSegmentedTabs
              :model-value="store.sort"
              :items="sortTabs"
              size="sm"
              aria-label="切换广场排序"
              @update:model-value="handleSortSelect"
            >
              <template #icon="{ item }">
                <Sparkles v-if="item.key === 'latest'" class="size-3.5" aria-hidden="true" />
                <Flame v-else class="size-3.5" aria-hidden="true" />
              </template>
            </SlidingSegmentedTabs>
            <div class="flex items-center gap-2.5">
              <span class="hidden sm:inline text-[length:var(--text-xs)] text-ink-3">
                <NumberTicker :value="store.posts.length" suffix=" 条讨论" />
              </span>
              <ViewModeMorphToggle
                :model-value="feedViewMode"
                cards-label="动态流"
                list-label="紧凑"
                aria-label="切换广场视图密度"
                @update:model-value="handleFeedViewModeChange"
              />
            </div>
          </div>

          <div
            v-if="store.feedError && store.posts.length > 0"
            class="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
          >
            <span class="min-w-0 flex-1">{{ store.feedError }}</span>
            <AppButton variant="ghost" size="sm" data-testid="plaza-inline-retry-btn" @click="ptrRef?.triggerRefresh()">
              重试
            </AppButton>
          </div>

          <!-- 管理操作反馈条（如置顶上限提示） -->
          <div
            v-if="modNotice"
            class="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-[var(--space-2)] py-1.5 text-[length:var(--text-xs)] text-accent"
            data-testid="plaza-mod-notice"
          >
            <span>{{ modNotice }}</span>
            <button type="button" class="cursor-pointer hover:opacity-80" aria-label="关闭提示" @click="modNotice = ''">
              <X class="size-3.5" />
            </button>
          </div>

          <!-- 新互动居中胶囊 -->
          <div v-if="notifications.spaceUnread > 0" class="flex justify-center">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border border-accent bg-accent-soft px-[var(--space-2)] py-1 text-[length:var(--text-xs)] font-medium text-accent shadow-sm hover:opacity-90 cursor-pointer"
              data-testid="plaza-new-interactions-pill"
              @click="handleOpenSpaceUpdates"
            >
              <Bell class="size-3.5" />
              <span>{{ notifications.spaceUnread }} 条新互动 · 点击查看</span>
            </button>
          </div>

          <div
            v-if="showSpaceUpdates"
            class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] shadow-sm space-y-[var(--space-1)]"
            data-testid="plaza-interactions-panel"
          >
            <div class="flex items-center justify-between text-[length:var(--text-xs)] text-ink-2">
              <span class="font-semibold text-ink-1">最新广场互动</span>
              <button type="button" class="text-ink-3 hover:text-ink-1 cursor-pointer" @click="showSpaceUpdates = false">
                收起
              </button>
            </div>
            <p v-if="!spaceUpdateItems.length" class="m-0 text-[length:var(--text-xs)] text-ink-3">
              已标记所有广场互动为已读
            </p>
            <div v-else class="space-y-1">
              <div
                v-for="item in spaceUpdateItems"
                :key="item.id"
                class="flex items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] bg-canvas px-[var(--space-1)] py-1 text-[length:var(--text-xs)]"
              >
                <AppAvatar
                  size="sm"
                  :src="item.actorHasAvatar ? `/api/platform/avatar/${item.actorUid}` : null"
                  :has-image="item.actorHasAvatar"
                  :name="item.actorNickname"
                />
                <span class="font-medium text-ink-1">{{ item.actorNickname }}</span>
                <span class="text-ink-2">{{ spaceKindText(item.kind) }}</span>
                <span v-if="item.snippet" class="ml-auto max-w-44 truncate text-ink-3">{{ item.snippet }}</span>
              </div>
            </div>
          </div>

          <!-- 每日一题轻量化条幅（默认全站广场顶部展示） -->
          <section
            v-if="store.channel === 'blog' && !store.activeTopic && dailyPrompt"
            class="rounded-[var(--radius-md)] border border-hairline bg-surface px-3 py-2 text-[length:var(--text-xs)]"
            data-testid="plaza-daily-banner"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex min-w-0 items-center gap-2">
                <span class="shrink-0 rounded-[var(--radius-sm)] bg-accent-soft px-1.5 py-0.5 font-semibold text-accent">
                  今日一题
                </span>
                <span class="truncate font-medium text-ink-1">{{ dailyPrompt }}</span>
              </div>
              <div class="flex shrink-0 items-center gap-2">
                <span v-if="dailyNotice" class="font-medium text-[var(--profile-jade)]">{{ dailyNotice }}</span>
                <button
                  type="button"
                  class="cursor-pointer rounded-[var(--radius-sm)] border border-hairline bg-canvas px-2 py-0.5 font-medium text-ink-1 hover:border-accent hover:text-accent"
                  @click="dailyExpanded = !dailyExpanded"
                >
                  {{ dailyExpanded ? '收起速答' : '速答 (+10 XP)' }}
                </button>
                <button
                  type="button"
                  class="cursor-pointer text-accent hover:underline"
                  @click="store.selectChannel('interact')"
                >
                  看大家答案 →
                </button>
              </div>
            </div>
            <form v-if="dailyExpanded" class="mt-2 flex items-center gap-2" @submit.prevent="submitDailyQuickReply">
              <input
                v-model="dailyDraft"
                type="text"
                maxlength="500"
                placeholder="用一句话写下你的思路，每日首次参与可获 +10 XP..."
                class="h-8 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-hairline bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
              />
              <AppButton type="submit" size="sm" :disabled="dailyBusy || !dailyDraft.trim()">
                <Send class="size-3.5" />
                <span>提交</span>
              </AppButton>
            </form>
          </section>

          <!-- 内联创作空间（设计库 / 草稿箱 / 每日一题与互动） -->
          <CommunityHub v-if="isHubChannel" inline :initial-tab="hubTabForChannel" />

          <!-- 作者专栏列表 / 详情 -->
          <ColumnsView v-else-if="store.channel === 'columns'" @open-post="handleFocusSinglePost" />

          <!-- 广场动态流：首屏骨架屏 -> 淡出切换真实内容 / 错误重试 / 空状态 -->
          <template v-else>
            <Transition name="feed-fade" mode="out-in">
              <FeedSkeletonList
                v-if="(store.loadingFeed || !store.hasLoadedFeed) && !store.posts.length && !store.feedError"
                key="plaza-skeleton"
                variant="plaza"
                :count="3"
              />

              <div
                v-else-if="store.feedError && !store.posts.length"
                key="plaza-error"
                class="rounded-[var(--radius-md)] border border-accent bg-surface p-[var(--space-4)] text-center space-y-[var(--space-2)]"
                data-testid="plaza-error-state"
              >
                <p class="m-0 text-[length:var(--text-sm)] text-accent">{{ store.feedError }}</p>
                <AppButton size="sm" data-testid="plaza-retry-btn" @click="store.loadFeed()">重试</AppButton>
              </div>

              <div
                v-else-if="!store.posts.length"
                key="plaza-empty"
                class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center space-y-[var(--space-2)]"
                data-testid="plaza-empty-state"
              >
                <p class="m-0 text-[length:var(--text-sm)] text-ink-3">
                  {{ store.searchQuery ? '没有找到匹配的帖子' : '这里还没有动态，来发第一条吧。' }}
                </p>
                <AppButton v-if="!store.searchQuery" size="sm" @click="openComposer">立即发帖</AppButton>
              </div>

              <div ref="feedListRef" v-else key="plaza-list" class="space-y-[var(--space-2)]">
                <PlazaPostCard
                  v-for="post in store.sortedPosts"
                  :key="post.id"
                  :data-morph-id="`post-${post.id}`"
                  :post="post"
                  :compact="feedViewMode === 'list'"
                  :topics="store.topicsByPost[String(post.id)]"
                  :repost-count="store.repostCountByPost[String(post.id)]"
                  :repost-source="store.repostSourceByPost[String(post.id)]"
                  :reported="store.reportedSet.has(post.id)"
                  :pinned="store.postFlagsByPost[String(post.id)]?.pinned"
                  :featured="store.postFlagsByPost[String(post.id)]?.featured"
                  @select-topic="store.selectTopic($event)"
                  @open-column="handleOpenColumn"
                  @repost="handleOpenRepost"
                  @report="handleOpenReport"
                  @preview-image="openLightbox"
                  @toggle-pin="handleTogglePinPost"
                  @mod-delete="handleModDeletePost"
                />

                <div v-if="store.hasMore" class="flex justify-center py-[var(--space-2)]">
                  <AppButton
                    variant="secondary"
                    :loading="store.loadingMore"
                    data-testid="plaza-load-more-btn"
                    @click="store.loadMoreFeed()"
                  >
                    加载更多动态
                  </AppButton>
                </div>
              </div>
            </Transition>
          </template>
        </div>

        <!-- 宽屏右侧栏：创作快捷坞 + 热门话题榜 + 精选专栏榜（指针追光卡片） -->
        <aside
          v-if="!isHubChannel && store.channel !== 'columns'"
          class="hidden xl:flex w-72 shrink-0 flex-col gap-[var(--space-2)]"
          data-testid="plaza-right-rail"
        >
          <MagneticSpotlightCard padding="sm">
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <h3 class="m-0 text-[length:var(--text-sm)] font-bold text-ink-1">创作快捷坞</h3>
                <span class="text-[11px] text-ink-3">DIY 工具</span>
              </div>
              <DockActionBar :items="quickDockItems" @trigger="handleDockTrigger" />
            </div>
          </MagneticSpotlightCard>

          <MagneticSpotlightCard padding="sm">
            <div class="space-y-[var(--space-1)]">
              <div class="flex items-center justify-between">
                <h3 class="m-0 text-[length:var(--text-sm)] font-bold text-ink-1">热门话题榜</h3>
                <button
                  v-if="store.activeTopic"
                  type="button"
                  class="text-[length:var(--text-xs)] text-accent hover:underline cursor-pointer"
                  @click="store.selectTopic(null)"
                >
                  查看全部
                </button>
              </div>
              <p v-if="!store.topics.length" class="m-0 py-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3">
                带 #话题# 发帖就能上榜
              </p>
              <ol v-else class="m-0 list-none p-0 space-y-1">
                <li v-for="(topic, idx) in store.topics.slice(0, 8)" :key="topic.id">
                  <button
                    type="button"
                    class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-1.5 py-1 text-left text-[length:var(--text-sm)] transition-colors hover:bg-subtle cursor-pointer"
                    :class="store.activeTopic === topic.name ? 'bg-accent-soft text-accent font-medium' : 'text-ink-1'"
                    @click="store.selectTopic(topic.name)"
                  >
                    <span class="flex min-w-0 items-center gap-2">
                      <span
                        class="flex size-5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[11px] font-bold font-[family-name:var(--font-mono)]"
                        :class="idx < 3 ? 'bg-accent-soft text-accent' : 'bg-well text-ink-3'"
                      >
                        {{ idx + 1 }}
                      </span>
                      <span class="truncate">#{{ topic.name }}#</span>
                    </span>
                    <span class="shrink-0 text-[length:var(--text-xs)] text-ink-3 tabular-nums">
                      {{ topic.postCount }} 帖
                    </span>
                  </button>
                </li>
              </ol>
            </div>
          </MagneticSpotlightCard>

          <MagneticSpotlightCard padding="sm">
            <div class="space-y-[var(--space-1)]">
              <div class="flex items-center justify-between">
                <h3 class="m-0 text-[length:var(--text-sm)] font-bold text-ink-1">精选专栏榜</h3>
                <button
                  type="button"
                  class="text-[length:var(--text-xs)] text-accent hover:underline cursor-pointer"
                  @click="store.selectChannel('columns')"
                >
                  全部专栏
                </button>
              </div>
              <p v-if="!rankedColumns.length" class="m-0 py-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3">
                暂无作者专栏
              </p>
              <ol v-else class="m-0 list-none p-0 space-y-1.5">
                <li v-for="(col, idx) in rankedColumns" :key="col.id">
                  <button
                    type="button"
                    class="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-1.5 py-1 text-left transition-colors hover:bg-subtle cursor-pointer"
                    @click="handleOpenColumn(col.id)"
                  >
                    <span
                      class="flex size-5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[11px] font-bold font-[family-name:var(--font-mono)]"
                      :class="idx < 3 ? 'bg-accent-soft text-accent' : 'bg-well text-ink-3'"
                    >
                      {{ idx + 1 }}
                    </span>
                    <div class="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-line bg-canvas">
                      <AppMediaImage
                        v-if="col.hasCover"
                        :src="`/api/columns/cover?id=${col.id}`"
                        :alt="col.title"
                        img-class="size-full object-cover"
                      />
                      <BookOpen v-else class="size-4 text-ink-3" />
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="truncate text-[length:var(--text-xs)] font-semibold text-ink-1">
                        {{ col.title }}
                      </div>
                      <div class="truncate text-[11px] text-ink-3">
                        {{ col.nickname }} · {{ col.articleCount }} 篇 · {{ col.totalLikes }} 赞
                      </div>
                    </div>
                  </button>
                </li>
              </ol>
            </div>
          </MagneticSpotlightCard>
        </aside>
      </div>
    </PullToRefreshContainer>

    <!-- 发帖 / 转发 / 举报弹窗 & 原生图片灯箱 -->
    <PostComposerDialog
      v-model:open="composerOpen"
      :my-columns="store.myColumns"
      :hot-topics="store.topics"
      :on-publish="store.publishPost"
    />
    <RepostDialog
      v-model:open="repostOpen"
      :source-post="repostSource"
      :on-repost="store.repost"
    />
    <ReportDialog
      v-model:open="reportOpen"
      :target="reportTarget"
      :on-report="store.report"
    />
  </div>
</template>

<style scoped>
.feed-fade-enter-active,
.feed-fade-leave-active {
  transition: opacity 180ms ease;
}

.feed-fade-enter-from,
.feed-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .feed-fade-enter-active,
  .feed-fade-leave-active {
    transition-duration: 0.01ms !important;
  }
}
</style>
