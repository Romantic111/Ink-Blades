import { defineStore } from 'pinia';
import { ref } from 'vue';
import { platformApi } from '@/api/client';
import type {
  FeedComment,
  FeedPost,
  MomentsFriendSummary,
} from '@/api/schemas';
import { useAuthStore } from './auth';

export type MomentsFilterMode = 'all' | 'mine' | 'friend';

export const useMomentsStore = defineStore('moments', () => {
  const posts = ref<FeedPost[]>([]);
  const hasMore = ref(false);
  const filterMode = ref<MomentsFilterMode>('all');
  const selectedFriendUid = ref<number | null>(null);
  const searchQuery = ref('');

  const friendCount = ref(0);
  const myMomentsCount = ref(0);
  const friendSummaries = ref<MomentsFriendSummary[]>([]);

  const commentsByPost = ref<Record<number, FeedComment[]>>({});
  const commentsHasMore = ref<Record<number, boolean>>({});
  const loadingComments = ref<Record<number, boolean>>({});

  const loading = ref(false);
  const loadingMore = ref(false);
  const loadingSummary = ref(false);
  const publishing = ref(false);
  const hasLoadedTimeline = ref(false);
  const error = ref('');

  async function loadSummary(): Promise<void> {
    loadingSummary.value = true;
    try {
      const res = await platformApi.getMomentsSummary();
      friendCount.value = res.friendCount;
      myMomentsCount.value = res.myMomentsCount;
      friendSummaries.value = res.friends;
    } finally {
      loadingSummary.value = false;
    }
  }

  function resolveAuthorFilter(): number | undefined {
    const auth = useAuthStore();
    if (filterMode.value === 'mine') {
      return auth.user?.uid;
    }
    if (filterMode.value === 'friend' && selectedFriendUid.value !== null) {
      return selectedFriendUid.value;
    }
    return undefined;
  }

  let timelineRequest = 0;

  async function loadTimeline(): Promise<{ ok: boolean; updatedCount: number }> {
    const request = ++timelineRequest;
    const prevSignatures = new Map(
      posts.value.map((p) => [p.id, `${p.likes}:${p.comments}:${p.body.length}`])
    );
    loading.value = true;
    error.value = '';
    try {
      const res = await platformApi.getMomentsTimeline({
        author: resolveAuthorFilter(),
        q: searchQuery.value.trim() || undefined,
      });
      if (request !== timelineRequest) return { ok: false, updatedCount: 0 };
      posts.value = res.posts;
      hasMore.value = res.hasMore;
      hasLoadedTimeline.value = true;
      const updatedCount =
        prevSignatures.size === 0
          ? res.posts.length
          : res.posts.filter((p) => prevSignatures.get(p.id) !== `${p.likes}:${p.comments}:${p.body.length}`).length;
      return { ok: true, updatedCount };
    } catch (err) {
      if (request !== timelineRequest) return { ok: false, updatedCount: 0 };
      hasLoadedTimeline.value = true;
      error.value = err instanceof Error ? err.message : '加载朋友圈失败。';
      return { ok: false, updatedCount: 0 };
    } finally {
      if (request === timelineRequest) loading.value = false;
    }
  }

  async function loadMore(): Promise<void> {
    if (!hasMore.value || loadingMore.value || !posts.value.length) return;
    const request = timelineRequest;
    loadingMore.value = true;
    try {
      const before = posts.value.at(-1)?.id;
      const res = await platformApi.getMomentsTimeline({
        author: resolveAuthorFilter(),
        q: searchQuery.value.trim() || undefined,
        before,
      });
      if (request !== timelineRequest) return;
      const seen = new Set(posts.value.map((p) => p.id));
      posts.value = [...posts.value, ...res.posts.filter((p) => !seen.has(p.id))];
      hasMore.value = res.hasMore;
    } finally {
      loadingMore.value = false;
    }
  }

  async function selectFilter(mode: MomentsFilterMode, friendUid?: number): Promise<void> {
    filterMode.value = mode;
    selectedFriendUid.value = mode === 'friend' && friendUid !== undefined ? friendUid : null;
    await loadTimeline();
  }

  async function publishMoment(payload: { body: string; images: string[] }): Promise<number> {
    publishing.value = true;
    try {
      const res = await platformApi.createFeedPost({
        scope: 'friends',
        body: payload.body,
        images: payload.images,
      });
      await Promise.all([loadTimeline(), loadSummary()]);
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

  async function deleteMoment(postId: number): Promise<void> {
    await platformApi.removeFeedItem(postId);
    posts.value = posts.value.filter((p) => p.id !== postId);
    await loadSummary();
  }

  async function loadComments(postId: number, more = false): Promise<void> {
    loadingComments.value = { ...loadingComments.value, [postId]: true };
    try {
      const existing = commentsByPost.value[postId] ?? [];
      const before = more ? existing.at(-1)?.id : undefined;
      const res = await platformApi.getComments(postId, before);
      if (more) {
        const seen = new Set(existing.map((c) => c.id));
        commentsByPost.value = {
          ...commentsByPost.value,
          [postId]: [...existing, ...res.comments.filter((c) => !seen.has(c.id))],
        };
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

  function reset(): void {
    ++timelineRequest;
    loading.value = false;
    posts.value = [];
    hasMore.value = false;
    filterMode.value = 'all';
    selectedFriendUid.value = null;
    searchQuery.value = '';
    friendCount.value = 0;
    myMomentsCount.value = 0;
    friendSummaries.value = [];
    commentsByPost.value = {};
    commentsHasMore.value = {};
    hasLoadedTimeline.value = false;
    error.value = '';
  }

  return {
    posts,
    hasMore,
    filterMode,
    selectedFriendUid,
    searchQuery,
    friendCount,
    myMomentsCount,
    friendSummaries,
    commentsByPost,
    commentsHasMore,
    loadingComments,
    loading,
    loadingMore,
    loadingSummary,
    publishing,
    hasLoadedTimeline,
    error,
    loadSummary,
    loadTimeline,
    loadMore,
    selectFilter,
    publishMoment,
    toggleLike,
    deleteMoment,
    loadComments,
    addComment,
    deleteComment,
    reset,
  };
});
