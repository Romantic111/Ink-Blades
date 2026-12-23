<script setup lang="ts">
/**
 * 移动端「动态」聚合分栏页（统一 MobileGroupList 规范）
 */
import { computed } from 'vue';
import {
  Award,
  Bookmark,
  BookOpen,
  Camera,
  Compass,
  PenSquare,
  Search,
  Users,
} from 'lucide-vue-next';
import MobileGroupList, { type MobileListRow } from './MobileGroupList.vue';
import type { PlazaChannel } from '@/stores/plaza';

const props = defineProps<{
  spaceUnread: number;
  hasUnreadMoments: boolean;
}>();

const emit = defineEmits<{
  openSearch: [];
  openPlaza: [channel: PlazaChannel];
  openMoments: [];
  openComposer: [];
}>();

const primaryRows = computed<MobileListRow[]>(() => [
  {
    key: 'blog',
    label: '公开广场',
    desc: '全站 DIY 武将讨论、评测与分享',
    icon: Compass,
    tone: 'soft',
    dot: props.spaceUnread > 0,
    hint: props.spaceUnread > 0 ? '新互动' : undefined,
    testId: 'mobile-dynamics-plaza',
  },
  {
    key: 'moments',
    label: '朋友圈',
    desc: '仅双向好友可见的日常与创作瞬间',
    icon: Camera,
    tone: 'soft',
    dot: props.hasUnreadMoments,
    hint: props.hasUnreadMoments ? '新发表' : undefined,
    testId: 'mobile-dynamics-moments',
  },
  {
    key: 'featured',
    label: '精华专区',
    desc: '精选高质量 DIY 武将与深度攻略',
    icon: Award,
    tone: 'soft',
    testId: 'mobile-dynamics-featured',
  },
]);

const collectionRows: MobileListRow[] = [
  {
    key: 'following',
    label: '关注动态',
    desc: '已关注设计师的最新帖子',
    icon: Users,
    tone: 'subtle',
    testId: 'mobile-dynamics-following',
  },
  {
    key: 'columns',
    label: '作者专栏',
    desc: '连载企划与长篇武将合集',
    icon: BookOpen,
    tone: 'subtle',
    testId: 'mobile-dynamics-columns',
  },
  {
    key: 'bookmarks',
    label: '我的收藏',
    desc: '收藏的帖子与灵感参考',
    icon: Bookmark,
    tone: 'subtle',
    testId: 'mobile-dynamics-bookmarks',
  },
];

const composeRows: MobileListRow[] = [
  {
    key: 'compose',
    label: '发布广场动态',
    desc: '分享武将设计、配图或发起讨论',
    icon: PenSquare,
    tone: 'solid',
    accentLabel: true,
    testId: 'mobile-dynamics-compose',
  },
];

function handleSelect(key: string): void {
  if (key === 'moments') emit('openMoments');
  else if (key === 'compose') emit('openComposer');
  else emit('openPlaza', key as PlazaChannel);
}
</script>

<template>
  <div
    class="mobile-dock-scroll flex min-h-0 flex-1 flex-col overflow-y-auto bg-canvas px-3 py-3 space-y-3.5"
    data-testid="mobile-dynamics-hub"
  >
    <!-- 顶部 QQ 风格搜索条 -->
    <button
      type="button"
      class="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-full)] border border-hairline bg-well px-3.5 text-[length:var(--text-sm)] text-ink-3 transition-colors active:bg-subtle"
      data-testid="mobile-dynamics-search-btn"
      @click="emit('openSearch')"
    >
      <Search class="size-4" aria-hidden="true" />
      <span>搜索广场、话题、帖子或作者</span>
    </button>

    <MobileGroupList
      title="社区动态"
      aria-label="社区动态"
      :items="primaryRows"
      @select="handleSelect"
    />

    <MobileGroupList
      title="订阅与收藏"
      aria-label="订阅与收藏"
      :items="collectionRows"
      @select="handleSelect"
    />

    <MobileGroupList
      aria-label="快捷发布"
      :items="composeRows"
      @select="handleSelect"
    />
  </div>
</template>
