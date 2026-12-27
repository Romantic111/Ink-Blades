import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { platformApi } from '@/api/client';
import { readSyncPref, savePref } from '@/utils/viewPrefs';
import type {
  ColumnArticle,
  ColumnItem,
  FeedComment,
  FeedPost,
  FeaturedSection,
  PlazaMetaResponse,
  PlazaPostDiyMeta,
  PlazaPostFlag,
  PlazaRepostSource,
  PlazaTopic,
  StrengthStance,
} from '@/api/schemas';

export type PlazaChannel =
  | 'blog'
  | 'featured'
  | 'following'
  | 'bookmarks'
  | 'columns'
  | 'library'
  | 'drafts'
  | 'interact';
export type PlazaSort = 'latest' | 'hot';
type FeedApiScope = 'blog' | 'featured' | 'following' | 'bookmarks';

const HUB_CHANNEL_SET = new Set<PlazaChannel>(['library', 'drafts', 'interact']);

function toFeedScope(ch: PlazaChannel): FeedApiScope {
  if (ch === 'featured' || ch === 'following' || ch === 'bookmarks') return ch;
  return 'blog';
}

const PLAZA_CHANNEL_KEY = 'ink-blades-plaza-channel';
const PLAZA_CHANNEL_OPTIONS = [
  'blog',
  'featured',
  'following',
  'bookmarks',
  'columns',
  'library',
  'drafts',
  'interact',
] as const;
const PLAZA_SORT_KEY = 'ink-blades-plaza-sort';
const PLAZA_SORT_OPTIONS = ['latest', 'hot'] as const;

export const usePlazaStore = defineStore('plaza', () => {
  const channel = ref<PlazaChannel>(readSyncPref(PLAZA_CHANNEL_KEY, PLAZA_CHANNEL_OPTIONS, 'blog'));
  const sort = ref<PlazaSort>(readSyncPref(PLAZA_SORT_KEY, PLAZA_SORT_OPTIONS, 'latest'));
  const searchQuery = ref('');
  const activeTopic = ref<string | null>(null);
  const columnsScope = ref<'all' | 'mine'>('all');
  const featuredSections = ref<FeaturedSection[]>([]);
  const featuredSectionId = ref<number | null>(null);
  let feedRequest = 0;
  let columnRequest = 0;

  const posts = ref<FeedPost[]>([]);
  const hasMore = ref(false);
  const topics = ref<PlazaTopic[]>([]);
  const topicsByPost = ref<Record<string, string[]>>({});
  const repostCountByPost = ref<Record<string, number>>({});
  const repostSourceByPost = ref<Record<string, PlazaRepostSource>>({});
  const reportedPostIds = ref<number[]>([]);
  const postFlagsByPost = ref<Record<string, PlazaPostFlag>>({});
  const diyMetaByPost = ref<Record<string, PlazaPostDiyMeta>>({});

  const columns = ref<ColumnItem[]>([]);
  const myColumns = ref<ColumnItem[]>([]);
  const activeColumnDetail = ref<ColumnItem | null>(null);
  const activeColumnArticles = ref<ColumnArticle[]>([]);

  const commentsByPost = ref<Record<number, FeedComment[]>>({});
  const commentsHasMore = ref<Record<number, boolean>>({});
  const loadingComments = ref<Record<number, boolean>>({});

  const loadingFeed = ref(false);
  const loadingMore = ref(false);
  const loadingTopics = ref(false);
  const loadingColumns = ref(false);
  const loadingColumnDetail = ref(false);
  const publishing = ref(false);
  const hasLoadedFeed = ref(false);
  const feedError = ref('');

  const reportedSet = computed(() => new Set(reportedPostIds.value));
  const sortedPosts = computed(() => {
    const flags = postFlagsByPost.value;
    return [...posts.value].sort((a, b) => {
      const pa = flags[String(a.id)]?.pinned ? 1 : 0;
      const pb = flags[String(b.id)]?.pinned ? 1 : 0;
      return pb - pa;
    });
  });

  function mergeMeta(meta: PlazaMetaResponse): void {
    topicsByPost.value = { ...topicsByPost.value, ...meta.topicsByPost };
    repostCountByPost.value = { ...repostCountByPost.value, ...meta.repostCountByPost };
    repostSourceByPost.value = { ...repostSourceByPost.value, ...meta.repostSourceByPost };
    if (meta.postFlagsByPost) {
      postFlagsByPost.value = { ...postFlagsByPost.value, ...meta.postFlagsByPost };
    }
    const mergedReported = new Set([...reportedPostIds.value, ...meta.reportedPostIds]);
    reportedPostIds.value = [...mergedReported];
  }

  async function enrichPostsMeta(targetPosts: FeedPost[]): Promise<void> {
    if (!targetPosts.length) return;
    const ids = targetPosts.map((p) => p.id);
    const chunks: number[][] = [];
    for (let i = 0; i < ids.length; i += 50) {
      chunks.push(ids.slice(i, i + 50));
    }
    const [metaResults, diyResults] = await Promise.all([
      Promise.all(chunks.map((chunk) => platformApi.getPlazaMeta(chunk))),
      Promise.all(chunks.map((chunk) => platformApi.getPlazaDiyMeta(chunk).catch(() => null))),
    ]);
    for (const meta of metaResults) {
      mergeMeta(meta);
    }
    const nextDiy = { ...diyMetaByPost.value };
    for (const diy of diyResults) {
      if (diy?.byPost) {
        Object.assign(nextDiy, diy.byPost);
      }
    }
    diyMetaByPost.value = nextDiy;
  }

  function ensureDiyMeta(postId: number): PlazaPostDiyMeta {
    const key = String(postId);
    if (!diyMetaByPost.value[key]) {
      diyMetaByPost.value = {
        ...diyMetaByPost.value,
        [key]: {
          strength: { weak: 0, balanced: 0, strong: 0, op: 0, total: 0, viewerStance: null },
          skillNotes: [],
        },
      };
    }
    return diyMetaByPost.value[key];
  }

  async function voteStrength(postId: number, stance: StrengthStance): Promise<void> {
    const current = ensureDiyMeta(postId).strength.viewerStance;
    const nextStance = current === stance ? '' : stance;
    const res = await platformApi.votePostStrength({ postId, stance: nextStance });
    const prev = ensureDiyMeta(postId);
    diyMetaByPost.value = {
      ...diyMetaByPost.value,
      [String(postId)]: {
        ...prev,
        strength: res.strength,
      },
    };
  }

  async function addSkillNote(payload: {
    postId: number;
    skillIndex: number;
    skillName: string;
    body: string;
  }): Promise<void> {
    const res = await platformApi.addPostSkillNote(payload);
    const prev = ensureDiyMeta(payload.postId);
    diyMetaByPost.value = {
      ...diyMetaByPost.value,
      [String(payload.postId)]: {
        ...prev,
        skillNotes: [...prev.skillNotes, res.note],
      },
    };
  }

  async function adoptSkillNote(postId: number, noteId: number): Promise<{ xpAwarded: number; medalGranted: boolean }> {
    const res = await platformApi.adoptPostSkillNote(noteId);
    const prev = ensureDiyMeta(postId);
    diyMetaByPost.value = {
      ...diyMetaByPost.value,
      [String(postId)]: {
        ...prev,
        skillNotes: prev.skillNotes.map((n) => (n.id === noteId ? { ...n, adopted: true } : n)),
      },
    };
    return { xpAwarded: res.xpAwarded, medalGranted: res.medalGranted };
  }

  async function deleteSkillNote(postId: number, noteId: number): Promise<void> {
    await platformApi.deletePostSkillNote(noteId);
    const prev = ensureDiyMeta(postId);
    diyMetaByPost.value = {
      ...diyMetaByPost.value,
      [String(postId)]: {
        ...prev,
        skillNotes: prev.skillNotes.filter((n) => n.id !== noteId),
      },
    };
  }

  async function loadTopics(): Promise<void> {
    loadingTopics.value = true;
    try {
      const res = await platformApi.getPlazaTopics();
      topics.value = res.topics;
    } finally {
      loadingTopics.value = false;
    }
  }

  async function loadColumns(): Promise<void> {
    loadingColumns.value = true;
    feedError.value = '';
    try {
      const [allRes, mineRes] = await Promise.all([
        platformApi.getColumns({
          mine: columnsScope.value === 'mine',
          q: searchQuery.value.trim() || undefined,
        }),
        platformApi.getColumns({ mine: true }),
      ]);
      columns.value = allRes.columns;
      myColumns.value = mineRes.columns;
    } catch (error) {
      feedError.value = error instanceof Error ? error.message : '加载专栏列表失败。';
    } finally {
      loadingColumns.value = false;
    }
  }

  async function loadMyColumns(): Promise<void> {
    try {
      const res = await platformApi.getColumns({ mine: true });
      myColumns.value = res.columns;
    } catch {
      // 未登录或网络波动时忽略
    }
  }

  async function loadColumnDetail(columnId: number): Promise<void> {
    const request = ++columnRequest;
    loadingColumnDetail.value = true;
    feedError.value = '';
    try {
      const res = await platformApi.getColumnDetail(columnId);
      if (request !== columnRequest) return;
      activeColumnDetail.value = res.column;
      activeColumnArticles.value = res.articles;
    } catch (error) {
      if (request === columnRequest) feedError.value = error instanceof Error ? error.message : '加载专栏详情失败。';
    } finally {
      if (request === columnRequest) loadingColumnDetail.value = false;
    }
  }

  function closeColumnDetail(): void {
    ++columnRequest;
    loadingColumnDetail.value = false;
    activeColumnDetail.value = null;
    activeColumnArticles.value = [];
  }

  // 搜索定位与普通列表共用请求序号，避免旧响应覆盖搜索结果。
  async function showSearchPost(id: number): Promise<void> {
    const request = ++feedRequest;
    loadingFeed.value = true;
    feedError.value = '';
    posts.value = [];
    hasMore.value = false;
    try {
      const { post } = await platformApi.getFeedPost(id);
      if (request !== feedRequest) return;
      posts.value = [post];
      await enrichPostsMeta([post]);
    } catch (error) {
      if (request === feedRequest) feedError.value = error instanceof Error ? error.message : '加载动态失败。';
    } finally {
      if (request === feedRequest) {
        loadingFeed.value = false;
        hasLoadedFeed.value = true;
      }
    }
  }

  async function loadFeed(): Promise<{ ok: boolean; updatedCount: number }> {
    const request = ++feedRequest;
    if (HUB_CHANNEL_SET.has(channel.value) && !activeTopic.value) {
      loadingFeed.value = false;
      hasLoadedFeed.value = true;
      feedError.value = '';
      return { ok: true, updatedCount: 0 };
    }
    if (channel.value === 'columns') {
      loadingFeed.value = false;
      await loadColumns();
      hasLoadedFeed.value = true;
      return { ok: !feedError.value, updatedCount: columns.value.length };
    }
    const prevSignatures = new Map(
      posts.value.map((p) => [p.id, `${p.likes}:${p.comments}:${p.body.length}`])
    );
    loadingFeed.value = true;
    feedError.value = '';
    try {
      const res = activeTopic.value
        ? await platformApi.getPlazaTopicPosts({
            topic: activeTopic.value,
            sort: sort.value,
          })
        : await platformApi.getFeed({
            scope: toFeedScope(channel.value),
            sectionId: channel.value === 'featured' ? featuredSectionId.value ?? undefined : undefined,
            sort: sort.value,
            q: searchQuery.value.trim() || undefined,
          });
      if (request !== feedRequest) return { ok: false, updatedCount: 0 };
      if ('sections' in res && channel.value === 'featured') featuredSections.value = res.sections;
      posts.value = res.posts;
      hasMore.value = res.hasMore;
      hasLoadedFeed.value = true;
      await enrichPostsMeta(res.posts);
      const updatedCount =
        prevSignatures.size === 0
          ? res.posts.length
          : res.posts.filter((p) => prevSignatures.get(p.id) !== `${p.likes}:${p.comments}:${p.body.length}`).length;
      return { ok: true, updatedCount };
    } catch (error) {
      if (request !== feedRequest) return { ok: false, updatedCount: 0 };
      hasLoadedFeed.value = true;
      feedError.value = error instanceof Error ? error.message : '加载广场动态失败。';
      return { ok: false, updatedCount: 0 };
    } finally {
      if (request === feedRequest) loadingFeed.value = false;
    }
  }

  async function loadMoreFeed(): Promise<void> {
    if (channel.value === 'columns' || HUB_CHANNEL_SET.has(channel.value) || loadingFeed.value || !hasMore.value || loadingMore.value || !posts.value.length) {
      return;
    }
    loadingMore.value = true;
    const request = feedRequest;
    try {
      const before = sort.value === 'latest' ? posts.value.at(-1)?.id : undefined;
      const offset = sort.value === 'hot' ? posts.value.length : undefined;
      const res = activeTopic.value
        ? await platformApi.getPlazaTopicPosts({
            topic: activeTopic.value,
            sort: sort.value,
            before,
            offset,
          })
        : await platformApi.getFeed({
            scope: toFeedScope(channel.value),
            sectionId: channel.value === 'featured' ? featuredSectionId.value ?? undefined : undefined,
            sort: sort.value,
            q: searchQuery.value.trim() || undefined,
            before,
            offset,
          });
      if (request !== feedRequest) return;
      const existing = new Set(posts.value.map((p) => p.id));
      const added = res.posts.filter((p) => !existing.has(p.id));
      posts.value = [...posts.value, ...added];
      hasMore.value = res.hasMore;
      await enrichPostsMeta(added);
    } finally {
      loadingMore.value = false;
    }
  }

  async function selectChannel(next: PlazaChannel): Promise<void> {
    if (next !== channel.value) {
      posts.value = [];
      hasMore.value = false;
      featuredSectionId.value = null;
    }
    channel.value = next;
    savePref(PLAZA_CHANNEL_KEY, next);
    activeTopic.value = null;
    closeColumnDetail();
    await loadFeed();
  }

  async function selectFeaturedSection(id: number | null): Promise<void> {
    if (featuredSectionId.value === id) return;
    featuredSectionId.value = id;
    posts.value = [];
    hasMore.value = false;
    await loadFeed();
  }

  async function selectTopic(topicName: string | null): Promise<void> {
    channel.value = 'blog';
    closeColumnDetail();
    activeTopic.value = activeTopic.value === topicName ? null : topicName;
    await loadFeed();
  }

  async function setSort(next: PlazaSort): Promise<void> {
    if (sort.value === next) return;
    sort.value = next;
    savePref(PLAZA_SORT_KEY, next);
    await loadFeed();
  }

  async function publishPost(payload: {
    body: string;
    images: string[];
    topics: string[];
    columnId?: number | null;
  }): Promise<number> {
    publishing.value = true;
    try {
      const res = await platformApi.createFeedPost({
        scope: 'blog',
        body: payload.body,
        images: payload.images,
        ...(payload.columnId ? { columnId: payload.columnId } : {}),
      });
      if (payload.topics.length > 0 || /#[^#\s]{1,20}#/.test(payload.body)) {
        await platformApi.bindPlazaTopics(res.id, payload.topics).catch(() => {});
      }
      if (channel.value === 'columns') {
        channel.value = 'blog';
        closeColumnDetail();
      }
      await Promise.all([loadFeed(), loadTopics(), loadMyColumns()]);
      return res.id;
    } finally {
      publishing.value = false;
    }
  }

  async function toggleLike(post: FeedPost): Promise<void> {
    const nextLiked = !post.liked;
    const res = await platformApi.toggleFeedLike(post.id, nextLiked);
    post.liked = nextLiked;
    post.likes = res.likes;
  }

  async function toggleBookmark(post: FeedPost): Promise<void> {
    const nextBookmarked = !post.bookmarked;
    const res = await platformApi.toggleFeedBookmark(post.id, nextBookmarked);
    post.bookmarked = res.bookmarked;
    if (channel.value === 'bookmarks' && !res.bookmarked) {
      posts.value = posts.value.filter((p) => p.id !== post.id);
    }
  }

  async function toggleFollow(uid: number, currentFollowing: boolean): Promise<void> {
    const res = await platformApi.toggleFollow(uid, !currentFollowing);
    for (const p of posts.value) {
      if (p.uid === uid) p.following = res.following;
    }
    if (activeColumnDetail.value && activeColumnDetail.value.uid === uid) {
      activeColumnDetail.value = { ...activeColumnDetail.value, following: res.following };
    }
  }

  async function deletePost(postId: number): Promise<void> {
    await platformApi.removeFeedItem(postId);
    posts.value = posts.value.filter((p) => p.id !== postId);
    await loadTopics();
  }

  async function loadComments(postId: number, loadMore = false): Promise<void> {
    loadingComments.value = { ...loadingComments.value, [postId]: true };
    try {
      const existing = commentsByPost.value[postId] ?? [];
      const before = loadMore ? existing.at(-1)?.id : undefined;
      const res = await platformApi.getComments(postId, before);
      if (loadMore) {
        const seen = new Set(existing.map((c) => c.id));
        const merged = [...existing, ...res.comments.filter((c) => !seen.has(c.id))];
        commentsByPost.value = { ...commentsByPost.value, [postId]: merged };
      } else {
        commentsByPost.value = { ...commentsByPost.value, [postId]: res.comments };
      }
      commentsHasMore.value = { ...commentsHasMore.value, [postId]: res.hasMore };
    } finally {
      loadingComments.value = { ...loadingComments.value, [postId]: false };
    }
  }

  async function addComment(payload: {
    postId: number;
    body: string;
    image?: string;
    parentId?: number;
  }): Promise<void> {
    await platformApi.createComment({
      id: payload.postId,
      body: payload.body,
      ...(payload.image ? { image: payload.image } : {}),
      ...(payload.parentId ? { parentId: payload.parentId } : {}),
    });
    const post = posts.value.find((p) => p.id === payload.postId);
    if (post) post.comments += 1;
    await loadComments(payload.postId, false);
  }

  async function deleteComment(postId: number, commentId: number): Promise<void> {
    await platformApi.removeFeedItem(postId, commentId);
    const list = commentsByPost.value[postId] ?? [];
    commentsByPost.value = {
      ...commentsByPost.value,
      [postId]: list.filter((c) => c.id !== commentId),
    };
    const post = posts.value.find((p) => p.id === postId);
    if (post && post.comments > 0) post.comments -= 1;
  }

  async function repost(sourcePostId: number, comment: string): Promise<number> {
    const res = await platformApi.repostPlazaPost(sourcePostId, comment);
    repostCountByPost.value = {
      ...repostCountByPost.value,
      [String(sourcePostId)]: res.repostCount,
    };
    await Promise.all([loadFeed(), loadTopics()]);
    return res.id;
  }

  async function report(payload: {
    targetType: 'post' | 'comment';
    targetId: number;
    reason: string;
    detail?: string;
  }): Promise<void> {
    await platformApi.reportPlazaContent(payload);
    if (payload.targetType === 'post' && !reportedPostIds.value.includes(payload.targetId)) {
      reportedPostIds.value = [...reportedPostIds.value, payload.targetId];
    }
  }

  async function createColumn(payload: {
    title: string;
    description: string;
    cover?: string | null;
  }): Promise<number> {
    const res = await platformApi.createColumn(payload);
    await loadColumns();
    return res.id;
  }

  async function updateColumn(payload: {
    id: number;
    title: string;
    description: string;
    cover?: string | null;
  }): Promise<void> {
    await platformApi.updateColumn(payload);
    await loadColumns();
    if (activeColumnDetail.value?.id === payload.id) {
      await loadColumnDetail(payload.id);
    }
  }

  async function removeColumn(columnId: number): Promise<void> {
    await platformApi.removeColumn(columnId);
    if (activeColumnDetail.value?.id === columnId) {
      closeColumnDetail();
    }
    await loadColumns();
  }

  async function toggleColumnItem(
    columnId: number,
    postId: number,
    action: 'add' | 'remove'
  ): Promise<void> {
    await platformApi.updateColumnItem({ columnId, postId, action });
    if (activeColumnDetail.value?.id === columnId) {
      await loadColumnDetail(columnId);
    }
    await loadColumns();
  }

  function reset(): void {
    ++feedRequest;
    ++columnRequest;
    loadingFeed.value = false;
    loadingColumnDetail.value = false;
    channel.value = 'blog';
    sort.value = 'latest';
    searchQuery.value = '';
    activeTopic.value = null;
    posts.value = [];
    hasMore.value = false;
    topics.value = [];
    topicsByPost.value = {};
    repostCountByPost.value = {};
    repostSourceByPost.value = {};
    reportedPostIds.value = [];
    postFlagsByPost.value = {};
    diyMetaByPost.value = {};
    columns.value = [];
    myColumns.value = [];
    activeColumnDetail.value = null;
    activeColumnArticles.value = [];
    commentsByPost.value = {};
    hasLoadedFeed.value = false;
    feedError.value = '';
  }

  return {
    channel,
    featuredSections,
    featuredSectionId,
    selectFeaturedSection,
    sort,
    searchQuery,
    activeTopic,
    columnsScope,
    posts,
    sortedPosts,
    postFlagsByPost,
    diyMetaByPost,
    hasMore,
    topics,
    topicsByPost,
    repostCountByPost,
    repostSourceByPost,
    reportedSet,
    columns,
    myColumns,
    activeColumnDetail,
    activeColumnArticles,
    commentsByPost,
    commentsHasMore,
    loadingComments,
    loadingFeed,
    loadingMore,
    loadingTopics,
    loadingColumns,
    loadingColumnDetail,
    publishing,
    hasLoadedFeed,
    feedError,
    loadTopics,
    loadColumns,
    loadMyColumns,
    loadColumnDetail,
    closeColumnDetail,
    loadFeed,
    showSearchPost,
    loadMoreFeed,
    selectChannel,
    selectTopic,
    setSort,
    publishPost,
    toggleLike,
    toggleBookmark,
    toggleFollow,
    voteStrength,
    addSkillNote,
    adoptSkillNote,
    deleteSkillNote,
    deletePost,
    loadComments,
    addComment,
    deleteComment,
    repost,
    report,
    createColumn,
    updateColumn,
    removeColumn,
    toggleColumnItem,
    reset,
  };
});
